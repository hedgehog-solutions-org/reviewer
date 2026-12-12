"""Pulling, pushing, undoing and resolving one book, against a fake repository on 127.0.0.1 that
reviews each record, part status and description."""
import copy
import hashlib
import json
import re
import tempfile
import threading
import time
import unittest
from pathlib import Path
from unittest import mock

from fake_repository import FakeRepository
from fixtures import R1, R2, R3, TODAY, FixedClock, book_copy, dump, make_settings, three_parts
from reviewer.application.accounts import SignInNeeded
from reviewer.application.library import Library
from reviewer.application.publishing import first_base
from reviewer.application.repository import RepositoryError
from reviewer.application.syncing import Refused, Syncing
from reviewer.composition import build_accounts
from reviewer.domain import push as push_rules
from reviewer.domain.errors import Conflict, Invalid
from reviewer.domain.preferences import BUILT_IN_NAME
from reviewer.domain.sync import SyncState
from reviewer.infrastructure.book_folders import DoneFiles, ScanFiles, SyncFiles, TranscriptFiles
from reviewer.infrastructure.http_repository import HttpRepository

EMAIL, OTHER, MARIA = "olena@example.org", "bohdan@example.org", "maria@example.org"
NEW, NEXT = "newrecord0001", "newrecord0002"
NOTHING_HERE = {"records": [], "parts": [], "description": False}


def birth(record_id, child, year=1946, **keys) -> dict:
    return {"id": record_id, "type": "birth", "year": year, "scans": [], "fields": {"child": child}} | keys


def download(fake: FakeRepository, book: str, folder: Path, token: str | None = None, account: str | None = None) -> None:
    """What downloading does: the document and its base from changes?since=0, into `folder`."""
    pulled = first_base(fake.address, book, HttpRepository(fake.address, timeout=5).changes(book, 0, token), account)
    (folder / "t.json").write_text(dump(pulled.book), encoding="utf-8")
    (folder / ".repository.json").write_text(dump(pulled.state.to_dict()), encoding="utf-8")


class Proxy:
    """A repository that hands every request to `inner`, calling `before(name)` first and
    `after(name)` once it answered: the way a test makes something happen in mid-request."""

    def __init__(self, inner, before=None, after=None):
        self._inner, self._before, self._after = inner, before, after

    def __getattr__(self, name):
        method = getattr(self._inner, name)

        def call(*args):
            if self._before:
                self._before(name)
            answer = method(*args)
            if self._after:
                self._after(name)
            return answer
        return call


class FailingOnce(SyncFiles):
    """A sync file whose next write fails, as a full disk would make it."""

    def __init__(self):
        self.fail = False

    def write(self, folder, data):
        if self.fail:
            self.fail = False
            raise OSError(28, "No space left on device")
        super().write(folder, data)


class SyncCase(unittest.TestCase):
    """A book downloaded from the fake into `self.folder`, a Library over it, and the Syncing
    under test. The book is the seed account's ("Seed"), so Olena's changes of it are
    suggestions; with `own` Olena published it, signed in, and her changes go in at once."""

    own = False

    def document(self) -> dict:
        return book_copy()

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.dir = Path(tmp.name).resolve()
        self.root = self.dir / "books"
        self.folder = self.root / "Книга"
        self.folder.mkdir(parents=True)
        self.fake = FakeRepository()
        self.address = self.fake.start()
        self.addCleanup(self.fake.stop)
        self.timeout = 5.0
        self.wrap = lambda repository: repository
        settings_path = self.dir / "config" / "settings.json"
        self.accounts = build_accounts(make_settings(settings_path), settings_path, FixedClock(),
                                       factory=lambda address: self.wrap(HttpRepository(address, timeout=self.timeout)),
                                       built_in_address=self.address)
        self.repo = HttpRepository(self.address, timeout=5)
        if self.own:
            self.sign_in()
        self.book = self.fake.seed(self.document(), uploader=EMAIL if self.own else None)
        self.download()
        self.sync_files = FailingOnce()
        self.library = Library(TranscriptFiles(self.root, FixedClock().stamp), DoneFiles(), ScanFiles(), FixedClock(),
                               self.sync_files, self.signed_in_id)
        self.syncing = Syncing(lambda: self.library, self.accounts, FixedClock())

    def download(self):
        if self.own:
            download(self.fake, self.book, self.folder, self.accounts.token(self.address), self.olena())
        else:
            download(self.fake, self.book, self.folder)

    # Who does what

    def signed_in_id(self, address: str) -> str | None:
        account = self.accounts.signed_in(address)
        return account["id"] if account else None

    def sign_in(self):
        self.accounts.request_code(self.address, EMAIL)
        self.accounts.sign_in(self.address, EMAIL, self.fake.code_for(EMAIL), "Олена", True, rules=True)

    def olena(self) -> str:
        return self.fake.account_id(EMAIL)

    def other(self) -> str:
        """A session of another contributor, Bohdan."""
        self.repo.request_code(OTHER)
        return self.repo.open_session(OTHER, self.fake.code_for(OTHER), "Богдан", True, rules=True)["token"]

    def maria(self) -> str:
        """A moderator, Maria, as the fake's helpers name her: her e-mail."""
        self.repo.request_code(MARIA)
        self.repo.open_session(MARIA, self.fake.code_for(MARIA), "Марія", True, rules=True)
        self.fake.set_role(MARIA, "moderator")
        return MARIA

    def served(self, record_id) -> tuple[dict, int]:
        row = next(r for r in self.repo.changes(self.book, 0, None)["records"] if r["id"] == record_id)
        return row.get("content"), row["version"]

    def approved(self, *inputs) -> None:
        """Bohdan's changes, each a suggestion, approved one by one."""
        token = self.other()
        for result in self.repo.push(token, self.book, list(inputs))["results"]:
            self.fake.approve(result["suggestion"])

    def their_edit(self, record_id, child) -> dict:
        content, version = self.served(record_id)
        content = copy.deepcopy(content)
        content["fields"]["child"] = child
        return {"kind": "edit", "record": record_id, "version": version, "content": content}

    def their_remove(self, record_id) -> dict:
        return {"kind": "remove", "record": record_id, "version": self.served(record_id)[1]}

    def pushes(self) -> list[list[dict]]:
        """The inputs of every push the fake was sent, in order."""
        return [json.loads(r["body"])["changes"] for r in self.fake.requests
                if r["method"] == "POST" and r["path"].endswith("/changes") and r["body"]]

    # The files

    def doc(self) -> dict:
        return json.loads((self.folder / "t.json").read_text(encoding="utf-8"))

    def state(self) -> SyncState:
        return SyncState.from_dict(json.loads((self.folder / ".repository.json").read_text(encoding="utf-8")))

    def files(self) -> tuple[str, str]:
        return ((self.folder / "t.json").read_text(encoding="utf-8"),
                (self.folder / ".repository.json").read_text(encoding="utf-8"))

    def but_unconfirmed(self, files: tuple[str, str]) -> tuple[str, dict]:
        """The files with what the state notes of unanswered inputs left out."""
        state = json.loads(files[1])
        state.pop("unconfirmed", None)
        return files[0], state

    def write_doc(self, book: dict) -> None:
        (self.folder / "t.json").write_text(dump(book), encoding="utf-8")
        time.sleep(0.01)  # the version is the file's time: let a later write show

    def edit(self, record_id, value, key="child") -> None:
        _, version = self.library.load("0")
        self.library.save_value("0", version, record_id, f"fields.{key}", value)

    def records(self, index=0) -> list[dict]:
        return self.doc()["parts"][index]["records"]

    def waiting(self) -> list:
        return [s for s in self.fake.suggestions.values() if s.status == "waiting"]

    def row(self, record_id):
        return self.fake.books[self.book].rows[record_id]


class ViewTest(SyncCase):
    def test_a_book_as_downloaded(self):
        state = self.state()
        seed = {"state": "waiting", "author": "Seed", "own": False}
        self.assertEqual(self.syncing.view("0"), {
            "repository": {"address": self.address, "name": BUILT_IN_NAME}, "revision": 1, "incoming": None,
            "changes": [], "conflicts": [], "canPush": False, "signedIn": False, "problems": [], "needsPull": False,
            "elsewhere": 0, "withdrawals": 0, "shadowed": None, "unreadableLink": False,
            "progress": {"records": 2, "accepted": 0}, "account": None,
            "review": {"records": {R1: seed, R2: seed}, "parts": {}, "description": seed},
            "last": {"records": {R1: state.records[R1].review.last, R2: state.records[R2].review.last},
                     "parts": {"births": state.statuses["births"].last}, "description": state.description.last},
            "written": {"records": {R1: state.records[R1].review.written, R2: state.records[R2].review.written},
                        "parts": {"births": state.statuses["births"].written}, "description": state.description.written},
            "rejected": [], "bookRemoved": None, "rebasing": False, "rebaseNeedsSignIn": False,
            "throttled": None, "changedHere": NOTHING_HERE, "pullCutShort": False})
        self.assertEqual(state.records[R1].review.last["action"], "created")
        self.assertEqual(state.records[R1].review.last["by"], "Seed")
        self.assertEqual(state.records[R1].review.last["email"], "seed@fake.invalid")
        self.assertEqual(state.records[R1].review.written["action"], "created")

    def test_who_wrote_it_is_in_the_view_with_the_address(self):
        self.approved(self.their_edit(R1, "Їхнє"))
        self.syncing.pull("0")
        view = self.syncing.view("0")
        self.assertEqual((view["last"]["records"][R1]["action"], view["last"]["records"][R1]["by"]), ("approved", "Admin"))
        written = view["written"]["records"][R1]
        self.assertEqual((written["action"], written["by"], written["email"]), ("changed", "Богдан", "bohdan@example.org"))
        self.assertEqual(view["written"]["description"]["email"], "seed@fake.invalid")
        self.assertEqual(view["written"]["parts"]["births"]["action"], "created")

    def test_a_state_from_before_the_written_line_shows_a_last_line_only_of_who_wrote_the_text(self):
        # Downloaded before `written` was kept: an item a pull has not brought again has none. Its
        # last line stands in only when it says who wrote the text, never a moderator's accept or approval.
        path = self.folder / ".repository.json"
        data = json.loads(path.read_text(encoding="utf-8"))
        for item in [*data["records"].values(), *data["statuses"].values(), data["description"]]:
            item.pop("written", None)
        shown = {"created": True, "changed": True, "removed": True, "approved": False, "accepted": False, "rejected": False,
                 "x-later": False}
        for action, stands_in in shown.items():
            with self.subTest(action=action):
                data["records"][R1]["last"]["action"] = action
                path.write_text(dump(data), encoding="utf-8")
                state = self.state()
                view = self.syncing.view("0")
                self.assertIsNone(state.records[R1].review.written)
                found = {R1: state.records[R1].review.last} if stands_in else {}
                self.assertEqual(view["written"], {
                    "records": found | {R2: state.records[R2].review.last},
                    "parts": {"births": state.statuses["births"].last}, "description": state.description.last})
                self.assertEqual(view["last"]["records"][R1]["action"], action)

    def test_the_view_never_asks_the_repository(self):
        self.sign_in()
        self.fake.refuse_connections = True
        before = len(self.fake.requests)
        self.edit(R1, "Дунай Володимир")
        self.assertTrue(self.syncing.view("0")["canPush"])
        self.assertEqual(len(self.fake.requests), before)

    def test_a_change_with_its_title_both_sides_and_how_it_goes(self):
        self.sign_in()
        self.edit(R1, "Дунай Володимир")
        view = self.syncing.view("0")
        base = self.state().records[R1].content
        self.assertEqual(view["changes"], [{"kind": "edit", "record": R1, "part": "births", "title": "Дунай Володимир",
                                            "before": base, "after": self.records()[0], "state": "local",
                                            "goes": "suggestion", "replacesElsewhere": False, "key": f"record:{R1}", "refusal": None}])
        self.assertTrue(view["canPush"])
        self.assertTrue(view["signedIn"])
        self.assertEqual(view["account"], {"id": self.olena(), "name": "Олена"})
        self.assertEqual(view["changedHere"], {"records": [R1], "parts": [], "description": False})
        self.assertEqual(view["last"]["records"][R1], self.state().records[R1].review.last)  # the base's, always
        self.assertEqual(view["last"]["records"][R2], self.state().records[R2].review.last)

    def test_signed_out_nothing_can_be_pushed(self):
        self.edit(R1, "Дунай Володимир")
        view = self.syncing.view("0")
        self.assertEqual((len(view["changes"]), view["canPush"], view["signedIn"], view["account"]), (1, False, False, None))

    def test_a_status_change_is_titled_by_its_part(self):
        _, version = self.library.load("0")
        self.library.set_status("0", version, "births", "done")
        view = self.syncing.view("0")
        self.assertEqual(view["changes"], [
            {"kind": "status", "part": "births", "title": "Народження", "before": "draft", "after": "done",
             "state": "local", "goes": "suggestion", "replacesElsewhere": False, "key": "part:births", "refusal": None}])
        self.assertEqual(view["changedHere"], {"records": [], "parts": ["births"], "description": False})
        self.assertEqual(view["last"]["parts"], {"births": self.state().statuses["births"].last})

    def test_a_removed_record_is_titled_by_its_base(self):
        book = self.doc()
        book["parts"][0]["records"].pop(1)
        self.write_doc(book)
        change = self.syncing.view("0")["changes"][0]
        self.assertEqual((change["kind"], change["title"], "after" in change), ("remove", "Стадник Виктор", False))

    def test_a_change_that_cannot_be_pushed_says_why(self):
        self.sign_in()
        book = self.doc()
        book["parts"][0]["records"].insert(0, birth(NEW, "Новий"))
        book["parts"][0]["records"].append(birth("aaaaaaaaaa09", "Інший"))
        self.write_doc(book)
        state = self.state()
        state.removed.add("aaaaaaaaaa09")
        self.library.save_sync_state("0", state)
        view = self.syncing.view("0")
        held = {c["record"]: (c.get("held"), c.get("heldCode"), c["goes"]) for c in view["changes"]}
        self.assertEqual(held, {NEW: (None, None, "direct"),
                                "aaaaaaaaaa09": ("this id was removed from the book and cannot be used again",
                                                 "removedId", "direct")})
        self.assertTrue(view["canPush"])  # the first one can go

    def test_nothing_to_push_but_a_held_change(self):
        self.sign_in()
        book = self.doc()
        book["parts"][0]["records"].append(birth("aaaaaaaaaa09", "Інший"))
        self.write_doc(book)
        state = self.state()
        state.removed.add("aaaaaaaaaa09")
        self.library.save_sync_state("0", state)
        self.assertFalse(self.syncing.view("0")["canPush"])

    def test_problems_of_the_document_are_shown(self):
        book = self.doc()
        book["parts"][0]["records"][0]["year"] = 1950
        self.write_doc(book)
        problems = self.syncing.view("0")["problems"]
        self.assertTrue(problems)
        self.assertTrue(all(isinstance(p, str) for p in problems))

    def test_a_local_book(self):
        (self.folder / ".repository.json").unlink()
        self.assertEqual(self.syncing.view("0"), {
            "repository": None, "revision": None, "incoming": None,
            "changes": [], "conflicts": [], "canPush": False, "signedIn": False, "problems": [],
            "needsPull": False, "elsewhere": 0, "withdrawals": 0, "shadowed": None, "unreadableLink": False,
            "progress": None, "account": None, "review": {"records": {}, "parts": {}, "description": None},
            "last": {"records": {}, "parts": {}, "description": None},
            "written": {"records": {}, "parts": {}, "description": None}, "rejected": [], "bookRemoved": None,
            "rebasing": False, "rebaseNeedsSignIn": False, "throttled": None, "changedHere": NOTHING_HERE,
            "pullCutShort": False})
        for action in (lambda: self.syncing.pull("0"), lambda: self.syncing.push("0"),
                       lambda: self.syncing.check("0"), lambda: self.syncing.undo("0", record=R1),
                       lambda: self.syncing.resolve("0", R1, "mine"), lambda: self.syncing.send_again("0", R1),
                       lambda: self.syncing.keep_local("0")):
            with self.assertRaises(Refused) as refused:
                action()
            self.assertEqual((refused.exception.message, refused.exception.extra),
                             ("this book does not belong to a repository", {}))

    def test_a_repository_no_longer_in_the_list(self):
        state = self.state()
        state.repository = "https://gone.example.org"
        self.library.save_sync_state("0", state)
        view = self.syncing.view("0")
        self.assertEqual(view["repository"], {"address": "https://gone.example.org", "name": "https://gone.example.org"})
        self.assertFalse(view["canPush"])
        for action in (self.syncing.pull, self.syncing.push):
            with self.assertRaises(Refused) as refused:
                action("0")
            self.assertEqual((refused.exception.message, refused.exception.extra),
                             ("this book's repository is not in your list: add it again",
                              {"address": "https://gone.example.org"}))

    def test_an_unknown_book(self):
        with self.assertRaises(KeyError):
            self.syncing.view("7")

    def test_no_folder_open(self):
        syncing = Syncing(lambda: None, self.accounts, FixedClock())
        with self.assertRaises(Refused) as refused:
            syncing.view("0")
        self.assertEqual(refused.exception.message, "no folder open")

    def test_no_address_token_or_code_in_the_view(self):
        self.sign_in()
        self.edit(R1, "Дунай Володимир")
        text = json.dumps(self.syncing.push("0"), ensure_ascii=False)
        self.assertNotIn(self.accounts.token(self.address), text)
        # The only addresses are the repository's own, in the lines of who acted.
        self.assertNotIn("@", re.sub(r'"email": "[^"]*"', "", text))
        self.assertNotIn("olena@example.org", text)


class ManyRecordsTest(SyncCase):
    """Every card's last line comes with the view: none is asked for one at a time."""

    def document(self):
        book = book_copy()
        book["parts"][0]["records"] = [birth(f"rec{n:05d}", f"Запис {n}") for n in range(340)]
        return book

    def test_the_last_lines_of_340_records_need_no_request_of_their_own(self):
        self.fake.requests.clear()
        view = self.syncing.check("0")
        self.assertEqual([r["path"].split("?")[0].rsplit("/", 1)[-1] for r in self.fake.requests], ["changes"])
        self.assertEqual(len(view["last"]["records"]), 340)
        self.assertTrue(all(line["action"] == "created" for line in view["last"]["records"].values()))
        self.assertEqual(view["progress"], {"records": 340, "accepted": 0})
        self.fake.requests.clear()
        self.assertEqual(len(self.syncing.view("0")["last"]["records"]), 340)
        self.assertEqual(self.fake.requests, [])


