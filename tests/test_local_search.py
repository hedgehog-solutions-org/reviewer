"""Searching the books on this computer: those beneath the recent folders that belong to no
repository."""
import json
import os
import random
import tempfile
import threading
import unittest
from pathlib import Path

from fixtures import B2, R1, R2, R3, STATE, FixedClock, dump, make_session, make_tree, publish, three_parts
from reviewer.application.search_filters import search_filters
from reviewer.composition import build_local_search
from reviewer.domain import local_books, search_fit, search_fold
from reviewer.domain.errors import Invalid

ARCHIVE_193 = {"name": "ДАКО", "fonds": "193", "inventory": "2", "file": "187"}


class LocalSearchCase(unittest.TestCase):
    """Two recent folders: `books` (the two books of the fixtures) and `more` (a book of three parts)."""

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.dir = Path(tmp.name).resolve()
        self.session = make_session(self.dir / "config" / "settings.json")
        self.books = self.dir / "books"
        self.books.mkdir()
        self.first = make_tree(self.books)
        self.more = self.dir / "more"
        self.more.mkdir()
        (self.more / "t.json").write_text(dump(three_parts()), encoding="utf-8")
        for folder in (self.more, self.books):
            self.session.settings.add_recent(str(folder))
        self.local = build_local_search(self.session, threading.Lock(), FixedClock())

    def names(self, text="", **filters):
        found = self.local.books(text, search_filters(**filters))
        return [(Path(book["folder"]).name, book["name"]) for book in found["books"]]

    def hits(self, text, **filters):
        return [(hit["name"], hit["record"]["id"]) for hit in self.local.records(text, search_filters(**filters))["hits"]]

    def rewrite(self, path: Path, change) -> None:
        """Change the transcript at `path`, and make sure its modification time moves."""
        book = json.loads(path.read_text(encoding="utf-8"))
        change(book)
        before = path.stat().st_mtime_ns
        path.write_text(dump(book), encoding="utf-8")
        os.utime(path, ns=(before + 1_000_000, before + 1_000_000))


