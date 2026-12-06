"""What changed locally: a document compared with the base its sync state keeps."""
import copy
import itertools
import unittest

from fixtures import OLENA_REF, R1, R2, R3, STATE, book_copy, three_parts
from reviewer.domain.changes import (
    CHANGE_KINDS,
    CHANGE_STATES,
    GOES,
    HELD_REASONS,
    Change,
    credited_indexes,
    description_body,
    earlier_changes,
    equal_records,
    local_changes,
)
from reviewer.domain.push import held, suggestion_inputs
from reviewer.domain.sync import EARLIER_ACCOUNTS, EARLIER_CHANGES, SEND_AGAIN, SyncState

NEW = "dddddddddd01"
LOCAL_ONLY = "Ця частина"


def state_of(**changes) -> SyncState:
    return SyncState.from_dict(copy.deepcopy(STATE) | changes)


def state_with_marriages() -> SyncState:
    """STATE with the marriages part of three_parts() and its record, as the repository holds them."""
    data = copy.deepcopy(STATE)
    marriages = three_parts()["parts"][1]
    record = marriages.pop("records")[0]
    data["parts"].append(marriages)
    data["records"][R3] = {"part": "marriages", "position": 1024, "version": 1, "content": record}
    return SyncState.from_dict(data)


def known_parts() -> dict:
    """three_parts() without the deaths part, which the state of state_with_marriages() lacks."""
    book = three_parts()
    del book["parts"][2]
    return book


SUGGESTION_IDS = itertools.count(9)


def suggestion(record=None, status="waiting", note=None, kind="edit", part=None, content=None) -> dict:
    data = {"id": f"s{next(SUGGESTION_IDS)}", "kind": kind, "record": record, "part": part, "status": status, "note": note}
    return data | {"content": content} if content is not None else data


