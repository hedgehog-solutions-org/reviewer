"""The page's requests about the books on this computer that belong to no repository: searching
them as a repository's are searched, and opening one that was found.

    GET  /api/local/books?q=&match=&place=&yearFrom=&yearTo=&archive=&reference=
                                   {books}: the books beneath the recent folders that q finds as a repository's
                                   book search does (all of them when it is empty) and the filters let through,
                                   each {folder, name, title, place, description, records, yearFrom?, yearTo?,
                                   archive?}; every parameter may be left out
    GET  /api/local/records?q=&match=&type=&yearFrom=&yearTo=&place=&archive=&reference=
                                   {hits, capped}: their records whose values fit every word of q at `match`,
                                   checked as a repository's record search checks it, and the filters let
                                   through (`type` is a list with commas); each {folder, name, book, part,
                                   record, values}, at most 200 (`capped`: there were more)
    GET  /api/local/places?q=      {places: [{place, books}]}: the places of those books that hold q, the most
                                   books first, at most 20
    GET  /api/local/archives       {archives: [{name, books}]}: the archives of those books, at most 200
    POST /api/local/open {folder, name, record?}   the app state, the recent folder `folder` open at its
                                   book `name` (at `record` when the book has it)
"""
from reviewer.application.local_search import LocalSearch
from reviewer.application.search_filters import search_filters
from reviewer.domain.errors import Invalid
from reviewer.interfaces.http.api import MALFORMED, NOT_FOUND, Json, Request, Response, error


class LocalApi:
    def __init__(self, local: LocalSearch):
        self._local = local

    @staticmethod
    def owns(parts: list[str]) -> bool:
        return parts[:2] == ["api", "local"]

    def answer(self, method: str, request: Request) -> Response:
        sub = request.parts[2:]
        try:
            if method == "GET" and sub == ["books"]:
                filters = search_filters(request.param("match"), None, request.param("yearFrom"), request.param("yearTo"),
                                         request.param("place"), request.param("archive"), request.param("reference"))
                return Json(200, self._local.books(request.param("q") or "", filters))
            if method == "GET" and sub == ["records"]:
                filters = search_filters(request.param("match"), request.param("type"), request.param("yearFrom"),
                                         request.param("yearTo"), request.param("place"), request.param("archive"),
                                         request.param("reference"))
                return Json(200, self._local.records(request.param("q") or "", filters))
            if method == "GET" and sub == ["places"]:
                return Json(200, self._local.places(request.param("q") or ""))
            if method == "GET" and sub == ["archives"]:
                return Json(200, self._local.archives())
            if method == "POST" and sub == ["open"]:
                body = request.body()
                folder, name, record = body["folder"], body["name"], body.get("record")
                if not isinstance(folder, str) or not isinstance(name, str) \
                        or not (record is None or isinstance(record, str)):
                    raise TypeError
                return Json(200, self._local.open(folder, name, record))
        except (ValueError, KeyError, TypeError):
            return error(400, MALFORMED)
        except Invalid as problem:
            return error(400, str(problem))
        return error(404, NOT_FOUND)