class BooksTest(LocalSearchCase):
    def test_every_book_in_the_order_of_the_recent_folders(self):
        self.assertEqual(self.names(), [("books", "Книга 1946"), ("books", "інше/b2"), ("more", "more")])

    def test_a_book_as_it_is_listed(self):
        self.assertEqual(self.local.books("друга")["books"], [{
            "folder": str(self.books), "name": "інше/b2", "title": "Друга книга", "place": "Домоткань",
            "description": "Книга для перевірок.", "records": 1, "yearFrom": 1946, "yearTo": 1946,
            "archive": {"name": "ДАДнО", "fonds": "Р-6508", "inventory": "14", "file": "164"}}])

    def test_found_by_title_place_or_description_whatever_the_case(self):
        self.rewrite(self.more / "t.json", lambda book: book.update(place="Кам'янське", description="Сповідний розпис"))
        self.assertEqual(self.names("  КАМ'ЯН "), [("more", "more")])
        self.assertEqual(self.names("розпис"), [("more", "more")])
        self.assertEqual(self.names("тестова"), [("books", "Книга 1946"), ("more", "more")])
        self.assertEqual(self.names("nothing like it"), [])

    def test_every_term_must_be_found_whatever_the_case(self):
        self.assertEqual(self.names("ТЕСТОВА домоткань"), [("books", "Книга 1946"), ("more", "more")])
        self.assertEqual(self.names("друга  перевірок"), [("books", "інше/b2")])
        self.assertEqual(self.names("друга тестова"), [])
        self.assertEqual(self.names("   "), [("books", "Книга 1946"), ("books", "інше/b2"), ("more", "more")])

    def test_found_by_the_archive_name_and_the_archive_reference_as_text(self):
        self.rewrite(self.more / "t.json", lambda book: book.update(archive=ARCHIVE_193))
        self.rewrite(self.first / "t.json", lambda book: book.update(archive={"name": "Інший", "fonds": "88/689/0/-/19"}))
        for text, found in (("193-2-187", ["more"]), ("193-2", ["more"]), ("2-187", ["more"]), ("дако", ["more"]),
                            ("193-2-187 ДАКО", ["more"]), ("88/689", ["Книга 1946"]), ("88/689/0/-/19", ["Книга 1946"]),
                            ("0/-/19", ["Книга 1946"]), ("інший 88/689", ["Книга 1946"]), ("Р-6508", ["інше/b2"]),
                            ("р-6508-14-164", ["інше/b2"]), ("193 4", []), ("193-3", []), ("88/690", [])):
            self.assertEqual([name for _, name in self.names(text)], found, text)

    def test_a_term_with_no_digit_is_also_found_by_words_that_fit_at_the_match(self):
        self.rewrite(self.more / "t.json",
                     lambda book: book.update(title="Бугаєнко, записи", place="Кам'янське", description="Іванъ і Марія"))
        self.assertEqual(self.names("бугай"), [])
        self.assertEqual(self.names("бугай", match=100), [])
        self.assertEqual(self.names("бугай", match=90), [("more", "more")])
        self.assertEqual(self.names("Бугай запис", match=90), [("more", "more")])
        self.assertEqual(self.names("бугай запис"), [])
        self.assertEqual(self.names("бугай нічого", match=30), [])  # every term must be found
        self.assertEqual(self.names("иван марія"), [("more", "more")])  # the fold: «Иван» is «Іванъ»
        self.assertEqual(self.names("камянськ"), [("more", "more")])
        self.assertEqual(self.names("багай", match=30), [])  # the first two letters are never changed
        self.assertEqual(self.names("запис", match=100), [("more", "more")])  # a word it begins

    def test_a_term_with_a_digit_or_one_letter_is_found_as_text_only(self):
        self.rewrite(self.more / "t.json", lambda book: book.update(title="Книга 1947"))
        self.rewrite(self.first / "t.json", lambda book: book.update(title="Книга 1946"))
        self.assertEqual(self.names("1946", match=30), [("books", "Книга 1946")])
        self.assertEqual(self.names("1947", match=30), [("more", "more")])
        self.assertEqual(self.names("книг 1947", match=30), [("more", "more")])
        self.assertEqual(self.names("книг 1948", match=30), [])
        self.assertEqual(self.names("ґ", match=30), [])

    def test_narrowed_by_the_place_both_folded(self):
        self.rewrite(self.more / "t.json", lambda book: book.update(place="Кам'янське, повіт"))
        self.assertEqual(self.names(place="КАМЯНСЬКЕ"), [("more", "more")])
        self.assertEqual(self.names(place=" повіт "), [("more", "more")])
        self.assertEqual(self.names(place="домоткань"), [("books", "Книга 1946"), ("books", "інше/b2")])
        self.assertEqual(self.names(place="nowhere"), [])
        self.assertEqual(len(self.names(place="  ")), 3)

    def test_narrowed_by_the_years_that_reach_into_the_range(self):
        self.rewrite(self.more / "t.json", lambda book: book.update(yearFrom=1900, yearTo=1910))
        self.rewrite(self.first / "t.json", lambda book: (book.pop("yearFrom"), book.pop("yearTo")))
        for filters, found in ((dict(year_from=1946), ["інше/b2"]), (dict(year_from=1947), []), (dict(year_from=1910), ["інше/b2", "more"]),
                               (dict(year_from=1911), ["інше/b2"]), (dict(year_to=1899), []), (dict(year_to=1900), ["more"]),
                               (dict(year_to=1946), ["інше/b2", "more"]), (dict(year_from=1905, year_to=1950), ["інше/b2", "more"]),
                               (dict(year_from=1911, year_to=1945), []), (dict(year_from=1946, year_to=1946), ["інше/b2"])):
            self.assertEqual([name for _, name in self.names(**filters)], found, filters)  # a book with no years is in none

    def test_a_book_with_one_of_its_years_is_open_on_the_other_side(self):
        self.rewrite(self.more / "t.json", lambda book: (book.pop("yearTo"), book.update(yearFrom=1940)))
        self.rewrite(self.first / "t.json", lambda book: (book.pop("yearFrom"), book.update(yearTo=1900)))
        for filters, found in ((dict(year_to=1946), ["Книга 1946", "інше/b2", "more"]), (dict(year_from=1950), ["more"]),
                               (dict(year_from=1946, year_to=1946), ["інше/b2", "more"]), (dict(year_to=1939), ["Книга 1946"]),
                               (dict(year_from=1901, year_to=1939), []), (dict(year_from=1900), ["Книга 1946", "інше/b2", "more"])):
            self.assertEqual(sorted(name for _, name in self.names(**filters)), sorted(found), filters)

    def test_narrowed_by_the_exact_name_of_the_archive_and_the_reference_it_holds(self):
        self.rewrite(self.more / "t.json", lambda book: book.update(archive=ARCHIVE_193))
        self.rewrite(self.first / "t.json", lambda book: book.pop("archive"))
        for filters, found in ((dict(archive="ДАДнО"), ["інше/b2"]), (dict(archive="ДАКО"), ["more"]), (dict(archive="дако"), []),
                               (dict(archive="ДА"), []), (dict(archive="  ДАКО "), ["more"]),
                               (dict(reference="193-2"), ["more"]), (dict(reference="Р-6508-14"), ["інше/b2"]),
                               (dict(reference="р-6508"), ["інше/b2"]), (dict(reference="-"), ["інше/b2", "more"]),
                               (dict(reference="ДАКО"), []), (dict(archive="ДАКО", reference="164"), []),
                               (dict(archive="ДАДнО", reference="164"), ["інше/b2"])):
            self.assertEqual([name for _, name in self.names(**filters)], found, filters)

    def test_a_reference_of_one_key_is_held_as_it_is_written(self):
        self.rewrite(self.more / "t.json", lambda book: book.update(archive={"name": "Інший", "fonds": "88/689/0/-/19"}))
        self.assertEqual(self.names(reference="88/689/0/-/19"), [("more", "more")])
        self.assertEqual(self.names(reference="689/0"), [("more", "more")])
        self.assertEqual(self.names(reference="88-689"), [])

    def test_the_text_and_the_filters_must_both_hold(self):
        self.assertEqual(self.names("книга", place="домоткань", year_from=1946, archive="ДАДнО", reference="164"),
                         [("books", "Книга 1946"), ("books", "інше/b2"), ("more", "more")])
        self.assertEqual(self.names("друга", year_from=1947), [])
        self.assertEqual(self.names("друга", reference="164"), [("books", "інше/b2")])

    def test_a_book_as_it_is_listed_carries_its_archive_and_none_when_it_has_none(self):
        self.rewrite(self.more / "t.json", lambda book: book.pop("archive"))
        rows = {book["name"]: book for book in self.local.books("")["books"]}
        self.assertEqual(rows["Книга 1946"]["archive"], {"name": "ДАДнО", "fonds": "Р-6508", "inventory": "14", "file": "164"})
        self.assertNotIn("archive", rows["more"])

    def test_a_book_without_a_title_goes_by_its_name(self):
        self.rewrite(self.first / "t.json", lambda book: book.pop("title"))
        self.assertEqual(self.local.books("книга 1946")["books"][0]["title"], "Книга 1946")

    def test_a_text_too_long_is_refused(self):
        with self.assertRaises(Invalid) as refused:
            self.local.books("x" * 201)
        self.assertEqual(str(refused.exception), "the search text is too long")

    def test_a_book_of_a_repository_is_left_out(self):
        publish(self.first)
        (self.first / ".repository.json").write_text(json.dumps(STATE), encoding="utf-8")
        self.assertEqual(self.names(), [("books", "інше/b2"), ("more", "more")])
        self.assertEqual(self.hits("дунай"), [("more", R1)])

    def test_a_book_that_cannot_be_opened_is_left_out(self):
        (self.first / "t.json").write_text("{not json", encoding="utf-8")
        self.rewrite(self.more / "t.json", lambda book: book.update(spec="9.0"))
        self.assertEqual(self.names(), [("books", "інше/b2")])

    def test_a_recent_folder_that_is_gone_is_passed_over(self):
        self.session.settings.add_recent(str(self.dir / "never"))
        self.assertEqual(len(self.names()), 3)

    def test_a_book_beneath_two_recent_folders_is_listed_once(self):
        self.session.settings.add_recent(str(self.first))
        self.assertEqual(self.names(), [("Книга 1946", "Книга 1946"), ("books", "інше/b2"), ("more", "more")])