class OwnLoopTest(SyncCase):
    """Olena's own book: her waiting items change in place; once a moderator accepted one, her
    change of it is a suggestion."""

    own = True

    def test_publish_edit_accept_suggest_approve(self):
        view = self.syncing.view("0")
        own = {"state": "waiting", "author": "Олена", "own": True}
        self.assertEqual((view["review"]["records"], view["review"]["description"]), ({R1: own, R2: own}, own))
        self.assertEqual(self.state().account, self.olena())

        self.edit(R1, "Дунай Володимир")
        self.assertEqual(self.syncing.view("0")["changes"][0]["goes"], "direct")
        view = self.syncing.push("0")
        self.assertEqual(view["pushed"], {"sent": 1, "applied": 1, "refused": [], "withdrawn": 0, "needsPull": False, "unknown": 0,
                                          "reread": False})
        self.assertEqual((view["changes"], view["revision"], view["needsPull"]), ([], 2, False))
        self.assertEqual(view["last"]["records"][R1]["action"], "changed")
        self.assertEqual(view["last"]["records"][R1]["by"], "Олена")
        self.assertEqual(self.waiting(), [])
        self.assertEqual(self.row(R1).content["fields"]["child"], "Дунай Володимир")

        self.fake.accept(self.book, records=[R1], by=self.maria())
        view = self.syncing.pull("0")
        self.assertEqual(view["pulled"]["accepted"], 1)
        self.assertNotIn(R1, view["review"]["records"])
        self.assertEqual(view["last"]["records"][R1], {"at": view["last"]["records"][R1]["at"], "by": "Марія",
                                                       "action": "accepted", "email": MARIA})
        self.assertEqual(view["progress"], {"records": 2, "accepted": 1})

        self.edit(R1, "Дунай Володимир Петрович")
        self.assertEqual(self.syncing.view("0")["changes"][0]["goes"], "suggestion")
        view = self.syncing.push("0")
        self.assertEqual((view["pushed"]["sent"], view["pushed"]["applied"]), (1, 0))
        self.assertEqual([c["state"] for c in view["changes"]], ["waiting"])
        [suggestion] = self.waiting()
        self.fake.approve(suggestion.id, by=MARIA)
        view = self.syncing.pull("0")
        self.assertEqual(view["changes"], [])
        self.assertEqual(self.records()[0]["fields"]["child"], "Дунай Володимир Петрович")

    def test_a_reject_comes_back_and_the_record_stays_with_its_note(self):
        self.fake.reject_items(self.book, "Не те, що на скані.", records=[R2], by=self.maria())
        view = self.syncing.pull("0")
        self.assertEqual(view["pulled"]["rejected"], [R2])
        self.assertEqual([r["id"] for r in self.records()], [R1, R2])
        self.assertEqual(view["rejected"], [{"record": R2, "title": "Стадник Виктор", "note": "Не те, що на скані."}])
        self.assertEqual(view["review"]["records"][R2], {"state": "rejected", "author": "Олена", "own": True,
                                                         "note": "Не те, що на скані."})
        self.assertEqual((view["changes"], view["progress"]), ([], {"records": 1, "accepted": 0}))

        self.edit(R2, "Стадник Віктор")
        [change] = self.syncing.view("0")["changes"]
        self.assertEqual((change["kind"], change["goes"]), ("edit", "direct"))
        view = self.syncing.push("0")
        self.assertEqual(view["pushed"]["applied"], 1)
        self.assertEqual((view["rejected"], view["changes"]), ([], []))
        self.assertEqual(view["review"]["records"][R2]["state"], "waiting")
        self.assertEqual(self.row(R2).review, "waiting")

    def test_sent_again_unchanged(self):
        self.fake.reject_items(self.book, "Ні.", records=[R2], by=self.maria())
        self.syncing.pull("0")
        view = self.syncing.send_again("0", R2)
        self.assertEqual([(c["kind"], c["record"], c["goes"]) for c in view["changes"]], [("edit", R2, "direct")])
        self.assertEqual(self.syncing.push("0")["pushed"]["applied"], 1)
        self.assertEqual((self.row(R2).review, self.row(R2).content["fields"]["child"]), ("waiting", "Стадник Виктор"))
        for record in (R1, "nothing", 5):
            with self.assertRaises(Invalid):
                self.syncing.send_again("0", record)

    def test_an_own_rejected_record_removed(self):
        self.fake.reject_items(self.book, "Дубль запису 1.", records=[R2], by=self.maria())
        self.syncing.pull("0")
        version = self.state().rejected[R2].version
        view = self.syncing.remove_rejected("0", R2)
        self.assertEqual([r["id"] for r in self.records()], [R1])
        self.assertEqual([(c["kind"], c["record"], c["goes"], c["state"]) for c in view["changes"]],
                         [("remove", R2, "direct", "local")])
        # Still listed with its note until the removal is sent.
        self.assertEqual([r["record"] for r in view["rejected"]], [R2])
        self.assertEqual(self.syncing.push("0")["pushed"]["applied"], 1)
        self.assertEqual(self.pushes()[-1], [{"kind": "remove", "record": R2, "version": version}])
        self.assertTrue(self.row(R2).removed)
        view = self.syncing.view("0")
        self.assertEqual((view["changes"], view["rejected"]), ([], []))
        self.assertIn(R2, self.state().removed)

    def test_a_removal_of_a_rejected_record_is_undone(self):
        self.fake.reject_items(self.book, "Ні.", records=[R2], by=self.maria())
        self.syncing.pull("0")
        before = self.files()[0]
        self.syncing.remove_rejected("0", R2)
        self.assertEqual(self.syncing.undo("0", record=R2)["changes"], [])
        self.assertEqual(json.loads(self.files()[0])["parts"], json.loads(before)["parts"])

    def test_only_an_own_rejected_record_is_removed_so(self):
        before = self.files()
        for record in (R1, R2, "nothing", 5):  # R1, R2: waiting, not rejected
            with self.assertRaises(Invalid):
                self.syncing.remove_rejected("0", record)
        self.assertEqual(self.files(), before)

    def test_a_rejected_record_changed_on_disk_meanwhile_is_not_removed(self):
        self.fake.reject_items(self.book, "Ні.", records=[R2], by=self.maria())
        self.syncing.pull("0")
        real = self.library.replace_document

        def changed_meanwhile(book_id, version, book):
            self.edit(R1, "Змінено на диску")
            return real(book_id, version, book)
        with mock.patch.object(self.library, "replace_document", changed_meanwhile), self.assertRaises(Conflict):
            self.syncing.remove_rejected("0", R2)
        self.assertEqual([r["id"] for r in self.records()], [R1, R2])

    def test_an_own_rejected_record_this_copy_never_had_is_fetched_and_put_back(self):
        self.fake.reject_items(self.book, "Ні.", records=[R2], by=self.maria())
        (self.folder / ".repository.json").unlink()
        (self.folder / "t.json").unlink()
        self.download()  # a copy made after the reject: the record is not in it, its text not known
        self.assertEqual([r["id"] for r in self.records()], [R1])
        self.assertIsNone(self.state().rejected[R2].content)
        view = self.syncing.pull("0")
        self.assertEqual([r["id"] for r in self.records()], [R1, R2])
        self.assertEqual(self.state().rejected[R2].content["fields"]["child"], "Стадник Виктор")
        self.assertEqual((view["changes"], [r["record"] for r in view["rejected"]]), ([], [R2]))
        asked = [r for r in self.fake.requests if "review=rejected" in r["path"]]
        self.assertTrue(asked and asked[-1]["headers"].get("Authorization"))

    def test_signed_out_an_own_rejected_record_is_still_own(self):
        self.fake.reject_items(self.book, "Ні.", records=[R2], by=self.maria())
        self.syncing.pull("0")
        self.accounts.forget(self.address)
        self.edit(R2, "Стадник Віктор")
        view = self.syncing.view("0")
        self.assertEqual(view["review"]["records"][R2]["own"], True)
        self.assertEqual(view["review"]["records"][R1], {"state": "waiting", "author": "Олена", "own": True})
        self.assertEqual([r["record"] for r in view["rejected"]], [R2])
        self.assertEqual((view["canPush"], view["changes"][0]["goes"]), (False, "direct"))

    def test_an_own_record_accepted_meanwhile_is_sent_as_a_suggestion(self):
        self.fake.accept(self.book, records=[R1])
        self.edit(R1, "Дунай Володимир")
        view = self.syncing.push("0")
        self.assertEqual((view["pushed"]["sent"], view["pushed"]["applied"]), (1, 0))
        self.assertEqual([s.kind for s in self.waiting()], ["edit"])

    def test_own_moves_go_in_at_once(self):
        book = self.doc()
        records = book["parts"][0]["records"]
        records.reverse()
        self.write_doc(book)
        [change] = self.syncing.view("0")["changes"]
        self.assertEqual((change["kind"], change["goes"]), ("moved", "direct"))
        self.assertEqual(self.syncing.push("0")["pushed"]["applied"], 1)
        served = json.loads(self.fake.document_bytes(self.book))
        self.assertEqual([r["id"] for r in served["parts"][0]["records"]], [R2, R1])
        self.assertEqual(self.syncing.view("0")["changes"], [])

    def test_a_refused_input_is_shown_on_its_change_and_the_others_go(self):
        self.edit(R1, "Дунай Володимир")
        book = self.doc()
        book["parts"][0]["records"][1]["year"] = 1990  # out of the book's years: the validator refuses it
        self.write_doc(book)
        view = self.syncing.push("0")
        pushed = view["pushed"]
        self.assertEqual((pushed["sent"], pushed["applied"]), (1, 1))
        [refused] = pushed["refused"]
        self.assertEqual((refused["kind"], refused["record"], refused["code"]), ("edit", R2, "invalid_document"))
        self.assertTrue(refused["problems"])
        self.assertEqual(self.row(R1).content["fields"]["child"], "Дунай Володимир")
        self.assertEqual([(c["record"], c["state"]) for c in view["changes"]], [(R2, "local")])
        self.assertEqual(self.records()[1]["year"], 1990)  # kept here

    def test_an_edit_made_while_the_pull_after_the_push_is_answered(self):
        self.edit(R1, "Як надіслано")
        calls = []

        def meanwhile(name):
            calls.append(name)
            if name == "changes" and "push" in calls:
                self.edit(R1, "Пізніше")
        self.wrap = lambda repository: Proxy(repository, before=meanwhile)
        view = self.syncing.push("0")
        # The pull takes what was sent as the base and leaves the document as it is: the later
        # edit is a local change against it (had the pull had to write the document, the edit
        # would have stopped it, and the next pull would have done it).
        self.assertEqual((view["pushed"]["applied"], view["pushed"]["needsPull"]), (1, False))
        self.assertEqual(self.records()[0]["fields"]["child"], "Пізніше")
        self.wrap = lambda repository: repository
        view = self.syncing.pull("0")
        self.assertEqual((view["conflicts"], view["needsPull"]), ([], False))
        self.assertEqual([(c["kind"], c["record"], c["before"]["fields"]["child"], c["after"]["fields"]["child"])
                          for c in view["changes"]], [("edit", R1, "Як надіслано", "Пізніше")])

    def test_the_description_goes_in_at_once(self):
        book = self.doc()
        book["title"] = "Виправлена назва"
        self.write_doc(book)
        view = self.syncing.view("0")
        self.assertEqual([(c["kind"], c["goes"]) for c in view["changes"]], [("description", "direct")])
        self.assertEqual(view["changedHere"], {"records": [], "parts": [], "description": True})
        self.assertEqual(view["last"]["description"], self.state().description.last)
        view = self.syncing.push("0")
        self.assertEqual((view["pushed"]["applied"], view["changes"]), (1, []))
        self.assertEqual(json.loads(self.fake.document_bytes(self.book))["title"], "Виправлена назва")
        self.assertEqual(view["last"]["description"]["action"], "changed")


class AppliedAndLostTest(SyncCase):
    """A push the repository applied whose answer, or the pull after it, was lost: nothing local
    is lost, the next pull confirms it, nothing is sent twice."""

    own = True

    def test_the_connection_refused_after_the_push_and_before_its_pull(self):
        self.edit(R1, "Дунай Володимир")
        book = self.doc()
        book["parts"][0]["records"].append(birth(NEW, "Новий"))
        self.write_doc(book)

        def drop(name):
            if name == "push":
                self.fake.refuse_connections = True
        self.wrap = lambda repository: Proxy(repository, after=drop)
        view = self.syncing.push("0")
        self.assertEqual((view["pushed"]["applied"], view["pushed"]["needsPull"], view["needsPull"]), (2, True, True))
        self.assertEqual(sorted(u["record"] for u in self.state().unconfirmed), sorted([R1, NEW]))
        self.assertEqual([(c["record"], c.get("heldCode")) for c in view["changes"]], [(R1, "awaiting"), (NEW, "awaiting")])
        self.assertEqual(view["changedHere"], NOTHING_HERE)  # sent: not changed here any more
        self.assertFalse(view["canPush"])
        self.fake.refuse_connections = False
        self.wrap = lambda repository: repository
        # Its own changes are not counted as the repository's: a pull is owed to confirm them.
        self.assertEqual((self.syncing.check("0")["incoming"], self.syncing.view("0")["needsPull"]), (None, True))
        self.assertEqual(self.syncing.push("0")["pushed"]["sent"], 0)  # nothing is sent twice
        view = self.syncing.pull("0")
        self.assertEqual((view["changes"], view["conflicts"], view["needsPull"]), ([], [], False))
        self.assertEqual(self.state().unconfirmed, [])
        self.assertEqual([r["id"] for r in self.records()], [R1, R2, NEW])
        self.assertEqual(len(self.pushes()), 1)
        self.assertEqual(sum(1 for r in self.fake.books[self.book].rows if r == NEW), 1)

    def test_the_answer_lost(self):
        self.edit(R1, "Перше")
        self.wrap = lambda repository: Proxy(repository, after=lose_the_answer)
        with self.assertRaises(RepositoryError):
            self.syncing.push("0")
        self.wrap = lambda repository: repository
        self.assertEqual([u["record"] for u in self.state().unconfirmed], [R1])
        self.edit(R1, "Друге")
        self.assertEqual(self.syncing.view("0")["changes"][0]["heldCode"], "awaiting")
        view = self.syncing.pull("0")
        self.assertEqual(view["conflicts"], [])
        self.assertEqual([(c["before"]["fields"]["child"], c["after"]["fields"]["child"]) for c in view["changes"]],
                         [("Перше", "Друге")])
        self.assertEqual(self.syncing.push("0")["pushed"]["applied"], 1)
        self.assertEqual(self.row(R1).content["fields"]["child"], "Друге")


class LoopTest(SyncCase):
    def test_edit_push_approve_pull(self):
        self.sign_in()
        self.edit(R1, "Дунай Володимир")
        view = self.syncing.push("0")
        self.assertEqual(view["pushed"], {"sent": 1, "applied": 0, "refused": [], "withdrawn": 0, "needsPull": False, "unknown": 0,
                                          "reread": True})
        self.assertEqual([c["state"] for c in view["changes"]], ["waiting"])
        self.assertFalse(view["canPush"])
        [suggestion] = self.waiting()
        self.assertEqual(self.state().suggestions[-1].id, suggestion.id)
        self.assertEqual(self.state().account, self.olena())  # a signed-in push takes the account

        self.fake.approve(suggestion.id, "Checked.")
        self.assertEqual(self.syncing.check("0")["incoming"], 1)
        self.assertEqual(self.syncing.view("0")["incoming"], 1)
        view = self.syncing.pull("0")
        self.assertEqual(view["pulled"], {"updated": 0, "conflicts": 0, "statusReset": [],
                                          "kept": {"header": [], "parts": []}, "superseded": 0, "accepted": 0,
                                          "rejected": [], "restored": []})
        self.assertEqual((view["changes"], view["incoming"], view["revision"]), ([], None, 2))
        self.assertEqual(self.records()[0]["fields"]["child"], "Дунай Володимир")
        self.assertEqual(view["last"]["records"][R1]["action"], "approved")
        self.assertEqual(self.syncing.push("0")["pushed"]["sent"], 0)

    def test_a_pull_brings_what_others_did(self):
        self.approved(self.their_edit(R2, "Стадник Віктор"))
        view = self.syncing.pull("0")
        self.assertEqual(view["pulled"]["updated"], 1)
        self.assertEqual(self.records()[1]["fields"]["child"], "Стадник Віктор")
        self.assertEqual(view["changes"], [])

    def test_a_pull_without_a_session_works(self):
        self.approved(self.their_edit(R2, "Стадник Віктор"))
        self.assertFalse(self.syncing.pull("0")["signedIn"])
        self.assertEqual((self.state().revision, self.state().account), (2, None))

    def test_a_pull_says_which_statuses_went_back(self):
        _, version = self.library.load("0")
        self.library.set_status("0", version, "births", "done")
        self.approved(self.their_edit(R2, "Стадник Віктор"))
        self.assertEqual(self.syncing.pull("0")["pulled"]["statusReset"], ["Народження"])
        self.assertEqual(self.doc()["parts"][0]["status"], "draft")

    def test_a_rejected_suggestion_whose_text_is_not_known_says_so(self):
        self.sign_in()
        self.edit(R1, "Дунай Володимир")
        self.syncing.push("0")
        self.fake.reject(self.waiting()[0].id, "Ні.")
        view = self.syncing.pull("0")
        self.assertNotIn("textUnknown", view["changes"][0])
        raw = json.loads((self.folder / ".repository.json").read_text(encoding="utf-8"))
        for suggestion in raw["suggestions"]:
            suggestion["content"] = None  # as one learnt from a lost answer: what it said is not known
        (self.folder / ".repository.json").write_text(dump(raw), encoding="utf-8")
        [change] = self.syncing.view("0")["changes"]
        self.assertEqual((change["heldCode"], change["textUnknown"]), ("rejectedSuggestion", True))
        self.assertEqual(change["held"], "this suggestion was rejected: send it again, or undo it")

    def test_a_rejected_suggestion_comes_back_with_its_note(self):
        self.sign_in()
        self.edit(R1, "Дунай Володимир")
        self.syncing.push("0")
        self.fake.reject(self.waiting()[0].id, "Not what the scan says.")
        view = self.syncing.pull("0")
        self.assertEqual([(c["state"], c.get("note")) for c in view["changes"]], [("rejected", "Not what the scan says.")])
        # Not sent again by itself: a moderator would get the same rejected text back.
        self.assertEqual(view["changes"][0]["heldCode"], "rejectedSuggestion")
        self.assertEqual(view["changes"][0]["held"], "this suggestion was rejected: change it, or send it again")
        self.assertFalse(view["canPush"])
        self.assertEqual(self.syncing.push("0")["pushed"]["sent"], 0)
        # Sent again on purpose, to contest it: it goes once, as a new suggestion.
        view = self.syncing.send_again("0", record=R1)
        self.assertNotIn("heldCode", view["changes"][0])
        self.assertTrue(view["canPush"])
        view = self.syncing.push("0")
        self.assertEqual((view["pushed"]["sent"], [c["state"] for c in view["changes"]]), (1, ["waiting"]))
        self.fake.reject(self.waiting()[0].id, "Still not.")
        view = self.syncing.pull("0")
        self.assertEqual([(c["note"], c["heldCode"]) for c in view["changes"]], [("Still not.", "rejectedSuggestion")])
        self.assertEqual(self.syncing.push("0")["pushed"]["sent"], 0)

    def test_a_rejected_status_and_description_are_held_and_sent_again_on_purpose(self):
        self.sign_in()
        book = self.doc()
        book["title"] = "Моя назва"
        book["parts"][0]["status"] = "done"
        self.write_doc(book)
        self.syncing.push("0")
        for suggestion in self.waiting():
            self.fake.reject(suggestion.id, "Ні.")
        view = self.syncing.pull("0")
        self.assertEqual([(c["kind"], c["state"], c.get("heldCode")) for c in view["changes"]],
                         [("description", "rejected", "rejectedSuggestion"), ("status", "rejected", "rejectedSuggestion")])
        with self.assertRaises(Invalid):
            self.syncing.send_again("0", record=R1)  # nothing rejected of it to send
        self.syncing.send_again("0", part="births")
        view = self.syncing.send_again("0", description=True)
        self.assertEqual([c.get("heldCode") for c in view["changes"]], [None, None])
        self.assertEqual(self.syncing.push("0")["pushed"]["sent"], 2)
        for bad in ({}, {"record": R1, "part": "births"}, {"part": "births", "description": True}):
            with self.assertRaises(Invalid):
                self.syncing.send_again("0", **bad)

    def test_undo_takes_back_sending_again(self):
        self.sign_in()
        self.edit(R1, "Дунай Володимир")
        self.syncing.push("0")
        self.fake.reject(self.waiting()[0].id, "Ні.")
        self.syncing.pull("0")
        self.syncing.send_again("0", record=R1)
        self.syncing.undo("0", record=R1)
        self.edit(R1, "Дунай Володимир")  # the same text typed again: still the rejected suggestion
        self.assertEqual(self.syncing.view("0")["changes"][0]["heldCode"], "rejectedSuggestion")

    def test_adds_go_in_at_once_and_a_remove_is_a_suggestion(self):
        self.sign_in()
        book = self.doc()
        records = book["parts"][0]["records"]
        records.insert(1, birth(NEW, "Новий"))
        records.insert(2, birth(NEXT, "Ще один"))
        records.pop()  # R2
        self.write_doc(book)
        view = self.syncing.push("0")
        self.assertEqual((view["pushed"]["sent"], view["pushed"]["applied"]), (3, 2))
        self.assertEqual([(c["kind"], c["state"]) for c in view["changes"]], [("remove", "waiting")])
        [remove] = self.waiting()
        self.fake.approve(remove.id)
        self.syncing.pull("0")
        self.assertEqual([r["id"] for r in self.records()], [R1, NEW, NEXT])
        self.assertEqual(self.syncing.view("0")["changes"], [])

    def test_a_refused_input_is_reported_and_the_rest_taken(self):
        self.sign_in()
        self.syncing.pull("0")  # the account taken
        self.edit(R1, "Дунай Володимир")
        self.edit(R2, "Стадник Віктор")
        self.approved(self.their_edit(R2, "Інакше"))
        # The pull has not happened: the edit of R2 is made against version 1.
        view = self.syncing.push("0")
        pushed = view["pushed"]
        self.assertEqual((pushed["sent"], pushed["needsPull"]), (1, True))
        self.assertEqual([(r["record"], r["code"]) for r in pushed["refused"]], [(R2, "behind")])
        self.assertTrue(pushed["refused"][0]["message"])
        self.assertEqual([(c["record"], c.get("heldCode")) for c in view["changes"]], [(R1, None), (R2, "behind")])

    def test_a_whole_push_answered_behind(self):
        self.sign_in()
        self.syncing.pull("0")
        self.edit(R1, "Дунай Володимир")
        before = self.files()
        self.fake.fail_next(409, {"error": {"code": "behind", "message": "Pull first."}})
        self.assertEqual(self.syncing.push("0")["pushed"], {"sent": 0, "applied": 0, "refused": [], "withdrawn": 0,
                                                            "needsPull": True, "unknown": 0, "reread": False})
        self.assertEqual(self.files(), before)

    def test_a_push_answered_too_many_requests_changes_nothing(self):
        self.sign_in()
        self.syncing.pull("0")
        self.edit(R1, "Дунай Володимир")
        before = self.files()
        self.fake.throttle(120)
        view = self.syncing.push("0")
        self.assertEqual(self.files(), before)
        self.assertEqual((self.state().unconfirmed, self.state().suggestions, self.waiting()), ([], [], []))
        self.assertEqual((view["throttled"], view["problems"]), ({"minutes": 2}, []))
        self.assertEqual(self.syncing.view("0")["throttled"], None)  # said by the push's answer only
        self.assertEqual((view["pushed"]["sent"], [c["state"] for c in view["changes"]]), (0, ["local"]))
        self.assertEqual(self.syncing.push("0")["pushed"]["sent"], 1)  # taken the next time

    def test_check_counts_without_writing(self):
        self.approved(self.their_edit(R2, "Стадник Віктор"), self.their_edit(R1, "Дунай"))
        before = self.files()
        view = self.syncing.check("0")
        self.assertEqual((view["incoming"], view["unreachable"]), (2, False))
        self.assertEqual(self.files(), before)
        self.assertIsNone(self.syncing.pull("0")["incoming"])

    def test_check_when_the_repository_cannot_be_reached(self):
        self.fake.refuse_connections = True
        view = self.syncing.check("0")
        self.assertEqual((view["incoming"], view["unreachable"]), (None, True))

    def test_a_pull_of_an_answer_that_is_not_the_protocols(self):
        before = self.files()
        self.fake.fail_next(200, {"revision": "x"})
        with self.assertRaises(RepositoryError) as failed:
            self.syncing.pull("0")
        self.assertEqual(failed.exception.code, "not_a_repository")
        self.assertEqual(self.files(), before)

    def test_an_answer_the_pull_cannot_take(self):
        before = self.files()
        self.fake.fail_next(200, {"revision": 0, "records": []})  # older than the base
        with self.assertRaises(RepositoryError) as failed:
            self.syncing.pull("0")
        self.assertEqual((failed.exception.code, failed.exception.message),
                         ("bad_answer", "the repository answered something this app cannot use"))
        self.assertEqual(self.files(), before)

    def test_a_push_with_nothing_to_send_still_needs_a_session(self):
        with self.assertRaises(SignInNeeded):
            self.syncing.push("0")

    def test_one_read_of_the_open_folder_per_operation(self):
        """A folder closed in the middle of an operation does not split it between two."""
        for action in (self.syncing.pull, self.syncing.check, self.syncing.view):
            given = iter([self.library])
            syncing = Syncing(lambda: next(given, None), self.accounts, FixedClock())
            action.__func__(syncing, "0")
        given = iter([self.library])
        self.sign_in()
        self.edit(R1, "Дунай Володимир")
        self.assertEqual(Syncing(lambda: next(given, None), self.accounts, FixedClock()).push("0")["pushed"]["sent"], 1)


