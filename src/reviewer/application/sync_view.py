"""The SyncView of a book: what the page is shown of the book's repository, its local changes
and how each goes, its conflicts, reviews and last lines, built from the document and its sync
state alone (no request is made for it). And the shapes of what a pull and a push say."""
import copy

from reviewer.application.library import WORKING, Library
from reviewer.domain import push as push_rules
from reviewer.domain.changes import NO_PART_NOTE, REMOVED_NOTE, Change, local_changes, rejected_suggestion
from reviewer.domain.pull import Pulled
from reviewer.domain.push import AWAITING, CONFLICT, RECORD_KINDS, TOO_LARGE, held, suggestion_inputs, withdrawals
from reviewer.domain.restore import own_rejected
from reviewer.domain.sync import SUGGESTION_KINDS, ItemReview, SyncState, acting_account, is_own, is_publishing
from reviewer.vendor.gds_validate import validate_book

# In the state's unknown keys: the repository answered `410 book_removed`, {"note": its note}.
BOOK_REMOVED = "bookRemoved"
# In the state's unknown keys: a pull is writing the document (true): written with the state
# before it, gone with the state written after it. Found there, the document may hold the
# repository's changes while the base does not: the view says a pull is owed, a push pulls first.
PULLING = "pulling"
# Why a change is not sent, by its code, and the sentence the page translates.
HELD = {
    "conflict": CONFLICT,
    "awaiting": AWAITING,
    "removedId": REMOVED_NOTE,
    "noPart": NO_PART_NOTE,
    "behind": "changed in the repository since it was pulled: pull first",
    "cannotMove": "this record is not yours to move: the move stays in this copy",
    "rejectedRecord": "a rejected record can be changed only by its author: undo this change",
    "otherAccount": "written while signed in as another account: sign in as it to send this, or undo it",
    "rejectedSuggestion": "this suggestion was rejected: change it, or send it again",
    "tooLarge": TOO_LARGE,
}
# Held as a rejected suggestion whose text this copy does not know (learnt from a lost answer):
# any change of the item is taken for it, so changing it further does not send it.
HELD_TEXT_UNKNOWN = "this suggestion was rejected: send it again, or undo it"
HELD_CODES = {sentence: code for code, sentence in HELD.items()}
# The actions of a last line that say who wrote the item's text, as its `written` line would. Not
# `approved`: its line names the moderator, and the text is the suggestion's author's.
WRITING_ACTIONS = ("created", "changed", "removed")


def local_view(library: Library, book_id: str) -> dict:
    """The SyncView of a local book: the same keys, nothing of a repository."""
    return {"repository": None, "revision": None, "incoming": None, "changes": [], "conflicts": [],
            "canPush": False, "signedIn": False, "problems": [], "needsPull": False, "elsewhere": 0, "withdrawals": 0,
            "shadowed": library.shadowed(book_id),
            "unreadableLink": library.unreadable_link(book_id),
            "progress": None, "account": None, "review": {"records": {}, "parts": {}, "description": None},
            "last": {"records": {}, "parts": {}, "description": None},
            "written": {"records": {}, "parts": {}, "description": None}, "rejected": [], "bookRemoved": None,
            "rebasing": False, "rebaseNeedsSignIn": False, "throttled": None, "pullCutShort": False,
            "changedHere": {"records": [], "parts": [], "description": False}}


