"""What a book from a repository remembers of it, as the protocol's sync state asks: the
repository and the book's id in it, the account this copy last signed in as there, the
revision the local copy is at, the text the repository serves (the base that the local file
is compared with: what differs is a local change, ready to be pushed), the review state and
last line of every record, part status and the description, the copy's rejected records, and
the suggestions sent from here.

None of this goes into the transcript, which stays a plain document of the spec.
"""
import copy
import math
import re
from dataclasses import dataclass, field

FORMAT = 2
# waiting: not reviewed yet, with its author. accepted: a moderator accepted this text.
# rejected (records only): a moderator refused it, with a note; it is out of the book.
# A review, kind, action or suggestion status a repository adds later is kept as it comes
# (the protocol asks a client to tolerate unknown values): it is never the copy's own.
REVIEWS = ("waiting", "accepted", "rejected")
# The actions an item's last line may have: those that changed its text or its review state.
BLAME_ACTIONS = ("created", "changed", "approved", "accepted", "rejected", "removed")
PART_STATUSES = ("draft", "done")
SUGGESTION_KINDS = ("edit", "add", "remove", "status", "description")
# waiting: not yet decided. approved: it is the repository's text now. rejected: a
# moderator said no. outdated: another suggestion for the record was approved first.
# withdrawn: its author took it back.
SUGGESTION_STATUSES = ("waiting", "approved", "rejected", "outdated", "withdrawn")
ADDRESS = re.compile(r"https?://\S+")
REVIEW_KEYS = ("review", "author", "note", "last", "written")
BASE_KEYS = ("part", "position", "version", "content") + REVIEW_KEYS
REJECTED_KEYS = ("part", "position", "version", "note", "author", "last", "written", "content", "sendAgain")
SUGGESTION_KEYS = ("id", "kind", "record", "part", "status", "note", "content", "elsewhere")
KNOWN_KEYS = ("format", "repository", "book", "account", "revision", "header", "parts", "description", "statuses",
              "records", "rejected", "removed", "conflicts", "suggestions", "unconfirmed", "rebase", "wrote")
# A file of format 1 had these too: the book's status and whether this account uploaded it,
# which a state no longer keeps (review is per item, and ownership is by account).
FORMAT_1_KEYS = ("format", "repository", "book", "revision", "status", "uploader", "header", "parts", "records",
                 "removed", "conflicts", "suggestions", "unconfirmed")
UNCONFIRMED_KEYS = ("kind", "record", "part", "content")
# In the state's unknown keys: the repository took the book, and what publishing does after
# that (the id in the document, the file renamed, the base taken) is not all done yet. Its
# value says what was sent: {"id": the document's id before publishing, "sha256": of the bytes}.
PUBLISHING = "publishing"
# In the state's unknown keys of a file of format 1: the document of a whole-book replacement
# the repository took at the state's revision, whose own pull did not follow. The rebase takes
# it as the text sent (pull.py's `after_replace`) and then forgets it.
AFTER_REPLACE = "afterReplace"
# In the state's unknown keys: what the last push was refused for, item by item, until the next
# pull: {"records": {id: code}, "parts": {id: code}, "description": code}, each code one of
# REFUSALS. What it names is held, not sent again, until a pull has refreshed it. And "adds":
# {id: code} of local adds the repository refused (for any reason), kept until one is taken: a
# later add is not placed after them, which the repository does not know.
REFUSED = "refused"
REFUSALS = ("behind", "cannot_move", "rejected_record")
# In the state's unknown keys: the last refusal of each item's input for a reason of its own
# (not one of REFUSALS, which a pull settles): {"records": {id: refusal}, "parts": {id: refusal},
# "description": refusal}, each {"code", "message", "problems"?, "content": what was sent}. The
# change is sent again at every push, and refused again until it is changed: its refusal is said
# with it while it still says what was sent. Pulls keep it; an input taken takes it away.
RECURRING = "recurring"
# In an own rejected record's unknown keys: it was rejected again at a higher version than the
# text this copy keeps of it (reworked from another copy in between), so the text it keeps may
# not be the one rejected: it is read again from the book's rejected records. Stored only when true.
STALE_TEXT = "staleText"
# In the state's unknown keys: [ids] of the accounts this copy signed in as before the one it
# last signed in as. Their waiting and rejected items changed here are theirs to send, held
# `otherAccount` for anyone else (no text goes under two names); an account back is taken out.
EARLIER_ACCOUNTS = "earlierAccounts"
# In the state's unknown keys: what was changed here, sent or not, when another account first
# acted on the copy, each with the account it was made under (the one the copy last signed in as
# then): {"records": {id: {"account", "content"}}, "parts": {id: {"account", "content"}},
# "description": {"account", "content"}}, `content` what the change says (a record, None for a
# removal; a status; of the description only the keys, parts and order it changes, as
# changes.py's `_description_said` puts them). Such a change, while it still says that (the
# description: nothing but that, whatever a pull does to the keys it leaves alone), is held
# `otherAccount` for anyone but its account; changed further it is the acting account's.
EARLIER_CHANGES = "earlierChanges"
# In the state's unknown keys: the account signed in that saved a change here while another was
# the copy's (`account`), before any pull made it the copy's: the changes made until then were
# noted in EARLIER_CHANGES as made under the copy's account (or the one this key named before),
# and what is changed from then on is this account's own.
NOTED_FOR = "notedFor"
# In the state's unknown keys: [ids] of the suggestions a moderator rejected whose change the
# person asked to send again as it is (to contest the reject). A change a rejected suggestion
# speaks for is held (`rejectedSuggestion`) unless its suggestion is marked here; a new
# suggestion made by sending it again is not marked, so a second reject holds it again.
SEND_AGAIN = "sendAgain"
BOOK_ID = re.compile(r"[a-z0-9-]{1,64}")  # the spec's book-id form, at a length a file name takes
INVALID = object()  # what a reader of a part answers for a value that is not well formed


