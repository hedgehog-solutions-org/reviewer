"""Publishing a local book to a repository, the duplicate check before it, and finishing a
publication that was cut short, against a fake repository on 127.0.0.1."""
import json
import os
import tempfile
import unittest
from pathlib import Path

from fake_repository import FakeRepository
from fixtures import R1, FixedClock, book_copy, dump, make_settings
from reviewer.application.accounts import SignInNeeded
from reviewer.application.library import Library
from reviewer.application.publishing import NotNoted, NotValid, finish_locally
from reviewer.application.repository import RepositoryError
from reviewer.application.syncing import Refused, Syncing
from reviewer.composition import build_accounts, build_session
from reviewer.domain.errors import Invalid
from reviewer.domain.sync import SyncState
from reviewer.infrastructure.book_folders import DoneFiles, ScanFiles, SyncFiles, TranscriptFiles, find_books
from reviewer.infrastructure.http_repository import HttpRepository
from test_syncing import Proxy

EMAIL = "olena@example.org"


class FailingWrites(SyncFiles):
    """A sync file whose writes numbered in `failing` (1 is the first) fail, as a full disk
    would make them."""

    def __init__(self):
        self.failing: set[int] = set()
        self.count = 0

    def write(self, folder, data):
        self.count += 1
        if self.count in self.failing:
            raise OSError(28, "No space left on device")
        super().write(folder, data)


class FailingRename(TranscriptFiles):
    """Transcripts whose next rename is refused, as a locked file would refuse it."""

    fail = False

    def rename(self, folder, new_name):
        if self.fail:
            self.fail = False
            raise PermissionError(13, "Permission denied")
        super().rename(folder, new_name)


def unreachable(name):
    if name == "changes":
        raise RepositoryError("unreachable", "no connection")


class PublishingCase(unittest.TestCase):
    """A local book, t.json, in `self.folder`; Olena signed in to the fake, which is the
    built-in repository."""

    def document(self) -> dict:
        return book_copy()

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.dir = Path(tmp.name).resolve()
        self.root = self.dir / "books"
        self.folder = self.root / "Книга"
        self.folder.mkdir(parents=True)
        (self.folder / "t.json").write_text(dump(self.document()), encoding="utf-8")
        self.fake = FakeRepository()
        self.address = self.fake.start()
        self.addCleanup(self.fake.stop)
        self.wrap = lambda repository: repository
        self.settings_path = self.dir / "config" / "settings.json"
        self.accounts = build_accounts(make_settings(self.settings_path), self.settings_path, FixedClock(),
                                       factory=lambda address: self.wrap(HttpRepository(address, timeout=5)),
                                       built_in_address=self.address)
        self.repo = HttpRepository(self.address, timeout=5)
        self.sign_in()
        self.open()

    def open(self):
        self.sync_files = FailingWrites()
        self.transcripts = FailingRename(self.root, FixedClock().stamp)
        self.library = Library(self.transcripts, DoneFiles(), ScanFiles(), FixedClock(), self.sync_files)
        self.syncing = Syncing(lambda: self.library, self.accounts, FixedClock())

    def sign_in(self):
        self.accounts.request_code(self.address, EMAIL)
        self.accounts.sign_in(self.address, EMAIL, self.fake.code_for(EMAIL), "Олена", True, rules=True)

    def files(self) -> list[str]:
        return sorted(path.name for path in self.folder.iterdir())

    def state(self) -> dict:
        return json.loads((self.folder / ".repository.json").read_text(encoding="utf-8"))

    def transcript(self, name) -> dict:
        return json.loads((self.folder / name).read_text(encoding="utf-8"))

    def publications(self) -> int:
        return sum(1 for r in self.fake.requests if r["method"] == "POST" and r["path"] == "/v1/books")

    def assert_finished(self, book_id):
        self.assertNotIn("t.json", self.files())
        self.assertEqual(self.transcript(f"{book_id}.json")["id"], book_id)
        state = self.state()
        self.assertNotIn("publishing", state)
        olena = self.fake.account_id(EMAIL)
        self.assertEqual((state["book"], state["revision"], state["account"]), (book_id, 1, olena))
        # Every item waits, and is the publisher's.
        self.assertEqual({(r["review"], r["author"]["id"]) for r in state["records"].values()}, {("waiting", olena)})
        self.assertEqual((state["description"]["review"], state["description"]["author"]["id"]), ("waiting", olena))
        self.assertEqual(sorted(state["records"]), sorted(r["id"] for r in book_copy()["parts"][0]["records"]))
        self.assertEqual(self.publications(), 1)
        self.assertEqual(list(self.fake.books), [book_id])


