"""Updating the app: learning of a newer release once a run, and, when the person asks for it,
downloading it, checking it is the very file the release describes, and having it replace the
running app as the app exits.

Nothing here may delay or break the app: a release that cannot be asked for, or is not
believed, is no update, and says nothing. The person decides: the app only offers.

The page reads the state (`state()`), a dict:

    running    the running version
    status     NONE, AVAILABLE, DOWNLOADING, INSTALLING, READY or FAILED
    release    {version, notes, page} of the newer release, or None
    skipped    whether the person skipped that version
    obstacle   why this copy cannot replace itself (SOURCE, TRANSLOCATED, READ_ONLY, NO_BUILD, NOT_ALONE,
               IN_THE_WAY, OTHER_COPY), or None
    problem    why the update failed (FAILED): UNREACHABLE, NO_DIGEST, MISMATCH, INSTALL, NOT_REPLACED, or None
    progress   {received, total}: the bytes of the download
"""
import threading

from reviewer.application.ports import Downloader, Installer, ReleaseSource
from reviewer.application.settings import Settings
from reviewer.domain.updates import NO_DIGEST, Release, asset_for, download_problem, is_newer, release_from

NONE = "none"
AVAILABLE = "available"
DOWNLOADING = "downloading"
INSTALLING = "installing"
READY = "ready"
FAILED = "failed"

SOURCE = "source"  # run from source, or in a browser: there is no app to replace
TRANSLOCATED = "translocated"  # macOS runs the app from a hidden copy, as it does before it is moved to a folder
READ_ONLY = "read_only"  # the app's folder cannot be written (a mounted dmg, a folder of the system's)
NO_BUILD = "no_build"  # the release has no file for this system
NOT_ALONE = "not_alone"  # the app's folder holds more than the app: replacing the folder would take that too
IN_THE_WAY = "in_the_way"  # beside the app is something of the name an update needs that is not, or could not be, removed
OTHER_COPY = "other_copy"  # another copy of the app is running from the same place

UNREACHABLE = "unreachable"
INSTALL = "install"
NOT_REPLACED = "not_replaced"  # an update was got ready last time, but not put in the app's place
# NO_DIGEST and MISMATCH are the domain's (domain/updates.py).


class Cancelled(Exception):
    """The person cancelled the download."""


class InstallFailed(Exception):
    """The new app could not be taken out of its file, or put beside the running one."""


