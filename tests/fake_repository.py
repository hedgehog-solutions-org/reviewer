"""A transcription repository that lives in memory, for tests: an `http.server` on 127.0.0.1 that
speaks the Genealogical Repository Protocol (genealogical-document-spec/PROTOCOL.md) as a client
meets it. Every later test runs against it, so it follows that file rule by rule.

    with FakeRepository() as fake:               # or fake.start() ... fake.stop()
        repo = HttpRepository(fake.address)      # fake.start() returns the address too
        repo.request_code("olena@example.org")
        session = repo.open_session("olena@example.org", fake.code_for("olena@example.org"), "Olena", rules=True)

What it answers: `GET /v1`; `GET /v1/books` (`q` as the protocol's Book search reads it: its terms, each
contained in the title, place, description, archive name or archive reference whatever the case, or,
with no digit, its folded words fitting words of the title, place or description at `match`; the filters
`place`, `yearFrom`, `yearTo`, `archiveName` (the archive's exact name), the exact `archive` with
`fonds`/`inventory`/`file` (the duplicate check), and `reference`;
`page_size` books a page; `hidden` is not imitated: no book is hidden); `GET /v1/places` and `GET /v1/archives`
(each different one of the books, with its count, most books first, 20 and 200 at most); a book's summary,
document (with `Revision`), `changes?since=`, records
(`review`, `part`, a page of `page_size`), and the histories of a record, a part's status and the
description; `GET /v1/records` (record search: the protocol's fold, doubt marks taken away, every
word fitting a word of the values at `match` (100, 90, 75, 50 or 30; the fit rule is written again
here, apart from the app's), narrowed by `book`, `type`, `yearFrom`, `yearTo` and the book filters
`place`, `archiveName` and `reference`; 20 hits a page and 200 a query). A `match`, `type` or year the
protocol does not take, and a `q`, `place`, `archiveName` or `reference` over 200 characters, are
`400 invalid_request`; sign-in (codes through
`code_for`, a first sign-in asking for `name`, 5 attempts a code, 5 codes an hour,
`expiresAt`), sign-out, `GET /v1/account`; `POST /v1/books`; `POST /v1/books/{id}/changes`; withdrawing.
`GET /v1/rules` answers a page for people (`text/html`); `GET /v1/messages` answers the 20 newest
messages not taken back, newest first. A sign-in without `rules: true` is `422 rules_required`
unless the account already has the moderator or admin role. Only an explicit confirmation is
noted in `rules_confirmed` (an account's e-mail, then when).
A removed book answers `410 book_removed` with its note on every path that names it. HEAD is
answered as GET, and any path or method the protocol does not list is `404 not_found`
(`PUT /v1/books/{id}` and `POST /v1/books/{id}/suggestions` among them).

Review is per item, as the protocol's tables say: a record, a part's status and the description are
each `waiting` (with an author), `accepted`, or (a record) `rejected`. A push judges each input in order
against the book as the inputs before it leave it: the caller's own waiting or rejected item and every
add are applied at once, anything else is a suggestion; `behind`, `invalid_request` (one input per
item, a change that changes nothing but the resend of one's own rejected record), `invalid_document`
with `problems`, `cannot_move` and `rejected_record`. Every item carries its last line, computed from
its history (the newest `created`, `changed`, `approved`, `accepted`, `removed`, or `rejected` of the item
itself) and its `written` line (the newest `created`, `changed`, `approved` or `removed`, as the protocol says,
a suggestion's author for an approved suggestion; for a part's status also the `rejected` of a waiting
`done`); every history entry and line has the `email` of the account that acted; histories carry `diff`s as
the protocol orders them, an `authors` entry without `email`. `GET /v1/books/{id}/log` answers every entry
of the book newest first, `limit` (default 50) a page, `before` the `next` of the page before. A book's
discussion: its comments oldest first (`discussion_page` a page, `after` the `next`), the summary with what
the caller has not read, the people who may be tagged, writing a comment (text, parent, mentions, checked as
the protocol says), marking read, and removing one's own comment (or any, as a moderator); the e-mails the
reference server sends are not imitated. `comment_as(email, book, text, parent=None, via="app")` writes a
comment as another account would, and `comments` holds them all.

What one request writes in a book is kept together as a commit, and every
history entry has its `commit`. Publishing (`POST /v1/books`, and `seed`), a push, withdrawing a
suggestion and each of the moderator's helpers below make one when they write an entry; a push has
the `message` it was sent (a string of at most 500 characters after trimming, else `invalid_request`;
empty after trimming: none) and answers the commit's id as `commit`. `GET /v1/books/{id}/commits`
(`limit` default 50, `before` the `next` of the page before) answers the book's commits newest first,
with `entries` and `counts`, and `GET /v1/books/{id}/commits/{commit}` the commit and a page of its
entries (`limit`, `cursor`) as the log has them, oldest first.

The moderator is played by the test, in memory, with no request (each raises ValueError, the
protocol's code first in the message, where the protocol answers an error):

    fake.accept(book, records=None, part=None, statuses=None, description=False, by=None, revision=None)
    fake.reject_items(book, note, records=None, statuses=None, by=None, part=None, revision=None)
    fake.approve(suggestion, note=None, by=None) -> the book's revision
    fake.reject(suggestion, note, by=None)
    fake.remove_book(book, note, by=None)
    fake.seed(document, uploader=None) -> the book's id, as if `uploader` (an e-mail) had published it

`by` is the e-mail of an account (default: the admin's, `admin_email`, made "Admin" if it never
signed in); `revision` is the revision the moderator's view was read at (default: the book's).
`accept` and `reject_items` answer as the requests do: `{revision, accepted | rejected, skipped}`.

Switches, read on every request: `refuse_connections` (the socket closes without an answer), `delay`
(seconds before answering), `answer_html` (an HTML page with status 200), `oversize` (a body over
25 MB); `fail_next(status, body=None, headers=None)` answers the next request with that status (default
body: an `internal` error); `throttle(retry_after=120)` answers the next push `429 too_many_requests` with
`Retry-After`, storing nothing. `expire(token)` ends a session, `age_codes(seconds)` makes the codes
older, `set_role(email, role)` makes an account a contributor or a moderator, `account_id(email)` is an
account's id (as `GET /v1/account` and every `author` give it); `requests` lists what was asked
(`method`, `path`, `headers` in Title-Case, `body`); `books` and `suggestions` are the stored state.

The helpers check no role unless `strict_roles` is set: then a `by` that is not a moderator's or
an admin's raises `forbidden`. `FakeRepository(clock=None, ids=None)`: `clock()` the present (an
aware datetime), `ids(length)` a new id, so that a test can pin times and ids; times never repeat.
A `status` in a push is judged against its part as stored before the push and, when the push
applied something, waits with the push's revision as its base (the push's own changes do not
outdate it); one whose part a later input of the push drops is refused `invalid_request`.
A push whose body is over 2,000,000 bytes is refused `invalid_request`, as the protocol says.

What it does not imitate: the moderator's and admin's HTTP requests (`/v1/queue`, `/v1/suggestions`,
approve, reject, accept, remove, accounts, roles); races and the retry of a push (one lock serialises
everything, so a whole push never answers `409 behind`); the limits on searches, on pushes and adds
a day (but `throttle`), on codes per client and on sizes of 1 MB; a cursor is only an offset; the
order of record hits is the books' newest first, then part and position; the exact wording of the
reference server's messages; a document's keys keep the order they were published in.
"""
import base64
import copy
import json
import re
import secrets
import threading
import time
import traceback
import urllib.parse
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from reviewer.domain.search_fold import fold
from reviewer.vendor.gds_validate import validate_book

PROTOCOL = "1.2"
SPEC = "1.0"
MESSAGES_SERVED = 20
MAX_BODY = 20_000_000
PUSH_BODY = 2_000_000  # the most a push's body may be
MESSAGE_LIMIT = 500  # characters of a push's message, after trimming
SMALL_BODY = 16_384
OVERSIZE = 26_000_000
POSITION_STEP = 1024
SEARCH_PAGE, SEARCH_MOST = 20, 200
BOOK_QUERY_MOST = 200  # characters of `q` of a book search
PLACES_MOST, ARCHIVES_MOST = 20, 200
MATCHES = ("100", "90", "75", "50", "30")
RECORD_TYPES = ("birth", "marriage", "death", "other")
RECORD_ID = re.compile(r"[a-z0-9]{1,32}")
EMAIL = re.compile(r"\S+@\S+\.\S+")
ID_LETTERS = "abcdefghijklmnopqrstuvwxyz0123456789"
STATUS = {"invalid_request": 400, "unauthorized": 401, "wrong_code": 401, "forbidden": 403, "not_found": 404,
          "behind": 409, "not_waiting": 409, "book_removed": 410, "invalid_document": 422, "name_required": 422,
          "rules_required": 422, "too_many_requests": 429}
WAITING, ACCEPTED, REJECTED = "waiting", "accepted", "rejected"
# The actions that can be an item's last line (a `rejected` only of the item itself).
BLAME_ACTIONS = ("created", "changed", "approved", "accepted", "rejected", "removed")
RECORD_KEYS = ("type", "year", "no", "date", "scans")
BOOK_ORDER = ("spec", "id", "place", "archive", "title", "description", "yearFrom", "yearTo", "language", "authors",
              "license", "licenseUrl", "generator", "scanSource", "createdAt", "updatedAt", "parts")
PART_ORDER = ("id", "title", "place", "yearFrom", "yearTo", "status", "fields", "records")
BOOK_KEYS = ("spec", "id", "createdAt", "updatedAt", "parts")  # the book's own: a description input's are ignored


class Refusal(Exception):
    """An error the protocol answers: its code, a sentence, and its extra keys (`problems`, `note`)."""

    def __init__(self, code: str, message: str, **extra):
        super().__init__(message)
        self.code = code
        self.message = message
        self.extra = extra

    def body(self) -> dict:
        return {"error": {"code": self.code, "message": self.message, **self.extra}}


class Review:
    """An item's review state: `review`, its author (an account id) while it waits or is rejected,
    a moderator's note, the revision at which anything of it last changed (`revision`, for
    `changes?since=`), and the revision at which its text last changed (`text`, for the guards)."""

    def __init__(self, review, author, revision):
        self.review = review
        self.author = author
        self.note = None
        self.revision = revision
        self.text = revision


class Row(Review):
    """One record of a book. A removed row keeps its id, its place and its review for good."""

    def __init__(self, id, part, content, author, revision):
        super().__init__(WAITING, author, revision)
        self.id = id
        self.part = part
        self.content = content          # kept while rejected (its author reads it); None once removed
        self.version = 1
        self.position = None
        self.removed = False
        self.held_in = {part}           # every part it was ever in: such a part cannot be dropped


class Book:
    def __init__(self, id, header, parts, uploader, tick, now):
        self.id = id
        self.header = header            # every key of the document but parts
        self.parts = parts              # definitions: every key of a part but records, status included
        self.statuses: dict[str, Review] = {}
        self.description = Review(WAITING, uploader, 1)
        self.description_version = 1
        self.rows: dict[str, Row] = {}
        self.revision = 1
        self.header_revision = 1
        self.parts_revision = 1         # when any part's definition, status or status review last changed
        self.uploader = uploader        # an account id
        self.credited: list[str] = []   # the e-mails a credit added to `authors`
        self.tick = tick                # orders books by their last change
        self.updated_at = now           # when the revision last moved
        self.text_day = now[:10]        # the day the served text last changed
        self.removed_note = None

    def part(self, part_id):
        return next((p for p in self.parts if p["id"] == part_id), None) if isinstance(part_id, str) else None

    def ordered(self, part_id) -> list[Row]:
        return sorted((r for r in self.rows.values() if r.part == part_id), key=lambda r: r.position)

    def served(self, row: Row) -> bool:
        return not row.removed and row.review != REJECTED