class LocalChangesTest(unittest.TestCase):
    def setUp(self):
        self.book = book_copy()
        self.state = state_of()

    def changes(self):
        return local_changes(self.book, self.state, self.state.account)

    def test_the_constants(self):
        self.assertEqual(CHANGE_KINDS, ("edit", "add", "remove", "status", "moved", "description"))
        self.assertEqual(CHANGE_STATES, ("local", "waiting", "rejected", "outdated"))
        self.assertEqual(GOES, ("direct", "suggestion"))
        self.assertEqual(HELD_REASONS, ("otherAccount", "rejectedRecord", "cannotMove", "rejectedSuggestion"))

    def test_a_document_as_pulled_has_no_changes(self):
        self.assertEqual(self.changes(), [])

    def test_a_different_record_is_an_edit(self):
        self.book["parts"][0]["records"][1]["fields"]["child"] = "Стадник Віктор"
        before = copy.deepcopy(STATE["records"][R2]["content"])
        self.assertEqual(self.changes(), [Change("edit", R2, "births", before, self.book["parts"][0]["records"][1],
                                                 "local", None, "direct")])

    def test_a_key_that_is_absent_is_not_an_empty_one(self):
        self.book["parts"][0]["records"][1]["fields"]["notes"] = ""
        self.assertEqual([c.kind for c in self.changes()], ["edit"])

    def test_a_new_id_is_an_add(self):
        record = {"id": NEW, "scans": [], "fields": {"child": "Новий"}}
        self.book["parts"][0]["records"].append(record)
        self.assertEqual(self.changes(), [Change("add", NEW, "births", None, record, "local", None, "direct")])

    def test_a_missing_record_is_a_remove(self):
        gone = self.book["parts"][0]["records"].pop(1)
        self.assertEqual(self.changes(), [Change("remove", R2, "births", gone, None, "local", None, "direct")])

    def test_a_record_in_another_part_is_moved(self):
        book = known_parts()
        moved = book["parts"][0]["records"].pop(1)
        book["parts"][1]["records"].append(moved)
        self.book = book
        self.state = state_with_marriages()
        self.assertEqual(self.changes(), [Change("moved", R2, "marriages", moved, moved, "local", None, "direct")])

    def test_a_part_with_another_status_is_a_status_change(self):
        self.book["parts"][0]["status"] = "done"
        self.assertEqual(self.changes(), [Change("status", None, "births", "draft", "done", "local", None, "suggestion")])

    def test_the_header_and_the_definitions_of_the_parts_are_one_change(self):
        self.book["updatedAt"] = "2027-01-01"
        self.book["createdAt"] = "2027-01-01"
        self.book["id"] = "other"
        self.book["title"] = "Інша назва"
        del self.book["license"]
        self.book["parts"][0]["title"] = "Інша частина"
        self.book["parts"][0]["records"][1]["fields"]["child"] = "Стадник Віктор"
        found = self.changes()
        self.assertEqual([c.kind for c in found], ["description", "edit"])
        self.assertEqual(found[0], Change(
            "description", None, None,
            {"title": "Тестова книга", "license": "CC-BY-4.0", "parts": {"births": {"title": "Народження"}}},
            {"title": "Інша назва", "parts": {"births": {"title": "Інша частина"}}},
            "local", None))

    def test_own_x_keys_the_base_never_had_are_no_change(self):
        self.book["x-note"] = "моє"
        self.book["parts"][0]["x-p"] = "1-9"
        self.assertEqual(self.changes(), [])
        self.book["title"] = "Інша назва"
        [header] = self.changes()
        self.assertEqual((header.before, header.after), ({"title": "Тестова книга"}, {"title": "Інша назва"}))

    def test_an_x_key_the_base_has_is_compared(self):
        self.state.header["x-note"] = "їхнє"
        self.book["x-note"] = "моє"
        self.assertEqual([(c.before, c.after) for c in self.changes()], [({"x-note": "їхнє"}, {"x-note": "моє"})])
        del self.book["x-note"]
        self.assertEqual([(c.before, c.after) for c in self.changes()], [({"x-note": "їхнє"}, {})])

    def test_the_dates_and_the_id_are_never_a_change(self):
        self.book["updatedAt"] = "2027-01-01"
        self.book["createdAt"] = "2027-01-01"
        self.book["id"] = "other"
        self.assertEqual(self.changes(), [])

    def test_a_credited_author_left_out_is_no_change(self):
        # The repository keeps a credited author whatever a replacement says.
        credited = {"name": "Bohdan", "email": "Bohdan@example.org", "role": "editor"}
        self.state.header["authors"].append(credited)
        self.assertEqual(self.changes(), [])
        self.book["authors"] = [{"name": "Хтось", "email": "x@example.org"}]
        self.assertEqual([c.kind for c in self.changes()], ["description"])

    def test_parts_added_dropped_or_reordered_here_are_part_of_the_description(self):
        deaths = {"id": "deaths", "title": "Смерті", "status": "draft", "fields": [], "records": []}
        self.book["parts"].append(copy.deepcopy(deaths))
        [change] = self.changes()
        self.assertEqual((change.kind, change.before, change.after),
                         ("description", {"partOrder": ["births"]},
                          {"parts": {"deaths": {"id": "deaths", "title": "Смерті", "fields": []}},
                           "partOrder": ["births", "deaths"]}))
        self.book = three_parts()
        self.state = state_with_marriages()
        self.book["parts"][:2] = [self.book["parts"][1], self.book["parts"][0]]
        del self.book["parts"][2]
        found = [c for c in self.changes() if c.kind == "description"]
        self.assertEqual([(c.before, c.after) for c in found],
                         [({"partOrder": ["births", "marriages"]}, {"partOrder": ["marriages", "births"]})])
        self.book["parts"].pop(0)  # marriages dropped here
        found = [c for c in self.changes() if c.kind == "description"]
        self.assertEqual(found[0].before["parts"]["marriages"]["title"], "Шлюби")
        self.assertNotIn("marriages", found[0].after.get("parts", {}))

    def test_what_a_description_input_says(self):
        self.book["x-note"] = "моє"  # this copy's own: not sent
        self.book["title"] = "Інша назва"
        body = description_body(self.book, self.state)
        self.assertEqual(body["header"], {k: v for k, v in STATE["header"].items()
                                          if k not in ("spec", "id", "createdAt", "updatedAt")} | {"title": "Інша назва"})
        self.assertEqual(body["parts"], [{k: v for k, v in STATE["parts"][0].items() if k != "status"}])

    def test_a_waiting_description_suggestion_of_the_same_text_marks_the_change(self):
        self.book["title"] = "Інша назва"
        sent = description_body(self.book, self.state)
        self.state = state_of(suggestions=[suggestion(kind="description", content=sent)])
        self.assertEqual([(c.kind, c.state) for c in self.changes()], [("description", "waiting")])
        self.book["title"] = "Ще інша"
        self.assertEqual([(c.kind, c.state) for c in self.changes()], [("description", "local")])

    def test_key_order_does_not_matter(self):
        record = self.book["parts"][0]["records"][0]
        self.book["parts"][0]["records"][0] = dict(reversed(list(record.items())))
        self.assertEqual(self.changes(), [])

    def test_a_part_that_is_empty_or_in_another_order_is_fine(self):
        book = three_parts()
        book["parts"].reverse()
        self.book = book
        self.state = state_of()
        found = self.changes()
        # The parts the repository lacks, and their order, are a change of the description.
        self.assertEqual([(c.kind, c.record) for c in found], [("description", None), ("add", R3)])
        self.assertEqual(found[1].note, "this part is not in the repository")

    def test_the_arguments_are_not_changed(self):
        self.book["parts"][0]["records"][0]["fields"]["child"] = "x"
        self.book["parts"][0]["status"] = "done"
        book, state = copy.deepcopy(self.book), self.state.to_dict()
        found = self.changes()
        found[1].after["fields"]["child"] = "changed through the change"
        self.assertEqual(self.book, book)
        self.assertEqual(self.state.to_dict(), state)

    def test_a_waiting_suggestion_marks_its_change(self):
        self.book["parts"][0]["records"][0]["no"] = "9"
        self.assertEqual(self.changes()[0].state, "waiting")  # s1 of the fixture, for R1
        self.assertIsNone(self.changes()[0].note)

    def test_rejected_and_outdated_carry_their_note(self):
        self.book["parts"][0]["records"][0]["no"] = "9"
        self.book["parts"][0]["records"][1]["no"] = "9"
        self.state = state_of(suggestions=[suggestion(R1, "rejected", "not so"),
                                           suggestion(R2, "outdated", "someone was first")])
        self.assertEqual([(c.state, c.note) for c in self.changes()],
                         [("rejected", "not so"), ("outdated", "someone was first")])

    def test_approved_and_withdrawn_suggestions_leave_the_change_local(self):
        self.book["parts"][0]["records"][0]["no"] = "9"
        for status in ("approved", "withdrawn"):
            self.state = state_of(suggestions=[suggestion(R1, status, "x")])
            self.assertEqual((self.changes()[0].state, self.changes()[0].note), ("local", None))

    def test_a_waiting_suggestion_wins_over_an_older_refusal(self):
        self.book["parts"][0]["records"][0]["no"] = "9"
        self.state = state_of(suggestions=[suggestion(R1, "waiting"), suggestion(R1, "rejected", "n")])
        self.assertEqual(self.changes()[0].state, "waiting")

    def test_a_status_change_looks_for_a_suggestion_about_its_part(self):
        self.book["parts"][0]["status"] = "done"
        self.state = state_of(suggestions=[suggestion(None, "rejected", "not yet", "status", "births")])
        self.assertEqual((self.changes()[0].state, self.changes()[0].note), ("rejected", "not yet"))

    def test_an_edit_that_became_the_base_is_no_change(self):
        # the suggestion was approved: the pull put its text into the base
        self.book["parts"][0]["records"][0]["no"] = "9"
        content = copy.deepcopy(self.book["parts"][0]["records"][0])
        data = copy.deepcopy(STATE)
        data["records"][R1] |= {"version": 2, "content": content}
        data["suggestions"][0]["status"] = "approved"
        self.state = SyncState.from_dict(data)
        self.assertEqual(self.changes(), [])

    def test_a_removed_id_back_in_the_document_is_a_refused_add(self):
        data = copy.deepcopy(STATE)
        del data["records"][R2]
        data["removed"] = [R2]
        self.state = SyncState.from_dict(data)
        found = self.changes()
        self.assertEqual([(c.kind, c.record, c.state) for c in found], [("add", R2, "outdated")])
        self.assertEqual(found[0].note, "this id was removed from the book and cannot be used again")

    def test_records_of_a_part_the_repository_lacks_are_outdated_adds(self):
        book = three_parts()
        book["parts"][1]["status"] = "done"
        self.book = book
        found = self.changes()
        self.assertEqual([(c.kind, c.record, c.part, c.state, c.note) for c in found],
                         [("description", None, None, "local", None),
                          ("add", R3, "marriages", "outdated", "this part is not in the repository")])

    def test_order_is_by_part_then_by_place_in_the_document(self):
        self.state = state_with_marriages()
        book = known_parts()
        births, marriages = book["parts"][0], book["parts"][1]
        births["status"] = "done"
        marriages["status"] = "done"
        births["records"][1]["no"] = "9"
        births["records"][0]["no"] = "9"
        marriages["records"][0]["no"] = "6"
        self.book = book
        self.assertEqual([(c.kind, c.part, c.record) for c in self.changes()],
                         [("status", "births", None), ("edit", "births", R1), ("edit", "births", R2),
                          ("status", "marriages", None), ("edit", "marriages", R3)])

    def test_a_removed_record_comes_after_the_part_s_present_ones(self):
        self.book["parts"][0]["records"].pop(0)
        self.book["parts"][0]["records"][0]["no"] = "9"
        self.assertEqual([(c.kind, c.record) for c in self.changes()], [("edit", R2), ("remove", R1)])

    def edited_r1(self, **fields):
        record = self.book["parts"][0]["records"][0]
        record["fields"] = record["fields"] | fields
        return copy.deepcopy(record)

    def test_an_edit_pushed_and_edited_again_is_local(self):
        sent = self.edited_r1(child="Перший")
        self.state = state_of(suggestions=[suggestion(R1, content=sent)])
        self.assertEqual(self.changes()[0].state, "waiting")
        self.edited_r1(child="Другий")
        self.assertEqual((self.changes()[0].state, self.changes()[0].note), ("local", None))

    def test_an_edit_pushed_and_then_removed_is_a_local_remove(self):
        sent = self.edited_r1(child="Перший")
        self.state = state_of(suggestions=[suggestion(R1, content=sent)])
        self.book["parts"][0]["records"].pop(0)
        self.assertEqual([(c.kind, c.state) for c in self.changes()], [("remove", "local")])

    def test_the_same_kind_with_unknown_content_takes_the_suggestion_s_state(self):
        self.edited_r1(child="Перший")  # the fixture's s1 is a waiting edit of R1 with no content
        self.assertEqual(self.changes()[0].state, "waiting")

    def test_the_same_kind_with_the_same_content_takes_it(self):
        sent = self.edited_r1(child="Перший")
        self.state = state_of(suggestions=[suggestion(R1, content=dict(reversed(list(sent.items()))))])
        self.assertEqual(self.changes()[0].state, "waiting")

    def test_the_suggestion_that_matches_wins_over_one_that_does_not(self):
        old = {"id": R1, "fields": {"child": "Старий"}}
        sent = self.edited_r1(child="Новий")
        self.state = state_of(suggestions=[suggestion(R1, content=sent), suggestion(R1, content=old)])
        self.assertEqual(self.changes()[0].state, "waiting")

    def test_a_status_suggestion_for_done_while_the_part_is_back_at_its_base_is_no_change(self):
        self.state = state_of(suggestions=[suggestion(None, kind="status", part="births", content="done")])
        self.assertEqual(self.changes(), [])

    def test_a_status_suggestion_speaks_only_for_its_status(self):
        self.book["parts"][0]["status"] = "done"
        self.state = state_of(suggestions=[suggestion(None, kind="status", part="births", content="done")])
        self.assertEqual(self.changes()[0].state, "waiting")
        self.state = state_of(suggestions=[suggestion(None, kind="status", part="births", content="other")])
        self.assertEqual(self.changes()[0].state, "local")

    def test_a_rejected_edit_with_the_same_content_is_rejected_and_edited_further_is_local(self):
        sent = self.edited_r1(child="Перший")
        self.state = state_of(suggestions=[suggestion(R1, "rejected", "no", content=sent)])
        self.assertEqual((self.changes()[0].state, self.changes()[0].note), ("rejected", "no"))
        self.edited_r1(child="Далі")
        self.assertEqual((self.changes()[0].state, self.changes()[0].note), ("local", None))

    def test_a_rejected_suggestion_is_held_until_it_is_changed_or_sent_again(self):
        sent = self.edited_r1(child="Перший")
        rejected = suggestion(R1, "rejected", "no", content=sent)
        self.state = state_of(suggestions=[rejected])
        [change] = self.changes()
        self.assertEqual((change.state, change.held), ("rejected", "rejectedSuggestion"))
        self.assertEqual(suggestion_inputs(self.changes(), self.state, self.book), [])
        self.assertEqual([(c.record, why) for c, why in held(self.changes(), self.state, self.book)],
                         [(R1, "rejectedSuggestion")])
        # Sent again on purpose: it goes, as the suggestion it is.
        self.state = state_of(suggestions=[rejected], **{SEND_AGAIN: [rejected["id"]]})
        self.assertEqual((self.changes()[0].state, self.changes()[0].held), ("rejected", None))
        self.assertEqual([i["record"] for i in suggestion_inputs(self.changes(), self.state, self.book)], [R1])
        # Changed further: a new change, sent as usual.
        self.state = state_of(suggestions=[rejected])
        self.edited_r1(child="Далі")
        self.assertEqual((self.changes()[0].state, self.changes()[0].held), ("local", None))

    def test_a_rejected_status_a_removal_and_description_are_held_too(self):
        self.book["parts"][0]["status"] = "done"
        self.book["parts"][0]["records"].pop(1)
        self.book["title"] = "Нова назва"
        body = description_body(self.book, state_of())
        self.state = state_of(suggestions=[suggestion(None, "rejected", "not yet", "status", "births", content="done"),
                                           suggestion(R2, "rejected", "keep it", "remove"),
                                           suggestion(None, "rejected", "no", "description", content=body)])
        self.assertEqual([(c.kind, c.state, c.held) for c in self.changes()],
                         [("description", "rejected", "rejectedSuggestion"), ("status", "rejected", "rejectedSuggestion"),
                          ("remove", "rejected", "rejectedSuggestion")])
        self.assertEqual(suggestion_inputs(self.changes(), self.state, self.book), [])

    def test_an_outdated_suggestion_still_goes_again(self):
        sent = self.edited_r1(child="Перший")
        self.state = state_of(suggestions=[suggestion(R1, "outdated", "someone was first", content=sent)])
        self.assertEqual((self.changes()[0].state, self.changes()[0].held), ("outdated", None))
        self.assertEqual(len(suggestion_inputs(self.changes(), self.state, self.book)), 1)

    def test_a_waiting_add_speaks_only_for_the_record_in_its_part(self):
        self.book = known_parts()
        self.state = state_with_marriages()
        added = {"id": NEW, "scans": [], "fields": {"groom": "Новий"}}
        self.book["parts"][1]["records"].append(copy.deepcopy(added))
        sent = suggestion(NEW, kind="add", part="births", content=added)
        self.state = SyncState.from_dict(self.state.to_dict() | {"suggestions": [sent]})
        self.assertEqual([(c.kind, c.state) for c in self.changes()], [("add", "local")])
        sent["part"] = "marriages"
        self.state = SyncState.from_dict(self.state.to_dict() | {"suggestions": [sent]})
        self.assertEqual([(c.kind, c.state) for c in self.changes()], [("add", "waiting")])

    def test_a_suggestion_of_another_kind_does_not_speak_for_the_change(self):
        self.edited_r1(child="Перший")
        self.state = state_of(suggestions=[suggestion(R1, kind="remove")])
        self.assertEqual(self.changes()[0].state, "local")


