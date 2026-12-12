"""Updating the app (application/updating.py), its requests (interfaces/http/update_api.py) and the
window's restart (interfaces/desktop/bridge.py), with a fake GitHub, downloader and installer:
nothing here reaches the network or replaces anything."""
import hashlib
import json
import sys
import tempfile
import threading
import types
import unittest
import urllib.error
import urllib.request
from pathlib import Path
from unittest import mock

from fixtures import make_settings
from reviewer.application.session import Session
from reviewer.application.updating import (
    AVAILABLE,
    DOWNLOADING,
    FAILED,
    INSTALL,
    INSTALLING,
    NO_BUILD,
    NONE,
    NOT_REPLACED,
    OTHER_COPY,
    READ_ONLY,
    READY,
    UNREACHABLE,
    Cancelled,
    InstallFailed,
    Updating,
)
from reviewer.composition import build_session, build_updating
from reviewer.domain.updates import LINUX, MISMATCH, NO_DIGEST
from reviewer.interfaces.http.server import make_server
from test_updates import LATEST, file_of, latest

TIMEOUT = 30
RUNNING = "1.1.0"
CONTENT = b"the new app, packed" * 100
CONTENT_DIGEST = hashlib.sha256(CONTENT).hexdigest()
LINUX_FILE = "Reviewer-1.2.0-linux-x64.tar.gz"
NEWER = object()  # the latest release, newer than the running app, with a file for Linux


def release_with(content: bytes = CONTENT, digest: object = None, **changes) -> dict:
    """The latest release, its Linux file `content` long and of its digest (or `digest`)."""
    sha = f"sha256:{hashlib.sha256(content).hexdigest()}" if digest is None else digest
    return latest(assets=[file_of(LINUX_FILE, size=len(content), digest=sha)], **changes)


class FakeSource:
    def __init__(self, answer):
        self.answer = answer
        self.asked = 0

    def latest(self):
        self.asked += 1
        return self.answer


class FakeDownloader:
    """Writes `content` in four pieces; `between` is waited on before each piece but the first."""

    def __init__(self, content: bytes = CONTENT, failure: Exception | None = None, between: threading.Event | None = None):
        self.content = content
        self.failure = failure
        self.between = between
        self.asked = []
        self.started = threading.Event()

    def download(self, url, size, target, progress, cancelled):
        self.asked.append((url, size, target))
        if self.failure is not None:
            raise self.failure
        piece = len(self.content) // 4 + 1
        with target.open("wb") as file:
            for start in range(0, len(self.content), piece):
                if start and self.between is not None:
                    self.started.set()
                    self.between.wait(TIMEOUT)
                if cancelled():
                    raise Cancelled
                file.write(self.content[start:start + piece])
                progress(min(start + piece, len(self.content)))
        return len(self.content), hashlib.sha256(self.content).hexdigest()


class FakeInstaller:
    def __init__(self, folder: Path, obstacle: str | None = None, left_staged: bool = False, failure: Exception | None = None):
        self.folder = folder
        self._obstacle = obstacle
        self.left_staged = left_staged
        self.failure = failure
        self.staged: list[bytes] = []
        self.discarded = 0
        self.launched = 0
        self.cleaned = 0

    def obstacle(self):
        return self._obstacle

    def download_path(self, name):
        return self.folder / name

    def stage(self, archive):
        if self.failure is not None:
            raise self.failure
        self.staged.append(archive.read_bytes())

    def discard(self):
        self.discarded += 1

    def launch(self):
        self.launched += 1

    def clean_leftovers(self):
        self.cleaned += 1
        return self.left_staged