class ConflictTest(SyncCase):
    def conflict_on_r1(self):
        self.sign_in()
        self.edit(R1, "Моє")
        self.approved(self.their_edit(R1, "Їхнє"))
        view = self.syncing.pull("0")
        self.assertEqual(view["pulled"]["conflicts"], 1)
        return view

    def test_both_sides_are_shown_and_push_waits(self):
        view = self.conflict_on_r1()
        [conflict] = view["conflicts"]
        self.assertEqual((conflict["part"], conflict["title"]), ("births", "Моє"))  # as a change is titled
        self.assertEqual((conflict["record"], conflict["mine"]["fields"]["child"], conflict["theirs"]["fields"]["child"]),
                         (R1, "Моє", "Їхнє"))
        self.assertEqual((view["changes"][0]["held"], view["changes"][0]["heldCode"]),
                         ("in conflict; resolve it first", "conflict"))
        self.assertFalse(view["canPush"])
        before = self.files()
        with self.assertRaises(Refused) as refused:
            self.syncing.push("0")
        self.assertEqual(refused.exception.message, "resolve the conflicts first")
        self.assertEqual(self.files(), before)

    def test_keeping_mine_then_pushing_it_against_the_new_version(self):
        self.conflict_on_r1()
        view = self.syncing.resolve("0", R1, "mine")
        self.assertEqual((view["conflicts"], view["canPush"]), ([], True))
        self.assertEqual(self.records()[0]["fields"]["child"], "Моє")
        self.assertEqual(self.syncing.push("0")["pushed"]["sent"], 1)
        self.fake.approve(self.waiting()[0].id)
        self.assertEqual(self.syncing.pull("0")["changes"], [])

    def test_keeping_theirs(self):
        self.conflict_on_r1()
        view = self.syncing.resolve("0", R1, "theirs")
        self.assertEqual((view["conflicts"], view["changes"]), ([], []))
        self.assertEqual(self.records()[0]["fields"]["child"], "Їхнє")
        self.assertEqual(self.state().conflicts, set())

    def test_a_record_removed_there_and_changed_here(self):
        self.edit(R2, "Моє")
        self.approved(self.their_remove(R2))
        view = self.syncing.pull("0")
        self.assertEqual(view["conflicts"], [{"record": R2, "part": "births", "title": "Моє", "mine": self.records()[1],
                                              "theirs": None}])
        theirs = self.syncing.resolve("0", R2, "theirs")
        self.assertEqual(([r["id"] for r in self.records()], theirs["conflicts"], theirs["changes"]), ([R1], [], []))

    def test_a_record_removed_there_and_kept_here(self):
        self.sign_in()
        self.edit(R2, "Моє")
        self.library.set_done("0", R2, True)
        self.approved(self.their_remove(R2))
        self.syncing.pull("0")
        self.edit(R1, "Дунай Володимир")
        view = self.syncing.resolve("0", R2, "mine")
        self.assertEqual(view["conflicts"], [])
        # Its id is gone for good: it comes back as a new record, in its place, still done.
        [kept] = [c for c in view["changes"] if c["kind"] == "add"]
        new = kept["record"]
        self.assertTrue(re.fullmatch(r"[a-z0-9]{12}", new), new)
        self.assertEqual((kept["after"]["fields"]["child"], kept["state"], "held" in kept), ("Моє", "local", False))
        self.assertEqual([r["id"] for r in self.records()], [R1, new])
        self.assertEqual(self.library.load_done("0"), [new])
        self.assertTrue(view["canPush"])
        pushed = self.syncing.push("0")["pushed"]
        self.assertEqual((pushed["sent"], pushed["applied"], pushed["refused"]), (2, 1, []))
        for suggestion in self.waiting():
            self.fake.approve(suggestion.id)
        view = self.syncing.pull("0")
        self.assertEqual((view["changes"], view["conflicts"]), ([], []))
        self.assertEqual([r["id"] for r in self.records()], [R1, new])

    def removed_there_kept_done_here(self):
        self.sign_in()
        self.edit(R2, "Моє")
        self.library.set_done("0", R2, True)
        self.approved(self.their_remove(R2))
        self.syncing.pull("0")

    def test_keeping_mine_of_a_removed_record_moves_its_done_mark(self):
        self.removed_there_kept_done_here()
        self.syncing.resolve("0", R2, "mine")
        new = self.records()[1]["id"]
        self.assertEqual(json.loads((self.folder / ".done.json").read_text(encoding="utf-8")), [new])

    def test_keeping_mine_whose_done_mark_cannot_be_written_fails_whole_and_can_be_repeated(self):
        self.removed_there_kept_done_here()
        before = self.files()
        with mock.patch.object(DoneFiles, "write", side_effect=OSError(28, "No space left on device")), \
                self.assertRaises(OSError):
            self.syncing.resolve("0", R2, "mine")
        self.assertEqual(self.files(), before)
        self.assertEqual(self.state().conflicts, {R2})
        view = self.syncing.resolve("0", R2, "mine")
        new = self.records()[1]["id"]
        self.assertNotEqual(new, R2)
        self.assertEqual((view["conflicts"], self.library.load_done("0")), ([], [new]))

    def add_taken_there(self):
        self.sign_in()
        book = self.doc()
        book["parts"][0]["records"].append(birth(NEW, "Моє"))
        self.write_doc(book)
        token = self.other()
        [taken] = self.repo.push(token, self.book, [{"kind": "add", "part": "births", "after": R2,
                                                     "content": birth(NEW, "Їхнє")}])["results"]
        self.assertIn("applied", taken)  # an add goes in at once
        view = self.syncing.pull("0")
        self.assertEqual([(c["record"], c["mine"]["fields"]["child"], c["theirs"]["fields"]["child"])
                          for c in view["conflicts"]], [(NEW, "Моє", "Їхнє")])

    def test_a_local_add_whose_id_was_taken_kept_mine(self):
        self.add_taken_there()
        view = self.syncing.resolve("0", NEW, "mine")
        self.assertEqual([(c["kind"], c["record"], c["goes"]) for c in view["changes"]], [("edit", NEW, "suggestion")])
        self.assertEqual(self.syncing.push("0")["pushed"]["sent"], 1)
        self.assertEqual(self.waiting()[0].kind, "edit")

    def test_a_local_add_whose_id_was_taken_kept_theirs(self):
        self.add_taken_there()
        view = self.syncing.resolve("0", NEW, "theirs")
        self.assertEqual((view["conflicts"], view["changes"]), ([], []))
        self.assertEqual(self.records()[-1]["fields"]["child"], "Їхнє")
        self.assertEqual(self.syncing.push("0")["pushed"]["sent"], 0)

    def removed_here_changed_there(self):
        self.sign_in()
        book = self.doc()
        book["parts"][0]["records"].pop(1)  # R2
        self.write_doc(book)
        self.approved(self.their_edit(R2, "Їхнє"))
        view = self.syncing.pull("0")
        self.assertEqual([(c["record"], c["mine"], c["theirs"]["fields"]["child"]) for c in view["conflicts"]],
                         [(R2, None, "Їхнє")])
        self.assertEqual([(c["part"], c["title"]) for c in view["conflicts"]], [("births", "Їхнє")])

    def test_removed_here_changed_there_kept_theirs(self):
        self.removed_here_changed_there()
        view = self.syncing.resolve("0", R2, "theirs")
        self.assertEqual((view["conflicts"], view["changes"]), ([], []))
        self.assertEqual([(r["id"], r["fields"]["child"]) for r in self.records()][1], (R2, "Їхнє"))

    def test_removed_here_changed_there_kept_mine(self):
        self.removed_here_changed_there()
        view = self.syncing.resolve("0", R2, "mine")
        self.assertEqual([(c["kind"], c["record"]) for c in view["changes"]], [("remove", R2)])
        self.assertEqual(self.syncing.push("0")["pushed"]["sent"], 1)
        [waiting] = self.waiting()
        self.assertEqual((waiting.kind, waiting.keys["version"]), ("remove", 2))

    def test_a_resolve_whose_state_could_not_be_written(self):
        self.conflict_on_r1()
        self.sync_files.fail = True
        with self.assertRaises(OSError):
            self.syncing.resolve("0", R1, "theirs")
        self.assertEqual(self.records()[0]["fields"]["child"], "Їхнє")  # the document first
        self.assertEqual(self.state().conflicts, {R1})
        view = self.syncing.resolve("0", R1, "theirs")  # once more: the state follows
        self.assertEqual((view["conflicts"], view["changes"]), ([], []))

    def test_an_undo_whose_state_could_not_be_written(self):
        self.conflict_on_r1()
        self.sync_files.fail = True
        with self.assertRaises(OSError):
            self.syncing.undo("0", record=R1)
        self.assertEqual(self.records()[0]["fields"]["child"], "Їхнє")
        self.assertEqual(self.syncing.resolve("0", R1, "theirs")["conflicts"], [])

    def test_resolve_refuses_what_it_cannot_do(self):
        self.conflict_on_r1()
        for record, keep in ((R1, "both"), (R2, "mine"), ("nothing", "theirs"), (R1, None)):
            with self.assertRaises(Invalid):
                self.syncing.resolve("0", record, keep)

    def test_a_conflict_titled_by_its_id_when_its_first_field_is_empty(self):
        self.sign_in()
        book = self.doc()
        book["parts"][0]["records"][0]["fields"]["child"] = ""  # as a text editor may leave it
        self.write_doc(book)
        self.approved(self.their_edit(R1, "Їхнє"))
        [conflict] = self.syncing.pull("0")["conflicts"]
        self.assertEqual((conflict["part"], conflict["title"]), ("births", R1))


class LogTest(SyncCase):
    def test_the_books_log_newest_first(self):
        self.approved(self.their_edit(R1, "Їхнє"))
        answer = self.syncing.log("0")
        self.assertEqual(answer["next"], None)
        self.assertEqual([(e["item"], e["by"], e["action"]) for e in answer["entries"]][:2],
                         [("record", "Admin", "approved"), ("record", "Богдан", "suggested")])
        top = answer["entries"][0]
        self.assertEqual((top["record"], top["part"], top["title"], top["email"], top["version"]),
                         (R1, "births", "Їхнє", "admin@example.org", 2))
        self.assertEqual(answer["entries"][-1]["action"], "created")
        self.assertEqual(len(answer["entries"]), len(self.fake._order))

    def test_before_is_passed_as_it_came_and_the_token_goes_with_it(self):
        self.sign_in()
        self.fake.requests.clear()
        self.fake.fail_next(200, {"entries": [], "next": "bG9nMg"})
        self.assertEqual(self.syncing.log("0", before="b2xk"), {"entries": [], "next": "bG9nMg"})
        [asked] = self.fake.requests
        self.assertIn("before=b2xk", asked["path"])
        self.assertEqual(asked["headers"].get("Authorization"), f"Bearer {self.accounts.token(self.address)}")
        self.fake.requests.clear()
        self.accounts.sign_out(self.address)
        self.syncing.log("0")
        self.assertNotIn("Authorization", self.fake.requests[-1]["headers"])

    def test_keys_of_the_wrong_kind_are_dropped(self):
        self.fake.fail_next(200, {"entries": [
            {"at": "x", "by": "B", "action": "created", "email": "b@example.org", "item": "record", "record": R1,
             "part": "births", "title": "Дунай", "extra": 1},
            {"at": "x", "by": "B", "action": "created", "item": 5, "record": None, "part": [], "title": {}, "email": 3}],
            "next": ""})
        self.assertEqual(self.syncing.log("0"), {"entries": [
            {"at": "x", "by": "B", "action": "created", "email": "b@example.org", "item": "record", "record": R1,
             "part": "births", "title": "Дунай"},
            {"at": "x", "by": "B", "action": "created"}], "next": None})

    def test_a_page_is_capped_at_the_largest_the_protocol_has(self):
        entries = [{"at": "x", "by": "B", "action": "changed", "title": str(n)} for n in range(150)]
        self.fake.fail_next(200, {"entries": entries, "next": "bG9nMg"})
        answer = self.syncing.log("0")
        self.assertEqual((len(answer["entries"]), answer["entries"][0]["title"], answer["entries"][-1]["title"], answer["next"]),
                         (100, "0", "99", "bG9nMg"))

    def test_an_answer_without_a_list_is_a_bad_answer(self):
        for answer in ({"entries": "x"}, {"entries": [{"at": "x"}]}, {"entries": ["x"]}):
            self.fake.fail_next(200, answer)
            with self.assertRaises(RepositoryError) as failed:
                self.syncing.log("0")
            self.assertEqual(failed.exception.code, "not_a_repository" if answer["entries"] == "x" else "bad_answer")
        self.fake.fail_next(200, {"next": None})
        with self.assertRaises(RepositoryError) as failed:
            self.syncing.log("0")
        self.assertEqual(failed.exception.code, "not_a_repository")

    def test_a_book_the_repository_removed_is_marked(self):
        self.fake.remove_book(self.book, "Gone.")
        with self.assertRaises(RepositoryError) as failed:
            self.syncing.log("0")
        self.assertEqual(failed.exception.code, "book_removed")
        self.assertIsNotNone(self.syncing.view("0")["bookRemoved"])


class CommitsTest(SyncCase):
    def test_the_books_commits_newest_first(self):
        self.approved(self.their_edit(R1, "Їхнє"))
        answer = self.syncing.commits("0")
        self.assertEqual(answer["next"], None)
        [approved, suggested, created] = answer["commits"]
        self.assertEqual((approved["by"], approved["email"], approved["entries"], approved["counts"]),
                         ("Admin", "admin@example.org", 1, {"record": {"approved": 1}}))
        self.assertEqual((suggested["by"], suggested["counts"]), ("Богдан", {"record": {"suggested": 1}}))
        self.assertEqual((created["by"], created["entries"]), ("Seed", len(self.fake._order) - 2))
        self.assertTrue(all("message" not in commit and isinstance(commit["at"], str) for commit in answer["commits"]))

    def test_before_is_passed_as_it_came_and_the_token_goes_with_it(self):
        self.sign_in()
        self.fake.requests.clear()
        self.fake.fail_next(200, {"commits": [], "next": "Y29tbWl0Mg"})
        self.assertEqual(self.syncing.commits("0", before="b2xk"), {"commits": [], "next": "Y29tbWl0Mg"})
        [asked] = self.fake.requests
        self.assertIn("before=b2xk", asked["path"])
        self.assertEqual(asked["headers"].get("Authorization"), f"Bearer {self.accounts.token(self.address)}")
        with self.assertRaises(Invalid):
            self.syncing.commits("0", before=5)

    def test_only_the_protocols_keys_each_of_its_kind(self):
        self.fake.fail_next(200, {"commits": [
            {"id": "c1", "at": "x", "by": "B", "email": "b@example.org", "message": "Read again.", "entries": 3,
             "counts": {"record": {"changed": 2, "created": 1}, "status": {"suggested": "1"}, "description": {},
                        "other": 5}, "extra": 1},
            {"id": "c2", "at": "x", "by": "B", "email": 3, "message": None, "entries": 1, "counts": "x"}],
            "next": ""})
        self.assertEqual(self.syncing.commits("0"), {"commits": [
            {"id": "c1", "at": "x", "by": "B", "email": "b@example.org", "message": "Read again.", "entries": 3,
             "counts": {"record": {"changed": 2, "created": 1}}},
            {"id": "c2", "at": "x", "by": "B", "entries": 1, "counts": {}}], "next": None})

    def test_a_page_is_capped_at_the_largest_the_protocol_has(self):
        commits = [{"id": f"c{n}", "at": "x", "by": "B", "entries": 1} for n in range(150)]
        self.fake.fail_next(200, {"commits": commits, "next": "Y29tbWl0Mg"})
        answer = self.syncing.commits("0")
        self.assertEqual((len(answer["commits"]), answer["commits"][-1]["id"], answer["next"]), (100, "c99", "Y29tbWl0Mg"))

    def test_an_answer_that_is_not_a_page_of_commits_is_a_bad_answer(self):
        for answer in ({"commits": [{"at": "x", "by": "B", "entries": 1}]}, {"commits": ["x"]},
                       {"commits": [{"id": "c", "at": "x", "by": "B"}]},
                       {"commits": [{"id": "c", "at": "x", "by": "B", "entries": True}]}):
            self.fake.fail_next(200, answer | {"next": None})
            with self.assertRaises(RepositoryError) as failed:
                self.syncing.commits("0")
            self.assertEqual(failed.exception.code, "bad_answer", answer)
        for answer in ({"commits": "x", "next": None}, {"next": None}, {"commits": [], "next": 5}):
            self.fake.fail_next(200, answer)
            with self.assertRaises(RepositoryError) as failed:
                self.syncing.commits("0")
            self.assertEqual(failed.exception.code, "not_a_repository", answer)

    def test_a_repository_of_protocol_1_0_answers_not_found_and_the_book_stays_listed(self):
        self.fake.commits = False
        for ask in (lambda: self.syncing.commits("0"), lambda: self.syncing.commit("0", "c1")):
            with self.assertRaises(RepositoryError) as failed:
                ask()
            self.assertEqual((failed.exception.code, failed.exception.status), ("not_found", 404))
        self.assertIsNone(self.syncing.view("0")["bookRemoved"])

    def test_a_book_the_repository_removed_is_marked(self):
        self.fake.remove_book(self.book, "Gone.")
        with self.assertRaises(RepositoryError) as failed:
            self.syncing.commits("0")
        self.assertEqual(failed.exception.code, "book_removed")
        self.assertIsNotNone(self.syncing.view("0")["bookRemoved"])

    def test_a_commit_and_its_entries_oldest_first(self):
        self.approved(self.their_edit(R1, "Їхнє"), self.their_edit(R2, "Їхнє друге"))
        suggested = self.syncing.commits("0")["commits"][2]
        answer = self.syncing.commit("0", suggested["id"])
        self.assertEqual(answer["next"], None)
        self.assertEqual(answer["commit"], suggested)
        self.assertEqual([(e["item"], e["record"], e["action"]) for e in answer["entries"]],
                         [("record", R1, "suggested"), ("record", R2, "suggested")])
        self.assertEqual(answer["entries"][0]["diff"],
                         [{"path": "fields.child", "before": "Дунай __Володя__", "after": "Їхнє"}])
        self.assertEqual(answer["entries"][0]["title"], "Їхнє")

    def test_the_cursor_and_the_token_go_with_a_commit_and_its_id_is_checked(self):
        self.sign_in()
        self.fake.requests.clear()
        self.fake.fail_next(200, {"commit": {"id": "c/1", "at": "x", "by": "B", "entries": 1}, "entries": [],
                                  "next": "ZW50cnky"})
        self.assertEqual(self.syncing.commit("0", "c/1", cursor="b2xk")["next"], "ZW50cnky")
        [asked] = self.fake.requests
        self.assertIn("/commits/c%2F1?", asked["path"])
        self.assertIn("cursor=b2xk", asked["path"])
        self.assertEqual(asked["headers"].get("Authorization"), f"Bearer {self.accounts.token(self.address)}")
        for commit, cursor in ((5, None), ("", None), ("c1", 5)):
            with self.assertRaises(Invalid):
                self.syncing.commit("0", commit, cursor)

    def test_an_answer_that_is_not_a_commit_is_a_bad_answer(self):
        valid = {"id": "c", "at": "x", "by": "B", "entries": 1}
        for answer in ({"commit": {"id": "c"}, "entries": []}, {"commit": valid, "entries": [{"at": "x"}]}):
            self.fake.fail_next(200, answer | {"next": None})
            with self.assertRaises(RepositoryError) as failed:
                self.syncing.commit("0", "c")
            self.assertEqual(failed.exception.code, "bad_answer", answer)
        for answer in ({"entries": [], "next": None}, {"commit": valid, "next": None}, {"commit": "x", "entries": []},
                       {"commit": valid, "entries": [], "next": 5}):
            self.fake.fail_next(200, answer)
            with self.assertRaises(RepositoryError) as failed:
                self.syncing.commit("0", "c")
            self.assertEqual(failed.exception.code, "not_a_repository", answer)

    def test_a_commit_the_book_does_not_have_is_not_found(self):
        with self.assertRaises(RepositoryError) as failed:
            self.syncing.commit("0", "nowhere")
        self.assertEqual((failed.exception.code, failed.exception.status), ("not_found", 404))


