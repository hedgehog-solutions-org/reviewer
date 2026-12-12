"""The page's requests about updating the app (application/updating.py says the state):

    GET    /api/update                 the state; never asks GitHub
    POST   /api/update/check           the state, once the latest release has been asked for (the
                                       first time in a run only: later, the state as it is)
    POST   /api/update/skip {version}  the state, that version offered no more
    POST   /api/update/download        the state: the download started, in the background (the page
                                       asks GET /api/update for its progress); 409 when there is
                                       nothing to download or one is under way
    POST   /api/update/cancel          the state, the download under way stopped

Restarting into the new app is the window's (interfaces/desktop/bridge.py): only it can close.
"""
import threading

from reviewer.application.updating import Updating
from reviewer.interfaces.http.api import MALFORMED, NOT_FOUND, Json, Request, Response, error

NOTHING_TO_DOWNLOAD = "there is no update to download"


class UpdateApi:
    def __init__(self, updating: Updating):
        self._updating = updating

    @staticmethod
    def owns(parts: list[str]) -> bool:
        return parts[:2] == ["api", "update"]

    def answer(self, method: str, request: Request) -> Response:
        updating = self._updating
        route = (method, "/".join(request.parts[2:]))
        if route == ("GET", ""):
            return Json(200, updating.state())
        if route == ("POST", "check"):
            return Json(200, updating.check())
        if route == ("POST", "skip"):
            try:
                version = request.body()["version"]
                if not isinstance(version, str):
                    raise TypeError
                return Json(200, updating.skip(version))
            except (ValueError, KeyError, TypeError):
                return error(400, MALFORMED)
        if route == ("POST", "download"):
            if not updating.begin():
                return error(409, NOTHING_TO_DOWNLOAD)
            threading.Thread(target=updating.download, daemon=True).start()
            return Json(200, updating.state())
        if route == ("POST", "cancel"):
            return Json(200, updating.cancel())
        return error(404, NOT_FOUND)
