"""The preferences of the person using the app, kept after every change."""
import copy
import threading

from reviewer.application.ports import PreferencesStore
from reviewer.domain.preferences import Preferences


class Settings:
    def __init__(self, store: PreferencesStore):
        self._store = store
        self._lock = threading.RLock()  # a change and its save are one step, whoever asks
        self._preferences = Preferences.from_dict(store.load())

    @property
    def theme(self) -> str:
        return self._preferences.theme

    @property
    def language(self) -> str:
        return self._preferences.language

    @property
    def split(self) -> float:
        return self._preferences.split

    @property
    def recent(self) -> list[str]:
        return self._preferences.recent

    @property
    def repositories(self) -> list[dict]:
        """The repositories the person added, as {address, name}; not the built-in one."""
        return [dict(r) for r in self._preferences.repositories]

    @property
    def skipped(self) -> str:
        """The version whose update the person skipped, or ""."""
        return self._preferences.skipped

    @property
    def built_in_name(self) -> str:
        """What the built-in repository last called itself, or ""."""
        return self._preferences.built_in_name

    @property
    def identity(self) -> dict:
        """The person's own {name, email}, each "" when not given."""
        return {"name": self._preferences.name, "email": self._preferences.email}

    def rename_repository(self, address: str, name: str) -> None:
        with self._lock:
            if self._preferences.rename_repository(address, name):
                self._save()

    def set_built_in_name(self, name: str) -> None:
        with self._lock:
            if self._preferences.set_built_in_name(name):
                self._save()

    def skip(self, version: str) -> None:
        with self._lock:
            self._preferences.skip(version)
            self._save()

    def add_repository(self, address: str, name: str) -> None:
        with self._lock:
            self._preferences.add_repository(address, name)
            self._save()

    def remove_repository(self, address: str) -> None:
        with self._lock:
            self._preferences.remove_repository(address)
            self._save()

    def seen_messages(self, address: str) -> list[str]:
        """The ids of the messages of the repository at `address` that were seen."""
        with self._lock:
            return self._preferences.seen(address)

    def mark_messages_seen(self, address: str, ids: list[str]) -> None:
        """ValueError, and nothing changes, for an id that cannot be one."""
        with self._lock:
            self._preferences.mark_seen(address, ids)
            self._save()

    def keep_messages_seen(self, address: str, served: list[str]) -> None:
        """Forget the seen ids that the repository no longer serves."""
        with self._lock:
            if self._preferences.keep_seen(address, served):
                self._save()

    def update(self, theme=None, language=None, split=None, identity=None) -> None:
        """Change the theme, the language, the split, the person's identity ({name, email}),
        or several; ValueError, and nothing changes, when none is given or any is wrong."""
        with self._lock:
            if theme is None and language is None and split is None and identity is None:
                raise ValueError("nothing to change")
            changed = copy.deepcopy(self._preferences)
            if theme is not None:
                changed.set_theme(theme)
            if language is not None:
                changed.set_language(language)
            if split is not None:
                changed.set_split(split)
            if identity is not None:
                if not isinstance(identity, dict) or set(identity) != {"name", "email"}:
                    raise ValueError("an identity is a name and an e-mail address")
                changed.set_identity(identity["name"], identity["email"])
            self._preferences = changed
            self._save()

    def set_theme(self, theme: str) -> None:
        with self._lock:
            self._preferences.set_theme(theme)
            self._save()

    def set_language(self, language: str) -> None:
        with self._lock:
            self._preferences.set_language(language)
            self._save()

    def set_split(self, split: float) -> None:
        with self._lock:
            self._preferences.set_split(split)
            self._save()

    def add_recent(self, folder: str) -> None:
        with self._lock:
            self._preferences.add_recent(folder)
            self._save()

    def remove_recent(self, folder: str) -> None:
        with self._lock:
            self._preferences.remove_recent(folder)
            self._save()

    def position(self, folder: str) -> dict | None:
        return self._preferences.position(folder)

    def set_position(self, folder: str, book: str, record: str) -> None:
        with self._lock:
            if self._preferences.set_position(folder, book, record):
                self._save()

    def _save(self) -> None:
        self._store.save(self._preferences.to_dict())
