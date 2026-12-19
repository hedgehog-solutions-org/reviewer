"""Downloading a book from a repository into a folder, and searching a repository, against a
fake repository on 127.0.0.1."""
import json
import os
import tempfile
import threading
import unittest
import urllib.parse
from pathlib import Path
from unittest import mock

from fake_repository import FakeRepository
from fixtures import JPEG, R1, R2, R3, FixedClock, book_copy, dump, make_settings, three_parts
from reviewer.application.downloads import Downloads
from reviewer.application.repository import RepositoryError
from reviewer.application.search_filters import SearchFilters, search_filters
from reviewer.application.syncing import Refused, Syncing
from reviewer.composition import build_accounts, build_downloads, build_session
from reviewer.domain.errors import Invalid
from reviewer.infrastructure.book_folders import FolderLookup, NewBookFolders, SyncFiles
from reviewer.infrastructure.http_repository import HttpRepository
from reviewer.vendor.gds_validate import BOOK_ORDER
from test_syncing import Proxy

OTHER = "bohdan@example.org"


class Changing:
    """A repository whose `changes` answer goes through `change` first."""

    def __init__(self, inner, change):
        self._inner, self._change = inner, change

    def __getattr__(self, name):
        method = getattr(self._inner, name)
        if name != "changes":
            return method
        return lambda *args: self._change(method(*args))


