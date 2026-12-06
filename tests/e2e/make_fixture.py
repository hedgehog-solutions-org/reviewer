"""The books the end-to-end tests open: the tree of tests/fixtures.py, with a small valid PNG
as the one scan of every record, so that the scan viewer has an image to show.

    python3 tests/e2e/make_fixture.py <folder>

`folder` must not exist yet. Prints the path of the folder that holds the books.
"""
import json
import struct
import sys
import zlib
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "src"))
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from fixtures import dump, make_tree  # noqa: E402


def png(width: int = 8, height: int = 8, grey: int = 200) -> bytes:
    """A grey picture of `width` x `height` pixels, as a PNG."""
    def chunk(kind: bytes, data: bytes) -> bytes:
        body = kind + data
        return struct.pack(">I", len(data)) + body + struct.pack(">I", zlib.crc32(body))

    rows = b"".join(b"\x00" + bytes([grey]) * width for _ in range(height))
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 0, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(rows)) + chunk(b"IEND", b""))


# A second part for the first book, so that a part can be folded beside the one being edited.
DEATHS = {
    "id": "deaths",
    "title": "Смерті",
    "status": "draft",
    "fields": [{"key": "deceased", "label": {"uk": "Померлий", "en": "Deceased"}}],
    "records": [{"id": "dddddddddd01", "type": "death", "year": 1946, "no": "1", "scans": [],
                 "fields": {"deceased": "Коваль Петро"}}],
}


def make_fixture(root: Path) -> Path:
    """Build the books under `root`, the first with a second part, and give each record the
    scan `<record id>.png`."""
    root.mkdir(parents=True)
    first = make_tree(root) / "t.json"
    book = json.loads(first.read_text(encoding="utf-8"))
    book["parts"].append(DEATHS)
    first.write_text(dump(book), encoding="utf-8")
    for transcript in root.rglob("t.json"):
        for scan in transcript.parent.iterdir():
            if scan.suffix.lower() in {".jpeg", ".png"}:
                scan.unlink()
        book = json.loads(transcript.read_text(encoding="utf-8"))
        for part in book["parts"]:
            for record in part["records"]:
                record["scans"] = [record["id"]]
                (transcript.parent / f"{record['id']}.png").write_bytes(png())
        transcript.write_text(dump(book), encoding="utf-8")
    return root


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    print(make_fixture(Path(sys.argv[1])))
