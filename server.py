#!/usr/bin/env python3
"""Reviewer in a browser, for development: python3 server.py [folder] [--port 8765] [--no-open]
[--settings FILE].
See src/reviewer/interfaces/cli/dev_server.py."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent / "src"))

from reviewer.interfaces.cli.dev_server import main  # noqa: E402

if __name__ == "__main__":
    main()