def is_book_id(value) -> bool:
    """Whether `value` may name a book's file: a repository's word for it is not enough."""
    return isinstance(value, str) and BOOK_ID.fullmatch(value) is not None


def is_publishing(state: "SyncState | None") -> bool:
    return state is not None and isinstance(state.extra.get(PUBLISHING), dict)


def _is_count(value, least: int) -> bool:
    return isinstance(value, int) and not isinstance(value, bool) and value >= least


def _is_name(value) -> bool:
    return isinstance(value, str) and bool(value)


def is_position(value) -> bool:
    """Any finite number: only the order matters, and the repository places a record added
    at the start of a part before the first one, below zero if need be."""
    if isinstance(value, bool):
        return False
    if isinstance(value, int):
        return True  # no isfinite: a huge int does not fit a float
    return isinstance(value, float) and math.isfinite(value)


def _is_name_or_none(value) -> bool:
    return value is None or isinstance(value, str)


def _author(value):
    """An AuthorRef as stored, {"id", "name"}: a copy, None, or INVALID."""
    if value is None:
        return None
    if not isinstance(value, dict) or not _is_name(value.get("id")) or not isinstance(value.get("name", ""), str):
        return INVALID
    return copy.deepcopy(value)


def _last_line(value):
    """A last line (or a `written` line) as stored, {"at", "by", "action"} and the account's `email`
    when it is text: a copy, None, or INVALID. A state written before addresses were kept has none."""
    if value is None:
        return None
    if not isinstance(value, dict) or not all(isinstance(value.get(key), str) for key in ("at", "by", "action")):
        return INVALID
    found = {key: value[key] for key in ("at", "by", "action")}
    if isinstance(value.get("email"), str):
        found["email"] = value["email"]
    return found


