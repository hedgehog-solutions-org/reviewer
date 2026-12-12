"""The app replacing itself (infrastructure/installers.py, archives.py), in temporary folders: safe
unpacking, the staged copy and what is left beside the app, and the helper's script really run
against a dummy app and a short-lived process (on macOS and Linux; the Windows helper is
PowerShell, read here but not run)."""
import base64
import io
import os
import shutil
import stat
import subprocess
import sys
import tarfile
import tempfile
import time
import unittest
import zipfile
from pathlib import Path
from unittest import mock

from reviewer.application.updating import READ_ONLY, SOURCE, TRANSLOCATED, InstallFailed
from reviewer.domain.updates import LINUX, MAC, WINDOWS
from reviewer.infrastructure import archives
from reviewer.infrastructure.archives import extract_tar, extract_zip
from reviewer.infrastructure.installers import (
    HELPER_NAME,
    SWAP_SCRIPT,
    LinuxApp,
    MacApp,
    Unreplaceable,
    WindowsApp,
    helper_environment,
    installer_for,
)

POSIX = os.name == "posix"
TIMEOUT = 30
OLD_PROGRAM = "#!/bin/sh\necho old > \"$MARKER\"\n"
NEW_PROGRAM = "#!/bin/sh\necho new > \"$MARKER\"\n"


def tar_of(path: Path, entries: list[tuple]) -> Path:
    """A .tar.gz at `path` of `entries`: (name, bytes) a file, (name,) a folder, (name, "->", target)
    a link, (name, "=>", target) a hard link, (name, "fifo") a pipe."""
    with tarfile.open(path, "w:gz") as tar:
        for entry in entries:
            info = tarfile.TarInfo(entry[0])
            data = None
            if len(entry) == 1:
                info.type, info.mode = tarfile.DIRTYPE, 0o755
            elif entry[1] == "->":
                info.type, info.linkname = tarfile.SYMTYPE, entry[2]
            elif entry[1] == "=>":
                info.type, info.linkname, info.mode = tarfile.LNKTYPE, entry[2], 0o755
            elif entry[1] == "fifo":
                info.type = tarfile.FIFOTYPE
            else:
                data = entry[1]
                info.size, info.mode = len(data), 0o755
            tar.addfile(info, io.BytesIO(data) if data is not None else None)
    return path


def zip_of(path: Path, entries: dict[str, bytes], link: str | None = None) -> Path:
    with zipfile.ZipFile(path, "w") as packed:
        for name, data in entries.items():
            packed.writestr(name, data)
        if link is not None:
            info = zipfile.ZipInfo(link)
            info.external_attr = (stat.S_IFLNK | 0o777) << 16
            packed.writestr(info, "../../outside")
    return path


