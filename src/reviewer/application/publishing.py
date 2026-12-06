"""Publishing a local book to a repository, the duplicate check made before it, and adopting
a book of the repository that a publication whose answer was lost may have made.

The protocol has no way to send a publication twice safely: each one is a new book. So a
publication is guarded on both sides of the request. Before it goes, the folder must be
writable, and a marker is written (`.publishing.json`, one entry by repository address:
when, the sha256 of the bytes, the document's id); the entry is removed once the outcome is
known: refused, or taken and noted. An entry still there means an earlier answer was lost:
publishing again, to that repository or to any other, then sends nothing and lists that
repository's books it could be, to adopt one, or to publish there anyway (`force`).

Once the repository answers, the first thing written is a small sync state noting the
publication (`publishing` in its unknown keys: the document's id before and the sha256 of
what was sent): the repository, the id, the revision, an empty base. All that follows is
"finishing": the base taken from `changes?since=0`, the issued id written into the document,
t.json renamed to <id>.json, the full state written. The base is asked with the session, so
that the items the publisher's account wrote (all of them: they wait) are known as its own;
the state notes that account. Finishing does only what is still
missing, so it is safe to repeat: it is done at once, again before a later pull or push of
the book (a check only asks, and writes nothing), and (only what needs no repository) when
its folder is opened. A state
that could not be written at all is kept in memory while the app runs, so that publishing
again notes it instead of publishing anew.

A folder whose sync file is another book's, or cannot be read (damaged, a newer app's), or
that holds a published transcript, is never published from: a t.json the transcribing tools wrote beside a published book is not a new
book, and the state there is the only link to the published one.

As in syncing.py, the page's lock is held to read and write the book's files and never
during a request to the repository; the caller runs one publish, pull or push of a book at
a time.
"""
import copy
import hashlib
import threading
from collections.abc import Callable
from pathlib import Path

from reviewer.application.accounts import Accounts, SignInNeeded
from reviewer.application.library import UNREADABLE, WORKING, Library
from reviewer.application.ports import Clock
from reviewer.application.refusals import Refused, bad_answer, unreadable_link
from reviewer.application.repository import RepositoryError, nothing_stored
from reviewer.domain.changes import equal_records
from reviewer.domain.document import reorder
from reviewer.domain.errors import Conflict, Invalid
from reviewer.domain.pull import Pulled, apply_pull
from reviewer.domain.summaries import book_summaries
from reviewer.domain.sync import PUBLISHING, SyncState, is_book_id, is_publishing
from reviewer.vendor.gds_validate import BOOK_ORDER, validate_book

ALREADY = "this book already belongs to a repository"
ALREADY_PUBLISHED = "this folder already holds a published book"
NOT_WORKING = "only a book whose transcript is t.json can be published"
NOT_VALID = "the book is not a valid document"
NOT_WRITABLE = "this folder cannot be written"
UNKNOWN = "an earlier publication of this book may have reached the repository"
NOT_THE_SAME = "that book is not this one"
TOO_BIG = "a book of more than 6,000 records or 500 parts cannot be published at once: publish a part of it, and add the rest by pushing"
MOST_RECORDS, MOST_PARTS = 6000, 500  # what a repository takes in one publication
MOST_DUPLICATES = 200
MOST_PAGES = 5
MOST_CANDIDATES = 20
ARCHIVE_KEYS = ("fonds", "inventory", "file")
OWN_KEYS = ("id", "updatedAt", "parts")  # what an adopted book's header may differ in
# Whatever building a document from an answer may raise: the answer's fault, not the app's.
BUILDING = (ValueError, TypeError, KeyError, AttributeError, RecursionError)


class NotValid(Exception):
    """The document does not pass the validator: a repository would refuse it."""

    def __init__(self, problems: list[str]):
        super().__init__(NOT_VALID)
        self.message = NOT_VALID
        self.problems = problems


class NotNoted(Exception):
    """The repository took the book, and no sync state could be written to say so. The link
    is kept in memory while the app runs, and the marker (if it could be written) after."""

    MESSAGE = ("the repository took the book, but this could not be recorded in the folder: do not publish it "
               "again; make the folder writable and open it again")

    def __init__(self, book: str, repository: str, reason: str):
        super().__init__(self.MESSAGE)
        self.message = self.MESSAGE
        self.details = {"id": book, "repository": repository, "reason": reason}