OTHER = "b7"
REJECTED_NOTE = "The year is 1947."
LAST = {"at": "2026-11-28T10:05:00.000Z", "by": "Maria", "action": "rejected"}


def rejected_r2(author=OLENA_REF, content=True) -> SyncState:
    """STATE with R2 rejected (version 2), its content kept when `content`."""
    data = copy.deepcopy(STATE)
    base = data["records"].pop(R2)
    data["rejected"] = {R2: {"part": "births", "position": 2048, "version": 2, "note": REJECTED_NOTE,
                             "author": copy.deepcopy(author), "last": LAST,
                             "content": base["content"] if content else None}}
    return SyncState.from_dict(data)


class HowItGoesTest(unittest.TestCase):
    """Whether each change goes in at once (`direct`) or as a suggestion, and which are held."""

    def setUp(self):
        self.book = book_copy()
        self.state = state_of()

    def changes(self, account="a1"):
        return local_changes(self.book, self.state, account)

    def goes(self, account="a1"):
        return [(c.kind, c.record or c.part, c.goes, c.held) for c in self.changes(account)]

    def births(self):
        return self.book["parts"][0]["records"]

    def test_a_record_goes_direct_only_when_it_is_the_account_s_waiting_one(self):
        self.births()[0]["no"] = "9"  # R1: accepted
        self.births()[1]["no"] = "9"  # R2: waiting by a1
        self.assertEqual(self.goes(), [("edit", R1, "suggestion", None), ("edit", R2, "direct", None)])
        # Another account acting on a1's copy: what a1 changed here is held for a1, its edit of the
        # accepted R1 too (no text under two names).
        self.assertEqual(self.goes(OTHER), [("edit", R1, "suggestion", "otherAccount"),
                                            ("edit", R2, "suggestion", "otherAccount")])
        self.state.account = None
        self.assertEqual(self.goes(OTHER), [("edit", R1, "suggestion", None), ("edit", R2, "suggestion", None)])
        self.assertEqual(self.goes(None), [("edit", R1, "suggestion", None), ("edit", R2, "suggestion", None)])

    def test_signed_out_the_state_s_account_decides(self):
        self.births()[1]["no"] = "9"
        self.assertEqual(self.state.account, "a1")
        self.assertEqual(self.goes(self.state.account), [("edit", R2, "direct", None)])

    def test_an_add_goes_direct_whoever_makes_it(self):
        self.births().append({"id": NEW, "scans": [], "fields": {"child": "Новий"}})
        self.assertEqual(self.goes("a1"), [("add", NEW, "direct", None)])
        # Made while a1 was the copy's account: held for a1 while another acts.
        self.assertEqual(self.goes(OTHER), [("add", NEW, "direct", "otherAccount")])
        self.state.account = None
        for account in (OTHER, None):
            self.assertEqual(self.goes(account), [("add", NEW, "direct", None)])

    def test_a_removal(self):
        self.births().clear()
        self.assertEqual(self.goes(), [("remove", R1, "suggestion", None), ("remove", R2, "direct", None)])

    def test_a_status_goes_direct_only_from_the_account_s_waiting_done_to_draft(self):
        data = copy.deepcopy(STATE)
        data["parts"][0]["status"] = "done"
        data["statuses"]["births"] = {"review": "waiting", "author": copy.deepcopy(OLENA_REF), "last": LAST}
        self.state = SyncState.from_dict(data)
        self.book["parts"][0]["status"] = "done"
        self.assertEqual(self.goes(), [])
        self.book["parts"][0]["status"] = "draft"
        self.assertEqual(self.goes(), [("status", "births", "direct", None)])
        self.assertEqual(self.goes(OTHER), [("status", "births", "suggestion", "otherAccount")])  # a1's, held for a1
        self.state = state_of()
        self.book["parts"][0]["status"] = "done"  # from an accepted draft
        self.assertEqual(self.goes(), [("status", "births", "suggestion", None)])

    def test_the_description_is_a_change_of_its_own(self):
        self.book["title"] = "Інша назва"
        [change] = self.changes()
        self.assertEqual((change.kind, change.record, change.part, change.before, change.after, change.goes),
                         ("description", None, None, {"title": "Тестова книга"}, {"title": "Інша назва"}, "suggestion"))
        self.book["title"] = STATE["header"]["title"]
        self.book["parts"][0]["title"] = "Інша частина"
        [change] = self.changes()
        self.assertEqual((change.kind, change.after), ("description", {"parts": {"births": {"title": "Інша частина"}}}))

    def test_the_description_goes_direct_while_it_is_the_account_s_waiting_one(self):
        data = copy.deepcopy(STATE)
        data["description"] = {"version": 1, "review": "waiting", "author": copy.deepcopy(OLENA_REF), "last": LAST}
        self.state = SyncState.from_dict(data)
        self.book["title"] = "Інша назва"
        self.assertEqual(self.goes(), [("description", None, "direct", None)])
        self.assertEqual(self.goes(OTHER), [("description", None, "suggestion", "otherAccount")])  # a1's, held for a1

    def test_an_own_rejected_record_unchanged_is_no_change_and_edited_is_an_edit_against_it(self):
        self.state = rejected_r2()
        self.assertEqual(self.changes(), [])
        self.births()[1]["fields"]["child"] = "Стадник Віктор"
        [change] = self.changes()
        self.assertEqual(change, Change("edit", R2, "births", STATE["records"][R2]["content"], self.births()[1], "local",
                                        None, "direct"))
        # An edit against the rejected version, applied: it waits again.
        self.assertEqual(suggestion_inputs([change], self.state, self.book),
                         [{"kind": "edit", "record": R2, "version": 2, "content": self.births()[1]}])
        self.assertEqual(held([change], self.state, self.book), [])

    def test_an_own_rejected_record_marked_to_send_again_is_an_edit_unchanged(self):
        data = rejected_r2().to_dict()
        data["rejected"][R2]["sendAgain"] = True
        self.state = SyncState.from_dict(data)
        [change] = self.changes()
        self.assertEqual((change.kind, change.record, change.before, change.after, change.goes),
                         ("edit", R2, STATE["records"][R2]["content"], self.births()[1], "direct"))
        self.assertEqual(self.goes(OTHER), [("edit", R2, "suggestion", "otherAccount")])

    def test_an_own_rejected_record_the_copy_never_had_is_an_edit_with_no_before(self):
        self.state = rejected_r2(content=False)
        [change] = self.changes()
        self.assertEqual((change.kind, change.before, change.goes, change.held), ("edit", None, "direct", None))

    def test_an_own_rejected_record_taken_out_is_a_removal(self):
        self.state = rejected_r2()
        gone = self.births().pop(1)
        self.assertEqual([(c.kind, c.record, c.before, c.goes) for c in self.changes()], [("remove", R2, gone, "direct")])

    def test_another_s_rejected_record_changed_here_is_held_and_never_sent(self):
        # Changed here before the pull that rejected it: Task 10 keeps it in the document, a conflict.
        self.state = rejected_r2({"id": OTHER, "name": "Bohdan"}, content=False)
        self.births()[1]["fields"]["child"] = "Стадник Віктор"
        changes = self.changes()
        self.assertEqual([(c.kind, c.record, c.goes, c.held) for c in changes], [("edit", R2, "suggestion", "rejectedRecord")])
        self.assertEqual(suggestion_inputs(changes, self.state, self.book), [])
        self.assertEqual([(c.record, why) for c, why in held(changes, self.state, self.book)], [(R2, "rejectedRecord")])
        self.births().pop(1)  # taken out, as a pull does: nothing to say
        self.assertEqual(self.changes(), [])

    def test_a_changed_rejected_record_of_an_earlier_account_is_held_other_account(self):
        self.state = rejected_r2()  # Olena's (a1); Bohdan signs in on her copy
        self.assertEqual(self.changes(OTHER), [])  # unchanged: the pull takes it out
        self.births()[1]["fields"]["child"] = "Стадник Віктор"
        changes = self.changes(OTHER)
        self.assertEqual([(c.kind, c.record, c.goes, c.held) for c in changes], [("edit", R2, "suggestion", "otherAccount")])
        self.assertEqual(suggestion_inputs(changes, self.state, self.book), [])
        self.assertEqual(self.goes("a1"), [("edit", R2, "direct", None)])  # Olena again: hers, sendable
        self.births().pop(1)
        self.assertEqual(self.goes(OTHER), [("remove", R2, "suggestion", "otherAccount")])

    def test_an_own_waiting_record_moved_within_its_part(self):
        self.births().reverse()  # R2 (Olena's, waiting) now before R1 (accepted)
        moved = copy.deepcopy(self.births()[0])
        self.assertEqual(self.changes(), [Change("moved", R2, "births", moved, moved, "local", None, "direct")])

    def test_records_another_may_not_move_stay_in_place_and_the_own_one_is_moved(self):
        data = copy.deepcopy(STATE)
        data["records"][R3] = {"part": "births", "position": 3072, "version": 1, "review": "accepted",
                               "content": {"id": R3, "scans": [], "fields": {"child": "Третій"}}}
        self.state = SyncState.from_dict(data)
        self.births().append(copy.deepcopy(data["records"][R3]["content"]))
        self.births()[:] = [self.births()[0], self.births()[2], self.births()[1]]  # R1, R3, R2
        self.assertEqual(self.goes(), [("moved", R2, "direct", None)])
        self.births()[:] = [self.births()[1], self.births()[0], self.births()[2]]  # R3, R1, R2: two accepted swapped
        # Nothing the account may move: one of them is said to be moved, held, so the person
        # knows the order stays here; the own R2, untouched, is not flagged.
        self.assertEqual(self.goes(), [("moved", R3, "suggestion", "cannotMove")])

    def test_an_own_waiting_record_moved_and_edited_is_both(self):
        self.births().reverse()
        self.births()[0]["no"] = "9"
        self.assertEqual(self.goes(), [("edit", R2, "direct", None), ("moved", R2, "direct", None)])

    def test_an_own_waiting_record_moved_to_another_part_and_another_s_moved_record(self):
        self.book = known_parts()
        self.state = state_with_marriages()
        mine = self.book["parts"][0]["records"].pop(1)
        self.book["parts"][1]["records"].append(mine)
        self.assertEqual(self.goes(), [("moved", R2, "direct", None)])
        theirs = self.book["parts"][0]["records"].pop(0)
        self.book["parts"][1]["records"].insert(0, theirs)
        changes = self.changes()
        self.assertEqual([(c.kind, c.record, c.goes, c.held) for c in changes],
                         [("moved", R1, "suggestion", "cannotMove"), ("moved", R2, "direct", None)])
        self.assertEqual([(c.record, why) for c, why in held(changes, self.state, self.book)], [(R1, "cannotMove")])
        self.assertEqual([(i["record"], i.get("part")) for i in suggestion_inputs(changes, self.state, self.book)],
                         [(R2, "marriages")])

    def test_an_earlier_account_s_waiting_items_changed_here_are_held_for_it(self):
        # Olena (a1) wrote these; Bohdan signs in on her copy: no text goes under his name.
        data = copy.deepcopy(STATE) | {"suggestions": []}
        data["parts"][0]["status"] = "done"
        data["statuses"]["births"] = {"review": "waiting", "author": copy.deepcopy(OLENA_REF), "last": LAST}
        data["description"] |= {"review": "waiting", "author": copy.deepcopy(OLENA_REF)}
        self.state = SyncState.from_dict(data)
        self.births()[0]["no"] = "9"  # R1: accepted, anyone's to suggest
        self.births()[1]["no"] = "9"  # R2: Olena's, waiting
        self.book["parts"][0]["status"] = "draft"
        self.book["title"] = "Інша назва"
        self.assertEqual(self.goes(OTHER), [("description", None, "suggestion", "otherAccount"),
                                            ("status", "births", "suggestion", "otherAccount"),
                                            ("edit", R1, "suggestion", "otherAccount"),
                                            ("edit", R2, "suggestion", "otherAccount")])
        self.assertEqual(suggestion_inputs(self.changes(OTHER), self.state, self.book), [])
        # Once Bohdan's pull made him the copy's account, Olena is an earlier one, and what that
        # pull found changed here is noted as hers: still held.
        made = earlier_changes(self.book, self.state, "a1")
        self.state.account = OTHER
        self.state.extra[EARLIER_ACCOUNTS] = ["a1"]
        self.assertEqual([c.held for c in self.changes(OTHER)], ["otherAccount", "otherAccount", None, "otherAccount"])
        self.state.extra[EARLIER_CHANGES] = made
        self.assertEqual([c.held for c in self.changes(OTHER)], ["otherAccount"] * 4)
        self.births()[0]["no"] = "10"  # changed again by Bohdan: his now
        self.assertEqual([c.held for c in self.changes(OTHER)], ["otherAccount", "otherAccount", None, "otherAccount"])
        self.births().pop(1)
        self.assertEqual(self.goes(OTHER)[-1], ("remove", R2, "suggestion", "otherAccount"))
        # Hers again, but what Bohdan changed since (R1 again, R2 taken out) is his.
        self.assertEqual([c.held for c in self.changes("a1")], [None, None, "otherAccount", "otherAccount"])

    def test_an_earlier_account_s_rejected_record_moved_within_its_part_is_held(self):
        self.state = rejected_r2()  # Olena's; Bohdan signed in on her copy
        self.births().reverse()
        self.assertEqual(self.goes(OTHER), [("edit", R2, "suggestion", "otherAccount")])


