"""What a reader changed locally: the document compared with the base its sync state keeps
(the text the repository serves), and how each change will go. The header and the parts'
definitions (anything of a part but its records and its status) are one change of their
own, `description`. What the repository keeps its own of the header (the id, the dates, the
authors it credited) is never a change.

How a change goes is decided against the acting account (the one signed in, else the one the
copy last signed in as), as the protocol's "Applied or a suggestion" says: `direct` (applied
at once) for an add, and for a change of a record, of a part's status (only its waiting
`done` set back to `draft`) or of the description whose base item is the account's own
waiting (or rejected) one; anything else is a `suggestion`. A change the repository would
refuse whoever sends it is `held`, with its reason: a change of another's rejected record
(`rejectedRecord`, the repository answers `rejected_record`). And no text goes under two
names: a change of a waiting or rejected item (a record, a part's status, the description)
written by an account that signed in on this copy before the acting one (`state.account` when
another is acting, or one of the state's earlier accounts) is held `otherAccount`: only that
account may send it, and once it signs in again it is its own again. So is any change made
while an earlier account was the copy's: every change while another account acts and has
neither saved a change nor pulled yet; once it does, the changes found then (the state's
EARLIER_CHANGES, the description's only by what it changes), as long as they still say what
they said then. What the acting account saves from then on is its own. A change whose suggestion a
moderator rejected, as it was sent, is held `rejectedSuggestion` (a moderator would get the same
text back at every push): changed further it is a new change, sent as usual; or the person sends
it again on purpose (the state's SEND_AGAIN).
"""
import copy
from dataclasses import dataclass

from reviewer.domain.sync import (
    EARLIER_ACCOUNTS,
    EARLIER_CHANGES,
    NOTED_FOR,
    SEND_AGAIN,
    ItemReview,
    Rejected,
    Suggestion,
    SyncState,
    is_own,
)

CHANGE_KINDS = ("edit", "add", "remove", "status", "moved", "description")
# local: not sent yet. waiting, rejected, outdated: what became of the suggestion already
# sent for it. outdated is also what a change is that cannot be sent at all.
CHANGE_STATES = ("local", "waiting", "rejected", "outdated")
GOES = ("direct", "suggestion")  # applied at once, or a suggestion: as the repository will take it
# otherAccount: a rejected record of an account that signed in on this copy earlier, reworked here.
# rejectedRecord: another's rejected record, changed here: the repository refuses it.
# cannotMove: a record the account may not move, moved here: there is no suggestion of a move.
# rejectedSuggestion: a moderator rejected its suggestion as it is, and it was not sent again on purpose.
HELD_REASONS = ("otherAccount", "rejectedRecord", "cannotMove", "rejectedSuggestion")
REJECTED_SUGGESTION = HELD_REASONS[3]
DIRECT, SUGGESTION = GOES
REMOVED_NOTE = "this id was removed from the book and cannot be used again"
NO_PART_NOTE = "this part is not in the repository"
# The header keys a document keeps its own of: the dates say when this copy was worked on,
# and the id is the one it is filed under. The repository has its own of each.
OWN_HEADER_KEYS = ("id", "createdAt", "updatedAt")
# What of a part is not its definition: its records and its status are changes of their own.
NOT_DEFINITION = ("records", "status")
CREDIT_ROLE = "editor"  # the role the repository gives an author it credits


@dataclass
class Change:
    kind: str  # one of CHANGE_KINDS
    record: str | None  # the record's id; None for a part's status and for the description
    part: str | None  # the part's id; for a moved record, the part it is in now; None for the description
    # The base's text (a record; a rejected record's, as this copy last had it), or the base's
    # status; None where there is none. For the description,
    # the base's values of the keys that differ, with "parts": {part id: {differing keys}} when a
    # part's definition differs; a key the base lacks is left out (`after` likewise).
    before: object
    after: object  # the local text (a record), or the local status; None where there is none
    state: str  # one of CHANGE_STATES
    note: str | None  # what the moderator said, or why it cannot be sent
    goes: str = SUGGESTION  # one of GOES
    held: str | None = None  # one of HELD_REASONS: never sent, and why