class RecordsTest(LocalSearchCase):
    def test_a_hit_as_a_repository_gives_one(self):
        self.assertEqual(self.local.records("бугай")["hits"], [{
            "folder": str(self.more), "name": "more",
            "book": {"title": "Тестова книга", "place": "Домоткань", "yearFrom": 1946, "yearTo": 1946,
                     "archive": {"name": "ДАДнО", "fonds": "Р-6508", "inventory": "14", "file": "164"}},
            "part": {"id": "marriages", "title": "Шлюби"}, "record": {"id": R3, "no": "5"},
            "values": [{"key": "groom", "label": {"uk": "Наречений", "en": "Groom"}, "value": "Бугай Иван"},
                       {"key": "bride", "label": {"uk": "Наречена", "en": "Bride"}, "value": "__Анна__"}]}])

    def test_every_word_is_the_start_of_a_word_of_the_values(self):
        self.assertEqual(self.hits("стад вик"), [("Книга 1946", R2), ("more", R2)])
        self.assertEqual(self.hits("адник"), [])
        self.assertEqual(self.hits("стадник петро"), [])

    def test_the_words_are_folded_and_the_doubt_marks_taken_away(self):
        self.assertEqual(self.hits("ВОЛОДЯ дунай"), [("Книга 1946", R1), ("more", R1)])
        self.assertEqual(self.hits("анна бугай іван"), [("more", R3)])
        self.assertEqual(self.hits("сират"), [("Книга 1946", R1), ("more", R1)])

    def test_the_text_is_checked_as_a_repository_checks_it(self):
        for text, reason in (("", "type a word of two letters or more"), (" a ! ", "type a word of two letters or more"),
                             ("x" * 101, "the search text is too long"),
                             (" ".join(["слово"] * 9), "type at most 8 words"),
                             ("ab\ud800", "the search text cannot be read"), (None, "type a word of two letters or more")):
            with self.assertRaises(Invalid) as refused:
                self.local.records(text)
            self.assertEqual(str(refused.exception), reason, text)

    def test_at_most_200_hits_and_the_rest_said(self):
        def many(book):
            book["parts"][0]["records"] = [
                {"id": f"zz{n:010d}", "scans": [], "fields": {"child": f"Коваль {n}"}} for n in range(201)]
        self.rewrite(self.books / "інше" / "b2" / "t.json", many)
        found = self.local.records("коваль")
        self.assertEqual((len(found["hits"]), found["capped"]), (local_books.MOST_HITS, True))
        self.rewrite(self.books / "інше" / "b2" / "t.json", lambda book: book["parts"][0]["records"].pop())
        found = self.local.records("коваль")
        self.assertEqual((len(found["hits"]), found["capped"]), (200, False))


