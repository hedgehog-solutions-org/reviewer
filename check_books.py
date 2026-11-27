#!/usr/bin/env python3
"""Check transcripts (t.json): python3 check_books.py [folder].
See src/reviewer/interfaces/cli/check_books.py."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent / "src"))

from reviewer.interfaces.cli.check_books import main  # noqa: E402

if __name__ == "__main__":
    sys.exit(main())