def equal_records(a, b) -> bool:
    """Whether two records say the same, whatever the order of their keys. A key that is
    absent is not the same as an empty one: the app never writes empty values, so an
    empty one is a change. Booleans are not numbers here."""
    if isinstance(a, dict) and isinstance(b, dict):
        return a.keys() == b.keys() and all(equal_records(a[key], b[key]) for key in a)
    if isinstance(a, list) and isinstance(b, list):
        return len(a) == len(b) and all(equal_records(x, y) for x, y in zip(a, b))
    if isinstance(a, bool) or isinstance(b, bool):
        return type(a) is type(b) and a == b
    return a == b and (type(a) is type(b) or (isinstance(a, (int, float)) and isinstance(b, (int, float))))


def _email(author) -> str | None:
    """An author's e-mail in lower case, the way credited authors are matched; None without one."""
    return author["email"].lower() if isinstance(author, dict) and isinstance(author.get("email"), str) else None


def _credits(base) -> list[dict]:
    """The authors of a base header's `authors` the repository credited: its editors with an e-mail."""
    if not isinstance(base, list):
        return []
    return [a for a in base if isinstance(a, dict) and a.get("role") == CREDIT_ROLE and _email(a) is not None]


def credited_indexes(authors, base) -> list[int]:
    """The positions in `authors` of the authors the repository credited: those whose e-mail, in
    lower case, is a credited author's of the base's `authors`. What a push keeps whatever it says."""
    if not isinstance(authors, list):
        return []
    credited = {_email(a) for a in _credits(base)}
    return [n for n, author in enumerate(authors) if _email(author) is not None and _email(author) in credited]


def _credited(authors, base) -> object:
    """`authors` with the base's credited authors (by e-mail, in lower case) it leaves out put at
    the end, as the repository keeps them whatever a replacement says."""
    if not isinstance(authors, list) or not isinstance(base, list):
        return authors
    emails = {_email(a) for a in authors} - {None}
    return authors + [a for a in _credits(base) if _email(a) not in emails]


_ABSENT = object()


def own_key(key: str, base: dict) -> bool:
    """Whether `key` is this copy's own annotation: an extension key the base never had. A pull
    keeps it as it is (pull.py's `_follow`), so it is no difference from the repository's."""
    return key.startswith("x-") and key not in base


def differing_keys(mine: dict, base: dict, skip: tuple) -> list[str]:
    """The keys whose value differs between `mine` and `base` (one that is absent on one side
    included), but `skip` and this copy's own annotations, in the order of `mine` and then of
    `base`."""
    keys = [key for key in mine if key not in skip and not own_key(key, base)] \
        + [key for key in base if key not in skip and key not in mine]
    return [key for key in keys if not same_key(mine, base, key)]


def _same_value(a, b) -> bool:
    return a is b if _ABSENT in (a, b) else equal_records(a, b)


def same_key(a: dict, b: dict, key: str) -> bool:
    """Whether `a` and `b` say the same of `key`, both leaving it out included."""
    return _same_value(a.get(key, _ABSENT), b.get(key, _ABSENT))


def header_keys(book: dict, header: dict) -> list[str]:
    """The header keys of `book` that differ from the base `header`: not the ones the document
    keeps its own of, and not `authors` when only the repository's credits are left out (it
    keeps them whatever a change of the description says)."""
    keys = differing_keys(book, header, OWN_HEADER_KEYS + ("parts",))
    if "authors" in keys and "authors" in book \
            and equal_records(_credited(book["authors"], header.get("authors")), header.get("authors")):
        keys.remove("authors")
    return keys


def definition_keys(part: dict, base: dict) -> list[str]:
    """The keys of a part's definition that differ from its base's."""
    return differing_keys(part, base, NOT_DEFINITION)


# What of the header a description input leaves out: the book's own keys, which it ignores.
NOT_DESCRIPTION = ("spec", "id", "createdAt", "updatedAt", "parts")


def description_body(book: dict, state: SyncState) -> dict:
    """What a `description` input says of `book`: {"header": every key but the book's own and
    this copy's own annotations, "parts": every part's definition (without its records and its
    status, and without this copy's own annotations), in the document's order}."""
    base_parts = {part["id"]: part for part in state.parts}
    header = {key: copy.deepcopy(value) for key, value in book.items()
              if key not in NOT_DESCRIPTION and not own_key(key, state.header)}
    parts = [{key: copy.deepcopy(value) for key, value in part.items()
              if key not in NOT_DEFINITION and not own_key(key, base_parts.get(part["id"], {}))} for part in book["parts"]]
    return {"header": header, "parts": parts}


