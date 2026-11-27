"""What can go wrong with a request to read or change a book, said in the domain's terms.
The ways in (HTTP, the command line) turn these into their own answers."""
from reviewer.domain.spec import Unsupported

__all__ = ["Conflict", "Invalid", "Unsupported", "Unusable"]


class Conflict(Exception):
    """The transcript changed on disk since the caller loaded it."""


class Invalid(Exception):
    """The requested change is not allowed."""


class Unusable(Exception):
    """A document whose file is whole but whose record or part ids are missing or
    repeated: an edit could land on the wrong record, so the app neither opens nor
    writes it. `reason` names the cause for the page, which says it in its own words."""

    reason = "ids"

    def __init__(self):
        super().__init__("record ids are missing or repeated: run check_books.py")