class DuplicatesTest(PublishingCase):
    def test_a_book_of_the_same_archive_file_is_found(self):
        same = self.fake.seed(book_copy())
        other = book_copy()
        other["archive"] = other["archive"] | {"file": "165"}
        self.fake.seed(other)
        found = self.syncing.duplicates("0", self.address)
        self.assertEqual([b["id"] for b in found["books"]], [same])
        [asked] = [r for r in self.fake.requests if r["path"].startswith("/v1/books?")]
        self.assertIn("archive=", asked["path"])
        self.assertIn("file=164", asked["path"])

    def test_none_found(self):
        other = book_copy()
        other["archive"] = {"name": "ЦДІАК"}
        self.fake.seed(other)
        self.assertEqual(self.syncing.duplicates("0", self.address), {"books": []})

    def test_only_the_keys_the_document_has_are_asked(self):
        book = book_copy()
        book["archive"] = {"name": "ДАДнО", "fonds": "Р-6508"}
        (self.folder / "t.json").write_text(dump(book), encoding="utf-8")
        self.fake.seed(book)
        self.fake.seed(book_copy())  # it has an inventory and a file: not the same archive file
        self.assertEqual(len(self.syncing.duplicates("0", self.address)["books"]), 1)
        [asked] = [r for r in self.fake.requests if r["path"].startswith("/v1/books?")]
        self.assertNotIn("inventory=", asked["path"])

    def test_a_book_without_an_archive_asks_nothing(self):
        book = book_copy()
        del book["archive"]
        (self.folder / "t.json").write_text(dump(book), encoding="utf-8")
        before = len(self.fake.requests)
        self.assertEqual(self.syncing.duplicates("0", self.address), {"books": []})
        self.assertEqual(len(self.fake.requests), before)

    def test_pages_are_followed(self):
        self.fake.page_size = 2
        for _ in range(5):
            self.fake.seed(book_copy())
        self.assertEqual(len(self.syncing.duplicates("0", self.address)["books"]), 5)

    def test_at_most_200(self):
        self.fake.page_size = 150
        for _ in range(230):
            self.fake.seed(book_copy())
        self.assertEqual(len(self.syncing.duplicates("0", self.address)["books"]), 200)
        self.assertEqual(sum(1 for r in self.fake.requests if r["path"].startswith("/v1/books?")), 2)

    def test_an_unlisted_repository(self):
        with self.assertRaises(Invalid):
            self.syncing.duplicates("0", "https://elsewhere.example.org")


class PublishTest(PublishingCase):
    def test_publish(self):
        sent = (self.folder / "t.json").read_bytes()
        view = self.syncing.publish("0", self.address)
        [book_id] = self.fake.books
        self.assertEqual(view["published"], {"id": book_id, "finished": True})
        self.assertEqual((view["repository"]["address"], view["revision"], view["account"]["id"]),
                         (self.address, 1, self.fake.account_id(EMAIL)))
        self.assertEqual({(r["state"], r["own"]) for r in view["review"]["records"].values()}, {("waiting", True)})
        self.assertEqual(view["progress"], {"records": 2, "accepted": 0})
        self.assertEqual((view["changes"], view["problems"], view["canPush"]), ([], [], False))
        self.assertNotIn("publishing", view)
        self.assert_finished(book_id)
        [request] = [r for r in self.fake.requests if r["path"] == "/v1/books" and r["method"] == "POST"]
        self.assertEqual(request["body"], sent)  # the file's own bytes
        # The document is the one published, with the issued id in it.
        published = self.transcript(f"{book_id}.json")
        self.assertEqual(published, book_copy() | {"id": book_id})
        self.assertEqual(self.library.transcript_name("0"), f"{book_id}.json")
        self.assertEqual(self.files(), [".backup", ".repository.json", f"{book_id}.json"])

    def test_a_book_too_big_to_publish_at_once_is_refused_before_anything_is_sent(self):
        book = book_copy()
        book["parts"][0]["records"] = [{"id": f"rec{n:05d}", "type": "birth", "year": 1946, "scans": [],
                                        "fields": {"child": f"Запис {n}"}} for n in range(6001)]
        (self.folder / "t.json").write_text(dump(book), encoding="utf-8")
        with self.assertRaises(Invalid) as caught:
            self.syncing.publish("0", self.address)
        self.assertIn("6,000 records", str(caught.exception))
        self.assertEqual((self.files(), self.publications()), (["t.json"], 0))

    def test_the_open_library_goes_on_with_the_new_name(self):
        self.syncing.publish("0", self.address)
        book, version = self.library.load("0")
        self.library.save_value("0", version, R1, "fields.child", "Дунай Володимир")
        self.assertEqual(len(self.syncing.view("0")["changes"]), 1)
        self.assertEqual(self.library.list_books()[0]["repository"]["revision"], 1)

    def test_a_second_publish_is_refused(self):
        self.syncing.publish("0", self.address)
        with self.assertRaises(Refused) as caught:
            self.syncing.publish("0", self.address)
        self.assertEqual(caught.exception.message, "this book already belongs to a repository")
        self.assertEqual(self.publications(), 1)

    def test_an_invalid_book_is_refused_with_its_problems(self):
        book = book_copy()
        del book["title"]
        (self.folder / "t.json").write_text(dump(book), encoding="utf-8")
        before = self.files(), (self.folder / "t.json").read_bytes()
        with self.assertRaises(NotValid) as caught:
            self.syncing.publish("0", self.address)
        self.assertTrue(caught.exception.problems)
        self.assertEqual((self.files(), (self.folder / "t.json").read_bytes()), before)
        self.assertEqual(self.publications(), 0)

    def test_a_published_file_without_a_state_is_refused(self):
        (self.folder / "t.json").rename(self.folder / "b1.json")
        self.open()
        with self.assertRaises(Refused) as caught:
            self.syncing.publish("0", self.address)
        self.assertEqual(caught.exception.message, "only a book whose transcript is t.json can be published")
        self.assertEqual(self.publications(), 0)

    def test_without_a_session(self):
        self.accounts.forget(self.address)
        with self.assertRaises(SignInNeeded):
            self.syncing.publish("0", self.address)
        self.assertEqual((self.files(), self.publications()), (["t.json"], 0))

    def test_a_refused_publication_changes_nothing(self):
        self.fake.fail_next(422, {"error": {"code": "invalid_document", "message": "No.", "problems": ["bad"]}})
        with self.assertRaises(RepositoryError) as caught:
            self.syncing.publish("0", self.address)
        self.assertEqual(caught.exception.code, "invalid_document")
        self.assertEqual(self.files(), ["t.json"])
        self.assertEqual(self.transcript("t.json"), book_copy())

    def test_an_unreachable_repository_changes_nothing_but_the_marker(self):
        self.fake.refuse_connections = True
        with self.assertRaises(RepositoryError):
            self.syncing.publish("0", self.address)
        self.assertEqual(self.files(), [".publishing.json", "t.json"])  # it may have arrived

    def test_an_unlisted_repository(self):
        with self.assertRaises(Invalid):
            self.syncing.publish("0", "https://elsewhere.example.org")
        self.assertEqual(self.files(), ["t.json"])

    def test_an_edit_made_meanwhile_becomes_a_local_change(self):
        def edit(name):
            if name == "publish":
                book = book_copy()
                book["parts"][0]["records"][0]["fields"]["child"] = "Змінено під час публікації"
                (self.folder / "t.json").write_text(dump(book), encoding="utf-8")
        self.wrap = lambda repository: Proxy(repository, after=edit)
        view = self.syncing.publish("0", self.address)
        [book_id] = self.fake.books
        self.assertEqual(view["published"], {"id": book_id, "finished": True})
        self.assert_finished(book_id)
        document = self.transcript(f"{book_id}.json")
        self.assertEqual(document["parts"][0]["records"][0]["fields"]["child"], "Змінено під час публікації")
        self.assertEqual([(c["kind"], c["record"], c["state"]) for c in view["changes"]], [("edit", R1, "local")])
        self.assertEqual(view["conflicts"], [])


