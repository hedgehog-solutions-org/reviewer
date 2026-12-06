"""The protocol's fold for a record search, its seven steps in their order, as the repository
folds the values it indexes and the words asked: the page marks matches with the same rules."""
import unittest

from reviewer.domain.search_fold import MAX_WORDS, MIN_WORD, fold, words


def finds(query: str, value: str) -> bool:
    """Whether a search for `query` finds a value `value`: every word the start of one of its words."""
    asked = words(query)
    indexed = fold(value).split(" ")
    return bool(asked) and all(any(one.startswith(word) for one in indexed) for word in asked)


class FoldTest(unittest.TestCase):
    def test_the_protocols_examples(self):
        self.assertEqual(fold("Мар'ян"), "марян")
        self.assertEqual([fold(one) for one in ("Іванъ", "Иван", "Йван")], ["иван"] * 3)
        self.assertEqual(fold("Крыжановскій"), fold("Крижановський"))
        self.assertEqual(fold("Сергей"), fold("Сергій"))
        self.assertEqual(fold("Корнейчук"), fold("Корнійчук"))
        self.assertEqual((fold("ü"), fold("й"), fold("ї"), fold("ё")), ("u", "и", "и", "е"))
        for query, value in (("Марья", "Мария"), ("Микола", "Николай"), ("Федір", "Федор"), ("Олена", "Елена")):
            with self.subTest(query=query):
                self.assertFalse(finds(query, value))

    def test_doubt_marks_are_taken_away_and_unreadable_breaks_the_word(self):
        self.assertEqual(fold("Хлиборо__б__"), "хлибороб")
        self.assertEqual(fold("~~Сират~~ [unreadable]"), "сират")
        self.assertEqual(fold("Петр[unreadable]нко"), "петр нко")
        self.assertEqual(fold("Дунай__Петро"), "дунаи петро")  # a lone mark is ordinary text: a break

    def test_1_every_apostrophe_is_dropped_first(self):
        for one in ("Мар'ян", "Мар`ян", "Мар´ян", "Мар’ян", "Мар‘ян", "Марʼян", "Марʹян", "Марʻян"):
            with self.subTest(one=one):
                self.assertEqual(fold(one), "марян")

    def test_2_and_3_marks_dropped_and_lower_case(self):
        self.assertEqual(fold("Müller ПЁТР"), "muller петр")
        self.assertEqual(fold("Ї"), "и")

    def test_4_a_latin_look_alike_in_a_word_with_cyrillic_letters(self):
        self.assertEqual(fold("Марiя"), fold("Марія"))
        self.assertEqual(fold("Пeтpo Kовальчук"), "петро ковалчук")
        self.assertEqual(fold("aceopxykmthb Ж"), "aceopxykmthb ж")  # a word of Latin letters stays Latin
        self.assertEqual(fold("Жaceopxykmthbi"), "жасеорхукмтнви")
        self.assertEqual(fold("Petro Ivan"), "petro ivan")

    def test_5_the_letters_merged(self):
        self.assertEqual(fold("Ѳедоръ Сѣменъ Ѵпатій"), "федор семен ипатии")
        self.assertEqual(fold("Євдокія Эмилия Ґудзь Ўладзімір Пётр"), "евдокия емилия гудз уладзимир петр")
        self.assertEqual(fold("Strauß STRAẞE Søren Æmilius Wałęsa"), "strauss strasse soren aemilius walesa")
        self.assertEqual(fold("Đorđe Łukasz"), "dorde lukasz")

    def test_6_e_before_i_short(self):
        self.assertEqual(fold("Сергѣй"), fold("Сергій"))
        self.assertEqual(fold("Андрей Матвей"), fold("Андрій Матвій"))

    def test_7_every_other_character_breaks_words(self):
        self.assertEqual(fold("Дунай-Петренко"), "дунаи петренко")
        self.assertEqual(fold("  с. Домоткань,  1946р. (№ 5) "), "с домоткан 1946р no 5")
        self.assertEqual(fold("[unreadable]"), "")

    def test_forms_of_one_name(self):
        self.assertEqual([fold(one) for one in ("Марія", "Мария", "Марья")], ["мария", "мария", "маря"])
        self.assertTrue(finds("Марія", "Мария") and finds("Мария", "Марія"))
        self.assertFalse(finds("Марья", "Марія"))
        self.assertTrue(fold("Марія").startswith(fold("Мари")))
        self.assertTrue(finds("Мари", "Марія"))
        self.assertTrue(finds("Сергей", "Сергій") and finds("Сергій", "Сергей"))
        self.assertTrue(finds("Корнейчук", "Корнійчук"))
        self.assertFalse(finds("Микола", "Николай"))

    def test_the_words_of_a_query(self):
        self.assertEqual(words("  і  Дунай Вол "), ["дунаи", "вол"])
        self.assertEqual(words("а б в"), [])
        self.assertEqual(words('"*" () -'), [])
        self.assertEqual(words("Іа 12 ъа"), ["иа", "12"])
        self.assertEqual(words("аб`вг аб´вг"), ["абвг", "абвг"])  # an apostrophe joins: one word, not two
        self.assertEqual((MIN_WORD, MAX_WORDS), (2, 8))
