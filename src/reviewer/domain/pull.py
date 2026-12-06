"""Taking a pull into a book: what the repository's `GET …/changes?since=<revision>`
answered, applied to the document and to its sync state as the protocol's "Pulling" asks,
with the review state, author, note and last line of every record, part status and the
description.

A pull never loses local work. A record changed here and not in the repository keeps its
change; one changed on both sides is a conflict, which keeps the local side in the document
and takes the repository's as its base, so that the person can choose; anything not changed
here follows the repository. The header and the parts' definitions follow the repository key
by key where they were not changed here; a key changed on both sides keeps the local value (a
change against the repository's new one, said in `kept`). What this copy itself sent (the
inputs of a push noted in `unconfirmed`, or the replacement noted in a file of format 1) is no
change of the repository's to be in conflict with.

Ownership is decided against the acting account (the one signed in, else the one the copy last
signed in as): an own rejected record stays in the document, with its note, to rework; another's
leaves the copy unless it was changed here (then a conflict, whose only way out is to give the
change up). When another account signs in on the copy, the earlier account's items become
another's, and no text is lost: its rejected records changed here stay, held for it, and what
was changed here until then is noted as its own (EARLIER_CHANGES), held for it too.

A state read from a file of format 1 (`rebase`) is rebased by its first signed-in pull, which
must ask for everything (`since` 0): the review states and last lines are taken, local work is
untouched. A state whose lines are stale (`SyncState.lines_stale`) asks for everything too, signed
in or not: what did not change since its revision is taken as it is, its lines with it.
"""
import copy
from dataclasses import dataclass, field

from reviewer.domain.changes import (
    NOT_DEFINITION,
    OWN_HEADER_KEYS,
    _credited,
    earlier_changes,
    equal_records,
    kept_earlier_changes,
    moved_within,
    speaking_ids,
    unnoted_owner,
)
from reviewer.domain.document import reorder
from reviewer.domain.sync import (
    AFTER_REPLACE,
    EARLIER_ACCOUNTS,
    EARLIER_CHANGES,
    INVALID,
    NOTED_FOR,
    PART_STATUSES,
    REFUSED,
    REVIEW_KEYS,
    REVIEWS,
    STALE_TEXT,
    BaseRecord,
    ItemReview,
    Rejected,
    Suggestion,
    SyncState,
    is_own,
    is_position,
)
from reviewer.vendor.gds_validate import BOOK_ORDER, PART_ORDER, RECORD_ORDER

# Keys of a file of format 1 that a state may still carry among its unknown ones; a pull drops them.
TRANSITIONAL_KEYS = ("status", "uploader")
_ABSENT = object()


class RebaseNeedsAccount(ValueError):
    """A state read from a file of format 1 is rebased only by a signed-in pull: signed out, its
    own items could not be told from others'."""

    def __init__(self):
        super().__init__("the review states of a file of format 1 are taken only by a signed-in pull")


@dataclass
class Pulled:
    book: dict  # the document after the pull
    state: SyncState  # its sync state after the pull
    conflicts: list[str] = field(default_factory=list)  # the records in conflict now, by id
    updated: int = 0  # how many records of the document the pull changed, added or took out
    status_reset: list[str] = field(default_factory=list)  # parts whose local status went back to the base's
    # What of the header and the parts' definitions was changed both here and in the repository:
    # the local value stays, a change against the repository's. {"header": [keys], "parts": [part ids]}.
    kept: dict = field(default_factory=lambda: {"header": [], "parts": []})
    # How many suggestions this copy sent and saw waiting are now withdrawn or gone without this
    # copy having withdrawn them: another copy of the book replaced them.
    superseded: int = 0
    accepted: int = 0  # the acting account's waiting items this pull found accepted
    rejected: list[str] = field(default_factory=list)  # the acting account's records this pull found rejected
    # Own rejected records put back into the document once their text was read (the application's).
    restored: list[str] = field(default_factory=list)


def after_replace(state: SyncState) -> dict | None:
    """The document of a whole-book replacement noted in a state read from a file of format 1
    (`afterReplace`), taken at the state's revision and whose pull did not follow, as
    `apply_pull` takes it for `sent`: {"records": {id: {"part", "content"}}, "statuses": {part
    id: status}, "header"?, "definitions"?}. None when there is none, or it is not well formed."""
    note = state.extra.get(AFTER_REPLACE)
    if not isinstance(note, dict) or note.get("revision") != state.revision:
        return None
    records, statuses = note.get("records"), note.get("statuses")
    header, definitions = note.get("header"), note.get("definitions")
    if not isinstance(header, (dict, type(None))) or not isinstance(definitions, (dict, type(None))) \
            or (definitions is not None and not all(isinstance(item, dict) for item in definitions.values())):
        return None
    if not isinstance(records, dict) or not isinstance(statuses, dict) \
            or not all(isinstance(item, dict) and isinstance(item.get("part"), str) and isinstance(item.get("content"), dict)
                       and item["content"].get("id") == record_id for record_id, item in records.items()) \
            or not all(status in PART_STATUSES or status is None for status in statuses.values()):
        return None
    found = {"records": copy.deepcopy(records), "statuses": copy.deepcopy(statuses)}
    return found | {key: copy.deepcopy(value) for key, value in (("header", header), ("definitions", definitions))
                    if value is not None}


