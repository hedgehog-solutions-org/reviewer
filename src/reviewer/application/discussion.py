"""A book's discussion as the page is given it: the protocol's keys of each comment and person, of
their kinds (anything else a repository adds is left out), and what the page may ask of it. A
comment names its author and the accounts it tags by id and name; there is no address in it."""
import re

from reviewer.application.refusals import bad_answer
from reviewer.domain.errors import Invalid

# The longest comment the protocol takes, in characters, and the most accounts one may tag.
MAX_TEXT = 5000
MAX_MENTIONS = 20
# The pages of comments read at most for one discussion (200 a page: 10,000 comments).
MAX_PAGES = 50
# An id as it may go into a path: what a repository gives, never "." or "..".
ID = re.compile(r"[A-Za-z0-9_-]{1,64}")

EMPTY = "write something first"
TOO_LONG = "a comment is at most 5,000 characters"
NOT_A_COMMENT = "that is not a comment of this book"
TOO_MANY_TAGS = "a comment tags at most 20 people"
NOT_A_PERSON = "that is not someone this comment can tag"


def _person(value) -> dict | None:
    if not isinstance(value, dict) or not isinstance(value.get("id"), str) or not isinstance(value.get("name"), str):
        return None
    return {"id": value["id"], "name": value["name"]}


def comment(value) -> dict:
    """One comment as the page is given it; bad_answer when it lacks its id, author, time or text."""
    if not isinstance(value, dict):
        raise bad_answer()
    author = _person(value.get("author"))
    if author is None or not all(isinstance(value.get(key), str) for key in ("id", "at", "text")):
        raise bad_answer()
    parent = value.get("parent")
    mentions = value.get("mentions")
    return {
        "id": value["id"],
        "parent": parent if isinstance(parent, str) else None,
        "author": author,
        "at": value["at"],
        "text": value["text"],
        "mentions": [p for p in map(_person, mentions if isinstance(mentions, list) else []) if p is not None],
        "via": value["via"] if isinstance(value.get("via"), str) else "app",
        "removed": value.get("removed") is True,
    }


def comments_page(answer) -> tuple[list[dict], str | None]:
    """The comments of a page and its `next`; bad_answer when it is not a page."""
    found = answer.get("comments") if isinstance(answer, dict) else None
    if not isinstance(found, list):
        raise bad_answer()
    cursor = answer.get("next")
    return [comment(one) for one in found], cursor if isinstance(cursor, str) and cursor else None


def people(answer) -> list[dict]:
    found = answer.get("people") if isinstance(answer, dict) else None
    if not isinstance(found, list):
        raise bad_answer()
    return [p for p in map(_person, found) if p is not None]


def summary(answer) -> dict:
    """{count, unread}: the protocol's summary, `unread` None when the repository gives none."""
    count = answer.get("count") if isinstance(answer, dict) else None
    unread = answer.get("unread") if isinstance(answer, dict) else None
    if not isinstance(count, int) or isinstance(count, bool) or count < 0:
        raise bad_answer()
    known = isinstance(unread, int) and not isinstance(unread, bool) and unread >= 0
    return {"count": count, "unread": unread if known else None}


def checked_text(text) -> str:
    """The text of a new comment, as the page sent it; Invalid when it is empty or too long."""
    if not isinstance(text, str) or not text.strip():
        raise Invalid(EMPTY)
    if len(text) > MAX_TEXT:
        raise Invalid(TOO_LONG)
    return text


def checked_id(value) -> str:
    """An id of a comment or an account, as the page sent it; Invalid when it cannot be one."""
    if not isinstance(value, str) or not ID.fullmatch(value):
        raise Invalid(NOT_A_COMMENT)
    return value


def checked_mentions(value) -> list[str]:
    if not isinstance(value, list) or not all(isinstance(one, str) and ID.fullmatch(one) for one in value):
        raise Invalid(NOT_A_PERSON)
    found = list(dict.fromkeys(value))
    if len(found) > MAX_MENTIONS:
        raise Invalid(TOO_MANY_TAGS)
    return found
