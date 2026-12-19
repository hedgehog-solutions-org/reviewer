import contextlib
import http.client
import io
import json
import os
import re
import shutil
import socket
import tempfile
import threading
import time
import unittest
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from unittest import mock

from fake_repository import FakeRepository
from fixtures import B2, JPEG, PNG, R1, R2, FixedClock, dump, make_session, make_settings, make_tree
from reviewer.application.accounts import SessionNotRemoved, SignInNeeded
from reviewer.application.publishing import NotNoted
from reviewer.application.repository import RepositoryError
from reviewer.application.syncing import Refused
from reviewer.composition import build_accounts, build_downloads, build_local_search, build_messages, build_syncing
from reviewer.domain.spec import SPEC_MAJOR
from reviewer.infrastructure.http_repository import HttpRepository
from reviewer.interfaces.cli.dev_server import build_server, main
from reviewer.interfaces.http.api import Request
from reviewer.interfaces.http.repositories_api import RepositoriesApi
from reviewer.interfaces.http.server import make_server
from reviewer.interfaces.http.static import NOT_BUILT, WEB, web_folder
from reviewer.interfaces.http.sync_api import SyncApi
from reviewer.version import SPEC, VERSION
from test_syncing import download

TIMEOUT = 30  # seconds: a request the server never answers fails the test instead of hanging it


def needs_the_built_page(test):
    """A test of the real built page: skipped, saying why, while it is not built (a Python-only
    run); failed instead when REVIEWER_REQUIRE_BUILD is set, as `make test` and CI set it."""
    def run(self, *args):
        if not (WEB / "index.html").is_file():
            if os.environ.get("REVIEWER_REQUIRE_BUILD"):
                self.fail(NOT_BUILT)
            self.skipTest(NOT_BUILT)
        return test(self, *args)
    run.__name__ = test.__name__
    run.__doc__ = test.__doc__
    return run


class ServerCase(unittest.TestCase):
    """A running server with its own settings file; `self.tmp` is an empty folder."""

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.tmp = Path(tmp.name).resolve()
        self.settings_path = self.tmp / "config" / "settings.json"
        self.session = make_session(self.settings_path)
        accounts = self.accounts()
        syncing = build_syncing(self.session, accounts, FixedClock()) if accounts else None
        downloads = build_downloads(self.session, accounts, syncing.lock) if accounts else None
        messages = build_messages(accounts, self.session.settings) if accounts else None
        local = build_local_search(self.session, syncing.lock if syncing else threading.Lock(), FixedClock())
        self.server = make_server(self.session, 0, accounts=accounts, syncing=syncing, downloads=downloads, messages=messages,
                                  local=local)
        self.base = f"http://127.0.0.1:{self.server.server_address[1]}"
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)

    def accounts(self):
        """The repositories the page may use; none unless a test says."""
        return None

    def tree(self, name):
        root = self.tmp / name
        root.mkdir()
        make_tree(root)
        return root

    def call(self, method, path, body=None):
        """Return (status, content type, body bytes)."""
        data = body if isinstance(body, bytes) or body is None else json.dumps(body).encode()
        request = urllib.request.Request(self.base + path, data=data, method=method)
        try:
            with urllib.request.urlopen(request, timeout=TIMEOUT) as response:
                return response.status, response.headers.get("Content-Type"), response.read()
        except urllib.error.HTTPError as error:
            return error.code, error.headers.get("Content-Type"), error.read()

    def json(self, method, path, body=None):
        status, _, data = self.call(method, path, body)
        return status, json.loads(data)


class ServerTest(ServerCase):
    def setUp(self):
        super().setUp()
        root = self.tree("books")
        self.folder = root / "Книга 1946"
        self.session.open(str(root))

    def version(self):
        return json.loads(self.call("GET", "/api/books/0")[2])["version"]

    def put(self, **body):
        return self.call("PUT", "/api/books/0", body)

    def test_binds_localhost_only(self):
        self.assertEqual(self.server.server_address[0], "127.0.0.1")

    def test_request_for_another_host_is_refused(self):
        request = urllib.request.Request(self.base + "/api/books", headers={"Host": "evil.example"})
        with self.assertRaises(urllib.error.HTTPError) as caught:
            urllib.request.urlopen(request, timeout=TIMEOUT)
        self.assertEqual(caught.exception.code, 403)

    def test_write_from_another_origin_is_refused(self):
        body = json.dumps({"version": self.version(), "record": R1, "key": "no", "value": "9"}).encode()
        for origin, expected in (("http://evil.example", 403), (self.base, 200)):
            request = urllib.request.Request(self.base + "/api/books/0", data=body, method="PUT",
                                             headers={"Origin": origin})
            try:
                with urllib.request.urlopen(request, timeout=TIMEOUT) as response:
                    status = response.status
            except urllib.error.HTTPError as error:
                status = error.code
            self.assertEqual(status, expected, origin)

    def test_a_page_of_another_port_on_this_computer_is_another_origin(self):
        port = self.server.server_address[1]
        for origin, expected in ((f"http://127.0.0.1:{port + 1}", 403), (f"http://localhost:{port + 1}", 403),
                                 ("http://127.0.0.1", 403), (f"https://127.0.0.1:{port}", 403), ("null", 403),
                                 (f"http://localhost:{port}", 200), (f"http://127.0.0.1:{port}", 200)):
            body = json.dumps({"version": self.version(), "record": R1, "key": "no", "value": origin}).encode()
            request = urllib.request.Request(self.base + "/api/books/0", data=body, method="PUT",
                                             headers={"Origin": origin})
            try:
                with urllib.request.urlopen(request, timeout=TIMEOUT) as response:
                    status = response.status
            except urllib.error.HTTPError as error:
                status = error.code
                error.close()
            self.assertEqual(status, expected, origin)
        for method, path in (("POST", "/api/close"), ("POST", "/api/repositories"), ("POST", "/api/books/0/push"),
                             ("POST", "/api/repositories/download"), ("POST", "/api/repositories/open"),
                             ("DELETE", "/api/repositories/session")):
            request = urllib.request.Request(self.base + path, data=b"{}", method=method,
                                             headers={"Origin": f"http://localhost:{port + 1}"})
            with self.assertRaises(urllib.error.HTTPError) as refused:
                urllib.request.urlopen(request, timeout=TIMEOUT)
            self.assertEqual(refused.exception.code, 403, path)
            refused.exception.close()
        self.assertIsNotNone(self.session.library)  # the close was refused

    def test_books_list(self):
        status, ctype, body = self.call("GET", "/api/books")
        self.assertEqual(status, 200)
        self.assertIn("application/json", ctype)
        self.assertEqual(json.loads(body),
                         [{"id": "0", "name": "Книга 1946", "title": "Тестова книга", "issues": 3,
                           "records": 2, "done": 0, "status": "draft", "error": False, "repository": None,
                           "parts": [{"id": "births", "title": "Народження", "status": "draft",
                                      "records": 2, "done": 0}]},
                          {"id": "1", "name": "інше/b2", "title": "Друга книга", "issues": 0,
                           "records": 1, "done": 0, "status": "draft", "error": False, "repository": None,
                           "parts": [{"id": "births", "title": "Народження", "status": "draft",
                                      "records": 1, "done": 0}]}])

    def test_get_book(self):
        status, _, body = self.call("GET", "/api/books/0")
        payload = json.loads(body)
        self.assertEqual(status, 200)
        self.assertEqual(payload["book"]["title"], "Тестова книга")
        self.assertRegex(payload["version"], r"^\d+$")

    def test_a_document_of_a_later_spec_is_refused_with_both_versions(self):
        later = f"{SPEC_MAJOR + 1}.0"
        path = self.folder / "t.json"
        book = json.loads(path.read_text(encoding="utf-8"))
        book["spec"] = later
        path.write_text(json.dumps(book, ensure_ascii=False), encoding="utf-8")
        before = path.read_bytes()
        status, listed = self.json("GET", "/api/books")
        self.assertEqual((listed[0]["error"], listed[0]["spec"]), (True, later))
        status, body = self.json("GET", "/api/books/0")
        self.assertEqual(status, 422)
        self.assertEqual((body["spec"], body["supported"]), (later, SPEC_MAJOR))
        self.assertIn(f"spec {later}", body["error"])
        version = str(path.stat().st_mtime_ns)
        for url, change in (("/api/books/0", {"record": R1, "key": "fields.child", "value": "x"}),
                            ("/api/books/0/status", {"part": "births", "status": "done"})):
            status, body = self.json("PUT", url, {"version": version, **change})
            self.assertEqual((status, body["supported"]), (422, SPEC_MAJOR))
        self.assertEqual(path.read_bytes(), before)

    def test_status_names_a_part(self):
        for body in ({"part": "nope", "status": "done"}, {"part": 0, "status": "done"}, {"status": "done"}):
            status, _, _ = self.call("PUT", "/api/books/0/status", {"version": self.version(), **body})
            self.assertEqual(status, 400, body)
        status, _, _ = self.call("PUT", "/api/books/0/status",
                                 {"version": self.version(), "part": "births", "status": "done"})
        self.assertEqual(status, 200)
        saved = json.loads((self.folder / "t.json").read_text(encoding="utf-8"))
        self.assertEqual(saved["parts"][0]["status"], "done")
        self.assertNotIn("status", saved)

    def refused_untouched(self, expected):
        """Every read and write of book 0 is answered `expected` (status, payload subset);
        the file and its folder stay as they are."""
        path = self.folder / "t.json"
        before = path.read_bytes()
        version = str(path.stat().st_mtime_ns)
        status, body = self.json("GET", "/api/books/0")
        self.assertEqual((status, {k: body.get(k) for k in expected[1]}), expected)
        for url, change in (("/api/books/0", {"version": version, "record": R1, "key": "no", "value": "9"}),
                            ("/api/books/0/status", {"version": version, "part": "births", "status": "done"}),
                            ("/api/books/0/done", {"record": R1, "done": True})):
            status, body = self.json("PUT", url, change)
            self.assertEqual((status, {k: body.get(k) for k in expected[1]}), expected, url)
        self.assertEqual(path.read_bytes(), before)
        self.assertEqual(sorted(p.name for p in self.folder.iterdir()), ["120645240_00316.jpeg", "t.json"])

    def test_a_book_with_repeated_ids_is_422_and_untouched(self):
        book = json.loads((self.folder / "t.json").read_text(encoding="utf-8"))
        book["parts"][0]["records"][1]["id"] = R1
        (self.folder / "t.json").write_text(dump(book), encoding="utf-8")
        _, listed = self.json("GET", "/api/books")
        self.assertEqual((listed[0]["error"], listed[0]["unusable"]), (True, "ids"))
        self.refused_untouched((422, {"unusable": "ids", "error": "record ids are missing or repeated: run check_books.py"}))

    def test_a_document_without_spec_or_parts_is_500_and_untouched(self):
        for key in ("spec", "parts"):
            book = json.loads((self.folder / "t.json").read_text(encoding="utf-8"))
            original = book.copy()
            del book[key]
            (self.folder / "t.json").write_text(dump(book), encoding="utf-8")
            _, listed = self.json("GET", "/api/books")
            self.assertEqual((listed[0]["error"], "unusable" in listed[0], "spec" in listed[0]), (True, False, False), key)
            self.refused_untouched((500, {"error": "the book file is not a valid document"}))
            (self.folder / "t.json").write_text(dump(original), encoding="utf-8")

    def test_a_malformed_book_is_answered_not_dropped(self):
        path = self.folder / "t.json"
        book = json.loads(path.read_text(encoding="utf-8"))
        book["parts"][0]["records"][0]["fields"] = []
        path.write_text(json.dumps(book, ensure_ascii=False), encoding="utf-8")
        before = path.read_bytes()
        version = str(path.stat().st_mtime_ns)
        for method, url, body in (("GET", "/api/books/0", None),
                                  ("PUT", "/api/books/0", {"version": version, "record": R1, "key": "no", "value": "9"}),
                                  ("PUT", "/api/books/0/status", {"version": version, "part": "births", "status": "done"}),
                                  ("PUT", "/api/books/0/done", {"record": R1, "done": True})):
            status, answer = self.json(method, url, body)
            self.assertEqual((status, answer), (500, {"error": "the book file is not a valid document"}), url)
        self.assertEqual(path.read_bytes(), before)

    def test_put_changes_the_file(self):
        old = self.version()
        status, _, body = self.put(version=old, record=R1, key="fields.child", value="Дунай Володя")
        self.assertEqual(status, 200)
        self.assertNotEqual(json.loads(body)["version"], old)
        saved = json.loads((self.folder / "t.json").read_text(encoding="utf-8"))
        self.assertEqual(saved["parts"][0]["records"][0]["fields"]["child"], "Дунай Володя")

    def test_put_stale_version_is_409(self):
        status, _, body = self.put(version="1", record=R1, key="fields.child", value="x")
        self.assertEqual(status, 409)
        self.assertIn("error", json.loads(body))

    def test_put_empty_first_field_is_400(self):
        status, _, body = self.put(version=self.version(), record=R1, key="fields.child", value="")
        self.assertEqual(status, 400)
        self.assertIn("first field", json.loads(body)["error"])

    def test_put_malformed_body_is_400(self):
        self.assertEqual(self.call("PUT", "/api/books/0", b"not json")[0], 400)
        self.assertEqual(self.call("PUT", "/api/books/0", b"[1]")[0], 400)
        self.assertEqual(self.put(version=self.version(), record=R1)[0], 400)

    def test_status_round_trip(self):
        status, _, body = self.call("PUT", "/api/books/0/status", {"version": self.version(), "part": "births", "status": "done"})
        self.assertEqual(status, 200)
        self.assertEqual(json.loads(body)["version"], self.version())
        self.assertEqual(json.loads(self.call("GET", "/api/books/0")[2])["book"]["parts"][0]["status"], "done")
        self.assertEqual(self.call("PUT", "/api/books/0/status", {"version": "1", "part": "births", "status": "draft"})[0], 409)
        self.assertEqual(self.call("PUT", "/api/books/0/status",
                                   {"version": self.version(), "part": "births", "status": "ok"})[0], 400)
        self.assertEqual(self.call("PUT", "/api/books/0/status", {"part": "births", "status": "done"})[0], 400)
        self.assertEqual(self.call("PUT", "/api/books/9/status", {"version": "1", "part": "births", "status": "done"})[0], 404)

    def test_unknown_or_unsafe_book_is_404(self):
        for path in ("/api/books/..%2F0", "/api/books/nope", "/api/books/9", "/api/books/0/x"):
            self.assertEqual(self.call("GET", path)[0], 404, path)
        self.assertEqual(self.call("PUT", "/api/books/9",
                                   {"version": "1", "record": R1, "key": "no", "value": "1"})[0], 404)

    def test_scan(self):
        status, ctype, body = self.call("GET", "/scans/0/120645240_00316")
        self.assertEqual((status, ctype, body), (200, "image/jpeg", JPEG))
        status, ctype, body = self.call("GET", "/scans/1/page%201")
        self.assertEqual((status, ctype, body), (200, "image/png", PNG))

    def test_unknown_or_unsafe_scan_is_404(self):
        for path in ("/scans/0/000000000_00000", "/scans/0/..%2F..%2F%D1%96%D0%BD%D1%88%D0%B5%2Fb2%2Fpage%201", "/scans/0/t",
                     "/scans/9/120645240_00316", "/scans/120645240_00316"):
            self.assertEqual(self.call("GET", path)[0], 404, path)

    def test_only_the_page_files_are_served(self):
        for path in ("/server.py", "/reviewer/composition.py", "/t.json", "/nothing", "/index.html"):
            self.assertEqual(self.call("GET", path)[0], 404, path)

    @needs_the_built_page
    def test_page(self):
        status, ctype, body = self.call("GET", "/")  # the real page, build/web/index.html
        self.assertEqual(status, 200)
        self.assertIn("text/html", ctype)
        self.assertIn(b"<html", body)

    def test_done_marks_round_trip(self):
        self.assertEqual(json.loads(self.call("GET", "/api/books/0")[2])["done"], [])
        status, _, body = self.call("PUT", "/api/books/0/done", {"record": R2, "done": True})
        self.assertEqual((status, json.loads(body)), (200, {"done": [R2]}))
        self.assertEqual(json.loads(self.call("GET", "/api/books/0")[2])["done"], [R2])
        status, _, body = self.call("PUT", "/api/books/0/done", {"record": R2, "done": False})
        self.assertEqual((status, json.loads(body)), (200, {"done": []}))

    def test_done_refuses_bad_requests(self):
        self.assertEqual(self.call("PUT", "/api/books/0/done", {"record": "nope", "done": True})[0], 400)
        self.assertEqual(self.call("PUT", "/api/books/0/done", {"record": R1})[0], 400)
        self.assertEqual(self.call("PUT", "/api/books/7/done", {"record": R1, "done": True})[0], 404)
        self.assertEqual(self.call("PUT", "/api/books/0/other", {"record": R1, "done": True})[0], 404)

    def details(self):
        status, found = self.json("GET", "/api/books/0/details")
        self.assertEqual(status, 200)
        return found

    def put_details(self, header, parts=None, version=None):
        return self.json("PUT", "/api/books/0/details", {
            "version": version or self.details()["version"], "header": header, "parts": parts or {}})

    def test_details_round_trip(self):
        found = self.details()
        self.assertEqual(list(found), ["header", "parts", "readOnly", "version", "credited", "problems"])
        self.assertEqual((found["header"]["title"], found["readOnly"]["id"], found["credited"]),
                         ("Тестова книга", "b1", []))
        self.assertEqual(found["parts"][0]["id"], "births")
        header = found["header"] | {"title": "Нова назва", "archive": found["header"]["archive"] | {"file": "165"}}
        status, answer = self.put_details(header, {"births": {"title": "Народження", "place": "Діївка"}})
        self.assertEqual((status, list(answer)), (200, ["version"]))
        self.assertEqual(answer["version"], self.version())
        found = self.details()
        self.assertEqual((found["header"]["title"], found["header"]["archive"]["file"], found["parts"][0]["place"]),
                         ("Нова назва", "165", "Діївка"))
        saved = json.loads((self.folder / "t.json").read_text(encoding="utf-8"))
        self.assertEqual((saved["id"], saved["createdAt"], saved["updatedAt"]), ("b1", "2026-11-20", "2026-11-21"))

    def refused_details(self, header):
        path = self.folder / "t.json"
        before = path.read_bytes()
        status, answer = self.put_details(header)
        self.assertEqual(path.read_bytes(), before)
        return status, answer

    def test_details_the_validator_refuses_are_422_and_nothing_is_written(self):
        header = self.details()["header"]
        self.assertEqual(self.refused_details(header | {"title": ""}),
                         (422, {"error": "the details are not valid", "problems": ["title must be non-empty text"]}))
        status, answer = self.refused_details(header | {"yearFrom": 1947})
        self.assertEqual((status, answer["error"], answer["problems"][0]),
                         (422, "the details are not valid", "yearFrom is after yearTo"))
        status, answer = self.refused_details(header | {"yearFrom": 1950, "yearTo": 1950})
        self.assertEqual((status, answer["problems"][0]),
                         (422, "part 'births', record 1: year 1946 is outside the book's years"))

    def test_details_of_an_old_version_are_409_and_nothing_is_written(self):
        version = self.version()
        self.put(version=version, record=R1, key="no", value="77")
        path = self.folder / "t.json"
        before = path.read_bytes()
        status, answer = self.put_details(self.details()["header"] | {"title": "Нова"}, version=version)
        self.assertEqual((status, answer), (409, {"error": "Книга 1946/t.json changed on disk"}))
        self.assertEqual(path.read_bytes(), before)

    def test_malformed_details_are_400(self):
        header, version = self.details()["header"], self.version()
        for body in (b"not json", b"[1]", {"header": header, "parts": {}}, {"version": version, "parts": {}},
                     {"version": version, "header": header}, {"version": 1, "header": header, "parts": {}},
                     {"version": version, "header": [], "parts": {}},
                     {"version": version, "header": header, "parts": []},
                     {"version": version, "header": header, "parts": {"births": "x"}}):
            self.assertEqual(self.json("PUT", "/api/books/0/details", body), (400, {"error": "malformed request"}), body)
        for header_, parts, message in (
                (header | {"id": "zz"}, {}, "the details name a key the form does not edit"),
                (header, {"nowhere": {"title": "x"}}, "the details name a part the book does not have"),
                (header, {"births": {"status": "done"}}, "the details name a key of a part the form does not edit")):
            self.assertEqual(self.put_details(header_, parts), (400, {"error": message}))
        path = self.folder / "t.json"
        before = path.read_bytes()
        for header_, message in ((header | {"title": "Книга \ud800"}, "the details hold a character that cannot be written"),
                                 (header | {"place": "a\x1bb"}, "the details hold a control character"),
                                 (header | {"title": "к" * 2001}, "a value of the details is too long")):
            self.assertEqual(self.put_details(header_), (400, {"error": message}))
        self.assertEqual(path.read_bytes(), before)
        self.assertFalse((self.folder / ".backup").exists())
        # A carriage return (text pasted from elsewhere) is taken, as a newline.
        self.assertEqual(self.put_details(header | {"description": "один\r\nдва"})[0], 200)
        self.assertEqual(self.details()["header"]["description"], "один\nдва")
        self.assertEqual(self.json("GET", "/api/books/9/details"), (404, {"error": "no such book"}))
        self.assertEqual(self.json("PUT", "/api/books/9/details", {"version": version, "header": header, "parts": {}}),
                         (404, {"error": "no such book"}))
        self.assertEqual(self.json("POST", "/api/books/0/details", {})[0], 404)