class CutShortTest(PublishingCase):
    """The repository took the book, and a later step failed: the link to the book is never
    lost, a retry never publishes it twice, and finishing completes it."""

    def test_changes_unreachable(self):
        self.wrap = lambda repository: Proxy(repository, before=unreachable)
        view = self.syncing.publish("0", self.address)
        [book_id] = self.fake.books
        self.assertEqual(view["published"], {"id": book_id, "finished": False})
        self.assertEqual((view["changes"], view["canPush"], view["publishing"]), ([], False, True))
        self.assertEqual(self.files(), [".repository.json", "t.json"])
        self.assertEqual(self.transcript("t.json"), book_copy())  # nothing local is done yet
        state = self.state()
        self.assertEqual((state["book"], state["revision"], state["account"], state["publishing"]["id"],
                          state["records"], state["parts"], state["header"]),
                         (book_id, 1, self.fake.account_id(EMAIL), "b1", {}, [], {}))
        self.assertEqual(len(state["publishing"]["sha256"]), 64)
        with self.assertRaises(Refused):
            self.syncing.publish("0", self.address)
        with self.assertRaises(Invalid):
            self.syncing.undo("0", record=R1)  # with no base, nothing is a change to undo
        self.assertEqual(self.transcript("t.json"), book_copy())
        with self.assertRaises(RepositoryError):
            self.syncing.pull("0")  # it finishes first, and still cannot
        self.assertEqual(self.publications(), 1)
        self.wrap = lambda repository: repository
        view = self.syncing.pull("0")
        self.assert_finished(book_id)
        self.assertEqual((view["changes"], view["conflicts"]), ([], []))
        self.assertNotIn("publishing", view)

    def test_changes_unreachable_then_a_check_then_a_pull(self):
        """A check only asks: the publication is finished by the next pull (or push), which the
        page follows by reading the book again."""
        self.wrap = lambda repository: Proxy(repository, before=unreachable)
        self.syncing.publish("0", self.address)
        [book_id] = self.fake.books
        self.wrap = lambda repository: repository
        files = sorted(p.name for p in self.folder.iterdir())
        before = {name: (self.folder / name).read_bytes() for name in files}
        asked = len(self.fake.requests)
        view = self.syncing.check("0")
        self.assertEqual((view["incoming"], view["publishing"]), (None, True))
        self.assertEqual({name: (self.folder / name).read_bytes() for name in files}, before)
        self.assertEqual(sorted(p.name for p in self.folder.iterdir()), files)
        self.assertEqual(len(self.fake.requests), asked)
        view = self.syncing.pull("0")
        self.assertEqual(view["changes"], [])
        self.assert_finished(book_id)

    def test_changes_unreachable_then_a_push(self):
        self.wrap = lambda repository: Proxy(repository, before=unreachable)
        self.syncing.publish("0", self.address)
        [book_id] = self.fake.books
        self.wrap = lambda repository: repository
        self.syncing.push("0")
        self.assert_finished(book_id)

    def test_the_rename_refused(self):
        self.transcripts.fail = True
        view = self.syncing.publish("0", self.address)
        [book_id] = self.fake.books
        self.assertEqual(view["published"], {"id": book_id, "finished": False})
        self.assertEqual(view["changes"], [])
        self.assertEqual(sorted(self.files()), [".backup", ".repository.json", "t.json"])
        self.assertEqual(self.transcript("t.json")["id"], book_id)
        state = self.state()
        self.assertTrue(state["publishing"])
        self.assertEqual(len(state["records"]), 2)  # the base was taken
        with self.assertRaises(Refused):
            self.syncing.publish("0", self.address)
        self.syncing.pull("0")
        self.assert_finished(book_id)

    def test_the_rename_refused_then_the_folder_opened(self):
        self.transcripts.fail = True
        self.syncing.publish("0", self.address)
        [book_id] = self.fake.books
        session = build_session(make_settings(self.settings_path), clock=FixedClock(), accounts=self.accounts)
        session.open(str(self.root))
        self.assert_finished(book_id)
        self.assertEqual(session.library.transcript_name("0"), f"{book_id}.json")

    def test_the_last_state_write_failing(self):
        self.sync_files.failing = {2}
        view = self.syncing.publish("0", self.address)
        [book_id] = self.fake.books
        self.assertEqual(view["published"], {"id": book_id, "finished": False})
        self.assertEqual(self.transcript(f"{book_id}.json")["id"], book_id)  # renamed, the base not noted
        self.assertTrue(self.state()["publishing"])
        self.assertEqual(self.state()["records"], {})
        with self.assertRaises(Refused):
            self.syncing.publish("0", self.address)
        self.syncing.pull("0")
        self.assert_finished(book_id)

    def test_the_first_state_write_failing(self):
        self.sync_files.failing = {1}
        view = self.syncing.publish("0", self.address)
        [book_id] = self.fake.books
        self.assertEqual(view["published"], {"id": book_id, "finished": True})
        self.assert_finished(book_id)

    def test_no_state_can_be_written(self):
        self.sync_files.failing = {1, 2}
        with self.assertRaises(NotNoted) as caught:
            self.syncing.publish("0", self.address)
        [book_id] = self.fake.books
        self.assertEqual(caught.exception.details["id"], book_id)
        self.assertEqual(caught.exception.details["repository"], self.address)
        self.assertEqual(caught.exception.message, NotNoted.MESSAGE)
        # Publishing it again notes it, and asks the repository for nothing new.
        view = self.syncing.publish("0", self.address)
        self.assertEqual(view["published"], {"id": book_id, "finished": True})
        self.assert_finished(book_id)

    def test_finishing_twice_does_nothing_more(self):
        self.transcripts.fail = True
        self.syncing.publish("0", self.address)
        [book_id] = self.fake.books
        self.syncing.pull("0")
        before = self.files(), self.state()
        finish_locally(self.library, lambda address: True)
        self.syncing.pull("0")
        self.assertEqual((self.files(), self.state()), before)
        self.assert_finished(book_id)


