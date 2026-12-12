"""Reading the messages of the repositories to everyone who uses them, and remembering which were seen."""
import tempfile
import unittest
from pathlib import Path

from fake_repository import FakeRepository
from fixtures import make_settings
from reviewer.application.repository_messages import MAX_TEXT, MAX_TITLE, MOST_SERVED
from reviewer.composition import build_accounts, build_messages
from reviewer.domain.errors import Invalid
from reviewer.domain.preferences import BUILT_IN_NAME

OTHER_NAME = "Другий репозиторій"


class MessagesCase(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.settings_path = Path(tmp.name) / "Reviewer" / "settings.json"
        self.fake = FakeRepository()
        self.address = self.fake.start()
        self.addCleanup(self.fake.stop)
        self.settings = make_settings(self.settings_path)
        self.accounts = build_accounts(self.settings, self.settings_path, built_in_address=self.address)
        self.messages = build_messages(self.accounts, self.settings)

    def add_other(self):
        other = FakeRepository()
        other.name = OTHER_NAME
        self.addCleanup(other.stop)
        address = other.start()
        self.accounts.add(address)
        return other, address

    def read(self):
        return self.messages.read()["messages"]


class ReadTest(MessagesCase):
    def test_none_when_there_are_none(self):
        self.assertEqual(self.messages.read(), {"messages": []})

    def test_a_message_has_its_repository_and_the_protocol_s_keys_and_is_not_seen(self):
        sent = self.fake.send_message("Maintenance", "On Saturday.\nReading works.", important=True)
        [read] = self.read()
        self.assertEqual(read, {"repository": {"address": self.address, "name": BUILT_IN_NAME}, "id": sent,
                                "at": read["at"], "by": "Admin", "title": "Maintenance",
                                "text": "On Saturday.\nReading works.", "important": True, "seen": False})

    def test_a_message_not_marked_important_says_so(self):
        self.fake.send_message("News", "A new release.")
        self.assertIs(self.read()[0]["important"], False)

    def test_no_sign_in_is_needed(self):
        self.fake.send_message("News", "A new release.")
        self.assertEqual(len(self.read()), 1)
        self.assertNotIn("Authorization", self.fake.requests[-1]["headers"])

    def test_every_repository_is_read_and_the_newest_message_is_first_whichever_it_is_of(self):
        other, other_address = self.add_other()
        for fake, id, at in ((self.fake, "older", "2026-12-08T09:00:00.000Z"), (other, "newer", "2026-12-09T09:00:00.000Z"),
                             (self.fake, "newest", "2026-12-10T09:00:00.000Z")):
            fake.messages.append({"id": id, "at": at, "by": "Admin", "title": id, "text": "Text"})
        read = self.read()
        self.assertEqual([m["id"] for m in read], ["newest", "newer", "older"])
        self.assertEqual([m["repository"]["name"] for m in read], [BUILT_IN_NAME, OTHER_NAME, BUILT_IN_NAME])
        self.assertEqual(read[1]["repository"]["address"], other_address)
        self.assertEqual([(r["method"], r["path"]) for r in self.fake.requests], [("GET", "/v1/messages")])
        self.assertEqual([(r["method"], r["path"]) for r in other.requests], [("GET", "/v1"), ("GET", "/v1/messages")])

    def test_unknown_keys_are_dropped_and_only_text_is_kept(self):
        self.fake.messages.append({"id": "m1", "at": "2026-12-10T09:00:00.000Z", "by": "Admin", "title": "<b>Hi</b>",
                                   "text": "<script>x</script>\nLine", "html": "<b>x</b>", "important": "yes"})
        [read] = self.read()
        self.assertEqual(set(read), {"repository", "id", "at", "by", "title", "text", "important", "seen"})
        self.assertEqual((read["title"], read["text"], read["important"]), ("<b>Hi</b>", "<script>x</script>\nLine", False))

    def test_twenty_are_read_at_most(self):
        for n in range(MOST_SERVED + 3):
            self.fake.messages.append({"id": f"m{n}", "at": "2026-12-10T09:00:00.000Z", "by": "Admin", "title": "T", "text": "X"})
        self.assertEqual(len(self.read()), MOST_SERVED)

    def test_an_id_is_read_once(self):
        for title in ("First", "Again"):
            self.fake.messages.append({"id": "m1", "at": "2026-12-10T09:00:00.000Z", "by": "Admin", "title": title, "text": "X"})
        self.assertEqual([m["title"] for m in self.read()], ["Again"])


class PassedOverTest(MessagesCase):
    def test_a_repository_that_is_offline_or_fails_is_passed_over_without_a_word(self):
        other, _ = self.add_other()
        other.send_message("Other", "Text")
        self.fake.send_message("News", "Text")
        for fail in ("refuse_connections", "answer_html"):
            setattr(other, fail, True)
            self.assertEqual([m["title"] for m in self.read()], ["News"], fail)
            setattr(other, fail, False)
        self.assertEqual([m["title"] for m in self.read()], ["News", "Other"])

    def test_an_answer_that_is_not_the_protocol_s_is_passed_over(self):
        bad_messages = (
            {"id": "m1", "at": "2026-12-10T09:00:00.000Z", "by": "Admin", "title": "T"},
            {"id": "m1", "at": "2026-12-10T09:00:00.000Z", "by": "Admin", "title": "T", "text": 5},
            {"id": "m1", "at": "2026-12-10T09:00:00.000Z", "by": "Admin", "title": "", "text": "X"},
            {"id": "m1", "at": "2026-12-10T09:00:00.000Z", "by": "Admin", "title": "T" * (MAX_TITLE + 1), "text": "X"},
            {"id": "m1", "at": "2026-12-10T09:00:00.000Z", "by": "Admin", "title": "T", "text": "X" * (MAX_TEXT + 1)},
            {"id": "", "at": "2026-12-10T09:00:00.000Z", "by": "Admin", "title": "T", "text": "X"},
            "not a message",
        )
        for bad in bad_messages:
            self.fake.messages[:] = [bad]
            self.assertEqual(self.read(), [], bad)

    def test_a_list_that_is_not_a_list_is_passed_over(self):
        self.fake.messages = "none"
        self.assertEqual(self.read(), [])


class SeenTest(MessagesCase):
    def test_what_is_marked_is_read_as_seen_and_kept_for_the_next_run(self):
        first = self.fake.send_message("First", "Text")
        second = self.fake.send_message("Second", "Text")
        self.messages.mark_seen({self.address: [first]})
        self.assertEqual({m["id"]: m["seen"] for m in self.read()}, {first: True, second: False})
        again = build_messages(build_accounts(make_settings(self.settings_path), self.settings_path,
                                              built_in_address=self.address), make_settings(self.settings_path))
        self.assertEqual({m["id"]: m["seen"] for m in again.read()["messages"]}, {first: True, second: False})

    def test_what_is_seen_of_one_repository_is_not_seen_of_another(self):
        other, other_address = self.add_other()
        self.fake.messages.append({"id": "same", "at": "2026-12-10T09:00:00.000Z", "by": "Admin", "title": "T", "text": "X"})
        other.messages.append({"id": "same", "at": "2026-12-10T10:00:00.000Z", "by": "Admin", "title": "T", "text": "X"})
        self.messages.mark_seen({other_address: ["same"]})
        self.assertEqual([(m["repository"]["name"], m["seen"]) for m in self.read()],
                         [(OTHER_NAME, True), (BUILT_IN_NAME, False)])

    def test_an_id_the_repository_no_longer_serves_is_forgotten(self):
        first = self.fake.send_message("First", "Text")
        second = self.fake.send_message("Second", "Text")
        self.messages.mark_seen({self.address: [first, second]})
        self.fake.take_back_message(first)
        self.read()
        self.assertEqual(self.settings.seen_messages(self.address), [second])

    def test_nothing_is_forgotten_of_a_repository_that_cannot_be_read(self):
        first = self.fake.send_message("First", "Text")
        self.messages.mark_seen({self.address: [first]})
        self.fake.refuse_connections = True
        self.read()
        self.assertEqual(self.settings.seen_messages(self.address), [first])

    def test_a_failed_message_read_does_not_prune_seen_ids_but_an_empty_page_does(self):
        other, other_address = self.add_other()
        sent = self.fake.send_message("News", "Text")
        self.messages.mark_seen({other_address: ["m1"]})
        other.requests.clear()
        for status, body in ((404, {"error": {"code": "not_found", "message": "Not found."}}),
                             (500, None), (200, {"messages": "not a list"}), (200, {"messages": ["not a message"]})):
            with self.subTest(status=status, body=body):
                other.fail_next(status, body)
                self.assertEqual([m["id"] for m in self.read()], [sent])
                self.assertEqual(self.settings.seen_messages(other_address), ["m1"])
        self.assertEqual([m["id"] for m in self.read()], [sent])
        self.assertEqual(self.settings.seen_messages(other_address), [])
        self.assertEqual([r["path"] for r in other.requests], ["/v1/messages"] * 5)

    def test_the_repository_removed_takes_its_seen_ids_with_it(self):
        _, other_address = self.add_other()
        self.messages.mark_seen({other_address: ["m1"]})
        self.accounts.remove(other_address)
        self.assertEqual(self.settings.seen_messages(other_address), [])

    def test_a_repository_that_is_not_listed_is_refused_and_nothing_is_remembered(self):
        with self.assertRaises(Invalid):
            self.messages.mark_seen({self.address: ["m1"], "https://elsewhere.example.org": ["m1"]})
        self.assertEqual(self.settings.seen_messages(self.address), [])

    def test_an_id_that_cannot_be_one_is_refused_and_nothing_is_remembered(self):
        with self.assertRaises(Invalid):
            self.messages.mark_seen({self.address: ["m1", ""]})
        self.assertEqual(self.settings.seen_messages(self.address), [])

    def test_the_address_is_taken_as_the_list_has_it(self):
        self.messages.mark_seen({self.address + "/": ["m1"]})
        self.assertEqual(self.settings.seen_messages(self.address), ["m1"])


if __name__ == "__main__":
    unittest.main()
