"""The app replacing itself (infrastructure/installers.py, archives.py, running_copies.py), in
temporary folders: safe unpacking, what is the app and what is not, the staged copy and what is
left beside the app, other copies of the app, and the helper really run against a dummy app and
a process that ends when the test says (the sh script on macOS and Linux, the PowerShell one on
Windows)."""
import base64
import io
import os
import plistlib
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

from reviewer.application.updating import IN_THE_WAY, NOT_ALONE, OTHER_COPY, READ_ONLY, SOURCE, TRANSLOCATED, InstallFailed
from reviewer.domain.updates import LINUX, MAC, WINDOWS
from reviewer.infrastructure import archives
from reviewer.infrastructure.archives import extract_tar, extract_zip
from reviewer.infrastructure.installers import (
    BUNDLE_ID,
    CONTENTS,
    HELPER_NAME,
    HELPER_WAIT,
    SWAP_SCRIPT,
    LinuxApp,
    MacApp,
    Unreplaceable,
    WindowsApp,
    helper_environment,
    installer_for,
)
from reviewer.infrastructure.running_copies import RunningCopies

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
        # Windows keeps a file that is open (a lock a copy holds while it runs) from being deleted.
        tmp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self.addCleanup(tmp.cleanup)
        self.tmp = Path(tmp.name).resolve()

    def everything(self) -> set[str]:
        return {path.relative_to(self.tmp).as_posix() for path in self.tmp.rglob("*")}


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

    @unittest.skipUnless(POSIX, "links")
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
        self.assertEqual((type(mac), mac.app), (MacApp, Path("/Applications/Reviewer.app").absolute()))
        linux = installer_for(True, "/home/olena/Reviewer/Reviewer", LINUX)
        self.assertEqual((type(linux), linux.app), (LinuxApp, Path("/home/olena/Reviewer").absolute()))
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


def folder_app(folder: Path, program: str = "Reviewer", text: str = OLD_PROGRAM) -> Path:
    """A built app's folder as PyInstaller lays it out: the program and _internal."""
    (folder / CONTENTS).mkdir(parents=True)
    (folder / CONTENTS / "base_library.zip").write_bytes(b"library")
    (folder / program).write_text(text)
    (folder / program).chmod(0o755)
    return folder


def mac_bundle(bundle: Path, text: str = OLD_PROGRAM, identifier: str = BUNDLE_ID) -> Path:
    """A macOS app bundle whose Info.plist names it, with its program."""
    (bundle / "Contents" / "MacOS").mkdir(parents=True)
    with (bundle / "Contents" / "Info.plist").open("wb") as file:
        plistlib.dump({"CFBundleIdentifier": identifier, "CFBundleExecutable": "Reviewer"}, file)
    (bundle / "Contents" / "MacOS" / "Reviewer").write_text(text)
    (bundle / "Contents" / "MacOS" / "Reviewer").chmod(0o755)
    return bundle


