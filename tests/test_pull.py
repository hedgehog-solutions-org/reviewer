"""Applying a pull: what `GET …/changes` answered, taken into the document and its sync state,
with the review state and the last line of every item; and the rebase of a state read from a
file of format 1."""
import copy
import json
import unittest

from fake_repository import FakeRepository
from fixtures import OLENA_REF, R1, R2, R3, STATE, STATE_FORMAT_1, book_copy, three_parts
from reviewer.domain.changes import equal_records, local_changes
from reviewer.domain.pull import Pulled, RebaseNeedsAccount, after_replace, apply_pull
from reviewer.domain.sync import AFTER_REPLACE, EARLIER_ACCOUNTS, REFUSED, ItemReview, SyncState
from reviewer.infrastructure.http_repository import HttpRepository
from reviewer.vendor.gds_validate import validate_book

NEW = "dddddddddd01"
ADD_A, ADD_B = "eeeeeeeeee01", "eeeeeeeeee02"
OLENA, BOHDAN = "a1", "b2"
BOHDAN_REF = {"id": BOHDAN, "name": "Bohdan"}
MARIA = {"at": "2026-11-29T10:00:00.000Z", "by": "Maria", "action": "accepted"}
REJECTED_LINE = {"at": "2026-11-29T10:05:00.000Z", "by": "Maria", "action": "rejected"}
CHANGED = {"at": "2026-11-29T11:00:00.000Z", "by": "Bohdan", "action": "changed"}
DESCRIPTION = copy.deepcopy(STATE["description"])


def state_of(**changes) -> SyncState:
    return SyncState.from_dict(copy.deepcopy(STATE) | changes)


def state_with_marriages(**changes) -> SyncState:
    """STATE with the marriages part of three_parts() and its record, as the repository holds them."""
    data = copy.deepcopy(STATE) | changes
    marriages = three_parts()["parts"][1]
    record = marriages.pop("records")[0]
    data["parts"].append(marriages)
    data["records"][R3] = {"part": "marriages", "position": 1024, "version": 1, "review": "accepted", "content": record}
    return SyncState.from_dict(data)


def row(record_id, position, version, content=None, part="births", removed=False, review="accepted", author=None,
        note=None, last=None, written=None) -> dict:
    data = {"id": record_id, "part": part, "position": position, "version": version, "removed": removed, "review": review}
    data |= {"author": copy.deepcopy(author)} if author is not None else {}
    data |= {"note": note} if note is not None else {}
    data["last"] = copy.deepcopy(last or (REJECTED_LINE if review == "rejected" else MARIA))
    data |= {"written": copy.deepcopy(written)} if written is not None else {}
    return data | ({"content": copy.deepcopy(content)} if content is not None else {})


def part_entry(part: dict, review="accepted", author=None, note=None, last=None, written=None) -> dict:
    entry = copy.deepcopy(part) | {"review": review, "last": copy.deepcopy(last or MARIA)}
    entry |= {"written": copy.deepcopy(written)} if written is not None else {}
    entry |= {"author": copy.deepcopy(author)} if author is not None else {}
    return entry | ({"note": note} if note is not None else {})


def answer(revision=38, records=(), **keys) -> dict:
    return {"revision": revision, "progress": {"records": 2, "accepted": 1}, "description": copy.deepcopy(DESCRIPTION),
            "records": list(records)} | keys


def record(record_id, child, **keys) -> dict:
    return {"id": record_id, "scans": [], "fields": {"child": child}} | keys


def births(book) -> list[dict]:
    return book["parts"][0]["records"]


def ids(book, index=0) -> list[str]:
    return [r["id"] for r in book["parts"][index]["records"]]


def content_of(record_id) -> dict:
    return copy.deepcopy(STATE["records"][record_id]["content"])


def rejected_entry(record_id, author=OLENA_REF, content=True, version=2, position=2048, note="Рік не той.") -> dict:
    return {"part": "births", "position": position, "version": version, "note": note, "author": copy.deepcopy(author),
            "last": copy.deepcopy(REJECTED_LINE), "content": content_of(record_id) if content is True else content}


def with_rejected(state: SyncState, record_id, **keys) -> SyncState:
    """`state` with `record_id` moved from its records to its rejected ones."""
    data = state.to_dict()
    data["records"].pop(record_id, None)
    data["rejected"][record_id] = rejected_entry(record_id, **keys)
    return SyncState.from_dict(data)


def assert_loads_again(test: unittest.TestCase, state: SyncState) -> None:
    """A state that does not read back would make the book a local one again."""
    stored = state.to_dict()
    test.assertIsNotNone(SyncState.from_dict(stored), stored)
    test.assertEqual(SyncState.from_dict(stored).to_dict(), stored)


class PullCase(unittest.TestCase):
    account, signed_in = OLENA, True

    def setUp(self):
        self.book = book_copy()
        self.state = state_of()

    def pull(self, given: dict, account=None, signed_in=None, sent=None) -> Pulled:
        """The pull, checked for what every pull must do: a valid document, the arguments left
        as they were, and the same answer taken again changing nothing more."""
        account = account or self.account
        signed_in = self.signed_in if signed_in is None else signed_in
        book, state = copy.deepcopy(self.book), self.state.to_dict()
        pulled = apply_pull(self.book, self.state, given, account, sent, signed_in)
        self.assertEqual(self.book, book)
        self.assertEqual(self.state.to_dict(), state)
        self.assertEqual(validate_book(pulled.book), [])
        self.assertEqual(len(set(r["id"] for p in pulled.book["parts"] for r in p["records"])),
                         sum(len(p["records"]) for p in pulled.book["parts"]))  # no record twice
        assert_loads_again(self, pulled.state)
        again = apply_pull(pulled.book, pulled.state, given, account, sent, signed_in)
        self.assertEqual(again.book, pulled.book)
        self.assertEqual(again.state.to_dict(), pulled.state.to_dict())
        self.assertEqual((again.updated, again.accepted, again.rejected, again.conflicts), (0, 0, [], pulled.conflicts))
        return pulled

    def changes(self, pulled: Pulled, account=None):
        return local_changes(pulled.book, pulled.state, account or self.account)


