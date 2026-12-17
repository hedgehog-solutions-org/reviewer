"""What a push sends: the inputs of the protocol's `POST …/changes` for the local changes, in an
order the repository can follow; the suggestions to withdraw; and what each result makes of the
sync state. And, against the fake, pull and push again and again losing nothing."""
import copy
import json
import random
import string
import unittest

from fake_repository import FakeRepository
from fixtures import OLENA_REF, R1, R2, R3, STATE, book_copy, three_parts
from reviewer.application.repository import RepositoryError
from reviewer.domain.changes import description_body, equal_records, local_changes, noted_before_save
from reviewer.domain.pull import apply_pull
from reviewer.domain.push import (
    AWAITING,
    BATCH,
    BATCH_BYTES,
    CONFLICT,
    SENDABLE,
    TOO_LARGE,
    apply_results,
    awaiting,
    batches,
    change_key,
    held,
    not_sent_again,
    push_round,
    refusal,
    selected,
    send_again,
    send_again_suggestion,
    suggestion_inputs,
    unawaited,
    withdrawals,
)
from reviewer.domain.sync import RECURRING, REFUSED, SEND_AGAIN, SyncState
from reviewer.infrastructure.http_repository import HttpRepository
from reviewer.vendor.gds_validate import validate_book

ADD_A, ADD_B, ADD_C = "eeeeeeeeee01", "eeeeeeeeee02", "eeeeeeeeee03"
WAITING_OLENA = {"review": "waiting", "author": OLENA_REF}


def state_of(**changes) -> SyncState:
    return SyncState.from_dict(copy.deepcopy(STATE) | {"suggestions": []} | changes)


def own_state(**changes) -> SyncState:
    """STATE with both records waiting by Olena (a1), the acting account."""
    data = copy.deepcopy(STATE) | {"suggestions": []} | changes
    for record_id in (R1, R2):
        data["records"][record_id] |= copy.deepcopy(WAITING_OLENA)
    return SyncState.from_dict(data)


def waiting(sid, record=None, kind="edit", part=None, content=None) -> dict:
    data = {"id": sid, "kind": kind, "record": record, "part": part, "status": "waiting", "note": None}
    return data | {"content": content} if content is not None else data


def record(record_id, child) -> dict:
    return {"id": record_id, "scans": [], "fields": {"child": child}}


def births(book) -> list[dict]:
    return book["parts"][0]["records"]


def with_marriages(own=False) -> tuple[dict, SyncState]:
    """three_parts() without deaths, and a state that has births and marriages."""
    book = three_parts()
    del book["parts"][2]
    data = copy.deepcopy(STATE) | {"suggestions": []}
    marriages = three_parts()["parts"][1]
    data["parts"].append({k: v for k, v in marriages.items() if k != "records"})
    data["records"][R3] = {"part": "marriages", "position": 1024, "version": 1, "review": "accepted",
                           "content": marriages["records"][0]}
    if own:
        for record_id in (R1, R2):
            data["records"][record_id] |= copy.deepcopy(WAITING_OLENA)
    return book, SyncState.from_dict(data)


def about(item) -> tuple:
    """What an input or a change is about: its kind and its record (or part, for a status)."""
    if isinstance(item, dict):
        if item["kind"] == "description":
            return ("description", None)
        return item["kind"], item.get("record") or (item["content"]["id"] if item["kind"] == "add" else item["part"])
    return item.kind, item.record or item.part


class InputsCase(unittest.TestCase):
    account = "a1"

    def setUp(self):
        self.book = book_copy()
        self.state = state_of()

    def changes(self):
        return local_changes(self.book, self.state, self.account)

    def inputs(self) -> list[dict]:
        book, state = copy.deepcopy(self.book), self.state.to_dict()
        found = suggestion_inputs(self.changes(), self.state, self.book)
        self.assertEqual((self.book, self.state.to_dict()), (book, state))
        # What is sent and what is held cover every change to send, once each.
        items = [i.get("record") or (i["content"]["id"] if i["kind"] == "add" else i.get("part", "description"))
                 for i in found]
        self.assertEqual(len(items), len(set(items)))  # one input per item
        covered = {about(i) for i in found} | {("moved", i["record"]) for i in found if i["kind"] == "edit" and "part" in i}
        kept = [about(c) for c, _ in held(self.changes(), self.state, self.book)]
        self.assertEqual(len(kept), len(set(kept)))
        later = push_round(self.changes(), self.state, self.book).waiting
        for change in self.changes():
            if change.state in SENDABLE:
                self.assertEqual([about(change) in covered, about(change) in kept, change.record in later].count(True), 1,
                                 change)
        return found

    def held_reasons(self) -> list[tuple]:
        return [(c.kind, c.record or c.part, why) for c, why in held(self.changes(), self.state, self.book)]


