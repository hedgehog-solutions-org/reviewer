"""How close a word must be: the protocol's rule ("How close a word must be") that decides whether a
word that was asked for *fits* a word of what is searched, at one of five levels of `match`. A
repository applies it to the words of records and books, and this computer does the same for its
own books, so that one search finds the same everywhere. Both words come folded (`search_fold`).

A word asked for, of `n` letters and digits, fits a word when both begin with the same two letters
and some beginning of the word (the whole word included) is within the allowed number of edits of
the word asked for; an edit is a letter put in, taken out or changed for another. The allowed
number, rounded down, is 0 at 100, `n / 4` at 90, `2n / 5` at 75, `n / 2` at 50 and `2n / 3` at 30,
and 0 for a word with a digit in it at every level. Pure.
"""
import unicodedata

MATCHES = (100, 90, 75, 50, 30)  # the levels of `match`, closest first
DEFAULT_MATCH = 100
SAME_START = 2  # letters a word and a word asked for must share at the start
_SHARES = {90: (1, 4), 75: (2, 5), 50: (1, 2), 30: (2, 3)}  # match -> the part of n that may be edited


def has_digit(word: str) -> bool:
    """Whether `word` has a digit (a character of the Unicode category N) in it."""
    return any(unicodedata.category(c)[0] == "N" for c in word)


def allowed_edits(asked: str, match: int) -> int:
    """The edits a word `asked` (folded) may be away from the beginning of a word at `match`: none
    at 100 or when `asked` has a digit. KeyError for a `match` that is none of MATCHES."""
    if match == DEFAULT_MATCH:
        return 0
    top, bottom = _SHARES[match]
    return 0 if has_digit(asked) else len(asked) * top // bottom


def fits(asked: str, word: str, match: int) -> bool:
    """Whether the word `asked` fits `word` at `match`, both folded; `asked` has at least two
    letters or digits, as every word of a search has."""
    if len(asked) < SAME_START or asked[:SAME_START] != word[:SAME_START]:
        return False
    return fits_within(asked, word, allowed_edits(asked, match))


def fits_within(asked: str, word: str, limit: int) -> bool:
    """`fits` for a `limit` that was worked out already (`allowed_edits` of `asked`), so that a search
    that tries one word asked for against many words works it out once."""
    if len(asked) < SAME_START or asked[:SAME_START] != word[:SAME_START]:
        return False
    if limit == 0:
        return word.startswith(asked)
    word = word[:len(asked) + limit]  # a longer beginning is further than that
    row = list(range(len(word) + 1))  # the edits from "" to each beginning of the word
    for i, letter in enumerate(asked, 1):
        before, row = row, [i]
        for j, other in enumerate(word, 1):
            row.append(min(before[j] + 1, row[j - 1] + 1, before[j - 1] + (letter != other)))
        if min(row) > limit:
            return False
    return min(row) <= limit