class ReviewTest(PullCase):
    """Each record entry's review, author, note and last line go into the base."""

    def test_a_new_record_comes_with_its_review_and_last_line(self):
        new = record(NEW, "Новий")
        pulled = self.pull(answer(records=[row(NEW, 1536, 1, new, review="waiting", author=BOHDAN_REF, last=CHANGED)]))
        self.assertEqual(ids(pulled.book), [R1, NEW, R2])
        self.assertEqual(pulled.state.records[NEW].to_dict(), {
            "part": "births", "position": 1536, "version": 1, "review": "waiting", "author": BOHDAN_REF, "last": CHANGED,
            "content": new})
        self.assertEqual((pulled.updated, self.changes(pulled)), (1, []))

    def test_addresses_and_written_lines_are_kept(self):
        olena = {"at": "2026-11-29T09:00:00.000Z", "by": "Olena", "email": "olena@example.org", "action": "created"}
        maria = MARIA | {"email": "maria@example.org"}
        new = record(NEW, "Новий")
        parts = [part_entry(self.state.parts[0], "accepted", last=maria, written=olena)]
        description = {"version": 1, "review": "accepted", "last": maria, "written": olena}
        pulled = self.pull(answer(records=[row(NEW, 1536, 1, new, last=maria, written=olena)], parts=parts,
                                  description=description))
        self.assertEqual(pulled.state.records[NEW].review, ItemReview("accepted", None, maria, None, olena))
        self.assertEqual(pulled.state.records[NEW].to_dict()["written"], olena)
        self.assertEqual(pulled.state.statuses["births"], ItemReview("accepted", None, maria, None, olena))
        self.assertEqual(pulled.state.description, ItemReview("accepted", None, maria, None, olena))
        again = SyncState.from_dict(json.loads(json.dumps(pulled.state.to_dict())))
        self.assertEqual((again.records[NEW].review, again.description), (pulled.state.records[NEW].review, pulled.state.description))

    def test_an_address_that_is_not_text_is_left_out_of_a_line(self):
        pulled = self.pull(answer(records=[row(NEW, 1536, 1, record(NEW, "Новий"), last=MARIA | {"email": 5, "x": 1})]))
        self.assertEqual(pulled.state.records[NEW].review.last, MARIA)

    def test_a_rejected_record_keeps_who_wrote_its_text(self):
        written = CHANGED | {"email": "bohdan@example.org"}
        pulled = self.pull(answer(records=[row(R2, 2048, 2, review="rejected", author=OLENA_REF, written=written)]))
        self.assertEqual(pulled.state.rejected[R2].written, written)
        self.assertEqual(pulled.state.rejected[R2].to_dict()["written"], written)
        self.assertIsNone(self.pull(answer(records=[row(R2, 2048, 2, review="rejected", author=OLENA_REF)]))
                          .state.rejected[R2].written)

    def test_a_state_from_before_the_line_still_reads(self):
        state = SyncState.from_dict(copy.deepcopy(STATE))
        self.assertIsNone(state.description.written)
        self.assertTrue(all(b.review.written is None for b in state.records.values()))
        self.assertNotIn("written", state.to_dict()["description"])
        self.assertEqual(state.to_dict(), STATE)
        pulled = self.pull(answer(records=[row(R2, 2048, 1, content_of(R2))]))  # an answer without the line
        self.assertIsNone(pulled.state.records[R2].review.written)

    def test_a_line_that_is_malformed_is_refused(self):
        with self.assertRaises(ValueError):
            self.pull(answer(records=[row(R2, 2048, 2, content_of(R2), written={"at": "x"})]))

    def test_an_entry_of_the_base_s_version_takes_its_position_and_review_only(self):
        other = record(R2, "Не те")  # the same version cannot hold other text: the base's stays
        pulled = self.pull(answer(records=[row(R2, 512, 1, other, review="accepted")]))
        base = pulled.state.records[R2]
        self.assertEqual((base.position, base.version, base.content, base.review), (512, 1, content_of(R2),
                                                                                    ItemReview("accepted", None, MARIA)))
        self.assertEqual((ids(pulled.book), pulled.updated), ([R2, R1], 0))

    def test_a_newer_record_comes_with_its_review(self):
        newer = record(R1, "Дунай Володимир", type="birth", year=1946, no="1")
        pulled = self.pull(answer(records=[row(R1, 1024, 2, newer, review="waiting", author=BOHDAN_REF, last=CHANGED)]))
        self.assertTrue(equal_records(births(pulled.book)[0], newer))
        self.assertEqual(pulled.state.records[R1].review, ItemReview("waiting", BOHDAN_REF, CHANGED))
        self.assertEqual(pulled.updated, 1)

    def test_own_items_accepted_by_the_pull_are_counted(self):
        parts = [part_entry(self.state.parts[0] | {"status": "done"}, "accepted")]
        data = copy.deepcopy(STATE)
        data["statuses"]["births"] = {"review": "waiting", "author": OLENA_REF}
        data["parts"][0]["status"] = "done"
        data["description"] |= {"review": "waiting", "author": OLENA_REF}
        self.state = SyncState.from_dict(data)
        self.book["parts"][0]["status"] = "done"
        pulled = self.pull(answer(records=[row(R2, 2048, 1, content_of(R2))], parts=parts))
        self.assertEqual(pulled.accepted, 3)  # R2, the status, the description
        self.assertEqual(pulled.state.description, ItemReview("accepted", None, DESCRIPTION["last"]))
        self.assertEqual(pulled.state.statuses["births"].review, "accepted")
        self.assertEqual(self.pull(answer(records=[row(R2, 2048, 1, content_of(R2))]), account=BOHDAN,
                                   signed_in=False).accepted, 0)  # not this account's

    def test_statuses_and_the_description(self):
        parts = [part_entry(self.state.parts[0], "accepted", note="Ще не всі.", last=REJECTED_LINE)]
        description = {"version": 3, "review": "waiting", "author": BOHDAN_REF, "last": CHANGED}
        pulled = self.pull(answer(parts=parts, description=description))
        self.assertEqual(pulled.state.parts, self.state.parts)  # no review key in a definition
        self.assertEqual(pulled.state.statuses, {"births": ItemReview("accepted", None, REJECTED_LINE, "Ще не всі.")})
        self.assertEqual((pulled.state.description_version, pulled.state.description),
                         (3, ItemReview("waiting", BOHDAN_REF, CHANGED)))

    def test_an_unknown_review_with_content_is_served_text(self):
        pulled = self.pull(answer(records=[row(R2, 2048, 2, record(R2, "Інше"), review="frozen")]))
        self.assertEqual(pulled.state.records[R2].review.review, "frozen")
        self.assertEqual(births(pulled.book)[1]["fields"]["child"], "Інше")

    def test_an_unknown_review_without_content_is_taken_out_as_another_s_rejected_record(self):
        pulled = self.pull(answer(records=[row(R2, 2048, 2, review="sealed", author=OLENA_REF)]))
        self.assertEqual((ids(pulled.book), pulled.conflicts, pulled.rejected), ([R1], [], []))
        self.assertNotIn(R2, pulled.state.records)
        self.assertNotIn(R2, pulled.state.removed)
        self.assertEqual((pulled.state.rejected[R2].content, pulled.state.rejected[R2].extra), (None, {"review": "sealed"}))