class PushMessageTest(SyncCase):
    def messages(self) -> list:
        """The `message` of every push the fake was sent, in order (None where it had none)."""
        return [json.loads(r["body"]).get("message") for r in self.fake.requests
                if r["method"] == "POST" and r["path"].endswith("/changes") and r["body"]]

    def test_the_message_is_trimmed_and_becomes_the_commit_s(self):
        self.sign_in()
        self.edit(R1, "Дунай Володимир")
        self.syncing.push("0", message="  Перевірено\nза скановим зображенням \n")
        self.assertEqual(self.messages(), ["Перевірено\nза скановим зображенням"])
        self.assertEqual(self.syncing.commits("0")["commits"][0]["message"], "Перевірено\nза скановим зображенням")

    def test_no_message_or_an_empty_one_sends_none(self):
        self.sign_in()
        self.edit(R1, "Перший")
        self.syncing.push("0")
        self.edit(R2, "Другий")
        self.syncing.push("0", message=" \n ")
        self.assertEqual(self.messages(), [None, None])
        self.assertTrue(all("message" not in c for c in self.syncing.commits("0")["commits"]))

    def test_a_message_of_500_characters_goes_and_a_longer_one_or_not_text_sends_nothing(self):
        self.sign_in()
        self.edit(R1, "Перший")
        for message in ("я" * 501, " " + "я" * 501, 5, ["a"]):
            with self.assertRaises(Invalid):
                self.syncing.push("0", message=message)
        self.assertEqual(self.pushes(), [])
        self.syncing.push("0", message=" " + "я" * 500)
        self.assertEqual(self.messages(), ["я" * 500])

    def test_a_push_that_sends_nothing_needs_a_session_all_the_same(self):
        with self.assertRaises(SignInNeeded):
            self.syncing.push("0", message="Nothing.")


class HistoryTest(SyncCase):
    def test_a_records_history_oldest_first(self):
        self.approved(self.their_edit(R1, "Їхнє"))
        entries = self.syncing.history("0", record=R1)["entries"]
        self.assertEqual([(e["by"], e["action"]) for e in entries],
                         [("Seed", "created"), ("Богдан", "suggested"), ("Admin", "approved")])
        self.assertEqual((entries[0]["version"], entries[2]["version"]), (1, 2))
        self.assertTrue(all(isinstance(e["at"], str) for e in entries))
        self.assertEqual(entries[1]["diff"], [{"path": "fields.child", "before": "Дунай __Володя__", "after": "Їхнє"}])

    def test_a_parts_and_the_descriptions_history(self):
        self.assertEqual([e["action"] for e in self.syncing.history("0", part="births")["entries"]], ["created"])
        entries = self.syncing.history("0", description=True)["entries"]
        self.assertEqual([(e["by"], e["action"], e["version"]) for e in entries], [("Seed", "created", 1)])

    def test_needs_no_session_and_writes_nothing(self):
        before = self.files()
        self.assertEqual(self.syncing.history("0", record=R1)["entries"][0]["action"], "created")
        self.assertEqual(self.files(), before)

    def test_the_token_goes_with_it(self):
        self.sign_in()
        self.fake.requests.clear()
        self.syncing.history("0", record=R1)
        self.syncing.history("0", part="births")
        self.syncing.history("0", description=True)
        self.assertEqual([r["headers"].get("Authorization") for r in self.fake.requests],
                         [f"Bearer {self.accounts.token(self.address)}"] * 3)

    def test_only_the_protocols_keys_each_of_its_kind(self):
        self.fake.fail_next(200, {"entries": [
            {"at": "2026-11-27T12:00:00.000Z", "by": "Maria", "action": "approved", "version": 2, "suggestion": "s1",
             "note": "Checked.", "selfApproved": True, "email": "maria@example.org",
             "diff": [{"path": "authors", "before": [{"name": "O", "email": "o@example.org"}], "after": [{"name": "O"}],
                       "extra": 1}]},
            {"at": "2026-11-28T12:00:00.000Z", "by": "Olena", "action": "rejected", "version": "2", "note": 5,
             "selfApproved": "yes", "suggestion": None, "diff": [{"before": "x"}]},
            {"at": "2026-11-28T12:00:00.000Z", "by": "Olena", "action": "replaced", "version": True, "diff": "x"}]})
        self.assertEqual(self.syncing.history("0", record=R1), {"entries": [
            {"at": "2026-11-27T12:00:00.000Z", "by": "Maria", "action": "approved", "version": 2, "suggestion": "s1",
             "note": "Checked.", "selfApproved": True, "email": "maria@example.org",
             "diff": [{"path": "authors", "before": [{"name": "O"}], "after": [{"name": "O"}]}]},
            {"at": "2026-11-28T12:00:00.000Z", "by": "Olena", "action": "rejected"},
            {"at": "2026-11-28T12:00:00.000Z", "by": "Olena", "action": "replaced"}]})

    def test_an_entry_keeps_its_address_when_it_is_text(self):
        self.fake.fail_next(200, {"entries": [
            {"at": "x", "by": "Maria", "action": "created", "email": "maria@example.org"},
            {"at": "x", "by": "Maria", "action": "created", "email": 5},
            {"at": "x", "by": "Maria", "action": "created"}]})
        self.assertEqual([e.get("email") for e in self.syncing.history("0", record=R1)["entries"]],
                         ["maria@example.org", None, None])

    def test_an_answer_it_cannot_use(self):
        # Not even the shape of one (the adapter's check), or entries this app cannot show.
        for answer, code in (({"entries": {}}, "not_a_repository"), ({}, "not_a_repository"),
                             ({"entries": [{"at": "x", "by": "y"}]}, "bad_answer"), ({"entries": ["created"]}, "bad_answer"),
                             ({"entries": [{"at": 1, "by": "y", "action": "created"}]}, "bad_answer")):
            self.fake.fail_next(200, answer)
            with self.assertRaises(RepositoryError) as failed:
                self.syncing.history("0", record=R1)
            self.assertEqual(failed.exception.code, code, answer)

    def test_at_most_the_latest_500_entries(self):
        entries = [{"at": f"2026-11-27T12:00:{i // 100:02d}.{i % 1000:03d}Z", "by": "B", "action": "suggested",
                    "suggestion": f"s{i}"} for i in range(620)]
        self.fake.fail_next(200, {"entries": entries})
        kept = self.syncing.history("0", record=R1)["entries"]
        self.assertEqual((len(kept), kept[0]["suggestion"], kept[-1]["suggestion"]), (500, "s120", "s619"))

    def test_a_record_the_repository_does_not_know(self):
        with self.assertRaises(RepositoryError) as failed:
            self.syncing.history("0", record="unknown1")
        self.assertEqual((failed.exception.code, failed.exception.status), ("not_found", 404))

    def test_an_id_that_is_not_a_records_or_a_parts_never_goes_out(self):
        before = len(self.fake.requests)
        for record in ("", "..", "a/b", "R1", "a" * 33, "%2e%2e", 5):
            with self.assertRaises(Invalid):
                self.syncing.history("0", record=record)
        for part in ("", "..", "marriages", "births/x", 5):
            with self.assertRaises(Invalid):
                self.syncing.history("0", part=part)
        for keys in ({}, {"record": R1, "part": "births"}, {"record": R1, "description": True}):
            with self.assertRaises(Invalid):
                self.syncing.history("0", **keys)
        self.assertEqual(len(self.fake.requests), before)

    def test_out_of_reach(self):
        self.fake.refuse_connections = True
        with self.assertRaises(RepositoryError) as failed:
            self.syncing.history("0", record=R1)
        self.assertEqual(failed.exception.code, "unreachable")

    def test_a_local_book_an_unreadable_link_and_an_unlisted_repository(self):
        state = self.state()
        state.repository = "https://gone.example.org"
        self.library.save_sync_state("0", state)
        with self.assertRaises(Refused) as refused:
            self.syncing.history("0", record=R1)
        self.assertEqual((refused.exception.message, refused.exception.extra),
                         ("this book's repository is not in your list: add it again",
                          {"address": "https://gone.example.org"}))
        (self.folder / ".repository.json").write_text('{"format": 99}', encoding="utf-8")
        with self.assertRaises(Refused) as refused:
            self.syncing.history("0", record=R1)
        self.assertEqual(refused.exception.extra, {"code": "unreadable_link"})
        (self.folder / ".repository.json").unlink()
        with self.assertRaises(Refused) as refused:
            self.syncing.history("0", record=R1)
        self.assertEqual((refused.exception.message, refused.exception.extra),
                         ("this book does not belong to a repository", {}))

    def test_the_lock_is_not_held_on_the_network(self):
        held = []
        self.wrap = lambda repository: Proxy(repository, before=lambda name: held.append(self.syncing.lock.locked()))
        self.syncing.history("0", record=R1)
        self.assertEqual(held, [False])


class OwnHistoryTest(SyncCase):
    own = True

    def test_an_author_sees_the_diffs_of_their_rejected_record(self):
        self.edit(R2, "Стадник Віктор")
        self.syncing.push("0")
        self.fake.reject_items(self.book, "Ні.", records=[R2])
        entries = self.syncing.history("0", record=R2)["entries"]
        self.assertEqual([e["action"] for e in entries], ["created", "changed", "rejected"])
        self.assertIn("diff", entries[1])
        self.accounts.forget(self.address)
        self.assertNotIn("diff", self.syncing.history("0", record=R2)["entries"][1])


class ChosenPushTest(SyncCase):
    """A push of only the changes the person chose: the rest stay local changes, as before it."""

    own = True

    def accepted_and_suggested(self, record_id, child):
        self.fake.accept(self.book, records=[record_id], by=self.maria())
        self.syncing.pull("0")
        self.edit(record_id, child)

    def held_ids(self):
        return [r.id for r in self.fake.books[self.book].ordered("births")]

    def test_a_push_of_one_change_leaves_the_others_local(self):
        self.edit(R1, "Перший")
        self.edit(R2, "Другий")
        view = self.syncing.push("0", only=[f"record:{R1}"])
        self.assertEqual((view["pushed"]["sent"], view["pushed"]["applied"]), (1, 1))
        self.assertEqual((self.row(R1).content["fields"]["child"], self.row(R2).content["fields"]["child"]),
                         ("Перший", "Стадник Виктор"))
        self.assertEqual([(c["kind"], c["record"], c["state"], c["key"]) for c in view["changes"]],
                         [("edit", R2, "local", f"record:{R2}")])
        self.assertEqual(self.syncing.push("0")["changes"], [])  # a later full push sends the rest
        self.assertEqual(self.row(R2).content["fields"]["child"], "Другий")

    def test_a_push_of_nothing_sends_nothing(self):
        self.edit(R1, "Перший")
        view = self.syncing.push("0", only=[])
        self.assertEqual((view["pushed"]["sent"], len(view["changes"])), (0, 1))
        self.assertEqual(self.pushes(), [])

    def test_an_unticked_change_keeps_its_waiting_suggestion(self):
        self.accepted_and_suggested(R2, "Другий")
        self.syncing.push("0")
        [suggestion] = self.waiting()
        self.edit(R2, "Другий ще")
        self.edit(R1, "Перший")
        view = self.syncing.push("0", only=[f"record:{R1}"])
        self.assertEqual(view["pushed"]["withdrawn"], 0)
        self.assertEqual(suggestion.status, "waiting")
        self.assertEqual([c["record"] for c in view["changes"]], [R2])

    def test_an_undone_suggestion_is_withdrawn_by_a_push_of_anything(self):
        self.accepted_and_suggested(R2, "Другий")
        self.syncing.push("0")
        [suggestion] = self.waiting()
        self.syncing.undo("0", record=R2)
        self.edit(R1, "Перший")
        view = self.syncing.push("0", only=[f"record:{R1}"])
        self.assertEqual(view["pushed"]["withdrawn"], 1)
        self.assertEqual(view["withdrawals"], 0)
        self.assertEqual(suggestion.status, "withdrawn")

    def test_a_new_record_left_out_is_not_an_anchor(self):
        book = self.doc()
        book["parts"][0]["records"][1:1] = [birth(NEW, "Перший новий"), birth(NEXT, "Другий новий")]
        self.write_doc(book)
        view = self.syncing.push("0", only=[f"record:{NEXT}"])
        self.assertEqual(self.held_ids(), [R1, NEXT, R2])
        self.assertEqual([c["record"] for c in view["changes"]], [NEW])
        self.syncing.push("0")
        self.assertEqual(self.held_ids(), [R1, NEW, NEXT, R2])


class UndoTest(SyncCase):
    def document(self):
        return three_parts()

    def assert_undone(self, view):
        self.assertEqual(view["changes"], [])
        self.assertEqual(self.doc()["parts"], self.as_downloaded["parts"])

    def setUp(self):
        super().setUp()
        self.as_downloaded = self.doc()

    def test_an_edit(self):
        self.edit(R1, "Дунай Володимир")
        self.assert_undone(self.syncing.undo("0", record=R1))

    def test_an_add(self):
        book = self.doc()
        book["parts"][0]["records"].insert(1, birth(NEW, "Новий"))
        book["updatedAt"] = "2026-11-25"
        self.write_doc(book)
        self.assert_undone(self.syncing.undo("0", record=NEW))
        self.assertEqual(self.doc()["updatedAt"], TODAY)  # an undo is the person's edit

    def test_a_remove_goes_back_to_its_place(self):
        book = self.doc()
        book["parts"][0]["records"].pop(0)
        book["parts"][0]["records"].append(birth(NEW, "Новий"))
        self.write_doc(book)
        self.syncing.undo("0", record=R1)
        self.assertEqual([r["id"] for r in self.records()], [R1, R2, NEW])

    def test_a_record_moved_to_another_part(self):
        book = self.doc()
        moved = book["parts"][0]["records"].pop(0)
        book["parts"][2]["records"].append(moved)
        self.write_doc(book)
        [change] = self.syncing.view("0")["changes"]
        self.assertEqual((change["kind"], change["heldCode"]), ("moved", "cannotMove"))  # Seed's record: not ours to move
        self.assert_undone(self.syncing.undo("0", record=R1))

    def test_a_record_moved_within_its_part(self):
        book = self.doc()
        book["parts"][0]["records"].reverse()
        self.write_doc(book)
        self.assertEqual([c["kind"] for c in self.syncing.view("0")["changes"]], ["moved"])
        self.assert_undone(self.syncing.undo("0", record=self.syncing.view("0")["changes"][0]["record"]))

    def test_a_status(self):
        _, version = self.library.load("0")
        self.library.set_status("0", version, "marriages", "done")
        self.assert_undone(self.syncing.undo("0", part="marriages"))

    def test_the_description_its_parts_and_their_order(self):
        book = self.doc()
        book["title"] = "Моя назва"
        book["parts"][0]["title"] = "Моя частина"
        deaths = book["parts"].pop(2)
        book["parts"].insert(0, deaths)
        book["parts"].append({"id": "extra", "title": "Додана", "status": "draft", "fields": [], "records": []})
        self.write_doc(book)
        self.assertEqual([c["kind"] for c in self.syncing.view("0")["changes"]], ["description"])
        view = self.syncing.undo("0", description=True)
        self.assertEqual(view["changes"], [])
        self.assertEqual(self.doc()["title"], "Тестова книга")
        self.assertEqual(self.doc()["parts"], self.as_downloaded["parts"])

    def test_a_dropped_part_comes_back(self):
        book = self.doc()
        book["parts"].pop(2)  # deaths, which holds no record
        self.write_doc(book)
        self.assertEqual([c["kind"] for c in self.syncing.view("0")["changes"]], ["description"])
        self.assert_undone(self.syncing.undo("0", description=True))

    def test_a_waiting_suggestion_is_withdrawn_at_the_next_push(self):
        self.sign_in()
        self.edit(R3, "Бугай Іван", "groom")
        self.syncing.push("0")
        [suggestion] = self.waiting()
        before = len(self.fake.requests)
        undone = self.syncing.undo("0", record=R3)
        self.assertEqual(undone["changes"], [])
        self.assertEqual(undone["withdrawals"], 1)  # the commit dialog says how many a push withdraws
        self.assertEqual(len(self.fake.requests), before)  # nothing is sent now
        self.assertEqual(self.syncing.push("0")["pushed"], {"sent": 0, "applied": 0, "refused": [], "withdrawn": 1,
                                                            "needsPull": False, "unknown": 0, "reread": False})
        self.assertEqual(suggestion.status, "withdrawn")
        self.assertEqual(self.state().suggestions, [])

    def test_a_withdrawal_already_decided_is_harmless(self):
        self.sign_in()
        self.edit(R3, "Бугай Іван", "groom")
        self.syncing.push("0")
        [suggestion] = self.waiting()
        self.syncing.undo("0", record=R3)
        self.fake.reject(suggestion.id, "No.")
        self.assertEqual(self.syncing.push("0")["pushed"]["withdrawn"], 0)
        self.assertEqual(self.state().suggestions, [])

    def test_a_withdrawal_failing_after_an_earlier_one_went(self):
        self.sign_in()
        self.edit(R1, "Дунай Володимир")
        self.edit(R3, "Бугай Іван", "groom")
        self.syncing.push("0")
        self.syncing.undo("0", record=R1)
        self.syncing.undo("0", record=R3)

        def drop(name):
            if name == "withdraw":
                self.fake.refuse_connections = True
        self.wrap = lambda repository: Proxy(repository, after=drop)
        with self.assertRaises(RepositoryError):
            self.syncing.push("0")
        self.assertEqual([s.record for s in self.state().suggestions], [R3])
        self.fake.refuse_connections = False
        self.wrap = lambda repository: repository
        self.assertEqual(self.syncing.push("0")["pushed"]["withdrawn"], 1)
        self.assertEqual((self.state().suggestions, self.waiting()), ([], []))

    def test_nothing_to_undo(self):
        for keys in ({"record": R1}, {"record": "nothing"}, {"part": "births"}, {"part": "nothing"}, {},
                     {"record": R1, "part": "births"}, {"description": True}):
            with self.assertRaises(Invalid):
                self.syncing.undo("0", **keys)


class OwnUndoTest(SyncCase):
    own = True

    def test_a_rework_of_a_rejected_record_goes_back_to_the_rejected_text(self):
        self.fake.reject_items(self.book, "Ні.", records=[R2])
        self.syncing.pull("0")
        rejected = self.records()[1]
        self.edit(R2, "Стадник Віктор")
        self.assertEqual(self.syncing.undo("0", record=R2)["changes"], [])
        self.assertEqual(self.records()[1], rejected)

    def test_sending_again_is_undone(self):
        self.fake.reject_items(self.book, "Ні.", records=[R2])
        self.syncing.pull("0")
        self.syncing.send_again("0", R2)
        before = self.files()[0]
        self.assertEqual(self.syncing.undo("0", record=R2)["changes"], [])
        self.assertEqual(self.files()[0], before)
        self.assertFalse(self.state().rejected[R2].send_again)

    def test_an_own_move_within_the_part(self):
        book = self.doc()
        book["parts"][0]["records"].reverse()
        self.write_doc(book)
        [change] = self.syncing.view("0")["changes"]
        self.assertEqual((change["kind"], change["goes"]), ("moved", "direct"))
        self.assertEqual(self.syncing.undo("0", record=change["record"])["changes"], [])
        self.assertEqual([r["id"] for r in self.records()], [R1, R2])


