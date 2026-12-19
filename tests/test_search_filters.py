"""What a search asks besides its text, checked once for repositories and this computer alike."""
import unittest

from reviewer.application.search_filters import BAD_MATCH, BAD_TEXT, BAD_TYPE, BAD_YEAR, TEXT_TOO_LONG, SearchFilters, search_filters
from reviewer.domain.errors import Invalid


class SearchFiltersTest(unittest.TestCase):
    def refused(self, **given) -> str:
        """The sentence `search_filters` refuses `given` with."""
        with self.assertRaises(Invalid) as caught:
            search_filters(**given)
        return str(caught.exception)

    def test_nothing_asked_is_the_default(self):
        self.assertEqual(search_filters(), SearchFilters())
        self.assertEqual(SearchFilters(), SearchFilters(100, (), None, None, "", "", ""))
        self.assertEqual(search_filters("", "", "", "  ", "", None, "  "), SearchFilters())

    def test_every_value_as_the_query_gives_it(self):
        found = search_filters("75", "death,birth", "1900", "1946", "  Домоткань ", " ДАДнО", " 193-2 ")
        self.assertEqual(found, SearchFilters(75, ("birth", "death"), 1900, 1946, "Домоткань", "ДАДнО", "193-2"))

    def test_every_value_as_a_number_or_a_list(self):
        found = search_filters(30, ["marriage", "other"], 1, 9999)
        self.assertEqual(found, SearchFilters(30, ("marriage", "other"), 1, 9999))

    def test_the_five_matches(self):
        for match in (100, 90, 75, 50, 30):
            self.assertEqual((search_filters(match).match, search_filters(f" {match} ").match), (match, match))

    def test_a_match_that_is_none_of_the_five(self):
        for bad in ("60", "0", "101", "ninety", "90.0", "9 0", 60, 90.0, True, [90], "-90"):
            with self.subTest(bad=bad):
                self.assertEqual(self.refused(match=bad), BAD_MATCH)

    def test_the_types_in_the_order_of_the_protocol_without_repeats(self):
        self.assertEqual(search_filters(types="other,death,birth,death").types, ("birth", "death", "other"))
        self.assertEqual(search_filters(types=" marriage , birth ").types, ("birth", "marriage"))
        self.assertEqual(search_filters(types=["death", "death"]).types, ("death",))
        self.assertEqual(search_filters(types=[]).types, ())

    def test_a_type_that_the_protocol_does_not_name(self):
        for bad in ("baptism", "birth,", ",birth", "birth,,death", "Birth", "birth death", ["birth", 5], 5, ["birth,death"]):
            with self.subTest(bad=bad):
                self.assertEqual(self.refused(types=bad), BAD_TYPE)

    def test_the_years_are_whole_numbers_from_1_to_9999(self):
        self.assertEqual((search_filters(year_from="0001").year_from, search_filters(year_to="9999").year_to), (1, 9999))
        self.assertEqual((search_filters(year_from="1900").year_to, search_filters(year_to="1900").year_from), (None, None))
        for bad in ("0", "10000", "-1", "19.5", "1e3", "abc", "١٩٤٦", "1 9", 0, 10000, -1, 1946.0, True, "1" * 10, ["1946"]):
            for key in ("year_from", "year_to"):
                with self.subTest(bad=bad, key=key):
                    self.assertEqual(self.refused(**{key: bad}), BAD_YEAR)

    def test_a_text_is_trimmed_and_must_be_text_that_can_be_sent(self):
        self.assertEqual(search_filters(place="  Дом ").place, "Дом")
        for key in ("place", "archive", "reference"):
            for bad in (5, ["а"], "ab\ud800"):
                with self.subTest(key=key, bad=bad):
                    self.assertEqual(self.refused(**{key: bad}), BAD_TEXT)

    def test_a_place_an_archive_or_a_reference_of_more_than_200_characters_is_refused(self):
        for key in ("place", "archive", "reference"):
            with self.subTest(key=key):
                self.assertEqual(len(getattr(search_filters(**{key: "а" * 200}), key)), 200)
                self.assertEqual(len(getattr(search_filters(**{key: " " + "а" * 200 + " "}), key)), 200)  # counted once trimmed
                self.assertEqual(self.refused(**{key: "а" * 201}), TEXT_TOO_LONG)
                self.assertEqual(self.refused(**{key: " " + "а" * 201}), TEXT_TOO_LONG)

    def test_the_archive_is_sent_as_the_archive_name_and_never_as_archive(self):
        found = SearchFilters(archive="ДАДнО").params()
        self.assertEqual(found, {"archiveName": "ДАДнО"})
        self.assertEqual(SearchFilters(archive="ДАДнО").params(records=False), {"archiveName": "ДАДнО"})

    def test_the_parameters_sent_leave_out_what_is_not_given(self):
        self.assertEqual(SearchFilters().params(), {})
        self.assertEqual(SearchFilters().params(records=False), {})
        found = SearchFilters(90, ("birth", "other"), 1900, 1946, "Дом", "ДАДнО", "193")
        self.assertEqual(found.params(), {"match": 90, "type": "birth,other", "yearFrom": 1900, "yearTo": 1946,
                                          "place": "Дом", "archiveName": "ДАДнО", "reference": "193"})
        self.assertEqual(found.params(records=False), {"match": 90, "yearFrom": 1900, "yearTo": 1946, "place": "Дом",
                                                       "archiveName": "ДАДнО", "reference": "193"})
        self.assertEqual(SearchFilters(year_to=1946).params(), {"yearTo": 1946})

    def test_the_value_cannot_be_changed(self):
        with self.assertRaises(AttributeError):
            SearchFilters().match = 90


if __name__ == "__main__":
    unittest.main()
