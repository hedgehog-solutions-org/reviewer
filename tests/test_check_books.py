import contextlib
import io
import json
import tempfile
import unittest
from pathlib import Path

from fixtures import R1, STATE, book_copy, dump, make_tree, open_books, publish, three_parts
from reviewer.application.book_check import check_book
from reviewer.interfaces.cli import check_books
from reviewer.vendor.gds_validate import BOOK_ORDER


class CheckBooksTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.first = make_tree(self.root)

    def run_main(self) -> tuple[int, str]:
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            code = check_books.main([str(self.root)])
        return code, out.getvalue()

    def rewrite(self, change) -> None:
        book = book_copy()
        change(book)
        (self.first / "t.json").write_text(dump(book), encoding="utf-8")

    def test_a_published_book_is_checked_under_its_name(self):
        self.rewrite(lambda book: book["parts"][0]["records"].pop())
        publish(self.first)
        self.assertEqual(self.run_main(), (0, "2 books, 2 records, 3 issues OK\n"))
        library = open_books(self.root)
        self.assertEqual(library.transcript_name("0"), "b1.json")
        self.assertEqual(library.transcript_name("1"), "t.json")
        with self.assertRaises(KeyError):
            library.transcript_name("7")

    def test_a_published_book_that_cannot_be_read_is_reported(self):
        path = publish(self.first)
        (self.first / ".repository.json").write_text(json.dumps(STATE), encoding="utf-8")
        path.write_text("{", encoding="utf-8")
        code, text = self.run_main()
        self.assertEqual(code, 1)
        self.assertIn("Книга 1946: not valid JSON", text)

    def test_the_fixture_is_sound(self):
        self.rewrite(lambda book: book["parts"][0]["records"].pop())  # its second record names no scan file
        self.assertEqual(self.run_main(), (0, "2 books, 2 records, 3 issues OK\n"))

    def test_counts_one_book(self):
        self.assertEqual(check_book(open_books(self.root), "0"), ([], 2, 3))

    def test_missing_scan_is_reported(self):
        self.rewrite(lambda book: book["parts"][0]["records"][1].update(scans=["nowhere"]))
        code, text = self.run_main()
        self.assertEqual(code, 1)
        self.assertIn("part 'births', record 2: scan 'nowhere' is not an image in this folder", text)

    def test_spec_problems_are_reported(self):
        self.rewrite(lambda book: book.pop("license"))
        code, text = self.run_main()
        self.assertEqual(code, 1)
        self.assertIn("missing keys: license", text)

    def test_a_later_spec_is_reported_as_the_app_says_it(self):
        self.rewrite(lambda book: book.update(spec="9.0"))
        code, text = self.run_main()
        self.assertEqual(code, 1)
        self.assertIn("the document follows spec 9.0; this version of the app reads spec", text)
        self.assertEqual(text.count("\n"), 1)

    def test_file_without_the_spec_key_is_reported(self):
        self.rewrite(lambda book: book.pop("spec"))
        self.assertIn("missing key: spec", self.run_main()[1])

    def test_file_without_parts_gets_the_validators_problems(self):
        self.rewrite(lambda book: book.pop("parts"))
        code, text = self.run_main()
        self.assertEqual(code, 1)
        self.assertIn("missing keys: parts", text)

    def test_a_repeated_record_id_is_reported(self):
        self.rewrite(lambda book: book["parts"][0]["records"][1].update(id=R1, scans=[]))
        code, text = self.run_main()
        self.assertEqual(code, 1)
        self.assertIn("is also the id of part 'births', record 1", text)

    def test_counts_run_through_the_parts(self):
        (self.first / "t.json").write_text(dump(three_parts()), encoding="utf-8")
        self.assertEqual(check_book(open_books(self.root), "0"), ([], 3, 4))

    def test_broken_json(self):
        (self.first / "t.json").write_text("{", encoding="utf-8")
        self.assertIn("not valid JSON", self.run_main()[1])

    def test_fixture_matches_the_writer_order(self):
        keys = list(json.loads(dump(book_copy())))
        self.assertEqual(keys, [k for k in BOOK_ORDER if k in keys])


if __name__ == "__main__":
    unittest.main()