@dataclass
class ItemReview:
    """What the repository last said of an item's review: a record, a part's status, the description."""

    review: str | None  # one of REVIEWS (or one this version does not know); None: not known yet (rebase)
    author: dict | None  # {"id", "name"} while waiting or rejected
    last: dict | None  # {"at", "by", "action", "email"?}: its last line
    note: str | None = None  # a moderator's note: a rejected record's, a rejected `done`'s
    written: dict | None = None  # the same shape: who wrote its text (None in a state from before the line)

    @classmethod
    def from_dict(cls, data, rebase: bool):
        """The review the keys of `data` hold, or INVALID. `review` null is not known yet; left
        out, it is `accepted`, unless the state waits for its rebase: then it is not known yet."""
        review = data.get("review")
        if review is not None and not _is_name(review):
            return INVALID
        author, last, note = _author(data.get("author")), _last_line(data.get("last")), data.get("note")
        written = _last_line(data.get("written"))
        if author is INVALID or last is INVALID or written is INVALID or not _is_name_or_none(note):
            return INVALID
        if "review" not in data and not rebase:
            review = "accepted"
        return cls(review, author, last, note, written)

    def to_dict(self) -> dict:
        found = {"author": copy.deepcopy(self.author), "note": self.note, "last": copy.deepcopy(self.last),
                 "written": copy.deepcopy(self.written)}
        return {"review": self.review} | {key: value for key, value in found.items() if value is not None}


def _unknown() -> ItemReview:
    return ItemReview(None, None, None)


def is_own(review: ItemReview, account: str | None) -> bool:
    """Whether the item is the copy's own: waiting or rejected, and written by `account`."""
    return account is not None and review.review in ("waiting", "rejected") and isinstance(review.author, dict) \
        and review.author.get("id") == account


def acting_account(signed_in: str | None, state: "SyncState") -> str | None:
    """The account ownership is decided against: the one signed in, else the one this copy last signed in as."""
    return signed_in if signed_in is not None else state.account


@dataclass
class BaseRecord:
    """A record as the repository serves it, with its review and last line."""

    part: str  # the id of the part it is in
    position: int | float  # its place among the repository's records, to keep the order
    version: int  # 1 when the record was created, one more with every change of it
    content: dict  # the record as it stands in a document, its id included
    extra: dict = field(default_factory=dict)  # keys this version does not know, kept as they are
    review: ItemReview = field(default_factory=_unknown)

    @classmethod
    def from_dict(cls, record_id: str, data, part_ids, rebase: bool = False) -> "BaseRecord | None":
        if not isinstance(data, dict) or not isinstance(data.get("part"), str) or data["part"] not in part_ids \
                or not is_position(data.get("position")) or not _is_count(data.get("version"), 1):
            return None
        content = data.get("content")
        if not isinstance(content, dict) or content.get("id") != record_id:
            return None
        review = ItemReview.from_dict(data, rebase)
        if review is INVALID:
            return None
        extra = {key: copy.deepcopy(value) for key, value in data.items() if key not in BASE_KEYS}
        return cls(data["part"], data["position"], data["version"], copy.deepcopy(content), extra, review)

    def to_dict(self) -> dict:
        known = {"part": self.part, "position": self.position, "version": self.version} | self.review.to_dict() \
            | {"content": copy.deepcopy(self.content)}
        return known | copy.deepcopy(self.extra)


@dataclass
class Rejected:
    """A rejected record: out of the book. The copy's own keeps the content this copy last had
    (None when it never had it), the base of a rework; another's has no content, its id only
    remembered as taken."""

    part: str
    position: int | float
    version: int
    note: str | None
    author: dict | None
    last: dict | None
    content: dict | None
    extra: dict = field(default_factory=dict)  # keys this version does not know, kept as they are
    # Its author asked to send it again unchanged, to contest the reject: the next push sends it
    # as it is, against its version. Stored only when true.
    send_again: bool = False
    written: dict | None = None  # who wrote the rejected text, shaped as `last`

    @classmethod
    def from_dict(cls, record_id: str, data, part_ids) -> "Rejected | None":
        if not isinstance(data, dict) or data.get("part") not in part_ids or not is_position(data.get("position")) \
                or not _is_count(data.get("version"), 1) or not _is_name_or_none(data.get("note")) \
                or not isinstance(data.get("sendAgain", False), bool):
            return None
        author, last, content = _author(data.get("author")), _last_line(data.get("last")), data.get("content")
        written = _last_line(data.get("written"))
        if author is INVALID or last is INVALID or written is INVALID \
                or (content is not None and (not isinstance(content, dict) or content.get("id") != record_id)):
            return None
        extra = {key: copy.deepcopy(value) for key, value in data.items() if key not in REJECTED_KEYS}
        return cls(data["part"], data["position"], data["version"], data.get("note"), author, last,
                   copy.deepcopy(content), extra, data.get("sendAgain", False), written)

    def to_dict(self) -> dict:
        found = {"part": self.part, "position": self.position, "version": self.version, "note": self.note,
                 "author": copy.deepcopy(self.author), "last": copy.deepcopy(self.last), "content": copy.deepcopy(self.content)}
        return found | ({"written": copy.deepcopy(self.written)} if self.written else {}) \
            | ({"sendAgain": True} if self.send_again else {}) | copy.deepcopy(self.extra)


