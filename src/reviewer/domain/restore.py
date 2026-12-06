"""Putting the base back into a document: what an undo, or the choice of the repository's side
of a conflict, makes of one record, of a part's status or of the description; and an own
rejected record's text, once read, put back where the base places it. Pure."""
import copy

from reviewer.domain.changes import definition_keys, equal_records, header_keys
from reviewer.domain.document import reorder
from reviewer.domain.errors import Invalid
from reviewer.domain.pull import Pulled
from reviewer.domain.sync import STALE_TEXT, SyncState, is_own
from reviewer.vendor.gds_validate import BOOK_ORDER, PART_ORDER, RECORD_ORDER

NO_PART = "the part this record belongs in is not in the book"


def own_rejected(entry, account: str | None) -> bool:
    return account is not None and isinstance(entry.author, dict) and entry.author.get("id") == account


def _wants_text(entry, account: str) -> bool:
    """Whether an own rejected record's text is not known to the copy, or may be stale."""
    return own_rejected(entry, account) and (entry.content is None or entry.extra.get(STALE_TEXT) is True)


def lacking(state: SyncState, account: str) -> bool:
    return any(_wants_text(entry, account) for entry in state.rejected.values())


def fill_rejected(pulled: Pulled, rows: list[dict], account: str) -> list[str]:
    """Give the own rejected records whose text the copy lacks the text the repository keeps
    for their author (`rows`, of `GET …/records?review=rejected`), and put each that is not in
    the document back in its part, at its place: an own rejected record stays to be reworked.
    One whose kept text may be stale takes the text read, and so does its record in the
    document when it was not changed here. The ids of the records put back."""
    by_id = {row.get("id"): row for row in rows}
    positions = {i: (b.part, b.position) for i, b in pulled.state.records.items()} \
        | {i: (r.part, r.position) for i, r in pulled.state.rejected.items()}
    restored = []
    for record_id, entry in pulled.state.rejected.items():
        row = by_id.get(record_id)
        content = row.get("content") if isinstance(row, dict) else None
        if not _wants_text(entry, account) or not isinstance(content, dict) \
                or content.get("id") != record_id or row.get("version") != entry.version:
            continue
        old = entry.content
        entry.content = copy.deepcopy(content)
        entry.extra.pop(STALE_TEXT, None)
        record = copy.deepcopy(content)
        reorder(record, RECORD_ORDER)
        where = find(pulled.book, record_id)
        if where is not None:
            if old is not None and equal_records(where[0]["records"][where[1]], old):
                where[0]["records"][where[1]] = record  # not changed here: it follows the text rejected
            continue
        part = next((p for p in pulled.book["parts"] if p["id"] == entry.part), None)
        if old is not None or part is None:
            continue  # taken out here: that stays a change of its own
        part["records"].insert(place_index(part, positions, entry.part, entry.position, record_id), record)
        restored.append(record_id)
    return restored


def place_index(part: dict, positions: dict, part_id: str, position, record_id: str) -> int:
    """Where in `part` a record of base `position` goes: before the first record the base places
    after it, else at the end."""
    return next((i for i, r in enumerate(part["records"]) if r["id"] != record_id and r["id"] in positions
                 and positions[r["id"]][0] == part_id and positions[r["id"]][1] > position), len(part["records"]))


def find(book: dict, record_id) -> tuple[dict, int] | None:
    for part in book["parts"]:
        for index, record in enumerate(part["records"]):
            if record["id"] == record_id:
                return part, index
    return None


def _sent_text(state: SyncState, record_id: str) -> tuple[str, str | None, dict] | None:
    """(kind, part or None, content) of the last edit or add of `record_id` sent and not
    confirmed yet (noted in `unconfirmed`); None when there is none."""
    found = None
    for note in state.unconfirmed:
        if note["kind"] in ("edit", "add") and note["record"] == record_id and isinstance(note["content"], dict):
            found = (note["kind"], note["part"], note["content"])
    return found


def _restore_sent(book: dict, record_id: str, part_id: str, content: dict) -> bool:
    """Make the record `record_id` what was sent of it to the part `part_id` (an add, or a move):
    where it is when it is in that part, else at the part's end. False when it already is."""
    target = next((p for p in book["parts"] if p["id"] == part_id), None)
    if target is None:
        raise Invalid(NO_PART)
    where = find(book, record_id)
    restored = copy.deepcopy(content)
    reorder(restored, RECORD_ORDER)
    if where is not None and where[0] is target:
        if equal_records(target["records"][where[1]], content):
            return False
        target["records"][where[1]] = restored
        return True
    if where is not None:
        where[0]["records"].pop(where[1])
    target["records"].append(restored)
    return True