class RecordFiltersTest(LocalSearchCase):
    def test_every_word_fits_a_word_of_the_values_at_the_match(self):
        self.assertEqual(self.hits("бугаю"), [])
        self.assertEqual(self.hits("бугаю", match=100), [])
        self.assertEqual(self.hits("бугаю", match=90), [("more", R3)])
        self.assertEqual(self.hits("бугаю іван", match=90), [("more", R3)])
        self.assertEqual(self.hits("бугаю петро", match=30), [])
        self.assertEqual(self.hits("багай", match=30), [])  # the first two letters are never changed
        self.assertEqual(self.hits("стаонк", match=30), [("Книга 1946", R2), ("more", R2)])
        self.assertEqual(self.hits("стаонк", match=75), [("Книга 1946", R2), ("more", R2)])  # two edits, of 6 * 2 // 5 = 2 allowed
        self.assertEqual(self.hits("стаонк", match=90), [])  # 6 // 4 = 1 allowed
        self.assertEqual(self.hits("вик", match=100), [("Книга 1946", R2), ("more", R2)])  # a word it begins

    def test_what_the_fold_merges_costs_no_edit_at_any_match(self):
        for match in (100, 90, 75, 50, 30):
            self.assertEqual(self.hits("Виктор", match=match), [("Книга 1946", R2), ("more", R2)], match)
            self.assertEqual(self.hits("Віктор", match=match), [("Книга 1946", R2), ("more", R2)], match)

    def test_a_word_with_a_digit_is_found_as_typed(self):
        self.rewrite(self.more / "t.json", lambda book: book["parts"][0]["records"][0]["fields"].update(notes="Хрестини 1946 року"))
        self.assertEqual(self.hits("1946", match=30), [("more", R1)])
        self.assertEqual(self.hits("1947", match=30), [])
        self.assertEqual(self.hits("194", match=30), [("more", R1)])

    def test_narrowed_by_the_types_other_being_none_of_the_three(self):
        def make(book):
            book["parts"][0]["records"][1]["type"] = "death"
            book["parts"][0]["records"][0]["type"] = "marriage"
        self.rewrite(self.more / "t.json", make)
        self.assertEqual(self.hits("дунай", types="birth"), [("Книга 1946", R1)])
        self.assertEqual(self.hits("дунай", types="marriage"), [("more", R1)])
        self.assertEqual(self.hits("стадник", types="death,marriage"), [("more", R2)])
        self.assertEqual(self.hits("стадник", types="birth"), [("Книга 1946", R2)])
        self.assertEqual(self.hits("бугай", types="other"), [("more", R3)])  # a record with no type is `other`
        self.assertEqual(self.hits("запис", types="other"), [("інше/b2", B2)])  # and one of another type
        self.assertEqual(self.hits("запис", types=["birth", "death", "marriage"]), [])
        self.assertEqual(self.hits("запис", types="other,birth"), [("інше/b2", B2)])
        self.assertEqual(self.hits("дунай", types="other"), [])
        self.assertEqual(self.hits("бугай", types="birth"), [])

    def test_a_record_with_a_type_the_app_does_not_know_is_other(self):
        self.rewrite(self.more / "t.json", lambda book: book["parts"][0]["records"][0].update(type="baptism"))
        self.assertEqual(self.hits("дунай", types="other"), [("more", R1)])
        self.assertEqual(self.hits("дунай", types="birth"), [("Книга 1946", R1)])

    def test_narrowed_by_the_years_of_the_record_and_else_those_of_its_book(self):
        def old(book):
            book["yearFrom"], book["yearTo"] = 1900, 1910
            book["parts"][0]["records"][0]["year"] = 1905
            del book["parts"][0]["records"][1]["year"]
        self.rewrite(self.first / "t.json", old)
        for filters, found in ((dict(year_from=1946), [("more", R2)]), (dict(year_to=1905), [("Книга 1946", R2)]),
                               (dict(year_from=1906, year_to=1950), [("Книга 1946", R2), ("more", R2)]),
                               (dict(year_from=1911, year_to=1945), []), (dict(year_to=1899), []),
                               (dict(year_from=1900, year_to=1900), [("Книга 1946", R2)]),
                               (dict(year_from=1946, year_to=1946), [("more", R2)]), (dict(), [("Книга 1946", R2), ("more", R2)])):
            self.assertEqual(self.hits("стадник", **filters), found, filters)
        self.assertEqual(self.hits("дунай", year_from=1906), [("more", R1)])  # R1 of the old book has a year of its own: 1905
        self.assertEqual(self.hits("дунай", year_to=1905), [("Книга 1946", R1)])
        self.assertEqual(self.hits("бугай", year_from=1946), [("more", R3)])  # R3 has none: its book's 1946
        self.assertEqual(self.hits("бугай", year_from=1947), [])

    def test_a_record_with_a_year_is_found_though_its_book_has_no_years(self):
        def unyeared(book):
            book.pop("yearFrom")
            book.pop("yearTo")
        self.rewrite(self.first / "t.json", unyeared)
        self.assertEqual(self.hits("дунай", year_from=1946), [("Книга 1946", R1), ("more", R1)])
        self.assertEqual(self.hits("дунай", year_to=1946, year_from=1946), [("Книга 1946", R1), ("more", R1)])
        self.assertEqual(self.hits("дунай", year_from=1947), [])
        self.assertEqual(self.hits("дунай", year_to=1945), [])

    def test_a_record_dated_outside_the_years_of_its_book_is_judged_by_its_own_year(self):
        def dated(book):
            book["yearFrom"], book["yearTo"] = 1900, 1910
            book["parts"][0]["records"][0]["year"] = 1946
        self.rewrite(self.first / "t.json", dated)
        self.assertEqual(self.hits("дунай", year_from=1946, year_to=1946), [("Книга 1946", R1), ("more", R1)])
        self.assertEqual(self.hits("дунай", year_to=1910), [])
        self.assertEqual(self.hits("стадник", year_to=1910), [])  # R2 has its own year, 1946, as well
        self.rewrite(self.first / "t.json", lambda book: book["parts"][0]["records"][1].pop("year"))
        self.assertEqual(self.hits("стадник", year_to=1910), [("Книга 1946", R2)])  # no year: its book's 1900 to 1910
        self.assertEqual(self.hits("стадник", year_from=1946), [("more", R2)])

    def test_a_record_with_no_year_of_a_book_with_one_year_goes_by_that_year(self):
        def one(book):
            book.pop("yearTo")
            del book["parts"][0]["records"][1]["year"]
        self.rewrite(self.first / "t.json", one)
        self.assertEqual(self.hits("стадник", year_to=1950), [("Книга 1946", R2), ("more", R2)])
        self.assertEqual(self.hits("стадник", year_from=2000), [("Книга 1946", R2)])  # open on the side it lacks

    def test_a_record_of_a_book_with_no_years_and_none_of_its_own_is_in_no_range(self):
        def unyeared(book):
            book.pop("yearFrom")
            book.pop("yearTo")
            del book["parts"][0]["records"][1]["year"]
        self.rewrite(self.first / "t.json", unyeared)
        self.assertEqual(self.hits("стадник", year_from=1), [("more", R2)])
        self.assertEqual(self.hits("стадник"), [("Книга 1946", R2), ("more", R2)])

    def test_narrowed_by_the_filters_of_the_books(self):
        archive = {"name": "ДАКО", "fonds": "193", "inventory": "2", "file": "187"}
        self.rewrite(self.more / "t.json", lambda book: book.update(place="Кам'янське", archive=archive))
        for filters, found in ((dict(place="камянське"), [("more", R1)]), (dict(place="домоткань"), [("Книга 1946", R1)]),
                               (dict(archive="ДАКО"), [("more", R1)]), (dict(archive="ДАДнО"), [("Книга 1946", R1)]),
                               (dict(archive="дако"), []),
                               (dict(reference="193-2-187"), [("more", R1)]), (dict(reference="р-6508"), [("Книга 1946", R1)]),
                               (dict(archive="ДАКО", reference="164"), []), (dict(reference="-"), [("Книга 1946", R1), ("more", R1)])):
            self.assertEqual(self.hits("дунай", **filters), found, filters)

    def test_the_cap_of_200_holds_with_filters(self):
        def many(book):
            book["parts"][0]["records"] = [{"id": f"zz{n:010d}", "type": "death", "scans": [], "fields": {"child": f"Коваль {n}"}}
                                           for n in range(201)]
        self.rewrite(self.books / "інше" / "b2" / "t.json", many)
        found = self.local.records("коваль", search_filters(types="death"))
        self.assertEqual((len(found["hits"]), found["capped"]), (local_books.MOST_HITS, True))
        found = self.local.records("коваль", search_filters(types="birth"))
        self.assertEqual((len(found["hits"]), found["capped"]), (0, False))
        found = self.local.records("коваль", search_filters(types="death", year_to=1))
        self.assertEqual((len(found["hits"]), found["capped"]), (0, False))

    def test_a_hit_carries_the_archive_of_its_book(self):
        [hit] = self.local.records("бугай")["hits"]
        self.assertEqual(hit["book"]["archive"], {"name": "ДАДнО", "fonds": "Р-6508", "inventory": "14", "file": "164"})
        self.rewrite(self.more / "t.json", lambda book: book.pop("archive"))
        [hit] = self.local.records("бугай")["hits"]
        self.assertNotIn("archive", hit["book"])

    def test_the_text_is_still_checked_as_a_repository_checks_it(self):
        with self.assertRaises(Invalid):
            self.local.records("а", search_filters(match=90))