class RejectedSuggestionOutOfTheListTest(SyncCase):
    """The repository lists only the 200 most recently decided suggestions of an account: a
    rejected one that falls out of that list still holds its change back here."""

    def test_held_after_200_later_decisions(self):
        self.sign_in()
        self.edit(R1, "Дунай Володимир (Олена)")
        self.syncing.push("0")
        [first] = self.waiting()
        self.fake.reject(first.id, "Не те, що на скані.")
        self.syncing.pull("0")
        token = self.accounts.token(self.address)
        for n in range(201):
            pushed = self.repo.push(token, self.book, [self.their_edit(R2, f"Стадник {n}")])
            self.fake.reject(pushed["results"][0]["suggestion"], "Ні.")
        listed = self.repo.changes(self.book, 0, token)["suggestions"]
        self.assertNotIn(first.id, [s["id"] for s in listed])
        view = self.syncing.pull("0")
        [change] = [c for c in view["changes"] if c["record"] == R1]
        self.assertEqual((change["state"], change.get("heldCode"), change.get("note")),
                         ("rejected", "rejectedSuggestion", "Не те, що на скані."))
        before = len(self.pushes())
        self.syncing.push("0")
        self.assertFalse([inputs for inputs in self.pushes()[before:] if any(i.get("record") == R1 for i in inputs)])
        # Sent again on purpose, it goes; edited further, it is a new change and goes as well.
        self.syncing.send_again("0", record=R1)
        self.syncing.pull("0")
        self.assertTrue(self.syncing.view("0")["canPush"])

    def test_forgotten_once_its_change_is_undone(self):
        self.sign_in()
        self.edit(R1, "Дунай Володимир (Олена)")
        self.syncing.push("0")
        [first] = self.waiting()
        self.fake.reject(first.id, "Ні.")
        self.syncing.pull("0")
        token = self.accounts.token(self.address)
        for n in range(201):
            pushed = self.repo.push(token, self.book, [self.their_edit(R2, f"Стадник {n}")])
            self.fake.reject(pushed["results"][0]["suggestion"], "Ні.")
        self.syncing.undo("0", record=R1)
        self.syncing.pull("0")
        self.assertNotIn(first.id, [s.id for s in self.state().suggestions])


class ApprovedThenChangedTest(SyncCase):
    """A suggestion of this copy approved, and the record changed again in the repository before
    the next pull: the approved text is in the repository's history, so nothing is left to
    choose between; the copy takes the newer text."""

    def test_no_conflict(self):
        self.sign_in()
        self.edit(R1, "Дунай Володимир (Олена)")
        self.syncing.push("0")
        [mine] = self.waiting()
        self.fake.approve(mine.id)
        self.approved(self.their_edit(R1, "Дунай Володимир Іванович"))
        view = self.syncing.pull("0")
        self.assertEqual((view["conflicts"], view["changes"]), ([], []))
        self.assertEqual(self.records()[0]["fields"]["child"], "Дунай Володимир Іванович")

    def test_a_text_typed_back_after_an_approval_already_pulled_is_a_conflict(self):
        """The approval was taken by an earlier pull: a later return to its text is the person's
        own work again, and another change of the record in the repository is a conflict."""
        self.sign_in()
        self.edit(R1, "A-text")
        self.syncing.push("0")
        [mine] = self.waiting()
        self.fake.approve(mine.id)
        self.syncing.pull("0")
        self.approved(self.their_edit(R1, "C-text"))
        self.syncing.pull("0")
        self.assertEqual(self.records()[0]["fields"]["child"], "C-text")
        self.edit(R1, "A-text")
        self.approved(self.their_edit(R1, "D-text"))
        view = self.syncing.pull("0")
        self.assertEqual([c["record"] for c in view["conflicts"]], [R1])
        self.assertEqual(self.records()[0]["fields"]["child"], "A-text")

    def test_a_change_made_after_the_approved_one_is_still_a_conflict(self):
        self.sign_in()
        self.edit(R1, "Дунай Володимир (Олена)")
        self.syncing.push("0")
        [mine] = self.waiting()
        self.fake.approve(mine.id)
        self.edit(R1, "Дунай Володимир (Олена, ще раз)")
        self.approved(self.their_edit(R1, "Дунай Володимир Іванович"))
        view = self.syncing.pull("0")
        self.assertEqual([c["record"] for c in view["conflicts"]], [R1])
        self.assertEqual(self.records()[0]["fields"]["child"], "Дунай Володимир (Олена, ще раз)")


class OwnDescriptionAndDoneTest(SyncCase):
    """A part's title changed and the part marked done, in one push of the book's uploader: the
    description goes in at once, the status as a suggestion; the pull after the push takes the
    title as this copy's own and leaves the Done mark and its suggestion alone."""

    own = True

    def test_the_done_mark_stays(self):
        doc = self.doc()
        doc["parts"][0]["title"] = "Народження 1946"
        doc["parts"][0]["status"] = "done"
        self.write_doc(doc)
        view = self.syncing.push("0")
        self.assertEqual(view["pushed"]["applied"], 1)
        self.assertEqual(view["pulled"]["statusReset"], [])
        self.assertEqual((self.doc()["parts"][0]["status"], self.doc()["parts"][0]["title"]), ("done", "Народження 1946"))
        self.assertEqual([(s.kind, s.status) for s in self.fake.suggestions.values()], [("status", "waiting")])
        self.assertEqual([(c["kind"], c["state"]) for c in view["changes"]], [("status", "waiting")])
        view = self.syncing.push("0")
        self.assertEqual((view["pushed"]["withdrawn"], view["pushed"]["sent"]), (0, 0))
        self.assertEqual([(s.kind, s.status) for s in self.fake.suggestions.values()], [("status", "waiting")])

    def test_an_own_record_removed_and_the_part_marked_done(self):
        doc = self.doc()
        doc["parts"][0]["records"].pop(1)  # R2, her own waiting record
        doc["parts"][0]["status"] = "done"
        self.write_doc(doc)
        view = self.syncing.push("0")
        self.assertEqual(view["pulled"]["statusReset"], [])
        self.assertEqual(self.doc()["parts"][0]["status"], "done")
        self.assertEqual([(c["kind"], c["state"]) for c in view["changes"]], [("status", "waiting")])


class LargePushTest(SyncCase):
    """A push larger than the repository takes in one request goes in several, each under its
    size; each is noted before it goes, and a later one places its adds after an earlier one's."""

    own = True

    def test_450_records_of_9_kb_arrive_in_order(self):
        doc = self.doc()
        notes = "Довгий запис сповідного розпису з усіма членами двору. " * 80
        added = [f"big{n:09d}" for n in range(450)]
        doc["parts"][0]["records"] += [birth(record_id, "") | {"fields": {"child": f"Запис {n}", "notes": notes}}
                                       for n, record_id in enumerate(added)]
        self.write_doc(doc)
        view = self.syncing.push("0")
        self.assertEqual((view["pushed"]["applied"], view["pushed"]["refused"], view["changes"]), (450, [], []))
        bodies = [r["body"] for r in self.fake.requests if r["method"] == "POST" and r["path"].endswith("/changes")]
        self.assertGreater(len(bodies), 1)
        self.assertTrue(all(len(body) <= 2_000_000 for body in bodies))
        order = [r.id for r in self.fake.books[self.book].ordered("births") if not r.removed]
        self.assertEqual(order, [R1, R2] + added)
        self.assertEqual(self.state().unconfirmed, [])

    def test_a_record_too_large_to_send_is_held_and_the_rest_goes(self):
        doc = self.doc()
        doc["parts"][0]["records"].append(birth(NEW, "Завеликий") | {"fields": {"child": "Завеликий",
                                                                                "notes": "ж" * 1_000_000}})
        doc["parts"][0]["records"].append(birth(NEXT, "Наступний"))
        self.write_doc(doc)
        view = self.syncing.push("0")
        self.assertEqual(view["pushed"]["applied"], 1)
        self.assertEqual([(c["record"], c.get("heldCode")) for c in view["changes"]], [(NEW, "tooLarge")])
        self.assertEqual([r.id for r in self.fake.books[self.book].ordered("births")], [R1, R2, NEXT])


class UnavailableTest(SyncCase):
    """A repository closed for a while (`503 unavailable`), or one never reached, stored nothing:
    nothing is noted as sent, and the change goes at the next push."""

    def test_closed_for_a_while(self):
        self.sign_in()
        self.edit(R1, "Змінено")
        self.fake.fail_next(503, {"error": {"code": "unavailable", "message": "Closed for a while."}},
                            {"Retry-After": "300"})
        with self.assertRaises(RepositoryError) as caught:
            self.syncing.push("0")
        self.assertEqual((caught.exception.code, caught.exception.extra), ("unavailable", {"retryAfter": 300}))
        view = self.syncing.view("0")
        self.assertEqual((self.state().unconfirmed, view["needsPull"], view["canPush"]), ([], False, True))
        self.assertEqual([(c["state"], c.get("heldCode")) for c in view["changes"]], [("local", None)])
        self.assertEqual(self.syncing.push("0")["pushed"]["sent"], 1)

    def test_a_connection_never_made(self):
        self.sign_in()
        self.edit(R1, "Змінено")

        def never(name):
            if name == "push":
                raise RepositoryError("unreachable", "The repository cannot be reached.", sent=False)
        self.wrap = lambda repository: Proxy(repository, before=never)
        with self.assertRaises(RepositoryError):
            self.syncing.push("0")
        self.wrap = lambda repository: repository
        view = self.syncing.view("0")
        self.assertEqual((self.state().unconfirmed, view["needsPull"]), ([], False))
        self.assertEqual([(c["state"], c.get("heldCode")) for c in view["changes"]], [("local", None)])


class UnknownResultTest(SyncCase):
    """A result of a kind this version does not know leaves the change local, and the push says
    how many there were."""

    def test_counted(self):
        self.sign_in()
        self.edit(R1, "Змінено")

        def odd(name):
            if name == "push":
                self.fake.fail_next(200, {"revision": 1, "results": [{"queued": True}]})
        self.wrap = lambda repository: Proxy(repository, before=odd)
        view = self.syncing.push("0")
        self.assertEqual((view["pushed"]["sent"], view["pushed"]["unknown"]), (0, 1))
        self.assertEqual([c["state"] for c in view["changes"]], ["local"])


class OwnMoveFromTest(SyncCase):
    """A moved record's change says where the record was in the base: its part and the record
    before it there (None: first)."""

    own = True

    def document(self) -> dict:
        return three_parts()

    def test_within_its_part(self):
        book = self.doc()
        book["parts"][0]["records"].reverse()  # R2, R1: one of them moved
        self.write_doc(book)
        [change] = self.syncing.view("0")["changes"]
        self.assertEqual(change["kind"], "moved")
        was = {R1: None, R2: R1}[change["record"]]
        self.assertEqual(change["from"], {"part": "births", "after": was})

    def test_to_another_part(self):
        book = self.doc()
        moved = book["parts"][0]["records"].pop(1)  # R2 goes to marriages, after R3
        book["parts"][1]["records"].append(moved)
        self.write_doc(book)
        [change] = [c for c in self.syncing.view("0")["changes"] if c["kind"] == "moved"]
        self.assertEqual((change["record"], change["part"], change["from"]),
                         (R2, "marriages", {"part": "births", "after": R1}))

    def test_only_a_move_says_it(self):
        self.edit(R1, "Дунай Володимир")
        [change] = self.syncing.view("0")["changes"]
        self.assertNotIn("from", change)


def no_pull(name):
    """The pull straight after a push, lost."""
    if name == "changes":
        raise RepositoryError("unreachable", "the repository cannot be reached")


class UndoWhileAwaitingTest(SyncCase):
    """An undo of a change sent and not confirmed yet (applied, its pull lost) puts back what was
    sent, which is the repository's text now; not the base from before the push."""

    own = True

    def setUp(self):
        super().setUp()
        self.syncing.pull("0")

    def push_without_its_pull(self):
        self.wrap = lambda repository: Proxy(repository, before=no_pull)
        view = self.syncing.push("0")
        self.wrap = lambda repository: repository
        self.assertEqual((view["pushed"]["applied"], view["needsPull"]), (1, True))

    def test_an_edit_goes_back_to_what_was_sent(self):
        self.edit(R1, "Як надіслано")
        self.push_without_its_pull()
        self.edit(R1, "Пізніше")
        self.syncing.undo("0", record=R1)
        self.assertEqual(self.records()[0]["fields"]["child"], "Як надіслано")
        view = self.syncing.pull("0")
        self.assertEqual((view["changes"], view["conflicts"]), ([], []))
        self.assertEqual(self.records()[0]["fields"]["child"], "Як надіслано")

    def test_an_add_stays_as_it_was_sent(self):
        book = self.doc()
        book["parts"][0]["records"].append(birth(NEW, "Як надіслано"))
        self.write_doc(book)
        self.push_without_its_pull()
        book = self.doc()
        book["parts"][0]["records"][-1]["fields"]["child"] = "Пізніше"
        self.write_doc(book)
        self.syncing.undo("0", record=NEW)
        self.assertEqual([(r["id"], r["fields"]["child"]) for r in self.records()][-1], (NEW, "Як надіслано"))
        view = self.syncing.pull("0")
        self.assertEqual((view["changes"], view["conflicts"]), ([], []))
        self.assertEqual([r["id"] for r in self.records()], [R1, R2, NEW])

    def test_a_change_never_sent_goes_back_to_the_base(self):
        self.edit(R1, "Не надіслано")
        self.syncing.undo("0", record=R1)
        self.assertEqual(self.records()[0]["fields"]["child"], "Дунай __Володя__")


class WithoutRejectedTexts:
    """A repository that answers a book's rejected records without their text."""

    def __init__(self, inner):
        self._inner = inner

    def __getattr__(self, name):
        return getattr(self._inner, name)

    def book_records(self, *args):
        answer = self._inner.book_records(*args)
        for row in answer["records"]:
            row.pop("content", None)
        return answer


class RejectedTextsTest(SyncCase):
    """The text of an own rejected record this copy lacks, or whose rejected version it did not
    have, is read from the book's rejected records: every page while it lacks some, and no more
    once it lacks none."""

    own = True

    def theirs_rejected(self, count: int, after: str) -> list[str]:
        """`count` records of Bohdan's added after `after`, each rejected."""
        token = self.other()
        ids = [f"bbbbbbbbbb{n:02d}" for n in range(count)]
        inputs, previous = [], after
        for record_id in ids:
            inputs.append({"kind": "add", "part": "births", "after": previous, "content": birth(record_id, "Б")})
            previous = record_id
        self.repo.push(token, self.book, inputs)
        self.fake.reject_items(self.book, "Ні.", records=ids, by=self.maria())
        return ids

    def copied_again(self):
        """A copy made after the rejects: the own rejected record is not in it, its text not known."""
        (self.folder / ".repository.json").unlink()
        (self.folder / "t.json").unlink()
        self.download()

    def asked(self) -> int:
        return sum(1 for r in self.fake.requests if "review=rejected" in r["path"])

    def test_one_past_twenty_pages_comes_back_and_is_said(self):
        self.theirs_rejected(22, R1)  # [R1, b00 … b21, R2]: R2 is the 23rd rejected row
        self.fake.reject_items(self.book, "Ні.", records=[R2], by=MARIA)
        self.copied_again()
        self.fake.page_size = 1
        view = self.syncing.pull("0")
        self.assertEqual([r["id"] for r in self.records()], [R1, R2])
        self.assertEqual(self.state().rejected[R2].content["fields"]["child"], "Стадник Виктор")
        self.assertEqual(view["pulled"]["restored"], [R2])
        self.assertEqual(self.asked(), 23)
        self.assertEqual(self.syncing.pull("0")["pulled"]["restored"], [])  # nothing lacks: nothing asked
        self.assertEqual(self.asked(), 23)

    def test_reading_stops_once_nothing_lacks(self):
        self.fake.reject_items(self.book, "Ні.", records=[R1], by=self.maria())
        self.theirs_rejected(5, R2)  # [R1, R2, b00 … b04]: R1 is on the first page
        self.copied_again()
        self.fake.page_size = 1
        self.syncing.pull("0")
        self.assertEqual(self.state().rejected[R1].content["fields"]["child"], "Дунай __Володя__")
        self.assertEqual(self.asked(), 1)

    def test_found_nowhere_it_is_not_asked_again_at_the_same_revision(self):
        self.fake.reject_items(self.book, "Ні.", records=[R2], by=self.maria())
        self.copied_again()
        self.wrap = WithoutRejectedTexts
        self.syncing.pull("0")
        self.assertIsNone(self.state().rejected[R2].content)
        self.assertEqual(self.asked(), 1)
        self.syncing.pull("0")
        self.assertEqual(self.asked(), 1)  # the book has not changed since: it would answer the same
        self.fake.accept(self.book, records=[R1], by=MARIA)
        self.wrap = lambda repository: repository
        self.assertEqual(self.syncing.pull("0")["pulled"]["restored"], [R2])
        self.assertEqual(self.asked(), 2)
        self.assertEqual([r["id"] for r in self.records()], [R1, R2])

    def test_a_text_rejected_again_after_a_rework_elsewhere_is_taken(self):
        self.fake.reject_items(self.book, "Ні.", records=[R2], by=self.maria())
        self.syncing.pull("0")
        rejected = self.state().rejected[R2]
        content = copy.deepcopy(rejected.content)
        content["fields"]["child"] = "Перероблено деінде"
        token = self.accounts.token(self.address)  # the same account, from another copy
        [result] = self.repo.push(token, self.book, [{"kind": "edit", "record": R2, "version": rejected.version,
                                                      "content": content}])["results"]
        self.assertIn("applied", result)
        self.fake.reject_items(self.book, "Знову ні.", records=[R2], by=MARIA)
        view = self.syncing.pull("0")
        self.assertEqual(self.state().rejected[R2].content["fields"]["child"], "Перероблено деінде")
        self.assertEqual(self.records()[1]["fields"]["child"], "Перероблено деінде")  # not changed here: it follows
        self.assertEqual((view["changes"], view["pulled"]["restored"]), ([], []))

    def test_a_stale_text_changed_here_stays_a_change_against_the_new_one(self):
        self.fake.reject_items(self.book, "Ні.", records=[R2], by=self.maria())
        self.syncing.pull("0")
        rejected = self.state().rejected[R2]
        content = copy.deepcopy(rejected.content)
        content["fields"]["child"] = "Перероблено деінде"
        self.repo.push(self.accounts.token(self.address), self.book,
                       [{"kind": "edit", "record": R2, "version": rejected.version, "content": content}])
        self.fake.reject_items(self.book, "Знову ні.", records=[R2], by=MARIA)
        self.edit(R2, "Перероблено тут")
        view = self.syncing.pull("0")
        self.assertEqual(self.records()[1]["fields"]["child"], "Перероблено тут")
        [change] = view["changes"]
        self.assertEqual((change["before"]["fields"]["child"], change["after"]["fields"]["child"]),
                         ("Перероблено деінде", "Перероблено тут"))


class KilledAfterTheDocument(SyncFiles):
    """Sync files whose first write of a state past `revision` fails: the app stopped once the
    pulled document was written and before its state was."""

    def __init__(self, revision: int):
        self.revision = revision

    def write(self, folder, data):
        if self.revision is not None and data["revision"] > self.revision:
            self.revision = None
            raise OSError(5, "Input/output error")
        super().write(folder, data)


class PullCutShortTest(SyncCase):
    """A pull whose document was written and whose state was not: the repository's changes are
    in the document, the base is not; nothing of them is sent back as this copy's."""

    def test_a_push_pulls_first(self):
        self.sign_in()
        self.syncing.pull("0")
        self.edit(R1, "Моє R1")
        results = self.repo.push(self.other(), self.book, [
            self.their_edit(R2, "Їхнє R2"), {"kind": "add", "part": "births", "after": R2, "content": birth(NEXT, "Їхнє нове")}])
        self.fake.approve(results["results"][0]["suggestion"])
        self.library = Library(TranscriptFiles(self.root, FixedClock().stamp), DoneFiles(), ScanFiles(), FixedClock(),
                               KilledAfterTheDocument(self.state().revision))
        with self.assertRaises(OSError):
            self.syncing.pull("0")
        self.assertEqual([r["fields"]["child"] for r in self.records()], ["Моє R1", "Їхнє R2", "Їхнє нове"])
        view = self.syncing.view("0")
        self.assertEqual((view["needsPull"], view["pullCutShort"]), (True, True))
        sent = len(self.pushes())
        view = self.syncing.push("0")
        self.assertEqual([[(i["kind"], i.get("record")) for i in inputs] for inputs in self.pushes()[sent:]],
                         [[("edit", R1)]])
        self.assertEqual(view["pushed"]["refused"], [])
        self.assertEqual([(c["kind"], c["record"], c["state"]) for c in view["changes"]], [("edit", R1, "waiting")])
        self.assertEqual((view["needsPull"], view["pullCutShort"]), (False, False))

    def test_a_pull_that_writes_both_leaves_no_mark(self):
        self.approved(self.their_edit(R2, "Їхнє R2"))
        view = self.syncing.pull("0")
        self.assertEqual((view["needsPull"], view["pullCutShort"]), (False, False))
        self.assertNotIn("pulling", json.loads(self.files()[1]))


