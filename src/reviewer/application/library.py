"""The books under one folder, and what a reviewer does with them.

A book is a folder of scans with a transcript inside it. A book's id is its position in
the sorted list, as text. Everything written stays inside the book's folder: the
transcript, its backups, and the records the reviewer ticked as done.
"""
from collections import Counter
from collections.abc import Callable
from pathlib import Path

from reviewer.application.ports import Clock, DoneMarks, Scans, SyncStore, Transcripts
from reviewer.domain import details, document, progress
from reviewer.domain.changes import credited_indexes, noted_before_save
from reviewer.domain.errors import Conflict, Invalid, Unsupported, Unusable
from reviewer.domain.spec import check_spec
from reviewer.domain.sync import PUBLISHING, SyncState, is_book_id, is_publishing
from reviewer.vendor.gds_validate import validate_book

WORKING = "t.json"  # a transcript still being worked on: not published yet
OTHER_STATE = "the sync state is for another book"
UNREADABLE_STATE = "the sync state could not be read back, so it was not written"
DETAILS_INVALID = "the details are not valid"

# What reading a book that cannot be opened raises: a broken file, a later spec, another
# shape or ids that cannot serve as addresses.
UNREADABLE = (KeyError, ValueError, TypeError, AttributeError, Unsupported, Unusable)


class DetailsInvalid(Exception):
    """The book with the details asked for would not be a valid document: `problems` are the
    validator's lines. Nothing was written."""

    def __init__(self, problems: list[str]):
        super().__init__(DETAILS_INVALID)
        self.problems = problems


