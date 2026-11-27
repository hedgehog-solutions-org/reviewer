"""Books as folders on disk: a folder of scans with its transcript, t.json, inside it.

Everything written stays inside the book's folder: the transcript, its backups in
.backup, and .done.json, the records the reviewer ticked as done.
"""
import json
import os
import shutil
from pathlib import Path

from reviewer.infrastructure.files import replace_text

TRANSCRIPT = "t.json"
BACKUP_DIR = ".backup"
DONE = ".done.json"
IMAGE_TYPES = {".jpeg": "image/jpeg", ".jpg": "image/jpeg", ".png": "image/png",
               ".webp": "image/webp", ".gif": "image/gif"}


def find_books(root: Path) -> list[Path]:
    """Folders to review: `root` itself if it holds a transcript, else every folder
    under it that does (hidden folders are skipped), sorted by path."""
    root = Path(root)
    if (root / TRANSCRIPT).is_file():
        return [root]
    found = []
    for path in root.rglob(TRANSCRIPT):
        inside = path.relative_to(root).parts[:-1]
        if path.is_file() and not any(part.startswith(".") for part in inside):
            found.append(path.parent)
    return sorted(found, key=lambda p: p.relative_to(root).as_posix())


class TranscriptFiles:
    """The transcripts under one root. The version of a transcript is its modification
    time in nanoseconds. The first write to a book in the life of this object keeps a
    copy of the file as it was, in the book's .backup folder."""

    def __init__(self, root: Path, stamp):
        self.root = Path(root).resolve()
        self._stamp = stamp  # () -> str: the time in a backup's name
        self._backed_up: set[Path] = set()

    def books(self) -> list[Path]:
        return find_books(self.root)

    def name(self, folder: Path) -> str:
        return folder.name if folder == self.root else folder.relative_to(self.root).as_posix()

    def exists(self, folder: Path) -> bool:
        return (folder / TRANSCRIPT).is_file()

    def read(self, folder: Path) -> tuple[object, str]:
        path = folder / TRANSCRIPT
        version = str(path.stat().st_mtime_ns)
        return json.loads(path.read_text(encoding="utf-8")), version

    def write(self, folder: Path, book: dict, version: str) -> str:
        """Replace the transcript in one step, after the session's backup; the new version."""
        path = folder / TRANSCRIPT
        (folder / BACKUP_DIR).mkdir(exist_ok=True)
        if folder not in self._backed_up:
            shutil.copy2(path, folder / BACKUP_DIR / f"t.{self._stamp()}.json")
            self._backed_up.add(folder)

        replace_text(path, json.dumps(book, ensure_ascii=False, indent=2) + "\n",
                     folder / BACKUP_DIR / f"{TRANSCRIPT}.tmp")
        new = path.stat().st_mtime_ns
        if str(new) == version:  # coarse clocks: make sure the version moves
            new += 1
            os.utime(path, ns=(new, new))
        return str(new)


class DoneFiles:
    """The ticks of a book, in .done.json beside its transcript."""

    def read(self, folder: Path) -> object:
        try:
            return json.loads((folder / DONE).read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return None

    def write(self, folder: Path, ids: list[str]) -> None:
        replace_text(folder / DONE, json.dumps(ids) + "\n", folder / f"{DONE}.tmp")


class ScanFiles:
    """Scans are the images in a book's folder, named by their id."""

    def find(self, folder: Path, scan_id: str) -> Path | None:
        for path in sorted(folder.iterdir()):
            if path.stem == scan_id and path.suffix.lower() in IMAGE_TYPES and path.is_file():
                return path
        return None


class FolderLookup:
    """The folders a person names, on this machine's disk."""

    def resolve(self, folder: str) -> Path | None:
        try:
            path = Path(folder).expanduser().resolve()
            return path if path.is_dir() else None
        except (OSError, RuntimeError, ValueError):
            return None

    def exists(self, folder: str) -> bool:
        try:
            return Path(folder).is_dir()
        except (OSError, ValueError):
            return False
