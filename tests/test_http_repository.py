import copy
import json
import os
import socket
import struct
import threading
import time
import unittest
import urllib.parse
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from unittest import mock

from fake_repository import FakeRepository
from fixtures import R1, R2, book_copy
from reviewer.application.repository import Repository, RepositoryError
from reviewer.infrastructure.http_repository import HttpRepository, normalise_address, tls_context
from reviewer.version import VERSION

EMAIL = "olena@example.org"


def edit_of(content: dict, **fields) -> dict:
    changed = copy.deepcopy(content)
    changed["fields"].update(fields)
    return changed


class NormaliseAddressTest(unittest.TestCase):
    def test_a_good_address_is_written_one_way(self):
        for given, wanted in [
            ("https://repo.example.org", "https://repo.example.org"),
            ("HTTPS://Repo.Example.ORG/", "https://repo.example.org"),
            ("  https://repo.example.org:8443  ", "https://repo.example.org:8443"),
            ("http://127.0.0.1:8080", "http://127.0.0.1:8080"),
            ("http://localhost/", "http://localhost"),
            ("HTTP://LocalHost:9", "http://localhost:9"),
            ("http://[::1]:8080", "http://[::1]:8080"),
            ("https://Bücher.example", "https://xn--bcher-kva.example"),
            ("https://[2001:DB8::1]", "https://[2001:db8::1]"),
            ("https://192.0.2.7:65535", "https://192.0.2.7:65535"),
        ]:
            with self.subTest(given):
                self.assertEqual(normalise_address(given), wanted)

    def test_a_bad_address_is_refused_with_a_plain_message(self):
        for given in [
            "", "repo.example.org", "ftp://repo.example.org", "http://example.org", "http://127.0.0.2",
            "https://", "https://repo.example.org/books", "https://repo.example.org//", "https://repo.example.org?x=1",
            "https://repo.example.org/#top", "https://user:secret@repo.example.org", "https://user@repo.example.org",
            "https://repo.example.org:port", "https://repo.example.org:99999", "https://repo example.org",
            "https://repo.example.org:0", "https://repo_example.org", "https://repo.example.org.", "https://repo..example.org",
            "https://repo%2eexample.org", "https://repo\\example.org", "https://-repo.example.org", "https://.example.org",
        ]:
            with self.subTest(given):
                with self.assertRaises(ValueError) as caught:
                    normalise_address(given)
                self.assertTrue(str(caught.exception))
                self.assertNotIn("secret", str(caught.exception))

    def test_a_host_the_system_would_read_as_a_number_is_refused(self):
        for given in ("https://127.1", "https://2130706433", "https://0x7f.1", "https://1.2.3", "https://0x7f000001",
                      "https://example.0x1f", "https://example.123", "https://1.2.3.4.5", "https://127.0.0.01"):
            with self.subTest(given), self.assertRaises(ValueError):
                normalise_address(given)
        for given, wanted in (("https://1.2.3.4", "https://1.2.3.4"), ("https://255.0.0.0:9", "https://255.0.0.0:9"),
                              ("https://[::1]", "https://[::1]"), ("https://a1.example.org", "https://a1.example.org"),
                              ("https://x1.2b", "https://x1.2b")):
            with self.subTest(given):
                self.assertEqual(normalise_address(given), wanted)

    def test_the_adapter_refuses_a_plain_http_address_before_any_request(self):
        with self.assertRaises(ValueError):
            HttpRepository("http://example.org")


class Context:
    """A stand-in for an SSLContext: how many authorities it holds, and the file it was made with."""

    def __init__(self, authorities: int, cafile=None):
        self.authorities, self.cafile = authorities, cafile

    def cert_store_stats(self):
        return {"x509": self.authorities, "crl": 0, "x509_ca": self.authorities}


class TlsContextTest(unittest.TestCase):
    """The packaged app's Python may find no certificate authorities of the system's (a
    python.org build looks for a file of its own that a Mac does not have): then, and only
    then, certifi's bundle is trusted instead, when certifi is there."""

    def made(self, system_authorities: int, system_folder: bool, bundle):
        def create(cafile=None):
            return Context(system_authorities if cafile is None else 140, cafile)
        return tls_context(create, lambda: system_folder, lambda: bundle)

    def test_the_systems_authorities_are_used_when_there_are_some(self):
        made = self.made(150, False, "/certifi/cacert.pem")
        self.assertEqual((made.authorities, made.cafile), (150, None))

    def test_a_folder_of_authorities_counts_as_some(self):
        # OpenSSL reads a folder of certificates only when one is needed, so it counts no
        # authorities beforehand.
        made = self.made(0, True, "/certifi/cacert.pem")
        self.assertEqual((made.authorities, made.cafile), (0, None))

    def test_certifis_bundle_when_the_system_gives_none(self):
        made = self.made(0, False, "/certifi/cacert.pem")
        self.assertEqual((made.authorities, made.cafile), (140, "/certifi/cacert.pem"))

    def test_without_certifi_the_default_stays_and_verification_is_never_switched_off(self):
        made = self.made(0, False, None)
        self.assertEqual((made.authorities, made.cafile), (0, None))

    def test_the_real_one_verifies(self):
        import ssl
        context = tls_context()
        self.assertEqual((context.verify_mode, context.check_hostname), (ssl.CERT_REQUIRED, True))


class Canned(ThreadingHTTPServer):
    """A server that answers every request with one fixed answer, for what the fake cannot
    do: another site, a redirect, a body of the wrong shape."""

    daemon_threads = True

    def __init__(self, status, headers, body):
        class Handler(BaseHTTPRequestHandler):
            def do_GET(self):
                self.send_response(status)
                for key, value in headers.items():
                    self.send_header(key, value)
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

            do_POST = do_GET

            def log_message(self, *args):
                pass

        super().__init__(("127.0.0.1", 0), Handler)
        self.address = f"http://127.0.0.1:{self.server_address[1]}"

    def __enter__(self):
        threading.Thread(target=self.serve_forever, args=(0.02,), daemon=True).start()
        return self

    def __exit__(self, *exc):
        self.shutdown()
        self.server_close()


class Raw:
    """A server that hands each connection to `behave(connection)`, for answers a well-made
    server never gives: cut short, reset, one byte at a time."""

    def __init__(self, behave):
        self.listener = socket.socket()
        self.listener.bind(("127.0.0.1", 0))
        self.listener.listen()
        self.address = f"http://127.0.0.1:{self.listener.getsockname()[1]}"
        self.behave = behave
        self.stopping = False

    def _run(self):
        while True:
            try:
                connection, _ = self.listener.accept()
            except OSError:
                return
            threading.Thread(target=self._one, args=(connection,), daemon=True).start()

    def _one(self, connection):
        with connection:
            try:
                connection.recv(65536)
                self.behave(connection)
            except OSError:
                pass

    def __enter__(self):
        threading.Thread(target=self._run, daemon=True).start()
        return self

    def __exit__(self, *exc):
        self.listener.close()


def reset(connection):
    connection.setsockopt(socket.SOL_SOCKET, socket.SO_LINGER, struct.pack("ii", 1, 0))


class RepositoryCase(unittest.TestCase):
    def setUp(self):
        self.fake = FakeRepository()
        self.address = self.fake.start()
        self.addCleanup(self.fake.stop)
        self.repo = HttpRepository(self.address, timeout=5)

    def sign_in(self, email=EMAIL, name="Olena"):
        self.repo.request_code(email)
        return self.repo.open_session(email, self.fake.code_for(email), name, rules=True)

    def publish(self, token=None, book=None):
        token = token or self.sign_in()["token"]
        return self.repo.publish(token, json.dumps(book or book_copy(), ensure_ascii=False).encode())["id"]

    def refused(self, call, *args, **kwargs) -> RepositoryError:
        with self.assertRaises(RepositoryError) as caught:
            call(*args, **kwargs)
        return caught.exception


