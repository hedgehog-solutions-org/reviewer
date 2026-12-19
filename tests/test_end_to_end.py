"""The Reviewer against a real repository server run on this computer: two people, each with
their own app (its own settings folder, its own folder of books), a third app that only
downloads, and the repository's admin, who moderates.

Skipped unless REPOSITORY_URL is set, and refused unless its host is this computer's own: it
publishes, signs in and moderates, so it must never reach a repository people use. See the
README ("The end-to-end test") for starting the server on fresh local state; then

    REPOSITORY_URL=http://127.0.0.1:8787 REPOSITORY_LOG=<the server's output> make e2e

REPOSITORY_LOG names the file the server's output goes to: with MAIL_MODE=log the server
writes each sign-in code there as a JSON line, which is how this test reads them.
REPOSITORY_ADMIN is the server's ADMIN_EMAIL (admin@example.org by default, as the server's
wrangler.jsonc has it). Record search needs the server's indexing job: the test runs it once
through `/__scheduled`, which `wrangler dev --test-scheduled` answers.

Everything the contributors do goes through the Reviewer's own local API, as the page sends it;
the admin signs in and moderates (accept, reject, approve, remove) straight through the repository.
The scenarios run in order, each on what the one before left; each checks
the documents and sync files on disk as well as the answers.

Every run needs fresh server state: an address may ask for 5 sign-in codes an hour, and an
account may publish 10 books a day.
"""
import copy
import ipaddress
import json
import os
import secrets
import stat
import tempfile
import threading
import time
import unittest
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

from fixtures import BOOK, R1, R2, dump
from reviewer.composition import build_accounts, build_downloads, build_session, build_syncing, load_settings
from reviewer.interfaces.http.server import make_server

URL = os.environ.get("REPOSITORY_URL", "")
LOG = os.environ.get("REPOSITORY_LOG", "")
ADMIN = os.environ.get("REPOSITORY_ADMIN", "admin@example.org")

R3, R4, R5, R6, R7 = "aaaaaaaaaa03", "aaaaaaaaaa04", "aaaaaaaaaa05", "aaaaaaaaaa06", "aaaaaaaaaa07"
ADDED = "eeeeeeeeee01"
# A built-in repository that is never there: nothing in this test may reach the real one.
NOWHERE = "https://127.0.0.1:9"


def is_loopback(url: str) -> bool:
    host = urllib.parse.urlsplit(url).hostname or ""
    if host == "localhost":
        return True
    try:
        return ipaddress.ip_address(host).is_loopback
    except ValueError:
        return False


class NotThisComputer(Exception):
    """The end-to-end test was pointed somewhere it must never go."""


def require_this_computer(url: str, log: str) -> None:
    """Refuse, hard, a repository that is not this computer's own: a guard that is not an
    `assert`, which `python -O` would strip, and not a skip, which would pass for success."""
    if not is_loopback(url):
        raise NotThisComputer(f"REPOSITORY_URL must be this computer's own address, not {url}")
    if not log or not Path(log).is_file():
        raise NotThisComputer("REPOSITORY_LOG must name the file the server's output goes to")


def call(base, method, path, body=None, token=None, headers=None):
    """(status, decoded JSON or None)."""
    data = json.dumps(body).encode() if body is not None else None
    sent = {"Content-Type": "application/json"} if data is not None else {}
    if token:
        sent["Authorization"] = f"Bearer {token}"
    sent.update(headers or {})
    request = urllib.request.Request(base + path, data=data, method=method, headers=sent)
    try:
        with urllib.request.urlopen(request, timeout=60) as answer:
            status, raw = answer.status, answer.read()
    except urllib.error.HTTPError as error:
        status, raw = error.code, error.read()
    try:
        return status, (json.loads(raw) if raw else None)
    except ValueError:
        return status, raw.decode("utf-8", "replace")


class CodeLog:
    """The sign-in codes the server writes to its output."""

    def __init__(self, path: str):
        self.path = Path(path)

    def mark(self) -> int:
        return self.path.stat().st_size

    def mails(self, since: int) -> list[dict]:
        """The e-mails about comments the server wrote to its output after `since`, oldest first."""
        with self.path.open("rb") as log:
            log.seek(since)
            lines = log.read().decode("utf-8", "replace").splitlines()
        found = []
        for line in lines:
            start = line.find("{")
            try:
                entry = json.loads(line[start:]) if start >= 0 else None
            except ValueError:
                continue
            if isinstance(entry, dict) and entry.get("event") == "discussion_mail":
                found.append(entry)
        return found

    def mail(self, to: str, since: int) -> dict:
        deadline = time.monotonic() + 20
        while time.monotonic() < deadline:
            found = [m for m in self.mails(since) if m.get("to") == to]
            if found:
                return found[-1]
            time.sleep(0.2)
        raise AssertionError(f"no e-mail about a comment to {to} in {self.path}")

    def code(self, email: str, since: int) -> str:
        deadline = time.monotonic() + 20
        while time.monotonic() < deadline:
            with self.path.open("rb") as log:
                log.seek(since)
                lines = log.read().decode("utf-8", "replace").splitlines()
            found = None
            for line in lines:
                start = line.find("{")
                try:
                    entry = json.loads(line[start:]) if start >= 0 else None
                except ValueError:
                    continue
                if isinstance(entry, dict) and entry.get("event") == "sign_in_code" and entry.get("to") == email:
                    found = entry["code"]
            if found:
                return found
            time.sleep(0.2)
        raise AssertionError(f"no sign-in code for {email} in {self.path}")


class App:
    """One person's Reviewer: its settings in `home`, wired as the dev server wires it."""

    def __init__(self, home: Path):
        self.settings_path = home / "settings" / "settings.json"
        settings = load_settings(self.settings_path)
        self.accounts = build_accounts(settings, self.settings_path, built_in_address=NOWHERE)
        self.session = build_session(settings, accounts=self.accounts)
        syncing = build_syncing(self.session, self.accounts)
        self.server = make_server(self.session, 0, accounts=self.accounts, syncing=syncing,
                                  downloads=build_downloads(self.session, self.accounts, syncing.lock))
        self.base = f"http://127.0.0.1:{self.server.server_address[1]}"
        threading.Thread(target=self.server.serve_forever, daemon=True).start()

    def stop(self):
        self.server.shutdown()
        self.server.server_close()

    def json(self, method, path, body=None):
        return call(self.base, method, path, body)

    def ok(self, method, path, body=None):
        status, answer = self.json(method, path, body)
        if status != 200:
            raise AssertionError(f"{method} {path}: {status} {answer}")
        return answer

    def book_id(self, folder: Path) -> str:
        """The local id the page knows the book in `folder` by."""
        return str([Path(f).resolve() for f in self.session.library.folders].index(folder.resolve()))

    def edit(self, book, record, value, key="fields.child"):
        version = self.ok("GET", f"/api/books/{book}")["version"]
        return self.ok("PUT", f"/api/books/{book}", {"version": version, "record": record, "key": key, "value": value})


