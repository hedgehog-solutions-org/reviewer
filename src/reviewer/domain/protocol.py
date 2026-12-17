"""Protocol versions Reviewer accepts when adding a repository."""
import re

_SUPPORTED = re.compile(r"1\.0*[1-9][0-9]*")


def is_supported_protocol(protocol) -> bool:
    """Accept protocol 1.1 and later versions of major version 1."""
    return isinstance(protocol, str) and _SUPPORTED.fullmatch(protocol) is not None