def _as_sent(state: SyncState, sent: dict) -> SyncState:
    """`state` with the replacement `sent` for its base: the repository took that text, so it is
    what the local document is compared with. Versions and positions stay until the pull says."""
    state = copy.deepcopy(state)
    part_ids = {part["id"] for part in state.parts}
    records = {}
    last = max((base.position for base in state.records.values()), default=0)
    for record_id, item in sent["records"].items():
        base = state.records.get(record_id)
        if item["part"] not in part_ids:
            continue
        if base is None:
            last += 1024
            base = BaseRecord(item["part"], last, 1, {})
        records[record_id] = BaseRecord(item["part"], base.position, base.version, copy.deepcopy(item["content"]),
                                        base.extra, base.review)
    state.records = records
    for part in state.parts:
        if sent["statuses"].get(part["id"]) in PART_STATUSES:
            part["status"] = sent["statuses"][part["id"]]
    if isinstance(sent.get("header"), dict):
        own = {key: state.header[key] for key in OWN_HEADER_KEYS if key in state.header}
        state.header = {key: copy.deepcopy(value) for key, value in sent["header"].items()
                        if key not in OWN_HEADER_KEYS and key != "parts"} | own
    for index, part in enumerate(state.parts):
        definition = (sent.get("definitions") or {}).get(part["id"])
        if isinstance(definition, dict):
            state.parts[index] = {key: copy.deepcopy(value) for key, value in definition.items()
                                  if key not in NOT_DEFINITION} | {"id": part["id"], "status": part["status"]}
    return state