def read(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def records(document: dict, part: str = "births") -> list[dict]:
    return next(p for p in document["parts"] if p["id"] == part)["records"]


def record(document: dict, record_id: str) -> dict | None:
    return next((r for p in document["parts"] for r in p["records"] if r["id"] == record_id), None)


def child(document: dict, record_id: str) -> str | None:
    found = record(document, record_id)
    return found["fields"].get("child") if found else None


def kinds(view: dict) -> list[tuple]:
    """The view's changes as (kind, record or part, state, goes), in its order."""
    return [(c["kind"], c.get("record") or c.get("part"), c["state"], c["goes"]) for c in view["changes"]]


class GuardTest(unittest.TestCase):
    """Run every time: the guard itself, without a repository."""

    def test_another_host_is_refused_hard(self):
        with tempfile.NamedTemporaryFile() as log:
            for url in ("https://ged.example.org", "http://10.0.0.1:8787", "http://127.0.0.1.example.org"):
                with self.subTest(url=url), self.assertRaises(NotThisComputer):
                    require_this_computer(url, log.name)
            require_this_computer("http://127.0.0.1:8787", log.name)
            require_this_computer("http://localhost:8787", log.name)
        with self.assertRaises(NotThisComputer):
            require_this_computer("http://127.0.0.1:8787", "")


@unittest.skipUnless(URL, "REPOSITORY_URL is not set: the end-to-end test needs a repository run on this computer")
class EndToEndTest(unittest.TestCase):
    """Olena publishes a book and works on it; Bohdan downloads it, adds and suggests; the
    admin decides; a third app finds a record and downloads the book at it."""

    failed = False

    @classmethod
    def setUpClass(cls):
        require_this_computer(URL, LOG)
        cls.url = URL.rstrip("/")
        cls.log = CodeLog(LOG)
        tmp = tempfile.TemporaryDirectory()
        cls.addClassCleanup(tmp.cleanup)
        cls.tmp = Path(tmp.name).resolve()
        cls.run_id = secrets.token_hex(4)  # every run its own accounts and archive file
        cls.olena_email = f"olena-{cls.run_id}@example.org"
        cls.bohdan_email = f"bohdan-{cls.run_id}@example.org"
        cls.olena = App(cls.tmp / "home-olena")
        cls.bohdan = App(cls.tmp / "home-bohdan")
        cls.reader = App(cls.tmp / "home-reader")
        for app in (cls.olena, cls.bohdan, cls.reader):
            cls.addClassCleanup(app.stop)
        cls.admin_token = None

    def setUp(self):
        if EndToEndTest.failed:
            self.skipTest("an earlier scenario failed")

    def run(self, result=None):
        before = len(result.failures) + len(result.errors) if result else 0
        outcome = super().run(result)
        if result and len(result.failures) + len(result.errors) > before:
            EndToEndTest.failed = True
        return outcome

    # The repository, straight

    def repo(self, method, path, body=None, token=None):
        return call(self.url, method, path, body, token)

    def admin(self) -> str:
        if EndToEndTest.admin_token is None:
            # Bootstrap with a confirmation, then sign in as an existing admin without one.
            for fields in ({"name": "Admin", "rules": True}, {}):
                mark = self.log.mark()
                self.assertEqual(self.repo("POST", "/v1/auth/code", {"email": ADMIN})[0], 204)
                code = self.log.code(ADMIN, mark)
                status, answer = self.repo("POST", "/v1/auth/session", {"email": ADMIN, "code": code} | fields)
                self.assertEqual(status, 200, answer)
                self.assertEqual(answer["account"]["role"], "admin")
            EndToEndTest.admin_token = answer["token"]
        return EndToEndTest.admin_token

    def revision(self, book=None) -> int:
        status, summary = self.repo("GET", f"/v1/books/{book or self.book}")
        self.assertEqual(status, 200, summary)
        return summary["revision"]

    def accept(self, **scope) -> dict:
        status, answer = self.repo("POST", f"/v1/books/{self.book}/accept", {"revision": self.revision(), **scope},
                                   token=self.admin())
        self.assertEqual(status, 200, answer)
        self.assertEqual(answer.get("skipped", []), [], answer)
        return answer

    def reject(self, note, **scope) -> dict:
        status, answer = self.repo("POST", f"/v1/books/{self.book}/reject",
                                   {"revision": self.revision(), "note": note, **scope}, token=self.admin())
        self.assertEqual(status, 200, answer)
        self.assertEqual(answer.get("skipped", []), [], answer)
        return answer

    def waiting(self) -> list[dict]:
        status, answer = self.repo("GET", f"/v1/suggestions?book={self.book}", token=self.admin())
        self.assertEqual(status, 200, answer)
        return answer["suggestions"]

    def approve(self, suggestion, note=None):
        status, answer = self.repo("POST", f"/v1/suggestions/{suggestion['id']}/approve",
                                   {"note": note} if note else None, token=self.admin())
        self.assertEqual(status, 200, answer)
        return answer["revision"]

    def reject_suggestion(self, suggestion, note):
        status, answer = self.repo("POST", f"/v1/suggestions/{suggestion['id']}/reject", {"note": note},
                                   token=self.admin())
        self.assertEqual(status, 204, answer)

    def served(self, book=None) -> dict:
        status, document = self.repo("GET", f"/v1/books/{book or self.book}/document")
        self.assertEqual(status, 200, document)
        return document

    def entry(self, record_id) -> dict:
        """The repository's RecordEntry of a record, as the admin reads it."""
        status, answer = self.repo("GET", f"/v1/books/{self.book}/changes?since=0", token=self.admin())
        self.assertEqual(status, 200, answer)
        return next(r for r in answer["records"] if r["id"] == record_id)

    # The two people's folders

    @property
    def book(self) -> str:
        return EndToEndTest.book_id

    def olena_file(self) -> Path:
        return EndToEndTest.olena_folder / f"{self.book}.json"

    def bohdan_file(self) -> Path:
        return EndToEndTest.bohdan_folder / f"{self.book}.json"

    def state(self, folder: Path) -> dict:
        return read(folder / ".repository.json")

    def ids(self):
        return self.olena.book_id(self.olena_folder), self.bohdan.book_id(self.bohdan_folder)

    def pull_both(self) -> tuple[dict, dict]:
        olena, bohdan = self.ids()
        return self.olena.ok("POST", f"/api/books/{olena}/pull"), self.bohdan.ok("POST", f"/api/books/{bohdan}/pull")

    def sign_in_body(self, app: App, email: str) -> dict:
        mark = self.log.mark()
        self.assertEqual(app.json("POST", "/api/repositories/code", {"repository": self.url, "email": email}),
                         (200, {}))
        return {"repository": self.url, "email": email, "code": self.log.code(email, mark)}

    def sign_in(self, app: App, email: str, name: str):
        body = self.sign_in_body(app, email)
        status, answer = app.json("POST", "/api/repositories/session", body | {"rules": True})
        self.assertEqual((status, answer.get("need")), (422, "name"), answer)
        body |= {"name": name}
        status, answer = app.json("POST", "/api/repositories/session", body)
        self.assertEqual((status, answer.get("code")), (422, "rules_required"), answer)
        self.assertIsNone(app.accounts.token(self.url))
        status, answer = app.json("POST", "/api/repositories/session", body | {"rules": True})
        self.assertEqual(status, 200, answer)
        self.assertEqual((answer["account"]["name"], answer["account"]["role"]), (name, "contributor"))
        self.assertNotIn(email, json.dumps(answer))

    def test_01_contributors_need_rules_at_every_sign_in(self):
        for app in (self.olena, self.bohdan, self.reader):
            listed = app.ok("POST", "/api/repositories", {"address": self.url})["repositories"]
            self.assertEqual([(r["address"], r["name"]) for r in listed if not r["builtIn"]],
                             [(self.url, "Local repository")])
        self.sign_in(self.olena, self.olena_email, "Олена")
        self.sign_in(self.bohdan, self.bohdan_email, "Богдан")
        self.olena.ok("DELETE", "/api/repositories/session", {"repository": self.url})
        body = self.sign_in_body(self.olena, self.olena_email)
        status, answer = self.olena.json("POST", "/api/repositories/session", body)
        self.assertEqual((status, answer.get("code")), (422, "rules_required"), answer)
        self.assertIsNone(self.olena.accounts.token(self.url))
        self.olena.ok("POST", "/api/repositories/session", body | {"rules": True})
        for app, name in ((self.olena, "Олена"), (self.bohdan, "Богдан")):
            [entry] = [r for r in app.ok("GET", "/api/repositories")["repositories"] if r["address"] == self.url]
            self.assertEqual(entry["account"]["name"], name)
            self.assertEqual(set(entry), {"address", "name", "builtIn", "account"})
            tokens = app.settings_path.with_name("tokens.json")
            self.assertEqual(stat.S_IMODE(tokens.stat().st_mode), 0o600)
            token = app.accounts.token(self.url)
            self.assertIn(token, tokens.read_text(encoding="utf-8"))
            self.assertNotIn(token, app.settings_path.read_text(encoding="utf-8"))
            status, account = self.repo("GET", "/v1/account", token=token)
            self.assertEqual((status, account["name"]), (200, name))
            EndToEndTest.accounts = getattr(EndToEndTest, "accounts", {}) | {name: account["id"]}

    def test_02_the_details_form_before_publishing(self):
        root = self.tmp / "olena-books"
        folder = root / "Метрична книга"
        folder.mkdir(parents=True)
        book = copy.deepcopy(BOOK)
        book["archive"] = {**book["archive"], "file": f"e2e-{self.run_id}"}
        births = book["parts"][0]
        births["records"] += [
            {"id": R3, "type": "birth", "year": 1946, "no": "3", "scans": [], "fields": {"child": "Третій запис"}},
            {"id": R4, "type": "birth", "year": 1946, "no": "4", "scans": [], "fields": {"child": "Четвертий запис"}},
            {"id": R5, "type": "birth", "year": 1946, "no": "5", "scans": [], "fields": {"child": "П'ятий запис"}},
            {"id": R6, "type": "birth", "year": 1946, "no": "6", "scans": [],
             "fields": {"child": "Коваль Сергей", "father": "Коваль Петро"}},
            {"id": R7, "type": "birth", "year": 1946, "no": "7", "scans": [], "fields": {"child": "Сьомий запис"}},
        ]
        (folder / "t.json").write_text(dump(book), encoding="utf-8")
        self.olena.ok("POST", "/api/open", {"path": str(root)})
        local = self.olena.book_id(folder)
        details = self.olena.ok("GET", f"/api/books/{local}/details")
        self.assertEqual((details["header"]["title"], details["credited"]), ("Тестова книга", []))
        self.assertEqual([p["id"] for p in details["parts"]], ["births"])
        header = details["header"] | {"title": f"Тестова книга {self.run_id}",
                                      "description": "Метрична книга сільради: народження, 1946."}
        status, answer = self.olena.json("PUT", f"/api/books/{local}/details",
                                         {"version": details["version"], "header": header | {"yearFrom": 1950},
                                          "parts": {}})
        self.assertEqual(status, 422, answer)  # the validator's word: years outside the records
        self.assertTrue(answer["problems"])
        self.assertEqual(read(folder / "t.json")["title"], "Тестова книга")  # nothing written
        self.olena.ok("PUT", f"/api/books/{local}/details",
                      {"version": details["version"], "header": header, "parts": {"births": {"title": "Народження"}}})
        written = read(folder / "t.json")
        self.assertEqual((written["title"], written["description"], written["id"], written["createdAt"]),
                         (f"Тестова книга {self.run_id}", "Метрична книга сільради: народження, 1946.", "b1",
                          "2026-11-20"))
        EndToEndTest.olena_root = root
        EndToEndTest.olena_new = folder

    def test_03_publish_every_record_waiting_and_own(self):
        folder = EndToEndTest.olena_new
        local = self.olena.book_id(folder)
        self.assertEqual(self.olena.ok("GET", f"/api/books/{local}/duplicates?repository={self.url}"), {"books": []})
        view = self.olena.ok("POST", f"/api/books/{local}/publish", {"repository": self.url})
        EndToEndTest.book_id = view["published"]["id"]
        EndToEndTest.olena_folder = folder
        self.assertEqual(view["published"], {"id": self.book, "finished": True})
        self.assertEqual((view["revision"], view["changes"], view["progress"]), (1, [], {"records": 7, "accepted": 0}))
        every = [R1, R2, R3, R4, R5, R6, R7]
        self.assertEqual(sorted(view["review"]["records"]), every)
        self.assertTrue(all(r == {"state": "waiting", "author": "Олена", "own": True}
                            for r in view["review"]["records"].values()), view["review"])
        self.assertEqual(view["review"]["description"], {"state": "waiting", "author": "Олена", "own": True})
        self.assertEqual(view["review"]["parts"], {})  # a draft part is accepted by rule
        self.assertEqual({line["action"] for line in view["last"]["records"].values()}, {"created"})
        # A last line and a written line carry the e-mail address of the account that acted.
        self.assertEqual({(line["by"], line["email"]) for line in view["last"]["records"].values()},
                         {("Олена", self.olena_email)})
        self.assertEqual(view["written"]["records"], view["last"]["records"])  # the author's own `created`
        self.assertEqual(sorted(view["written"]["records"]), every)
        self.assertFalse((folder / "t.json").exists())
        self.assertFalse((folder / ".publishing.json").exists())
        self.assertEqual(read(self.olena_file())["id"], self.book)
        state = self.state(folder)
        self.assertEqual((state["format"], state["repository"], state["book"], state["revision"], state["account"]),
                         (2, self.url, self.book, 1, self.accounts["Олена"]))
        self.assertEqual(sorted(state["records"]), every)
        self.assertEqual({(r["review"], r["author"]["name"]) for r in state["records"].values()},
                         {("waiting", "Олена")})
        status, summary = self.repo("GET", f"/v1/books/{self.book}")
        self.assertEqual((status, summary["records"], summary["accepted"], summary["descriptionReview"],
                          summary["uploader"]), (200, 7, 0, "waiting", "Олена"))
        self.assertEqual(records(self.served()), records(read(self.olena_file())))

    def test_04_the_duplicate_check_on_a_second_publish(self):
        folder = self.olena_root / "Копія"
        folder.mkdir()
        copy_ = copy.deepcopy(read(self.olena_file()))
        copy_["id"] = "b1"
        copy_["title"] = "Друга копія тієї ж справи"
        (folder / "t.json").write_text(dump(copy_), encoding="utf-8")
        self.olena.ok("POST", "/api/open", {"path": str(self.olena_root)})
        local = self.olena.book_id(folder)
        found = self.olena.ok("GET", f"/api/books/{local}/duplicates?repository={self.url}")["books"]
        self.assertEqual([b["id"] for b in found], [self.book])
        self.assertEqual(found[0]["archive"]["file"], f"e2e-{self.run_id}")
        (folder / "t.json").unlink()
        folder.rmdir()
        self.olena.ok("POST", "/api/open", {"path": str(self.olena_root)})

    def test_05_download_as_the_second_account(self):
        query = urllib.parse.urlencode({"repository": self.url, "q": self.run_id})
        found = self.bohdan.ok("GET", f"/api/repositories/books?{query}")
        self.assertEqual(([b["id"] for b in found["books"]], found["next"]), ([self.book], None))
        self.assertEqual((found["books"][0]["records"], found["books"][0]["accepted"]), (7, 0))
        folder = self.tmp / "bohdan-books" / "Завантажена"
        folder.mkdir(parents=True)
        state = self.bohdan.ok("POST", "/api/repositories/download",
                               {"repository": self.url, "book": self.book, "folder": str(folder)})
        self.assertEqual(state["folder"], str(folder))
        EndToEndTest.bohdan_folder = folder
        self.assertEqual(read(self.bohdan_file()), self.served())
        sync = self.state(folder)
        self.assertEqual((sync["book"], sync["revision"], sync["account"]), (self.book, 1, self.accounts["Богдан"]))
        view = self.bohdan.ok("GET", f"/api/books/{self.bohdan.book_id(folder)}/sync")
        self.assertEqual((view["changes"], view["conflicts"], view["signedIn"]), ([], [], True))
        self.assertEqual(view["review"]["records"][R1], {"state": "waiting", "author": "Олена", "own": False})

    def test_06_an_own_waiting_record_edited_is_applied(self):
        olena, _ = self.ids()
        self.olena.edit(olena, R1, "Дунай __Володимир__")
        view = self.olena.ok("GET", f"/api/books/{olena}/sync")
        self.assertEqual(kinds(view), [("edit", R1, "local", "direct")])
        self.assertEqual(view["changedHere"]["records"], [R1])
        view = self.olena.ok("POST", f"/api/books/{olena}/push")
        self.assertEqual((view["pushed"]["sent"], view["pushed"]["applied"]), (1, 1), view["pushed"])
        self.assertEqual((view["changes"], view["revision"]), ([], 2))
        self.assertEqual(child(self.served(), R1), "Дунай __Володимир__")
        base = self.state(self.olena_folder)["records"][R1]
        self.assertEqual((base["version"], base["review"], base["last"]["action"], base["last"]["by"]),
                         (2, "waiting", "changed", "Олена"))
        self.assertEqual(self.waiting(), [])  # applied, not a suggestion
        _, bohdan = self.ids()
        view = self.bohdan.ok("POST", f"/api/books/{bohdan}/pull")
        self.assertEqual((view["revision"], view["pulled"]["updated"]), (2, 1))
        self.assertEqual(child(read(self.bohdan_file()), R1), "Дунай __Володимир__")

    def test_07_accepted_then_the_authors_edit_is_a_suggestion_approved_with_credit(self):
        olena, bohdan = self.ids()
        self.assertEqual(self.accept(records=[R1])["accepted"], 1)
        view = self.olena.ok("POST", f"/api/books/{olena}/pull")
        self.assertNotIn(R1, view["review"]["records"])
        self.assertEqual(view["last"]["records"][R1]["action"], "accepted")
        self.assertEqual((view["last"]["records"][R1]["by"], view["last"]["records"][R1]["email"]), ("Admin", ADMIN))
        # `written` is still the author's own `changed` (test 6), not the admin's accept.
        written = view["written"]["records"][R1]
        self.assertEqual((written["action"], written["by"], written["email"]), ("changed", "Олена", self.olena_email))
        self.assertEqual(view["progress"], {"records": 7, "accepted": 1})
        self.assertEqual(self.state(self.olena_folder)["records"][R1]["review"], "accepted")
        self.olena.edit(olena, R1, "Дунай Володимир Іванович")
        view = self.olena.ok("GET", f"/api/books/{olena}/sync")
        self.assertEqual(kinds(view), [("edit", R1, "local", "suggestion")])
        view = self.olena.ok("POST", f"/api/books/{olena}/push")
        self.assertEqual((view["pushed"]["sent"], view["pushed"]["applied"]), (1, 0), view["pushed"])
        self.assertEqual(kinds(view), [("edit", R1, "waiting", "suggestion")])
        self.assertEqual(child(self.served(), R1), "Дунай __Володимир__")  # the accepted text is served
        [suggestion] = self.waiting()
        self.assertEqual((suggestion["kind"], suggestion["record"], suggestion["author"]), ("edit", R1, "Олена"))
        self.approve(suggestion, "Звірено зі сканом.")
        for app, number, path in ((self.olena, olena, self.olena_file), (self.bohdan, bohdan, self.bohdan_file)):
            view = app.ok("POST", f"/api/books/{number}/pull")
            self.assertEqual((view["changes"], view["conflicts"]), ([], []))
            document = read(path())
            self.assertEqual(child(document, R1), "Дунай Володимир Іванович")
            # The author of an approved suggestion is credited in the book's authors.
            self.assertIn({"name": "Олена", "email": self.olena_email, "role": "editor"}, document["authors"])
            self.assertEqual(self.state(path().parent)["records"][R1]["last"]["action"], "approved")
            # The text is the suggestion author's, let in by the admin: `written` names the author.
            last, written = view["last"]["records"][R1], view["written"]["records"][R1]
            self.assertEqual((last["action"], last["by"], last["email"]), ("approved", "Admin", ADMIN))
            self.assertEqual((written["action"], written["by"], written["email"]),
                             ("changed", "Олена", self.olena_email))
            self.assertEqual(written["at"], last["at"])  # when it was approved
        self.assertEqual([s["status"] for s in self.state(self.olena_folder)["suggestions"]
                          if s["id"] == suggestion["id"]], ["approved"])

    def test_08_an_add_applied_at_once_where_the_document_has_it_and_a_move(self):
        olena, bohdan = self.ids()
        document = read(self.bohdan_file())
        births = records(document)
        births.insert(2, {"id": ADDED, "type": "birth", "year": 1946, "no": "2а", "scans": [],
                          "fields": {"child": "Хлиборо__б__ Доданий"}})
        self.bohdan_file().write_text(dump(document), encoding="utf-8")
        view = self.bohdan.ok("GET", f"/api/books/{bohdan}/sync")
        self.assertEqual(kinds(view), [("add", ADDED, "local", "direct")])
        view = self.bohdan.ok("POST", f"/api/books/{bohdan}/push")
        self.assertEqual((view["pushed"]["sent"], view["pushed"]["applied"]), (1, 1), view["pushed"])
        self.assertEqual(view["changes"], [])
        self.assertEqual(view["review"]["records"][ADDED], {"state": "waiting", "author": "Богдан", "own": True})
        order = [R1, R2, ADDED, R3, R4, R5, R6, R7]
        self.assertEqual([r["id"] for r in records(self.served())], order)
        view = self.olena.ok("POST", f"/api/books/{olena}/pull")
        self.assertEqual([r["id"] for r in records(read(self.olena_file()))], order)
        self.assertEqual(view["review"]["records"][ADDED], {"state": "waiting", "author": "Богдан", "own": False})
        # The author moves an own waiting record: an edit with its new place, applied.
        document = read(self.olena_file())
        births = records(document)
        moved = births.pop(births.index(record(document, R7)))
        births.insert(1, moved)
        self.olena_file().write_text(dump(document), encoding="utf-8")
        view = self.olena.ok("GET", f"/api/books/{olena}/sync")
        [change] = view["changes"]
        self.assertEqual((change["kind"], change["record"], change["goes"]), ("moved", R7, "direct"))
        self.assertEqual(change.get("from"), {"part": "births", "after": R6})
        view = self.olena.ok("POST", f"/api/books/{olena}/push")
        self.assertEqual((view["pushed"]["applied"], view["changes"]), (1, []), view["pushed"])
        order = [R1, R7, R2, ADDED, R3, R4, R5, R6]
        self.assertEqual([r["id"] for r in records(self.served())], order)
        self.bohdan.ok("POST", f"/api/books/{bohdan}/pull")
        self.assertEqual([r["id"] for r in records(read(self.bohdan_file()))], order)

    def test_09_a_remove_of_an_own_waiting_record(self):
        olena, bohdan = self.ids()
        document = read(self.olena_file())
        records(document)[:] = [r for r in records(document) if r["id"] != R3]
        self.olena_file().write_text(dump(document), encoding="utf-8")
        view = self.olena.ok("GET", f"/api/books/{olena}/sync")
        self.assertEqual(kinds(view), [("remove", R3, "local", "direct")])
        view = self.olena.ok("POST", f"/api/books/{olena}/push")
        self.assertEqual((view["pushed"]["applied"], view["changes"]), (1, []), view["pushed"])
        self.assertIn(R3, self.state(self.olena_folder)["removed"])
        self.assertIsNone(record(self.served(), R3))
        view = self.bohdan.ok("POST", f"/api/books/{bohdan}/pull")
        self.assertIsNone(record(read(self.bohdan_file()), R3))
        self.assertIn(R3, self.state(self.bohdan_folder)["removed"])
        self.assertEqual(view["progress"], {"records": 7, "accepted": 1})

    def test_10_a_part_set_done_waits_then_is_accepted(self):
        olena, bohdan = self.ids()
        version = self.olena.ok("GET", f"/api/books/{olena}")["version"]
        self.olena.ok("PUT", f"/api/books/{olena}/status", {"version": version, "part": "births", "status": "done"})
        view = self.olena.ok("GET", f"/api/books/{olena}/sync")
        self.assertEqual(kinds(view), [("status", "births", "local", "suggestion")])
        view = self.olena.ok("POST", f"/api/books/{olena}/push")
        self.assertEqual(kinds(view), [("status", "births", "waiting", "suggestion")])
        [suggestion] = self.waiting()
        self.assertEqual((suggestion["kind"], suggestion["status"]), ("status", "done"))
        self.approve(suggestion)
        for app, number, path in ((self.olena, olena, self.olena_file), (self.bohdan, bohdan, self.bohdan_file)):
            view = app.ok("POST", f"/api/books/{number}/pull")
            self.assertEqual(view["changes"], [])
            self.assertEqual(read(path())["parts"][0]["status"], "done")
            self.assertEqual(view["review"]["parts"], {})
            self.assertEqual(view["last"]["parts"]["births"]["action"], "approved")

    def test_11_a_record_rejected_with_a_note_reworked_and_waiting_again(self):
        olena, bohdan = self.ids()
        self.reject("На скані «Четвертий запис» немає.", records=[R4])
        view = self.olena.ok("POST", f"/api/books/{olena}/pull")
        self.assertEqual(view["pulled"]["rejected"], [R4], view["pulled"])
        self.assertEqual(view["review"]["records"][R4],
                         {"state": "rejected", "author": "Олена", "own": True,
                          "note": "На скані «Четвертий запис» немає."})
        self.assertEqual(view["rejected"], [{"record": R4, "title": "Четвертий запис",
                                             "note": "На скані «Четвертий запис» немає."}])
        self.assertEqual(child(read(self.olena_file()), R4), "Четвертий запис")  # kept in its author's copy
        self.assertIn(R4, self.state(self.olena_folder)["rejected"])
        self.assertIsNone(record(self.served(), R4))
        view = self.bohdan.ok("POST", f"/api/books/{bohdan}/pull")
        self.assertIsNone(record(read(self.bohdan_file()), R4))  # gone from the other's
        self.assertNotIn(R4, self.state(self.bohdan_folder).get("removed", []))
        self.olena.edit(olena, R4, "Четвертий запис (виправлено)")
        view = self.olena.ok("GET", f"/api/books/{olena}/sync")
        self.assertEqual(kinds(view), [("edit", R4, "local", "direct")])
        view = self.olena.ok("POST", f"/api/books/{olena}/push")
        self.assertEqual((view["pushed"]["applied"], view["changes"], view["rejected"]), (1, [], []), view["pushed"])
        self.assertEqual(view["review"]["records"][R4], {"state": "waiting", "author": "Олена", "own": True})
        self.assertEqual(child(self.served(), R4), "Четвертий запис (виправлено)")
        self.bohdan.ok("POST", f"/api/books/{bohdan}/pull")
        self.assertEqual(child(read(self.bohdan_file()), R4), "Четвертий запис (виправлено)")

    def test_12_a_rejected_record_sent_again_unchanged(self):
        olena, _ = self.ids()
        self.reject("Перевірте номер.", records=[R5])
        self.olena.ok("POST", f"/api/books/{olena}/pull")
        version = self.state(self.olena_folder)["rejected"][R5]["version"]
        view = self.olena.ok("POST", f"/api/books/{olena}/sync/send-again", {"record": R5})
        self.assertEqual([(c["kind"], c["record"], c["goes"]) for c in view["changes"]], [("edit", R5, "direct")])
        view = self.olena.ok("POST", f"/api/books/{olena}/push")
        self.assertEqual((view["pushed"]["applied"], view["changes"]), (1, []), view["pushed"])
        entry = self.entry(R5)
        self.assertEqual((entry["review"], entry["version"]), ("waiting", version + 1))
        self.assertEqual(child(read(self.olena_file()), R5), "П'ятий запис")

    def test_12a_an_own_rejected_record_removed(self):
        olena, bohdan = self.ids()
        self.reject("Такого запису на скані немає.", records=[R7])
        view = self.olena.ok("POST", f"/api/books/{olena}/pull")
        self.assertIn(R7, [r["record"] for r in view["rejected"]])
        status, answer = self.olena.json("POST", f"/api/books/{olena}/sync/remove", {"record": R6})
        self.assertEqual((status, answer), (400, {"error": "that is not a rejected record of yours"}))
        view = self.olena.ok("POST", f"/api/books/{olena}/sync/remove", {"record": R7})
        self.assertEqual(kinds(view), [("remove", R7, "local", "direct")])
        self.assertIsNone(record(read(self.olena_file()), R7))
        view = self.olena.ok("POST", f"/api/books/{olena}/push")
        self.assertEqual((view["pushed"]["applied"], view["changes"], view["rejected"]), (1, [], []), view["pushed"])
        entry = self.entry(R7)
        self.assertEqual((entry["removed"], entry["review"]), (True, "rejected"))
        self.assertIn(R7, self.state(self.olena_folder)["removed"])
        self.bohdan.ok("POST", f"/api/books/{bohdan}/pull")
        self.assertIn(R7, self.state(self.bohdan_folder)["removed"])
        self.assertIsNone(record(read(self.bohdan_file()), R7))

    def test_13_a_rejected_suggestion_is_held_until_sent_again(self):
        _, bohdan = self.ids()
        self.bohdan.edit(bohdan, R1, "Дунай Володимир Іванович (Богдан)")
        view = self.bohdan.ok("POST", f"/api/books/{bohdan}/push")
        self.assertEqual(kinds(view), [("edit", R1, "waiting", "suggestion")])
        [suggestion] = self.waiting()
        self.reject_suggestion(suggestion, "На скані без по батькові.")
        view = self.bohdan.ok("POST", f"/api/books/{bohdan}/pull")
        [change] = view["changes"]
        self.assertEqual((change["record"], change["state"], change.get("note"), change.get("heldCode")),
                         (R1, "rejected", "На скані без по батькові.", "rejectedSuggestion"))
        self.assertFalse(view["canPush"])
        self.assertEqual(child(read(self.bohdan_file()), R1), "Дунай Володимир Іванович (Богдан)")  # kept
        self.assertEqual(self.bohdan.ok("POST", f"/api/books/{bohdan}/push")["pushed"]["sent"], 0)
        self.assertEqual(self.waiting(), [])
        view = self.bohdan.ok("POST", f"/api/books/{bohdan}/sync/send-again", {"record": R1})
        self.assertTrue(view["canPush"])
        view = self.bohdan.ok("POST", f"/api/books/{bohdan}/push")
        self.assertEqual(kinds(view), [("edit", R1, "waiting", "suggestion")])
        [again] = self.waiting()
        self.assertNotEqual(again["id"], suggestion["id"])
        # Undone, it is withdrawn with the next push.
        view = self.bohdan.ok("POST", f"/api/books/{bohdan}/sync/undo", {"record": R1})
        self.assertEqual(view["changes"], [])
        view = self.bohdan.ok("POST", f"/api/books/{bohdan}/push")
        self.assertEqual(view["pushed"]["withdrawn"], 1)
        self.assertEqual(self.waiting(), [])
        self.assertEqual(child(read(self.bohdan_file()), R1), "Дунай Володимир Іванович")

    def conflict(self, record_id, mine, theirs):
        """Olena changes her waiting record here, not pushed; meanwhile Bohdan suggests a change
        of it and the admin approves it; Olena pulls: a conflict."""
        olena, bohdan = self.ids()
        self.bohdan.ok("POST", f"/api/books/{bohdan}/pull")
        self.olena.edit(olena, record_id, mine)
        self.bohdan.edit(bohdan, record_id, theirs)
        view = self.bohdan.ok("POST", f"/api/books/{bohdan}/push")
        self.assertEqual(kinds(view), [("edit", record_id, "waiting", "suggestion")])
        [suggestion] = self.waiting()
        self.approve(suggestion)
        view = self.olena.ok("POST", f"/api/books/{olena}/pull")
        [conflict] = view["conflicts"]
        self.assertEqual((conflict["record"], conflict["mine"]["fields"]["child"], conflict["theirs"]["fields"]["child"]),
                         (record_id, mine, theirs))
        self.assertFalse(view["canPush"])
        self.assertIn(record_id, self.state(self.olena_folder)["conflicts"])
        self.assertEqual(child(read(self.olena_file()), record_id), mine)  # kept
        return olena

    def test_14_a_conflict_resolved_keeping_mine(self):
        olena = self.conflict(R2, "Стадник Віктор (Олена)", "Стадник Виктор Іванович")
        view = self.olena.ok("POST", f"/api/books/{olena}/sync/resolve", {"record": R2, "keep": "mine"})
        self.assertEqual(view["conflicts"], [])
        # Accepted by the approval, so Olena's own text is now a suggestion.
        self.assertEqual(kinds(view), [("edit", R2, "local", "suggestion")])
        self.assertNotIn(R2, self.state(self.olena_folder)["conflicts"])
        view = self.olena.ok("POST", f"/api/books/{olena}/push")
        [suggestion] = self.waiting()
        self.assertEqual((suggestion["record"], suggestion["content"]["fields"]["child"]),
                         (R2, "Стадник Віктор (Олена)"))
        self.approve(suggestion)
        view, theirs = self.pull_both()
        self.assertEqual(view["changes"], [])
        self.assertEqual((theirs["changes"], theirs["conflicts"]), ([], []), theirs["pulled"])
        self.assertEqual(child(self.served(), R2), "Стадник Віктор (Олена)")
        self.assertEqual(child(read(self.bohdan_file()), R2), "Стадник Віктор (Олена)")

    def test_15_a_conflict_resolved_taking_theirs(self):
        olena = self.conflict(R6, "Коваль Сергей (Олена)", "Коваль Сергей Петрович")
        view = self.olena.ok("POST", f"/api/books/{olena}/sync/resolve", {"record": R6, "keep": "theirs"})
        self.assertEqual((view["conflicts"], view["changes"]), ([], []))
        self.assertEqual(child(read(self.olena_file()), R6), "Коваль Сергей Петрович")
        self.assertEqual(records(read(self.olena_file())), records(read(self.bohdan_file())))

    def test_16_the_history_of_a_record_a_part_status_and_the_description(self):
        olena, bohdan = self.ids()
        entries = self.olena.ok("GET", f"/api/books/{olena}/records/{R1}/history")["entries"]
        self.assertEqual([(e["action"], e["by"]) for e in entries],
                         [("created", "Олена"), ("changed", "Олена"), ("accepted", "Admin"), ("suggested", "Олена"),
                          ("approved", "Admin"), ("suggested", "Богдан"), ("rejected", "Admin"),
                          ("suggested", "Богдан"), ("withdrawn", "Богдан")])
        changed = entries[1]
        self.assertEqual((changed["version"], changed["diff"]),
                         (2, [{"path": "fields.child", "before": "Дунай __Володя__",
                               "after": "Дунай __Володимир__"}]))
        self.assertEqual(entries[4]["note"], "Звірено зі сканом.")
        self.assertEqual(entries[6]["note"], "На скані без по батькові.")
        entries = self.bohdan.ok("GET", f"/api/books/{bohdan}/records/{R4}/history")["entries"]
        self.assertEqual([e["action"] for e in entries], ["created", "rejected", "changed"])
        entries = self.olena.ok("GET", f"/api/books/{olena}/parts/births/history")["entries"]
        self.assertEqual([(e["action"], e["by"]) for e in entries],
                         [("created", "Олена"), ("suggested", "Олена"), ("approved", "Admin")])
        self.assertEqual(entries[1]["diff"], [{"path": "status", "before": "draft", "after": "done"}])
        entries = self.olena.ok("GET", f"/api/books/{olena}/description/history")["entries"]
        self.assertEqual([(e["action"], e["by"], e.get("version")) for e in entries], [("created", "Олена", 1)])
        # An entry carries the address of the account that acted; a diff, a token, never.
        who = {"Олена": self.olena_email, "Богдан": self.bohdan_email, "Admin": ADMIN}
        tokens = [self.admin()] + [app.accounts.token(self.url) for app in (self.olena, self.bohdan)]
        for history in (f"records/{R1}", "parts/births", "description"):
            entries = self.olena.ok("GET", f"/api/books/{olena}/{history}/history")["entries"]
            self.assertEqual([(e["by"], e["email"]) for e in entries], [(e["by"], who[e["by"]]) for e in entries])
            for e in entries:
                self.assertTrue(e["commit"])
                self.assertNotIn("@", json.dumps(e.get("diff", [])))
            for token in tokens:
                self.assertNotIn(token, json.dumps(entries))
        entries = self.olena.ok("GET", f"/api/books/{olena}/records/{R1}/history")["entries"]
        self.assertEqual([e["email"] for e in entries[:3]], [self.olena_email, self.olena_email, ADMIN])

    def log_pages(self):
        """The repository's public log, five entries a page."""
        found, before = [], None
        for _ in range(100):
            query = urllib.parse.urlencode({"limit": 5} | ({"before": before} if before else {}))
            status, page = self.repo("GET", f"/v1/books/{self.book}/log?{query}")
            self.assertEqual(status, 200, page)
            self.assertLessEqual(len(page["entries"]), 5)
            found += page["entries"]
            before = page["next"]
            if not before:
                return found
        raise AssertionError("the log has no end")

    def test_16a_the_repository_still_serves_its_public_book_log(self):
        olena, _ = self.ids()
        log = self.log_pages()
        self.assertEqual(len({json.dumps(e, sort_keys=True) for e in log}), len(log))  # none twice
        commits = self.olena.ok("GET", f"/api/books/{olena}/commits")["commits"]
        self.assertEqual(commits[0]["id"], log[0]["commit"])
        self.assertEqual([e["at"] for e in log], sorted((e["at"] for e in log), reverse=True))  # newest first
        # The latest action is the admin's approval of Bohdan's suggestion of the sixth record (test 15).
        first = log[0]
        self.assertEqual((first["action"], first["by"], first["email"], first["item"], first["record"], first["part"],
                          first["title"]), ("approved", "Admin", ADMIN, "record", R6, "births",
                                            "Коваль Сергей Петрович"))
        self.assertEqual((log[-1]["action"], log[-1]["by"]), ("created", "Олена"))  # the oldest: the publication
        self.assertEqual({e["item"] for e in log}, {"record", "status", "description"})
        for e in log:
            self.assertTrue(e["email"] and e["email"] == {"Олена": self.olena_email, "Богдан": self.bohdan_email,
                                                           "Admin": ADMIN}[e["by"]], e)
            if e["item"] == "record":
                self.assertTrue(all(isinstance(e.get(k), str) for k in ("record", "part")), e)
                if e["record"] == R7:  # removed after rejection; its title stays private
                    self.assertNotIn("title", e)
                else:
                    self.assertIsInstance(e.get("title"), str, e)
            elif e["item"] == "status":
                self.assertEqual(e["part"], "births")
            else:
                self.assertNotIn("record", e)
        self.assertNotIn("@", json.dumps([e.get("diff", []) for e in log]))

    def reply_by_mail(self, sender: str, reply_to: str, text: str) -> tuple[int, str]:
        """Send `text` to the server's e-mail handler as `sender`'s reply to an e-mail: the status
        and what the handler said (a refusal's reason)."""
        raw = (f"From: {sender}\r\nTo: {reply_to}\r\nSubject: Re: a comment\r\nMIME-Version: 1.0\r\n"
               f"Message-ID: <{secrets.token_hex(8)}@example.org>\r\nDate: Mon, 7 Dec 2026 10:00:00 +0000\r\n"
               "Content-Type: text/plain; charset=utf-8\r\nContent-Transfer-Encoding: 8bit\r\n\r\n"
               f"{text}\r\n\r\nOn Mon, someone wrote:\r\n> ## Write your reply above this line ##\r\n")
        query = urllib.parse.urlencode({"from": sender, "to": reply_to})
        request = urllib.request.Request(f"{self.url}/cdn-cgi/handler/email?{query}", data=raw.encode(),
                                         method="POST")
        try:
            with urllib.request.urlopen(request, timeout=60) as answer:
                return answer.status, answer.read().decode("utf-8", "replace")
        except urllib.error.HTTPError as error:
            return error.code, error.read().decode("utf-8", "replace")

    def test_16b_the_books_discussion(self):
        olena, bohdan = self.ids()
        path = "/api/books/{}/discussion"
        self.assertEqual(self.olena.ok("GET", path.format(olena))["comments"], [])
        # Bohdan asks; Olena, who published the book, is told by e-mail and sees it as new.
        mark = self.log.mark()
        question = self.bohdan.ok("POST", path.format(bohdan), {"text": "Is the year 1946?"})
        self.assertEqual((question["author"]["name"], question["via"], question["parent"]), ("Богдан", "app", None))
        told = self.log.mail(self.olena_email, mark)
        self.assertEqual(told["reason"], "comment")
        self.assertEqual(self.olena.ok("GET", f"{path.format(olena)}/summary"), {"count": 1, "unread": 1})
        self.assertEqual(self.bohdan.ok("GET", f"{path.format(bohdan)}/summary"), {"count": 1, "unread": 0})
        # Olena answers it in the app, tagging Bohdan: he is told once, for the tag.
        whole = self.olena.ok("GET", path.format(olena))
        self.assertEqual((whole["unread"], whole["me"]["name"]), (1, "Олена"))
        bohdan_id = next(p["id"] for p in whole["people"] if p["name"] == "Богдан")
        mark = self.log.mark()
        answer = self.olena.ok("POST", path.format(olena), {"text": "@Богдан yes, 1946.", "parent": question["id"],
                                                             "mentions": [bohdan_id]})
        self.assertEqual(answer["mentions"], [{"id": bohdan_id, "name": "Богдан"}])
        told = self.log.mail(self.bohdan_email, mark)
        self.assertEqual(told["reason"], "mention")
        self.assertEqual([m["to"] for m in self.log.mails(mark)], [self.bohdan_email])
        self.olena.ok("POST", f"{path.format(olena)}/read", {"comment": answer["id"]})
        # Bohdan answers by e-mail; from another address the reply bounces.
        status, said = self.reply_by_mail(self.olena_email, told["replyTo"], "Forged")
        self.assertEqual(status, 400)
        self.assertIn("Send your reply from the address the e-mail came to.", said)
        mark = self.log.mark()
        self.assertEqual(self.reply_by_mail(self.bohdan_email, told["replyTo"], "Thank you!")[0], 200)
        comments = self.bohdan.ok("GET", path.format(bohdan))["comments"]
        self.assertEqual([(c["text"], c["via"], c["parent"]) for c in comments],
                         [("Is the year 1946?", "app", None), ("@Богдан yes, 1946.", "app", question["id"]),
                          ("Thank you!", "email", answer["id"])])
        self.assertEqual(self.log.mail(self.olena_email, mark)["reason"], "reply")
        self.assertEqual(self.olena.ok("GET", f"{path.format(olena)}/summary"), {"count": 3, "unread": 1})
        # Olena removes her own comment; Bohdan cannot.
        self.assertEqual(self.bohdan.json("DELETE", f"{path.format(bohdan)}/{answer['id']}")[0], 403)
        self.olena.ok("DELETE", f"{path.format(olena)}/{answer['id']}")
        comments = self.reader_discussion(olena)
        self.assertEqual([(c["removed"], c["text"]) for c in comments], [(False, "Is the year 1946?"), (True, ""),
                                                                          (False, "Thank you!")])
        self.assertNotIn("@example.org", json.dumps(comments))

    def reader_discussion(self, olena) -> list[dict]:
        status, answer = self.repo("GET", f"/v1/books/{self.book}/discussion")
        self.assertEqual(status, 200, answer)
        self.assertEqual(len(answer["comments"]), len(self.olena.ok("GET", f"/api/books/{olena}/discussion")["comments"]))
        return answer["comments"]

    def test_17_the_description_changed_by_its_author_and_by_another(self):
        olena, bohdan = self.ids()
        details = self.olena.ok("GET", f"/api/books/{olena}/details")
        # The credits of approved suggestions, at the end of authors: Olena's (test 7), Bohdan's (test 14).
        self.assertEqual([details["header"]["authors"][i]["name"] for i in details["credited"]], ["Олена", "Богдан"])
        header = details["header"] | {"description": "Метрична книга сільради: народження, 1946 рік."}
        self.olena.ok("PUT", f"/api/books/{olena}/details", {"version": details["version"], "header": header,
                                                             "parts": {}})
        view = self.olena.ok("GET", f"/api/books/{olena}/sync")
        self.assertEqual([(c["kind"], c["goes"]) for c in view["changes"]], [("description", "direct")])
        view = self.olena.ok("POST", f"/api/books/{olena}/push")
        self.assertEqual((view["pushed"]["applied"], view["changes"]), (1, []), view["pushed"])
        self.assertEqual(view["review"]["description"], {"state": "waiting", "author": "Олена", "own": True})
        self.assertEqual(self.served()["description"], "Метрична книга сільради: народження, 1946 рік.")
        self.bohdan.ok("POST", f"/api/books/{bohdan}/pull")
        details = self.bohdan.ok("GET", f"/api/books/{bohdan}/details")
        parts = {"births": {"title": "Народження дітей"}}
        self.bohdan.ok("PUT", f"/api/books/{bohdan}/details", {"version": details["version"],
                                                               "header": details["header"], "parts": parts})
        view = self.bohdan.ok("GET", f"/api/books/{bohdan}/sync")
        self.assertEqual([(c["kind"], c["goes"]) for c in view["changes"]], [("description", "suggestion")])
        view = self.bohdan.ok("POST", f"/api/books/{bohdan}/push")
        self.assertEqual([(c["kind"], c["state"]) for c in view["changes"]], [("description", "waiting")])
        [suggestion] = self.waiting()
        self.assertEqual(suggestion["kind"], "description")
        self.approve(suggestion)
        olena_view, bohdan_view = self.pull_both()
        for view, path in ((olena_view, self.olena_file), (bohdan_view, self.bohdan_file)):
            self.assertEqual((view["changes"], view["review"]["description"]), ([], None))
            document = read(path())
            self.assertEqual(document["parts"][0]["title"], "Народження дітей")
            self.assertEqual(document["description"], "Метрична книга сільради: народження, 1946 рік.")
            self.assertIn({"name": "Богдан", "email": self.bohdan_email, "role": "editor"}, document["authors"])
        entries = self.olena.ok("GET", f"/api/books/{olena}/description/history")["entries"]
        self.assertEqual([(e["action"], e["by"]) for e in entries],
                         [("created", "Олена"), ("changed", "Олена"), ("suggested", "Богдан"), ("approved", "Admin")])
        self.assertEqual(entries[1]["diff"], [{"path": "description",
                                               "before": "Метрична книга сільради: народження, 1946.",
                                               "after": "Метрична книга сільради: народження, 1946 рік."}])

    def test_18_record_search_and_a_download_at_the_record(self):
        status, answer = self.repo("GET", "/__scheduled?cron=*/5+*+*+*+*")  # the indexing job, once
        self.assertEqual(status, 200, answer)
        search = "/api/repositories/records?{}"

        def hits(text):
            """The hits in this test's book, page after page: the repository may hold others'."""
            found, cursor = [], None
            for _ in range(10):  # a query answers at most 200 hits, 20 a page
                query = urllib.parse.urlencode({"repository": self.url, "q": text} | ({"cursor": cursor} if cursor else {}))
                answer = self.reader.ok("GET", search.format(query))
                found += [hit for hit in answer["hits"] if hit["book"]["id"] == self.book]
                cursor = answer.get("next")
                if not cursor:
                    break
            return found
        [hit] = hits("Сергій Коваль")  # a spelling: «Сергій» finds «Сергей»
        self.assertEqual((hit["book"]["id"], hit["record"]["id"], hit["part"]["id"]), (self.book, R6, "births"))
        self.assertEqual(hit["values"][0]["value"], "Коваль Сергей Петрович")
        self.assertEqual(hit["review"], "accepted")
        # The sixth record's text is Bohdan's suggestion, approved by the admin (test 15).
        self.assertEqual((hit["written"]["by"], hit["written"]["email"], hit["written"]["action"]),
                         ("Богдан", self.bohdan_email, "changed"))
        self.assertEqual((hit["last"]["by"], hit["last"]["email"], hit["last"]["action"]), ("Admin", ADMIN, "approved"))
        self.assertNotIn("@", json.dumps({k: v for k, v in hit.items() if k not in ("last", "written")}))
        [hit] = hits("Володимир Дунай")  # through a doubt mark in the record
        self.assertEqual(hit["record"]["id"], R1)
        self.assertEqual(hits("Віктор (Олена)")[0]["record"]["id"], R2)
        self.assertEqual(hits("Четвертий виправлено")[0]["review"], "waiting")
        [hit] = hits("хлибороб")  # a doubt mark inside the word: «Хлиборо__б__»
        self.assertEqual((hit["record"]["id"], hit["values"][0]["value"]), (ADDED, "Хлиборо__б__ Доданий"))
        self.assertEqual(hits(f"Сергій Коваль Петрович Сергей {self.run_id}"), [])
        status, answer = self.reader.json("GET", search.format(urllib.parse.urlencode({"repository": self.url,
                                                                                       "q": "a"})))
        self.assertEqual(status, 400, answer)  # no word of two letters: the app says so, asking nothing
        folder = self.tmp / "reader-books" / "За записом"
        folder.mkdir(parents=True)
        state = self.reader.ok("POST", "/api/repositories/download",
                               {"repository": self.url, "book": self.book, "folder": str(folder), "record": R6})
        self.assertEqual(state["folder"], str(folder))
        self.assertEqual(state["position"]["record"], R6)
        self.assertEqual(read(folder / f"{self.book}.json"), self.served())
        self.assertIsNone(self.state(folder)["account"])  # downloaded signed out
        # Found again, the book is in a recent folder already: Open, at the record, asks nothing.
        self.reader.ok("POST", "/api/close")
        query = urllib.parse.urlencode({"repository": self.url, "books": f"{self.book},zzzzzzzzzz"})
        self.assertEqual(self.reader.ok("GET", f"/api/repositories/held?{query}"), {"held": [self.book]})
        state = self.reader.ok("POST", "/api/repositories/open", {"repository": self.url, "book": self.book,
                                                                  "record": R1})
        self.assertEqual((state["folder"], state["position"]["record"]), (str(folder), R1))

    def test_17a_how_close_a_word_must_be_and_the_filters(self):
        """The search as the page asks it: `match`, each filter, a reference found as text, and what a
        repository offers as filters."""
        def asked(route, **query):
            query = {"repository": self.url} | {key: value for key, value in query.items() if value != ""}
            return self.reader.ok("GET", f"/api/repositories/{route}?{urllib.parse.urlencode(query)}")

        def records(text, **more):
            return [hit["record"]["id"] for hit in asked("records", q=text, **more)["hits"] if hit["book"]["id"] == self.book]

        def books(**query):
            return [book["id"] for book in asked("books", **query)["books"] if book["id"] == self.book]
        header = self.served()
        reference = "-".join(header["archive"][key] for key in ("fonds", "inventory", "file"))
        # «Ковель» is one letter from «Коваль»: not the word as typed, a few typos away.
        self.assertEqual(records("Ковель Сергей", match=100), [])
        self.assertEqual(records("Ковель Сергей", match=90), [R6])
        self.assertEqual(records("Коваль Сергей", match=90, type="birth,other"), [R6])
        self.assertEqual(records("Коваль Сергей", match=90, type="death"), [])
        self.assertEqual(records("Коваль Сергей", yearFrom=header["yearFrom"], yearTo=header["yearTo"]), [R6])
        self.assertEqual(records("Коваль Сергей", yearFrom=header["yearTo"] + 1), [])
        self.assertEqual(records("Коваль Сергей", place=header["place"].upper()), [R6])
        self.assertEqual(records("Коваль Сергей", place=f"нема-{self.run_id}"), [])
        self.assertEqual(records("Коваль Сергей", archive=header["archive"]["name"]), [R6])
        self.assertEqual(records("Коваль Сергей", archive=f"нема-{self.run_id}"), [])
        self.assertEqual(records("Коваль Сергей", reference=f"E2E-{self.run_id}"), [R6])
        self.assertEqual(records("Коваль Сергей", reference=f"нема-{self.run_id}"), [])
        # A book is found by its archive reference as by any other text, whole or in part.
        self.assertEqual(books(q=reference), [self.book])
        self.assertEqual(books(q=f"e2e-{self.run_id}"), [self.book])
        self.assertEqual(books(q=f"{header['archive']['name']} e2e-{self.run_id}"), [self.book])
        self.assertEqual(books(reference=f"e2e-{self.run_id}", archive=header["archive"]["name"],
                               place=header["place"], yearFrom=header["yearFrom"]), [self.book])
        self.assertEqual(books(reference=f"e2e-{self.run_id}", yearFrom=header["yearTo"] + 1), [])
        places = asked("places", q=header["place"][:4])["places"]
        self.assertIn(header["place"], [entry["place"] for entry in places])
        archives = asked("archives")["archives"]
        self.assertIn(header["archive"]["name"], [entry["name"] for entry in archives])
        status, answer = self.reader.json("GET", "/api/repositories/records?" + urllib.parse.urlencode(
            {"repository": self.url, "q": "Коваль", "match": 80}))
        self.assertEqual(status, 400, answer)

    def test_18a_a_push_of_chosen_changes(self):
        olena, _ = self.ids()
        self.olena.edit(olena, R4, "Четвертий запис (вибране)")
        self.olena.edit(olena, R5, "П'ятий запис (решта)")
        version = self.olena.ok("GET", f"/api/books/{olena}")["version"]
        self.olena.ok("PUT", f"/api/books/{olena}/status", {"version": version, "part": "births", "status": "draft"})
        view = self.olena.ok("GET", f"/api/books/{olena}/sync")
        self.assertEqual(sorted(c["key"] for c in view["changes"]), ["part:births", f"record:{R4}", f"record:{R5}"])
        # A part's status chosen without its changed records is not sent.
        view = self.olena.ok("POST", f"/api/books/{olena}/push", {"only": ["part:births"]})
        self.assertEqual(view["pushed"]["sent"], 0, view["pushed"])
        self.assertEqual(len(view["changes"]), 3)
        self.assertEqual(self.waiting(), [])
        # One record chosen: it goes, the other stays a local change.
        view = self.olena.ok("POST", f"/api/books/{olena}/push", {"only": [f"record:{R4}"]})
        self.assertEqual((view["pushed"]["sent"], view["pushed"]["applied"]), (1, 1), view["pushed"])
        self.assertEqual(sorted(c["key"] for c in view["changes"]), ["part:births", f"record:{R5}"])
        self.assertEqual({c["state"] for c in view["changes"]}, {"local"})
        self.assertEqual(child(self.served(), R4), "Четвертий запис (вибране)")
        self.assertEqual(child(self.served(), R5), "П'ятий запис")
        self.assertEqual(child(read(self.olena_file()), R5), "П'ятий запис (решта)")  # kept here
        # A later push sends the other, and now the status goes with it.
        view = self.olena.ok("POST", f"/api/books/{olena}/push", {"only": [f"record:{R5}", "part:births"]})
        self.assertEqual((view["pushed"]["sent"], view["pushed"]["applied"]), (2, 1), view["pushed"])
        self.assertEqual(child(self.served(), R5), "П'ятий запис (решта)")
        [suggestion] = self.waiting()
        self.assertEqual((suggestion["kind"], suggestion["status"]), ("status", "draft"))
        self.approve(suggestion)
        view = self.olena.ok("POST", f"/api/books/{olena}/pull")
        self.assertEqual(view["changes"], [])

    def test_18b_a_push_with_a_message_and_the_books_commits(self):
        olena, _ = self.ids()
        said = "Звірено зі скановим зображенням,\nдругий рядок"
        self.olena.edit(olena, R4, "Четвертий запис (з поясненням)")
        view = self.olena.ok("POST", f"/api/books/{olena}/push", {"message": f"  {said}\n"})
        self.assertEqual((view["pushed"]["sent"], view["pushed"]["applied"]), (1, 1), view["pushed"])
        first = self.olena.ok("GET", f"/api/books/{olena}/commits")["commits"][0]
        self.assertEqual((first["by"], first["email"], first["message"], first["entries"]),
                         ("Олена", self.olena_email, said, 1))
        self.assertEqual(first["counts"], {"record": {"changed": 1}})
        status, straight = self.repo("GET", f"/v1/books/{self.book}/commits?limit=50")
        self.assertEqual(status, 200, straight)
        self.assertEqual(first, straight["commits"][0])
        status, one = self.repo("GET", f"/v1/books/{self.book}/commits/{first['id']}")
        self.assertEqual(status, 200, one)
        answer = self.olena.ok("GET", f"/api/books/{olena}/commits/{first['id']}")
        self.assertEqual((answer["commit"], answer["next"]), (first, None))
        [entry] = answer["entries"]
        self.assertEqual((entry["action"], entry["record"], entry["by"], entry["item"]), ("changed", R4, "Олена", "record"))
        self.assertEqual(entry["commit"], first["id"])
        self.assertEqual(entry["diff"][0]["after"], "Четвертий запис (з поясненням)")
        self.assertEqual(answer, one)
        # A push that says nothing makes a commit that has no message.
        self.olena.edit(olena, R4, "Четвертий запис (без пояснення)")
        self.olena.ok("POST", f"/api/books/{olena}/push", {"message": "   "})
        newest = self.olena.ok("GET", f"/api/books/{olena}/commits")["commits"][0]
        self.assertNotIn("message", newest)
        # The commits come newest first to the publication, a page at a time from the repository's cursor.
        found, before = [], None
        for _ in range(20):
            page = self.olena.ok("GET", f"/api/books/{olena}/commits" + (f"?before={urllib.parse.quote(before)}" if before else ""))
            found += page["commits"]
            before = page["next"]
            if not before:
                break
        self.assertEqual(len({c["id"] for c in found}), len(found))
        self.assertEqual([c["at"] for c in found], sorted((c["at"] for c in found), reverse=True))
        self.assertEqual((found[0]["id"], found[1]["id"]), (newest["id"], first["id"]))
        status, short = self.repo("GET", f"/v1/books/{self.book}/commits?limit=1")
        self.assertEqual((status, short["commits"]), (200, [newest]))
        before = urllib.parse.quote(short["next"])
        rest = self.olena.ok("GET", f"/api/books/{olena}/commits?before={before}")["commits"]
        self.assertEqual(rest, found[1:1 + len(rest)])
        publication = found[-1]
        self.assertEqual((publication["by"], publication["email"], "message" in publication), ("Олена", self.olena_email, False))
        self.assertIn("created", publication["counts"]["record"])
        # A publication's commit holds an entry for every record: read from its cursor, a page at a time.
        entries, cursor = [], None
        for _ in range(20):
            page = self.olena.ok("GET", f"/api/books/{olena}/commits/{publication['id']}"
                                 + (f"?cursor={urllib.parse.quote(cursor)}" if cursor else ""))
            entries += page["entries"]
            cursor = page["next"]
            if not cursor:
                break
        self.assertEqual(len(entries), publication["entries"])
        self.assertEqual({e["action"] for e in entries}, {"created"})
        self.assertEqual({e["commit"] for e in entries}, {publication["id"]})
        status, short = self.repo("GET", f"/v1/books/{self.book}/commits/{publication['id']}?limit=1")
        self.assertEqual(status, 200, short)
        cursor = urllib.parse.quote(short["next"])
        rest = self.olena.ok("GET", f"/api/books/{olena}/commits/{publication['id']}?cursor={cursor}")["entries"]
        self.assertEqual(rest, entries[1:1 + len(rest)])

    def test_19_a_push_past_the_limit_is_answered_429(self):
        _, bohdan = self.ids()
        token = self.bohdan.accounts.token(self.url)
        for _ in range(40):
            status, answer = self.repo("POST", f"/v1/books/{self.book}/changes", {"changes": []}, token=token)
            if status == 429:
                break
            self.assertEqual(status, 200, answer)
        if status != 429:
            self.skipTest("the local rate limiter did not refuse 40 pushes in a row")
        self.bohdan.edit(bohdan, ADDED, "Хлибороб Доданий (уточнено)")
        view = self.bohdan.ok("POST", f"/api/books/{bohdan}/push")
        self.assertIsNotNone(view["throttled"], view)
        self.assertEqual(kinds(view), [("edit", ADDED, "local", "direct")])  # kept, to push again
        self.assertEqual(child(read(self.bohdan_file()), ADDED), "Хлибороб Доданий (уточнено)")

    def test_20_a_book_removed_by_the_admin_kept_as_a_local_book(self):
        folder = self.olena_root / "Друга книга"
        folder.mkdir()
        book = copy.deepcopy(BOOK)
        book["title"] = f"Помилково опублікована {self.run_id}"
        book["archive"] = {**book["archive"], "file": f"e2e-{self.run_id}-2"}
        (folder / "t.json").write_text(dump(book), encoding="utf-8")
        self.olena.ok("POST", "/api/open", {"path": str(self.olena_root)})
        local = self.olena.book_id(folder)
        removed = self.olena.ok("POST", f"/api/books/{local}/publish", {"repository": self.url})["published"]["id"]
        note = f"Друга копія тієї ж справи: див. {self.book}."
        status, answer = self.repo("POST", f"/v1/books/{removed}/remove", {"note": note}, token=self.admin())
        self.assertEqual(status, 204, answer)
        self.olena.edit(local, R2, "Стадник Виктор (після вилучення)")
        self.assertEqual(self.olena.ok("POST", f"/api/books/{local}/pull")["bookRemoved"], {"note": note})
        view = self.olena.ok("GET", f"/api/books/{local}/sync")
        self.assertEqual((view["bookRemoved"], view["canPush"]), ({"note": note}, False))
        self.assertEqual(child(read(folder / f"{removed}.json"), R2), "Стадник Виктор (після вилучення)")  # kept
        view = self.olena.ok("POST", f"/api/books/{local}/sync/unlink")
        self.assertIsNone(view["repository"])
        self.assertFalse((folder / ".repository.json").exists())
        self.assertTrue((folder / ".repository.removed.json").exists())
        kept = read(folder / "t.json")
        self.assertEqual((child(kept, R2), kept["title"]), ("Стадник Виктор (після вилучення)", book["title"]))
        listed = {b["id"]: b for b in self.olena.ok("GET", "/api/books")}
        self.assertIsNone(listed[local]["repository"])

    def test_21_sign_out(self):
        olena, _ = self.ids()
        token = self.olena.accounts.token(self.url)
        self.assertEqual(self.olena.ok("DELETE", "/api/repositories/session", {"repository": self.url}),
                         {"sessionEnded": True})
        self.assertNotIn(token, self.olena.settings_path.with_name("tokens.json").read_text(encoding="utf-8"))
        self.assertEqual(self.repo("GET", "/v1/account", token=token)[0], 401)
        [entry] = [r for r in self.olena.ok("GET", "/api/repositories")["repositories"] if r["address"] == self.url]
        self.assertIsNone(entry["account"])
        self.olena.edit(olena, R4, "Після виходу")
        view = self.olena.ok("GET", f"/api/books/{olena}/sync")
        self.assertEqual(kinds(view), [("edit", R4, "local", "direct")])  # still her own, signed out
        self.assertEqual(self.olena.json("POST", f"/api/books/{olena}/push"),
                         (409, {"error": "sign in first", "code": "sign_in_needed", "repository": self.url}))
        self.assertEqual(child(read(self.olena_file()), R4), "Після виходу")  # nothing lost


if __name__ == "__main__":
    unittest.main()
