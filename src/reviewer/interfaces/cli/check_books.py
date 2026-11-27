"""Check transcripts (t.json) before or after reviewing them.

    python3 check_books.py [folder]

`folder` is a folder of scans with t.json in it, or a folder that holds such folders.
Prints "N books, M records, K issues OK", or one line per problem and exits 1. It checks
each transcript against the Genealogical Document Spec (reviewer/vendor/gds_validate.py)
and that every scan a record names is an image in the transcript's folder.
"""
import argparse
from pathlib import Path

from reviewer.application.book_check import check_book
from reviewer.composition import open_library


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="Check transcripts (t.json).")
    parser.add_argument("folder", nargs="?", default=".", type=Path)
    args = parser.parse_args(argv)

    library = open_library(args.folder)
    failed, total_records, total_issues = False, 0, 0
    for entry in library.list_books():
        problems, records, issues = check_book(library, entry["id"])
        total_records += records
        total_issues += issues
        for problem in problems:
            failed = True
            print(f"{entry['name']}: {problem}")
    if failed:
        return 1
    print(f"{len(library.folders)} books, {total_records} records, {total_issues} issues OK")
    return 0