def apply_pull(book: dict, state: SyncState, answer: dict, account: str | None, sent: dict | None = None,
               signed_in: bool = False) -> Pulled:
    """The document `book` and its `state` once `answer` (what `changes?since=<state.revision>`
    returned, or `since` 0 for a rebase or a state whose lines are stale) is taken in. Neither argument is changed. A malformed
    answer, or one older than the state, raises ValueError.

    `account` is the acting account (`acting_account(...)`); `signed_in` whether it is signed in,
    which alone may change `state.account`. `sent` (`after_replace(state)`) is taken only while
    the state waits for its rebase."""
    given = _Answer.read(answer, state)
    rebase = state.rebase
    if rebase:
        if not signed_in or account is None:
            raise RebaseNeedsAccount()
        _everything(given, state)
    signed_in = signed_in and account is not None
    earlier = _earlier_account(state, given, account, signed_in, rebase)
    # What was changed here until now and is not noted yet was changed under the earlier account
    # (or under the one that saved here since, which may be this one): noted as its own.
    owner = unnoted_owner(state) if state.account is not None else earlier
    made_earlier = earlier_changes(book, state, owner) if signed_in and owner not in (None, account) else None
    noted = copy.deepcopy(state.unconfirmed)
    old_suggestions = copy.deepcopy(state.suggestions)
    refused = state.extra.get(REFUSED) if isinstance(state.extra.get(REFUSED), dict) else {}
    original = state
    state = _as_sent(state, sent) if rebase and sent is not None else copy.deepcopy(state)
    sent_records = {} if not (rebase and sent) else {i: (item["part"], item["content"]) for i, item in sent["records"].items()}
    book = copy.deepcopy(book)
    old_parts = {part["id"]: part for part in state.parts}
    new_parts = given.parts if given.parts is not None else copy.deepcopy(state.parts)
    part_ids = {part["id"] for part in new_parts}

    before = {item["id"]: (part["id"], item) for part in book["parts"] for item in part["records"]}
    after = dict(before)
    records = copy.deepcopy(state.records)
    rejected = copy.deepcopy(state.rejected)
    removed, conflicts = set(state.removed), set(state.conflicts)
    found_rejected: list[str] = []
    accepted = 0
    reviews_now = {entry["id"]: entry for entry in given.records}
    floating = _moved_here(book, state, account, reviews_now)

    def own(author) -> bool:
        return account is not None and isinstance(author, dict) and author.get("id") == account

    def of_earlier(author) -> bool:
        return earlier is not None and isinstance(author, dict) and author.get("id") == earlier

    # Another account signed in: the earlier one's rejected records unchanged here leave the copy.
    if earlier is not None:
        for record_id, entry in rejected.items():
            if of_earlier(entry.author) and entry.content is not None \
                    and _same(after.get(record_id), (entry.part, entry.content)):
                after.pop(record_id)
                entry.content = None

    def explained(record_id: str, side: tuple) -> bool:
        """Whether the repository's new text of the record is what this copy sent."""
        if record_id in sent_records and _same(sent_records[record_id], side):
            return True
        base = original.records.get(record_id) or original.rejected.get(record_id)
        for note in noted:
            if note["kind"] in ("edit", "add") and note["record"] == record_id and isinstance(note["content"], dict):
                part = note["part"] if note["part"] is not None else (base.part if base is not None else None)
                if _same((part, note["content"]), side):
                    return True
        return False

    approved_ids = {s.id for s in given.suggestions if s.status == "approved"} if given.suggestions is not None \
        else set()

    def approved_as_is(record_id: str, mine: tuple | None) -> bool:
        """Whether the local record is the text of an own edit suggestion of it that was waiting
        until this pull and that the repository approved: in its history, so no local work,
        whatever came after it. An approval an earlier pull took is no news: a return to its
        text since is the person's own work."""
        return mine is not None and any(
            s.id in approved_ids and s.status == "waiting" and not s.elsewhere and s.kind == "edit"
            and s.record == record_id and isinstance(s.content, dict) and equal_records(s.content, mine[1])
            for s in old_suggestions)

    description_note = next((n["content"] for n in noted if n["kind"] == "description" and isinstance(n["content"], dict)),
                            None)
    sent_parts = description_note.get("parts") if isinstance(description_note, dict) else None
    # The parts whose text another's change of this pull changed: what this copy itself sent (its
    # description, its statuses, its removals) does not take a local status back.
    touched = {part_id for part_id in _changed_parts(old_parts, new_parts)
               if not _sent_part(part_id, old_parts, new_parts, sent_parts, noted)} if given.parts is not None else set()
    for entry in given.records:
        record_id = entry["id"]
        base, kept = records.get(record_id), rejected.get(record_id)
        known = base.version if base is not None else kept.version if kept is not None else None
        if known is not None and entry["version"] < known:
            raise ValueError(f"the repository answered an older version of record {record_id}")
        if record_id in state.removed and base is None and kept is None:
            continue  # known as removed already
        mine = after.get(record_id)
        if base is not None:
            old = (base.part, base.content)
            changed = not _same(mine, old)
        elif kept is not None and kept.content is not None:
            old = (kept.part, kept.content)
            changed = not _same(mine, old)
        else:
            old = None
            changed = mine is not None
        review = ItemReview(entry["review"], entry.get("author"), entry.get("last"), entry.get("note"),
                            entry.get("written"))
        was_own = base is not None and is_own(base.review, account) and base.review.review == "waiting"
        hidden = not entry["removed"] and (entry["review"] == "rejected"
                                           or (entry["review"] not in REVIEWS and entry.get("content") is None))
        same_version = known is not None and entry["version"] == known
        old_part = base.part if base is not None else kept.part if kept is not None else None

        if entry["removed"]:
            if not any(note["kind"] == "remove" and note["record"] == record_id for note in noted):
                touched |= {entry["part"]} | ({old_part} if old_part else set())
            records.pop(record_id, None)
            rejected.pop(record_id, None)
            removed.add(record_id)
            if base is None and kept is None:
                # Never had, or a local add that came and went: only an own add as it was sent goes.
                if mine is not None and record_id not in conflicts and _sent_as_is(old_suggestions, noted, record_id, mine):
                    after.pop(record_id)
            elif changed:
                conflicts.add(record_id)
            else:
                after.pop(record_id, None)
            continue

        if hidden:
            extra = copy.deepcopy(kept.extra) if kept is not None else {}
            extra.pop("review", None)
            if entry["review"] != "rejected":
                extra["review"] = entry["review"]  # one this version does not know, kept as it came
            records.pop(record_id, None)
            if kept is not None:
                # Rejected already: its place, note and last line; the text this copy keeps stays.
                content = kept.content
                if own(entry.get("author")) and entry["review"] == "rejected" and not same_version:
                    found_rejected.append(record_id)
                    if content is not None:
                        # Reworked and rejected again since: what this copy sent of it, if it did,
                        # and either way read again (another copy may have sent it).
                        content = _noted_edit(noted, record_id) or content
                        extra[STALE_TEXT] = True
                rejected[record_id] = Rejected(entry["part"], entry["position"], entry["version"], entry.get("note"),
                                               copy.deepcopy(entry.get("author")), copy.deepcopy(entry.get("last")),
                                               content, extra, kept.send_again and same_version,
                                               copy.deepcopy(entry.get("written")))
                continue
            touched |= {entry["part"]} | ({old_part} if old_part else set())
            # The text rejected: the base's, unless this copy's own edit was applied after it (its
            # note still waiting for the pull) and then rejected: then the note's.
            sent_edit = _noted_edit(noted, record_id) if base is not None and entry["version"] > base.version + 1 else None
            text = sent_edit if sent_edit is not None else base.content if base is not None else _noted_add(noted, record_id)
            if entry["review"] == "rejected" and own(entry.get("author")):
                content = text if text is not None else (mine[1] if mine is not None else None)
                found_rejected.append(record_id)
                conflicts.discard(record_id)
            elif entry["review"] == "rejected" and of_earlier(entry.get("author")):
                if mine is not None and not changed and (old is not None or text is not None):
                    after.pop(record_id)
                    content = None
                else:
                    content = text if text is not None else (mine[1] if mine is not None else None)
                conflicts.discard(record_id)
            else:
                content = None
                if changed:
                    conflicts.add(record_id)
                else:
                    after.pop(record_id, None)
            rejected[record_id] = Rejected(entry["part"], entry["position"], entry["version"], entry.get("note"),
                                           copy.deepcopy(entry.get("author")), copy.deepcopy(entry.get("last")),
                                           copy.deepcopy(content), extra, False, copy.deepcopy(entry.get("written")))
            continue

        if was_own and entry["review"] == "accepted":
            accepted += 1
        if base is not None and same_version:
            # Only its place, review or last line changed: the text stays the base's.
            records[record_id] = BaseRecord(entry["part"], entry["position"], entry["version"], base.content,
                                            base.extra, review)
            continue
        new = (entry["part"], entry["content"])
        records[record_id] = BaseRecord(entry["part"], entry["position"], entry["version"], copy.deepcopy(entry["content"]),
                                        copy.deepcopy(base.extra) if base is not None else {}, review)
        rejected.pop(record_id, None)
        removed.discard(record_id)
        if explained(record_id, new):
            continue  # what this copy sent: the local side stays as it is, a change against it if it differs
        touched |= {entry["part"]} | ({old_part} if old_part else set())
        if base is None and kept is None:
            if mine is None:
                after[record_id] = (entry["part"], _canonical(entry["content"]))
            elif not _same(mine, new):
                conflicts.add(record_id)  # a local add whose id was taken
            continue
        if changed and not (base is not None and mine is not None and mine[0] == base.part
                            and approved_as_is(record_id, mine)):
            conflicts.add(record_id)
        else:
            after[record_id] = (entry["part"], _canonical(entry["content"]))

    stray = [i for i, base in records.items() if base.part not in part_ids] \
        + [i for i, kept in rejected.items() if kept.part not in part_ids]
    if stray:
        raise ValueError(f"record {stray[0]} is in a part the repository dropped")

    def held_for(record_id: str) -> bool:
        kept = rejected.get(record_id)
        return kept is not None and (own(kept.author) or kept.content is not None)

    # Nothing is left to choose between once both sides say the same; an own rejected record, or
    # one held for an earlier account, is no conflict: it is its author's to rework.
    conflicts = {i for i in conflicts if not held_for(i)
                 and not _same(after.get(i), (records[i].part, records[i].content) if i in records else None)}

    kept_keys = {"header": [], "parts": []}
    if given.header is not None:
        sent_header = description_note.get("header") if isinstance(description_note, dict) else None
        kept_keys["header"] = _follow_header(book, state.header, given.header, sent_header)
    local_status = {part["id"]: part.get("status") for part in book["parts"]}
    positions = {i: (r.part, r.position) for i, r in records.items()} | {i: (r.part, r.position) for i, r in rejected.items()}
    book["parts"], kept_keys["parts"] = _parts(book["parts"], old_parts, new_parts, given.parts is not None, after,
                                               positions, floating, sent_parts)
    behind = {part_id for part_id, code in (refused.get("parts") or {}).items() if code == "behind"} \
        if isinstance(refused.get("parts"), dict) else set()
    # A rebase touches no local work: a status marked in the file of format 1 stays.
    status_reset = [] if rebase else _reset_statuses(book["parts"], local_status, old_parts, new_parts, touched - behind)
    updated = sum(1 for i in before.keys() | after.keys() if not _same(before.get(i), after.get(i)))

    accepted += _accepted_items(state, given, account)
    superseded = 0
    if given.suggestions is not None:
        kept_ids = {s.id for s in given.suggestions}
        # Another account's (an earlier one of this copy) are not in the answer: they are not replaced.
        superseded = 0 if earlier is not None else \
            sum(1 for s in state.suggestions if s.status == "waiting" and not s.elsewhere and s.id not in kept_ids)
        known_ones = {s.id: s for s in state.suggestions}
        suggestions = given.suggestions
        for suggestion in suggestions:
            mine_one = known_ones.get(suggestion.id)
            if mine_one is not None:
                content, elsewhere = mine_one.content, mine_one.elsewhere
            else:
                elsewhere, content = _unconfirmed_content(noted, suggestion, given.reported.get(suggestion.id))
                if suggestion.status not in ("waiting", "rejected"):
                    content = None  # a rejected one's text says which change it holds back
            suggestion.content = copy.deepcopy(content)
            suggestion.elsewhere = elsewhere
        unconfirmed = []  # the answer is the repository's word on what arrived
    else:
        # Signed out: nothing is known of them, nor of what arrived of an unanswered push.
        suggestions = copy.deepcopy(state.suggestions)
        unconfirmed = copy.deepcopy(state.unconfirmed)
    # An add is never a suggestion: one noted as such is a local add, to push again.
    suggestions = [s for s in suggestions if s.kind != "add"]

    pulled = copy.deepcopy(original)
    pulled.revision, pulled.parts, pulled.records, pulled.rejected = given.revision, new_parts, records, rejected
    pulled.removed, pulled.conflicts = removed, conflicts
    pulled.header = copy.deepcopy(given.header if given.header is not None else state.header)
    pulled.suggestions, pulled.unconfirmed = suggestions, unconfirmed
    if given.suggestions is not None:
        # The answer lists only the most recently decided: a rejected suggestion that fell out of
        # it is kept while it still speaks for a change here, which it holds back.
        listed = {s.id for s in suggestions}
        dropped = [copy.deepcopy(s) for s in original.suggestions
                   if s.status == "rejected" and not s.elsewhere and s.kind != "add" and s.id not in listed]
        if dropped:
            pulled.suggestions = suggestions + dropped
            speaking = speaking_ids(book, pulled, account)
            pulled.suggestions = suggestions + [s for s in dropped if s.id in speaking]
    pulled.description_version, pulled.description = given.description_version, given.description
    if given.statuses is not None:
        pulled.statuses = given.statuses
    for key in TRANSITIONAL_KEYS + (REFUSED,):
        pulled.extra.pop(key, None)
    # An add the repository refused is still not in the book: later adds are still not placed after it.
    adds = {i: code for i, code in refused["adds"].items() if i not in records and i not in rejected
            and i not in removed} if isinstance(refused.get("adds"), dict) else {}
    if adds:
        pulled.extra[REFUSED] = {"adds": adds}
    if rebase:
        pulled.rebase, pulled.wrote = False, False
        pulled.extra.pop(AFTER_REPLACE, None)
    if signed_in:
        if earlier is not None or (original.account is not None and original.account != account) \
                or made_earlier is not None:
            # The accounts that signed in here before this one: their items stay theirs to send.
            stored = pulled.extra.get(EARLIER_ACCOUNTS)
            before = [i for i in stored if isinstance(i, str)] if isinstance(stored, list) else []
            ids = [i for i in before + [earlier or original.account, owner] if i is not None and i != account]
            pulled.extra[EARLIER_ACCOUNTS] = list(dict.fromkeys(ids))
        if not pulled.extra.get(EARLIER_ACCOUNTS):
            pulled.extra.pop(EARLIER_ACCOUNTS, None)
        pulled.account = account
        pulled.extra.pop(NOTED_FOR, None)  # the copy's account now: what is not noted is its own
        if made_earlier is not None:
            pulled.extra[EARLIER_CHANGES] = made_earlier
        kept_changes = kept_earlier_changes(book, pulled, account)
        if kept_changes is None:
            pulled.extra.pop(EARLIER_CHANGES, None)
        else:
            pulled.extra[EARLIER_CHANGES] = kept_changes
    return Pulled(book, pulled, sorted(conflicts), updated, status_reset, kept_keys, superseded, accepted,
                  found_rejected)


