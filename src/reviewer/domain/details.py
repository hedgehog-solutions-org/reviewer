"""A book's details: what the details form shows and edits of a document (its header but
what the document keeps its own of, and each part's title, place and years), and how an
edit of them is written into a document.

The rest of a document (its records, its parts' fields and statuses, its extension keys)
is never touched here; whether the result is a valid document is the validator's to say.
"""
import copy
import re

from reviewer.domain.document import reorder
from reviewer.vendor.gds_validate import ARCHIVE_ORDER, BOOK_ORDER, PART_ORDER

# The book's keys the form edits, in the spec's order.
HEADER_KEYS = ("place", "archive", "title", "description", "yearFrom", "yearTo", "language",
               "authors", "license", "licenseUrl", "scanSource")
# A part's keys the form edits; its fields are shown, not edited.
PART_KEYS = ("title", "place", "yearFrom", "yearTo")
# The book's keys the form shows and never writes.
READ_ONLY_KEYS = ("spec", "id", "createdAt", "updatedAt", "generator")

UNKNOWN_HEADER_KEY = "the details name a key the form does not edit"
UNKNOWN_PART = "the details name a part the book does not have"
UNKNOWN_PART_KEY = "the details name a key of a part the form does not edit"
UNWRITABLE = "the details hold a character that cannot be written"
CONTROL = "the details hold a control character"
TOO_LONG = "a value of the details is too long"

TEXT_MAX = 2000  # characters of one text value
LONG_TEXT_MAX = 20000  # of a value that is prose: the book's description
LONG_TEXT_KEYS = ("description",)
CONTROL_CHARACTERS = re.compile(r"[\x00-\x08\x0b-\x1f]")  # C0 but tab and newline


def _texts(value):
    """Every text in `value`, keys of objects included, however deep."""
    if isinstance(value, str):
        yield value
    elif isinstance(value, dict):
        for key, inner in value.items():
            yield from _texts(key)
            yield from _texts(inner)
    elif isinstance(value, list):
        for inner in value:
            yield from _texts(inner)


def _newlines(value):
    """`value` with every carriage return (CR LF, or a lone CR) in its texts a newline: text
    pasted from elsewhere holds them, and a form's fields do not show them. A copy."""
    if isinstance(value, str):
        return value.replace("\r\n", "\n").replace("\r", "\n")
    if isinstance(value, dict):
        return {key: _newlines(inner) for key, inner in value.items()}
    if isinstance(value, list):
        return [_newlines(inner) for inner in value]
    return value


def _check_text(value, limit: int) -> None:
    """ValueError unless every text in `value` can be written as UTF-8 (no lone surrogate), has no
    control character but tab and newline, and is at most `limit` characters long."""
    for text in _texts(value):
        try:
            text.encode("utf-8")
        except UnicodeEncodeError:
            raise ValueError(UNWRITABLE) from None
        if CONTROL_CHARACTERS.search(text):
            raise ValueError(CONTROL)
        if len(text) > limit:
            raise ValueError(TOO_LONG)


def details_of(book: dict) -> dict:
    """{header, parts, readOnly}: the keys of HEADER_KEYS the book has; each part's id, the keys
    of PART_KEYS it has and its fields; the keys of READ_ONLY_KEYS it has. Shares nothing with
    `book`."""
    parts = [{"id": part["id"]} | {key: part[key] for key in PART_KEYS if key in part}
             | {"fields": part["fields"]} for part in book["parts"]]
    return copy.deepcopy({
        "header": {key: book[key] for key in HEADER_KEYS if key in book},
        "parts": parts,
        "readOnly": {key: book[key] for key in READ_ONLY_KEYS if key in book},
    })


def _set_keys(target: dict, given: dict, keys: tuple) -> None:
    """Each of `keys` from `given`, or taken away when `given` leaves it out."""
    for key in keys:
        if key in given:
            target[key] = copy.deepcopy(given[key])
        else:
            target.pop(key, None)


def with_details(book: dict, header: dict, parts: dict[str, dict]) -> dict:
    """A new document: `book` with each key of HEADER_KEYS set from `header` (removed when
    `header` leaves it out), and each part named in `parts` given its PART_KEYS likewise; a
    part not named is unchanged. Every other key (the read-only ones, the parts' statuses,
    fields and records, the x- keys) stays, and the keys come in the spec's order. Neither
    argument is changed, and the result shares nothing with them.

    ValueError for a key of `header` outside HEADER_KEYS, a part id the book lacks, or a key
    of a part outside PART_KEYS; and for a text given that cannot be written as UTF-8, holds a
    control character but tab and newline, or is longer than TEXT_MAX (LONG_TEXT_MAX for the
    description). A carriage return is a newline (CR LF one newline) before that is checked."""
    if any(key not in HEADER_KEYS for key in header):
        raise ValueError(UNKNOWN_HEADER_KEY)
    ids = {part["id"] for part in book["parts"]}
    if any(part_id not in ids for part_id in parts):
        raise ValueError(UNKNOWN_PART)
    if any(key not in PART_KEYS for given in parts.values() for key in given):
        raise ValueError(UNKNOWN_PART_KEY)
    header = _newlines(header)
    parts = _newlines(parts)
    for key, value in header.items():
        _check_text(value, LONG_TEXT_MAX if key in LONG_TEXT_KEYS else TEXT_MAX)
    _check_text(list(parts.values()), TEXT_MAX)

    new = copy.deepcopy(book)
    _set_keys(new, header, HEADER_KEYS)
    if isinstance(new.get("archive"), dict):
        reorder(new["archive"], ARCHIVE_ORDER)
    for part in new["parts"]:
        if part["id"] in parts:
            _set_keys(part, parts[part["id"]], PART_KEYS)
            reorder(part, PART_ORDER)
    reorder(new, BOOK_ORDER)
    return new