def first_base(address: str, book: str, answer, account: str | None = None, signed_in: bool | None = None) -> Pulled:
    """A book's document and state from what `changes?since=0` answered: the pull of
    everything into an empty document, against an empty state. The header comes in the
    spec's order, the parts in the repository's, each with its records by position and
    without the removed ones. `account` is the acting account (the one signed in when the
    answer was asked with its token: then the state notes it, as `signed_in` says, by default
    when there is one). An answer that is not for `book`, or that cannot be built from, is
    the repository's fault."""
    start = SyncState(address, book, 0, {}, [])
    try:
        pulled = apply_pull({"parts": []}, start, answer, account,
                            signed_in=account is not None if signed_in is None else signed_in)
    except BUILDING:
        raise bad_answer() from None
    if pulled.book.get("id") != book:
        raise bad_answer()
    return pulled


class Publishing:
    def __init__(self, accounts: Accounts, lock: threading.Lock, clock: Clock):
        """`lock` is the one the page's edits are made under (Syncing's)."""
        self._accounts = accounts
        self._lock = lock
        self._clock = clock
        self._guard = threading.Lock()  # over `_taken` only
        self._taken: dict[Path, SyncState] = {}  # by book folder: taken, and no state written yet

    def duplicates(self, library: Library, book_id: str, address: str) -> list[dict]:
        """The repository's books of the same archive file as the document (its archive's
        name, and its fonds, inventory and file where it has them), at most 200. None for a
        document without an archive, which asks nothing."""
        address = self._accounts.listed(address)
        with self._lock:
            book, _ = library.load(book_id)
        return self._same_archive(book, address, MOST_DUPLICATES)

    def publish(self, library: Library, book_id: str, address: str, force: bool = False) -> dict:
        """Send the book's file to the repository at `address` and make it the repository's
        book: {id, finished}. `finished` is False when the repository took it and something
        after failed; the state says so, and finishing is tried again later. `force` publishes
        even when an earlier publication's outcome is not known."""
        address = self._accounts.listed(address)
        self._accounts.require(address)  # before anything is changed, the markers included
        with self._lock:
            book, version, state = library.read_for_sync(book_id)
            folder = library.folders[int(book_id)]
            taken = self._noted(folder)
            if taken is None:
                self._may_link(library, book_id, state)
                problems = validate_book(book)
                if problems:
                    raise NotValid(problems)
                if len(book["parts"]) > MOST_PARTS or sum(len(p["records"]) for p in book["parts"]) > MOST_RECORDS:
                    raise Invalid(TOO_BIG)  # the repository would refuse it whole
                data, current = library.raw_document(book_id)
                if current != version:
                    raise Conflict(f"{library.name(folder)}/{WORKING} changed on disk")
                marks, unreadable = library.publishing_marks(book_id), library.marks_unreadable(book_id)
                if force:
                    # The person's word: publish there anyway. It settles that repository's entry,
                    # an unreadable file, and the entries of repositories no longer listed, which
                    # nothing else could ever settle.
                    if unreadable:
                        library.clear_marks(book_id)
                        marks, unreadable = {}, False
                    for gone in [a for a in marks if a == address or not self._accounts.is_listed(a)]:
                        library.unmark_publication(book_id, gone)
                        del marks[gone]
                if unreadable:  # to which repository it went is not known: the one chosen is named
                    unknown = address
                else:
                    unknown = (address if address in marks else min(marks)) if marks else None
        if taken is None:
            if unknown is not None:
                listed = self._accounts.is_listed(unknown)
                books = self._candidates(book, unknown) if listed and not unreadable else []
                raise Refused(UNKNOWN, code="publication_unknown", address=unknown,
                              name=self._name(unknown) if listed else None, books=books, listed=listed)
            taken = self._send(library, book_id, folder, address, book, data)
        return self._finished(library, book_id, folder, taken)

    def adopt(self, library: Library, book_id: str, address: str, book: str) -> dict:
        """Link the local book to the repository's book `book`, as a finished publication
        would, when that book is this one (every record, and the header but for its id and
        updatedAt): {id, finished}. For a publication whose answer was lost. Needs a session."""
        address = self._accounts.listed(address)
        self._accounts.require(address)
        if not is_book_id(book):
            raise bad_answer()
        with self._lock:
            _, _, state = library.read_for_sync(book_id)
            folder = library.folders[int(book_id)]
            self._may_link(library, book_id, state)
        answer = self._accounts.call(address, lambda r, t: r.changes(book, 0, t))
        account = self._accounts.signed_in(address)
        theirs = first_base(address, book, answer, account["id"] if account else None)
        with self._lock:
            mine, _, state = library.read_for_sync(book_id)
            self._may_link(library, book_id, state)
            if not _same_book(mine, theirs.book):
                raise Refused(NOT_THE_SAME, code="not_the_same")
            noted = copy.deepcopy(theirs.state)
            noted.extra[PUBLISHING] = {"id": mine.get("id"), "sha256": None}
            with self._guard:
                self._taken[folder] = noted
            self._write_noted(library, book_id, folder, noted)
        return self._finished(library, book_id, folder, noted)

    def finish(self, library: Library, book_id: str) -> bool:
        """Do what is still missing of a publication of the book. True when nothing is left
        (or there was none); RepositoryError when the base is still to be taken and cannot be."""
        with self._lock:
            state = self._state(library, book_id)
        if not is_publishing(state):
            return True
        answer, account = None, None
        if not state.header:
            used = {}

            def ask(r, t):
                used["token"] = t
                return r.changes(state.book, 0, t)
            answer = self._accounts.call_open(state.repository, ask)
            signed = self._accounts.signed_in(state.repository) if used.get("token") else None
            account = signed["id"] if signed else None
        with self._lock:
            folder = library.folders[int(book_id)]
            finished, written = _settle(library, book_id, answer, self._noted(folder), account)
            if written:
                with self._guard:
                    self._taken.pop(folder, None)
                library.forget_settled_mark(book_id, state.repository)
        return finished

    # Steps

    def _may_link(self, library: Library, book_id: str, state: SyncState | None) -> None:
        """Refuse a book that is a repository's already, or whose folder is another's, or that
        could not be noted. Under the lock."""
        if state is not None:
            raise Refused(ALREADY)
        if library.unreadable_link(book_id):
            raise unreadable_link()
        stored = library.stored_state(book_id)
        beside = library.published_beside(book_id)
        if stored is not None or beside:
            name = f"{stored.book}.json" if stored is not None and is_book_id(stored.book) else (beside or [None])[0]
            raise Refused(ALREADY_PUBLISHED, code="already_published", file=name)
        if library.transcript_name(book_id) != WORKING:
            raise Refused(NOT_WORKING)
        if not library.writable(book_id):
            raise Invalid(NOT_WRITABLE)  # the repository would take a book this folder could not link

    def _send(self, library: Library, book_id: str, folder: Path, address: str, book: dict, data: bytes) -> SyncState:
        """The marker, the request, and the first note: the state the repository's answer makes."""
        sha256 = hashlib.sha256(data).hexdigest()
        with self._lock:
            try:
                library.mark_publication(book_id, address, {"startedAt": self._clock.now().isoformat(),
                                                            "sha256": sha256, "original": book.get("id")})
            except OSError:
                raise Invalid(NOT_WRITABLE) from None
        try:
            answer = self._accounts.call(address, lambda r, t: r.publish(t, data))
        except SignInNeeded:
            self._unmark(library, book_id, address)  # the repository ended the session: nothing was stored
            raise
        except RepositoryError as problem:
            if nothing_stored(problem):
                self._unmark(library, book_id, address)  # refused, closed for a while, or never sent: nothing was stored
            raise
        publisher = self._accounts.signed_in(address)
        taken = _taken(address, answer, book.get("id"), sha256, publisher["id"] if publisher else None)
        with self._guard:
            self._taken[folder] = taken
        with self._lock:  # before anything else: the link to the book
            if self._write_noted(library, book_id, folder, taken):
                library.forget_settled_mark(book_id, address)
        return taken

    def _finished(self, library: Library, book_id: str, folder: Path, taken: SyncState) -> dict:
        try:
            finished = self.finish(library, book_id)
            reason = None
        except (RepositoryError, Conflict, Invalid, OSError, *UNREADABLE) as problem:
            finished, reason = False, problem  # the state says so; it is finished later
        if self._noted(folder) is not None:
            why = getattr(reason, "strerror", None) or str(reason or "the sync file could not be written")
            raise NotNoted(taken.book, taken.repository, why)
        return {"id": taken.book, "finished": finished}

    def _unmark(self, library: Library, book_id: str, address: str) -> None:
        with self._lock:
            library.forget_settled_mark(book_id, address)

    def _name(self, address: str) -> str:
        return next((e["name"] for e in self._accounts.list() if e["address"] == address), address)

    def _candidates(self, book: dict, address: str) -> list[dict]:
        """The repository's books an earlier publication of `book` may have made: those of its
        archive file and those with its title, at most 20."""
        found: dict[str, dict] = {}
        title = book.get("title")
        titled = self._search(address, {"q": title.strip()[:200]}, 1) if isinstance(title, str) and title.strip() else []
        for summary in self._same_archive(book, address, MOST_CANDIDATES) + titled:
            found.setdefault(summary["id"], summary)
        return list(found.values())[:MOST_CANDIDATES]

    def _same_archive(self, book: dict, address: str, most: int) -> list[dict]:
        archive = book.get("archive")
        if not isinstance(archive, dict) or not isinstance(archive.get("name"), str) or not archive["name"].strip():
            return []
        query = {"archive": archive["name"]} | {key: archive[key] for key in ARCHIVE_KEYS
                                                if isinstance(archive.get(key), str) and archive[key].strip()}
        return self._search(address, query, MOST_PAGES)[:most]

    def _search(self, address: str, query: dict, pages: int) -> list[dict]:
        """Up to `pages` pages of a search; a cursor given twice ends it."""
        found, cursor, asked = [], None, {None}
        for _ in range(pages):
            answer = self._accounts.call_open(address, lambda r, t, c=cursor: r.search(query, c))
            books, cursor = answer.get("books"), answer.get("next")
            if not isinstance(books, list):
                raise bad_answer()
            if cursor in asked and cursor is not None:
                break  # the repository goes round: this page is one already had, or no page at all
            found += book_summaries(books)
            if not books or not cursor or len(found) >= MOST_DUPLICATES:
                break
            asked.add(cursor)
        return found

    def _state(self, library: Library, book_id: str) -> SyncState | None:
        _, _, state = library.read_for_sync(book_id)
        return state or self._noted(library.folders[int(book_id)])

    def _noted(self, folder: Path) -> SyncState | None:
        with self._guard:
            return self._taken.get(folder)

    def _write_noted(self, library: Library, book_id: str, folder: Path, state: SyncState) -> bool:
        """The first note of a publication; False when it stays in memory only."""
        try:
            library.note_publication(book_id, state)
        except (OSError, Invalid, *UNREADABLE):
            return False  # kept in memory: finishing writes it, or publishing again does
        with self._guard:
            self._taken.pop(folder, None)
        return True


