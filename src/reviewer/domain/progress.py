"""The records a reviewer ticked as done. They live beside the transcript, not in it: the
transcript's format has no place for review state.

The marks are a list of record ids.
"""
from reviewer.domain.document import find_record, record_ids
from reviewer.domain.errors import Invalid


def read_marks(raw, book: dict) -> list[str]:
    """The ids of the records of `book` ticked as done, in file order, from the stored
    value `raw` (None when there is none). Anything that is not the id of a record of
    the book is left out."""
    if not isinstance(raw, list):
        return []
    marks = {i for i in raw if isinstance(i, str)}
    return [i for i in record_ids(book) if i in marks]


def mark(book: dict, marks: list[str], record_id, done) -> list[str]:
    """`marks` with the record of that id ticked (done) or not, in file order."""
    find_record(book, record_id)
    if not isinstance(done, bool):
        raise Invalid("done must be true or false")
    ticked = set(marks)
    (ticked.add if done else ticked.discard)(record_id)
    return [i for i in record_ids(book) if i in ticked]