def _description_change(book: dict, state: SyncState, account: str | None) -> Change | None:
    """The header and the parts' definitions as they differ from the base, as one change: keys
    that differ, parts added here (`after` has their whole definition) or dropped here (`before`
    has it), and the parts' order (`partOrder`) when it differs."""
    before, after = {}, {}
    for key in header_keys(book, state.header):
        if key in state.header:
            before[key] = copy.deepcopy(state.header[key])
        if key in book:
            after[key] = copy.deepcopy(book[key])
    base_parts = {part["id"]: part for part in state.parts}
    mine = {part["id"] for part in book["parts"]}
    for part in book["parts"]:
        base = base_parts.get(part["id"])
        if base is None:
            after.setdefault("parts", {})[part["id"]] = {k: copy.deepcopy(v) for k, v in part.items()
                                                          if k not in NOT_DEFINITION and not own_key(k, {})}
            continue
        keys = definition_keys(part, base)
        if keys:
            before.setdefault("parts", {})[part["id"]] = {k: copy.deepcopy(base[k]) for k in keys if k in base}
            after.setdefault("parts", {})[part["id"]] = {k: copy.deepcopy(part[k]) for k in keys if k in part}
    for part_id, base in base_parts.items():
        if part_id not in mine:
            before.setdefault("parts", {})[part_id] = {k: copy.deepcopy(v) for k, v in base.items() if k not in NOT_DEFINITION}
    order, base_order = [part["id"] for part in book["parts"]], list(base_parts)
    if order != base_order:
        before["partOrder"], after["partOrder"] = base_order, order
    if not before and not after:
        return None
    goes = DIRECT if is_own(state.description, account) else SUGGESTION
    speaking = _speaking(state, "description", None, description_body(book, state))
    held = "otherAccount" if _theirs(state.description, earlier_accounts(state, account)) else _held_back(state, speaking)
    return Change("description", None, None, before, after, *_fate(speaking), goes, held)


def _same_content(sent, after) -> bool:
    if sent is None:
        return True  # not known: the suggestion is taken to be about this change
    if isinstance(sent, dict):
        return isinstance(after, dict) and equal_records(sent, after)
    return sent == after


def _speaking(state: SyncState, kind: str | None, key: str | None, after, part: str | None = None) -> Suggestion | None:
    """The suggestion already sent that speaks for a change, if any. Only a suggestion of the
    same kind, for the same record (or part), and, when it is known what it said, for the same
    text, speaks for the change: a record edited again after it was pushed is a new change. An
    add speaks only for its record in the part it went to: one moved to another part since is to
    be sent again. A waiting one counts first, else the latest one refused. One sent from
    another copy of the book speaks for nothing here: what this copy holds is its own work, to
    send (which replaces the other one in the repository)."""
    about = [s for s in state.suggestions if not s.elsewhere and s.kind == kind and (s.part if kind == "status" else s.record) == key
             and (kind != "add" or s.part == part) and _same_content(s.content, after)]
    for wanted in (("waiting",), ("rejected", "outdated")):
        found = [s for s in about if s.status in wanted]
        if found:
            return found[-1]
    return None


def _fate(speaking: Suggestion | None) -> tuple[str, str | None]:
    """The state and note a change takes from the suggestion that speaks for it."""
    return (speaking.status, speaking.note) if speaking is not None else ("local", None)


def _held_back(state: SyncState, speaking: Suggestion | None) -> str | None:
    """REJECTED_SUGGESTION when the suggestion speaking for a change was rejected and the person
    did not ask to send it again; else None."""
    marked = state.extra.get(SEND_AGAIN)
    marked = marked if isinstance(marked, list) else []
    rejected = speaking is not None and speaking.status == "rejected"
    return REJECTED_SUGGESTION if rejected and speaking.id not in marked else None


def rejected_suggestion(change: Change, book: dict, state: SyncState) -> Suggestion | None:
    """The rejected suggestion that holds `change` back (as `local_changes` found it for `book`
    against `state`), None when none does."""
    if change.held != REJECTED_SUGGESTION:
        return None
    if change.kind == "description":
        speaking = _speaking(state, "description", None, description_body(book, state))
    elif change.kind == "status":
        speaking = _speaking(state, "status", change.part, change.after)
    else:
        speaking = _speaking(state, change.kind, change.record, change.after, change.part)
    return speaking if speaking is not None and speaking.status == "rejected" else None


