"""The running app replacing itself by a newer copy, on macOS, Windows and Linux.

The new app is staged beside the running one, on its volume, under a hidden name; once the
app has exited, a small helper started by it puts the new one in place by two renames (the
old app aside as a backup, the new one in its place; the backup put back if the second
fails) and starts whichever is then in place. Nothing is ever deleted before the new app is
in place: the backup and anything else left beside the app go at the next start
(`clean_leftovers`).

Beside the app `X` (Reviewer.app on macOS, the folder Reviewer elsewhere) there are, during
an update only: `.X.download` (the downloaded file, and what is unpacked from it), `.X.update`
(the new app, staged) and `.X.old` (the old app, after the swap).
"""
import base64
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

from reviewer.application.updating import READ_ONLY, SOURCE, TRANSLOCATED, InstallFailed
from reviewer.domain.updates import LINUX, MAC, WINDOWS
from reviewer.infrastructure.archives import extract_tar, extract_zip

TOOL_TIMEOUT = 600  # seconds for hdiutil or ditto to take the app out of the dmg
HELPER_NAME = "reviewer-update"  # the helper's name among the processes ($0 of its script)

# The helper on macOS and Linux: sh -c SWAP_SCRIPT reviewer-update PID APP STAGED BACKUP START...
# It waits (two minutes at most) for the app's process PID to end, then renames APP to BACKUP
# and STAGED to APP (each a rename on one volume: whole or not at all), puts BACKUP back if
# the second rename failed, and runs START, which starts the app now in place, new or old.
# Neither rename runs onto a folder that exists, which would put one folder inside the other.
SWAP_SCRIPT = """\
pid=$1 app=$2 staged=$3 backup=$4
shift 4
waited=0
while kill -0 "$pid" 2>/dev/null; do
  waited=$((waited + 1))
  if [ "$waited" -gt 600 ]; then exit 1; fi
  sleep 0.2
done
rm -rf "$backup"
if [ -d "$staged" ] && [ ! -e "$backup" ] && mv "$app" "$backup"; then
  if [ -e "$app" ] || ! mv "$staged" "$app"; then
    mv "$backup" "$app"
  fi
fi
"$@" </dev/null >/dev/null 2>&1 &
"""

# The helper on Windows, run by PowerShell with the values written into it: it waits for the
# process to end, then swaps the folders as SWAP_SCRIPT does. The exe and its DLLs stay
# locked for a moment after the process ends, so the first rename is tried for ten seconds.
WINDOWS_SCRIPT = """\
$app = {app}; $staged = {staged}; $backup = {backup}
try {{ Wait-Process -Id {pid} -Timeout 120 -ErrorAction Stop }} catch {{ }}
$moved = $false
Remove-Item -LiteralPath $backup -Recurse -Force -ErrorAction SilentlyContinue
if ((Test-Path -LiteralPath $staged) -and -not (Test-Path -LiteralPath $backup)) {{
  for ($attempt = 0; $attempt -lt 20 -and -not $moved; $attempt++) {{
    try {{ Move-Item -LiteralPath $app -Destination $backup -ErrorAction Stop; $moved = $true }}
    catch {{ Start-Sleep -Milliseconds 500 }}
  }}
}}
if ($moved) {{
  try {{ Move-Item -LiteralPath $staged -Destination $app -ErrorAction Stop }}
  catch {{ Move-Item -LiteralPath $backup -Destination $app }}
}}
Start-Process -FilePath (Join-Path $app 'Reviewer.exe')
"""
# PowerShell ends a single-quoted string at any of these, and reads one doubled as itself.
POWERSHELL_QUOTES = "'\u2018\u2019\u201a\u201b"


def this_system() -> str | None:
    """MAC, WINDOWS or LINUX, as domain/updates.py names them; None for another system."""
    if sys.platform == "darwin":
        return MAC
    if sys.platform == "win32":
        return WINDOWS
    return LINUX if sys.platform.startswith("linux") else None


