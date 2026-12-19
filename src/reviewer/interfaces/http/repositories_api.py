"""The page's requests about repositories: the list, signing in and out, searching one and
downloading a book of it.

    GET    /api/repositories                  the list, each with who is signed in
    POST   /api/repositories {address}        add one
    POST   /api/repositories/refresh          the list, after every repository that answers was asked
                                              what it calls itself now
    DELETE /api/repositories {address}        remove an added one
    POST   /api/repositories/code {repository, email}
    POST   /api/repositories/session {repository, email, code, name?, rules?}
    DELETE /api/repositories/session {repository}   {sessionEnded}: false when the repository
                                                    could not be reached or refused (the session
                                                    is forgotten here either way)
    GET    /api/repositories/books?repository=&q=&cursor=&match=&place=&yearFrom=&yearTo=&archive=&reference=
                                                    {books, next}, as the repository says; every parameter
                                                    but `repository` may be left out (`match` 100, 90, 75,
                                                    50 or 30; the years whole numbers from 1 to 9999)
    GET    /api/repositories/records?repository=&q=&cursor=&match=&type=&yearFrom=&yearTo=&place=&archive=&reference=
                                                    {hits, next}: records whose values fit every word of q
                                                    (trimmed, at most 100 characters, a word of two letters
                                                    or more, at most 8) at `match`; `type` is one or more of
                                                    birth, marriage, death and other, with commas between
    GET    /api/repositories/places?repository=&q=   {places: [{place, books}]}: the places that hold q
    GET    /api/repositories/archives?repository=    {archives: [{name, books}]}
    POST   /api/repositories/download {repository, book, folder, record?}   the app state, that folder
                                                    open (at `record`, its `position`, when the book has it)
    GET    /api/repositories/held?repository=&books=id,id   {held}: those of the books already in one of the
                                                    recent folders (nothing is asked of the repository)
    POST   /api/repositories/open {repository, book, record?}   the app state, the recent folder that holds
                                                    the book open (at `record`, as a download is)

The e-mail addresses and codes of a sign-in come in bodies only, are passed on and kept
nowhere, and are not in any answer (the address the person typed into the settings is another
matter: preferences.py). A repository's own message is passed as it comes; the app's own are fixed
English (see api.py).
"""
from reviewer.application.accounts import NOT_A_REPOSITORY, Accounts, SessionNotRemoved, SignInNeeded
from reviewer.application.downloads import Downloads
from reviewer.application.refusals import Refused
from reviewer.application.repository import RepositoryError
from reviewer.application.search_filters import search_filters
from reviewer.domain.errors import Invalid
from reviewer.interfaces.http.api import MALFORMED, NOT_FOUND, Json, Request, Response, error

UNREACHABLE = "the repository cannot be reached"
FIRST_SIGN_IN = {"name_required": "name"}
LOCAL_FAILURES = ("unreachable", "not_a_repository", "too_large")