def book_view(library: Library, book_id: str, book: dict, state: SyncState, entry: dict | None, signed: dict | None,
              incoming: int | None) -> dict:
    """The SyncView of a book of a repository (`entry` its entry in the list, None when it is not
    listed; `signed` the session there, if any; `incoming` what a check last counted). Never asks
    the repository."""
    account = acting_account(signed["id"] if signed else None, state)
    unbased = is_unbased(state)
    removed = is_removed(state)
    changes = [] if unbased else local_changes(book, state, account)
    reasons = {id(change): why for change, why in held(changes, state, book)
               # Before the rebase whose a record is, and so whether it may be moved, is not known.
               if not (state.rebase and why == "cannotMove")}
    can_push = bool(suggestion_inputs(changes, state, book) or withdrawals(changes, state))
    records = {record["id"]: (record, part["id"]) for part in book["parts"] for record in part["records"]}
    name = library.transcript_name(book_id)
    progress = None if unbased else {"records": len(state.records),
                                     "accepted": sum(1 for b in state.records.values() if b.review.review == "accepted")}
    view = {
        "repository": {"address": state.repository, "name": entry["name"] if entry else state.repository},
        "revision": state.revision,
        "incoming": incoming,
        "changes": [_change(change, book, state, reasons.get(id(change)), _replaces_elsewhere(change, state))
                    | {"key": push_rules.change_key(change), "refusal": push_rules.refusal(change, state, book)}
                    | _text_unknown(change, book, state)
                    for change in changes],
        "conflicts": [_conflict(i, records.get(i), book, state) for i in sorted(state.conflicts)],
        "canPush": entry is not None and signed is not None and not state.conflicts and not removed and can_push,
        "signedIn": signed is not None,
        # What this account sent from another copy of the book and still waits there.
        "elsewhere": sum(1 for s in state.suggestions
                         if s.elsewhere and s.status == "waiting" and s.kind in SUGGESTION_KINDS),
        # This copy's waiting suggestions whose change was undone: any push withdraws them.
        "withdrawals": 0 if unbased else len(withdrawals(changes, state)),
        "problems": validate_book(book, None if name == WORKING else name),
        "shadowed": None,
        "unreadableLink": False,
        # Until a pull says what arrived of a push, a change of it may be there already; and
        # a pull cut short between its two writes is owed again.
        "needsPull": bool(state.unconfirmed) or is_pulling(state),
        "pullCutShort": is_pulling(state),
        "progress": progress,
        "account": {"id": signed["id"], "name": signed.get("name", "")} if signed else None,
        "review": _review(state, account),
        "last": _last(state),
        "written": _written(state),
        "changedHere": _changed_here(changes, reasons),
        "rejected": [{"record": i, "title": _record_title(_rejected_text(i, kept, records),
                                                           _definition(book, state, kept.part), i),
                      "note": kept.note}
                     for i, kept in sorted(state.rejected.items(), key=lambda item: item[1].position)
                     if own_rejected(kept, account)],
        "bookRemoved": copy.deepcopy(state.extra[BOOK_REMOVED]) if removed else None,
        "rebasing": state.rebase,
        "rebaseNeedsSignIn": state.rebase and signed is None,
        # Said by a push the repository answered `429`: try again in `minutes`.
        "throttled": None,
    }
    if is_publishing(state):
        view["publishing"] = True  # published, and not all of it done here yet
    return view


def _text_unknown(change: Change, book: dict, state: SyncState) -> dict:
    """{"textUnknown": true, "held": …} for a change held by a rejected suggestion whose text is
    not known here; else nothing."""
    suggestion = rejected_suggestion(change, book, state)
    if suggestion is None or suggestion.content is not None:
        return {}
    return {"textUnknown": True, "held": HELD_TEXT_UNKNOWN}


def is_pulling(state: SyncState | None) -> bool:
    """Whether a pull wrote the document and not yet its state."""
    return state is not None and state.extra.get(PULLING) is True


def is_removed(state: SyncState | None) -> bool:
    return state is not None and isinstance(state.extra.get(BOOK_REMOVED), dict)


def is_unbased(state: SyncState) -> bool:
    """Whether the state notes a publication whose base is still to be taken."""
    return is_publishing(state) and not state.header


def pulled_view(pulled: Pulled) -> dict:
    titles = {part["id"]: _part_title(part) for part in pulled.book["parts"]}
    return {"updated": pulled.updated, "conflicts": len(pulled.conflicts),
            "statusReset": [titles.get(part_id, part_id) for part_id in pulled.status_reset],
            "kept": copy.deepcopy(pulled.kept), "superseded": pulled.superseded, "accepted": pulled.accepted,
            "rejected": list(pulled.rejected), "restored": list(pulled.restored)}


def pushed_view(sent: int = 0, applied: int = 0, refused: list | None = None, withdrawn: int = 0,
                needs_pull: bool = False, unknown: int = 0, reread: bool = False) -> dict:
    """What a push did, the same keys whichever way it went. `unknown`: the results of a kind
    this version does not know (the change stays local). `reread`: the push wrote the book
    before sending (it finished a publication, or pulled first), to be read again."""
    return {"sent": sent, "applied": applied, "refused": refused or [], "withdrawn": withdrawn,
            "needsPull": needs_pull, "unknown": unknown, "reread": reread}


