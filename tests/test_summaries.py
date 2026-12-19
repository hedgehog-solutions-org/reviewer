"""The archive reference of a book and the counts of places and archives a repository gives, as
the protocol says them ("The archive reference", `GET /v1/places`, `GET /v1/archives`)."""
import unittest

from reviewer.domain.summaries import archive_counts, archive_reference, place_counts


class ArchiveReferenceTest(unittest.TestCase):
    def test_the_three_numbers_joined(self):
        self.assertEqual(archive_reference({"name": "ДАДнО", "fonds": "193", "inventory": "2", "file": "187"}), "193-2-187")
        self.assertEqual(archive_reference({"name": "ДАДнО", "fonds": "Р-6508", "inventory": "14", "file": "164"}), "Р-6508-14-164")

    def test_those_it_has_in_the_order_of_fonds_inventory_file(self):
        self.assertEqual(archive_reference({"name": "A", "file": "164", "fonds": "Р-6508"}), "Р-6508-164")
        self.assertEqual(archive_reference({"name": "A", "inventory": "14", "file": "164"}), "14-164")
        self.assertEqual(archive_reference({"name": "A", "inventory": "14"}), "14")

    def test_a_reference_that_is_not_three_numbers_is_shown_as_it_is_written(self):
        self.assertEqual(archive_reference({"name": "A", "fonds": "88/689/0/-/19"}), "88/689/0/-/19")
        self.assertEqual(archive_reference({"name": "A", "file": "88/689/0/-/19"}), "88/689/0/-/19")

    def test_none_without_an_archive_or_with_only_a_name(self):
        self.assertIsNone(archive_reference(None))
        self.assertIsNone(archive_reference({"name": "ДАДнО"}))
        self.assertIsNone(archive_reference({"name": "ДАДнО", "fonds": "", "file": "  "}))
        self.assertIsNone(archive_reference("193-2-187"))
        self.assertIsNone(archive_reference({"name": "A", "fonds": 193}))


class CountsShapeTest(unittest.TestCase):
    def test_a_place_with_its_books_and_nothing_else(self):
        found = place_counts([{"place": "Домоткань", "books": 14, "x-extra": 1}, {"place": "Кам'янське", "books": 0}])
        self.assertEqual(found, [{"place": "Домоткань", "books": 14}, {"place": "Кам'янське", "books": 0}])

    def test_an_entry_that_is_not_a_place_is_left_out(self):
        entries = ["Домоткань", None, {}, {"place": "", "books": 1}, {"place": 5, "books": 1}, {"place": "А"},
                   {"place": "А", "books": "1"}, {"place": "А", "books": True}, {"place": "А", "books": -1},
                   {"place": "А", "books": 1.5}, {"name": "А", "books": 1}]
        self.assertEqual(place_counts(entries), [])

    def test_an_archive_with_its_books_and_nothing_else(self):
        found = archive_counts([{"name": "ДАКО", "books": 6, "fonds": "x"}, {"name": "ДАДнО", "books": 1}])
        self.assertEqual(found, [{"name": "ДАКО", "books": 6}, {"name": "ДАДнО", "books": 1}])

    def test_an_entry_that_is_not_an_archive_is_left_out(self):
        entries = [5, {"name": "", "books": 1}, {"name": None, "books": 1}, {"name": "А"}, {"name": "А", "books": None},
                   {"name": "А", "books": False}, {"place": "А", "books": 1}]
        self.assertEqual(archive_counts(entries), [])


if __name__ == "__main__":
    unittest.main()