class SessionTest(ServerCase):
    def test_state_with_no_folder(self):
        status, state = self.json("GET", "/api/state")
        self.assertEqual(status, 200)
        self.assertEqual(state, {"folder": None, "name": None, "position": None, "theme": "system", "language": "", "split": 0.5,
                                 "identity": {"name": "", "email": ""}, "version": VERSION, "spec": SPEC, "desktop": False,
                                 "updates": False, "recent": []})
        self.assertRegex(SPEC, r"^\d+\.\d+$")
        self.assertRegex(VERSION, r"^\d+\.\d+\.\d+$")
        status, body = self.json("GET", "/api/books")
        self.assertEqual((status, body), (409, {"error": "no folder open"}))
        self.assertEqual(self.call("GET", "/api/books/0")[0], 409)
        self.assertEqual(self.call("GET", "/scans/0/120645240_00316")[0], 409)
        self.assertEqual(self.call("PUT", "/api/books/0/done", {"record": R1, "done": True})[0], 409)

    def test_open_folder(self):
        root = self.tree("books")
        status, state = self.json("POST", "/api/open", {"path": str(root)})
        self.assertEqual(status, 200)
        self.assertEqual((state["folder"], state["name"]), (str(root), "books"))
        self.assertEqual(state["recent"], [{"path": str(root), "name": "books", "exists": True}])
        status, books = self.json("GET", "/api/books")
        self.assertEqual((status, len(books)), (200, 2))
        self.assertEqual(make_settings(self.settings_path).recent, [str(root)])

    def test_open_cyrillic_path(self):
        root = self.tree("Книги 1946 року")
        status, state = self.json("POST", "/api/open", {"path": str(root / "Книга 1946")})
        self.assertEqual(status, 200)
        self.assertEqual(state["recent"][0],
                         {"path": str(root / "Книга 1946"), "name": "Книга 1946", "exists": True})
        self.assertEqual(len(self.json("GET", "/api/books")[1]), 1)

    def test_open_missing_folder(self):
        root = self.tree("books")
        self.session.open(str(root))
        status, body = self.json("POST", "/api/open", {"path": str(self.tmp / "gone")})
        self.assertEqual((status, body), (400, {"error": "That folder no longer exists."}))
        self.assertEqual(self.json("GET", "/api/state")[1]["folder"], str(root))

    def test_open_folder_without_transcripts(self):
        (self.tmp / "empty").mkdir()
        status, body = self.json("POST", "/api/open", {"path": str(self.tmp / "empty")})
        self.assertEqual((status, body),
                         (400, {"error": "No transcript in this folder or in any folder beneath it."}))
        self.assertEqual(self.json("GET", "/api/state")[1]["recent"], [])

    def test_open_malformed_request(self):
        for body in (b"not json", {"path": 5}, {"path": ""}, {}):
            self.assertEqual(self.call("POST", "/api/open", body)[0], 400, body)

    def test_missing_recent_is_marked(self):
        root = self.tree("books")
        self.session.open(str(root))
        self.session.close()
        shutil.rmtree(root)
        state = self.json("GET", "/api/state")[1]
        self.assertEqual(state["recent"], [{"path": str(root), "name": "books", "exists": False}])

    def test_close(self):
        self.session.open(str(self.tree("books")))
        status, state = self.json("POST", "/api/close")
        self.assertEqual((status, state["folder"]), (200, None))
        self.assertEqual(len(state["recent"]), 1)
        self.assertEqual(self.call("GET", "/api/books")[0], 409)

    def test_switch_folder_refuses_stale_version(self):
        first, second = self.tree("a"), self.tree("b")
        self.session.open(str(first))
        version = self.json("GET", "/api/books/0")[1]["version"]
        time.sleep(0.01)
        target = second / "Книга 1946" / "t.json"
        target.write_bytes(target.read_bytes())  # a later modification time than the first tree's
        before = target.read_bytes()
        self.session.open(str(second))
        status, _ = self.json("PUT", "/api/books/0",
                              {"version": version, "record": R1, "key": "no", "value": "99"})
        self.assertEqual(status, 409)
        self.assertEqual(target.read_bytes(), before)

    def test_set_theme(self):
        self.assertIn(b'data-theme="system"', self.call("GET", "/")[2])
        status, state = self.json("PUT", "/api/settings", {"theme": "dark"})
        self.assertEqual((status, state["theme"]), (200, "dark"))
        page = self.call("GET", "/")[2]
        self.assertIn(b'data-theme="dark"', page)
        self.assertNotIn(b"{{theme}}", page)
        self.assertEqual(self.call("PUT", "/api/settings", {"theme": "pink"})[0], 400)
        self.assertEqual(self.call("PUT", "/api/settings", {})[0], 400)
        self.assertEqual(self.json("GET", "/api/state")[1]["theme"], "dark")

    def test_set_identity(self):
        identity = {"name": "Олена", "email": "olena@example.org"}
        status, state = self.json("PUT", "/api/settings", {"identity": identity})
        self.assertEqual((status, state["identity"]), (200, identity))
        for bad in ("Олена", {"name": "Олена"}, {"name": 5, "email": ""}, {"name": "", "email": "a b@example.org"}):
            self.assertEqual(self.call("PUT", "/api/settings", {"identity": bad})[0], 400, bad)
        self.assertEqual(self.json("GET", "/api/state")[1]["identity"], identity)
        self.assertEqual(make_settings(self.settings_path).identity, identity)

    def test_a_position_with_a_number_for_its_record_is_dropped(self):
        root = self.tree("books")
        path = self.settings_path
        self.json("POST", "/api/open", {"path": str(root)})
        data = json.loads(path.read_text(encoding="utf-8"))
        data["positions"] = {str(root): {"book": "Книга 1946", "record": 1}}
        path.write_text(json.dumps(data), encoding="utf-8")
        self.session.settings = make_settings(path)
        self.assertIsNone(self.json("GET", "/api/state")[1]["position"])

    def test_position_round_trip(self):
        self.assertEqual(self.call("PUT", "/api/position", {"book": "x", "record": B2})[0], 409)  # no folder
        root = self.tree("books")
        state = self.json("POST", "/api/open", {"path": str(root)})[1]
        self.assertIsNone(state["position"])
        status, _ = self.json("PUT", "/api/position", {"book": "інше/b2", "record": B2})
        self.assertEqual(status, 200)
        for body in ({"book": "nope", "record": B2}, {"book": "інше/b2", "record": 0}, {"book": "інше/b2", "record": ""},
                     {"book": "інше/b2", "record": True}, {"book": 5, "record": B2}, {"record": B2}, b"x"):
            self.assertEqual(self.call("PUT", "/api/position", body)[0], 400, body)
        self.session.close()
        other = self.tree("other")
        self.assertIsNone(self.json("POST", "/api/open", {"path": str(other)})[1]["position"])
        state = self.json("POST", "/api/open", {"path": str(root)})[1]
        self.assertEqual(state["position"], {"book": "інше/b2", "record": B2})
        self.assertEqual(self.json("GET", "/api/state")[1]["position"], {"book": "інше/b2", "record": B2})

    def test_set_language(self):
        status, state = self.json("PUT", "/api/settings", {"language": "uk"})
        self.assertEqual((status, state["language"], state["theme"]), (200, "uk", "system"))
        status, state = self.json("PUT", "/api/settings", {"theme": "light", "language": "en"})
        self.assertEqual((status, state["language"], state["theme"]), (200, "en", "light"))
        self.assertEqual(self.call("PUT", "/api/settings", {"language": "de"})[0], 400)
        self.assertEqual(self.call("PUT", "/api/settings", {"theme": "dark", "language": "de"})[0], 400)
        self.assertEqual(self.json("GET", "/api/state")[1]["theme"], "light")  # nothing half-applied
        self.assertEqual(make_settings(self.settings_path).language, "en")

    def test_set_split(self):
        status, state = self.json("PUT", "/api/settings", {"split": 0.7})
        self.assertEqual((status, state["split"]), (200, 0.7))
        for bad in (0, 1, 2, "0.5", True):
            self.assertEqual(self.call("PUT", "/api/settings", {"split": bad})[0], 400, bad)
        self.assertEqual(make_settings(self.settings_path).split, 0.7)

    def test_delete_recent(self):
        first, second = self.tree("a"), self.tree("b")
        self.session.open(str(first))
        self.session.open(str(second))
        status, state = self.json("DELETE", "/api/recent", {"path": str(second)})
        self.assertEqual(status, 200)
        self.assertEqual([r["path"] for r in state["recent"]], [str(first)])
        self.assertEqual(state["folder"], str(second))  # the open folder stays open

    def test_unreadable_folder_is_refused(self):
        locked = self.tmp / "locked"
        locked.mkdir()
        locked.chmod(0)
        self.addCleanup(locked.chmod, 0o755)
        status, body = self.json("POST", "/api/open", {"path": str(locked)})
        self.assertEqual((status, body), (400, {"error": "That folder cannot be read."}))

    def test_write_error_is_answered(self):
        root = self.tree("books")
        book = root / "Книга 1946"
        self.session.open(str(root))
        version = self.json("GET", "/api/books/0")[1]["version"]
        book.chmod(0o555)
        self.addCleanup(book.chmod, 0o755)
        status, body = self.json("PUT", "/api/books/0",
                                 {"version": version, "record": R1, "key": "no", "value": "77"})
        self.assertEqual(status, 500)
        self.assertIn("could not be written", body["error"])
        status, body = self.json("PUT", "/api/books/0/done", {"record": R1, "done": True})
        self.assertEqual(status, 500)
        self.assertIn("could not be written", body["error"])
        self.assertEqual(self.json("GET", "/api/state")[0], 200)

    def test_dropped_connection_is_quiet(self):
        root = self.tree("books")
        (root / "Книга 1946" / "big.jpeg").write_bytes(b"\xff\xd8" + bytes(5_000_000))
        self.session.open(str(root))
        port = self.server.server_address[1]
        errors = io.StringIO()
        with contextlib.redirect_stderr(errors):
            for _ in range(3):
                with socket.create_connection(("127.0.0.1", port), timeout=TIMEOUT) as sock:
                    sock.sendall(b"GET /scans/0/big HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n")
                    sock.recv(1)
            time.sleep(0.3)
            self.assertEqual(self.call("GET", "/api/state")[0], 200)
        self.assertEqual(errors.getvalue(), "")