def _everything(given: "_Answer", state: SyncState) -> None:
    """A rebase takes only an answer of `since` 0: the header, every part and every record row."""
    rows = {entry["id"] for entry in given.records}
    missing = (set(state.records) | state.removed | set(state.rejected)) - rows
    if given.header is None or given.parts is None or missing:
        raise ValueError("a rebase takes an answer with everything (since 0)")


def _earlier_account(state: SyncState, given: "_Answer", account: str | None, signed_in: bool, rebase: bool) -> str | None:
    """The account whose items become another's in this pull, or None: the one the copy last
    signed in as, when another signs in. A file of format 1 that says this copy published the
    book (`wrote`) has no account: then it is the author of the waiting description, or of a
    waiting `done`, which only the uploader can be."""
    if not signed_in or account is None:
        return None
    if state.account is not None:
        return state.account if state.account != account else None
    if not (rebase and state.wrote):
        return None
    waiting = [given.description] + list((given.statuses or {}).values())
    for review in waiting:
        if review.review == "waiting" and isinstance(review.author, dict) and review.author.get("id") != account:
            return review.author.get("id")
    return None


def _accepted_items(state: SyncState, given: "_Answer", account: str | None) -> int:
    """The acting account's waiting part statuses and description that the answer says are accepted."""
    found = 0
    if is_own(state.description, account) and state.description.review == "waiting" and given.description.review == "accepted":
        found += 1
    for part_id, review in (given.statuses or {}).items():
        old = state.statuses.get(part_id)
        if old is not None and is_own(old, account) and old.review == "waiting" and review.review == "accepted":
            found += 1
    return found


