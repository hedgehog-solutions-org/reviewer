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

What is moved or deleted must be the app and nothing else. A folder is the app on Windows and
Linux only when it holds exactly what a build holds (the program and `_internal`, as
PyInstaller lays them out: packaging/reviewer.spec), and on macOS when it is a bundle of
Reviewer's (its Info.plist names it). An app whose folder holds anything else does not replace
itself, and something beside it of one of those names that is not recognisably the app's is
left alone. Nor does a copy replace itself, or clean up, while another copy runs from the same
place (`RunningCopies`).
"""
import base64
import hashlib
import os
import plistlib
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

from reviewer.application.updating import (
    IN_THE_WAY,
    NOT_ALONE,
    OTHER_COPY,
    READ_ONLY,
    SOURCE,
    TRANSLOCATED,
    InstallFailed,
)
from reviewer.domain.updates import LINUX, MAC, WINDOWS
from reviewer.infrastructure.archives import extract_tar, extract_zip
from reviewer.infrastructure.running_copies import RunningCopies

TOOL_TIMEOUT = 600  # seconds for hdiutil or ditto to take the app out of the dmg
HELPER_NAME = "reviewer-update"  # the helper's name among the processes ($0 of its script)
HELPER_WAIT = 120  # seconds the helper waits for the app to end; then it gives up and changes nothing
BUNDLE_ID = "solutions.hedgehog.reviewer"  # the macOS app's identifier (packaging/reviewer.spec)
CONTENTS = "_internal"  # beside the program, everything else of a build (PyInstaller's contents directory)
DOWNLOADED = re.compile(r"Reviewer-[0-9]+\.[0-9]+\.[0-9]+-[A-Za-z0-9.-]+")  # a release's file (domain/updates.py)
UNPACKED = "unpacked"

# The helper on macOS and Linux: sh -c SWAP_SCRIPT reviewer-update PID APP STAGED BACKUP WAIT START...
# It waits (WAIT seconds at most; else it ends and changes nothing) for the app's process PID to
# end, then renames APP to BACKUP and STAGED to APP (each a rename on one volume: whole or not at
# all), puts BACKUP back if the second rename failed, and runs START, which starts the app now in
# place, new or old. No rename runs onto something that exists, which would put one folder inside
# the other, and nothing is deleted.
SWAP_SCRIPT = """\
pid=$1 app=$2 staged=$3 backup=$4 wait=$5
shift 5
waited=0
while kill -0 "$pid" 2>/dev/null; do
  waited=$((waited + 1))
  if [ "$waited" -gt $((wait * 5)) ]; then exit 1; fi
  sleep 0.2
done
if [ -d "$staged" ] && [ ! -e "$backup" ] && mv "$app" "$backup"; then
  if [ -e "$app" ] || ! mv "$staged" "$app"; then
    if [ ! -e "$app" ]; then mv "$backup" "$app"; fi
  fi
fi
"$@" </dev/null >/dev/null 2>&1 &
"""

# The helper on Windows, run by PowerShell with the values written into it: it waits for the
# process to end (else it ends and changes nothing), then swaps the folders as SWAP_SCRIPT does.
# A folder is moved by Directory.Move, which takes its paths as they are (no wildcards), never
# moves onto a folder that exists, and throws when it cannot: the exe and its DLLs stay locked
# for a moment after the process ends, and a virus scanner may hold the new ones, so each move is
# tried for ten seconds. The app is started by its literal path.
WINDOWS_SCRIPT = """\
$app = {app}; $staged = {staged}; $backup = {backup}
$program = [System.IO.Path]::Combine($app, {program})
$process = Get-Process -Id {pid} -ErrorAction SilentlyContinue
if ($process -and -not $process.WaitForExit({wait_ms})) {{ exit 1 }}
function Move-Folder($from, $to) {{
  for ($attempt = 0; $attempt -lt 20; $attempt++) {{
    try {{ [System.IO.Directory]::Move($from, $to); return $true }}
    catch {{ Start-Sleep -Milliseconds 500 }}
  }}
  return $false
}}
if ((Test-Path -LiteralPath $staged) -and -not (Test-Path -LiteralPath $backup)) {{
  if (Move-Folder $app $backup) {{
    if (-not (Move-Folder $staged $app) -and -not (Test-Path -LiteralPath $app)) {{
      [void](Move-Folder $backup $app)
    }}
  }}
}}
[void][System.Diagnostics.Process]::Start($program)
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


