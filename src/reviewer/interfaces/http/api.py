"""The page's API: which request does what, and how the domain's refusals are answered.

Messages are English and fixed: the page translates them by their exact text
(src/web/src/i18n), so a change here is a change there.

    GET    /api/state                     what is open, the settings, the recent folders
    POST   /api/open {path}               open a folder of books
    POST   /api/close                     back to no folder
    DELETE /api/recent {path}             forget a recent folder
    PUT    /api/settings {theme?, language?, split?, identity?}   `identity` is the person's own
                                          {name, email}, kept to fill sign-in forms; either may be ""
    PUT    /api/position {book, record}   where the reviewer is
    GET    /api/books                     the books of the open folder
    GET    /api/books/<id>                one book, its version and its done marks
    PUT    /api/books/<id> {version, record, key, value}
    PUT    /api/books/<id>/status {version, part, status}
    PUT    /api/books/<id>/done {record, done}
    GET    /api/books/<id>/details        the book's details for the form, its version, the credited
                                          authors, and the validator's problems of the book as it is
    PUT    /api/books/<id>/details {version, header, parts}   the details written, unless they give the
                                          book a problem it did not have
    GET    /scans/<id>/<scan>             a scan of a book
    /api/repositories...                  the repositories and signing in: repositories_api.py
    GET    /api/repositories/books?repository=&q=&cursor=   searching a repository's books: the same
    GET    /api/repositories/records?repository=&q=&cursor=   searching its records by name: the same
    POST   /api/repositories/download {repository, book, folder, record?}   a book into a folder: the same
    GET    /api/repositories/held?repository=&books=   which books are in a recent folder already: the same
    POST   /api/repositories/open {repository, book, record?}   such a book opened there: the same
    GET    /api/local/books?q=, /api/local/records?q=   searching the books on this computer that belong
                                              to no repository: local_api.py
    POST   /api/local/open {folder, name, record?}   one of them opened: the same
    GET    /api/messages                      the messages of the repositories to everyone: messages_api.py
    POST   /api/messages/seen {seen}          remembered as seen: the same
    GET    /api/books/<id>/sync               a book's repository: what to push, what to choose
    POST   /api/books/<id>/sync/check, /pull, /push, /sync/undo, /sync/resolve: sync_api.py
    POST   /api/books/<id>/sync/send-again {record | part | description: true}   a reject contested: the same
    POST   /api/books/<id>/sync/remove {record}   an own rejected record taken out: the same
    POST   /api/books/<id>/sync/unlink        a book its repository removed kept as a local one: the same
    GET    /api/books/<id>/duplicates?repository=   books of the same archive file: the same
    POST   /api/books/<id>/publish {repository, force?}   a local book to a repository: the same
    POST   /api/books/<id>/publish/adopt {repository, book}   linked to a book already there: the same
    GET    /api/books/<id>/records/<record>/history   a record's history in its repository: the same
    GET    /api/books/<id>/parts/<part>/history       a part status's history: the same
    GET    /api/books/<id>/description/history        the description's history: the same
    GET    /api/books/<id>/commits?before=, .../commits/<commit>?cursor=   the book's commits, a commit's entries: the same
    GET    /api/books/<id>/discussion, .../summary    the book's discussion in its repository: sync_api.py
    POST   /api/books/<id>/discussion, .../read       a comment written, the comments read: the same
    DELETE /api/books/<id>/discussion/<comment>       a comment removed: the same
    /api/update...                        a newer release of the app, and updating to it: update_api.py
"""
import threading
from collections.abc import Callable
from dataclasses import dataclass

from reviewer.application.library import DetailsInvalid, Library
from reviewer.application.session import NO_FOLDER, Session
from reviewer.domain.errors import Conflict, Invalid, Unsupported, Unusable
from reviewer.domain.spec import SPEC_MAJOR
from reviewer.infrastructure.book_folders import IMAGE_TYPES

MALFORMED = "malformed request"
NOT_FOUND = "not found"


@dataclass
class Json:
    status: int
    payload: object


@dataclass
class File:
    body: bytes
    ctype: str
    cache: str
    status: int = 200


Response = Json | File


def error(status: int, message: str) -> Json:
    return Json(status, {"error": message})