class RemovedWhileCutShortTest(PublishingCase):
    """The repository took the book and then removed it before this copy finished publishing:
    the removal is said, once, and the book can be kept as a local one."""

    def cut_short_then_removed(self) -> str:
        self.wrap = lambda repository: Proxy(repository, before=unreachable)
        self.syncing.publish("0", self.address)
        self.wrap = lambda repository: repository
        [book_id] = self.fake.books
        self.fake.remove_book(book_id, "Дублікат.")
        return book_id

    def test_a_pull_says_it_and_asks_no_more(self):
        self.cut_short_then_removed()
        view = self.syncing.pull("0")
        self.assertEqual(view["bookRemoved"], {"note": "Дублікат."})
        asked = len(self.fake.requests)
        self.assertEqual(self.syncing.pull("0")["bookRemoved"], {"note": "Дублікат."})
        self.assertEqual(self.syncing.push("0")["bookRemoved"], {"note": "Дублікат."})
        self.assertEqual(self.syncing.check("0")["bookRemoved"], {"note": "Дублікат."})
        self.assertEqual(len(self.fake.requests), asked)  # removed: nothing is finished, nothing asked
        view = self.syncing.keep_local("0")
        self.assertEqual((view["repository"], self.files()), (None, [".repository.removed.json", "t.json"]))
        self.assertEqual(self.transcript("t.json"), book_copy())

    def test_a_push_says_it(self):
        self.cut_short_then_removed()
        self.assertEqual(self.syncing.push("0")["bookRemoved"], {"note": "Дублікат."})
        self.assertEqual(self.state()["bookRemoved"], {"note": "Дублікат."})

    def test_a_history_answered_410_says_it_too(self):
        self.syncing.publish("0", self.address)
        [book_id] = self.fake.books
        self.fake.remove_book(book_id, "Ні.")
        with self.assertRaises(RepositoryError) as raised:
            self.syncing.history("0", description=True)
        self.assertEqual(raised.exception.code, "book_removed")
        self.assertEqual(self.syncing.view("0")["bookRemoved"], {"note": "Ні."})


class OpeningTest(PublishingCase):
    """A folder opened with a publication not finished: what needs no repository is done."""

    def setUp(self):
        super().setUp()
        self.book = self.fake.seed(book_copy(), uploader=EMAIL)
        state = SyncState(self.address, self.book, 1, {}, [],
                          extra={"publishing": {"id": "b1", "sha256": None}})
        (self.folder / ".repository.json").write_text(dump(state.to_dict()), encoding="utf-8")
        self.fake.requests.clear()

    def test_the_local_part_is_done_on_open_without_the_network(self):
        session = build_session(make_settings(self.settings_path), clock=FixedClock(), accounts=self.accounts)
        session.open(str(self.root))
        self.assertEqual(self.fake.requests, [])
        self.assertEqual(self.transcript(f"{self.book}.json")["id"], self.book)
        self.assertNotIn("t.json", self.files())
        self.assertTrue(self.state()["publishing"])  # the base is still to be taken
        self.assertEqual(session.library.list_books()[0]["repository"]["address"], self.address)

    def test_then_a_pull_takes_the_base(self):
        finish_locally(self.library, lambda address: True)
        self.syncing.pull("0")
        self.assertNotIn("publishing", self.state())
        self.assertEqual(len(self.state()["records"]), 2)
        self.assertEqual(self.syncing.view("0")["changes"], [])

    def test_a_hostile_book_id_is_not_made_a_file_name(self):
        state = self.state() | {"book": "../x"}
        (self.folder / ".repository.json").write_text(dump(state), encoding="utf-8")
        finish_locally(self.library, lambda address: True)
        self.assertEqual(sorted(p.name for p in self.root.iterdir()), ["Книга"])
        self.assertIn("t.json", self.files())