class AccountSwitchTest(SyncCase):
    """Bohdan signs in on Olena's copy while her changes wait to be pushed: none of her text goes
    under his name; once she signs in again, hers go as hers."""

    own = True

    def test_her_changes_are_held_for_her_and_go_when_she_is_back(self):
        self.syncing.pull("0")
        self.fake.reject_items(self.book, "Ні.", records=[R2], by=self.maria())
        self.syncing.pull("0")
        self.edit(R2, "Перероблено Оленою")  # her rejected record
        self.edit(R1, "Олена R1")  # her waiting record
        self.accounts.forget(self.address)
        self.accounts.request_code(self.address, OTHER)
        self.accounts.sign_in(self.address, OTHER, self.fake.code_for(OTHER), "Богдан", True, rules=True)
        held = [(c["record"], c["goes"], c.get("heldCode")) for c in self.syncing.view("0")["changes"]]
        self.assertEqual(held, [(R1, "suggestion", "otherAccount"), (R2, "suggestion", "otherAccount")])
        sent = len(self.pushes())
        view = self.syncing.push("0")  # it pulls first, as Bohdan: then nothing of hers to send
        self.assertEqual((self.pushes()[sent:], view["pushed"]["sent"], self.waiting()), ([], 0, []))
        self.assertEqual(self.state().account, self.fake.account_id(OTHER))
        self.assertEqual([(c["record"], c.get("heldCode")) for c in view["changes"]], [(R1, "otherAccount"), (R2, "otherAccount")])
        self.assertFalse(view["canPush"])
        self.accounts.forget(self.address)
        self.sign_in()
        view = self.syncing.push("0")
        self.assertEqual((view["pushed"]["applied"], view["changes"], self.waiting()), (2, [], []))
        self.assertEqual((self.row(R1).content["fields"]["child"], self.row(R2).content["fields"]["child"]),
                         ("Олена R1", "Перероблено Оленою"))
        self.assertEqual({self.row(R1).author, self.row(R2).author}, {self.olena()})


class PushPulledFirstTest(SyncCase):
    """A push that pulls first (another account signed in on the copy) says what that pull
    brought, as a pull would, and that the document was written, so that the page reads it
    again, whether or not anything then went in."""

    own = True

    def switch(self):
        self.syncing.pull("0")
        self.accounts.forget(self.address)
        self.accounts.request_code(self.address, OTHER)
        self.accounts.sign_in(self.address, OTHER, self.fake.code_for(OTHER), "Богдан", True, rules=True)

    def test_what_the_first_pull_brought_is_said_and_the_book_is_to_be_read_again(self):
        self.edit(R1, "Олена R1")  # hers, held for her once Bohdan acts
        self.switch()
        self.fake.approve(self.repo.push(self.other(), self.book, [self.their_edit(R2, "Їхнє R2")])["results"][0]["suggestion"])
        _, before = self.library.load("0")
        view = self.syncing.push("0")
        self.assertEqual((view["pushed"]["sent"], view["pushed"]["applied"]), (0, 0))
        self.assertEqual(self.records()[1]["fields"]["child"], "Їхнє R2")
        self.assertNotEqual(self.library.load("0")[1], before)
        self.assertTrue(view["pushed"]["reread"])
        self.assertEqual((view["pulledFirst"]["updated"], view["pulledFirst"]["conflicts"]), (1, 0))
        self.assertNotIn("pulled", view)

    def test_a_conflict_the_first_pull_found_is_said_with_nothing_sent(self):
        self.edit(R2, "Олена R2")
        self.switch()
        self.fake.approve(self.repo.push(self.other(), self.book, [self.their_edit(R2, "Їхнє R2")])["results"][0]["suggestion"])
        sent = len(self.pushes())
        view = self.syncing.push("0")
        self.assertEqual((self.pushes()[sent:], view["pushed"]["sent"], view["pushed"]["reread"]), ([], 0, True))
        self.assertEqual(view["pulledFirst"]["conflicts"], 1)
        self.assertEqual([c["record"] for c in view["conflicts"]], [R2])

    def test_a_push_that_pulls_nothing_first_reads_nothing_again(self):
        self.syncing.pull("0")
        self.edit(R1, "Олена R1")
        view = self.syncing.push("0")
        self.assertFalse(view["pushed"]["reread"])
        self.assertNotIn("pulledFirst", view)

    def test_a_push_that_fails_after_its_first_pull_wrote_the_book_says_so_with_its_error(self):
        self.fake.accept(self.book, records=[R1])
        self.switch()
        self.edit(R1, "Богдан R1")  # his: something to send
        self.fake.approve(self.repo.push(self.other(), self.book, [self.their_edit(R2, "Їхнє R2")])["results"][0]["suggestion"])
        _, before = self.library.load("0")

        def failing(name):
            if name == "push":
                self.fake.fail_next(500)
        self.wrap = lambda repository: Proxy(repository, before=failing)
        with self.assertRaises(RepositoryError) as raised:
            self.syncing.push("0")
        self.assertEqual(raised.exception.status, 500)
        self.assertEqual(self.records()[1]["fields"]["child"], "Їхнє R2")
        self.assertNotEqual(self.library.load("0")[1], before)
        written = raised.exception.written
        self.assertTrue(written["reread"])
        self.assertEqual((written["pulledFirst"]["updated"], written["pulledFirst"]["conflicts"]), (1, 0))

    def test_a_push_that_fails_before_writing_anything_says_nothing_was_written(self):
        self.syncing.pull("0")
        self.edit(R1, "Олена R1")

        def failing(name):
            if name == "push":
                self.fake.fail_next(500)
        self.wrap = lambda repository: Proxy(repository, before=failing)
        with self.assertRaises(RepositoryError) as raised:
            self.syncing.push("0")
        self.assertFalse(hasattr(raised.exception, "written"))


class AccountSwitchAcceptedTest(SyncCase):
    """What Olena changed here of records anyone may suggest for (accepted ones), sent or not,
    stays hers when Bohdan signs in on the copy: held for her, never sent under his name."""

    def test_her_changes_of_accepted_records_are_held_for_her(self):
        self.sign_in()
        self.fake.accept(self.book, records=[R1, R2])
        self.syncing.pull("0")
        self.edit(R2, "Олена R2, надіслано")
        self.syncing.push("0")  # her suggestion, waiting
        self.edit(R1, "Олена R1, не надіслано")
        self.accounts.forget(self.address)
        self.accounts.request_code(self.address, OTHER)
        self.accounts.sign_in(self.address, OTHER, self.fake.code_for(OTHER), "Богдан", True, rules=True)
        held = [(c["record"], c["state"], c.get("heldCode")) for c in self.syncing.view("0")["changes"]]
        self.assertEqual(held, [(R1, "local", "otherAccount"), (R2, "waiting", None)])
        sent = len(self.pushes())
        view = self.syncing.push("0")  # it pulls first, as Bohdan
        self.assertEqual((self.pushes()[sent:], view["pushed"]["sent"]), ([], 0))
        self.assertEqual([(c["record"], c.get("heldCode")) for c in view["changes"]], [(R1, "otherAccount"), (R2, "otherAccount")])
        self.assertEqual([s.author for s in self.waiting()], [self.olena()])
        self.accounts.forget(self.address)
        self.sign_in()
        view = self.syncing.push("0")
        self.assertEqual([c.get("heldCode") for c in view["changes"]], [None, None])
        self.assertEqual({s.author for s in self.waiting()}, {self.olena()})
        self.assertEqual(sorted(s.keys["record"] for s in self.waiting()), sorted([R1, R2]))


class AccountSwitchDescriptionTest(SyncCase):
    """Olena's unsent edit of the description stays hers when Bohdan signs in on the copy, even
    when a pull then changes other keys of it (the repository credits an author, another's
    change of another key): only what she changed is noted, and compared."""

    def switch(self):
        self.accounts.forget(self.address)
        self.accounts.request_code(self.address, OTHER)
        self.accounts.sign_in(self.address, OTHER, self.fake.code_for(OTHER), "Богдан", True, rules=True)

    def retitle(self):
        _, version = self.library.load("0")
        details = self.library.details("0")
        self.library.set_details("0", version, details["header"] | {"title": "Назва Олени"}, {})

    def held(self) -> list:
        return [(c["kind"], c.get("heldCode")) for c in self.syncing.view("0")["changes"] if c["kind"] == "description"]

    def test_a_credit_pulled_after_the_switch_leaves_her_title_held_for_her(self):
        self.sign_in()
        self.syncing.pull("0")
        self.retitle()
        self.switch()
        self.syncing.pull("0")  # Bohdan's: her description is noted as hers
        self.assertEqual(self.held(), [("description", "otherAccount")])
        self.approved(self.their_edit(R1, "Їхнє R1"))  # approved: the repository credits its author
        self.syncing.pull("0")
        self.assertIn(OTHER, [a.get("email") for a in self.doc()["authors"]])
        self.assertEqual(self.held(), [("description", "otherAccount")])
        sent = len(self.pushes())
        self.syncing.push("0")
        self.assertEqual([i["kind"] for inputs in self.pushes()[sent:] for i in inputs], [])
        self.accounts.forget(self.address)
        self.sign_in()
        self.assertEqual(self.held(), [("description", None)])
        self.syncing.push("0")
        [suggestion] = [s for s in self.waiting() if s.kind == "description"]
        self.assertEqual(suggestion.author, self.olena())

    def test_another_key_changed_there_at_the_switch_pull_leaves_her_title_held_for_her(self):
        self.sign_in()
        self.syncing.pull("0")
        self.retitle()
        served = json.loads(self.fake.document_bytes(self.book))
        header = {k: v for k, v in served.items() if k not in ("spec", "id", "createdAt", "updatedAt", "parts")}
        parts = [{k: v for k, v in p.items() if k not in ("records", "status")} for p in served["parts"]]
        self.approved({"kind": "description", "version": self.fake.books[self.book].description_version,
                       "header": header | {"description": "Інший опис"}, "parts": parts})
        self.switch()
        self.syncing.pull("0")  # Bohdan's: takes the other key, and notes her title as hers
        self.assertEqual(self.doc()["description"], "Інший опис")
        self.assertEqual(self.held(), [("description", "otherAccount")])


class AccountSwitchFirstEditsTest(SyncCase):
    """What Bohdan changes on Olena's copy once he is signed in, before his first pull, is his:
    sent by his push under his name, never noted as hers. Hers from before stay hers."""

    own = True

    def switch(self, email=OTHER, name="Богдан"):
        self.accounts.forget(self.address)
        self.accounts.request_code(self.address, email)
        self.accounts.sign_in(self.address, email, self.fake.code_for(email), name, True, rules=True)

    def held(self) -> list:
        return [(c["record"], c.get("heldCode")) for c in self.syncing.view("0")["changes"]]

    def setUp(self):
        super().setUp()
        self.fake.accept(self.book, records=[R1])
        self.syncing.pull("0")
        self.edit(R2, "Олена R2")  # hers: her waiting record, not sent

    def test_his_edit_before_his_first_pull_goes_as_his(self):
        self.switch()
        self.edit(R1, "Богдан R1")  # an accepted record: his suggestion
        self.assertEqual(self.held(), [(R1, None), (R2, "otherAccount")])
        sent = len(self.pushes())
        view = self.syncing.push("0")  # it pulls first, as Bohdan
        self.assertEqual([[(i["kind"], i["record"]) for i in inputs] for inputs in self.pushes()[sent:]], [[("edit", R1)]])
        self.assertEqual(view["pushed"]["sent"], 1)
        [suggestion] = [s for s in self.waiting() if s.keys.get("record") == R1]
        self.assertEqual(suggestion.author, self.fake.account_id(OTHER))
        self.assertEqual(self.held(), [(R1, None), (R2, "otherAccount")])  # R1 his, waiting
        self.accounts.forget(self.address)
        self.sign_in()
        sent = len(self.pushes())
        self.syncing.push("0")  # hers go as hers; his waiting suggestion is not sent again under her name
        self.assertEqual([(i["kind"], i["record"]) for inputs in self.pushes()[sent:] for i in inputs], [("edit", R2)])

    def test_his_edit_before_his_first_pull_is_not_noted_as_hers_at_that_pull(self):
        self.switch()
        self.edit(R1, "Богдан R1")
        self.syncing.pull("0")
        self.assertEqual(self.held(), [(R1, None), (R2, "otherAccount")])
        noted = self.state().extra.get("earlierChanges")
        self.assertEqual(set(noted["records"]), {R2})

    def test_a_third_account_before_any_pull_leaves_his_edit_his(self):
        self.switch()
        self.edit(R1, "Богдан R1")
        self.switch(MARIA, "Марія")
        self.assertEqual(self.held(), [(R1, "otherAccount"), (R2, "otherAccount")])
        sent = len(self.pushes())
        self.syncing.push("0")
        self.assertEqual(self.pushes()[sent:], [])
        self.switch()
        self.assertEqual(self.held(), [(R1, None), (R2, "otherAccount")])


class RecurringRefusalTest(SyncCase):
    """A change the repository refused for what it says (not for what a pull settles) stays
    local and is sent again at each push: the view says why on the change, between pushes."""

    def test_the_refusal_stays_on_the_change_until_it_is_changed_or_taken(self):
        self.sign_in()
        self.syncing.pull("0")
        book = self.doc()
        book["parts"][0]["fields"].append({"key": "mother", "label": {"uk": "Мати", "en": "Mother"}})
        book["parts"][0]["records"].insert(1, birth(NEW, "Новий"))
        book["parts"][0]["records"][1]["fields"]["mother"] = "М"
        self.write_doc(book)
        [refusal] = self.syncing.push("0")["pushed"]["refused"]
        expected = {key: refusal[key] for key in ("code", "message", "problems")}
        self.assertEqual(expected["code"], "invalid_document")
        for view in (self.syncing.view("0"), self.syncing.pull("0")):
            by_kind = {c["kind"]: c for c in view["changes"]}
            self.assertEqual(by_kind["add"].get("refusal"), expected)
            self.assertIsNone(by_kind["description"]["refusal"])  # a suggestion now: nothing refused
        self.edit(NEW, "Новий, виправлений")
        self.assertIsNone(next(c for c in self.syncing.view("0")["changes"] if c["kind"] == "add")["refusal"])
        self.fake.approve(self.waiting()[0].id)
        self.syncing.pull("0")
        self.assertEqual(self.syncing.push("0")["pushed"]["applied"], 1)
        self.assertEqual(self.syncing.view("0")["changes"], [])
        self.assertNotIn("recurring", json.loads(self.files()[1]))


class LostThenRefusedTest(SyncCase):
    """What an earlier push's lost answer noted survives later pushes refused, whole or input by
    input: only a pull says what arrived of it."""

    own = True

    def setUp(self):
        super().setUp()
        self.syncing.pull("0")
        self.edit(R1, "Перше")
        self.wrap = lambda repository: Proxy(repository, after=lose_the_answer)
        with self.assertRaises(RepositoryError):
            self.syncing.push("0")
        self.wrap = lambda repository: repository
        self.edit(R2, "Друге")

    def noted(self) -> list[str]:
        return [n["record"] for n in self.state().unconfirmed]

    def test_a_push_refused_whole(self):
        self.fake.fail_next(409, {"error": {"code": "behind", "message": "Pull first."}})
        view = self.syncing.push("0")
        self.assertEqual((self.noted(), view["pushed"]["needsPull"], view["needsPull"]), ([R1], True, True))
        self.settles(None)  # nothing of it was stored: R2 is sent again as it is

    def test_a_push_whose_input_is_refused(self):
        self.fake.fail_next(200, {"revision": self.fake.books[self.book].revision,
                                  "results": [{"error": {"code": "behind", "message": "Pull first."}}]})
        view = self.syncing.push("0")
        self.assertEqual((self.noted(), view["pushed"]["needsPull"]), ([R1], True))
        self.settles("behind")  # R2 waits for the pull its refusal asks for

    def settles(self, r2_held):
        self.assertEqual({c["record"]: c.get("heldCode") for c in self.syncing.view("0")["changes"]},
                         {R1: "awaiting", R2: r2_held})
        view = self.syncing.pull("0")
        self.assertEqual([(c["record"], c.get("heldCode")) for c in view["changes"]], [(R2, None)])
        self.assertEqual(self.syncing.push("0")["pushed"]["applied"], 1)
        self.assertEqual((self.row(R1).content["fields"]["child"], self.row(R2).content["fields"]["child"]),
                         ("Перше", "Друге"))
        self.assertEqual(self.syncing.pull("0")["changes"], [])


class DescriptionAppliedAndLostTest(SyncCase):
    """The description applied, its pull lost: it is not shown as a change to send, nor sent
    again, and the next pull settles it."""

    own = True

    def test_it_waits_for_the_pull_and_is_not_sent_again(self):
        self.syncing.pull("0")
        book = self.doc()
        book["title"] = "Нова назва"
        self.write_doc(book)
        self.wrap = lambda repository: Proxy(repository, before=no_pull)
        view = self.syncing.push("0")
        self.wrap = lambda repository: repository
        self.assertEqual(view["pushed"]["applied"], 1)
        self.assertEqual(json.loads(self.fake.document_bytes(self.book))["title"], "Нова назва")
        [change] = view["changes"]
        self.assertEqual((change["kind"], change["heldCode"]), ("description", "awaiting"))
        self.assertEqual((view["canPush"], view["changedHere"]["description"], view["needsPull"]), (False, False, True))
        sent = len(self.pushes())
        self.assertEqual(self.syncing.push("0")["pushed"]["sent"], 0)
        self.assertEqual(len(self.pushes()), sent)
        view = self.syncing.pull("0")
        self.assertEqual((view["changes"], view["needsPull"], view["pulled"]["kept"]), ([], False, {"header": [], "parts": []}))
        self.assertEqual(self.doc()["title"], "Нова назва")


class SessionTest(SyncCase):
    def test_push_needs_a_session_and_works_after_signing_in(self):
        self.edit(R1, "Дунай Володимир")
        before = self.files()
        with self.assertRaises(SignInNeeded):
            self.syncing.push("0")
        self.assertEqual(self.files(), before)
        self.sign_in()
        self.assertEqual(self.syncing.push("0")["pushed"]["sent"], 1)

    def test_an_expired_session_sends_nothing_twice(self):
        self.sign_in()
        self.edit(R1, "Дунай Володимир")
        self.syncing.push("0")
        self.fake.expire(self.accounts.token(self.address))
        self.edit(R2, "Стадник Віктор")
        before = self.files()
        with self.assertRaises(SignInNeeded):
            self.syncing.push("0")
        self.assertEqual(self.files(), before)
        self.assertFalse(self.syncing.view("0")["signedIn"])
        self.sign_in()
        self.assertEqual(self.syncing.push("0")["pushed"]["sent"], 1)
        self.assertEqual([[i["record"] for i in p] for p in self.pushes()], [[R1], [R2], [R2]])
        self.assertEqual(sorted(s.keys["record"] for s in self.waiting()), [R1, R2])


