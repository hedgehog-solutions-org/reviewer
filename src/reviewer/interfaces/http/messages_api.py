"""The page's requests about the messages of repositories to everyone who uses them (protocol 1.1).

    GET  /api/messages               {messages}: those of every repository the app knows that speaks 1.1
                                     and answers, newest first, each {repository: {address, name}, id, at,
                                     by, title, text, important, seen}; the repositories are asked, and one
                                     that cannot be is passed over
    POST /api/messages/seen {seen}   {}: `seen` is {repository address: [message id, ...]}, remembered on
                                     this computer as seen

A message's text is plain text, passed as the repository gave it; the page never draws it as HTML.
"""
from reviewer.application.repository_messages import RepositoryMessages
from reviewer.domain.errors import Invalid
from reviewer.interfaces.http.api import MALFORMED, NOT_FOUND, Json, Request, Response, error


class MessagesApi:
    def __init__(self, messages: RepositoryMessages):
        self._messages = messages

    @staticmethod
    def owns(parts: list[str]) -> bool:
        return parts[:2] == ["api", "messages"]

    def answer(self, method: str, request: Request) -> Response:
        sub = request.parts[2:]
        try:
            if method == "GET" and not sub:
                return Json(200, self._messages.read())
            if method == "POST" and sub == ["seen"]:
                seen = request.body()["seen"]
                if not isinstance(seen, dict) or not all(
                        isinstance(ids, list) and all(isinstance(one, str) for one in ids) for ids in seen.values()):
                    raise TypeError
                self._messages.mark_seen(seen)
                return Json(200, {})
        except (ValueError, KeyError, TypeError):
            return error(400, MALFORMED)
        except Invalid as problem:
            return error(400, str(problem))
        return error(404, NOT_FOUND)
