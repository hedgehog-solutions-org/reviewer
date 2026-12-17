"""The domain's rules on their own: no files, no server, no clock."""
import copy
import unittest
from dataclasses import fields, replace

from fixtures import R1, R2, R3, STATE, STATE_FORMAT_1, book_copy, three_parts
from reviewer.domain import document, progress
from reviewer.domain.errors import Invalid, Unusable
from reviewer.domain.preferences import MAX_RECENT, Preferences
from reviewer.domain.protocol import is_supported_protocol
from reviewer.domain.sync import BLAME_ACTIONS, FORMAT, REVIEWS, SUGGESTION_KINDS, ItemReview, Rejected, SyncState, acting_account, is_own

# The sync state's example of the plan, as a file: a rebasing state, a rejected record, an unknown key.
EXAMPLE = {
    "format": 2,
    "repository": "https://repo.example.org",
    "book": "b1",
    "account": "a1",
    "revision": 37,
    "header": {"title": "Книга"},
    "parts": [{"id": "births", "title": "Народження", "status": "done", "fields": []}],
    "description": {"version": 2, "review": "accepted", "last": {"at": "2026-11-28T10:00:00.000Z", "by": "Maria",
                                                                  "action": "accepted"}},
    "statuses": {"births": {"review": "waiting", "author": {"id": "a1", "name": "Olena"},
                            "last": {"at": "2026-11-27T12:00:00.000Z", "by": "Olena", "action": "created"}}},
    "records": {R1: {"part": "births", "position": 1024, "version": 2, "review": "waiting",
                     "author": {"id": "a1", "name": "Olena"},
                     "last": {"at": "2026-11-27T12:30:00.000Z", "by": "Olena", "action": "changed"},
                     "content": {"id": R1}}},
    "rejected": {R2: {"part": "births", "position": 1536, "version": 3, "note": "The year is 1947.",
                      "author": {"id": "a1", "name": "Olena"},
                      "last": {"at": "2026-11-28T10:05:00.000Z", "by": "Maria", "action": "rejected"},
                      "content": {"id": R2}}},
    "removed": ["zz"],
    "conflicts": [R1],
    "suggestions": [{"id": "s1", "kind": "edit", "record": R1, "part": None, "status": "waiting", "note": None}],
    "unconfirmed": [],
    "rebase": True,
    "x-later": {"kept": [1]},
}


