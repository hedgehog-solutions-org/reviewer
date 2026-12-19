"""The repositories the app knows and who is signed in to each.

The list is the built-in repository and the ones the person added. Every request to a
repository goes through an address in this list, so the page can never make the app talk
to a host it was not told about. A repository's name is the one it gives itself: kept when
it is added and whenever the names are refreshed, so that the list can be shown without a
connection (the built-in one has a name of its own until it was first asked). A session token lives in the `Tokens` port only; what
the list shows of a sign-in is the account it was made for, kept at sign-in, so that
listing works without a connection.
"""
from __future__ import annotations

import re
import threading
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from typing import TypeVar

from reviewer.application.ports import Clock, Tokens
from reviewer.application.repository import Repository, RepositoryError, RepositoryFactory
from reviewer.application.settings import Settings
from reviewer.domain.errors import Invalid
from reviewer.domain.preferences import BUILT_IN_NAME, HIDDEN_CHARACTERS, MAX_REPOSITORY_NAME
from reviewer.domain.protocol import is_supported_protocol

T = TypeVar("T")
NO_SUCH = "no such repository"
NOT_A_REPOSITORY = "this address does not answer as a repository"


class SessionNotRemoved(Exception):
    """A session was forgotten for as long as the app runs, but the file that keeps it
    could not be changed, so it may be back after a restart."""

    MESSAGE = "the session could not be removed from this computer"

    def __init__(self, path):
        super().__init__(f"{self.MESSAGE}: {path}")
        self.path = path


NAME_CANNOT_BE_USED = "this repository's name cannot be used: "


class SignInNeeded(Exception):
    """A request needs a session the app does not have (or the repository ended it)."""

    def __init__(self, address: str):
        super().__init__("sign in first")
        self.address = address


# A timestamp as a repository writes one: a date, a time with seconds and any fraction of them,
# and `Z` or an offset (none: UTC). Read here and not by `datetime.fromisoformat`, which takes
# neither `Z` nor a fraction of other than 3 or 6 digits before Python 3.11.
TIMESTAMP = re.compile(r"(\d{4})-(\d{2})-(\d{2})[Tt ](\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?([Zz]|[+-]\d{2}:\d{2})?")


def parse_time(text) -> datetime | None:
    """The moment `text` names, with its zone; None when it is not a timestamp."""
    found = TIMESTAMP.fullmatch(text) if isinstance(text, str) else None
    if found is None:
        return None
    year, month, day, hour, minute, second = (int(found[i]) for i in range(1, 7))
    micro = int((found[7] or "0")[:6].ljust(6, "0"))
    zone = found[8]
    if zone is None or zone in "Zz":
        tz = timezone.utc
    else:
        hours, minutes = int(zone[1:3]), int(zone[4:6])
        if hours > 23 or minutes > 59:
            return None
        offset = timedelta(hours=hours, minutes=minutes)
        tz = timezone(offset if zone[0] == "+" else -offset)
    try:
        return datetime(year, month, day, hour, minute, second, micro, tzinfo=tz)
    except ValueError:
        return None


def _ends(expires) -> datetime | None:
    return parse_time(expires)


def _ends_in_future(expires, now: datetime) -> bool:
    ends = _ends(expires)
    return ends is not None and ends > now


def _same_name(one: str, other: str) -> bool:
    return one.casefold() == other.casefold()


