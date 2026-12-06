"""How text is made comparable for a record search: the protocol's fold ("Record search"),
which a repository applies to the values it indexes and to the words asked alike, so that the
spellings of one name in the old and the new orthography are one word. The local server
counts the words of a search with it before anything is asked, and the page marks the values
that matched with the same rules (its mirror must give the same words for every text).

`fold(text)`: the doubt marks taken away (`__x__` and `~~x~~` keep their text, `[unreadable]`
breaks the word), then the seven steps, in their order:

1. the apostrophes ' ` ´ ’ ‘ ʼ ʹ ʻ are dropped (first: NFKD would make `´` a space and a mark);
2. Unicode NFKD, then every combining mark (categories Mn, Mc, Me) dropped;
3. lower case;
4. in a word (a run of letters and digits: categories L* and N*) that has a Cyrillic letter, the
   Latin look-alikes `i a c e o p x y k m t h b` are `і а с е о р х у к м т н в`;
5. `ѣ є э` are `е`; `і ы ѵ` are `и`; `ѳ` is `ф`; `ґ` is `г`; `ў` is `у`; `ъ ь` are dropped;
   `ß` is `ss`, `ł` is `l`, `ø` is `o`, `đ` is `d`, `æ` is `ae`;
6. every `еи` is `ии` (one pass, left to right);
7. every other character that is not a letter or a digit breaks words;

the words joined by one space. `words(query)`: the words of `fold(query)` of MIN_WORD letters
and digits or more; a search asks for 1 to MAX_WORDS of them. Pure.
"""
import re
import unicodedata

MIN_WORD, MAX_WORDS = 2, 8
APOSTROPHES = "'`´’‘ʼʹʻ"
LOOK_ALIKES = str.maketrans("iaceopxykmthb", "іасеорхукмтнв")
MERGED = str.maketrans({"ѣ": "е", "є": "е", "э": "е", "і": "и", "ы": "и", "ѵ": "и", "ѳ": "ф", "ґ": "г", "ў": "у",
                        "ъ": "", "ь": "", "ß": "ss", "ł": "l", "ø": "o", "đ": "d", "æ": "ae"})
UNCERTAIN = re.compile(r"__(.+?)__", re.DOTALL)
GUESS = re.compile(r"~~(.+?)~~", re.DOTALL)


def _letter_or_digit(c: str) -> bool:
    return unicodedata.category(c)[0] in "LN"


def _cyrillic(c: str) -> bool:
    """Whether `c`, a letter or a digit, is of the Cyrillic script (`\\p{Script=Cyrillic}`)."""
    return "CYRILLIC" in unicodedata.name(c, "")


def _runs(text: str) -> list[tuple[bool, str]]:
    """`text` cut into runs of letters and digits (True) and of anything else (False), in order."""
    runs: list[tuple[bool, str]] = []
    for c in text:
        kind = _letter_or_digit(c)
        if runs and runs[-1][0] == kind:
            runs[-1] = (kind, runs[-1][1] + c)
        else:
            runs.append((kind, c))
    return runs


def fold(text: str) -> str:
    """`text` as a record search compares it (see the module's rules)."""
    text = GUESS.sub(r"\1", UNCERTAIN.sub(r"\1", text)).replace("[unreadable]", " ")
    text = text.translate(str.maketrans("", "", APOSTROPHES))  # 1
    text = "".join(c for c in unicodedata.normalize("NFKD", text) if unicodedata.category(c)[0] != "M")  # 2
    text = text.lower()  # 3
    text = "".join(run.translate(LOOK_ALIKES) if word and any(_cyrillic(c) for c in run) else run  # 4
                   for word, run in _runs(text))
    text = text.translate(MERGED)  # 5
    text = text.replace("еи", "ии")  # 6
    return " ".join(run for word, run in _runs(text) if word)  # 7


def words(query: str) -> list[str]:
    """The words of a search text, folded, those of fewer than MIN_WORD letters and digits dropped."""
    return [word for word in fold(query).split(" ") if len(word) >= MIN_WORD]
