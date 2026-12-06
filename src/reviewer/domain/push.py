"""What a push sends: one input of the protocol's `POST …/changes` per item changed here, each
made against the base (an edit or a remove with the record's version, the rejected one for an
own rejected record; an add, or a move of an own record, `after` the record before it; a status
with the base revision; the description with its version), in an order the repository can
follow; the waiting suggestions to withdraw because their change was undone here; and the sync
state once the repository has answered.

Inputs go in the document's order (the description first, then part by part, record by
record), so that each `after` names the nearest record before it, in its part here, that the
repository will hold in that part by then: one of its records there not moved away, or one an
earlier input of the push adds or moves there. A record the repository will not know there (a
held add, an add it refused at the last push and not sent again, another's record moved here, a
move that cannot be sent) is passed over; an add or a move that would follow one whose place is
not known yet (sent, its answer or the pull after it not in) waits for the pull.

An add the repository refused at an earlier push is sent again; what would follow it (an add or
a move placed after it, and what follows those) waits for its answer, in a later request of the
same push (`push_round` with the round before): after it if it was taken, past it if not. So a
record never lands before one the person put ahead of it, and one refused for a reason of its own
never takes those after it down with it.

A push goes in requests of at most 500 inputs and a body under the 2,000,000 bytes the
repository takes (`batches`), one after another, each taken all or nothing. An input too large
for any request is held (`TOO_LARGE`), never sent.

Nothing is sent twice before a pull: an input applied, or sent and not answered, is noted in
`unconfirmed` until the pull that follows; what was refused for a reason that a pull must settle
(`behind`, `cannot_move`, `rejected_record`) is noted in the state's `refused` until then.
"""
import copy
import json
from dataclasses import dataclass, field

from reviewer.domain.changes import (
    DIRECT,
    NO_PART_NOTE,
    REMOVED_NOTE,
    Change,
    description_body,
    equal_records,
    local_changes,
    rejected_suggestion,
)
from reviewer.domain.sync import RECURRING, REFUSALS, REFUSED, SEND_AGAIN, SUGGESTION_KINDS, Suggestion, SyncState

BATCH = 500  # the most inputs the repository takes in one request
# The most bytes of a request's body as UTF-8 JSON: the repository takes 2,000,000, and this
# leaves room for what an encoder may write otherwise.
BATCH_BYTES = 1_800_000
ENVELOPE = len(json.dumps({"changes": []}))  # the body's own bytes around its inputs
# A change waiting is already pushed; one never sent, or refused, is pushed (again): but one
# whose suggestion a moderator rejected only when sent again on purpose (`send_again_suggestion`;
# until then it is held `rejectedSuggestion`).
SENDABLE = ("local", "rejected", "outdated")
RECORD_KINDS = ("edit", "add", "remove")  # one waiting suggestion per record, whichever of these

CONFLICT = "in conflict; resolve it first"
AWAITING = "sent and not confirmed yet: pull first"
TOO_LARGE = "too large to send: make it shorter"
NOT_REJECTED = "that is not a rejected record of yours"
NOTHING_REJECTED = "there is no rejected suggestion to send again there"
# What `refused` codes hold a change as, until the next pull.
HOLDS = {"behind": "behind", "cannot_move": "cannotMove", "rejected_record": "rejectedRecord"}
UNPLACED = object()  # what `after` would be for a record that follows one whose place is not known
LATER = object()  # what `after` would be for a record that follows one whose answer is to come in this push


@dataclass
class Round:
    """One request of a push: its inputs, and the records whose input waits for its answer (they
    follow an add sent again after a refusal). `took` notes what the answers applied, for the
    next round to place what waited after it."""

    inputs: list[dict]
    waiting: set[str] = field(default_factory=set)
    placed: dict[str, str] = field(default_factory=dict)  # record id → part: added or moved by an applied input
    parts: set[str] = field(default_factory=set)  # the parts an applied description of this push holds

    def took(self, inputs: list[dict], results) -> None:
        """Note what of `inputs` (a batch of this round) the repository applied (`results`)."""
        for given, result in zip(inputs, results if isinstance(results, list) else []):
            if _result(result) != "applied":
                continue
            if given["kind"] == "add":
                self.placed[given["content"]["id"]] = given["part"]
            elif given["kind"] == "edit" and "part" in given:
                self.placed[given["record"]] = given["part"]
            elif given["kind"] == "description":
                self.parts |= {part["id"] for part in given["parts"] if isinstance(part, dict) and "id" in part}