class DroppedConnectionTest(SyncCase):
    def setUp(self):
        super().setUp()
        self.sign_in()
        self.syncing.pull("0")  # the account taken: a push asks nothing before it

    def test_a_push_that_cannot_reach_the_repository_changes_nothing(self):
        self.edit(R1, "Дунай Володимир")
        before = self.files()
        self.fake.refuse_connections = True
        with self.assertRaises(RepositoryError) as failed:
            self.syncing.push("0")
        self.assertEqual(failed.exception.code, "unreachable")
        self.assertEqual(self.but_unconfirmed(self.files()), self.but_unconfirmed(before))
        self.assertEqual([u["record"] for u in self.state().unconfirmed], [R1])  # noted, in case it arrived
        self.fake.refuse_connections = False
        self.assertEqual(self.syncing.push("0")["pushed"]["sent"], 0)  # not before a pull says what arrived
        self.syncing.pull("0")
        self.assertEqual(self.syncing.push("0")["pushed"]["sent"], 1)

    def test_a_connection_lost_between_batches_loses_nothing(self):
        self.edit(R1, "Дунай Володимир")
        self.edit(R2, "Стадник Віктор")

        def drop(name):
            if name == "push":
                self.fake.refuse_connections = True
        self.wrap = lambda repository: Proxy(repository, after=drop)
        with mock.patch.object(push_rules, "BATCH", 1), self.assertRaises(RepositoryError):
            self.syncing.push("0")
        self.assertEqual([s.record for s in self.state().suggestions], [R1])
        self.assertEqual([u["record"] for u in self.state().unconfirmed], [R2])
        self.fake.refuse_connections = False
        self.wrap = lambda repository: repository
        self.syncing.pull("0")
        with mock.patch.object(push_rules, "BATCH", 1):
            self.assertEqual(self.syncing.push("0")["pushed"]["sent"], 1)
        self.assertEqual(sorted(s.keys["record"] for s in self.waiting()), [R1, R2])
        self.assertEqual(len(self.fake.suggestions), 2)

    def test_a_push_answered_too_late(self):
        self.edit(R1, "Дунай Володимир")
        before = self.files()
        self.timeout, self.fake.delay = 0.2, 0.6
        with self.assertRaises(RepositoryError) as failed:
            self.syncing.push("0")
        self.assertEqual(failed.exception.code, "unreachable")
        self.assertEqual(self.but_unconfirmed(self.files()), self.but_unconfirmed(before))
        self.assertEqual([u["record"] for u in self.state().unconfirmed], [R1])  # noted, in case it arrived
        deadline = time.monotonic() + 5
        while not self.fake.suggestions and time.monotonic() < deadline:
            time.sleep(0.05)  # the fake took it after all, as a slow repository may
        self.timeout, self.fake.delay = 5.0, 0
        self.syncing.pull("0")
        self.syncing.push("0")
        self.assertEqual([s.keys["record"] for s in self.waiting()], [R1])  # one, whichever
        self.assertEqual(len(self.state().suggestions), 1)

    def test_a_pull_that_cannot_reach_the_repository_changes_nothing(self):
        self.approved(self.their_edit(R2, "Стадник Віктор"))
        self.edit(R1, "Дунай Володимир")
        before = self.files()
        for fail in (lambda: setattr(self.fake, "refuse_connections", True), lambda: self.fake.fail_next(500)):
            fail()
            with self.assertRaises(RepositoryError):
                self.syncing.pull("0")
            self.assertEqual(self.files(), before)
            self.fake.refuse_connections = False
        self.assertEqual(self.syncing.pull("0")["pulled"]["updated"], 1)

    def test_a_pull_answered_too_late(self):
        self.approved(self.their_edit(R2, "Стадник Віктор"))
        before = self.files()
        self.timeout, self.fake.delay = 0.2, 0.6
        with self.assertRaises(RepositoryError):
            self.syncing.pull("0")
        self.assertEqual(self.files(), before)
        self.timeout, self.fake.delay = 5.0, 0
        time.sleep(0.5)
        self.assertEqual(self.syncing.pull("0")["revision"], 2)

    def test_a_state_that_could_not_be_written_after_the_document(self):
        self.edit(R1, "Дунай Володимир")
        book = self.doc()
        book["parts"][0]["records"].append(birth(NEW, "Моє нове"))
        self.write_doc(book)
        token = self.other()
        results = self.repo.push(token, self.book, [
            self.their_edit(R2, "Стадник Віктор"), self.their_remove(R1),
            {"kind": "add", "part": "births", "after": R2, "content": birth(NEXT, "Їхнє нове")}])["results"]
        for result in results:
            if "suggestion" in result:
                self.fake.approve(result["suggestion"])
        self.sync_files.fail = True
        with self.assertRaises(OSError):
            self.syncing.pull("0")
        self.assertEqual(self.state().revision, 1)  # the document was written, the state not
        view = self.syncing.pull("0")
        self.assertEqual(self.state().revision, 4)
        self.assertEqual([r["id"] for r in self.records()], [R1, R2, NEW, NEXT])
        self.assertEqual(self.records()[1]["fields"]["child"], "Стадник Віктор")
        self.assertEqual([c["record"] for c in view["conflicts"]], [R1])  # removed there, changed here
        self.assertEqual([(c["kind"], c["record"]) for c in view["changes"]], [("add", R1), ("add", NEW)])


def lose_the_answer(name):
    """A connection lost once the repository has done the request: the answer never comes."""
    if name == "push":
        raise RepositoryError("unreachable", "the repository cannot be reached")


class UnansweredPushTest(SyncCase):
    """A push the repository stored but whose answer was lost: a later change of the same record
    is a change of its own, sent after the next pull."""

    def setUp(self):
        super().setUp()
        self.sign_in()
        self.syncing.pull("0")

    def test_an_edit(self):
        self.edit(R1, "Перше")
        self.wrap = lambda repository: Proxy(repository, after=lose_the_answer)
        with self.assertRaises(RepositoryError):
            self.syncing.push("0")
        self.assertEqual([u["record"] for u in self.state().unconfirmed], [R1])
        self.wrap = lambda repository: repository
        self.syncing.pull("0")
        self.assertEqual(self.state().unconfirmed, [])
        self.assertEqual(self.syncing.view("0")["changes"][0]["state"], "local")  # no evidence it was this copy's
        self.edit(R1, "Друге")
        view = self.syncing.view("0")
        self.assertEqual(([c["state"] for c in view["changes"]], view["canPush"]), (["local"], True))
        self.assertEqual(self.syncing.push("0")["pushed"]["sent"], 1)
        [waiting] = self.waiting()
        self.assertEqual(waiting.keys["content"]["fields"]["child"], "Друге")

    def test_an_add(self):
        book = self.doc()
        book["parts"][0]["records"].append(birth(NEW, "Перше"))
        self.write_doc(book)
        self.wrap = lambda repository: Proxy(repository, after=lose_the_answer)
        with self.assertRaises(RepositoryError):
            self.syncing.push("0")
        self.wrap = lambda repository: repository
        self.syncing.pull("0")
        self.assertEqual([r["id"] for r in self.records()], [R1, R2, NEW])  # not added twice
        self.assertEqual(self.syncing.view("0")["changes"], [])  # it went in at once
        book = self.doc()
        book["parts"][0]["records"][-1]["fields"]["child"] = "Друге"
        self.write_doc(book)
        self.assertEqual([(c["kind"], c["goes"]) for c in self.syncing.view("0")["changes"]], [("edit", "direct")])
        self.assertEqual(self.syncing.push("0")["pushed"]["applied"], 1)
        self.assertEqual(self.row(NEW).content["fields"]["child"], "Друге")

    def test_a_push_that_never_arrived(self):
        self.edit(R1, "Перше")
        self.fake.refuse_connections = True
        with self.assertRaises(RepositoryError):
            self.syncing.push("0")
        self.assertEqual(len(self.state().unconfirmed), 1)  # noted before it went
        self.fake.refuse_connections = False
        view = self.syncing.pull("0")
        self.assertEqual((self.state().unconfirmed, [c["state"] for c in view["changes"]]), ([], ["local"]))
        self.assertEqual(self.syncing.push("0")["pushed"]["sent"], 1)

    def lost_then_edited(self):
        self.edit(R1, "Перше")
        self.wrap = lambda repository: Proxy(repository, after=lose_the_answer)
        with self.assertRaises(RepositoryError):
            self.syncing.push("0")
        self.wrap = lambda repository: repository
        self.edit(R1, "Друге")

    def assert_second_goes_after_a_pull(self):
        view = self.syncing.pull("0")
        self.assertEqual(([c["state"] for c in view["changes"]], view["canPush"]), (["local"], True))
        self.assertEqual(self.syncing.push("0")["pushed"]["sent"], 1)
        [waiting] = self.waiting()
        self.assertEqual(waiting.keys["content"]["fields"]["child"], "Друге")

    def test_a_lost_answer_then_a_push_with_nothing_sent(self):
        self.lost_then_edited()
        self.assertTrue(self.syncing.push("0")["pushed"]["needsPull"])  # held until a pull
        self.assertEqual([u["content"]["fields"]["child"] for u in self.state().unconfirmed], ["Перше"])
        self.assert_second_goes_after_a_pull()

    def test_two_lost_answers_whose_second_never_arrived(self):
        self.lost_then_edited()
        self.fake.refuse_connections = True
        with self.assertRaises(RepositoryError):
            self.syncing.pull("0")
        self.fake.refuse_connections = False
        self.assert_second_goes_after_a_pull()

    def test_a_push_refused_whole_leaves_no_note(self):
        self.edit(R1, "Перше")
        self.fake.fail_next(409, {"error": {"code": "behind", "message": "Pull first."}})
        self.syncing.push("0")
        self.assertEqual(self.state().unconfirmed, [])


class ExpiringBetweenBatchesTest(SyncCase):
    """501 records: a push of an edit of each goes in two requests."""

    def document(self):
        book = book_copy()
        book["parts"][0]["records"] = [birth(f"rec{n:05d}", f"Запис {n}") for n in range(501)]
        return book

    def test_a_session_ending_between_two_batches_of_one_push(self):
        self.sign_in()
        self.syncing.pull("0")
        book = self.doc()
        for item in book["parts"][0]["records"]:
            item["fields"]["child"] += " (перевірено)"
        self.write_doc(book)

        def expire(name):
            if name == "push":
                self.fake.expire(self.accounts.token(self.address))
        self.wrap = lambda repository: Proxy(repository, after=expire)
        with self.assertRaises(SignInNeeded):
            self.syncing.push("0")
        state = self.state()
        self.assertEqual((len(state.suggestions), state.unconfirmed), (500, []))
        self.wrap = lambda repository: repository
        self.sign_in()
        self.assertEqual(self.syncing.push("0")["pushed"]["sent"], 1)
        self.assertEqual([len(p) for p in self.pushes()], [500, 1, 1])
        self.assertEqual(len(self.waiting()), 501)


    def test_every_request_of_a_push_carries_its_message(self):
        self.sign_in()
        self.syncing.pull("0")
        book = self.doc()
        for item in book["parts"][0]["records"]:
            item["fields"]["child"] += " (перевірено)"
        self.write_doc(book)
        self.syncing.push("0", message="Звірено зі скановим зображенням")
        requests = [json.loads(r["body"]) for r in self.fake.requests
                    if r["method"] == "POST" and r["path"].endswith("/changes") and r["body"]]
        self.assertEqual([(len(each["changes"]), each["message"]) for each in requests],
                         [(500, "Звірено зі скановим зображенням"), (1, "Звірено зі скановим зображенням")])
        commits = self.syncing.commits("0")["commits"]
        self.assertEqual([(c["entries"], c["message"]) for c in commits[:2]],
                         [(1, "Звірено зі скановим зображенням"), (500, "Звірено зі скановим зображенням")])


class ChangedOnDiskTest(SyncCase):
    def test_a_transcript_changed_during_a_pull_is_not_written(self):
        self.approved(self.their_edit(R2, "Стадник Віктор"))
        state_before = self.files()[1]

        def meanwhile(name):
            if name == "changes":
                book = self.doc()
                book["parts"][0]["records"][0]["fields"]["child"] = "Змінено в редакторі"
                self.write_doc(book)
        self.wrap = lambda repository: Proxy(repository, before=meanwhile)
        with self.assertRaises(Conflict) as refused:
            self.syncing.pull("0")
        self.assertIn("changed on disk", str(refused.exception))
        self.assertEqual(self.records()[0]["fields"]["child"], "Змінено в редакторі")
        self.assertEqual(self.records()[1]["fields"]["child"], "Стадник Виктор")
        self.assertEqual(self.files()[1], state_before)
        self.wrap = lambda repository: repository
        self.syncing.pull("0")
        self.assertEqual([r["fields"]["child"] for r in self.records()], ["Змінено в редакторі", "Стадник Віктор"])

    def test_a_second_pull_or_push_waits_for_the_first(self):
        self.sign_in()
        started, release = threading.Event(), threading.Event()

        def hold(name):
            if name == "changes":
                started.set()
                release.wait(5)
        self.wrap = lambda repository: Proxy(repository, before=hold)
        first = threading.Thread(target=self.syncing.pull, args=("0",))
        first.start()
        self.assertTrue(started.wait(5))
        try:
            for action in (self.syncing.pull, self.syncing.push, lambda book: self.syncing.send_again(book, R1)):
                with self.assertRaises(Refused) as refused:
                    action("0")
                self.assertEqual(refused.exception.message, "another pull or push of this book is still running")
            with self.assertRaises(Refused):
                self.syncing.undo("0", record=R1)
            self.assertEqual(self.syncing.view("0")["revision"], 1)  # reading goes on
            self.edit(R1, "Дунай Володимир")  # so does editing: the lock is not held over the network
        finally:
            release.set()
            first.join(5)
        self.wrap = lambda repository: repository
        self.assertEqual(self.syncing.push("0")["pushed"]["sent"], 1)


class OthersDescriptionTest(SyncCase):
    """The description of a book that is not this account's: a change of it is a suggestion; a
    pull follows the repository key by key and keeps what was changed on both sides."""

    def retitle(self, title="Моя назва", part_title=None):
        book = self.doc()
        book["title"] = title
        if part_title is not None:
            book["parts"][0]["title"] = part_title
        self.write_doc(book)

    def their_description(self, **header) -> dict:
        served = json.loads(self.fake.document_bytes(self.book))
        body = {key: value for key, value in served.items() if key not in ("spec", "id", "createdAt", "updatedAt", "parts")}
        parts = [{key: value for key, value in part.items() if key not in ("records", "status")} for part in served["parts"]]
        return {"kind": "description", "version": self.fake.books[self.book].description_version,
                "header": body | header, "parts": parts}

    def test_a_key_changed_on_both_sides_is_kept_and_said(self):
        self.retitle()
        self.approved(self.their_description(title="Їхня назва"))
        view = self.syncing.pull("0")
        self.assertEqual(view["pulled"]["kept"], {"header": ["title"], "parts": []})
        self.assertEqual(self.doc()["title"], "Моя назва")
        self.assertEqual([c["kind"] for c in view["changes"]], ["description"])

    def test_a_key_changed_there_only_is_followed(self):
        self.approved(self.their_description(description="Інший опис"))
        view = self.syncing.pull("0")
        self.assertEqual((view["pulled"]["kept"], view["changes"]), ({"header": [], "parts": []}, []))
        self.assertEqual(self.doc()["description"], "Інший опис")

    def test_by_suggestion(self):
        self.sign_in()
        self.retitle(part_title="Моя частина")
        view = self.syncing.view("0")
        self.assertEqual(view["changes"], [{
            "kind": "description", "title": "Моя назва",
            "before": {"title": "Тестова книга", "parts": {"births": {"title": "Народження"}}},
            "after": {"title": "Моя назва", "parts": {"births": {"title": "Моя частина"}}},
            "state": "local", "goes": "suggestion", "replacesElsewhere": False, "key": "description", "refusal": None}])
        self.assertTrue(view["canPush"])
        self.assertEqual(self.syncing.push("0")["pushed"]["sent"], 1)
        self.assertEqual([s.kind for s in self.waiting()], ["description"])
        self.assertEqual([c["state"] for c in self.syncing.view("0")["changes"]], ["waiting"])

    def test_own_x_keys_are_no_change_survive_a_pull_and_an_undo(self):
        book = self.doc()
        book["x-note"] = "моє"
        book["parts"][0]["x-p"] = "1-9"
        self.write_doc(book)
        self.assertEqual(self.syncing.view("0")["changes"], [])
        self.approved(self.their_edit(R2, "Стадник Віктор"))
        view = self.syncing.pull("0")
        self.assertEqual((view["changes"], view["pulled"]["kept"]), ([], {"header": [], "parts": []}))
        self.retitle(part_title="Моя частина")
        self.syncing.undo("0", description=True)
        book = self.doc()
        self.assertEqual((book["title"], book["x-note"], book["parts"][0]["title"], book["parts"][0]["x-p"]),
                         ("Тестова книга", "моє", "Народження", "1-9"))

    def test_undo_puts_the_base_back(self):
        self.retitle(part_title="Моя частина")
        before = self.doc()
        view = self.syncing.undo("0", description=True)
        self.assertEqual(view["changes"], [])
        book = self.doc()
        self.assertEqual((book["title"], book["parts"][0]["title"]), ("Тестова книга", "Народження"))
        self.assertEqual(book["parts"][0]["records"], before["parts"][0]["records"])
        with self.assertRaises(Invalid):
            self.syncing.undo("0", description=True)
        with self.assertRaises(Invalid):
            self.syncing.undo("0", record=R1, description=True)


class NarrowedYearsTest(SyncCase):
    def document(self):
        book = three_parts()
        book["yearTo"] = 1947
        return book

    def test_a_pull_that_narrows_the_years_says_what_no_longer_fits(self):
        book = self.doc()
        book["parts"][0]["records"][1]["year"] = 1947
        self.write_doc(book)
        self.approved(OthersDescriptionTest.their_description(self, yearTo=1946))
        view = self.syncing.pull("0")
        self.assertEqual(self.doc()["yearTo"], 1946)
        self.assertTrue(any("1947" in problem for problem in view["problems"]), view["problems"])


class RemovedBookTest(SyncCase):
    """A book the repository removed: the view says so with the note; the book stays as it is
    until the person keeps it as a local book, and then nothing is deleted."""

    def test_a_pull_finds_it_removed(self):
        self.edit(R1, "Моє")
        document = self.files()[0]
        self.fake.remove_book(self.book, "Друга копія тієї самої справи.")
        view = self.syncing.pull("0")
        self.assertEqual(view["bookRemoved"], {"note": "Друга копія тієї самої справи."})
        self.assertNotIn("pulled", view)
        self.assertEqual(self.files()[0], document)
        self.assertEqual(self.state().extra["bookRemoved"], {"note": "Друга копія тієї самої справи."})
        self.assertEqual(self.state().revision, 1)
        self.assertFalse(view["canPush"])

    def test_a_check_finds_it_removed_and_then_asks_no_more(self):
        self.fake.remove_book(self.book, "Ні.")
        self.assertEqual(self.syncing.check("0")["bookRemoved"], {"note": "Ні."})
        before = len(self.fake.requests)
        self.assertEqual(self.syncing.check("0")["bookRemoved"], {"note": "Ні."})
        self.assertEqual(len(self.fake.requests), before)

    def test_a_push_finds_it_removed_and_sends_nothing_more(self):
        self.sign_in()
        self.syncing.pull("0")
        self.edit(R1, "Моє")
        self.fake.remove_book(self.book, "Ні.")
        view = self.syncing.push("0")
        self.assertEqual((view["bookRemoved"], view["pushed"]["sent"], self.state().unconfirmed), ({"note": "Ні."}, 0, []))
        before = len(self.fake.requests)
        self.assertEqual(self.syncing.push("0")["pushed"]["sent"], 0)
        self.assertEqual(len(self.fake.requests), before)

    def test_kept_as_a_local_book(self):
        self.edit(R1, "Моє")
        document = json.loads(self.files()[0])
        self.fake.remove_book(self.book, "Ні.")
        self.syncing.pull("0")
        self.folder.joinpath("t.json").rename(self.folder / f"{self.book}.json")  # as publishing names it
        self.library = Library(TranscriptFiles(self.root, FixedClock().stamp), DoneFiles(), ScanFiles(), FixedClock(),
                               self.sync_files)
        state = json.loads((self.folder / ".repository.json").read_text(encoding="utf-8"))
        view = self.syncing.keep_local("0")
        self.assertEqual((view["repository"], view["bookRemoved"]), (None, None))
        self.assertEqual(sorted(p.name for p in self.folder.iterdir()), [".backup", ".repository.removed.json", "t.json"])
        self.assertEqual(json.loads((self.folder / "t.json").read_text(encoding="utf-8")), document)
        self.assertEqual(json.loads((self.folder / ".repository.removed.json").read_text(encoding="utf-8")), state)
        self.assertEqual(self.library.transcript_name("0"), "t.json")

    def test_only_a_removed_book_is_kept_as_a_local_one(self):
        before = self.files()
        with self.assertRaises(Refused) as refused:
            self.syncing.keep_local("0")
        self.assertEqual(refused.exception.message, "this book is still in its repository")
        self.assertEqual(self.files(), before)


class RebaseTest(SyncCase):
    """A state read from a file of format 1 is rebased by its first signed-in pull or push; a
    check only asks, and writes nothing."""

    def setUp(self):
        super().setUp()
        state = self.state().to_dict()
        old = {key: state[key] for key in ("repository", "book", "revision", "header", "parts", "removed", "conflicts",
                                           "suggestions", "unconfirmed")}
        old["records"] = {i: {k: v for k, v in record.items() if k in ("part", "position", "version", "content")}
                          for i, record in state["records"].items()}
        (self.folder / ".repository.json").write_text(dump(old | {"format": 1, "status": "unreviewed",
                                                                  "uploader": False}), encoding="utf-8")
        self.edit(R1, "Моє")

    def test_a_signed_in_check_writes_nothing(self):
        self.sign_in()
        _, version = self.library.load("0")
        before = (hashlib.sha256((self.folder / "t.json").read_bytes()).hexdigest(),
                  hashlib.sha256((self.folder / ".repository.json").read_bytes()).hexdigest())
        view = self.syncing.check("0")
        self.assertEqual((view["rebasing"], view["rebaseNeedsSignIn"], "pulled" in view), (True, False, False))
        self.assertEqual((hashlib.sha256((self.folder / "t.json").read_bytes()).hexdigest(),
                          hashlib.sha256((self.folder / ".repository.json").read_bytes()).hexdigest()), before)
        self.library.save_value("0", version, R2, "fields.child", "typed by the person")  # the page's version holds

    def test_the_first_signed_in_pull_rebases_it(self):
        self.sign_in()
        self.assertTrue(self.syncing.view("0")["rebasing"])
        view = self.syncing.pull("0")
        self.assertEqual((view["rebasing"], view["rebaseNeedsSignIn"]), (False, False))
        state = self.state()
        self.assertEqual((state.rebase, state.account, state.records[R2].review.review), (False, self.olena(), "waiting"))
        self.assertEqual([(c["record"], c["after"]["fields"]["child"]) for c in view["changes"]], [(R1, "Моє")])
        [asked] = [r for r in self.fake.requests if "/changes" in r["path"] and r["method"] == "GET"][-1:]
        self.assertIn("since=0", asked["path"])

    def test_before_it_whose_change_goes_how_is_not_said(self):
        """Whose a record is, and so whether a move of it can be sent, is known once the pull
        has taken the review states: until then a move is held for nothing."""
        doc = self.doc()
        doc["parts"][0]["records"].reverse()
        self.write_doc(doc)
        view = self.syncing.view("0")
        self.assertEqual([(c["kind"], c["record"], c.get("heldCode")) for c in view["changes"]],
                         [("moved", R2, None), ("edit", R1, None)])

    def test_a_review_not_known_yet_is_null_never_left_out(self):
        view = self.syncing.view("0")
        self.assertEqual(view["review"]["records"], {R1: None, R2: None})

    def test_signed_out_it_waits(self):
        before = self.files()
        view = self.syncing.check("0")
        self.assertEqual((view["rebasing"], view["rebaseNeedsSignIn"]), (True, True))
        self.assertEqual(self.files(), before)
        with self.assertRaises(SignInNeeded):
            self.syncing.pull("0")
        self.assertEqual(self.files(), before)

    def test_a_push_rebases_first(self):
        self.sign_in()
        view = self.syncing.push("0")
        self.assertEqual((view["rebasing"], view["pushed"]["sent"]), (False, 1))
        self.assertEqual([s.kind for s in self.waiting()], ["edit"])