class SyncTest(unittest.TestCase):
    def test_the_example_round_trips_unknown_keys_included(self):
        state = SyncState.from_dict(EXAMPLE)
        self.assertEqual((state.account, state.rebase, state.description_version), ("a1", True, 2))
        self.assertEqual(state.description, ItemReview("accepted", None, EXAMPLE["description"]["last"]))
        self.assertEqual(state.statuses["births"].author, {"id": "a1", "name": "Olena"})
        self.assertEqual(state.records[R1].review, ItemReview("waiting", {"id": "a1", "name": "Olena"},
                                                              EXAMPLE["records"][R1]["last"]))
        self.assertEqual(state.rejected[R2], Rejected("births", 1536, 3, "The year is 1947.", {"id": "a1", "name": "Olena"},
                                                      EXAMPLE["rejected"][R2]["last"], {"id": R2}))
        self.assertEqual(state.extra, {"x-later": {"kept": [1]}})
        self.assertEqual(state.to_dict(), EXAMPLE)
        self.assertEqual(list(state.to_dict())[0], "format")

    def test_round_trip(self):
        state = SyncState.from_dict(STATE)
        self.assertEqual((state.book, state.revision, state.records[R1].position, state.rebase), ("b1", 37, 1024, False))
        self.assertEqual(state.to_dict(), STATE)
        self.assertNotIn("rebase", state.to_dict())

    def test_the_book_s_status_and_uploader_are_not_the_state_s(self):
        state = SyncState.from_dict(STATE)
        self.assertFalse(any(f.name in ("status", "uploader") for f in fields(SyncState)))
        self.assertNotIn("status", state.to_dict())

    def test_unknown_keys_are_kept(self):
        state = SyncState.from_dict(STATE | {"x-later": {"a": 1}})
        self.assertEqual(state.extra, {"x-later": {"a": 1}})
        self.assertEqual(state.to_dict(), STATE | {"x-later": {"a": 1}})

    def test_what_is_left_out_is_accepted_unless_rebasing(self):
        data = copy.deepcopy(STATE)
        del data["statuses"]
        for record in data["records"].values():
            for key in ("review", "author", "last"):
                record.pop(key, None)
        state = SyncState.from_dict(data)
        self.assertEqual((state.statuses, state.status_review("births")), ({}, ItemReview("accepted", None, None)))
        self.assertEqual(state.records[R2].review, ItemReview("accepted", None, None))
        rebasing = SyncState.from_dict(data | {"rebase": True})
        self.assertEqual(rebasing.status_review("births"), ItemReview(None, None, None))
        self.assertIsNone(rebasing.records[R2].review.review)
        self.assertEqual(SyncState.from_dict(rebasing.to_dict()).to_dict(), rebasing.to_dict())

    def test_a_review_not_known_is_written_null_and_read_back(self):
        data = copy.deepcopy(STATE)
        data["records"][R1]["review"] = None
        data["statuses"]["births"]["review"] = None
        state = SyncState.from_dict(data)
        self.assertEqual((state.records[R1].review.review, state.status_review("births").review), (None, None))
        self.assertEqual(state.to_dict(), data | {"rebase": True})  # a review not known waits for a rebase
        made = SyncState("https://repo.example.org", "b1", 0, {}, [])
        self.assertEqual(SyncState.from_dict(made.to_dict()), replace(made, rebase=True))

    def test_a_review_this_version_does_not_know_is_kept(self):
        data = copy.deepcopy(STATE)
        data["records"][R1]["review"] = "frozen"
        self.assertEqual(SyncState.from_dict(data).to_dict(), data)

    def test_account_round_trips_and_may_be_null(self):
        self.assertEqual(SyncState.from_dict(STATE | {"account": "b7"}).to_dict()["account"], "b7")
        state = SyncState.from_dict(STATE | {"account": None})
        self.assertIsNone(state.account)
        self.assertIsNone(state.to_dict()["account"])
        without = {key: value for key, value in STATE.items() if key != "account"}
        self.assertIsNone(SyncState.from_dict(without).account)

    def test_removed_and_conflicts_are_sets_written_sorted(self):
        full = STATE | {"removed": ["zz", "cc"], "conflicts": [R2, "local-add"]}
        state = SyncState.from_dict(full)
        self.assertEqual((state.removed, state.conflicts), ({"zz", "cc"}, {R2, "local-add"}))
        self.assertEqual(state.to_dict(), full | {"removed": ["cc", "zz"], "conflicts": sorted([R2, "local-add"])})

    def test_a_suggestion_may_be_about_a_part(self):
        sent = {"id": "s2", "kind": "status", "record": None, "part": "births", "status": "withdrawn", "note": "no"}
        self.assertEqual(SyncState.from_dict(STATE | {"suggestions": [sent]}).to_dict()["suggestions"], [sent])

    def test_a_suggestion_keeps_what_was_sent_only_when_known(self):
        for content in ({"id": R1}, "done"):
            sent = STATE["suggestions"][0] | {"content": content}
            self.assertEqual(SyncState.from_dict(STATE | {"suggestions": [sent]}).to_dict()["suggestions"], [sent])
        self.assertNotIn("content", SyncState.from_dict(STATE).to_dict()["suggestions"][0])
        bad = STATE["suggestions"][0] | {"content": 5}
        self.assertIsNone(SyncState.from_dict(STATE | {"suggestions": [bad]}))

    def test_a_malformed_state_is_none(self):
        record = STATE["records"][R1]
        suggestion = STATE["suggestions"][0]
        rejected = EXAMPLE["rejected"][R2]

        def with_record(**changes):
            return STATE | {"records": {R1: record | changes}}

        def with_suggestion(**changes):
            return STATE | {"suggestions": [suggestion | changes]}

        def with_rejected(**changes):
            return STATE | {"rejected": {R2 + "x": rejected | {"content": {"id": R2 + "x"}} | changes}}

        def with_description(**changes):
            return STATE | {"description": STATE["description"] | changes}

        def with_status(**changes):
            return STATE | {"statuses": {"births": STATE["statuses"]["births"] | changes}}

        without_format = {key: value for key, value in STATE.items() if key != "format"}
        bad_states = [
            None, [], {}, without_format, STATE | {"format": 3}, STATE | {"format": True}, STATE | {"format": 2.0},
            STATE | {"repository": "ftp://x"}, STATE | {"book": ""},
            STATE | {"revision": True}, STATE | {"revision": -1}, STATE | {"header": []},
            STATE | {"parts": {}}, STATE | {"parts": [{"id": "x", "status": "draft"}]},
            STATE | {"parts": [{"id": "births", "status": "half", "fields": []}]},
            STATE | {"parts": [{"id": "births", "status": "draft", "fields": {}}]},
            with_record(part="elsewhere"), with_record(position=True),
            with_record(position="1"), with_record(version=0), with_record(version=True),
            with_record(content={"id": "other"}), with_record(content=[]),
            STATE | {"removed": [R1]}, STATE | {"removed": ["x", "x"]}, STATE | {"removed": [""]},
            STATE | {"conflicts": [""]}, STATE | {"conflicts": "x"},
            with_suggestion(kind=""), with_suggestion(status=""), with_suggestion(id=""),
            with_suggestion(record=None), with_suggestion(note=3), with_suggestion(record=5),
            with_record(part=[]), with_record(part={}), with_record(position=float("nan")),
            with_record(position=float("inf")), with_record(version=-1),
            with_record(content=None), with_record(content={"id": []}), with_record(part=None),
            STATE | {"removed": [[]]}, STATE | {"conflicts": [{}]}, STATE | {"suggestions": [[]]},
            STATE | {"parts": [[]]}, STATE | {"records": []}, STATE | {"records": {1: record}},
            STATE | {"parts": [{"id": [], "status": "draft", "fields": []}]},
            STATE | {"parts": [{"id": "a", "status": [], "fields": []}, {"id": "a", "status": "draft", "fields": []}]},
            STATE | {"repository": []}, STATE | {"book": []}, STATE | {"revision": []},
            STATE | {"removed": {}}, STATE | {"suggestions": {}}, STATE | {"format": []},
            with_suggestion(kind=[]), with_suggestion(status={}), with_suggestion(id=[]), with_suggestion(part=[]),
            with_suggestion(content=[]), with_suggestion(note=[]),
            # review and last lines
            with_record(review=5), with_record(review=""), with_record(review={"state": "waiting"}),
            with_record(last={"at": "2026-11-28T10:00:00.000Z", "action": "accepted"}), with_record(last="x"),
            with_record(last={"at": "t", "by": 5, "action": "accepted"}), with_record(last={"by": "M", "action": "x"}),
            with_record(author={"name": "Olena"}), with_record(author={"id": 5, "name": "Olena"}), with_record(author="a1"),
            with_record(author={"id": "a1", "name": 5}), with_record(note=5),
            with_description(review=[]), with_description(version=-1), with_description(version="2"),
            with_description(version=True), with_description(last={"at": "t", "action": "created"}),
            with_description(author={"name": "x"}), STATE | {"description": None}, STATE | {"description": []},
            {key: value for key, value in STATE.items() if key != "description"},
            with_status(review=1), with_status(last=[]), with_status(author={}), STATE | {"statuses": []},
            STATE | {"statuses": {"": {"review": "accepted"}}}, STATE | {"statuses": {"births": "accepted"}},
            # rejected records
            STATE | {"rejected": {R1: rejected | {"content": {"id": R1}}}}, STATE | {"rejected": []},
            with_rejected(part="elsewhere"), with_rejected(position="1"), with_rejected(version=0),
            with_rejected(note=5), with_rejected(author={"name": "Olena"}), with_rejected(last={"at": "t", "action": "x"}),
            with_rejected(content={"id": "other"}), with_rejected(content=[]), STATE | {"rejected": {"": rejected}},
            STATE | {"rejected": {R2: "x"}},
            # the copy's own account, and the mark of a rebase
            STATE | {"rebase": 1}, STATE | {"rebase": "true"}, STATE | {"rebase": None},
            STATE | {"account": 5}, STATE | {"account": ""}, STATE | {"account": {"id": "a1"}},
            # the shape of a state of no format
            {"repository": "https://repo.example.org", "book": "b1", "revision": 37,
             "records": {R1: {"version": 2, "content": {"id": R1}}},
             "suggestions": [{"id": "s1", "record": R1, "status": "waiting"}]},
        ]
        for bad in bad_states:
            self.assertIsNone(SyncState.from_dict(bad), bad)

    def test_a_rejected_record_s_content_may_be_unknown(self):
        state = SyncState.from_dict(EXAMPLE | {"rejected": {R2: EXAMPLE["rejected"][R2] | {"content": None}}})
        self.assertIsNone(state.rejected[R2].content)
        self.assertIsNone(state.to_dict()["rejected"][R2]["content"])

    def test_a_rejected_record_to_send_again_is_marked_and_only_by_true(self):
        marked = SyncState.from_dict(EXAMPLE | {"rejected": {R2: EXAMPLE["rejected"][R2] | {"sendAgain": True}}})
        self.assertTrue(marked.rejected[R2].send_again)
        self.assertEqual(marked.to_dict()["rejected"][R2]["sendAgain"], True)
        self.assertFalse(SyncState.from_dict(EXAMPLE).rejected[R2].send_again)
        self.assertNotIn("sendAgain", SyncState.from_dict(EXAMPLE).to_dict()["rejected"][R2])
        self.assertIsNone(SyncState.from_dict(EXAMPLE | {"rejected": {R2: EXAMPLE["rejected"][R2] | {"sendAgain": 1}}}))

    def test_a_position_is_any_finite_number(self):
        # The repository puts a record added at the start of a part before the first one,
        # so positions go below zero.
        for position in (-1024, -0.5, 0, 1536.25):
            data = STATE | {"records": {R1: STATE["records"][R1] | {"position": position}}}
            self.assertEqual(SyncState.from_dict(data).records[R1].position, position)

    def test_a_huge_version_is_fine_and_not_a_crash(self):
        huge = STATE["records"][R1] | {"version": 10**400, "position": 10**400}
        record = SyncState.from_dict(STATE | {"records": {R1: huge}}).records[R1]
        self.assertEqual((record.version, record.position), (10**400, 10**400))

    def test_unknown_keys_of_a_record_and_a_suggestion_are_kept(self):
        data = copy.deepcopy(STATE)
        data["records"][R1]["x-later"] = {"a": [1]}
        data["suggestions"][0]["x-later"] = "kept"
        state = SyncState.from_dict(data)
        self.assertEqual(state.records[R1].extra, {"x-later": {"a": [1]}})
        self.assertEqual(state.to_dict(), data)

    def test_to_dict_shares_nothing_with_the_state(self):
        state = SyncState.from_dict(EXAMPLE)
        out = state.to_dict()
        out["header"]["title"] = "changed"
        out["parts"][0]["title"] = "changed"
        out["records"][R1]["content"]["no"] = "changed"
        out["records"][R1]["author"]["name"] = "changed"
        out["rejected"][R2]["last"]["by"] = "changed"
        out["statuses"]["births"]["author"]["id"] = "changed"
        out["description"]["last"]["by"] = "changed"
        out["x-later"]["kept"].append(2)
        self.assertEqual(state.to_dict(), EXAMPLE)

    def test_from_dict_does_not_share_the_stored_value(self):
        data = copy.deepcopy(EXAMPLE)
        state = SyncState.from_dict(data)
        state.header["title"] = "changed"
        state.records[R1].review.author["name"] = "changed"
        state.rejected[R2].content["id"] = "changed"
        self.assertEqual(data, EXAMPLE)


