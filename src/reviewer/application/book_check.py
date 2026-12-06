"""Checking a transcript before or after reviewing it: against the Genealogical Document
Spec, and that every scan a record names is an image in the transcript's folder."""
from reviewer.application.library import Library
from reviewer.domain.document import all_records
from reviewer.domain.errors import Unsupported
from reviewer.domain.markers import count_issues
from reviewer.domain.spec import check_spec
from reviewer.vendor.gds_validate import validate_book

WORKING = "t.json"


def check_book(library: Library, book_id: str) -> tuple[list[str], int, int]:
    """Return (problems, record count, issue count) for one book."""
    try:
        book = library.read_document(book_id)
    except ValueError as error:
        return [f"not valid JSON: {error}"], 0, 0
    except OSError as error:
        return [f"cannot be read: {error.strerror or error}"], 0, 0
    try:
        check_spec(book)
    except Unsupported as error:  # its keys are another version's: checking them would only mislead
        return [str(error)], 0, 0
    # A working file's name is no business of the spec's; a published one is named after its id.
    name = library.transcript_name(book_id)
    problems = validate_book(book, None if name == WORKING else name)
    if problems:
        return problems, 0, 0

    issues = 0
    for part in book["parts"]:
        for number, record in enumerate(part["records"], 1):
            for scan in record["scans"]:
                if library.scan_path(book_id, scan) is None:
                    problems.append(f"part {part['id']!r}, record {number}: scan {scan!r} is not an image "
                                    f"in this folder")
            texts = [record.get("no", ""), record.get("date", ""), *record["fields"].values()]
            issues += sum(count_issues(text) for text in texts)
    return problems, len(all_records(book)), issues
