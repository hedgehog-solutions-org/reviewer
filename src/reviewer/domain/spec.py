"""Which versions of the Genealogical Document Spec this app reads."""
import json
import re

from reviewer.version import SPEC

SPEC_MAJOR = int(SPEC.split(".")[0])
SPEC_VERSION = re.compile(r"(0|[1-9]\d*)\.(0|[1-9]\d*)")


class Unsupported(Exception):
    """The transcript follows a version of the spec this app does not read."""

    def __init__(self, found):
        self.spec = found if isinstance(found, str) else json.dumps(found, ensure_ascii=False)
        super().__init__(f"the document follows spec {self.spec}; "
                         f"this version of the app reads spec {SPEC_MAJOR}.x and earlier")


def check_spec(book) -> None:
    """Raise Unsupported unless the app reads the version of the spec a parsed transcript
    follows. As the spec asks of a reader: a major version it does not know is refused, a
    later minor version of a known one is read. A document without a `spec` key is not a
    document of the spec at all: the shape check refuses it, the validator reports it."""
    if not isinstance(book, dict) or "spec" not in book:
        return
    found = book["spec"]
    version = SPEC_VERSION.fullmatch(found) if isinstance(found, str) else None
    if not version or int(version[1]) > SPEC_MAJOR:
        raise Unsupported(found)