class AppCopyTest(TempCase):
    def linux_app(self) -> LinuxApp:
        return LinuxApp(folder_app(self.tmp / "Reviewer"))

    def built(self) -> set[str]:
        return {"Reviewer", "Reviewer/Reviewer", "Reviewer/_internal", "Reviewer/_internal/base_library.zip"}

    def test_a_writable_app_can_replace_itself(self):
        self.assertIsNone(self.linux_app().obstacle())

    @unittest.skipUnless(POSIX and os.geteuid() != 0, "needs a folder this user cannot write")
    def test_an_app_in_a_folder_that_cannot_be_written_cannot(self):
        app = self.linux_app()
        self.tmp.chmod(0o555)
        self.addCleanup(self.tmp.chmod, 0o755)
        self.assertEqual(app.obstacle(), READ_ONLY)

    @unittest.skipUnless(POSIX, "a macOS path")
    def test_a_translocated_mac_app_cannot(self):
        app = MacApp(Path("/private/var/folders/x/T/AppTranslocation/1234/d/Reviewer.app"))
        self.assertEqual(app.obstacle(), TRANSLOCATED)

    def test_the_new_app_is_staged_from_a_tar_and_the_download_taken_away(self):
        app = self.linux_app()
        archive = tar_of(app.download_path("Reviewer-1.2.0-linux-x64.tar.gz"),
                         [("Reviewer",), ("Reviewer/Reviewer", NEW_PROGRAM.encode()), ("Reviewer/_internal/lib.so", b"lib")])
        app.stage(archive)
        self.assertEqual((app.staged / "Reviewer").read_text(), NEW_PROGRAM)
        self.assertEqual(self.everything(), self.built() | {".Reviewer.update", ".Reviewer.update/Reviewer",
                                                            ".Reviewer.update/_internal", ".Reviewer.update/_internal/lib.so"})

    def test_the_new_app_is_staged_from_a_zip(self):
        windows = WindowsApp(folder_app(self.tmp / "Reviewer", "Reviewer.exe"))
        archive = zip_of(windows.download_path("Reviewer-1.2.0-windows-x64.zip"),
                         {"Reviewer/Reviewer.exe": b"new", "Reviewer/_internal/python3.dll": b"dll"})
        windows.stage(archive)
        self.assertEqual((windows.staged / "Reviewer.exe").read_bytes(), b"new")
        self.assertFalse(windows.work.exists())

    def test_an_archive_without_the_app_alone_stages_nothing(self):
        app = self.linux_app()
        for entries in ([("Other/Reviewer", b"x")], [("Reviewer/Reviewer", b"x")],
                        [("Reviewer/Reviewer", b"x"), ("Reviewer/_internal/x", b"x"), ("Reviewer/books/t.json", b"{}")]):
            with self.assertRaises(InstallFailed):
                app.stage(tar_of(app.download_path("Reviewer-1.2.0-linux-x64.tar.gz"), entries))
            self.assertEqual(self.everything(), self.built(), entries)

    def test_a_discarded_update_leaves_nothing(self):
        app = self.linux_app()
        app.download_path("Reviewer-1.2.0-linux-x64.tar.gz").write_bytes(b"part of it")
        folder_app(app.staged)
        app.discard()
        self.assertEqual(self.everything(), self.built())

    def test_what_an_earlier_update_left_is_taken_away(self):
        app = self.linux_app()
        self.assertFalse(app.clean_leftovers())
        folder_app(app.backup)
        app.download_path("Reviewer-1.2.0-linux-x64.tar.gz").write_bytes(b"x")
        self.assertFalse(app.clean_leftovers())
        self.assertEqual(self.everything(), self.built())
        folder_app(app.staged)
        self.assertTrue(app.clean_leftovers())
        self.assertEqual(self.everything(), self.built())

    def test_what_is_not_recognisably_the_apps_is_never_removed(self):
        app = self.linux_app()
        folder_app(app.backup)
        (app.backup / "books").mkdir()
        (app.backup / "books" / "t.json").write_text("{}")
        app.staged.mkdir()
        (app.staged / "notes.txt").write_text("mine")
        app.work.mkdir()
        (app.work / "family.jpeg").write_bytes(b"jpeg")
        before = self.everything()
        self.assertFalse(app.clean_leftovers())
        app.discard()
        self.assertEqual(self.everything(), before)
        self.assertEqual(app.obstacle(), IN_THE_WAY)

    def test_an_old_copy_that_could_not_be_removed_stands_in_the_way_of_the_next_update(self):
        app = self.linux_app()
        folder_app(app.backup)
        self.assertEqual(app.obstacle(), IN_THE_WAY)

    def test_a_folder_that_holds_more_than_the_app_is_not_replaced(self):
        app = self.linux_app()
        (app.app / "books").mkdir()
        (app.app / "books" / "t.json").write_text("{}")
        self.assertEqual(app.obstacle(), NOT_ALONE)
        self.assertFalse(app.is_app(app.app))

    def test_a_folder_that_lacks_part_of_the_app_is_not_the_app(self):
        home = self.tmp / "home"
        home.mkdir()
        (home / "Reviewer").write_text(OLD_PROGRAM)
        self.assertEqual(LinuxApp(home).obstacle(), NOT_ALONE)
        self.assertFalse(LinuxApp(home).is_app(self.tmp / "missing"))

    def test_on_windows_the_names_of_the_app_are_read_in_any_case(self):
        app = folder_app(self.tmp / "Reviewer", "REVIEWER.EXE")
        (app / CONTENTS).rename(app / "_Internal")
        self.assertTrue(WindowsApp(app).is_app(app))
        self.assertFalse(LinuxApp(app).is_app(app))

    @unittest.skipUnless(POSIX, "links")
    def test_a_link_in_place_of_the_app_or_beside_it_is_not_the_app(self):
        app = self.linux_app()
        app.backup.symlink_to(app.app)
        self.assertFalse(app.is_app(app.backup))
        app.clean_leftovers()
        self.assertTrue(os.path.lexists(app.backup))
        self.assertEqual(app.obstacle(), IN_THE_WAY)

    def test_the_app_is_checked_again_as_it_exits_before_the_helper_is_started(self):
        app = self.linux_app()
        folder_app(app.staged, text=NEW_PROGRAM)
        (app.app / "books").mkdir()
        with mock.patch("subprocess.Popen") as popen:
            app.launch()
        popen.assert_not_called()


