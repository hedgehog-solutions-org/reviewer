"""The page's requests about one book's repository: what it has to push and to choose,
pulling, pushing, undoing and resolving; and, for a local book, publishing it.

    GET    /api/books/<id>/sync                     the SyncView; never asks the repository
    POST   /api/books/<id>/sync/check               the SyncView, with what is new there counted (writes nothing)
    POST   /api/books/<id>/pull                     the SyncView, with `pulled`
    POST   /api/books/<id>/push {only?, message?}   the SyncView, with `pushed`; an error after the push
           wrote the book (a pull first, a publication finished) also has `reread` and `pulledFirst`;
           `message` is what the push is, at most 500 characters, sent with every request of it
    POST   /api/books/<id>/sync/undo {record? | part? | description: true}
    POST   /api/books/<id>/sync/resolve {record, keep}
    POST   /api/books/<id>/sync/send-again {record | part | description: true}   an own rejected record, or a
           change held as a rejected suggestion (a record's, a part's status, the description), marked to be
           sent again unchanged
    POST   /api/books/<id>/sync/remove {record}     an own rejected record taken out of the document: a
           removal the next push sends
    POST   /api/books/<id>/sync/unlink              a book its repository removed kept as a local one: the view
    GET    /api/books/<id>/duplicates?repository=   {books}: the same archive file there
    POST   /api/books/<id>/publish {repository, force?}   the SyncView, with `published` {id, finished}
    POST   /api/books/<id>/publish/adopt {repository, book}   the same, linked to that book of it
    GET    /api/books/<id>/records/<record>/history   {entries}: the record's history, oldest first
    GET    /api/books/<id>/parts/<part>/history       {entries}: the history of the part's status
    GET    /api/books/<id>/description/history        {entries}: the history of the book's description
    GET    /api/books/<id>/log?before=<cursor>        {entries, next}: a page of the book's log, newest first;
           an entry has the history entry's keys and `item`, `record`, `part`, `title`
    GET    /api/books/<id>/commits?before=<cursor>    {commits, next}: a page of the book's commits, newest
           first, each {id, at, by, email?, message?, entries, counts}; a repository of protocol 1.0
           answers 404 with the code `not_found`
    GET    /api/books/<id>/commits/<commit>?cursor=<cursor>   {commit, entries, next}: a commit and a page of
           its entries, oldest first, each as the log's
    GET    /api/books/<id>/discussion                 {comments, people, count, unread, me}: every comment,
           oldest first, each {id, parent, author, at, text, mentions, via, removed}; who may be tagged; the
           account signed in or null
    GET    /api/books/<id>/discussion/summary         {count, unread}: unread is null when not signed in
    POST   /api/books/<id>/discussion {text, parent?, mentions?}   the comment written (signed in)
    POST   /api/books/<id>/discussion/read {comment}  {count, unread}, the comments read up to that one
    DELETE /api/books/<id>/discussion/<comment>       {}: the comment removed (its author, or a moderator)

Signed in, a history is asked with the token (an author sees the changes of their own rejected
record); each entry is the protocol's keys only, its `diff` lines {path, before?, after?}
without any address.

A repository's refusals are answered as repositories_api.py answers them; the app's own
messages are fixed English (see api.py).
"""
from collections.abc import Callable

from reviewer.application.publishing import NotNoted, NotValid
from reviewer.application.syncing import Refused, Syncing
from reviewer.interfaces.http.api import MALFORMED, NOT_FOUND, REFUSED, Json, Request, Response, error, refusal
from reviewer.interfaces.http.repositories_api import FAILURES, failure

ROUTES = {("GET", "sync"), ("POST", "sync/check"), ("POST", "pull"), ("POST", "push"), ("POST", "sync/undo"),
          ("POST", "sync/resolve"), ("POST", "sync/send-again"), ("POST", "sync/remove"),
          ("POST", "sync/unlink"), ("GET", "duplicates"),
          ("POST", "publish"), ("POST", "publish/adopt"), ("GET", "description/history"), ("GET", "log"),
          ("GET", "commits"), ("GET", "discussion"), ("GET", "discussion/summary"), ("POST", "discussion"), ("POST", "discussion/read")}
HISTORY = "history"  # GET records/<record>/history, parts/<part>/history: the id is in the middle of the route
HISTORY_ITEMS = ("records", "parts")
COMMIT = "commit"  # GET commits/<commit>: the id is the last part of the route
COMMENT = "comment"  # DELETE discussion/<comment>: the id is the last part of the route