def refused_input(given: dict, error) -> dict:
    """What the page is told of one input the repository refused: what it was about, and why."""
    error = error if isinstance(error, dict) else {}
    found = {"kind": given["kind"]}
    if given["kind"] == "add":
        found |= {"record": given["content"]["id"], "part": given["part"]}
    elif given["kind"] == "status":
        found["part"] = given["part"]
    elif given["kind"] != "description":
        found["record"] = given["record"]
    code, message, problems = error.get("code"), error.get("message"), error.get("problems")
    found |= {"code": code if isinstance(code, str) else "", "message": message if isinstance(message, str) else ""}
    if isinstance(problems, list) and all(isinstance(p, str) for p in problems):
        found["problems"] = list(problems)
    return found


def _item_review(review: ItemReview, account: str | None) -> dict | None:
    """An item's review as the view lists it: only what is not accepted (nor not known yet)."""
    if not isinstance(review.review, str) or review.review == "accepted":
        return None
    author = review.author.get("name") if isinstance(review.author, dict) else None
    found = {"state": review.review, "author": author if isinstance(author, str) else None,
             "own": is_own(review, account)}
    return found | ({"note": review.note} if review.note is not None else {})


def _review(state: SyncState, account: str | None) -> dict:
    """The items not accepted; a record whose review is not known yet (a rebase to come) is
    there as None, never left out (that would read as accepted)."""
    unknown = {i for i, b in state.records.items() if not isinstance(b.review.review, str)}
    records = {i: _item_review(b.review, account) for i, b in state.records.items()}
    for record_id, entry in state.rejected.items():
        review = entry.extra.get("review") if isinstance(entry.extra.get("review"), str) else "rejected"
        records[record_id] = _item_review(ItemReview(review, entry.author, entry.last, entry.note, entry.written), account)
    parts = {part_id: _item_review(review, account) for part_id, review in state.statuses.items()}
    return {"records": {i: r for i, r in records.items() if r is not None or i in unknown},
            "parts": {i: r for i, r in parts.items() if r is not None},
            "description": _item_review(state.description, account)}


def _last(state: SyncState) -> dict:
    """Each item's last line, from the base: none needs a request of its own."""
    return _lines(state, lambda r: r.last)


def _written(state: SyncState) -> dict:
    """Each item's `written` line (who wrote its text), shaped as `_last`'s. A state from before
    the line has none on an item no pull has brought since (the next pull asks for everything):
    its last line stands in for it only when it says who wrote the text (one of WRITING_ACTIONS);
    an item whose last line is a moderator's (an accept, an approval, a reject) has none."""
    return _lines(state, lambda r: r.written or _writing(r.last))


def _writing(last: dict | None) -> dict | None:
    """`last` when it says who wrote the text (one of WRITING_ACTIONS), else None."""
    return last if last is not None and last.get("action") in WRITING_ACTIONS else None


def _lines(state: SyncState, line) -> dict:
    """The line `line(item)` of every record, part status and the description that has one."""
    records = {i: copy.deepcopy(line(b.review)) for i, b in state.records.items() if line(b.review)}
    records |= {i: copy.deepcopy(line(r)) for i, r in state.rejected.items() if line(r)}
    parts = {i: copy.deepcopy(line(r)) for i, r in state.statuses.items() if line(r)}
    description = copy.deepcopy(line(state.description)) if line(state.description) else None
    return {"records": records, "parts": parts, "description": description}


def _changed_here(changes: list[Change], reasons: dict) -> dict:
    """The items changed here and not sent: a record edited, moved or added, a part's status,
    the description. A change sent whose answer is not confirmed yet (held AWAITING) is not."""
    records, parts, description = [], [], False
    for change in changes:
        if change.state != "local" or reasons.get(id(change)) in (AWAITING, "awaiting"):
            continue
        if change.kind in ("edit", "moved", "add") and change.record not in records:
            records.append(change.record)
        elif change.kind == "status" and change.part not in parts:
            parts.append(change.part)
        elif change.kind == "description":
            description = True
    return {"records": records, "parts": parts, "description": description}


def _part_title(part: dict) -> str:
    return str(part.get("title") or part["id"])


def _definition(book: dict, state: SyncState, part_id: str) -> dict:
    """The part as the document has it, else as the base does."""
    return next((p for p in book["parts"] if p["id"] == part_id), None) \
        or next((p for p in state.parts if p["id"] == part_id), {"id": part_id})