class ReadingTest(RepositoryCase):
    def test_info(self):
        self.assertEqual(self.repo.info(), {"protocol": "1.2", "spec": "1.0", "name": self.fake.name})

    def test_requests_say_what_they_are(self):
        self.repo.info()
        self.publish()
        seen = self.fake.requests
        self.assertEqual(seen[0]["headers"]["Accept"], "application/json")
        self.assertEqual(seen[0]["headers"]["User-Agent"], f"Reviewer/{VERSION}")
        self.assertNotIn("Authorization", seen[0]["headers"])
        post = [r for r in seen if r["method"] == "POST" and r["path"] == "/v1/books"][0]
        self.assertEqual(post["headers"]["Content-Type"], "application/json; charset=utf-8")
        self.assertTrue(post["headers"]["Authorization"].startswith("Bearer "))

    def test_search_and_paging(self):
        self.fake.page_size = 2
        for number in range(3):
            book = book_copy()
            book["title"] = f"Книга {number}"
            self.fake.seed(book)
        other = book_copy()
        other["archive"] = {"name": "ДАХмО"}
        other["title"] = "Інша"
        other_id = self.fake.seed(other)
        first = self.repo.search({}, None)
        self.assertEqual(len(first["books"]), 2)
        self.assertIsNotNone(first["next"])
        second = self.repo.search({}, first["next"])
        self.assertEqual(len(second["books"]), 2)
        self.assertIsNone(second["next"])
        ids = [b["id"] for b in first["books"] + second["books"]]
        self.assertEqual(len(set(ids)), 4)
        self.assertEqual([b["id"] for b in self.repo.search({"archive": "ДАХмО"}, None)["books"]], [other_id])
        self.assertEqual([b["id"] for b in self.repo.search({"archiveName": "ДАХмО"}, None)["books"]], [other_id])
        self.assertEqual([b["id"] for b in self.repo.search({"q": "ІНША", "archive": "", "fonds": ""}, None)["books"]], [other_id])
        self.fake.page_size = 50
        same = self.repo.search({"archive": "ДАДнО", "fonds": "Р-6508", "inventory": "14", "file": "164"}, None)
        self.assertEqual((len(same["books"]), same["next"]), (3, None))
        self.assertEqual(self.repo.search({"archive": "ДАДнО", "fonds": "Р-6508"}, None)["books"], [])
        self.assertEqual(self.repo.search({"q": "nothing like it"}, None), {"books": [], "next": None})

    def test_only_non_empty_query_values_are_sent_and_encoded(self):
        self.repo.search({"q": "a b&c", "archive": "ДАДнО", "fonds": "", "inventory": None, "file": "164"}, None)
        path = self.fake.requests[-1]["path"]
        self.assertIn("q=a%20b%26c", path)
        self.assertIn("archive=%D0%94", path)
        self.assertIn("file=164", path)
        self.assertNotIn("fonds", path)
        self.assertNotIn("inventory", path)

    def test_a_bad_cursor(self):
        error = self.refused(self.repo.search, {}, "nonsense")
        self.assertEqual((error.code, error.status), ("invalid_request", 400))

    def test_summary(self):
        book = self.fake.seed(book_copy())
        summary = self.repo.summary(book)
        self.assertEqual((summary["id"], summary["title"], summary["revision"], summary["records"], summary["accepted"],
                          summary["descriptionReview"], summary["uploader"]),
                         (book, "Тестова книга", 1, 2, 0, "waiting", "Seed"))
        self.assertNotIn("status", summary)
        error = self.refused(self.repo.summary, "nothere")
        self.assertEqual((error.code, error.status), ("not_found", 404))

    def test_the_commits_are_asked_a_page_at_a_time_with_the_cursor_and_the_token(self):
        book = self.fake.seed(book_copy())
        first = self.repo.commits(book)
        self.assertEqual(self.fake.requests[-1]["path"], f"/v1/books/{book}/commits?limit=50")
        self.assertNotIn("Authorization", self.fake.requests[-1]["headers"])
        self.assertEqual((first["commits"][0]["by"], first["commits"][0]["email"], first["next"]),
                         ("Seed", "seed@fake.invalid", None))
        self.fake.fail_next(200, {"commits": [], "next": None})
        self.repo.commits(book, before="c1", token="tok")
        self.assertEqual(self.fake.requests[-1]["path"], f"/v1/books/{book}/commits?limit=50&before=c1")
        self.assertEqual(self.fake.requests[-1]["headers"]["Authorization"], "Bearer tok")
        self.assertEqual(self.refused(self.repo.commits, book, "nowhere").code, "invalid_request")
        self.assertEqual(self.refused(self.repo.commits, "nobook").code, "not_found")
        for answer in ({"commits": {}}, {"next": None}, {"commits": [], "next": 5}):
            self.fake.fail_next(200, answer)
            self.assertEqual(self.refused(self.repo.commits, book).code, "not_a_repository", answer)
        self.fake.fail_next(200, {"commits": [{"id": "c"}], "next": None})
        self.assertEqual(self.repo.commits(book), {"commits": [{"id": "c"}], "next": None})  # the use case checks them

    def test_one_commit_is_asked_with_its_cursor_and_the_token(self):
        book = self.fake.seed(book_copy())
        [commit] = self.repo.commits(book)["commits"]
        answer = self.repo.commit(book, commit["id"])
        self.assertEqual(self.fake.requests[-1]["path"], f"/v1/books/{book}/commits/{commit['id']}?limit=50")
        self.assertEqual((answer["commit"], answer["next"], len(answer["entries"])), (commit, None, commit["entries"]))
        self.fake.fail_next(200, {"commit": {}, "entries": [], "next": None})
        self.repo.commit(book, "c/1", cursor="b2xk", token="tok")
        self.assertEqual(self.fake.requests[-1]["path"], f"/v1/books/{book}/commits/c%2F1?limit=50&cursor=b2xk")
        self.assertEqual(self.fake.requests[-1]["headers"]["Authorization"], "Bearer tok")
        self.assertEqual(self.refused(self.repo.commit, book, "nowhere").code, "not_found")
        self.assertEqual(self.refused(self.repo.commit, book, commit["id"], "nowhere").code, "invalid_request")
        for answer in ({"commit": {}, "entries": {}, "next": None}, {"entries": [], "next": None},
                       {"commit": {}, "next": None}, {"commit": {}, "entries": [], "next": 5}):
            self.fake.fail_next(200, answer)
            self.assertEqual(self.refused(self.repo.commit, book, commit["id"]).code, "not_a_repository", answer)
        with self.assertRaises(ValueError):
            self.repo.commit(book, "..")

    def test_the_discussion_is_read_and_written(self):
        book = self.fake.seed(book_copy())
        self.assertEqual(self.repo.discussion(book), {"comments": [], "next": None})
        self.assertEqual(self.repo.discussion_summary(book), {"count": 0, "unread": None})
        self.assertEqual(self.repo.discussion_people(book), {"people": [{"id": self.fake.account_id("seed@fake.invalid"),
                                                                         "name": "Seed"}]})
        token = self.sign_in()["token"]
        seed = self.fake.account_id("seed@fake.invalid")
        first = self.repo.comment(token, book, "Is it 1946?", None, [seed])
        self.assertEqual(json.loads(self.fake.requests[-1]["body"]),
                         {"text": "Is it 1946?", "parent": None, "mentions": [seed]})
        self.assertEqual((first["text"], first["author"]["name"], first["mentions"], first["via"]),
                         ("Is it 1946?", "Olena", [{"id": seed, "name": "Seed"}], "app"))
        answer = self.repo.comment(token, book, "Yes.", first["id"], [])
        self.assertEqual(answer["parent"], first["id"])
        self.assertEqual(self.repo.discussion_summary(book, token), {"count": 2, "unread": 0})
        self.fake.comment_as("seed@fake.invalid", book, "From the uploader")
        self.assertEqual(self.repo.discussion_summary(book, token)["unread"], 1)
        self.repo.mark_read(token, book, self.fake.comments[-1]["id"])
        self.assertEqual(self.fake.requests[-1]["path"], f"/v1/books/{book}/discussion/read")
        self.assertEqual(self.repo.discussion_summary(book, token)["unread"], 0)
        self.repo.remove_comment(token, book, first["id"])
        self.assertEqual(self.fake.requests[-1]["method"], "DELETE")
        self.assertTrue(self.repo.discussion(book)["comments"][0]["removed"])

    def test_the_discussion_pages_and_refusals(self):
        book = self.fake.seed(book_copy())
        token = self.sign_in()["token"]
        self.fake.discussion_page = 1
        for text in ("one", "two"):
            self.repo.comment(token, book, text, None, [])
        first = self.repo.discussion(book)
        self.assertEqual([c["text"] for c in first["comments"]], ["one"])
        second = self.repo.discussion(book, first["next"])
        self.assertIn("after=", self.fake.requests[-1]["path"])
        self.assertEqual(([c["text"] for c in second["comments"]], second["next"]), (["two"], None))
        self.assertEqual(self.refused(self.repo.comment, token, book, " ", None, []).code, "invalid_request")
        self.assertEqual(self.refused(self.repo.comment, "", book, "x", None, []).code, "unauthorized")
        self.assertEqual(self.refused(self.repo.remove_comment, token, book, "nosuch").code, "not_found")
        self.assertEqual(self.refused(self.repo.comment, token, book, "x", ".", []).code, "not_found")
        for answer in ({"comments": {}}, {"next": None}, {"comments": [], "next": 5}):
            self.fake.fail_next(200, answer)
            self.assertEqual(self.refused(self.repo.discussion, book).code, "not_a_repository", answer)
        self.fake.fail_next(200, {"count": "2", "unread": None})
        self.assertEqual(self.refused(self.repo.discussion_summary, book).code, "not_a_repository")
        self.fake.fail_next(201, {"id": "c"})
        self.assertEqual(self.refused(self.repo.comment, token, book, "x", None, []).code, "not_a_repository")

    def test_ids_are_quoted_into_paths(self):
        error = self.refused(self.repo.summary, "../v1/books")
        self.assertEqual(error.code, "not_found")
        self.assertIn("/v1/books/..%2Fv1%2Fbooks", self.fake.requests[-1]["path"])
        book = self.fake.seed(book_copy())
        for call, quoted in ((lambda: self.repo.history(book, "a/b?c"), f"/v1/books/{book}/records/a%2Fb%3Fc/history"),
                             (lambda: self.repo.part_history(book, "a/b?c"), f"/v1/books/{book}/parts/a%2Fb%3Fc/history"),
                             (lambda: self.repo.part_history("x/y", "births"), "/v1/books/x%2Fy/parts/births/history"),
                             (lambda: self.repo.description_history("x/y"), "/v1/books/x%2Fy/description/history"),
                             (lambda: self.repo.book_records("x/y", None, None, None, None), "/v1/books/x%2Fy/records"),
                             (lambda: self.repo.push("t", "x/y", []), "/v1/books/x%2Fy/changes")):
            with self.subTest(quoted):
                self.refused(call)
                self.assertEqual(self.fake.requests[-1]["path"], quoted)

    def test_document_comes_with_its_bytes_and_revision(self):
        book = self.fake.seed(book_copy())
        data, revision = self.repo.document(book)
        self.assertEqual(revision, 1)
        self.assertEqual(data, self.fake.document_bytes(book))
        self.assertEqual(json.loads(data)["id"], book)
        self.assertTrue(data.endswith(b"\n"))
        self.assertIn("Домоткань".encode(), data)

    def test_a_document_without_a_revision_is_not_a_repository_answer(self):
        with Canned(200, {"Content-Type": "application/json"}, b"{}") as site:
            error = self.refused(HttpRepository(site.address, timeout=5).document, "x")
            self.assertEqual(error.code, "not_a_repository")
        with Canned(200, {"Revision": "three"}, b"{}") as site:
            self.assertEqual(self.refused(HttpRepository(site.address, timeout=5).document, "x").code, "not_a_repository")

    def test_changes_from_the_start_and_from_a_revision(self):
        book = self.fake.seed(book_copy())
        everything = self.repo.changes(book, 0, None)
        self.assertEqual(everything["revision"], 1)
        self.assertNotIn("status", everything)
        self.assertEqual(everything["progress"], {"records": 2, "accepted": 0})
        self.assertEqual((everything["description"]["version"], everything["description"]["review"]), (1, "waiting"))
        self.assertEqual(everything["header"]["id"], book)
        self.assertNotIn("parts", everything["header"])
        self.assertEqual(everything["parts"][0]["id"], "births")
        self.assertNotIn("records", everything["parts"][0])
        self.assertEqual([(r["id"], r["position"], r["version"], r["removed"], r["review"]) for r in everything["records"]],
                         [(R1, 1024, 1, False, "waiting"), (R2, 2048, 1, False, "waiting")])
        self.assertEqual(everything["records"][0]["content"]["id"], R1)
        self.assertEqual(everything["records"][0]["last"]["action"], "created")
        self.assertNotIn("suggestions", everything)
        later = self.repo.changes(book, 1, None)
        self.assertEqual((later["records"], "header" in later, "parts" in later), ([], False, False))

    def test_changes_beyond_the_revision_is_refused(self):
        book = self.fake.seed(book_copy())
        self.assertEqual(self.refused(self.repo.changes, book, 9, None).code, "invalid_request")

    def test_the_histories_of_a_record_a_part_s_status_and_the_description(self):
        book = book_copy()
        book["parts"][0]["status"] = "done"
        book = self.fake.seed(book)
        self.assertEqual([(e["action"], e["version"]) for e in self.repo.history(book, R1)["entries"]], [("created", 1)])
        self.assertEqual([e["action"] for e in self.repo.part_history(book, "births")["entries"]], ["created"])
        self.assertNotIn("version", self.repo.part_history(book, "births")["entries"][0])
        self.assertEqual([(e["action"], e["version"]) for e in self.repo.description_history(book)["entries"]],
                         [("created", 1)])
        self.assertEqual(self.fake.requests[-1]["path"], f"/v1/books/{book}/description/history")
        self.assertEqual(self.refused(self.repo.history, book, "nobody").code, "not_found")
        self.assertEqual(self.refused(self.repo.part_history, book, "nopart").code, "not_found")
        self.assertEqual(self.refused(self.repo.description_history, "nobook").code, "not_found")

    def test_the_histories_send_the_token_in_the_header_only(self):
        book = self.fake.seed(book_copy())
        self.fake.requests.clear()
        self.repo.history(book, R1, "tok")
        self.repo.part_history(book, "births", "tok")
        self.repo.description_history(book, "tok")
        self.repo.history(book, R1)
        self.assertEqual([r["headers"].get("Authorization") for r in self.fake.requests], ["Bearer tok"] * 3 + [None])
        self.assertTrue(all("tok" not in r["path"] for r in self.fake.requests))

    def test_a_book_search_sends_the_match_and_the_filters_it_is_given(self):
        self.refused(self.repo.search, {"q": "бугай", "match": 90, "place": "Дом", "yearFrom": 1900, "yearTo": 1946,
                                        "archiveName": "ДАДнО", "archive": "ДАДнО", "reference": "Р-6508", "type": "birth",
                                        "book": "x", "fonds": "Р-6508"}, "abc")
        path = urllib.parse.unquote(self.fake.requests[-1]["path"])
        self.assertEqual(path, "/v1/books?q=бугай&match=90&place=Дом&yearFrom=1900&yearTo=1946&archiveName=ДАДнО&archive=ДАДнО"
                               "&fonds=Р-6508&reference=Р-6508&cursor=abc")

    def test_a_match_of_100_and_what_is_empty_are_left_out(self):
        self.repo.search({"q": "бугай", "match": 100, "place": "", "yearFrom": None, "reference": ""}, None)
        self.assertEqual(self.fake.requests[-1]["path"], "/v1/books?q=%D0%B1%D1%83%D0%B3%D0%B0%D0%B9")
        self.repo.records({"q": "бугай", "match": 100, "type": "", "yearTo": None, "archiveName": ""}, None)
        self.assertEqual(self.fake.requests[-1]["path"], "/v1/records?q=%D0%B1%D1%83%D0%B3%D0%B0%D0%B9")

    def test_a_book_search_finds_by_the_match_and_the_filters(self):
        close = book_copy()
        close["title"], close["place"] = "Бугаєнко", "Кам'янське"
        close_id = self.fake.seed(close)
        self.fake.seed(book_copy())
        self.assertEqual(self.repo.search({"q": "бугай"}, None)["books"], [])
        self.assertEqual([b["id"] for b in self.repo.search({"q": "бугай", "match": 90}, None)["books"]], [close_id])
        self.assertEqual(len(self.repo.search({"place": "камянське"}, None)["books"]), 1)
        self.assertEqual(len(self.repo.search({"yearFrom": 1947}, None)["books"]), 0)
        self.assertEqual(len(self.repo.search({"yearTo": 1946, "reference": "р-6508-14-164"}, None)["books"]), 2)

    def test_a_record_search_sends_the_match_and_the_filters_it_is_given(self):
        self.refused(self.repo.records, {"q": "бугай", "match": 75, "book": "b1", "type": "birth,other", "yearFrom": 1900,
                                         "yearTo": 1946, "place": "Дом", "archiveName": "ДАДнО", "archive": "ДАДнО", "reference": "164",
                                         "fonds": "ignored"}, "abc")
        path = urllib.parse.unquote(self.fake.requests[-1]["path"])
        self.assertEqual(path, "/v1/records?q=бугай&match=75&book=b1&type=birth,other&yearFrom=1900&yearTo=1946&place=Дом"
                               "&archiveName=ДАДнО&reference=164&cursor=abc")  # `archive` is for the duplicate check of books only

    def test_a_record_search_finds_by_the_match_and_the_filters(self):
        book_id = self.fake.seed(book_copy())
        self.assertEqual(self.repo.records({"q": "дунаю"}, None)["hits"], [])
        self.assertEqual([h["book"]["id"] for h in self.repo.records({"q": "дунаю", "match": 90}, None)["hits"]], [book_id])
        found = self.repo.records({"q": "дунай", "type": "birth", "yearFrom": 1946, "yearTo": 1946, "place": "домоткань",
                                   "archiveName": "ДАДнО", "reference": "164"}, None)
        self.assertEqual(len(found["hits"]), 1)  # an archive is found by its name, whatever the reference
        found = self.repo.records({"q": "дунай", "archive": "Інший"}, None)
        self.assertEqual(len(found["hits"]), 1)  # `archive` is not sent
        self.assertEqual(len(self.repo.records({"q": "дунай", "archiveName": "Інший"}, None)["hits"]), 0)
        found = self.repo.records({"q": "дунай", "type": "birth,death", "yearFrom": 1946, "yearTo": 1946, "place": "домоткань",
                                   "reference": "164"}, None)
        self.assertEqual(len(found["hits"]), 1)
        self.assertEqual(len(self.repo.records({"q": "дунай", "type": "death"}, None)["hits"]), 0)
        error = self.refused(self.repo.records, {"q": "дунай", "match": 60}, None)
        self.assertEqual((error.code, error.status), ("invalid_request", 400))
        error = self.refused(self.repo.search, {"yearFrom": 0}, None)
        self.assertEqual((error.code, error.status), ("invalid_request", 400))

    def test_places_and_archives(self):
        self.assertEqual(self.repo.places(""), {"places": []})
        self.assertEqual(self.repo.archives(), {"archives": []})
        other = book_copy()
        other["place"] = "Арциз"
        other["archive"] = {"name": "ДАХмО"}
        self.fake.seed(book_copy())
        self.fake.seed(book_copy())
        self.fake.seed(other)
        self.assertEqual(self.repo.places(""), {"places": [{"place": "Домоткань", "books": 2}, {"place": "Арциз", "books": 1}]})
        self.assertEqual(self.repo.places("АРЦ"), {"places": [{"place": "Арциз", "books": 1}]})
        self.assertEqual(self.repo.archives(), {"archives": [{"name": "ДАДнО", "books": 2}, {"name": "ДАХмО", "books": 1}]})

    def test_places_and_archives_are_asked_with_the_text_only(self):
        self.repo.places("Кам'янське & повіт")
        self.assertEqual(self.fake.requests[-1]["path"], "/v1/places?q=" + urllib.parse.quote("Кам'янське & повіт", safe=""))
        self.assertIn("%26", self.fake.requests[-1]["path"])
        self.repo.places("")
        self.assertEqual(self.fake.requests[-1]["path"], "/v1/places")
        self.repo.archives()
        self.assertEqual((self.fake.requests[-1]["method"], self.fake.requests[-1]["path"]), ("GET", "/v1/archives"))

    def test_an_answer_of_places_or_archives_that_is_not_one_is_not_a_repository(self):
        for body in (b'{"unexpected": true}', b'{"places": {}, "archives": "x"}', b'{"places": null, "archives": null}', b"[]"):
            with self.subTest(body=body), Canned(200, {"Content-Type": "application/json"}, body) as site:
                repo = HttpRepository(site.address, timeout=5)
                self.assertEqual(self.refused(lambda: repo.places("")).code, "not_a_repository")
                self.assertEqual(self.refused(repo.archives).code, "not_a_repository")
        self.fake.answer_html = True
        self.assertEqual(self.refused(self.repo.places, "").code, "not_a_repository")
        self.assertEqual(self.refused(self.repo.archives).code, "not_a_repository")

    def test_places_and_archives_pass_a_repository_s_refusal_through(self):
        self.fake.fail_next(429, {"error": {"code": "too_many_requests", "message": "Slow down."}}, {"Retry-After": "7"})
        error = self.refused(self.repo.places, "")
        self.assertEqual((error.code, error.status, error.extra), ("too_many_requests", 429, {"retryAfter": 7}))
        self.fake.fail_next(429, None, {"Retry-After": "9"})
        error = self.refused(self.repo.archives)
        self.assertEqual((error.code, error.status, error.extra), ("too_many_requests", 429, {"retryAfter": 9}))

    def test_a_book_s_records_by_review_and_part_a_page_at_a_time(self):
        self.fake.page_size = 1
        token = self.sign_in()["token"]
        book = self.publish(token)
        first = self.repo.book_records(book, None, None, None, None)
        self.assertEqual((first["revision"], [r["id"] for r in first["records"]]), (1, [R1]))
        self.assertEqual(first["records"][0]["content"]["id"], R1)
        second = self.repo.book_records(book, None, None, first["next"], None)
        self.assertEqual(([r["id"] for r in second["records"]], second["next"]), ([R2], None))
        self.assertEqual(self.repo.book_records(book, "accepted", "births", None, None)["records"], [])
        path = self.fake.requests[-1]["path"]
        self.assertEqual(path, f"/v1/books/{book}/records?review=accepted&part=births")
        self.assertEqual(self.refused(self.repo.book_records, book, "lost", None, None, None).code, "invalid_request")
        self.assertEqual(self.refused(self.repo.book_records, book, None, "nopart", None, None).code, "invalid_request")
        self.assertEqual(self.refused(self.repo.book_records, "nobook", None, None, None, None).code, "not_found")

    def test_a_rejected_record_s_content_goes_to_its_author_with_the_token(self):
        token = self.sign_in()["token"]
        book = self.publish(token)
        self.fake.reject_items(book, "Not so.", records=[R1])
        [mine] = self.repo.book_records(book, "rejected", None, None, token)["records"]
        self.assertEqual((mine["id"], mine["review"], mine["note"], mine["content"]["id"]), (R1, "rejected", "Not so.", R1))
        [anyones] = self.repo.book_records(book, "rejected", None, None, None)["records"]
        self.assertNotIn("content", anyones)
        self.assertNotIn(token, self.fake.requests[-2]["path"])
        self.assertEqual(self.fake.requests[-2]["headers"]["Authorization"], f"Bearer {token}")
        self.assertNotIn("Authorization", self.fake.requests[-1]["headers"])

    def test_record_search(self):
        for _ in range(21):
            self.fake.seed(book_copy())
        other = book_copy()
        other["parts"][0]["records"][0]["fields"]["child"] = "Петренко Іван"
        other_id = self.fake.seed(other)
        first = self.repo.records({"q": "дунай"}, None)
        self.assertEqual(len(first["hits"]), 20)
        self.assertEqual(first["hits"][0]["record"]["id"], R1)
        self.assertEqual(first["hits"][0]["values"][0]["key"], "child")
        second = self.repo.records({"q": "дунай"}, first["next"])
        self.assertEqual((len(second["hits"]), second["next"]), (1, None))
        found = self.repo.records({"q": "Петренко", "book": other_id}, None)
        self.assertEqual([(h["book"]["id"], h["record"]["id"]) for h in found["hits"]], [(other_id, R1)])
        self.assertEqual(self.repo.records({"q": "Дунай", "book": "nobook"}, None), {"hits": [], "next": None})
        self.assertEqual(self.refused(self.repo.records, {"q": "x"}, None).code, "invalid_request")

    def test_a_search_that_cannot_be_sent_is_refused_before_any_request(self):
        asked = len(self.fake.requests)
        for bad in ("\ud800ван", "а" * 101):
            with self.subTest(bad=bad[:3]):
                error = self.refused(self.repo.records, {"q": bad}, None)
                self.assertEqual((error.code, error.status), ("invalid_request", 400))
        self.assertEqual(len(self.fake.requests), asked)
        self.assertEqual(self.repo.records({"q": "а" * 100}, None)["hits"], [])

    def test_record_search_quotes_the_query_and_sends_only_what_is_given(self):
        self.repo.records({"q": "Дунай&book=x #1", "book": "", "other": "ignored"}, None)
        path = self.fake.requests[-1]["path"]
        self.assertEqual(path, "/v1/records?q=%D0%94%D1%83%D0%BD%D0%B0%D0%B9%26book%3Dx%20%231")
        self.refused(self.repo.records, {"q": "Дунай", "book": "a/b"}, "c&d")
        self.assertEqual(self.fake.requests[-1]["path"].split("?")[1], "q=%D0%94%D1%83%D0%BD%D0%B0%D0%B9&book=a%2Fb&cursor=c%26d")


