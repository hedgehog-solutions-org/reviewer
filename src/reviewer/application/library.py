"""The books under one folder, and what a reviewer does with them.

A book is a folder of scans with a transcript inside it. A book's id is its position in
the sorted list, as text. Everything written stays inside the book's folder: the
transcript, its backups, and the records the reviewer ticked as done.
"""
from pathlib import Path

from reviewer.application.ports import Clock, DoneMarks, Scans, Transcripts
from reviewer.domain import document, progress
from reviewer.domain.errors import Conflict, Unsupported, Unusable
from reviewer.domain.spec import check_spec

# What reading a book that cannot be opened raises: a broken file, a later spec, another
# shape or ids that cannot serve as addresses.
UNREADABLE = (KeyError, ValueError, TypeError, AttributeError, Unsupported, Unusable)


class Library:
    def __init__(self, transcripts: Transcripts, done_marks: DoneMarks, scans: Scans, clock: Clock):
        self._transcripts = transcripts
        self._done_marks = done_marks
        self._scans = scans
        self._clock = clock
        self.folders = transcripts.books()

    @property
    def root(self) -> Path:
        return self._transcripts.root

    def name(self, folder: Path) -> str:
        return self._transcripts.name(folder)

    def book_names(self) -> list[str]:
        return [self.name(folder) for folder in self.folders]

    def _folder(self, book_id: str) -> Path:
        if not isinstance(book_id, str) or not book_id.isascii() or not book_id.isdigit() \
                or str(int(book_id)) != book_id or int(book_id) >= len(self.folders):
            raise KeyError(book_id)
        return self.folders[int(book_id)]

    def list_books(self) -> list[dict]:
        return [self._entry(index, folder) for index, folder in enumerate(self.folders)]

    def _entry(self, index: int, folder: Path) -> dict:
        """One book as the list shows it. A book that cannot be opened is listed too,
        with what is known of why."""
        name = self.name(folder)
        entry = {"id": str(index), "name": name, "title": name, "issues": 0,
                 "records": 0, "done": 0, "status": "draft", "error": True, "parts": []}
        book = None
        try:
            book, _ = self._transcripts.read(folder)
            check_spec(book)
            document.check_shape(book)
            done = set(self._done_ids(folder, book))
            parts = []
            for part in book["parts"]:
                ids = [record["id"] for record in part["records"]]
                parts.append({"id": part["id"], "title": str(part.get("title") or part["id"]),
                              "status": document.part_status(part),
                              "records": len(ids), "done": sum(1 for i in ids if i in done)})
            entry.update(
                issues=document.book_issues(book),
                records=sum(p["records"] for p in parts), done=sum(p["done"] for p in parts),
                status="done" if parts and all(p["status"] == "done" for p in parts) else "draft",
                parts=parts, error=False)
            entry["title"] = str(book.get("title") or name)
        except Unsupported as error:
            # Said apart from a broken file: the remedy is a newer app, not a repair.
            entry.update(error=True, spec=error.spec, title=str(book.get("title") or name))
        except Unusable as error:
            # Likewise: the remedy is an upgrade or a fixed id, and the file is whole.
            title = book.get("title") if isinstance(book, dict) else None
            entry.update(error=True, unusable=error.reason, title=str(title or name))
        except (ValueError, OSError, AttributeError, TypeError, KeyError):
            entry["error"] = True
        return entry

    def read_document(self, book_id: str) -> object:
        """The book's transcript as it is parsed, unchecked: for the checker, which
        reports what is wrong with it rather than refusing it."""
        return self._transcripts.read(self._folder(book_id))[0]

    def load(self, book_id: str) -> tuple[dict, str]:
        folder = self._folder(book_id)
        if not self._transcripts.exists(folder):
            raise KeyError(book_id)
        book, version = self._transcripts.read(folder)
        check_spec(book)  # every read and every write passes here
        document.check_shape(book)
        return book, version

    def _load_current(self, book_id: str, version: str) -> tuple[Path, dict]:
        """The book to change, refused when it changed on disk since `version`."""
        folder = self._folder(book_id)
        book, current = self.load(book_id)
        if version != current:
            raise Conflict(f"{self.name(folder)}/t.json changed on disk")
        return folder, book

    def save_value(self, book_id: str, version: str, record: str, key: str, value: str) -> str:
        """Write one value of the record whose id is `record`; return the new version."""
        folder, book = self._load_current(book_id, version)
        document.edit_value(book, record, key, value, self._clock.today())
        return self._transcripts.write(folder, book, version)

    def set_status(self, book_id: str, version: str, part: str, status: str) -> str:
        """Mark one part as a draft or as done."""
        folder, book = self._load_current(book_id, version)
        if not document.set_part_status(book, part, status):
            return version
        return self._transcripts.write(folder, book, version)

    def _done_ids(self, folder: Path, book: dict) -> list[str]:
        return progress.read_marks(self._done_marks.read(folder), book)

    def load_done(self, book_id: str) -> list[str]:
        """Ids of the records ticked as done, in file order. Nothing is done in a book
        the app cannot open."""
        folder = self._folder(book_id)
        try:
            book, _ = self.load(book_id)
        except UNREADABLE:
            return []
        return self._done_ids(folder, book)

    def set_done(self, book_id: str, record: str, done: bool) -> list[str]:
        folder = self._folder(book_id)
        book, _ = self.load(book_id)
        result = progress.mark(book, self._done_ids(folder, book), record, done)
        self._done_marks.write(folder, result)
        return result

    def scan_path(self, book_id: str, scan_id: str) -> Path | None:
        """The image in the book's folder whose file name, without extension, is scan_id."""
        try:
            folder = self._folder(book_id)
        except KeyError:
            return None
        if not scan_id:
            return None
        return self._scans.find(folder, scan_id)
