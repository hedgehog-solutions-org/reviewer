"""What a search asks besides its text, as one checked value: how close a word must be, the types
of records, the years, the place, the archive and its reference. A repository is sent it as the
protocol's parameters (`GET /v1/books`, `GET /v1/records`) and this computer's books are searched
by it alike, so that one request means the same everywhere. Whatever a person types is checked
here, before anything is asked.
"""
from dataclasses import dataclass

from reviewer.domain.errors import Invalid
from reviewer.domain.search_fit import DEFAULT_MATCH, MATCHES

RECORD_TYPES = ("birth", "marriage", "death", "other")
FIRST_YEAR, LAST_YEAR = 1, 9999
MOST_TEXT = 200  # characters of a place, an archive or a reference, after trimming
BAD_MATCH = "the match must be 100, 90, 75, 50 or 30"
BAD_TYPE = "the type must be one or more of birth, marriage, death and other, with commas between"
BAD_YEAR = "a year must be a whole number from 1 to 9999"
BAD_TEXT = "the text of a filter cannot be read"
TEXT_TOO_LONG = "the place, the archive and the reference are at most 200 characters"


@dataclass(frozen=True)
class SearchFilters:
    """`match` is one of search_fit.MATCHES; `types` the record types wanted (in the order of
    RECORD_TYPES; none: any); `year_from` and `year_to` the years wanted, either may be None; `place`,
    `archive` and `reference` trimmed texts, empty for no filter."""

    match: int = DEFAULT_MATCH
    types: tuple[str, ...] = ()
    year_from: int | None = None
    year_to: int | None = None
    place: str = ""
    archive: str = ""
    reference: str = ""

    def params(self, records: bool = True) -> dict:
        """The protocol's query parameters these stand for, those that are given only (`match` when it is
        not 100): `match`, `type` (a list with commas), `yearFrom`, `yearTo`, `place`, `archiveName` and
        `reference`. The archive is sent as `archiveName`: the archive's name, whatever the reference.
        `records` False leaves `type` out, as a search of books does."""
        found = {"match": self.match if self.match != DEFAULT_MATCH else None,
                 "type": ",".join(self.types) if records else None,
                 "yearFrom": self.year_from, "yearTo": self.year_to,
                 "place": self.place, "archiveName": self.archive, "reference": self.reference}
        return {key: value for key, value in found.items() if value not in (None, "")}


def search_filters(match=None, types=None, year_from=None, year_to=None, place=None, archive=None,
                   reference=None) -> SearchFilters:
    """The filters of a search from what was asked: each of them left out (None, or empty text) or
    given as the query gives it (text) or as a number. `types` is text with commas or a list of
    texts. Invalid, with a short sentence, for a value that is none of the kind it should be, and for
    a place, an archive or a reference of more than 200 characters."""
    return SearchFilters(_match(match), _types(types), _year(year_from), _year(year_to),
                         _text(place), _text(archive), _text(reference))


def _match(value) -> int:
    if value is None or (isinstance(value, str) and not value.strip()):
        return DEFAULT_MATCH
    number = value.strip() if isinstance(value, str) else value
    for match in MATCHES:
        if (type(number) is int and number == match) or number == str(match):
            return match
    raise Invalid(BAD_MATCH)


def _types(value) -> tuple[str, ...]:
    if value is None:
        return ()
    if isinstance(value, str):
        value = value.strip()
        pieces = value.split(",") if value else []
    elif isinstance(value, (list, tuple)):
        pieces = list(value)
    else:
        raise Invalid(BAD_TYPE)
    if not all(isinstance(piece, str) and piece.strip() in RECORD_TYPES for piece in pieces):
        raise Invalid(BAD_TYPE)
    named = {piece.strip() for piece in pieces}
    return tuple(kind for kind in RECORD_TYPES if kind in named)


def _year(value) -> int | None:
    if value is None or (isinstance(value, str) and not value.strip()):
        return None
    if isinstance(value, str):
        text = value.strip()
        number = int(text) if text.isascii() and text.isdigit() and len(text) <= 9 else None
    else:
        number = value if isinstance(value, int) and not isinstance(value, bool) else None
    if number is None or not FIRST_YEAR <= number <= LAST_YEAR:
        raise Invalid(BAD_YEAR)
    return number


def _text(value) -> str:
    if value is None:
        return ""
    if not isinstance(value, str) or any(0xD800 <= ord(c) <= 0xDFFF for c in value):
        raise Invalid(BAD_TEXT)
    text = value.strip()
    if len(text) > MOST_TEXT:
        raise Invalid(TEXT_TOO_LONG)
    return text