class MessagesTest(RepositoryCase):
    def test_the_messages_are_read_with_no_session(self):
        first = self.fake.send_message("Maintenance", "On Saturday.", important=True)
        self.assertEqual(self.repo.messages()["messages"], [
            {"id": first, "at": self.repo.messages()["messages"][0]["at"], "by": "Admin", "title": "Maintenance",
             "text": "On Saturday.", "important": True}])
        asked = self.fake.requests[-1]
        self.assertEqual((asked["method"], asked["path"]), ("GET", "/v1/messages"))
        self.assertNotIn("Authorization", asked["headers"])

    def test_an_answer_without_a_list_is_not_a_repository_s(self):
        self.fake.fail_next(200, {"messages": "none"})
        self.assertEqual(self.refused(self.repo.messages).code, "not_a_repository")


class SigningInTest(RepositoryCase):
    def test_rules_are_sent_only_when_given(self):
        self.repo.request_code(EMAIL)
        code = self.fake.code_for(EMAIL)
        error = self.refused(self.repo.open_session, EMAIL, code, "Olena")
        self.assertEqual((error.status, error.code), (422, "rules_required"))
        self.assertNotIn("rules", json.loads(self.fake.requests[-1]["body"]))
        self.repo.open_session(EMAIL, code, "Olena", rules=True)
        self.assertIs(json.loads(self.fake.requests[-1]["body"])["rules"], True)
        self.assertIn(EMAIL, self.fake.rules_confirmed)

    def test_a_first_sign_in_asks_for_a_name(self):
        self.repo.request_code(EMAIL)
        code = self.fake.code_for(EMAIL)
        error = self.refused(self.repo.open_session, EMAIL, code)
        self.assertEqual((error.code, error.status), ("name_required", 422))
        session = self.repo.open_session(EMAIL, code, "Olena", rules=True)
        self.assertEqual(session["account"]["name"], "Olena")
        self.assertEqual(session["account"]["role"], "contributor")
        self.assertRegex(session["expiresAt"], r"^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$")
        self.assertEqual(self.repo.account(session["token"]), session["account"])

    def test_a_wrong_code(self):
        self.repo.request_code(EMAIL)
        error = self.refused(self.repo.open_session, EMAIL, "000000x")
        self.assertEqual((error.code, error.status), ("wrong_code", 401))

    def test_the_admin_is_the_admin(self):
        session = self.sign_in(self.fake.admin_email, "Admin")
        self.assertEqual(session["account"]["role"], "admin")

    def test_a_malformed_address(self):
        self.assertEqual(self.refused(self.repo.request_code, "nobody").code, "invalid_request")

    def test_closing_a_session(self):
        token = self.sign_in()["token"]
        self.repo.close_session(token)
        error = self.refused(self.repo.account, token)
        self.assertEqual((error.code, error.status), ("unauthorized", 401))

    def test_an_expired_token(self):
        token = self.sign_in()["token"]
        self.fake.expire(token)
        self.assertEqual(self.refused(self.repo.account, token).code, "unauthorized")

    def test_changes_ignores_a_token_it_does_not_know(self):
        book = self.fake.seed(book_copy())
        answer = self.repo.changes(book, 0, "unknown-token")
        self.assertNotIn("suggestions", answer)