def refusal(problem: Exception) -> Json:
    """The answer to a request on a book that the domain refused."""
    if isinstance(problem, DetailsInvalid):
        # The validator's lines, as it says them: the page shows each beside the field it names.
        return Json(422, {"error": str(problem), "problems": problem.problems})
    if isinstance(problem, KeyError):
        return error(404, "no such book")
    if isinstance(problem, Conflict):
        return error(409, str(problem))
    if isinstance(problem, Invalid):
        return error(400, str(problem))
    if isinstance(problem, Unsupported):
        # With the document's version and the major version the app reads, so that the
        # page can say it in its own language.
        return Json(422, {"error": str(problem), "spec": problem.spec, "supported": SPEC_MAJOR})
    if isinstance(problem, Unusable):
        # A document the app must not open or write: the reason as a word.
        return Json(422, {"error": str(problem), "unusable": problem.reason})
    if isinstance(problem, ValueError):
        return error(500, "the book file is not valid JSON")
    return error(500, "the book file is not a valid document")


REFUSED = (DetailsInvalid, KeyError, Conflict, Invalid, Unsupported, Unusable, ValueError, TypeError, AttributeError)


class Request:
    """A request's decoded path parts, its query and its JSON body."""

    def __init__(self, parts: list[str], read_body: Callable[[], object], query: dict[str, list[str]] | None = None):
        self.parts = parts
        self._read_body = read_body
        self._query = query or {}

    def param(self, name: str) -> str | None:
        """The query's value of `name` (its first, if it is given twice), or None."""
        values = self._query.get(name)
        return values[0] if values else None

    def body(self) -> dict:
        """The request's JSON object; raises ValueError if it is not one."""
        body = self._read_body()
        if not isinstance(body, dict):
            raise ValueError("not an object")
        return body