class FormatOneTest(unittest.TestCase):
    """A file of format 1 is read and converted: nothing local is lost, and it is marked for a rebase."""

    def full(self) -> dict:
        data = copy.deepcopy(STATE_FORMAT_1)
        data["removed"] = ["gone00000001"]
        data["conflicts"] = [R2, "localadd0001"]
        data["suggestions"] = [STATE_FORMAT_1["suggestions"][0] | {"content": {"id": R1, "no": "7"}},
                               {"id": "s2", "kind": "add", "record": "elsewhere001", "part": "births",
                                "status": "waiting", "note": None, "elsewhere": True},
                               {"id": "s3", "kind": "status", "record": None, "part": "births", "status": "rejected",
                                "note": "Not yet."}]
        data["unconfirmed"] = [{"kind": "remove", "record": R2, "part": None, "content": None}]
        data["publishing"] = {"id": "b1", "sha256": "ab" * 32}
        data["afterReplace"] = {"revision": 37, "records": {}, "statuses": {}}
        data["records"][R1]["x-later"] = "kept"
        return data

    def test_every_local_key_is_kept_and_the_state_is_marked_for_a_rebase(self):
        data = self.full()
        state = SyncState.from_dict(data)
        self.assertTrue(state.rebase)
        self.assertEqual((state.account, state.description_version, state.rejected), (None, 0, {}))
        self.assertEqual(state.description, ItemReview(None, None, None))
        self.assertEqual(state.statuses, {"births": ItemReview(None, None, None)})
        self.assertTrue(all(r.review == ItemReview(None, None, None) for r in state.records.values()))
        written = state.to_dict()
        self.assertEqual(written["format"], 2)
        for key in ("repository", "book", "revision", "header", "parts", "suggestions", "unconfirmed",
                    "publishing", "afterReplace"):
            self.assertEqual(written[key], data[key], key)
        self.assertEqual((written["removed"], written["conflicts"]), (data["removed"], sorted(data["conflicts"])))
        self.assertEqual(written["records"], {i: r | {"review": None} for i, r in data["records"].items()})
        self.assertNotIn("status", written)
        self.assertNotIn("uploader", written)
        self.assertEqual((written["account"], written["rebase"], written["rejected"]), (None, True, {}))
        self.assertEqual((written["description"], written["statuses"]), ({"version": 0, "review": None},
                                                                          {"births": {"review": None}}))

    def test_a_converted_state_written_and_read_again_is_the_same(self):
        written = SyncState.from_dict(self.full()).to_dict()
        again = SyncState.from_dict(written)
        self.assertEqual(again.to_dict(), written)
        self.assertEqual(again, SyncState.from_dict(self.full()))

    def test_a_malformed_file_of_format_1_is_none(self):
        for bad in (STATE_FORMAT_1 | {"status": ""}, STATE_FORMAT_1 | {"uploader": 1}, STATE_FORMAT_1 | {"header": []},
                    STATE_FORMAT_1 | {"records": {R1: {"part": "births"}}}, STATE_FORMAT_1 | {"removed": [R1]},
                    STATE_FORMAT_1 | {"unconfirmed": ["x"]}, STATE_FORMAT_1 | {"status": []}):
            self.assertIsNone(SyncState.from_dict(bad), bad)

    def test_the_stored_value_is_not_changed(self):
        data = self.full()
        kept = copy.deepcopy(data)
        SyncState.from_dict(data).header["title"] = "changed"
        self.assertEqual(data, kept)