class RemovedBookTest(RepositoryCase):
    def test_every_request_about_a_removed_book_says_so_with_the_note(self):
        token = self.sign_in()["token"]
        book = self.publish(token)
        self.fake.remove_book(book, "A second upload of the same archive file.")
        for call in (lambda: self.repo.summary(book), lambda: self.repo.document(book),
                     lambda: self.repo.changes(book, 0, token), lambda: self.repo.push(token, book, []),
                     lambda: self.repo.history(book, R1), lambda: self.repo.part_history(book, "births"),
                     lambda: self.repo.description_history(book), lambda: self.repo.book_records(book, None, None, None, None)):
            error = self.refused(call)
            self.assertEqual((error.code, error.status, error.extra), ("book_removed", 410,
                                                                         {"note": "A second upload of the same archive file."}))
            self.assertEqual(error.message, "The book was removed from the repository.")

    def test_a_note_that_is_not_text_is_none(self):
        for note in (5, None, ["x"], {"a": 1}):
            body = json.dumps({"error": {"code": "book_removed", "message": "Removed.", "note": note}}).encode()
            with self.subTest(note), Canned(410, {"Content-Type": "application/json"}, body) as site:
                error = self.refused(HttpRepository(site.address, timeout=5).summary, "b")
                self.assertEqual((error.code, error.status, error.extra), ("book_removed", 410, {"note": None}))
        body = json.dumps({"error": {"code": "book_removed", "message": "Removed."}}).encode()
        with Canned(410, {}, body) as site:
            self.assertEqual(self.refused(HttpRepository(site.address, timeout=5).summary, "b").extra, {"note": None})


