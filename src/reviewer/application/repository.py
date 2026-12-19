"""The port to a transcription repository: a server that keeps books, reviews each record,
part status and description, and takes changes (applied, or suggestions), as the Genealogical
Repository Protocol describes. infrastructure/http_repository.py speaks it over HTTPS; tests
run it against tests/fake_repository.py.

Every answer is the protocol's JSON as it comes (keys the app does not know are kept);
the use cases pick out what they need. A session token is an argument of each call that
needs one and is never kept by the port, so that no adapter can leak it from its state.
"""
from typing import Callable, Protocol


class RepositoryError(Exception):
    """A repository did not do what was asked.

    `code` is the protocol's error code (`behind`, `unauthorized`, `invalid_document`, ...),
    or one of the client's own: `unreachable` (no connection, DNS, timeout, TLS failure),
    `not_a_repository` (an answer that is not the protocol's: HTML from some other site, a
    body that is not JSON or has the wrong shape, a redirect), `too_large` (an answer over
    25 MB) and `bad_answer` (an answer of the protocol's kind that cannot be used: a push's
    without a whole `revision` or one result per input). `status` is the HTTP status, or None
    when there was no answer. `message` is a plain English sentence: the repository's own for
    a protocol error. `extra` is the rest of the repository's `error` object (`problems` of an
    invalid document); for `book_removed` (410) exactly {"note": text or None}; for
    `too_many_requests` (any 429) and `unavailable` (503) exactly {"retryAfter": the whole
    seconds of Retry-After, at most a day, or 60}. `sent` is False only when the request surely
    never reached the repository: the connection was refused, or the name not found. A request
    that was sent and then got no answer, or an answer cut short, may have arrived.
    """

    def __init__(self, code: str, message: str, status: int | None = None, extra: dict | None = None,
                 sent: bool = True):
        super().__init__(message)
        self.code = code
        self.message = message
        self.status = status
        self.extra = extra or {}
        self.sent = sent


# What the client takes for a repository that did not answer as one: no answer (`unreachable`),
# one that is not the protocol's, one too large to read. Whether a request reached it is not known.
OUT_OF_REACH = ("unreachable", "not_a_repository", "too_large")


def nothing_stored(problem: RepositoryError) -> bool:
    """Whether a request that `problem` answered surely stored nothing: the repository refused it
    with a 4xx of its own (a 429 included), said it is closed for a while (`503 unavailable`),
    or the request never reached it. A 5xx of another kind, no answer, or an answer that cannot
    be read may have come after the request was stored."""
    if not problem.sent:
        return True
    if problem.status == 503 and problem.code == "unavailable":
        return True
    return problem.status is not None and 400 <= problem.status < 500 and problem.code not in OUT_OF_REACH


