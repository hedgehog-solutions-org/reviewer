"""Books as folders on disk: a folder with its transcript inside it (t.json, or <id>.json
once it is published), and its scans if it has them.

Everything written stays inside the book's folder: the transcript, its backups in
.backup, .done.json, the records the reviewer ticked as done, .repository.json, what
a book from a repository remembers of it, and .publishing.json, the marker of a
publication sent whose answer never came.
"""
import json
import os
import re
import shutil
import tempfile
from pathlib import Path

from reviewer.infrastructure.files import replace_text

TRANSCRIPT = "t.json"
BACKUP_DIR = ".backup"
DONE = ".done.json"
SYNC = ".repository.json"
MARK = ".publishing.json"
SET_ASIDE = ".repository.removed.json"  # the link to a book its repository removed, kept
BOOK_ID = re.compile(r"[a-z0-9-]+")  # the spec's form of a book id
SKIPPED = {"node_modules"}  # folders that hold many JSON files and never a book
MAX_SIZE = 64 * 1024 * 1024  # no transcript is this large; such a file is not read
IMAGE_TYPES = {".jpeg": "image/jpeg", ".jpg": "image/jpeg", ".png": "image/png",
               ".webp": "image/webp", ".gif": "image/gif"}


def _load(path: Path) -> object:
    """The parsed JSON of `path`, or None when it is too large to be a transcript or
    cannot be read or parsed, however oddly it is made."""
    try:
        if path.stat().st_size > MAX_SIZE:
            return None
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError, RecursionError, MemoryError):
        return None


def _named_by_sync_file(folder: Path) -> Path | None:
    """The transcript that the folder's sync file names, when that file is there: a book
    from a repository stays a book even when its transcript got damaged."""
    state = _load(folder / SYNC)
    book = state.get("book") if isinstance(state, dict) else None
    if not isinstance(book, str) or not BOOK_ID.fullmatch(book):
        return None
    path = folder / f"{book}.json"
    return path if path.is_file() else None


def _is_published(path: Path) -> bool:
    """Whether a JSON file is a published transcript: a document named after its id."""
    document = _load(path)
    return isinstance(document, dict) and document.get("id") == path.stem \
        and ("spec" in document or "parts" in document)


def folder_writable(folder: Path) -> bool:
    """Whether a file can be made in `folder`: one is made, and taken away."""
    try:
        with tempfile.NamedTemporaryFile(dir=folder, prefix=".reviewer-", suffix=".tmp"):
            return True
    except OSError:
        return False


def find_transcript(folder: Path) -> Path | None:
    """The transcript of the book in `folder`: t.json, the name of a transcript that is
    being worked on, or else `<id>.json`, a published one, which is named after the id
    inside it. Any other JSON file (a hand sheet, a tool's settings) is not a transcript."""
    try:
        working = folder / TRANSCRIPT
        if working.is_file():
            return working
        named = _named_by_sync_file(folder)
        if named:
            return named
        candidates = sorted(path for path in folder.glob("*.json")
                            if not path.name.startswith(".") and path.is_file())
    except OSError:
        return None
    return next((path for path in candidates if _is_published(path)), None)


def _find(root: Path) -> dict[Path, Path]:
    """Every book folder under `root` with its transcript: `root` alone if it is a book,
    else the folders beneath it that are. Hidden folders and node_modules are not
    looked into. OSError when `root` itself cannot be read; a folder beneath it that
    cannot be is passed over."""
    with os.scandir(root):
        pass
    transcript = find_transcript(root)
    if transcript:
        return {root: transcript}
    found = {}
    for folder, folders, files in os.walk(root):
        folders[:] = [name for name in folders if not name.startswith(".") and name not in SKIPPED]
        if any(name.endswith(".json") and not name.startswith(".") for name in files):
            transcript = find_transcript(Path(folder))
            if transcript:
                found[Path(folder)] = transcript
    return found


def find_books(root: Path) -> list[Path]:
    """Folders to review, sorted by path."""
    root = Path(root)
    return sorted(_find(root), key=lambda p: p.relative_to(root).as_posix())