class WebFolderTest(unittest.TestCase):
    """Where the page is served from: the Vite build in a checkout, web/ in the built app."""

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.tmp = Path(tmp.name).resolve()

    def test_in_a_checkout_the_page_is_served_from_build_web(self):
        repo = self.tmp / "repo"
        repo.mkdir()
        (repo / "package.json").write_text("{}", encoding="utf-8")
        module = repo / "src" / "reviewer" / "interfaces" / "http" / "static.py"
        self.assertEqual(web_folder(module), repo / "build" / "web")

    def test_in_the_built_app_the_page_is_served_from_web_beside_the_package(self):
        bundle = self.tmp / "Reviewer.app" / "Contents" / "Frameworks"
        module = bundle / "reviewer" / "interfaces" / "http" / "static.py"
        self.assertEqual(web_folder(module), bundle / "web")

    def test_this_checkout_serves_its_build(self):
        self.assertEqual(WEB, Path(__file__).resolve().parents[1] / "build" / "web")


class UnbuiltPageTest(ServerCase):
    """A web folder with no page in it: the page was not built, or went since."""

    def setUp(self):
        super().setUp()
        web = self.tmp / "web"
        web.mkdir()
        self.server = make_server(self.session, 0, web_root=web)
        self.base = f"http://127.0.0.1:{self.server.server_address[1]}"
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)

    def test_a_page_not_built_is_said_so_in_plain_words(self):
        status, ctype, body = self.call("GET", "/")
        self.assertEqual((status, ctype), (500, "text/plain; charset=utf-8"))
        self.assertEqual(body.decode("utf-8"), NOT_BUILT)


class StaticTest(ServerCase):
    """The page's files, from a web folder of the test's own: the tests do not depend on
    what the real one holds, nor on its style sheet having been built."""

    FILES = {
        "index.html": b'<html data-theme="{{theme}}"></html>',
        "assets/js/main.js": b"// main",
        "assets/index-Il7ocHsl.js": b"// built",
        "assets/index-ClGqsJwo.css": b"body {}",
        "assets/js/domain/markers.js": b"// markers",
        "assets/css/main.css": b"body {}",
        "assets/img/logo.svg": b"<svg/>",
        "assets/img/icon.png": PNG,
        "assets/fonts/gilroy-regular.ttf": b"ttf",
        "assets/fonts/cy-grotesk.otf": b"otf",
        "assets/fonts/x.woff2": b"woff2",
        "assets/scss/main.scss": b"$a: 1;",
        "assets/css/main.css.map": b"{}",
        "assets/.hidden/x.js": b"// hidden",
        "assets/js/.secret.js": b"// hidden",
        "secret.js": b"// outside assets",
    }

    def setUp(self):
        super().setUp()
        web = self.tmp / "web"
        for name, data in self.FILES.items():
            (web / name).parent.mkdir(parents=True, exist_ok=True)
            (web / name).write_bytes(data)
        self.server = make_server(self.session, 0, web_root=web)
        self.base = f"http://127.0.0.1:{self.server.server_address[1]}"
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)

    def test_the_page_is_in_the_theme(self):
        status, ctype, body = self.call("GET", "/")
        self.assertEqual((status, body), (200, b'<html data-theme="system"></html>'))
        self.assertEqual(ctype, "text/html; charset=utf-8")

    def test_assets(self):
        for path, ctype, cache in (
                ("/assets/js/main.js", "text/javascript; charset=utf-8", "no-store"),
                ("/assets/index-Il7ocHsl.js", "text/javascript; charset=utf-8", "no-store"),
                ("/assets/index-ClGqsJwo.css", "text/css; charset=utf-8", "no-store"),
                ("/assets/js/domain/markers.js", "text/javascript; charset=utf-8", "no-store"),
                ("/assets/css/main.css", "text/css; charset=utf-8", "no-store"),
                ("/assets/img/logo.svg", "image/svg+xml", "no-store"),
                ("/assets/img/icon.png", "image/png", "no-store"),
                ("/assets/fonts/gilroy-regular.ttf", "font/ttf", "max-age=86400"),
                ("/assets/fonts/cy-grotesk.otf", "font/otf", "max-age=86400"),
                ("/assets/fonts/x.woff2", "font/woff2", "max-age=86400")):
            request = urllib.request.Request(self.base + path)
            with urllib.request.urlopen(request, timeout=TIMEOUT) as response:
                self.assertEqual((response.status, response.headers["Content-Type"], response.headers["Cache-Control"]),
                                 (200, ctype, cache), path)
                self.assertEqual(response.read(), self.FILES[path[1:]], path)

    def test_nothing_else_is_served(self):
        for path in ("/assets/scss/main.scss", "/assets/css/main.css.map", "/assets/.hidden/x.js",
                     "/assets/js/.secret.js", "/assets/../secret.js", "/assets/js/..%2F..%2Fsecret.js",
                     "/assets/js%2Fmain.js", "/assets/js/main.js%5C", "/assets/js/nope.js", "/assets/", "/assets",
                     "/assets//js/main.js", "/assets/js/", "/assets/c:main.js", "/secret.js", "/index.html",
                     # where the page's files were before they moved under assets/
                     "/app.js", "/theme.css", "/markers.js", "/logo.svg", "/fonts/gilroy-regular.ttf"):
            self.assertEqual(self.call("GET", path)[0], 404, path)

    def test_a_request_from_another_site_is_refused(self):
        for path in ("/", "/assets/js/main.js"):
            request = urllib.request.Request(self.base + path, headers={"Host": "evil.example"})
            with self.assertRaises(urllib.error.HTTPError, msg=path) as caught:
                urllib.request.urlopen(request, timeout=TIMEOUT)
            self.assertEqual(caught.exception.code, 403)


class DevServerTest(unittest.TestCase):
    """server.py's --settings and --no-open: the e2e tests run the page with preferences of their
    own, and no browser is opened for them."""

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.tmp = Path(tmp.name).resolve()
        self.home = self.tmp / "home"
        self.home.mkdir()
        patch = mock.patch.dict(os.environ, {"HOME": str(self.home), "XDG_CONFIG_HOME": "", "APPDATA": ""})
        patch.start()
        self.addCleanup(patch.stop)

    def serve(self, *argv):
        server, _ = build_server(["--port", "0", "--no-open", *argv])
        self.base = f"http://127.0.0.1:{server.server_address[1]}"
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)

    def get(self, path):
        with urllib.request.urlopen(self.base + path, timeout=TIMEOUT) as response:
            return response.read()

    def put_settings(self, **body):
        request = urllib.request.Request(self.base + "/api/settings", data=json.dumps(body).encode(), method="PUT")
        with urllib.request.urlopen(request, timeout=TIMEOUT):
            pass

    def test_settings_are_kept_in_the_given_file(self):
        settings = self.tmp / "own" / "settings.json"
        self.serve("--settings", str(settings))
        self.put_settings(theme="dark")
        self.assertEqual(json.loads(settings.read_text(encoding="utf-8"))["theme"], "dark")

    def test_the_users_own_settings_are_left_alone_with_the_given_file(self):
        self.serve("--settings", str(self.tmp / "own" / "settings.json"))
        self.put_settings(theme="dark", language="uk")
        self.assertEqual(list(self.home.rglob("*")), [])

    def test_the_settings_given_are_read_on_start(self):
        settings = self.tmp / "settings.json"
        settings.write_text(json.dumps({"theme": "light"}), encoding="utf-8")
        self.serve("--settings", str(settings))
        self.assertEqual(json.loads(self.get("/api/state"))["theme"], "light")

    @needs_the_built_page
    def test_the_built_page_is_served(self):
        self.serve("--settings", str(self.tmp / "settings.json"))
        self.assertIn(b"<html", self.get("/"))

    def test_the_server_does_not_start_while_the_page_is_not_built(self):
        stderr = io.StringIO()
        with mock.patch("reviewer.interfaces.cli.dev_server.WEB", self.tmp / "web"), \
                contextlib.redirect_stderr(stderr), self.assertRaises(SystemExit):
            main(["--port", "0", "--no-open", "--settings", str(self.tmp / "settings.json")])
        self.assertIn(NOT_BUILT, stderr.getvalue())

    def test_the_browser_is_opened_unless_told_not_to(self):
        for argv, opens in ((["--port", "0"], True), (["--port", "0", "--no-open"], False)):
            server, open_browser = build_server([*argv, "--settings", str(self.tmp / "settings.json")])
            server.server_close()
            self.assertEqual(open_browser, opens, argv)


