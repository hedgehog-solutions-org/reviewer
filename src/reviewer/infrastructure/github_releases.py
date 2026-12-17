"""The app's releases on GitHub: the latest one, asked of GitHub's API, and its files, downloaded.

Nothing about the person or their books is sent: the request names the app and its version
(`User-Agent: Reviewer/<version>`), as GitHub asks every client to, and nothing else. No token
is used; GitHub answers sixty such requests an hour from one address, and a refusal is no
answer. A redirect is followed to https:// only (GitHub sends a file from its own storage).
"""
import hashlib
import http.client
import json
import ssl
import urllib.request
from collections.abc import Callable
from pathlib import Path

from reviewer.application.updating import Cancelled
from reviewer.domain.updates import LATEST_RELEASE
from reviewer.infrastructure.http_repository import tls_context
from reviewer.version import VERSION

MAX_ANSWER = 2_000_000  # bytes of the release's JSON
CHUNK = 65536
USER_AGENT = f"Reviewer/{VERSION}"


class _HttpsRedirects(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, request, answer, code, message, headers, address):
        if not address.startswith("https://"):
            return None
        return super().redirect_request(request, answer, code, message, headers, address)


def _opener(context: ssl.SSLContext | None) -> urllib.request.OpenerDirector:
    return urllib.request.build_opener(urllib.request.HTTPSHandler(context=context or tls_context()), _HttpsRedirects)


class GitHubReleases:
    """The ReleaseSource port (application/ports.py) over GitHub's API. `url` is the latest
    release's; a test gives its own fake's."""

    def __init__(self, url: str = LATEST_RELEASE, timeout: float = 10.0, context: ssl.SSLContext | None = None):
        self._url = url
        self._timeout = timeout
        self._context = context

    def latest(self) -> object:
        request = urllib.request.Request(self._url, headers={
            "Accept": "application/vnd.github+json", "User-Agent": USER_AGENT})
        try:
            with _opener(self._context).open(request, timeout=self._timeout) as answer:
                if answer.status != 200:
                    return None
                data = answer.read(MAX_ANSWER + 1)
            if len(data) > MAX_ANSWER:
                return None
            return json.loads(data.decode("utf-8"))
        except (OSError, ValueError, http.client.HTTPException):
            return None


class HttpDownloader:
    """The Downloader port (application/ports.py) over HTTPS; a test downloads from its own fake
    over http://127.0.0.1."""

    def __init__(self, timeout: float = 30.0, context: ssl.SSLContext | None = None):
        self._timeout = timeout  # seconds of each wait for the network, not of the whole download
        self._context = context

    def download(self, url: str, size: int, target: Path, progress: Callable[[int], None],
                 cancelled: Callable[[], bool]) -> tuple[int, str]:
        request = urllib.request.Request(url, headers={"Accept": "application/octet-stream", "User-Agent": USER_AGENT})
        digest = hashlib.sha256()
        received = 0
        target.parent.mkdir(parents=True, exist_ok=True)
        try:
            with _opener(self._context).open(request, timeout=self._timeout) as answer, target.open("wb") as file:
                while received <= size:
                    if cancelled():
                        raise Cancelled
                    chunk = answer.read(CHUNK)
                    if not chunk:
                        break
                    # A file longer than the release says is read one piece past it, and so is not the file.
                    received += len(chunk)
                    digest.update(chunk)
                    file.write(chunk)
                    progress(min(received, size))
                if received <= size and getattr(answer, "length", None):
                    raise OSError("the download broke off")
        except http.client.HTTPException as problem:
            raise OSError(f"the download broke off: {problem}") from None
        return received, digest.hexdigest()