class TranscriptFiles:
    """The transcripts under one root. The version of a transcript is its modification
    time in nanoseconds. The first write to a book in the life of this object keeps a
    copy of the file as it was, in the book's .backup folder.

    Which file is a book's transcript is settled when the books are listed, and holds
    until they are listed again: an edit goes to the file that was read."""

    def __init__(self, root: Path, stamp):
        self.root = Path(root).resolve()
        self._stamp = stamp  # () -> str: the time in a backup's name
        self._backed_up: set[Path] = set()
        self._paths: dict[Path, Path] = {}

    def books(self) -> list[Path]:
        self._paths = _find(self.root)
        return sorted(self._paths, key=lambda p: p.relative_to(self.root).as_posix())

    def name(self, folder: Path) -> str:
        return folder.name if folder == self.root else folder.relative_to(self.root).as_posix()

    def _path(self, folder: Path) -> Path:
        if folder not in self._paths:
            self._paths[folder] = find_transcript(folder) or folder / TRANSCRIPT
        return self._paths[folder]

    def file_name(self, folder: Path) -> str:
        return self._path(folder).name

    def exists(self, folder: Path) -> bool:
        return self._path(folder).is_file()

    def read(self, folder: Path) -> tuple[object, str]:
        path = self._path(folder)
        version = str(path.stat().st_mtime_ns)
        return json.loads(path.read_text(encoding="utf-8")), version

    def write(self, folder: Path, book: dict, version: str) -> str:
        """Replace the transcript in one step, after the session's backup; the new version."""
        path = self._path(folder)
        if not path.is_file():  # never make a transcript where there was none
            raise FileNotFoundError(path)
        (folder / BACKUP_DIR).mkdir(exist_ok=True)
        if folder not in self._backed_up:
            shutil.copy2(path, folder / BACKUP_DIR / f"{path.stem}.{self._stamp()}.json")
            self._backed_up.add(folder)

        replace_text(path, json.dumps(book, ensure_ascii=False, indent=2) + "\n", folder / BACKUP_DIR)
        new = path.stat().st_mtime_ns
        if str(new) == version:  # coarse clocks: make sure the version moves
            new += 1
            os.utime(path, ns=(new, new))
        return str(new)

    def version(self, folder: Path) -> str:
        return str(self._path(folder).stat().st_mtime_ns)

    def read_bytes(self, folder: Path) -> tuple[bytes, str]:
        path = self._path(folder)
        version = str(path.stat().st_mtime_ns)
        return path.read_bytes(), version

    def rename(self, folder: Path, new_name: str) -> None:
        """Rename the transcript within its folder, never over another file; the book keeps
        its place in the list and its backups."""
        if Path(new_name).name != new_name or not new_name.endswith(".json") or new_name.startswith("."):
            raise ValueError(f"not a transcript's name: {new_name!r}")
        path, target = self._path(folder), folder / new_name
        if target == path:
            return
        if target.exists():
            raise FileExistsError(target)
        os.replace(path, target)
        self._paths[folder] = target

    def published_names(self, folder: Path) -> list[str]:
        current = self._path(folder)
        try:
            paths = sorted(path for path in folder.glob("*.json") if not path.name.startswith(".") and path.is_file())
        except OSError:
            return []
        return [path.name for path in paths if path != current and _is_published(path)]


def _json_text(data) -> str:
    return json.dumps(data, ensure_ascii=False, indent=2) + "\n"