def change_key(change: Change) -> str:
    """The text the page names a change by: "record:<id>" for a record's edit, add, remove or
    move (a record edited and moved is one choice), "part:<id>" for a part's status, "description"."""
    if change.kind == "description":
        return "description"
    return f"part:{change.part}" if change.kind == "status" else f"record:{change.record}"


def selected(changes: list[Change], only: list[str] | None, state: SyncState, book: dict) -> list[Change]:
    """The changes of `only`, the keys the person chose (`change_key`), in the order of `changes`
    (as `local_changes(book, state, account)` found them); all of them when `only` is None. A
    part's status goes only with every changed record of its part that a push can send (the
    protocol sends records first): one `held` keeps, never to be chosen, does not hold it back,
    as it does not in a push of everything. What is left out stays a local change, as before the
    push; `withdrawals` is still asked of all of them."""
    if only is None:
        return list(changes)
    chosen = set(only)
    kept = {id(change) for change, _ in held(changes, state, book)}
    unchosen = {c.part for c in changes if c.kind not in ("status", "description") and c.state in SENDABLE
                and id(c) not in kept and change_key(c) not in chosen}
    return [c for c in changes if change_key(c) in chosen and not (c.kind == "status" and c.part in unchosen)]


def push_round(changes: list[Change], state: SyncState, book: dict, earlier: Round | None = None) -> Round:
    """The next request of a push of `changes` (as `local_changes(book, state, account)` found
    them against `state`, the state as the answers so far left it): the first one when `earlier`
    is None, else the one after the round `earlier` was answered, which sends only what waited
    for it. A round with no inputs ends the push."""
    inputs, _, waiting = _plan(changes, state, book, earlier)
    found = Round(inputs, waiting)
    if earlier is not None:
        found.placed, found.parts = dict(earlier.placed), set(earlier.parts)
    return found


def suggestion_inputs(changes: list[Change], state: SyncState, book: dict) -> list[dict]:
    """The inputs of the first request of a push of `changes` (as `local_changes(book, state,
    account)` found them), in the order to send them. `held` says why each change left out is
    left out; what is neither waits for the answer of this request (`push_round`)."""
    return _plan(changes, state, book, None)[0]


def held(changes: list[Change], state: SyncState, book: dict) -> list[tuple[Change, str]]:
    """Every change that would be sent (local, rejected or outdated) but that a push leaves out,
    with why (a sentence, or one of the codes of `Change.held` and HOLDS), in the order of
    `changes`."""
    return _plan(changes, state, book, None)[1]


def send_again(state: SyncState, record_id: str, account: str | None = None) -> SyncState:
    """`state` with the rejected record `record_id` of `account` (the acting account; by default
    the one the copy last signed in as) marked to be sent again unchanged at the next push, to
    contest the reject: `local_changes` then shows it as an edit, `direct`. ValueError for an id
    that is not one of the account's rejected records. `state` is not changed. The mark goes
    with the rejected entry: once the record waits again, or is rejected again, it is gone."""
    account = account if account is not None else state.account
    entry = state.rejected.get(record_id)
    author = entry.author if entry is not None else None
    if entry is None or account is None or not isinstance(author, dict) or author.get("id") != account:
        raise ValueError(NOT_REJECTED)
    state = copy.deepcopy(state)
    state.rejected[record_id].send_again = True
    return state


def send_again_suggestion(state: SyncState, book: dict, account: str | None, record: str | None = None,
                          part: str | None = None, description: bool = False) -> SyncState:
    """`state` with the rejected suggestion that holds back the change of `record` (or of the
    part `part`'s status, or, with `description`, of the book's description) in `book` marked to
    be sent again as it is at the next push, to contest the reject. ValueError when no change of
    it is held as a rejected suggestion (`account` is the acting account, for how its changes
    go). `state` is not changed. Only that suggestion is marked: sent again and rejected again,
    the change is held again."""
    found = None
    for change in local_changes(book, state, account):
        about = (change.kind == "description") if description \
            else (change.kind == "status" and change.part == part) if part is not None \
            else (change.kind != "status" and change.record is not None and change.record == record)
        if about and (found := rejected_suggestion(change, book, state)) is not None:
            break
    if found is None:
        raise ValueError(NOTHING_REJECTED)
    state = copy.deepcopy(state)
    marked = state.extra.get(SEND_AGAIN)
    marked = [i for i in marked if isinstance(i, str)] if isinstance(marked, list) else []
    # Only the marks of suggestions still known stay.
    known = {s.id for s in state.suggestions}
    state.extra[SEND_AGAIN] = [i for i in marked if i in known and i != found.id] + [found.id]
    return state


