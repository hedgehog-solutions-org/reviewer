import copy
import unittest

from fixtures import BOOK, book_copy, three_parts
from reviewer.domain.details import (
    CONTROL,
    HEADER_KEYS,
    LONG_TEXT_MAX,
    PART_KEYS,
    READ_ONLY_KEYS,
    TEXT_MAX,
    TOO_LONG,
    UNWRITABLE,
    details_of,
    with_details,
)
from reviewer.vendor.gds_validate import BOOK_ORDER, PART_ORDER


def header_of(book: dict) -> dict:
    return copy.deepcopy(details_of(book)["header"])


class DetailsOfTest(unittest.TestCase):
    def test_what_the_form_edits_of_the_fixture(self):
        self.assertEqual(details_of(BOOK), {
            "header": {
                "place": "Домоткань",
                "archive": {"name": "ДАДнО", "fonds": "Р-6508", "inventory": "14", "file": "164"},
                "title": "Тестова книга",
                "description": "Книга для перевірок.",
                "yearFrom": 1946,
                "yearTo": 1946,
                "authors": [{"name": "Olena Example", "email": "olena@example.org"}],
                "license": "CC-BY-4.0",
            },
            "parts": [{"id": "births", "title": "Народження", "fields": BOOK["parts"][0]["fields"]}],
            "readOnly": {"spec": "1.0", "id": "b1", "createdAt": "2026-11-20", "updatedAt": "2026-11-21"},
        })

    def test_a_part_s_own_place_and_years_are_shown(self):
        [_, marriages, _] = details_of(three_parts())["parts"]
        self.assertEqual(list(marriages), ["id", "title", "yearFrom", "yearTo", "fields"])
        self.assertEqual((marriages["yearFrom"], marriages["yearTo"]), (1946, 1946))

    def test_the_answer_shares_nothing_with_the_book(self):
        book = book_copy()
        found = details_of(book)
        found["header"]["archive"]["file"] = "999"
        found["parts"][0]["fields"].clear()
        self.assertEqual(book, BOOK)

    def test_the_key_lists(self):
        self.assertEqual(HEADER_KEYS, ("place", "archive", "title", "description", "yearFrom", "yearTo",
                                       "language", "authors", "license", "licenseUrl", "scanSource"))
        self.assertEqual(PART_KEYS, ("title", "place", "yearFrom", "yearTo"))
        self.assertEqual(READ_ONLY_KEYS, ("spec", "id", "createdAt", "updatedAt", "generator"))


