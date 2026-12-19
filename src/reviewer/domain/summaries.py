"""A repository's word on its books and records, as its searches list them (the protocol's
BookSummary and RecordHit), checked before the page is given it: the page shows them as they
come, so each entry is the protocol's keys only, each of its kind, and an entry that is not one
is left out. A hit's last line and its `written` line carry the account's e-mail when there is
one: the repository makes it public. The same goes for the places and archives it counts, and the
archive reference of a book is made here ("The archive reference" of the protocol)."""
import copy

TEXT_KEYS = ("id", "title", "place", "description", "descriptionReview", "uploader", "updatedAt")
NUMBER_KEYS = ("yearFrom", "yearTo", "revision", "records", "accepted")
ARCHIVE_KEYS = ("name", "fonds", "inventory", "file")
REFERENCE_KEYS = ("fonds", "inventory", "file")
LAST_KEYS = ("at", "by", "action")
HIT_RECORD_TEXT = ("type", "no", "date")


def _is_number(value) -> bool:
    return isinstance(value, int) and not isinstance(value, bool)


def _is_text(value) -> bool:
    return isinstance(value, str) and bool(value)


def _is_count(value) -> bool:
    return _is_number(value) and value >= 0


def _archive(archive) -> dict | None:
    if not isinstance(archive, dict) or not isinstance(archive.get("name"), str) \
            or not all(isinstance(archive[key], str) for key in ARCHIVE_KEYS if key in archive):
        return None
    return {key: archive[key] for key in ARCHIVE_KEYS if key in archive}


def archive_reference(archive) -> str | None:
    """The archive reference of an `archive` object: its `fonds`, `inventory` and `file` that it has,
    in this order, with `-` between (`193-2-187`; `88/689/0/-/19` when the whole reference is in
    one of the three); None when it has none of them, or `archive` is not an object."""
    if not isinstance(archive, dict):
        return None
    parts = [archive[key] for key in REFERENCE_KEYS if isinstance(archive.get(key), str) and archive[key].strip()]
    return "-".join(parts) or None


def book_summary(entry) -> dict | None:
    """The BookSummary `entry` is, with only the protocol's keys; None when it is not one."""
    if not isinstance(entry, dict) or not _is_text(entry.get("id")):
        return None
    if not all(isinstance(entry.get(key), str) for key in TEXT_KEYS) \
            or not all(_is_number(entry.get(key)) for key in NUMBER_KEYS):
        return None
    found = {key: entry[key] for key in TEXT_KEYS + NUMBER_KEYS}
    if "archive" in entry:  # the one key left out when the document has none
        archive = _archive(entry["archive"])
        if archive is None:
            return None
        found["archive"] = archive
    return copy.deepcopy(found)


def book_summaries(entries: list) -> list[dict]:
    """The entries of `entries` that are BookSummaries, in their order."""
    return [summary for summary in map(book_summary, entries) if summary is not None]


def _line(value) -> dict | None:
    """A last line or a `written` line as the sync state keeps it: {"at", "by", "action"} and the
    account's `email` when it is text; None when it is not one."""
    if not isinstance(value, dict) or not all(isinstance(value.get(key), str) for key in LAST_KEYS):
        return None
    return {key: value[key] for key in LAST_KEYS} | ({"email": value["email"]} if isinstance(value.get("email"), str) else {})


def _label(value) -> bool:
    """A field's label: text, or text by language."""
    return isinstance(value, str) or (isinstance(value, dict) and all(isinstance(k, str) and isinstance(v, str)
                                                                      for k, v in value.items()))


def record_hit(entry) -> dict | None:
    """The RecordHit `entry` is, with only the protocol's keys; None when it is not one. Its
    `written` line is kept when it is one, left out when not."""
    if not isinstance(entry, dict):
        return None
    book, part, record, values = entry.get("book"), entry.get("part"), entry.get("record"), entry.get("values")
    last, review = entry.get("last"), entry.get("review")
    if not isinstance(book, dict) or not _is_text(book.get("id")) or not isinstance(book.get("title"), str) \
            or not isinstance(book.get("place"), str) or not _is_number(book.get("yearFrom")) \
            or not _is_number(book.get("yearTo")):
        return None
    if not isinstance(part, dict) or not _is_text(part.get("id")) or not isinstance(part.get("title"), str):
        return None
    if not isinstance(record, dict) or not _is_text(record.get("id")) \
            or not all(isinstance(record[key], str) for key in HIT_RECORD_TEXT if key in record) \
            or ("year" in record and not _is_number(record["year"])):
        return None
    if not isinstance(values, list) or not all(isinstance(v, dict) and isinstance(v.get("key"), str)
                                               and _label(v.get("label")) and isinstance(v.get("value"), str)
                                               for v in values):
        return None
    if not isinstance(review, str) or _line(last) is None:
        return None
    found_book = {key: book[key] for key in ("id", "title", "place", "yearFrom", "yearTo")}
    if "archive" in book:
        archive = _archive(book["archive"])
        if archive is None:
            return None
        found_book["archive"] = archive
    written = _line(entry.get("written"))
    return copy.deepcopy({
        "book": found_book, "part": {"id": part["id"], "title": part["title"]},
        "record": {key: record[key] for key in ("id", "type", "year", "no", "date") if key in record},
        "values": [{"key": v["key"], "label": v["label"], "value": v["value"]} for v in values],
        "review": review, "last": _line(last)} | ({"written": written} if written else {}))


def record_hits(entries: list) -> list[dict]:
    """The entries of `entries` that are RecordHits, in their order."""
    return [hit for hit in map(record_hit, entries) if hit is not None]


def place_counts(entries: list) -> list[dict]:
    """The entries of `entries` that are a place with the number of its books, {place, books}, in their order."""
    return [{"place": entry["place"], "books": entry["books"]} for entry in entries
            if isinstance(entry, dict) and _is_text(entry.get("place")) and _is_count(entry.get("books"))]


def archive_counts(entries: list) -> list[dict]:
    """The entries of `entries` that are an archive with the number of its books, {name, books}, in their order."""
    return [{"name": entry["name"], "books": entry["books"]} for entry in entries
            if isinstance(entry, dict) and _is_text(entry.get("name")) and _is_count(entry.get("books"))]
