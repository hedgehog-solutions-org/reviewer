"""A book on this computer as a search lists it, and which of its records a search for a name
finds: the same words a repository's searches use (the protocol's BookSummary and RecordHit,
and its "Record search"), so that the page shows a local book and a repository's alike. Pure.

A book is found by a text (the protocol's "Book search") when every term of the text, split at
white space, is found in it: held by its title, place, description, archive name or archive
reference, whatever the case, or, when it has no digit, made of words that fit words of its title,
place or description at the `match` (`search_fit`), both folded as `search_fold` folds them. A
record is found by the words of a search when every one of them fits a word of its filled fields at
the `match`. Either is narrowed by what the searches filter by: the place, the years, the archive
and its reference, and a record by its type. The years are a book's own for a book, and for a record
its own year, or its book's years when it has none; the place, the archive and its reference are the
book's alone. All of it follows the protocol's `GET /v1/books` and
`GET /v1/records`; a repository does the same with its books.
"""
import copy
from typing import NamedTuple

from reviewer.domain import search_fit, search_fold
from reviewer.domain.summaries import ARCHIVE_KEYS, archive_reference

MOST_HITS = 200  # as many as a repository gives for one search
BOOK_TEXT = ("title", "place", "description")
RECORD_KEYS = ("type", "year", "no", "date")
NAMED_TYPES = ("birth", "marriage", "death")  # any other type, or none, is `other`
FIRST_YEAR, LAST_YEAR = 1, 9999  # the ends of the years a book may reach, for a book with one of its years only


class Row(NamedTuple):
    """A record as a search keeps it: `part` ({id, title}) and `labels` (field key -> label) are
    shared by every record of the part, `record` is {id} with the type, year, no and date it has,
    `fields` the (key, value) of its filled fields in its part's field order, `words` the distinct
    folded words of them all and `starts` the first two letters of each of those that has two."""

    part: dict
    record: dict
    labels: dict
    fields: tuple[tuple[str, str], ...]
    words: tuple[str, ...]
    starts: frozenset[str]


class Asked(NamedTuple):
    """A word of a search with what is worked out of it once: the word, the edits it allows at the
    `match` (0 with a digit in it) and the first two letters a word must have to fit it."""

    word: str
    limit: int
    start: str


def _is_number(value) -> bool:
    return isinstance(value, int) and not isinstance(value, bool)


def _text(value) -> str:
    return value if isinstance(value, str) else ""


def summary(book: dict, name: str) -> dict:
    """{title, place, description, records} and, where the document has them, yearFrom, yearTo
    and archive: the book as a list of books shows it. `name` stands for a title it lacks. An archive
    whose name is empty or only white space is no archive."""
    found = {"title": _text(book.get("title")) or name, "place": _text(book.get("place")),
             "description": _text(book.get("description")),
             "records": sum(len(part["records"]) for part in book["parts"])}
    found |= {key: book[key] for key in ("yearFrom", "yearTo") if _is_number(book.get(key))}
    archive = book.get("archive")
    if isinstance(archive, dict) and isinstance(archive.get("name"), str) and archive["name"].strip() \
            and all(isinstance(archive[key], str) for key in ARCHIVE_KEYS if key in archive):
        found["archive"] = {key: archive[key] for key in ARCHIVE_KEYS if key in archive}
    return found


def book_words(found: dict) -> list[str]:
    """The folded words of the title, place and description of the summary `found`: what a book is
    found by when a word of a search only fits."""
    return [word for key in BOOK_TEXT for word in search_fold.fold(found[key]).split(" ") if word]


def book_terms(text: str) -> list[tuple[str, list[str] | None]]:
    """The terms of a search for books, `text` split at white space, each as (the term in lower case,
    its folded words of two letters or digits or more; None when the term has a digit in it or has
    no such word, as then it is looked for as it is written only)."""
    terms = []
    for term in text.split():
        asked = search_fold.words(term)
        terms.append((term.lower(), None if search_fit.has_digit(term) or not asked else asked))
    return terms


def holds(found: dict, words: list[str], terms: list[tuple[str, list[str] | None]],
          match: int = search_fit.DEFAULT_MATCH) -> bool:
    """Whether the book of the summary `found`, whose folded words are `words` (book_words), is one a
    search of `terms` (book_terms) lists, at `match`."""
    texts = [found[key].lower() for key in BOOK_TEXT]
    archive = found.get("archive")
    if archive is not None:
        texts += [archive["name"].lower(), (archive_reference(archive) or "").lower()]
    return all(any(term in text for text in texts)
               or (asked is not None and all(any(search_fit.fits(one, word, match) for word in words) for one in asked))
               for term, asked in terms)