class RepositoriesTest(ServerCase):
    """The routes of the repositories, against a fake on 127.0.0.1 that is the built-in one."""

    def accounts(self):
        self.fake = FakeRepository()
        self.address = self.fake.start()
        self.addCleanup(self.fake.stop)
        return build_accounts(self.session.settings, self.settings_path, built_in_address=self.address)

    def setUp(self):
        super().setUp()
        self.email = "olena@example.org"

    def code(self):
        self.assertEqual(self.json("POST", "/api/repositories/code",
                                   {"repository": self.address, "email": self.email}), (200, {}))
        return self.fake.code_for(self.email)

    def session_body(self, **more):
        return {"repository": self.address, "email": self.email, "code": self.code(), **more}

    def test_the_list(self):
        status, body = self.json("GET", "/api/repositories")
        self.assertEqual(status, 200)
        self.assertEqual(body, {"repositories": [{"address": self.address, "name": "Hedgehog Solutions Repository",
                                                  "builtIn": True, "account": None}]})
        self.assertEqual(self.fake.requests, [])

    def test_refresh_names_each_repository_as_it_names_itself(self):
        self.fake.name = "The Repository"
        status, body = self.json("POST", "/api/repositories/refresh")
        self.assertEqual((status, [r["name"] for r in body["repositories"]]), (200, ["The Repository"]))
        self.fake.refuse_connections = True
        self.assertEqual(self.json("POST", "/api/repositories/refresh"), (200, body))
        self.assertEqual(self.json("GET", "/api/repositories"), (200, body))

    def test_add_and_remove(self):
        with FakeRepository() as other:
            other.name = "Other"
            status, body = self.json("POST", "/api/repositories", {"address": other.address + "/"})
            self.assertEqual(status, 200)
            self.assertEqual([r["name"] for r in body["repositories"]], ["Hedgehog Solutions Repository", "Other"])
            self.assertEqual(self.json("POST", "/api/repositories", {"address": other.address})[0], 400)
            status, body = self.json("DELETE", "/api/repositories", {"address": other.address})
            self.assertEqual((status, len(body["repositories"])), (200, 1))
        self.assertEqual(self.json("DELETE", "/api/repositories", {"address": self.address})[0], 400)
        self.assertEqual(self.json("DELETE", "/api/repositories", {"address": "http://127.0.0.1:9"}),
                         (400, {"error": "no such repository"}))

    def test_adding_what_is_no_repository_or_not_there(self):
        with FakeRepository() as other:
            other.answer_html = True
            self.assertEqual(self.json("POST", "/api/repositories", {"address": other.address}),
                             (502, {"error": "this address does not answer as a repository"}))
        self.assertEqual(self.json("POST", "/api/repositories", {"address": other.address}),
                         (502, {"error": "the repository cannot be reached"}))
        status, body = self.json("POST", "/api/repositories", {"address": "ftp://x"})
        self.assertEqual(status, 400)
        self.assertIn("error", body)

    def test_a_first_sign_in(self):
        status, body = self.json("POST", "/api/repositories/session", self.session_body())
        self.assertEqual((status, body["need"]), (422, "name"))
        self.assertEqual(body["error"], "A first sign-in needs a name.")
        status, body = self.json("POST", "/api/repositories/session",
                                 self.session_body(name="Олена", rules=True))
        self.assertEqual(status, 200)
        self.assertEqual(set(body), {"account"})
        self.assertEqual(set(body["account"]), {"id", "name", "role"})
        listed = self.json("GET", "/api/repositories")[1]["repositories"][0]
        self.assertEqual(listed["account"], body["account"])

    def test_the_rules_confirmed_go_with_the_sign_in(self):
        self.code()
        body = self.session_body(name="Олена", rules=True)
        self.assertEqual(self.json("POST", "/api/repositories/session", body)[0], 200)
        self.assertEqual(json.loads(self.fake.requests[-1]["body"])["rules"], True)
        self.assertIn(self.email, self.fake.rules_confirmed)

    def test_the_rules_are_sent_only_when_the_page_sends_them(self):
        status, body = self.json("POST", "/api/repositories/session", self.session_body(name="Олена"))
        self.assertEqual((status, body["code"]), (422, "rules_required"))
        self.assertNotIn("rules", json.loads(self.fake.requests[-1]["body"]))

    def test_requesting_a_code_only_calls_the_code_endpoint(self):
        self.code()
        self.assertEqual([(r["method"], r["path"]) for r in self.fake.requests], [("POST", "/v1/auth/code")])

    def test_add_rejects_an_unsupported_protocol(self):
        with FakeRepository() as other:
            other.fail_next(200, {"protocol": "1.0", "name": other.name})
            self.assertEqual(self.json("POST", "/api/repositories", {"address": other.address}),
                             (502, {"error": "this address does not answer as a repository"}))
            self.assertEqual([(r["method"], r["path"]) for r in other.requests], [("GET", "/v1")])
        self.assertEqual(len(self.json("GET", "/api/repositories")[1]["repositories"]), 1)

    def test_a_wrong_code(self):
        self.code()
        status, body = self.json("POST", "/api/repositories/session",
                                 {"repository": self.address, "email": self.email, "code": "000000"})
        self.assertEqual((status, body["code"]), (401, "wrong_code"))

    def test_sign_out(self):
        self.json("POST", "/api/repositories/session", self.session_body(name="Олена", rules=True))
        self.json("POST", "/api/repositories/session", self.session_body(rules=True))
        self.assertEqual(self.json("DELETE", "/api/repositories/session", {"repository": self.address}),
                         (200, {"sessionEnded": True}))
        self.assertIsNone(self.json("GET", "/api/repositories")[1]["repositories"][0]["account"])

    def test_sign_out_when_the_repository_is_gone(self):
        self.json("POST", "/api/repositories/session", self.session_body(name="Олена", rules=True))
        self.fake.refuse_connections = True
        self.assertEqual(self.json("DELETE", "/api/repositories/session", {"repository": self.address}),
                         (200, {"sessionEnded": False}))
        self.assertIsNone(self.json("GET", "/api/repositories")[1]["repositories"][0]["account"])

    def test_a_repository_that_cannot_be_reached(self):
        self.fake.refuse_connections = True
        self.assertEqual(self.json("POST", "/api/repositories/code", {"repository": self.address, "email": self.email}),
                         (502, {"error": "the repository cannot be reached"}))
        self.assertEqual(self.json("GET", "/api/repositories")[0], 200)  # the list works offline

    def test_no_request_reaches_a_repository_not_in_the_list(self):
        with FakeRepository() as other:
            for method, path, body in (
                    ("POST", "/api/repositories/code", {"repository": other.address, "email": self.email}),
                    ("POST", "/api/repositories/session", {"repository": other.address, "email": self.email, "code": "1"}),
                    ("DELETE", "/api/repositories/session", {"repository": other.address})):
                self.assertEqual(self.json(method, path, body), (400, {"error": "no such repository"}))
            self.assertEqual(other.requests, [])

    def test_malformed_requests(self):
        for method, path, body in (
                ("POST", "/api/repositories", {}), ("POST", "/api/repositories", {"address": 5}),
                ("POST", "/api/repositories/code", {"repository": self.address}),
                ("POST", "/api/repositories/session", {"repository": self.address, "email": "a", "code": 1}),
                ("POST", "/api/repositories/session", {"repository": self.address, "email": "a", "code": "1",
                                                       "rules": "yes"}),
                ("DELETE", "/api/repositories/session", {}), ("POST", "/api/repositories", b"not json")):
            self.assertEqual(self.json(method, path, body), (400, {"error": "malformed request"}), (method, path, body))
        self.assertEqual(self.json("GET", "/api/repositories/nothing")[0], 404)

    def test_no_secret_in_any_answer_or_file(self):
        answers = []
        answers.append(self.call("POST", "/api/repositories/code", {"repository": self.address, "email": self.email}))
        code = self.fake.code_for(self.email)
        answers.append(self.call("POST", "/api/repositories/session", {
            "repository": self.address, "email": self.email, "code": code, "name": "Олена", "rules": True}))
        answers.append(self.call("GET", "/api/repositories"))
        answers.append(self.call("GET", "/api/state"))
        with FakeRepository() as other:
            self.json("POST", "/api/repositories", {"address": other.address})  # the settings are written
        token = json.loads(self.settings_path.with_name("tokens.json").read_text())[self.address]["token"]
        for _, _, data in answers:
            for secret in (token, code, self.email):
                self.assertNotIn(secret.encode(), data)
        self.assertNotIn(token, self.settings_path.read_text(encoding="utf-8"))
        self.assertNotIn(self.email, self.settings_path.read_text(encoding="utf-8"))


    def test_a_repository_route_is_refused_with_a_foreign_host_or_origin(self):
        for method, path in (("GET", "/api/repositories"), ("POST", "/api/repositories/code"),
                             ("DELETE", "/api/repositories/session")):
            connection = http.client.HTTPConnection("127.0.0.1", self.server.server_address[1], timeout=TIMEOUT)
            connection.request(method, path, body=b"{}", headers={"Host": "evil.example"})
            self.assertEqual(connection.getresponse().status, 403)
            connection.close()
            request = urllib.request.Request(self.base + path, data=b"{}", method=method,
                                             headers={"Origin": "https://evil.example"})
            with self.assertRaises(urllib.error.HTTPError) as refused:
                urllib.request.urlopen(request, timeout=TIMEOUT)
            self.assertEqual(refused.exception.code, 403)
            refused.exception.close()
        self.assertEqual(self.fake.requests, [])

    def test_a_repository_that_refuses_is_passed_on_with_its_code_and_details(self):
        class Refusing:
            def list(self):
                raise RepositoryError("invalid_document", "The document is not valid.", 422, {"problems": ["x"]})

            def sign_in(self, *args):
                raise SignInNeeded("http://127.0.0.1:9")

            def add(self, address):
                raise RepositoryError("forbidden", "No.", 403)

        api = RepositoriesApi(Refusing())
        parts = ["api", "repositories"]
        answer = api.answer("GET", Request(parts, dict))
        self.assertEqual((answer.status, answer.payload), (422, {
            "error": "The document is not valid.", "code": "invalid_document", "details": {"problems": ["x"]}}))
        answer = api.answer("POST", Request(parts, lambda: {"address": "http://127.0.0.1:9"}))
        self.assertEqual((answer.status, answer.payload), (403, {"error": "No.", "code": "forbidden"}))
        answer = api.answer("POST", Request(parts + ["session"], lambda: {"repository": "a", "email": "b", "code": "c"}))
        self.assertEqual((answer.status, answer.payload), (409, {
            "error": "sign in first", "code": "sign_in_needed", "repository": "http://127.0.0.1:9"}))


class LocalRoutesTest(ServerCase):
    """The routes of the books on this computer: two local books beneath a recent folder."""

    def setUp(self):
        super().setUp()
        self.root = self.tree("books")
        self.session.open(str(self.root))
        self.session.close()

    def test_books(self):
        status, body = self.json("GET", "/api/local/books")
        self.assertEqual((status, [(b["folder"], b["name"], b["title"]) for b in body["books"]]), (200, [
            (str(self.root), "Книга 1946", "Тестова книга"), (str(self.root), "інше/b2", "Друга книга")]))
        status, body = self.json("GET", "/api/local/books?q=" + urllib.parse.quote("друга"))
        self.assertEqual((status, [b["name"] for b in body["books"]]), (200, ["інше/b2"]))
        self.assertEqual(self.json("GET", "/api/local/books?q=" + "x" * 201),
                         (400, {"error": "the search text is too long"}))

    def test_records(self):
        status, body = self.json("GET", "/api/local/records?q=" + urllib.parse.quote("стадн"))
        self.assertEqual((status, body["capped"], [h["record"]["id"] for h in body["hits"]]), (200, False, [R2]))
        self.assertEqual(self.json("GET", "/api/local/records?q=a"),
                         (400, {"error": "type a word of two letters or more"}))
        self.assertEqual(self.json("GET", "/api/local/records")[0], 400)

    def get(self, route, **query):
        return self.json("GET", f"/api/local/{route}?" + urllib.parse.urlencode(query, quote_via=urllib.parse.quote))

    def test_books_with_the_match_and_the_filters(self):
        def rewrite(change):
            path = self.root / "інше" / "b2" / "t.json"
            book = json.loads(path.read_text(encoding="utf-8"))
            change(book)
            path.write_text(dump(book), encoding="utf-8")
        rewrite(lambda book: book.update(title="Бугаєнко", place="Кам'янське", yearFrom=1900, yearTo=1910,
                                         archive={"name": "ДАКО", "fonds": "193", "inventory": "2", "file": "187"}))

        def names(**query):
            return [b["name"] for b in self.get("books", **query)[1]["books"]]
        self.assertEqual(names(q="бугай"), [])
        self.assertEqual(names(q="бугай", match="90"), ["інше/b2"])
        self.assertEqual(names(q="193-2-187"), ["інше/b2"])
        self.assertEqual(names(place="КАМЯНСЬКЕ"), ["інше/b2"])
        self.assertEqual(names(yearFrom="1946"), ["Книга 1946"])
        self.assertEqual(names(yearTo="1905"), ["інше/b2"])
        self.assertEqual(names(archive="ДАКО"), ["інше/b2"])
        self.assertEqual(names(archive="ДАДнО", reference="р-6508"), ["Книга 1946"])
        self.assertEqual(names(reference="193-2"), ["інше/b2"])
        self.assertEqual(names(q="", match="", place="", yearFrom="", yearTo="", archive="", reference=""), ["Книга 1946", "інше/b2"])
        [row] = self.get("books", archive="ДАКО")[1]["books"]
        self.assertEqual(row["archive"], {"name": "ДАКО", "fonds": "193", "inventory": "2", "file": "187"})

    def test_a_place_an_archive_or_a_reference_over_200_characters_is_refused(self):
        for route in ("books", "records"):
            for key in ("place", "archive", "reference"):
                status, body = self.get(route, q="книга", **{key: "а" * 201})
                self.assertEqual((status, body), (400, {"error": "the place, the archive and the reference are at most 200 characters"}))
                self.assertEqual(self.get(route, q="книга", **{key: "а" * 200})[0], 200)

    def test_records_with_the_match_and_the_filters(self):
        def ids(**query):
            return [h["record"]["id"] for h in self.get("records", **query)[1]["hits"]]
        self.assertEqual(ids(q="стадник", match="90"), [R2])
        self.assertEqual(ids(q="стаонк", match="75"), [R2])
        self.assertEqual(ids(q="стаонк", match="90"), [])
        self.assertEqual(ids(q="запис", type="other"), [B2])
        self.assertEqual(ids(q="запис", type="birth,death"), [])
        self.assertEqual(ids(q="стадник", type="birth", yearFrom="1946", yearTo="1946"), [R2])
        self.assertEqual(ids(q="стадник", yearFrom="1947"), [])
        self.assertEqual(ids(q="стадник", place="домоткань", archive="ДАДнО", reference="Р-6508"), [R2])
        self.assertEqual(ids(q="стадник", archive="ДАКО"), [])
        status, body = self.get("records", q="запис", type="other")
        self.assertEqual((status, body["capped"], body["hits"][0]["book"]["archive"]["name"]), (200, False, "ДАДнО"))

    def test_a_value_that_is_not_taken_is_a_400_with_its_sentence(self):
        for route, query, sentence in (
                ("books", dict(match="60"), "the match must be 100, 90, 75, 50 or 30"),
                ("records", dict(q="стадник", match="9"), "the match must be 100, 90, 75, 50 or 30"),
                ("records", dict(q="стадник", type="baptism"), "the type must be one or more of birth, marriage, death and other, "
                                                               "with commas between"),
                ("records", dict(q="стадник", type="birth,"), "the type must be one or more of birth, marriage, death and other, "
                                                              "with commas between"),
                ("books", dict(yearFrom="0"), "a year must be a whole number from 1 to 9999"),
                ("books", dict(yearTo="10000"), "a year must be a whole number from 1 to 9999"),
                ("records", dict(q="стадник", yearFrom="abc"), "a year must be a whole number from 1 to 9999"),
                ("places", dict(q="x" * 201), "the search text is too long")):
            self.assertEqual(self.get(route, **query), (400, {"error": sentence}), (route, query))

    def test_the_type_is_not_a_parameter_of_a_book_search(self):
        self.assertEqual(len(self.get("books", type="baptism")[1]["books"]), 2)

    def test_places(self):
        self.assertEqual(self.json("GET", "/api/local/places"), (200, {"places": [{"place": "Домоткань", "books": 2}]}))
        self.assertEqual(self.get("places", q=" ДОМОТ "), (200, {"places": [{"place": "Домоткань", "books": 2}]}))
        self.assertEqual(self.get("places", q="nowhere"), (200, {"places": []}))

    def test_archives(self):
        self.assertEqual(self.json("GET", "/api/local/archives"), (200, {"archives": [{"name": "ДАДнО", "books": 2}]}))

    def test_what_is_no_route(self):
        self.assertEqual(self.call("POST", "/api/local/places", {})[0], 404)
        self.assertEqual(self.call("GET", "/api/local/archives/x")[0], 404)

    def test_open(self):
        status, state = self.json("POST", "/api/local/open", {"folder": str(self.root), "name": "інше/b2"})
        self.assertEqual((status, state["folder"], state["position"]),
                         (200, str(self.root), {"book": "інше/b2", "record": B2}))
        status, state = self.json("POST", "/api/local/open",
                                  {"folder": str(self.root), "name": "Книга 1946", "record": R2})
        self.assertEqual((status, state["position"]), (200, {"book": "Книга 1946", "record": R2}))

    def test_what_cannot_be_opened(self):
        self.assertEqual(self.json("POST", "/api/local/open", {"folder": str(self.tmp), "name": "Книга 1946"}),
                         (400, {"error": "that folder is not one of your recent folders"}))
        self.assertEqual(self.json("POST", "/api/local/open", {"folder": str(self.root), "name": "none"}),
                         (400, {"error": "no such book in that folder"}))
        for bad in ({}, {"folder": str(self.root)}, {"folder": 5, "name": "x"},
                    {"folder": str(self.root), "name": "Книга 1946", "record": 5}):
            self.assertEqual(self.json("POST", "/api/local/open", bad), (400, {"error": "malformed request"}), bad)
        self.assertEqual(self.call("GET", "/api/local/open")[0], 404)


