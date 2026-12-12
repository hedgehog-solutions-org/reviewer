"""What the version of the protocol a repository speaks says it can do."""
import re

_VERSION = re.compile(r"1\.(\d+)")


def speaks_1_1(protocol) -> bool:
    """Whether a repository of this `protocol` (as `GET /v1` gives it) has the rules page, answers
    the messages and takes `rules` at a sign-in: 1.1 and any 1.x after it. A repository of 1.0, or
    one whose version is not known, has none of them."""
    found = _VERSION.fullmatch(protocol) if isinstance(protocol, str) else None
    return found is not None and int(found[1]) >= 1
