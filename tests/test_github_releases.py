"""GitHub's releases (infrastructure/github_releases.py) against a fake of GitHub on 127.0.0.1:
what is sent, and what becomes of every kind of answer. Nothing reaches GitHub."""
import hashlib
import json
import socket
import tempfile
import threading
import time
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from reviewer.application.updating import Cancelled
from reviewer.infrastructure.github_releases import CHUNK, MAX_ANSWER, GitHubReleases, HttpDownloader
from reviewer.version import VERSION
from test_updates import LATEST

FILE = bytes(range(256)) * 1000  # four pieces and a bit
SENT_HEADERS = {"host", "accept", "user-agent", "connection", "accept-encoding"}  # the last two are urllib's own


class FakeGitHub:
    """Answers each path as `routes` says: (status, headers, body), or a callable that writes the answer."""

    def __init__(self):
        self.routes = {}
        self.requests = []
        fake = self

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *args):
                pass

            def do_GET(self):
                fake.requests.append((self.path, dict(self.headers)))
                route = fake.routes.get(self.path, (404, {}, b'{"message": "Not Found"}'))
                if callable(route):
                    return route(self)
                status, headers, body = route
                self.send_response(status)
                for name, value in headers.items():
                    self.send_header(name, value)
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                try:
                    self.wfile.write(body)
                except (BrokenPipeError, ConnectionResetError):
                    pass  # the app stopped reading, as it does a file longer than it should be

        self.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.server.daemon_threads = True
        self.base = f"http://127.0.0.1:{self.server.server_address[1]}"
        threading.Thread(target=self.server.serve_forever, daemon=True).start()

    def stop(self):
        self.server.shutdown()
        self.server.server_close()


class GitHubCase(unittest.TestCase):
    def setUp(self):
        self.github = FakeGitHub()
        self.addCleanup(self.github.stop)

    def releases(self, answer, path="/repos/hedgehog-solutions-org/reviewer/releases/latest"):
        self.github.routes[path] = answer
        return GitHubReleases(self.github.base + path, timeout=2)


class LatestReleaseTest(GitHubCase):
    def test_the_latest_release_is_read_as_github_answers_it(self):
        releases = self.releases((200, {"Content-Type": "application/json"}, json.dumps(LATEST).encode()))
        self.assertEqual(releases.latest(), LATEST)

    def test_only_the_app_and_its_version_are_said_and_nothing_of_the_person(self):
        self.releases((200, {}, b"{}")).latest()
        (_, headers), = self.github.requests
        self.assertEqual(headers["Accept"], "application/vnd.github+json")
        self.assertEqual(headers["User-Agent"], f"Reviewer/{VERSION}")
        self.assertLessEqual({name.lower() for name in headers}, SENT_HEADERS)

    def test_a_refusal_or_an_error_is_no_answer(self):
        for status in (403, 404, 429, 500, 204):
            body = b'{"message": "API rate limit exceeded"}' if status != 204 else b""
            self.assertIsNone(self.releases((status, {"X-RateLimit-Remaining": "0"}, body)).latest(), status)

    def test_what_is_not_json_is_no_answer(self):
        for body in (b"<html>a captive portal</html>", b"\xff\xfe not text", b""):
            self.assertIsNone(self.releases((200, {}, body)).latest(), body)

    def test_an_answer_too_large_to_be_a_release_is_no_answer(self):
        body = json.dumps({"body": "x" * MAX_ANSWER}).encode()
        self.assertIsNone(self.releases((200, {}, body)).latest())

    def test_a_redirect_is_followed_to_https_only(self):
        releases = self.releases((302, {"Location": self.github.base + "/elsewhere"}, b""))
        self.github.routes["/elsewhere"] = (200, {}, json.dumps(LATEST).encode())
        self.assertIsNone(releases.latest())
        self.assertEqual([path for path, _ in self.github.requests], ["/repos/hedgehog-solutions-org/reviewer/releases/latest"])

    def test_no_network_is_no_answer(self):
        with socket.socket() as unused:
            unused.bind(("127.0.0.1", 0))
            port = unused.getsockname()[1]
        self.assertIsNone(GitHubReleases(f"http://127.0.0.1:{port}/latest", timeout=2).latest())

    def test_github_that_does_not_answer_in_time_is_no_answer(self):
        def silent(handler):
            time.sleep(4)

        releases = self.releases(silent)
        releases._timeout = 0.3
        started = time.monotonic()
        self.assertIsNone(releases.latest())
        self.assertLess(time.monotonic() - started, 3)


class DownloadTest(GitHubCase):
    def setUp(self):
        super().setUp()
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.target = Path(tmp.name) / "download" / "Reviewer-1.2.0-linux-x64.tar.gz"
        self.progress = []

    def download(self, body, size=len(FILE), cancelled=lambda: False):
        self.github.routes["/file"] = body if callable(body) else (200, {"Content-Type": "application/octet-stream"}, body)
        return HttpDownloader(timeout=2).download(self.github.base + "/file", size, self.target, self.progress.append, cancelled)

    def test_the_file_is_written_with_its_size_and_digest_and_its_progress_said(self):
        self.assertEqual(self.download(FILE), (len(FILE), hashlib.sha256(FILE).hexdigest()))
        self.assertEqual(self.target.read_bytes(), FILE)
        self.assertEqual(self.progress[-1], len(FILE))
        self.assertEqual(self.progress, sorted(self.progress))
        self.assertGreater(len(self.progress), 1)
        (_, headers), = self.github.requests
        self.assertEqual(headers["User-Agent"], f"Reviewer/{VERSION}")
        self.assertLessEqual({name.lower() for name in headers}, SENT_HEADERS)

    def test_a_cancelled_download_stops(self):
        with self.assertRaises(Cancelled):
            self.download(FILE, cancelled=lambda: len(self.progress) >= 1)
        self.assertEqual(self.progress, [CHUNK])

    def test_a_file_longer_than_the_release_says_is_not_read_to_its_end(self):
        received, _ = self.download(FILE * 10)
        self.assertGreater(received, len(FILE))
        self.assertLessEqual(received, len(FILE) + CHUNK)
        self.assertEqual(self.progress[-1], len(FILE))

    def test_a_shorter_file_is_said_as_it_is(self):
        self.assertEqual(self.download(FILE[:1000])[0], 1000)

    def test_a_refusal_is_an_os_error(self):
        self.github.routes["/file"] = (404, {}, b"Not Found")
        with self.assertRaises(OSError):
            HttpDownloader(timeout=2).download(self.github.base + "/gone", 10, self.target, self.progress.append, lambda: False)

    def test_a_download_that_breaks_off_is_an_os_error(self):
        def broken(handler):
            handler.send_response(200)
            handler.send_header("Content-Length", str(len(FILE)))
            handler.end_headers()
            handler.wfile.write(FILE[:CHUNK * 2])
            handler.wfile.flush()
            handler.connection.shutdown(socket.SHUT_RDWR)

        with self.assertRaises(OSError):
            self.download(broken)


if __name__ == "__main__":
    unittest.main()