class RejectedTest(PullCase):
    def test_an_own_rejected_record_stays_with_its_note(self):
        births(self.book)[1]["fields"]["child"] = "Стадник Віктор"  # reworked here before the reject came
        mine = copy.deepcopy(births(self.book)[1])
        pulled = self.pull(answer(records=[row(R2, 2048, 2, review="rejected", author=OLENA_REF, note="Рік не той.")]))
        self.assertEqual((births(pulled.book)[1], pulled.conflicts, pulled.rejected), (mine, [], [R2]))
        self.assertNotIn(R2, pulled.state.records)
        self.assertNotIn(R2, pulled.state.removed)
        kept = pulled.state.rejected[R2]
        self.assertEqual((kept.version, kept.note, kept.author, kept.last, kept.content),
                         (2, "Рік не той.", OLENA_REF, REJECTED_LINE, content_of(R2)))  # the text the moderator saw
        self.assertEqual([(c.kind, c.record, c.goes, c.held) for c in self.changes(pulled)], [("edit", R2, "direct", None)])

    def test_an_own_rejected_record_unchanged_is_no_change_and_one_taken_out_here_is_a_removal(self):
        given = answer(records=[row(R2, 2048, 2, review="rejected", author=OLENA_REF, note="Ні.")])
        pulled = self.pull(given)
        self.assertEqual((ids(pulled.book), self.changes(pulled)), ([R1, R2], []))
        births(self.book).pop(1)
        pulled = self.pull(given)
        self.assertEqual(pulled.state.rejected[R2].content, content_of(R2))
        self.assertEqual([(c.kind, c.record, c.goes) for c in self.changes(pulled)], [("remove", R2, "direct")])

    def test_signed_out_an_own_rejected_record_stays_own(self):
        pulled = self.pull(answer(records=[row(R2, 2048, 2, review="rejected", author=OLENA_REF, note="Ні.")]),
                           account=OLENA, signed_in=False)
        self.assertEqual((ids(pulled.book), pulled.rejected, pulled.state.account), ([R1, R2], [R2], OLENA))
        self.assertEqual(pulled.state.rejected[R2].author, OLENA_REF)

    def test_another_s_rejected_record_unchanged_leaves_the_copy(self):
        self.state = state_of(records=STATE["records"] | {R2: STATE["records"][R2] | {"author": BOHDAN_REF}})
        pulled = self.pull(answer(records=[row(R2, 2048, 2, review="rejected", author=BOHDAN_REF, note="Ні.")]))
        self.assertEqual((ids(pulled.book), pulled.conflicts, pulled.rejected, pulled.updated), ([R1], [], [], 1))
        self.assertNotIn(R2, pulled.state.removed)  # it may come back, waiting, under the same id
        self.assertEqual((pulled.state.rejected[R2].content, pulled.state.rejected[R2].author), (None, BOHDAN_REF))
        self.assertEqual(self.changes(pulled), [])

    def test_another_s_rejected_record_changed_here_is_a_conflict_whose_theirs_is_none(self):
        births(self.book)[1]["no"] = "9"
        mine = copy.deepcopy(births(self.book)[1])
        pulled = self.pull(answer(records=[row(R2, 2048, 2, review="rejected", author=BOHDAN_REF, note="Ні.")]))
        self.assertEqual((births(pulled.book)[1], pulled.conflicts), (mine, [R2]))
        self.assertNotIn(R2, pulled.state.records)
        self.assertEqual(pulled.state.rejected[R2].content, None)
        self.assertEqual([(c.kind, c.held) for c in self.changes(pulled)], [("edit", "rejectedRecord")])

    def test_a_rejected_record_reworked_comes_back_to_the_records(self):
        self.state = with_rejected(self.state, R2)
        reworked = content_of(R2) | {"no": "3"}
        births(self.book)[1] = copy.deepcopy(reworked)  # reworked here, sent, applied
        pulled = self.pull(answer(records=[row(R2, 2048, 3, reworked, review="waiting", author=OLENA_REF, last=CHANGED)]))
        self.assertNotIn(R2, pulled.state.rejected)
        self.assertEqual((pulled.state.records[R2].version, pulled.state.records[R2].review.review), (3, "waiting"))
        self.assertEqual((pulled.conflicts, self.changes(pulled)), ([], []))

    def test_another_s_rejected_record_back_waiting_comes_into_the_copy(self):
        self.state = with_rejected(self.state, R2, author=BOHDAN_REF, content=None)
        births(self.book).pop(1)
        back = record(R2, "Знову", type="birth", year=1946, no="2")
        pulled = self.pull(answer(records=[row(R2, 2048, 3, back, review="waiting", author=BOHDAN_REF)]))
        self.assertEqual((ids(pulled.book), pulled.conflicts), ([R1, R2], []))

    def test_a_rejected_record_removed_by_its_author_elsewhere(self):
        self.state = with_rejected(self.state, R2)
        pulled = self.pull(answer(records=[row(R2, 2048, 3, removed=True, review="rejected", author=OLENA_REF)]))
        self.assertEqual((ids(pulled.book), pulled.state.removed, pulled.state.rejected), ([R1], {R2}, {}))

    def test_a_record_rejected_before_this_copy_had_it(self):
        pulled = self.pull(answer(records=[row(NEW, 3000, 2, review="rejected", author=BOHDAN_REF, note="Ні.")]))
        self.assertEqual((ids(pulled.book), pulled.state.rejected[NEW].content, pulled.updated), ([R1, R2], None, 0))
        own = self.pull(answer(records=[row(NEW, 3000, 2, review="rejected", author=OLENA_REF, note="Ні.")]))
        self.assertEqual((own.rejected, own.state.rejected[NEW].content), ([NEW], None))


class AccountTest(PullCase):
    """Another account signing in on the copy: the earlier one's items become another's, no text lost."""

    def setUp(self):
        super().setUp()
        births(self.book).append(record(NEW, "Олена переробила"))
        data = with_rejected(self.state, R2).to_dict()  # Olena's, unchanged here
        data["rejected"][NEW] = rejected_entry(NEW, content=record(NEW, "Олена"), position=3072)  # Olena's, changed here
        self.state = SyncState.from_dict(data)

    def test_bohdan_signing_in_takes_out_her_unchanged_record_and_holds_her_changed_one(self):
        pulled = self.pull(answer(), account=BOHDAN)
        self.assertEqual(ids(pulled.book), [R1, NEW])
        self.assertEqual((pulled.conflicts, pulled.state.conflicts, pulled.state.account), ([], set(), BOHDAN))
        self.assertEqual(pulled.state.rejected[R2].content, None)
        self.assertEqual(pulled.state.rejected[NEW].content, record(NEW, "Олена"))
        self.assertEqual([(c.kind, c.record, c.held) for c in self.changes(pulled, BOHDAN)], [("edit", NEW, "otherAccount")])
        # Olena signs in again: hers, and to push.
        self.book, self.state = pulled.book, pulled.state
        again = self.pull(answer(), account=OLENA)
        self.assertEqual((ids(again.book), again.state.account), ([R1, NEW], OLENA))
        self.assertEqual([(c.kind, c.record, c.goes, c.held) for c in self.changes(again, OLENA)],
                         [("edit", NEW, "direct", None)])

    def test_her_record_rejected_while_bohdan_is_signed_in_is_held_not_a_conflict(self):
        births(self.book)[0]["no"] = "9"  # Olena's own R1 (waiting), changed here, rejected meanwhile
        data = self.state.to_dict()
        data["records"][R1] |= {"review": "waiting", "author": OLENA_REF}
        self.state = SyncState.from_dict(data)
        pulled = self.pull(answer(records=[row(R1, 1024, 2, review="rejected", author=OLENA_REF, note="Ні.")]), account=BOHDAN)
        self.assertEqual((pulled.conflicts, pulled.rejected), ([], []))
        self.assertEqual(births(pulled.book)[0]["no"], "9")
        self.assertEqual(pulled.state.rejected[R1].content, content_of(R1))
        self.assertIn(("edit", R1, "otherAccount"), [(c.kind, c.record, c.held) for c in self.changes(pulled, BOHDAN)])

    def test_her_waiting_record_changed_here_stays_hers_until_she_is_back(self):
        births(self.book)[0]["no"] = "9"  # Olena's own R1 (waiting), changed here
        data = self.state.to_dict()
        data["records"][R1] |= {"review": "waiting", "author": OLENA_REF}
        self.state = SyncState.from_dict(data)
        pulled = self.pull(answer(), account=BOHDAN)
        self.assertEqual(pulled.state.extra[EARLIER_ACCOUNTS], [OLENA])
        self.assertIn(("edit", R1, "otherAccount"), [(c.kind, c.record, c.held) for c in self.changes(pulled, BOHDAN)])
        assert_reads_back = SyncState.from_dict(pulled.state.to_dict())
        self.assertEqual(assert_reads_back.extra[EARLIER_ACCOUNTS], [OLENA])
        self.book, self.state = pulled.book, pulled.state
        again = self.pull(answer(), account=OLENA)
        self.assertEqual((again.state.account, again.state.extra[EARLIER_ACCOUNTS]), (OLENA, [BOHDAN]))
        self.assertIn(("edit", R1, "direct", None), [(c.kind, c.record, c.goes, c.held) for c in self.changes(again, OLENA)])

    def test_signed_out_nothing_is_taken_out_for_being_own_and_the_account_stays(self):
        pulled = self.pull(answer(), account=BOHDAN, signed_in=False)
        self.assertEqual((ids(pulled.book), pulled.state.account), ([R1, R2, NEW], OLENA))

    def test_a_first_signed_in_pull_sets_the_account_and_changes_nothing_else(self):
        self.state = SyncState.from_dict(self.state.to_dict() | {"account": None})
        pulled = self.pull(answer(37), account=BOHDAN)
        self.assertEqual((ids(pulled.book), pulled.state.account), ([R1, R2, NEW], BOHDAN))