class PublishingTest(RepositoryCase):
    def test_publish_issues_an_id_and_keeps_the_bytes(self):
        token = self.sign_in()["token"]
        text = json.dumps(book_copy(), ensure_ascii=False, indent=2).encode() + b"\n"
        answer = self.repo.publish(token, text)
        self.assertEqual(len(answer["id"]), 10)
        self.assertEqual(answer["revision"], 1)
        self.assertEqual(self.fake.requests[-1]["body"], text)
        changes = self.repo.changes(answer["id"], 0, None)
        self.assertEqual([r["position"] for r in changes["records"]], [1024, 2048])
        self.assertEqual(self.repo.summary(answer["id"])["uploader"], "Olena")

    def test_an_invalid_document_says_why(self):
        token = self.sign_in()["token"]
        book = book_copy()
        del book["license"]
        error = self.refused(self.repo.publish, token, json.dumps(book).encode())
        self.assertEqual((error.code, error.status), ("invalid_document", 422))
        self.assertTrue(error.extra["problems"])
        self.assertEqual(self.refused(self.repo.publish, token, b"not json").code, "invalid_request")

    def test_publishing_needs_a_session(self):
        self.assertEqual(self.refused(self.repo.publish, "no-such-token", b"{}").code, "unauthorized")

    def test_the_port_has_no_whole_book_replacement(self):
        self.assertNotIn("replace", vars(Repository))
        for name in ("push", "records", "book_records", "history", "part_history", "description_history"):
            self.assertIn(name, vars(Repository))