class NewBookFolders:
    """Folders a book is downloaded into. A transcript is written to a temporary file in the
    folder and put in its place in one step, so that no half of one is ever a book."""

    def books_beneath(self, folder: Path) -> list[Path]:
        try:
            return find_books(folder)
        except OSError:
            return []

    def holds_book(self, folder: Path) -> bool:
        return find_transcript(folder) is not None

    def holds_book_files(self, folder: Path) -> bool:
        return any(os.path.lexists(folder / name) for name in (SYNC, MARK))

    def holds_books_beneath(self, folder: Path) -> bool:
        try:
            return bool(_find(folder))  # the scan that opening the folder makes, no further
        except OSError:
            return False

    def inside_book(self, folder: Path) -> Path | None:
        """The nearest folder above `folder` that holds a transcript. The search stops below the
        home folder and at the edge of `folder`'s volume: what lies there is not one book's."""
        try:
            home = Path.home().resolve()
            device = folder.stat().st_dev
        except (OSError, RuntimeError):
            return None
        for parent in folder.parents:
            try:
                if parent == home or home.is_relative_to(parent) or parent.stat().st_dev != device:
                    return None
            except OSError:
                return None
            if find_transcript(parent) is not None:
                return parent
        return None

    def taken(self, folder: Path, name: str) -> bool:
        return os.path.lexists(folder / name)

    def writable(self, folder: Path) -> bool:
        return folder_writable(folder)

    def create(self, folder: Path, name: str, book: dict) -> None:
        path = folder / name
        if os.path.lexists(path):
            raise FileExistsError(path)
        data = _json_text(book).encode("utf-8")  # strictly, before any file is made
        handle, tmp = tempfile.mkstemp(dir=folder, prefix=f".{name}.", suffix=".tmp")
        try:
            with os.fdopen(handle, "wb") as file:
                file.write(data)
            if os.path.lexists(path):  # made meanwhile: it is not this download's to replace
                raise FileExistsError(path)
            os.replace(tmp, path)
        finally:
            Path(tmp).unlink(missing_ok=True)

    def remove(self, folder: Path, name: str) -> None:
        (folder / name).unlink(missing_ok=True)


class DoneFiles:
    """The ticks of a book, in .done.json beside its transcript."""

    def read(self, folder: Path) -> object:
        try:
            return json.loads((folder / DONE).read_text(encoding="utf-8"))
        except (OSError, ValueError, RecursionError):  # nested too deep is unreadable too
            return None

    def write(self, folder: Path, ids: list[str]) -> None:
        replace_text(folder / DONE, json.dumps(ids) + "\n")


class SyncFiles:
    """What a book from a repository remembers of it, in .repository.json beside its
    transcript."""

    def read(self, folder: Path) -> object:
        try:
            return json.loads((folder / SYNC).read_text(encoding="utf-8"))
        except (OSError, ValueError, RecursionError):  # nested too deep is unreadable too
            return None

    def write(self, folder: Path, data: dict) -> None:
        text = json.dumps(data, ensure_ascii=False, indent=2) + "\n"
        text.encode("utf-8")  # strictly, before any file is made: a lone surrogate is refused here
        replace_text(folder / SYNC, text)

    def exists(self, folder: Path) -> bool:
        return os.path.lexists(folder / SYNC)

    def remove(self, folder: Path) -> None:
        path = folder / SYNC
        if path.is_file():
            path.unlink()

    def set_aside(self, folder: Path) -> str:
        for n in range(1000):
            name = SET_ASIDE if n == 0 else f".repository.removed-{n}.json"
            target = folder / name
            try:
                os.link(folder / SYNC, target)  # never over a file that is there
            except FileExistsError:
                continue
            except OSError:  # a disk without hard links: a rename, once nothing has the name
                if os.path.lexists(target):
                    continue
                os.rename(folder / SYNC, target)
                return name
            (folder / SYNC).unlink()
            return name
        raise FileExistsError(str(folder / SET_ASIDE))

    def writable(self, folder: Path) -> bool:
        return folder_writable(folder)

    def read_mark(self, folder: Path) -> object:
        try:
            return json.loads((folder / MARK).read_text(encoding="utf-8"))
        except (OSError, ValueError, RecursionError):  # nested too deep is unreadable too
            return None

    def mark_exists(self, folder: Path) -> bool:
        return os.path.lexists(folder / MARK)

    def write_mark(self, folder: Path, data: dict) -> None:
        replace_text(folder / MARK, json.dumps(data, ensure_ascii=False, indent=2) + "\n")

    def remove_mark(self, folder: Path) -> None:
        (folder / MARK).unlink(missing_ok=True)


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