class StateRulesTest(unittest.TestCase):
    """What a state must be to be read, and what it says of itself when written."""

    def test_a_state_with_a_review_not_known_is_marked_for_a_rebase(self):
        state = SyncState.from_dict(STATE)
        state.records[R2].review = ItemReview(None, None, None)
        self.assertFalse(state.rebase)
        written = state.to_dict()
        self.assertIs(written["rebase"], True)
        self.assertTrue(SyncState.from_dict(written).rebase)
        data = copy.deepcopy(STATE)
        data["description"]["review"] = None
        self.assertTrue(SyncState.from_dict(data).rebase)
        built = SyncState("https://repo.example.org", "b1", 1, {}, copy.deepcopy(STATE["parts"]))
        self.assertIs(built.to_dict()["rebase"], True)  # its description's review is not known

    def test_lines_are_stale_while_any_item_has_a_last_line_and_no_written_one(self):
        line = {"at": "2026-11-27T12:00:00.000Z", "by": "Olena", "action": "created"}
        rejected = {R3: {"part": "births", "position": 3000, "version": 2, "note": "No.", "author": None,
                         "last": line | {"action": "rejected"}, "written": line, "content": None}}
        fresh = copy.deepcopy(STATE) | {"rejected": rejected}
        for item in [*fresh["records"].values(), *fresh["statuses"].values(), fresh["description"]]:
            item["written"] = copy.deepcopy(line)
        self.assertTrue(SyncState.from_dict(STATE).lines_stale())  # taken before the written line was kept
        self.assertFalse(SyncState.from_dict(fresh).lines_stale())
        stale = [("records", R1), ("records", R2), ("statuses", "births"), ("rejected", R3), ("description", None)]
        for key, item_id in stale:
            with self.subTest(item=(key, item_id)):
                data = copy.deepcopy(fresh)
                (data[key][item_id] if item_id else data[key]).pop("written")
                self.assertTrue(SyncState.from_dict(data).lines_stale())
        data = copy.deepcopy(fresh)
        data["rejected"][R3] |= {"last": None, "written": None}  # no line at all: nothing a pull would bring
        self.assertFalse(SyncState.from_dict(data).lines_stale())

    def test_with_a_review_not_known_a_part_without_a_status_entry_is_not_known(self):
        state = SyncState.from_dict(STATE)
        state.statuses = {}
        self.assertEqual(state.status_review("births").review, "accepted")
        state.records[R2].review = ItemReview(None, None, None)
        self.assertIsNone(state.status_review("births").review)

    def test_a_converted_file_keeps_that_this_copy_wrote_the_book(self):
        state = SyncState.from_dict(STATE_FORMAT_1 | {"uploader": True})
        self.assertTrue(state.wrote)
        written = state.to_dict()
        self.assertIs(written["wrote"], True)
        self.assertTrue(SyncState.from_dict(written).wrote)
        self.assertNotIn("uploader", written)
        self.assertFalse(SyncState.from_dict(STATE_FORMAT_1).wrote)
        self.assertNotIn("wrote", SyncState.from_dict(STATE_FORMAT_1).to_dict())
        self.assertNotIn("wrote", SyncState.from_dict(STATE).to_dict())
        self.assertIsNone(SyncState.from_dict(STATE | {"wrote": "yes"}))

    def test_known_keys_win_over_unknown_ones_of_the_same_name(self):
        state = SyncState.from_dict(STATE)
        state.extra = {"rebase": True, "account": "zz", "description": 5, "format": 9, "x-later": 1}
        written = state.to_dict()
        self.assertEqual((written["account"], written["description"], written["format"], written["x-later"]),
                         ("a1", STATE["description"], 2, 1))
        self.assertNotIn("rebase", written)
        converted = SyncState.from_dict(STATE_FORMAT_1 | {"account": "a9", "rebase": False, "statuses": 5, "wrote": 1})
        self.assertEqual((converted.account, converted.rebase, converted.wrote), (None, True, False))
        self.assertEqual(converted.extra, {})

    def test_reading_never_raises(self):
        deep = []
        for _ in range(100_000):
            deep = [deep]
        for bad in (STATE | {"header": {"title": deep}}, STATE | {"x-later": deep}, STATE_FORMAT_1 | {"x-later": deep}):
            self.assertIsNone(SyncState.from_dict(bad))

    def test_an_inconsistent_state_is_none(self):
        rejected = {R3: {"part": "births", "position": 3000, "version": 2, "note": "No.", "author": None, "last": None,
                         "content": None}}
        self.assertIsNotNone(SyncState.from_dict(STATE | {"rejected": rejected}))
        self.assertIsNone(SyncState.from_dict(STATE | {"rejected": rejected, "removed": [R3]}))
        twice = STATE["suggestions"] + [STATE["suggestions"][0] | {"record": R2}]
        self.assertIsNone(SyncState.from_dict(STATE | {"suggestions": twice}))

    def test_a_status_entry_of_a_part_the_state_lacks_is_dropped(self):
        statuses = STATE["statuses"] | {"gone": {"review": "accepted"}}
        state = SyncState.from_dict(STATE | {"statuses": statuses})
        self.assertEqual(list(state.statuses), ["births"])

    def test_a_description_suggestion_and_unconfirmed_description(self):
        self.assertIn("description", SUGGESTION_KINDS)
        sent = {"id": "s7", "kind": "description", "record": None, "part": None, "status": "waiting", "note": None}
        pending = [{"kind": "description", "record": None, "part": None, "content": None}]
        state = SyncState.from_dict(STATE | {"suggestions": [sent], "unconfirmed": pending})
        self.assertEqual((state.suggestions[0].kind, state.unconfirmed), ("description", pending))
        self.assertEqual(state.to_dict(), STATE | {"suggestions": [sent], "unconfirmed": pending})