class PushingTest(RepositoryCase):
    def setUp(self):
        super().setUp()
        self.uploader = self.sign_in()["token"]
        self.book = self.publish(self.uploader)
        self.token = self.sign_in("bohdan@example.org", "Bohdan")["token"]
        document = json.loads(self.repo.document(self.book)[0])
        self.content = document["parts"][0]["records"][0]
        self.second = document["parts"][0]["records"][1]

    def edit(self, version=1, **fields):
        return {"kind": "edit", "record": R1, "version": version, "content": edit_of(self.content, **fields)}

    def test_the_changes_go_to_the_changes_request_in_one_body(self):
        inputs = [self.edit(child="Нове")]
        self.repo.push(self.uploader, self.book, inputs)
        sent = self.fake.requests[-1]
        self.assertEqual((sent["method"], sent["path"]), ("POST", f"/v1/books/{self.book}/changes"))
        self.assertEqual(json.loads(sent["body"]), {"changes": inputs})
        self.assertEqual(sent["headers"]["Authorization"], f"Bearer {self.uploader}")

    def test_a_message_goes_in_the_body_with_the_changes_and_the_commit_is_answered(self):
        inputs = [self.edit(child="Нове")]
        answer = self.repo.push(self.uploader, self.book, inputs, "Звірено\nзі сканом")
        self.assertEqual(json.loads(self.fake.requests[-1]["body"]), {"changes": inputs, "message": "Звірено\nзі сканом"})
        [pushed, _] = self.repo.commits(self.book)["commits"]
        self.assertEqual((answer["commit"], pushed["message"]), (pushed["id"], "Звірено\nзі сканом"))
        self.repo.push(self.uploader, self.book, [self.edit(version=2, child="Ще")], None)
        self.assertEqual(json.loads(self.fake.requests[-1]["body"]).keys(), {"changes"})

    def test_the_author_s_own_waiting_items_are_applied_and_adds_always(self):
        added = {"id": "newrecord001", "type": "birth", "year": 1946, "scans": [], "fields": {"child": "Петро"}}
        answer = self.repo.push(self.uploader, self.book, [
            self.edit(child="Нове ім'я"),
            {"kind": "add", "part": "births", "after": R1, "content": added},
            {"kind": "remove", "record": R2, "version": 1},
        ])
        self.assertIsInstance(answer.pop("commit"), str)
        self.assertEqual(answer, {"revision": 2, "results": [{"applied": {"version": 2}}, {"applied": {"version": 1}},
                                                             {"applied": {"version": 2}}]})
        other = {"id": "newrecord002", "type": "birth", "year": 1946, "scans": [], "fields": {"child": "Марія"}}
        answer = self.repo.push(self.token, self.book, [{"kind": "add", "part": "births", "after": None, "content": other}])
        self.assertIsInstance(answer.pop("commit"), str)
        self.assertEqual(answer, {"revision": 3, "results": [{"applied": {"version": 1}}]})

    def test_another_s_change_is_a_suggestion_and_each_input_is_answered_in_its_place(self):
        inputs = [
            self.edit(child="Нове ім'я"),
            {"kind": "remove", "record": R2, "version": 7},
            {"kind": "remove", "record": "nobody1", "version": 1},
            {"kind": "frobnicate"},
            {"kind": "remove", "record": R1, "version": 1},
        ]
        answer = self.repo.push(self.token, self.book, inputs)
        results = answer["results"]
        self.assertEqual((answer["revision"], len(results)), (1, 5))
        self.assertEqual(len(results[0]["suggestion"]), 10)
        self.assertEqual([r["error"]["code"] for r in results[1:]], ["behind", "invalid_request", "invalid_request",
                                                                     "invalid_request"])
        move = {"kind": "edit", "record": R2, "version": 1, "content": edit_of(self.second, child="Інше"), "part": "births",
                "after": None}
        [moved] = self.repo.push(self.token, self.book, [move])["results"]
        self.assertEqual(moved["error"]["code"], "cannot_move")

    def test_an_invalid_record_says_why(self):
        bad = {"kind": "edit", "record": R1, "version": 1, "content": {"id": R1, "scans": [], "fields": {"child": ""}}}
        [result] = self.repo.push(self.uploader, self.book, [bad])["results"]
        self.assertEqual(result["error"]["code"], "invalid_document")
        self.assertTrue(result["error"]["problems"])

    def test_a_status_and_the_description(self):
        [status] = self.repo.push(self.token, self.book, [{"kind": "status", "part": "births", "revision": 1,
                                                           "status": "done"}])["results"]
        self.assertIn("suggestion", status)
        document = json.loads(self.repo.document(self.book)[0])
        header = {k: v for k, v in document.items() if k not in ("spec", "id", "createdAt", "updatedAt", "parts")}
        header["title"] = "Інша назва"
        parts = [{k: v for k, v in part.items() if k not in ("records", "status")} for part in document["parts"]]
        [description] = self.repo.push(self.uploader, self.book, [{"kind": "description", "version": 1, "header": header,
                                                                   "parts": parts}])["results"]
        self.assertEqual(description, {"applied": {"version": 2}})
        self.assertEqual(self.repo.changes(self.book, 0, None)["header"]["title"], "Інша назва")

    def test_the_caller_s_suggestions_come_back_with_a_token_only(self):
        suggestion = self.repo.push(self.token, self.book, [self.edit(child="Нове")])["results"][0]["suggestion"]
        mine = self.repo.changes(self.book, 1, self.token)["suggestions"]
        self.assertEqual(mine, [{"id": suggestion, "kind": "edit", "record": R1, "status": "waiting"}])
        self.assertEqual(self.repo.changes(self.book, 1, self.uploader)["suggestions"], [])
        self.assertNotIn("suggestions", self.repo.changes(self.book, 1, None))

    def test_pushing_needs_a_session_and_a_book(self):
        self.assertEqual(self.refused(self.repo.push, "unknown", self.book, []).code, "unauthorized")
        self.assertEqual(self.refused(self.repo.push, self.token, "nobook", []).code, "not_found")
        self.assertEqual(self.repo.push(self.token, self.book, []), {"revision": 1, "results": []})

    def test_too_many_pushes_say_when_to_try_again(self):
        self.fake.throttle(120)
        error = self.refused(self.repo.push, self.uploader, self.book, [self.edit(child="Нове")])
        self.assertEqual((error.code, error.status, error.extra), ("too_many_requests", 429, {"retryAfter": 120}))
        self.assertTrue(error.message)
        self.assertEqual(self.repo.push(self.uploader, self.book, [self.edit(child="Нове")])["revision"], 2)

    def test_a_retry_after_that_is_not_a_whole_number_is_a_minute(self):
        body = json.dumps({"error": {"code": "too_many_requests", "message": "Slow down."}}).encode()
        for header, wanted in (({"Retry-After": "30"}, 30), ({"Retry-After": "0"}, 1), ({}, 60), ({"Retry-After": "86400"}, 86400),
                               ({"Retry-After": "7200"}, 7200), ({"Retry-After": "900000"}, 86400),
                               ({"Retry-After": "Wed, 21 Oct 2026 07:28:00 GMT"}, 60), ({"Retry-After": "-5"}, 60),
                               ({"Retry-After": "1.5"}, 60), ({"Retry-After": "9" * 5000}, 60), ({"Retry-After": "+5"}, 60),
                               ({"Retry-After": "0x10"}, 60)):
            with self.subTest(header), Canned(429, header, body) as site:
                error = self.refused(HttpRepository(site.address, timeout=5).push, "t", "b", [])
                self.assertEqual((error.code, error.status, error.message, error.extra),
                                 ("too_many_requests", 429, "Slow down.", {"retryAfter": wanted}))

    def test_closed_for_a_while_says_when_to_try_again(self):
        body = json.dumps({"error": {"code": "unavailable", "message": "Closed for a while."}}).encode()
        for header, wanted in (({"Retry-After": "600"}, 600), ({}, 60), ({"Retry-After": "soon"}, 60)):
            with self.subTest(header), Canned(503, header, body) as site:
                error = self.refused(HttpRepository(site.address, timeout=5).push, "t", "b", [])
                self.assertEqual((error.code, error.status, error.message, error.extra, error.sent),
                                 ("unavailable", 503, "Closed for a while.", {"retryAfter": wanted}, True))

    def test_a_429_from_something_in_front_of_the_repository_is_still_too_many_requests(self):
        with Canned(429, {"Content-Type": "text/html", "Retry-After": "5"}, b"<html>Slow</html>") as site:
            error = self.refused(HttpRepository(site.address, timeout=5).records, {"q": "Дунай"}, None)
            self.assertEqual((error.code, error.status, error.extra), ("too_many_requests", 429, {"retryAfter": 5}))
            self.assertTrue(error.message)

    def test_a_push_answer_of_the_wrong_shape_is_a_bad_answer(self):
        inputs = [{"kind": "remove", "record": R1, "version": 1}]
        for body in ({"results": [{}]}, {"revision": "2", "results": [{}]}, {"revision": True, "results": [{}]},
                     {"revision": 2.0, "results": [{}]}, {"revision": 2}, {"revision": 2, "results": {"0": {}}},
                     {"revision": 2, "results": []}, {"revision": 2, "results": [{}, {}]}):
            with self.subTest(body), Canned(200, {"Content-Type": "application/json"}, json.dumps(body).encode()) as site:
                error = self.refused(HttpRepository(site.address, timeout=5).push, "t", "b", inputs)
                self.assertEqual((error.code, error.status), ("bad_answer", 200))
        with Canned(200, {"Content-Type": "text/html"}, b"<html></html>") as site:
            self.assertEqual(self.refused(HttpRepository(site.address, timeout=5).push, "t", "b", inputs).code,
                             "not_a_repository")

    def test_results_the_app_does_not_know_are_carried_as_they_come(self):
        body = {"revision": 4, "results": [{"strange": {"x": 1}}], "more": "kept"}
        with Canned(200, {"Content-Type": "application/json"}, json.dumps(body).encode()) as site:
            answer = HttpRepository(site.address, timeout=5).push("t", "b", [{"kind": "remove", "record": R1, "version": 1}])
            self.assertEqual(answer, body)

    def test_withdraw(self):
        suggestion = self.repo.push(self.token, self.book, [self.edit(child="Нове")])["results"][0]["suggestion"]
        self.assertEqual(self.refused(self.repo.withdraw, self.uploader, suggestion).code, "forbidden")
        self.assertIsNone(self.repo.withdraw(self.token, suggestion))
        self.assertEqual(self.refused(self.repo.withdraw, self.token, suggestion).code, "not_waiting")
        self.assertEqual(self.refused(self.repo.withdraw, self.token, "nothere").code, "not_found")
        statuses = [s["status"] for s in self.repo.changes(self.book, 1, self.token)["suggestions"]]
        self.assertEqual(statuses, ["withdrawn"])

    def test_the_moderator_helpers_move_the_book_and_the_pull_sees_it(self):
        suggestion = self.repo.push(self.token, self.book, [self.edit(child="Нове")])["results"][0]["suggestion"]
        self.fake.approve(suggestion, "Checked.")
        changes = self.repo.changes(self.book, 1, self.token)
        self.assertEqual(changes["revision"], 2)
        self.assertEqual([(r["id"], r["version"], r["review"], r["content"]["fields"]["child"]) for r in changes["records"]],
                         [(R1, 2, "accepted", "Нове")])
        self.assertEqual(changes["suggestions"], [{"id": suggestion, "kind": "edit", "record": R1, "status": "approved",
                                                   "note": "Checked."}])
        self.assertIn({"name": "Bohdan", "email": "bohdan@example.org", "role": "editor"}, changes["header"]["authors"])
        actions = [e["action"] for e in self.repo.history(self.book, R1)["entries"]]
        self.assertEqual(actions, ["created", "suggested", "approved"])
        stale = self.repo.push(self.token, self.book, [self.edit(child="Ще", version=1)])["results"][0]
        self.assertEqual(stale["error"]["code"], "behind")


