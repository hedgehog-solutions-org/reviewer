"""Books from a repository: searching one, and downloading a book into a folder the person
chose, which then opens as the folder of books.

A download is one request, `changes?since=0` (with the session when there is one, so that the
copy knows its own items and the state notes the account): it holds the header, the parts and
every record row, so the document and its base come from one consistent answer (`…/document`
may be a revision apart from it). The document is built from the answer and must pass the validator
under its published name before anything is written. Nothing is left in the folder when a
step fails, and nothing is ever written outside it: the book's id becomes a file name only
when it has the spec's form and is the id that was asked for.
"""
import threading
from pathlib import Path

from reviewer.application.accounts import Accounts
from reviewer.application.ports import BookFolders, Folders, SyncStore
from reviewer.application.publishing import first_base
from reviewer.application.refusals import Refused, bad_answer
from reviewer.application.repository import RepositoryError
from reviewer.application.search_filters import SearchFilters
from reviewer.application.session import Session
from reviewer.domain import search_fold
from reviewer.domain.errors import Invalid
from reviewer.domain.summaries import archive_counts, book_summaries, place_counts, record_hits
from reviewer.domain.sync import is_book_id
from reviewer.vendor.gds_validate import validate_book

GONE = "that folder no longer exists"
HOLDS_BOOK = "this folder already holds a book"
BOOK_FILES = "this folder holds the files of another book"
HOLDS_BOOKS = "this folder holds other books; choose an empty folder inside it"
INSIDE_BOOK = "this folder is inside another book's folder"
NAME_TAKEN = "a file of this book's name is already in this folder"
NOT_WRITABLE = "this folder cannot be written"
TOO_LONG = "the search text is too long"
NO_WORD = "type a word of two letters or more"
TOO_MANY_WORDS = "type at most 8 words"
UNREADABLE_TEXT = "the search text cannot be read"
NOT_HELD = "this book is in none of your recent folders"
MAX_SEARCH = 200  # characters of a search text
MAX_RECORD_SEARCH = 100  # characters of a record search's text, as the protocol takes it


def search_text(text) -> str:
    """The text of a search for books, trimmed; Invalid when it is too long."""
    text = text.strip() if isinstance(text, str) else ""
    if len(text) > MAX_SEARCH:
        raise Invalid(TOO_LONG)
    return text


def record_search_words(text) -> tuple[str, list[str]]:
    """The text of a search for records, trimmed, and its words as the protocol folds them,
    checked as a repository checks them: at most 100 characters, a word of two letters or
    more, at most 8. Invalid otherwise."""
    text = text.strip() if isinstance(text, str) else ""
    if any(0xD800 <= ord(c) <= 0xDFFF for c in text):
        raise Invalid(UNREADABLE_TEXT)
    if len(text) > MAX_RECORD_SEARCH:
        raise Invalid(TOO_LONG)
    words = search_fold.words(text)
    if not words:
        raise Invalid(NO_WORD)
    if len(words) > search_fold.MAX_WORDS:
        raise Invalid(TOO_MANY_WORDS)
    return text, words