class PullTest(PullCase):
    """Today's rules, which the review per item keeps."""

    def test_an_answer_with_nothing_new_changes_nothing_but_the_revision(self):
        pulled = self.pull(answer(37))
        self.assertEqual(pulled.book, self.book)
        self.assertEqual(pulled.state.to_dict(), self.state.to_dict())
        self.assertEqual((pulled.conflicts, pulled.updated), ([], 0))
        self.assertEqual(self.pull(answer(40)).state.revision, 40)

    def test_the_transitional_keys_and_the_refusals_of_the_last_push_go(self):
        self.state = state_of(status="unreviewed", uploader=True, **{REFUSED: {"records": {R1: "behind"}}})
        found = self.pull(answer(37)).state.to_dict()
        self.assertFalse({"status", "uploader", REFUSED} & set(found))

    def test_an_own_add_now_in_the_book_is_not_added_twice(self):
        new = record(NEW, "Новий")
        births(self.book).insert(1, copy.deepcopy(new))
        pulled = self.pull(answer(records=[row(NEW, 1536, 1, new, review="waiting", author=OLENA_REF)]))
        self.assertEqual(ids(pulled.book), [R1, NEW, R2])
        self.assertEqual((pulled.conflicts, pulled.updated, self.changes(pulled)), ([], 0, []))

    def test_a_record_moved_and_changed_locally_keeps_the_change(self):
        births(self.book)[1]["no"] = "9"
        pulled = self.pull(answer(records=[row(R2, 512, 1, content_of(R2), review="waiting", author=OLENA_REF)]))
        self.assertEqual(ids(pulled.book), [R2, R1])
        self.assertEqual((births(pulled.book)[0]["no"], pulled.conflicts), ("9", []))
        self.assertEqual([(c.kind, c.record) for c in self.changes(pulled)], [("edit", R2)])

    def test_a_newer_record_changed_locally_is_a_conflict(self):
        births(self.book)[1]["no"] = "9"
        mine = copy.deepcopy(births(self.book)[1])
        theirs = record(R2, "Стадник Віктор", type="birth", year=1946, no="2")
        pulled = self.pull(answer(records=[row(R2, 2048, 2, theirs)]))
        self.assertEqual(births(pulled.book)[1], mine)
        self.assertEqual((pulled.conflicts, sorted(pulled.state.conflicts), pulled.updated), ([R2], [R2], 0))
        found = self.changes(pulled)
        self.assertEqual([(c.kind, c.record, c.before, c.after) for c in found], [("edit", R2, theirs, mine)])

    def test_a_newer_record_changed_locally_the_same_way_is_no_conflict(self):
        births(self.book)[1]["no"] = "9"
        pulled = self.pull(answer(records=[row(R2, 2048, 2, births(self.book)[1])]))
        self.assertEqual((pulled.conflicts, self.changes(pulled)), ([], []))

    def test_removed_records(self):
        pulled = self.pull(answer(records=[row(R2, 2048, 2, removed=True)]))
        self.assertEqual((ids(pulled.book), pulled.state.removed, pulled.conflicts, pulled.updated), ([R1], {R2}, [], 1))
        births(self.book)[1]["no"] = "9"
        pulled = self.pull(answer(records=[row(R2, 2048, 2, removed=True)]))
        self.assertEqual((ids(pulled.book), pulled.conflicts), ([R1, R2], [R2]))
        self.book = book_copy()
        births(self.book).pop(1)
        pulled = self.pull(answer(records=[row(R2, 2048, 2, removed=True)]))
        self.assertEqual((ids(pulled.book), pulled.conflicts, pulled.updated), ([R1], [], 0))
        pulled = self.pull(answer(records=[row(NEW, 1536, 2, removed=True)]))
        self.assertEqual((ids(pulled.book), pulled.state.removed), ([R1], {NEW}))

    def test_a_record_removed_locally_and_changed_in_the_repository_is_a_conflict(self):
        births(self.book).pop(1)
        theirs = record(R2, "Стадник Віктор")
        pulled = self.pull(answer(records=[row(R2, 2048, 2, theirs)]))
        self.assertEqual((ids(pulled.book), pulled.conflicts, pulled.state.records[R2].content), ([R1], [R2], theirs))

    def test_a_local_add_whose_id_came_back_with_other_content_is_a_conflict(self):
        births(self.book).append(record(NEW, "Мій"))
        theirs = record(NEW, "Їхній")
        pulled = self.pull(answer(records=[row(NEW, 1536, 1, theirs, review="waiting", author=BOHDAN_REF)]))
        self.assertEqual((ids(pulled.book), births(pulled.book)[1], pulled.conflicts), ([R1, NEW, R2], record(NEW, "Мій"), [NEW]))

    def test_a_conflict_is_cleared_once_the_local_record_equals_the_base(self):
        theirs = record(R2, "Їхній")
        data = copy.deepcopy(STATE)
        data["records"][R2] |= {"version": 2, "content": theirs}
        data["conflicts"] = [R2, R1]
        self.state = SyncState.from_dict(data)
        births(self.book)[1] = copy.deepcopy(theirs)
        births(self.book)[0]["no"] = "9"
        self.assertEqual(self.pull(answer(37)).conflicts, [R1])

    def test_an_older_version_or_revision_is_refused(self):
        with self.assertRaisesRegex(ValueError, "^the repository answered an older revision$"):
            apply_pull(self.book, self.state, answer(36), OLENA)
        data = copy.deepcopy(STATE)
        data["records"][R1]["version"] = 3
        with self.assertRaises(ValueError):
            apply_pull(self.book, SyncState.from_dict(data), answer(records=[row(R1, 1024, 2, content_of(R1))]), OLENA)

    def test_a_malformed_answer_is_refused(self):
        content = content_of(R1)
        for bad in ([], {"records": []}, answer() | {"revision": True}, answer() | {"description": None},
                    answer() | {"description": {"version": 1}}, answer() | {"description": {"version": -1, "review": "waiting"}},
                    answer(records=[{"id": R1}]), answer(records=[row(R1, 1024, 2, content, part="nowhere")]),
                    answer(records=[row(R1, "first", 2, content)]), answer(records=[row(R1, 1024, 2, content | {"id": R2})]),
                    answer(records=[row(R1, 1024, 2)]), answer(records=[row(R1, 1024, 2, content, review=None)]),
                    answer(records=[row(R1, 1024, 2, content) | {"author": {"name": "x"}}]),
                    answer(records=[row(R1, 1024, 2, content) | {"last": {"at": "x"}}]),
                    answer(records=[row(R1, 1024, 2, content), row(R1, 1024, 3, content)]),
                    answer(header=[]), answer(parts={}), answer(parts=[{"id": "births"}]),
                    answer(parts=[part_entry(self.state.parts[0]) | {"review": 3}]),
                    answer(parts=[{"id": "other", "title": "Інша", "status": "draft", "fields": [], "review": "accepted"}]),
                    answer(suggestions={}), answer(suggestions=[{"id": "s1"}]),
                    answer(suggestions=[{"id": "s1", "kind": "edit", "record": R1, "status": "waiting"}] * 2)):
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                apply_pull(self.book, self.state, bad, OLENA)

    # Parts and the header.

    def test_a_dropped_part_whose_records_moved_goes(self):
        self.book = three_parts()
        del self.book["parts"][2]
        self.state = state_with_marriages()
        content = content_of(R1) | {"id": R3}
        pulled = self.pull(answer(parts=[part_entry(self.state.parts[0])], records=[row(R3, 4096, 2, content)]))
        self.assertEqual(([p["id"] for p in pulled.book["parts"]], ids(pulled.book)), (["births"], [R1, R2, R3]))
        self.assertEqual(self.changes(pulled), [])

    def test_parts_put_in_another_order_here_keep_it(self):
        self.book = three_parts()
        del self.book["parts"][2]
        self.book["parts"].reverse()  # marriages, births: a change of the description, not sent yet
        self.state = state_with_marriages()
        deaths = {k: v for k, v in three_parts()["parts"][2].items() if k != "records"}
        renamed = self.state.parts[1] | {"title": "Шлюби (їхні)"}
        pulled = self.pull(answer(parts=[part_entry(self.state.parts[0]), part_entry(renamed), part_entry(deaths)]))
        # The order stays; the repository's new part follows the part it follows there.
        self.assertEqual([p["id"] for p in pulled.book["parts"]], ["marriages", "deaths", "births"])
        self.assertEqual(pulled.book["parts"][0]["title"], "Шлюби (їхні)")
        [change] = self.changes(pulled)
        self.assertEqual((change.kind, change.after["partOrder"]), ("description", ["marriages", "deaths", "births"]))

    def test_a_part_dropped_here_stays_dropped(self):
        deaths = {k: v for k, v in three_parts()["parts"][2].items() if k != "records"}
        self.state = SyncState.from_dict(self.state.to_dict() | {"parts": copy.deepcopy(STATE["parts"]) + [deaths]})
        renamed = deaths | {"title": "Смерті (їхні)"}
        pulled = self.pull(answer(parts=[part_entry(self.state.parts[0]), part_entry(renamed)]))
        self.assertEqual([p["id"] for p in pulled.book["parts"]], ["births"])
        [change] = self.changes(pulled)
        self.assertEqual((change.kind, list(change.before["parts"])), ("description", ["deaths"]))
        # Unless the repository put a record in it: then it comes back with it.
        dead = {"id": NEW, "scans": [], "fields": {"deceased": "Хтось"}}
        pulled = self.pull(answer(parts=[part_entry(self.state.parts[0]), part_entry(renamed)],
                                  records=[row(NEW, 1024, 1, dead, "deaths")]))
        self.assertEqual(([p["id"] for p in pulled.book["parts"]], ids(pulled.book, 1)), (["births", "deaths"], [NEW]))

    def test_a_new_part_comes_with_its_records(self):
        self.book = three_parts()
        del self.book["parts"][1:]
        deaths = {k: v for k, v in three_parts()["parts"][2].items() if k != "records"}
        dead = {"id": NEW, "scans": [], "fields": {"deceased": "Хтось"}}
        pulled = self.pull(answer(parts=[part_entry(self.state.parts[0]), part_entry(deaths)],
                                  records=[row(NEW, 1024, 1, dead, "deaths")]))
        self.assertEqual([p["id"] for p in pulled.book["parts"]], ["births", "deaths"])
        self.assertEqual(list(pulled.book["parts"][1]), ["id", "title", "status", "fields", "records"])
        self.assertEqual(ids(pulled.book, 1), [NEW])

    def test_a_part_follows_its_base_keeps_its_own_keys_and_a_definition_changed_here(self):
        self.book["parts"][0]["x-local"] = "mine"
        self.book["parts"][0]["fields"][2]["label"]["en"] = "Remarks"  # changed here only
        parts = copy.deepcopy(self.state.parts)
        parts[0] |= {"title": "Народження дітей", "x-pages": "1-9"}
        pulled = self.pull(answer(parts=[part_entry(parts[0])]))
        part = pulled.book["parts"][0]
        self.assertEqual((part["title"], part["x-pages"], part["x-local"], part["fields"][2]["label"]["en"]),
                         ("Народження дітей", "1-9", "mine", "Remarks"))
        self.assertEqual(list(part), ["id", "title", "status", "fields", "records", "x-pages", "x-local"])
        self.assertEqual(pulled.kept, {"header": [], "parts": []})
        self.assertEqual([c.kind for c in self.changes(pulled)], ["description"])

    def test_the_header_follows_the_answer_where_not_changed_here(self):
        self.book["x-note"] = "mine"
        self.book["updatedAt"] = "2026-11-25"
        self.book["description"] = "Мій опис"
        header = copy.deepcopy(STATE["header"]) | {"id": "k3f9x2m7qa", "title": "Нова назва", "createdAt": "2026-11-19",
                                                    "updatedAt": "2026-11-28", "language": ["uk"]}
        del header["archive"]
        pulled = self.pull(answer(header=header))
        book = pulled.book
        self.assertEqual((book["id"], book["title"], book["createdAt"], book["updatedAt"], book["language"], book["x-note"],
                          book["description"]), ("b1", "Нова назва", "2026-11-20", "2026-11-25", ["uk"], "mine", "Мій опис"))
        self.assertNotIn("archive", book)
        self.assertEqual(list(book)[:3], ["spec", "id", "place"])
        self.assertEqual(pulled.state.header, header)
        self.assertEqual(pulled.kept, {"header": [], "parts": []})

    def test_a_header_key_changed_on_both_sides_keeps_the_local_value_and_is_said(self):
        self.book["title"] = "Моя назва"
        self.book["parts"][0]["title"] = "Моя частина"
        parts = [part_entry(self.state.parts[0] | {"title": "Їхня частина"})]
        pulled = self.pull(answer(header=copy.deepcopy(STATE["header"]) | {"title": "Їхня назва"}, parts=parts))
        self.assertEqual((pulled.book["title"], pulled.book["parts"][0]["title"]), ("Моя назва", "Моя частина"))
        self.assertEqual(pulled.kept, {"header": ["title"], "parts": ["births"]})
        [change] = self.changes(pulled)
        self.assertEqual((change.kind, change.before["title"], change.after["title"]), ("description", "Їхня назва", "Моя назва"))

    def test_an_author_credited_meanwhile_joins_the_authors_changed_here(self):
        mine = {"name": "Мій автор", "email": "mine@example.org"}
        credited = {"name": "Bohdan", "email": "bohdan@example.org", "role": "editor"}
        self.book["authors"].append(mine)
        header = copy.deepcopy(STATE["header"])
        header["authors"].append(credited)
        pulled = self.pull(answer(header=header))
        self.assertEqual(pulled.book["authors"], STATE["header"]["authors"] + [mine, credited])
        self.assertEqual(pulled.kept, {"header": [], "parts": []})

    # A local status on a part the pull changed.

    def test_a_status_marked_here_goes_back_when_another_changed_a_record_of_its_part(self):
        self.book["parts"][0]["status"] = "done"
        newer = content_of(R1) | {"no": "7"}
        pulled = self.pull(answer(records=[row(R1, 1024, 2, newer)]))
        self.assertEqual((pulled.book["parts"][0]["status"], pulled.status_reset), ("draft", ["births"]))
        self.assertEqual(self.changes(pulled), [])

    def test_an_accept_or_a_new_position_alone_leaves_a_status_marked_here(self):
        self.book["parts"][0]["status"] = "done"
        pulled = self.pull(answer(records=[row(R2, 512, 1, content_of(R2))]))
        self.assertEqual((pulled.book["parts"][0]["status"], pulled.status_reset), ("done", []))

    def test_a_status_whose_push_answered_behind_is_shown_again(self):
        self.book["parts"][0]["status"] = "done"
        self.state = state_of(**{REFUSED: {"parts": {"births": "behind"}}})
        pulled = self.pull(answer(records=[row(R1, 1024, 2, content_of(R1) | {"no": "7"})]))
        self.assertEqual((pulled.book["parts"][0]["status"], pulled.status_reset), ("done", []))
        self.assertEqual([c.kind for c in self.changes(pulled)], ["status"])

    def test_what_this_copy_sent_does_not_take_its_status_back(self):
        self.book["parts"][0]["status"] = "done"
        sent = content_of(R2) | {"no": "3"}
        births(self.book)[1] = copy.deepcopy(sent)
        self.state = state_of(unconfirmed=[{"kind": "edit", "record": R2, "part": None, "content": sent}])
        pulled = self.pull(answer(records=[row(R2, 2048, 2, sent, review="waiting", author=OLENA_REF)]))
        self.assertEqual((pulled.book["parts"][0]["status"], pulled.status_reset), ("done", []))

    # Where records go.

    def test_a_local_add_stays_right_after_the_record_it_followed(self):
        births(self.book).insert(1, record(ADD_A, "А"))
        births(self.book).append(record(ADD_B, "Б"))  # [R1, A, R2, B]
        pulled = self.pull(answer(records=[row(R2, 512, 1, content_of(R2)), row(NEW, 1536, 1, record(NEW, "Новий"))]))
        self.assertEqual(ids(pulled.book), [R2, ADD_B, R1, ADD_A, NEW])

    def test_an_own_record_moved_here_keeps_its_place(self):
        self.births_reversed()
        pulled = self.pull(answer(records=[row(NEW, 3000, 1, record(NEW, "Новий"))]))
        self.assertEqual(ids(pulled.book), [R2, R1, NEW])
        self.assertEqual([(c.kind, c.record) for c in self.changes(pulled)], [("moved", R2)])

    def test_records_the_account_may_not_move_reordered_here_stay_as_the_person_put_them(self):
        data = copy.deepcopy(STATE)
        data["records"][R3] = {"part": "births", "position": 3072, "version": 1, "review": "accepted",
                               "content": record(R3, "Третій")}
        self.state = SyncState.from_dict(data)
        births(self.book)[:] = [record(R3, "Третій"), births(self.book)[0], births(self.book)[1]]
        pulled = self.pull(answer(records=[row(NEW, 4000, 1, record(NEW, "Новий"))]))
        self.assertEqual(ids(pulled.book), [R3, R1, R2, NEW])
        self.assertEqual([(c.kind, c.record, c.held) for c in self.changes(pulled)], [("moved", R3, "cannotMove")])

    def births_reversed(self):
        births(self.book).reverse()  # R2 (Olena's, waiting) moved before R1

    # The person's own suggestions.

    def test_suggestions_as_today(self):
        births(self.book)[0]["no"] = "9"
        suggestions = [{"id": "s2", "kind": "status", "part": "births", "status": "waiting"},
                       {"id": "s1", "kind": "edit", "record": R1, "status": "rejected", "note": "Не так."},
                       {"id": "s0", "kind": "edit", "record": R1, "status": "withdrawn"}]
        pulled = self.pull(answer(suggestions=suggestions))
        self.assertEqual([(s.id, s.status) for s in pulled.state.suggestions], [("s1", "rejected"), ("s2", "waiting")])
        self.assertEqual([(c.kind, c.state, c.note) for c in self.changes(pulled)], [("edit", "rejected", "Не так.")])
        self.assertEqual([s.to_dict() for s in self.pull(answer(), signed_in=False).state.suggestions], STATE["suggestions"])

    def test_an_add_is_never_a_suggestion_so_one_noted_as_such_goes(self):
        births(self.book).append(record(NEW, "Мій"))
        self.state = state_of(suggestions=[{"id": "sa", "kind": "add", "record": NEW, "part": "births", "status": "waiting",
                                            "note": None, "content": record(NEW, "Мій")}])
        pulled = self.pull(answer(37), signed_in=False)
        self.assertEqual(pulled.state.suggestions, [])
        self.assertEqual([(c.kind, c.state) for c in self.changes(pulled)], [("add", "local")])

    def test_unknown_keys_and_values_are_carried(self):
        new = record(NEW, "Новий")
        pulled = self.pull(answer(records=[row(NEW, 1536, 1, new) | {"x-note": 1}], later={"a": 1}, suggestions=[
            {"id": "s2", "kind": "merge", "record": R1, "status": "waiting"},
            {"id": "s1", "kind": "edit", "record": R1, "status": "parked"}]))
        self.assertEqual(pulled.state.records[NEW].content, new)
        self.assertEqual([(s.kind, s.status) for s in pulled.state.suggestions], [("edit", "parked"), ("merge", "waiting")])
        self.assertNotIn("later", pulled.state.to_dict())


