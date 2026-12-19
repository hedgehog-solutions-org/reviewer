"""Reviewer, the desktop app: the review page in its own window.

Starts the local server on a free port and shows its page in a native window. Needs
pywebview; everything else is the standard library.
"""
import os
import threading
import time
import traceback
from pathlib import Path

import webview

from reviewer.composition import (
    build_accounts,
    build_downloads,
    build_local_search,
    build_messages,
    build_session,
    build_syncing,
    build_updating,
    load_settings,
)
from reviewer.interfaces.desktop.bridge import HOME_SIZE, Bridge
from reviewer.interfaces.http.server import make_server

TITLE = "Reviewer"
MIN_SIZE = (760, 480)
# Set by the test of a built app (packaging/build.sh) to the path of its log: see smoke_test.
SMOKE_TEST = "REVIEWER_SMOKE_TEST"
SMOKE_TIMEOUT = 60.0


def create(settings_path: Path | None = None, updates: bool = True):
    """The server (already serving), the window (not yet shown) and the app's updating (None
    without `updates`: then nothing asks GitHub)."""
    settings = load_settings(settings_path)
    accounts = build_accounts(settings, settings_path)
    updating = build_updating(settings, settings_path) if updates else None
    session = build_session(settings, desktop=True, accounts=accounts, updates=updating is not None)
    syncing = build_syncing(session, accounts)
    server = make_server(session, 0, accounts=accounts, syncing=syncing,
                         downloads=build_downloads(session, accounts, syncing.lock),
                         messages=build_messages(accounts, settings), updating=updating,
                         local=build_local_search(session, syncing.lock, accounts=accounts))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    bridge = Bridge(updating)
    window = webview.create_window(
        TITLE, f"http://127.0.0.1:{server.server_address[1]}/", js_api=bridge,
        width=HOME_SIZE[0], height=HOME_SIZE[1], min_size=MIN_SIZE, text_select=True)
    bridge._attach(window)
    return server, window, updating


def smoke_test(log: str):
    """What a built app is tested with: it ends with 0 once the page has drawn itself in the
    window, which takes the server, the page carried in the build and the system's web view,
    and with 1 if that has not happened in a minute or the app failed before. A built app
    has nowhere to print: what went wrong is written to the file `log`. It asks GitHub for
    nothing: a build is tested before its release exists."""
    last = ["the page has not drawn itself"]

    def end(code, said=""):
        try:
            Path(log).write_text(said, encoding="utf-8")
        except OSError:
            pass
        os._exit(code)

    def watch(window):
        while True:
            try:
                if window.evaluate_js("document.getElementById('app').childElementCount > 0"):
                    end(0)
            except Exception:  # the window is not ready yet: asked again until the minute is over
                last[0] = traceback.format_exc()
            time.sleep(0.2)

    timer = threading.Timer(SMOKE_TIMEOUT, lambda: end(1, f"Not in {SMOKE_TIMEOUT:.0f} seconds: {last[0]}"))
    timer.daemon = True
    timer.start()
    try:
        _, window, _ = create(updates=False)
        webview.start(watch, (window,))
    except BaseException:
        end(1, traceback.format_exc())
    end(1, "The window closed before the page drew itself")


def main():
    if os.environ.get(SMOKE_TEST):
        smoke_test(os.environ[SMOKE_TEST])
    server, _, updating = create()
    webview.start()
    server.shutdown()
    server.RequestHandlerClass.lock.acquire()  # let a write that is under way finish
    if updating is not None:
        updating.exiting()  # the new version, when the person asked for it, replaces this one once it has ended
    # Every edit was written before the window agreed to close. A call from the page that
    # was still in flight then would wait for the closed window for ever: do not wait.
    os._exit(0)