def installer_for(frozen: bool, executable: str, system: str | None, locks: Path | None = None):
    """The Installer port (application/ports.py) for this app: the built app's own, from the
    path of its executable; one that only says why for an app run from source. `locks` is the
    folder of the files that tell the running copies of an app apart (RunningCopies)."""
    if not frozen or system is None:
        return Unreplaceable(SOURCE)
    program = Path(executable).absolute()
    if system == MAC:
        bundle = program.parents[2] if len(program.parents) > 2 else program
        if bundle.suffix != ".app" or program.parent.name != "MacOS":
            return Unreplaceable(READ_ONLY)
        app = bundle
    else:
        app = program.parent
    copies = RunningCopies(locks / _lock_name(app)) if locks is not None else None
    if system == MAC:
        return MacApp(app, copies)
    return WindowsApp(app, copies) if system == WINDOWS else LinuxApp(app, copies)


def _lock_name(app: Path) -> str:
    """The name of the lock file of the app at `app`, one to each place an app runs from."""
    return f"running-{hashlib.sha256(str(app).encode('utf-8', 'surrogatepass')).hexdigest()[:16]}.lock"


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
    """The built app at `app`: what every system shares. `copies` tells whether another copy
    runs from the same place; without it this copy counts as alone (a test's)."""

    def __init__(self, app: Path, copies: RunningCopies | None = None):
        self.app = app
        self.staged = app.with_name(f".{app.name}.update")
        self.backup = app.with_name(f".{app.name}.old")
        self.work = app.with_name(f".{app.name}.download")
        self._copies = copies

    def is_app(self, folder: Path) -> bool:
        """Whether `folder` is this system's built app and holds nothing else."""
        raise NotImplementedError

    def obstacle(self) -> str | None:
        if not self.is_app(self.app):
            return NOT_ALONE
        if not (_writable(self.app.parent) and os.access(self.app, os.W_OK)):
            return READ_ONLY
        if not self._alone():
            return OTHER_COPY
        if os.path.lexists(self.backup) or not self._ours_or_absent(self.staged, self.is_app) \
                or not self._ours_or_absent(self.work, self._is_work):
            return IN_THE_WAY
        return None

    def download_path(self, name: str) -> Path:
        if not self._ours_or_absent(self.work, self._is_work):
            raise InstallFailed(f"{self.work} is not the app's")
        self.work.mkdir(exist_ok=True)
        return self.work / name

    def stage(self, archive: Path) -> None:
        if not self._ours_or_absent(self.staged, self.is_app):
            raise InstallFailed(f"{self.staged} is not the app's")
        _remove(self.staged)
        try:
            self._unpack(archive)
            if not self.is_app(self.staged):
                raise InstallFailed("what was unpacked is not the app alone")
        except BaseException:
            _remove(self.staged)  # made just now, from the archive: it was not there before
            raise
        finally:
            self._remove_ours(self.work, self._is_work)

    def discard(self) -> None:
        self._remove_ours(self.work, self._is_work)
        self._remove_ours(self.staged, self.is_app)

    def launch(self) -> None:
        """Start the helper, unless something changed since the app was staged: then the staged
        app stays, and the next start says the update was not put in place."""
        if not self.is_app(self.app) or not self.is_app(self.staged) or os.path.lexists(self.backup) \
                or not self._alone():
            return
        command = self.helper(os.getpid())
        if sys.platform == "win32":
            flags = subprocess.DETACHED_PROCESS | subprocess.CREATE_NEW_PROCESS_GROUP
            subprocess.Popen(command, cwd=self.app.parent, env=helper_environment(), creationflags=flags,
                             stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        else:
            subprocess.Popen(command, cwd="/", env=helper_environment(), start_new_session=True,
                             stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

    def clean_leftovers(self) -> bool:
        """What an earlier update left, if it is recognisably the app's; nothing while another
        copy runs, which may be updating."""
        if not self._alone():
            return False
        left_staged = os.path.lexists(self.staged) and self.is_app(self.staged)
        self._remove_ours(self.work, self._is_work)
        self._remove_ours(self.staged, self.is_app)
        self._remove_ours(self.backup, self.is_app)
        return left_staged

    def helper(self, pid: int) -> list[str]:
        """The command line of the helper that replaces the app once process `pid` has ended."""
        raise NotImplementedError

    def _unpack(self, archive: Path) -> None:
        """The new app from `archive`, at `self.staged`."""
        raise NotImplementedError

    def _alone(self) -> bool:
        return self._copies is None or self._copies.alone()

    def _is_work(self, folder: Path) -> bool:
        """Whether `folder` is the update's own: files of the names of a release's, and the folder
        what was unpacked of one is in."""
        try:
            entries = list(folder.iterdir()) if folder.is_dir() and not folder.is_symlink() else None
        except OSError:
            return False
        if entries is None:
            return False
        return all(entry.is_dir() and not entry.is_symlink() if entry.name == UNPACKED
                   else DOWNLOADED.fullmatch(entry.name) and entry.is_file() and not entry.is_symlink()
                   for entry in entries)

    @staticmethod
    def _ours_or_absent(path: Path, ours) -> bool:
        return not os.path.lexists(path) or ours(path)

    @staticmethod
    def _remove_ours(path: Path, ours) -> None:
        if os.path.lexists(path) and ours(path):
            _remove(path)

    def _swap_command(self, pid: int, start: list[str]) -> list[str]:
        return ["/bin/sh", "-c", SWAP_SCRIPT, HELPER_NAME, str(pid), str(self.app), str(self.staged),
                str(self.backup), str(HELPER_WAIT), *start]

    def _unpack_folder(self, extract, archive: Path, program: str) -> None:
        """The folder `Reviewer` of a zip or a tar, which must hold `program`, moved to `self.staged`."""
        unpacked = self.work / UNPACKED
        _remove(unpacked)
        extract(archive, unpacked)
        folder = unpacked / "Reviewer"
        if folder.is_symlink() or not (folder / program).is_file():
            raise InstallFailed(f"the archive has no Reviewer/{program}")
        folder.rename(self.staged)


class FolderApp(AppCopy):
    """The folder of a build on Windows or Linux: the program and `_internal`, and nothing else."""

    PROGRAM = "Reviewer"
    CASELESS = False  # whether the file system takes Reviewer.EXE for Reviewer.exe

    def is_app(self, folder: Path) -> bool:
        def name(text: str) -> str:
            return text.casefold() if self.CASELESS else text
        try:
            if folder.is_symlink() or not folder.is_dir():
                return False
            entries = {name(entry.name): entry for entry in folder.iterdir()}
        except OSError:
            return False
        program, contents = entries.get(name(self.PROGRAM)), entries.get(name(CONTENTS))
        return len(entries) == 2 and program is not None and contents is not None \
            and program.is_file() and not program.is_symlink() and contents.is_dir() and not contents.is_symlink()


class MacApp(AppCopy):
    """Reviewer.app: the dmg is mounted, the app copied out of it as it is (links, permissions
    and the ad-hoc signature kept, by ditto), and the dmg detached."""

    def is_app(self, folder: Path) -> bool:
        """Whether `folder` is a bundle of Reviewer's: its Info.plist names it, and it has its program."""
        try:
            if folder.is_symlink() or not folder.is_dir():
                return False
            with (folder / "Contents" / "Info.plist").open("rb") as file:
                info = plistlib.load(file)
            program = folder / "Contents" / "MacOS" / "Reviewer"
            return isinstance(info, dict) and info.get("CFBundleIdentifier") == BUNDLE_ID \
                and program.is_file() and not program.is_symlink()
        except (OSError, ValueError, plistlib.InvalidFileException):
            return False

    def obstacle(self) -> str | None:
        if "/AppTranslocation/" in str(self.app):
            return TRANSLOCATED
        obstacle = super().obstacle()
        return READ_ONLY if obstacle == NOT_ALONE else obstacle

    def helper(self, pid: int) -> list[str]:
        return self._swap_command(pid, ["/usr/bin/open", str(self.app)])

    def _unpack(self, archive: Path) -> None:
        mount = Path(tempfile.mkdtemp(prefix="reviewer-update-"))
        try:
            _run(["hdiutil", "attach", "-nobrowse", "-readonly", "-noautoopen", "-mountpoint", str(mount), str(archive)])
            try:
                source = mount / "Reviewer.app"
                if not self.is_app(source):
                    raise InstallFailed("the dmg has no Reviewer.app")
                _run(["ditto", str(source), str(self.staged)])
            finally:
                _detach(mount)
        finally:
            try:
                mount.rmdir()
            except OSError:
                pass


class WindowsApp(FolderApp):
    """The folder Reviewer, with Reviewer.exe and _internal in it, from the zip."""

    PROGRAM = "Reviewer.exe"
    CASELESS = True

    def helper(self, pid: int, program: str = PROGRAM) -> list[str]:
        """`program` is the file of the app the helper starts (a test's own)."""
        script = WINDOWS_SCRIPT.format(pid=int(pid), app=_quoted(self.app), staged=_quoted(self.staged),
                                       backup=_quoted(self.backup), program=_quoted(Path(program)),
                                       wait_ms=HELPER_WAIT * 1000)
        shell = Path(os.environ.get("SystemRoot", r"C:\Windows"), "System32", "WindowsPowerShell", "v1.0", "powershell.exe")
        encoded = base64.b64encode(script.encode("utf-16-le")).decode("ascii")
        return [str(shell), "-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-EncodedCommand", encoded]

    def _unpack(self, archive: Path) -> None:
        self._unpack_folder(extract_zip, archive, self.PROGRAM)


class LinuxApp(FolderApp):
    """The folder Reviewer, with the program Reviewer and _internal in it, from the tar.gz."""

    def helper(self, pid: int) -> list[str]:
        return self._swap_command(pid, [str(self.app / self.PROGRAM)])

    def _unpack(self, archive: Path) -> None:
        self._unpack_folder(extract_tar, archive, self.PROGRAM)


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