class Suggestion:
    def __init__(self, id, book, author, kind, seq, **keys):
        self.id = id
        self.book = book
        self.author = author            # an account id
        self.kind = kind
        self.status = WAITING
        self.note = None
        self.seq = seq
        self.decided = 0
        self.keys = keys                # the input's keys: record, version, content, part, revision, status, header, parts

    def item(self) -> tuple:
        if self.kind in ("edit", "remove"):
            return ("record", self.keys["record"])
        if self.kind == "status":
            return ("status", self.keys["part"])
        return ("description",)

    def summary(self) -> dict:
        found = {"id": self.id, "kind": self.kind}
        if self.kind in ("edit", "remove"):
            found["record"] = self.keys["record"]
        if self.kind == "status":
            found["part"] = self.keys["part"]
        found["status"] = self.status
        if self.note:
            found["note"] = self.note
        return found


def _stamp(moment: datetime) -> str:
    moment = moment.astimezone(timezone.utc)
    return moment.strftime("%Y-%m-%dT%H:%M:%S.") + f"{moment.microsecond // 1000:03d}Z"


def _random_id(length: int) -> str:
    return "".join(secrets.choice(ID_LETTERS) for _ in range(length))


def _problems(problems: list[str]) -> Refusal:
    return Refusal("invalid_document", "The document is not valid.", problems=problems)


def _is_count(value, least=0) -> bool:
    return isinstance(value, int) and not isinstance(value, bool) and value >= least


def _number(value):
    """A position as the reference server's JSON writes it: a whole number without a fraction."""
    return int(value) if isinstance(value, float) and value.is_integer() else value


def _between_two(order: list[Row], at: int):
    """The position of a record put at `order[at]`: halfway between its neighbours, a step after
    the last or before the first; None when no number fits."""
    low = order[at - 1].position if at > 0 else None
    high = order[at].position if at < len(order) else None
    if low is None and high is None:
        return POSITION_STEP
    if low is None:
        return _number(high - float(POSITION_STEP))
    if high is None:
        return _number(low + float(POSITION_STEP))
    middle = (low + high) / 2.0
    return _number(middle) if low < middle < high else None


def _note(note, required: bool) -> str | None:
    if note is None and not required:
        return None
    if not isinstance(note, str) or len(note.strip()) > 1000 or (required and not note.strip()):
        raise ValueError("invalid_request: a note is text of 1 to 1000 characters")
    return note.strip() or None


# What a change changed

def _line(path, before, after) -> list[dict]:
    if before is None and after is None or before == after:
        return []
    found = {"path": path}
    if before is not None:
        found["before"] = before
    if after is not None:
        found["after"] = after
    return [found]


def _keys(objects, order, skip=()) -> list[str]:
    """The keys of `objects`, those of `order` first in its order, then the rest by name."""
    every = {key for o in objects for key in o}
    return [k for k in order if k in every and k not in skip] + sorted(k for k in every if k not in order and k not in skip)


def _record_diff(before, after, field_order, part_before=None, part_after=None) -> list[dict]:
    one, other = before or {}, after or {}
    fields_one, fields_other = one.get("fields") or {}, other.get("fields") or {}
    rest = _keys([one, other], (), ("id", "fields") + RECORD_KEYS)
    return ([d for k in RECORD_KEYS for d in _line(k, one.get(k), other.get(k))]
            + _line("part", part_before, part_after)
            + [d for k in _keys([fields_one, fields_other], field_order)
               for d in _line(f"fields.{k}", fields_one.get(k), fields_other.get(k))]
            + [d for k in rest for d in _line(k, one.get(k), other.get(k))])


def _without_email(key, value):
    if key != "authors" or not isinstance(value, list):
        return value
    return [{k: v for k, v in a.items() if k != "email"} if isinstance(a, dict) else a for a in value]


def _description_diff(before_header, before_parts, after_header, after_parts) -> list[dict]:
    header = [d for k in _keys([before_header, after_header], BOOK_ORDER, ("parts", "updatedAt"))
              for d in _line(k, _without_email(k, before_header.get(k)), _without_email(k, after_header.get(k)))]
    ids_before, ids_after = [p["id"] for p in before_parts], [p["id"] for p in after_parts]
    order = [] if [i for i in ids_before if i in ids_after] == [i for i in ids_after if i in ids_before] \
        else [{"path": "parts", "before": ids_before, "after": ids_after}]
    old = {p["id"]: p for p in before_parts}
    parts = []
    for part in after_parts:
        was = old.get(part["id"])
        if was is None:
            parts += _line(f"parts.{part['id']}", None, part)
        else:
            parts += [d for k in _keys([was, part], PART_ORDER, ("status", "records"))
                      for d in _line(f"parts.{part['id']}.{k}", was.get(k), part.get(k))]
    dropped = [d for p in before_parts if p["id"] not in ids_after for d in _line(f"parts.{p['id']}", p, None)]
    return header + order + parts + dropped


def _definition(part: dict) -> dict:
    return {k: copy.deepcopy(v) for k, v in part.items() if k not in ("records", "status")}


# Record search

def _words(text: str) -> list[str]:
    """The words of a value or of `q`, as the protocol folds them (doubt marks included)."""
    return fold(text).split()


