"""What the use cases of a book's repository refuse with, apart from the domain's errors:
shared by syncing.py, publishing.py and downloads.py."""
from reviewer.application.repository import RepositoryError

BAD_ANSWER = "the repository answered something this app cannot use"
# A sync file this app cannot read (damaged, or a newer app's): a link to some repository.
UNREADABLE_LINK = "this folder holds a link to a repository that this app cannot read"


class Refused(Exception):
    """A request that cannot be done in the book's (or the folder's) present state: `message`,
    fixed English for the page, and anything more it should know in `extra`."""

    def __init__(self, message: str, **extra):
        super().__init__(message)
        self.message = message
        self.extra = extra


def unreadable_link() -> Refused:
    return Refused(UNREADABLE_LINK, code="unreadable_link")


def bad_answer() -> RepositoryError:
    """An answer of the protocol's shape that the rules cannot take (older than the base, a
    record in a part the book lacks, a different number of results, an id that cannot name
    a file, ...)."""
    return RepositoryError("bad_answer", BAD_ANSWER)