class SentTest(PullCase):
    """What this copy sent and whose answer, or the pull after it, was lost: no conflict with itself."""

    def test_an_applied_edit_edited_again_since_is_a_local_change(self):
        sent = content_of(R2) | {"no": "3"}
        births(self.book)[1] = content_of(R2) | {"no": "4"}
        self.state = state_of(unconfirmed=[{"kind": "edit", "record": R2, "part": None, "content": sent}])
        pulled = self.pull(answer(records=[row(R2, 2048, 2, sent, review="waiting", author=OLENA_REF)], suggestions=[]))
        self.assertEqual((pulled.conflicts, pulled.state.unconfirmed), ([], []))
        self.assertEqual([(c.kind, c.after["no"]) for c in self.changes(pulled)], [("edit", "4")])

    def test_an_applied_add_edited_since_is_no_conflict_and_not_added_twice(self):
        sent = record(NEW, "Новий")
        births(self.book).append(record(NEW, "Новий, виправлено"))
        self.state = state_of(unconfirmed=[{"kind": "add", "record": NEW, "part": "births", "content": sent}])
        pulled = self.pull(answer(records=[row(NEW, 3072, 1, sent, review="waiting", author=OLENA_REF)]))
        self.assertEqual((ids(pulled.book), pulled.conflicts), ([R1, R2, NEW], []))
        self.assertEqual([c.kind for c in self.changes(pulled)], ["edit"])

    def test_an_applied_move_to_another_part(self):
        self.book = three_parts()
        del self.book["parts"][2]
        moved = self.book["parts"][0]["records"].pop(1) | {"fields": {"groom": "Стадник Виктор"}}
        self.book["parts"][1]["records"].append(copy.deepcopy(moved))
        self.state = state_with_marriages(unconfirmed=[{"kind": "edit", "record": R2, "part": "marriages", "content": moved}])
        pulled = self.pull(answer(records=[row(R2, 2048, 2, moved, part="marriages", review="waiting", author=OLENA_REF)]))
        self.assertEqual((ids(pulled.book, 1), pulled.conflicts, self.changes(pulled)), ([R3, R2], [], []))

    def test_signed_out_the_notes_stay_and_signed_in_they_are_settled(self):
        notes = [{"kind": "edit", "record": R1, "part": None, "content": content_of(R1) | {"no": "5"}}]
        self.state = state_of(unconfirmed=notes)
        self.assertEqual(self.pull(answer(), signed_in=False).state.unconfirmed, notes)
        self.assertEqual(self.pull(answer(suggestions=[])).state.unconfirmed, [])