def _allowed_edits(asked: str, match: int) -> int:
    if match == 100 or any(c.isdigit() for c in asked):
        return 0
    n = len(asked)
    return {90: n // 4, 75: 2 * n // 5, 50: n // 2, 30: 2 * n // 3}[match]


def _fits(asked: str, word: str, match: int) -> bool:
    """The protocol's "How close a word must be", written out in full: the first two letters the
    same, and some beginning of `word` (the whole word too) within the allowed edits of `asked`."""
    if len(asked) < 2 or len(word) < 2 or asked[:2] != word[:2]:
        return False
    table = [[0] * (len(word) + 1) for _ in range(len(asked) + 1)]
    for i in range(len(asked) + 1):
        table[i][0] = i
    for j in range(len(word) + 1):
        table[0][j] = j
    for i in range(1, len(asked) + 1):
        for j in range(1, len(word) + 1):
            table[i][j] = min(table[i - 1][j] + 1, table[i][j - 1] + 1, table[i - 1][j - 1] + (asked[i - 1] != word[j - 1]))
    return min(table[len(asked)]) <= _allowed_edits(asked, match)


def _reference(archive) -> str:
    """The protocol's archive reference: the fonds, inventory and file the archive has, joined by `-`."""
    return "-".join(archive[k] for k in ("fonds", "inventory", "file") if archive and archive.get(k))


class FakeRepository:
    def __init__(self, clock=None, ids=None):
        """`clock()` gives the present as an aware datetime (default: the real one), `ids(length)`
        a new id of that many characters (default: random); an id already taken is asked again.
        Times never repeat: each is at least a millisecond after the one before."""
        self._clock = clock or (lambda: datetime.now(timezone.utc))
        self._ids = ids or _random_id
        self._last_at = None
        self.strict_roles = False  # True: a helper's `by` must be a moderator's or an admin's
        self.name = "Fake Repository"
        self.rules_page = "<!DOCTYPE html><html><body><h1>The rules of the Fake Repository</h1></body></html>"
        self.rules_confirmed: dict[str, str] = {}  # an account's e-mail -> when it last confirmed the rules
        self.messages: list[dict] = []             # every message sent and not taken back, oldest first
        self.admin_email = "admin@example.org"
        self.page_size = 50
        self.refuse_connections = False
        self.delay = 0.0
        self.answer_html = False
        self.oversize = False
        self._fail = None
        self._throttle = None
        self.requests: list[dict] = []
        self.books: dict[str, Book] = {}
        self.accounts: dict[str, dict] = {}       # by id: id, name, email, role
        self.suggestions: dict[str, Suggestion] = {}
        self._history: dict[tuple, list[dict]] = {}
        self.comments: list[dict] = []              # every comment, oldest first: id, book, parent, author (an
        #                                             account id), text, mentions (ids), via, at, removed
        self._reads: dict[tuple[str, str], int] = {}  # (account, book): how many comments it has read
        self.discussion_page = 200
        self._order: list[tuple[str, tuple, dict]] = []   # every entry written: (book, item, entry), oldest first
        self._commit_list: list[dict] = []          # every commit, oldest first: id, book, at, by, email, message?
        self._writing: dict | None = None            # what the request being served writes: message, commit
        self._codes: dict[str, dict] = {}
        self._issued: dict[str, list[float]] = {}
        self._sessions: dict[str, dict] = {}
        self._counter = 0
        self._lock = threading.RLock()
        self._server = None
        self._thread = None
        self.address = None

    # Running

    def start(self) -> str:
        fake = self

        class Handler(BaseHTTPRequestHandler):
            def do_GET(self):
                fake._serve(self, "GET")

            def do_POST(self):
                fake._serve(self, "POST")

            def do_PUT(self):
                fake._serve(self, "PUT")

            def do_DELETE(self):
                fake._serve(self, "DELETE")

            def do_HEAD(self):
                fake._serve(self, "GET", head=True)

            def do_PATCH(self):
                fake._serve(self, "PATCH")

            def do_OPTIONS(self):
                fake._serve(self, "OPTIONS")

            def log_message(self, *args):
                pass

        self._server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self._server.daemon_threads = True
        self.address = f"http://127.0.0.1:{self._server.server_address[1]}"
        self._thread = threading.Thread(target=self._server.serve_forever, args=(0.02,), daemon=True)
        self._thread.start()
        return self.address

    def stop(self) -> None:
        if self._server is None:
            return
        self._server.shutdown()
        self._server.server_close()
        self._thread.join(timeout=10)
        if self._thread.is_alive():
            raise RuntimeError("the fake repository's server did not stop")
        self._server = None

    def __enter__(self):
        self.start()
        return self

    def __exit__(self, *exc):
        self.stop()

    # What a test may do

    def code_for(self, email: str) -> str:
        """The sign-in code last asked for `email`. KeyError when none was asked."""
        return self._codes[email.strip().lower()]["code"]

    def expire(self, token: str) -> None:
        """End the session of `token`: it answers 401 from now on, as an expired one does."""
        with self._lock:
            self._sessions[token]["expires"] = datetime.now(timezone.utc) - timedelta(seconds=1)

    def set_role(self, email: str, role: str) -> None:
        """Make the account of `email` (which has signed in once) a `contributor` or a `moderator`."""
        with self._lock:
            self._by_email(email)["role"] = role

    def account_id(self, email: str) -> str:
        """The id of the account of `email`, as `GET /v1/account` and every `author` give it. KeyError when none."""
        with self._lock:
            return self._by_email(email)["id"]

    def age_codes(self, seconds: float) -> None:
        """Make every sign-in code asked so far `seconds` older (a code lives 10 minutes)."""
        with self._lock:
            for issued in self._codes.values():
                issued["at"] -= seconds

    def fail_next(self, status: int, body=None, headers: dict | None = None) -> None:
        """Answer the next request, whatever it is, with `status` (and `headers`). `body` is a
        dict (sent as JSON), bytes (sent as they are) or None: an `internal` error object."""
        self._fail = (status, body, headers or {})

    def throttle(self, retry_after: int = 120) -> None:
        """Answer the next `POST /v1/books/{id}/changes` `429 too_many_requests` with
        `Retry-After: <retry_after>`, storing nothing; the push after it is taken."""
        self._throttle = retry_after

    def send_message(self, title: str, text: str, important: bool = False, by: str = "Admin") -> str:
        """The admin sends a message to everyone, as `POST /v1/messages` would (which is not imitated): its id."""
        with self._lock:
            message = {"id": self._new_id(10, [m["id"] for m in self.messages]), "at": self._now(), "by": by,
                       "title": title, "text": text}
            if important:
                message["important"] = True
            self.messages.append(message)
            return message["id"]

    def take_back_message(self, message: str) -> None:
        """The admin takes a message back, as `DELETE /v1/messages/{id}` would. KeyError when there is none."""
        with self._lock:
            found = next(m for m in self.messages if m["id"] == message)
            self.messages.remove(found)

    def comment_as(self, email: str, book: str, text: str, parent: str | None = None, via: str = "app",
                   mentions=()) -> str:
        """Write a comment as the account of `email` (which has signed in once) would: its id."""
        with self._lock:
            account = self._by_email(email)
            return self._write_comment(account, self._book(book), text, parent, list(mentions), via)["id"]

    def document_bytes(self, book: str) -> bytes:
        """The book as the repository serves it."""
        with self._lock:
            return self._render(self.books[book])

    def seed(self, document: dict, uploader: str | None = None) -> str:
        """Put a book in as if `uploader` (the e-mail of an account that has signed in; None: an
        account "Seed") had published it: its records, its `done` statuses and its description
        wait, its author `uploader`; its `draft` statuses are accepted. Returns the issued id."""
        with self._lock:
            account = self._by_email(uploader) if uploader else self._made("seed@fake.invalid", "Seed")
            return self._store(document, account).id

    def accept(self, book: str, records=None, part=None, statuses=None, description=False, by=None, revision=None) -> dict:
        """Accept waiting items as a moderator who read the book at `revision`, as
        `POST /v1/books/{id}/accept` does; its answer."""
        with self._lock, self._commit():
            b, moderator, revision = self._moderating(book, by, revision)
            chosen = self._scope(b, records, part, statuses, description)
            done, skipped, new = 0, [], b.revision + 1
            for kind, key, named in chosen:
                item = self._item(b, kind, key)
                outcome = self._judge_decision(b, kind, key, item, named, revision)
                if outcome is not None:
                    skipped.append(outcome)
                    continue
                author = item.author
                item.review, item.author, item.note, item.revision = ACCEPTED, None, None, new
                entry = {"version": item.version if kind == "record" else b.description_version} if kind != "status" else {}
                if author == moderator["id"]:
                    entry["selfApproved"] = True
                self._log(b, (kind, key) if key is not None else (kind,), moderator["name"], "accepted", **entry)
                if kind == "status":
                    b.parts_revision = new
                if author is not None and author != b.uploader:
                    self._credit(b, author, new)
                done += 1
            if done:
                self._moved(b, new, text=False)
            return {"revision": b.revision, "accepted": done, "skipped": skipped}

    def reject_items(self, book: str, note: str, records=None, statuses=None, by=None, part=None, revision=None) -> dict:
        """Reject waiting records and waiting `done` statuses with a note, as
        `POST /v1/books/{id}/reject` does; its answer."""
        with self._lock, self._commit():
            b, moderator, revision = self._moderating(book, by, revision)
            note = _note(note, True)
            if records is None and part is None and statuses is None:
                raise ValueError("invalid_request: name records, a part or statuses")
            chosen = [c for c in self._scope(b, records, part, statuses, False) if c[0] != "description"]
            done, skipped, new = 0, [], b.revision + 1
            for kind, key, named in chosen:
                item = self._item(b, kind, key)
                outcome = self._judge_decision(b, kind, key, item, named, revision)
                if outcome is not None:
                    skipped.append(outcome)
                    continue
                if kind == "record":
                    self._outdate(b, lambda s, key=key: s.item() == ("record", key), moderator["name"])
                    item.review, item.note, item.version, item.revision = REJECTED, note, item.version + 1, new
                    self._log(b, ("record", key), moderator["name"], "rejected", version=item.version, note=note)
                else:
                    self._outdate(b, lambda s, key=key: s.item() == ("status", key), moderator["name"])
                    b.part(key)["status"] = "draft"
                    item.review, item.author, item.note, item.revision, item.text = ACCEPTED, None, note, new, new
                    b.parts_revision = new
                    self._log(b, ("status", key), moderator["name"], "rejected", note=note,
                              diff=_line("status", "done", "draft"))
                done += 1
            if done:
                self._moved(b, new, text=True)
            return {"revision": b.revision, "rejected": done, "skipped": skipped}

    def approve(self, suggestion: str, note: str | None = None, by: str | None = None) -> int:
        """Approve a waiting suggestion as a moderator; the book's new revision."""
        with self._lock, self._commit():
            s = self._waiting(suggestion)
            b = self.books[s.book]
            moderator = self._moderator(by)
            note = _note(note, False)
            self._check_base(b, s, moderator)
            new = b.revision + 1
            item_author = self._apply_approval(b, s, new, moderator, note)
            s.note = note
            s.status, s.decided = "approved", self._tick()
            self._credit(b, s.author, new)
            if item_author is not None and item_author != b.uploader:
                self._credit(b, item_author, new)
            self._moved(b, new, text=True)
            return b.revision

    def reject(self, suggestion: str, note: str, by: str | None = None) -> None:
        """Reject a waiting suggestion with a note; the book does not change."""
        with self._lock, self._commit():
            s = self._waiting(suggestion)
            moderator = self._moderator(by)
            s.note = _note(note, True)
            self._decide(s, "rejected", moderator["name"], note=s.note)

    def remove_book(self, book: str, note: str, by: str | None = None) -> None:
        """Remove a book in which no moderator ever accepted or approved anything."""
        with self._lock, self._commit():
            b = self.books.get(book)
            if b is None:
                raise ValueError("not_found: there is no such book")
            if b.removed_note is not None:
                raise ValueError("book_removed: the book was removed already")
            moderator = self._moderator(by)
            note = _note(note, True)
            if any(e["action"] in ("accepted", "approved") for key, entries in self._history.items()
                   if key[0] == b.id for e in entries):
                raise ValueError("forbidden: something in the book was accepted or approved")
            self._outdate(b, lambda s: True, moderator["name"])
            b.removed_note = note

    # The HTTP side

    def _serve(self, h: BaseHTTPRequestHandler, method: str, head: bool = False) -> None:
        if self.refuse_connections:
            h.close_connection = True
            return
        length = int(h.headers.get("Content-Length") or 0)
        body = h.rfile.read(length) if length <= MAX_BODY else b""
        entry = {"method": method, "path": h.path, "headers": {k.title(): v for k, v in h.headers.items()}, "body": body}
        with self._lock:
            self.requests.append(entry)
        if self.delay:
            time.sleep(self.delay)
        h.close_connection = True
        try:
            if self._fail:
                status, answer, headers = self._fail
                self._fail = None
                if answer is None:
                    answer = {"error": {"code": "internal", "message": "The repository failed."}}
                payload = answer if isinstance(answer, bytes) else json.dumps(answer).encode()
                self._send(h, status, payload, "application/json; charset=utf-8", headers)
            elif self.answer_html:
                self._send(h, 200, b"<!DOCTYPE html><html><body><h1>Welcome</h1></body></html>", "text/html; charset=utf-8")
            elif self.oversize:
                self._send_oversize(h)
            else:
                with self._lock:
                    status, payload, headers = self._route(method, h.path, h.headers, body, length)
                self._send(h, status, payload, "application/json; charset=utf-8", headers, head)
        except (BrokenPipeError, ConnectionResetError):
            pass

    @staticmethod
    def _send(h, status, payload: bytes, content_type: str, headers: dict | None = None, head: bool = False) -> None:
        h.send_response(status)
        headers = headers or {}
        if status != 204:
            h.send_header("Content-Type", headers.get("Content-Type", content_type))
            h.send_header("Content-Length", str(len(payload)))
        for key, value in headers.items():
            if key != "Content-Type":
                h.send_header(key, value)
        h.send_header("Connection", "close")
        h.end_headers()
        if status != 204 and not head:
            h.wfile.write(payload)

    @staticmethod
    def _send_oversize(h) -> None:
        h.send_response(200)
        h.send_header("Content-Type", "application/json; charset=utf-8")
        h.send_header("Content-Length", str(OVERSIZE))
        h.send_header("Revision", "1")
        h.end_headers()
        chunk = b" " * 65536
        for _ in range(OVERSIZE // len(chunk)):
            h.wfile.write(chunk)

    def _route(self, method, raw_path, headers, body, length):
        """Return (status, body bytes, extra headers)."""
        extra = {}
        try:
            if length > MAX_BODY:
                raise Refusal("invalid_request", "The body is too large.")
            url = urllib.parse.urlsplit(raw_path)
            query = urllib.parse.parse_qs(url.query, keep_blank_values=True)
            parts = [urllib.parse.unquote(p) for p in url.path.strip("/").split("/")]
            if parts[0] != "v1":
                raise Refusal("not_found", "There is nothing here.")
            answer = self._dispatch(method, parts[1:], query, headers, body, extra)
        except Refusal as refusal:
            return STATUS[refusal.code], json.dumps(refusal.body(), ensure_ascii=False).encode("utf-8"), extra
        except Exception:  # a bug of the fake: say so in the answer, where the test that hit it can read it
            message = "The fake repository failed: " + traceback.format_exc()
            return 500, json.dumps({"error": {"code": "internal", "message": message}}).encode(), {}
        if answer is None:
            return 204, b"", {}
        if isinstance(answer, tuple):
            return answer
        return 200, json.dumps(answer, ensure_ascii=False).encode("utf-8"), {}

    def _dispatch(self, method, path, query, headers, body, extra):
        size, first = len(path), path[0] if path else ""
        if first == "books" and size >= 2:
            return self._book_request(method, path, query, headers, body, extra)
        match (method, size, first):
            case ("GET", 0, _):
                return {"protocol": PROTOCOL, "spec": SPEC, "name": self.name}
            case ("GET", 1, "rules"):
                return 200, self.rules_page.encode("utf-8"), {"Content-Type": "text/html; charset=utf-8"}
            case ("GET", 1, "messages"):
                return {"messages": list(reversed(self.messages))[:MESSAGES_SERVED]}
            case ("GET", 1, "books"):
                return self._search(query)
            case ("POST", 1, "books"):
                return self._publish(self._need_account(headers), body)
            case ("GET", 1, "records"):
                return self._record_search(query)
            case ("GET", 1, "places"):
                return self._places(query)
            case ("GET", 1, "archives"):
                return self._archives()
            case ("POST", 2, "auth") if path[1] == "code":
                return self._ask_code(body)
            case ("POST", 2, "auth") if path[1] == "session":
                return self._open_session(body)
            case ("DELETE", 2, "auth") if path[1] == "session":
                self._need_account(headers)
                self._sessions.pop(self._token(headers), None)
                return None
            case ("GET", 1, "account"):
                return self._public(self._need_account(headers))
            case ("DELETE", 2, "suggestions"):
                return self._withdraw(self._need_account(headers), path[1])
        raise Refusal("not_found", "There is nothing here.")

    def _book_request(self, method, path, query, headers, body, extra):
        rest = tuple(path[2:])
        known = {("GET", ()), ("GET", ("document",)), ("GET", ("changes",)), ("POST", ("changes",)),
                 ("GET", ("records",)), ("GET", ("description", "history")), ("GET", ("log",)),
                 ("GET", ("commits",))}
        if rest[:1] == ("discussion",):
            return self._discussion_request(method, path[1], rest[1:], query, headers, body)
        shaped = (method, rest) in known or (method == "GET" and len(rest) == 3 and rest[0] in ("records", "parts")
                                             and rest[2] == "history") \
            or (method == "GET" and len(rest) == 2 and rest[0] == "commits")
        if not shaped:
            raise Refusal("not_found", "There is nothing here.")
        if method == "POST":
            account = self._need_account(headers)
            b = self._book(path[1])
            return self._push(account, b, body, extra)
        b, account = self._book(path[1]), self._account(headers)
        match rest:
            case ():
                return self._summary(b)
            case ("document",):
                return 200, self._render(b), {"Revision": str(b.revision)}
            case ("changes",):
                return self._changes(b, query, account)
            case ("records",):
                return self._book_records(b, query, account)
            case ("log",):
                return self._log_page(b, query, account)
            case ("commits",):
                return self._commits_page(b, query)
            case ("commits", commit):
                return self._commit_page(b, commit, query, account)
            case ("description", "history"):
                return {"entries": self._entries(b, ("description",))}
            case ("records", record, _):
                if record not in b.rows:
                    raise Refusal("not_found", "There is no such record.")
                row = b.rows[record]
                hidden = row.review == REJECTED and not self._may_read(row, account)
                return {"entries": [{k: v for k, v in e.items() if not (hidden and k == "diff")}
                                    for e in self._entries(b, ("record", record))]}
            case ("parts", part, _):
                if b.part(part) is None:
                    raise Refusal("not_found", "There is no such part.")
                return {"entries": self._entries(b, ("status", part))}

    # Reading

    def _book(self, book_id) -> Book:
        b = self.books.get(book_id)
        if b is None:
            raise Refusal("not_found", "There is no such book.")
        if b.removed_note is not None:
            raise Refusal("book_removed", "The book was removed from the repository.", note=b.removed_note)
        return b

    def _listed(self):
        return sorted((b for b in self.books.values() if b.removed_note is None), key=lambda b: (-b.tick, b.id))

    def _summary(self, b: Book) -> dict:
        found = {"id": b.id}
        for key in ("title", "place", "description", "archive", "yearFrom", "yearTo"):
            if key in b.header:
                found[key] = b.header[key]
        served = [r for r in b.rows.values() if b.served(r)]
        found.update(revision=b.revision, records=len(served), accepted=sum(r.review == ACCEPTED for r in served),
                     descriptionReview=b.description.review, uploader=self.accounts[b.uploader]["name"],
                     updatedAt=b.updated_at)
        return found

    @staticmethod
    def _asked(query, name):
        """The trimmed first value of the parameter `name`, or None when it is not given or empty."""
        return (query.get(name) or [""])[0].strip() or None

    def _year(self, query, name):
        value = self._asked(query, name)
        if value is None:
            return None
        if not re.fullmatch(r"[0-9]{1,4}", value) or not 1 <= int(value) <= 9999:
            raise Refusal("invalid_request", f"{name} must be a whole number from 1 to 9999.")
        return int(value)

    def _match(self, query) -> int:
        value = self._asked(query, "match")
        if value is not None and value not in MATCHES:
            raise Refusal("invalid_request", "match must be 100, 90, 75, 50 or 30.")
        return int(value or 100)

    def _asked_text(self, query, name):
        """`_asked`, but `invalid_request` for a text of more than 200 characters."""
        value = self._asked(query, name)
        if value is not None and len(value) > BOOK_QUERY_MOST:
            raise Refusal("invalid_request", f"{name} is too long.")
        return value

    def _book_filter(self, query, with_keys: bool):
        """A function that says whether a book passes `place`, `archiveName` and `reference` of the query,
        as `GET /v1/books` reads them, and, when `with_keys` (a book search, not a record search), `archive`
        too: with an `archive`, its `fonds`, `inventory` and `file` (the query's) must equal the book's, and
        one that is not given matches only an archive that has no such key."""
        place, name, reference = (self._asked_text(query, key) for key in ("place", "archiveName", "reference"))
        archive = self._asked(query, "archive") if with_keys else None
        wanted = {key: self._asked(query, key) if with_keys else None for key in ("fonds", "inventory", "file")}

        def passes(b: Book) -> bool:
            there = b.header.get("archive")
            return not ((place and fold(place) not in fold(str(b.header.get("place", ""))))
                        or (name and (not there or there.get("name") != name))
                        or (archive and (not there or there.get("name") != archive
                                         or any(there.get(k) != v for k, v in wanted.items())))
                        or (reference and reference.lower() not in _reference(there).lower()))
        return passes

    @staticmethod
    def _book_years(b: Book):
        """The first and the last year the book reaches into: one it has not is open on that side; None
        when it has neither, as then it is in no range."""
        first, last = b.header.get("yearFrom"), b.header.get("yearTo")
        return None if first is None and last is None else (1 if first is None else first, 9999 if last is None else last)

    @staticmethod
    def _reaches(years, year_from, year_to) -> bool:
        """Whether `years` (first, last), or None, reach into `year_from` to `year_to`."""
        return years is not None and not ((year_from is not None and years[1] < year_from)
                                          or (year_to is not None and years[0] > year_to))

    def _search(self, query):
        text, match = self._asked(query, "q") or "", self._match(query)
        if len(text) > BOOK_QUERY_MOST:
            raise Refusal("invalid_request", "q is too long.")
        year_from, year_to = self._year(query, "yearFrom"), self._year(query, "yearTo")
        passes = self._book_filter(query, with_keys=True)
        found = []
        for b in self._listed():
            if not self._found(b, text.split(), match) or not passes(b):
                continue
            if (year_from is not None or year_to is not None) and not self._reaches(self._book_years(b), year_from, year_to):
                continue
            found.append(b)
        offset = self._offset(self._asked(query, "cursor") if "cursor" in query else None)
        page = found[offset:offset + self.page_size]
        more = offset + self.page_size < len(found)
        return {"books": [self._summary(b) for b in page], "next": self._cursor(offset + self.page_size) if more else None}

    @staticmethod
    def _found(b: Book, terms: list[str], match: int) -> bool:
        """The protocol's Book search: every term is in the book's text, or fits its folded words."""
        header = b.header
        texts = [str(header.get(k, "")).lower() for k in ("title", "place", "description")]
        archive = header.get("archive")
        if archive:
            texts += [archive.get("name", "").lower(), _reference(archive).lower()]
        folded = [w for k in ("title", "place", "description") for w in _words(str(header.get(k, "")))]
        for term in terms:
            if any(term.lower() in text for text in texts):
                continue
            asked = [w for w in _words(term) if len(w) >= 2]
            if not any(c.isdigit() for c in term) and asked and all(any(_fits(a, w, match) for w in folded) for a in asked):
                continue
            return False
        return True

    def _places(self, query):
        text = fold(self._asked_text(query, "q") or "")
        counts: dict[str, int] = {}
        for b in self._listed():
            place = b.header.get("place")
            if place and text in fold(place):
                counts[place] = counts.get(place, 0) + 1
        ordered = sorted(counts.items(), key=lambda item: (-item[1], item[0]))[:PLACES_MOST]
        return {"places": [{"place": place, "books": books} for place, books in ordered]}

    def _archives(self):
        counts: dict[str, int] = {}
        for b in self._listed():
            archive = b.header.get("archive")
            if archive:
                counts[archive["name"]] = counts.get(archive["name"], 0) + 1
        ordered = sorted(counts.items(), key=lambda item: (-item[1], item[0]))[:ARCHIVES_MOST]
        return {"archives": [{"name": name, "books": books} for name, books in ordered]}

    @staticmethod
    def _cursor(offset: int) -> str:
        return base64.urlsafe_b64encode(f"offset:{offset}".encode()).decode()

    @staticmethod
    def _offset(cursor) -> int:
        if cursor is None:
            return 0
        try:
            label, number = base64.urlsafe_b64decode(cursor.encode()).decode().split(":")
            if label == "offset" and int(number) >= 0:
                return int(number)
        except ValueError:
            pass
        raise Refusal("invalid_request", "That is not a cursor this repository gave.")

    def _served_header(self, b: Book) -> dict:
        header = copy.deepcopy(b.header)
        header["updatedAt"] = max(header.get("createdAt", ""), b.text_day)
        return header

    def _document(self, b: Book, parts=None, header=None, without=None, adding=None) -> dict:
        """The book as served; for a check, with other `parts` (definitions with status) or `header`,
        without the record `without`, and with `adding` = (part id, content) put in."""
        document = header if header is not None else self._served_header(b)
        document = dict(document)
        document["parts"] = []
        for definition in parts if parts is not None else b.parts:
            records = [r.content for r in b.ordered(definition["id"]) if b.served(r) and r.id != without]
            if adding and adding[0] == definition["id"]:
                records.append(adding[1])
            document["parts"].append({**definition, "records": records})
        return document

    def _render(self, b: Book) -> bytes:
        return (json.dumps(self._document(b), ensure_ascii=False, indent=2) + "\n").encode("utf-8")

    def _author(self, account_id) -> dict:
        account = self.accounts[account_id]
        return {"id": account["id"], "name": account["name"]}

    def _last(self, b: Book, key: tuple) -> dict:
        for entry in reversed(self._history.get((b.id, *key), [])):
            if entry["action"] in BLAME_ACTIONS and not (entry["action"] == "rejected" and "suggestion" in entry):
                return {"at": entry["at"], "by": entry["by"], "email": entry["email"], "action": entry["action"]}
        raise AssertionError(f"an item without a history: {key}")

    def _written(self, b: Book, key: tuple) -> dict:
        """Who wrote the item's text: the newest entry that changed it. An approved suggestion (and an
        approved removal) is its author's, as a `changed` (a `removed`), at the moment of approval."""
        entries = self._history.get((b.id, *key), [])
        for entry in reversed(entries):
            action = entry["action"]
            if action == "approved" and any(e["action"] == "removed" and e.get("suggestion") == entry.get("suggestion")
                                            for e in entries):
                continue  # an approved removal: its `removed` entry is the one
            if action == "rejected" and not (key[0] == "status" and "suggestion" not in entry):
                continue
            if action not in ("created", "changed", "approved", "removed", "rejected"):
                continue
            if "suggestion" in entry and action in ("approved", "removed"):
                author = self.accounts[self.suggestions[entry["suggestion"]].author]
                return {"at": entry["at"], "by": author["name"], "email": author["email"],
                        "action": "removed" if action == "removed" else "changed"}
            return {"at": entry["at"], "by": entry["by"], "email": entry["email"], "action": action}
        raise AssertionError(f"an item without a history: {key}")

    def _email_of(self, name: str) -> str:
        """The e-mail address of the account called `name` (the history keeps names)."""
        return next(a["email"] for a in self.accounts.values() if a["name"] == name)

    def _log_page(self, b: Book, query, account) -> dict:
        """A page of the book's log: every entry of every item, newest first, each with `item`, and a
        record's `record`, `part` and `title`; the diffs of a rejected record only to those who may."""
        limit = self._limit(query)
        offset = self._offset((query.get("before") or [None])[0])
        found = list(reversed(self._written_entries(b)))
        page = found[offset:offset + limit]
        more = offset + limit < len(found)
        return {"entries": [self._logged(b, item, entry, account) for item, entry in page],
                "next": self._cursor(offset + limit) if more else None}

    @staticmethod
    def _limit(query) -> int:
        limit = (query.get("limit") or ["50"])[0]
        if not limit.isascii() or not limit.isdigit() or not 1 <= int(limit) <= 100:
            raise Refusal("invalid_request", "limit must be a whole number from 1 to 100.")
        return int(limit)

    def _written_entries(self, b: Book) -> list[tuple[tuple, dict]]:
        """Every entry of the book still kept, oldest first, each (item, entry)."""
        return [(item, entry) for book, item, entry in self._order
                if book == b.id and any(e is entry for e in self._history[(book, *item)])]

    def _logged(self, b: Book, item: tuple, entry: dict, account) -> dict:
        """An entry as the log gives it."""
        shown = copy.deepcopy(entry) | {"item": item[0]}
        if item[0] == "record":
            row = b.rows[item[1]]
            shown |= {"record": row.id, "part": row.part}
            if row.review == REJECTED and not self._may_read(row, account):
                shown.pop("diff", None)
            else:
                title = self._title(b, row)
                if title is not None:
                    shown["title"] = title
        elif item[0] == "status":
            shown["part"] = item[1]
        return shown

    # Commits

    def _commit_of(self, holder: dict):
        """The commit a request made, None when it kept no entry."""
        commit = holder["commit"]
        return commit if commit is not None and self._commit_entries(commit) else None

    def _commit_entries(self, commit: dict) -> list[tuple[tuple, dict]]:
        return [(item, entry) for item, entry in self._written_entries(self.books[commit["book"]])
                if entry.get("commit") == commit["id"]]

    def _commit_shown(self, commit: dict) -> dict:
        """A commit as the protocol has it: who, when, its message, how many entries and what they did."""
        found = self._commit_entries(commit)
        counts: dict[str, dict[str, int]] = {}
        for item, entry in found:
            actions = counts.setdefault(item[0], {})
            actions[entry["action"]] = actions.get(entry["action"], 0) + 1
        shown = {key: commit[key] for key in ("id", "at", "by", "email", "message") if key in commit}
        return shown | {"entries": len(found), "counts": counts}

    def _commits_page(self, b: Book, query) -> dict:
        """A page of the book's commits, newest first."""
        limit = self._limit(query)
        offset = self._offset((query.get("before") or [None])[0])
        found = [c for c in reversed(self._commit_list) if c["book"] == b.id and self._commit_entries(c)]
        more = offset + limit < len(found)
        return {"commits": [self._commit_shown(c) for c in found[offset:offset + limit]],
                "next": self._cursor(offset + limit) if more else None}

    def _commit_page(self, b: Book, commit_id: str, query, account) -> dict:
        """One commit of the book, and a page of its entries, oldest first."""
        commit = next((c for c in self._commit_list if c["id"] == commit_id and c["book"] == b.id
                       and self._commit_entries(c)), None)
        if commit is None:
            raise Refusal("not_found", "There is no such commit.")
        limit = self._limit(query)
        offset = self._offset((query.get("cursor") or [None])[0])
        found = self._commit_entries(commit)
        more = offset + limit < len(found)
        return {"commit": self._commit_shown(commit),
                "entries": [self._logged(b, item, entry, account) for item, entry in found[offset:offset + limit]],
                "next": self._cursor(offset + limit) if more else None}

    # The discussion

    def _discussion_request(self, method, book_id, rest, query, headers, body):
        match (method, rest):
            case ("GET", ()):
                b = self._book(book_id)
                found = [c for c in self.comments if c["book"] == b.id]
                offset = self._offset((query.get("after") or [None])[0])
                page = found[offset:offset + self.discussion_page]
                more = offset + self.discussion_page < len(found)
                return {"comments": [self._shown_comment(c) for c in page],
                        "next": self._cursor(offset + self.discussion_page) if more else None}
            case ("GET", ("summary",)):
                b, account = self._book(book_id), self._account(headers)
                found = [c for c in self.comments if c["book"] == b.id]
                read = self._reads.get((account["id"], b.id), 0) if account else 0
                unread = sum(1 for c in found[read:] if not c["removed"] and c["author"] != account["id"]) \
                    if account else None
                return {"count": sum(1 for c in found if not c["removed"]), "unread": unread}
            case ("GET", ("people",)):
                return {"people": self._people(self._book(book_id))}
            case ("POST", ()):
                account = self._need_account(headers)
                b = self._book(book_id)
                data = self._object(body, SMALL_BODY * 2)
                mentions = data.get("mentions", [])
                if not isinstance(mentions, list) or not all(isinstance(m, str) for m in mentions):
                    raise Refusal("invalid_request", "mentions must be a list of account ids.")
                written = self._write_comment(account, b, data.get("text"), data.get("parent"), mentions, "app")
                return 201, json.dumps(self._shown_comment(written), ensure_ascii=False).encode("utf-8"), {}
            case ("POST", ("read",)):
                account = self._need_account(headers)
                b = self._book(book_id)
                found = [c["id"] for c in self.comments if c["book"] == b.id]
                comment = self._object(body, SMALL_BODY).get("comment")
                if comment not in found:
                    raise Refusal("invalid_request", "comment must be the id of a comment of the book.")
                key = (account["id"], b.id)
                self._reads[key] = max(self._reads.get(key, 0), found.index(comment) + 1)
                return None
            case ("DELETE", (comment_id,)):
                account = self._need_account(headers)
                b = self._book(book_id)
                found = next((c for c in self.comments if c["book"] == b.id and c["id"] == comment_id), None)
                if found is None:
                    raise Refusal("not_found", "There is no such comment in the book.")
                if found["author"] != account["id"] and account["role"] not in ("moderator", "admin"):
                    raise Refusal("forbidden", "Only its author and a moderator may remove a comment.")
                found.update(removed=True, text="", mentions=[])
                return None
        raise Refusal("not_found", "There is nothing here.")

    def _people(self, b: Book) -> list[dict]:
        writers = {c["author"] for c in self.comments if c["book"] == b.id and not c["removed"]} - {b.uploader}
        others = sorted((self.accounts[a] for a in writers), key=lambda a: (a["name"], a["id"]))
        return [{"id": a["id"], "name": a["name"]} for a in [self.accounts[b.uploader], *others]]

    def _write_comment(self, account, b: Book, text, parent, mentions, via) -> dict:
        if not isinstance(text, str) or not text.strip() or len(text) > 5000:
            raise Refusal("invalid_request", "text must be text of 1 to 5,000 characters.")
        if parent is not None:
            answered = next((c for c in self.comments if c["book"] == b.id and c["id"] == parent), None)
            if answered is None:
                raise Refusal("not_found", "There is no such comment in the book.")
            if answered["removed"]:
                raise Refusal("invalid_request", "The comment was removed: it cannot be answered.")
        allowed = {p["id"] for p in self._people(b)}
        if len(set(mentions)) > 20 or not set(mentions) <= allowed:
            raise Refusal("invalid_request", "Only the book's uploader and those who wrote in its discussion may be tagged.")
        written = {"id": self._new_id(10, {c["id"] for c in self.comments}), "book": b.id, "parent": parent,
                   "author": account["id"], "text": text.strip("\n"), "mentions": list(dict.fromkeys(mentions)),
                   "via": via, "at": self._now(), "removed": False}
        self.comments.append(written)
        found = [c for c in self.comments if c["book"] == b.id]
        key = (account["id"], b.id)
        self._reads[key] = max(self._reads.get(key, 0), len(found))
        return written

    def _shown_comment(self, c: dict) -> dict:
        author = self.accounts[c["author"]]
        return {"id": c["id"], "parent": c["parent"], "author": {"id": author["id"], "name": author["name"]},
                "at": c["at"], "text": c["text"],
                "mentions": [{"id": m, "name": self.accounts[m]["name"]} for m in c["mentions"]],
                "via": c["via"], "removed": c["removed"]}

    def _title(self, b: Book, row: Row):
        """The record's first filled field, as it has it now (none for a removed record: its text is gone)."""
        if row.content is None:
            return None
        for field in b.part(row.part)["fields"]:
            value = row.content.get("fields", {}).get(field["key"])
            if value:
                return value
        return None

    def _entries(self, b: Book, key: tuple) -> list[dict]:
        return copy.deepcopy(self._history.get((b.id, *key), []))

    def _may_read(self, row: Row, account) -> bool:
        return account is not None and (account["id"] == row.author or account["role"] in ("moderator", "admin"))

    def _entry(self, b: Book, row: Row, account=None, content=None) -> dict:
        found = {"id": row.id, "part": row.part, "position": row.position, "version": row.version,
                 "removed": row.removed, "review": row.review}
        if row.review in (WAITING, REJECTED) and row.author:
            found["author"] = self._author(row.author)
        if row.review == REJECTED and row.note:
            found["note"] = row.note
        found["last"] = self._last(b, ("record", row.id))
        found["written"] = self._written(b, ("record", row.id))
        if not row.removed and (row.review != REJECTED or (content and self._may_read(row, account))):
            found["content"] = copy.deepcopy(row.content)
        return found

    def _part_entry(self, b: Book, part: dict) -> dict:
        state = b.statuses[part["id"]]
        found = copy.deepcopy(part) | {"review": state.review}
        if state.review == WAITING and state.author:
            found["author"] = self._author(state.author)
        if state.note:
            found["note"] = state.note
        found["last"] = self._last(b, ("status", part["id"]))
        found["written"] = self._written(b, ("status", part["id"]))
        return found

    def _rows_in_order(self, b: Book) -> list[Row]:
        order = {p["id"]: n for n, p in enumerate(b.parts)}
        return sorted(b.rows.values(), key=lambda r: (order.get(r.part, len(order)), r.position))

    def _changes(self, b: Book, query, account):
        since = (query.get("since") or [""])[0]
        if not since.isascii() or not since.isdigit() or int(since) > b.revision:
            raise Refusal("invalid_request", "since must be a whole number from 0 to the revision of the book.")
        since = int(since)
        served = [r for r in b.rows.values() if b.served(r)]
        description = {"version": b.description_version, "review": b.description.review}
        if b.description.review == WAITING and b.description.author:
            description["author"] = self._author(b.description.author)
        description["last"] = self._last(b, ("description",))
        description["written"] = self._written(b, ("description",))
        found = {"revision": b.revision,
                 "progress": {"records": len(served), "accepted": sum(r.review == ACCEPTED for r in served)},
                 "description": description}
        if since == 0 or b.header_revision > since:
            found["header"] = self._served_header(b)
        if since == 0 or b.parts_revision > since:
            found["parts"] = [self._part_entry(b, p) for p in b.parts]
        found["records"] = [self._entry(b, r) for r in self._rows_in_order(b) if r.revision > since]
        if account:
            mine = [s for s in self.suggestions.values() if s.book == b.id and s.author == account["id"]]
            waiting = sorted((s for s in mine if s.status == WAITING), key=lambda s: -s.seq)
            decided = sorted((s for s in mine if s.status != WAITING), key=lambda s: -s.decided)[:200]
            found["suggestions"] = [s.summary() for s in waiting + decided]
        return found

    def _book_records(self, b: Book, query, account):
        review, part = (query.get("review") or [None])[0], (query.get("part") or [None])[0]
        if review is not None and review not in (WAITING, ACCEPTED, REJECTED):
            raise Refusal("invalid_request", "review must be waiting, accepted or rejected.")
        if part is not None and b.part(part) is None:
            raise Refusal("invalid_request", "The book has no such part.")
        rows = [r for r in self._rows_in_order(b) if not r.removed and (part is None or r.part == part)
                and (r.review == review if review else r.review != REJECTED)]
        offset = self._offset((query.get("cursor") or [None])[0])
        page = rows[offset:offset + self.page_size]
        more = offset + self.page_size < len(rows)
        return {"revision": b.revision, "records": [self._entry(b, r, account, content=True) for r in page],
                "next": self._cursor(offset + self.page_size) if more else None}

    def _record_search(self, query):
        q = (query.get("q") or [""])[0].strip()
        if not 2 <= len(q) <= 100:
            raise Refusal("invalid_request", "q must be 2 to 100 characters.")
        words = [w for w in _words(q) if len(w) >= 2]
        if not 1 <= len(words) <= 8:
            raise Refusal("invalid_request", "q must hold 1 to 8 words of 2 letters or more.")
        match = self._match(query)
        kinds = self._asked(query, "type")
        if kinds is not None:
            kinds = kinds.split(",")
            if any(kind not in RECORD_TYPES for kind in kinds):
                raise Refusal("invalid_request", "type must be one or more of birth, marriage, death and other.")
        year_from, year_to = self._year(query, "yearFrom"), self._year(query, "yearTo")
        passes = self._book_filter(query, with_keys=False)
        offset = self._offset((query.get("cursor") or [None])[0])
        wanted = self._asked(query, "book")
        hits = []
        for b in self._listed():
            if (wanted is not None and b.id != wanted) or not passes(b):
                continue
            for row in self._rows_in_order(b):
                if not b.served(row) or not self._in_years(b, row, year_from, year_to):
                    continue
                kind = row.content.get("type")
                if kinds is not None and (kind if kind in RECORD_TYPES[:3] else "other") not in kinds:
                    continue
                part = b.part(row.part)
                values = [{"key": f["key"], "label": copy.deepcopy(f.get("label")), "value": row.content["fields"][f["key"]]}
                          for f in part["fields"] if row.content.get("fields", {}).get(f["key"])]
                folded = [w for v in values for w in _words(v["value"])]
                if all(any(_fits(q_word, w, match) for w in folded) for q_word in words):
                    hits.append(self._hit(b, part, row, values))
        hits = hits[:SEARCH_MOST]
        page = hits[offset:offset + SEARCH_PAGE]
        more = offset + SEARCH_PAGE < len(hits)
        return {"hits": page, "next": self._cursor(offset + SEARCH_PAGE) if more else None}

    @staticmethod
    def _in_years(b: Book, row: Row, year_from, year_to) -> bool:
        """Whether the record's year, or its book's years when it has none, is in the range given."""
        if year_from is None and year_to is None:
            return True
        year = row.content.get("year")
        return FakeRepository._reaches((year, year) if year is not None else FakeRepository._book_years(b), year_from, year_to)

    def _hit(self, b: Book, part: dict, row: Row, values: list) -> dict:
        book = {key: copy.deepcopy(b.header[key]) for key in ("id", "title", "place", "yearFrom", "yearTo", "archive")
                if key in b.header}
        found = {"id": row.id} | {k: copy.deepcopy(row.content[k]) for k in ("type", "year", "no", "date") if k in row.content}
        return {"book": book, "part": {"id": part["id"], "title": part.get("title")}, "record": found, "values": values,
                "review": row.review, "last": self._last(b, ("record", row.id)),
                "written": self._written(b, ("record", row.id))}

    # Signing in

    def _object(self, body: bytes, limit: int = MAX_BODY) -> dict:
        if len(body) > limit:
            raise Refusal("invalid_request", "The body is too large.")
        try:
            data = json.loads(body.decode("utf-8"))
        except ValueError:
            raise Refusal("invalid_request", "The body is not UTF-8 JSON.") from None
        if not isinstance(data, dict):
            raise Refusal("invalid_request", "The body must be a JSON object.")
        return data

    def _email(self, data: dict) -> str:
        email = data.get("email")
        if not isinstance(email, str) or len(email.strip()) > 254 or not EMAIL.fullmatch(email.strip()):
            raise Refusal("invalid_request", "That is not an e-mail address.")
        return email.strip().lower()

    def _ask_code(self, body):
        email = self._email(self._object(body, SMALL_BODY))
        now = time.time()
        recent = [t for t in self._issued.get(email, []) if now - t < 3600]
        if len(recent) >= 5:
            raise Refusal("too_many_requests", "Too many codes were asked for this address: try again later.")
        self._issued[email] = recent + [now]
        self._codes[email] = {"code": f"{secrets.randbelow(10 ** 6):06d}", "attempts": 0, "at": now}
        return None

    def _open_session(self, body):
        data = self._object(body, SMALL_BODY)
        email = self._email(data)
        code = data.get("code")
        if not isinstance(code, str):
            raise Refusal("invalid_request", "The code must be text.")
        issued = self._codes.get(email)
        if issued:
            issued["attempts"] += 1
        if not issued or issued["attempts"] > 5 or time.time() - issued["at"] > 600 or issued["code"] != code:
            raise Refusal("wrong_code", "The code is wrong, expired or used up.")
        account = next((a for a in self.accounts.values() if a["email"] == email), None)
        if account is None:
            name = data.get("name")
            if name is None:
                raise Refusal("name_required", "A first sign-in needs a name.")
            if not isinstance(name, str) or not 1 <= len(name.strip()) <= 80:
                raise Refusal("invalid_request", "The name must be 1 to 80 characters.")
        confirms_rules = data.get("rules") is True
        if not confirms_rules and (account is None or account["role"] not in ("moderator", "admin")):
            raise Refusal("rules_required",
                          "This sign-in requires confirmation of the repository rules: use an up-to-date client that shows them.")
        if account is None:
            account = self._made(email, name.strip())
        if confirms_rules:
            self.rules_confirmed[email] = self._now()
        del self._codes[email]
        token = secrets.token_urlsafe(32)
        expires = datetime.now(timezone.utc) + timedelta(days=7)
        self._sessions[token] = {"account": account["id"], "expires": expires}
        return {"token": token, "expiresAt": expires.strftime("%Y-%m-%dT%H:%M:%S.") + f"{expires.microsecond // 1000:03d}Z",
                "account": self._public(account)}

    def _made(self, email: str, name: str) -> dict:
        """The account of `email`, made with `name` if there is none."""
        account = next((a for a in self.accounts.values() if a["email"] == email), None)
        if account is None:
            account = {"id": self._new_id(10, self.accounts), "name": name, "email": email,
                       "role": "admin" if email == self.admin_email else "contributor"}
            self.accounts[account["id"]] = account
        return account

    def _by_email(self, email: str) -> dict:
        wanted = email.strip().lower()
        found = next((a for a in self.accounts.values() if a["email"] == wanted), None)
        if found is None:
            raise KeyError(email)
        return found

    @staticmethod
    def _public(account: dict) -> dict:
        return {key: account[key] for key in ("id", "name", "role")}

    @staticmethod
    def _token(headers) -> str | None:
        value = headers.get("Authorization") or ""
        return value[len("Bearer "):] if value.startswith("Bearer ") else None

    def _account(self, headers) -> dict | None:
        session = self._sessions.get(self._token(headers) or "")
        if not session or session["expires"] <= datetime.now(timezone.utc):
            return None
        return self.accounts[session["account"]]

    def _need_account(self, headers) -> dict:
        account = self._account(headers)
        if account is None:
            raise Refusal("unauthorized", "Sign in first.")
        return account

    # Publishing

    def _tick(self) -> int:
        self._counter += 1
        return self._counter

    def _now(self) -> str:
        moment = self._clock().astimezone(timezone.utc)
        moment = moment.replace(microsecond=moment.microsecond // 1000 * 1000)
        if self._last_at is not None and moment <= self._last_at:
            moment = self._last_at + timedelta(milliseconds=1)
        self._last_at = moment
        return _stamp(moment)

    def _new_id(self, length: int, taken=()) -> str:
        while True:
            found = self._ids(length)
            if found not in taken:
                return found

    def _moved(self, b: Book, revision: int, text: bool) -> None:
        """The book's revision moved to `revision`; with `text`, what a reader reads changed too."""
        b.revision = revision
        b.tick = self._tick()
        b.updated_at = self._now()
        if text:
            b.text_day = b.updated_at[:10]

    def _store(self, document, account: dict) -> Book:
        with self._commit():
            return self._stored(document, account)

    def _stored(self, document, account: dict) -> Book:
        if not isinstance(document, dict):
            raise _problems(["the file is not a JSON object"])
        book_id = self._new_id(10, self.books)
        document = {**{k: v for k, v in document.items() if k not in ("id", "parts")}, "id": book_id,
                    "parts": document.get("parts")}
        if "spec" in document:  # keep `spec` and `id` where the spec has them
            document = {"spec": document.pop("spec"), "id": document.pop("id"), **document}
        problems = validate_book(document)
        if problems:
            raise _problems(problems)
        uploader = account["id"]
        b = Book(book_id, copy.deepcopy({k: v for k, v in document.items() if k != "parts"}),
                 [copy.deepcopy({k: v for k, v in p.items() if k != "records"}) for p in document["parts"]],
                 uploader, self._tick(), self._now())
        self.books[book_id] = b
        self._log(b, ("description",), account["name"], "created", version=1)
        for part in document["parts"]:
            done = part.get("status") == "done"
            b.statuses[part["id"]] = Review(WAITING if done else ACCEPTED, uploader if done else None, 1)
            self._log(b, ("status", part["id"]), account["name"], "created")
            for n, content in enumerate(part["records"]):
                row = Row(content["id"], part["id"], copy.deepcopy(content), uploader, 1)
                row.position = POSITION_STEP * (n + 1)
                b.rows[row.id] = row
                self._log(b, ("record", row.id), account["name"], "created", version=1)
        return b

    def _publish(self, account, body):
        try:
            document = json.loads(body.decode("utf-8"))
        except ValueError:
            raise Refusal("invalid_request", "The body is not UTF-8 JSON.") from None
        if not isinstance(document, dict):
            raise Refusal("invalid_request", "The body must be a JSON object.")
        b = self._store(document, account)
        return 201, json.dumps({"id": b.id, "revision": 1}).encode(), {}

    # Pushing

    def _push(self, account, b: Book, body, extra):
        data = self._object(body, PUSH_BODY)
        inputs = data.get("changes")
        if not isinstance(inputs, list) or len(inputs) > 500:
            raise Refusal("invalid_request", "changes must be a list of at most 500.")
        message = data.get("message")
        if message is not None and (not isinstance(message, str) or len(message.strip()) > MESSAGE_LIMIT):
            raise Refusal("invalid_request", "message must be text of at most 500 characters.")
        if self._throttle is not None:
            extra["Retry-After"] = str(self._throttle)
            self._throttle = None
            raise Refusal("too_many_requests", "Too many pushes: try again later.")
        # `stored`: when the text of each part (its status, definition, records) last changed
        # before this push, the base a `status` of the push is judged against. `made`: the
        # status suggestions the push makes, (index, id), which its own changes do not outdate.
        stored = {p["id"]: max([b.statuses[p["id"]].text] + [r.text for r in b.rows.values() if r.part == p["id"]])
                  for p in b.parts}
        push = {"revision": b.revision + 1, "applied": False, "items": set(), "stored": stored, "made": []}
        results = []
        with self._commit(message.strip() if isinstance(message, str) else None) as commit:
            for item in inputs:
                try:
                    results.append(self._judge(b, account, item, push))
                except Refusal as refusal:
                    results.append(refusal.body())
                if results[-1].get("suggestion") and isinstance(item, dict) and item.get("kind") == "status":
                    push["made"].append((len(results) - 1, results[-1]["suggestion"]))
        if push["applied"]:
            for index, suggestion_id in push["made"]:
                s = self.suggestions[suggestion_id]
                if b.part(s.keys["part"]) is None:  # a later input of the push dropped its part
                    del self.suggestions[suggestion_id]
                    entries = self._history.get((b.id, "status", s.keys["part"]), [])
                    entries[:] = [e for e in entries if e.get("suggestion") != suggestion_id]
                    results[index] = Refusal("invalid_request", "The part is dropped by this push.").body()
                else:
                    s.keys["revision"] = push["revision"]
            self._moved(b, push["revision"], text=True)
        made = self._commit_of(commit)
        return {"revision": b.revision} | ({"commit": made["id"]} if made else {}) | {"results": results}

    def _judge(self, b: Book, account: dict, item, push: dict) -> dict:
        if not isinstance(item, dict) or item.get("kind") not in ("edit", "add", "remove", "status", "description"):
            raise Refusal("invalid_request", "That is not a change this repository knows.")
        kind = item["kind"]
        if kind in ("edit", "remove"):
            key = ("record", item.get("record"))
        elif kind == "add":
            content = item.get("content")
            key = ("record", content.get("id") if isinstance(content, dict) else None)
        elif kind == "status":
            key = ("status", item.get("part"))
        else:
            key = ("description",)
        if isinstance(key[-1], str) or kind == "description":
            if key in push["items"]:
                raise Refusal("invalid_request", "A push has one input for an item.")
            push["items"].add(key)
        keys = {k: copy.deepcopy(v) for k, v in item.items() if k != "kind"}
        judge = {"edit": self._edit, "remove": self._remove, "add": self._add, "status": self._status,
                 "description": self._description}[kind]
        return judge(b, account, keys, push)

    def _applied(self, push) -> int:
        push["applied"] = True
        return push["revision"]

    def _own(self, item: Review, account) -> bool:
        return item.review in (WAITING, REJECTED) and item.author == account["id"]

    def _row(self, b: Book, keys) -> Row:
        row = b.rows.get(keys.get("record")) if isinstance(keys.get("record"), str) else None
        if row is None or row.removed:
            raise Refusal("invalid_request", "There is no such record.")
        return row

    @staticmethod
    def _version(row: Row, keys) -> None:
        version = keys.get("version")
        if not _is_count(version, 1):
            raise Refusal("invalid_request", "version must be a whole number.")
        if version != row.version:
            raise Refusal("behind", "The record has changed since this version: pull first.")

    def _fits(self, b: Book, part_id: str, content: dict, record_id=None) -> None:
        problems = validate_book(self._document(b, without=record_id, adding=(part_id, content)))
        if problems:
            raise _problems(problems)

    def _anchor(self, b: Book, part_id: str, after, moving=None) -> None:
        if after is None:
            return
        anchor = b.rows.get(after) if isinstance(after, str) else None
        if anchor is None or anchor.part != part_id or after == moving:
            raise Refusal("invalid_request", "There is no such record to follow in the part.")

    def _predecessor(self, b: Book, row: Row):
        order = b.ordered(row.part)
        at = order.index(row)
        return order[at - 1].id if at else None

    def _place(self, b: Book, row: Row, part_id: str, after, revision: int) -> None:
        """Put `row` into `part_id` right after `after`, before any record that followed it;
        `after` None: first in the part."""
        order = [r for r in b.ordered(part_id) if r is not row]
        at = 0 if after is None else next(i for i, r in enumerate(order) if r.id == after) + 1
        position = _between_two(order, at)
        if position is None:  # no number left between the two: the part is numbered again
            for n, other in enumerate(order):
                renumbered = _number(POSITION_STEP * (n + 1) if n < at else POSITION_STEP * (n + 2))
                if other.position != renumbered:
                    other.position, other.revision = renumbered, revision
            position = POSITION_STEP * (at + 1)
        row.part, row.position = part_id, position
        row.held_in.add(part_id)

    def _edit(self, b: Book, account, keys, push) -> dict:
        row = self._row(b, keys)
        moving = "part" in keys or "after" in keys
        own = self._own(row, account)
        if row.review == REJECTED and not own:
            raise Refusal("rejected_record", "The record was rejected: it is its author's to rework.")
        self._version(row, keys)  # as the server: the version before the move's checks
        if moving and not ("part" in keys and "after" in keys):
            raise Refusal("invalid_request", "part and after come together.")
        if moving and not own:
            raise Refusal("cannot_move", "Only the author of a waiting or rejected record moves it.")
        content = keys.get("content")
        if not isinstance(content, dict):
            raise Refusal("invalid_request", "content must be the whole record.")
        if content.get("id") != row.id:
            raise _problems([f"the record's id must stay {row.id}"])
        part_id, after = (keys["part"], keys["after"]) if moving else (row.part, None)
        if b.part(part_id) is None:
            raise Refusal("invalid_request", "There is no such part.")
        if moving:
            self._anchor(b, part_id, after, moving=row.id)
        places = moving and (part_id != row.part or self._predecessor(b, row) != after)
        if content == row.content and not places and not (own and row.review == REJECTED):
            raise Refusal("invalid_request", "That changes nothing.")
        self._fits(b, part_id, content, row.id)
        fields = [f["key"] for f in b.part(part_id)["fields"]]
        before_part = row.part
        diff = _record_diff(row.content, content, fields, before_part if part_id != before_part else None,
                            part_id if part_id != before_part else None)
        if not own:
            return self._suggest(b, account, "edit", keys, ("record", row.id), diff)
        revision = self._applied(push)
        self._outdate(b, lambda s: s.item() == ("record", row.id), account["name"])
        text_changed = content != row.content or part_id != before_part or row.review == REJECTED
        if text_changed:
            self._outdate(b, lambda s: s.kind == "status" and s.keys["part"] in (before_part, part_id)
                          and self._not_made(push, s), account["name"])
            row.text = revision
        if part_id != before_part:
            # A record moved out of a part moves that part's text, as one moved in moves its own.
            b.statuses[before_part].text = b.statuses[before_part].revision = revision
            b.parts_revision = revision
        if places:
            self._place(b, row, part_id, after, revision)
        row.content, row.version, row.revision = content, row.version + 1, revision
        row.review, row.note = WAITING, None
        self._log(b, ("record", row.id), account["name"], "changed", version=row.version, diff=diff)
        return {"applied": {"version": row.version}}

    def _remove(self, b: Book, account, keys, push) -> dict:
        row = self._row(b, keys)
        own = self._own(row, account)
        if row.review == REJECTED and not own:
            raise Refusal("rejected_record", "The record was rejected: it is its author's to rework.")
        self._version(row, keys)
        fields = [f["key"] for f in b.part(row.part)["fields"]]
        diff = _record_diff(row.content, None, fields)
        if not own:
            return self._suggest(b, account, "remove", keys, ("record", row.id), diff)
        revision = self._applied(push)
        self._outdate(b, lambda s: s.item() == ("record", row.id)
                      or (s.kind == "status" and s.keys["part"] == row.part and self._not_made(push, s)), account["name"])
        row.removed, row.content, row.version, row.revision, row.text = True, None, row.version + 1, revision, revision
        self._log(b, ("record", row.id), account["name"], "removed", version=row.version, diff=diff)
        return {"applied": {"version": row.version}}

    def _add(self, b: Book, account, keys, push) -> dict:
        part_id, after, content = keys.get("part"), keys.get("after"), keys.get("content")
        if b.part(part_id) is None:
            raise Refusal("invalid_request", "There is no such part.")
        if not isinstance(content, dict) or not isinstance(content.get("id"), str) or not RECORD_ID.fullmatch(content["id"]):
            raise Refusal("invalid_request", "content must be a record with an id of 1 to 32 letters and digits.")
        if content["id"] in b.rows:
            raise Refusal("invalid_request", "That id is already in the book.")
        self._anchor(b, part_id, after)
        self._fits(b, part_id, content)
        revision = self._applied(push)
        self._outdate(b, lambda s: s.kind == "status" and s.keys["part"] == part_id and self._not_made(push, s),
                      account["name"])
        row = Row(content["id"], part_id, content, account["id"], revision)
        self._place(b, row, part_id, after, revision)
        b.rows[row.id] = row
        self._log(b, ("record", row.id), account["name"], "created", version=1)
        return {"applied": {"version": 1}}

    def _part_changed_after(self, b: Book, part_id: str, revision: int) -> bool:
        return b.statuses[part_id].text > revision or any(r.text > revision for r in b.rows.values() if r.part == part_id)

    @staticmethod
    def _not_made(push, s) -> bool:
        """Whether `s` is not a status suggestion the push itself made: its changes do not outdate those."""
        return all(s.id != made for _, made in push["made"])

    def _status(self, b: Book, account, keys, push) -> dict:
        part_id, wanted, revision = keys.get("part"), keys.get("status"), keys.get("revision")
        part = b.part(part_id)
        if part is None:
            raise Refusal("invalid_request", "There is no such part.")
        if wanted not in ("draft", "done") or wanted == part["status"]:
            raise Refusal("invalid_request", "status must be draft or done, and not the one the part has.")
        if not _is_count(revision, 1) or revision > b.revision:
            raise Refusal("invalid_request", "revision must be a whole number from 1 to the book's revision.")
        state = b.statuses[part_id]
        diff = _line("status", part["status"], wanted)
        if not (self._own(state, account) and part["status"] == "done" and wanted == "draft"):
            if push["stored"].get(part_id, 0) > revision:
                raise Refusal("behind", "The part has changed since this revision: pull first.")
            return self._suggest(b, account, "status", keys, ("status", part_id), diff)
        new = self._applied(push)
        self._outdate(b, lambda s: s.item() == ("status", part_id), account["name"])
        part["status"] = "draft"
        state.review, state.author, state.note, state.revision, state.text = ACCEPTED, None, None, new, new
        b.parts_revision = new
        self._log(b, ("status", part_id), account["name"], "changed", diff=diff)
        return {"applied": {}}

    def _described(self, b: Book, keys):
        """The header and the parts a description input would give the book, checked; and its diff."""
        version, header, parts = keys.get("version"), keys.get("header"), keys.get("parts")
        if not _is_count(version, 1):
            raise Refusal("invalid_request", "version must be a whole number.")
        if version != b.description_version:
            raise Refusal("behind", "The description has changed since this version: pull first.")
        if not isinstance(header, dict) or not isinstance(parts, list) \
                or not all(isinstance(p, dict) and isinstance(p.get("id"), str) for p in parts):
            raise Refusal("invalid_request", "header must be an object and parts a list of part definitions.")
        new_header = {k: copy.deepcopy(b.header[k]) for k in ("spec", "id") if k in b.header}
        new_header |= {k: copy.deepcopy(v) for k, v in header.items() if k not in BOOK_KEYS}
        new_header |= {k: copy.deepcopy(b.header[k]) for k in ("createdAt", "updatedAt") if k in b.header}
        authors = new_header.get("authors")
        if isinstance(authors, list):
            there = {a.get("email", "").lower() for a in authors if isinstance(a, dict) and isinstance(a.get("email"), str)}
            kept = [copy.deepcopy(a) for a in b.header.get("authors", []) if a.get("email", "").lower() in b.credited
                    and a.get("email", "").lower() not in there]
            new_header["authors"] = authors + kept
        definitions = [_definition(p) for p in parts]
        ids = [p["id"] for p in definitions]
        for old in b.parts:
            if old["id"] not in ids and any(old["id"] in r.held_in for r in b.rows.values()):
                raise _problems([f"part '{old['id']}' cannot be dropped: it has held records"])
        statuses = {p["id"]: p["status"] for p in b.parts}
        with_status = [{**p, "status": statuses.get(p["id"], "draft")} for p in definitions]
        with_status = [{k: p[k] for k in _keys([p], PART_ORDER)} for p in with_status]
        problems = validate_book(self._document(b, parts=with_status, header=new_header))
        if problems:
            raise _problems(problems)
        before_header = {k: v for k, v in b.header.items()}
        diff = _description_diff(before_header, [_definition(p) for p in b.parts], new_header, definitions)
        if not diff:
            raise Refusal("invalid_request", "That changes nothing.")
        return new_header, with_status, diff

    def _take_description(self, b: Book, header, parts, revision: int, by: str) -> None:
        old = {p["id"] for p in b.parts}
        changed = {p["id"] for p in parts if p["id"] in old and _definition(p) != _definition(b.part(p["id"]))}
        for part in parts:
            if part["id"] not in old:
                b.statuses[part["id"]] = Review(ACCEPTED, None, revision)
                self._log(b, ("status", part["id"]), by, "created")
        dropped = old - {p["id"] for p in parts}
        for part_id in dropped:
            del b.statuses[part_id]
        for part_id in changed:
            b.statuses[part_id].text = b.statuses[part_id].revision = revision
        if changed or dropped:
            self._outdate(b, lambda s: s.kind == "status" and s.keys["part"] in changed | dropped, by)
        b.parts_revision = revision  # the description's version moves: `changes` carries the parts with it
        if {k: v for k, v in header.items() if k != "updatedAt"} != {k: v for k, v in b.header.items() if k != "updatedAt"}:
            b.header_revision = revision
        b.header, b.parts = header, parts
        b.description_version += 1

    def _description(self, b: Book, account, keys, push) -> dict:
        header, parts, diff = self._described(b, keys)
        state = b.description
        if not self._own(state, account):
            return self._suggest(b, account, "description", keys, ("description",), diff)
        revision = self._applied(push)
        self._outdate(b, lambda s: s.item() == ("description",), account["name"])
        self._take_description(b, header, parts, revision, account["name"])
        state.revision = state.text = revision
        self._log(b, ("description",), account["name"], "changed", version=b.description_version, diff=diff)
        return {"applied": {"version": b.description_version}}

    def _suggest(self, b: Book, account, kind, keys, item, diff) -> dict:
        """Keep the change as a waiting suggestion, in place of the author's waiting one for the item."""
        for old in list(self.suggestions.values()):
            if old.book == b.id and old.author == account["id"] and old.status == WAITING and old.item() == item:
                self._decide(old, "withdrawn", account["name"])
        s = Suggestion(self._new_id(10, self.suggestions), b.id, account["id"], kind, self._tick(), **keys)
        self.suggestions[s.id] = s
        self._log(b, item, account["name"], "suggested", suggestion=s.id, diff=diff)
        return {"suggestion": s.id}

    def _withdraw(self, account, suggestion_id):
        s = self.suggestions.get(suggestion_id)
        if s is None:
            raise Refusal("not_found", "There is no such suggestion.")
        if s.author != account["id"]:
            raise Refusal("forbidden", "Only the author may withdraw a suggestion.")
        if s.status != WAITING:
            raise Refusal("not_waiting", "The suggestion was already decided.")
        with self._commit():
            self._decide(s, "withdrawn", account["name"])
        return None

    # Deciding

    @contextmanager
    def _commit(self, message: str | None = None):
        """What one request writes: the entries `_log` writes inside it are one commit, made when
        the first is written (a request that writes none makes none). Yields what holds the commit."""
        outer, self._writing = self._writing, {"message": message or None, "commit": None}
        try:
            yield self._writing
        finally:
            self._writing = outer

    def _log(self, b: Book, item: tuple, by: str, action: str, **keys) -> None:
        entry = {"at": self._now(), "by": by, "email": self._email_of(by), "action": action, **keys}
        if self._writing["commit"] is None:
            self._writing["commit"] = {"id": self._new_id(10, {c["id"] for c in self._commit_list}), "book": b.id,
                                       "at": entry["at"], "by": by, "email": entry["email"]}
            if self._writing["message"]:
                self._writing["commit"]["message"] = self._writing["message"]
            self._commit_list.append(self._writing["commit"])
        entry["commit"] = self._writing["commit"]["id"]
        self._history.setdefault((b.id, *item), []).append(entry)
        self._order.append((b.id, item, entry))

    def _decide(self, s: Suggestion, status: str, by: str, note=None) -> None:
        s.status, s.decided = status, self._tick()
        entry = {"suggestion": s.id}
        if note:
            entry["note"] = note
        self._log(self.books[s.book], s.item(), by, status, **entry)

    def _outdate(self, b: Book, which, by: str, keep=None) -> None:
        for s in list(self.suggestions.values()):
            if s.book == b.id and s.status == WAITING and s is not keep and which(s):
                self._decide(s, "outdated", by)

    def _waiting(self, suggestion_id: str) -> Suggestion:
        s = self.suggestions.get(suggestion_id)
        if s is None:
            raise ValueError("not_found: there is no such suggestion")
        if s.status != WAITING:
            raise ValueError(f"not_waiting: the suggestion is {s.status}")
        return s

    def _moderator(self, by) -> dict:
        if not by:
            return self._made(self.admin_email, "Admin")
        account = self._by_email(by)
        if self.strict_roles and account["role"] not in ("moderator", "admin"):
            raise ValueError("forbidden: the account is not a moderator")
        return account

    def _moderating(self, book: str, by, revision):
        b = self.books.get(book)
        if b is None:
            raise ValueError("not_found: there is no such book")
        if b.removed_note is not None:
            raise ValueError("book_removed: the book was removed")
        revision = b.revision if revision is None else revision
        if not _is_count(revision, 1) or revision > b.revision:
            raise ValueError("invalid_request: revision is from 1 to the book's revision")
        return b, self._moderator(by), revision

    def _scope(self, b: Book, records, part, statuses, description) -> list[tuple]:
        """The items an accept or a reject concerns, each (kind, key, named)."""
        if records is not None and (len(records) > 500 or any(r not in b.rows for r in records)):
            raise ValueError("invalid_request: an id that is not of a record of the book")
        if part is not None and b.part(part) is None or any(b.part(p) is None for p in statuses or []):
            raise ValueError("invalid_request: a part the book does not have")
        everything = records is None and part is None and statuses is None and not description
        chosen = [("record", r, True) for r in records or []]
        if part is not None or everything:
            chosen += [("record", r.id, False) for r in self._rows_in_order(b) if r.review == WAITING and not r.removed
                       and (everything or r.part == part) and r.id not in (records or [])]
        chosen += [("status", p, True) for p in statuses or []]
        if part is not None or everything:
            chosen += [("status", p["id"], False) for p in b.parts if b.statuses[p["id"]].review == WAITING
                       and (everything or p["id"] == part) and p["id"] not in (statuses or [])]
        if description or (everything and b.description.review == WAITING):
            chosen.append(("description", None, bool(description)))
        return chosen

    def _item(self, b: Book, kind: str, key) -> Review:
        return b.rows[key] if kind == "record" else b.statuses[key] if kind == "status" else b.description

    def _judge_decision(self, b: Book, kind, key, item: Review, named: bool, revision: int):
        """None when the item is to be decided; else its Skipped."""
        skipped = {"record": key} if kind == "record" else {"part": key} if kind == "status" else {"description": True}
        changed = self._part_changed_after(b, key, revision) if kind == "status" else item.text > revision
        if changed:
            return skipped
        if item.review != WAITING or (kind == "record" and item.removed):
            return skipped | {"review": item.review} if named else skipped
        return None

    def _check_base(self, b: Book, s: Suggestion, moderator: dict) -> None:
        """What an approval checks against the book as it is now: a base that moved makes the
        suggestion outdated and the approval `behind`."""
        try:
            if b.removed_note is not None:
                raise ValueError("not_waiting: the book was removed")
            if s.kind in ("edit", "remove"):
                row = b.rows.get(s.keys["record"])
                if row is None or row.removed or row.version != s.keys["version"] or row.review == REJECTED:
                    raise Refusal("behind", "the record has changed")
                if s.kind == "edit":
                    self._fits(b, row.part, s.keys["content"], row.id)
            elif s.kind == "status":
                part = b.part(s.keys["part"])
                if part is None or part["status"] == s.keys["status"] \
                        or self._part_changed_after(b, s.keys["part"], s.keys["revision"]):
                    raise Refusal("behind", "the part has changed")
            else:
                self._described(b, s.keys)
        except Refusal as refusal:
            self._decide(s, "outdated", moderator["name"])
            raise ValueError(f"behind: {refusal.message}; the suggestion is outdated") from None

    def _apply_approval(self, b: Book, s: Suggestion, new: int, moderator: dict, note) -> str | None:
        """Make the suggestion's change and accept its item; the item's author when it waited."""
        by = moderator["name"]
        entry = {"suggestion": s.id}
        if note:
            entry["note"] = note
        if s.author == moderator["id"]:
            entry["selfApproved"] = True
        if s.kind in ("edit", "remove"):
            row = b.rows[s.keys["record"]]
            author = row.author if row.review == WAITING else None
            fields = [f["key"] for f in b.part(row.part)["fields"]]
            diff = _record_diff(row.content, s.keys.get("content"), fields)
            self._outdate(b, lambda o: o.item() == ("record", row.id)
                          or (o.kind == "status" and o.keys["part"] == row.part), by, keep=s)
            row.version, row.revision, row.text = row.version + 1, new, new
            row.review, row.author, row.note = ACCEPTED, None, None
            if s.kind == "edit":
                row.content = copy.deepcopy(s.keys["content"])
                self._log(b, ("record", row.id), by, "approved", version=row.version, **entry, diff=diff)
            else:
                row.removed, row.content = True, None
                self._log(b, ("record", row.id), by, "approved", version=row.version, **entry)
                self._log(b, ("record", row.id), by, "removed", version=row.version, suggestion=s.id, diff=diff)
            return author
        if s.kind == "status":
            part, state = b.part(s.keys["part"]), b.statuses[s.keys["part"]]
            author = state.author if state.review == WAITING else None
            diff = _line("status", part["status"], s.keys["status"])
            self._outdate(b, lambda o: o.item() == ("status", part["id"]), by, keep=s)
            part["status"] = s.keys["status"]
            state.review, state.author, state.note, state.revision, state.text = ACCEPTED, None, None, new, new
            b.parts_revision = new
            self._log(b, ("status", part["id"]), by, "approved", **entry, diff=diff)
            return author
        header, parts, diff = self._described(b, s.keys)
        state = b.description
        author = state.author if state.review == WAITING else None
        self._outdate(b, lambda o: o.item() == ("description",), by, keep=s)
        self._take_description(b, header, parts, new, by)
        state.review, state.author, state.revision, state.text = ACCEPTED, None, new, new
        self._log(b, ("description",), by, "approved", version=b.description_version, **entry, diff=diff)
        return author

    def _credit(self, b: Book, account_id: str, revision: int) -> None:
        """Add the account to the book's `authors` as an editor, unless its e-mail is there."""
        account = self.accounts[account_id]
        authors = b.header.setdefault("authors", [])
        if not any(isinstance(a, dict) and str(a.get("email", "")).lower() == account["email"] for a in authors):
            authors.append({"name": account["name"], "email": account["email"], "role": "editor"})
            b.credited.append(account["email"])
            b.header_revision = revision
            b.text_day = self._now()[:10]