class StateRuleTest(PublishingCase):
    """Which sync state belongs to the transcript beside it."""

    def write_state(self, book, **extra):
        state = SyncState(self.address, book, 1, {}, [], extra=extra)
        (self.folder / ".repository.json").write_text(dump(state.to_dict()), encoding="utf-8")

    def test_a_publication_under_way_belongs_to_the_t_json_it_was_sent_from(self):
        self.write_state("k3f9x2m7qa", publishing={"id": "b1", "sha256": None})
        self.assertEqual(self.library.sync_state("0").book, "k3f9x2m7qa")

    def test_not_to_a_t_json_of_another_id(self):
        self.write_state("k3f9x2m7qa", publishing={"id": "another", "sha256": None})
        self.assertIsNone(self.library.sync_state("0"))

    def test_without_publishing_it_is_another_book_s(self):
        self.write_state("k3f9x2m7qa")
        self.assertIsNone(self.library.sync_state("0"))

    def test_publishing_does_not_make_a_published_file_another_book_s(self):
        publish_name = self.folder / "b1.json"
        (self.folder / "t.json").rename(publish_name)
        self.write_state("k3f9x2m7qa", publishing={"id": "b1", "sha256": None})
        self.open()
        self.assertIsNone(self.library.sync_state("0"))

    def test_only_a_note_counts(self):
        for note in (True, "yes", ["b1"]):
            self.write_state("k3f9x2m7qa", publishing=note)
            self.assertIsNone(self.library.sync_state("0"))



def taken_then_lost(name):
    """The repository stored the book, and its answer never came."""
    if name == "publish":
        raise RepositoryError("unreachable", "the connection was cut")


class ShadowTest(PublishingCase):
    """A t.json made beside a published book (the transcribing tools write t.json)."""

    def setUp(self):
        super().setUp()
        self.syncing.publish("0", self.address)
        [self.book] = self.fake.books
        (self.folder / "t.json").write_text(dump(book_copy()), encoding="utf-8")
        self.stored = (self.folder / ".repository.json").read_bytes()
        self.open()

    def test_it_is_not_published_again(self):
        self.assertEqual(self.library.transcript_name("0"), "t.json")
        view = self.syncing.view("0")
        self.assertEqual((view["repository"], view["shadowed"]), (None, f"{self.book}.json"))
        with self.assertRaises(Refused) as caught:
            self.syncing.publish("0", self.address)
        self.assertEqual((caught.exception.message, caught.exception.extra),
                         ("this folder already holds a published book",
                          {"code": "already_published", "file": f"{self.book}.json"}))
        self.assertEqual(list(self.fake.books), [self.book])
        self.assertEqual(self.publications(), 1)
        self.assertEqual((self.folder / ".repository.json").read_bytes(), self.stored)
        self.assertEqual(self.transcript(f"{self.book}.json")["id"], self.book)

    def test_the_state_of_another_book_is_never_replaced(self):
        other = SyncState(self.address, "zzzzzzzzzz", 1, {}, [],
                          extra={"publishing": {"id": "b1", "sha256": None}})
        with self.assertRaises(Invalid):
            self.library.save_sync_state("0", other)
        self.assertEqual((self.folder / ".repository.json").read_bytes(), self.stored)

    def test_a_published_file_beside_without_a_state(self):
        (self.folder / ".repository.json").unlink()
        with self.assertRaises(Refused) as caught:
            self.syncing.publish("0", self.address)
        self.assertEqual(caught.exception.extra, {"code": "already_published", "file": f"{self.book}.json"})
        self.assertEqual(self.publications(), 1)

    def test_a_local_book_is_shadowed_by_nothing(self):
        (self.folder / ".repository.json").unlink()
        (self.folder / f"{self.book}.json").unlink()
        self.assertIsNone(self.syncing.view("0")["shadowed"])


