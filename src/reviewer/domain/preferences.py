"""What Reviewer remembers between launches: the theme, the language, the share of the
review screen given to the scan, the recently opened folders and where the reviewer
stopped in each of them, and the version of the app whose update the person skipped.

Read from whatever was stored, a value that is missing or wrong means its default: the
app must open either way.
"""
import math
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


@dataclass
class Preferences:
    theme: str = DEFAULT_THEME
    language: str = DEFAULT_LANGUAGE
    split: float = DEFAULT_SPLIT  # the share of the review screen's width given to the scan
    recent: list[str] = field(default_factory=list)
    positions: dict[str, dict] = field(default_factory=dict)  # folder -> {"book": name, "record": id}
    repositories: list[dict] = field(default_factory=list)  # {"address", "name"}: the added ones only
    skipped: str = ""  # the version whose update the person chose to skip; "" when none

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
        if parse_version(data.get("skipped")) is not None:
            preferences.skipped = data["skipped"]
        return preferences

    def to_dict(self) -> dict:
        self._forget_positions_of_gone_folders()
        return {"theme": self.theme, "language": self.language, "split": self.split,
                "recent": self.recent, "positions": self.positions,
                "repositories": self.repositories, "skipped": self.skipped}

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

    def remove_repository(self, address: str) -> None:
        self.repositories = [r for r in self.repositories if r["address"] != address]

    def skip(self, version: str) -> None:
        if parse_version(version) is None:
            raise ValueError("a version is three numbers: 1.2.0")
        self.skipped = version

    def _forget_positions_of_gone_folders(self) -> None:
        self.positions = {f: p for f, p in self.positions.items() if f in self.recent}
