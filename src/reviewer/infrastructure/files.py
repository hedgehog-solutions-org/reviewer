"""Writing a file in one step, so that a reader never sees half of it."""
import os
import stat
import tempfile
import threading
from pathlib import Path

_UMASK = threading.Lock()  # the umask can only be read by setting it: one reader at a time


def _new_file_mode() -> int:
    """The mode a file made in place would get: everyone's read and write, less the umask."""
    with _UMASK:
        mask = os.umask(0o022)
        os.umask(mask)
    return 0o666 & ~mask


def replace_text(path: Path, text: str, folder: Path | None = None) -> None:
    """Write `text` to a temporary file of a name of its own in `folder` (the file's own folder
    when None; it must be on the same volume), then put it in the place of `path`. Two writers
    never share a temporary file, and it is gone afterwards, also when the write failed. The
    file keeps the mode it had, and a new one gets the umask's, as a write in place would: the
    temporary file's own is private to its maker."""
    data = text.encode("utf-8")  # strictly, before any file is made
    try:
        mode = stat.S_IMODE(os.stat(path).st_mode)
    except FileNotFoundError:
        mode = _new_file_mode()
    handle, tmp = tempfile.mkstemp(dir=folder or path.parent, prefix=f".{path.name}.", suffix=".tmp")
    try:
        with os.fdopen(handle, "wb") as file:
            file.write(data)
        os.chmod(tmp, mode)
        os.replace(tmp, path)
    finally:
        Path(tmp).unlink(missing_ok=True)
