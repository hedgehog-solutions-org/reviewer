"""Searching the books on this computer: the books beneath the recent folders that belong to
no repository, by the words of their title, place, description and archive, and their records
by a name in them, narrowed by the same filters a repository takes (search_filters.py), and
counting their places and archives as a repository does. What a repository's books are searched
for is asked of the repository (downloads.py); these are the ones only this computer has.

A transcript is read once and kept until its file changes, so that typing a search does not read
every book again for every letter.
"""
import threading
from collections import Counter
from collections.abc import Callable
from pathlib import Path

from reviewer.application.downloads import record_search_words, search_text
from reviewer.application.library import Library
from reviewer.application.ports import Folders
from reviewer.application.search_filters import SearchFilters
from reviewer.application.session import Session
from reviewer.domain import local_books, search_fold
from reviewer.domain.errors import Invalid

NOT_RECENT = "that folder is not one of your recent folders"
NO_SUCH_BOOK = "no such book in that folder"
MOST_PLACES, MOST_ARCHIVES = 20, 200  # as many as a repository gives


class LocalSearch:
    def __init__(self, session: Session, folders: Folders, open_library: Callable[[Path], Library],
                 lock: threading.Lock):
        """`open_library` lists the books beneath a folder; `lock` is the one folder switches
        are made under."""
        self._session = session
        self._folders = folders
        self._open_library = open_library
        self._lock = lock
        self._kept: dict[Path, tuple[str, dict | None]] = {}  # a book's folder -> its stamp, what was read
        self._keeping = threading.Lock()

    def books(self, text, filters: SearchFilters | None = None) -> dict:
        """{books}: the local books that `text` finds (all of them when it is empty) and `filters`
        let through, each {folder, name, title, place, description, records} with yearFrom, yearTo
        and archive where the document has them. `folder` is the recent folder the book is beneath,
        `name` its name in that folder's list."""
        text = search_text(text)
        filters = filters or SearchFilters()
        terms = local_books.book_terms(text)
        return {"books": [{"folder": folder, "name": name, **read["summary"]}
                          for folder, name, read in self._read()
                          if self._wanted(read, filters, years=True)
                          and local_books.holds(read["summary"], read["words"], terms, filters.match)]}

    def records(self, text, filters: SearchFilters | None = None) -> dict:
        """{hits, capped}: the records of the local books whose values fit every word of `text` at the
        match of `filters`, and that the rest of them let through, each {folder, name, book, part,
        record, values} as a repository's hit has them, at most 200; `capped` says that there were
        more. `text` is checked as a repository's search checks it."""
        _, words = record_search_words(text)
        filters = filters or SearchFilters()
        asked = local_books.asking(words, filters.match)
        hits = []
        for folder, name, read in self._read():
            if not self._wanted(read, filters, years=False):
                continue
            book = {key: value for key, value in read["summary"].items() if key not in ("description", "records")}
            for row in read["rows"]:
                if not local_books.matches(row, asked) \
                        or not local_books.of_kind(row, read["summary"], filters.types, filters.year_from, filters.year_to):
                    continue
                if len(hits) == local_books.MOST_HITS:
                    return {"hits": hits, "capped": True}
                part, record, values = local_books.shown(row)
                hits.append({"folder": folder, "name": name, "book": book, "part": part, "record": record, "values": values})
        return {"hits": hits, "capped": False}

    def places(self, text) -> dict:
        """{places: [{place, books}]}: each different place of the local books that holds `text`
        (both folded; all of them when it is empty) with how many books have it, the most books
        first, then by the text; at most 20."""
        wanted = search_fold.fold(search_text(text))
        counts = Counter(read["summary"]["place"] for _, _, read in self._read()
                         if read["summary"]["place"] and wanted in search_fold.fold(read["summary"]["place"]))
        ordered = sorted(counts.items(), key=lambda entry: (-entry[1], entry[0]))
        return {"places": [{"place": place, "books": books} for place, books in ordered[:MOST_PLACES]]}

    def archives(self) -> dict:
        """{archives: [{name, books}]}: each different archive name of the local books with how many
        books have it, the most books first, then by the name; at most 200."""
        counts = Counter(read["summary"]["archive"]["name"] for _, _, read in self._read() if "archive" in read["summary"])
        ordered = sorted(counts.items(), key=lambda entry: (-entry[1], entry[0]))
        return {"archives": [{"name": name, "books": books} for name, books in ordered[:MOST_ARCHIVES]]}

    def open(self, folder, name, record=None) -> dict:
        """Open the recent folder `folder` at its book `name`: at the record `record` when the book
        has it, else at the book's first record. The app state. Invalid when the folder is not a
        recent one, cannot be opened, or has no such book."""
        if not isinstance(folder, str) or folder not in self._session.settings.recent:
            raise Invalid(NOT_RECENT)
        with self._lock:
            self._session.open(folder)
            library = self._session.library
            index = next((n for n, f in enumerate(library.folders) if library.name(f) == name), None)
            if index is None:
                raise Invalid(NO_SUCH_BOOK)
            try:
                document, _ = library.load(str(index))
                ids = [r["id"] for part in document["parts"] for r in part["records"]]
            except (Invalid, OSError, ValueError, KeyError, TypeError, AttributeError):
                ids = []  # the folder is open; the page says what is wrong with the book
            place = record if record in ids else next(iter(ids), None)
            if place is not None:
                try:
                    self._session.set_position(name, place)
                except (Invalid, OSError):
                    pass
            return self._session.state()

    @staticmethod
    def _wanted(read: dict, filters: SearchFilters, years: bool) -> bool:
        """Whether the book that was read passes the filters of a book: its place, its archive and its
        reference, and its years when `years`. A record search leaves them out: a record is judged
        by its own year first (local_books.of_kind)."""
        return local_books.inside(read["summary"], filters.place, filters.year_from if years else None,
                                  filters.year_to if years else None, filters.archive, filters.reference)

    def _read(self):
        """(recent folder, book name, {summary, words, rows}) of every local book that can be opened and
        belongs to no repository, in the order of the recent folders and of each one's list."""
        seen = set()
        for recent in self._session.settings.recent:
            root = self._folders.resolve(recent)
            if root is None:
                continue
            try:
                library = self._open_library(root)
            except OSError:
                continue
            for index, folder in enumerate(library.folders):
                if folder in seen:  # a recent folder beneath another
                    continue
                seen.add(folder)
                read = self._book(library, str(index), folder)
                if read is not None:
                    yield recent, library.name(folder), read
        with self._keeping:
            for gone in [folder for folder in self._kept if folder not in seen]:
                del self._kept[gone]

    def _book(self, library: Library, book_id: str, folder: Path) -> dict | None:
        stamp = library.stamp(book_id)
        with self._keeping:
            kept = self._kept.get(folder)
        if stamp is not None and kept is not None and kept[0] == stamp:
            return kept[1]
        document = library.private_book(book_id) if stamp is not None else None
        read = None
        if document is not None:
            try:
                summary = local_books.summary(document, library.name(folder))
                read = {"summary": summary, "words": local_books.book_words(summary), "rows": local_books.rows(document)}
            except (KeyError, TypeError, AttributeError):
                read = None  # a shape the check lets through and a search cannot read
        with self._keeping:
            if stamp is None:
                self._kept.pop(folder, None)
            else:
                self._kept[folder] = (stamp, read)
        return read