class Updating:
    def __init__(self, source: ReleaseSource, downloader: Downloader, installer: Installer, settings: Settings,
                 running: str, system: str, machine: str):
        """`running` is this app's version; `system` and `machine` say which of a release's files
        runs here (domain/updates.py)."""
        self._source = source
        self._downloader = downloader
        self._installer = installer
        self._settings = settings
        self._running = running
        self._system = system
        self._machine = machine
        self._lock = threading.Lock()
        self._cancel = threading.Event()
        self._checked = False
        self._release: Release | None = None
        self._status = NONE
        self._obstacle: str | None = None
        self._problem: str | None = None
        self._received = 0
        self._total = 0
        self._restart = False

    def check(self) -> dict:
        """Ask for the latest release, the first time only (once a run), and take away what an
        earlier update left; the state."""
        with self._lock:
            if self._checked:
                return self._state()
            self._checked = True
        left_staged = self._installer.clean_leftovers()
        release = release_from(self._source.latest())
        if release is None or not is_newer(release.version, self._running):
            return self.state()
        obstacle = self._obstacle_now(release)
        with self._lock:
            self._release, self._obstacle = release, obstacle
            self._status, self._problem = (FAILED, NOT_REPLACED) if left_staged else (AVAILABLE, None)
            return self._state()

    def state(self) -> dict:
        with self._lock:
            return self._state()

    def skip(self, version: str) -> dict:
        """Offer `version` no more: a newer one is offered again. ValueError when it is not the
        release offered."""
        release = self._release
        if release is None or version != release.version:
            raise ValueError("not the release offered")
        self._settings.skip(version)
        return self.state()

    def begin(self) -> bool:
        """Start an update of the release offered, which `download` then makes; False, and
        nothing starts, when there is none to make, one is under way, or this copy cannot
        replace itself now (its obstacle, asked again: another copy may have started since)."""
        with self._lock:
            if self._release is None or self._status not in (AVAILABLE, FAILED):
                return False
            release = self._release
        obstacle = self._obstacle_now(release)
        with self._lock:
            self._obstacle = obstacle
            if obstacle is not None or self._status not in (AVAILABLE, FAILED):
                return False
            asset = asset_for(release, self._system, self._machine)
            self._status, self._problem = DOWNLOADING, None
            self._received, self._total = 0, asset.size if asset else 0
            self._cancel.clear()
            return True

    def download(self) -> None:
        """After `begin`: download the file, check it, and stage the new app beside the running
        one. It ends READY, FAILED, or AVAILABLE again when cancelled (a cancel is taken until
        the new app is ready) or when this copy can no longer replace itself; whatever stops
        it, nothing it left is kept but a staged app that is ready."""
        try:
            self._download()
        finally:
            with self._lock:
                broken = self._status in (DOWNLOADING, INSTALLING)
                if broken:
                    self._status, self._problem = FAILED, INSTALL
            if broken:
                self._installer.discard()

    def _download(self) -> None:
        release = self._release
        asset = asset_for(release, self._system, self._machine)
        if asset.sha256 is None:
            return self._fail(NO_DIGEST)
        try:
            target = self._installer.download_path(asset.name)
            size, sha256 = self._downloader.download(asset.url, asset.size, target, self._progressed, self._cancel.is_set)
        except Cancelled:
            return self._back_to_offer()
        except InstallFailed:
            return self._fail(INSTALL)
        except OSError:
            return self._fail(UNREACHABLE)
        problem = download_problem(asset, size, sha256)
        if problem is not None:
            return self._fail(problem)
        if self._cancel.is_set():
            return self._back_to_offer()
        self._set(INSTALLING)
        try:
            self._installer.stage(target)
        except (InstallFailed, OSError):
            return self._fail(INSTALL)
        obstacle = self._obstacle_now(release)
        with self._lock:
            ready = obstacle is None and not self._cancel.is_set()
            if ready:
                self._status = READY
            else:
                self._obstacle = obstacle
        if not ready:
            self._back_to_offer()

    def cancel(self) -> dict:
        """Stop the update under way, until the new app is put in place: a download, the
        staging, or a new app ready that the app has not been asked to restart into; the state."""
        with self._lock:
            if self._status in (DOWNLOADING, INSTALLING):
                self._cancel.set()
            ready = self._status == READY and not self._restart
        if ready:
            self._back_to_offer()
        return self.state()

    def restart(self) -> bool:
        """The person wants the new app now: it is put in place as this one exits (`exiting`).
        False when there is none ready."""
        with self._lock:
            self._restart = self._status == READY
            return self._restart

    def exiting(self) -> None:
        """The app is ending: start the helper that puts the new app in place, if asked to; a new
        app ready that the person did not restart into is taken away (it is not a failed update)."""
        if self._restart:
            self._installer.launch()
        elif self.state()["status"] == READY:
            self._installer.discard()

    def _obstacle_now(self, release: Release) -> str | None:
        obstacle = self._installer.obstacle()
        if obstacle is None and asset_for(release, self._system, self._machine) is None:
            obstacle = NO_BUILD
        return obstacle

    def _back_to_offer(self) -> None:
        """What was downloaded or staged taken away, and the release offered again."""
        self._installer.discard()
        with self._lock:
            self._status, self._problem = AVAILABLE, None
            self._cancel.clear()

    def _progressed(self, received: int) -> None:
        with self._lock:
            self._received = received

    def _set(self, status: str) -> None:
        with self._lock:
            self._status = status

    def _fail(self, problem: str) -> None:
        self._installer.discard()
        with self._lock:
            self._status, self._problem = FAILED, problem

    def _state(self) -> dict:
        release = self._release
        return {
            "running": self._running,
            "status": self._status,
            "release": {"version": release.version, "notes": release.notes, "page": release.page} if release else None,
            "skipped": release is not None and release.version == self._settings.skipped,
            "obstacle": self._obstacle,
            "problem": self._problem,
            "progress": {"received": self._received, "total": self._total},
        }
