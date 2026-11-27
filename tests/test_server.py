import contextlib
import io
import json
import shutil
import socket
import tempfile
import threading
import time
import unittest
import urllib.error
import urllib.request
from pathlib import Path

from fixtures import B2, JPEG, PNG, R1, R2, dump, make_session, make_settings, make_tree
from reviewer.domain.spec import SPEC_MAJOR
from reviewer.interfaces.http.server import make_server
from reviewer.version import SPEC, VERSION


class ServerCase(unittest.TestCase):
    """A running server with its own settings file; `self.tmp` is an empty folder."""

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.tmp = Path(tmp.name).resolve()
        self.settings_path = self.tmp / "config" / "settings.json"
        self.session = make_session(self.settings_path)
        self.server = make_server(self.session, 0)
        self.base = f"http://127.0.0.1:{self.server.server_address[1]}"
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)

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
            with urllib.request.urlopen(request) as response:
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
            urllib.request.urlopen(request)
        self.assertEqual(caught.exception.code, 403)

    def test_write_from_another_origin_is_refused(self):
        body = json.dumps({"version": self.version(), "record": R1, "key": "no", "value": "9"}).encode()
        for origin, expected in (("http://evil.example", 403), (self.base, 200)):
            request = urllib.request.Request(self.base + "/api/books/0", data=body, method="PUT",
                                             headers={"Origin": origin})
            try:
                with urllib.request.urlopen(request) as response:
                    status = response.status
            except urllib.error.HTTPError as error:
                status = error.code
            self.assertEqual(status, expected, origin)

    def test_books_list(self):
        status, ctype, body = self.call("GET", "/api/books")
        self.assertEqual(status, 200)
        self.assertIn("application/json", ctype)
        self.assertEqual(json.loads(body),
                         [{"id": "0", "name": "Книга 1946", "title": "Тестова книга", "issues": 3,
                           "records": 2, "done": 0, "status": "draft", "error": False,
                           "parts": [{"id": "births", "title": "Народження", "status": "draft",
                                      "records": 2, "done": 0}]},
                          {"id": "1", "name": "інше/b2", "title": "Друга книга", "issues": 0,
                           "records": 1, "done": 0, "status": "draft", "error": False,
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

    def test_page(self):
        status, ctype, body = self.call("GET", "/")  # the real page, web/index.html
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


class SessionTest(ServerCase):
    def test_state_with_no_folder(self):
        status, state = self.json("GET", "/api/state")
        self.assertEqual(status, 200)
        self.assertEqual(state, {"folder": None, "name": None, "position": None, "theme": "system", "language": "", "split": 0.5,
                                 "version": VERSION, "spec": SPEC, "desktop": False, "recent": []})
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
                         (400, {"error": "No t.json in this folder or in any folder beneath it."}))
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
                with socket.create_connection(("127.0.0.1", port)) as sock:
                    sock.sendall(b"GET /scans/0/big HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n")
                    sock.recv(1)
            time.sleep(0.3)
            self.assertEqual(self.call("GET", "/api/state")[0], 200)
        self.assertEqual(errors.getvalue(), "")


class StaticTest(ServerCase):
    """The page's files, from a web folder of the test's own: the tests do not depend on
    what the real one holds, nor on its style sheet having been built."""

    FILES = {
        "index.html": b'<html data-theme="{{theme}}"></html>',
        "assets/js/main.js": b"// main",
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
                ("/assets/js/domain/markers.js", "text/javascript; charset=utf-8", "no-store"),
                ("/assets/css/main.css", "text/css; charset=utf-8", "no-store"),
                ("/assets/img/logo.svg", "image/svg+xml", "no-store"),
                ("/assets/img/icon.png", "image/png", "no-store"),
                ("/assets/fonts/gilroy-regular.ttf", "font/ttf", "max-age=86400"),
                ("/assets/fonts/cy-grotesk.otf", "font/otf", "max-age=86400"),
                ("/assets/fonts/x.woff2", "font/woff2", "max-age=86400")):
            request = urllib.request.Request(self.base + path)
            with urllib.request.urlopen(request) as response:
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
                urllib.request.urlopen(request)
            self.assertEqual(caught.exception.code, 403)


if __name__ == "__main__":
    unittest.main()