class UnknownOutcomeTest(PublishingCase):
    """The repository may have stored the book and its answer was lost."""

    def lose_the_answer(self):
        self.wrap = lambda repository: Proxy(repository, after=taken_then_lost)
        with self.assertRaises(RepositoryError):
            self.syncing.publish("0", self.address)
        self.wrap = lambda repository: repository
        [self.book] = self.fake.books

    def mark(self) -> dict:
        return json.loads((self.folder / ".publishing.json").read_text(encoding="utf-8"))

    def test_a_marker_is_kept_and_no_state_written(self):
        self.lose_the_answer()
        self.assertEqual(self.files(), [".publishing.json", "t.json"])
        [(address, entry)] = self.mark().items()
        self.assertEqual((address, len(entry["sha256"]), entry["original"]), (self.address, 64, "b1"))
        self.assertIn("startedAt", entry)

    def test_publishing_again_lists_what_it_could_be_and_sends_nothing(self):
        self.lose_the_answer()
        with self.assertRaises(Refused) as caught:
            self.syncing.publish("0", self.address)
        self.assertEqual((caught.exception.message, caught.exception.extra["code"]),
                         ("an earlier publication of this book may have reached the repository", "publication_unknown"))
        self.assertEqual([b["id"] for b in caught.exception.extra["books"]], [self.book])
        self.assertEqual(self.publications(), 1)

    def test_adopt_links_the_book(self):
        self.lose_the_answer()
        view = self.syncing.adopt("0", self.address, self.book)
        self.assertEqual(view["published"], {"id": self.book, "finished": True})
        self.assert_finished(self.book)
        self.assertNotIn(".publishing.json", self.files())
        self.assertEqual((view["changes"], view["review"]["description"]["own"]), ([], True))

    def test_force_publishes_a_second(self):
        self.lose_the_answer()
        view = self.syncing.publish("0", self.address, force=True)
        self.assertEqual(len(self.fake.books), 2)
        self.assertTrue(view["published"]["finished"])
        self.assertNotIn(".publishing.json", self.files())

    def test_an_answer_with_no_reply_at_all_keeps_the_marker(self):
        self.fake.fail_next(503)
        with self.assertRaises(RepositoryError):
            self.syncing.publish("0", self.address)
        self.assertIn(".publishing.json", self.files())

    def test_closed_for_a_while_nothing_was_stored(self):
        self.fake.fail_next(503, {"error": {"code": "unavailable", "message": "Closed for a while."}},
                            {"Retry-After": "600"})
        with self.assertRaises(RepositoryError) as caught:
            self.syncing.publish("0", self.address)
        self.assertEqual((caught.exception.code, caught.exception.extra), ("unavailable", {"retryAfter": 600}))
        self.assertEqual(self.files(), ["t.json"])
        self.assertTrue(self.syncing.publish("0", self.address)["published"]["finished"])  # no question asked

    def test_a_connection_never_made_stored_nothing(self):
        def never(name):
            if name == "publish":
                raise RepositoryError("unreachable", "The repository cannot be reached.", sent=False)
        self.wrap = lambda repository: Proxy(repository, before=never)
        with self.assertRaises(RepositoryError):
            self.syncing.publish("0", self.address)
        self.assertEqual((self.files(), self.publications()), (["t.json"], 0))

    def test_a_refused_publication_leaves_no_marker(self):
        self.fake.fail_next(422, {"error": {"code": "invalid_document", "message": "No.", "problems": ["bad"]}})
        with self.assertRaises(RepositoryError):
            self.syncing.publish("0", self.address)
        self.assertEqual(self.files(), ["t.json"])

    def test_a_marker_of_another_repository_does_not_stop_it(self):
        (self.folder / ".publishing.json").write_text(dump({"repository": "https://elsewhere.example.org",
                                                            "startedAt": "x", "sha256": "0" * 64}), encoding="utf-8")
        self.assertTrue(self.syncing.publish("0", self.address)["published"]["finished"])  # not a marker of ours
        self.assertNotIn(".publishing.json", self.files())

    def test_an_unreadable_marker_is_an_outcome_not_known(self):
        (self.folder / ".publishing.json").write_text("{not json", encoding="utf-8")
        with self.assertRaises(Refused) as caught:
            self.syncing.publish("0", self.address)
        self.assertEqual((caught.exception.message, caught.exception.extra),
                         ("an earlier publication of this book may have reached the repository",
                          {"code": "publication_unknown", "address": self.address,
                           "name": "Hedgehog Solutions Repository", "books": [], "listed": True}))
        self.assertEqual((self.publications(), self.files()), (0, [".publishing.json", "t.json"]))
        self.assertTrue(self.syncing.publish("0", self.address, force=True)["published"]["finished"])
        self.assertEqual(self.publications(), 1)
        self.assertNotIn(".publishing.json", self.files())

    def test_a_marker_that_is_not_an_object_is_unreadable_too(self):
        (self.folder / ".publishing.json").write_text("[]", encoding="utf-8")
        with self.assertRaises(Refused):
            self.syncing.publish("0", self.address)
        self.assertEqual(self.publications(), 0)

    def test_the_marker_is_neither_a_transcript_nor_a_state(self):
        self.lose_the_answer()
        self.assertEqual(self.library.list_books()[0]["repository"], None)
        self.assertIsNone(self.library.sync_state("0"))
        (self.folder / "t.json").unlink()
        self.assertEqual(find_books(self.root), [])

    def test_adopting_a_book_that_differs(self):
        other = book_copy()
        other["parts"][0]["records"][0]["fields"]["child"] = "Хтось інший"
        stranger = self.fake.seed(other)
        with self.assertRaises(Refused) as caught:
            self.syncing.adopt("0", self.address, stranger)
        self.assertEqual((caught.exception.message, caught.exception.extra),
                         ("that book is not this one", {"code": "not_the_same"}))
        self.assertEqual(self.files(), ["t.json"])

    def test_adopting_a_book_someone_else_uploaded(self):
        theirs = self.fake.seed(book_copy())
        view = self.syncing.adopt("0", self.address, theirs)
        self.assertEqual(view["review"]["description"], {"state": "waiting", "author": "Seed", "own": False})
        self.assertEqual(self.state()["account"], self.fake.account_id(EMAIL))  # a signed-in adopt takes the account
        self.assertTrue((self.folder / f"{theirs}.json").is_file())

    def test_adopting_needs_a_session(self):
        theirs = self.fake.seed(book_copy())
        self.accounts.forget(self.address)
        with self.assertRaises(SignInNeeded):
            self.syncing.adopt("0", self.address, theirs)


class FolderTest(PublishingCase):
    @unittest.skipIf(os.geteuid() == 0, "root writes anywhere")
    def test_a_folder_that_cannot_be_written_sends_nothing(self):
        self.folder.chmod(0o555)
        self.addCleanup(self.folder.chmod, 0o755)
        for _ in range(2):  # and after a restart
            with self.assertRaises(Invalid) as caught:
                self.syncing.publish("0", self.address)
            self.assertEqual(str(caught.exception), "this folder cannot be written")
            self.open()
        self.assertEqual(self.publications(), 0)

    @unittest.skipIf(os.geteuid() == 0, "root writes anywhere")
    def test_a_folder_made_read_only_while_publishing_through_a_restart(self):
        def lock_it(name):
            if name == "publish":
                self.folder.chmod(0o555)
        self.addCleanup(self.folder.chmod, 0o755)
        self.wrap = lambda repository: Proxy(repository, after=lock_it)
        with self.assertRaises(NotNoted):
            self.syncing.publish("0", self.address)
        self.wrap = lambda repository: repository
        [book_id] = self.fake.books
        self.folder.chmod(0o755)
        self.open()  # a restart: what was kept in memory is gone, the marker is not
        with self.assertRaises(Refused) as caught:
            self.syncing.publish("0", self.address)
        self.assertEqual(caught.exception.extra["code"], "publication_unknown")
        self.syncing.adopt("0", self.address, book_id)
        self.assert_finished(book_id)

    def test_two_publishes_at_once(self):
        seen = []

        def again(name):
            if name == "publish" and not seen:
                seen.append(True)
                with self.assertRaises(Refused) as caught:
                    self.syncing.publish("0", self.address)
                seen.append(caught.exception.message)
        self.wrap = lambda repository: Proxy(repository, before=again)
        self.syncing.publish("0", self.address)
        self.assertEqual(seen, [True, "another pull or push of this book is still running"])
        self.assertEqual(self.publications(), 1)