class TempCase(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.tmp = Path(tmp.name).resolve()

    def everything(self) -> set[str]:
        return {str(path.relative_to(self.tmp)) for path in self.tmp.rglob("*")}


class TarTest(TempCase):
    def unpack(self, entries):
        archive = tar_of(self.tmp / "app.tar.gz", entries)
        extract_tar(archive, self.tmp / "into")

    def refused(self, entries):
        archive = tar_of(self.tmp / "app.tar.gz", entries)
        before = self.everything()
        with self.assertRaises(InstallFailed):
            extract_tar(archive, self.tmp / "into")
        self.assertEqual(self.everything(), before, entries)

    def test_an_app_with_links_inside_it_is_unpacked_as_it_is(self):
        self.unpack([("Reviewer",), ("Reviewer/Reviewer", b"program"), ("Reviewer/_internal",),
                     ("Reviewer/_internal/libqt.so.6", b"library"), ("Reviewer/_internal/libqt.so", "->", "libqt.so.6"),
                     ("Reviewer/_internal/again.so", "->", "libqt.so"), ("Reviewer/up", "->", ".."),
                     ("Reviewer/hard", "=>", "Reviewer/Reviewer")])
        into = self.tmp / "into" / "Reviewer"
        self.assertEqual((into / "_internal" / "again.so").read_bytes(), b"library")
        self.assertTrue((into / "_internal" / "libqt.so").is_symlink())
        self.assertTrue(os.access(into / "Reviewer", os.X_OK))
        self.assertEqual((into / "hard").read_bytes(), b"program")

    def test_a_path_that_climbs_out_is_refused(self):
        for name in ("../evil", "Reviewer/../../evil", "/tmp/evil", "Reviewer/..", "C:/evil", "a\\..\\evil"):
            self.refused([("Reviewer/Reviewer", b"program"), (name, b"evil")])

    def test_a_link_out_of_the_folder_is_refused(self):
        for target in ("/etc/passwd", "../../outside", "../..", "../../into2"):
            self.refused([("Reviewer/Reviewer", b"program"), ("Reviewer/link", "->", target)])
        self.refused([("Reviewer/hard", "=>", "/etc/passwd")])
        self.refused([("Reviewer/hard", "=>", "../outside")])

    def test_a_link_that_leads_out_through_another_link_is_refused(self):
        self.refused([("Reviewer/up", "->", ".."), ("Reviewer/out", "->", "up/..")])
        self.refused([("Reviewer/a", "->", "b"), ("Reviewer/b", "->", "../..")])
        self.refused([("Reviewer/loop", "->", "loop2"), ("Reviewer/loop2", "->", "loop")])

    def test_a_file_written_through_a_link_out_is_refused(self):
        self.refused([("Reviewer/up", "->", ".."), ("Reviewer/up/up", "->", ".."), ("Reviewer/up/up/evil", b"evil")])
        self.refused([("escape", "->", "/tmp"), ("escape/evil", b"evil")])

    def test_a_device_a_pipe_or_one_name_twice_is_refused(self):
        self.refused([("Reviewer/pipe", "fifo")])
        self.refused([("Reviewer/Reviewer", b"one"), ("Reviewer/Reviewer", b"two")])
        self.refused([("Reviewer/x", b"file"), ("Reviewer/x", "->", "/etc/passwd")])

    def test_an_archive_too_large_unpacked_is_refused(self):
        with mock.patch.object(archives, "MAX_UNPACKED", 10):
            self.refused([("Reviewer/Reviewer", b"more than ten bytes")])

    def test_what_is_not_a_tar_is_refused(self):
        (self.tmp / "app.tar.gz").write_bytes(b"not a tar at all")
        with self.assertRaises(InstallFailed):
            extract_tar(self.tmp / "app.tar.gz", self.tmp / "into")


class ZipTest(TempCase):
    def refused(self, archive):
        before = self.everything()
        with self.assertRaises(InstallFailed):
            extract_zip(archive, self.tmp / "into")
        self.assertEqual(self.everything(), before)

    def test_an_app_is_unpacked(self):
        extract_zip(zip_of(self.tmp / "app.zip", {"Reviewer/Reviewer.exe": b"program", "Reviewer/_internal/x.dll": b"dll"}),
                    self.tmp / "into")
        self.assertEqual((self.tmp / "into" / "Reviewer" / "_internal" / "x.dll").read_bytes(), b"dll")

    def test_a_path_that_climbs_out_or_a_link_is_refused(self):
        for name in ("../evil.exe", "/evil.exe", "Reviewer/../../evil.exe", "C:/Windows/evil.exe", "Reviewer\\..\\..\\evil.exe"):
            self.refused(zip_of(self.tmp / "app.zip", {"Reviewer/Reviewer.exe": b"program", name: b"evil"}))
        self.refused(zip_of(self.tmp / "app.zip", {"Reviewer/Reviewer.exe": b"program"}, link="Reviewer/link"))

    def test_what_is_not_a_zip_is_refused(self):
        (self.tmp / "app.zip").write_bytes(b"not a zip")
        self.refused(self.tmp / "app.zip")


class InstallerChoiceTest(unittest.TestCase):
    def test_an_app_run_from_source_cannot_replace_itself(self):
        for system in (MAC, WINDOWS, LINUX):
            self.assertEqual(installer_for(False, "/usr/bin/python3", system).obstacle(), SOURCE)
        self.assertEqual(installer_for(True, "/opt/Reviewer/Reviewer", None).obstacle(), SOURCE)

    def test_each_built_app_is_found_from_its_executable(self):
        mac = installer_for(True, "/Applications/Reviewer.app/Contents/MacOS/Reviewer", MAC)
        self.assertEqual((type(mac), mac.app), (MacApp, Path("/Applications/Reviewer.app")))
        linux = installer_for(True, "/home/olena/Reviewer/Reviewer", LINUX)
        self.assertEqual((type(linux), linux.app), (LinuxApp, Path("/home/olena/Reviewer")))
        windows = installer_for(True, str(Path("/Users/olena/Reviewer/Reviewer.exe")), WINDOWS)
        self.assertEqual((type(windows), windows.app), (WindowsApp, Path("/Users/olena/Reviewer").absolute()))

    def test_a_mac_app_laid_out_otherwise_is_not_replaced(self):
        self.assertIsInstance(installer_for(True, "/opt/Reviewer/Reviewer", MAC), Unreplaceable)
        self.assertEqual(installer_for(True, "/opt/Reviewer/Reviewer", MAC).obstacle(), READ_ONLY)

    def test_the_copies_are_kept_beside_the_app_under_hidden_names(self):
        app = MacApp(Path("/Applications/Reviewer.app"))
        self.assertEqual((app.staged, app.backup, app.work), (Path("/Applications/.Reviewer.app.update"),
                                                              Path("/Applications/.Reviewer.app.old"),
                                                              Path("/Applications/.Reviewer.app.download")))


class AppCopyTest(TempCase):
    def linux_app(self) -> LinuxApp:
        app = self.tmp / "Reviewer"
        app.mkdir()
        (app / "Reviewer").write_text(OLD_PROGRAM)
        return LinuxApp(app)

    def test_a_writable_app_can_replace_itself(self):
        self.assertIsNone(self.linux_app().obstacle())

    @unittest.skipUnless(POSIX and os.geteuid() != 0, "needs a folder this user cannot write")
    def test_an_app_in_a_folder_that_cannot_be_written_cannot(self):
        app = self.linux_app()
        self.tmp.chmod(0o555)
        self.addCleanup(self.tmp.chmod, 0o755)
        self.assertEqual(app.obstacle(), READ_ONLY)

    def test_a_translocated_mac_app_cannot(self):
        app = MacApp(Path("/private/var/folders/x/T/AppTranslocation/1234/d/Reviewer.app"))
        self.assertEqual(app.obstacle(), TRANSLOCATED)

    def test_the_new_app_is_staged_from_a_tar_and_the_download_taken_away(self):
        app = self.linux_app()
        archive = tar_of(app.download_path("Reviewer-1.2.0-linux-x64.tar.gz"),
                         [("Reviewer",), ("Reviewer/Reviewer", NEW_PROGRAM.encode()), ("Reviewer/_internal/lib.so", b"lib")])
        app.stage(archive)
        self.assertEqual((app.staged / "Reviewer").read_text(), NEW_PROGRAM)
        self.assertEqual(self.everything(), {"Reviewer", "Reviewer/Reviewer", ".Reviewer.update", ".Reviewer.update/Reviewer",
                                             ".Reviewer.update/_internal", ".Reviewer.update/_internal/lib.so"})

    def test_the_new_app_is_staged_from_a_zip(self):
        app = self.tmp / "Reviewer"
        app.mkdir()
        windows = WindowsApp(app)
        archive = zip_of(windows.download_path("Reviewer-1.2.0-windows-x64.zip"), {"Reviewer/Reviewer.exe": b"new"})
        windows.stage(archive)
        self.assertEqual((windows.staged / "Reviewer.exe").read_bytes(), b"new")
        self.assertFalse(windows.work.exists())

    def test_an_archive_without_the_app_stages_nothing(self):
        app = self.linux_app()
        for entries in ([("Other/Reviewer", b"x")], [("Reviewer/readme", b"x")], [("Reviewer", "->", "elsewhere")]):
            with self.assertRaises(InstallFailed):
                app.stage(tar_of(app.download_path("app.tar.gz"), entries))
            self.assertEqual(self.everything(), {"Reviewer", "Reviewer/Reviewer"}, entries)

    def test_a_discarded_update_leaves_nothing(self):
        app = self.linux_app()
        app.download_path("app.tar.gz").write_bytes(b"part of it")
        app.staged.mkdir()
        app.discard()
        self.assertEqual(self.everything(), {"Reviewer", "Reviewer/Reviewer"})

    def test_what_an_earlier_update_left_is_taken_away(self):
        app = self.linux_app()
        self.assertFalse(app.clean_leftovers())
        app.backup.mkdir()
        (app.backup / "Reviewer").write_text(OLD_PROGRAM)
        app.download_path("app.tar.gz").write_bytes(b"x")
        self.assertFalse(app.clean_leftovers())
        self.assertEqual(self.everything(), {"Reviewer", "Reviewer/Reviewer"})
        app.staged.mkdir()
        self.assertTrue(app.clean_leftovers())
        self.assertEqual(self.everything(), {"Reviewer", "Reviewer/Reviewer"})

    @unittest.skipUnless(POSIX, "links")
    def test_a_leftover_that_is_a_link_is_removed_and_not_followed(self):
        app = self.linux_app()
        kept = self.tmp / "kept"
        kept.mkdir()
        (kept / "file").write_text("mine")
        app.backup.symlink_to(kept)
        app.clean_leftovers()
        self.assertEqual((kept / "file").read_text(), "mine")
        self.assertFalse(os.path.lexists(app.backup))


class HelperCommandTest(unittest.TestCase):
    def test_the_mac_helper_swaps_and_opens_the_app(self):
        app = MacApp(Path("/Applications/Reviewer.app"))
        self.assertEqual(app.helper(42), ["/bin/sh", "-c", SWAP_SCRIPT, HELPER_NAME, "42", "/Applications/Reviewer.app",
                                          "/Applications/.Reviewer.app.update", "/Applications/.Reviewer.app.old",
                                          "/usr/bin/open", "/Applications/Reviewer.app"])

    def test_the_linux_helper_swaps_and_runs_the_program(self):
        app = LinuxApp(Path("/opt/Reviewer"))
        self.assertEqual(app.helper(42)[4:], ["42", "/opt/Reviewer", "/opt/.Reviewer.update", "/opt/.Reviewer.old",
                                              "/opt/Reviewer/Reviewer"])

    def test_the_windows_helper_has_the_paths_written_into_it_as_powershell_strings(self):
        app = WindowsApp(Path("/Users/O'Neil’s/Reviewer"))
        command = app.helper(42)
        self.assertEqual(command[1:-1], ["-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-EncodedCommand"])
        script = base64.b64decode(command[-1]).decode("utf-16-le")
        self.assertIn("Wait-Process -Id 42 ", script)
        self.assertIn(f"$app = '{Path('/Users/O' + chr(39) * 2 + 'Neil’’s/Reviewer')}'", script)
        self.assertIn("Start-Process -FilePath (Join-Path $app 'Reviewer.exe')", script)

    def test_the_helper_gets_the_systems_library_path_and_starts_an_app_of_its_own(self):
        with mock.patch.dict(os.environ, {"LD_LIBRARY_PATH": "/app/_internal", "LD_LIBRARY_PATH_ORIG": "/usr/local/lib"}):
            environment = helper_environment()
        self.assertEqual((environment["LD_LIBRARY_PATH"], environment["PYINSTALLER_RESET_ENVIRONMENT"]), ("/usr/local/lib", "1"))
        self.assertNotIn("LD_LIBRARY_PATH_ORIG", environment)
        with mock.patch.dict(os.environ, {"LD_LIBRARY_PATH": "/app/_internal"}):
            os.environ.pop("LD_LIBRARY_PATH_ORIG", None)
            self.assertNotIn("LD_LIBRARY_PATH", helper_environment())

    @unittest.skipUnless(POSIX, "the helper of macOS and Linux")
    def test_the_helper_is_started_apart_from_the_app_so_that_it_outlives_it(self):
        app = LinuxApp(Path("/opt/Reviewer"))
        with mock.patch("subprocess.Popen") as popen:
            app.launch()
        (command,), options = popen.call_args
        self.assertEqual(command, app.helper(os.getpid()))
        self.assertEqual((options["start_new_session"], options["cwd"], options["stdin"]), (True, "/", subprocess.DEVNULL))
        self.assertEqual(options["env"]["PYINSTALLER_RESET_ENVIRONMENT"], "1")


@unittest.skipUnless(POSIX, "the helper of macOS and Linux is a POSIX shell script")
class SwapScriptTest(TempCase):
    """SWAP_SCRIPT run as the app runs it, against a dummy app whose program writes which version
    it is to a marker file, and a process that ends in a moment in place of the app's."""

    def dummy(self, mac: bool):
        """The app, and its staged new version, laid out as on macOS or Linux: (installer, its program)."""
        app = self.tmp / ("Reviewer.app" if mac else "Reviewer")
        copy = MacApp(app) if mac else LinuxApp(app)
        program = Path("Contents/MacOS/Reviewer") if mac else Path("Reviewer")
        for folder, text in ((app, OLD_PROGRAM), (copy.staged, NEW_PROGRAM)):
            (folder / program).parent.mkdir(parents=True, exist_ok=True)
            (folder / program).write_text(text)
            (folder / program).chmod(0o755)
        return copy, app / program

    def run_helper(self, copy, program: Path, path: str | None = None) -> str:
        """The helper run for a process that ends when the test says: which version it started."""
        marker = self.tmp / "started"
        process = subprocess.Popen(["sh", "-c", "read line"], stdin=subprocess.PIPE)
        # The app's own helper command, with the program run in place of `open` (which would start a real app).
        command = copy.helper(process.pid)[:8] + [str(program)]
        environment = {"MARKER": str(marker), "PATH": path or os.environ["PATH"]}
        helper = subprocess.Popen(command, env=environment)
        time.sleep(0.5)
        self.assertIsNone(helper.poll(), "the helper waits for the app's process to end")
        self.assertTrue(copy.staged.exists())
        self.assertEqual(program.read_text(), OLD_PROGRAM)
        process.communicate(b"", timeout=TIMEOUT)  # the process ends, and is reaped: no longer there at all
        self.assertEqual(helper.wait(TIMEOUT), 0)
        for _ in range(TIMEOUT * 20):
            if marker.exists() and marker.read_text():
                break
            time.sleep(0.05)
        return marker.read_text().strip()

    def test_on_linux_the_new_app_takes_the_old_ones_place_and_starts(self):
        copy, program = self.dummy(mac=False)
        self.assertEqual(self.run_helper(copy, program), "new")
        self.assertEqual(program.read_text(), NEW_PROGRAM)
        self.assertEqual((copy.backup / "Reviewer").read_text(), OLD_PROGRAM)
        self.assertFalse(copy.staged.exists())

    def test_on_macos_the_new_bundle_takes_the_old_ones_place_and_starts(self):
        copy, program = self.dummy(mac=True)
        self.assertEqual(self.run_helper(copy, program), "new")
        self.assertEqual(program.read_text(), NEW_PROGRAM)
        self.assertEqual((copy.backup / "Contents" / "MacOS" / "Reviewer").read_text(), OLD_PROGRAM)
        self.assertFalse(copy.staged.exists())

    def test_a_leftover_backup_is_not_moved_into(self):
        copy, program = self.dummy(mac=False)
        copy.backup.mkdir()
        (copy.backup / "old leftover").write_text("x")
        self.assertEqual(self.run_helper(copy, program), "new")
        self.assertEqual(sorted(path.name for path in copy.backup.iterdir()), ["Reviewer"])

    def test_when_the_new_app_cannot_be_put_in_place_the_old_one_is_put_back_and_started(self):
        copy, program = self.dummy(mac=False)
        tools = self.tmp / "tools"
        tools.mkdir()
        # An mv that cannot move the staged app, as on a disk that fails at that moment.
        (tools / "mv").write_text(f"#!/bin/sh\nif [ \"$1\" = \"{copy.staged}\" ]; then exit 1; fi\nexec {shutil.which('mv')} \"$@\"\n")
        (tools / "mv").chmod(0o755)
        self.assertEqual(self.run_helper(copy, program, path=f"{tools}:{os.environ['PATH']}"), "old")
        self.assertEqual(program.read_text(), OLD_PROGRAM)
        self.assertTrue(copy.staged.exists())
        self.assertFalse(copy.backup.exists())

    def test_without_a_staged_app_nothing_is_moved_and_the_old_one_starts(self):
        copy, program = self.dummy(mac=False)
        shutil.rmtree(copy.staged)
        ended = subprocess.Popen(["true"])
        ended.wait()
        marker = self.tmp / "started"
        subprocess.run(copy.helper(ended.pid)[:8] + [str(program)], env={"MARKER": str(marker), "PATH": os.environ["PATH"]},
                       timeout=TIMEOUT, check=True)
        for _ in range(TIMEOUT * 20):
            if marker.exists() and marker.read_text():
                break
            time.sleep(0.05)
        self.assertEqual(marker.read_text().strip(), "old")
        self.assertEqual(program.read_text(), OLD_PROGRAM)
        self.assertFalse(copy.backup.exists())


@unittest.skipUnless(sys.platform == "darwin", "hdiutil and ditto are macOS's")
class MacStageTest(TempCase):
    def test_the_app_is_copied_out_of_the_dmg_with_its_links_and_permissions(self):
        source = self.tmp / "dmg" / "Reviewer.app" / "Contents"
        (source / "MacOS").mkdir(parents=True)
        (source / "MacOS" / "Reviewer").write_text(NEW_PROGRAM)
        (source / "MacOS" / "Reviewer").chmod(0o755)
        (source / "Frameworks").mkdir()
        (source / "Frameworks" / "Current").symlink_to("../MacOS")
        (self.tmp / "dmg" / "Applications").symlink_to("/Applications")
        app = self.tmp / "installed" / "Reviewer.app"
        app.mkdir(parents=True)
        copy = MacApp(app)
        dmg = copy.download_path("Reviewer-1.2.0-macos-universal.dmg")
        subprocess.run(["hdiutil", "create", "-quiet", "-volname", "Reviewer", "-srcfolder", str(self.tmp / "dmg"),
                        "-format", "UDRO", "-ov", str(dmg)], check=True, timeout=120)
        copy.stage(dmg)
        program = copy.staged / "Contents" / "MacOS" / "Reviewer"
        self.assertEqual(program.read_text(), NEW_PROGRAM)
        self.assertTrue(os.access(program, os.X_OK))
        self.assertTrue((copy.staged / "Contents" / "Frameworks" / "Current").is_symlink())
        self.assertFalse(copy.work.exists())
        mounted = subprocess.run(["hdiutil", "info"], capture_output=True, text=True, check=True).stdout
        self.assertNotIn(str(dmg), mounted)

    def test_a_dmg_without_the_app_stages_nothing(self):
        (self.tmp / "dmg").mkdir()
        (self.tmp / "dmg" / "readme.txt").write_text("no app here")
        app = self.tmp / "installed" / "Reviewer.app"
        app.mkdir(parents=True)
        copy = MacApp(app)
        dmg = copy.download_path("Reviewer-1.2.0-macos-universal.dmg")
        subprocess.run(["hdiutil", "create", "-quiet", "-volname", "Reviewer", "-srcfolder", str(self.tmp / "dmg"),
                        "-format", "UDRO", "-ov", str(dmg)], check=True, timeout=120)
        with self.assertRaises(InstallFailed):
            copy.stage(dmg)
        self.assertEqual(sorted(path.name for path in app.parent.iterdir()), ["Reviewer.app"])


if __name__ == "__main__":
    unittest.main()
