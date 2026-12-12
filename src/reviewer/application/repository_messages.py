"""The messages a repository's admin sends to everyone who uses it (protocol 1.1: planned
maintenance, a change of the rules, news), read from every repository the app knows, and which of
them the person has seen.

A message is as the page is given it: the protocol's keys of their kinds, text only (anything else
a repository adds is left out). A repository that is offline, fails, answers something else, or
speaks protocol 1.0 has none, and is passed over without a word. Which ids were seen is kept on this
computer, in the settings, by repository address, and an id the repository no longer serves is
forgotten the next time it is read.
"""
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone

from reviewer.application.accounts import Accounts, parse_time
from reviewer.application.refusals import bad_answer
from reviewer.application.repository import RepositoryError
from reviewer.application.settings import Settings
from reviewer.domain.errors import Invalid
from reviewer.domain.preferences import is_message_id
from reviewer.domain.protocol import speaks_1_1

# What the protocol says of a message: a repository serves its 20 newest, a title is one line of 1 to
# 120 characters and a text 1 to 5,000.
MOST_SERVED = 20
MAX_TITLE = 120
MAX_TEXT = 5000
NOT_AN_ID = "that is not the id of a message"
OLDEST = datetime.min.replace(tzinfo=timezone.utc)


def message(value) -> dict:
    """One message as the page is given it, without `seen`; bad_answer when it lacks its id, time,
    sender, title or text, or its title or text is not of the length the protocol gives."""
    if not isinstance(value, dict) or not all(isinstance(value.get(key), str) for key in ("id", "at", "by", "title", "text")):
        raise bad_answer()
    if not is_message_id(value["id"]) or not 0 < len(value["title"]) <= MAX_TITLE or not 0 < len(value["text"]) <= MAX_TEXT:
        raise bad_answer()
    return {key: value[key] for key in ("id", "at", "by", "title", "text")} | {"important": value.get("important") is True}


def messages_of(answer) -> list[dict]:
    """The messages of a `GET /v1/messages` answer as `message` has them, each id once, at most
    MOST_SERVED; bad_answer when it is not one."""
    found = answer.get("messages") if isinstance(answer, dict) else None
    if not isinstance(found, list):
        raise bad_answer()
    shaped = {}
    for one in found[:MOST_SERVED]:
        kept = message(one)
        shaped.setdefault(kept["id"], kept)
    return list(shaped.values())


class RepositoryMessages:
    def __init__(self, accounts: Accounts, settings: Settings):
        self._accounts = accounts
        self._settings = settings

    def read(self) -> dict:
        """{messages}: those of every listed repository that speaks 1.1 and answers, newest first, each
        {repository: {address, name}, id, at, by, title, text, important, seen}. The protocol of each
        repository is asked on the way, so it is known afresh."""
        listed = self._accounts.list()
        with ThreadPoolExecutor(max_workers=len(listed)) as pool:
            served = list(pool.map(self._served, [entry["address"] for entry in listed]))
        shown = []
        for entry, found in zip(listed, served):
            if found is None:
                continue
            address = entry["address"]
            self._settings.keep_messages_seen(address, [one["id"] for one in found])
            seen = set(self._settings.seen_messages(address))
            shown += [{"repository": {"address": address, "name": entry["name"]}, **one, "seen": one["id"] in seen}
                      for one in found]
        shown.sort(key=lambda one: parse_time(one["at"]) or OLDEST, reverse=True)
        return {"messages": shown}

    def mark_seen(self, seen: dict[str, list[str]]) -> None:
        """Remember that the person has seen the messages `seen`, ids by repository address. Invalid,
        and nothing remembered, for an address that is not listed or an id that cannot be one."""
        resolved = {}
        for address, ids in seen.items():
            if not all(is_message_id(one) for one in ids):
                raise Invalid(NOT_AN_ID)
            resolved[self._accounts.listed(address)] = ids
        for address, ids in resolved.items():
            self._settings.mark_messages_seen(address, ids)

    def _served(self, address: str) -> list[dict] | None:
        """What the repository at `address` serves; None when it does not speak 1.1 or cannot be read."""
        try:
            if not speaks_1_1(self._accounts.refresh_protocol(address)):
                return None
            return messages_of(self._accounts.repository(address).messages())
        except (RepositoryError, Invalid):
            return None