def speaking_ids(book: dict, state: SyncState, account: str | None) -> set[str]:
    """The ids of the suggestions that speak for a change `book` holds against `state` (as
    `local_changes` finds them for `account`): what a state must keep of them."""
    found = set()
    for change in local_changes(book, state, account):
        if change.kind == "description":
            speaking = _speaking(state, "description", None, description_body(book, state))
        elif change.kind == "status":
            speaking = _speaking(state, "status", change.part, change.after)
        else:
            speaking = _speaking(state, change.kind, change.record, change.after, change.part)
        if speaking is not None:
            found.add(speaking.id)
    return found


def earlier_accounts(state: SyncState, account: str | None) -> set[str]:
    """The accounts that signed in on this copy before `account`, the acting one: the state's
    earlier accounts, the one it last signed in as, and the one that saved here since
    (NOTED_FOR), when another is acting now."""
    stored = state.extra.get(EARLIER_ACCOUNTS)
    found = {i for i in stored if isinstance(i, str)} if isinstance(stored, list) else set()
    found |= {state.account, unnoted_owner(state)}
    return found - {account, None}


def unnoted_owner(state: SyncState) -> str | None:
    """Whose the changes are that EARLIER_CHANGES does not note: the account that saved here
    while another was the copy's (NOTED_FOR), else the copy's account."""
    noted = state.extra.get(NOTED_FOR)
    return noted if isinstance(noted, str) else state.account


def noted_before_save(book: dict, state: SyncState, account: str | None) -> SyncState | None:
    """The state to write before `account`, the one signed in, saves a change of `book` while
    the changes not noted yet are another account's (`unnoted_owner`): those changes noted as
    that account's, and NOTED_FOR `account` (none when it is the copy's), so that what it
    saves from then on is its own. None when nothing is to be noted. `state` is not changed."""
    owner = unnoted_owner(state)
    if account is None or owner is None or owner == account:
        return None
    noted = copy.deepcopy(state)
    made = earlier_changes(book, state, owner)
    if made:
        noted.extra[EARLIER_CHANGES] = made
    if account == state.account:
        noted.extra.pop(NOTED_FOR, None)
    else:
        noted.extra[NOTED_FOR] = account
    if owner != state.account:  # it signed in here and never pulled: an earlier account all the same
        stored = noted.extra.get(EARLIER_ACCOUNTS)
        before = [i for i in stored if isinstance(i, str)] if isinstance(stored, list) else []
        noted.extra[EARLIER_ACCOUNTS] = list(dict.fromkeys(before + [owner]))
    return noted


def _change_key(change: Change) -> tuple[str, str | None]:
    """Where EARLIER_CHANGES notes a change: by record, by part (a status), or the description."""
    if change.kind == "description":
        return "description", None
    return ("parts", change.part) if change.kind == "status" else ("records", change.record)


def _said(change: Change):
    """What a change says, as EARLIER_CHANGES keeps it: a record's text (None for a removal), a
    status; for the description only what it changes (`_description_said`)."""
    if change.kind == "description":
        return _description_said(change)
    return None if change.kind == "remove" else copy.deepcopy(change.after)


def _description_said(change: Change) -> dict:
    """What a change of the description says, key by key, and nothing of what it leaves as the
    base has it (a pull follows the repository there): {"header": {key: [value], or [] where the
    key is taken out here}, "parts": {part id: {key: [value] or []}, or None where the part is
    taken out here}, "partOrder"?: [part ids]}."""
    before, after = change.before or {}, change.after or {}

    def keys(mine: dict, base: dict, skip=()) -> dict:
        found = [key for key in mine if key not in skip] + [key for key in base if key not in skip and key not in mine]
        return {key: [copy.deepcopy(mine[key])] if key in mine else [] for key in found}

    said = {"header": keys(after, before, ("parts", "partOrder")), "parts": {}}
    mine, base = after.get("parts") or {}, before.get("parts") or {}
    for part_id in list(mine) + [part_id for part_id in base if part_id not in mine]:
        said["parts"][part_id] = keys(mine[part_id], base.get(part_id) or {}) if part_id in mine else None
    if "partOrder" in after:
        said["partOrder"] = list(after["partOrder"])
    return said


