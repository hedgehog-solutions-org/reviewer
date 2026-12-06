"""HTTP for the page: local requests only, the page and its assets, and the API."""
import json
import threading
from http.server import BaseHTTPRequestHandler
from urllib.parse import parse_qs, unquote, urlsplit

from reviewer.interfaces.http.api import Api, File, Json, Request, Response, error
from reviewer.interfaces.http.static import NOT_BUILT, PAGE_TYPE, StaticFiles

LOCAL_HOSTS = {"127.0.0.1", "localhost"}


class Handler(BaseHTTPRequestHandler):
    # Set on the subclass make_server builds.
    api: Api
    static: StaticFiles
    lock: threading.Lock

    def log_message(self, *args):
        pass

    def do_GET(self):
        self._answer(self._get)

    def do_PUT(self):
        self._answer(self.api.put)

    def do_POST(self):
        self._answer(self.api.post)

    def do_DELETE(self):
        self._answer(self.api.delete)

    def _answer(self, respond):
        """Run a request from this machine; a folder that cannot be read or written gets
        an answer the page can show, in place of a dropped connection."""
        parts = self._route()
        if parts is None:
            return self._send(error(403, "local use only"))
        try:
            query = parse_qs(urlsplit(self.path).query, keep_blank_values=True)
            response = respond(Request(parts, self._read_body, query))
        except PermissionError:
            response = error(500, "the file could not be written or read: no permission for this folder")
        except OSError as problem:
            response = error(500, f"the file could not be written or read: {problem.strerror or problem}")
        self._send(response)

    def _route(self) -> list[str] | None:
        """Path split into decoded parts, or None for a request from another site. A request a
        page sends names its origin; only the page this server serves (the same scheme, a
        local host and this server's port) is let in, not a page of another server on this
        computer. One without an Origin is no page's cross-site request."""
        host = (self.headers.get("Host") or "").rsplit(":", 1)[0]
        if host not in LOCAL_HOSTS:
            return None
        origin = self.headers.get("Origin")
        if origin is not None and not self._own_origin(origin):
            return None
        return [unquote(part) for part in urlsplit(self.path).path.split("/")[1:]]

    def _own_origin(self, origin: str) -> bool:
        try:
            parts = urlsplit(origin)
            port = parts.port
        except ValueError:
            return False
        return parts.scheme == "http" and parts.hostname in LOCAL_HOSTS and port == self.server.server_address[1] \
            and not parts.path and not parts.query and not parts.fragment and not parts.username

    def _read_body(self) -> object:
        """The request's JSON; raises ValueError if it is not JSON."""
        length = int(self.headers.get("Content-Length") or 0)
        return json.loads(self.rfile.read(length).decode("utf-8")) if length else {}

    def _get(self, request: Request) -> Response:
        if urlsplit(self.path).path == "/":
            page = self.static.page(self.api.session.settings.theme)
            if page is None:
                return File(NOT_BUILT.encode(), "text/plain; charset=utf-8", "no-store", 500)
            return File(page, PAGE_TYPE, "no-store")
        if request.parts[:1] == ["assets"]:
            asset = self.static.asset(request.parts[1:])
            return File(*asset) if asset else error(404, "not found")
        return self.api.get(request)

    def _send(self, response: Response) -> None:
        if isinstance(response, Json):
            body = json.dumps(response.payload, ensure_ascii=False).encode("utf-8")
            status, ctype, cache = response.status, "application/json; charset=utf-8", "no-store"
        else:
            body, status, ctype, cache = response.body, response.status, response.ctype, response.cache
        try:
            self.send_response(status)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", cache)
            self.end_headers()
            self.wfile.write(body)
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            # The page asked for a scan and moved on before it arrived. Nothing is lost.
            self.close_connection = True
