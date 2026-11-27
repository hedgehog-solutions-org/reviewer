"""Reviewer, the desktop app: the review page in its own window.

Starts the local server on a free port and shows its page in a native window. Needs
pywebview; everything else is the standard library.
"""
import os
import threading
from pathlib import Path

import webview

from reviewer.composition import build_session, load_settings
from reviewer.interfaces.desktop.bridge import HOME_SIZE, Bridge
from reviewer.interfaces.http.server import make_server

TITLE = "Reviewer"
MIN_SIZE = (760, 480)


def create(settings_path: Path | None = None):
    """The server (already serving) and the window (not yet shown)."""
    session = build_session(load_settings(settings_path), desktop=True)
    server = make_server(session, 0)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    bridge = Bridge()
    window = webview.create_window(
        TITLE, f"http://127.0.0.1:{server.server_address[1]}/", js_api=bridge,
        width=HOME_SIZE[0], height=HOME_SIZE[1], min_size=MIN_SIZE, text_select=True)
    bridge._attach(window)
    return server, window


def main():
    server, _ = create()
    webview.start()
    server.shutdown()
    server.RequestHandlerClass.lock.acquire()  # let a write that is under way finish
    # Every edit was written before the window agreed to close. A call from the page that
    # was still in flight then would wait for the closed window for ever: do not wait.
    os._exit(0)