class Repository(Protocol):
    """One repository, by its address."""

    def info(self) -> dict:
        """`GET /v1`: {protocol, spec, name}."""

    def search(self, query: dict, cursor: str | None) -> dict:
        """`GET /v1/books`: {books: [BookSummary], next}. `query` holds any of q, match, place,
        yearFrom, yearTo, archiveName, archive, fonds, inventory, file, reference (`archive` with
        fonds, inventory and file is the duplicate check; `archiveName` narrows by the name alone);
        empty values are not sent, nor is a `match` of 100."""

    def summary(self, book: str) -> dict:
        """A book's BookSummary."""

    def document(self, book: str) -> tuple[bytes, int]:
        """The book as a document, its bytes exactly as served, and the revision it shows."""

    def changes(self, book: str, since: int, token: str | None) -> dict:
        """What changed after revision `since` (0: everything); with a valid token also the
        caller's own suggestions."""

    def book_records(self, book: str, review: str | None, part: str | None, cursor: str | None,
                     token: str | None) -> dict:
        """`GET /v1/books/{id}/records`: a page of the book's records, {revision, records:
        [RecordEntry], next}, of one `review` and one `part` when given (None: every record but
        the rejected ones, of every part). With a valid token a rejected record's content comes
        to its author."""

    def records(self, query: dict, cursor: str | None) -> dict:
        """`GET /v1/records`, the record search: {hits: [RecordHit], next}. `query` holds `q` and any
        of match, book (to search one book), type (the types with commas between), yearFrom, yearTo,
        place, archiveName, reference; empty values are not sent, nor is a `match` of 100."""

    def places(self, q: str) -> dict:
        """`GET /v1/places`: {places: [{place, books}]}, those that hold the text `q` (all when it
        is empty), the most books first."""

    def archives(self) -> dict:
        """`GET /v1/archives`: {archives: [{name, books}]}, the most books first."""

    def history(self, book: str, record: str, token: str | None = None) -> dict:
        """A record's history: {entries: [HistoryEntry]}, oldest first. With a valid token the
        diffs of a rejected record come to its author."""

    def part_history(self, book: str, part: str, token: str | None = None) -> dict:
        """The history of a part's status: {entries: [HistoryEntry]}, oldest first."""

    def description_history(self, book: str, token: str | None = None) -> dict:
        """The history of the book's description: {entries: [HistoryEntry]}, oldest first."""

    def commits(self, book: str, before: str | None = None, token: str | None = None) -> dict:
        """`GET /v1/books/{id}/commits`: a page of the book's commits, {commits, next}, newest
        first; `before` is the `next` of the page before."""

    def commit(self, book: str, commit: str, cursor: str | None = None, token: str | None = None) -> dict:
        """`GET /v1/books/{id}/commits/{commit}`: one commit and a page of its entries, {commit,
        entries, next}, the oldest entry first; `cursor` is the `next` of the page before. With a
        valid token the diffs of a rejected record come to its author."""

    def discussion(self, book: str, after: str | None = None) -> dict:
        """`GET /v1/books/{id}/discussion`: a page of the book's comments, {comments, next}, oldest
        first; `after` is the `next` of the page before."""

    def discussion_summary(self, book: str, token: str | None = None) -> dict:
        """{count, unread}: the comments not removed, and (with a valid token; else None) those
        others wrote since the caller last marked them read."""

    def discussion_people(self, book: str) -> dict:
        """{people: [{id, name}]}: who a comment may tag."""

    def comment(self, token: str, book: str, text: str, parent: str | None, mentions: list[str]) -> dict:
        """Write a comment, an answer to `parent` when given, tagging `mentions` (account ids):
        the comment as stored."""

    def mark_read(self, token: str, book: str, comment: str) -> None:
        """Mark the book's comments read up to `comment`."""

    def remove_comment(self, token: str, book: str, comment: str) -> None:
        ...

    def messages(self) -> dict:
        """`GET /v1/messages`: {messages: [Message]}, newest first."""

    def request_code(self, email: str) -> None:
        """Have a sign-in code mailed to `email`."""

    def open_session(self, email: str, code: str, name: str | None = None,
                     rules: bool | None = None) -> dict:
        """Sign in: {token, expiresAt, account}. A first sign-in needs `name`;
        without it the error is `name_required`. `rules` confirms the
        repository's rules; without it the repository can refuse with `rules_required`."""

    def close_session(self, token: str) -> None:
        ...

    def account(self, token: str) -> dict:
        """The caller's {id, name, role}."""

    def publish(self, token: str, document: bytes) -> dict:
        """Publish a document, sent as the file has it: {id, revision}."""

    def push(self, token: str, book: str, inputs: list[dict], message: str | None = None) -> dict:
        """`POST /v1/books/{id}/changes` with {changes: inputs} and the `message` of the push when
        there is one: {revision, results}, one result
        per input, each {applied: {version?}}, {suggestion: id}, {error: {code, message,
        problems?}} or one the app does not know, carried as it comes. `bad_answer` when the
        answer has no whole `revision` or not one result per input. The answer's `commit` is the
        id of the commit the push made, absent when nothing was stored; it is carried as it comes."""

    def withdraw(self, token: str, suggestion: str) -> None:
        ...


RepositoryFactory = Callable[[str], Repository]
"""Makes the Repository for an address."""