class RepositoriesApi:
    def __init__(self, accounts: Accounts, downloads: Downloads | None = None):
        self._accounts = accounts
        self._downloads = downloads

    @staticmethod
    def owns(parts: list[str]) -> bool:
        return parts[:2] == ["api", "repositories"]

    def answer(self, method: str, request: Request) -> Response:
        sub = request.parts[2:]
        try:
            # The body is read from the connection once.
            if method == "GET" and not sub:
                return Json(200, {"repositories": self._accounts.list()})
            if sub == ["books"] and method == "GET" and self._downloads is not None:
                return Json(200, self._search(request))
            if sub == ["records"] and method == "GET" and self._downloads is not None:
                return Json(200, self._search_records(request))
            if sub == ["places"] and method == "GET" and self._downloads is not None:
                return Json(200, self._downloads.places(self._repository(request), request.param("q") or ""))
            if sub == ["archives"] and method == "GET" and self._downloads is not None:
                return Json(200, self._downloads.archives(self._repository(request)))
            if sub == ["held"] and method == "GET" and self._downloads is not None:
                repository, books = request.param("repository"), request.param("books")
                if not repository or books is None:
                    raise KeyError("repository")
                return Json(200, {"held": self._downloads.held(repository, books.split(","))})
            if sub == ["refresh"] and method == "POST":
                return Json(200, {"repositories": self._accounts.refresh_names()})
            body = request.body() if method != "GET" else {}
            if sub == [] and method in ("POST", "DELETE"):
                address = self._text(body, "address")
                if method == "POST":
                    return Json(200, {"repositories": self._accounts.add(address)})
                return Json(200, {"repositories": self._accounts.remove(address)})
            if sub == ["code"] and method == "POST":
                self._accounts.request_code(self._text(body, "repository"), self._text(body, "email"))
                return Json(200, {})
            if sub == ["session"] and method == "POST":
                return Json(200, {"account": self._sign_in(body)})
            if sub == ["session"] and method == "DELETE":
                ended = self._accounts.sign_out(self._text(body, "repository"))
                return Json(200, {"sessionEnded": ended})
            if sub == ["download"] and method == "POST" and self._downloads is not None:
                folder = self._text(body, "folder")
                if not folder:
                    raise ValueError("no folder")
                record = body.get("record")
                if record is not None and not isinstance(record, str):
                    raise TypeError
                self._downloads.download(self._text(body, "repository"), self._text(body, "book"), folder, record)
                return Json(200, self._downloads.state())
            if sub == ["open"] and method == "POST" and self._downloads is not None:
                record = body.get("record")
                if record is not None and not isinstance(record, str):
                    raise TypeError
                self._downloads.open_held(self._text(body, "repository"), self._text(body, "book"), record)
                return Json(200, self._downloads.state())
        except (ValueError, KeyError, TypeError):
            return error(400, MALFORMED)
        except Invalid as problem:
            return error(400, str(problem))
        except Refused as problem:
            return Json(409, {"error": problem.message, **problem.extra})
        except SessionNotRemoved as problem:
            # A fixed sentence the page can translate, the path apart.
            return Json(500, {"error": SessionNotRemoved.MESSAGE, "details": {"path": str(problem.path)}})
        except FAILURES as problem:
            return failure(problem)
        return error(404, NOT_FOUND)

    @staticmethod
    def _text(body: dict, key: str) -> str:
        value = body[key]
        if not isinstance(value, str):
            raise TypeError
        return value

    @staticmethod
    def _repository(request: Request) -> str:
        repository = request.param("repository")
        if not repository:
            raise KeyError("repository")
        return repository

    def _search(self, request: Request) -> dict:
        repository, text, cursor = self._repository(request), request.param("q") or "", request.param("cursor")
        filters = search_filters(request.param("match"), None, request.param("yearFrom"), request.param("yearTo"),
                                 request.param("place"), request.param("archive"), request.param("reference"))
        return self._downloads.search(repository, text, cursor or None, filters)

    def _search_records(self, request: Request) -> dict:
        repository, text, cursor = self._repository(request), request.param("q") or "", request.param("cursor")
        filters = search_filters(request.param("match"), request.param("type"), request.param("yearFrom"),
                                 request.param("yearTo"), request.param("place"), request.param("archive"),
                                 request.param("reference"))
        return self._downloads.search_records(repository, text, cursor or None, filters)

    def _sign_in(self, body: dict) -> dict:
        name, rules = body.get("name"), body.get("rules")
        if (name is not None and not isinstance(name, str)) or (rules is not None and not isinstance(rules, bool)):
            raise TypeError
        return self._accounts.sign_in(self._text(body, "repository"), self._text(body, "email"),
                                      self._text(body, "code"), name, rules)


FAILURES = (SignInNeeded, RepositoryError)


def failure(problem: SignInNeeded | RepositoryError) -> Json:
    """What the page is told of a request that needs a session it lacks, or of a repository
    that refused or could not be asked: every route that asks a repository answers so."""
    if isinstance(problem, SignInNeeded):
        # With a code, so that the page can tell it from a repository's own 409.
        return Json(409, {"error": str(problem), "code": "sign_in_needed", "repository": problem.address})
    return _refusal(problem)


def _refusal(problem: RepositoryError) -> Json:
    """What the page is told of a repository that refused, or could not be asked. A refusal
    of the repository's own always has its `code`, and the rest of its error as `details`."""
    if problem.code in FIRST_SIGN_IN:
        return Json(422, {"error": problem.message, "code": problem.code, "need": FIRST_SIGN_IN[problem.code]})
    if problem.code == "not_a_repository":
        return Json(502, {"error": NOT_A_REPOSITORY})
    if problem.code == "bad_answer":  # the app's own (application/syncing.py): fixed English
        return Json(502, {"error": problem.message, "code": problem.code})
    if problem.code in LOCAL_FAILURES or problem.status is None:
        return Json(502, {"error": UNREACHABLE})
    answer = {"error": problem.message, "code": problem.code}
    if problem.extra:
        answer["details"] = problem.extra
    return Json(problem.status, answer)
