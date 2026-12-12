"""Pulling, pushing, undoing and resolving one book of a repository: the domain's rules
(domain/changes.py, pull.py, push.py) put to the book's files and to the repository in an
order that never loses local work and never leaves a file half-written.

Every operation reads under the page's lock, asks the repository without it (a slow
repository must not stop the person's editing), and writes under it again through the
version check, which is what catches an edit made in between. The transcript is written
before the sync state: a state that could not be written after it leaves the base where it
was, and the next pull asks the same `since` again, which `apply_pull` takes harmlessly. One
pull or push of a book runs at a time.

Ownership is decided against the acting account: the one signed in to the book's repository,
else the one this copy last signed in as (the state's `account`). A state read from a file of
format 1 is rebased by the first signed-in pull or push (`changes?since=0`), after a
publication cut short is finished; a check only asks, and writes nothing. A push sends the withdrawals, then the inputs a batch at a
time, each noted in the state before it goes (so that a lost answer never makes the next pull
misread the person's later work), and pulls at once when the repository applied anything. A
book the repository removed is said in the state (`bookRemoved`, with the moderator's note)
and asked about no more; it becomes a local book only when the person keeps it as one.

Publishing a local book, and finishing a publication cut short, are publishing.py's; they
run here under the same lock and the same one-at-a-time guard of the book. The view the page is
given is sync_view.py's, a history's shape histories.py's, and what an undo puts back the
domain's (restore.py).
"""
import copy
import math
import threading
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from pathlib import Path

from reviewer.application import discussion as discussing
from reviewer.application.accounts import Accounts, SignInNeeded
from reviewer.application.histories import commit_page, commits_page, entries, log_entries
from reviewer.application.library import WORKING, Library
from reviewer.application.ports import Clock
from reviewer.application.publishing import Publishing
from reviewer.application.refusals import Refused, bad_answer, unreadable_link
from reviewer.application.repository import OUT_OF_REACH, RepositoryError, nothing_stored
from reviewer.application.session import NO_FOLDER
from reviewer.application.sync_view import (
    BOOK_REMOVED,
    PULLING,
    book_view,
    is_pulling,
    is_removed,
    is_unbased,
    local_view,
    pulled_view,
    pushed_view,
    refused_input,
)
from reviewer.domain import push as push_rules
from reviewer.domain.changes import local_changes
from reviewer.domain.document import reorder
from reviewer.domain.errors import Conflict, Invalid
from reviewer.domain.pull import Pulled, RebaseNeedsAccount, after_replace, apply_pull
from reviewer.domain.push import apply_results, awaiting, selected, withdrawals
from reviewer.domain.record_ids import new_record_id
from reviewer.domain.restore import (
    fill_rejected,
    find,
    lacking,
    own_rejected,
    restore,
    restore_description,
    restore_status,
)
from reviewer.domain.sync import SyncState, acting_account, is_publishing
from reviewer.vendor.gds_validate import BOOK_ORDER, RECORD_ID

LOCAL = "this book does not belong to a repository"
NOT_LISTED = "this book's repository is not in your list: add it again"
CONFLICTS_FIRST = "resolve the conflicts first"
BUSY = "another pull or push of this book is still running"
NOTHING_TO_UNDO = "there is no change to undo there"
UNDO_ONE = "name one record or one part to undo"
NOT_IN_CONFLICT = "that record is not in conflict"
KEEP = "keep must be mine or theirs"
NOT_A_RECORD = "that is not a record's id"
NOT_A_PART = "that is not a part of this book"
HISTORY_ONE = "name one record, one part or the description"
NOT_A_CURSOR = "that is not a cursor"
NOT_A_COMMIT = "that is not a commit's id"
NOT_A_MESSAGE = "a message is text of at most 500 characters"
NOT_REJECTED = "that is not a rejected record of yours"
SEND_AGAIN_ONE = "name one record, one part or the description to send again"
NOT_REMOVED = "this book is still in its repository"
WORKING_TAKEN = "a file named t.json is already in this folder"
# What a withdrawal may be answered that leaves nothing to do: the suggestion was decided, or
# is gone. Either way the state forgets it, and the next pull says what became of it.
HARMLESS = ("not_waiting", "not_found")
MESSAGE_LIMIT = 500  # characters of a push's message, as the protocol takes it
# In the state's unknown keys: the revision at which the book's rejected records were last read
# to the end and an own rejected text was still lacking; they are not read again at it.
REJECTED_READ = "rejectedRead"


@dataclass
class _Read:
    """A book as read for one operation."""

    library: Library
    book_id: str
    folder: Path
    book: dict
    version: str
    state: SyncState | None