def finish_locally(library: Library, listed: Callable[[str], bool]) -> None:
    """What needs no repository of every publication under way in `library` to a repository
    that is `listed`: the id in the document, the file renamed. For a folder being opened,
    under the caller's lock; a book for which it cannot be done is left for later."""
    for book_id in library.publications_under_way():
        try:
            state = library.sync_state(book_id)
            if is_publishing(state) and listed(state.repository):
                _settle(library, book_id, None, None)
        except (*UNREADABLE, OSError, Conflict, Invalid):
            continue
    for index in range(len(library.folders)):  # a marker left by a crash after the first note
        book_id = str(index)
        if library.publishing_marks(book_id):
            state = library.sync_state(book_id)
            if state is not None:
                library.forget_settled_mark(book_id, state.repository)


def _same_book(mine: dict, theirs: dict) -> bool:
    """Whether the local document says what the repository's does: every part's records, in
    order, and the header but for what is the copy's own."""
    def header(book):
        return {key: value for key, value in book.items() if key not in OWN_KEYS}

    def records(book):
        # A part's definition too: a pull would take the repository's over the local one. Its
        # status may differ: that is a local change, to push.
        return [(part.get("id"), [{k: v for k, v in part.items() if k not in ("status", "records")},
                                  part.get("records")]) for part in book.get("parts", [])]
    try:
        return equal_records(header(mine), header(theirs)) and len(records(mine)) == len(records(theirs)) \
            and all(a[0] == b[0] and equal_records(a[1], b[1]) for a, b in zip(records(mine), records(theirs)))
    except RecursionError:
        return False