def not_sent_again(state: SyncState, record: str | None = None, part: str | None = None,
                   description: bool = False) -> SyncState:
    """`state` without the marks to send again of the rejected suggestions about `record` (or the
    part `part`'s status, or the description): its change was undone. `state` is not changed."""
    marked = state.extra.get(SEND_AGAIN)
    if not isinstance(marked, list):
        return state
    about = {s.id for s in state.suggestions
             if (description and s.kind == "description") or (part is not None and s.kind == "status" and s.part == part)
             or (record is not None and s.kind != "status" and s.record == record)}
    state = copy.deepcopy(state)
    left = [i for i in marked if i not in about]
    if left:
        state.extra[SEND_AGAIN] = left
    else:
        state.extra.pop(SEND_AGAIN, None)
    return state


def refusal(change: Change, state: SyncState, book: dict) -> dict | None:
    """{code, message, problems?}: why the repository refused the input of `change` the last
    time it was sent, for a reason of its own (it is sent again, and refused again, until it is
    changed); None when it was not, or when the change no longer says what was sent."""
    found = state.extra.get(RECURRING)
    found = found if isinstance(found, dict) else {}
    if change.kind == "description":
        entry, now = found.get("description"), _body(description_body(book, state))
    else:
        by_id = found.get("parts" if change.kind == "status" else "records")
        entry = by_id.get(change.part if change.kind == "status" else change.record) if isinstance(by_id, dict) else None
        now = change.after
    if not isinstance(entry, dict) or not isinstance(entry.get("code"), str):
        return None
    sent = entry.get("content")
    if not (equal_records(sent, now) if isinstance(sent, dict) or isinstance(now, dict) else sent == now):
        return None
    message = entry.get("message")
    shown = {"code": entry["code"], "message": message if isinstance(message, str) else ""}
    problems = entry.get("problems")
    return shown | ({"problems": list(problems)} if isinstance(problems, list) else {})


def _refusals(state: SyncState) -> dict:
    found = state.extra.get(REFUSED)
    return found if isinstance(found, dict) else {}


