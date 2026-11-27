"""Reviewer in a browser, for development; the app itself is started by app.py.

    python3 server.py [folder] [--port 8765] [--no-open]

`folder` is a folder of scans with a transcript (t.json) in it, or a folder that holds
such folders anywhere beneath it; without it the page starts on its home screen. Serves
the page, the scans and the transcripts, and writes edits back to t.json and the Done
ticks to .done.json. Listens on localhost only.
"""
import argparse
import webbrowser
from pathlib import Path

from reviewer.composition import build_session, load_settings
from reviewer.domain.errors import Invalid
from reviewer.interfaces.http.server import make_server


def main(argv=None):
    parser = argparse.ArgumentParser(description="Reviewer in a browser, for development.")
    parser.add_argument("folder", nargs="?", type=Path,
                        help="a folder of scans with t.json in it, or a folder of such folders")
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--no-open", action="store_true", help="do not open the browser")
    args = parser.parse_args(argv)

    session = build_session(load_settings())
    if args.folder is not None:
        try:
            session.open(str(args.folder))
        except Invalid as error:
            parser.error(f"{args.folder}: {error}")
        print(f"{len(session.library.folders)} book(s) under {session.library.root}")
    server = make_server(session, args.port)
    url = f"http://localhost:{args.port}"
    print(f"Reviewer: {url}  (Ctrl+C to stop)", flush=True)
    if not args.no_open:
        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print()