class UpdatingCase(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.tmp = Path(tmp.name)
        self.settings = make_settings(self.tmp / "settings.json")

    def updating(self, answer=NEWER, downloader=None, installer=None, machine="x86_64", running=RUNNING):
        self.source = FakeSource(release_with() if answer is NEWER else answer)
        self.downloader = downloader or FakeDownloader()
        self.installer = installer or FakeInstaller(self.tmp)
        return Updating(self.source, self.downloader, self.installer, self.settings, running, LINUX, machine)

    def offered(self, **kwargs) -> Updating:
        updating = self.updating(**kwargs)
        self.assertEqual(updating.check()["status"], AVAILABLE)
        return updating

    def updated(self, updating: Updating) -> dict:
        self.assertTrue(updating.begin())
        updating.download()
        return updating.state()


class CheckTest(UpdatingCase):
    def test_a_newer_release_is_offered_with_its_notes_and_page(self):
        state = self.updating().check()
        self.assertEqual(state, {
            "running": RUNNING, "status": AVAILABLE,
            "release": {"version": "1.2.0", "notes": LATEST["body"].replace("\r\n", "\n"),
                        "page": "https://github.com/hedgehog-solutions-org/reviewer/releases/tag/v1.2.0"},
            "skipped": False, "obstacle": None, "problem": None, "progress": {"received": 0, "total": 0}})

    def test_the_release_is_asked_for_once_a_run(self):
        updating = self.updating()
        first = updating.check()
        self.assertEqual(updating.check(), first)
        self.assertEqual(self.source.asked, 1)

    def test_nothing_is_offered_before_the_check_or_without_a_newer_release(self):
        self.assertEqual(self.updating().state()["status"], NONE)
        for answer in (None, {"message": "API rate limit exceeded"}, release_with(draft=True),
                       release_with(prerelease=True), release_with(tag_name="v1.1.0", html_url=LATEST["html_url"][:-6] + "v1.1.0"),
                       release_with(tag_name="v1.0.9", html_url=LATEST["html_url"][:-6] + "v1.0.9")):
            state = self.updating(answer=answer).check()
            self.assertEqual((state["status"], state["release"]), (NONE, None), answer)

    def test_a_newer_minor_number_is_newer_however_it_is_written(self):
        answer = release_with(tag_name="v1.10.0", html_url=LATEST["html_url"][:-6] + "v1.10.0")
        self.assertEqual(self.updating(answer=answer, running="1.9.0").check()["release"]["version"], "1.10.0")

    def test_what_an_earlier_update_left_is_taken_away_at_the_check(self):
        self.updating(answer={}).check()
        self.assertEqual(self.installer.cleaned, 1)

    def test_an_update_staged_and_not_put_in_place_last_time_is_said_with_the_release(self):
        state = self.updating(installer=FakeInstaller(self.tmp, left_staged=True)).check()
        self.assertEqual((state["status"], state["problem"]), (FAILED, NOT_REPLACED))

    def test_a_copy_that_cannot_replace_itself_says_why(self):
        state = self.updating(installer=FakeInstaller(self.tmp, obstacle=READ_ONLY)).check()
        self.assertEqual((state["status"], state["obstacle"]), (AVAILABLE, READ_ONLY))

    def test_a_release_without_a_build_for_this_system_cannot_be_installed(self):
        self.assertEqual(self.updating(machine="aarch64").check()["obstacle"], NO_BUILD)


class SkipTest(UpdatingCase):
    def test_a_skipped_version_is_kept_in_the_preferences_and_said(self):
        self.assertTrue(self.offered().skip("1.2.0")["skipped"])
        self.assertEqual(make_settings(self.tmp / "settings.json").skipped, "1.2.0")
        self.assertTrue(self.updating().check()["skipped"])

    def test_a_newer_release_than_the_skipped_one_is_offered_again(self):
        self.settings.skip("1.2.0")
        answer = release_with(tag_name="v1.3.0", html_url=LATEST["html_url"][:-6] + "v1.3.0")
        state = self.updating(answer=answer).check()
        self.assertEqual((state["release"]["version"], state["skipped"]), ("1.3.0", False))

    def test_only_the_release_offered_can_be_skipped(self):
        with self.assertRaises(ValueError):
            self.offered().skip("1.3.0")
        with self.assertRaises(ValueError):
            self.updating().skip("1.2.0")
        self.assertEqual(self.settings.skipped, "")


class DownloadTest(UpdatingCase):
    def test_the_file_is_downloaded_checked_and_staged(self):
        updating = self.offered()
        state = self.updated(updating)
        self.assertEqual((state["status"], state["problem"]), (READY, None))
        self.assertEqual(state["progress"], {"received": len(CONTENT), "total": len(CONTENT)})
        self.assertEqual(self.downloader.asked, [(LATEST["assets"][2]["browser_download_url"], len(CONTENT), self.tmp / LINUX_FILE)])
        self.assertEqual(self.installer.staged, [CONTENT])

    def test_nothing_starts_without_a_release_that_can_be_installed(self):
        self.assertFalse(self.updating().begin())
        updating = self.updating(installer=FakeInstaller(self.tmp, obstacle=READ_ONLY))
        updating.check()
        self.assertFalse(updating.begin())
        updating = self.updating(machine="aarch64")
        updating.check()
        self.assertFalse(updating.begin())
        self.assertEqual(self.downloader.asked, [])

    def test_an_update_asks_again_whether_this_copy_can_replace_itself(self):
        updating = self.offered()
        self.installer._obstacle = OTHER_COPY
        self.assertFalse(updating.begin())
        self.assertEqual(updating.state()["obstacle"], OTHER_COPY)
        self.installer._obstacle = None
        self.assertTrue(updating.begin())

    def test_a_place_for_the_download_that_cannot_be_had_is_a_failure_to_install(self):
        updating = self.offered()
        self.installer.download_path = mock.Mock(side_effect=InstallFailed("not the app's"))
        state = self.updated(updating)
        self.assertEqual((state["status"], state["problem"]), (FAILED, INSTALL))

    def test_one_download_at_a_time(self):
        updating = self.offered()
        self.assertTrue(updating.begin())
        self.assertEqual(updating.state()["status"], DOWNLOADING)
        self.assertFalse(updating.begin())

    def test_a_file_the_release_gives_no_digest_of_is_not_even_downloaded(self):
        updating = self.offered(answer=latest(assets=[file_of(LINUX_FILE, size=len(CONTENT), digest=None)]))
        state = self.updated(updating)
        self.assertEqual((state["status"], state["problem"]), (FAILED, NO_DIGEST))
        self.assertEqual(self.downloader.asked, [])

    def test_a_file_that_is_not_the_one_described_is_refused_and_taken_away(self):
        for answer, content in ((release_with(digest="sha256:" + "0" * 64), CONTENT), (release_with(), CONTENT[:-1]),
                                (release_with(), CONTENT + b"!")):
            installer = FakeInstaller(self.tmp)
            state = self.updated(self.offered(answer=answer, downloader=FakeDownloader(content), installer=installer))
            self.assertEqual((state["status"], state["problem"]), (FAILED, MISMATCH))
            self.assertEqual((installer.staged, installer.discarded), ([], 1))

    def test_a_download_that_breaks_off_is_said(self):
        state = self.updated(self.offered(downloader=FakeDownloader(failure=OSError("no network"))))
        self.assertEqual((state["status"], state["problem"]), (FAILED, UNREACHABLE))
        self.assertEqual(self.installer.discarded, 1)

    def test_a_cancelled_download_is_taken_away_and_the_release_offered_again(self):
        between = threading.Event()
        updating = self.offered(downloader=FakeDownloader(between=between))
        self.assertTrue(updating.begin())
        worker = threading.Thread(target=updating.download)
        worker.start()
        self.assertTrue(self.downloader.started.wait(TIMEOUT))
        self.assertEqual(updating.state()["status"], DOWNLOADING)
        self.assertGreater(updating.state()["progress"]["received"], 0)
        self.assertEqual(updating.cancel()["status"], DOWNLOADING)
        between.set()
        worker.join(TIMEOUT)
        self.assertEqual(updating.state()["status"], AVAILABLE)
        self.assertEqual((self.installer.staged, self.installer.discarded), ([], 1))
        self.assertTrue(updating.begin())

    def test_an_app_that_cannot_be_staged_is_said_and_taken_away(self):
        for failure in (InstallFailed("no Reviewer.app in the dmg"), OSError("disk full")):
            installer = FakeInstaller(self.tmp, failure=failure)
            state = self.updated(self.offered(installer=installer))
            self.assertEqual((state["status"], state["problem"]), (FAILED, INSTALL))
            self.assertEqual(installer.discarded, 1)

    def test_a_failure_nobody_foresaw_ends_the_download_as_failed(self):
        updating = self.offered(downloader=FakeDownloader(failure=RuntimeError("a bug")))
        self.assertTrue(updating.begin())
        with self.assertRaises(RuntimeError):
            updating.download()
        self.assertEqual((updating.state()["status"], updating.state()["problem"]), (FAILED, INSTALL))
        self.assertEqual(self.installer.discarded, 1)

    def test_after_a_failure_the_update_can_be_tried_again(self):
        updating = self.offered(downloader=FakeDownloader(failure=OSError("no network")))
        self.updated(updating)
        self.downloader.failure = None
        self.assertEqual(self.updated(updating)["status"], READY)

    def test_the_state_says_installing_while_the_app_is_staged(self):
        seen = []
        installer = FakeInstaller(self.tmp)
        updating = self.offered(installer=installer)
        installer.stage = lambda archive: seen.append(updating.state()["status"])
        self.updated(updating)
        self.assertEqual(seen, [INSTALLING])


class CancelTest(UpdatingCase):
    def staging_held(self) -> tuple[Updating, threading.Event, threading.Event, threading.Thread]:
        """An update whose staging waits for the test: (updating, staging began, let it go on, worker)."""
        updating = self.offered()
        began, go_on = threading.Event(), threading.Event()

        def stage(archive):
            began.set()
            go_on.wait(TIMEOUT)

        self.installer.stage = stage
        self.assertTrue(updating.begin())
        worker = threading.Thread(target=updating.download)
        worker.start()
        self.assertTrue(began.wait(TIMEOUT))
        return updating, began, go_on, worker

    def test_a_cancel_after_the_download_ended_is_taken_until_the_new_app_is_ready(self):
        updating, _, go_on, worker = self.staging_held()
        self.assertEqual(updating.state()["status"], INSTALLING)
        updating.cancel()
        go_on.set()
        worker.join(TIMEOUT)
        self.assertEqual(updating.state()["status"], AVAILABLE)
        self.assertEqual(self.installer.discarded, 1)

    def test_a_new_app_ready_is_cancelled_until_the_app_is_asked_to_restart_into_it(self):
        updating = self.offered()
        self.updated(updating)
        self.assertEqual(updating.cancel()["status"], AVAILABLE)
        self.assertEqual(self.installer.discarded, 1)
        self.assertFalse(updating.restart())
        self.updated(updating)
        self.assertTrue(updating.restart())
        self.assertEqual(updating.cancel()["status"], READY)

    def test_a_copy_that_can_no_longer_replace_itself_once_staged_offers_the_page_instead(self):
        updating, _, go_on, worker = self.staging_held()
        self.installer._obstacle = OTHER_COPY
        go_on.set()
        worker.join(TIMEOUT)
        state = updating.state()
        self.assertEqual((state["status"], state["obstacle"]), (AVAILABLE, OTHER_COPY))
        self.assertEqual(self.installer.discarded, 1)
        self.assertFalse(updating.begin())


class RestartTest(UpdatingCase):
    def test_the_new_app_is_put_in_place_as_the_app_exits_when_the_person_asked(self):
        updating = self.offered()
        self.updated(updating)
        self.assertTrue(updating.restart())
        updating.exiting()
        self.assertEqual((self.installer.launched, self.installer.discarded), (1, 0))

    def test_a_new_app_the_person_did_not_restart_into_is_taken_away_as_the_app_exits(self):
        updating = self.offered()
        self.updated(updating)
        updating.exiting()
        self.assertEqual((self.installer.launched, self.installer.discarded), (0, 1))

    def test_there_is_no_restart_before_the_new_app_is_ready(self):
        updating = self.offered()
        self.assertFalse(updating.restart())
        updating.exiting()
        self.assertEqual(self.installer.launched, 0)


class UpdateApiTest(UpdatingCase):
    def setUp(self):
        super().setUp()
        self.downloader = FakeDownloader()
        self.installer = FakeInstaller(self.tmp)
        self.source = FakeSource(release_with())
        updating = build_updating(self.settings, source=self.source, downloader=self.downloader, installer=self.installer)
        # The release's Linux file is the one this system takes, whatever runs the test, and the
        # release is newer than the app, whatever version the app has by now.
        updating._system, updating._machine, updating._running = LINUX, "x86_64", RUNNING
        self.serve(build_session(self.settings, updates=True), updating)

    def serve(self, session: Session, updating: Updating | None):
        server = make_server(session, 0, updating=updating)
        self.base = f"http://127.0.0.1:{server.server_address[1]}"
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)

    def json(self, method, path, body=None):
        data = None if body is None else json.dumps(body).encode()
        request = urllib.request.Request(self.base + path, data=data, method=method)
        try:
            with urllib.request.urlopen(request, timeout=TIMEOUT) as response:
                return response.status, json.loads(response.read())
        except urllib.error.HTTPError as error:
            return error.code, json.loads(error.read())

    def test_the_page_is_told_that_it_may_ask_for_updates(self):
        self.assertTrue(self.json("GET", "/api/state")[1]["updates"])

    def test_the_state_never_asks_github_and_the_check_asks_once(self):
        self.assertEqual(self.json("GET", "/api/update")[1]["status"], NONE)
        self.assertEqual(self.source.asked, 0)
        self.assertEqual(self.json("POST", "/api/update/check")[1]["status"], AVAILABLE)
        self.assertEqual(self.json("POST", "/api/update/check")[1]["status"], AVAILABLE)
        self.assertEqual(self.source.asked, 1)

    def test_a_version_is_skipped(self):
        self.json("POST", "/api/update/check")
        self.assertEqual(self.json("POST", "/api/update/skip", {"version": "1.2.0"})[1]["skipped"], True)
        for body in ({"version": "1.3.0"}, {"version": 1}, {}, ["1.2.0"]):
            self.assertEqual(self.json("POST", "/api/update/skip", body), (400, {"error": "malformed request"}), body)

    def test_a_download_runs_in_the_background_and_its_state_is_asked_for(self):
        self.json("POST", "/api/update/check")
        status, state = self.json("POST", "/api/update/download")
        self.assertEqual((status, state["status"]), (200, DOWNLOADING))
        for _ in range(TIMEOUT * 20):
            if self.json("GET", "/api/update")[1]["status"] == READY:
                break
            threading.Event().wait(0.05)
        self.assertEqual(self.json("GET", "/api/update")[1]["status"], READY)
        self.assertEqual(self.installer.staged, [CONTENT])

    def test_there_is_nothing_to_download_before_a_release_is_offered(self):
        self.assertEqual(self.json("POST", "/api/update/download"), (409, {"error": "there is no update to download"}))

    def test_a_download_can_be_cancelled(self):
        self.downloader.between = threading.Event()
        self.json("POST", "/api/update/check")
        self.json("POST", "/api/update/download")
        self.assertTrue(self.downloader.started.wait(TIMEOUT))
        self.assertEqual(self.json("POST", "/api/update/cancel")[0], 200)
        self.downloader.between.set()
        for _ in range(TIMEOUT * 20):
            if self.json("GET", "/api/update")[1]["status"] == AVAILABLE:
                break
            threading.Event().wait(0.05)
        self.assertEqual(self.json("GET", "/api/update")[1]["status"], AVAILABLE)

    def test_other_requests_are_not_found(self):
        for method, path in (("PUT", "/api/update"), ("GET", "/api/update/check"), ("POST", "/api/update/restart"),
                             ("POST", "/api/update/check/again")):
            self.assertEqual(self.json(method, path)[0], 404, path)

    def test_a_server_without_updates_says_so_and_has_no_such_requests(self):
        self.serve(build_session(self.settings), None)
        self.assertFalse(self.json("GET", "/api/state")[1]["updates"])
        self.assertEqual(self.json("POST", "/api/update/check")[0], 404)
        self.assertEqual(self.source.asked, 0)