class FailingTest(RepositoryCase):
    def test_a_connection_closed_without_an_answer_is_unreachable_and_may_have_arrived(self):
        self.fake.refuse_connections = True
        error = self.refused(self.repo.info)
        self.assertEqual((error.code, error.status, error.sent), ("unreachable", None, True))

    def test_nothing_listening_is_unreachable_and_nothing_was_sent(self):
        with socket.socket() as probe:
            probe.bind(("127.0.0.1", 0))
            port = probe.getsockname()[1]
        error = self.refused(HttpRepository(f"http://127.0.0.1:{port}", timeout=5).push, "t", "b", [])
        self.assertEqual((error.code, error.sent), ("unreachable", False))

    def test_a_name_that_does_not_exist_is_unreachable_and_nothing_was_sent(self):
        error = self.refused(HttpRepository("https://no-such-host.invalid", timeout=5).info)
        self.assertEqual((error.code, error.sent), ("unreachable", False))

    def test_a_slow_answer_times_out_within_the_timeout(self):
        self.fake.delay = 2
        repo = HttpRepository(self.address, timeout=0.3)
        started = time.monotonic()
        error = self.refused(repo.info)
        self.assertLess(time.monotonic() - started, 1.5)
        self.assertEqual(error.code, "unreachable")

    def test_an_answer_that_is_a_web_page_is_not_a_repository(self):
        self.fake.answer_html = True
        for call in (self.repo.info, lambda: self.repo.search({}, None), lambda: self.repo.document("x"),
                     lambda: self.repo.request_code(EMAIL), lambda: self.repo.close_session("t")):
            error = self.refused(call)
            self.assertEqual((error.code, error.status), ("not_a_repository", 200))

    def test_other_sites_answers(self):
        cases = [
            (404, {"Content-Type": "text/html"}, b"<html>Not here</html>"),
            (500, {"Content-Type": "text/html"}, b"<html>Oops</html>"),
            (403, {"Content-Type": "application/json"}, b'{"message": "no"}'),
            (200, {"Content-Type": "application/json"}, b"[1, 2]"),
            (200, {"Content-Type": "application/json"}, b'{"name": 5}'),
            (200, {"Content-Type": "application/json"}, b"\xff\xfe"),
            (200, {"Content-Type": "application/json"}, b""),
        ]
        for status, headers, body in cases:
            with self.subTest(status=status, body=body), Canned(status, headers, body) as site:
                error = self.refused(HttpRepository(site.address, timeout=5).info)
                self.assertEqual((error.code, error.status), ("not_a_repository", status))

    def test_a_wrong_shape_for_each_request(self):
        with Canned(200, {"Content-Type": "application/json", "Revision": "1"}, b'{"unexpected": true}') as site:
            repo = HttpRepository(site.address, timeout=5)
            for call in (repo.info, lambda: repo.search({}, None), lambda: repo.summary("b"), lambda: repo.changes("b", 0, None),
                         lambda: repo.places(""), repo.archives,
                         lambda: repo.history("b", "r"), lambda: repo.open_session("e", "c"), lambda: repo.account("t"),
                         lambda: repo.publish("t", b"{}"), lambda: repo.records({"q": "x"}, None),
                         lambda: repo.book_records("b", None, None, None, None), lambda: repo.part_history("b", "p"),
                         lambda: repo.description_history("b")):
                self.assertEqual(self.refused(call).code, "not_a_repository")

    def test_a_redirect_is_not_followed(self):
        with Canned(302, {"Location": self.address + "/v1"}, b"") as site:
            before = len(self.fake.requests)
            repo = HttpRepository(site.address, timeout=5)
            error = self.refused(repo.account, "secret-token-123")
            self.assertEqual((error.code, error.status), ("not_a_repository", 302))
            self.assertEqual(len(self.fake.requests), before)

    def test_an_answer_over_25_megabytes_is_too_large(self):
        self.fake.oversize = True
        error = self.refused(self.repo.info)
        self.assertEqual(error.code, "too_large")
        self.assertEqual(self.refused(self.repo.document, "x").code, "too_large")

    def test_a_large_answer_under_the_limit_is_read(self):
        book = book_copy()
        book["description"] = "x" * 3_000_000
        self.assertEqual(len(self.repo.search({}, None)["books"]), 0)
        book_id = self.fake.seed(book)
        self.assertGreater(len(self.repo.document(book_id)[0]), 3_000_000)

    def test_the_token_is_never_in_an_error_or_a_repr(self):
        token = self.sign_in()["token"]
        self.assertNotIn(token, repr(self.repo))
        self.fake.expire(token)
        self.fake.delay = 0
        errors = [self.refused(self.repo.account, token), self.refused(self.repo.publish, token, b"{}")]
        self.fake.refuse_connections = True
        errors.append(self.refused(self.repo.account, token))
        self.fake.refuse_connections = False
        self.fake.answer_html = True
        errors.append(self.refused(self.repo.push, token, "b", []))
        with Canned(302, {"Location": "/elsewhere"}, b"") as site:
            errors.append(self.refused(HttpRepository(site.address, timeout=5).account, token))
        for bad in ("tok\r\nX-Evil: 1", "tok en", "тоукен"):
            errors.append(self.refused(self.repo.account, bad))
        for error in errors:
            for text in (str(error), repr(error), error.message, repr(error.extra), repr(error.args)):
                self.assertNotIn(token, text)
        for bad in ("tok\r\nX-Evil: 1", "тоукен"):
            for error in errors:
                self.assertNotIn(bad, str(error) + repr(error))
        self.assertEqual(errors[-1].code, "unauthorized")

    def test_a_body_nested_too_deep_for_the_parser_is_not_a_repository_answer(self):
        for status in (200, 500):
            with self.subTest(status), Canned(status, {}, b"[" * 100_000) as site:
                error = self.refused(HttpRepository(site.address, timeout=5).info)
                self.assertEqual((error.code, error.status), ("not_a_repository", status))

    def test_an_error_body_cut_short_or_reset_is_unreachable(self):
        def cut(connection):
            connection.sendall(b"HTTP/1.1 500 Oops\r\nContent-Length: 100\r\n\r\nabc")

        def reset_inside(connection):
            connection.sendall(b"HTTP/1.1 500 Oops\r\nContent-Length: 100\r\n\r\nabc")
            time.sleep(0.1)
            reset(connection)

        def chunked(connection):
            connection.sendall(b"HTTP/1.1 502 Oops\r\nTransfer-Encoding: chunked\r\n\r\n10\r\nabc")

        def stalled(connection):
            connection.sendall(b"HTTP/1.1 500 Oops\r\nContent-Length: 100\r\n\r\nabc")
            time.sleep(2)

        for behave in (cut, reset_inside, chunked, stalled):
            with self.subTest(behave.__name__), Raw(behave) as site:
                error = self.refused(HttpRepository(site.address, timeout=0.5).info)
                self.assertEqual(error.code, "unreachable")

    def test_a_revision_must_be_a_few_digits(self):
        for value in ("9" * 5000, "9" * 19, "", "-1", "1.5"):
            with self.subTest(value[:20]), Canned(200, {"Revision": value}, b"{}") as site:
                self.assertEqual(self.refused(HttpRepository(site.address, timeout=5).document, "x").code, "not_a_repository")
        with Canned(200, {"Revision": "9" * 18}, b"{}") as site:
            self.assertEqual(HttpRepository(site.address, timeout=5).document("x"), (b"{}", int("9" * 18)))

    def test_a_slow_drip_is_cut_off_at_the_deadline_of_the_call(self):
        def drip(connection):
            connection.sendall(b"HTTP/1.1 200 OK\r\nContent-Length: 1000\r\n\r\n")
            for _ in range(100):
                connection.sendall(b" ")
                time.sleep(0.1)

        with Raw(drip) as site:
            started = time.monotonic()
            error = self.refused(HttpRepository(site.address, timeout=0.6).info)
            self.assertLess(time.monotonic() - started, 3)
            self.assertEqual((error.code, error.message), ("unreachable", "The repository did not answer in time."))

    def test_a_proxy_in_the_environment_is_not_used_for_this_computer(self):
        with mock.patch.dict(os.environ, {"http_proxy": "http://127.0.0.1:1", "HTTP_PROXY": "http://127.0.0.1:1",
                                          "https_proxy": "http://127.0.0.1:1", "HTTPS_PROXY": "http://127.0.0.1:1"}):
            self.assertEqual(HttpRepository(self.address, timeout=5).info()["protocol"], "1.2")
            self.assertEqual(HttpRepository(self.address.replace("127.0.0.1", "localhost"), timeout=5).info()["protocol"], "1.2")

    def test_no_proxy_for_any_spelling_of_this_computer(self):
        for address, local in (("http://[::1]", True), ("https://[::1]", True), ("http://[::1]:8080", True),
                               ("http://localhost:8080", True), ("http://127.0.0.1:8080", True),
                               ("https://repo.example.org", False), ("https://repo.example.org:8443", False)):
            with self.subTest(address), mock.patch.dict(os.environ, {"http_proxy": "http://127.0.0.1:1",
                                                                      "https_proxy": "http://127.0.0.1:1"}):
                handlers = HttpRepository(address)._opener.handlers
                # No proxy handler at all (an empty one is not added): no proxy is used.
                self.assertEqual(any(isinstance(h, urllib.request.ProxyHandler) for h in handlers), not local)

    def test_only_the_protocols_success_status_is_accepted(self):
        for call, status in ((lambda r: r.info(), 201), (lambda r: r.info(), 202), (lambda r: r.publish("t", b"{}"), 200),
                             (lambda r: r.request_code("a@b.co"), 200), (lambda r: r.request_code("a@b.co"), 202)):
            with self.subTest(status), Canned(status, {}, b"{}") as site:
                error = self.refused(call, HttpRepository(site.address, timeout=5))
                self.assertEqual((error.code, error.status), ("not_a_repository", status))

    def test_an_id_that_is_a_dot_segment_is_refused_before_any_request(self):
        before = len(self.fake.requests)
        for bad in ("", ".", ".."):
            for call in (lambda: self.repo.summary(bad), lambda: self.repo.document(bad), lambda: self.repo.history("b", bad),
                         lambda: self.repo.withdraw("t", bad), lambda: self.repo.part_history("b", bad),
                         lambda: self.repo.description_history(bad), lambda: self.repo.push("t", bad, []),
                         lambda: self.repo.book_records(bad, None, None, None, None)):
                with self.assertRaises(ValueError):
                    call()
        self.assertEqual(len(self.fake.requests), before)

    def test_the_helpers_for_later_tasks(self):
        self.repo.request_code(EMAIL)
        code = self.fake.code_for(EMAIL)
        self.fake.age_codes(601)
        self.assertEqual(self.refused(self.repo.open_session, EMAIL, code, "Olena").code, "wrong_code")
        self.fake.fail_next(503, {"error": {"code": "internal", "message": "Down."}})
        error = self.refused(self.repo.info)
        self.assertEqual((error.code, error.status, error.message), ("internal", 503, "Down."))
        self.fake.fail_next(500)
        self.assertEqual(self.refused(self.repo.info).code, "internal")
        self.assertEqual(self.repo.info()["protocol"], "1.2")

    def test_the_token_is_not_in_a_url(self):
        token = self.sign_in()["token"]
        self.repo.account(token)
        self.repo.changes(self.publish(token), 0, token)
        for request in self.fake.requests:
            self.assertNotIn(token, request["path"])


if __name__ == "__main__":
    unittest.main()