def _within(said: dict, noted) -> bool:
    """Whether a change of the description that says `said` says nothing but what `noted` (a
    `_description_said` kept before) said: each key, part and order as it said it."""
    if not isinstance(noted, dict) or not isinstance(noted.get("header"), dict) or not isinstance(noted.get("parts"), dict):
        return False
    if any(key not in noted["header"] or not equal_records(value, noted["header"][key])
           for key, value in said["header"].items()):
        return False
    for part_id, keys in said["parts"].items():
        kept = noted["parts"].get(part_id, _ABSENT)
        if keys is None or kept is None or kept is _ABSENT:
            if keys is not None or kept is not None:
                return False
        elif not isinstance(kept, dict) or any(key not in kept or not equal_records(value, kept[key])
                                               for key, value in keys.items()):
            return False
    return "partOrder" not in said or said["partOrder"] == noted.get("partOrder")


def _still_says(where: str, noted, said) -> bool:
    """Whether a change noted in EARLIER_CHANGES as saying `noted` still says it, saying `said`
    now: for the description, nothing but what it said; else the same."""
    return _within(said, noted) if where == "description" else _same_said(noted, said)


def earlier_changes(book: dict, state: SyncState, account: str) -> dict:
    """What `book` holds changed against `state`, noted as made under `account` (EARLIER_CHANGES's
    shape), but what was noted before as another account's and still says the same."""
    stored = state.extra.get(EARLIER_CHANGES)
    found = copy.deepcopy(stored) if isinstance(stored, dict) else {}
    for change in local_changes(book, state, account):
        where, key = _change_key(change)
        said = _said(change)
        noted = found.get("description") if where == "description" else \
            (found.get(where) or {}).get(key) if isinstance(found.get(where), dict) else None
        if isinstance(noted, dict) and isinstance(noted.get("account"), str) \
                and _still_says(where, noted.get("content"), said):
            continue  # made under the account noted then
        entry = {"account": account, "content": said}
        if where == "description":
            found["description"] = entry
        else:
            if not isinstance(found.get(where), dict):
                found[where] = {}
            found[where][key] = entry
    return found


def kept_earlier_changes(book: dict, state: SyncState, account: str | None) -> dict | None:
    """The state's EARLIER_CHANGES without what no change of `book` still says, nor what was made
    under `account` (signed in again, its own again); None when nothing is left."""
    stored = state.extra.get(EARLIER_CHANGES)
    if not isinstance(stored, dict):
        return None
    alive = {_change_key(c): _said(c) for c in local_changes(book, state, account)}
    found: dict = {}
    for where in ("records", "parts"):
        for key, entry in (stored.get(where) or {}).items() if isinstance(stored.get(where), dict) else ():
            if _noted_entry(entry, account) and (where, key) in alive and _same_said(entry["content"], alive[(where, key)]):
                found.setdefault(where, {})[key] = copy.deepcopy(entry)
    entry = stored.get("description")
    if _noted_entry(entry, account) and ("description", None) in alive \
            and _within(alive[("description", None)], entry["content"]):
        found["description"] = copy.deepcopy(entry)
    return found or None


def _noted_entry(entry, account: str | None) -> bool:
    return isinstance(entry, dict) and isinstance(entry.get("account"), str) and entry["account"] != account


def _same_said(a, b) -> bool:
    if isinstance(a, dict) or isinstance(b, dict):
        return isinstance(a, dict) and isinstance(b, dict) and equal_records(a, b)
    return a == b


def _made_earlier(change: Change, state: SyncState, earlier: set[str]) -> bool:
    """Whether `change` was made under an earlier account: a pull (or a first save of another
    account) noted it as that account's and it still says the same; or, noted as nobody's, it is
    another's than the acting one's (`unnoted_owner`: the copy's account, or the one that saved
    here since)."""
    stored = state.extra.get(EARLIER_CHANGES)
    where, key = _change_key(change)
    entry = None
    if isinstance(stored, dict):
        entry = stored.get("description") if where == "description" else \
            (stored.get(where) or {}).get(key) if isinstance(stored.get(where), dict) else None
    if isinstance(entry, dict) and isinstance(entry.get("account"), str) \
            and _still_says(where, entry.get("content"), _said(change)):
        return entry["account"] in earlier
    owner = unnoted_owner(state)
    return owner is not None and owner in earlier