class OwnershipTest(unittest.TestCase):
    OLENA = {"id": "a1", "name": "Olena"}

    def test_own_is_waiting_or_rejected_and_written_by_the_account(self):
        for review, account, own in ((ItemReview("waiting", self.OLENA, None), "a1", True),
                                     (ItemReview("rejected", self.OLENA, None, "No."), "a1", True),
                                     (ItemReview("waiting", self.OLENA, None), "b7", False),
                                     (ItemReview("waiting", self.OLENA, None), None, False),
                                     (ItemReview("accepted", None, None), "a1", False),
                                     (ItemReview("accepted", self.OLENA, None), "a1", False),
                                     (ItemReview("frozen", self.OLENA, None), "a1", False),
                                     (ItemReview(None, None, None), "a1", False),
                                     (ItemReview("waiting", None, None), None, False)):
            self.assertEqual(is_own(review, account), own, (review, account))

    def test_the_acting_account_is_the_signed_in_one_else_the_state_s(self):
        state = SyncState.from_dict(STATE)
        self.assertEqual(acting_account("b7", state), "b7")
        self.assertEqual(acting_account(None, state), "a1")
        state.account = None
        self.assertIsNone(acting_account(None, state))


class ConstantsTest(unittest.TestCase):
    def test_the_format_and_the_values(self):
        self.assertEqual(FORMAT, 2)
        self.assertEqual(REVIEWS, ("waiting", "accepted", "rejected"))
        self.assertEqual(BLAME_ACTIONS, ("created", "changed", "approved", "accepted", "rejected", "removed"))