def _rejected_text(record_id: str, entry, records: dict):
    return records[record_id][0] if record_id in records else entry.content


def _replaces_elsewhere(change: Change, state: SyncState) -> bool:
    """Whether pushing `change` replaces a suggestion this account sent from another copy of
    the book (or one sent from here whose answer was lost: it cannot be told apart), which
    waits for the same record (or, for a status, the same part; or the description)."""
    if change.kind not in RECORD_KINDS + ("status", "description"):
        return False
    return any(s.elsewhere and s.status == "waiting" and s.kind in SUGGESTION_KINDS
               and ((s.kind == "status" and s.part == change.part) if change.kind == "status"
                    else s.kind == "description" if change.kind == "description"
                    else (s.kind in RECORD_KINDS and s.record == change.record))
               for s in state.suggestions)


def _held(why: str | None) -> dict:
    if not why:
        return {}
    sentence = HELD.get(why, why)  # a code of Change.held, or one of push.py's sentences
    code = why if why in HELD else HELD_CODES.get(why)
    return {"held": sentence} | ({"heldCode": code} if code else {})


def _change(change: Change, book: dict, state: SyncState, why: str | None, replaces_elsewhere: bool) -> dict:
    if change.kind == "description":
        # The book's description: titled by the book; no record, no part.
        title = book.get("title") or state.header.get("title")
        found = {"kind": "description", "title": title if isinstance(title, str) else "",
                 "before": change.before, "after": change.after, "state": change.state}
        if change.note is not None:
            found["note"] = change.note
        return found | {"goes": change.goes} | _held(why) | {"replacesElsewhere": replaces_elsewhere}
    found = {"kind": change.kind}
    if change.record is not None:
        found["record"] = change.record
    found["part"] = change.part
    found["title"] = _title(change, _definition(book, state, change.part))
    if change.before is not None:
        found["before"] = change.before
    if change.after is not None:
        found["after"] = change.after
    found["state"] = change.state
    if change.note is not None:
        found["note"] = change.note
    found["goes"] = change.goes
    if change.kind == "moved":
        found["from"] = _base_place(change.record, state)
    return found | _held(why) | {"replacesElsewhere": replaces_elsewhere}


def _base_place(record_id: str, state: SyncState) -> dict:
    """Where a record was in the base: {part, after}, `after` the record served before it in
    that part (None: it was first)."""
    base = state.records.get(record_id) or state.rejected.get(record_id)
    if base is None:
        return {"part": None, "after": None}
    before = [(b.position, i) for i, b in state.records.items()
              if i != record_id and b.part == base.part and b.position < base.position]
    return {"part": base.part, "after": max(before)[1] if before else None}


def _conflict(record_id: str, mine: tuple[dict, str] | None, book: dict, state: SyncState) -> dict:
    """A record changed on both sides: in its part here (else in the repository's), titled as
    its change is; a side that removed it (or rejected it: then its author is named) is None."""
    base = state.records.get(record_id)
    rejected = state.rejected.get(record_id)
    theirs = copy.deepcopy(base.content) if base is not None else None
    part_id = mine[1] if mine is not None else base.part if base is not None \
        else rejected.part if rejected is not None else None
    content = mine[0] if mine is not None else theirs
    title = _record_title(content, _definition(book, state, part_id), record_id)
    found = {"record": record_id, "part": part_id, "title": title,
             "mine": copy.deepcopy(mine[0]) if mine is not None else None, "theirs": theirs}
    if base is None and rejected is not None and isinstance(rejected.author, dict) \
            and isinstance(rejected.author.get("name"), str):
        found["rejectedAuthor"] = rejected.author["name"]
    return found


def _title(change: Change, part: dict) -> str:
    """A record by the value of its part's first field (the record's id when that is empty), a
    status by its part's title."""
    if change.kind == "status":
        return _part_title(part)
    return _record_title(change.after if change.after is not None else change.before, part, change.record)


def _record_title(record, part: dict, record_id: str) -> str:
    """The value of the part's first field in `record`; `record_id` when that is empty."""
    fields = part.get("fields") or []
    first = fields[0] if isinstance(fields, list) and fields else None
    key = first.get("key") if isinstance(first, dict) else None
    values = record.get("fields") if isinstance(record, dict) else None
    value = values.get(key) if isinstance(values, dict) and key else None
    return value if isinstance(value, str) and value else record_id