class PlacesAndArchivesTest(LocalSearchCase):
    def places(self, text=""):
        return self.local.places(text)["places"]

    def test_each_place_with_its_books_the_most_first_then_by_the_text(self):
        self.assertEqual(self.local.places(""), {"places": [{"place": "Домоткань", "books": 3}]})
        self.rewrite(self.more / "t.json", lambda book: book.update(place="Арциз"))
        self.rewrite(self.first / "t.json", lambda book: book.update(place="Бориспіль"))
        self.assertEqual([place["place"] for place in self.places()], ["Арциз", "Бориспіль", "Домоткань"])
        self.rewrite(self.first / "t.json", lambda book: book.update(place="Арциз"))
        self.assertEqual(self.places(), [{"place": "Арциз", "books": 2}, {"place": "Домоткань", "books": 1}])

    def test_a_text_the_place_must_hold_both_folded(self):
        self.rewrite(self.more / "t.json", lambda book: book.update(place="Кам'янське, повіт"))
        self.assertEqual(self.places("камянське"), [{"place": "Кам'янське, повіт", "books": 1}])
        self.assertEqual(self.places(" ДОМОТ "), [{"place": "Домоткань", "books": 2}])
        self.assertEqual(self.places("nowhere"), [])
        self.assertEqual(len(self.places("")), 2)

    def test_two_spellings_are_two_places_and_a_book_with_no_place_is_not_counted(self):
        self.rewrite(self.more / "t.json", lambda book: book.update(place="Домоткань."))
        self.rewrite(self.first / "t.json", lambda book: book.update(place=""))
        self.assertEqual(self.places(), [{"place": "Домоткань", "books": 1}, {"place": "Домоткань.", "books": 1}])

    def test_at_most_twenty_places(self):
        for n in range(25):
            folder = self.dir / "villages" / f"{n:02}"
            folder.mkdir(parents=True)
            book = json.loads((self.more / "t.json").read_text(encoding="utf-8"))
            book["place"] = f"Село {n:02}"
            (folder / "t.json").write_text(dump(book), encoding="utf-8")
        self.session.settings.add_recent(str(self.dir / "villages"))
        found = self.places()
        self.assertEqual((len(found), found[0]), (20, {"place": "Домоткань", "books": 3}))
        self.assertEqual(found[1], {"place": "Село 00", "books": 1})
        self.assertEqual(len(self.places("село")), 20)

    def test_the_text_is_checked_as_a_book_search_checks_it(self):
        with self.assertRaises(Invalid):
            self.local.places("x" * 201)

    def test_each_archive_with_its_books_the_most_first_then_by_the_name(self):
        self.assertEqual(self.local.archives(), {"archives": [{"name": "ДАДнО", "books": 3}]})
        self.rewrite(self.more / "t.json", lambda book: book.update(archive={"name": "ДАКО", "fonds": "193"}))
        self.rewrite(self.first / "t.json", lambda book: book.update(archive={"name": "ДАБО"}))
        self.assertEqual(self.local.archives()["archives"], [{"name": "ДАБО", "books": 1}, {"name": "ДАДнО", "books": 1},
                                                             {"name": "ДАКО", "books": 1}])
        self.rewrite(self.first / "t.json", lambda book: book.update(archive={"name": "ДАКО"}))
        self.assertEqual(self.local.archives()["archives"], [{"name": "ДАКО", "books": 2}, {"name": "ДАДнО", "books": 1}])

    def test_a_book_with_no_archive_is_not_counted(self):
        self.rewrite(self.more / "t.json", lambda book: book.pop("archive"))
        self.assertEqual(self.local.archives(), {"archives": [{"name": "ДАДнО", "books": 2}]})

    def test_an_archive_with_an_empty_or_blank_name_is_not_listed(self):
        self.rewrite(self.more / "t.json", lambda book: book.update(archive={"name": "", "fonds": "193"}))
        self.rewrite(self.first / "t.json", lambda book: book.update(archive={"name": " \t ", "fonds": "193"}))
        self.assertEqual(self.local.archives(), {"archives": [{"name": "ДАДнО", "books": 1}]})
        rows = {book["name"]: book for book in self.local.books("")["books"]}
        self.assertNotIn("archive", rows["more"])
        self.assertNotIn("archive", rows["Книга 1946"])

    def test_a_book_of_a_repository_is_not_counted(self):
        publish(self.first)
        (self.first / ".repository.json").write_text(json.dumps(STATE), encoding="utf-8")
        self.assertEqual(self.local.archives(), {"archives": [{"name": "ДАДнО", "books": 2}]})
        self.assertEqual(self.places(), [{"place": "Домоткань", "books": 2}])

    def test_at_most_200_archives(self):
        for n in range(205):
            folder = self.dir / "archives" / f"{n:03}"
            folder.mkdir(parents=True)
            book = json.loads((self.more / "t.json").read_text(encoding="utf-8"))
            book["archive"] = {"name": f"Архів {n:03}"}
            (folder / "t.json").write_text(dump(book), encoding="utf-8")
        self.session.settings.add_recent(str(self.dir / "archives"))
        found = self.local.archives()["archives"]
        self.assertEqual((len(found), found[0]), (200, {"name": "ДАДнО", "books": 3}))
        self.assertEqual(found[-1], {"name": "Архів 198", "books": 1})