@unittest.skipUnless(POSIX, "a macOS bundle's program is a POSIX file")
class MacBundleTest(TempCase):
    def test_a_bundle_is_the_app_when_its_info_names_reviewer(self):
        app = MacApp(mac_bundle(self.tmp / "Reviewer.app"))
        self.assertTrue(app.is_app(app.app))
        self.assertIsNone(app.obstacle())

    def test_another_bundle_is_never_removed(self):
        app = MacApp(mac_bundle(self.tmp / "Reviewer.app"))
        mac_bundle(app.backup, identifier="com.example.other")
        mac_bundle(app.staged, identifier="com.example.other")
        self.assertFalse(app.clean_leftovers())
        self.assertTrue(app.backup.exists() and app.staged.exists())

    def test_a_bundle_of_reviewers_left_beside_the_app_is_removed(self):
        app = MacApp(mac_bundle(self.tmp / "Reviewer.app"))
        mac_bundle(app.backup)
        self.assertFalse(app.clean_leftovers())
        self.assertFalse(app.backup.exists())

    def test_a_running_bundle_that_is_not_reviewers_is_not_replaced(self):
        app = MacApp(mac_bundle(self.tmp / "Reviewer.app", identifier="com.example.other"))
        self.assertEqual(app.obstacle(), READ_ONLY)


class RunningCopiesTest(TempCase):
    def other_copy(self, path: Path) -> subprocess.Popen:
        """Another process holding its place in `path` until its input ends."""
        code = ("import sys; from reviewer.infrastructure.running_copies import RunningCopies; "
                "copies = RunningCopies(sys.argv[1]); print('ready', flush=True); sys.stdin.read()")
        environment = {**os.environ, "PYTHONPATH": str(Path(archives.__file__).parents[2])}
        other = subprocess.Popen([sys.executable, "-c", code, str(path)], stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                 env=environment, text=True)
        self.assertEqual(other.stdout.readline().strip(), "ready")
        return other

    def test_a_copy_is_alone_until_another_starts_and_again_once_it_ends(self):
        path = self.tmp / "locks" / "running.lock"
        copies = RunningCopies(path)
        self.assertTrue(copies.alone())
        other = self.other_copy(path)
        self.assertFalse(copies.alone())
        other.communicate("", timeout=TIMEOUT)
        self.assertTrue(copies.alone())

    def test_a_copy_that_cannot_keep_its_lock_is_never_alone(self):
        (self.tmp / "taken").write_text("a file where the folder should be")
        self.assertFalse(RunningCopies(self.tmp / "taken" / "running.lock").alone())

    def test_while_another_copy_runs_nothing_is_cleaned_and_the_app_does_not_replace_itself(self):
        path = self.tmp / "locks" / "running.lock"
        app = LinuxApp(folder_app(self.tmp / "Reviewer"), RunningCopies(path))
        folder_app(app.staged, text=NEW_PROGRAM)
        other = self.other_copy(path)
        try:
            self.assertFalse(app.clean_leftovers())
            self.assertTrue(app.staged.exists())
            self.assertEqual(app.obstacle(), OTHER_COPY)
            with mock.patch("subprocess.Popen") as popen:
                app.launch()
            popen.assert_not_called()
        finally:
            other.communicate("", timeout=TIMEOUT)
        self.assertTrue(app.clean_leftovers())
        self.assertFalse(app.staged.exists())

    def test_each_place_the_app_runs_from_has_a_lock_of_its_own(self):
        locks = self.tmp / "locks"
        first = installer_for(True, str(self.tmp / "a" / "Reviewer" / "Reviewer"), LINUX, locks)
        second = installer_for(True, str(self.tmp / "b" / "Reviewer" / "Reviewer"), LINUX, locks)
        self.assertTrue(first._copies.alone() and second._copies.alone())
        self.assertEqual(len(list(locks.iterdir())), 2)