class MessagesTest(ServerCase):
    """The routes of the messages to everyone, against a fake on 127.0.0.1 that is the built-in repository."""

    def accounts(self):
        self.fake = FakeRepository()
        self.address = self.fake.start()
        self.addCleanup(self.fake.stop)
        return build_accounts(self.session.settings, self.settings_path, built_in_address=self.address)

    def test_the_messages_of_the_repositories_come_with_what_was_seen(self):
        sent = self.fake.send_message("Maintenance", "On Saturday.\nReading works.", important=True)
        status, body = self.json("GET", "/api/messages")
        self.assertEqual(status, 200)
        [message] = body["messages"]
        self.assertEqual(message, {"repository": {"address": self.address, "name": "Hedgehog Solutions Repository"},
                                   "id": sent, "at": message["at"], "by": "Admin", "title": "Maintenance",
                                   "text": "On Saturday.\nReading works.", "important": True, "seen": False})
        self.assertEqual(self.json("POST", "/api/messages/seen", {"seen": {self.address: [sent]}}), (200, {}))
        self.assertIs(self.json("GET", "/api/messages")[1]["messages"][0]["seen"], True)
        self.assertEqual(self.session.settings.seen_messages(self.address), [sent])

    def test_a_repository_whose_message_read_fails_is_passed_over(self):
        self.fake.send_message("News", "Text")
        with FakeRepository() as other:
            self.assertEqual(self.json("POST", "/api/repositories", {"address": other.address})[0], 200)
            other.fail_next(503)
            self.assertEqual([m["title"] for m in self.json("GET", "/api/messages")[1]["messages"]], ["News"])
            self.assertEqual([r["path"] for r in other.requests], ["/v1", "/v1/messages"])

    def test_the_page_never_reaches_a_repository_that_is_not_listed(self):
        with FakeRepository() as other:
            self.assertEqual(self.json("POST", "/api/messages/seen", {"seen": {other.address: ["m1"]}}),
                             (400, {"error": "no such repository"}))
            self.assertEqual(other.requests, [])

    def test_an_id_that_cannot_be_one_is_refused(self):
        self.assertEqual(self.json("POST", "/api/messages/seen", {"seen": {self.address: [""]}}),
                         (400, {"error": "that is not the id of a message"}))

    def test_malformed_requests(self):
        for body in ({}, {"seen": []}, {"seen": {self.address: "m1"}}, {"seen": {self.address: [5]}}, b"not json"):
            self.assertEqual(self.json("POST", "/api/messages/seen", body), (400, {"error": "malformed request"}), body)
        self.assertEqual(self.json("GET", "/api/messages/nothing")[0], 404)
        self.assertEqual(self.json("DELETE", "/api/messages")[0], 404)


class SyncRoutesCase(ServerCase):
    """A book's sync routes, its repository a fake on 127.0.0.1 that is the built-in one. Book 0
    is downloaded from it; book 1 is a local one."""

    def accounts(self):
        self.fake = FakeRepository()
        self.address = self.fake.start()
        self.addCleanup(self.fake.stop)
        self.repositories = build_accounts(self.session.settings, self.settings_path, FixedClock(),
                                           built_in_address=self.address)
        return self.repositories

    def setUp(self):
        super().setUp()
        self.root = self.tree("books")
        self.folder = self.root / "Книга 1946"
        self.book = self.fake.seed(json.loads((self.folder / "t.json").read_text(encoding="utf-8")))
        download(self.fake, self.book, self.folder)
        self.session.open(str(self.root))

    def sign_in(self):
        self.repositories.request_code(self.address, "olena@example.org")
        self.repositories.sign_in(self.address, "olena@example.org", self.fake.code_for("olena@example.org"),
                                  "Олена", rules=True)

    def edit(self, child):
        version = json.loads(self.call("GET", "/api/books/0")[2])["version"]
        return self.call("PUT", "/api/books/0", {"version": version, "record": R1, "key": "fields.child", "value": child})

    def their_edit_approved(self, child):
        repo = HttpRepository(self.address, timeout=5)
        repo.request_code("bohdan@example.org")
        token = repo.open_session("bohdan@example.org", self.fake.code_for("bohdan@example.org"),
                                  "Богдан", rules=True)["token"]
        row = next(r for r in repo.changes(self.book, 0, None)["records"] if r["id"] == R2)
        content = row["content"] | {"fields": {"child": child}}
        [taken] = repo.push(token, self.book, [{"kind": "edit", "record": R2, "version": row["version"],
                                                "content": content}])["results"]
        self.fake.approve(taken["suggestion"])


class SyncRoutesTest(SyncRoutesCase):
    def test_the_view_of_a_downloaded_book_and_of_a_local_one(self):
        status, view = self.json("GET", "/api/books/0/sync")
        self.assertEqual(status, 200)
        self.assertEqual(sorted(view), sorted([
            "repository", "revision", "incoming", "changes", "conflicts", "canPush", "signedIn", "problems", "needsPull",
            "elsewhere", "withdrawals", "shadowed", "unreadableLink", "progress", "account", "review", "last", "written",
            "rejected", "bookRemoved", "rebasing", "rebaseNeedsSignIn", "throttled", "changedHere", "pullCutShort"]))
        self.assertEqual({key: view[key] for key in view if key not in ("review", "last", "written")}, {
            "repository": {"address": self.address, "name": "Hedgehog Solutions Repository"}, "revision": 1,
            "incoming": None, "changes": [], "conflicts": [], "canPush": False, "signedIn": False, "problems": [],
            "needsPull": False, "elsewhere": 0, "withdrawals": 0, "shadowed": None, "unreadableLink": False,
            "progress": {"records": 2, "accepted": 0}, "account": None, "rejected": [], "bookRemoved": None,
            "rebasing": False, "rebaseNeedsSignIn": False, "throttled": None,
            "changedHere": {"records": [], "parts": [], "description": False}, "pullCutShort": False})
        self.assertEqual(view["review"]["records"][R1], {"state": "waiting", "author": "Seed", "own": False})
        self.assertEqual(view["last"]["records"][R1]["action"], "created")
        self.assertEqual(self.json("GET", "/api/books/1/sync")[1]["repository"], None)
        for path in ("/api/books/1/pull", "/api/books/1/push", "/api/books/1/sync/check"):
            self.assertEqual(self.json("POST", path), (409, {"error": "this book does not belong to a repository"}))
        self.assertEqual(self.json("POST", "/api/books/1/sync/undo", {"record": R1}),
                         (409, {"error": "this book does not belong to a repository"}))

    def test_edit_push_approve_check_pull(self):
        self.sign_in()
        self.edit("Дунай Володимир")
        answers = [self.call("POST", "/api/books/0/push")]
        pushed = json.loads(answers[0][2])
        self.assertEqual((answers[0][0], pushed["pushed"]), (200, {"sent": 1, "applied": 0, "refused": [], "withdrawn": 0,
                                                                   "needsPull": False, "unknown": 0, "reread": True}))
        self.assertEqual([c["state"] for c in pushed["changes"]], ["waiting"])
        [suggestion] = self.fake.suggestions
        self.fake.approve(suggestion)
        answers.append(self.call("POST", "/api/books/0/sync/check"))
        self.assertEqual(json.loads(answers[-1][2])["incoming"], 1)
        answers.append(self.call("POST", "/api/books/0/pull"))
        pulled = json.loads(answers[-1][2])
        self.assertEqual((pulled["pulled"], pulled["revision"], pulled["changes"]),
                         ({"updated": 0, "conflicts": 0, "statusReset": [], "kept": {"header": [], "parts": []},
                           "superseded": 0, "accepted": 0, "rejected": [], "restored": []}, 2, []))
        token = self.repositories.token(self.address)
        for _, _, data in answers:
            self.assertNotIn(token.encode(), data)
            # An address is only the repository's, in the lines of who acted (`email`).
            self.assertNotIn(b"@", re.sub(rb'"email": "[^"]*"', b"", data))

    def test_a_push_takes_the_changes_chosen(self):
        self.sign_in()
        self.edit("Дунай Володимир")
        status, view = self.json("POST", "/api/books/0/push", {"only": []})
        self.assertEqual((status, view["pushed"]["sent"], [c["key"] for c in view["changes"]]), (200, 0, [f"record:{R1}"]))
        sent = len(self.fake.requests)
        for body in ({"only": "record:" + R1}, {"only": [1]}, {"only": {"a": "b"}}, {"onlly": []}, {"only": None},
                     {"only": [], "x": 1}, {"x": 1}, [], ["record:" + R1]):
            self.assertEqual(self.json("POST", "/api/books/0/push", body), (400, {"error": "malformed request"}), body)
        self.assertEqual(len(self.fake.requests), sent)  # none of them went out
        status, view = self.json("POST", "/api/books/0/push", {"only": [f"record:{R1}"]})
        self.assertEqual((status, view["pushed"]["sent"]), (200, 1))

    def test_a_push_needs_a_session(self):
        self.edit("Дунай Володимир")
        self.assertEqual(self.json("POST", "/api/books/0/push"), (409, {
            "error": "sign in first", "code": "sign_in_needed", "repository": self.address}))

    def test_a_repository_out_of_reach(self):
        self.sign_in()
        self.edit("Дунай Володимир")
        self.fake.refuse_connections = True
        for path in ("/api/books/0/push", "/api/books/0/pull"):
            self.assertEqual(self.json("POST", path), (502, {"error": "the repository cannot be reached"}))
        status, view = self.json("POST", "/api/books/0/sync/check")
        self.assertEqual((status, view["incoming"], view["unreachable"]), (200, None, True))

    def test_undo_and_resolve(self):
        self.edit("Дунай Володимир")
        status, view = self.json("POST", "/api/books/0/sync/undo", {"record": R1})
        self.assertEqual((status, view["changes"]), (200, []))
        self.assertEqual(self.json("POST", "/api/books/0/sync/undo", {"record": R1}),
                         (400, {"error": "there is no change to undo there"}))
        self.assertEqual(self.json("POST", "/api/books/0/sync/undo", {"description": True}),
                         (400, {"error": "there is no change to undo there"}))
        self.assertEqual(self.json("POST", "/api/books/0/sync/resolve", {"record": R1, "keep": "both"}),
                         (400, {"error": "keep must be mine or theirs"}))
        self.assertEqual(self.json("POST", "/api/books/0/sync/resolve", {"record": R1, "keep": "mine"}),
                         (400, {"error": "that record is not in conflict"}))

    def test_details_written_are_a_change_of_the_header_that_undo_takes_back(self):
        found = self.json("GET", "/api/books/0/details")[1]
        status, _ = self.json("PUT", "/api/books/0/details", {
            "version": found["version"], "header": found["header"] | {"title": "Нова назва"},
            "parts": {"births": {"title": "Народження", "yearFrom": 1946, "yearTo": 1946}}})
        self.assertEqual(status, 200)
        [change] = self.json("GET", "/api/books/0/sync")[1]["changes"]
        self.assertEqual((change["kind"], change["after"]),
                         ("description", {"title": "Нова назва", "parts": {"births": {"yearFrom": 1946, "yearTo": 1946}}}))
        status, view = self.json("POST", "/api/books/0/sync/undo", {"description": True})
        self.assertEqual((status, view["changes"]), (200, []))
        self.assertEqual(self.json("GET", "/api/books/0/details")[1]["header"], found["header"])

    def test_details_tell_the_editors_the_repository_credited_and_no_secret(self):
        self.sign_in()
        self.their_edit_approved("Їхнє")
        self.assertEqual(self.json("POST", "/api/books/0/pull")[0], 200)
        answers = [self.call("GET", "/api/books/0/details")]
        found = json.loads(answers[0][2])
        self.assertEqual(found["credited"], [1])
        self.assertEqual([a.get("role") for a in found["header"]["authors"]], [None, "editor"])
        answers.append(self.call("PUT", "/api/books/0/details", {
            "version": found["version"], "header": found["header"] | {"title": ""}, "parts": {}}))
        answers.append(self.call("PUT", "/api/books/0/details", {
            "version": found["version"], "header": found["header"] | {"title": "Нова"}, "parts": {}}))
        self.assertEqual([status for status, _, _ in answers], [200, 422, 200])
        token = self.repositories.token(self.address)
        for _, _, data in answers:
            self.assertNotIn(token.encode(), data)
            rest = json.loads(data)
            rest.get("header", {}).pop("authors", None)  # the document's own: the only place for an address
            self.assertNotIn("@", json.dumps(rest, ensure_ascii=False))

    def test_a_conflict_resolved_over_the_routes(self):
        self.edit("Моє")
        version = json.loads(self.call("GET", "/api/books/0")[2])["version"]
        self.call("PUT", "/api/books/0", {"version": version, "record": R2, "key": "fields.child", "value": "Моє"})
        self.their_edit_approved("Їхнє")
        status, view = self.json("POST", "/api/books/0/pull")
        self.assertEqual((status, [c["record"] for c in view["conflicts"]]), (200, [R2]))
        self.assertEqual(self.json("POST", "/api/books/0/push"), (409, {"error": "resolve the conflicts first"}))
        status, view = self.json("POST", "/api/books/0/sync/resolve", {"record": R2, "keep": "theirs"})
        self.assertEqual((status, view["conflicts"], [c["record"] for c in view["changes"]]), (200, [], [R1]))

    def test_malformed_and_unknown(self):
        for path, body in (("/api/books/0/sync/undo", {"record": 5}), ("/api/books/0/sync/undo", b"not json"),
                           ("/api/books/0/sync/undo", {"description": "yes"}),
                           ("/api/books/0/sync/resolve", {"record": R1}),
                           ("/api/books/0/sync/resolve", {"record": R1, "keep": 1})):
            self.assertEqual(self.json("POST", path, body), (400, {"error": "malformed request"}), (path, body))
        self.assertEqual(self.json("GET", "/api/books/9/sync"), (404, {"error": "no such book"}))
        self.assertEqual(self.json("GET", "/api/books/0/pull")[0], 404)
        self.assertEqual(self.json("POST", "/api/books/0/sync/other")[0], 404)
        self.json("POST", "/api/close")
        self.assertEqual(self.json("GET", "/api/books/0/sync"), (409, {"error": "no folder open"}))
        self.assertEqual(self.json("POST", "/api/books/0/pull"), (409, {"error": "no folder open"}))

    def test_a_records_history(self):
        self.their_edit_approved("Їхнє")
        status, answer = self.json("GET", f"/api/books/0/records/{R2}/history")
        self.assertEqual(status, 200)
        self.assertEqual([(e["by"], e["action"]) for e in answer["entries"]],
                         [("Seed", "created"), ("Богдан", "suggested"), ("Admin", "approved")])
        self.assertEqual(self.json("GET", "/api/books/1/records/{R1}/history".replace("{R1}", R1)),
                         (409, {"error": "this book does not belong to a repository"}))
        self.assertEqual(self.json("GET", "/api/books/0/records/unknown1/history")[0], 404)
        self.assertEqual(self.json("GET", "/api/books/0/records/unknown1/history")[1]["code"], "not_found")
        for record in ("..", "a%2Fb", "Not-an-id", "a" * 33):
            self.assertEqual(self.json("GET", f"/api/books/0/records/{record}/history"),
                             (400, {"error": "that is not a record's id"}), record)
        self.assertEqual(self.json("POST", f"/api/books/0/records/{R2}/history")[0], 404)
        self.assertEqual(self.json("GET", f"/api/books/0/records/{R2}/other")[0], 404)
        self.fake.refuse_connections = True
        self.assertEqual(self.json("GET", f"/api/books/0/records/{R2}/history"),
                         (502, {"error": "the repository cannot be reached"}))

    def changes_asked(self) -> int:
        return sum(1 for r in self.fake.requests if r["path"].startswith(f"/v1/books/{self.book}/changes"))

    def test_a_second_pull_while_one_runs(self):
        self.fake.delay = 1.0
        asked = self.changes_asked()  # downloading asked once already
        answer = {}
        pulling = threading.Thread(target=lambda: answer.update(pull=self.json("POST", "/api/books/0/pull")))
        pulling.start()
        deadline = time.monotonic() + 5
        while self.changes_asked() == asked and time.monotonic() < deadline:
            time.sleep(0.02)
        self.assertEqual(self.json("POST", "/api/books/0/pull"),
                         (409, {"error": "another pull or push of this book is still running"}))
        pulling.join(5)
        self.assertEqual(answer["pull"][0], 200)

    def test_an_answer_the_pull_cannot_take(self):
        self.fake.fail_next(200, {"revision": 0, "records": []})
        self.assertEqual(self.json("POST", "/api/books/0/pull"), (502, {
            "error": "the repository answered something this app cannot use", "code": "bad_answer"}))

    def test_editing_goes_on_while_a_pull_waits_for_the_repository(self):
        self.their_edit_approved("Стадник Віктор")
        self.fake.delay = 1.0
        asked = self.changes_asked()
        answer = {}
        pulling = threading.Thread(target=lambda: answer.update(pull=self.json("POST", "/api/books/0/pull")))
        pulling.start()
        deadline = time.monotonic() + 5
        while self.changes_asked() == asked and time.monotonic() < deadline:
            time.sleep(0.02)
        started = time.monotonic()
        self.assertEqual(self.edit("Змінено під час pull")[0], 200)
        self.assertLess(time.monotonic() - started, 0.8)  # the page's lock is not held over the network
        pulling.join(5)
        status, body = answer["pull"]
        self.assertEqual(status, 409)
        self.assertIn("changed on disk", body["error"])
        self.fake.delay = 0
        status, view = self.json("POST", "/api/books/0/pull")
        self.assertEqual((status, view["revision"]), (200, 2))
        book = json.loads(self.call("GET", "/api/books/0")[2])["book"]
        self.assertEqual([r["fields"]["child"] for r in book["parts"][0]["records"]],
                         ["Змінено під час pull", "Стадник Віктор"])


    def test_a_session_that_cannot_be_removed_has_a_fixed_sentence_and_the_path_apart(self):
        class Stuck:
            def sign_out(self, address):
                raise SessionNotRemoved("/some/tokens.json")

        answer = RepositoriesApi(Stuck()).answer("DELETE", Request(["api", "repositories", "session"],
                                                                   lambda: {"repository": "a"}))
        self.assertEqual((answer.status, answer.payload), (500, {
            "error": "the session could not be removed from this computer", "details": {"path": "/some/tokens.json"}}))