class Accounts:
    def __init__(self, settings: Settings, factory: RepositoryFactory, tokens: Tokens, clock: Clock,
                 normalise: Callable[[str], str], built_in_address: str):
        """`normalise` writes an address the one way (ValueError for one that cannot be)."""
        self._settings = settings
        self._factory = factory
        self._tokens = tokens
        self._clock = clock
        self._normalise = normalise
        self._built_in = normalise(built_in_address)
        self._lock = threading.RLock()

    def list(self) -> list[dict]:
        """[{address, name, builtIn, account: {id, name, role} | None}], the built-in one first.
        The list never asks the repository, so it works without a connection."""
        with self._lock:
            entries = [{"address": self._built_in, "name": self._built_in_name(), "builtIn": True}]
            entries += [{**r, "builtIn": False} for r in self._added()]
            for entry in entries:
                session = self._session(entry["address"])
                entry["account"] = session["account"] if session else None
            return entries

    def add(self, address: str) -> list[dict]:
        """Add the repository at `address`, named as it names itself. Invalid for an address that
        cannot be one or is in the list; RepositoryError when it cannot be asked or does not
        answer as a repository of a supported protocol."""
        try:
            address = self._normalise(address)
        except ValueError as problem:
            raise Invalid(str(problem)) from None
        if self._known(address):
            raise Invalid("that repository is already in the list")
        info = self._factory(address).info()
        protocol, name = info.get("protocol"), info.get("name")
        if not is_supported_protocol(protocol) or not isinstance(name, str):
            raise RepositoryError("not_a_repository", NOT_A_REPOSITORY)
        with self._lock:
            if self._known(address):
                raise Invalid("that repository is already in the list")
            name = self._checked_name(name, address)
            try:
                self._settings.add_repository(address, name)
            except ValueError as problem:
                raise Invalid(str(problem)) from None
        return self.list()

    def refresh_names(self) -> list[dict]:
        """Ask every listed repository what it calls itself now, and keep each name that can be
        used; the list, as `list` gives it. A repository that cannot be asked, does not answer as
        one, or gives a name that cannot be used keeps the name it has, without a word."""
        with self._lock:
            addresses = [self._built_in] + [r["address"] for r in self._added()]
        with ThreadPoolExecutor(max_workers=len(addresses)) as pool:
            names = list(pool.map(self._own_name, addresses))
        for address, name in zip(addresses, names):
            if name is None:
                continue
            with self._lock:
                if not self._known(address):  # removed while it was asked
                    continue
                try:
                    name = self._checked_name(name, address)
                    if address == self._built_in:
                        self._settings.set_built_in_name(name)
                    else:
                        self._settings.rename_repository(address, name)
                except (Invalid, ValueError):
                    continue
        return self.list()

    def _own_name(self, address: str) -> str | None:
        """What the repository at `address` calls itself; None when it cannot be asked or does
        not answer as a repository of a supported protocol."""
        try:
            info = self._factory(address).info()
        except RepositoryError:
            return None
        protocol, name = info.get("protocol"), info.get("name")
        return name if is_supported_protocol(protocol) and isinstance(name, str) else None

    def _built_in_name(self) -> str:
        return self._settings.built_in_name or BUILT_IN_NAME

    def _checked_name(self, name: str, address: str) -> str:
        """The name the repository at `address` gave, with its runs of white space made one
        space. It is shown to the person as the repository's own, so one that is empty, hides
        its letters (control characters are looked for before white space is collapsed: some of
        them count as white space), or poses as another repository is refused."""
        control = HIDDEN_CHARACTERS.search(name)
        name = " ".join(name.split())
        others = [{"address": self._built_in, "name": self._built_in_name()}, *self._added()]
        if control:
            reason = "it has control characters"
        elif not name:
            reason = "it is empty"
        elif len(name) > MAX_REPOSITORY_NAME:
            reason = "it is too long"
        elif any(_same_name(name, r["name"]) for r in others if r["address"] != address):
            reason = "it is the name of another repository"
        else:
            return name
        raise Invalid(NAME_CANNOT_BE_USED + reason)

    def remove(self, address: str) -> list[dict]:
        """Take an added repository out of the list, with its session. The built-in one stays.
        SessionNotRemoved (after the repository is out of the list) when the session cannot
        be taken out of the file that keeps it."""
        address = self._listed(address)
        if address == self._built_in:
            raise Invalid("the built-in repository cannot be removed")
        self._close_at_repository(address)
        with self._lock:
            self._settings.remove_repository(address)
            if not self._tokens.delete(address):
                raise SessionNotRemoved(self._tokens.path)
        return self.list()

    def is_listed(self, address: str) -> bool:
        try:
            self._listed(address)
        except Invalid:
            return False
        return True

    def listed(self, address: str) -> str:
        """`address` written the one way, as the list has it; Invalid when it is not listed."""
        return self._listed(address)

    def repository(self, address: str) -> Repository:
        """The repository at a listed address; Invalid for any other."""
        return self._factory(self._listed(address))

    def request_code(self, address: str, email: str) -> None:
        """Have a code mailed."""
        self.repository(address).request_code(email)

    def sign_in(self, address: str, email: str, code: str, name: str | None = None,
                rules: bool | None = None) -> dict:
        """The account signed in as {id, name, role}. RepositoryError as the repository gives it:
        `name_required` asks for the name a first sign-in needs. `rules` is
        that the person confirmed the repository's rules just before: sent only when given."""
        address = self._listed(address)
        repository = self._factory(address)
        answer = repository.open_session(email, code, name, rules)
        session = self._shaped(answer)
        if session is None:
            if isinstance(answer, dict) and isinstance(answer.get("token"), str):
                self._close_quietly(repository, answer["token"])  # do not leave it open
            raise RepositoryError("not_a_repository", NOT_A_REPOSITORY)
        with self._lock:
            listed = self._known(address)
            if listed:
                self._tokens.put(address, session)
        if not listed:  # removed while the code was being checked
            self._close_quietly(repository, session["token"])
            raise Invalid(NO_SUCH)
        return session["account"]

    @staticmethod
    def _shaped(answer) -> dict | None:
        """{token, expiresAt, account: {id, name, role}} from a sign-in answer, or None."""
        try:
            account = {key: answer["account"][key] for key in ("id", "name", "role")}
            session = {"token": answer["token"], "expiresAt": answer["expiresAt"], "account": account}
        except (KeyError, TypeError):
            return None
        texts = [session["token"], session["expiresAt"], *account.values()]
        if not all(isinstance(value, str) for value in texts) or _ends(session["expiresAt"]) is None:
            return None
        return session

    def sign_out(self, address: str) -> bool:
        """End the session at the repository if it can be reached, and forget it either way.
        Whether no session is left open there: False when the repository could not be reached
        or refused, so that the person can be told it ends there only when it runs out.
        SessionNotRemoved when the forgetting cannot be made lasting."""
        address = self._listed(address)
        ended = self._close_at_repository(address)
        if not self.forget(address):
            raise SessionNotRemoved(self._tokens.path)
        return ended

    @staticmethod
    def _close_quietly(repository: Repository, token: str) -> None:
        try:
            repository.close_session(token)
        except RepositoryError:
            pass

    def _close_at_repository(self, address: str) -> bool:
        """End the session at the repository, if there is one. False when it may still be open
        there: the repository could not be reached, or refused. Its `unauthorized` means the
        session had already ended."""
        token = self.token(address)
        if token is None:
            return True
        try:
            self._factory(address).close_session(token)
        except RepositoryError as problem:
            return problem.code == "unauthorized"
        return True

    def token(self, address: str) -> str | None:
        """The session token for `address`, or None: not signed in, the session has ended, or
        the address is not in the list."""
        try:
            address = self._normalise(address)
        except ValueError:
            return None
        with self._lock:
            if not self._known(address):
                return None
            session = self._session(address)
        return session["token"] if session else None

    def signed_in(self, address: str) -> dict | None:
        """The account signed in at `address`, {id, name, role}, as it was kept at sign-in; None
        when no session is open there (or the address is not in the list)."""
        try:
            address = self._normalise(address)
        except ValueError:
            return None
        with self._lock:
            if not self._known(address):
                return None
            session = self._session(address)
        return dict(session["account"]) if session else None

    def require(self, address: str) -> str:
        """The token, or SignInNeeded."""
        address = self._listed(address)
        token = self.token(address)
        if token is None:
            raise SignInNeeded(address)
        return token

    def forget(self, address: str) -> bool:
        """Drop the session, as when the repository answered `unauthorized`. False when that
        could not be made lasting."""
        try:
            address = self._normalise(address)
        except ValueError:
            return True
        with self._lock:
            return self._tokens.delete(address)

    def call(self, address: str, action: Callable[[Repository, str], T]) -> T:
        """Run `action(repository, token)` for a listed address with its session. SignInNeeded
        when there is none, or when the repository says it has ended (it is forgotten then);
        any other error passes through."""
        address = self._listed(address)
        token = self.require(address)
        try:
            return action(self._factory(address), token)
        except RepositoryError as problem:
            if problem.code != "unauthorized":
                raise
            self._forget_if_still(address, token)
            raise SignInNeeded(address) from None

    def call_open(self, address: str, action: Callable[[Repository, str | None], T]) -> T:
        """Run `action(repository, token_or_None)` for a request that does not need a session.
        If the repository answers `unauthorized` to the token it was given, the token is
        forgotten and the action runs once more without it."""
        address = self._listed(address)
        token = self.token(address)
        repository = self._factory(address)
        try:
            return action(repository, token)
        except RepositoryError as problem:
            if problem.code != "unauthorized" or token is None:
                raise
            self._forget_if_still(address, token)
            return action(repository, None)

    def _forget_if_still(self, address: str, token: str) -> None:
        """Forget the session the repository refused, unless a newer one was opened meanwhile."""
        with self._lock:
            session = self._tokens.get(address)
            if session is not None and session.get("token") == token:
                self._tokens.delete(address)

    def _added(self) -> list[dict]:
        """The added repositories as they were read: one whose address is not written the one
        way, repeats another or is the built-in one is left out."""
        seen, found = {self._built_in}, []
        for entry in self._settings.repositories:
            try:
                normal = self._normalise(entry["address"])
            except ValueError:
                continue
            if normal == entry["address"] and normal not in seen:
                seen.add(normal)
                found.append(entry)
        return found

    def _known(self, address: str) -> bool:
        return address == self._built_in or any(r["address"] == address for r in self._added())

    def _listed(self, address: str) -> str:
        try:
            normal = self._normalise(address)
        except ValueError:
            raise Invalid(NO_SUCH) from None
        if not self._known(normal):
            raise Invalid(NO_SUCH)
        return normal

    def _session(self, address: str) -> dict | None:
        """What was stored at sign-in, unless it has run out: then it is forgotten."""
        session = self._tokens.get(address)
        if session is None:
            return None
        valid = isinstance(session.get("token"), str) and isinstance(session.get("account"), dict) \
            and _ends_in_future(session.get("expiresAt"), self._clock.now())
        if not valid:
            self._tokens.delete(address)
            return None
        return session