class HelperCommandTest(unittest.TestCase):
    @unittest.skipUnless(POSIX, "POSIX paths")
    def test_the_mac_helper_swaps_and_opens_the_app(self):
        app = MacApp(Path("/Applications/Reviewer.app"))
        self.assertEqual(app.helper(42), ["/bin/sh", "-c", SWAP_SCRIPT, HELPER_NAME, "42", "/Applications/Reviewer.app",
                                          "/Applications/.Reviewer.app.update", "/Applications/.Reviewer.app.old",
                                          str(HELPER_WAIT), "/usr/bin/open", "/Applications/Reviewer.app"])

    @unittest.skipUnless(POSIX, "POSIX paths")
    def test_the_linux_helper_swaps_and_runs_the_program(self):
        app = LinuxApp(Path("/opt/Reviewer"))
        self.assertEqual(app.helper(42)[4:], ["42", "/opt/Reviewer", "/opt/.Reviewer.update", "/opt/.Reviewer.old",
                                              str(HELPER_WAIT), "/opt/Reviewer/Reviewer"])

    def test_the_windows_helper_has_the_paths_written_into_it_as_powershell_strings(self):
        app = WindowsApp(Path("/Users/O'Neil’s/Reviewer"))
        command = app.helper(42)
        self.assertEqual(command[1:-1], ["-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-EncodedCommand"])
        script = base64.b64decode(command[-1]).decode("utf-16-le")
        self.assertIn("Get-Process -Id 42 ", script)
        self.assertIn(f"WaitForExit({HELPER_WAIT * 1000})) {{ exit 1 }}", script)
        self.assertIn(f"$app = '{Path('/Users/O' + chr(39) * 2 + 'Neil’’s/Reviewer')}'", script)
        self.assertIn("$program = [System.IO.Path]::Combine($app, 'Reviewer.exe')", script)
        self.assertIn("[System.Diagnostics.Process]::Start($program)", script)
        self.assertNotIn("Remove-Item", script)
        self.assertNotIn("Start-Process", script)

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
        with tempfile.TemporaryDirectory() as tmp:
            app = LinuxApp(folder_app(Path(tmp) / "Reviewer"))
            folder_app(app.staged, text=NEW_PROGRAM)
            with mock.patch("subprocess.Popen") as popen:
                app.launch()
        (command,), options = popen.call_args
        self.assertEqual(command, app.helper(os.getpid()))
        self.assertEqual((options["start_new_session"], options["cwd"], options["stdin"]), (True, "/", subprocess.DEVNULL))
        self.assertEqual(options["env"]["PYINSTALLER_RESET_ENVIRONMENT"], "1")


# A folder name that quoting gets wrong: spaces, an apostrophe, brackets (wildcards to PowerShell) and Cyrillic.
AWKWARD = "Ann O'Neil [work] Олена"
WINDOWS_START = "start.cmd"  # in _internal: the program the Windows helper starts in place of Reviewer.exe


