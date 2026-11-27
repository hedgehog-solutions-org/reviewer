"""What the use cases need from the outside world. infrastructure/ holds the adapters
that keep these promises with files on disk; tests may give their own.

A book is addressed through these ports by its folder, a Path that the use cases pass
back and never open themselves.
"""
from pathlib import Path
from typing import Protocol


class Clock(Protocol):
    def today(self) -> str:
        """The day written to createdAt / updatedAt: local time, YYYY-MM-DD."""


class Transcripts(Protocol):
    """The transcripts (t.json) under one root folder."""

    root: Path

    def books(self) -> list[Path]:
        """The folders that hold a transcript, in the order the books are listed."""

    def name(self, folder: Path) -> str:
        """How the book in `folder` is called in the list: its path under the root."""

    def exists(self, folder: Path) -> bool:
        ...

    def read(self, folder: Path) -> tuple[object, str]:
        """The parsed transcript and its version, a token that changes whenever the
        file does. ValueError when the file is not JSON, OSError when it cannot be read."""

    def write(self, folder: Path, book: dict, version: str) -> str:
        """Replace the transcript read at `version` with `book`; return the new version."""


class DoneMarks(Protocol):
    """The records ticked as done, kept beside each transcript."""

    def read(self, folder: Path) -> object:
        """The stored value, or None when there is none or it cannot be read."""

    def write(self, folder: Path, ids: list[str]) -> None:
        ...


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