class Api:
    def __init__(self, session: Session, lock: threading.Lock, repositories=None, sync=None, messages=None, update=None,
                 local=None):
        self.session = session
        self.repositories = repositories  # answers /api/repositories...: owns(parts), answer(method, request)
        self.sync = sync  # answers a book's /sync, /pull and /push routes, as `repositories` does
        self.messages = messages  # answers /api/messages..., as `repositories` does
        self.update = update  # answers /api/update..., as `repositories` does
        self.local = local  # answers /api/local..., as `repositories` does
        self.lock = lock  # one change at a time, also across a folder switch

    def get(self, request: Request) -> Response:
        parts = request.parts
        if self._is_repositories(request):
            return self.repositories.answer("GET", request)
        if self._is_sync(request):
            return self.sync.answer("GET", request)
        if self._is_messages(request):
            return self.messages.answer("GET", request)
        if self._is_update(request):
            return self.update.answer("GET", request)
        if self._is_local(request):
            return self.local.answer("GET", request)
        if parts == ["api", "state"]:
            return Json(200, self.session.state())
        library = self.session.library  # read once: a folder switch cannot split a request in two
        if library is None and self._needs_library(parts):
            return error(409, NO_FOLDER)
        if parts == ["api", "books"]:
            return Json(200, library.list_books())
        if len(parts) == 3 and parts[:2] == ["api", "books"]:
            return self._refusing(lambda: self._book(library, parts[2]))
        if len(parts) == 4 and parts[:2] == ["api", "books"] and parts[3] == "details":
            return self._refusing(lambda: Json(200, library.details(parts[2])))
        if len(parts) == 3 and parts[0] == "scans":
            scan = library.scan_path(parts[1], parts[2])
            if scan is not None:
                return File(scan.read_bytes(), IMAGE_TYPES[scan.suffix.lower()], "max-age=3600")
        return error(404, NOT_FOUND)

    def post(self, request: Request) -> Response:
        if self._is_repositories(request):
            return self.repositories.answer("POST", request)
        if self._is_sync(request):
            return self.sync.answer("POST", request)
        if self._is_messages(request):
            return self.messages.answer("POST", request)
        if self._is_update(request):
            return self.update.answer("POST", request)
        if self._is_local(request):
            return self.local.answer("POST", request)
        if request.parts == ["api", "close"]:
            with self.lock:
                self.session.close()
            return Json(200, self.session.state())
        if request.parts != ["api", "open"]:
            return error(404, NOT_FOUND)
        try:
            path = request.body()["path"]
            if not isinstance(path, str) or not path:
                raise TypeError
        except (ValueError, KeyError, TypeError):
            return error(400, MALFORMED)
        try:
            with self.lock:
                self.session.open(path)
        except Invalid as problem:
            return error(400, str(problem))
        return Json(200, self.session.state())

    def delete(self, request: Request) -> Response:
        if self._is_repositories(request):
            return self.repositories.answer("DELETE", request)
        if self._is_sync(request):
            return self.sync.answer("DELETE", request)
        if request.parts != ["api", "recent"]:
            return error(404, NOT_FOUND)
        try:
            path = request.body()["path"]
            if not isinstance(path, str):
                raise TypeError
        except (ValueError, KeyError, TypeError):
            return error(400, MALFORMED)
        with self.lock:
            self.session.settings.remove_recent(path)
        return Json(200, self.session.state())

    def put(self, request: Request) -> Response:
        parts = request.parts
        if parts == ["api", "settings"]:
            return self._put_settings(request)
        if parts == ["api", "position"]:
            return self._put_position(request)
        library = self.session.library
        if library is None and self._needs_library(parts):
            return error(409, NO_FOLDER)
        if len(parts) == 4 and parts[:2] == ["api", "books"] and parts[3] == "done":
            return self._put_done(library, parts[2], request)
        if len(parts) == 4 and parts[:2] == ["api", "books"] and parts[3] == "status":
            return self._put_status(library, parts[2], request)
        if len(parts) == 4 and parts[:2] == ["api", "books"] and parts[3] == "details":
            return self._put_details(library, parts[2], request)
        if len(parts) != 3 or parts[:2] != ["api", "books"]:
            return error(404, NOT_FOUND)
        return self._put_value(library, parts[2], request)

    def _is_repositories(self, request: Request) -> bool:
        return self.repositories is not None and self.repositories.owns(request.parts)

    def _is_sync(self, request: Request) -> bool:
        return self.sync is not None and self.sync.owns(request.parts)

    def _is_messages(self, request: Request) -> bool:
        return self.messages is not None and self.messages.owns(request.parts)

    def _is_update(self, request: Request) -> bool:
        return self.update is not None and self.update.owns(request.parts)

    def _is_local(self, request: Request) -> bool:
        return self.local is not None and self.local.owns(request.parts)

    @staticmethod
    def _needs_library(parts: list[str]) -> bool:
        return parts[:2] == ["api", "books"] or parts[:1] == ["scans"]

    @staticmethod
    def _refusing(answer: Callable[[], Response]) -> Response:
        try:
            return answer()
        except REFUSED as problem:
            return refusal(problem)

    def _book(self, library: Library, book_id: str) -> Json:
        book, version = library.load(book_id)
        return Json(200, {"book": book, "version": version, "done": library.load_done(book_id)})

    def _put_settings(self, request: Request) -> Json:
        try:
            body = request.body()
            with self.lock:
                self.session.settings.update(body.get("theme"), body.get("language"), body.get("split"),
                                             body.get("identity"))
        except ValueError:
            return error(400, MALFORMED)
        return Json(200, self.session.state())

    def _put_position(self, request: Request) -> Json:
        if self.session.library is None:
            return error(409, NO_FOLDER)
        try:
            body = request.body()
            with self.lock:
                self.session.set_position(body["book"], body["record"])
        except (ValueError, KeyError, TypeError):
            return error(400, MALFORMED)
        except Invalid as problem:
            return error(400, str(problem))
        return Json(200, {})

    def _put_value(self, library: Library, book_id: str, request: Request) -> Json:
        try:
            body = request.body()
            version, record = body["version"], body["record"]
            key, value = body["key"], body["value"]
            if not isinstance(version, str) or not isinstance(key, str):
                raise TypeError
        except (ValueError, KeyError, TypeError):
            return error(400, MALFORMED)
        return self._changing(lambda: {"version": library.save_value(book_id, version, record, key, value)})

    def _put_status(self, library: Library, book_id: str, request: Request) -> Json:
        try:
            body = request.body()
            version, part, status = body["version"], body["part"], body["status"]
            if not isinstance(version, str) or not isinstance(status, str):
                raise TypeError
        except (ValueError, KeyError, TypeError):
            return error(400, MALFORMED)
        return self._changing(lambda: {"version": library.set_status(book_id, version, part, status)})

    def _put_details(self, library: Library, book_id: str, request: Request) -> Json:
        try:
            body = request.body()
            version, header, parts = body["version"], body["header"], body["parts"]
            if not isinstance(version, str) or not isinstance(header, dict) or not isinstance(parts, dict) \
                    or not all(isinstance(part, dict) for part in parts.values()):
                raise TypeError
        except (ValueError, KeyError, TypeError):
            return error(400, MALFORMED)
        return self._changing(lambda: {"version": library.set_details(book_id, version, header, parts)})

    def _put_done(self, library: Library, book_id: str, request: Request) -> Json:
        try:
            body = request.body()
            record, done = body["record"], body["done"]
        except (ValueError, KeyError, TypeError):
            return error(400, MALFORMED)
        return self._changing(lambda: {"done": library.set_done(book_id, record, done)})

    def _changing(self, change: Callable[[], dict]) -> Json:
        """Make one change to a book, under the lock."""
        def locked():
            with self.lock:
                return Json(200, change())
        return self._refusing(locked)