class StaleLinesTest(PullCase):
    """A state taken before the written line was kept (`lines_stale`) pulls everything (`since` 0)
    without being a rebase: what did not change since its revision is taken as it is, its lines
    with it, and the local work, conflicts and the pull's counts are as an incremental pull's."""

    WRITTEN = {"at": "2026-11-27T12:00:00.000Z", "by": "Olena", "email": "olena@example.org", "action": "created"}

    def setUp(self):
        super().setUp()
        self.state = state_of(conflicts=[R1])
        self.assertTrue(self.state.lines_stale())
        births(self.book)[0]["no"] = "8"  # the conflict's local side
        births(self.book)[1]["no"] = "9"  # an own waiting record's change
        births(self.book).append(record(ADD_A, "Додано тут"))
        self.book["parts"][0]["status"] = "done"
        self.book["title"] = "Моя назва"

    def everything(self, **keys) -> dict:
        """`since` 0 of a book that has not changed since the state's revision."""
        written = self.WRITTEN
        records = [row(R1, 1024, 1, content_of(R1), last=STATE["records"][R1]["last"], written=written),
                   row(R2, 2048, 1, content_of(R2), review="waiting", author=OLENA_REF,
                       last=STATE["records"][R2]["last"], written=written)]
        return answer(37, records, header=copy.deepcopy(STATE["header"]),
                      parts=[part_entry(STATE["parts"][0], last=STATE["statuses"]["births"]["last"], written=written)],
                      description=copy.deepcopy(DESCRIPTION) | {"written": written}) | keys

    def test_the_lines_are_taken_and_nothing_else_changes(self):
        before = [(c.kind, c.record or c.part, c.state, c.goes) for c in local_changes(self.book, self.state, OLENA)]
        for signed_in, keys in ((False, {}), (True, {"suggestions": [{"id": "s1", "kind": "edit", "record": R1,
                                                                      "status": "waiting"}]})):
            with self.subTest(signed_in=signed_in):
                pulled = self.pull(self.everything(**keys), signed_in=signed_in)
                self.assertEqual(pulled.book, self.book)
                self.assertEqual((pulled.conflicts, pulled.updated, pulled.accepted, pulled.rejected, pulled.status_reset,
                                  pulled.kept, pulled.superseded), ([R1], 0, 0, [], [], {"header": [], "parts": []}, 0))
                state = pulled.state
                self.assertFalse(state.lines_stale())
                self.assertFalse(state.rebase)
                self.assertEqual([b.review.written for b in state.records.values()] + [state.statuses["births"].written,
                                                                                    state.description.written],
                                 [self.WRITTEN] * 4)
                self.assertEqual(state.records[R1].review.last, STATE["records"][R1]["last"])
                self.assertEqual(state.records[R2].review, ItemReview("waiting", OLENA_REF, STATE["records"][R2]["last"],
                                                                      None, self.WRITTEN))
                self.assertEqual((state.suggestions, state.unconfirmed, state.account), (self.state.suggestions, [], OLENA))
                self.assertEqual([(c.kind, c.record or c.part, c.state, c.goes) for c in self.changes(pulled)], before)
                expected = copy.deepcopy(self.state.to_dict())
                for item in [*expected["records"].values(), *expected["statuses"].values(), expected["description"]]:
                    item["written"] = self.WRITTEN
                self.assertEqual(state.to_dict(), expected)