class SuggestionInputsTest(InputsCase):
    def test_nothing_changed_sends_nothing(self):
        self.assertEqual(self.inputs(), [])

    def test_an_edit_carries_the_base_version_and_the_whole_record(self):
        data = copy.deepcopy(STATE) | {"suggestions": []}
        data["records"][R2]["version"] = 4
        self.state = SyncState.from_dict(data)
        births(self.book)[1]["no"] = "9"
        self.assertEqual(self.inputs(), [{"kind": "edit", "record": R2, "version": 4, "content": births(self.book)[1]}])

    def test_a_remove_and_a_status(self):
        births(self.book).pop(1)
        self.book["parts"][0]["status"] = "done"
        self.assertEqual(self.inputs(), [{"kind": "status", "part": "births", "revision": 37, "status": "done"},
                                         {"kind": "remove", "record": R2, "version": 1}])

    def test_the_description_input(self):
        self.book["title"] = "Інша назва"
        self.book["parts"][0]["title"] = "Інша частина"
        self.book["x-note"] = "моє"  # this copy's own, not sent
        [given] = self.inputs()
        self.assertEqual(given, {"kind": "description", "version": 2} | description_body(self.book, self.state))
        self.assertEqual((given["header"]["title"], given["parts"][0]["title"]), ("Інша назва", "Інша частина"))
        self.assertNotIn("x-note", given["header"])
        self.assertNotIn("status", given["parts"][0])
        self.assertNotIn("records", given["parts"][0])

    def test_an_add_names_its_true_predecessor_or_comes_first(self):
        births(self.book).insert(0, record(ADD_A, "А"))
        births(self.book).insert(2, record(ADD_B, "Б"))  # [A, R1, B, R2]
        self.assertEqual(self.inputs(), [
            {"kind": "add", "part": "births", "after": None, "content": record(ADD_A, "А")},
            {"kind": "add", "part": "births", "after": R1, "content": record(ADD_B, "Б")},
        ])

    def test_records_added_in_a_row_each_follow_the_one_before(self):
        births(self.book)[1:1] = [record(ADD_A, "А"), record(ADD_B, "Б"), record(ADD_C, "В")]
        self.assertEqual([(i["content"]["id"], i["after"]) for i in self.inputs()],
                         [(ADD_A, R1), (ADD_B, ADD_A), (ADD_C, ADD_B)])

    def test_an_add_after_a_record_the_repository_will_not_know_follows_the_nearest_it_will(self):
        self.state = state_of(removed=[ADD_A])
        births(self.book)[1:1] = [record(ADD_A, "А"), record(ADD_B, "Б")]  # A: a used id, never sent
        self.assertEqual([(i["content"]["id"], i["after"]) for i in self.inputs()], [(ADD_B, R1)])
        self.assertEqual(self.held_reasons(), [("add", ADD_A, "this id was removed from the book and cannot be used again")])

    def test_an_own_record_moved_within_its_part(self):
        self.state = own_state()
        births(self.book).reverse()  # [R2, R1]: one of the two is the moved one
        [given] = self.inputs()
        moved = given["record"]
        self.assertEqual(given, {"kind": "edit", "record": moved, "version": 1,
                                 "content": next(r for r in births(self.book) if r["id"] == moved), "part": "births",
                                 "after": None if moved == R2 else R2})

    def test_an_own_record_moved_and_edited_is_one_input(self):
        self.state = own_state()
        self.state.records[R1].review.review = "accepted"
        self.state.records[R1].review.author = None
        births(self.book).reverse()
        births(self.book)[0]["no"] = "9"
        self.assertEqual(self.inputs(), [{"kind": "edit", "record": R2, "version": 1, "content": births(self.book)[0],
                                          "part": "births", "after": None}])

    def test_an_own_record_moved_to_another_part_and_an_add_after_it(self):
        self.book, self.state = with_marriages(own=True)
        moved = births(self.book).pop(1) | {"fields": {"groom": "Стадник"}}
        self.book["parts"][1]["records"].append(copy.deepcopy(moved))
        self.book["parts"][1]["records"].append({"id": ADD_A, "scans": [], "fields": {"groom": "Новий"}})
        self.assertEqual([(i["kind"], i.get("record"), i.get("part"), i.get("after")) for i in self.inputs()],
                         [("edit", R2, "marriages", R3), ("add", None, "marriages", R2)])

    def test_another_s_move_is_never_sent_and_its_content_goes_alone(self):
        self.book, self.state = with_marriages()
        theirs = births(self.book).pop(0) | {"no": "9"}  # R1, accepted
        self.book["parts"][1]["records"].append(copy.deepcopy(theirs))
        self.book["parts"][1]["records"].append({"id": ADD_A, "scans": [], "fields": {"groom": "Новий"}})
        found = self.inputs()
        self.assertEqual([(i["kind"], i.get("record"), "part" in i) for i in found],
                         [("edit", R1, False), ("add", None, True)])
        self.assertEqual(found[1]["after"], R3)  # R1 is not in marriages in the repository
        self.assertEqual(self.held_reasons(), [("moved", R1, "cannotMove")])

    def test_an_own_rejected_record_reworked_goes_against_its_rejected_version(self):
        self.state = rejected_r2()
        births(self.book)[1]["no"] = "3"
        self.assertEqual(self.inputs(), [{"kind": "edit", "record": R2, "version": 2, "content": births(self.book)[1]}])

    def test_an_own_rejected_record_sent_again_unchanged(self):
        self.state = rejected_r2()
        self.assertEqual(self.inputs(), [])
        self.state = send_again(self.state, R2)
        self.assertEqual(self.inputs(), [{"kind": "edit", "record": R2, "version": 2, "content": births(self.book)[1]}])
        for refused in (R1, "nobody"):
            with self.subTest(refused=refused), self.assertRaises(ValueError):
                send_again(self.state, refused)
        with self.assertRaises(ValueError):  # another's
            send_again(rejected_r2({"id": "b2", "name": "Bohdan"}), R2)
        self.assertTrue(send_again(rejected_r2({"id": "b2", "name": "Bohdan"}), R2, "b2").rejected[R2].send_again)

    def test_a_record_in_conflict_is_left_out(self):
        births(self.book)[0]["no"] = "9"
        births(self.book)[1]["no"] = "9"
        self.state = state_of(conflicts=[R1])
        self.assertEqual([i["record"] for i in self.inputs()], [R2])
        self.assertEqual(self.held_reasons(), [("edit", R1, CONFLICT)])

    def test_local_and_outdated_changes_are_sent_and_rejected_ones_only_on_purpose(self):
        births(self.book)[0]["no"] = "9"
        births(self.book)[1]["no"] = "9"
        for status, sent in (("waiting", [R2]), ("rejected", [R2]), ("outdated", [R1, R2])):
            with self.subTest(status=status):
                self.state = state_of(suggestions=[waiting("s1", R1) | {"status": status}])
                self.assertEqual([i.get("record") for i in self.inputs()], sent)
        self.assertEqual(self.held_reasons(), [])
        self.state = state_of(suggestions=[waiting("s1", R1) | {"status": "rejected"}])
        self.assertEqual(self.held_reasons(), [("edit", R1, "rejectedSuggestion")])
        self.state = state_of(suggestions=[waiting("s1", R1) | {"status": "rejected"}], **{SEND_AGAIN: ["s1"]})
        self.assertEqual([i.get("record") for i in self.inputs()], [R1, R2])

    def test_an_add_into_a_part_the_repository_lacks_goes_only_after_an_own_description_that_adds_it(self):
        self.book = three_parts()
        del self.book["parts"][1]
        self.book["parts"][1]["records"].append({"id": ADD_A, "scans": [], "fields": {"deceased": "Хтось"}})
        self.assertEqual([i["kind"] for i in self.inputs()], ["description"])
        self.assertEqual(self.held_reasons(), [("add", ADD_A, "this part is not in the repository")])
        self.state = SyncState.from_dict(self.state.to_dict() | {"description": STATE["description"] | WAITING_OLENA})
        self.assertEqual([(i["kind"], i.get("part")) for i in self.inputs()], [("description", None), ("add", "deaths")])

    def test_what_was_applied_and_not_yet_pulled_is_not_sent_again(self):
        births(self.book)[1]["no"] = "3"
        births(self.book).append(record(ADD_A, "А"))
        births(self.book).append(record(ADD_B, "Б"))
        self.state = own_state(unconfirmed=[{"kind": "edit", "record": R2, "part": None, "content": births(self.book)[1]},
                                            {"kind": "add", "record": ADD_A, "part": "births", "content": record(ADD_A, "А")}])
        # ADD_B follows ADD_A, whose place is not known before the pull: it waits for it too.
        self.assertEqual(self.inputs(), [])
        self.assertEqual(self.held_reasons(), [("edit", R2, AWAITING), ("add", ADD_A, AWAITING), ("add", ADD_B, AWAITING)])

    def test_what_the_last_push_was_refused_for_is_held_until_a_pull(self):
        self.state = own_state(**{REFUSED: {"records": {R1: "cannot_move", R2: "rejected_record"}, "parts": {"births": "behind"}}})
        births(self.book).reverse()
        births(self.book)[1]["no"] = "9"  # R1 edited too
        births(self.book)[0]["no"] = "8"  # R2 edited
        self.book["parts"][0]["status"] = "done"
        moved = next(c.record for c in self.changes() if c.kind == "moved")
        # R1's move was refused: its content goes alone; R2 waits for the pull; so does the status.
        self.assertEqual(self.inputs(), [{"kind": "edit", "record": R1, "version": 1, "content": births(self.book)[1]}])
        wanted = [("status", "births", "behind"), ("edit", R2, "rejectedRecord"),
                  ("moved", moved, "cannotMove" if moved == R1 else "rejectedRecord")]
        self.assertEqual(sorted(self.held_reasons()), sorted(wanted))

    def test_what_follows_a_refused_add_sent_again_waits_for_its_answer(self):
        # A was refused for a reason that is not its place: B, after it, is never sent after it
        # before its answer says it was taken, so that B is not refused in its turn at every push.
        for code in ("invalid_request", "invalid_document"):
            with self.subTest(code=code):
                self.state = state_of(**{REFUSED: {"adds": {ADD_A: code}}})
                self.book = book_copy()
                births(self.book)[1:1] = [record(ADD_A, "А"), record(ADD_B, "Б")]
                self.assertEqual([(i["content"]["id"], i["after"]) for i in self.inputs()], [(ADD_A, R1)])
                self.assertEqual(self.held_reasons(), [])  # B is not held: it goes later in the same push
                first = push_round(self.changes(), self.state, self.book)
                self.assertEqual(first.waiting, {ADD_B})
                for answer, after in (({"error": {"code": code, "message": "Ні."}}, R1), ({"applied": {}}, ADD_A)):
                    state, _ = apply_results(self.state, first.inputs, [answer])
                    first.placed.clear()
                    first.took(first.inputs, [answer])
                    second = push_round(local_changes(self.book, state, self.account), state, self.book, first)
                    # Taken: B follows it; refused again: B goes past it, and A is not sent twice.
                    self.assertEqual([(i["content"]["id"], i["after"]) for i in second.inputs], [(ADD_B, after)])
                    self.assertEqual(second.waiting, set())