def _plan(changes: list[Change], state: SyncState, book: dict, earlier: Round | None) \
        -> tuple[list[dict], list[tuple[Change, str]], set[str]]:
    """(the inputs to send now, the changes held and why, the records that wait for the answer)."""
    refused = _refusals(state)
    by_record = refused.get("records") if isinstance(refused.get("records"), dict) else {}
    by_part = refused.get("parts") if isinstance(refused.get("parts"), dict) else {}
    noted = {_noted_about(entry) for entry in state.unconfirmed}
    order = {part["id"]: [item["id"] for item in part["records"]] for part in book["parts"]}
    parts = {part["id"] for part in state.parts} | (earlier.parts if earlier is not None else set())
    only = earlier.waiting if earlier is not None else None  # a later round sends only what waited
    placed = earlier.placed if earlier is not None else {}
    # Where the repository holds each record, as the inputs so far leave it.
    where = {i: base.part for i, base in state.records.items()} | {i: r.part for i, r in state.rejected.items()} | placed
    sendable = [c for c in changes if c.state in SENDABLE]
    moves = {c.record: c for c in sendable if c.kind == "moved"}
    inputs, kept = [], []
    refused_adds = {k: v for k, v in refused["adds"].items() if isinstance(v, str)} \
        if isinstance(refused.get("adds"), dict) else {}
    passed_over = set(refused_adds)  # where the repository will not have them
    retrying: set[str] = set()  # refused adds sent again now: what follows them waits for the answer
    later: set[str] = set()  # records whose input waits for the answer of this request
    stuck: set[str] = set()  # records whose move is not sent: the repository has them elsewhere
    unplaced: set[str] = set()  # records added or moved by a push whose outcome is not known yet
    moves_sent: dict[str, bool] = {}  # an edit sent without its move, which waits for the pull
    too_large: set[str] = set()  # records whose input is too large for any request: held

    def anchor(record_id: str, part_id: str):
        """The record to place `record_id` after, None for the first place, UNPLACED, or LATER."""
        ids = order.get(part_id, [])
        for before in reversed(ids[:ids.index(record_id)] if record_id in ids else []):
            if before in unplaced:
                return UNPLACED
            if before in retrying or before in later:
                return LATER
            if before in stuck or (before in passed_over and before not in placed):
                continue
            if where.get(before) == part_id:
                return before
        return None

    def keep(change: Change, why: str) -> None:
        if change.record in placed:
            return  # applied by an earlier request of this push: where it went is known
        kept.append((change, why))
        if change.kind == "moved":
            stuck.add(change.record)
            if why == AWAITING:
                unplaced.add(change.record)
        elif change.kind == "add" and why == AWAITING:
            unplaced.add(change.record)

    def send(change: Change, given: dict, part: str | None) -> None:
        """Send `given` for `change` now, unless this is a later round it did not wait for, or it
        is too large for any request."""
        record_id = change.record
        if only is not None and record_id not in only:
            if change.kind == "moved" or (part is not None and change.kind != "add"):
                stuck.add(record_id)  # sent or held before: the repository has it where it was
            return
        if _too_large(given):
            too_large.add(record_id)
            keep(change, TOO_LARGE)
            return
        inputs.append(given)
        if part is not None:
            where[record_id] = part
        if change.kind == "add" and record_id in refused_adds:
            retrying.add(record_id)

    def version(record_id: str) -> int:
        base = state.records.get(record_id)
        return base.version if base is not None else state.rejected[record_id].version

    for change in sendable:
        if change.kind in ("description", "status") and only is not None:
            continue
        if change.kind in ("description", "status") and change.held is not None:
            kept.append((change, change.held))  # the repository would refuse it, or it is another's to send
            continue
        if change.kind == "description":
            if ("description",) in noted:
                kept.append((change, AWAITING))
            elif refused.get("description") in HOLDS:
                kept.append((change, HOLDS[refused["description"]]))
            elif _too_large(given := {"kind": "description", "version": state.description_version}
                            | description_body(book, state)):
                kept.append((change, TOO_LARGE))
            else:
                inputs.append(given)
                if change.goes == DIRECT:  # applied, it adds the parts made here, for what follows
                    parts |= {part["id"] for part in book["parts"]}
            continue
        if change.kind == "status":
            if ("part", change.part) in noted:
                kept.append((change, AWAITING))
            elif by_part.get(change.part) in HOLDS:
                kept.append((change, HOLDS[by_part[change.part]]))
            else:
                inputs.append({"kind": "status", "part": change.part, "revision": state.revision, "status": change.after})
            continue
        record_id = change.record
        if change.held is not None:
            keep(change, change.held)  # the repository would refuse it whoever sent it
            continue
        if record_id in state.conflicts:
            keep(change, CONFLICT)
            continue
        if ("record", record_id) in noted:
            keep(change, AWAITING)
            continue
        code = by_record.get(record_id)
        if code in ("behind", "rejected_record"):
            keep(change, HOLDS[code])
            continue
        if change.kind == "remove":
            send(change, {"kind": "remove", "record": record_id, "version": version(record_id)}, None)
        elif change.kind == "add":
            if record_id in state.removed:
                keep(change, REMOVED_NOTE)
            elif change.part not in parts:
                keep(change, NO_PART_NOTE)
            elif (after := anchor(record_id, change.part)) is UNPLACED:
                keep(change, AWAITING)
            elif after is LATER:
                later.add(record_id)
            else:
                send(change, {"kind": "add", "part": change.part, "after": after, "content": copy.deepcopy(change.after)},
                     change.part)
        elif change.kind == "moved":
            if record_id in too_large:
                keep(change, TOO_LARGE)  # its edit is held, and the move goes with it
            elif code == "cannot_move":
                keep(change, HOLDS[code])
            elif change.part not in parts:
                keep(change, NO_PART_NOTE)
            elif any(c.kind == "edit" and c.record == record_id for c in sendable):
                if moves_sent.get(record_id) is False:
                    keep(change, AWAITING)  # its content goes alone: the move waits for the pull
            elif (after := anchor(record_id, change.part)) is UNPLACED:
                keep(change, AWAITING)
            elif after is LATER:
                later.add(record_id)
            else:
                send(change, {"kind": "edit", "record": record_id, "version": version(record_id),
                              "content": copy.deepcopy(change.after), "part": change.part, "after": after}, change.part)
        else:  # an edit: with the record's move, when there is one to send
            move = moves.get(record_id)
            given = {"kind": "edit", "record": record_id, "version": version(record_id), "content": copy.deepcopy(change.after)}
            part = None
            if move is not None and move.held is None and move.goes == DIRECT and code != "cannot_move" and move.part in parts:
                after = anchor(record_id, move.part)
                if after is UNPLACED:
                    moves_sent[record_id] = False
                elif after is LATER:
                    later.add(record_id)  # the edit goes with its move, once what it follows is answered
                    continue
                else:
                    given |= {"part": move.part, "after": after}
                    part = move.part
            send(change, given, part)
    return inputs, kept, later