class UnconfirmedTest(unittest.TestCase):
    """What was sent and never answered: kept beside the suggestions until a pull says."""

    def test_round_trip(self):
        sent = [{"kind": "edit", "record": R1, "part": None, "content": {"id": R1}},
                {"kind": "status", "record": None, "part": "births", "content": "done"},
                {"kind": "remove", "record": R2, "part": None, "content": None}]
        state = SyncState.from_dict(STATE | {"unconfirmed": sent})
        self.assertEqual(state.unconfirmed, sent)
        self.assertEqual(state.to_dict(), STATE | {"unconfirmed": sent})
        self.assertEqual(SyncState.from_dict(STATE).unconfirmed, [])
        without = {key: value for key, value in STATE.items() if key != "unconfirmed"}
        self.assertEqual(SyncState.from_dict(without).to_dict(), STATE)

    def test_a_malformed_entry_makes_no_state(self):
        for bad in ([{"kind": "other", "record": R1, "part": None, "content": None}],
                    [{"kind": "edit", "record": None, "part": None, "content": None}],
                    [{"kind": "edit", "record": 5, "part": None, "content": None}],
                    [{"kind": "edit", "record": R1, "part": None, "content": 5}], ["x"], {"a": 1}):
            self.assertIsNone(SyncState.from_dict(STATE | {"unconfirmed": bad}), bad)