def _reach(found: dict) -> tuple[int, int] | None:
    """The first and the last year the book of the summary `found` reaches into: one it has not is open
    on that side. None when it has neither year, as then it is in no range."""
    first, last = found.get("yearFrom"), found.get("yearTo")
    if first is None and last is None:
        return None
    return FIRST_YEAR if first is None else first, LAST_YEAR if last is None else last


def _in_range(reach: tuple[int, int] | None, year_from: int | None, year_to: int | None) -> bool:
    """Whether the years `reach` (first, last) reach into `year_from` to `year_to`, either of which may be None."""
    return reach is not None and not ((year_from is not None and reach[1] < year_from)
                                      or (year_to is not None and reach[0] > year_to))


def inside(found: dict, place: str = "", year_from: int | None = None, year_to: int | None = None,
           archive: str = "", reference: str = "") -> bool:
    """Whether the book of the summary `found` passes the filters of a search (an empty one is no
    filter): its place holds `place`, both folded; its years reach into `year_from` to `year_to`
    (a book with one of its years is open on the other side, one with neither is in no range); its
    archive is named `archive`; its archive reference holds `reference`, whatever the case."""
    if place and search_fold.fold(place) not in search_fold.fold(found["place"]):
        return False
    if (year_from is not None or year_to is not None) and not _in_range(_reach(found), year_from, year_to):
        return False
    there = found.get("archive")
    if archive and (there is None or there["name"] != archive):
        return False
    return not reference or reference.lower() in (archive_reference(there) or "").lower()


def rows(book: dict) -> list[Row]:
    """Every record of `book` as a search reads it, in the document's order."""
    found = []
    for part in book["parts"]:
        about = {"id": part["id"], "title": _text(part.get("title"))}
        labels = {field["key"]: field.get("label", field["key"]) for field in part["fields"]}
        for record in part["records"]:
            fields = record.get("fields") if isinstance(record.get("fields"), dict) else {}
            filled = tuple((field["key"], fields[field["key"]]) for field in part["fields"]
                           if isinstance(fields.get(field["key"]), str) and fields[field["key"]])
            words = tuple(dict.fromkeys(word for _, value in filled for word in search_fold.fold(value).split(" ") if word))
            shown = {"id": record["id"]} | {key: record[key] for key in RECORD_KEYS
                                            if isinstance(record.get(key), int if key == "year" else str)
                                            and not isinstance(record.get(key), bool)}
            found.append(Row(about, shown, labels, filled, words, frozenset(word[:search_fit.SAME_START] for word in words
                                                                            if len(word) >= search_fit.SAME_START)))
    return found


def shown(row: Row) -> tuple[dict, dict, list[dict]]:
    """(part, record, values) of `row` as a hit gives them, copies that can be handed on: `values` are
    its filled fields in its part's field order, each {key, label, value}."""
    return dict(row.part), dict(row.record), [{"key": key, "label": copy.deepcopy(row.labels[key]), "value": value}
                                               for key, value in row.fields]


def asking(words: list[str], match: int = search_fit.DEFAULT_MATCH) -> tuple[Asked, ...]:
    """The words of a search (folded, of two letters or digits or more) with what is worked out of
    each at `match`, once for the whole search: what `matches` takes."""
    return tuple(Asked(word, search_fit.allowed_edits(word, match), word[:search_fit.SAME_START]) for word in words)


def matches(row: Row, asked: tuple[Asked, ...]) -> bool:
    """Whether every word of `asked` (`asking`) fits a word of the record: the same as `search_fit.fits`
    for each of the record's words, but a record with no word that begins like a word asked for is
    left out with one look."""
    return all(wanted.start in row.starts
               and any(search_fit.fits_within(wanted.word, word, wanted.limit) for word in row.words)
               for wanted in asked)


def of_kind(row: Row, found: dict, types: tuple[str, ...] = (), year_from: int | None = None,
            year_to: int | None = None) -> bool:
    """Whether the record `row` of the book of the summary `found` passes the record filters of a
    search (an empty one is no filter): its type is one of `types` (`other` is any but birth,
    marriage and death, none included), and its year, or its book's years when it has none, lies
    in `year_from` to `year_to`."""
    kind = row.record.get("type")
    if types and (kind if kind in NAMED_TYPES else "other") not in types:
        return False
    if year_from is None and year_to is None:
        return True
    year = row.record.get("year")
    return _in_range((year, year) if year is not None else _reach(found), year_from, year_to)