def _moved_here(book: dict, state: SyncState, account: str | None, entries: dict) -> set[str]:
    """The records moved within their part here, as `local_changes` finds them (`moved_within`):
    a pull keeps them where the person put them. Where the base does not know a review yet (a
    rebase), the answer's says whose a record is."""
    reviews = {i: ItemReview(e["review"], e.get("author"), None) for i, e in entries.items()}
    found = set()
    for part in book["parts"]:
        if any(p["id"] == part["id"] for p in state.parts):
            own, others = moved_within(part, state, account, reviews)
            found |= own | others
    return found


def _noted_add(noted: list[dict], record_id: str) -> dict | None:
    """What an add of `record_id` noted as sent said, if one was."""
    for note in noted:
        if note["kind"] == "add" and note["record"] == record_id and isinstance(note["content"], dict):
            return copy.deepcopy(note["content"])
    return None


def _noted_edit(noted: list[dict], record_id: str) -> dict | None:
    """What the last edit of `record_id` noted as sent said, if one was."""
    found = None
    for note in noted:
        if note["kind"] == "edit" and note["record"] == record_id and isinstance(note["content"], dict):
            found = copy.deepcopy(note["content"])
    return found


def _unconfirmed_content(unconfirmed: list[dict], suggestion: Suggestion, reported) -> tuple[bool, object]:
    """(elsewhere, content) of a suggestion the state did not know of. A note of an unanswered
    push claims it only on evidence that it is what this copy sent: the content the repository
    reports for it, equal to a note's of its kind for its record or, for a status, its part. A
    note's kind and record alone are no evidence: another copy of the book under the same account
    may have sent it. The protocol reports neither a suggestion's content nor when it was made,
    so a note claims nothing there: the suggestion is another copy's, and this copy's change is
    sent again (which replaces whichever waits), the cheap error of the two."""
    if reported is None:
        return True, None
    for entry in unconfirmed:
        if entry["kind"] != suggestion.kind:
            continue
        if suggestion.kind == "status":
            same = entry["part"] == suggestion.part
        elif suggestion.kind == "description":
            same = True
        else:
            same = entry["record"] == suggestion.record
        if same and (equal_records(entry["content"], reported) if isinstance(reported, dict) else entry["content"] == reported):
            return False, copy.deepcopy(entry["content"])
    return True, None


