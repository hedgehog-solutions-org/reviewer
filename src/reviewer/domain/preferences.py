"""What Reviewer remembers between launches: the theme, the language, the share of the
review screen given to the scan, the recently opened folders and where the reviewer
stopped in each of them, the version of the app whose update the person skipped, the
repositories the person added and the name each repository last gave itself, and the
person's own name and e-mail address, as typed into the settings to fill sign-in forms.

Read from whatever was stored, a value that is missing or wrong means its default: the
app must open either way.
"""
import math
import re
from dataclasses import dataclass, field

from reviewer.domain.updates import parse_version

THEMES = ("system", "light", "dark")
LANGUAGES = ("en", "uk")
MAX_RECENT = 10
DEFAULT_THEME = "system"
DEFAULT_LANGUAGE = ""  # not chosen: the page follows the system's language
DEFAULT_SPLIT = 0.5
BUILT_IN_ADDRESS = "https://ged.hedgehogsolutions.org"
BUILT_IN_NAME = "Hedgehog Solutions Repository"
MAX_REPOSITORY_NAME = 100
MAX_SEEN_MESSAGES = 100  # ids kept per repository: it serves 20, so a longer list is only what it no longer serves
MAX_MESSAGE_ID = 200
MAX_PERSON_NAME = 80  # as a repository takes a name at a first sign-in
MAX_EMAIL = 254
# Characters that hide or reorder the letters around them: none may be in a name shown to the person.
HIDDEN_CHARACTERS = re.compile("[\u061c\u200b-\u200d\ufeff\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f\u200e\u200f\u202a-\u202e\u2066-\u2069]")


def is_place(place) -> bool:
    """{"book": name, "record": id}."""
    if not isinstance(place, dict) or not isinstance(place.get("book"), str):
        return False
    record = place.get("record")
    return isinstance(record, str) and bool(record)


def is_split(value) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool) \
        and math.isfinite(value) and 0 < value < 1


def is_repository(entry) -> bool:
    """{"address": text, "name": text}: one repository the person added."""
    return isinstance(entry, dict) and isinstance(entry.get("address"), str) and bool(entry["address"]) \
        and isinstance(entry.get("name"), str) and bool(entry["name"])


def is_message_id(value) -> bool:
    return isinstance(value, str) and 0 < len(value) <= MAX_MESSAGE_ID


def is_repository_name(value) -> bool:
    return isinstance(value, str) and 0 < len(value) <= MAX_REPOSITORY_NAME and not HIDDEN_CHARACTERS.search(value)


def person_name(value) -> str:
    """`value` as the person's name is kept: trimmed. ValueError when it cannot be one."""
    if not isinstance(value, str) or HIDDEN_CHARACTERS.search(value) or len(value.strip()) > MAX_PERSON_NAME:
        raise ValueError("a name is text of at most 80 characters")
    return value.strip()


def person_email(value) -> str:
    """`value` as the person's e-mail address is kept: trimmed. Whether it is an address is the
    repository's to say at sign-in. ValueError when it cannot be one."""
    if not isinstance(value, str) or HIDDEN_CHARACTERS.search(value) or len(value.strip()) > MAX_EMAIL \
            or any(c.isspace() for c in value.strip()):
        raise ValueError("an e-mail address is text of at most 254 characters, with no space in it")
    return value.strip()