class LocalBooksTest(unittest.TestCase):
    """The domain's rules of what a local book is found and narrowed by, apart from the files."""

    FOUND = {"title": "Книга", "place": "Домоткань", "description": "Опис", "records": 1, "yearFrom": 1900, "yearTo": 1910,
             "archive": {"name": "ДАДнО", "fonds": "193", "inventory": "2", "file": "187"}}

    def holds(self, text, match=100, found=None):
        found = found or self.FOUND
        return local_books.holds(found, local_books.book_words(found), local_books.book_terms(text), match)

    def test_terms_are_split_at_white_space_lower_cased_with_their_folded_words(self):
        self.assertEqual(local_books.book_terms("  Бугай\tІван-Петро  "),
                         [("бугай", ["бугаи"]), ("іван-петро", ["иван", "петро"])])
        self.assertEqual(local_books.book_terms("Р-6508 а 88/689"), [("р-6508", None), ("а", None), ("88/689", None)])
        self.assertEqual(local_books.book_terms(""), [])

    def test_the_text_a_term_is_looked_for_in(self):
        for text in ("книга", "ДОМОТ", "опис", "дадно", "193-2-187", "2-187", "193"):
            self.assertTrue(self.holds(text), text)
        for text in ("193-2-188", "1900", "дадно 4", "книга nope"):
            self.assertFalse(self.holds(text), text)

    def test_a_book_with_no_archive_or_a_name_only(self):
        bare = {key: value for key, value in self.FOUND.items() if key != "archive"}
        self.assertFalse(self.holds("дадно", found=bare))
        named = bare | {"archive": {"name": "ДАДнО"}}
        self.assertTrue(self.holds("дадно", found=named))
        self.assertFalse(self.holds("193", found=named))
        self.assertTrue(self.holds("книга", found=bare))

    def test_the_words_of_the_title_place_and_description_fit_at_the_match(self):
        self.assertFalse(self.holds("домотканю"))
        self.assertTrue(self.holds("домотканю", 90))
        self.assertFalse(self.holds("дадно", 100, {**self.FOUND, "archive": None}))
        self.assertTrue(self.holds("опис", 100))
        self.assertFalse(self.holds("193х", 30))  # a digit: as typed only

    def test_the_book_filters(self):
        found = self.FOUND
        self.assertTrue(local_books.inside(found))
        self.assertTrue(local_books.inside(found, "ДОМОТ", 1905, 1950, "ДАДнО", "193-2"))
        for filters in (dict(place="кам"), dict(year_from=1911), dict(year_to=1899), dict(archive="дадно"), dict(reference="195")):
            self.assertFalse(local_books.inside(found, **filters), filters)
        only_first = {k: v for k, v in found.items() if k != "yearTo"}  # open on the side it lacks
        only_last = {k: v for k, v in found.items() if k != "yearFrom"}
        self.assertTrue(local_books.inside(only_first, year_from=2000))
        self.assertTrue(local_books.inside(only_first, year_to=1900))
        self.assertFalse(local_books.inside(only_first, year_to=1899))
        self.assertTrue(local_books.inside(only_last, year_to=1910))
        self.assertTrue(local_books.inside(only_last, year_from=1910))
        self.assertFalse(local_books.inside(only_last, year_from=1911))
        no_years = {k: v for k, v in found.items() if k not in ("yearTo", "yearFrom")}
        self.assertTrue(local_books.inside(no_years))
        for filters in (dict(year_from=1), dict(year_to=9999), dict(year_from=1, year_to=9999)):
            self.assertFalse(local_books.inside(no_years, **filters), filters)

    @staticmethod
    def row(**record) -> local_books.Row:
        return local_books.Row({}, {"id": "x"} | record, {}, (), (), frozenset())

    def test_the_record_filters(self):
        row = self.row(type="birth", year=1905)
        self.assertTrue(local_books.of_kind(row, self.FOUND))
        self.assertTrue(local_books.of_kind(row, self.FOUND, ("birth",), 1905, 1905))
        self.assertFalse(local_books.of_kind(row, self.FOUND, ("other",)))
        self.assertFalse(local_books.of_kind(row, self.FOUND, (), 1906))
        self.assertFalse(local_books.of_kind(row, self.FOUND, (), None, 1904))
        loose = self.row()
        self.assertTrue(local_books.of_kind(loose, self.FOUND, ("other",), 1910, 1920))
        self.assertFalse(local_books.of_kind(loose, self.FOUND, (), 1911))
        self.assertTrue(local_books.of_kind(self.row(year=1946), self.FOUND, (), 1946, 1946))  # its own year, not its book's
        bare = {k: v for k, v in self.FOUND.items() if k not in ("yearFrom", "yearTo")}
        self.assertTrue(local_books.of_kind(self.row(year=1946), bare, (), 1946))
        self.assertFalse(local_books.of_kind(loose, bare, (), 1946))
        self.assertTrue(local_books.of_kind(loose, bare))
        self.assertTrue(local_books.of_kind(loose, {**bare, "yearFrom": 1940}, (), None, 1946))
        self.assertTrue(local_books.of_kind(loose, {**bare, "yearFrom": 1940}, (), 2000))


