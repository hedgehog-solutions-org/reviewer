"""Writing a file in one step, so that a reader never sees half of it."""
import os
from pathlib import Path


def replace_text(path: Path, text: str, tmp: Path) -> None:
    """Write `text` to `tmp`, then put it in the place of `path`. `tmp` must be on the
    same volume as `path`; it is gone afterwards, also when the write failed."""
    try:
        tmp.write_text(text, encoding="utf-8")
        os.replace(tmp, path)
    finally:
        tmp.unlink(missing_ok=True)