class DownloadCase(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.dir = Path(tmp.name).resolve()
        self.folder = self.dir / "Нова книга"
        self.folder.mkdir()
        self.fake = FakeRepository()
        self.address = self.fake.start()
        self.addCleanup(self.fake.stop)
        self.wrap = lambda repository: repository
        settings_path = self.dir / "config" / "settings.json"
        settings = make_settings(settings_path)
        self.accounts = build_accounts(settings, settings_path, FixedClock(),
                                       factory=lambda address: self.wrap(HttpRepository(address, timeout=5)),
                                       built_in_address=self.address)
        self.session = build_session(settings, clock=FixedClock())
        self.lock = threading.Lock()
        self.downloads = build_downloads(self.session, self.accounts, self.lock)
        self.syncing = Syncing(lambda: self.session.library, self.accounts, FixedClock(), self.lock)
        self.repo = HttpRepository(self.address, timeout=5)
        self.book = self.fake.seed(three_parts())
        self.remove_one()
        self.fake.requests.clear()

    def remove_one(self):
        """Bohdan's remove of R2, approved: the book has a removed record."""
        self.repo.request_code(OTHER)
        token = self.repo.open_session(OTHER, self.fake.code_for(OTHER), "Богдан", rules=True)["token"]
        row = next(r for r in self.repo.changes(self.book, 0, None)["records"] if r["id"] == R2)
        [taken] = self.repo.push(token, self.book, [{"kind": "remove", "record": R2, "version": row["version"]}])["results"]
        self.fake.approve(taken["suggestion"])
        self.token = token

    def files(self, folder=None) -> list[str]:
        return sorted(path.name for path in (folder or self.folder).iterdir())

    def asked(self) -> int:
        return sum(1 for r in self.fake.requests if "/changes" in r["path"])


class DownloadTest(DownloadCase):
    def test_into_an_empty_folder(self):
        path = self.downloads.download(self.address, self.book, str(self.folder))
        self.assertEqual(path, self.folder)
        self.assertEqual(self.files(), [".repository.json", f"{self.book}.json"])
        document = json.loads((self.folder / f"{self.book}.json").read_text(encoding="utf-8"))
        served = json.loads(self.fake.document_bytes(self.book))
        self.assertEqual(document, served)
        self.assertNotIn(R2, [r["id"] for p in document["parts"] for r in p["records"]])
        self.assertEqual(list(document), [key for key in BOOK_ORDER if key in document])
        self.assertEqual([p["id"] for p in document["parts"]], ["births", "marriages", "deaths"])
        state = json.loads((self.folder / ".repository.json").read_text(encoding="utf-8"))
        self.assertEqual((state["repository"], state["book"], state["revision"], state["account"]),
                         (self.address, self.book, self.fake.books[self.book].revision, None))
        self.assertEqual(state["removed"], [R2])
        self.assertNotIn("publishing", state)
        # One request: the changes, a consistent snapshot. No session is needed.
        self.assertEqual([r["path"] for r in self.fake.requests], [f"/v1/books/{self.book}/changes?since=0"])
        # The folder is open, and the most recent one.
        self.assertEqual(self.session.library.root, self.folder)
        self.assertEqual(self.session.state()["recent"][0]["path"], str(self.folder))

    def test_a_downloaded_book_has_no_local_changes_and_pulls_cleanly(self):
        self.downloads.download(self.address, self.book, str(self.folder))
        view = self.syncing.view("0")
        self.assertEqual((view["changes"], view["conflicts"], view["problems"], view["account"]), ([], [], [], None))
        content = next(r for r in self.repo.changes(self.book, 0, None)["records"] if r["id"] == R1)["content"]
        content = content | {"fields": {"child": "Дунай Володимир"}}
        [taken] = self.repo.push(self.token, self.book, [{"kind": "edit", "record": R1, "version": 1,
                                                       "content": content}])["results"]
        self.fake.approve(taken["suggestion"])
        view = self.syncing.pull("0")
        self.assertEqual(view["pulled"], {"updated": 1, "conflicts": 0, "statusReset": [],
                                         "kept": {"header": [], "parts": []}, "superseded": 0, "accepted": 0,
                                         "rejected": [], "restored": []})
        self.assertEqual((view["changes"], view["conflicts"]), ([], []))
        document = json.loads((self.folder / f"{self.book}.json").read_text(encoding="utf-8"))
        self.assertEqual(document["parts"], json.loads(self.fake.document_bytes(self.book))["parts"])

    def test_signed_in_the_state_notes_the_account_and_knows_what_is_its_own(self):
        email = "olena@example.org"
        self.accounts.request_code(self.address, email)
        self.accounts.sign_in(self.address, email, self.fake.code_for(email), "Олена", rules=True)
        own = self.fake.seed(book_copy(), uploader=email)
        self.downloads.download(self.address, own, str(self.folder))
        state = json.loads((self.folder / ".repository.json").read_text(encoding="utf-8"))
        self.assertEqual(state["account"], self.fake.account_id(email))
        [asked] = [r for r in self.fake.requests if "/changes" in r["path"]]
        self.assertTrue(asked["headers"].get("Authorization", "").startswith("Bearer "))
        self.assertEqual(self.syncing.view("0")["review"]["records"][R1]["own"], True)

    def test_at_a_record(self):
        self.downloads.download(self.address, self.book, str(self.folder), record=R1)
        self.assertEqual(self.downloads.state()["position"], {"book": "Нова книга", "record": R1})

    def test_at_a_record_the_book_does_not_have(self):
        self.downloads.download(self.address, self.book, str(self.folder), record=R2)  # removed: not in the book
        self.assertIsNone(self.downloads.state()["position"])

    def test_into_a_folder_of_scans(self):
        (self.folder / "120645240_00316.jpeg").write_bytes(JPEG)
        self.downloads.download(self.address, self.book, str(self.folder))
        self.assertEqual(self.files(), sorted([".repository.json", "120645240_00316.jpeg", f"{self.book}.json"]))
        self.assertIsNotNone(self.session.library.scan_path("0", "120645240_00316"))

    def test_into_a_folder_with_a_book(self):
        (self.folder / "t.json").write_text(dump(book_copy()), encoding="utf-8")
        with self.assertRaises(Refused) as caught:
            self.downloads.download(self.address, self.book, str(self.folder))
        self.assertEqual(caught.exception.message, "this folder already holds a book")
        self.assertEqual((self.files(), self.asked(), self.session.library), (["t.json"], 0, None))

    def test_into_a_folder_with_a_published_book(self):
        book = book_copy() | {"id": "b1"}
        (self.folder / "b1.json").write_text(dump(book), encoding="utf-8")
        with self.assertRaises(Refused):
            self.downloads.download(self.address, self.book, str(self.folder))
        self.assertEqual(self.files(), ["b1.json"])

    def test_into_a_folder_that_holds_books_beneath_it(self):
        inner = self.folder / "Метрики" / "1946"
        inner.mkdir(parents=True)
        (inner / "t.json").write_text(dump(book_copy()), encoding="utf-8")
        with self.assertRaises(Refused) as caught:
            self.downloads.download(self.address, self.book, str(self.folder))
        self.assertEqual(caught.exception.message, "this folder holds other books; choose an empty folder inside it")
        self.assertEqual((self.files(), self.asked(), self.session.library), (["Метрики"], 0, None))

    def test_into_a_folder_inside_a_books_folder(self):
        (self.folder / "t.json").write_text(dump(book_copy()), encoding="utf-8")
        inner = self.folder / "scans" / "extra"
        inner.mkdir(parents=True)
        with self.assertRaises(Refused) as caught:
            self.downloads.download(self.address, self.book, str(inner))
        self.assertEqual((caught.exception.message, caught.exception.extra),
                         ("this folder is inside another book's folder", {"folder": str(self.folder)}))
        self.assertEqual((self.files(inner), self.asked(), self.session.library), ([], 0, None))

    def test_a_book_in_the_home_folder_or_above_it_is_not_looked_for(self):
        home = self.dir / "home"
        inner = home / "Downloads" / "Книга"
        inner.mkdir(parents=True)
        (home / "t.json").write_text(dump(book_copy()), encoding="utf-8")
        (self.dir / "t.json").write_text(dump(book_copy()), encoding="utf-8")
        with mock.patch.dict(os.environ, {"HOME": str(home)}):
            self.downloads.download(self.address, self.book, str(inner))
        self.assertEqual(self.session.library.root, inner)

    def test_the_folders_beneath_are_scanned_without_the_lock(self):
        from reviewer.infrastructure.book_folders import NewBookFolders
        held = []
        original = NewBookFolders.holds_books_beneath

        def spy(folders, folder):
            held.append(self.lock.locked())
            return original(folders, folder)
        with mock.patch.object(NewBookFolders, "holds_books_beneath", spy):
            self.downloads.download(self.address, self.book, str(self.folder))
        self.assertEqual(held, [False])

    def test_a_hidden_folder_beneath_is_no_book(self):
        hidden = self.folder / ".backup"
        hidden.mkdir()
        (hidden / "t.json").write_text(dump(book_copy()), encoding="utf-8")
        self.downloads.download(self.address, self.book, str(self.folder))
        self.assertEqual(self.session.library.root, self.folder)

    def test_into_a_missing_folder(self):
        for folder in (self.dir / "gone", self.dir / "Нова книга" / "nothing.txt"):
            if folder.name.endswith(".txt"):
                folder.write_text("a file, not a folder", encoding="utf-8")
            with self.assertRaises(Invalid) as caught:
                self.downloads.download(self.address, self.book, str(folder))
            self.assertEqual(str(caught.exception), "that folder no longer exists")
        self.assertFalse((self.dir / "gone").exists())
        self.assertEqual(self.asked(), 0)

    @unittest.skipIf(os.geteuid() == 0, "root writes anywhere")
    def test_into_a_folder_that_cannot_be_written(self):
        self.folder.chmod(0o555)
        self.addCleanup(self.folder.chmod, 0o755)
        with self.assertRaises(Invalid) as caught:
            self.downloads.download(self.address, self.book, str(self.folder))
        self.assertEqual(str(caught.exception), "this folder cannot be written")
        self.assertEqual((self.files(), self.asked()), ([], 0))

    def test_a_hostile_id(self):
        for book in ("../x", "X1", "a" * 65, "a/b", ""):
            with self.assertRaises(RepositoryError) as caught:
                self.downloads.download(self.address, book, str(self.folder))
            self.assertEqual(caught.exception.code, "bad_answer")
        self.assertEqual((self.files(), self.asked()), ([], 0))
        self.assertFalse((self.dir / "x.json").exists())

    def test_an_answer_for_another_book(self):
        def other(answer):
            answer["header"]["id"] = "zzzzzzzzzz"
            return answer
        self.wrap = lambda repository: Changing(repository, other)
        with self.assertRaises(RepositoryError) as caught:
            self.downloads.download(self.address, self.book, str(self.folder))
        self.assertEqual(caught.exception.code, "bad_answer")
        self.assertEqual(self.files(), [])

    def test_an_answer_that_is_no_valid_document(self):
        def broken(answer):
            del answer["header"]["title"]
            return answer
        self.wrap = lambda repository: Changing(repository, broken)
        with self.assertRaises(RepositoryError) as caught:
            self.downloads.download(self.address, self.book, str(self.folder))
        self.assertEqual(caught.exception.code, "bad_answer")
        self.assertEqual(self.files(), [])

    def test_an_answer_of_the_wrong_shape(self):
        self.wrap = lambda repository: Changing(repository, lambda answer: answer | {"records": "none"})
        with self.assertRaises(RepositoryError):
            self.downloads.download(self.address, self.book, str(self.folder))
        self.assertEqual(self.files(), [])

    def test_an_unreachable_repository(self):
        self.fake.refuse_connections = True
        with self.assertRaises(RepositoryError):
            self.downloads.download(self.address, self.book, str(self.folder))
        self.assertEqual(self.files(), [])

    def test_an_unknown_book(self):
        with self.assertRaises(RepositoryError) as caught:
            self.downloads.download(self.address, "nosuchbook", str(self.folder))
        self.assertEqual(caught.exception.code, "not_found")
        self.assertEqual(self.files(), [])

    def test_an_unlisted_repository(self):
        with self.assertRaises(Invalid):
            self.downloads.download("https://elsewhere.example.org", self.book, str(self.folder))
        self.assertEqual(self.files(), [])

    def test_the_state_that_cannot_be_written_takes_the_transcript_with_it(self):
        class Full(SyncFiles):
            def write(self, folder, data):
                raise OSError(28, "No space left on device")
        downloads = Downloads(self.accounts, self.session, FolderLookup(), NewBookFolders(), Full(), self.lock)
        with self.assertRaises(Invalid) as caught:
            downloads.download(self.address, self.book, str(self.folder))
        self.assertEqual(str(caught.exception), "this folder cannot be written")
        self.assertEqual(self.files(), [])
        self.assertIsNone(self.session.library)

    def test_a_book_written_meanwhile_is_not_overwritten(self):
        def write(name):
            if name == "changes":
                (self.folder / "t.json").write_text(dump(book_copy()), encoding="utf-8")
        self.wrap = lambda repository: Proxy(repository, after=write)
        with self.assertRaises(Refused):
            self.downloads.download(self.address, self.book, str(self.folder))
        self.assertEqual(self.files(), ["t.json"])

    def test_the_folder_open_before_stays_open_when_it_fails(self):
        self.downloads.download(self.address, self.book, str(self.folder))
        other = self.dir / "Друга"
        other.mkdir()
        self.fake.refuse_connections = True
        with self.assertRaises(RepositoryError):
            self.downloads.download(self.address, self.book, str(other))
        self.assertEqual(self.session.library.root, self.folder)

    def test_a_file_already_at_the_book_s_name(self):
        (self.folder / f"{self.book}.json").write_text("not a book", encoding="utf-8")
        with self.assertRaises(Refused) as caught:
            self.downloads.download(self.address, self.book, str(self.folder))
        self.assertEqual((caught.exception.message, caught.exception.extra),
                         ("a file of this book's name is already in this folder", {"file": f"{self.book}.json"}))
        self.assertEqual((self.files(), self.asked()), ([f"{self.book}.json"], 0))

    def test_a_symlink_at_the_book_s_name(self):
        (self.folder / f"{self.book}.json").symlink_to(self.dir / "nowhere.json")
        with self.assertRaises(Refused):
            self.downloads.download(self.address, self.book, str(self.folder))
        self.assertFalse((self.dir / "nowhere.json").exists())

    def test_files_of_another_book(self):
        for name in (".repository.json", ".publishing.json"):
            (self.folder / name).write_text("{}", encoding="utf-8")
            with self.assertRaises(Refused) as caught:
                self.downloads.download(self.address, self.book, str(self.folder))
            self.assertEqual(caught.exception.message, "this folder holds the files of another book")
            self.assertEqual(self.files(), [name])
            (self.folder / name).unlink()
        self.assertEqual(self.asked(), 0)

    def test_an_answer_nested_too_deep(self):
        def deep(answer):
            value = "end"
            for _ in range(20000):
                value = {"x": value}
            answer["records"][0]["content"]["x-deep"] = value
            return answer
        self.wrap = lambda repository: Changing(repository, deep)
        with self.assertRaises(RepositoryError) as caught:
            self.downloads.download(self.address, self.book, str(self.folder))
        self.assertEqual(caught.exception.code, "bad_answer")
        self.assertEqual(self.files(), [])

    def test_a_lone_surrogate_in_the_answer(self):
        def surrogate(answer):
            answer["records"][0]["content"]["fields"]["child"] = "Дунай \ud800"
            return answer
        self.wrap = lambda repository: Changing(repository, surrogate)
        with self.assertRaises(RepositoryError) as caught:
            self.downloads.download(self.address, self.book, str(self.folder))
        self.assertEqual(caught.exception.code, "bad_answer")
        self.assertEqual(self.files(), [])
        self.assertIsNone(self.session.library)

    def test_any_failure_writing_the_state_from_the_answer(self):
        class Strange(SyncFiles):
            def write(self, folder, data):
                raise KeyError("something the answer made")
        downloads = Downloads(self.accounts, self.session, FolderLookup(), NewBookFolders(), Strange(), self.lock)
        with self.assertRaises(RepositoryError) as caught:
            downloads.download(self.address, self.book, str(self.folder))
        self.assertEqual(caught.exception.code, "bad_answer")
        self.assertEqual(self.files(), [])

    def test_negative_positions_and_removed_rows(self):
        def placed(answer):
            for n, entry in enumerate(answer["records"]):
                entry["position"] = -1000.5 * n  # each before the one the repository listed before it
            return answer
        self.wrap = lambda repository: Changing(repository, placed)
        self.downloads.download(self.address, self.book, str(self.folder))
        document = json.loads((self.folder / f"{self.book}.json").read_text(encoding="utf-8"))
        served = json.loads(self.fake.document_bytes(self.book))
        for mine, theirs in zip(document["parts"], served["parts"]):
            self.assertEqual([r["id"] for r in mine["records"]], [r["id"] for r in reversed(theirs["records"])])
        state = json.loads((self.folder / ".repository.json").read_text(encoding="utf-8"))
        self.assertEqual(state["removed"], [R2])
        self.assertEqual(self.syncing.view("0")["changes"], [])

    def test_opening_the_folder_failing_leaves_nothing(self):
        def refuse(path):
            raise Invalid("That folder cannot be read.")
        self.session.open = refuse
        with self.assertRaises(Invalid) as caught:
            self.downloads.download(self.address, self.book, str(self.folder))
        self.assertEqual(str(caught.exception), "That folder cannot be read.")
        self.assertEqual(self.files(), [])


class HeldTest(DownloadCase):
    """A book of a repository already in one of the recent folders: found there by its id, and
    opened there, at a record, without asking the repository."""

    def test_found_and_opened_at_a_record(self):
        self.downloads.download(self.address, self.book, str(self.folder))
        other = self.dir / "Інша"
        other.mkdir()
        (other / "t.json").write_text(dump(three_parts()), encoding="utf-8")
        self.session.open(str(other))  # another folder open now; the book's is a recent one
        self.fake.requests.clear()
        self.assertEqual(self.downloads.held(self.address, [self.book, "zzzzzzzzzz"]), [self.book])
        self.assertEqual(self.downloads.held(self.address + "/", [self.book]), [self.book])
        self.assertEqual(self.fake.requests, [])  # nothing asked of the repository
        self.downloads.open_held(self.address, self.book, R3)
        state = self.downloads.state()
        self.assertEqual((state["folder"], state["position"]["record"]), (str(self.folder), R3))
        self.assertEqual(self.fake.requests, [])

    def test_not_held(self):
        self.assertEqual(self.downloads.held(self.address, [self.book]), [])
        with self.assertRaises(Invalid):
            self.downloads.open_held(self.address, self.book, None)
        self.downloads.download(self.address, self.book, str(self.folder))
        with self.assertRaises(Invalid):  # a repository not in the list
            self.downloads.held("https://elsewhere.example.org", [self.book])
        self.downloads.open_held(self.address, self.book, "nosuchrecord")  # opens at its start
        self.assertIsNone(self.downloads.state()["position"])


class SearchTest(DownloadCase):
    def test_search(self):
        found = self.downloads.search(self.address, "  тестова ", None)
        self.assertEqual(([b["id"] for b in found["books"]], found["next"]), ([self.book], None))
        self.assertIn("q=", self.fake.requests[-1]["path"])
        self.assertEqual(self.downloads.search(self.address, "nothing like it", None), {"books": [], "next": None})

    def test_everything(self):
        self.assertEqual(len(self.downloads.search(self.address, "", None)["books"]), 1)

    def test_pages(self):
        self.fake.page_size = 1
        self.fake.seed(book_copy())
        first = self.downloads.search(self.address, "", None)
        self.assertIsNotNone(first["next"])
        second = self.downloads.search(self.address, "", first["next"])
        self.assertEqual(second["next"], None)
        self.assertNotEqual(first["books"], second["books"])

    def test_text_too_long(self):
        self.assertEqual(len(self.downloads.search(self.address, " " + "а" * 200 + " ", None)["books"]), 0)
        asked = len(self.fake.requests)
        with self.assertRaises(Invalid) as caught:
            self.downloads.search(self.address, "а" * 201, None)
        self.assertEqual(str(caught.exception), "the search text is too long")
        self.assertEqual(len(self.fake.requests), asked)

    def test_an_unlisted_repository(self):
        with self.assertRaises(Invalid):
            self.downloads.search("https://elsewhere.example.org", "", None)

    def test_an_unreachable_repository(self):
        self.fake.refuse_connections = True
        with self.assertRaises(RepositoryError):
            self.downloads.search(self.address, "", None)


class SearchFiltersTest(DownloadCase):
    """What a search asks besides its text goes to the repository as the protocol's parameters."""

    def path(self):
        return urllib.parse.unquote(self.fake.requests[-1]["path"])

    def test_a_book_search_sends_the_filters_but_no_type(self):
        filters = search_filters(90, "birth", 1900, 1946, "Дом", "ДАДнО", "164")
        found = self.downloads.search(self.address, " тестов ", None, filters)
        self.assertEqual(self.path(), "/v1/books?q=тестов&match=90&place=Дом&yearFrom=1900&yearTo=1946&archiveName=ДАДнО&reference=164")
        self.assertEqual([b["id"] for b in found["books"]], [self.book])  # the archive is found by its name alone
        found = self.downloads.search(self.address, " тестов ", None, search_filters(90, archive="ДАКО"))
        self.assertEqual(self.path(), "/v1/books?q=тестов&match=90&archiveName=ДАКО")
        self.assertEqual(found["books"], [])
        found = self.downloads.search(self.address, "бугай", None, search_filters(90, place="домоткань", reference="р-6508"))
        self.assertEqual(self.path(), "/v1/books?q=бугай&match=90&place=домоткань&reference=р-6508")
        self.assertEqual(found["books"], [])
        found = self.downloads.search(self.address, "тестав", None, search_filters(90, place="домоткань", reference="р-6508"))
        self.assertEqual([b["id"] for b in found["books"]], [self.book])

    def test_a_book_search_without_filters_sends_the_text_only(self):
        self.downloads.search(self.address, "  тестова ", None)
        self.assertEqual(self.path(), "/v1/books?q=тестова")
        self.downloads.search(self.address, "", None, SearchFilters())
        self.assertEqual(self.fake.requests[-1]["path"], "/v1/books")

    def test_a_record_search_sends_the_filters_with_the_types(self):
        filters = search_filters(75, "other,birth", 1946, 1946, "домоткань", None, "р-6508")
        found = self.downloads.search_records(self.address, " Дунай Володя ", None, filters)
        self.assertEqual(self.path(), "/v1/records?q=Дунай Володя&match=75&type=birth,other&yearFrom=1946&yearTo=1946"
                                      "&place=домоткань&reference=р-6508")
        found = self.downloads.search_records(self.address, "дунай", None, search_filters(archive="ДАДнО"))
        self.assertEqual(self.path(), "/v1/records?q=дунай&archiveName=ДАДнО")
        self.assertEqual([h["record"]["id"] for h in found["hits"]], [R1])
        self.assertEqual([h["record"]["id"] for h in found["hits"]], [R1])
        found = self.downloads.search_records(self.address, "бугай", None, search_filters(types="other"))
        self.assertEqual([h["record"]["id"] for h in found["hits"]], [R3])
        found = self.downloads.search_records(self.address, "бугай", None, search_filters(types="birth"))
        self.assertEqual(found, {"hits": [], "next": None})

    def test_a_record_search_fits_its_words_at_the_match(self):
        self.assertEqual(self.downloads.search_records(self.address, "дунаю", None)["hits"], [])
        found = self.downloads.search_records(self.address, "дунаю", None, search_filters(90))
        self.assertEqual([h["record"]["id"] for h in found["hits"]], [R1])
        self.assertEqual(self.downloads.search_records(self.address, "дануй", None, search_filters(30))["hits"], [])

    def test_a_record_search_checks_its_text_before_anything_is_asked(self):
        asked = len(self.fake.requests)
        with self.assertRaises(Invalid):
            self.downloads.search_records(self.address, "а", None, search_filters(90))
        self.assertEqual(len(self.fake.requests), asked)

    def test_places(self):
        other = book_copy()
        other["place"] = "Арциз"
        self.fake.seed(other)
        self.assertEqual(self.downloads.places(self.address, ""), {"places": [{"place": "Арциз", "books": 1},
                                                                              {"place": "Домоткань", "books": 1}]})
        self.assertEqual(self.downloads.places(self.address, "  АРЦИ "), {"places": [{"place": "Арциз", "books": 1}]})
        self.assertEqual(self.path(), "/v1/places?q=АРЦИ")

    def test_archives(self):
        other = book_copy()
        other["archive"] = {"name": "ДАХмО"}
        self.fake.seed(other)
        self.fake.seed(three_parts())
        found = self.downloads.archives(self.address)
        self.assertEqual(found, {"archives": [{"name": "ДАДнО", "books": 2}, {"name": "ДАХмО", "books": 1}]})
        self.assertEqual(self.path(), "/v1/archives")

    def test_places_and_archives_of_a_repository_that_is_not_listed_or_cannot_be_reached(self):
        with self.assertRaises(Invalid):
            self.downloads.places("https://elsewhere.example.org", "")
        with self.assertRaises(Invalid):
            self.downloads.archives("https://elsewhere.example.org")
        with self.assertRaises(Invalid) as caught:
            self.downloads.places(self.address, "а" * 201)
        self.assertEqual(str(caught.exception), "the search text is too long")
        self.fake.refuse_connections = True
        with self.assertRaises(RepositoryError):
            self.downloads.places(self.address, "")
        with self.assertRaises(RepositoryError):
            self.downloads.archives(self.address)

    def test_a_repository_s_refusal_is_passed_on(self):
        self.fake.fail_next(429, {"error": {"code": "too_many_requests", "message": "Slow down."}}, {"Retry-After": "5"})
        with self.assertRaises(RepositoryError) as caught:
            self.downloads.search(self.address, "", None, search_filters(90))
        self.assertEqual(caught.exception.code, "too_many_requests")


class CountsAnswerTest(DownloadCase):
    def test_an_answer_of_places_or_archives_is_checked(self):
        class Answering:
            def __init__(self, inner, answer):
                self.inner, self.answer = inner, answer

            def __getattr__(self, name):
                return getattr(self.inner, name)

            def places(self, q):
                return self.answer

            def archives(self):
                return self.answer

        self.wrap = lambda repository: Answering(repository, {"places": [{"place": "А", "books": 2, "x": 1}, {"place": "Б"}, 5, None],
                                                              "archives": [{"name": "В", "books": 1, "x": 1}, {"name": 3, "books": 1}]})
        self.assertEqual(self.downloads.places(self.address, ""), {"places": [{"place": "А", "books": 2}]})
        self.assertEqual(self.downloads.archives(self.address), {"archives": [{"name": "В", "books": 1}]})
        for answer in ({}, {"places": {}, "archives": "x"}, {"places": None, "archives": None}):
            self.wrap = lambda repository, answer=answer: Answering(repository, answer)
            for call in (lambda: self.downloads.places(self.address, ""), lambda: self.downloads.archives(self.address)):
                with self.assertRaises(RepositoryError) as caught:
                    call()
                self.assertEqual(caught.exception.code, "bad_answer")


if __name__ == "__main__":
    unittest.main()


class SummaryShapeTest(unittest.TestCase):
    """What a search gives the page: the protocol's BookSummary, nothing else."""

    GOOD = {"id": "k3f9x2m7qa", "title": "Метрична книга", "place": "Домоткань", "description": "Опис.",
            "archive": {"name": "ДАДнО", "fonds": "Р-6508"}, "yearFrom": 1946, "yearTo": 1946,
            "revision": 3, "records": 2, "accepted": 1, "descriptionReview": "accepted", "uploader": "Olena",
            "updatedAt": "2026-11-27T12:00:00Z"}

    def test_only_the_protocols_keys_each_of_its_kind(self):
        from reviewer.domain.summaries import book_summaries
        without_archive = {k: v for k, v in self.GOOD.items() if k != "archive"}
        entries = [self.GOOD | {"x-extra": "<b>", "status": "x", "archive": self.GOOD["archive"] | {"x": 1}}, without_archive,
                   self.GOOD | {"accepted": 2},
                   "text", None, [], {"title": "без id"}, self.GOOD | {"id": 5}, self.GOOD | {"id": ""},
                   self.GOOD | {"title": None}, self.GOOD | {"records": "2"}, self.GOOD | {"revision": True},
                   self.GOOD | {"accepted": None}, self.GOOD | {"descriptionReview": 1},
                   self.GOOD | {"archive": "ДАДнО"}, self.GOOD | {"archive": {"fonds": "1"}},
                   self.GOOD | {"archive": {"name": "ДАДнО", "file": 164}}, without_archive | {"uploader": None}]
        found = book_summaries(entries)
        self.assertEqual(found, [self.GOOD, without_archive, self.GOOD | {"accepted": 2}])


class HitShapeTest(unittest.TestCase):
    """What a record search gives the page: the protocol's RecordHit, nothing else."""

    GOOD = {"book": {"id": "k3f9x2m7qa", "title": "Метрична книга", "place": "Домоткань", "yearFrom": 1946, "yearTo": 1946},
            "part": {"id": "births", "title": "Народження"}, "record": {"id": "aaaaaaaaaa01", "year": 1946},
            "values": [{"key": "child", "label": "Дитина", "value": "Дунай"}], "review": "accepted",
            "last": {"at": "2026-11-27T12:00:00Z", "by": "Марія", "action": "approved"}}
    WRITER = {"at": "2026-11-26T12:00:00Z", "by": "Олена", "action": "created"}

    def test_the_last_line_and_the_written_line_keep_their_address(self):
        from reviewer.domain.summaries import record_hits
        last = self.GOOD["last"] | {"email": "maria@example.org"}
        written = self.WRITER | {"email": "olena@example.org"}
        found = record_hits([self.GOOD | {"last": last | {"x": 1}, "written": written | {"x": 1}, "x-extra": 1},
                             self.GOOD | {"last": last | {"email": 5}, "written": self.WRITER}])
        self.assertEqual(found, [self.GOOD | {"last": last, "written": written},
                                 self.GOOD | {"last": self.GOOD["last"], "written": self.WRITER}])

    def test_a_written_line_that_is_not_one_is_left_out_and_a_hit_without_one_is_kept(self):
        from reviewer.domain.summaries import record_hits
        found = record_hits([self.GOOD, self.GOOD | {"written": "Олена"}, self.GOOD | {"written": {"at": "x"}},
                             self.GOOD | {"last": {"at": "x"}}])
        self.assertEqual(found, [self.GOOD] * 3)


class SearchAnswerTest(DownloadCase):
    def test_a_search_answer_is_checked(self):
        class Answering:
            def __init__(self, inner, books):
                self.inner, self.books = inner, books

            def __getattr__(self, name):
                return getattr(self.inner, name)

            def search(self, query, cursor):
                return {"books": self.books, "next": None}

        good = SummaryShapeTest.GOOD
        self.wrap = lambda repository: Answering(repository, [good | {"x-extra": 1}, {"id": 5}, "x"])
        self.assertEqual(self.downloads.search(self.address, "", None), {"books": [SummaryShapeTest.GOOD], "next": None})
        self.wrap = lambda repository: Answering(repository, {"id": "k3f9x2m7qa"})
        with self.assertRaises(RepositoryError) as caught:
            self.downloads.search(self.address, "", None)
        self.assertEqual(caught.exception.code, "bad_answer")