class Syncing:
    def __init__(self, library: Callable[[], Library | None], accounts: Accounts, clock: Clock,
                 lock: threading.Lock | None = None):
        """`library` gives the open folder's books (None: no folder open); it is asked once per
        operation. `lock` (a new one when None) is the one the page's edits are made under:
        every read and write of a book's files here takes it, and no request to a repository
        is made while it is held."""
        self._library = library
        self._accounts = accounts
        self._clock = clock
        self.lock = lock or threading.Lock()
        self._guard = threading.Lock()  # over `_running` only
        self._running: set[Path] = set()  # the book folders a pull or push is working on
        self._incoming: dict[Path, int] = {}  # by book folder: what `check` last counted
        self._publishing = Publishing(accounts, self.lock, clock)

    # What the page asks

    def view(self, book_id: str) -> dict:
        """The SyncView of a book. Never asks the repository."""
        return self._view(self._read(self._open(), book_id))

    def check(self, book_id: str) -> dict:
        """The view, with `incoming` the number of records changed in the repository since the
        base. It only asks: it never writes a file, never pulls, never rebases a state of format
        1 nor finishes a publication cut short (Pull and Push do those, and the page reads the
        book again after them). Nothing is counted while what this copy sent is not confirmed (a
        pull is owed: its own changes would be counted) nor while a publication is unfinished. A
        repository out of reach gives `incoming` None and `unreachable`."""
        library = self._open()
        read = self._read(library, book_id)
        state = self._listed_state(read)
        if is_removed(state) or is_publishing(state):
            return self._view(read, unreachable=False)
        try:
            answer = self._accounts.call_open(state.repository, lambda r, t: r.changes(state.book, state.revision, t))
        except RepositoryError as problem:
            if problem.code == "book_removed":
                self._mark_removed(read, problem)
                return self._view(self._read(library, book_id), unreachable=False)
            if problem.code not in OUT_OF_REACH and problem.status is not None and problem.status < 500:
                raise
            self._incoming.pop(read.folder, None)
            return self._view(self._read(library, book_id), unreachable=True)
        records = answer.get("records") if isinstance(answer, dict) else None
        if not isinstance(records, list):
            raise bad_answer()
        with self.lock:  # a pull finishing meanwhile resets the count: it must not come back stale
            read = self._read_unlocked(library, book_id)
            if read.state is not None and read.state.revision == state.revision and not read.state.unconfirmed:
                self._incoming[read.folder] = len(records)
            else:
                self._incoming.pop(read.folder, None)
        return self._view(read, unreachable=False)

    def pull(self, book_id: str) -> dict:
        """Take in what changed in the repository since the base. The view, with `pulled`
        (none when the repository says the book was removed: the view says that)."""
        library = self._open()
        with self._alone(self._read(library, book_id)) as first:
            pulled = None
            # A publication cut short of a book the repository removed has nothing to finish
            # nor to ask: its base was never taken.
            if not (is_removed(first.state) and is_publishing(first.state)):
                read = self._finished(first)
                state = self._listed_state(read)
                if not (is_removed(state) and is_publishing(state)):
                    pulled = self._pull(read, state)
        more = {} if pulled is None else {"pulled": pulled_view(pulled)}
        return self._view(self._read(library, book_id), **more)

    def push(self, book_id: str, only: list[str] | None = None, message: str | None = None) -> dict:
        """Send the local changes: the item's own waiting (or rejected) ones and every add go in
        at once, the rest as suggestions; then a pull, when anything went in. The view, with
        `pushed` (and `pulled`). Needs a session even with nothing to send.

        `only` names the changes to send (`change_key`), None for all; the others stay local
        changes, as before. What was undone is withdrawn whatever `only` says. `message` is what
        the person says the push is: trimmed, at most MESSAGE_LIMIT characters, and sent with
        every request of the push; empty or None, none is sent.

        A push that finished a publication cut short, or pulled first (a state of format 1,
        another account signed in, a pull cut short), wrote the book before sending: `pushed`
        says so (`reread`, for the page to read it again whatever went in), and `pulledFirst`
        what that pull brought, as a pull says it. A conflict it found stops the push there. A
        push that ends in an error once it wrote the book says so on the error (`written`)."""
        said = _message(message)
        library = self._open()
        throttled = None
        pulled = None
        more: dict = {}
        with self._alone(self._read(library, book_id)) as first:
            try:
                if is_removed(self._listed_state(first)):
                    return self._view(first, pushed=pushed_view())
                reread = is_publishing(first.state)
                read = self._finished(first)
                state = self._listed_state(read)
                if is_removed(state):
                    return self._view(read, pushed=pushed_view(reread=reread))
                if state.conflicts:
                    raise Refused(CONFLICTS_FIRST)
                self._accounts.require(state.repository)
                account = self._signed_in_id(state)
                if account is None:
                    raise SignInNeeded(state.repository)
                if state.rebase or state.account != account or is_pulling(state):
                    # The account a pull takes, with what changes for an earlier one: before anything is sent.
                    found = self._pull(read, state)
                    reread = True
                    if found is None:
                        return self._view(self._read(library, book_id), pushed=pushed_view(reread=True))
                    more["pulledFirst"] = pulled_view(found)
                    read = self._read(library, book_id)
                    state = self._listed_state(read)
                    if state.conflicts:
                        return self._view(read, pushed=pushed_view(reread=True), **more)
                pushed, throttled = self._send(read, state, account, only, said)
                pushed["reread"] = reread
                if pushed["applied"]:
                    try:
                        again = self._read(library, book_id)
                        pulled = self._pull(again, self._listed_state(again))
                    except (RepositoryError, SignInNeeded, Conflict, OSError, Invalid, Refused):
                        pulled = None  # the next pull takes it: what was applied is noted till then
            except Exception as problem:
                self._say_written(problem, first, more)
                raise
        read = self._read(library, book_id)
        # A pull is owed for what a refusal said (`behind`), and for what was sent and is not settled.
        pushed["needsPull"] = pushed["needsPull"] or (read.state is not None and bool(read.state.unconfirmed))
        more |= {"pushed": pushed} | ({"pulled": pulled_view(pulled)} if pulled is not None else {})
        return self._view(read, **more) | {"throttled": None if throttled is None else {"minutes": throttled}}

    def _say_written(self, problem: Exception, first: _Read, more: dict) -> None:
        """A push that ends in `problem` after it wrote the book (a publication finished, the
        pull it made first): `problem.written` says so, {reread, pulledFirst?}, for the page to
        read the book again and say what that pull brought along with the error."""
        try:
            now = self._read(first.library, first.book_id).version
        except (OSError, Invalid, KeyError, ValueError, TypeError, AttributeError):  # not readable: read again all the same
            now = None
        if "pulledFirst" in more or now != first.version:
            problem.written = {"reread": True} | ({"pulledFirst": more["pulledFirst"]} if "pulledFirst" in more else {})

    def undo(self, book_id: str, record: str | None = None, part: str | None = None, description: bool = False) -> dict:
        """Put back the base of one record (its text, its part and place; a local add goes,
        a local remove comes back; an own rejected record its rejected text, and no more sent
        again), of one part's status, or (`description`) of the header and the parts'
        definitions, their order and which parts there are. A waiting suggestion for it is
        withdrawn at the next push: nothing is sent now."""
        library = self._open()
        with self.lock:
            read = self._read_unlocked(library, book_id)
            state = self._state(read)
            self._not_running(read)
            if [record is not None, part is not None, description].count(True) != 1:
                raise Invalid(UNDO_ONE)
            if is_unbased(state):
                raise Invalid(NOTHING_TO_UNDO)  # no base yet to put back: nothing is a change
            book = copy.deepcopy(read.book)
            again = isinstance(record, str) and record in state.rejected and state.rejected[record].send_again
            if record is not None:
                changed = restore(book, state, record, acting_account(self._signed_in_id(state), state), as_sent=True)
            elif description:
                changed = restore_description(book, state)
            else:
                changed = restore_status(book, state, part)
            if not changed and not again:
                raise Invalid(NOTHING_TO_UNDO)
            if changed:
                if part is None:
                    self._touch(book)
                library.replace_document(book_id, read.version, book)
            # A rejected suggestion of it marked to be sent again is not, once its change is undone.
            unmarked = push_rules.not_sent_again(state, record, part, description)
            if record in state.conflicts or again or unmarked is not state:  # what is left to choose between is gone
                state = copy.deepcopy(unmarked)
                state.conflicts.discard(record)
                if again:
                    state.rejected[record].send_again = False
                library.save_sync_state(book_id, state)
            read = self._read_unlocked(library, book_id)
        return self._view(read)

    def resolve(self, book_id: str, record: str, keep: str) -> dict:
        """End a conflict: `theirs` takes the repository's record into the document (or takes
        the record out, when the repository removed it), `mine` leaves the document as it is,
        a local change against the new base, ready to push. A record the repository removed
        cannot be given its id again, so `mine` keeps it under a new id, in its place and
        done if it was: an add like any other."""
        library = self._open()
        with self.lock:
            read = self._read_unlocked(library, book_id)
            state = self._state(read)
            self._not_running(read)
            if keep not in ("mine", "theirs"):
                raise Invalid(KEEP)
            if not isinstance(record, str) or record not in state.conflicts:
                raise Invalid(NOT_IN_CONFLICT)
            if keep == "theirs":
                book = copy.deepcopy(read.book)
                if restore(book, state, record):
                    self._touch(book)
                    library.replace_document(book_id, read.version, book)
            elif record in state.removed and find(read.book, record) is not None:
                self._readd(read, state, record)
            state = copy.deepcopy(state)
            state.conflicts.discard(record)
            library.save_sync_state(book_id, state)
            read = self._read_unlocked(library, book_id)
        return self._view(read)

    def send_again(self, book_id: str, record=None, part=None, description: bool = False) -> dict:
        """Mark to be sent again as it is at the next push, to contest a moderator's reject: the
        acting account's rejected record `record`; else the change of `record` (or of the part
        `part`'s status, or with `description` of the description) whose suggestion a moderator
        rejected and which is held for it. The view."""
        library = self._open()
        with self.lock:
            read = self._read_unlocked(library, book_id)
            state = self._state(read)
            self._not_running(read)
            if [record is not None, part is not None, description].count(True) != 1:
                raise Invalid(SEND_AGAIN_ONE)
            if (record is not None and not isinstance(record, str)) or (part is not None and not isinstance(part, str)):
                raise Invalid(NOT_REJECTED)
            account = acting_account(self._signed_in_id(state), state)
            own = record is not None and record in state.rejected
            try:
                if own:
                    state = push_rules.send_again(state, record, account)
                else:
                    state = push_rules.send_again_suggestion(state, read.book, account, record, part, description)
            except ValueError:
                raise Invalid(NOT_REJECTED if record is not None else push_rules.NOTHING_REJECTED) from None
            library.save_sync_state(book_id, state)
            read = self._read_unlocked(library, book_id)
        return self._view(read)

    def remove_rejected(self, book_id: str, record) -> dict:
        """Take the acting account's rejected record `record` out of the document: a removal
        of it like any other local one, which the next push sends (applied: the record is its
        author's), and which Undo puts back. Refused for anything but an own rejected record in
        the document, and (Conflict) when the transcript changed on disk meanwhile. The view."""
        library = self._open()
        with self.lock:
            read = self._read_unlocked(library, book_id)
            state = self._state(read)
            self._not_running(read)
            account = acting_account(self._signed_in_id(state), state)
            entry = state.rejected.get(record) if isinstance(record, str) else None
            where = find(read.book, record) if entry is not None else None
            if entry is None or record in state.records or not own_rejected(entry, account) or where is None:
                raise Invalid(NOT_REJECTED)
            if entry.content is None or entry.send_again:
                # The base of the removal (and of its Undo) is the text this copy holds of it;
                # once removed it is no longer to be sent again.
                state = copy.deepcopy(state)
                kept = state.rejected[record]
                if kept.content is None:
                    kept.content = copy.deepcopy(where[0]["records"][where[1]])
                kept.send_again = False
                library.save_sync_state(book_id, state)
            book = copy.deepcopy(read.book)
            part, index = find(book, record)
            del part["records"][index]
            self._touch(book)
            library.replace_document(book_id, read.version, book)
            read = self._read_unlocked(library, book_id)
        return self._view(read)

    def keep_local(self, book_id: str) -> dict:
        """Make a book its repository removed a local book: its transcript called t.json again
        and its sync file set aside (`.repository.removed.json`); nothing is deleted. The
        view, now of a local book."""
        library = self._open()
        with self.lock:
            read = self._read_unlocked(library, book_id)
            state = self._state(read)
            self._not_running(read)
            if not is_removed(state):
                raise Refused(NOT_REMOVED)
            # The transcript first: if the sync file cannot be set aside after it, the book is
            # still linked, and keeping it once more does the rest.
            if library.transcript_name(book_id) != WORKING:
                try:
                    library.rename_transcript(book_id, WORKING)
                except FileExistsError:
                    raise Refused(WORKING_TAKEN) from None
            library.set_aside_sync_state(book_id)
            self._incoming.pop(read.folder, None)
            read = self._read_unlocked(library, book_id)
        return self._view(read)

    def _readd(self, read: _Read, state: SyncState, record: str) -> None:
        """Give the record `record`, whose id the repository removed, a new id. Under the lock."""
        book = copy.deepcopy(read.book)
        taken = {r["id"] for part in book["parts"] for r in part["records"]} | set(state.records) | state.removed \
            | set(state.rejected)
        new = new_record_id(taken)
        part, index = find(book, record)
        part["records"][index]["id"] = new
        # The tick goes first, to both ids: if it cannot be written nothing has changed, and if
        # the document then cannot be, the old id still holds it.
        done = read.library.carry_done(read.book_id, record, new)
        self._touch(book)
        read.library.replace_document(read.book_id, read.version, book)
        if done:
            try:
                read.library.tidy_done(read.book_id)
            except OSError:
                pass  # the old id's tick is read as nobody's (the id is never used again), and goes at the next write

    def history(self, book_id: str, record=None, part=None, description: bool = False) -> dict:
        """{entries}: what the repository has kept of a record, of a part's status or of the
        description, oldest first. Reading writes nothing; signed in, the token goes with it (an
        author sees the changes of their own rejected record). The id is checked before it goes
        into a path: a record's by its form, a part's against the parts the base has."""
        if [record is not None, part is not None, bool(description)].count(True) != 1:
            raise Invalid(HISTORY_ONE)
        if record is not None and (not isinstance(record, str) or not RECORD_ID.fullmatch(record)):
            raise Invalid(NOT_A_RECORD)
        read = self._read(self._open(), book_id)
        state = self._listed_state(read)
        if part is not None and (not isinstance(part, str) or part not in {p["id"] for p in state.parts}):
            raise Invalid(NOT_A_PART)
        if record is not None:
            answer = self._asked(read, state, lambda r, t: r.history(state.book, record, t))
        elif part is not None:
            answer = self._asked(read, state, lambda r, t: r.part_history(state.book, part, t))
        else:
            answer = self._asked(read, state, lambda r, t: r.description_history(state.book, t))
        return {"entries": entries(answer)}

    def log(self, book_id: str, before: str | None = None) -> dict:
        """{entries, next}: a page of every history entry of the book, newest first. `before` is
        the `next` of the page before, kept as the repository gave it. Reading writes nothing;
        signed in, the token goes with it, as with a history."""
        if before is not None and not isinstance(before, str):
            raise Invalid(NOT_A_CURSOR)
        read = self._read(self._open(), book_id)
        state = self._listed_state(read)
        return log_entries(self._asked(read, state, lambda r, t: r.log(state.book, before, t)))

    def commits(self, book_id: str, before: str | None = None) -> dict:
        """{commits, next}: a page of the book's commits, newest first; `before` as the log's. A
        repository of protocol 1.0 has none: its `not_found` is raised as it comes. Reading writes
        nothing."""
        if before is not None and not isinstance(before, str):
            raise Invalid(NOT_A_CURSOR)
        read = self._read(self._open(), book_id)
        state = self._listed_state(read)
        return commits_page(self._asked(read, state, lambda r, t: r.commits(state.book, before, t)))

    def commit(self, book_id: str, commit: str, cursor: str | None = None) -> dict:
        """{commit, entries, next}: one commit of the book and a page of its entries, the oldest
        first; `cursor` is the `next` of the page before. Reading writes nothing."""
        if not isinstance(commit, str) or not commit:
            raise Invalid(NOT_A_COMMIT)
        if cursor is not None and not isinstance(cursor, str):
            raise Invalid(NOT_A_CURSOR)
        read = self._read(self._open(), book_id)
        state = self._listed_state(read)
        return commit_page(self._asked(read, state, lambda r, t: r.commit(state.book, commit, cursor, t)))

    # The discussion

    def discussion(self, book_id: str) -> dict:
        """The book's discussion: {comments, people, count, unread, me}. Every comment, oldest
        first (each names the one it answers, `parent`); who a comment may tag; how many there
        are and how many others wrote since this account last read (None when not signed in);
        the account signed in, or None. Reading writes nothing."""
        read = self._read(self._open(), book_id)
        state = self._listed_state(read)
        found: list[dict] = []
        after = None
        for _ in range(discussing.MAX_PAGES):
            page, after = discussing.comments_page(
                self._asked(read, state, lambda r, _t, a=after: r.discussion(state.book, a)))
            found.extend(page)
            if after is None:
                break
        people = discussing.people(self._asked(read, state, lambda r, _t: r.discussion_people(state.book)))
        counted = discussing.summary(self._asked(read, state, lambda r, t: r.discussion_summary(state.book, t)))
        return {"comments": found, "people": people, **counted, "me": self._accounts.signed_in(state.repository)}

    def discussion_summary(self, book_id: str) -> dict:
        """{count, unread}: how many comments the book has, and how many others wrote since this
        account last read them (None when not signed in)."""
        read = self._read(self._open(), book_id)
        state = self._listed_state(read)
        return discussing.summary(self._asked(read, state, lambda r, t: r.discussion_summary(state.book, t)))

    def comment(self, book_id: str, text, parent=None, mentions=()) -> dict:
        """Write a comment as the account signed in: an answer to `parent` when given, tagging
        `mentions` (account ids). The comment as the repository stored it."""
        text = discussing.checked_text(text)
        parent = None if parent is None else discussing.checked_id(parent)
        mentions = discussing.checked_mentions(list(mentions))
        read = self._read(self._open(), book_id)
        state = self._listed_state(read)
        return discussing.comment(self._signed(
            read, state, lambda r, t: r.comment(t, state.book, text, parent, mentions)))

    def mark_read(self, book_id: str, comment: str) -> dict:
        """Mark the comments read up to `comment`: the summary after it."""
        comment = discussing.checked_id(comment)
        read = self._read(self._open(), book_id)
        state = self._listed_state(read)
        self._signed(read, state, lambda r, t: r.mark_read(t, state.book, comment))
        return discussing.summary(self._asked(read, state, lambda r, t: r.discussion_summary(state.book, t)))

    def remove_comment(self, book_id: str, comment: str) -> dict:
        """Remove a comment of this account's (or any, as a moderator): {} once removed."""
        comment = discussing.checked_id(comment)
        read = self._read(self._open(), book_id)
        state = self._listed_state(read)
        self._signed(read, state, lambda r, t: r.remove_comment(t, state.book, comment))
        return {}

    def _signed(self, read, state, ask):
        """As `_asked`, for a request that needs the session: SignInNeeded without one."""
        try:
            return self._accounts.call(state.repository, ask)
        except RepositoryError as problem:
            if problem.code == "book_removed":
                self._mark_removed(read, problem)
            raise

    def _asked(self, read, state, ask):
        """What the repository of `state` answers to `ask(repository, token)`, with the session's
        token when signed in; a book it removed is marked so (the view says it from now on)."""
        try:
            return self._accounts.call_open(state.repository, ask)
        except RepositoryError as problem:
            if problem.code == "book_removed":
                self._mark_removed(read, problem)
            raise

    # Publishing

    def publish(self, book_id: str, address: str, force: bool = False) -> dict:
        """Publish a local book to the repository at `address`: the view, with `published`
        {id, finished}. Only a book of no repository, a valid document, still t.json, in a
        folder that holds no other book's. `force`: even when an earlier publication's
        outcome is not known."""
        library = self._open()
        read = self._read(library, book_id)
        with self._only(read.folder):
            published = self._publishing.publish(library, book_id, address, force)
        return self._view(self._read(library, book_id), published=published)

    def adopt(self, book_id: str, address: str, book: str) -> dict:
        """Link a local book to the repository's book `book`, which is the same: the view,
        with `published` {id, finished}."""
        library = self._open()
        read = self._read(library, book_id)
        with self._only(read.folder):
            published = self._publishing.adopt(library, book_id, address, book)
        return self._view(self._read(library, book_id), published=published)

    def duplicates(self, book_id: str, address: str) -> dict:
        """{books}: the books of the repository at `address` that transcribe the same archive
        file as this one."""
        return {"books": self._publishing.duplicates(self._open(), book_id, address)}

    def _finished(self, read: _Read) -> _Read:
        """The book once a publication of it cut short is finished (RepositoryError when its
        base cannot be taken yet), read again; `read` when there is none. Under the guard."""
        if not is_publishing(read.state):
            return self._read(read.library, read.book_id)
        self._listed_state(read)
        try:
            self._publishing.finish(read.library, read.book_id)
        except RepositoryError as problem:
            if problem.code != "book_removed":
                raise
            self._mark_removed(read, problem)  # removed before it was finished: said, and asked no more
        return self._read(read.library, read.book_id)

    # Pulling and pushing

    def _pull(self, read: _Read, state: SyncState) -> Pulled | None:
        """Pull the book as `read` has it, and write what the pull makes: the document, then the
        state. None when the repository says the book was removed (the state says so then).
        A state of format 1 is rebased: only signed in (SignInNeeded), with everything
        (`since` 0). A state whose lines are stale (`lines_stale`) asks for everything too, signed
        in or not, so that every item's lines are taken. Own rejected records whose text this copy
        lacks are asked for first."""
        if state.rebase and self._accounts.token(state.repository) is None:
            raise SignInNeeded(state.repository)
        since = 0 if state.rebase or state.lines_stale() else state.revision
        try:
            answer, account = self._ask(state, lambda r, t: r.changes(state.book, since, t))
        except RepositoryError as problem:
            if problem.code == "book_removed":
                self._mark_removed(read, problem)
                return None
            raise
        pulled = _pulled(read.book, state, answer, account)
        if account is not None:
            self._read_rejected(pulled, account)
        self._write(read, pulled)
        return pulled

    def _read_rejected(self, pulled: Pulled, account: str) -> None:
        """Give the own rejected records whose text the copy lacks (or may have stale) the text
        the repository keeps for their author: the book's rejected records, page after page
        (no more pages than it has rejected records, and one), until none lacks. When the last
        page leaves one lacking, the revision is noted and they are not read again at it. A
        failure leaves them lacking: the next pull reads again."""
        state = pulled.state
        if not lacking(state, account):
            state.extra.pop(REJECTED_READ, None)
            return
        if state.extra.get(REJECTED_READ) == state.revision:
            return  # read to the end at this revision already: the answer would be the same
        cursor = None
        for _ in range(len(state.rejected) + 1):
            try:
                page = self._accounts.call(state.repository,
                                           lambda r, t, c=cursor: r.book_records(state.book, "rejected", None, c, t))
            except (RepositoryError, SignInNeeded):
                return
            rows = page.get("records") if isinstance(page, dict) else None
            if not isinstance(rows, list):
                return
            pulled.restored += fill_rejected(pulled, [row for row in rows if isinstance(row, dict)], account)
            if not lacking(state, account):
                state.extra.pop(REJECTED_READ, None)
                return
            cursor = page.get("next")
            if not isinstance(cursor, str) or not cursor:
                break
        state.extra[REJECTED_READ] = state.revision

    def _send(self, read: _Read, state: SyncState, account: str, only: list[str] | None = None,
              message: str | None = None) -> tuple[dict, int | None]:
        """Withdraw what was undone, then send the inputs a batch at a time: each batch noted in
        the state before it goes, and the state written after each answer, so that a
        connection lost on the way loses nothing taken, and pushing again sends nothing twice.
        A batch that surely stored nothing (refused whole with a 4xx, `503 unavailable`, or never
        sent) ends the push, its notes taken back. (pushed, the minutes to wait when the repository asked for that)."""
        every = local_changes(read.book, state, account)  # all of them: `withdrawals` takes one left out for undone
        withdrawn, sent, applied, refused, needs_pull, throttled, unknown = 0, 0, 0, [], False, None, 0
        for suggestion in withdrawals(every, state):
            try:
                self._accounts.call(state.repository, lambda r, t, s=suggestion: r.withdraw(t, s))
                withdrawn += 1
            except RepositoryError as problem:
                if problem.code not in HARMLESS:
                    raise
            state = copy.deepcopy(state)
            state.suggestions = [s for s in state.suggestions if s.id != suggestion]
            self._save_state(read, state)
        # Request after request: a later one only for what waited for an earlier one's answer
        # (what follows an add sent again after a refusal), never after one refused whole.
        round_ = push_rules.push_round(selected(every, only, state, read.book), state, read.book)
        stopped = False
        while round_.inputs and not stopped:
            for batch in push_rules.batches(round_.inputs):
                self._save_state(read, awaiting(state, batch))
                try:
                    answer = self._accounts.call(state.repository, lambda r, t, b=batch: r.push(t, state.book, b, message))
                except SignInNeeded:
                    self._save_state(read, state)  # refused at the door: nothing of it was stored
                    raise
                except RepositoryError as problem:
                    if not nothing_stored(problem):
                        raise  # it may have arrived: the notes stay for the next pull to settle
                    self._save_state(read, state)  # nothing of this batch was stored
                    if problem.code == "too_many_requests":
                        throttled = _minutes(problem)
                    elif problem.code == "behind":
                        needs_pull = True
                    elif problem.code == "book_removed":
                        self._mark_removed(read, problem)
                    else:
                        raise
                    stopped = True
                    break
                results = answer.get("results") if isinstance(answer, dict) else None
                try:
                    state, taken = apply_results(state, batch, results)  # the notes as before it went, settled
                except ValueError:
                    raise bad_answer() from None
                self._save_state(read, state)
                applied += taken
                round_.took(batch, results)
                for given, result in zip(batch, results):
                    if isinstance(result, dict) and isinstance(result.get("error"), dict):
                        problem = refused_input(given, result["error"])
                        needs_pull = needs_pull or problem["code"] == "behind"
                        refused.append(problem)
                    elif isinstance(result, dict) and (isinstance(result.get("applied"), dict)
                                                       or (isinstance(result.get("suggestion"), str) and result["suggestion"])):
                        sent += 1
                    else:
                        unknown += 1  # not taken, as the protocol says: the change stays local
            if stopped or not round_.waiting:
                break
            now = selected(local_changes(read.book, state, account), only, state, read.book)
            round_ = push_rules.push_round(now, state, read.book, round_)
        return pushed_view(sent, applied, refused, withdrawn, needs_pull, unknown), throttled

    def _ask(self, state: SyncState, action):
        """`action(repository, token)` with the session if there is one: (its answer, the id of
        the account signed in when the token went with it, else None)."""
        used = {}

        def run(repository, token):
            used["token"] = token
            return action(repository, token)
        answer = self._accounts.call_open(state.repository, run)
        return answer, self._signed_in_id(state) if used.get("token") else None

    def _signed_in_id(self, state: SyncState) -> str | None:
        account = self._accounts.signed_in(state.repository)
        return account["id"] if account and isinstance(account.get("id"), str) else None

    def _mark_removed(self, read: _Read, problem: RepositoryError) -> None:
        """Say in the state that the repository removed the book, with its note; nothing else."""
        note = problem.extra.get("note") if isinstance(problem.extra, dict) else None
        with self.lock:
            current = self._read_unlocked(read.library, read.book_id)
            if current.state is None:
                return
            state = copy.deepcopy(current.state)
            state.extra[BOOK_REMOVED] = {"note": note if isinstance(note, str) else None}
            read.library.save_sync_state(read.book_id, state)
            self._incoming.pop(read.folder, None)

    # Reading and writing

    def _open(self) -> Library:
        library = self._library()
        if library is None:
            raise Refused(NO_FOLDER)
        return library

    def _read(self, library: Library, book_id: str) -> _Read:
        with self.lock:
            return self._read_unlocked(library, book_id)

    @staticmethod
    def _read_unlocked(library: Library, book_id: str) -> _Read:
        book, version, state = library.read_for_sync(book_id)
        if state is not None:  # a publication to its repository is settled, whatever a marker says
            library.forget_settled_mark(book_id, state.repository)
        return _Read(library, book_id, library.folders[int(book_id)], book, version, state)

    def _write(self, read: _Read, pulled: Pulled) -> None:
        """The pulled document (if the pull changed it), then its state. A transcript changed
        on disk since `read` refuses with Conflict, and nothing is written."""
        with self.lock:
            if pulled.book != read.book:
                # Stopped between the two writes, the document would be ahead of its base: the
                # mark says so, and a push pulls first rather than send the repository's changes back.
                marked = copy.deepcopy(read.state)
                marked.extra[PULLING] = True
                read.library.save_sync_state(read.book_id, marked)
                try:
                    read.library.replace_document(read.book_id, read.version, pulled.book)
                except BaseException:
                    try:
                        read.library.save_sync_state(read.book_id, read.state)  # nothing was written after all
                    except (OSError, Invalid):
                        pass  # the mark stays: a needless pull at worst
                    raise
            read.library.save_sync_state(read.book_id, pulled.state)
            self._incoming.pop(read.folder, None)

    def _save_state(self, read: _Read, state: SyncState) -> None:
        with self.lock:
            read.library.save_sync_state(read.book_id, state)

    def _touch(self, book: dict) -> None:
        """An undo or a choice of the repository's text is the person's edit of the readings."""
        book["updatedAt"] = self._clock.today()
        book.setdefault("createdAt", book["updatedAt"])
        reorder(book, BOOK_ORDER)

    @staticmethod
    def _state(read: _Read) -> SyncState:
        if read.state is None:
            if read.library.unreadable_link(read.book_id):
                raise unreadable_link()  # a link all the same: never taken for a local book
            raise Refused(LOCAL)
        return read.state

    def _listed_state(self, read: _Read) -> SyncState:
        state = self._state(read)
        if self._entry(state.repository) is None:
            raise Refused(NOT_LISTED, address=state.repository)
        return state

    def _entry(self, address: str) -> dict | None:
        return next((entry for entry in self._accounts.list() if entry["address"] == address), None)

    @contextmanager
    def _alone(self, read: _Read) -> Iterator[_Read]:
        """Run a pull or a push of the book in `read` with no other one of it at the same time."""
        self._state(read)
        with self._only(read.folder):
            yield read

    @contextmanager
    def _only(self, folder: Path) -> Iterator[None]:
        """Run a pull, push or publish of the book in `folder` with no other one of it."""
        with self._guard:
            if folder in self._running:
                raise Refused(BUSY)
            self._running.add(folder)
        try:
            yield
        finally:
            with self._guard:
                self._running.discard(folder)

    def _not_running(self, read: _Read) -> None:
        """An undo, a resolve or a mark waits for the pull or push of its book: their state is
        written from what they read before it."""
        with self._guard:
            if read.folder in self._running:
                raise Refused(BUSY)

    # The view

    def _view(self, read: _Read, **more) -> dict:
        state = read.state
        if state is None:
            return local_view(read.library, read.book_id) | more
        entry = self._entry(state.repository)
        signed = self._accounts.signed_in(state.repository) if entry is not None else None
        return book_view(read.library, read.book_id, read.book, state, entry, signed,
                         self._incoming.get(read.folder)) | more