class StaleLinesTest(SyncCase):
    """A state taken before the written line was kept, whose records a moderator accepted since:
    no incremental pull brings their lines again, so its next pull asks for everything (`since`
    0), signed in or not, and takes them without touching local work."""

    def setUp(self):
        super().setUp()
        self.fake.accept(self.book, records=[R1], by=self.maria())
        self.syncing.pull("0")
        path = self.folder / ".repository.json"
        data = json.loads(path.read_text(encoding="utf-8"))
        for item in [*data["records"].values(), *data["statuses"].values(), data["description"]]:
            item.pop("written", None)
        path.write_text(dump(data), encoding="utf-8")
        self.edit(R2, "Моє")

    def asked_since(self) -> int:
        """The `since` of the last `changes` the fake was asked."""
        [asked] = [r for r in self.fake.requests if "/changes" in r["path"] and r["method"] == "GET"][-1:]
        return int(re.search(r"since=(\d+)", asked["path"]).group(1))

    def assert_pull_takes_the_lines(self):
        state = self.state()
        self.assertTrue(state.lines_stale())
        self.assertEqual(state.records[R1].review.last["action"], "accepted")
        self.assertNotIn(R1, self.syncing.view("0")["written"]["records"])  # a moderator's accept is no writer
        view = self.syncing.pull("0")
        self.assertEqual(self.asked_since(), 0)
        self.assertEqual(view["pulled"], {"updated": 0, "conflicts": 0, "statusReset": [],
                                          "kept": {"header": [], "parts": []}, "superseded": 0, "accepted": 0,
                                          "rejected": [], "restored": []})
        state = self.state()
        self.assertFalse(state.lines_stale())
        self.assertEqual((view["written"]["records"][R1]["action"], view["written"]["records"][R1]["by"]),
                         ("created", "Seed"))
        self.assertEqual(view["last"]["records"][R1]["action"], "accepted")
        self.assertEqual(([(c["kind"], c["record"], c["after"]["fields"]["child"]) for c in view["changes"]],
                          view["conflicts"]), ([("edit", R2, "Моє")], []))
        self.syncing.pull("0")
        self.assertEqual(self.asked_since(), state.revision)  # its lines taken: pulls go on from its revision

    def test_signed_out_its_next_pull_asks_for_everything(self):
        self.assert_pull_takes_the_lines()

    def test_signed_in_its_next_pull_asks_for_everything(self):
        self.sign_in()
        self.assert_pull_takes_the_lines()


class PublishedEarlierTest(SyncCase):
    """The uploader's own book under a sync file of format 1, with work not pushed yet, against a
    repository that holds the book as a migrated one does: every record, the statuses and the
    description waiting, written by her account. Opening it and waiting (signed in or not)
    writes nothing; the first pull takes the review states and leaves the document as it was;
    then her changes go in at once, and the repository holds what the copy holds."""

    own = True

    def setUp(self):
        super().setUp()
        state = self.state().to_dict()
        old = {key: state[key] for key in ("repository", "book", "revision", "header", "parts", "removed", "conflicts",
                                           "suggestions", "unconfirmed")}
        old["records"] = {i: {k: v for k, v in record.items() if k in ("part", "position", "version", "content")}
                          for i, record in state["records"].items()}
        (self.folder / ".repository.json").write_text(dump(old | {"format": 1, "status": "unreviewed",
                                                                  "uploader": True}), encoding="utf-8")
        doc = self.doc()
        records = doc["parts"][0]["records"]
        records[0]["fields"]["child"] = "Дунай Володимир (виправлено тут)"
        records.insert(0, birth(NEW, "Додано тут"))
        records.pop()  # R2
        doc["title"] += " (уточнено)"
        self.write_doc(doc)
        self.accounts.forget(self.address)

    def hashes(self) -> tuple[str, str]:
        return tuple(hashlib.sha256((self.folder / name).read_bytes()).hexdigest() for name in ("t.json", ".repository.json"))

    def test_check_pull_push(self):
        before = self.hashes()
        document = (self.folder / "t.json").read_bytes()
        view = self.syncing.check("0")  # signed out
        self.assertEqual((view["rebasing"], view["rebaseNeedsSignIn"]), (True, True))
        self.assertEqual(self.hashes(), before)
        self.sign_in()
        view = self.syncing.check("0")
        self.assertEqual((view["rebasing"], view["rebaseNeedsSignIn"]), (True, False))
        self.assertEqual(self.hashes(), before)
        view = self.syncing.pull("0")
        self.assertEqual((view["pulled"]["updated"], view["pulled"]["conflicts"], view["pulled"]["statusReset"]),
                         (0, 0, []))
        self.assertEqual((self.folder / "t.json").read_bytes(), document)
        stored = json.loads((self.folder / ".repository.json").read_text(encoding="utf-8"))
        self.assertEqual((stored["format"], stored.get("rebase"), stored["account"]), (2, None, self.olena()))
        own = {"state": "waiting", "author": "Олена", "own": True}
        self.assertEqual((view["review"]["records"], view["review"]["description"]), ({R1: own, R2: own}, own))
        self.assertEqual([(c["kind"], c.get("record"), c["goes"]) for c in view["changes"]],
                         [("description", None, "direct"), ("add", NEW, "direct"), ("edit", R1, "direct"),
                          ("remove", R2, "direct")])
        view = self.syncing.push("0")
        self.assertEqual((view["pushed"]["applied"], view["pushed"]["sent"], view["changes"]), (4, 4, []))
        served = json.loads(self.fake.document_bytes(self.book))
        local = self.doc()
        self.assertEqual(served["title"], local["title"])
        self.assertEqual(served["parts"][0]["records"], local["parts"][0]["records"])


class ElsewhereTest(SyncCase):
    """Two copies of one book under the same account (a second computer, a download again):
    what one of them sent is waiting at the repository, and the other must neither take it
    back nor take it for its own."""

    def second_copy(self) -> tuple[Syncing, Path]:
        """Copy B, downloaded with the session, beside copy A (`self.folder`)."""
        root = self.dir / "elsewhere"
        folder = root / "Книга"
        folder.mkdir(parents=True)
        download(self.fake, self.book, folder, self.accounts.token(self.address), self.olena())
        library = Library(TranscriptFiles(root, FixedClock().stamp), DoneFiles(), ScanFiles(), FixedClock(), SyncFiles())
        self.second = library
        return Syncing(lambda: library, self.accounts, FixedClock()), folder

    def edit_in(self, library, record_id, value) -> None:
        _, version = library.load("0")
        library.save_value("0", version, record_id, "fields.child", value)

    def test_a_copy_does_not_take_back_what_another_sent(self):
        self.sign_in()
        self.edit(R1, "З першої")
        self.syncing.push("0")
        [sent] = self.waiting()
        other, _ = self.second_copy()
        view = other.view("0")
        self.assertEqual((view["changes"], view["elsewhere"], view["canPush"]), ([], 1, False))
        self.assertEqual(other.pull("0")["elsewhere"], 1)
        self.assertEqual(other.push("0")["pushed"], {"sent": 0, "applied": 0, "refused": [], "withdrawn": 0,
                                                     "needsPull": False, "unknown": 0, "reread": False})
        self.assertEqual(sent.status, "waiting")
        self.assertEqual(self.syncing.view("0")["elsewhere"], 0)

    def test_a_copy_pulled_after_another_sent(self):
        self.sign_in()
        other, _ = self.second_copy()
        self.edit(R1, "З першої")
        self.syncing.push("0")
        view = other.pull("0")
        self.assertEqual((view["changes"], view["elsewhere"]), ([], 1))
        self.assertEqual(other.push("0")["pushed"]["withdrawn"], 0)
        self.assertEqual([s.status for s in self.fake.suggestions.values()], ["waiting"])

    def test_another_edit_of_the_same_record_is_sent_and_replaces_it(self):
        self.sign_in()
        self.edit(R1, "З першої")
        self.syncing.push("0")
        [first] = self.waiting()
        other, _ = self.second_copy()
        self.edit_in(self.second, R1, "З другої")
        view = other.view("0")
        self.assertEqual(([(c["record"], c["state"]) for c in view["changes"]], view["canPush"]), ([(R1, "local")], True))
        self.assertEqual(other.push("0")["pushed"]["sent"], 1)
        [waiting] = self.waiting()
        self.assertEqual((first.status, waiting.keys["content"]["fields"]["child"]), ("withdrawn", "З другої"))
        view = other.view("0")
        self.assertEqual(([c["state"] for c in view["changes"]], view["elsewhere"]), (["waiting"], 0))

    def test_a_change_that_would_replace_another_copys_suggestion_says_so(self):
        self.sign_in()
        self.edit(R1, "З першої")
        self.syncing.push("0")
        other, _ = self.second_copy()
        self.edit_in(self.second, R1, "З другої")
        self.edit_in(self.second, R2, "Інше")
        view = other.view("0")
        self.assertEqual([(c["record"], c["replacesElsewhere"]) for c in view["changes"]], [(R1, True), (R2, False)])
        self.assertEqual([c["replacesElsewhere"] for c in self.syncing.view("0")["changes"]], [False])

    def test_a_pull_says_how_many_of_this_copys_suggestions_another_copy_replaced(self):
        self.sign_in()
        self.edit(R1, "З першої")
        self.syncing.push("0")
        other, _ = self.second_copy()
        self.edit_in(self.second, R1, "З другої")
        other.push("0")
        view = self.syncing.pull("0")
        self.assertEqual(view["pulled"]["superseded"], 1)
        self.assertEqual(([c["state"] for c in view["changes"]], view["elsewhere"]), (["local"], 1))
        self.assertEqual(other.pull("0")["pulled"]["superseded"], 0)

    def test_the_same_edit_made_in_both_copies_is_still_its_own(self):
        self.sign_in()
        self.edit(R1, "Однаково")
        self.syncing.push("0")
        other, _ = self.second_copy()
        self.edit_in(self.second, R1, "Однаково")
        self.assertEqual([c["state"] for c in other.view("0")["changes"]], ["local"])

    def test_the_mark_survives_the_file(self):
        self.sign_in()
        self.edit(R1, "З першої")
        self.syncing.push("0")
        _, folder = self.second_copy()
        stored = json.loads((folder / ".repository.json").read_text(encoding="utf-8"))
        self.assertEqual([s.get("elsewhere") for s in stored["suggestions"]], [True])
        self.assertEqual(SyncState.from_dict(stored).to_dict(), stored)
        self.assertNotIn("elsewhere", json.dumps(self.state().to_dict()))

    def test_a_refusal_of_what_another_copy_sent_is_not_this_ones(self):
        self.sign_in()
        self.edit(R1, "З першої")
        self.syncing.push("0")
        self.fake.reject(self.waiting()[0].id, "No.")
        other, _ = self.second_copy()
        self.edit_in(self.second, R1, "З другої")
        view = other.view("0")
        self.assertEqual(([c["state"] for c in view["changes"]], view["elsewhere"]), (["local"], 0))

    def test_a_lost_answer_of_a_remove_is_sent_again(self):
        self.sign_in()
        self.syncing.pull("0")
        book = self.doc()
        book["parts"][0]["records"].pop(1)
        self.write_doc(book)
        self.wrap = lambda repository: Proxy(repository, after=lose_the_answer)
        with self.assertRaises(RepositoryError):
            self.syncing.push("0")
        self.wrap = lambda repository: repository
        view = self.syncing.pull("0")
        # Nothing tells it from another copy's: it is sent again, and replaces its own.
        self.assertEqual(([c["state"] for c in view["changes"]], view["elsewhere"]), (["local"], 1))
        self.assertEqual(self.syncing.push("0")["pushed"]["sent"], 1)
        self.assertEqual(len(self.waiting()), 1)
        self.syncing.undo("0", record=R2)
        self.assertEqual(self.syncing.push("0")["pushed"]["withdrawn"], 1)
        self.assertEqual(self.waiting(), [])


class UnconfirmedNeedsPullTest(SyncCase):
    def test_an_unanswered_push_asks_for_a_pull_until_one_comes(self):
        self.sign_in()
        self.syncing.pull("0")
        self.edit(R1, "Перше")
        self.wrap = lambda repository: Proxy(repository, after=lose_the_answer)
        with self.assertRaises(RepositoryError):
            self.syncing.push("0")
        self.wrap = lambda repository: repository
        self.assertTrue(self.syncing.view("0")["needsPull"])
        self.syncing.undo("0", record=R1)
        view = self.syncing.push("0")  # nothing to send, but a suggestion of R1 may be waiting there
        self.assertEqual((view["pushed"]["sent"], view["pushed"]["needsPull"], view["needsPull"]), (0, True, True))
        view = self.syncing.pull("0")
        self.assertFalse(view["needsPull"])
        # Nothing tells it from another copy's suggestion, so it is never withdrawn on a note alone.
        self.assertEqual((view["elsewhere"], self.syncing.push("0")["pushed"]["withdrawn"]), (1, 0))


class UnknownSuggestionTest(SyncCase):
    def test_a_suggestion_of_a_kind_this_version_does_not_know_is_in_no_count(self):
        self.sign_in()
        state = self.state()
        data = state.to_dict()
        data["suggestions"] = [{"id": "s1", "kind": "merge", "record": R1, "part": None, "status": "waiting",
                                "note": None, "elsewhere": True}]
        (self.folder / ".repository.json").write_text(dump(data), encoding="utf-8")
        view = self.syncing.view("0")
        self.assertEqual((view["elsewhere"], view["changes"], view["canPush"]), (0, [], False))


class UnansweredAgainstAnotherCopyTest(SyncCase):
    """An unanswered push of this copy and a suggestion another copy sent for the same record:
    the repository says nothing that tells them apart, so the note never claims it."""

    second_copy = ElsewhereTest.second_copy
    edit_in = ElsewhereTest.edit_in

    def test_a_lost_push_does_not_take_another_copys_suggestion(self):
        self.sign_in()
        self.syncing.pull("0")
        other, _ = self.second_copy()
        self.edit_in(self.second, R1, "B")
        other.push("0")
        [theirs] = self.waiting()
        self.edit(R1, "A")

        def lost_before(name):
            if name == "push":
                raise RepositoryError("unreachable", "the repository cannot be reached")
        self.wrap = lambda repository: Proxy(repository, before=lost_before)
        with self.assertRaises(RepositoryError):
            self.syncing.push("0")
        self.wrap = lambda repository: repository
        view = self.syncing.pull("0")
        self.assertEqual(([c["state"] for c in view["changes"]], view["elsewhere"]), (["local"], 1))
        self.syncing.undo("0", record=R1)
        self.assertEqual(self.syncing.push("0")["pushed"]["withdrawn"], 0)
        self.assertEqual(theirs.status, "waiting")

    def test_a_lost_answer_of_this_copy_is_sent_again_and_replaces_its_own(self):
        self.sign_in()
        self.syncing.pull("0")
        self.edit(R1, "A")
        self.wrap = lambda repository: Proxy(repository, after=lose_the_answer)
        with self.assertRaises(RepositoryError):
            self.syncing.push("0")
        self.wrap = lambda repository: repository
        view = self.syncing.pull("0")
        # changes gives no content nor time of a suggestion: it cannot be told for this copy's.
        self.assertEqual([c["state"] for c in view["changes"]], ["local"])
        self.assertEqual(self.syncing.push("0")["pushed"]["sent"], 1)
        [waiting] = self.waiting()
        self.assertEqual(waiting.keys["content"]["fields"]["child"], "A")
        self.assertEqual([c["state"] for c in self.syncing.view("0")["changes"]], ["waiting"])


class RefusedAddDependentsTest(SyncCase):
    """An add the repository refused, sent again, and a record added after it here: the one
    after goes in a request of its own, once the first is answered, so that it lands where
    the person put it."""

    A, B = "eeeeeeeeee01", "eeeeeeeeee02"

    def served_order(self) -> list[str]:
        return [r["id"] for r in json.loads(self.fake.document_bytes(self.book))["parts"][0]["records"]]

    def test_the_record_after_a_refused_add_sent_again_keeps_its_place(self):
        self.sign_in()
        self.syncing.pull("0")
        book = self.doc()
        book["parts"][0]["fields"].append({"key": "mother", "label": {"uk": "Мати", "en": "Mother"}})
        book["parts"][0]["records"].insert(1, birth(self.A, "А"))
        book["parts"][0]["records"][1]["fields"]["mother"] = "М"
        self.write_doc(book)
        view = self.syncing.push("0")
        self.assertEqual([r["code"] for r in view["pushed"]["refused"]], ["invalid_document"])  # the field is not there yet
        [description] = self.waiting()
        self.fake.approve(description.id)
        self.syncing.pull("0")
        book = self.doc()
        book["parts"][0]["records"].insert(2, birth(self.B, "Б"))
        self.write_doc(book)
        view = self.syncing.push("0")
        self.assertEqual(view["pushed"]["applied"], 2)
        self.assertEqual(self.served_order(), [R1, self.A, self.B, R2])
        self.assertEqual([[(i["content"]["id"], i["after"]) for i in inputs] for inputs in self.pushes()[-2:]],
                         [[(self.A, R1)], [(self.B, self.A)]])
        self.assertEqual([r["id"] for r in self.records()], [R1, self.A, self.B, R2])
        self.assertEqual(self.syncing.pull("0")["changes"], [])
        self.assertEqual([r["id"] for r in self.records()], [R1, self.A, self.B, R2])

    def refused_then_b(self):
        """A refused (its field not in the repository yet), the field approved, B added after A."""
        self.sign_in()
        self.syncing.pull("0")
        book = self.doc()
        book["parts"][0]["fields"].append({"key": "mother", "label": {"uk": "Мати", "en": "Mother"}})
        book["parts"][0]["records"].insert(1, birth(self.A, "А"))
        book["parts"][0]["records"][1]["fields"]["mother"] = "М"
        self.write_doc(book)
        self.syncing.push("0")
        self.fake.approve(self.waiting()[0].id)
        self.syncing.pull("0")
        book = self.doc()
        book["parts"][0]["records"].insert(2, birth(self.B, "Б"))
        self.write_doc(book)

    def at_the_second_request(self, act):
        count = {"n": 0}

        def hook(name):
            if name == "push":
                count["n"] += 1
                if count["n"] == 2:
                    act()
        self.wrap = lambda repository: Proxy(repository, before=hook)

    def test_the_second_request_refused_whole_keeps_what_the_first_applied(self):
        self.refused_then_b()
        self.at_the_second_request(lambda: self.fake.throttle(120))
        view = self.syncing.push("0")
        self.wrap = lambda repository: repository
        self.assertEqual((view["pushed"]["applied"], view["throttled"]), (1, {"minutes": 2}))
        self.assertEqual(self.served_order(), [R1, self.A, R2])
        self.assertEqual(self.state().unconfirmed, [])  # the first one's pull came; the second's notes taken back
        self.assertEqual([(c["kind"], c["record"], c.get("heldCode")) for c in self.syncing.view("0")["changes"]],
                         [("add", self.B, None)])
        self.syncing.push("0")
        self.assertEqual(self.served_order(), [R1, self.A, self.B, R2])

    def test_the_second_requests_answer_lost_holds_it_till_a_pull(self):
        self.refused_then_b()
        count = {"n": 0}

        def lose_second(name):
            if name == "push":
                count["n"] += 1
                if count["n"] == 2:
                    raise RepositoryError("unreachable", "the repository cannot be reached")
        self.wrap = lambda repository: Proxy(repository, after=lose_second)
        with self.assertRaises(RepositoryError):
            self.syncing.push("0")
        self.wrap = lambda repository: repository
        self.assertEqual(sorted(n["record"] for n in self.state().unconfirmed), [self.A, self.B])
        self.assertEqual({c["record"]: c.get("heldCode") for c in self.syncing.view("0")["changes"]},
                         {self.A: "awaiting", self.B: "awaiting"})
        self.assertEqual(self.syncing.push("0")["pushed"]["sent"], 0)  # nothing twice before a pull
        self.assertEqual(self.syncing.pull("0")["changes"], [])
        self.assertEqual(self.served_order(), [R1, self.A, self.B, R2])
        self.assertEqual([r["id"] for r in self.records()], [R1, self.A, self.B, R2])


if __name__ == "__main__":
    unittest.main()