class ItemRoutesTest(SyncRoutesCase):
    """The histories of a part's status and of the description, sending a rejected record again,
    and keeping a book its repository removed."""

    def test_a_parts_and_the_descriptions_history(self):
        self.sign_in()
        status, answer = self.json("GET", "/api/books/0/parts/births/history")
        self.assertEqual((status, [e["action"] for e in answer["entries"]]), (200, ["created"]))
        status, answer = self.json("GET", "/api/books/0/description/history")
        self.assertEqual((status, [(e["by"], e["action"], e["version"]) for e in answer["entries"]]),
                         (200, [("Seed", "created", 1)]))
        token = self.repositories.token(self.address)
        asked = [r for r in self.fake.requests if r["path"].endswith("/history")]
        self.assertEqual([r["headers"].get("Authorization") for r in asked], [f"Bearer {token}"] * 2)
        for path in ("/api/books/0/parts/births/history", "/api/books/0/description/history", "/api/books/0/sync",
                     f"/api/books/0/records/{R1}/history"):
            data = self.call("GET", path)[2]
            self.assertNotIn(token.encode(), data)
        for path in ("/api/books/0/parts/births/history", "/api/books/0/description/history"):
            self.assertEqual(self.json("GET", path)[1]["entries"][0]["email"], "seed@fake.invalid")

    def test_the_desktop_does_not_serve_the_flat_book_log(self):
        self.fake.requests.clear()
        self.assertEqual(self.json("GET", "/api/books/0/log")[0], 404)
        self.assertEqual(self.fake.requests, [])

    def test_the_books_commits_and_one_commit(self):
        self.their_edit_approved("Їхнє")
        status, answer = self.json("GET", "/api/books/0/commits")
        self.assertEqual((status, sorted(answer), answer["next"]), (200, ["commits", "next"], None))
        top = answer["commits"][0]
        self.assertEqual((top["by"], top["email"], top["entries"], top["counts"]),
                         ("Admin", "admin@example.org", 1, {"record": {"approved": 1}}))
        self.fake.fail_next(200, {"commits": [], "next": "Y29tbWl0Mg"})
        self.assertEqual(self.json("GET", "/api/books/0/commits?before=b2xk"), (200, {"commits": [], "next": "Y29tbWl0Mg"}))
        self.assertIn("before=b2xk", self.fake.requests[-1]["path"])
        self.assertEqual(self.json("GET", "/api/books/0/commits?before=nowhere")[0], 400)
        status, one = self.json("GET", f"/api/books/0/commits/{top['id']}")
        self.assertEqual((status, sorted(one), one["commit"], one["next"]), (200, ["commit", "entries", "next"], top, None))
        self.assertEqual([(e["action"], e["record"], e["title"], e["commit"]) for e in one["entries"]],
                         [("approved", R2, "Їхнє", top["id"])])
        self.fake.fail_next(200, {"commit": top, "entries": [], "next": "ZW50cnky"})
        self.assertEqual(self.json("GET", f"/api/books/0/commits/{top['id']}?cursor=b2xk")[1]["next"], "ZW50cnky")
        self.assertIn("cursor=b2xk", self.fake.requests[-1]["path"])
        self.assertEqual(self.json("GET", f"/api/books/0/commits/{top['id']}?cursor=nowhere")[0], 400)

    def test_commit_read_failures_are_returned_without_a_probe_or_log_fallback(self):
        for route in ("commits", "commits/c1"):
            for status, code in ((404, "not_found"), (503, "unavailable")):
                with self.subTest(route=route, status=status):
                    self.fake.requests.clear()
                    self.fake.fail_next(status, {"error": {"code": code, "message": "Read failed."}}, {"Retry-After": "90"})
                    expected = {"code": code, "error": "Read failed."}
                    if status == 503:
                        expected["details"] = {"retryAfter": 90}
                    self.assertEqual(self.json("GET", f"/api/books/0/{route}"), (status, expected))
                    self.assertEqual([r["path"] for r in self.fake.requests], [f"/v1/books/{self.book}/{route}?limit=50"])

    def test_commits_ask_with_the_token_and_refuse_a_local_book(self):
        self.sign_in()
        self.json("GET", "/api/books/0/commits")
        self.assertEqual(self.fake.requests[-1]["headers"].get("Authorization"),
                         f"Bearer {self.repositories.token(self.address)}")
        for path in ("/api/books/1/commits", "/api/books/1/commits/c1"):
            self.assertEqual(self.json("GET", path), (409, {"error": "this book does not belong to a repository"}), path)
        self.assertEqual(self.json("GET", "/api/books/9/commits"), (404, {"error": "no such book"}))
        self.assertEqual(self.json("POST", "/api/books/0/commits")[0], 404)
        self.assertEqual(self.json("GET", "/api/books/0/commits/c1/entries")[0], 404)

    def test_a_push_takes_a_message_and_sends_it_with_the_push(self):
        self.sign_in()
        self.edit("Дунай Володимир")
        status, view = self.json("POST", "/api/books/0/push", {"message": " Звірено зі скановим зображенням\n"})
        self.assertEqual((status, view["pushed"]["sent"]), (200, 1))
        [pushed] = [r for r in self.fake.requests if r["method"] == "POST" and r["path"].endswith("/changes")]
        self.assertEqual(json.loads(pushed["body"])["message"], "Звірено зі скановим зображенням")
        self.assertEqual(self.json("GET", "/api/books/0/commits")[1]["commits"][0]["message"], "Звірено зі скановим зображенням")

    def test_a_message_that_is_not_text_or_is_too_long_is_refused_before_anything_is_sent(self):
        self.sign_in()
        self.edit("Дунай Володимир")
        sent = len(self.fake.requests)
        for body in ({"message": 5}, {"message": None}, {"message": ["a"]}):
            self.assertEqual(self.json("POST", "/api/books/0/push", body), (400, {"error": "malformed request"}), body)
        self.assertEqual(self.json("POST", "/api/books/0/push", {"message": "я" * 501}),
                         (400, {"error": "a message is text of at most 500 characters"}))
        self.assertEqual(len(self.fake.requests), sent)
        self.assertEqual(self.json("POST", "/api/books/0/push", {"only": [], "message": "я" * 500})[0], 200)

    def test_their_refusals(self):
        for part in ("nopart", "..", "a%2Fb"):
            self.assertEqual(self.json("GET", f"/api/books/0/parts/{part}/history"),
                             (400, {"error": "that is not a part of this book"}), part)
        self.assertEqual(self.json("GET", "/api/books/1/parts/births/history"),
                         (409, {"error": "this book does not belong to a repository"}))
        self.assertEqual(self.json("GET", "/api/books/9/description/history"), (404, {"error": "no such book"}))
        self.assertEqual(self.json("POST", "/api/books/0/description/history")[0], 404)
        self.assertEqual(self.json("POST", "/api/books/0/parts/births/history")[0], 404)
        self.fake.refuse_connections = True
        for path in ("/api/books/0/parts/births/history", "/api/books/0/description/history"):
            self.assertEqual(self.json("GET", path), (502, {"error": "the repository cannot be reached"}))

    def test_send_again(self):
        self.assertEqual(self.json("POST", "/api/books/0/sync/send-again", {"record": R1}),
                         (400, {"error": "that is not a rejected record of yours"}))
        for body in ({}, {"record": 5}, {"part": 5}, {"description": "yes"}, b"not json"):
            self.assertEqual(self.json("POST", "/api/books/0/sync/send-again", body), (400, {"error": "malformed request"}))
        self.assertEqual(self.json("POST", "/api/books/0/sync/send-again", {"part": "births"}),
                         (400, {"error": "there is no rejected suggestion to send again there"}))
        self.assertEqual(self.json("POST", "/api/books/0/sync/send-again", {"description": True}),
                         (400, {"error": "there is no rejected suggestion to send again there"}))
        self.assertEqual(self.json("POST", "/api/books/0/sync/send-again", {"record": R1, "part": "births"}),
                         (400, {"error": "name one record, one part or the description to send again"}))
        self.assertEqual(self.json("POST", "/api/books/1/sync/send-again", {"record": R1}),
                         (409, {"error": "this book does not belong to a repository"}))

    def test_a_rejected_record_of_ones_own_sent_again(self):
        self.sign_in()
        own = self.fake.seed(json.loads((self.root / "інше" / "b2" / "t.json").read_text(encoding="utf-8")),
                             uploader="olena@example.org")
        folder = self.root / "інше" / "b2"
        (folder / "t.json").unlink()
        download(self.fake, own, folder, self.repositories.token(self.address), self.fake.account_id("olena@example.org"))
        self.session.open(str(self.root))
        self.fake.reject_items(own, "Ні.", records=[B2])
        status, view = self.json("POST", "/api/books/1/pull")
        self.assertEqual((status, [r["record"] for r in view["rejected"]]), (200, [B2]))
        status, view = self.json("POST", "/api/books/1/sync/send-again", {"record": B2})
        self.assertEqual((status, [(c["record"], c["goes"]) for c in view["changes"]]), (200, [(B2, "direct")]))

    def test_an_own_rejected_record_removed(self):
        self.assertEqual(self.json("POST", "/api/books/0/sync/remove", {"record": R1}),
                         (400, {"error": "that is not a rejected record of yours"}))
        for body in ({}, {"record": 5}, {"record": None}, b"not json"):
            self.assertEqual(self.json("POST", "/api/books/0/sync/remove", body), (400, {"error": "malformed request"}))
        self.assertEqual(self.json("POST", "/api/books/1/sync/remove", {"record": R1}),
                         (409, {"error": "this book does not belong to a repository"}))
        self.assertEqual(self.json("GET", "/api/books/0/sync/remove")[0], 404)
        self.sign_in()
        own = self.fake.seed(json.loads((self.root / "інше" / "b2" / "t.json").read_text(encoding="utf-8")),
                             uploader="olena@example.org")
        folder = self.root / "інше" / "b2"
        (folder / "t.json").unlink()
        download(self.fake, own, folder, self.repositories.token(self.address), self.fake.account_id("olena@example.org"))
        self.session.open(str(self.root))
        self.fake.reject_items(own, "Ні.", records=[B2])
        self.json("POST", "/api/books/1/pull")
        status, view = self.json("POST", "/api/books/1/sync/remove", {"record": B2})
        self.assertEqual((status, [(c["kind"], c["record"], c["goes"]) for c in view["changes"]]),
                         (200, [("remove", B2, "direct")]))
        self.assertNotIn(B2, (folder / "t.json").read_text(encoding="utf-8"))

    def test_a_removed_book_kept_as_a_local_one(self):
        self.assertEqual(self.json("POST", "/api/books/0/sync/unlink"), (409, {"error": "this book is still in its repository"}))
        self.fake.remove_book(self.book, "Друга копія.")
        status, view = self.json("POST", "/api/books/0/pull")
        self.assertEqual((status, view["bookRemoved"]), (200, {"note": "Друга копія."}))
        status, view = self.json("POST", "/api/books/0/sync/unlink")
        self.assertEqual((status, view["repository"], view["bookRemoved"]), (200, None, None))
        self.assertTrue((self.folder / ".repository.removed.json").is_file())
        self.assertFalse((self.folder / ".repository.json").exists())
        books = json.loads(self.call("GET", "/api/books")[2])
        self.assertEqual(books[0]["repository"], None)
        self.assertEqual(self.json("POST", "/api/books/0/sync/unlink"), (409, {"error": "this book does not belong to a repository"}))

    def test_undo_takes_the_description_and_nothing_older(self):
        self.assertEqual(self.json("POST", "/api/books/0/sync/undo", {"description": True}),
                         (400, {"error": "there is no change to undo there"}))
        self.assertEqual(self.json("POST", "/api/books/0/sync/undo", {"header": True}),
                         (400, {"error": "name one record or one part to undo"}))
        self.assertEqual(self.json("POST", "/api/books/0/sync/undo", {"description": "yes"}), (400, {"error": "malformed request"}))