class Library:
    def __init__(self, transcripts: Transcripts, done_marks: DoneMarks, scans: Scans, clock: Clock,
                 sync: SyncStore, signed_in: Callable[[str], str | None] | None = None):
        """`signed_in` gives the id of the account signed in to a repository (by its address),
        None when there is none: a change saved under it in a book whose copy is another
        account's is its own (see `_note_earlier`). Without it nothing is noted."""
        self._transcripts = transcripts
        self._done_marks = done_marks
        self._scans = scans
        self._clock = clock
        self._sync = sync
        self._signed_in = signed_in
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
                 "records": 0, "done": 0, "status": "draft", "error": True, "parts": [],
                 "repository": None}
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
            state = self._sync_state(folder, book)
            if state:
                entry["repository"] = {"address": state.repository, "revision": state.revision}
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

    def transcript_name(self, book_id: str) -> str:
        """What the book's transcript file is called: t.json while it is being worked on,
        <id>.json once it is published."""
        return self._transcripts.file_name(self._folder(book_id))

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

    def stamp(self, book_id: str) -> str | None:
        """A token that changes whenever the book's transcript does, or its sync file comes or
        goes, got without reading either; None when the transcript is not there."""
        folder = self._folder(book_id)
        try:
            return f"{self._transcripts.version(folder)}:{int(self._sync.exists(folder))}"
        except OSError:
            return None

    def private_book(self, book_id: str) -> dict | None:
        """The document of a book that belongs to no repository; None for a book of one, and
        for one that cannot be opened."""
        folder = self._folder(book_id)
        try:
            book, _ = self.load(book_id)
        except (*UNREADABLE, OSError):
            return None
        return None if self._sync_state(folder, book) else book

    def _load_current(self, book_id: str, version: str) -> tuple[Path, dict]:
        """The book to change, refused when it changed on disk since `version`."""
        folder = self._folder(book_id)
        book, current = self.load(book_id)
        if version != current:
            raise Conflict(f"{self.name(folder)}/{self._transcripts.file_name(folder)} changed on disk")
        return folder, book

    def save_value(self, book_id: str, version: str, record: str, key: str, value: str) -> str:
        """Write one value of the record whose id is `record`; return the new version."""
        folder, book = self._load_current(book_id, version)
        self._note_earlier(book_id, folder, book)
        document.edit_value(book, record, key, value, self._clock.today())
        return self._transcripts.write(folder, book, version)

    def set_status(self, book_id: str, version: str, part: str, status: str) -> str:
        """Mark one part as a draft or as done."""
        folder, book = self._load_current(book_id, version)
        self._note_earlier(book_id, folder, book)
        if not document.set_part_status(book, part, status):
            return version
        return self._transcripts.write(folder, book, version)

    def details(self, book_id: str) -> dict:
        """What the details form shows: the book's details (domain.details), its version,
        `credited`, the positions in `header.authors` of the authors the book's repository
        credited (changes.credited_indexes, as a push keeps them; [] for a local book), and
        `problems`, what the validator finds in the book as it is (the form saves over them)."""
        folder = self._folder(book_id)
        book, version = self.load(book_id)
        state = self._sync_state(folder, book)
        return details.details_of(book) | {"version": version,
                                           "credited": credited_indexes(book.get("authors"), state.header.get("authors"))
                                           if state else [],
                                           "problems": self._problems(folder, book)}

    def _problems(self, folder: Path, book: dict) -> list[str]:
        # A working file's name is no business of the spec's; a published one is named after its id.
        name = self._transcripts.file_name(folder)
        return validate_book(book, None if name == WORKING else name)

    def set_details(self, book_id: str, version: str, header: dict, parts: dict) -> str:
        """Write the book's details (domain.details.with_details); the new version. Refused,
        with nothing written: Conflict when the file changed on disk since `version`, Invalid
        for a key or a part the form does not edit, DetailsInvalid when the edit gives the book
        a problem it did not have. A problem the book had already (a record still being worked
        on) is no refusal: the validator's lines before and after are compared, each line one
        problem of one item as the validator words it, counted, so that an edit that makes a
        problem worse (another record out of the years, a line said once more) is refused, with
        only what it adds. Invalid also for a text that cannot be written (domain.details),
        before any file is touched. The dates stay: they are the document's own, and a pull or a
        push keeps them as they are."""
        folder, book = self._load_current(book_id, version)
        try:
            new = details.with_details(book, header, parts)
        except ValueError as problem:
            raise Invalid(str(problem)) from problem
        if new == book:
            return version
        problems = list((Counter(self._problems(folder, new)) - Counter(self._problems(folder, book))).elements())
        if problems:
            raise DetailsInvalid(problems)
        document.check_shape(new)
        self._note_earlier(book_id, folder, book)
        return self._transcripts.write(folder, new, version)

    def _note_earlier(self, book_id: str, folder: Path, book: dict) -> None:
        """Before a change of `book` (as it is on disk) is saved: when the account signed in to its
        repository is not the one whose its changes are (another account's copy, not pulled under
        this one yet), what was changed until now is noted as that other account's, so that what
        this one saves is its own (changes.noted_before_save). The sync state only."""
        if self._signed_in is None:
            return
        state = self._sync_state(folder, book)
        if state is None:
            return
        noted = noted_before_save(book, state, self._signed_in(state.repository))
        if noted is not None:
            self.save_sync_state(book_id, noted)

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

    def carry_done(self, book_id: str, record: str, new: str) -> bool:
        """Before the record `record` is given the id `new`: tick `new` too, if `record` is
        ticked, so that the mark is never lost on the way (an id the document lacks is not
        read as ticked). Whether it was ticked."""
        folder = self._folder(book_id)
        book, _ = self.load(book_id)
        done = self._done_ids(folder, book)
        if record not in done:
            return False
        self._done_marks.write(folder, done + [new])
        return True

    def tidy_done(self, book_id: str) -> None:
        """Keep only the ticks of records the document has."""
        folder = self._folder(book_id)
        book, _ = self.load(book_id)
        self._done_marks.write(folder, self._done_ids(folder, book))

    def set_done(self, book_id: str, record: str, done: bool) -> list[str]:
        folder = self._folder(book_id)
        book, _ = self.load(book_id)
        result = progress.mark(book, self._done_ids(folder, book), record, done)
        self._done_marks.write(folder, result)
        return result

    def _belongs(self, folder: Path, book: dict, state: SyncState) -> bool:
        """Whether `state` is the state of the transcript `book` in `folder`: it names the
        document's id; or it notes a publication under way (the repository took the book
        and the issued id may not be in the document yet) and the transcript is still the
        working one, t.json. The name is not asked about otherwise: a publication whose
        rename did not happen has the issued id inside and is still called t.json."""
        if state.book == book.get("id"):
            return True
        # Only for the document that was sent: a t.json written later beside it is another.
        return is_publishing(state) and state.extra[PUBLISHING].get("id") == book.get("id") \
            and self._transcripts.file_name(folder) == WORKING

    def _sync_state(self, folder: Path, book: dict) -> SyncState | None:
        """What the book remembers of its repository. A state that is broken, or that
        is for another book than the transcript beside it, is as good as none: the book
        is then a local one, and the stored state is left as it is."""
        state = SyncState.from_dict(self._sync.read(folder))
        return state if state and self._belongs(folder, book, state) else None

    def sync_state(self, book_id: str) -> SyncState | None:
        """None for a book that belongs to no repository, or that cannot be opened."""
        folder = self._folder(book_id)
        try:
            book, _ = self.load(book_id)
        except (*UNREADABLE, OSError):
            return None
        return self._sync_state(folder, book)

    def publications_under_way(self) -> list[str]:
        """The ids of the books whose sync file notes a publication not finished. Only the
        small sync files are read: a folder of many books opens as fast as before."""
        found = []
        for index, folder in enumerate(self.folders):
            data = self._sync.read(folder)
            if isinstance(data, dict) and isinstance(data.get(PUBLISHING), dict):
                found.append(str(index))
        return found

    def read_for_sync(self, book_id: str) -> tuple[dict, str, SyncState | None]:
        """The book, its version and its sync state (None for a local book), read together
        for a pull or a push. Raises as `load` does for a book that cannot be opened."""
        book, version = self.load(book_id)
        return book, version, self._sync_state(self._folder(book_id), book)

    def replace_document(self, book_id: str, version: str, book: dict) -> str:
        """Write `book` in place of the transcript read at `version`, through the same backup
        and the same check as an edit: Conflict when the file changed on disk since. The new
        version. updatedAt is the caller's: a pull is not the person's edit."""
        folder, _ = self._load_current(book_id, version)
        check_spec(book)
        document.check_shape(book)
        return self._transcripts.write(folder, book, version)

    def save_sync_state(self, book_id: str, state: SyncState) -> None:
        """Write the book's state. Never in place of a stored state of another book: that is
        the only link to a book of a repository, which a t.json made beside it must not cut."""
        folder = self._folder(book_id)
        book, _ = self.load(book_id)
        if not self._belongs(folder, book, state):
            raise Invalid(OTHER_STATE)
        stored = SyncState.from_dict(self._sync.read(folder))
        if (stored is None and self._sync.exists(folder)) or (stored is not None and stored.book != state.book):
            raise Invalid(OTHER_STATE)  # another book's, or one this app cannot read (a newer app's)
        data = state.to_dict()
        if SyncState.from_dict(data) is None:
            raise Invalid(UNREADABLE_STATE)  # written, it would cut the book off its repository for good
        self._sync.write(folder, data)

    def set_aside_sync_state(self, book_id: str) -> str:
        """Unlink the book from its repository: the sync file renamed, nothing deleted. Its new name."""
        return self._sync.set_aside(self._folder(book_id))

    def note_publication(self, book_id: str, state: SyncState) -> None:
        """Write the first state of a publication the repository took: only in a folder that
        holds no sync file at all."""
        if self._sync.exists(self._folder(book_id)):
            raise Invalid(OTHER_STATE)
        self.save_sync_state(book_id, state)

    def unreadable_link(self, book_id: str) -> bool:
        """Whether the book's folder holds a sync file this app cannot read: damaged, or of a
        format a newer app writes. It is a link to some repository all the same."""
        folder = self._folder(book_id)
        return self._sync.exists(folder) and SyncState.from_dict(self._sync.read(folder)) is None

    def stored_state(self, book_id: str) -> SyncState | None:
        """The state in the book's folder, whichever book it is for."""
        return SyncState.from_dict(self._sync.read(self._folder(book_id)))

    def published_beside(self, book_id: str) -> list[str]:
        """The published transcripts in the book's folder other than its own."""
        return self._transcripts.published_names(self._folder(book_id))

    def shadowed(self, book_id: str) -> str | None:
        """For a t.json made beside a published book of a repository (its state names another
        transcript, which is there): that transcript's name. Else None."""
        folder = self._folder(book_id)
        if self._transcripts.file_name(folder) != WORKING:
            return None
        stored = SyncState.from_dict(self._sync.read(folder))
        if stored is None or not is_book_id(stored.book) or self.sync_state(book_id) is not None:
            return None
        name = f"{stored.book}.json"
        return name if name in self._transcripts.published_names(folder) else None

    def writable(self, book_id: str) -> bool:
        return self._sync.writable(self._folder(book_id))

    def publishing_marks(self, book_id: str) -> dict[str, dict]:
        """The publications of the book whose outcome is not known, by repository address:
        {startedAt, sha256, original}."""
        data = self._sync.read_mark(self._folder(book_id))
        if not isinstance(data, dict):
            return {}
        return {address: entry for address, entry in data.items() if isinstance(entry, dict)}

    def marks_unreadable(self, book_id: str) -> bool:
        """Whether the book's markers' file is there and cannot be read as markers (damaged, or
        not an object): a publication whose outcome is not known, to what repository not known."""
        folder = self._folder(book_id)
        return self._sync.mark_exists(folder) and not isinstance(self._sync.read_mark(folder), dict)

    def clear_marks(self, book_id: str) -> None:
        """Take the markers' file away, whatever is in it: the person's word to publish anyway."""
        self._sync.remove_mark(self._folder(book_id))

    def mark_publication(self, book_id: str, address: str, entry: dict) -> None:
        """Note, before it is sent, a publication to `address`; the others stay as they are."""
        self._sync.write_mark(self._folder(book_id), self.publishing_marks(book_id) | {address: entry})

    def unmark_publication(self, book_id: str, address: str) -> None:
        """Forget the publication to `address` (its outcome is known); the file goes with the last."""
        marks = self.publishing_marks(book_id)
        if address not in marks:
            return
        del marks[address]
        folder = self._folder(book_id)
        if marks:
            self._sync.write_mark(folder, marks)
        else:
            self._sync.remove_mark(folder)

    def forget_settled_mark(self, book_id: str, address: str) -> None:
        """The book's state names `address`: a publication to it is settled, whatever a marker
        left by a crash says. A marker that cannot be changed now is changed another time."""
        try:
            self.unmark_publication(book_id, address)
        except OSError:
            pass

    def raw_document(self, book_id: str) -> tuple[bytes, str]:
        """The transcript's file as it is, byte for byte, and its version: what publishing
        sends."""
        return self._transcripts.read_bytes(self._folder(book_id))

    def rename_transcript(self, book_id: str, new_name: str) -> None:
        """Call the book's transcript `new_name` (t.json becomes <id>.json once published).
        The book keeps its id in the list; FileExistsError when that name is taken."""
        self._transcripts.rename(self._folder(book_id), new_name)

    def scan_path(self, book_id: str, scan_id: str) -> Path | None:
        """The image in the book's folder whose file name, without extension, is scan_id."""
        try:
            folder = self._folder(book_id)
        except KeyError:
            return None
        if not scan_id:
            return None
        return self._scans.find(folder, scan_id)
