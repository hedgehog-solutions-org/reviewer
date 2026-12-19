"""What the app has open: one folder of books at a time, or none (the home screen)."""
from collections.abc import Callable
from pathlib import Path

from reviewer.application.library import Library
from reviewer.application.ports import Folders
from reviewer.application.settings import Settings
from reviewer.domain.errors import Invalid
from reviewer.version import SPEC, VERSION

NO_FOLDER = "no folder open"

LibraryFactory = Callable[[Path], Library]


class Session:
    def __init__(self, settings: Settings, open_library: LibraryFactory, folders: Folders,
                 desktop: bool = False, opened: Callable[[Library], None] | None = None, updates: bool = False):
        """`opened` is given each library opened, before it is shown: what is to be put right
        in its books first (a publication cut short) is its business, not the session's.
        `updates` says that the page may ask for a newer release (/api/update)."""
        self.settings = settings
        self.desktop = desktop  # running inside the app window, where the folder dialog exists
        self.updates = updates
        self.library: Library | None = None
        self._open_library = open_library
        self._folders = folders
        self._opened = opened

    def open(self, folder: str) -> None:
        """Open `folder` in place of the current one; on Invalid the current one stays."""
        path = self._folders.resolve(folder)
        if path is None:
            raise Invalid("That folder no longer exists.")
        try:
            library = self._open_library(path)
        except OSError:
            raise Invalid("That folder cannot be read.") from None
        if not library.folders:
            raise Invalid("No transcript in this folder or in any folder beneath it.")
        if self._opened is not None:
            self._opened(library)
        self.library = library
        self.settings.add_recent(str(library.root))

    def close(self) -> None:
        self.library = None

    def set_position(self, book: str, record: str) -> None:
        """Remember the book (by its name in the list) and the record (by its id) the
        reviewer is on."""
        library = self.library
        if library is None:
            raise Invalid(NO_FOLDER)
        if not isinstance(book, str) or book not in library.book_names():
            raise Invalid("no such book")
        if not isinstance(record, str) or not record:
            raise Invalid(f"no record {record!r}")
        self.settings.set_position(str(library.root), book, record)

    def position(self) -> dict | None:
        """The remembered place in the open folder: {"book": name, "record": id}."""
        library = self.library
        return self.settings.position(str(library.root)) if library else None

    def state(self) -> dict:
        library = self.library
        recent = [{"path": folder, "name": Path(folder).name or folder, "exists": self._folders.exists(folder)}
                  for folder in self.settings.recent]
        return {
            "folder": str(library.root) if library else None,
            "name": (library.root.name or str(library.root)) if library else None,
            "position": self.position(),
            "theme": self.settings.theme,
            "language": self.settings.language,
            "split": self.settings.split,
            "identity": self.settings.identity,
            "version": VERSION,
            "spec": SPEC,
            "desktop": self.desktop,
            "updates": self.updates,
            "recent": recent,
        }
