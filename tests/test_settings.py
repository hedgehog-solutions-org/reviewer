import json
import tempfile
import threading
import unittest
from pathlib import Path

from fixtures import make_settings
from reviewer.domain.preferences import LANGUAGES, MAX_MESSAGE_ID, MAX_RECENT, MAX_SEEN_MESSAGES


class SettingsTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.path = Path(tmp.name) / "Reviewer" / "settings.json"

    def test_defaults_when_file_missing(self):
        s = make_settings(self.path)
        self.assertEqual(s.theme, "system")
        self.assertEqual(s.recent, [])

    def test_round_trip(self):
        s = make_settings(self.path)
        s.set_theme("dark")
        s.add_recent("/tmp/Книги 1946/births")
        again = make_settings(self.path)
        self.assertEqual(again.theme, "dark")
        self.assertEqual(again.recent, ["/tmp/Книги 1946/births"])
        self.assertIn("Книги", self.path.read_text(encoding="utf-8"))

    def test_recent_order_and_dedupe(self):
        s = make_settings(self.path)
        for folder in ("/a", "/b", "/a"):
            s.add_recent(folder)
        self.assertEqual(s.recent, ["/a", "/b"])

    def test_recent_capped_at_10(self):
        s = make_settings(self.path)
        for n in range(12):
            s.add_recent(f"/f{n}")
        self.assertEqual(MAX_RECENT, 10)
        self.assertEqual(s.recent, [f"/f{n}" for n in range(11, 1, -1)])

    def test_remove_recent(self):
        s = make_settings(self.path)
        s.add_recent("/a")
        s.add_recent("/b")
        s.remove_recent("/a")
        s.remove_recent("/never-there")
        self.assertEqual(make_settings(self.path).recent, ["/b"])

    def test_broken_file_gives_defaults(self):
        self.path.parent.mkdir(parents=True)
        for text in ("{not json", "[1, 2]", "\xff\xfe"):
            self.path.write_text(text, encoding="latin-1")
            s = make_settings(self.path)
            self.assertEqual((s.theme, s.recent), ("system", []))
        self.path.write_text(json.dumps({"theme": "pink", "recent": [1, "x", "x", None]}))
        s = make_settings(self.path)
        self.assertEqual((s.theme, s.recent), ("system", ["x"]))
        self.path.write_text(json.dumps({"theme": "dark", "recent": "nope"}))
        s = make_settings(self.path)
        self.assertEqual((s.theme, s.recent), ("dark", []))

    def test_unwritable_location_is_ignored(self):
        blocker = self.path.parent.parent / "file"
        blocker.write_text("x")
        s = make_settings(blocker / "sub" / "settings.json")
        s.add_recent("/a")
        s.set_theme("light")
        self.assertEqual((s.theme, s.recent), ("light", ["/a"]))

    def test_language(self):
        s = make_settings(self.path)
        self.assertEqual(s.language, "")  # not chosen yet: the page follows the system
        self.assertEqual(LANGUAGES, ("en", "uk"))
        s.set_language("uk")
        s.set_theme("dark")
        again = make_settings(self.path)
        self.assertEqual((again.language, again.theme), ("uk", "dark"))
        with self.assertRaises(ValueError):
            again.set_language("de")
        self.path.write_text('{"language": "de"}')
        self.assertEqual(make_settings(self.path).language, "")

    def test_position_is_remembered_per_folder(self):
        s = make_settings(self.path)
        self.assertIsNone(s.position("/a"))
        s.add_recent("/a")
        s.add_recent("/Книги")
        s.set_position("/a", "1946 births", "aaaaaaaaaa12")
        s.set_position("/Книги", "інше/b2", "bbbbbbbbbb01")
        s.set_position("/a", "1947", "cccccccccc03")
        again = make_settings(self.path)
        self.assertEqual(again.position("/a"), {"book": "1947", "record": "cccccccccc03"})
        self.assertEqual(again.position("/Книги"), {"book": "інше/b2", "record": "bbbbbbbbbb01"})
        again.remove_recent("/a")  # forgotten with the folder
        self.assertIsNone(make_settings(self.path).position("/a"))
        again.set_position("/never-opened", "x", "x1")  # only folders in the list are kept
        self.assertIsNone(make_settings(self.path).position("/never-opened"))

    def test_broken_positions_are_ignored(self):
        self.path.parent.mkdir(parents=True)
        self.path.write_text(json.dumps({"recent": ["/a", "/b", "/c"], "positions": {
            "/a": {"book": "x", "record": -1}, "/b": "nope", "/c": {"book": "ok", "record": 2}, "/d": {"book": "y", "record": 1}}}))
        s = make_settings(self.path)
        self.assertEqual((s.position("/a"), s.position("/b"), s.position("/c"), s.position("/d")), (None, None, None, None))
        self.path.write_text(json.dumps({"recent": ["/a", "/b", "/c"], "positions": {
            "/a": {"book": "x", "record": ""}, "/b": {"book": "x", "record": 1.5}, "/c": {"book": "ok", "record": "r1"}}}))
        s = make_settings(self.path)
        self.assertEqual((s.position("/a"), s.position("/b")), (None, None))
        self.assertEqual(s.position("/c"), {"book": "ok", "record": "r1"})
        self.path.write_text(json.dumps({"positions": [1]}))
        self.assertIsNone(make_settings(self.path).position("/a"))

    def test_split(self):
        s = make_settings(self.path)
        self.assertEqual(s.split, 0.5)
        s.set_split(0.62)
        self.assertEqual(make_settings(self.path).split, 0.62)
        for bad in (0, 1, -0.2, 1.5, "0.5", True, None, float("nan")):
            with self.assertRaises(ValueError):
                s.set_split(bad)
        self.path.write_text('{"split": 7}')
        self.assertEqual(make_settings(self.path).split, 0.5)

    def test_unknown_theme_rejected(self):
        s = make_settings(self.path)
        with self.assertRaises(ValueError):
            s.set_theme("pink")
        self.assertEqual(s.theme, "system")


class RepositoriesPreferencesTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.path = Path(tmp.name) / "Reviewer" / "settings.json"

    def test_none_by_default(self):
        self.assertEqual(make_settings(self.path).repositories, [])

    def test_round_trip(self):
        s = make_settings(self.path)
        s.add_repository("https://a.example.org", "Архів А")
        s.add_repository("https://b.example.org", "B")
        s.remove_repository("https://b.example.org")
        self.assertEqual(make_settings(self.path).repositories,
                         [{"address": "https://a.example.org", "name": "Архів А"}])

    def test_a_duplicate_is_refused(self):
        s = make_settings(self.path)
        s.add_repository("https://a.example.org", "A")
        with self.assertRaises(ValueError):
            s.add_repository("https://a.example.org", "Other")

    def test_what_is_wrong_is_dropped_on_reading(self):
        self.path.parent.mkdir(parents=True)
        self.path.write_text(json.dumps({"repositories": [
            {"address": "https://a.example.org", "name": "A"}, {"address": "https://a.example.org", "name": "Again"},
            {"address": 5, "name": "x"}, {"address": "https://c.example.org"}, "x"]}))
        self.assertEqual(make_settings(self.path).repositories, [{"address": "https://a.example.org", "name": "A"}])
        self.path.write_text(json.dumps({"repositories": "no"}))
        self.assertEqual(make_settings(self.path).repositories, [])


    def test_two_threads_changing_settings_lose_nothing(self):
        s = make_settings(self.path)
        count = 40

        def add():
            for n in range(count):
                s.add_repository(f"https://r{n}.example.org", f"R{n}")

        def switch():
            for n in range(count):
                s.set_theme("dark" if n % 2 else "light")
            s.set_theme("dark")
        threads = [threading.Thread(target=add), threading.Thread(target=switch)]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join(timeout=30)
        self.assertFalse(any(thread.is_alive() for thread in threads), "a writer did not finish")
        again = make_settings(self.path)
        self.assertEqual(len(again.repositories), count)
        self.assertEqual(again.theme, "dark")
        self.assertEqual([p.name for p in self.path.parent.iterdir()], ["settings.json"])


class IdentityTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.path = Path(tmp.name) / "Reviewer" / "settings.json"

    def test_none_until_it_is_given(self):
        self.assertEqual(make_settings(self.path).identity, {"name": "", "email": ""})

    def test_kept_trimmed_and_either_may_be_empty(self):
        s = make_settings(self.path)
        s.update(identity={"name": "  Олена Приклад ", "email": " olena@example.org\n"})
        self.assertEqual(make_settings(self.path).identity, {"name": "Олена Приклад", "email": "olena@example.org"})
        s.update(identity={"name": "", "email": ""})
        self.assertEqual(make_settings(self.path).identity, {"name": "", "email": ""})

    def test_what_cannot_be_one_changes_nothing(self):
        s = make_settings(self.path)
        s.update(identity={"name": "Olena", "email": "olena@example.org"})
        for bad in ({"name": "x" * 81, "email": ""}, {"name": "a\u202eb", "email": ""}, {"name": 5, "email": ""},
                    {"name": "", "email": "x" * 255}, {"name": "", "email": "two words@example.org"},
                    {"name": "", "email": None}, {"name": "Olena"}, {"name": "", "email": "", "more": 1}, "Olena"):
            with self.assertRaises(ValueError):
                s.update(theme="dark", identity=bad)
        again = make_settings(self.path)
        self.assertEqual((again.theme, again.identity), ("system", {"name": "Olena", "email": "olena@example.org"}))

    def test_what_is_wrong_is_dropped_on_reading(self):
        self.path.parent.mkdir(parents=True)
        self.path.write_text(json.dumps({"name": 5, "email": "two words@example.org", "built_in_name": "a\x00b"}))
        s = make_settings(self.path)
        self.assertEqual((s.identity, s.built_in_name), ({"name": "", "email": ""}, ""))