def _taken(address: str, answer, original, sha256: str | None, account: str | None) -> SyncState:
    """The state noting a publication the repository answered {id, revision} to, by `account`."""
    book = answer.get("id") if isinstance(answer, dict) else None
    revision = answer.get("revision") if isinstance(answer, dict) else None
    if not is_book_id(book) or not isinstance(revision, int) or isinstance(revision, bool) or revision < 1:
        raise bad_answer()
    return SyncState(address, book, revision, {}, [], extra={PUBLISHING: {"id": original, "sha256": sha256}},
                     account=account)


def _based(state: SyncState, book: dict, answer, account: str | None) -> tuple[SyncState, dict]:
    """The state with its base from `answer`, and the document to keep. When the answer is at
    the revision the repository published, its book is what was sent: the base is that, and
    whatever differs in the document was edited here since, a local change. When the book
    has moved on (someone's suggestion approved meanwhile), it is not known which side
    changed a record that differs, so the answer is pulled into the document as a first
    pull: such a record is a conflict, for the person to choose."""
    revision = answer.get("revision") if isinstance(answer, dict) else None
    if not isinstance(revision, int) or isinstance(revision, bool) or revision < state.revision:
        raise bad_answer()
    acting = account if account is not None else state.account
    pulled = first_base(state.repository, state.book, answer, acting, signed_in=account is not None)
    if revision > state.revision:
        try:
            pulled = apply_pull(book, SyncState(state.repository, state.book, 0, {}, []), answer, acting,
                                signed_in=account is not None)
        except BUILDING:
            raise bad_answer() from None
        book = pulled.book
    based = pulled.state
    based.extra = copy.deepcopy(state.extra) | based.extra
    based.account = acting
    return based, book