def rejected_r2(author=OLENA_REF, content=True) -> SyncState:
    data = copy.deepcopy(STATE) | {"suggestions": []}
    base = data["records"].pop(R2)
    data["rejected"] = {R2: {"part": "births", "position": 2048, "version": 2, "note": "Ні.", "author": copy.deepcopy(author),
                             "last": None, "content": base["content"] if content else None}}
    return SyncState.from_dict(data)



class SendAgainSuggestionTest(InputsCase):
    def rejected(self, sid, record=None, kind="edit", part=None, content=None) -> dict:
        return waiting(sid, record, kind, part, content) | {"status": "rejected", "note": "Ні."}

    def test_a_rejected_suggestion_marked_goes_again_and_the_mark_is_its_own(self):
        births(self.book)[0]["no"] = "9"
        self.book["parts"][0]["status"] = "done"
        self.book["title"] = "Нова"
        body = description_body(self.book, state_of())
        self.state = state_of(suggestions=[self.rejected("s1", R1, content=births(self.book)[0]),
                                           self.rejected("s2", None, "status", "births", "done"),
                                           self.rejected("s3", None, "description", content=body)])
        self.assertEqual(self.inputs(), [])
        before = self.state.to_dict()
        state = send_again_suggestion(self.state, self.book, self.account, record=R1)
        self.assertEqual(self.state.to_dict(), before)  # not changed
        self.assertEqual(state.extra[SEND_AGAIN], ["s1"])
        state = send_again_suggestion(state, self.book, self.account, part="births")
        state = send_again_suggestion(state, self.book, self.account, description=True)
        self.assertEqual(sorted(state.extra[SEND_AGAIN]), ["s1", "s2", "s3"])
        self.state = state
        self.assertEqual([i["kind"] for i in self.inputs()], ["description", "status", "edit"])

    def test_only_a_change_held_as_a_rejected_suggestion_can_be_sent_again(self):
        births(self.book)[0]["no"] = "9"
        for state in (state_of(), state_of(suggestions=[self.rejected("s1", R1, content=record(R1, "інше"))])):
            for target in ({"record": R1}, {"record": R2}, {"part": "births"}, {"description": True}):
                with self.assertRaises(ValueError):
                    send_again_suggestion(state, self.book, self.account, **target)
        with self.assertRaises(ValueError):
            send_again_suggestion(state_of(), self.book, self.account)  # nothing named

    def test_rejected_again_after_it_was_sent_again_it_is_held_again(self):
        births(self.book)[0]["no"] = "9"
        content = copy.deepcopy(births(self.book)[0])
        self.state = state_of(suggestions=[self.rejected("s1", R1, content=content)])
        self.state = send_again_suggestion(self.state, self.book, self.account, record=R1)
        [given] = self.inputs()
        self.state, _ = apply_results(self.state, [given], [{"suggestion": "s5"}])
        self.assertEqual([c.state for c in self.changes()], ["waiting"])
        data = self.state.to_dict()
        data["suggestions"] = [s | {"status": "rejected", "note": "Ні знову."} if s["id"] == "s5" else s
                               for s in data["suggestions"]]
        self.state = SyncState.from_dict(data)
        [change] = self.changes()
        self.assertEqual((change.state, change.note, change.held), ("rejected", "Ні знову.", "rejectedSuggestion"))

    def test_a_mark_the_undo_takes_back(self):
        births(self.book)[0]["no"] = "9"
        self.state = state_of(suggestions=[self.rejected("s1", R1, content=copy.deepcopy(births(self.book)[0]))])
        state = send_again_suggestion(self.state, self.book, self.account, record=R1)
        self.assertNotIn(SEND_AGAIN, not_sent_again(state, record=R1).extra)
        self.assertEqual(not_sent_again(state, record=R2).extra[SEND_AGAIN], ["s1"])