class Downloads:
    def __init__(self, accounts: Accounts, session: Session, folders: Folders, book_folders: BookFolders,
                 sync: SyncStore, lock: threading.Lock):
        """`lock` is the one the page's edits and folder switches are made under."""
        self._accounts = accounts
        self._session = session
        self._folders = folders
        self._book_folders = book_folders
        self._sync = sync
        self._lock = lock

    def search(self, address: str, text: str, cursor: str | None, filters: SearchFilters | None = None) -> dict:
        """{books, next}: the repository's books `text` finds (all of them when it is empty), narrowed
        by `filters` (their record types left out: books have none), a page at a time."""
        text = search_text(text)
        query = {"q": text} | (filters or SearchFilters()).params(records=False)
        answer = self._accounts.call_open(address, lambda r, t: r.search(query, cursor))
        books, more = answer.get("books"), answer.get("next")
        if not isinstance(books, list) or not (more is None or isinstance(more, str)):
            raise bad_answer()
        return {"books": book_summaries(books), "next": more}

    def search_records(self, address: str, text: str, cursor: str | None, filters: SearchFilters | None = None) -> dict:
        """{hits, next}: the records of the repository's books whose values fit every word of
        `text` at the `match` of `filters`, narrowed by the rest of them, a page at a time. `text`
        is checked as the repository checks it before anything is asked: trimmed, at most 100
        characters, a word of two letters or more, at most 8."""
        text, _ = record_search_words(text)
        query = {"q": text} | (filters or SearchFilters()).params()
        answer = self._accounts.call_open(address, lambda r, t: r.records(query, cursor))
        hits, more = answer.get("hits"), answer.get("next")
        if not isinstance(hits, list) or not (more is None or isinstance(more, str)):
            raise bad_answer()
        return {"hits": record_hits(hits), "next": more}

    def places(self, address: str, text: str) -> dict:
        """{places: [{place, books}]}: the places of the repository's books that hold `text` (all
        of them when it is empty), those with the most books first."""
        text = search_text(text)
        answer = self._accounts.call_open(address, lambda r, t: r.places(text))
        places = answer.get("places")
        if not isinstance(places, list):
            raise bad_answer()
        return {"places": place_counts(places)}

    def archives(self, address: str) -> dict:
        """{archives: [{name, books}]}: the archives of the repository's books, those with the most books first."""
        answer = self._accounts.call_open(address, lambda r, t: r.archives())
        archives = answer.get("archives")
        if not isinstance(archives, list):
            raise bad_answer()
        return {"archives": archive_counts(archives)}

    def download(self, address: str, book: str, folder: str, record: str | None = None) -> Path:
        """Put the book `book` of the repository at `address` into `folder`, an existing folder
        that holds no book, and open it, at the record `record` when it is one of the book's.
        The folder, as opened. Needs no session."""
        address = self._accounts.listed(address)
        if not is_book_id(book):
            raise bad_answer()  # it came from the repository's list: never a file name
        name = f"{book}.json"
        self._place(folder, name)
        used = {}

        def ask(r, t):
            used["token"] = t
            return r.changes(book, 0, t)
        answer = self._accounts.call_open(address, ask)
        signed = self._accounts.signed_in(address) if used.get("token") else None
        pulled = first_base(address, book, answer, signed["id"] if signed else None)
        try:
            if validate_book(pulled.book, name):
                raise bad_answer()
            state = pulled.state.to_dict()
        except RepositoryError:
            raise
        except Exception:  # whatever an answer makes the building fail with is the answer's fault
            raise bad_answer() from None
        with self._lock:
            # Again, the folder itself only: it may have changed meanwhile, and a scan of what
            # is beneath it (done before) must not hold up the page's edits.
            path = self._place(folder, name, deep=False)
            try:
                self._book_folders.create(path, name, pulled.book)
            except FileExistsError:
                raise Refused(NAME_TAKEN, file=name) from None
            except OSError:
                raise Invalid(NOT_WRITABLE) from None
            except Exception:  # a string no file can hold (a lone surrogate), ...: refused before a file is made
                raise bad_answer() from None
            try:
                self._sync.write(path, state)
            except OSError:
                self._book_folders.remove(path, name)
                raise Invalid(NOT_WRITABLE) from None
            except Exception:
                self._book_folders.remove(path, name)
                raise bad_answer() from None
            try:
                self._session.open(str(path))
            except Invalid:
                self._book_folders.remove(path, name)
                self._sync.remove(path)
                raise
            library = self._session.library
            if isinstance(record, str) and library is not None and library.folders \
                    and any(r["id"] == record for part in pulled.book["parts"] for r in part["records"]):
                try:
                    self._session.set_position(library.name(library.folders[0]), record)
                except (Invalid, OSError):
                    pass  # the book is there; it opens at its start
        return path

    def held(self, address: str, books: list[str]) -> list[str]:
        """Which of `books` (ids of the repository at `address`) are in one of the recent
        folders already, by the sync files of their folders; nothing is asked of the repository."""
        wanted = {book for book in books if is_book_id(book)}
        return sorted({book for book, _, _ in self._holders(self._accounts.listed(address)) if book in wanted})

    def open_held(self, address: str, book: str, record: str | None = None) -> Path:
        """Open the recent folder that holds the book `book` of the repository at `address`, at
        the record `record` when the book has it: the folder opened. Invalid when none holds it."""
        address = self._accounts.listed(address)
        found = next(((root, folder) for held, root, folder in self._holders(address) if held == book), None)
        if found is None:
            raise Invalid(NOT_HELD)
        root, folder = found
        with self._lock:
            self._session.open(str(root))
            library = self._session.library
            index = next((n for n, f in enumerate(library.folders) if f == folder), None) if library else None
            if index is not None and isinstance(record, str):
                try:
                    document, _ = library.load(str(index))
                    if any(r["id"] == record for part in document["parts"] for r in part["records"]):
                        self._session.set_position(library.name(folder), record)
                except (Invalid, OSError, ValueError, KeyError, TypeError):
                    pass  # the book is there; it opens at its start
        return root

    def _holders(self, address: str):
        """(book id, recent folder, book folder) of every book of `address` in the recent folders."""
        for recent in self._session.settings.recent:
            root = self._folders.resolve(recent)
            if root is None:
                continue
            for folder in self._book_folders.books_beneath(root):
                state = self._sync.read(folder)
                if isinstance(state, dict) and isinstance(state.get("book"), str) \
                        and self._same_address(state.get("repository"), address):
                    yield state["book"], root, folder

    def _same_address(self, written, address: str) -> bool:
        try:
            return isinstance(written, str) and self._accounts.listed(written) == address
        except Invalid:
            return False

    def state(self) -> dict:
        """The app state: after a download, with its folder open."""
        return self._session.state()

    def _place(self, folder: str, name: str, deep: bool = True) -> Path:
        """The folder to download the transcript `name` into; Invalid or Refused when it
        cannot be that. Nothing in it is ever written over: another book's transcript, its
        sync file or a marker, or whatever has the transcript's name; and (`deep`: the
        folders around it scanned too) it neither holds book folders beneath it nor lies
        inside one."""
        path = self._folders.resolve(folder)
        if path is None:
            raise Invalid(GONE)
        if self._book_folders.holds_book(path):
            raise Refused(HOLDS_BOOK)
        if self._book_folders.holds_book_files(path):
            raise Refused(BOOK_FILES)
        # Either would make one book of folders that are others' or part of another's.
        if deep and self._book_folders.holds_books_beneath(path):
            raise Refused(HOLDS_BOOKS)
        holder = self._book_folders.inside_book(path) if deep else None
        if holder is not None:
            raise Refused(INSIDE_BOOK, folder=str(holder))
        if self._book_folders.taken(path, name):
            raise Refused(NAME_TAKEN, file=name)
        if not self._book_folders.writable(path):
            raise Invalid(NOT_WRITABLE)
        return path

