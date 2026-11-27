"""Test fixtures shared by the tests: books, and the app put together with a fixed clock."""
import copy
import json
from pathlib import Path

from reviewer.composition import build_session, load_settings, open_library

R1, R2, R3, B2 = "aaaaaaaaaa01", "aaaaaaaaaa02", "cccccccccc01", "bbbbbbbbbb01"

BOOK = {
    "spec": "1.0",
    "id": "b1",
    "place": "Домоткань",
    "archive": {"name": "ДАДнО", "fonds": "Р-6508", "inventory": "14", "file": "164"},
    "title": "Тестова книга",
    "description": "Книга для перевірок.",
    "yearFrom": 1946,
    "yearTo": 1946,
    "authors": [{"name": "Olena Example", "email": "olena@example.org"}],
    "license": "CC-BY-4.0",
    "createdAt": "2026-11-20",
    "updatedAt": "2026-11-21",
    "parts": [
        {
            "id": "births",
            "title": "Народження",
            "status": "draft",
            "fields": [
                {"key": "child", "label": {"uk": "Дитина", "en": "Child"}},
                {"key": "father", "label": {"uk": "Батько", "en": "Father"}},
                {"key": "notes", "label": {"uk": "Примітки", "en": "Notes"}},
            ],
            "records": [
                {
                    "id": R1,
                    "type": "birth",
                    "year": 1946,
                    "no": "1",
                    "date": "11.01.1946",
                    "scans": ["120645240_00316"],
                    "fields": {"child": "Дунай __Володя__", "notes": "~~Сират~~ [unreadable]"},
                },
                {
                    "id": R2,
                    "type": "birth",
                    "year": 1946,
                    "no": "2",
                    "scans": [],
                    "fields": {"child": "Стадник Виктор"},
                },
            ],
        },
    ],
}

TODAY = "2026-12-01"


class FixedClock:
    """Always the same day, so that the dates written into a transcript are known."""

    def today(self) -> str:
        return TODAY

    def stamp(self) -> str:
        return "20261201-120000"


def open_books(root: Path):
    """The Library of the books under `root`, on disk, on the fixed day."""
    return open_library(root, FixedClock())


def make_settings(path: Path):
    """Settings kept in the file at `path`."""
    return load_settings(path)


def make_session(settings_path: Path, desktop: bool = False):
    return build_session(make_settings(settings_path), desktop=desktop, clock=FixedClock())


JPEG = b"\xff\xd8\xff\xe0fake-jpeg"
PNG = b"\x89PNG fake"


def dump(book: dict) -> str:
    return json.dumps(book, ensure_ascii=False, indent=2) + "\n"


def make_tree(root: Path) -> Path:
    """Two books under root: 'Книга 1946' (3 issues, one jpeg scan) and 'інше/b2' (clean, one png)."""
    first = root / "Книга 1946"
    first.mkdir()
    (first / "t.json").write_text(dump(BOOK), encoding="utf-8")
    (first / "120645240_00316.jpeg").write_bytes(JPEG)

    second = root / "інше" / "b2"
    second.mkdir(parents=True)
    book = book_copy()
    book["title"] = "Друга книга"
    book["parts"][0]["records"] = [{"id": B2, "type": "other", "year": 1946, "scans": ["page 1"],
                                    "fields": {"child": "Запис"}}]
    (second / "t.json").write_text(dump(book), encoding="utf-8")
    (second / "page 1.png").write_bytes(PNG)
    (second / "120645240_00316.jpeg").write_bytes(JPEG + b"-other-book")
    return first


def book_copy() -> dict:
    return copy.deepcopy(BOOK)


def three_parts() -> dict:
    """BOOK with two more parts: marriages (its own years, a key the app does not know,
    one record with no type and no year, one issue) and deaths (no records)."""
    book = book_copy()
    book["parts"] += [
        {
            "id": "marriages",
            "title": "Шлюби",
            "yearFrom": 1946,
            "yearTo": 1946,
            "status": "draft",
            "fields": [
                {"key": "groom", "label": {"uk": "Наречений", "en": "Groom"}},
                {"key": "bride", "label": {"uk": "Наречена", "en": "Bride"}},
            ],
            "records": [{"id": R3, "no": "5", "scans": [], "fields": {"groom": "Бугай Иван", "bride": "__Анна__"}}],
            "x-pages": "40-52",
        },
        {
            "id": "deaths",
            "title": "Смерті",
            "status": "draft",
            "fields": [
                {"key": "deceased", "label": {"uk": "Померлий", "en": "Deceased"}},
                {"key": "notes", "label": {"uk": "Примітки", "en": "Notes"}},
            ],
            "records": [],
        },
    ]
    return book

