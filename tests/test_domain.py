"""The domain's rules on their own: no files, no server, no clock."""
import unittest

from fixtures import R1, R2, R3, book_copy, three_parts
from reviewer.domain import document, progress
from reviewer.domain.errors import Invalid, Unusable
from reviewer.domain.preferences import MAX_RECENT, Preferences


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
