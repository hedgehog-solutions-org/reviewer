"""What the use cases need from the outside world. infrastructure/ holds the adapters
that keep these promises with files on disk; tests may give their own.

A book is addressed through these ports by its folder, a Path that the use cases pass
back and never open themselves.
"""
from collections.abc import Callable
from datetime import datetime
from pathlib import Path
from typing import Protocol


class Clock(Protocol):
    def now(self) -> datetime:
        """The present moment, in UTC, with its time zone: for when a session ends."""

    def today(self) -> str:
        """The day written to createdAt / updatedAt: local time, YYYY-MM-DD."""


class Transcripts(Protocol):
    """The transcripts under one root folder, one to a book's folder."""

    root: Path

    def books(self) -> list[Path]:
        """The folders that hold a transcript, in the order the books are listed."""

    def name(self, folder: Path) -> str:
        """How the book in `folder` is called in the list: its path under the root."""

    def file_name(self, folder: Path) -> str:
        """What the transcript's file in `folder` is called, for messages about it."""

    def exists(self, folder: Path) -> bool:
        ...

    def read(self, folder: Path) -> tuple[object, str]:
        """The parsed transcript and its version, a token that changes whenever the
        file does. ValueError when the file is not JSON, OSError when it cannot be read."""

    def write(self, folder: Path, book: dict, version: str) -> str:
        """Replace the transcript read at `version` with `book`; return the new version."""

    def version(self, folder: Path) -> str:
        """The version of the transcript in `folder`, without reading it. OSError when there is none."""

    def read_bytes(self, folder: Path) -> tuple[bytes, str]:
        """The transcript's file exactly as it is, and its version."""

    def rename(self, folder: Path, new_name: str) -> None:
        """Give the transcript in `folder` the file name `new_name`, in the same folder; later
        reads and writes go to it. FileExistsError when there is a file of that name."""

    def published_names(self, folder: Path) -> list[str]:
        """The names of the other files in `folder` that are published transcripts (<id>.json
        with that id inside), sorted: a book already there beside the one read."""


class BookFolders(Protocol):
    """Folders a book is put into whole, as one downloaded from a repository is."""

    def books_beneath(self, folder: Path) -> list[Path]:
        """The book folders `folder` opens as (itself, or those beneath it); [] when it cannot be read."""

    def holds_book(self, folder: Path) -> bool:
        """Whether there is a transcript in `folder` itself."""

    def holds_book_files(self, folder: Path) -> bool:
        """Whether `folder` holds what another book from a repository keeps beside its
        transcript (a sync file, a publication's marker)."""

    def holds_books_beneath(self, folder: Path) -> bool:
        """Whether a folder beneath `folder` is a book's, as opening `folder` would find it."""

    def inside_book(self, folder: Path) -> Path | None:
        """The folder above `folder` (below the home folder, on its volume) that holds a
        transcript, of which `folder` is then a part; None when there is none."""

    def taken(self, folder: Path, name: str) -> bool:
        """Whether anything is called `name` in `folder`: a file, a folder, a link."""

    def writable(self, folder: Path) -> bool:
        """Whether a file can be made in `folder`: one is made, and taken away."""

    def create(self, folder: Path, name: str, book: dict) -> None:
        """Write `book` as a new transcript `name` in `folder`, in one step. FileExistsError
        when there is a file of that name; OSError when it cannot be written."""

    def remove(self, folder: Path, name: str) -> None:
        """Take the file `name` out of `folder`, if it is there."""


class DoneMarks(Protocol):
    """The records ticked as done, kept beside each transcript."""

    def read(self, folder: Path) -> object:
        """The stored value, or None when there is none or it cannot be read."""

    def write(self, folder: Path, ids: list[str]) -> None:
        ...


class SyncStore(Protocol):
    """What a book from a repository remembers of it, kept beside its transcript."""

    def read(self, folder: Path) -> object:
        """The stored value, or None when there is none or it cannot be read."""

    def write(self, folder: Path, data: dict) -> None:
        ...

    def remove(self, folder: Path) -> None:
        """Take it away, if it is there."""

    def set_aside(self, folder: Path) -> str:
        """Rename the sync file so that it links the book to nothing, never over another file:
        `.repository.removed.json` (with a number when that is taken). The new name."""

    def exists(self, folder: Path) -> bool:
        """Whether there is a sync file, readable or not."""

    def writable(self, folder: Path) -> bool:
        """Whether it could be written there: a file is made in `folder`, and taken away."""

    def read_mark(self, folder: Path) -> object:
        """The markers of publications whose outcome is not known, or None."""

    def mark_exists(self, folder: Path) -> bool:
        """Whether there is a markers' file, readable or not."""

    def write_mark(self, folder: Path, data: dict) -> None:
        """Keep the markers, in one step."""

    def remove_mark(self, folder: Path) -> None:
        """Take the markers' file away: there is none left."""


class Scans(Protocol):
    def find(self, folder: Path, scan_id: str) -> Path | None:
        """The image in the book's folder whose name, without extension, is `scan_id`."""


class PreferencesStore(Protocol):
    def load(self) -> object:
        """The stored preferences as a parsed value, or None when there are none."""

    def save(self, data: dict) -> None:
        """Keep `data`; a store that cannot be written is ignored, the app goes on."""


class Folders(Protocol):
    """The folders a person opens."""

    def resolve(self, folder: str) -> Path | None:
        """`folder` as an absolute path when it is an existing folder, else None."""

    def exists(self, folder: str) -> bool:
        ...



class Tokens(Protocol):
    """The session each repository gave, by its address: {token, expiresAt, account}.
    Secret: never shown, logged or put in the preferences."""

    path: Path  # where they are kept, for a message

    def get(self, address: str) -> dict | None:
        ...

    def put(self, address: str, session: dict) -> None:
        """Keep it; a store that cannot write to disk keeps it until the app ends."""

    def delete(self, address: str) -> bool:
        """Forget it. False when that could not be made lasting: it is forgotten while the
        app runs, but may be there again after a restart."""


class ReleaseSource(Protocol):
    """Where the app learns of its latest release (GitHub's API)."""

    def latest(self) -> object:
        """The latest release as parsed JSON, unchecked; None when it could not be asked, or did
        not answer with JSON. Never raises: no network or a refusal is no answer."""


class Downloader(Protocol):
    def download(self, url: str, size: int, target: Path, progress: Callable[[int], None],
                 cancelled: Callable[[], bool]) -> tuple[int, str]:
        """The file at `url` written to `target`, at most `size` bytes of it: how many bytes it
        had and their SHA-256 (hex). `progress` is told the bytes received as they come;
        Cancelled (application/updating.py) when `cancelled()` says so; OSError when it could
        not be fetched or written."""


class Installer(Protocol):
    """The running app, replacing itself by a newer copy of it."""

    def obstacle(self) -> str | None:
        """Why this copy cannot replace itself (an obstacle of application/updating.py), or None."""

    def download_path(self, name: str) -> Path:
        """Where the downloaded file `name` is to be put: beside the app, on its volume."""

    def stage(self, archive: Path) -> None:
        """The new app taken out of `archive` and put beside the running one, ready to take
        its place. InstallFailed (application/updating.py) or OSError when it cannot be."""

    def discard(self) -> None:
        """What a download or a stage left beside the app, taken away."""

    def launch(self) -> None:
        """Start the helper that, once this process has ended, puts the staged app in the
        running one's place (keeping the old one until then, and putting it back if that
        fails) and starts it. Called as the app exits."""

    def clean_leftovers(self) -> bool:
        """Take away what an earlier update left beside the app. True when it left a staged
        copy, which means it was not put in place."""