class MoreFinishingTest(PublishingCase):
    def cut_short(self):
        self.wrap = lambda repository: Proxy(repository, before=unreachable)
        self.syncing.publish("0", self.address)
        self.wrap = lambda repository: repository

    def test_a_check_while_busy_answers_the_view(self):
        self.cut_short()
        folder = self.library.folders[0]
        with self.syncing._only(folder):
            view = self.syncing.check("0")
        self.assertEqual((view["incoming"], view["publishing"]), (None, True))

    def test_a_repository_no_longer_listed(self):
        unlisted = SyncState("https://elsewhere.example.org", "k3f9x2m7qa", 1, {}, [],
                             extra={"publishing": {"id": "b1", "sha256": None}})
        (self.folder / ".repository.json").write_text(dump(unlisted.to_dict()), encoding="utf-8")
        with self.assertRaises(Refused) as caught:
            self.syncing.pull("0")
        self.assertEqual((caught.exception.message, caught.exception.extra),
                         ("this book's repository is not in your list: add it again",
                          {"address": "https://elsewhere.example.org"}))
        session = build_session(make_settings(self.settings_path), clock=FixedClock(), accounts=self.accounts)
        session.open(str(self.root))
        self.assertEqual(self.transcript("t.json")["id"], "b1")  # not finished for an unlisted one

    def test_finishing_what_is_finished_writes_nothing(self):
        self.transcripts.fail = True
        self.syncing.publish("0", self.address)
        self.syncing.pull("0")
        writes = self.sync_files.count
        finish_locally(self.library, lambda address: True)
        self.syncing.view("0")
        self.assertEqual(self.sync_files.count, writes)

    def test_finishing_locally_rewrites_no_state_that_stays_the_same(self):
        self.cut_short()
        writes = self.sync_files.count
        finish_locally(self.library, lambda address: True)
        finish_locally(self.library, lambda address: True)
        self.assertNotIn("t.json", self.files())  # renamed; the state says the same as before
        self.assertEqual(self.sync_files.count, writes)


class SameCursorTest(PublishingCase):
    def test_a_repeated_cursor_and_at_most_five_pages(self):
        for _ in range(15):
            self.fake.seed(book_copy())
        self.fake.page_size = 2
        self.assertEqual(len(self.syncing.duplicates("0", self.address)["books"]), 10)
        self.fake.requests.clear()

        class Stuck:
            def __init__(self, inner):
                self._inner = inner

            def __getattr__(self, name):
                method = getattr(self._inner, name)
                if name != "search":
                    return method
                return lambda query, cursor: method(query, None) | {"next": "the-same"}
        self.wrap = Stuck
        self.assertEqual(len(self.syncing.duplicates("0", self.address)["books"]), 2)  # the repeated page left out
        self.assertEqual(sum(1 for r in self.fake.requests if r["path"].startswith("/v1/books?")), 2)



class UnreadableLinkTest(PublishingCase):
    """A sync file this app cannot read beside a t.json: a damaged link, or a newer app's."""

    CONTENTS = (dump({"format": 2, "repository": "https://repo.example.org", "book": "k3f9x2m7qa"}),
                '{"format": 1, "repository": "https://repo.exa', "", "[]")

    def test_it_is_never_published_over(self):
        for text in self.CONTENTS:
            with self.subTest(text=text[:20]):
                (self.folder / ".repository.json").write_text(text, encoding="utf-8")
                before = (self.folder / ".repository.json").read_bytes()
                with self.assertRaises(Refused) as caught:
                    self.syncing.publish("0", self.address)
                self.assertEqual((caught.exception.message, caught.exception.extra),
                                 ("this folder holds a link to a repository that this app cannot read",
                                  {"code": "unreadable_link"}))
                self.assertEqual((self.folder / ".repository.json").read_bytes(), before)
                view = self.syncing.view("0")
                self.assertEqual((view["repository"], view["unreadableLink"]), (None, True))
                for action in (lambda: self.syncing.pull("0"), lambda: self.syncing.push("0"),
                               lambda: self.syncing.check("0")):
                    with self.assertRaises(Refused) as refused:
                        action()
                    self.assertEqual(refused.exception.extra, {"code": "unreadable_link"})
        self.assertEqual(self.publications(), 0)

    def test_no_writer_replaces_it(self):
        (self.folder / ".repository.json").write_text(self.CONTENTS[0], encoding="utf-8")
        state = SyncState(self.address, "b1", 1, {}, [], extra={})
        for write in (self.library.save_sync_state, self.library.note_publication):
            with self.assertRaises(Invalid):
                write("0", state)
        self.assertEqual((self.folder / ".repository.json").read_text(encoding="utf-8"), self.CONTENTS[0])

    def test_a_local_book_has_no_unreadable_link(self):
        self.assertFalse(self.syncing.view("0")["unreadableLink"])
        self.syncing.publish("0", self.address)
        self.assertFalse(self.syncing.view("0")["unreadableLink"])