def installer_for(frozen: bool, executable: str, system: str | None):
    """The Installer port (application/ports.py) for this app: the built app's own, from the
    path of its executable; one that only says why for an app run from source."""
    if not frozen or system is None:
        return Unreplaceable(SOURCE)
    program = Path(executable).absolute()
    if system == MAC:
        bundle = program.parents[2] if len(program.parents) > 2 else program
        if bundle.suffix != ".app" or program.parent.name != "MacOS":
            return Unreplaceable(READ_ONLY)
        return MacApp(bundle)
    return WindowsApp(program.parent) if system == WINDOWS else LinuxApp(program.parent)


class Unreplaceable:
    """An app that cannot replace itself, for the reason `obstacle`."""

    def __init__(self, obstacle: str):
        self._obstacle = obstacle

    def obstacle(self) -> str | None:
        return self._obstacle

    def download_path(self, name: str) -> Path:
        raise InstallFailed("this app cannot replace itself")

    def stage(self, archive: Path) -> None:
        raise InstallFailed("this app cannot replace itself")

    def discard(self) -> None:
        pass

    def launch(self) -> None:
        pass

    def clean_leftovers(self) -> bool:
        return False


class AppCopy:
    """The built app at `app`: what every system shares."""

    def __init__(self, app: Path):
        self.app = app
        self.staged = app.with_name(f".{app.name}.update")
        self.backup = app.with_name(f".{app.name}.old")
        self.work = app.with_name(f".{app.name}.download")

    def obstacle(self) -> str | None:
        return None if _writable(self.app.parent) and os.access(self.app, os.W_OK) else READ_ONLY

    def download_path(self, name: str) -> Path:
        self.work.mkdir(exist_ok=True)
        return self.work / name

    def stage(self, archive: Path) -> None:
        _remove(self.staged)
        try:
            self._unpack(archive)
        except BaseException:
            _remove(self.staged)
            raise
        finally:
            _remove(self.work)

    def discard(self) -> None:
        _remove(self.work)
        _remove(self.staged)

    def launch(self) -> None:
        command = self.helper(os.getpid())
        if sys.platform == "win32":
            flags = subprocess.DETACHED_PROCESS | subprocess.CREATE_NEW_PROCESS_GROUP
            subprocess.Popen(command, cwd=self.app.parent, env=helper_environment(), creationflags=flags,
                             stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        else:
            subprocess.Popen(command, cwd="/", env=helper_environment(), start_new_session=True,
                             stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

    def clean_leftovers(self) -> bool:
        left_staged = os.path.lexists(self.staged)
        for path in (self.work, self.staged, self.backup):
            _remove(path)
        return left_staged

    def helper(self, pid: int) -> list[str]:
        """The command line of the helper that replaces the app once process `pid` has ended."""
        raise NotImplementedError

    def _unpack(self, archive: Path) -> None:
        """The new app from `archive`, at `self.staged`."""
        raise NotImplementedError

    def _swap_command(self, pid: int, start: list[str]) -> list[str]:
        return ["/bin/sh", "-c", SWAP_SCRIPT, HELPER_NAME, str(pid), str(self.app), str(self.staged),
                str(self.backup), *start]

    def _unpack_folder(self, extract, archive: Path, program: str) -> None:
        """The folder `Reviewer` of a zip or a tar, which must hold `program`, moved to `self.staged`."""
        unpacked = self.work / "unpacked"
        _remove(unpacked)
        extract(archive, unpacked)
        folder = unpacked / "Reviewer"
        if folder.is_symlink() or not (folder / program).is_file():
            raise InstallFailed(f"the archive has no Reviewer/{program}")
        folder.rename(self.staged)


class MacApp(AppCopy):
    """Reviewer.app: the dmg is mounted, the app copied out of it as it is (links, permissions
    and the ad-hoc signature kept, by ditto), and the dmg detached."""

    def obstacle(self) -> str | None:
        if "/AppTranslocation/" in str(self.app):
            return TRANSLOCATED
        return super().obstacle()

    def helper(self, pid: int) -> list[str]:
        return self._swap_command(pid, ["/usr/bin/open", str(self.app)])

    def _unpack(self, archive: Path) -> None:
        mount = Path(tempfile.mkdtemp(prefix="reviewer-update-"))
        try:
            _run(["hdiutil", "attach", "-nobrowse", "-readonly", "-noautoopen", "-mountpoint", str(mount), str(archive)])
            try:
                source = mount / "Reviewer.app"
                if source.is_symlink() or not (source / "Contents" / "MacOS" / "Reviewer").is_file():
                    raise InstallFailed("the dmg has no Reviewer.app")
                _run(["ditto", str(source), str(self.staged)])
            finally:
                _detach(mount)
        finally:
            try:
                mount.rmdir()
            except OSError:
                pass


class WindowsApp(AppCopy):
    """The folder Reviewer, with Reviewer.exe in it, from the zip."""

    def helper(self, pid: int) -> list[str]:
        script = WINDOWS_SCRIPT.format(pid=int(pid), app=_quoted(self.app), staged=_quoted(self.staged),
                                       backup=_quoted(self.backup))
        shell = Path(os.environ.get("SystemRoot", r"C:\Windows"), "System32", "WindowsPowerShell", "v1.0", "powershell.exe")
        encoded = base64.b64encode(script.encode("utf-16-le")).decode("ascii")
        return [str(shell), "-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-EncodedCommand", encoded]

    def _unpack(self, archive: Path) -> None:
        self._unpack_folder(extract_zip, archive, "Reviewer.exe")


class LinuxApp(AppCopy):
    """The folder Reviewer, with the program Reviewer in it, from the tar.gz."""

    def helper(self, pid: int) -> list[str]:
        return self._swap_command(pid, [str(self.app / "Reviewer")])

    def _unpack(self, archive: Path) -> None:
        self._unpack_folder(extract_tar, archive, "Reviewer")


def helper_environment() -> dict[str, str]:
    """The environment the helper and the app it starts get: the system's own library path
    (the built app puts its own first), and the new app told it is not a part of this one."""
    environment = dict(os.environ)
    environment["PYINSTALLER_RESET_ENVIRONMENT"] = "1"
    original = environment.pop("LD_LIBRARY_PATH_ORIG", None)
    if original is not None:
        environment["LD_LIBRARY_PATH"] = original
    else:
        environment.pop("LD_LIBRARY_PATH", None)
    return environment


def _quoted(path: Path) -> str:
    """`path` as a single-quoted PowerShell string."""
    text = str(path)
    for quote in POWERSHELL_QUOTES:
        text = text.replace(quote, quote * 2)
    return f"'{text}'"


def _writable(folder: Path) -> bool:
    """Whether a file can be made in `folder`: one is made, and taken away."""
    try:
        handle, name = tempfile.mkstemp(dir=folder, prefix=".reviewer-")
    except OSError:
        return False
    os.close(handle)
    try:
        os.unlink(name)
    except OSError:
        pass
    return True


def _remove(path: Path) -> None:
    """Take `path` away, whatever it is, if it is there; a link is removed, never followed."""
    try:
        if path.is_symlink() or path.is_file():
            path.unlink()
        elif path.is_dir():
            shutil.rmtree(path, ignore_errors=True)
    except OSError:
        pass


def _run(command: list[str]) -> None:
    try:
        subprocess.run(command, check=True, capture_output=True, timeout=TOOL_TIMEOUT)
    except (subprocess.CalledProcessError, subprocess.TimeoutExpired) as problem:
        raise InstallFailed(f"{command[0]} failed: {problem}") from None


def _detach(mount: Path) -> None:
    try:
        _run(["hdiutil", "detach", str(mount)])
    except InstallFailed:
        try:
            _run(["hdiutil", "detach", "-force", str(mount)])
        except InstallFailed:
            pass