class BatchesTest(unittest.TestCase):
    def test_1200_changes_go_in_three_requests_in_order(self):
        book = book_copy()
        births(book)[:] = []
        data = copy.deepcopy(STATE) | {"suggestions": []}
        data["records"] = {}
        state = SyncState.from_dict(data)
        births(book).extend(record(f"r{i:011d}", str(i)) for i in range(1200))
        inputs = suggestion_inputs(local_changes(book, state, "a1"), state, book)
        found = batches(inputs)
        self.assertEqual(BATCH, 500)
        self.assertEqual([len(b) for b in found], [500, 500, 200])
        self.assertEqual([i for b in found for i in b], inputs)
        self.assertEqual([i["after"] for i in inputs[:3]], [None, "r00000000000", "r00000000001"])

    def test_nothing_is_no_request(self):
        self.assertEqual(batches([]), [])

    @staticmethod
    def large(count: int, size: int) -> tuple[dict, SyncState, list[dict]]:
        """A book with `count` records added here, each of about `size` bytes as UTF-8."""
        book = book_copy()
        births(book)[:] = []
        data = copy.deepcopy(STATE) | {"suggestions": []}
        data["records"] = {}
        state = SyncState.from_dict(data)
        notes = "Довгий запис. " * (size // len("Довгий запис. ".encode()))
        births(book).extend(record(f"r{i:011d}", str(i)) | {"fields": {"child": str(i), "notes": notes}}
                            for i in range(count))
        return book, state, suggestion_inputs(local_changes(book, state, "a1"), state, book)

    def test_a_request_is_closed_before_its_body_would_pass_the_size_the_repository_takes(self):
        _, _, inputs = self.large(450, 8800)
        found = batches(inputs)
        self.assertGreater(len(found), 1)
        self.assertEqual([i for b in found for i in b], inputs)
        for batch in found:
            body = json.dumps({"changes": batch}, ensure_ascii=False).encode("utf-8")
            self.assertLessEqual(len(body), BATCH_BYTES)
        self.assertLess(BATCH_BYTES, 2_000_000)
        # A later request's first add follows the last one an earlier request adds.
        self.assertEqual(found[1][0]["after"], found[0][-1]["content"]["id"])

    def test_a_change_too_large_for_any_request_is_held_with_its_reason(self):
        book, state, _ = self.large(3, 100)
        births(book)[1]["fields"]["notes"] = "ж" * 1_000_000  # 2,000,000 bytes as UTF-8
        changes = local_changes(book, state, "a1")
        inputs = suggestion_inputs(changes, state, book)
        self.assertEqual([i["content"]["id"] for i in inputs], ["r00000000000", "r00000000002"])
        self.assertEqual(inputs[1]["after"], "r00000000000")  # past the one held
        self.assertEqual([(c.record, why) for c, why in held(changes, state, book)], [("r00000000001", TOO_LARGE)])


class SelectedTest(unittest.TestCase):
    """The changes a push of the person's choice sends: `change_key` names each, `selected` keeps the chosen."""

    def setUp(self):
        self.book = book_copy()
        births(self.book)[0]["no"] = "9"
        births(self.book).append(record(ADD_A, "Новий"))
        self.book["parts"][0]["status"] = "done"
        self.book["title"] = "Інша назва"
        self.state = state_of()

    def changes(self):
        return local_changes(self.book, self.state, "a1")

    def keys(self, only):
        return [change_key(c) for c in selected(self.changes(), only, self.state, self.book)]

    def test_each_change_has_a_key(self):
        self.assertEqual(sorted(change_key(c) for c in self.changes()),
                         ["description", "part:births", f"record:{R1}", f"record:{ADD_A}"])

    def test_selected_keeps_only_the_chosen(self):
        self.assertEqual(self.keys([f"record:{R1}", "description"]), ["description", f"record:{R1}"])  # their order

    def test_selected_none_is_everything(self):
        self.assertEqual(selected(self.changes(), None, self.state, self.book), self.changes())

    def test_selected_nothing_is_nothing(self):
        self.assertEqual(self.keys([]), [])

    def test_a_status_goes_only_with_every_changed_record_of_its_part(self):
        self.assertEqual(self.keys(["part:births"]), [])
        self.assertEqual(self.keys(["part:births", f"record:{R1}"]), [f"record:{R1}"])
        self.assertEqual(self.keys(["part:births", f"record:{R1}", f"record:{ADD_A}"]),
                         ["part:births", f"record:{R1}", f"record:{ADD_A}"])

    def test_a_status_of_a_part_with_no_changed_record_goes_alone(self):
        births(self.book)[0]["no"] = "1"
        births(self.book).pop()
        self.assertEqual(self.keys(["part:births"]), ["part:births"])

    def test_a_held_record_does_not_hold_back_its_parts_status(self):
        births(self.book).pop()
        self.state = state_of(conflicts=[R1])  # R1 is in conflict: a push never sends it, nothing can tick it
        self.assertEqual(self.keys(["part:births"]), ["part:births"])

    def test_a_rejected_record_sent_again_is_a_record_key(self):
        state = send_again(rejected_r2(), R2)
        [change] = local_changes(book_copy(), state, "a1")
        self.assertEqual((change.kind, change_key(change)), ("edit", f"record:{R2}"))

    def test_a_record_edited_and_moved_goes_whole(self):
        book = three_parts()
        state = SyncState.from_dict(copy.deepcopy(STATE) | {"suggestions": []})
        book["parts"][0]["records"].pop(0)
        moved = {**record(R1, "Дунай Володя"), "no": "7"}
        book["parts"][1]["records"].append(moved)
        found = [c for c in local_changes(book, state, "a1") if c.record == R1]
        self.assertEqual(sorted(c.kind for c in found), ["edit", "moved"])
        self.assertEqual({change_key(c) for c in found}, {f"record:{R1}"})
        self.assertEqual([c.kind for c in selected(found, [f"record:{R1}"], state, book)], [c.kind for c in found])


class WithdrawalsTest(unittest.TestCase):
    def setUp(self):
        self.book = book_copy()

    def withdrawn(self, *suggestions) -> list[str]:
        state = state_of(suggestions=list(suggestions))
        return withdrawals(local_changes(self.book, state, state.account), state)

    def test_a_waiting_suggestion_whose_change_was_undone_is_withdrawn(self):
        self.assertEqual(self.withdrawn(waiting("s1", R1), waiting("s2", None, "status", "births", "done")), ["s1", "s2"])

    def test_one_whose_change_is_still_there_stays(self):
        births(self.book)[0]["no"] = "9"
        self.assertEqual(self.withdrawn(waiting("s1", R1, content=births(self.book)[0])), [])

    def test_a_description_suggestion_stays_while_the_description_differs(self):
        self.assertEqual(self.withdrawn(waiting("s1", kind="description")), ["s1"])
        self.book["title"] = "Інша назва"
        self.assertEqual(self.withdrawn(waiting("s1", kind="description"), waiting("s2", R1)), ["s2"])


class ApplyResultsTest(unittest.TestCase):
    def setUp(self):
        self.book = book_copy()
        self.book["parts"][0]["status"] = "done"
        self.book["title"] = "Інша назва"
        births(self.book)[0]["no"] = "9"
        births(self.book).pop(1)
        births(self.book).append(record(ADD_A, "А"))
        self.state = state_of()
        self.sent = suggestion_inputs(local_changes(self.book, self.state, "a1"), self.state, self.book)
        self.assertEqual([i["kind"] for i in self.sent], ["description", "status", "edit", "add", "remove"])

    def test_the_three_kinds_of_result(self):
        results = [{"suggestion": "t0"}, {"suggestion": "t1"}, {"error": {"code": "behind", "message": "pull first"}},
                   {"applied": {"version": 1}}, {"applied": {"version": 2}}]
        before = self.state.to_dict()
        state, applied = apply_results(self.state, self.sent, results)
        self.assertEqual(self.state.to_dict(), before)
        self.assertEqual(applied, 2)
        self.assertEqual([(s.id, s.kind, s.status) for s in state.suggestions],
                         [("t0", "description", "waiting"), ("t1", "status", "waiting")])
        self.assertEqual(state.suggestions[0].content, {k: v for k, v in self.sent[0].items() if k in ("header", "parts")})
        self.assertEqual([(n["kind"], n["record"]) for n in state.unconfirmed], [("add", ADD_A), ("remove", R2)])
        self.assertEqual(state.extra[REFUSED], {"records": {R1: "behind"}})
        found = [(c.kind, c.state) for c in local_changes(self.book, state, "a1")]
        self.assertEqual(found, [("description", "waiting"), ("status", "waiting"), ("edit", "local"), ("add", "local"),
                                 ("remove", "local")])
        # Nothing of it is sent again before a pull: the applied ones wait for it, the refused one too.
        self.assertEqual(suggestion_inputs(local_changes(self.book, state, "a1"), state, self.book), [])
        assert_loads_again(self, state)

    def test_a_result_of_none_of_them_leaves_the_change_local(self):
        for odd in ({}, None, "applied", {"suggestion": 5}, {"applied": 3}, {"error": "no"}):
            with self.subTest(odd=odd):
                state, applied = apply_results(self.state, self.sent[:1], [odd])
                self.assertEqual((applied, state.suggestions, state.unconfirmed), (0, [], []))
                self.assertNotIn(REFUSED, state.extra)

    def test_a_new_suggestion_replaces_the_one_waiting_for_its_item(self):
        self.state = state_of(suggestions=[waiting("s1", R1, content=record(R1, "Старе")),
                                           waiting("old", R2) | {"status": "rejected", "note": "ні"},
                                           waiting("s2", None, "status", "births", "draft")])
        state, _ = apply_results(self.state, self.sent, [{"suggestion": f"t{i}"} for i in range(5)])
        self.assertEqual([s.id for s in state.suggestions], ["old", "t0", "t1", "t2", "t3", "t4"])

    def test_results_of_another_length_are_refused(self):
        with self.assertRaises(ValueError):
            apply_results(self.state, self.sent, [{"suggestion": "t1"}])

    def test_cannot_move_and_rejected_record_are_noted_for_the_next_push(self):
        state, _ = apply_results(self.state, self.sent[2:3], [{"error": {"code": "cannot_move", "message": "m"}}])
        self.assertEqual(state.extra[REFUSED], {"records": {R1: "cannot_move"}})
        state, _ = apply_results(state, self.sent[1:2], [{"error": {"code": "behind", "message": "m"}}])
        state, _ = apply_results(state, self.sent[0:1], [{"error": {"code": "behind", "message": "m"}}])
        self.assertEqual(state.extra[REFUSED], {"records": {R1: "cannot_move"}, "parts": {"births": "behind"},
                                                "description": "behind"})
        state, _ = apply_results(state, self.sent[2:3], [{"error": {"code": "invalid_document", "message": "m"}}])
        self.assertEqual(state.extra[REFUSED]["records"], {R1: "cannot_move"})  # nothing to hold for another code

    def test_a_refusal_for_a_reason_of_its_own_is_said_on_its_change_while_it_says_what_was_sent(self):
        invalid = {"error": {"code": "invalid_document", "message": "Не той документ.", "problems": ["p"]}}
        state, _ = apply_results(self.state, self.sent, [invalid] * 4 + [{"error": {"code": "behind", "message": "m"}}])
        said = {about(c): refusal(c, state, self.book) for c in local_changes(self.book, state, "a1")}
        shown = {"code": "invalid_document", "message": "Не той документ.", "problems": ["p"]}
        self.assertEqual(said, {("description", None): shown, ("status", "births"): shown, ("edit", R1): shown,
                                ("add", ADD_A): shown, ("remove", R2): None})  # `behind` is held, not said here
        assert_loads_again(self, state)
        births(self.book)[0]["no"] = "10"  # changed since: what was refused is not what it says now
        self.assertIsNone(refusal(local_changes(self.book, state, "a1")[2], state, self.book))
        births(self.book)[0]["no"] = "9"
        state, _ = apply_results(state, self.sent[2:4], [{"suggestion": "t1"}, {"applied": {"version": 1}}])
        self.assertEqual(state.extra[RECURRING], {"description": state.extra[RECURRING]["description"],
                                                  "parts": {"births": state.extra[RECURRING]["parts"]["births"]}})
        state, _ = apply_results(state, self.sent[:2], [{"applied": {}}, {"applied": {}}])
        self.assertNotIn(RECURRING, state.extra)

    def test_a_429_changes_nothing(self):
        # The application notes the inputs before it sends them and takes the notes out again
        # when the whole push is refused: the state is as it was.
        self.assertEqual(unawaited(awaiting(self.state, self.sent), self.sent).to_dict(), self.state.to_dict())


def assert_loads_again(test: unittest.TestCase, state: SyncState) -> None:
    stored = state.to_dict()
    test.assertIsNotNone(SyncState.from_dict(stored), stored)
    test.assertEqual(SyncState.from_dict(stored).to_dict(), stored)


class AwaitingTest(unittest.TestCase):
    """Inputs noted before they are sent, so that a lost answer does not lose what they said."""

    def test_inputs_are_noted_once_and_come_out(self):
        inputs = [{"kind": "edit", "record": R1, "version": 1, "content": record(R1, "Один")},
                  {"kind": "edit", "record": R2, "version": 1, "content": record(R2, "Два"), "part": "births", "after": None},
                  {"kind": "add", "part": "births", "after": R2, "content": record(ADD_A, "Новий")},
                  {"kind": "remove", "record": R2, "version": 1},
                  {"kind": "status", "part": "births", "revision": 37, "status": "done"},
                  {"kind": "description", "version": 2, "header": {"title": "Т"}, "parts": []}]
        entries = [{"kind": "edit", "record": R1, "part": None, "content": record(R1, "Один")},
                   {"kind": "edit", "record": R2, "part": "births", "content": record(R2, "Два")},
                   {"kind": "add", "record": ADD_A, "part": "births", "content": record(ADD_A, "Новий")},
                   {"kind": "remove", "record": R2, "part": None, "content": None},
                   {"kind": "status", "record": None, "part": "births", "content": "done"},
                   {"kind": "description", "record": None, "part": None, "content": {"header": {"title": "Т"}, "parts": []}}]
        noted = awaiting(state_of(), inputs)
        self.assertEqual(noted.unconfirmed, entries)
        self.assertEqual(awaiting(noted, inputs).unconfirmed, entries)
        self.assertEqual(unawaited(noted, inputs[:2]).unconfirmed, entries[2:])
        assert_loads_again(self, noted)


# Pull and push against the fake, again and again.

OLENA, BOHDAN = "olena@example.org", "bohdan@example.org"


def random_text(rng) -> str:
    return "".join(rng.choice("абвгдеє") for _ in range(5))


def random_id(rng) -> str:
    return "".join(rng.choice(string.ascii_lowercase + string.digits) for _ in range(12))


def change_locally(book: dict, rng: random.Random) -> None:
    """One edit, add, remove, move within a part or to another, status change, title, a part's
    title, or a part added, dropped or moved, as a person might make it."""
    present = [(part, item) for part in book["parts"] for item in part["records"]]
    kinds = ["edit", "edit", "add", "add", "remove", "move", "across", "status", "status", "title", "new part",
             "drop part", "part order", "definition", "definition"]
    kind = rng.choice(kinds if present else ["add", "title", "new part", "part order"])
    if kind == "edit":
        part, item = rng.choice(present)
        item["fields"] = {part["fields"][0]["key"]: "mine " + random_text(rng)}
    elif kind == "add":
        part = rng.choice(book["parts"])
        part["records"].insert(rng.randrange(len(part["records"]) + 1),
                               {"id": random_id(rng), "scans": [], "fields": {part["fields"][0]["key"]: "added " + random_text(rng)}})
    elif kind == "remove":
        part, item = rng.choice(present)
        part["records"].remove(item)
    elif kind == "move":
        part, item = rng.choice(present)
        part["records"].remove(item)
        part["records"].insert(rng.randrange(len(part["records"]) + 1), item)
    elif kind == "across" and len(book["parts"]) > 1:
        part, item = rng.choice(present)
        target = rng.choice([p for p in book["parts"] if p is not part])
        part["records"].remove(item)
        item["fields"] = {target["fields"][0]["key"]: "moved " + random_text(rng)}  # its values fit its new part
        target["records"].insert(rng.randrange(len(target["records"]) + 1), item)
    elif kind == "status":
        part = rng.choice(book["parts"])
        part["status"] = "done" if part["status"] == "draft" else "draft"
    elif kind == "new part" and len(book["parts"]) < 4:
        book["parts"].insert(rng.randrange(len(book["parts"]) + 1),
                             {"id": "p" + random_id(rng)[:6], "title": "Частина " + random_text(rng), "status": "draft",
                              "fields": [{"key": "name", "label": {"uk": "Імʼя", "en": "Name"}}], "records": []})
    elif kind == "drop part" and len(book["parts"]) > 1:
        empty = [p for p in book["parts"] if not p["records"]]
        if empty:
            book["parts"].remove(rng.choice(empty))
    elif kind == "part order" and len(book["parts"]) > 1:
        book["parts"].insert(rng.randrange(len(book["parts"])), book["parts"].pop())
    elif kind == "definition":
        rng.choice(book["parts"])["title"] = "Частина " + random_text(rng)
    else:
        book["title"] = "Назва " + random_text(rng)


def side(book: dict) -> dict:
    return {item["id"]: (part["id"], item) for part in book["parts"] for item in part["records"]}


def undo_one(book: dict, state: SyncState, me: str, rng: random.Random) -> None:
    """Undo one change as the app does it: the record's base back (an add taken out), or the
    part's base status."""
    changes = [c for c in local_changes(book, state, me) if c.kind != "description"]
    if not changes:
        return
    change = rng.choice(changes)
    if change.kind == "status":
        part = next(p for p in book["parts"] if p["id"] == change.part)
        part["status"] = change.before
        return
    for part in book["parts"]:
        part["records"] = [r for r in part["records"] if r["id"] != change.record]
    base = state.records.get(change.record)
    kept = state.rejected.get(change.record)
    part_id, content = (base.part, base.content) if base is not None else \
        (kept.part, kept.content) if kept is not None and kept.content is not None else (None, None)
    target = next((p for p in book["parts"] if p["id"] == part_id), None)
    if target is not None:
        target["records"].append(copy.deepcopy(content))


def resolve_one(book: dict, state: SyncState, rng: random.Random) -> SyncState:
    """End one conflict as the app does: the repository's side, or this copy's (under a new id
    when the repository removed the record)."""
    if not state.conflicts:
        return state
    state = copy.deepcopy(state)
    record_id = rng.choice(sorted(state.conflicts))
    state.conflicts.discard(record_id)
    mine = side(book).get(record_id)
    if rng.random() < 0.5 or mine is None:
        for part in book["parts"]:
            part["records"] = [r for r in part["records"] if r["id"] != record_id]
        base = state.records.get(record_id)
        target = next((p for p in book["parts"] if base is not None and p["id"] == base.part), None)
        if target is not None:
            target["records"].append(copy.deepcopy(base.content))
    elif record_id in state.removed:
        mine[1]["id"] = random_id(rng)
    return state


class PullAndPushTest(unittest.TestCase):
    """Random local edits (moves across parts, parts added, dropped and reordered, undos,
    conflicts resolved, rejected records sent again) over a book of the fake, others' changes
    (the description and statuses included), a moderator's decisions (rejects of statuses
    included), and pull∘push again and again (answers lost now and then, pushes throttled or
    refused whole, pulls signed out, a copy rebased from a file of format 1, another account
    signing in on the copy for a while, or at the end): no locally changed value is lost, no
    record is there twice, nothing applied or rejected is ever sent again, and with nothing
    more done the copy settles on the repository's book plus what cannot be sent."""

    SEEDS = 300

    def test_random_histories(self):
        totals = {"applied": 0, "suggested": 0, "conflicts": 0, "rejected": 0, "accepted": 0, "lost": 0,
                  "signed out": 0, "rebased": 0, "switched": 0, "throttled": 0, "refused whole": 0, "resolved": 0,
                  "undone": 0, "sent again": 0, "suggestion sent again": 0, "a while as another": 0,
                  "edited before the first pull": 0}
        with FakeRepository() as fake:
            address = fake.start()
            self.repo = HttpRepository(address, timeout=10)
            self.fake = fake
            self.tokens = {}
            for email, name in ((OLENA, "Olena"), (BOHDAN, "Bohdan")):
                self.repo.request_code(email)
                session = self.repo.open_session(email, fake.code_for(email), name, True, rules=True)
                self.tokens[email] = (session["token"], session["account"]["id"])
            for seed in range(self.SEEDS):
                with self.subTest(seed=seed):
                    self.history(random.Random(seed), totals)
        self.assertTrue(all(totals.values()), totals)

    def pull(self, book, state, token, me, signed_in=True):
        given = self.repo.changes(state.book, 0 if state.rebase else state.revision, token if signed_in else None)
        pulled = apply_pull(book, state, given, me if signed_in else state.account, None, signed_in)
        self.assertEqual(validate_book(pulled.book), [])
        ids = [r["id"] for p in pulled.book["parts"] for r in p["records"]]
        self.assertEqual(len(ids), len(set(ids)))  # never a record twice
        assert_loads_again(self, pulled.state)
        return pulled

    def push(self, book, state, token, totals, rng=None):
        changes = local_changes(book, state, state.account)
        for sid in withdrawals(changes, state):
            self.fake_withdraw(token, sid)
            state = copy.deepcopy(state)
            state.suggestions = [s for s in state.suggestions if s.id != sid]
        round_ = push_round(changes, state, book)
        stop = False
        while round_.inputs and not stop:
            for batch in batches(round_.inputs):
                self.never_again(batch, state)
                noted = awaiting(state, batch)
                roll = rng.random() if rng is not None else 1
                if roll < 0.04:
                    self.fake.throttle(60)
                elif roll < 0.07:
                    self.fake.fail_next(409, {"error": {"code": "behind", "message": "Pull first."}})
                try:
                    answer = self.repo.push(token, state.book, batch)
                except RepositoryError as problem:
                    self.assertIn(problem.code, ("too_many_requests", "behind"))
                    totals["throttled" if problem.code == "too_many_requests" else "refused whole"] += 1
                    state = unawaited(noted, batch)  # nothing of it was stored
                    stop = True
                    break
                if rng is not None and rng.random() < 0.1:
                    totals["lost"] += 1
                    state, stop = noted, True  # the answer lost: the next pull says what arrived
                    self.taken(batch, answer["results"])
                    break
                state, applied = apply_results(state, batch, answer["results"])
                round_.took(batch, answer["results"])
                self.taken(batch, answer["results"])
                totals["applied"] += applied
                totals["suggested"] += sum("suggestion" in r for r in answer["results"])
            if not round_.waiting:
                break
            round_ = push_round(local_changes(book, state, state.account), state, book, round_)
        return state

    @staticmethod
    def key(given: dict) -> str:
        """What makes an input the same one: an add by its record, any other by all it says."""
        return json.dumps(["add", given["content"]["id"]] if given["kind"] == "add" else given, sort_keys=True,
                          ensure_ascii=False)

    def taken(self, batch, results):
        for given, result in zip(batch, results):
            if "applied" in result:
                self.applied.add(self.key(given))

    def never_again(self, batch, state):
        """Nothing the repository applied is sent again, and no own record a moderator rejected
        is sent back as it was rejected, nor a suggestion a moderator rejected sent again as it
        was, unless the person asked to send it again."""
        rows = self.fake.books[state.book].rows
        marked = state.extra.get(SEND_AGAIN, [])
        for given in batch:
            self.assertNotIn(self.key(given), self.applied, given)
            if given["kind"] != "add":
                same = [s for s in state.suggestions if not s.elsewhere and s.kind == given["kind"]
                        and s.status in ("waiting", "rejected", "outdated") and _about_input(s, given)
                        and (s.content is None or _sent_content(given) == s.content
                             or equal_records(_sent_content(given), s.content))]
                if same and same[-1].status == "rejected":
                    self.assertIn(same[-1].id, marked, given)
            row = rows.get(given.get("record"))
            if given["kind"] == "edit" and row is not None and row.review == "rejected" and row.content is not None \
                    and given["version"] == row.version and equal_records(given["content"], row.content) \
                    and "part" not in given:
                kept = state.rejected.get(given["record"])
                self.assertTrue(kept is not None and kept.send_again, given)

    def fake_withdraw(self, token, sid):
        try:
            self.repo.withdraw(token, sid)
        except Exception:  # decided meanwhile: nothing to take back
            pass

    def others(self, book_id, rng):
        """Bohdan's changes (edits, adds, removes, moves of his own records, the description, a
        status) and a moderator's decisions (accepts, rejects of records and of statuses)."""
        token, bohdan = self.tokens[BOHDAN]
        served = json.loads(self.repo.document(book_id)[0])
        given = self.repo.changes(book_id, 0, token)
        versions = {r["id"]: r["version"] for r in given["records"]}
        his = [r for r in given["records"] if not r["removed"] and r["review"] == "waiting"
               and (r.get("author") or {}).get("id") == bohdan]
        for _ in range(rng.randrange(3)):
            part = rng.choice(served["parts"])
            roll = rng.random()
            if part["records"] and roll < 0.3:
                item = copy.deepcopy(rng.choice(part["records"]))
                item["fields"] = {part["fields"][0]["key"]: "Bohdan " + random_text(rng)}
                self.repo.push(token, book_id, [{"kind": "edit", "record": item["id"], "version": versions[item["id"]],
                                                 "content": item}])
            elif part["records"] and roll < 0.42:
                item = rng.choice(part["records"])
                self.repo.push(token, book_id, [{"kind": "remove", "record": item["id"], "version": versions[item["id"]]}])
            elif his and roll < 0.54:
                row = rng.choice(his)
                target = next(p for p in served["parts"] if p["id"] == row["part"])
                after = rng.choice([None] + [r["id"] for r in target["records"] if r["id"] != row["id"]])
                self.repo.push(token, book_id, [{"kind": "edit", "record": row["id"], "version": row["version"],
                                                 "content": row["content"], "part": row["part"], "after": after}])
                his.remove(row)
            elif roll < 0.64:
                header = {k: copy.deepcopy(v) for k, v in given["header"].items()
                          if k not in ("spec", "id", "createdAt", "updatedAt", "parts")}
                header["title"] = "Богдан " + random_text(rng)
                parts = [{k: copy.deepcopy(v) for k, v in p.items() if k not in ("records", "status")} for p in served["parts"]]
                self.repo.push(token, book_id, [{"kind": "description", "version": given["description"]["version"],
                                                 "header": header, "parts": parts}])
            elif roll < 0.72:
                self.repo.push(token, book_id, [{"kind": "status", "part": part["id"], "revision": given["revision"],
                                                 "status": "done" if part["status"] == "draft" else "draft"}])
            else:
                after = rng.choice([None] + [r["id"] for r in part["records"]])
                content = {"id": random_id(rng), "scans": [], "fields": {part["fields"][0]["key"]: "B " + random_text(rng)}}
                self.repo.push(token, book_id, [{"kind": "add", "part": part["id"], "after": after, "content": content}])
        waiting = [r["id"] for r in self.repo.changes(book_id, 0, None)["records"] if r["review"] == "waiting" and not r["removed"]]
        rng.shuffle(waiting)
        if waiting:
            self.fake.accept(book_id, records=waiting[:rng.randrange(len(waiting) + 1)])
        waiting = [r["id"] for r in self.repo.changes(book_id, 0, None)["records"] if r["review"] == "waiting" and not r["removed"]]
        if waiting and rng.random() < 0.5:
            self.fake.reject_items(book_id, "Ні.", records=[rng.choice(waiting)])
        done = [p["id"] for p in self.repo.changes(book_id, 0, None)["parts"] if p["status"] == "done" and p["review"] == "waiting"]
        if done and rng.random() < 0.3:
            self.fake.reject_items(book_id, "Не готово.", statuses=[rng.choice(done)])
        for sid, s in list(self.fake.suggestions.items()):
            if s.status == "waiting" and s.book == book_id and rng.random() < 0.5:
                try:
                    self.fake.approve(sid) if rng.random() < 0.6 else self.fake.reject(sid, "Ні.")
                except ValueError:
                    pass

    def history(self, rng: random.Random, totals: dict):
        self.applied: set[str] = set()
        token, me = self.tokens[OLENA]
        document = three_parts()
        del document["parts"][2]
        book_id = self.repo.publish(token, json.dumps(document, ensure_ascii=False).encode())["id"]
        start = SyncState("https://repo.example.org", book_id, 0, {}, [])
        first = self.pull({"parts": []}, start, token, me)
        book, state = first.book, first.state
        self.assertEqual(local_changes(book, state, me), [])
        if rng.random() < 0.15:  # the copy was kept by an earlier version, in a file of format 1
            change_locally(book, rng)
            state = SyncState.from_dict(format_1(state))
            pulled = self.pull(book, state, token, me)
            self.assertEqual(local_changes(pulled.book, pulled.state, me) != [], local_changes(book, first.state, me) != [])
            book, state = pulled.book, pulled.state
            totals["rebased"] += 1
        a_while = rng.randrange(5) if rng.random() < 0.15 else None  # Bohdan signs in on the copy for a step
        for step in range(5):
            who = BOHDAN if step == a_while else OLENA
            token, me = self.tokens[who]
            if who == BOHDAN:
                totals["a while as another"] += 1
            if state.account != me and rng.random() < 0.5:  # edited before the first pull: as a save notes it
                state = noted_before_save(book, state, me) or state
                change_locally(book, rng)
                totals["edited before the first pull"] += 1
            if state.account != me:  # the app pulls first when another account signed in
                pulled = self.pull(book, state, token, me)
                book, state = pulled.book, pulled.state
            for _ in range(rng.randrange(1, 5)):
                roll = rng.random()
                if roll < 0.08 and state.conflicts:
                    state = resolve_one(book, state, rng)
                    totals["resolved"] += 1
                elif roll < 0.14:
                    undo_one(book, state, me, rng)
                    totals["undone"] += 1
                elif roll < 0.18 and any(k.author and k.author.get("id") == me and k.content is not None
                                         for k in state.rejected.values()):
                    record_id = rng.choice(sorted(i for i, k in state.rejected.items()
                                                  if k.author and k.author.get("id") == me and k.content is not None))
                    state = send_again(state, record_id, me)
                    totals["sent again"] += 1
                elif roll < 0.24 and any(c.held == "rejectedSuggestion" for c in local_changes(book, state, me)):
                    change = rng.choice([c for c in local_changes(book, state, me) if c.held == "rejectedSuggestion"])
                    target = {"description": True} if change.kind == "description" \
                        else {"part": change.part} if change.kind == "status" else {"record": change.record}
                    state = send_again_suggestion(state, book, me, **target)
                    totals["suggestion sent again"] += 1
                else:
                    change_locally(book, rng)
            mine = side(book)
            looks = described(book)
            before = local_changes(book, state, me)
            if rng.random() < 0.8:
                state = self.push(book, state, token, totals, rng)
                if rng.random() < 0.9:  # the pull after: or lost
                    follow = self.pull(book, state, token, me)
                    # Nothing changed there but by this push: a status set here is not taken back.
                    self.assertEqual(follow.status_reset, [])
                    self.assertEqual(described(follow.book)["statuses"], described(book)["statuses"])
                    state = follow.state
            self.others(book_id, rng)
            sent = {i: (b.part, b.content) for i, b in state.records.items()}  # what the repository had taken
            # and what it may have taken of a push whose answer, or the pull after it, was lost
            sent |= {n["record"]: (n["part"] or sent.get(n["record"], (None,))[0], n["content"]) for n in state.unconfirmed
                     if n["kind"] in ("add", "edit") and isinstance(n["content"], dict)}
            signed_in = rng.random() >= 0.15
            totals["signed out"] += not signed_in
            pulled = self.pull(book, state, token, me, signed_in)
            totals["conflicts"] += len(pulled.conflicts)
            totals["rejected"] += len(pulled.rejected)
            totals["accepted"] += pulled.accepted
            self.never_lost(before, mine, looks, sent, pulled, me)
            book, state = pulled.book, pulled.state
        if rng.random() < 0.15:  # another account signs in on the copy: it settles as that one
            totals["switched"] += 1
            self.settles(book, state, *self.tokens[BOHDAN])
        else:
            self.settles(book, state, *self.tokens[OLENA])

    def never_lost(self, before, mine: dict, looks: dict, sent: dict, pulled, me):
        """Every record changed here is still as the person left it, or the repository's base
        says the same, or it is a conflict (the local side kept), or a rejected record kept, or
        another's rejected record that was only moved here (it rightly leaves the copy); it
        follows another's later change only once the repository had taken it (`sent`, the base
        before the pull): then it is in the book's history, not lost. A status, the title and
        the parts (which there are, in which order) changed here are as the person left them,
        or what the base says."""
        now = side(pulled.book)
        state = pulled.state
        for change in before:
            if change.kind == "status":
                part = next((p for p in pulled.book["parts"] if p["id"] == change.part), None)
                base = next((p for p in state.parts if p["id"] == change.part), None)
                if part is not None:
                    self.assertIn(part["status"], {looks["statuses"].get(change.part), base and base["status"]}, change.part)
                continue
            if change.kind == "description":
                self.assertIn(pulled.book.get("title"), {looks["title"], state.header.get("title")})
                # A part dropped here comes back only to hold a record another added to it there.
                back = {p["id"] for p in pulled.book["parts"]
                        if p["id"] not in looks["parts"] and any(r["id"] not in mine for r in p["records"])}
                order = [p["id"] for p in pulled.book["parts"] if p["id"] not in back]
                self.assertIn(order, [looks["parts"], [p["id"] for p in state.parts if p["id"] not in back]],
                              (looks["parts"], order))
                continue
            if change.record is None:
                continue
            record_id = change.record
            if record_id in state.conflicts or record_id in state.rejected:
                entry = state.rejected.get(record_id)
                anothers = entry is not None and (entry.author or {}).get("id") != me and entry.content is None
                only_moved = record_id in sent and record_id in mine and equal_records(sent[record_id][1], mine[record_id][1])
                self.assertTrue(equal_records(now.get(record_id, (None, None))[1], mine.get(record_id, (None, None))[1])
                                or record_id not in mine or (anothers and only_moved and record_id not in now), record_id)
                continue
            base = state.records.get(record_id)
            base_side = (base.part, base.content) if base is not None else None
            local = now.get(record_id)
            wanted = mine.get(record_id)
            same_as_mine = (local is None and wanted is None) or (local is not None and wanted is not None
                                                                  and local[0] == wanted[0] and equal_records(local[1], wanted[1]))
            same_as_base = (local is None and base_side is None) or (local is not None and base_side is not None
                                                                     and local[0] == base_side[0]
                                                                     and equal_records(local[1], base_side[1]))
            self.assertTrue(same_as_mine or same_as_base, (change.kind, record_id))
            if not same_as_mine:
                taken = sent.get(record_id)
                self.assertTrue((wanted is None and taken is None) or (wanted is not None and taken is not None
                                                                         and taken[0] == wanted[0]
                                                                         and equal_records(taken[1], wanted[1])), record_id)

    def settles(self, book, state, token, me):
        """With nothing more done here or there, pushing and pulling settle: the base is the
        repository's book, and nothing more is sent."""
        totals = {"applied": 0, "suggested": 0, "lost": 0}
        for _ in range(4):
            pulled = self.pull(book, state, token, me)
            book, state = pulled.book, pulled.state
            state = self.push(book, state, token, totals)
        pulled = self.pull(book, state, token, me)
        book, state = pulled.book, pulled.state
        given = self.repo.changes(state.book, 0, token)
        served = {r["id"]: r for r in given["records"] if not r["removed"] and r["review"] != "rejected"}
        self.assertEqual({i: (b.part, b.version) for i, b in state.records.items()},
                         {i: (r["part"], r["version"]) for i, r in served.items()})
        changes = local_changes(book, state, me)
        # What the repository refuses for a reason of its own (a record whose values do not fit
        # the part it is in there) is sent at each push and refused again: it cannot be sent.
        refused = {(c.record or c.part or "description") for c in changes if refusal(c, state, book) is not None}
        left = [i for i in suggestion_inputs(changes, state, book)
                if (i.get("record") or (i["content"]["id"] if i["kind"] == "add" else i.get("part")) or "description")
                not in refused]
        self.assertEqual(left, [])


def _about_input(suggestion, given: dict) -> bool:
    """Whether a suggestion is about the item an input is about."""
    if given["kind"] == "description":
        return True
    if given["kind"] == "status":
        return suggestion.part == given["part"]
    return suggestion.record == given["record"]


def _sent_content(given: dict):
    """What an input says, as a suggestion keeps it."""
    if given["kind"] == "status":
        return given["status"]
    if given["kind"] == "description":
        return {"header": given["header"], "parts": given["parts"]}
    return given.get("content")


def described(book: dict) -> dict:
    return {"title": book.get("title"), "statuses": {p["id"]: p.get("status") for p in book["parts"]},
            "parts": [p["id"] for p in book["parts"]]}


def format_1(state: SyncState) -> dict:
    """`state` as a file of format 1 kept it: no review, no account; the uploader's."""
    data = state.to_dict()
    old = {key: data[key] for key in ("repository", "book", "revision", "header", "parts", "removed", "conflicts",
                                      "suggestions", "unconfirmed")}
    old["records"] = {i: {k: v for k, v in r.items() if k in ("part", "position", "version", "content")}
                      for i, r in data["records"].items()}
    return old | {"format": 1, "status": "unreviewed", "uploader": True}


if __name__ == "__main__":
    unittest.main()