SURNAMES = ("коваль", "ковальчук", "бугай", "бугаєнко", "петренко", "петрук", "дунай", "стадник", "шевченко", "мельник")
FIRST_NAMES = ("іван", "петро", "олена", "марія", "анна", "віктор", "володимир")


def generated_book(count: int, seed: int = 7) -> dict:
    """A book of `count` records with names put together by chance from a few surnames and first names,
    some with doubt marks and a note with a number, so that a fuzzy search finds many of them and not all."""
    chance = random.Random(seed)
    book = three_parts()
    records = []
    for number in range(count):
        child = f"{chance.choice(SURNAMES).capitalize()} {chance.choice(FIRST_NAMES).capitalize()}"
        fields = {"child": child, "father": f"{chance.choice(SURNAMES)} __{chance.choice(FIRST_NAMES)}__"}
        if chance.random() < 0.3:
            fields["notes"] = f"~~акт~~ {chance.randint(1900, 1950)}"
        records.append({"id": f"gen{number:09d}", "year": chance.randint(1900, 1950), "scans": [], "fields": fields})
    book["parts"][0]["records"] = records
    return book


def plain_match(record_values: list[str], words: list[str], match: int) -> bool:
    """The rule written the plain way, word by word of the folded values: what `local_books.matches` must equal."""
    folded = [word for value in record_values for word in search_fold.fold(value).split(" ") if word]
    return all(any(search_fit.fits(wanted, word, match) for word in folded) for wanted in words)


class RowsTest(unittest.TestCase):
    """What a search keeps of a book's records, and that the quick way of matching finds what the plain rule finds."""

    def test_a_row_shares_what_its_part_has_and_keeps_its_words_as_a_tuple(self):
        rows = local_books.rows(three_parts())
        first, second = rows[0], rows[1]
        self.assertIs(first.part, second.part)
        self.assertIs(first.labels, second.labels)
        self.assertEqual(first.part, {"id": "births", "title": "Народження"})
        self.assertEqual(first.fields, (("child", "Дунай __Володя__"), ("notes", "~~Сират~~ [unreadable]")))
        self.assertEqual(first.words, ("дунаи", "володя", "сират"))
        self.assertIsInstance(first.words, tuple)
        self.assertEqual(first.starts, {"ду", "во", "си"})
        self.assertIsNot(rows[-1].part, first.part)

    def test_what_a_hit_gives_is_a_copy_in_the_shape_of_a_repository_s_hit(self):
        [row, *_] = local_books.rows(three_parts())
        part, record, values = local_books.shown(row)
        self.assertEqual(part, {"id": "births", "title": "Народження"})
        self.assertEqual(record, {"id": R1, "type": "birth", "year": 1946, "no": "1", "date": "11.01.1946"})
        self.assertEqual(values, [{"key": "child", "label": {"uk": "Дитина", "en": "Child"}, "value": "Дунай __Володя__"},
                                  {"key": "notes", "label": {"uk": "Примітки", "en": "Notes"}, "value": "~~Сират~~ [unreadable]"}])
        part["id"] = record["id"] = "changed"
        values[0]["label"]["uk"] = "changed"
        again = local_books.shown(row)
        self.assertEqual((again[0]["id"], again[1]["id"], again[2][0]["label"]["uk"]), ("births", R1, "Дитина"))

    def test_a_label_a_part_lacks_is_the_key(self):
        book = three_parts()
        del book["parts"][0]["fields"][0]["label"]
        [row, *_] = local_books.rows(book)
        self.assertEqual(local_books.shown(row)[2][0]["label"], "child")

    def test_a_record_none_of_whose_words_begins_like_a_word_asked_is_left_out_by_its_starts(self):
        [row, *_] = local_books.rows(three_parts())
        self.assertTrue(local_books.matches(row, local_books.asking(["дунаи", "вол"])))
        self.assertFalse(local_books.matches(row, local_books.asking(["бугаи"])))
        self.assertFalse(local_books.matches(row, local_books.asking(["дунаи", "бугаи"], 30)))
        self.assertTrue(local_books.matches(row, local_books.asking([])))

    def test_what_is_worked_out_once_for_a_word_asked_for(self):
        found = local_books.asking(["бугаи", "1946", "дунаи"], 75)
        self.assertEqual(found, (local_books.Asked("бугаи", 2, "бу"), local_books.Asked("1946", 0, "19"),
                                 local_books.Asked("дунаи", 2, "ду")))
        self.assertEqual([wanted.limit for wanted in local_books.asking(["бугаи", "дунаи"])], [0, 0])

    def test_it_finds_what_the_plain_rule_finds_over_thousands_of_records(self):
        book = generated_book(3000)
        rows = local_books.rows(book)
        values = [[value for _, value in row.fields] for row in rows]
        self.assertEqual(len(rows), 3001)  # and the one record of the book's second part
        counts = {}
        for text in ("бугаю", "ковалчук іван", "петрено олна", "шевченк 1923", "мельнк вктор дунай", "стадник марі", "ду ан",
                     "акт 1910"):
            words = search_fold.fold(text).split(" ")
            for match in search_fit.MATCHES:
                asked = local_books.asking(words, match)
                quick = [local_books.matches(row, asked) for row in rows]
                plain = [plain_match(row_values, words, match) for row_values in values]
                self.assertEqual(quick, plain, (words, match))
                counts[text, match] = sum(quick)
        self.assertGreater(counts["бугаю", 90], counts["бугаю", 100])  # the fuzzy match finds more
        self.assertGreater(counts["ковалчук іван", 75], 0)
        self.assertLess(counts["ковалчук іван", 75], 3000)
        self.assertGreater(counts["акт 1910", 30], 0)  # a number as typed
        self.assertEqual(counts["мельнк вктор дунай", 100], 0)