class EqualRecordsTest(unittest.TestCase):
    def test_key_order_is_ignored_at_every_depth(self):
        a = {"id": "x", "fields": {"a": "1", "b": "2"}}
        b = {"fields": {"b": "2", "a": "1"}, "id": "x"}
        self.assertTrue(equal_records(a, b))

    def test_a_list_keeps_its_order(self):
        self.assertFalse(equal_records({"scans": ["a", "b"]}, {"scans": ["b", "a"]}))

    def test_an_absent_key_is_not_an_empty_one(self):
        self.assertFalse(equal_records({"id": "x"}, {"id": "x", "no": ""}))
        self.assertFalse(equal_records({"id": "x", "no": ""}, {"id": "x"}))
        self.assertTrue(equal_records({"id": "x"}, {"id": "x"}))

    def test_true_is_not_one(self):
        self.assertFalse(equal_records({"year": 1}, {"year": True}))
        self.assertTrue(equal_records({"year": 1946}, {"year": 1946.0}))


if __name__ == "__main__":
    unittest.main()


class CreditedAuthorsTest(unittest.TestCase):
    """Which of a document's authors are the ones the repository credited: the base's editors,
    matched by e-mail in lower case. The push and the details form both ask this."""

    def test_the_indexes_of_the_credited_authors(self):
        base = [{"name": "Olena", "email": "olena@example.org"},
                {"name": "Maria", "email": "Maria@Example.org", "role": "editor"},
                {"name": "Gone", "email": "gone@example.org", "role": "editor"}]
        authors = [{"name": "Maria", "email": "maria@example.org"}, {"name": "Olena", "email": "olena@example.org"},
                   {"name": "Maria again", "email": "MARIA@example.org", "role": "editor"}, "not an author",
                   {"name": "No address"}]
        self.assertEqual(credited_indexes(authors, base), [0, 2])

    def test_nothing_is_credited_without_a_base_or_authors(self):
        self.assertEqual(credited_indexes([{"name": "A", "email": "a@example.org"}], None), [])
        self.assertEqual(credited_indexes(None, [{"name": "A", "email": "a@example.org", "role": "editor"}]), [])