def _theirs(review: ItemReview, earlier: set[str]) -> bool:
    """Whether the item is an earlier account's waiting or rejected one: held for it."""
    return review.review in ("waiting", "rejected") and isinstance(review.author, dict) \
        and review.author.get("id") in earlier


def _rejected_own(entry: Rejected, account: str | None) -> bool:
    return account is not None and isinstance(entry.author, dict) and entry.author.get("id") == account


def _longest_run(items: list[tuple[str, object, bool]]) -> set[str]:
    """The ids on the longest run of increasing base positions among `items` (id, position,
    movable), in the document's order: the records that stay where they were. What may not
    move counts first, so that a record the account may move is the one taken off the run."""
    if not items:
        return set()
    weight = len(items) + 1
    ranks = {position: n for n, position in enumerate(sorted({position for _, position, _ in items}), 1)}
    tree = [(0, -1)] * (len(ranks) + 1)  # a Fenwick tree of (best score, index) over the ranks below
    before = [-1] * len(items)
    best = (0, -1)
    for index, (_, position, movable) in enumerate(items):
        rank, found = ranks[position] - 1, (0, -1)
        while rank > 0:
            found = max(found, tree[rank])
            rank -= rank & -rank
        score = found[0] + (1 if movable else weight)
        before[index] = found[1]
        rank = ranks[position]
        while rank < len(tree):
            tree[rank] = max(tree[rank], (score, index))
            rank += rank & -rank
        best = max(best, (score, index))
    run, index = set(), best[1]
    while index >= 0:
        run.add(items[index][0])
        index = before[index]
    return run


def moved_within(part: dict, state: SyncState, account: str | None, reviews: dict | None = None) -> tuple[set, set]:
    """The records of `part` out of their base order in it: those off the longest run of base
    positions, as (the account's own, which it may move; the others, which it may not). What may
    not move weighs more, so that the run keeps it when it can and an own record is the moved
    one; another's records out of order among themselves leave one of them off. `reviews` (by
    id) says whose a record is where the base does not know its review yet."""
    def movable(review: ItemReview, record_id: str) -> bool:
        if review.review is None and reviews and record_id in reviews:
            review = reviews[record_id]
        return is_own(review, account)

    items = []
    for record in part["records"]:
        record_id = record["id"]
        base, entry = state.records.get(record_id), state.rejected.get(record_id)
        if base is not None and base.part == part["id"]:
            items.append((record_id, base.position, movable(base.review, record_id)))
        elif base is None and entry is not None and entry.part == part["id"]:
            items.append((record_id, entry.position, _rejected_own(entry, account)))
    run = _longest_run(items)
    off = [(record_id, can) for record_id, _, can in items if record_id not in run]
    return {record_id for record_id, can in off if can}, {record_id for record_id, can in off if not can}


