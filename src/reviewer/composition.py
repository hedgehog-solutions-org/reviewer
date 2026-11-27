"""Where the use cases get their adapters: the one place that knows both."""
from pathlib import Path

from reviewer.application.library import Library
from reviewer.application.session import Session
from reviewer.application.settings import Settings
from reviewer.infrastructure.book_folders import DoneFiles, FolderLookup, ScanFiles, TranscriptFiles
from reviewer.infrastructure.clock import SystemClock
from reviewer.infrastructure.preferences_file import PreferencesFile, default_path


def open_library(root: Path, clock=None) -> Library:
    """The books under `root`, on disk. OSError when the folder cannot be read."""
    clock = clock or SystemClock()
    return Library(TranscriptFiles(root, clock.stamp), DoneFiles(), ScanFiles(), clock)


def load_settings(path: Path | None = None) -> Settings:
    return Settings(PreferencesFile(path or default_path()))


def build_session(settings: Settings, desktop: bool = False, clock=None) -> Session:
    return Session(settings, lambda root: open_library(root, clock), FolderLookup(), desktop=desktop)