class SwapScriptTest(TempCase):
    """The helper run as the app runs it, in a folder of an awkward name, against a dummy app whose
    program writes which version it is to a marker file, and a process that ends when the test
    says in place of the app's: SWAP_SCRIPT on macOS and Linux (both layouts), the PowerShell
    helper on Windows."""

    def dummy(self, layout: str):
        """The app and its staged new version, laid out as on `layout`, in a folder of their own:
        (installer, program)."""
        self.place = self.tmp / layout / AWKWARD
        self.place.mkdir(parents=True)
        self.marker = self.tmp / layout / "started"
        if layout == WINDOWS:
            copy = WindowsApp(self.place / "Reviewer")
            for folder, version in ((copy.app, "old"), (copy.staged, "new")):
                folder_app(folder, "Reviewer.exe", "not a program")
                (folder / CONTENTS / WINDOWS_START).write_text(f'@echo {version}> "%MARKER%"\r\n')
            return copy, copy.app / CONTENTS / WINDOWS_START
        if layout == MAC:
            copy = MacApp(self.place / "Reviewer.app")
            mac_bundle(copy.app, OLD_PROGRAM)
            mac_bundle(copy.staged, NEW_PROGRAM)
            return copy, copy.app / "Contents" / "MacOS" / "Reviewer"
        copy = LinuxApp(self.place / "Reviewer")
        folder_app(copy.app, text=OLD_PROGRAM)
        folder_app(copy.staged, text=NEW_PROGRAM)
        return copy, copy.app / "Reviewer"

    def command(self, copy, program: Path, pid: int) -> list[str]:
        """The app's own helper command; on macOS and Linux with the program run in place of
        `open` (which would start a real app), on Windows the dummy's start.cmd for Reviewer.exe."""
        if isinstance(copy, WindowsApp):
            return copy.helper(pid, str(Path(CONTENTS) / WINDOWS_START))
        return copy.helper(pid)[:9] + [str(program)]

    def environment(self, path: str | None = None) -> dict:
        if os.name == "nt":
            return {**os.environ, "MARKER": str(self.marker)}
        return {"MARKER": str(self.marker), "PATH": path or os.environ["PATH"]}

    def app_process(self) -> subprocess.Popen:
        return subprocess.Popen([sys.executable, "-c", "import sys; sys.stdin.read()"], stdin=subprocess.PIPE)

    def started(self) -> str | None:
        for _ in range(TIMEOUT * 20):
            if self.marker.exists() and self.marker.read_text().strip():
                return self.marker.read_text().strip()
            time.sleep(0.05)
        return None

    def run_helper(self, copy, program: Path, path: str | None = None, during=None, starts: bool = True) -> str | None:
        """The helper run for a process that ends when the test says: which version it started
        (unless it `starts` none). `during` is run once the process has ended, while the helper works."""
        process = self.app_process()
        helper = subprocess.Popen(self.command(copy, program, process.pid), env=self.environment(path))
        time.sleep(0.5)
        self.assertIsNone(helper.poll(), "the helper waits for the app's process to end")
        self.assertTrue(copy.staged.exists())
        process.communicate(b"", timeout=TIMEOUT)  # the process ends, and is reaped: no longer there at all
        if during is not None:
            during()
        helper.wait(TIMEOUT * 2)
        return self.started() if starts else None

    def layouts(self) -> tuple[str, ...]:
        return (WINDOWS,) if os.name == "nt" else (LINUX, MAC)

    def test_the_new_app_takes_the_old_ones_place_and_starts(self):
        for layout in self.layouts():
            with self.subTest(layout):
                copy, program = self.dummy(layout)
                self.assertEqual(self.run_helper(copy, program), "new")
                self.assertTrue(copy.is_app(copy.app) and copy.is_app(copy.backup))
                self.assertFalse(copy.staged.exists())

    def test_the_first_start_of_the_new_version_removes_the_old_one(self):
        for layout in self.layouts():
            with self.subTest(layout):
                copy, program = self.dummy(layout)
                self.assertEqual(self.run_helper(copy, program), "new")
                self.assertTrue(copy.backup.exists())
                started = type(copy)(copy.app)
                self.assertFalse(started.clean_leftovers())
                self.assertFalse(os.path.lexists(copy.backup))
                self.assertIsNone(started.obstacle())

    def test_a_leftover_backup_stops_the_swap_and_is_not_moved_into(self):
        for layout in self.layouts():
            with self.subTest(layout):
                copy, program = self.dummy(layout)
                copy.backup.mkdir()
                (copy.backup / "old leftover").write_text("x")
                self.assertEqual(self.run_helper(copy, program), "old")
                self.assertEqual(sorted(path.name for path in copy.backup.iterdir()), ["old leftover"])
                self.assertTrue(copy.staged.exists())

    def test_without_a_staged_app_nothing_is_moved_and_the_old_one_starts(self):
        for layout in self.layouts():
            with self.subTest(layout):
                copy, program = self.dummy(layout)
                shutil.rmtree(copy.staged)
                self.assertEqual(self.run_helper_for_ended(copy, program), "old")
                self.assertFalse(copy.backup.exists())

    def run_helper_for_ended(self, copy, program: Path) -> str | None:
        ended = self.app_process()
        ended.communicate(b"", timeout=TIMEOUT)
        subprocess.run(self.command(copy, program, ended.pid), env=self.environment(), timeout=TIMEOUT * 2)
        return self.started()

    def test_a_helper_whose_app_does_not_end_gives_up_and_changes_nothing(self):
        for layout in self.layouts():
            with self.subTest(layout):
                copy, program = self.dummy(layout)
                process = self.app_process()
                try:
                    with mock.patch("reviewer.infrastructure.installers.HELPER_WAIT", 1):
                        command = self.command(copy, program, process.pid)
                    helper = subprocess.run(command, env=self.environment(), timeout=TIMEOUT)
                finally:
                    process.communicate(b"", timeout=TIMEOUT)
                self.assertNotEqual(helper.returncode, 0)
                self.assertTrue(copy.is_app(copy.app) and copy.staged.exists())
                self.assertFalse(copy.backup.exists() or self.marker.exists())

    @unittest.skipUnless(POSIX, "an mv that fails stands in for a disk that fails")
    def test_when_the_new_app_cannot_be_put_in_place_the_old_one_is_put_back_and_started(self):
        copy, program = self.dummy(LINUX)
        tools = self.tmp / "tools"
        tools.mkdir()
        # An mv that cannot move the staged app, as on a disk that fails at that moment.
        (tools / "mv").write_text(f"#!/bin/sh\nif [ \"$1\" = \"{copy.staged}\" ]; then exit 1; fi\nexec {shutil.which('mv')} \"$@\"\n")
        (tools / "mv").chmod(0o755)
        self.assertEqual(self.run_helper(copy, program, path=f"{tools}:{os.environ['PATH']}"), "old")
        self.assertEqual(program.read_text(), OLD_PROGRAM)
        self.assertTrue(copy.staged.exists())
        self.assertFalse(copy.backup.exists())

    @unittest.skipUnless(POSIX, "an mv that fails stands in for a disk that fails")
    def test_the_old_app_is_never_put_back_into_something_that_took_its_place(self):
        copy, program = self.dummy(LINUX)
        tools = self.tmp / "tools"
        tools.mkdir()
        # An mv that, moving the staged app, finds the app's place taken.
        (tools / "mv").write_text(f"#!/bin/sh\nif [ \"$1\" = \"{copy.staged}\" ]; then mkdir \"$2\"; exit 1; fi\n"
                                  f"exec {shutil.which('mv')} \"$@\"\n")
        (tools / "mv").chmod(0o755)
        self.run_helper(copy, program, path=f"{tools}:{os.environ['PATH']}", starts=False)
        self.assertEqual(list(copy.app.iterdir()), [])
        self.assertTrue(copy.is_app(copy.backup))

    @unittest.skipUnless(os.name == "nt", "a file held open keeps a folder from moving on Windows only")
    def test_a_new_app_held_for_a_moment_is_put_in_place_once_it_is_let_go(self):
        copy, program = self.dummy(WINDOWS)
        held = (copy.staged / CONTENTS / "scanned.dll").open("w")

        def let_go_soon():
            time.sleep(2)
            held.close()

        self.assertEqual(self.run_helper(copy, program, during=let_go_soon), "new")
        self.assertTrue(copy.is_app(copy.backup))

    @unittest.skipUnless(os.name == "nt", "a file held open keeps a folder from moving on Windows only")
    def test_a_new_app_that_cannot_be_moved_leaves_the_old_one_in_place_and_started(self):
        copy, program = self.dummy(WINDOWS)
        held = (copy.staged / CONTENTS / "scanned.dll").open("w")
        try:
            self.assertEqual(self.run_helper(copy, program), "old")
        finally:
            held.close()
        self.assertFalse(copy.backup.exists())
        self.assertTrue(copy.staged.exists())