class RebaseTest(PullCase):
    """A state read from a file of format 1: the first signed-in pull asks for everything and
    takes the review states and last lines without touching local work."""

    def setUp(self):
        super().setUp()
        data = copy.deepcopy(STATE_FORMAT_1) | {"conflicts": [R1], "publishing": {"x": 1}}
        data["records"][R1] |= {"version": 1}
        data["suggestions"][0]["content"] = content_of(R1) | {"no": "8"}
        data["unconfirmed"] = [{"kind": "edit", "record": R2, "part": None, "content": content_of(R2) | {"no": "3"}}]
        self.state = SyncState.from_dict(data)
        self.assertTrue(self.state.rebase)
        births(self.book)[0]["no"] = "8"  # a waiting suggestion's change, and a conflict below
        births(self.book).append(record(ADD_A, "Додано тут"))
        self.book["parts"][0]["status"] = "done"
        self.book["title"] = "Моя назва"

    def everything(self, **keys) -> dict:
        header = copy.deepcopy(STATE["header"])
        parts = [part_entry(STATE["parts"][0])]
        records = [row(R1, 1024, 2, content_of(R1) | {"no": "7"}),
                   row(R2, 2048, 1, content_of(R2), review="waiting", author=OLENA_REF)]
        return answer(header=header, parts=parts, records=records,
                      suggestions=[{"id": "s1", "kind": "edit", "record": R1, "status": "waiting"}]) | keys

    def test_every_local_change_conflict_and_suggestion_is_kept(self):
        pulled = self.pull(self.everything())
        self.assertFalse(pulled.state.rebase)
        self.assertFalse(pulled.state.to_dict().get("rebase"))
        self.assertEqual((pulled.conflicts, pulled.state.account, pulled.state.extra), ([R1], OLENA, {"publishing": {"x": 1}}))
        self.assertEqual(births(pulled.book)[0]["no"], "8")
        self.assertEqual(pulled.state.records[R2].review, ItemReview("waiting", OLENA_REF, MARIA))
        self.assertEqual(pulled.state.description, ItemReview("accepted", None, DESCRIPTION["last"]))
        self.assertEqual((pulled.book["title"], pulled.book["parts"][0]["status"]), ("Моя назва", "done"))
        found = [(c.kind, c.record or c.part, c.state, c.goes) for c in self.changes(pulled)]
        self.assertEqual(found, [("description", None, "local", "suggestion"), ("status", "births", "local", "suggestion"),
                                 ("edit", R1, "waiting", "suggestion"), ("add", ADD_A, "local", "direct")])

    def test_signed_out_or_not_everything_is_refused(self):
        with self.assertRaises(RebaseNeedsAccount):
            apply_pull(self.book, self.state, self.everything(), OLENA, None, False)
        for partial in (self.everything(records=[]), {k: v for k, v in self.everything().items() if k != "header"},
                        {k: v for k, v in self.everything().items() if k != "parts"}):
            with self.subTest(partial=partial), self.assertRaisesRegex(ValueError, "everything"):
                apply_pull(self.book, self.state, partial, OLENA, None, True)

    def test_an_own_rejected_record_of_the_converted_file_stays_with_its_note(self):
        given = self.everything()
        given["records"][1] = row(R2, 2048, 2, review="rejected", author=OLENA_REF, note="Ні.")
        pulled = self.pull(given)
        self.assertEqual((ids(pulled.book), pulled.rejected, pulled.state.rejected[R2].content), ([R1, R2, ADD_A], [R2],
                                                                                                    content_of(R2)))

    def test_the_uploader_s_copy_signed_in_as_another_account_holds_her_changed_rejected_record(self):
        self.state = SyncState.from_dict(self.state.to_dict() | {"wrote": True})
        births(self.book)[1]["no"] = "9"
        given = self.everything(description=DESCRIPTION | {"review": "waiting", "author": OLENA_REF})
        given["records"][1] = row(R2, 2048, 2, review="rejected", author=OLENA_REF, note="Ні.")
        pulled = self.pull(given, account=BOHDAN)
        self.assertEqual((births(pulled.book)[1]["no"], pulled.rejected), ("9", []))
        self.assertNotIn(R2, pulled.conflicts)
        self.assertFalse(pulled.state.wrote)
        self.assertIn(("edit", R2, "otherAccount"), [(c.kind, c.record, c.held) for c in self.changes(pulled, BOHDAN)])

    def test_with_the_note_of_a_replacement_whose_pull_did_not_follow(self):
        sent_book = copy.deepcopy(self.book)
        births(sent_book)[1]["no"] = "3"
        sent_book["title"] = "Моя назва"
        note = {"revision": 37, "records": {r["id"]: {"part": "births", "content": copy.deepcopy(r)} for r in births(sent_book)},
                "statuses": {"births": "done"}, "header": {k: v for k, v in sent_book.items() if k != "parts"},
                "definitions": {"births": {k: v for k, v in sent_book["parts"][0].items() if k not in ("records", "status")}}}
        self.state = SyncState.from_dict(self.state.to_dict() | {"conflicts": [], AFTER_REPLACE: note})
        sent = after_replace(self.state)
        self.assertIsNotNone(sent)
        births(self.book)[1]["no"] = "4"  # after the send
        header = copy.deepcopy(STATE["header"]) | {"title": "Моя назва"}
        parts = [part_entry(STATE["parts"][0] | {"status": "done"}, "waiting", OLENA_REF)]
        records = [row(R1, 1024, 2, births(sent_book)[0], review="waiting", author=OLENA_REF),
                   row(R2, 2048, 2, births(sent_book)[1], review="waiting", author=OLENA_REF),
                   row(ADD_A, 3072, 1, births(sent_book)[2], review="waiting", author=OLENA_REF)]
        given = answer(header=header, parts=parts, records=records, suggestions=[])
        pulled = self.pull(given, sent=sent)
        self.assertEqual(pulled.conflicts, [])
        self.assertNotIn(AFTER_REPLACE, pulled.state.extra)
        self.assertEqual([(c.kind, c.record, c.after["no"], c.goes) for c in self.changes(pulled)], [("edit", R2, "4", "direct")])


