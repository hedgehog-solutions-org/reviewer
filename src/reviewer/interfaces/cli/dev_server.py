"""Reviewer in a browser, for development; the app itself is started by app.py.

    python3 server.py [folder] [--port 8765] [--no-open] [--settings FILE] [--no-update-check]

`folder` is a folder of scans with a transcript (t.json) in it, or a folder that holds
such folders anywhere beneath it; without it the page starts on its home screen. Serves
the page, the scans and the transcripts, and writes edits back to t.json and the Done
ticks to .done.json. Listens on localhost only.

The page is the Vite build in build/web (`npm run build`). `--settings FILE` keeps the
preferences (and the repositories' tokens, beside them) in FILE instead of the user's own; the
end-to-end tests run the server with it. The page asks GitHub once for a newer release of the
app, and offers its page (from source, nothing is installed); `--no-update-check` tells it of
none and asks nothing, for the Playwright tests, which must reach nothing outside.
"""
import argparse
import sys
import webbrowser
from pathlib import Path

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
from reviewer.domain.errors import Invalid
from reviewer.interfaces.http.server import make_server
from reviewer.interfaces.http.static import NOT_BUILT, WEB


def build_server(argv=None):
    """The server the command line `argv` asks for, not yet serving, and whether to open the
    browser on it."""
    parser = argparse.ArgumentParser(description="Reviewer in a browser, for development.")
    parser.add_argument("folder", nargs="?", type=Path,
                        help="a folder of scans with t.json in it, or a folder of such folders")
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--no-open", action="store_true", help="do not open the browser")
    parser.add_argument("--settings", type=Path, help="keep the preferences in this file, not the user's own")
    parser.add_argument("--no-update-check", action="store_true", help="do not ask GitHub for a newer release")
    args = parser.parse_args(argv)

    settings = load_settings(args.settings)
    accounts = build_accounts(settings, args.settings)
    updating = None if args.no_update_check else build_updating(settings, args.settings)
    session = build_session(settings, accounts=accounts, updates=updating is not None)
    if args.folder is not None:
        try:
            session.open(str(args.folder))
        except Invalid as error:
            parser.error(f"{args.folder}: {error}")
        print(f"{len(session.library.folders)} book(s) under {session.library.root}")
    syncing = build_syncing(session, accounts)
    server = make_server(session, args.port, accounts=accounts, syncing=syncing,
                         downloads=build_downloads(session, accounts, syncing.lock),
                         messages=build_messages(accounts, settings), updating=updating,
                         local=build_local_search(session, syncing.lock, accounts=accounts))
    return server, not args.no_open


def main(argv=None):
    if not (WEB / "index.html").is_file():
        print(f"Reviewer: {NOT_BUILT}", file=sys.stderr)
        raise SystemExit(2)
    server, open_browser = build_server(argv)
    url = f"http://localhost:{server.server_address[1]}"
    print(f"Reviewer: {url}  (Ctrl+C to stop)", flush=True)
    if open_browser:
        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print()