@dataclass
class Suggestion:
    """A change sent to the repository, and what is known of its fate."""

    id: str
    kind: str  # one of SUGGESTION_KINDS, or one this version does not know
    record: str | None  # the id of the record it is about
    part: str | None  # the id of the part it is about (a status change, or where an added record goes)
    status: str  # one of SUGGESTION_STATUSES, or one this version does not know
    note: str | None  # what the moderator said, if anything
    content: dict | str | None = None  # what was sent: the record for edit and add, the status for
    # status; None for a remove, and for a suggestion that came back from a repository (not known)
    extra: dict = field(default_factory=dict)  # keys this version does not know, kept as they are
    # Sent by the same account from another copy of the book (another computer, a download
    # again): this copy never takes it back, and it never stands for a change made here.
    # Stored only when true: a file without it is all this copy's own.
    elsewhere: bool = False

    @classmethod
    def from_dict(cls, data) -> "Suggestion | None":
        if not isinstance(data, dict) or not _is_name(data.get("id")) or not _is_name(data.get("kind")) \
                or not _is_name(data.get("status")):
            return None
        record, part, note = data.get("record"), data.get("part"), data.get("note")
        if not _is_name_or_none(record) or not _is_name_or_none(part) or not _is_name_or_none(note) \
                or (record is None and part is None and data["kind"] in SUGGESTION_KINDS and data["kind"] != "description"):
            return None
        content, elsewhere = data.get("content"), data.get("elsewhere", False)
        if (content is not None and not isinstance(content, (dict, str))) or not isinstance(elsewhere, bool):
            return None
        extra = {key: copy.deepcopy(value) for key, value in data.items() if key not in SUGGESTION_KEYS}
        return cls(data["id"], data["kind"], record, part, data["status"], note, copy.deepcopy(content), extra, elsewhere)

    def to_dict(self) -> dict:
        data = {"id": self.id, "kind": self.kind, "record": self.record, "part": self.part,
                "status": self.status, "note": self.note}
        if self.content is not None:
            data["content"] = copy.deepcopy(self.content)
        if self.elsewhere:
            data["elsewhere"] = True
        return data | copy.deepcopy(self.extra)


def unconfirmed_entry(data) -> dict | None:
    """An input that was sent and not answered, as {kind, record, part, content} (content as a
    Suggestion keeps it), or None when it is not well formed."""
    if not isinstance(data, dict) or data.get("kind") not in SUGGESTION_KINDS:
        return None
    record, part, content = data.get("record"), data.get("part"), data.get("content")
    if not _is_name_or_none(record) or not _is_name_or_none(part) \
            or (record is None and part is None and data["kind"] != "description") \
            or (content is not None and not isinstance(content, (dict, str))):
        return None
    return {"kind": data["kind"], "record": record, "part": part, "content": copy.deepcopy(content)}


def _parts_are_well_formed(parts) -> bool:
    if not isinstance(parts, list):
        return False
    ids = [part.get("id") for part in parts if isinstance(part, dict)]
    return len(ids) == len(parts) and all(_is_name(i) for i in ids) and len(set(ids)) == len(ids) \
        and all(part.get("status") in PART_STATUSES and isinstance(part.get("fields"), list) for part in parts)


def _ids(values) -> bool:
    return isinstance(values, list) and all(_is_name(i) for i in values)