def _settle(library: Library, book_id: str, answer, noted: SyncState | None,
            account: str | None = None) -> tuple[bool, bool]:
    """Under the lock: finish the publication noted in the book's state (or in `noted`, when
    none could be written), with `answer` (what `changes?since=0` said, signed in as `account`
    when not None) for its base when it has none yet. (finished, the state on disk). Whatever fails of the local steps, the
    state is written with what was done, and still notes the publication; nothing is
    written when nothing changed."""
    read, version, stored = library.read_for_sync(book_id)
    state = stored or noted
    if not is_publishing(state):
        return True, True
    if not is_book_id(state.book):
        return False, False  # never made a file name
    note = state.extra[PUBLISHING]
    state, book = copy.deepcopy(state), read
    missing = False
    if not state.header:
        if answer is None:
            missing = True
        else:
            state, book = _based(state, read, answer, account)
    named = copy.deepcopy(book)
    named["id"] = state.book  # the one change publishing makes to the document
    reorder(named, BOOK_ORDER)
    id_inside = True
    if named != read:
        try:
            library.replace_document(book_id, version, named)
        except (Conflict, OSError):
            id_inside = False
            missing = True
    if id_inside and library.transcript_name(book_id) == WORKING:
        try:
            library.rename_transcript(book_id, f"{state.book}.json")
        except OSError:
            missing = True
    if missing:
        state.extra[PUBLISHING] = note
    else:
        state.extra.pop(PUBLISHING, None)
    if stored is not None and state.to_dict() == stored.to_dict():
        return not missing, True
    try:
        library.save_sync_state(book_id, state)
    except OSError:
        return False, False
    return not missing, True