class RepositoryNamesTest(unittest.TestCase):
    A = "https://a.example.org"

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.path = Path(tmp.name) / "Reviewer" / "settings.json"

    def test_an_added_repository_is_renamed(self):
        s = make_settings(self.path)
        s.add_repository(self.A, "A")
        s.rename_repository(self.A, "Archive")
        s.rename_repository("https://b.example.org", "Nowhere")
        self.assertEqual(make_settings(self.path).repositories, [{"address": self.A, "name": "Archive"}])

    def test_the_built_in_name_is_kept(self):
        s = make_settings(self.path)
        self.assertEqual(s.built_in_name, "")
        s.set_built_in_name("The Repository")
        self.assertEqual(make_settings(self.path).built_in_name, "The Repository")

    def test_a_name_that_cannot_be_one_is_refused(self):
        s = make_settings(self.path)
        s.add_repository(self.A, "A")
        for bad in ("", "x" * 101, "a\u200bb", 5):
            with self.assertRaises(ValueError):
                s.rename_repository(self.A, bad)
            with self.assertRaises(ValueError):
                s.set_built_in_name(bad)
        self.assertEqual((s.repositories, s.built_in_name), ([{"address": self.A, "name": "A"}], ""))


class SeenMessagesTest(unittest.TestCase):
    A, B = "https://a.example.org", "https://b.example.org"

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.path = Path(tmp.name) / "Reviewer" / "settings.json"

    def test_none_are_seen_by_default(self):
        self.assertEqual(make_settings(self.path).seen_messages(self.A), [])

    def test_what_is_seen_is_kept_per_repository_between_runs(self):
        s = make_settings(self.path)
        s.mark_messages_seen(self.A, ["m1", "m2"])
        s.mark_messages_seen(self.A, ["m2", "m3"])
        s.mark_messages_seen(self.B, ["m1"])
        again = make_settings(self.path)
        self.assertEqual(again.seen_messages(self.A), ["m1", "m2", "m3"])
        self.assertEqual(again.seen_messages(self.B), ["m1"])
        self.assertEqual(json.loads(self.path.read_text())["seen_messages"], {self.A: ["m1", "m2", "m3"], self.B: ["m1"]})

    def test_an_id_the_repository_no_longer_serves_is_forgotten(self):
        s = make_settings(self.path)
        s.mark_messages_seen(self.A, ["m1", "m2", "m3"])
        s.keep_messages_seen(self.A, ["m3", "m4"])
        self.assertEqual(make_settings(self.path).seen_messages(self.A), ["m3"])
        s.keep_messages_seen(self.A, [])
        self.assertEqual(make_settings(self.path).seen_messages(self.A), [])
        self.assertEqual(json.loads(self.path.read_text())["seen_messages"], {})

    def test_the_ids_kept_for_a_repository_are_bounded(self):
        s = make_settings(self.path)
        s.mark_messages_seen(self.A, [f"m{n}" for n in range(MAX_SEEN_MESSAGES + 20)])
        seen = make_settings(self.path).seen_messages(self.A)
        self.assertEqual((len(seen), seen[0], seen[-1]), (MAX_SEEN_MESSAGES, "m20", f"m{MAX_SEEN_MESSAGES + 19}"))

    def test_an_id_that_cannot_be_one_changes_nothing(self):
        s = make_settings(self.path)
        for bad in ("", "x" * (MAX_MESSAGE_ID + 1), 5):
            with self.assertRaises(ValueError):
                s.mark_messages_seen(self.A, ["m1", bad])
        self.assertEqual(s.seen_messages(self.A), [])

    def test_removing_a_repository_forgets_its_messages_seen(self):
        s = make_settings(self.path)
        s.add_repository(self.A, "A")
        s.mark_messages_seen(self.A, ["m1"])
        s.mark_messages_seen(self.B, ["m1"])
        s.remove_repository(self.A)
        again = make_settings(self.path)
        self.assertEqual((again.seen_messages(self.A), again.seen_messages(self.B)), ([], ["m1"]))

    def test_what_is_wrong_is_dropped_on_reading(self):
        self.path.parent.mkdir(parents=True)
        self.path.write_text(json.dumps({"seen_messages": {
            self.A: ["m1", "m1", 5, "", None, "m2"], self.B: "no", "": ["m1"], "https://c.example.org": []}}))
        s = make_settings(self.path)
        self.assertEqual((s.seen_messages(self.A), s.seen_messages(self.B)), (["m1", "m2"], []))
        self.path.write_text(json.dumps({"seen_messages": ["m1"]}))
        self.assertEqual(make_settings(self.path).seen_messages(self.A), [])


if __name__ == "__main__":
    unittest.main()