def _message(message) -> str | None:
    """What a push is, as the protocol takes it: the text trimmed, None when there is none; Invalid
    when it is not text or is over MESSAGE_LIMIT characters."""
    if message is None:
        return None
    if not isinstance(message, str):
        raise Invalid(NOT_A_MESSAGE)
    said = message.strip()
    if len(said) > MESSAGE_LIMIT:
        raise Invalid(NOT_A_MESSAGE)
    return said or None


def _minutes(problem: RepositoryError) -> int:
    seconds = problem.extra.get("retryAfter") if isinstance(problem.extra, dict) else None
    seconds = seconds if isinstance(seconds, int) and not isinstance(seconds, bool) and seconds > 0 else 60
    return max(1, math.ceil(seconds / 60))


def _pulled(book: dict, state: SyncState, answer, account: str | None) -> Pulled:
    """`apply_pull` against the acting account (`account`, the one signed in when the answer
    was asked with its token), an answer it cannot take said as the repository's fault. A book
    that answers is not a removed one."""
    try:
        pulled = apply_pull(book, state, answer, acting_account(account, state), after_replace(state),
                            signed_in=account is not None)
    except RebaseNeedsAccount:
        raise SignInNeeded(state.repository) from None
    except (ValueError, TypeError, KeyError, AttributeError):
        raise bad_answer() from None
    pulled.state.extra.pop(BOOK_REMOVED, None)
    pulled.state.extra.pop(PULLING, None)
    return pulled