def restore(book: dict, state: SyncState, record_id, account: str | None = None, as_sent: bool = False) -> bool:
    """Make the record `record_id` of `book` what the base has: its content, in its part at its
    place among the records the base holds there (an own rejected record: the text this copy
    kept of it); no record when the base has none. `as_sent`: a record whose edit or add was
    sent and is not confirmed yet, and that the repository applies (an add, a change of the
    acting `account`'s own record), may be the repository's text already: it gets what was
    sent, and an add stays, as sent. False when it already is (or the id is nobody's)."""
    if not isinstance(record_id, str):
        return False
    base = state.records.get(record_id)
    rejected = state.rejected.get(record_id)
    sent = _sent_text(state, record_id) if as_sent else None
    applies = sent is not None and (sent[0] == "add" or (base is not None and is_own(base.review, account))
                                    or (base is None and rejected is not None and own_rejected(rejected, account)))
    sent = sent if applies else None
    if sent is not None and (sent[0] == "add" or sent[1] is not None):
        return _restore_sent(book, record_id, sent[1], sent[2])
    if sent is not None and base is not None:
        part_id, position, content = base.part, base.position, sent[2]
    elif sent is not None and rejected is not None:
        part_id, position, content = rejected.part, rejected.position, sent[2]
    elif base is not None:
        part_id, position, content = base.part, base.position, base.content
    elif rejected is not None and rejected.content is not None:
        part_id, position, content = rejected.part, rejected.position, rejected.content
    else:
        part_id = position = content = None
    where = find(book, record_id)
    if part_id is None:
        if where is None:
            return False
        where[0]["records"].pop(where[1])
        return True
    target = next((p for p in book["parts"] if p["id"] == part_id), None)
    if target is None:
        raise Invalid(NO_PART)
    positions = {i: (b.part, b.position) for i, b in state.records.items()} \
        | {i: (r.part, r.position) for i, r in state.rejected.items() if r.content is not None}
    if where is not None and where[0] is target and equal_records(target["records"][where[1]], content):
        others = {"records": [r for r in target["records"] if r["id"] != record_id]}
        if place_index(others, positions, part_id, position, record_id) == where[1]:
            return False  # its text, and its place among the base's records
    if where is not None:
        where[0]["records"].pop(where[1])
    restored = copy.deepcopy(content)
    reorder(restored, RECORD_ORDER)
    # Before the first record the base places after it: a local add stays after the record it follows.
    target["records"].insert(place_index(target, positions, part_id, position, record_id), restored)
    return True


def restore_description(book: dict, state: SyncState) -> bool:
    """Give the header and the parts' definitions the base's values where they differ (a key
    the base lacks goes), the parts the base has back (empty, with their base status) and in
    its order, and take out a part added here while it holds no record (one that does stays,
    after the base's). The records and the statuses stay. False when nothing differs."""
    keys = header_keys(book, state.header)
    for key in keys:
        if key in state.header:
            book[key] = copy.deepcopy(state.header[key])
        else:
            del book[key]
    changed = bool(keys)
    base_parts = {part["id"]: part for part in state.parts}
    mine = {part["id"]: part for part in book["parts"]}
    for part in book["parts"]:
        base = base_parts.get(part["id"])
        for key in definition_keys(part, base) if base is not None else []:
            changed = True
            if key in base:
                part[key] = copy.deepcopy(base[key])
            else:
                del part[key]
        reorder(part, PART_ORDER)
    for part_id, base in base_parts.items():
        if part_id not in mine:
            part = copy.deepcopy(base) | {"records": []}
            reorder(part, PART_ORDER)
            mine[part_id] = part
    kept = [part["id"] for part in book["parts"] if part["id"] not in base_parts and part["records"]]
    order = list(base_parts) + kept
    if [part["id"] for part in book["parts"]] != order:
        changed = True
    book["parts"] = [mine[part_id] for part_id in order]
    reorder(book, BOOK_ORDER)
    return changed


def restore_status(book: dict, state: SyncState, part_id) -> bool:
    """Give the part `part_id` its base status; False when it has it (or no such part)."""
    part = next((p for p in book["parts"] if p["id"] == part_id), None)
    base = next((p for p in state.parts if p["id"] == part_id), None)
    if part is None or base is None or part.get("status") == base["status"]:
        return False
    part["status"] = base["status"]
    reorder(part, PART_ORDER)
    return True