def _changed_parts(old: dict, new: list[dict]) -> set[str]:
    """The ids of the parts whose definition or status the answer changed, added or dropped."""
    new_by_id = {part["id"]: part for part in new}
    return {i for i in old.keys() | new_by_id.keys() if old.get(i) != new_by_id.get(i)}


def _sent_part(part_id: str, old: dict, new: list[dict], sent_parts, noted: list[dict]) -> bool:
    """Whether the answer's part `part_id` differs from the base only by what this copy sent: its
    definition as a description of this copy's said it, its status as a status of this copy's."""
    before = old.get(part_id)
    after = next((part for part in new if part["id"] == part_id), None)
    if before is None or after is None:
        return False
    status = after["status"] == before["status"] or any(
        note["kind"] == "status" and note["part"] == part_id and note["content"] == after["status"] for note in noted)
    definition = {key: value for key, value in after.items() if key not in NOT_DEFINITION}
    sent = next((part for part in sent_parts if isinstance(part, dict) and part.get("id") == part_id), None) \
        if isinstance(sent_parts, list) else None
    unchanged = equal_records(definition, {key: value for key, value in before.items() if key not in NOT_DEFINITION})
    return status and (unchanged or (sent is not None and equal_records(
        definition, {key: value for key, value in sent.items() if key not in NOT_DEFINITION})))


def _sent_as_is(suggestions: list[Suggestion], noted: list[dict], record_id: str, mine: tuple) -> bool:
    """Whether the local record `mine` (part id, record) is what an own add of it sent."""
    sent = [(s.part, s.content) for s in suggestions if not s.elsewhere and s.kind == "add" and s.record == record_id] \
        + [(n["part"], n["content"]) for n in noted if n["kind"] == "add" and n["record"] == record_id]
    return any(part == mine[0] and isinstance(content, dict) and equal_records(content, mine[1]) for part, content in sent)


def _reset_statuses(parts: list[dict], local_status: dict, old: dict, new: list[dict], touched: set) -> list[str]:
    """Take a part's status back to the base's where it was changed here (pushed or not) and
    another's change of the pull changed the part's text: marking a part done says someone
    checked each of its records, and these are no longer the records that person saw. The ids
    of the parts whose status went back, in the document's order."""
    new_status = {part["id"]: part["status"] for part in new}
    reset = []
    for part in parts:
        part_id = part["id"]
        if part_id not in old or part_id not in new_status or part_id not in touched:
            continue
        mine = local_status.get(part_id) or old[part_id]["status"]
        if mine != old[part_id]["status"]:
            if part.get("status") != new_status[part_id]:
                reset.append(part_id)
            part["status"] = new_status[part_id]
            reorder(part, PART_ORDER)
    return reset


def _same(a: tuple | None, b: tuple | None) -> bool:
    """Whether two sides of a record, each (part id, record) or None when it is absent, agree."""
    if a is None or b is None:
        return a is b
    return a[0] == b[0] and equal_records(a[1], b[1])


def _same_value(a, b) -> bool:
    return a is b if _ABSENT in (a, b) else equal_records(a, b)


def _canonical(record: dict) -> dict:
    record = copy.deepcopy(record)
    reorder(record, RECORD_ORDER)
    return record


def _three_way(mine: dict, old: dict, new: dict, skip: tuple, own: tuple, sent: dict | None) -> tuple[dict, list[str]]:
    """`mine` brought up to `new` key by key: a key not changed here (the same as in `old`) takes
    the repository's value; one changed here keeps it, and is said when the repository changed it
    too (to another value). `own` keys stay as `mine` has them; `skip` keys are left out. A key
    whose new value is what this copy sent (`sent`) was not changed by the repository."""
    result, kept = {}, []
    keys = [k for k in new if k not in skip] + [k for k in mine if k not in skip and k not in new]
    for key in keys:
        m, o, n = mine.get(key, _ABSENT), old.get(key, _ABSENT), new.get(key, _ABSENT)
        if key in own:
            value = m if m is not _ABSENT else n
        elif sent is not None and key in sent and _same_value(sent[key], n):
            value = m  # the repository took what this copy sent
        elif _same_value(m, o):
            value = n
        else:
            value = m
            if not _same_value(o, n) and not _same_value(m, n):
                credits_only = key == "authors" and isinstance(m, list) and isinstance(o, list) and isinstance(n, list) \
                    and equal_records(_credited(o, n), n)
                if credits_only:
                    value = _credited(m, n)  # the authors the repository credited join those changed here
                else:
                    kept.append(key)
        if value is not _ABSENT:
            result[key] = copy.deepcopy(value)
    return result, kept


def _follow_header(book: dict, old: dict, new: dict, sent: dict | None) -> list[str]:
    """The document's header brought up to the answer's (see `_three_way`); the keys kept."""
    mine = {key: value for key, value in book.items() if key != "parts"}
    header, kept = _three_way(mine, old, new, ("parts",), OWN_HEADER_KEYS, sent)
    parts = book["parts"]
    book.clear()
    book.update(header)
    book["parts"] = parts
    reorder(book, BOOK_ORDER)
    return kept


