"""Doubt is marked inside a transcript's string values: __text__ uncertain, ~~text~~ a
barely legible guess, [unreadable]."""
import re

# The same regex lives in src/web/assets/ts/domain/markers.ts (MARKER); keep the two in step.
MARKER = re.compile(r"__(.+?)__|~~(.+?)~~|\[unreadable\]")


def count_issues(text: str) -> int:
    return len(MARKER.findall(text))