class GeneratedBookTest(LocalSearchCase):
    def test_a_search_over_thousands_of_records_gives_the_first_200_the_plain_rule_finds(self):
        self.rewrite(self.books / "інше" / "b2" / "t.json", lambda book: book.update(parts=generated_book(3000)["parts"]))
        records = generated_book(3000)["parts"][0]["records"]
        for text, match in (("ковалчук іван", 75), ("бугаю", 90), ("петрено олна", 50), ("коваль", 100)):
            found = self.local.records(text, search_filters(match=match))
            words = search_fold.fold(text).split(" ")
            plain = [record["id"] for record in records if plain_match(list(record["fields"].values()), words, match)]
            generated = [hit["record"]["id"] for hit in found["hits"] if hit["record"]["id"].startswith("gen")]
            others = len(found["hits"]) - len(generated)  # the fixtures' own records, which come first
            self.assertEqual(generated, plain[:local_books.MOST_HITS - others], text)
            self.assertEqual(found["capped"], others + len(plain) > local_books.MOST_HITS, text)
            self.assertEqual(len(found["hits"]), min(others + len(plain), local_books.MOST_HITS), text)


class KeptTest(LocalSearchCase):
    def test_a_transcript_is_read_once_until_it_changes(self):
        self.assertEqual(self.hits("запис"), [("інше/b2", B2)])
        target = self.books / "інше" / "b2" / "t.json"
        stat = target.stat()
        target.write_text(target.read_text(encoding="utf-8").replace("Запис", "Напис"), encoding="utf-8")
        os.utime(target, ns=(stat.st_atime_ns, stat.st_mtime_ns))  # changed, with the time it had: not seen
        self.assertEqual(self.hits("запис"), [("інше/b2", B2)])
        os.utime(target, ns=(stat.st_atime_ns, stat.st_mtime_ns + 1_000_000))
        self.assertEqual((self.hits("запис"), self.hits("напис")), ([], [("інше/b2", B2)]))

    def test_a_book_that_gains_or_loses_its_repository_is_seen(self):
        self.assertEqual(self.names("друга"), [("books", "інше/b2")])
        second = self.books / "інше" / "b2"
        before = (second / "t.json").stat()
        book = json.loads((second / "t.json").read_text(encoding="utf-8"))
        (second / ".repository.json").write_text(json.dumps(STATE | {"book": book["id"]}), encoding="utf-8")
        os.utime(second / "t.json", ns=(before.st_atime_ns, before.st_mtime_ns))
        self.assertEqual(self.names("друга"), [])
        (second / ".repository.json").unlink()
        self.assertEqual(self.names("друга"), [("books", "інше/b2")])

    def test_a_book_that_is_gone_is_forgotten(self):
        self.assertEqual(len(self.names()), 3)
        (self.more / "t.json").unlink()
        self.assertEqual(self.names(), [("books", "Книга 1946"), ("books", "інше/b2")])


class OpenTest(LocalSearchCase):
    def test_opens_the_folder_at_the_book_and_the_record(self):
        state = self.local.open(str(self.books), "Книга 1946", R2)
        self.assertEqual((state["folder"], state["position"]), (str(self.books), {"book": "Книга 1946", "record": R2}))

    def test_without_a_record_or_with_one_the_book_lacks_it_opens_at_the_first(self):
        for record in (None, "nonesuch0000"):
            state = self.local.open(str(self.books), "інше/b2", record)
            self.assertEqual(state["position"], {"book": "інше/b2", "record": B2}, record)

    def test_a_folder_that_is_not_recent_or_a_book_it_lacks_is_refused(self):
        for folder, name, reason in ((str(self.dir), "books", "that folder is not one of your recent folders"),
                                     (5, "books", "that folder is not one of your recent folders"),
                                     (str(self.books), "nonesuch", "no such book in that folder")):
            with self.assertRaises(Invalid) as refused:
                self.local.open(folder, name)
            self.assertEqual(str(refused.exception), reason)


if __name__ == "__main__":
    unittest.main()
