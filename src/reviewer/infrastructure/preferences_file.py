"""The preferences in one JSON file per user. A missing or broken file means defaults,
and a file that cannot be written is ignored: the app must open either way."""
import json
import os
import sys
from pathlib import Path

from reviewer.infrastructure.files import replace_text


def default_path() -> Path:
    home = Path.home()
    if sys.platform == "darwin":
        return home / "Library" / "Application Support" / "Reviewer" / "settings.json"
    if sys.platform == "win32":
        return Path(os.environ.get("APPDATA") or home / "AppData" / "Roaming") / "Reviewer" / "settings.json"
    return Path(os.environ.get("XDG_CONFIG_HOME") or home / ".config") / "reviewer" / "settings.json"


class PreferencesFile:
    def __init__(self, path: Path):
        self.path = Path(path)

    def load(self) -> object:
        try:
            return json.loads(self.path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return None

    def save(self, data: dict) -> None:
        try:
            self.path.parent.mkdir(parents=True, exist_ok=True)
            replace_text(self.path, json.dumps(data, ensure_ascii=False, indent=2) + "\n",
                         self.path.with_name(self.path.name + ".tmp"))
        except OSError:
            pass