def _size(given: dict) -> int:
    """The bytes of an input in a request's body, as UTF-8 JSON."""
    return len(json.dumps(given, ensure_ascii=False).encode("utf-8"))


def _too_large(given: dict) -> bool:
    """Whether an input alone makes a body larger than a request may be."""
    return ENVELOPE + _size(given) > BATCH_BYTES


def batches(inputs: list[dict]) -> list[list[dict]]:
    """`inputs` in requests, in order: each of at most BATCH inputs and a body of at most
    BATCH_BYTES. Each request is taken all or nothing; a later one may name in `after` a
    record an earlier one adds, which the repository holds by then."""
    found: list[list[dict]] = []
    size = 0
    for given in inputs:
        more = _size(given)
        if found and len(found[-1]) < BATCH and size + len(", ") + more <= BATCH_BYTES:
            found[-1].append(given)
            size += len(", ") + more
        else:
            found.append([given])
            size = ENVELOPE + more
    return found


def _about(suggestion: Suggestion) -> tuple:
    if suggestion.kind == "description":
        return ("description",)
    return ("part", suggestion.part) if suggestion.kind == "status" else ("record", suggestion.record)


def withdrawals(changes: list[Change], state: SyncState) -> list[str]:
    """The ids of the waiting suggestions whose change was undone: nothing is left to send
    for their record (or, for a status, their part; or the description). One whose item changed
    in another way is not among them: pushing the new change replaces it in the repository. Nor
    is one sent from another copy of the book: nothing was undone here, this copy never had it."""
    left = {("record", c.record) for c in changes if c.kind in RECORD_KINDS} \
        | {("part", c.part) for c in changes if c.kind == "status"} \
        | {("description",) for c in changes if c.kind == "description"}
    return [s.id for s in state.suggestions if s.status == "waiting" and s.kind in SUGGESTION_KINDS and not s.elsewhere
            and _about(s) not in left]


def _body(given: dict) -> dict:
    return {"header": copy.deepcopy(given.get("header")), "parts": copy.deepcopy(given.get("parts"))}


def _noted(given: dict) -> dict:
    """An input as the state notes it while its answer, or the pull after it, is awaited."""
    kind = given["kind"]
    if kind == "status":
        return {"kind": kind, "record": None, "part": given["part"], "content": given["status"]}
    if kind == "description":
        return {"kind": kind, "record": None, "part": None, "content": _body(given)}
    if kind == "add":
        return {"kind": kind, "record": given["content"]["id"], "part": given["part"], "content": copy.deepcopy(given["content"])}
    return {"kind": kind, "record": given["record"], "part": given.get("part"), "content": copy.deepcopy(given.get("content"))}


def _noted_about(entry: dict) -> tuple:
    if entry["kind"] == "description":
        return ("description",)
    return ("part", entry["part"]) if entry["kind"] == "status" else ("record", entry["record"])


def awaiting(state: SyncState, inputs: list[dict]) -> SyncState:
    """The state with `inputs` noted as sent and not yet answered, after what was noted before:
    an earlier note of the same item stays, since which of them reached the repository is for
    the next pull to say. A note already there is not made twice. `state` is not changed."""
    state = copy.deepcopy(state)
    for entry in (_noted(given) for given in inputs):
        if entry not in state.unconfirmed:
            state.unconfirmed.append(entry)
    return state


def unawaited(state: SyncState, inputs: list[dict]) -> SyncState:
    """The state with the notes of `inputs` taken out: they were answered, or surely not stored
    (a whole push refused, `429` among them)."""
    state = copy.deepcopy(state)
    for entry in (_noted(given) for given in inputs):
        if entry in state.unconfirmed:
            state.unconfirmed.remove(entry)
    return state