class FakeRebaseTest(unittest.TestCase):
    """Review Focus 1 against the fake: the owner's published book, its sync file of format 1 as
    the app last wrote it, the repository moved on meanwhile; the rebase loses nothing."""

    def test_the_owner_s_book(self):
        with FakeRepository() as fake:
            repo = HttpRepository(fake.start(), timeout=5)
            repo.request_code("olena@example.org")
            olena = repo.open_session("olena@example.org", fake.code_for("olena@example.org"), "Olena", True, rules=True)
            token, me = olena["token"], olena["account"]["id"]
            book_id = repo.publish(token, json.dumps(book_copy(), ensure_ascii=False).encode())["id"]
            first = repo.changes(book_id, 0, token)
            # The file of format 1 the app wrote at publication.
            rows = {r["id"]: r for r in first["records"]}
            old = {"format": 1, "repository": "https://repo.example.org", "book": book_id, "revision": first["revision"],
                   "status": "unreviewed", "uploader": True,
                   "header": {k: v for k, v in first["header"].items() if k != "parts"},
                   "parts": [{k: v for k, v in p.items() if k not in ("review", "author", "note", "last")} for p in first["parts"]],
                   "records": {i: {"part": r["part"], "position": r["position"], "version": r["version"], "content": r["content"]}
                               for i, r in rows.items()},
                   "removed": [], "conflicts": [], "suggestions": []}
            fake.accept(book_id, records=[R1])
            [suggested] = repo.push(token, book_id, [{"kind": "edit", "record": R1, "version": 1,
                                                     "content": rows[R1]["content"] | {"no": "8"}}])["results"]
            old["suggestions"] = [{"id": suggested["suggestion"], "kind": "edit", "record": R1, "part": None,
                                   "status": "waiting", "note": None, "content": rows[R1]["content"] | {"no": "8"}}]
            fake.reject_items(book_id, "Рік не той.", records=[R2])
            state = SyncState.from_dict(old)
            book = copy.deepcopy(first["header"]) | {"parts": [p | {"records": []} for p in old["parts"]]}
            for part in book["parts"]:
                part.pop("review", None)
            book["parts"][0]["records"] = [rows[R1]["content"] | {"no": "8"}, rows[R2]["content"] | {"no": "9"},
                                           record(ADD_A, "Додано тут")]
            book = {k: v for k, v in book.items() if k not in ("review",)}
            everything = repo.changes(book_id, 0, token)
            pulled = apply_pull(book, state, everything, me, None, True)
            self.assertEqual(validate_book(pulled.book), [])
            self.assertEqual((pulled.conflicts, pulled.rejected, pulled.state.rebase), ([], [R2], False))
            self.assertEqual([r["fields"]["child"] for r in births(pulled.book)], [r["fields"]["child"] for r in births(book)])
            found = [(c.kind, c.record, c.state, c.goes) for c in local_changes(pulled.book, pulled.state, me)]
            self.assertEqual(found, [("edit", R1, "waiting", "suggestion"), ("edit", R2, "local", "direct"),
                                     ("add", ADD_A, "local", "direct")])
            self.assertEqual(pulled.state.records[R1].review.review, "accepted")
            self.assertEqual(pulled.state.rejected[R2].note, "Рік не той.")


if __name__ == "__main__":
    unittest.main()
