"""Which copies of one app are running: each copy, while it runs, holds a lock on one byte of a
file of its own app's (at the offset of its process id), so a copy can tell whether it is
alone by trying to lock every other byte. Locks are let go when a process ends, however it
ends, so a copy that crashed is never counted.

The file is opened once and kept open: on macOS and Linux a process's record locks on a file
go as soon as it closes any handle of that file. On Windows a locked byte range is the
system's own (LockFile), which the same calls reach through msvcrt.
"""
import os
from pathlib import Path

try:
    import fcntl
except ImportError:  # Windows
    fcntl = None
    import msvcrt

EVERY_BYTE = 2**31 - 1  # the bytes a process id can stand at, and the length of a lock to the end of them


class RunningCopies:
    def __init__(self, path: Path, pid: int | None = None):
        """This process counted as one copy of the app the file `path` is for. When the file
        cannot be made or locked the copy cannot know about the others, and is never alone."""
        self._pid = os.getpid() if pid is None else pid
        self._handle: int | None = None
        try:
            Path(path).parent.mkdir(parents=True, exist_ok=True)
            handle = os.open(path, os.O_RDWR | os.O_CREAT, 0o600)
        except OSError:
            return
        if self._lock(handle, self._pid, 1):
            self._handle = handle
        else:
            os.close(handle)

    def alone(self) -> bool:
        """Whether no other copy of the app is running now."""
        handle = self._handle
        if handle is None:
            return False
        below = self._pid
        above = EVERY_BYTE - self._pid - 1
        if below and not self._lock(handle, 0, below):
            return False
        if above > 0 and not self._lock(handle, self._pid + 1, above):
            if below:
                self._unlock(handle, 0, below)
            return False
        if below:
            self._unlock(handle, 0, below)
        if above > 0:
            self._unlock(handle, self._pid + 1, above)
        return True

    @staticmethod
    def _lock(handle: int, start: int, length: int) -> bool:
        try:
            if fcntl is not None:
                fcntl.lockf(handle, fcntl.LOCK_EX | fcntl.LOCK_NB, length, start, os.SEEK_SET)
            else:
                os.lseek(handle, start, os.SEEK_SET)
                msvcrt.locking(handle, msvcrt.LK_NBLCK, length)
        except OSError:
            return False
        return True

    @staticmethod
    def _unlock(handle: int, start: int, length: int) -> None:
        try:
            if fcntl is not None:
                fcntl.lockf(handle, fcntl.LOCK_UN, length, start, os.SEEK_SET)
            else:
                os.lseek(handle, start, os.SEEK_SET)
                msvcrt.locking(handle, msvcrt.LK_UNLCK, length)
        except OSError:
            pass