class TwoRepositoriesTest(PublishingCase):
    """A marker entry for each repository whose answer was lost."""

    def setUp(self):
        super().setUp()
        self.other = FakeRepository()
        self.other.name = "Second Repository"
        self.second = self.other.start()
        self.addCleanup(self.other.stop)
        self.accounts.add(self.second)
        self.accounts.request_code(self.second, EMAIL)
        self.accounts.sign_in(self.second, EMAIL, self.other.code_for(EMAIL), "Олена", True, rules=True)

    def mark(self) -> dict:
        return json.loads((self.folder / ".publishing.json").read_text(encoding="utf-8"))

    def write_marks(self, *addresses):
        (self.folder / ".publishing.json").write_text(dump({address: {"startedAt": "2026-11-28T00:00:00+00:00",
                                                                       "sha256": "0" * 64, "original": "b1"}
                                                             for address in addresses}), encoding="utf-8")

    def test_a_then_b_then_a(self):
        def lost(name):
            if name == "publish":
                raise RepositoryError("unreachable", "the connection was cut")
        self.wrap = lambda repository: Proxy(repository, after=lost) if repository.address == self.address else repository
        with self.assertRaises(RepositoryError):
            self.syncing.publish("0", self.address)
        self.wrap = lambda repository: repository
        [book] = self.fake.books
        with self.assertRaises(Refused) as caught:
            self.syncing.publish("0", self.second)
        extra = caught.exception.extra
        self.assertEqual((extra["code"], extra["address"], extra["name"], extra["listed"]),
                         ("publication_unknown", self.address, "Hedgehog Solutions Repository", True))
        self.assertEqual([b["id"] for b in extra["books"]], [book])
        self.assertEqual(self.other.books, {})
        with self.assertRaises(Refused):
            self.syncing.publish("0", self.address)
        self.assertEqual(list(self.fake.books), [book])
        self.assertEqual(list(self.mark()), [self.address])

    def test_force_clears_only_its_own_entry(self):
        self.write_marks(self.address, self.second)
        with self.assertRaises(Refused) as caught:
            self.syncing.publish("0", self.address, force=True)
        self.assertEqual(caught.exception.extra["address"], self.second)
        self.assertEqual(list(self.mark()), [self.second])
        self.assertEqual(self.fake.books, {})
        self.syncing.publish("0", self.second, force=True)
        self.assertEqual(len(self.other.books), 1)
        self.assertNotIn(".publishing.json", self.files())

    def test_an_entry_of_a_repository_no_longer_listed(self):
        gone = "https://gone.example.org"
        self.write_marks(gone)
        with self.assertRaises(Refused) as caught:
            self.syncing.publish("0", self.second)
        self.assertEqual(caught.exception.extra, {"code": "publication_unknown", "address": gone, "name": None,
                                                  "books": [], "listed": False})
        # The person's word to publish to a listed repository clears what no listed one can settle.
        self.write_marks(gone, self.address)
        with self.assertRaises(Refused) as caught:
            self.syncing.publish("0", self.second, force=True)
        self.assertEqual(caught.exception.extra["address"], self.address)
        self.assertEqual(list(self.mark()), [self.address])

    def test_force_to_a_listed_one_clears_an_unlisted_entry(self):
        self.write_marks("https://gone.example.org")
        self.assertTrue(self.syncing.publish("0", self.second, force=True)["published"]["finished"])
        self.assertNotIn(".publishing.json", self.files())

    def test_an_early_refusal_leaves_the_entries(self):
        self.write_marks(self.address, self.second)
        before = (self.folder / ".publishing.json").read_bytes()
        self.accounts.forget(self.address)
        with self.assertRaises(SignInNeeded):
            self.syncing.publish("0", self.address, force=True)
        self.assertEqual((self.folder / ".publishing.json").read_bytes(), before)

    def test_a_refusal_removes_only_its_entry(self):
        self.write_marks(self.second)
        self.syncing.publish("0", self.second, force=True)  # B settled; its entry gone
        self.assertNotIn(".publishing.json", self.files())


class StaleMarkTest(PublishingCase):
    """A marker entry left by a crash after the state's first note."""

    def setUp(self):
        super().setUp()
        self.syncing.publish("0", self.address)
        [self.book] = self.fake.books
        (self.folder / ".publishing.json").write_text(dump({self.address: {"startedAt": "x", "sha256": "0" * 64,
                                                                            "original": "b1"}}), encoding="utf-8")

    def test_the_view_removes_it(self):
        self.syncing.view("0")
        self.assertNotIn(".publishing.json", self.files())

    def test_opening_the_folder_removes_it(self):
        session = build_session(make_settings(self.settings_path), clock=FixedClock(), accounts=self.accounts)
        session.open(str(self.root))
        self.assertNotIn(".publishing.json", self.files())

    def test_finishing_removes_it(self):
        state = self.state() | {"publishing": {"id": "b1", "sha256": None}}
        (self.folder / ".repository.json").write_text(dump(state), encoding="utf-8")
        self.library.rename_transcript("0", "t.json")
        self.syncing._publishing.finish(self.library, "0")
        self.assertNotIn(".publishing.json", self.files())


class AdoptPartsTest(PublishingCase):
    def test_a_part_defined_otherwise_is_not_the_same(self):
        other = book_copy()
        other["parts"][0]["title"] = "Народження (інша назва)"
        theirs = self.fake.seed(other)
        with self.assertRaises(Refused) as caught:
            self.syncing.adopt("0", self.address, theirs)
        self.assertEqual(caught.exception.extra, {"code": "not_the_same"})

    def test_a_status_that_differs_becomes_a_local_change(self):
        other = book_copy()
        other["parts"][0]["status"] = "done"
        theirs = self.fake.seed(other)
        view = self.syncing.adopt("0", self.address, theirs)
        self.assertEqual([c["kind"] for c in view["changes"]], ["status"])


if __name__ == "__main__":
    unittest.main()
