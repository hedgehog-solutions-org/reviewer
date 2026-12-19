"""Where the use cases get their adapters: the one place that knows both."""
import platform
import sys
import threading
from pathlib import Path

from reviewer.application.accounts import Accounts
from reviewer.application.downloads import Downloads
from reviewer.application.library import Library
from reviewer.application.local_search import LocalSearch
from reviewer.application.publishing import finish_locally
from reviewer.application.repository_messages import RepositoryMessages
from reviewer.application.session import Session
from reviewer.application.settings import Settings
from reviewer.application.syncing import Syncing
from reviewer.application.updating import Updating
from reviewer.domain.preferences import BUILT_IN_ADDRESS
from reviewer.infrastructure.book_folders import DoneFiles, FolderLookup, NewBookFolders, ScanFiles, SyncFiles, TranscriptFiles
from reviewer.infrastructure.clock import SystemClock
from reviewer.infrastructure.github_releases import GitHubReleases, HttpDownloader
from reviewer.infrastructure.http_repository import HttpRepository, normalise_address
from reviewer.infrastructure.installers import installer_for, this_system
from reviewer.infrastructure.preferences_file import PreferencesFile, default_path
from reviewer.infrastructure.tokens_file import TokensFile
from reviewer.version import VERSION


def open_library(root: Path, clock=None, accounts: Accounts | None = None) -> Library:
    """The books under `root`, on disk. OSError when the folder cannot be read. With
    `accounts`, a change saved under an account other than the one a book's copy is of is
    that account's own."""
    clock = clock or SystemClock()
    return Library(TranscriptFiles(root, clock.stamp), DoneFiles(), ScanFiles(), clock, SyncFiles(),
                   _signed_in_id(accounts) if accounts is not None else None)


def _signed_in_id(accounts: Accounts):
    def signed_in(address: str) -> str | None:
        account = accounts.signed_in(address)
        return account["id"] if account and isinstance(account.get("id"), str) else None
    return signed_in


def load_settings(path: Path | None = None) -> Settings:
    return Settings(PreferencesFile(path or default_path()))


def build_session(settings: Settings, desktop: bool = False, clock=None, accounts: Accounts | None = None,
                  updates: bool = False) -> Session:
    """The open folder. A publication cut short in it, to a repository of `accounts`, is
    finished as far as it can be without the repository when it is opened. `updates`: the
    server is given an Updating (build_updating), which the page may ask."""
    opened = (lambda library: finish_locally(library, accounts.is_listed)) if accounts is not None else None
    return Session(settings, lambda root: open_library(root, clock, accounts), FolderLookup(), desktop=desktop,
                   opened=opened, updates=updates)


def build_accounts(settings: Settings, settings_path: Path | None = None, clock=None,
                   factory=None, built_in_address: str = BUILT_IN_ADDRESS) -> Accounts:
    """The repositories and sessions. The tokens go in `tokens.json` beside the settings file
    (`settings_path`, the default one when None). A test passes the address of its fake as
    `built_in_address`, so that nothing reaches the real built-in repository."""
    tokens = TokensFile((settings_path or default_path()).with_name("tokens.json"))
    return Accounts(settings, factory or HttpRepository, tokens, clock or SystemClock(),
                    normalise_address, built_in_address)


def build_syncing(session: Session, accounts: Accounts, clock=None) -> Syncing:
    """Pulling and pushing the books of the folder `session` has open, through `accounts`.
    Its `lock` is to be the server's, the one the page's edits are made under: make_server
    takes it from there."""
    return Syncing(lambda: session.library, accounts, clock or SystemClock())


def build_downloads(session: Session, accounts: Accounts, lock: threading.Lock) -> Downloads:
    """Searching repositories and downloading their books into folders, which `session` then
    opens. `lock` is the server's (the Syncing's), the one folder switches are made under."""
    return Downloads(accounts, session, FolderLookup(), NewBookFolders(), SyncFiles(), lock)


def build_local_search(session: Session, lock: threading.Lock, clock=None, accounts: Accounts | None = None) -> LocalSearch:
    """Searching the books beneath the recent folders of `session` that belong to no repository,
    and opening one. `lock` is the server's, the one folder switches are made under."""
    return LocalSearch(session, FolderLookup(), lambda root: open_library(root, clock, accounts), lock)


def build_messages(accounts: Accounts, settings: Settings) -> RepositoryMessages:
    """Reading the messages of the repositories `accounts` knows to everyone who uses them, and
    keeping in `settings` which the person has seen."""
    return RepositoryMessages(accounts, settings)


def build_updating(settings: Settings, settings_path: Path | None = None, source=None, downloader=None,
                   installer=None) -> Updating:
    """Learning of a newer release on GitHub, and updating this app to it: the built app
    replaces itself, one run from source only offers the release's page. The files that tell
    the running copies of the app apart are kept beside the settings file (`settings_path`, the
    default one when None). A test gives its own `source`, `downloader` and `installer`; where
    nothing may ask GitHub (the tests, the Playwright server, the built app's smoke test) none
    is built at all."""
    system = this_system()
    locks = (settings_path or default_path()).parent
    return Updating(source or GitHubReleases(), downloader or HttpDownloader(),
                    installer or installer_for(getattr(sys, "frozen", False), sys.executable, system, locks),
                    settings, VERSION, system or "", platform.machine())