def _result(result) -> str | None:
    """"suggestion", "applied", "error", or None for a result of none of them."""
    if not isinstance(result, dict):
        return None
    if isinstance(result.get("suggestion"), str) and result["suggestion"]:
        return "suggestion"
    if isinstance(result.get("applied"), dict):
        return "applied"
    if isinstance(result.get("error"), dict):
        return "error"
    return None


def apply_results(state: SyncState, inputs: list[dict], results: list) -> tuple[SyncState, int]:
    """The state once the repository answered `results` for `inputs`, one for one, and how many
    were applied. A `suggestion` is a waiting suggestion, in place of the one waiting for the
    same item (which the repository withdrew). An `applied` input is the repository's text now:
    it stays noted in `unconfirmed` until the pull that follows, and is not sent again before.
    An `error` leaves the change local; `behind`, `cannot_move` and `rejected_record` are noted
    in `refused` until the next pull. A result of none of the three is taken as an input the
    repository did not take: the change stays local. The notes `awaiting` made of `inputs` go,
    and so do the earlier notes of each item whose input was taken. `state` is not changed."""
    if not isinstance(results, list) or len(inputs) != len(results):
        raise ValueError("the repository answered a different number of results")
    state = unawaited(state, inputs)
    kinds = [_result(result) for result in results]
    taken = {_noted_about(_noted(given)) for given, kind in zip(inputs, kinds) if kind in ("suggestion", "applied")}
    state.unconfirmed = [entry for entry in state.unconfirmed if _noted_about(entry) not in taken]
    refused = copy.deepcopy(_refusals(state))
    adds = dict(refused["adds"]) if isinstance(refused.get("adds"), dict) else {}
    recurring = copy.deepcopy(state.extra.get(RECURRING)) if isinstance(state.extra.get(RECURRING), dict) else {}
    applied = 0
    for given, result, kind in zip(inputs, results, kinds):
        about = _noted_about(_noted(given))
        _note_recurring(recurring, about, _noted(given)["content"], result["error"] if kind == "error" else None)
        if given["kind"] == "add":
            record_id = given["content"]["id"]
            if kind == "error":
                code = result["error"].get("code")
                adds[record_id] = code if isinstance(code, str) else ""  # later adds are not placed after it
            elif kind in ("applied", "suggestion"):
                adds.pop(record_id, None)
        if kind == "applied":
            applied += 1
            state.unconfirmed.append(_noted(given))
        elif kind == "suggestion":
            content = _noted(given)["content"]
            record = given["content"]["id"] if given["kind"] == "add" else given.get("record")
            part = given["part"] if given["kind"] in ("status", "add") else None
            made = Suggestion(result["suggestion"], given["kind"], record, part, "waiting", None, content)
            state.suggestions = [s for s in state.suggestions if not (s.status == "waiting" and s.kind in SUGGESTION_KINDS
                                                                      and _about(s) == _about(made))]
            state.suggestions.append(made)
        elif kind == "error" and result["error"].get("code") in REFUSALS:
            code = result["error"]["code"]
            if about[0] == "description":
                refused["description"] = code
            else:
                refused.setdefault("records" if about[0] == "record" else "parts", {})[about[1]] = code
    if adds:
        refused["adds"] = adds
    else:
        refused.pop("adds", None)
    if refused:
        state.extra[REFUSED] = refused
    else:
        state.extra.pop(REFUSED, None)
    recurring = {key: value for key, value in recurring.items() if value}
    if recurring:
        state.extra[RECURRING] = recurring
    else:
        state.extra.pop(RECURRING, None)
    return state, applied


def _note_recurring(recurring: dict, about: tuple, content, error) -> None:
    """Note in `recurring` (RECURRING's value) the refusal `error` of the input about `about`
    when it is for a reason of its own; else take that item's note out."""
    code = error.get("code") if isinstance(error, dict) else None
    entry = None
    if isinstance(code, str) and code not in REFUSALS:
        message, problems = error.get("message"), error.get("problems")
        entry = {"code": code, "message": message if isinstance(message, str) else "", "content": copy.deepcopy(content)}
        if isinstance(problems, list) and all(isinstance(p, str) for p in problems):
            entry["problems"] = list(problems)
    if about[0] == "description":
        if entry is None:
            recurring.pop("description", None)
        else:
            recurring["description"] = entry
        return
    key = "records" if about[0] == "record" else "parts"
    by_id = recurring.get(key) if isinstance(recurring.get(key), dict) else {}
    if entry is None:
        by_id.pop(about[1], None)
    else:
        by_id[about[1]] = entry
    recurring[key] = by_id