class EditValueTest(unittest.TestCase):
    def test_a_changed_reading_moves_the_date(self):
        book = book_copy()
        self.assertTrue(document.edit_value(book, R2, "fields.father", "  Стадник \n Іван ", "2027-01-02"))
        self.assertEqual(book["parts"][0]["records"][1]["fields"], {"child": "Стадник Виктор", "father": "Стадник Іван"})
        self.assertEqual((book["createdAt"], book["updatedAt"]), ("2026-11-20", "2027-01-02"))

    def test_the_same_text_changes_nothing(self):
        book = book_copy()
        self.assertFalse(document.edit_value(book, R2, "fields.child", "Стадник  Виктор", "2027-01-02"))
        self.assertEqual(book, book_copy())

    def test_an_empty_value_takes_the_key_away(self):
        book = book_copy()
        document.edit_value(book, R1, "date", "", "2027-01-02")
        self.assertNotIn("date", book["parts"][0]["records"][0])

    def test_refusals(self):
        for record, key, value in ((R1, "fields.child", ""), (R1, "fields.groom", "x"), (R1, "type", "x"),
                                   (R1, "no", 5), ("nope", "no", "1")):
            with self.assertRaises(Invalid, msg=(record, key, value)):
                document.edit_value(book_copy(), record, key, value, "2027-01-02")

    def test_part_status(self):
        book = three_parts()
        self.assertTrue(document.set_part_status(book, "deaths", "done"))
        self.assertFalse(document.set_part_status(book, "deaths", "done"))
        self.assertEqual(document.part_status(book["parts"][2]), "done")
        with self.assertRaises(Invalid):
            document.set_part_status(book, "deaths", "checked")

    def test_shape(self):
        document.check_shape(three_parts())
        for shapeless in ({"records": []}, {"spec": "1.0", "records": []}, {"parts": []}, []):
            with self.assertRaises(TypeError, msg=repr(shapeless)):
                document.check_shape(shapeless)
        book = three_parts()
        book["parts"][1]["records"][0]["id"] = R1
        with self.assertRaises(Unusable):
            document.check_shape(book)
        self.assertEqual(document.book_issues(three_parts()), 4)


