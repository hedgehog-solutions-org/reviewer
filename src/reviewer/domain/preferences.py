"""What Reviewer remembers between launches: the theme, the language, the share of the
review screen given to the scan, the recently opened folders and where the reviewer
stopped in each of them.

Read from whatever was stored, a value that is missing or wrong means its default: the
app must open either way.
"""
import math
from dataclasses import dataclass, field

THEMES = ("system", "light", "dark")
LANGUAGES = ("en", "uk")
MAX_RECENT = 10
DEFAULT_THEME = "system"
DEFAULT_LANGUAGE = ""  # not chosen: the page follows the system's language
DEFAULT_SPLIT = 0.5


def is_place(place) -> bool:
    """{"book": name, "record": id}."""
    if not isinstance(place, dict) or not isinstance(place.get("book"), str):
        return False
    record = place.get("record")
    return isinstance(record, str) and bool(record)


def is_split(value) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool) \
        and math.isfinite(value) and 0 < value < 1


@dataclass
class Preferences:
    theme: str = DEFAULT_THEME
    language: str = DEFAULT_LANGUAGE
    split: float = DEFAULT_SPLIT  # the share of the review screen's width given to the scan
    recent: list[str] = field(default_factory=list)
    positions: dict[str, dict] = field(default_factory=dict)  # folder -> {"book": name, "record": id}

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
        return preferences

    def to_dict(self) -> dict:
        self._forget_positions_of_gone_folders()
        return {"theme": self.theme, "language": self.language, "split": self.split,
                "recent": self.recent, "positions": self.positions}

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

    def _forget_positions_of_gone_folders(self) -> None:
        self.positions = {f: p for f, p in self.positions.items() if f in self.recent}
