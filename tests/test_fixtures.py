import unittest

from fixtures import BOOK, three_parts
from reviewer.vendor.gds_validate import validate_book


class FixturesTest(unittest.TestCase):
    def test_the_books_are_valid_documents(self):
        self.assertEqual(validate_book(BOOK), [])
        self.assertEqual(validate_book(three_parts()), [])



if __name__ == "__main__":
    unittest.main()
