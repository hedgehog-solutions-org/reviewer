"""The local server behind the page. Listens on this machine only."""
import threading
from http.server import ThreadingHTTPServer
from pathlib import Path

from reviewer.application.session import Session
from reviewer.interfaces.http.api import Api
from reviewer.interfaces.http.handler import Handler
from reviewer.interfaces.http.static import WEB, StaticFiles


def make_server(session: Session, port: int, web_root: Path = WEB) -> ThreadingHTTPServer:
    """A server for `session` on 127.0.0.1:`port` (0: any free port), not yet serving.
    Its handler class holds the lock every change is made under."""
    lock = threading.Lock()
    handler = type("ReviewHandler", (Handler,), {
        "api": Api(session, lock), "static": StaticFiles(web_root), "lock": lock})
    server = ThreadingHTTPServer(("127.0.0.1", port), handler)
    server.daemon_threads = True
    return server