@dataclass
class SyncState:
    repository: str  # the repository's address
    book: str  # the id the repository gave the book
    revision: int  # the revision of the book that the base is at
    header: dict  # every key of the book but its parts, as last pulled
    parts: list[dict]  # each part as last pulled, without its records
    records: dict[str, BaseRecord] = field(default_factory=dict)  # by record id
    removed: set[str] = field(default_factory=set)  # ids the repository took out, never to be used again
    conflicts: set[str] = field(default_factory=set)  # ids changed both here and in the repository
    suggestions: list[Suggestion] = field(default_factory=list)
    extra: dict = field(default_factory=dict)  # keys this version does not know, kept as they are
    # Inputs sent whose answer has not come (a connection lost after the repository may have
    # stored them): what they said, until a pull tells which arrived. Each {kind, record, part, content}.
    unconfirmed: list[dict] = field(default_factory=list)
    description_version: int = 0  # 1 at publication, one more with every change of the description's text
    description: ItemReview = field(default_factory=_unknown)
    statuses: dict[str, ItemReview] = field(default_factory=dict)  # the review of each part's status, by part id
    rejected: dict[str, Rejected] = field(default_factory=dict)  # by record id; never in `records`
    account: str | None = None  # the account this copy last signed in as for this repository
    # Read from a file of format 1, whose review states are not known: the next pull asks for
    # everything and takes them without touching local work. Until then a review may be None.
    # A state with any review not known is written, and read, as one waiting for its rebase.
    rebase: bool = False
    # Converted from a file of format 1 that said this copy's account published the book: the
    # one hint the rebase has, until it knows the account, of which waiting items are its own.
    wrote: bool = False

    @classmethod
    def from_dict(cls, data) -> "SyncState | None":
        """The state a stored value holds, or None unless all of it is well formed: a
        state that is half right would send changes against the wrong text. Keys this
        version does not know are kept in `extra`, so that a newer app's file survives.
        A file of format 1 is read too and converted (see `_from_format_1`). Never raises:
        a value nested too deep to copy, or anything else unforeseen, is no state."""
        try:
            return cls._read(data)
        except Exception:  # RecursionError above all: a hostile or damaged file is no state
            return None

    @classmethod
    def _read(cls, data) -> "SyncState | None":
        if not isinstance(data, dict) or isinstance(data.get("format"), bool) or type(data.get("format")) is not int:
            return None
        if data["format"] == 1:
            return cls._from_format_1(data)
        if data["format"] != FORMAT:
            return None
        rebase, account, wrote = data.get("rebase", False), data.get("account"), data.get("wrote", False)
        if not isinstance(rebase, bool) or not (account is None or _is_name(account)) or not isinstance(wrote, bool):
            return None
        state = cls._common(data, KNOWN_KEYS, rebase)
        if state is None:
            return None
        part_ids = {part["id"] for part in state.parts}
        description, stored, rejected = data.get("description"), data.get("statuses", {}), data.get("rejected", {})
        if not isinstance(description, dict) or not _is_count(description.get("version"), 0) \
                or not isinstance(stored, dict) or not isinstance(rejected, dict) \
                or not all(_is_name(key) for key in list(stored) + list(rejected)):
            return None
        review = ItemReview.from_dict(description, rebase)
        statuses = {key: ItemReview.from_dict(value, rebase) if isinstance(value, dict) else INVALID
                    for key, value in stored.items()}
        held = {key: Rejected.from_dict(key, value, part_ids) for key, value in rejected.items()}
        if review is INVALID or INVALID in statuses.values() or None in held.values() \
                or any(key in state.records or key in state.removed for key in held):
            return None
        state.description_version, state.description, state.rejected = description["version"], review, held
        state.statuses = {key: value for key, value in statuses.items() if key in part_ids}  # a part gone: dropped
        state.account, state.wrote = account, wrote
        state.rebase = rebase or state.reviews_not_known()
        return state

    @classmethod
    def _from_format_1(cls, data) -> "SyncState | None":
        """A file of format 1, converted: every local key kept (the base, removed ids, conflicts,
        suggestions, unconfirmed inputs, unknown keys); the book's `status` and `uploader`
        dropped; nothing known of reviews, last lines, the description's version, rejected
        records or the account, so it waits for its rebase."""
        status, uploader = data.get("status"), data.get("uploader")
        if not _is_name(status) or not isinstance(uploader, bool):
            return None
        state = cls._common(data, FORMAT_1_KEYS + KNOWN_KEYS, True)
        if state is None:
            return None
        state.statuses = {part["id"]: _unknown() for part in state.parts}
        state.rebase, state.wrote = True, uploader
        return state

    @classmethod
    def _common(cls, data: dict, known: tuple, rebase: bool) -> "SyncState | None":
        """What both formats hold, read as the state; None when any of it is malformed."""
        repository, book, revision = data.get("repository"), data.get("book"), data.get("revision")
        if not isinstance(repository, str) or not ADDRESS.fullmatch(repository) \
                or not _is_name(book) or not _is_count(revision, 0):
            return None
        header, parts = data.get("header"), data.get("parts")
        if not isinstance(header, dict) or not _parts_are_well_formed(parts):
            return None
        stored, removed, conflicts, sent = (data.get(key) for key in ("records", "removed", "conflicts", "suggestions"))
        if not isinstance(stored, dict) or not _ids(removed) or not _ids(conflicts) or not isinstance(sent, list):
            return None
        part_ids = {part["id"] for part in parts}
        if not all(_is_name(record_id) for record_id in stored):
            return None
        records = {record_id: BaseRecord.from_dict(record_id, value, part_ids, rebase) for record_id, value in stored.items()}
        suggestions = [Suggestion.from_dict(value) for value in sent]
        if None in records.values() or None in suggestions or len({s.id for s in suggestions}) != len(suggestions):
            return None
        # A conflict may be on a record added here, which the base does not hold yet.
        if len(set(removed)) != len(removed) or any(i in records for i in removed):
            return None
        pending = data.get("unconfirmed", [])
        unconfirmed = [unconfirmed_entry(value) for value in pending] if isinstance(pending, list) else [None]
        if None in unconfirmed:
            return None
        extra = {key: copy.deepcopy(value) for key, value in data.items() if key not in known}
        return cls(repository, book, revision, copy.deepcopy(header), copy.deepcopy(parts), records, set(removed),
                   set(conflicts), suggestions, extra, unconfirmed)

    def reviews_not_known(self) -> bool:
        """Whether any item's review is not known yet (None): such a state waits for a rebase."""
        return self.description.review is None or any(r.review is None for r in self.statuses.values()) \
            or any(r.review.review is None for r in self.records.values())

    def waits_for_rebase(self) -> bool:
        return self.rebase or self.reviews_not_known()

    def lines_stale(self) -> bool:
        """Whether any record, rejected record, part status or the description has a last line
        and no `written` one: taken before the repository said who wrote an item's text, and not
        brought since (a pull brings only what changed). The next pull asks for everything."""
        items = [self.description, *self.statuses.values(), *(b.review for b in self.records.values()),
                 *self.rejected.values()]
        return any(item.last is not None and item.written is None for item in items)

    def status_review(self, part_id: str) -> ItemReview:
        """The review of a part's status; a part the state has none for is `accepted`, unless
        the state waits for its rebase: then it is not known yet."""
        found = self.statuses.get(part_id)
        if found is not None:
            return found
        return _unknown() if self.waits_for_rebase() else ItemReview("accepted", None, None)

    def to_dict(self) -> dict:
        """The state as a file of format 2, whatever it was read from."""
        known = {"format": FORMAT, "repository": self.repository, "book": self.book, "account": self.account,
                 "revision": self.revision, "header": copy.deepcopy(self.header), "parts": copy.deepcopy(self.parts),
                 "description": {"version": self.description_version} | self.description.to_dict(),
                 "statuses": {part_id: review.to_dict() for part_id, review in self.statuses.items()},
                 "records": {record_id: record.to_dict() for record_id, record in self.records.items()},
                 "rejected": {record_id: record.to_dict() for record_id, record in self.rejected.items()},
                 "removed": sorted(self.removed), "conflicts": sorted(self.conflicts),
                 "suggestions": [suggestion.to_dict() for suggestion in self.suggestions],
                 "unconfirmed": copy.deepcopy(self.unconfirmed)}
        if self.waits_for_rebase():
            known["rebase"] = True
        if self.wrote:
            known["wrote"] = True
        # Known keys win: a key of `extra` named like one (a hand-made file, a caller's slip) is not written.
        return known | {key: copy.deepcopy(value) for key, value in self.extra.items() if key not in KNOWN_KEYS}
