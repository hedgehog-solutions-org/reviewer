"""The sessions of the repositories, in `tokens.json` beside the settings file: readable by
the user only, since a token is a password for seven days.

Two copies of the app may share the file, so every change reads it again under a lock and
applies only the one address it is about; a read sees the other copy's change when the
file's date changed. A file that cannot be read or parsed is empty; one that cannot be
written means the sessions last as long as the app runs, and signing in does not fail for it.
"""
import contextlib
import json
import os
import sys
import tempfile
from pathlib import Path

try:
    import fcntl
except ImportError:  # Windows: no lock, the copies of the app rarely meet
    fcntl = None


class TokensFile:
    def __init__(self, path: Path):
        self.path = Path(path)
        self._forgotten: set[str] = set()  # forgotten, but the file could not be told
        self._carry: dict = {}             # kept in memory after the file had to be removed
        self._seen = self._stamp()
        self._sessions = self._read()

    def get(self, address: str) -> dict | None:
        stamp = self._stamp()
        if stamp != self._seen:
            self._seen = stamp
            self._sessions = self._read()
        return None if address in self._forgotten else self._sessions.get(address)

    def put(self, address: str, session: dict) -> None:
        with self._locked():
            sessions = self._current()
            sessions[address] = session
            self._forgotten.discard(address)
            self._store(sessions)

    def delete(self, address: str) -> bool:
        """Forget `address`. False when that could not be written to disk (it is forgotten
        for as long as the app runs, and may be back after a restart)."""
        with self._locked():
            sessions = self._current()
            if sessions.pop(address, None) is None and address not in self._forgotten:
                return True
            if self._store(sessions):
                self._forgotten.discard(address)
                return True
            try:
                self.path.unlink()  # better no sessions at all than one that was meant to go
                self._carry = dict(sessions)
                self._forgotten.discard(address)
                self._sessions = dict(sessions)
                self._seen = self._stamp()
                return True
            except FileNotFoundError:
                return True
            except OSError:
                self._forgotten.add(address)
                return False

    def _current(self) -> dict:
        # What this copy holds, unless the file changed under it (or was never written).
        base = dict(self._sessions) if self._stamp() == self._seen else self._read()
        sessions = {**self._carry, **base}
        for address in self._forgotten:
            sessions.pop(address, None)
        return sessions

    def _stamp(self):
        try:
            stat = self.path.stat()
        except OSError:
            return None
        return stat.st_mtime_ns, stat.st_size, stat.st_ino

    def _read(self) -> dict:
        try:
            data = json.loads(self.path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return {}
        if not isinstance(data, dict):
            return {}
        return {address: session for address, session in data.items() if isinstance(session, dict)}

    @contextlib.contextmanager
    def _locked(self):
        lock = None
        if fcntl is not None:
            try:
                self.path.parent.mkdir(parents=True, exist_ok=True)
                lock = open(self.path.with_name("tokens.lock"), "a")
                fcntl.flock(lock, fcntl.LOCK_EX)
            except OSError:
                if lock is not None:
                    lock.close()
                lock = None
        try:
            yield
        finally:
            if lock is not None:
                lock.close()  # closing releases the lock

    def _store(self, sessions: dict) -> bool:
        """Write `sessions` in one step through a temporary file of its own, which is private
        (mkstemp) before a secret goes into it, so that the final file is private whatever the
        old one was. The sessions are kept in memory either way."""
        self._sessions = dict(sessions)
        try:
            self.path.parent.mkdir(parents=True, exist_ok=True)
            fd, name = tempfile.mkstemp(dir=self.path.parent, prefix="tokens.json.", suffix=".tmp")
        except OSError:
            return False
        tmp = Path(name)
        try:
            if sys.platform != "win32":
                os.fchmod(fd, 0o600)
            with os.fdopen(fd, "w", encoding="utf-8") as out:
                out.write(json.dumps(sessions, ensure_ascii=False, indent=2) + "\n")
                out.flush()
                os.fsync(out.fileno())
            os.replace(tmp, self.path)
            self._carry = {}
            self._seen = self._stamp()
            return True
        except OSError:
            return False
        finally:
            with contextlib.suppress(OSError):
                tmp.unlink(missing_ok=True)
