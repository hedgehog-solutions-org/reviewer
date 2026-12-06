"""A new record's id, as the spec says software makes one: 12 random characters from a-z and
0-9. No counter is kept, so that two copies of a book never give out the same one; the ids
the book holds or held are passed over all the same."""
import secrets
import string

ALPHABET = string.ascii_lowercase + string.digits
LENGTH = 12


def new_record_id(taken) -> str:
    """An id of the spec's form that is not in `taken`."""
    while True:
        found = "".join(secrets.choice(ALPHABET) for _ in range(LENGTH))
        if found not in taken:
            return found
