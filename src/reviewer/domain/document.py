"""A transcript (a parsed t.json): what the app needs of its shape, how to find its
parts and records, and the edits a reviewer can make to it.

Edits keep the key order of the Genealogical Document Spec; keys it does not know (x-…)
go last.
"""
from reviewer.domain.errors import Invalid, Unusable
from reviewer.domain.markers import count_issues
from reviewer.vendor.gds_validate import BOOK_ORDER, PART_ORDER, RECORD_ORDER

# draft: read by machine, not yet checked by a person; done: checked against the scans.
STATUSES = ("draft", "done")
RECORD_KEYS = ("no", "date")  # the record's own values a reviewer edits; the rest are fields.
FIELD_PREFIX = "fields."


def is_id(value) -> bool:
    return isinstance(value, str) and bool(value)


def check_shape(book) -> None:
    """Raise TypeError unless `book` is a document of the spec in the shape the app
    edits, and Unusable unless its parts' ids, and their records' ids, can serve as
    addresses. Not the validator: only what the app needs to edit safely."""
    if not isinstance(book, dict) or "spec" not in book or "parts" not in book:
        raise TypeError("a document has a spec version and parts")
    parts = book["parts"]
    if not isinstance(parts, list) or not all(isinstance(part, dict) for part in parts):
        raise TypeError("parts must be a list of objects")
    part_ids = [part.get("id") for part in parts]
    record_ids = []
    for part in parts:
        if not isinstance(part.get("fields"), list) or not isinstance(part.get("records"), list) \
                or not all(isinstance(record, dict) for record in part["records"]):
            raise TypeError("a part's fields and records must be lists")
        if not all(isinstance(field, dict) and isinstance(field.get("key"), str) for field in part["fields"]):
            raise TypeError("a field must be an object with a key")
        if not all(isinstance(record.get("fields", {}), dict) for record in part["records"]):
            raise TypeError("a record's fields must be an object")
        record_ids += [record.get("id") for record in part["records"]]
    for ids in (part_ids, record_ids):
        if not all(is_id(i) for i in ids) or len(set(ids)) != len(ids):
            raise Unusable()


def all_records(book: dict) -> list[tuple[dict, dict]]:
    """(part, record) for every record of the book, through the parts in file order."""
    return [(part, record) for part in book["parts"] for record in part["records"]]


def record_ids(book: dict) -> list[str]:
    return [record["id"] for _, record in all_records(book)]


def find_part(book: dict, part_id) -> dict:
    for part in book["parts"]:
        if is_id(part_id) and part["id"] == part_id:
            return part
    raise Invalid(f"no part {part_id!r}")


def find_record(book: dict, record_id) -> tuple[dict, dict]:
    """The record of that id and the part it is in."""
    for part, record in all_records(book):
        if is_id(record_id) and record["id"] == record_id:
            return part, record
    raise Invalid(f"no record {record_id!r}")


def reorder(target: dict, order: list[str]) -> None:
    """Put the keys of `target` in `order` (unknown keys keep their place at the end)."""
    items = sorted(target.items(), key=lambda kv: order.index(kv[0]) if kv[0] in order else len(order))
    target.clear()
    target.update(items)


def record_issues(record: dict) -> int:
    values = [record.get("no", ""), record.get("date", "")]
    fields = record.get("fields", {})
    values += list(fields.values()) if isinstance(fields, dict) else []
    return sum(count_issues(v) for v in values if isinstance(v, str))


def book_issues(book: dict) -> int:
    return sum(record_issues(record) for _, record in all_records(book))


def part_status(part: dict) -> str:
    """A part without a known status is a draft."""
    return part["status"] if part.get("status") in STATUSES else "draft"


def edit_value(book: dict, record_id, key, value, today: str) -> bool:
    """Write one value of the record whose id is `record_id`. `key` is "no", "date" or
    "fields.<key>"; whitespace runs become one space, and an empty value takes the key
    away. True when the text changed: a changed reading moves the book's updatedAt (and
    gives it a createdAt if it has none) to `today`; saving the same text does not."""
    part, found = find_record(book, record_id)
    if not isinstance(value, str):
        raise Invalid("value must be text")
    value = " ".join(value.split())

    if key in RECORD_KEYS:
        target, name, order = found, key, RECORD_ORDER
    elif isinstance(key, str) and key.startswith(FIELD_PREFIX):
        name = key[len(FIELD_PREFIX):]
        declared = [f["key"] for f in part["fields"]]
        if name not in declared:
            raise Invalid(f"field {name!r} is not declared in this part")
        if not value and name == declared[0]:
            raise Invalid("the first field of a record cannot be empty")
        target, order = found.setdefault("fields", {}), declared
    else:
        raise Invalid(f"cannot edit {key!r}")

    changed = target.get(name, "") != value
    if value:
        added = name not in target
        target[name] = value
        if added:
            reorder(target, order)
    else:
        target.pop(name, None)
    reorder(found, RECORD_ORDER)
    if changed:
        book["updatedAt"] = today
        book.setdefault("createdAt", book["updatedAt"])
        reorder(book, BOOK_ORDER)
    return changed


def set_part_status(book: dict, part_id, status) -> bool:
    """Mark one part as a draft or as done; True when that changed anything. It is a
    statement about the review, not a reading, so updatedAt stays."""
    found = find_part(book, part_id)
    if status not in STATUSES:
        raise Invalid(f"status must be one of: {', '.join(STATUSES)}")
    if found.get("status") == status:
        return False
    found["status"] = status
    reorder(found, PART_ORDER)
    return True