class SyncApi:
    def __init__(self, syncing: Syncing):
        self._syncing = syncing

    @staticmethod
    def owns(parts: list[str]) -> bool:
        return len(parts) >= 4 and parts[:2] == ["api", "books"] \
            and ("/".join(parts[3:]) in {r for _, r in ROUTES} or SyncApi._history(parts) or SyncApi._comment(parts)
                                                  or SyncApi._commit(parts))

    def answer(self, method: str, request: Request) -> Response:
        book, route = request.parts[2], "/".join(request.parts[3:])
        if self._history(request.parts):
            if method != "GET":
                return error(404, NOT_FOUND)
            route = HISTORY
        elif method == "GET" and self._commit(request.parts):
            route = COMMIT
        elif method == "DELETE" and self._comment(request.parts):
            route = COMMENT
        elif (method, route) not in ROUTES:
            return error(404, NOT_FOUND)
        try:
            action = self._action(book, route, request, method)
        except (ValueError, KeyError, TypeError):
            return error(400, MALFORMED)
        try:
            return Json(200, action())
        except Refused as problem:
            return _written(problem, Json(409, {"error": problem.message, **problem.extra}))
        except NotValid as problem:
            return Json(422, {"error": problem.message, "problems": problem.problems})
        except NotNoted as problem:
            return Json(500, {"error": problem.message, "details": problem.details})
        except FAILURES as problem:
            return _written(problem, failure(problem))
        except REFUSED as problem:
            return _written(problem, refusal(problem))

    def _action(self, book: str, route: str, request: Request, method: str) -> Callable[[], dict]:
        """What the request asks for, its body read and checked first."""
        syncing = self._syncing
        if route == "sync":
            return lambda: syncing.view(book)
        if route == HISTORY:
            item = request.parts[4]
            if request.parts[3] == "records":
                return lambda: syncing.history(book, record=item)
            return lambda: syncing.history(book, part=item)
        if route == "log":
            before = request.param("before") or None
            return lambda: syncing.log(book, before)
        if route == "commits":
            before = request.param("before") or None
            return lambda: syncing.commits(book, before)
        if route == COMMIT:
            commit, cursor = request.parts[4], request.param("cursor") or None
            return lambda: syncing.commit(book, commit, cursor)
        if route == "description/history":
            return lambda: syncing.history(book, description=True)
        if route == COMMENT:
            comment = request.parts[4]
            return lambda: syncing.remove_comment(book, comment)
        if route == "discussion/summary":
            return lambda: syncing.discussion_summary(book)
        if route == "discussion" and method == "GET":
            return lambda: syncing.discussion(book)
        if route == "sync/unlink":
            return lambda: syncing.keep_local(book)
        if route == "sync/check":
            return lambda: syncing.check(book)
        if route == "pull":
            return lambda: syncing.pull(book)
        if route == "push":
            body = request.body()  # no body is {}: everything; else {"only": [text, ...]?, "message": text?}
            only, message = body.get("only"), body.get("message")
            if not set(body) <= {"only", "message"} or ("only" in body and (
                    not isinstance(only, list) or not all(isinstance(key, str) for key in only))) \
                    or ("message" in body and not isinstance(message, str)):
                raise TypeError
            return lambda: syncing.push(book, only, message)
        if route == "duplicates":
            repository = request.param("repository")
            if not repository:
                raise KeyError("repository")
            return lambda: syncing.duplicates(book, repository)
        body = request.body()
        if route == "discussion":
            text, parent, mentions = body["text"], self._name(body, "parent"), body.get("mentions", [])
            if not isinstance(text, str) or not isinstance(mentions, list):
                raise TypeError
            return lambda: syncing.comment(book, text, parent, mentions)
        if route == "discussion/read":
            comment = body["comment"]
            if not isinstance(comment, str):
                raise TypeError
            return lambda: syncing.mark_read(book, comment)
        if route == "publish":
            repository, force = body["repository"], body.get("force", False)
            if not isinstance(repository, str) or not isinstance(force, bool):
                raise TypeError
            return lambda: syncing.publish(book, repository, force)
        if route == "publish/adopt":
            repository, adopted = body["repository"], body["book"]
            if not isinstance(repository, str) or not isinstance(adopted, str):
                raise TypeError
            return lambda: syncing.adopt(book, repository, adopted)
        if route == "sync/undo":
            record, part = self._name(body, "record"), self._name(body, "part")
            description = body.get("description", False)
            if not isinstance(description, bool):
                raise TypeError
            return lambda: syncing.undo(book, record=record, part=part, description=description)
        if route == "sync/send-again":
            record, part = self._name(body, "record"), self._name(body, "part")
            description = body.get("description", False)
            if not isinstance(description, bool) or (record is None and part is None and not description):
                raise TypeError
            return lambda: syncing.send_again(book, record=record, part=part, description=description)
        if route == "sync/remove":
            record = body["record"]
            if not isinstance(record, str):
                raise TypeError
            return lambda: syncing.remove_rejected(book, record)
        record, keep = body["record"], body["keep"]
        if not isinstance(record, str) or not isinstance(keep, str):
            raise TypeError
        return lambda: syncing.resolve(book, record, keep)

    @staticmethod
    def _history(parts: list[str]) -> bool:
        return len(parts) == 6 and parts[:2] == ["api", "books"] and parts[3] in HISTORY_ITEMS and parts[5] == HISTORY

    @staticmethod
    def _commit(parts: list[str]) -> bool:
        return len(parts) == 5 and parts[:2] == ["api", "books"] and parts[3] == "commits"

    @staticmethod
    def _comment(parts: list[str]) -> bool:
        return len(parts) == 5 and parts[:2] == ["api", "books"] and parts[3] == "discussion" \
            and parts[4] not in ("summary", "read")

    @staticmethod
    def _name(body: dict, key: str) -> str | None:
        value = body.get(key)
        if value is not None and not isinstance(value, str):
            raise TypeError
        return value


def _written(problem: Exception, answer: Json) -> Json:
    """`answer` with what a push that failed once it had written the book says of it
    (`written`: reread, and pulledFirst when it pulled first), for the page to read the book
    again and say what that pull brought along with the error."""
    written = getattr(problem, "written", None)
    if isinstance(written, dict) and isinstance(answer.payload, dict):
        return Json(answer.status, answer.payload | written)
    return answer
