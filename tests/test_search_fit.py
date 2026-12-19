"""The protocol's rule of how close a word must be ("How close a word must be"): the edits a match
allows and whether a word that was asked for fits a word, as a repository decides it."""
import functools
import random
import unittest

from reviewer.domain.search_fit import MATCHES, allowed_edits, fits, fits_within, has_digit
from reviewer.domain.search_fold import fold


class Taken:
    """The rule written the plain way, for the cases that the fast one is checked against: the
    least edits between `asked` and every beginning of `word`, found by recursion."""

    @staticmethod
    def distance(asked: str, word: str) -> int:
        @functools.lru_cache(maxsize=None)
        def between(i: int, j: int) -> int:
            if i == 0:
                return j
            if j == 0:
                return i
            return min(between(i - 1, j) + 1, between(i, j - 1) + 1, between(i - 1, j - 1) + (asked[i - 1] != word[j - 1]))
        return min(between(len(asked), j) for j in range(len(word) + 1))

    @classmethod
    def fits(cls, asked: str, word: str, match: int) -> bool:
        if asked[:2] != word[:2] or len(asked) < 2 or len(word) < 2:
            return False
        n = len(asked)
        edits = 0 if match == 100 or any(c.isdigit() for c in asked) else {90: n // 4, 75: 2 * n // 5, 50: n // 2, 30: 2 * n // 3}[match]
        return cls.distance(asked, word) <= edits


class AllowedEditsTest(unittest.TestCase):
    def test_the_five_levels(self):
        self.assertEqual(MATCHES, (100, 90, 75, 50, 30))

    def test_the_table_of_the_protocol(self):
        letters = {4: "абвг", 5: "абвгд", 6: "абвгде", 8: "абвгдежз"}
        table = {100: (0, 0, 0, 0), 90: (1, 1, 1, 2), 75: (1, 2, 2, 3), 50: (2, 2, 3, 4), 30: (2, 3, 4, 5)}
        for match, expected in table.items():
            with self.subTest(match=match):
                self.assertEqual(tuple(allowed_edits(letters[n], match) for n in (4, 5, 6, 8)), expected)

    def test_the_division_rounds_down(self):
        self.assertEqual([allowed_edits("а" * n, 90) for n in (2, 3, 4, 7, 8)], [0, 0, 1, 1, 2])
        self.assertEqual([allowed_edits("а" * n, 75) for n in (2, 3, 4, 5, 7)], [0, 1, 1, 2, 2])
        self.assertEqual([allowed_edits("а" * n, 50) for n in (2, 3, 4, 5)], [1, 1, 2, 2])
        self.assertEqual([allowed_edits("а" * n, 30) for n in (2, 3, 4, 5, 6)], [1, 2, 2, 3, 4])

    def test_a_word_with_a_digit_allows_no_edits_at_any_match(self):
        for match in MATCHES:
            with self.subTest(match=match):
                self.assertEqual(allowed_edits("1946", match), 0)
                self.assertEqual(allowed_edits("а12345678", match), 0)

    def test_a_match_that_is_none_of_the_five(self):
        with self.assertRaises(KeyError):
            allowed_edits("слово", 60)

    def test_has_digit(self):
        self.assertTrue(has_digit("а1"))
        self.assertTrue(has_digit("1946"))
        self.assertFalse(has_digit("слово"))
        self.assertFalse(has_digit(""))


class FitsTest(unittest.TestCase):
    def test_the_examples_of_the_protocol(self):
        for word in ("бугай", "бугайченко"):
            self.assertTrue(fits("бугай", word, 100), word)
        for word in ("бугуй", "бугаев", "бугаенко"):
            self.assertTrue(fits("бугай", word, 90), word)
            self.assertFalse(fits("бугай", word, 100), word)
        for match in MATCHES:
            self.assertFalse(fits("бугай", "багай", match), match)

    def test_at_100_a_word_fits_exactly_the_words_it_begins(self):
        self.assertTrue(fits("ду", "дунай", 100))
        self.assertTrue(fits("дунай", "дунай", 100))
        self.assertFalse(fits("дунай", "дуна", 100))
        self.assertFalse(fits("унай", "дунай", 100))

    def test_the_first_two_letters_are_never_changed(self):
        for match in MATCHES:
            with self.subTest(match=match):
                self.assertFalse(fits("дунай", "данай", match))
                self.assertFalse(fits("дунай", "унай", match))
                self.assertFalse(fits("дунай", "нунай", match))

    def test_an_edit_is_a_letter_put_in_taken_out_or_changed(self):
        self.assertTrue(fits("петренко", "петреенко", 90))  # one put in
        self.assertTrue(fits("петренко", "петрнко", 90))  # one taken out
        self.assertTrue(fits("петренко", "петрунко", 90))  # one changed
        self.assertTrue(fits("петренко", "петрунки", 90))  # two changed: 8 // 4 = 2 allowed
        self.assertFalse(fits("петренко", "петруаки", 90))  # three changed
        self.assertTrue(fits("петренко", "петруаки", 75))  # 2 * 8 // 5 = 3 allowed

    def test_some_beginning_of_the_word_is_compared(self):
        self.assertTrue(fits("петренко", "петрунковський", 90))  # "петрунко" is one edit away
        self.assertFalse(fits("петренко", "петрунковський", 100))
        self.assertTrue(fits("коваль", "ковалів", 90))
        self.assertFalse(fits("коваленко", "ковалів", 90))  # the word is shorter and two edits away
        self.assertTrue(fits("коваленко", "ковалів", 50))

    def test_a_word_asked_for_that_is_longer_than_the_word(self):
        self.assertTrue(fits("бугайченко", "бугай", 30))  # five letters taken out; of 10: six allowed
        self.assertTrue(fits("бугайченко", "бугай", 50))  # five allowed
        self.assertFalse(fits("бугайченко", "бугай", 75))  # four allowed
        self.assertFalse(fits("бугайченко", "бугай", 90))

    def test_a_word_with_a_digit_is_found_as_typed(self):
        for match in MATCHES:
            with self.subTest(match=match):
                self.assertTrue(fits("1946", "1946", match))
                self.assertTrue(fits("194", "1946", match))
                self.assertFalse(fits("1946", "1947", match))
                self.assertFalse(fits("1946", "194", match))
                self.assertFalse(fits("а12", "а13", match))

    def test_the_fold_comes_first_so_what_it_merges_costs_no_edit(self):
        self.assertTrue(fits(fold("Іванъ"), fold("Иван"), 100))
        self.assertTrue(fits(fold("Крыжановскій"), fold("Крижановський"), 100))
        self.assertTrue(fits(fold("Хлиборо__б__"), fold("хлиборобський"), 100))

    def test_a_word_of_fewer_than_two_letters_fits_nothing(self):
        for match in MATCHES:
            self.assertFalse(fits("а", "а", match))
            self.assertFalse(fits("", "бугай", match))
            self.assertFalse(fits("бугай", "б", match))

    def test_a_match_that_is_none_of_the_five(self):
        with self.assertRaises(KeyError):
            fits("бугай", "бугуй", 60)

    def test_it_agrees_with_the_plain_way_of_working_it_out(self):
        chance = random.Random(2026)
        letters = "абвг"
        for _ in range(3000):
            asked = "".join(chance.choice(letters) for _ in range(chance.randint(2, 8)))
            word = asked[:2] + "".join(chance.choice(letters) for _ in range(chance.randint(0, 10)))
            if chance.random() < 0.5:
                word = "".join(chance.choice(letters) for _ in range(chance.randint(2, 10)))
            if chance.random() < 0.1:
                asked += "1"
                word += chance.choice("12")
            for match in MATCHES:
                self.assertEqual(fits(asked, word, match), Taken.fits(asked, word, match), (asked, word, match))

    def test_a_limit_worked_out_once_gives_the_same_answer(self):
        chance = random.Random(11)
        letters = "абв"
        for _ in range(2000):
            asked = "".join(chance.choice(letters) for _ in range(chance.randint(1, 8))) + chance.choice(("", "", "1"))
            word = asked[:2] + "".join(chance.choice(letters) for _ in range(chance.randint(0, 9)))
            for match in MATCHES:
                self.assertEqual(fits_within(asked, word, allowed_edits(asked, match)), fits(asked, word, match), (asked, word, match))
        self.assertFalse(fits_within("а", "а", 0))
        self.assertFalse(fits_within("дунай", "данай", 3))


if __name__ == "__main__":
    unittest.main()