def _parts(mine: list[dict], old: dict, new: list[dict], follow: bool, after: dict, positions: dict,
           floating: set, sent: list | None) -> tuple[list[dict], list[str]]:
    """The document's parts after the pull, each with its records, and the ids of the parts whose
    definition was changed on both sides. With the answer's parts (`follow`), which parts there
    are and their order follow the repository's where they were not changed here: a part dropped
    here stays dropped, and parts put in another order here keep it (the repository's new parts
    placed after the part they follow there); else they take the repository's order. Each
    definition follows it where not changed here; a part keeps its own status only when it
    differed from the old base (a local change, to push). A part the repository dropped stays
    only while it still holds records here; one it never had stays."""
    mine_by_id = {part["id"]: part for part in mine}
    new_by_id = {part["id"]: part for part in new}
    sent_by_id = {p["id"]: p for p in sent if isinstance(p, dict) and "id" in p} if isinstance(sent, list) else {}
    held = {part_id for part_id, _ in after.values()}
    result: dict[str, dict] = {}
    kept_parts = []
    # The parts this copy knew (its base's, and those of a description it sent): one of them
    # not in the document was dropped here.
    known = list(old) + [part_id for part_id in sent_by_id if part_id not in old]
    dropped_here = {part_id for part_id in known if part_id not in mine_by_id and part_id not in held}
    if follow:
        for definition in new:
            part_id = definition["id"]
            if part_id in dropped_here:
                continue  # dropped here: a change of the description, to push
            local = mine_by_id.get(part_id)
            if local is None:
                part = copy.deepcopy(definition)
            else:
                base = old.get(part_id, {})
                part, kept = _three_way(local, base, definition, NOT_DEFINITION, ("id",), sent_by_id.get(part_id))
                if kept:
                    kept_parts.append(part_id)
                base_status = base.get("status")
                status = local.get("status", base_status)  # a part without one is as the base has it
                if base_status is None and status is not None and status != definition["status"]:
                    # No base to tell whose it is (an empty base: a first one under a local document):
                    # the local status stays, a change to push, and the pull says so.
                    part["status"] = status
                    if part_id not in kept_parts:
                        kept_parts.append(part_id)
                else:
                    part["status"] = status if base_status is not None and status != base_status else definition["status"]
            result[part_id] = part
        kept_ids = {part["id"] for part in mine if part["id"] not in new_by_id
                    and (part["id"] not in old or part["id"] in held)}
        mine_order = [part["id"] for part in mine]
        common = [part_id for part_id in mine_order if part_id in known]
        if common != [part_id for part_id in known if part_id in common]:
            # Put in another order here: that order stays, and the repository's new parts follow
            # the part they follow there.
            fixed = [part_id for part_id in mine_order if part_id in result or part_id in kept_ids]
            order = _place(fixed, {part_id for part_id in result if part_id not in mine_by_id}, [p["id"] for p in new])
        else:
            order = _place(list(result), kept_ids, mine_order)
        result |= {part_id: mine_by_id[part_id] for part_id in kept_ids}
    else:
        result = dict(mine_by_id)
        order = [part["id"] for part in mine]
        for definition in new:
            if definition["id"] not in result and definition["id"] in held:
                result[definition["id"]] = copy.deepcopy(definition)
                order.append(definition["id"])

    local_order = {part["id"]: [item["id"] for item in part["records"]] for part in mine}
    parts = []
    for part_id in order:
        part = result[part_id]
        here = [i for i, (where, _) in after.items() if where == part_id]
        known = sorted((i for i in here if i in positions and positions[i][0] == part_id and i not in floating),
                       key=lambda i: positions[i][1])
        placed = _place(known, set(here) - set(known), local_order.get(part_id, []))
        part["records"] = [after[i][1] for i in placed]
        reorder(part, PART_ORDER)
        parts.append(part)
    return parts, kept_parts


def _place(fixed: list[str], floating: set[str], before: list[str]) -> list[str]:
    """`fixed` in its order, with each of `floating` put back right after the item that
    preceded it in `before` (or, if that one is gone, the nearest earlier one that is still
    there), else first. They are taken in the order of `before`, so that several in a row
    stay in a row."""
    result = list(fixed)
    for index, item in enumerate(before):
        if item not in floating:
            continue
        at = 0
        for earlier in reversed(before[:index]):
            if earlier in result:
                at = result.index(earlier) + 1
                break
        result.insert(at, item)
    result += sorted(item for item in floating if item not in result)
    return result


def _is_count(value, least: int) -> bool:
    return isinstance(value, int) and not isinstance(value, bool) and value >= least


def _is_name(value) -> bool:
    return isinstance(value, str) and bool(value)


def _review(data: dict, what: str) -> ItemReview:
    """The review, author, note, last and written lines of an item of the answer: `review` must be there."""
    if not _is_name(data.get("review")):
        raise ValueError(f"{what} of the answer has no review")
    review = ItemReview.from_dict(data, False)
    if review is INVALID:
        raise ValueError(f"{what} of the answer has a malformed author, note, last line or written line")
    return review