class WithDetailsTest(unittest.TestCase):
    def setUp(self):
        self.book = three_parts()
        self.book["x-note"] = "the book's own"
        self.book["parts"][0]["x-note"] = "the part's own"
        self.before = copy.deepcopy(self.book)

    def test_title_and_the_archive_s_file_change(self):
        header = header_of(self.book) | {"title": "Нова назва"}
        header["archive"]["file"] = "165"
        new = with_details(self.book, header, {})
        self.assertEqual(new["title"], "Нова назва")
        self.assertEqual(new["archive"], {"name": "ДАДнО", "fonds": "Р-6508", "inventory": "14", "file": "165"})

    def test_a_header_key_left_out_is_removed(self):
        header = header_of(self.book)
        del header["archive"]
        self.assertNotIn("archive", with_details(self.book, header, {}))

    def test_a_key_given_comes_in_the_spec_s_order(self):
        header = header_of(self.book) | {"language": ["uk", "ru"], "licenseUrl": "https://example.org/l"}
        new = with_details(self.book, header, {})
        self.assertEqual([k for k in new if not k.startswith("x-")], [k for k in BOOK_ORDER if k in new])
        self.assertEqual(list(new)[-1], "x-note")
        self.assertEqual(new["language"], ["uk", "ru"])

    def test_a_part_s_years_are_set_and_its_keys_keep_the_spec_s_order(self):
        new = with_details(self.book, header_of(self.book), {"births": {"title": "Народження", "place": "Діївка",
                                                                         "yearFrom": 1946, "yearTo": 1946}})
        births = new["parts"][0]
        self.assertEqual(list(births), ["id", "title", "place", "yearFrom", "yearTo", "status", "fields", "records",
                                        "x-note"])
        self.assertEqual((births["place"], births["yearFrom"], births["yearTo"]), ("Діївка", 1946, 1946))
        self.assertEqual(births["fields"], self.before["parts"][0]["fields"])
        self.assertEqual(births["records"], self.before["parts"][0]["records"])
        self.assertEqual(births["x-note"], "the part's own")

    def test_a_part_key_left_out_is_removed_and_a_part_not_named_is_unchanged(self):
        new = with_details(self.book, header_of(self.book), {"marriages": {"title": "Вінчання"}})
        marriages = new["parts"][1]
        self.assertEqual(marriages["title"], "Вінчання")
        self.assertNotIn("yearFrom", marriages)
        self.assertNotIn("yearTo", marriages)
        self.assertEqual(marriages["x-pages"], "40-52")
        self.assertEqual(new["parts"][0], self.before["parts"][0])
        self.assertEqual(new["parts"][2], self.before["parts"][2])

    def test_what_the_document_keeps_its_own_of_stays(self):
        header = header_of(self.book) | {"title": "Нова назва", "yearFrom": 1940}
        new = with_details(self.book, header, {})
        for key in ("spec", "id", "createdAt", "updatedAt", "x-note"):
            self.assertEqual(new[key], self.before[key], key)
        self.assertEqual([p["records"] for p in new["parts"]], [p["records"] for p in self.before["parts"]])
        self.assertEqual([p["fields"] for p in new["parts"]], [p["fields"] for p in self.before["parts"]])

    def test_the_input_is_not_changed_and_the_result_shares_nothing(self):
        header = header_of(self.book) | {"title": "Нова назва"}
        parts = {"births": {"title": "Нові"}}
        given = copy.deepcopy((header, parts))
        new = with_details(self.book, header, parts)
        self.assertEqual(self.book, self.before)
        self.assertEqual((header, parts), given)
        new["archive"]["file"] = "x"
        new["parts"][0]["records"].clear()
        self.assertEqual(header["archive"]["file"], "164")
        self.assertEqual(self.book, self.before)

    def test_an_unknown_header_key_is_refused(self):
        for key in ("id", "createdAt", "parts", "x-note", "spec"):
            with self.assertRaises(ValueError, msg=key):
                with_details(self.book, header_of(self.book) | {key: "x"}, {})

    def test_a_part_the_book_lacks_is_refused(self):
        with self.assertRaises(ValueError):
            with_details(self.book, header_of(self.book), {"funerals": {"title": "Похорони"}})

    def test_an_unknown_part_key_is_refused(self):
        for key in ("id", "status", "fields", "records", "x-pages"):
            with self.assertRaises(ValueError, msg=key):
                with_details(self.book, header_of(self.book), {"births": {"title": "Народження", key: "x"}})

    def refused(self, header: dict, parts: dict | None = None) -> str:
        with self.assertRaises(ValueError) as refused:
            with_details(self.book, header, parts or {})
        return str(refused.exception)

    def test_a_character_that_cannot_be_written_is_refused(self):
        header = header_of(self.book)
        for given, parts in ((header | {"title": "Книга \ud800"}, {}),
                             (header | {"archive": header["archive"] | {"file": "\udfff"}}, {}),
                             (header | {"archive": {"name": "A", "\ud800": "x"}}, {}),
                             (header, {"births": {"title": "\ud800"}})):
            self.assertEqual(self.refused(given, parts), UNWRITABLE)

    def test_control_characters_are_refused_but_tab_and_newline_are_not(self):
        header = header_of(self.book)
        for text in ("a\x00b", "a\x1bb", "a\x1fb"):
            self.assertEqual(self.refused(header | {"description": text}), CONTROL, repr(text))
        self.assertEqual(self.refused(header, {"births": {"title": "a\x07"}}), CONTROL)
        self.assertEqual(self.refused(header | {"authors": [{"name": "A\x0b", "email": "a@example.org"}]}), CONTROL)
        new = with_details(self.book, header | {"description": "один\tдва\nтри"}, {})
        self.assertEqual(new["description"], "один\tдва\nтри")

    def test_carriage_returns_become_newlines_everywhere(self):
        header = header_of(self.book) | {"description": "один\r\nдва\rтри\n",
                                         "authors": [{"name": "A\r\nB", "email": "a@example.org"}]}
        new = with_details(self.book, header, {"births": {"title": "Народження\r"}})
        self.assertEqual(new["description"], "один\nдва\nтри\n")
        self.assertEqual(new["authors"][0]["name"], "A\nB")
        self.assertEqual(new["parts"][0]["title"], "Народження\n")
        self.assertEqual(header["description"], "один\r\nдва\rтри\n")  # the input is not changed
        self.assertEqual(self.refused(header | {"description": "a\r\x00"}), CONTROL)

    def test_a_value_too_long_is_refused(self):
        header = header_of(self.book)
        self.assertEqual(with_details(self.book, header | {"title": "к" * TEXT_MAX}, {})["title"], "к" * TEXT_MAX)
        self.assertEqual(self.refused(header | {"title": "к" * (TEXT_MAX + 1)}), TOO_LONG)
        self.assertEqual(self.refused(header, {"births": {"title": "к" * (TEXT_MAX + 1)}}), TOO_LONG)
        self.assertEqual(self.refused(header | {"archive": header["archive"] | {"name": "к" * (TEXT_MAX + 1)}}),
                         TOO_LONG)
        long = "к" * LONG_TEXT_MAX
        self.assertEqual(with_details(self.book, header | {"description": long}, {})["description"], long)
        self.assertEqual(self.refused(header | {"description": long + "к"}), TOO_LONG)

    def test_part_order_is_the_spec_s(self):
        self.assertEqual(PART_KEYS, tuple(k for k in PART_ORDER if k in PART_KEYS))


if __name__ == "__main__":
    unittest.main()