class ProgressTest(unittest.TestCase):
    def test_ids_in_file_order_without_strangers(self):
        self.assertEqual(progress.read_marks([R3, "gone", R1, R1], three_parts()), [R1, R3])

    def test_numbers_are_not_marks(self):
        self.assertEqual(progress.read_marks([0, 2, R2, True], three_parts()), [R2])

    def test_nothing_stored_is_nothing_done(self):
        for raw in (None, {}, "x", []):
            self.assertEqual(progress.read_marks(raw, three_parts()), [], raw)

    def test_mark(self):
        book = three_parts()
        self.assertEqual(progress.mark(book, [R3], R1, True), [R1, R3])
        self.assertEqual(progress.mark(book, [R1, R3], R1, False), [R3])
        for record, done in (("nope", True), (R2, "yes")):
            with self.assertRaises(Invalid):
                progress.mark(book, [], record, done)


class ProtocolTest(unittest.TestCase):
    def test_1_1_and_later_minor_versions_are_supported(self):
        for protocol in ("1.1", "1.2", "1.10"):
            self.assertTrue(is_supported_protocol(protocol), protocol)

    def test_older_other_major_and_malformed_versions_are_unsupported(self):
        for protocol in ("1.0", "1.00", "2.0", "2.1", "1", "1.1.1", "1.x", " 1.1", "", None, 1.1):
            self.assertFalse(is_supported_protocol(protocol), repr(protocol))


class PreferencesTest(unittest.TestCase):
    def test_what_is_wrong_is_left_at_its_default(self):
        preferences = Preferences.from_dict({"theme": "pink", "language": "uk", "split": 2,
                                             "recent": ["/a", "", "/a", 3, "/b"],
                                             "positions": {"/a": {"book": "x", "record": "r"}, "/z": {"book": "y", "record": "r"}}})
        self.assertEqual((preferences.theme, preferences.language, preferences.split), ("system", "uk", 0.5))
        self.assertEqual(preferences.recent, ["/a", "/b"])
        self.assertEqual(preferences.positions, {"/a": {"book": "x", "record": "r"}})
        self.assertEqual(Preferences.from_dict([1]), Preferences())

    def test_a_folder_pushed_off_the_list_takes_its_position_with_it(self):
        preferences = Preferences()
        preferences.add_recent("/first")
        self.assertTrue(preferences.set_position("/first", "b", "r"))
        for n in range(MAX_RECENT):
            preferences.add_recent(f"/f{n}")
        self.assertNotIn("/first", preferences.recent)
        self.assertIsNone(preferences.position("/first"))
        self.assertFalse(preferences.set_position("/first", "b", "r"))

    def test_round_trip(self):
        preferences = Preferences()
        preferences.set_theme("dark")
        preferences.add_recent("/a")
        preferences.set_position("/a", "b", "r3")
        self.assertEqual(Preferences.from_dict(preferences.to_dict()), preferences)


if __name__ == "__main__":
    unittest.main()