class PublishRoutesTest(SyncRoutesCase):
    """Publishing book 1, a local one, and the duplicate check before it."""

    def test_duplicates(self):
        path = "/api/books/1/duplicates?repository=" + urllib.parse.quote(self.address)
        status, found = self.json("GET", path)
        self.assertEqual(status, 200)
        self.assertEqual([b["id"] for b in found["books"]], [self.book])  # book 0 is of the same archive file
        self.assertEqual(self.json("GET", "/api/books/1/duplicates"), (400, {"error": "malformed request"}))
        self.assertEqual(self.json("GET", "/api/books/1/duplicates?repository=https://elsewhere.example.org"),
                         (400, {"error": "no such repository"}))

    def test_publish(self):
        self.assertEqual(self.json("POST", "/api/books/1/publish", {"repository": self.address}),
                         (409, {"error": "sign in first", "code": "sign_in_needed", "repository": self.address}))
        self.sign_in()
        status, view = self.json("POST", "/api/books/1/publish", {"repository": self.address})
        self.assertEqual(status, 200)
        book_id = view["published"]["id"]
        self.assertEqual(view["published"], {"id": book_id, "finished": True})
        self.assertEqual((view["review"]["description"]["own"], view["changes"]), (True, []))
        self.assertTrue((self.root / "інше" / "b2" / f"{book_id}.json").is_file())
        self.assertEqual(self.json("POST", "/api/books/1/publish", {"repository": self.address}),
                         (409, {"error": "this book already belongs to a repository"}))
        books = json.loads(self.call("GET", "/api/books")[2])
        self.assertEqual(books[1]["repository"]["address"], self.address)

    def test_a_book_that_is_not_valid(self):
        self.sign_in()
        path = self.root / "інше" / "b2" / "t.json"
        book = json.loads(path.read_text(encoding="utf-8"))
        del book["title"]
        path.write_text(dump(book), encoding="utf-8")
        status, answer = self.json("POST", "/api/books/1/publish", {"repository": self.address})
        self.assertEqual((status, answer["error"]), (422, "the book is not a valid document"))
        self.assertTrue(answer["problems"])
        self.assertEqual(self.json("POST", "/api/books/1/publish", {}), (400, {"error": "malformed request"}))

    def test_a_lost_answer_then_adopt_or_force(self):
        self.sign_in()
        self.fake.fail_next(503)  # as an answer that never came: the outcome is not known
        self.assertEqual(self.json("POST", "/api/books/1/publish", {"repository": self.address})[0], 503)
        self.fake.seed(json.loads((self.root / "інше" / "b2" / "t.json").read_text(encoding="utf-8")))
        [_, mine] = list(self.fake.books)
        status, answer = self.json("POST", "/api/books/1/publish", {"repository": self.address})
        self.assertEqual((status, answer["error"], answer["code"]),
                         (409, "an earlier publication of this book may have reached the repository", "publication_unknown"))
        self.assertIn(mine, [b["id"] for b in answer["books"]])
        self.assertEqual(self.json("POST", "/api/books/1/publish/adopt", {"repository": self.address, "book": self.book}),
                         (409, {"error": "that book is not this one", "code": "not_the_same"}))
        status, view = self.json("POST", "/api/books/1/publish/adopt", {"repository": self.address, "book": mine})
        self.assertEqual((status, view["published"], view["shadowed"]), (200, {"id": mine, "finished": True}, None))
        self.assertEqual(len(self.fake.books), 2)  # the seeded one and book 0's: none made by publishing
        self.assertEqual(self.json("POST", "/api/books/1/publish/adopt", {"repository": self.address}),
                         (400, {"error": "malformed request"}))

    def test_force(self):
        self.sign_in()
        self.fake.fail_next(503)
        self.json("POST", "/api/books/1/publish", {"repository": self.address})
        status, view = self.json("POST", "/api/books/1/publish", {"repository": self.address, "force": True})
        self.assertEqual((status, view["published"]["finished"]), (200, True))
        self.assertEqual(self.json("POST", "/api/books/1/publish", {"repository": self.address, "force": "yes"}),
                         (400, {"error": "malformed request"}))

    def test_a_publication_that_could_not_be_recorded(self):
        class Unrecorded:
            def publish(self, book, address, force=False):
                raise NotNoted("k3f9x2m7qa", "https://repo.example.org", "Read-only file system")
        answer = SyncApi(Unrecorded()).answer("POST", Request(["api", "books", "1", "publish"],
                                                              lambda: {"repository": "https://repo.example.org"}))
        self.assertEqual((answer.status, answer.payload), (500, {
            "error": "the repository took the book, but this could not be recorded in the folder: do not publish it "
                     "again; make the folder writable and open it again",
            "details": {"id": "k3f9x2m7qa", "repository": "https://repo.example.org", "reason": "Read-only file system"}}))

    def test_a_repository_out_of_reach(self):
        self.sign_in()
        self.fake.refuse_connections = True
        self.assertEqual(self.json("POST", "/api/books/1/publish", {"repository": self.address}),
                         (502, {"error": "the repository cannot be reached"}))

    def test_a_push_that_failed_after_writing_the_book_says_so_with_its_error(self):
        pulled = {"updated": 1, "conflicts": 0, "statusReset": []}

        def failing(problem):
            class Failing:
                def push(self, book, only=None, message=None):
                    problem.written = {"reread": True, "pulledFirst": pulled}
                    raise problem
            return SyncApi(Failing()).answer("POST", Request(["api", "books", "0", "push"], dict))
        answer = failing(RepositoryError("unreachable", "down", None))
        self.assertEqual((answer.status, answer.payload),
                         (502, {"error": "the repository cannot be reached", "reread": True, "pulledFirst": pulled}))
        answer = failing(RepositoryError("internal", "Something broke.", 500))
        self.assertEqual((answer.status, answer.payload),
                         (500, {"error": "Something broke.", "code": "internal", "reread": True, "pulledFirst": pulled}))
        answer = failing(SignInNeeded("https://repo.example.org"))
        self.assertEqual((answer.status, answer.payload["code"], answer.payload["reread"]), (409, "sign_in_needed", True))
        answer = failing(Refused("resolve the conflicts first"))
        self.assertEqual((answer.status, answer.payload),
                         (409, {"error": "resolve the conflicts first", "reread": True, "pulledFirst": pulled}))