class BridgeRestartTest(UpdatingCase):
    """The window's restart, with pywebview (not needed by the tests) stood in for."""

    def bridge(self, updating):
        webview = types.ModuleType("webview")
        webview.FileDialog = types.SimpleNamespace(FOLDER=0)
        dom = types.ModuleType("webview.dom")
        dom.DOMEventHandler = object
        with mock.patch.dict(sys.modules, {"webview": webview, "webview.dom": dom}):
            sys.modules.pop("reviewer.interfaces.desktop.bridge", None)
            from reviewer.interfaces.desktop.bridge import Bridge
            sys.modules.pop("reviewer.interfaces.desktop.bridge", None)
        bridge = Bridge(updating)
        bridge.close_now = mock.Mock()
        return bridge

    def test_the_window_closes_once_the_new_app_is_ready_and_says_so(self):
        updating = self.offered()
        bridge = self.bridge(updating)
        self.assertFalse(bridge.restart())
        bridge.close_now.assert_not_called()
        self.updated(updating)
        self.assertTrue(bridge.restart())
        bridge.close_now.assert_called_once_with()
        updating.exiting()
        self.assertEqual(self.installer.launched, 1)

    def test_a_window_without_updates_does_not_close(self):
        bridge = self.bridge(None)
        self.assertFalse(bridge.restart())
        bridge.close_now.assert_not_called()

if __name__ == "__main__":
    unittest.main()