@unittest.skipUnless(sys.platform == "darwin", "hdiutil and ditto are macOS's")
class MacStageTest(TempCase):
    def dmg_of(self, copy: MacApp) -> Path:
        dmg = copy.download_path("Reviewer-1.2.0-macos-universal.dmg")
        subprocess.run(["hdiutil", "create", "-quiet", "-volname", "Reviewer", "-srcfolder", str(self.tmp / "dmg"),
                        "-format", "UDRO", "-ov", str(dmg)], check=True, timeout=120)
        return dmg

    def test_the_app_is_copied_out_of_the_dmg_with_its_links_and_permissions(self):
        source = mac_bundle(self.tmp / "dmg" / "Reviewer.app", NEW_PROGRAM) / "Contents"
        (source / "Frameworks").mkdir()
        (source / "Frameworks" / "Current").symlink_to("../MacOS")
        (self.tmp / "dmg" / "Applications").symlink_to("/Applications")
        copy = MacApp(mac_bundle(self.tmp / "installed" / "Reviewer.app"))
        dmg = self.dmg_of(copy)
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
        mac_bundle(self.tmp / "dmg" / "Reviewer.app", identifier="com.example.other")
        copy = MacApp(mac_bundle(self.tmp / "installed" / "Reviewer.app"))
        with self.assertRaises(InstallFailed):
            copy.stage(self.dmg_of(copy))
        self.assertEqual(sorted(path.name for path in copy.app.parent.iterdir()), ["Reviewer.app"])


if __name__ == "__main__":
    unittest.main()