def local_changes(book: dict, state: SyncState, account: str | None) -> list[Change]:
    """The changes the document `book` holds against `state`, each saying how it will go for
    `account` (the acting account): the description first, then by part in the document's
    order and by record in the part's, a part's status first and the records taken out of it
    last. Neither argument is changed, and the changes share nothing with them."""
    changes: list[Change] = []
    base_parts = {part["id"]: part for part in state.parts}
    seen: set[str] = set()
    earlier = earlier_accounts(state, account)

    def record_change(kind, record_id, part_id, before, after, goes, forced_note=None, held=None):
        if forced_note:
            found = ("outdated", forced_note)
        else:
            speaking = _speaking(state, kind, record_id, after, part_id)
            found, held = _fate(speaking), held or _held_back(state, speaking)
        changes.append(Change(kind, record_id, part_id, copy.deepcopy(before), copy.deepcopy(after), *found, goes, held))

    parts = list(book["parts"])
    for part in parts:
        part_id = part["id"]
        known = part_id in base_parts
        if known and part.get("status") != base_parts[part_id]["status"]:
            back = base_parts[part_id]["status"] == "done" and part.get("status") == "draft"
            goes = DIRECT if back and is_own(state.status_review(part_id), account) else SUGGESTION
            speaking = _speaking(state, "status", part_id, part.get("status"))
            changes.append(Change("status", None, part_id, base_parts[part_id]["status"], part.get("status"),
                                  *_fate(speaking), goes,
                                  "otherAccount" if _theirs(state.status_review(part_id), earlier)
                                  else _held_back(state, speaking)))
        within, fixed = moved_within(part, state, account) if known else (set(), set())
        for record in part["records"]:
            record_id = record["id"]
            seen.add(record_id)
            base, entry = state.records.get(record_id), state.rejected.get(record_id)
            if base is None and entry is not None:
                _rejected_change(record_change, entry, record, part_id, account, within | fixed, known)
                continue
            if base is None:
                note = REMOVED_NOTE if record_id in state.removed else None
                record_change("add", record_id, part_id, None, record, DIRECT, note or (None if known else NO_PART_NOTE))
                continue
            goes = DIRECT if is_own(base.review, account) else SUGGESTION
            theirs = "otherAccount" if _theirs(base.review, earlier) else None
            if not equal_records(base.content, record):
                record_change("edit", record_id, part_id, base.content, record, goes, held=theirs)
            if base.part != part_id or record_id in within or record_id in fixed:
                record_change("moved", record_id, part_id, base.content, record, goes, None if known else NO_PART_NOTE,
                              theirs or (None if goes == DIRECT else "cannotMove"))
    gone = [(record_id, base.part, base.position, base.content, DIRECT if is_own(base.review, account) else SUGGESTION,
             "otherAccount" if _theirs(base.review, earlier) else None)
            for record_id, base in state.records.items() if record_id not in seen]
    # A rejected record kept here (its content known) and taken out: a removal, its author's to send.
    gone += [(record_id, entry.part, entry.position, entry.content, DIRECT if _rejected_own(entry, account) else SUGGESTION,
              None if _rejected_own(entry, account) else "otherAccount")
             for record_id, entry in state.rejected.items()
             if record_id not in seen and record_id not in state.records and entry.content is not None]
    gone.sort(key=lambda item: item[2])
    order = {part["id"]: i for i, part in enumerate(parts)}
    base_order = {part_id: len(parts) + i for i, part_id in enumerate(base_parts) if part_id not in order}
    order |= base_order
    # The removed ones go after the present records of their own part, so they are placed
    # by the part's rank in the document and stay behind what was added to that part.
    for record_id, part_id, _, content, goes, held in gone:
        speaking = _speaking(state, "remove", record_id, None)
        change = Change("remove", record_id, part_id, copy.deepcopy(content), None, *_fate(speaking),
                        goes, held or _held_back(state, speaking))
        index = _end_of_part(changes, part_id, order)
        changes.insert(index, change)
    description = _description_change(book, state, account)
    if description is not None:
        changes.insert(0, description)
    if earlier:
        for change in changes:
            if change.held is None and _made_earlier(change, state, earlier):
                change.held = "otherAccount"
    return changes


def _rejected_change(record_change, entry: Rejected, record: dict, part_id: str, account, within: set, known: bool) -> None:
    """The change of a rejected record still in the document. The account's own: an edit against
    the rejected text when it differs (sent again unchanged it needs no change: the person
    resends it by editing), and a move like a waiting record's. Another's: held, never sent."""
    record_id = record["id"]
    if _rejected_own(entry, account):
        if entry.content is None or not equal_records(entry.content, record) or entry.send_again:
            record_change("edit", record_id, part_id, entry.content, record, DIRECT)
        if entry.part != part_id or record_id in within:
            record_change("moved", record_id, part_id, entry.content, record, DIRECT, None if known else NO_PART_NOTE)
        return
    if entry.content is None:  # never this copy's: changed here before the pull that rejected it
        record_change("edit", record_id, part_id, None, record, SUGGESTION, held="rejectedRecord")
    elif not equal_records(entry.content, record) or entry.part != part_id or record_id in within or entry.send_again:
        record_change("edit", record_id, part_id, entry.content, record, SUGGESTION, held="otherAccount")


def _end_of_part(changes: list[Change], part_id: str, order: dict[str, int]) -> int:
    """Where in `changes` a change of the part `part_id` goes last: before the first change
    of a part that comes later, else at the end."""
    rank = order.get(part_id, len(order))
    for index, change in enumerate(changes):
        if order.get(change.part, len(order)) > rank:
            return index
    return len(changes)