class DownloadRoutesTest(ServerCase):
    def accounts(self):
        self.fake = FakeRepository()
        self.address = self.fake.start()
        self.addCleanup(self.fake.stop)
        return build_accounts(self.session.settings, self.settings_path, FixedClock(), built_in_address=self.address)

    def setUp(self):
        super().setUp()
        root = self.tree("books")
        self.book = self.fake.seed(json.loads((root / "Книга 1946" / "t.json").read_text(encoding="utf-8")))
        self.folder = self.tmp / "Завантажена"
        self.folder.mkdir()

    def test_search(self):
        path = "/api/repositories/books?repository=" + urllib.parse.quote(self.address) + "&q=" + urllib.parse.quote(" Тестова ")
        status, found = self.json("GET", path)
        self.assertEqual((status, [b["id"] for b in found["books"]], found["next"]), (200, [self.book], None))
        self.assertEqual(self.json("GET", path + "&cursor=nonsense")[0], 400)  # the repository's own refusal
        self.assertEqual(self.json("GET", path + "a" * 200), (400, {"error": "the search text is too long"}))
        self.assertEqual(self.json("GET", "/api/repositories/books"), (400, {"error": "malformed request"}))
        self.assertEqual(self.json("GET", "/api/repositories/books?repository=https://elsewhere.example.org"),
                         (400, {"error": "no such repository"}))

    def download(self, **body):
        return self.json("POST", "/api/repositories/download",
                         {"repository": self.address, "book": self.book, "folder": str(self.folder)} | body)

    def test_download(self):
        status, state = self.download()
        self.assertEqual((status, state["folder"], state["recent"][0]["path"]), (200, str(self.folder), str(self.folder)))
        self.assertEqual(json.loads(self.call("GET", "/api/books")[2])[0]["repository"]["address"], self.address)
        self.assertEqual(self.json("GET", "/api/books/0/sync")[1]["changes"], [])

    def test_download_at_a_record(self):
        status, state = self.download(record=R1)
        self.assertEqual((status, state["position"]), (200, {"book": "Завантажена", "record": R1}))
        self.assertEqual(self.download(record=5)[0], 400)

    def test_a_book_already_here_is_found_and_opened(self):
        held = "/api/repositories/held?repository=" + urllib.parse.quote(self.address)
        self.assertEqual(self.json("GET", held + f"&books={self.book},zzzzzzzzzz"), (200, {"held": []}))
        self.download()
        self.session.close()
        self.assertEqual(self.json("GET", held + f"&books={self.book},zzzzzzzzzz"), (200, {"held": [self.book]}))
        self.assertEqual(self.json("GET", "/api/repositories/held"), (400, {"error": "malformed request"}))
        status, state = self.json("POST", "/api/repositories/open", {"repository": self.address, "book": self.book,
                                                                     "record": R1})
        self.assertEqual((status, state["folder"], state["position"]), (200, str(self.folder),
                                                                       {"book": "Завантажена", "record": R1}))
        self.assertEqual(self.json("POST", "/api/repositories/open", {"repository": self.address, "book": "zzzzzzzzzz"}),
                         (400, {"error": "this book is in none of your recent folders"}))
        self.assertEqual(self.json("POST", "/api/repositories/open", {"repository": self.address, "book": 5})[0], 400)

    def records(self, query: str):
        return self.json("GET", "/api/repositories/records?repository=" + urllib.parse.quote(self.address) + query)

    def test_record_search(self):
        status, found = self.records("&q=" + urllib.parse.quote(" Дунай "))
        self.assertEqual(status, 200)
        [hit] = found["hits"]
        self.assertEqual((hit["book"]["id"], hit["record"]["id"], hit["values"][0]["value"], found["next"]),
                         (self.book, R1, "Дунай __Володя__", None))
        self.assertEqual(sorted(hit), ["book", "last", "part", "record", "review", "values", "written"])
        # An address is public: the line of who acted and of who wrote carry it.
        self.assertEqual(sorted(hit["last"]), ["action", "at", "by", "email"])
        self.assertEqual(sorted(hit["written"]), ["action", "at", "by", "email"])
        self.assertNotIn("@", re.sub(r'"email": "[^"]*"', "", json.dumps(found, ensure_ascii=False)))

    def test_record_search_counts_words_as_the_repository_folds_them(self):
        # An apostrophe joins a word (step 1 of the fold), so these are 5 words, not 10.
        status, found = self.records("&q=" + urllib.parse.quote(" ".join(["Ду`най"] * 5)))
        self.assertEqual(status, 200, found)
        self.assertEqual([hit["record"]["id"] for hit in found["hits"]], [R1])

    def test_record_search_refusals(self):
        before = len(self.fake.requests)
        for query, sentence in (("", "type a word of two letters or more"), ("&q=a", "type a word of two letters or more"),
                                ("&q=" + urllib.parse.quote("а б в"), "type a word of two letters or more"),
                                ("&q=" + urllib.parse.quote(" ".join(["слово"] * 9)), "type at most 8 words"),
                                ("&q=" + urllib.parse.quote("а" * 101), "the search text is too long")):
            self.assertEqual(self.records(query), (400, {"error": sentence}), query)
        self.assertEqual(len(self.fake.requests), before)  # none of them went out
        self.assertEqual(self.json("GET", "/api/repositories/records?q=abc"), (400, {"error": "malformed request"}))
        self.assertEqual(self.json("GET", "/api/repositories/records?q=abc&repository=https://elsewhere.example.org"),
                         (400, {"error": "no such repository"}))
        dunai = "&q=" + urllib.parse.quote("Дунай")
        self.assertEqual(self.records(dunai + "&cursor=nonsense")[0], 400)  # the repository's own refusal
        self.fake.fail_next(429, {"error": {"code": "too_many_requests", "message": "Slow down."}})
        status, answer = self.records(dunai)
        self.assertEqual((status, answer["code"], answer["details"]), (429, "too_many_requests", {"retryAfter": 60}))
        self.fake.fail_next(410, {"error": {"code": "book_removed", "message": "Removed.", "note": "Ні."}})
        status, answer = self.records(dunai)
        self.assertEqual((status, answer["code"], answer["details"]), (410, "book_removed", {"note": "Ні."}))
        self.fake.refuse_connections = True
        self.assertEqual(self.records(dunai), (502, {"error": "the repository cannot be reached"}))

    def books(self, **query):
        query = {"repository": self.address} | query
        return self.json("GET", "/api/repositories/books?" + urllib.parse.urlencode(query, quote_via=urllib.parse.quote))

    def test_search_with_the_match_and_the_filters(self):
        other = json.loads((self.tmp / "books" / "інше" / "b2" / "t.json").read_text(encoding="utf-8"))
        other.update(title="Бугаєнко", place="Кам'янське", yearFrom=1900, yearTo=1910, archive={"name": "ДАБО"})
        other["parts"][0]["records"] = []
        close = self.fake.seed(other)

        def ids(**query):
            return [b["id"] for b in self.books(**query)[1]["books"]]
        self.assertEqual(ids(q="бугай"), [])
        self.assertEqual(ids(q="бугай", match="90"), [close])
        self.assertEqual(ids(place="камянське"), [close])
        self.assertEqual(ids(yearFrom="1946"), [self.book])
        self.assertEqual(ids(yearTo="1905"), [close])
        self.assertEqual(ids(archive="ДАБО"), [close])
        self.assertEqual(ids(reference="р-6508-14"), [self.book])
        self.assertEqual(ids(q="", match="", place="", yearFrom="", yearTo="", archive="", reference=""), [close, self.book])
        self.assertEqual(urllib.parse.unquote(self.fake.requests[-1]["path"]), "/v1/books")  # empty values are not sent
        ids(q="бугай", match="75", place="Кам", yearFrom="1900", yearTo="1910", archive="ДАБО", reference="1", type="birth")
        self.assertEqual(urllib.parse.unquote(self.fake.requests[-1]["path"]),
                         "/v1/books?q=бугай&match=75&place=Кам&yearFrom=1900&yearTo=1910&archiveName=ДАБО&reference=1")  # no type

    def test_search_refusals_of_the_filters_are_the_apps_own_and_nothing_is_asked(self):
        before = len(self.fake.requests)
        self.assertEqual(self.books(match="60"), (400, {"error": "the match must be 100, 90, 75, 50 or 30"}))
        self.assertEqual(self.books(yearFrom="0"), (400, {"error": "a year must be a whole number from 1 to 9999"}))
        self.assertEqual(self.books(yearTo="abc"), (400, {"error": "a year must be a whole number from 1 to 9999"}))
        self.assertEqual(len(self.fake.requests), before)

    def test_record_search_with_the_match_and_the_filters(self):

        def ids(q, **query):
            asked = urllib.parse.urlencode({"q": q} | query, quote_via=urllib.parse.quote)
            return [h["record"]["id"] for h in self.records("&" + asked)[1]["hits"]]
        self.assertEqual(ids("дунаю"), [])
        self.assertEqual(ids("дунаю", match="90"), [R1])
        self.assertEqual(ids("дунай", type="birth,death"), [R1])
        self.assertEqual(ids("дунай", type="death"), [])
        self.assertEqual(ids("дунай", type="other"), [])
        self.assertEqual(ids("дунай", yearFrom="1946", yearTo="1946"), [R1])
        self.assertEqual(ids("дунай", yearFrom="1947"), [])
        self.assertEqual(ids("дунай", place="домоткань", reference="164"), [R1])
        self.assertEqual(ids("дунай", place="nowhere"), [])
        ids("дунай", match="30", type="death,birth", yearFrom="1900", yearTo="1950", place="Дом", archive="ДАДнО", reference="1")
        self.assertEqual(urllib.parse.unquote(self.fake.requests[-1]["path"]),
                         "/v1/records?q=дунай&match=30&type=birth,death&yearFrom=1900&yearTo=1950&place=Дом&archiveName=ДАДнО&reference=1")

    def test_record_search_refusals_of_the_filters_are_the_apps_own_and_nothing_is_asked(self):
        before = len(self.fake.requests)
        sentence = "the type must be one or more of birth, marriage, death and other, with commas between"
        self.assertEqual(self.records("&q=dunay&type=baptism"), (400, {"error": sentence}))
        self.assertEqual(self.records("&q=dunay&match=1"), (400, {"error": "the match must be 100, 90, 75, 50 or 30"}))
        self.assertEqual(self.records("&q=dunay&yearTo=10000"), (400, {"error": "a year must be a whole number from 1 to 9999"}))
        self.assertEqual(len(self.fake.requests), before)

    def places(self, **query):
        query = {"repository": self.address} | query
        return self.json("GET", "/api/repositories/places?" + urllib.parse.urlencode(query, quote_via=urllib.parse.quote))

    def archives(self, **query):
        query = {"repository": self.address} | query
        return self.json("GET", "/api/repositories/archives?" + urllib.parse.urlencode(query, quote_via=urllib.parse.quote))

    def test_places(self):
        self.assertEqual(self.places(), (200, {"places": [{"place": "Домоткань", "books": 1}]}))
        self.assertEqual(self.places(q=" ДОМОТ "), (200, {"places": [{"place": "Домоткань", "books": 1}]}))
        self.assertEqual(urllib.parse.unquote(self.fake.requests[-1]["path"]), "/v1/places?q=ДОМОТ")
        self.assertEqual(self.places(q="nowhere"), (200, {"places": []}))

    def test_archives(self):
        self.assertEqual(self.archives(), (200, {"archives": [{"name": "ДАДнО", "books": 1}]}))
        self.assertEqual(self.fake.requests[-1]["path"], "/v1/archives")

    def test_places_and_archives_refusals(self):
        for call in (self.places, self.archives):
            self.assertEqual(self.json("GET", f"/api/repositories/{call.__name__}"), (400, {"error": "malformed request"}))
            self.assertEqual(self.json("GET", f"/api/repositories/{call.__name__}?repository=https://elsewhere.example.org"),
                             (400, {"error": "no such repository"}))
            self.fake.fail_next(429, {"error": {"code": "too_many_requests", "message": "Slow down."}})
            status, answer = call()
            self.assertEqual((status, answer["code"], answer["details"]), (429, "too_many_requests", {"retryAfter": 60}))
            self.fake.refuse_connections = True
            self.assertEqual(call(), (502, {"error": "the repository cannot be reached"}))
            self.fake.refuse_connections = False
        self.assertEqual(self.places(q="x" * 201), (400, {"error": "the search text is too long"}))
        self.assertEqual(self.call("POST", "/api/repositories/places", {})[0], 404)

    def test_refusals(self):
        (self.folder / "t.json").write_text("{}", encoding="utf-8")
        self.assertEqual(self.download(), (409, {"error": "this folder already holds a book"}))
        self.assertEqual(self.download(folder=str(self.tmp / "gone")), (400, {"error": "that folder no longer exists"}))
        self.assertEqual(self.download(book="../x"), (502, {"error": "the repository answered something this app cannot use",
                                                            "code": "bad_answer"}))
        self.assertEqual(self.download(folder=""), (400, {"error": "malformed request"}))
        self.assertEqual(self.download(book=5), (400, {"error": "malformed request"}))
        self.assertEqual(self.json("GET", "/api/state")[1]["folder"], None)



class DiscussionRoutesTest(SyncRoutesCase):
    """A book's discussion, read and written through its repository."""

    def test_the_discussion_is_read_whole_with_the_people_and_what_is_new(self):
        self.fake.discussion_page = 2
        for text in ("one", "two", "three"):
            self.fake.comment_as("seed@fake.invalid", self.book, text)
        status, answer = self.json("GET", "/api/books/0/discussion")
        self.assertEqual(status, 200)
        self.assertEqual(sorted(answer), ["comments", "count", "me", "people", "unread"])
        self.assertEqual([c["text"] for c in answer["comments"]], ["one", "two", "three"])
        self.assertEqual(answer["comments"][0], {
            "id": answer["comments"][0]["id"], "parent": None,
            "author": {"id": self.fake.account_id("seed@fake.invalid"), "name": "Seed"},
            "at": answer["comments"][0]["at"], "text": "one", "mentions": [], "via": "app", "removed": False})
        self.assertEqual((answer["count"], answer["unread"], answer["me"]), (3, None, None))
        self.assertEqual([p["name"] for p in answer["people"]], ["Seed"])
        self.sign_in()
        answer = self.json("GET", "/api/books/0/discussion")[1]
        self.assertEqual((answer["unread"], answer["me"]["name"]), (3, "Олена"))
        self.assertEqual(self.json("GET", "/api/books/0/discussion/summary"), (200, {"count": 3, "unread": 3}))
        last = answer["comments"][-1]["id"]
        self.assertEqual(self.json("POST", "/api/books/0/discussion/read", {"comment": last}),
                         (200, {"count": 3, "unread": 0}))

    def test_a_comment_is_written_answered_tagged_and_removed(self):
        self.fake.comment_as("seed@fake.invalid", self.book, "A question")
        question = self.fake.comments[-1]["id"]
        self.assertEqual(self.json("POST", "/api/books/0/discussion", {"text": "Hi"}),
                         (409, {"error": "sign in first", "code": "sign_in_needed", "repository": self.address}))
        self.sign_in()
        seed = self.fake.account_id("seed@fake.invalid")
        status, written = self.json("POST", "/api/books/0/discussion",
                                    {"text": "@Seed yes", "parent": question, "mentions": [seed]})
        self.assertEqual((status, written["parent"], written["mentions"], written["author"]["name"]),
                         (200, question, [{"id": seed, "name": "Seed"}], "Олена"))
        self.assertEqual(self.fake.requests[-1]["headers"]["Authorization"],
                         f"Bearer {self.repositories.token(self.address)}")
        self.assertEqual(self.json("DELETE", f"/api/books/0/discussion/{question}")[0], 403)
        self.assertEqual(self.json("DELETE", f"/api/books/0/discussion/{written['id']}"), (200, {}))
        comments = self.json("GET", "/api/books/0/discussion")[1]["comments"]
        self.assertEqual([(c["text"], c["removed"]) for c in comments], [("A question", False), ("", True)])

    def test_what_the_page_sends_is_checked_first(self):
        self.sign_in()
        cases = (({"text": "  "}, 400, "write something first"),
                 ({"text": "x" * 5001}, 400, "a comment is at most 5,000 characters"),
                 ({"text": "x", "parent": "../x"}, 400, "that is not a comment of this book"),
                 ({"text": "x", "mentions": ["a"] * 2 + [str(i) for i in range(20)]}, 400,
                  "a comment tags at most 20 people"),
                 ({"text": "x", "mentions": [5]}, 400, "that is not someone this comment can tag"))
        for body, status, message in cases:
            self.assertEqual(self.json("POST", "/api/books/0/discussion", body), (status, {"error": message}), body)
        for body in ({}, {"text": 5}, {"text": "x", "parent": 5}, {"text": "x", "mentions": "a"}, b"not json"):
            self.assertEqual(self.json("POST", "/api/books/0/discussion", body), (400, {"error": "malformed request"}))
        self.assertEqual(self.json("POST", "/api/books/0/discussion/read", {"comment": 5}),
                         (400, {"error": "malformed request"}))
        self.assertEqual(self.json("DELETE", "/api/books/0/discussion/a.b"),
                         (400, {"error": "that is not a comment of this book"}))
        self.assertEqual(self.json("GET", "/api/books/1/discussion"),
                         (409, {"error": "this book does not belong to a repository"}))
        self.assertEqual(self.json("PUT", "/api/books/0/discussion")[0], 404)
        self.assertEqual(self.json("GET", "/api/books/0/discussion/nothing")[0], 404)
        self.assertEqual([r for r in self.fake.requests if "/discussion" in r["path"] and r["method"] != "GET"], [])

    def test_a_removed_book_is_marked_so(self):
        self.fake.remove_book(self.book, "A copy.")
        self.assertEqual(self.json("GET", "/api/books/0/discussion")[0], 410)
        self.assertEqual(self.json("GET", "/api/books/0/sync")[1]["bookRemoved"], {"note": "A copy."})

if __name__ == "__main__":
    unittest.main()