@dataclass
class Preferences:
    theme: str = DEFAULT_THEME
    language: str = DEFAULT_LANGUAGE
    split: float = DEFAULT_SPLIT  # the share of the review screen's width given to the scan
    recent: list[str] = field(default_factory=list)
    positions: dict[str, dict] = field(default_factory=dict)  # folder -> {"book": name, "record": id}
    repositories: list[dict] = field(default_factory=list)  # {"address", "name"}: the added ones only
    seen_messages: dict[str, list[str]] = field(default_factory=dict)  # repository address -> ids of its messages seen
    skipped: str = ""  # the version whose update the person chose to skip; "" when none
    built_in_name: str = ""  # what the built-in repository last called itself; "" until it was asked
    name: str = ""  # the person's own name, to fill a first sign-in's form; "" when not given
    email: str = ""  # the person's own e-mail address, to fill a sign-in's form; "" when not given

    @classmethod
    def from_dict(cls, data) -> "Preferences":
        """The preferences in a stored value, keeping what is valid of it."""
        preferences = cls()
        if not isinstance(data, dict):
            return preferences
        if data.get("theme") in THEMES:
            preferences.theme = data["theme"]
        if data.get("language") in LANGUAGES:
            preferences.language = data["language"]
        if is_split(data.get("split")):
            preferences.split = data["split"]
        recent = data.get("recent")
        if isinstance(recent, list):
            for folder in recent:
                if isinstance(folder, str) and folder and folder not in preferences.recent:
                    preferences.recent.append(folder)
            del preferences.recent[MAX_RECENT:]
        positions = data.get("positions")
        if isinstance(positions, dict):
            for folder, place in positions.items():
                if folder in preferences.recent and is_place(place):
                    preferences.positions[folder] = {"book": place["book"], "record": place["record"]}
        repositories = data.get("repositories")
        if isinstance(repositories, list):
            for entry in repositories:
                if is_repository(entry) and entry["address"] not in [r["address"] for r in preferences.repositories]:
                    preferences.repositories.append({"address": entry["address"], "name": entry["name"]})
        seen = data.get("seen_messages")
        if isinstance(seen, dict):
            for address, ids in seen.items():
                if address and isinstance(ids, list):
                    kept = list(dict.fromkeys(i for i in ids if is_message_id(i)))[-MAX_SEEN_MESSAGES:]
                    if kept:
                        preferences.seen_messages[address] = kept
        if parse_version(data.get("skipped")) is not None:
            preferences.skipped = data["skipped"]
        if is_repository_name(data.get("built_in_name")):
            preferences.built_in_name = data["built_in_name"]
        for key, kept in (("name", person_name), ("email", person_email)):
            try:
                setattr(preferences, key, kept(data.get(key)))
            except ValueError:
                pass
        return preferences

    def to_dict(self) -> dict:
        self._forget_positions_of_gone_folders()
        return {"theme": self.theme, "language": self.language, "split": self.split,
                "recent": self.recent, "positions": self.positions,
                "repositories": self.repositories, "seen_messages": self.seen_messages,
                "skipped": self.skipped, "built_in_name": self.built_in_name,
                "name": self.name, "email": self.email}

    def set_theme(self, theme: str) -> None:
        if theme not in THEMES:
            raise ValueError(f"theme must be one of: {', '.join(THEMES)}")
        self.theme = theme

    def set_language(self, language: str) -> None:
        if language not in LANGUAGES:
            raise ValueError(f"language must be one of: {', '.join(LANGUAGES)}")
        self.language = language

    def set_split(self, split: float) -> None:
        if not is_split(split):
            raise ValueError("split must be a number between 0 and 1")
        self.split = split

    def add_recent(self, folder: str) -> None:
        """Put `folder` at the head of the list."""
        self.recent = ([folder] + [f for f in self.recent if f != folder])[:MAX_RECENT]
        self._forget_positions_of_gone_folders()

    def remove_recent(self, folder: str) -> None:
        self.recent = [f for f in self.recent if f != folder]
        self.positions.pop(folder, None)

    def position(self, folder: str) -> dict | None:
        """Where the reviewer stopped in `folder`: {"book": name, "record": id}."""
        place = self.positions.get(folder)
        return dict(place) if place else None

    def set_position(self, folder: str, book: str, record: str) -> bool:
        """Remembered for the folders in the recent list only, and forgotten with them.
        False when `folder` is not in the list, and nothing changed."""
        if folder not in self.recent:
            return False
        self.positions[folder] = {"book": book, "record": record}
        return True

    def add_repository(self, address: str, name: str) -> None:
        if not is_repository({"address": address, "name": name}):
            raise ValueError("a repository needs an address and a name")
        if any(r["address"] == address for r in self.repositories):
            raise ValueError("that repository is already in the list")
        self.repositories.append({"address": address, "name": name})

    def rename_repository(self, address: str, name: str) -> bool:
        """Give the added repository at `address` the name `name`. Whether anything changed:
        False too when it is not in the list. ValueError for a name that cannot be one."""
        if not is_repository_name(name):
            raise ValueError("a repository's name is text of at most 100 characters")
        for entry in self.repositories:
            if entry["address"] == address and entry["name"] != name:
                entry["name"] = name
                return True
        return False

    def set_built_in_name(self, name: str) -> bool:
        """Keep what the built-in repository calls itself. Whether it changed."""
        if not is_repository_name(name):
            raise ValueError("a repository's name is text of at most 100 characters")
        changed = self.built_in_name != name
        self.built_in_name = name
        return changed

    def set_identity(self, name, email) -> None:
        """The person's own name and e-mail address; either may be empty. ValueError, and
        nothing changes, when either cannot be one."""
        name, email = person_name(name), person_email(email)
        self.name, self.email = name, email

    def remove_repository(self, address: str) -> None:
        self.repositories = [r for r in self.repositories if r["address"] != address]
        self.seen_messages.pop(address, None)

    def seen(self, address: str) -> list[str]:
        """The ids of the messages of the repository at `address` that the person has seen."""
        return list(self.seen_messages.get(address, []))

    def mark_seen(self, address: str, ids: list[str]) -> None:
        """Remember that the messages `ids` of the repository at `address` were seen; the oldest
        are forgotten beyond MAX_SEEN_MESSAGES. ValueError for an id that cannot be one."""
        if not all(is_message_id(i) for i in ids):
            raise ValueError("a message id is text of at most 200 characters")
        kept = list(dict.fromkeys(self.seen(address) + ids))[-MAX_SEEN_MESSAGES:]
        if kept:
            self.seen_messages[address] = kept

    def keep_seen(self, address: str, served: list[str]) -> bool:
        """Forget the seen ids that the repository at `address` no longer serves. Whether any was."""
        before = self.seen(address)
        kept = [i for i in before if i in served]
        if kept:
            self.seen_messages[address] = kept
        else:
            self.seen_messages.pop(address, None)
        return kept != before

    def skip(self, version: str) -> None:
        if parse_version(version) is None:
            raise ValueError("a version is three numbers: 1.2.0")
        self.skipped = version

    def _forget_positions_of_gone_folders(self) -> None:
        self.positions = {f: p for f, p in self.positions.items() if f in self.recent}