@dataclass
class _Answer:
    """What `changes` answered, checked: a malformed answer changes nothing."""

    revision: int
    description_version: int
    description: ItemReview
    header: dict | None
    parts: list[dict] | None  # each part's definition and status
    statuses: dict[str, ItemReview] | None  # the review of each part's status
    records: list[dict]
    suggestions: list[Suggestion] | None
    # What the answer said a suggestion sent, by id, where it said: never taken as the state's
    # own record of it, only as evidence of which unanswered push it was.
    reported: dict = field(default_factory=dict)

    @classmethod
    def read(cls, answer, state: SyncState) -> "_Answer":
        if not isinstance(answer, dict):
            raise ValueError("the answer is not an object")
        revision = answer.get("revision")
        if not _is_count(revision, 0):
            raise ValueError("the answer has no revision")
        if revision < state.revision:
            raise ValueError("the repository answered an older revision")
        description = answer.get("description")
        if not isinstance(description, dict) or not _is_count(description.get("version"), 0):
            raise ValueError("the answer has no description")
        review = _review(description, "the description")
        header = answer.get("header")
        if "header" in answer and not isinstance(header, dict):
            raise ValueError("the answer's header is not an object")
        header = {key: copy.deepcopy(value) for key, value in header.items() if key != "parts"} if header is not None else None
        parts, statuses = cls.read_parts(answer["parts"]) if "parts" in answer else (None, None)
        known = {part["id"] for part in (parts if parts is not None else state.parts)}
        everywhere = known | {part["id"] for part in state.parts}
        suggestions = answer.get("suggestions")
        reported = {entry["id"]: copy.deepcopy(entry["content"]) for entry in suggestions
                    if isinstance(entry, dict) and isinstance(entry.get("id"), str)
                    and isinstance(entry.get("content"), (dict, str))} if isinstance(suggestions, list) else {}
        return cls(revision, description["version"], review, header, parts, statuses,
                   cls.read_records(answer.get("records"), known, everywhere),
                   cls.read_suggestions(suggestions) if "suggestions" in answer else None, reported)

    @staticmethod
    def read_parts(parts) -> tuple[list[dict], dict[str, ItemReview]]:
        if not isinstance(parts, list) or not all(isinstance(part, dict) for part in parts):
            raise ValueError("the answer's parts are not a list of objects")
        ids = [part.get("id") for part in parts]
        if not all(_is_name(i) for i in ids) or len(set(ids)) != len(ids):
            raise ValueError("the answer's parts do not each have an id of their own")
        statuses = {}
        for part in parts:
            if not _is_name(part.get("title")) or part.get("status") not in PART_STATUSES \
                    or not isinstance(part.get("fields"), list):
                raise ValueError(f"part {part['id']} of the answer has no title, status or fields")
            statuses[part["id"]] = _review(part, f"part {part['id']}")
        definitions = [{key: copy.deepcopy(value) for key, value in part.items() if key != "records" and key not in REVIEW_KEYS}
                       for part in parts]
        return definitions, statuses

    @staticmethod
    def read_records(entries, known: set, everywhere: set) -> list[dict]:
        if not isinstance(entries, list) or not all(isinstance(entry, dict) for entry in entries):
            raise ValueError("the answer's records are not a list of objects")
        seen, found = set(), []
        for entry in entries:
            record_id, part, position = entry.get("id"), entry.get("part"), entry.get("position")
            if not _is_name(record_id) or record_id in seen:
                raise ValueError("a record of the answer has no id of its own")
            seen.add(record_id)
            if not is_position(position) or not _is_count(entry.get("version"), 1) or not isinstance(entry.get("removed"), bool):
                raise ValueError(f"record {record_id} of the answer has no position, version or removed")
            review = _review(entry, f"record {record_id}")
            if part not in (everywhere if entry["removed"] else known):
                raise ValueError(f"record {record_id} of the answer is in a part the book does not have")
            content = entry.get("content")
            served = not entry["removed"] and review.review != "rejected"
            if served and content is None and review.review in REVIEWS:
                raise ValueError(f"record {record_id} of the answer has no content")
            if served and content is not None and (not isinstance(content, dict) or content.get("id") != record_id):
                raise ValueError(f"record {record_id} of the answer has no content of its own")
            kept = {"id": record_id, "part": part, "position": position, "version": entry["version"],
                    "removed": entry["removed"], "review": review.review, "author": copy.deepcopy(review.author),
                    "note": review.note, "last": copy.deepcopy(review.last),
                    "written": copy.deepcopy(review.written)}
            if served and content is not None:
                kept["content"] = copy.deepcopy(content)
            found.append(kept)
        return found

    @staticmethod
    def read_suggestions(entries) -> list[Suggestion]:
        if not isinstance(entries, list):
            raise ValueError("the answer's suggestions are not a list")
        found, seen = [], set()
        for entry in entries:
            # What was sent is not the repository's to say: the state keeps its own.
            suggestion = Suggestion.from_dict({"record": None, "part": None, "note": None}
                                              | {key: value for key, value in entry.items() if key != "content"}) \
                if isinstance(entry, dict) else None
            if suggestion is None:
                raise ValueError("a suggestion of the answer is malformed")
            if suggestion.id in seen:
                raise ValueError("the answer lists a suggestion twice")
            seen.add(suggestion.id)
            if suggestion.status != "withdrawn":
                found.append(suggestion)
        # The repository lists the newest first; the state keeps the newest last, as a push
        # adds them, so that the latest one refused is the last one of a record.
        found.reverse()
        return found
