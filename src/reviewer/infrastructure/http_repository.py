"""A transcription repository over HTTPS, as the Genealogical Repository Protocol describes.

Nothing in an answer is trusted to be what it should: an address may belong to some other
site, so an answer that is not the protocol's JSON is `not_a_repository`, never a crash.
The token is an argument of each call and goes only into the Authorization header: it is
not kept on the adapter and is in no message, since a message may be shown or logged.
"""
import http.client
import ipaddress
import json
import os
import re
import socket
import ssl
import time
import urllib.error
import urllib.parse
import urllib.request

from reviewer.application.refusals import BAD_ANSWER
from reviewer.application.repository import RepositoryError
from reviewer.domain.search_fit import DEFAULT_MATCH
from reviewer.version import VERSION

MAX_ANSWER = 25_000_000
CHUNK = 65536
LONG_BUDGET = 120.0
LABEL = re.compile(r"[a-z0-9](?:[a-z0-9-]*[a-z0-9])?")
NUMBER_LABEL = re.compile(r"[0-9]+|0x[0-9a-f]*")
REVISION = re.compile(r"[0-9]{1,18}")
# A Retry-After the app takes: a whole number of seconds, of a size that means something.
# Anything else (a date, a fraction, a sign, a number of a thousand digits) is a minute.
RETRY_AFTER = re.compile(r"[0-9]{1,9}")
RETRY_AFTER_MOST = 86400  # a wait taken as at most a day, and at least a second
# What a record search may say: the repository takes 2 to 100 characters; a text that cannot be
# written as UTF-8 (a lone surrogate) or is longer is refused here, before it is sent.
MOST_QUERY = 100
# What a search of books and one of records may send besides its cursor (the port's `query`).
BOOK_PARAMETERS = ("q", "match", "place", "yearFrom", "yearTo", "archiveName", "archive", "fonds", "inventory", "file",
                   "reference")
RECORD_PARAMETERS = ("q", "match", "book", "type", "yearFrom", "yearTo", "place", "archiveName", "reference")
COMMITS_PAGE = 50  # commits, or entries of a commit, asked at a time
BAD_QUERY = "The search must be 2 to 100 characters of text."
RETRY_AFTER_DEFAULT = 60
TOO_MANY = "The repository was asked too often: try again later."
LOCAL_HOSTS = ("127.0.0.1", "localhost", "::1")


def normalise_address(address: str) -> str:
    """The one way an address is written: `https://host[:port]`, in lower case, with no
    trailing slash. ValueError, with a plain sentence, for what cannot be an address.

    Plain `http://` is for this computer only (tests, a repository run locally): over a network
    it would send a session token in the clear. A path, a query, a fragment or credentials
    are refused, so that two spellings of one repository cannot become two repositories and a
    password never ends up in a settings file.
    """
    text = address.strip() if isinstance(address, str) else ""
    if not text:
        raise ValueError("The address of a repository is empty.")
    if any(ch.isspace() for ch in text):
        raise ValueError("A repository's address has no spaces in it.")
    if "?" in text or "#" in text:
        raise ValueError("A repository's address has no query or fragment: just https://host.")
    try:
        parts = urllib.parse.urlsplit(text)
        port = parts.port
        host = parts.hostname
    except ValueError:
        raise ValueError("That is not a valid address: check the host and the port.") from None
    scheme = parts.scheme.lower()
    if scheme not in ("http", "https"):
        raise ValueError("A repository's address starts with https://.")
    if not host:
        raise ValueError("The address has no host name.")
    if parts.username is not None or parts.password is not None or "@" in parts.netloc:
        raise ValueError("A repository's address must not contain a user name or a password.")
    if parts.path not in ("", "/"):
        raise ValueError("A repository's address is just the host, without a path: https://host.")
    host = _clean_host(host)
    if port == 0:
        raise ValueError("The port of a repository is a number from 1 to 65535.")
    if scheme == "http" and host not in LOCAL_HOSTS:
        raise ValueError("Only https:// addresses are accepted, so that nothing travels in the clear; "
                         "http:// is for this computer only.")
    shown = f"[{host}]" if ":" in host else host
    return f"{scheme}://{shown}" + (f":{port}" if port is not None else "")


def _clean_host(host: str) -> str:
    """A host written one way: an IP literal, or a name of letters, digits, hyphens and dots
    (a name in other letters in its punycode form). Anything else is not a host."""
    bad = ValueError("That is not a valid host name: use letters, digits, hyphens and dots.")
    if "%" in host or "\\" in host:
        raise bad
    try:
        return str(ipaddress.ip_address(host))
    except ValueError:
        pass
    try:
        name = host.encode("idna").decode("ascii").lower()
    except UnicodeError:
        raise bad from None
    labels = name.split(".")
    if not name or not all(LABEL.fullmatch(label) for label in labels):
        raise bad
    # The system's resolver reads `127.1`, `2130706433` or `0x7f.1` as an address, so a name
    # that ends like a number is not a name (the well-formed dotted ones were taken above).
    if NUMBER_LABEL.fullmatch(labels[-1]):
        raise bad
    return name


def _system_folder() -> bool:
    """Whether OpenSSL has a folder of the system's authorities to look in."""
    folder = ssl.get_default_verify_paths().capath
    return bool(folder) and os.path.isdir(folder)


def _certifi_bundle() -> str | None:
    """certifi's file of authorities, where certifi is installed (the packaged app carries it);
    None elsewhere: the app itself needs nothing beyond the standard library."""
    try:
        import certifi
    except ImportError:
        return None
    return certifi.where()


def tls_context(create=ssl.create_default_context, system_folder=_system_folder, bundle=_certifi_bundle):
    """The TLS context a repository is reached with, verifying certificates as always.

    The packaged app's Python is a python.org build, which looks for the authorities in a file
    of its own that a Mac does not have: its default context trusts no one, and every
    https:// repository would fail. Then, and only then, certifi's bundle is trusted instead.
    """
    context = create()
    if context.cert_store_stats()["x509_ca"] or system_folder():
        return context
    cafile = bundle()
    return create(cafile=cafile) if cafile else context


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    """A token must never be sent to another host, so a redirect is an answer, not a road."""

    def redirect_request(self, *args, **kwargs):
        return None


def _is_text(value) -> bool:
    return isinstance(value, str)


def _is_int(value) -> bool:
    return isinstance(value, int) and not isinstance(value, bool)


class HttpRepository:
    """The Repository port (application/repository.py) over HTTPS.

    `context` is the TLS context; the default (`tls_context`) verifies certificates against the
    system's authorities, or certifi's where the system offers none, and a caller may pass one
    that trusts another bundle. Verification is never
    switched off here.

    What bounds a call: the whole call, the reading of the answer included, takes at most
    `timeout` seconds (120 for `document`, `changes`, `book_records`, `publish`, `push` and
    the transitional `replace` and `suggest`, whose bodies can be large), and an answer is read in pieces up to 25 MB. Not bounded: name
    resolution (the system's resolver has its own limit), and the answer's status line and
    headers, each socket wait of which is bounded by `timeout` but whose total is not.

    Proxies: the system's proxy settings are used for `https://` addresses (the token travels
    inside TLS, so a proxy cannot read it). For this computer's own addresses (127.0.0.1,
    localhost, [::1]) no proxy is ever used: the token would reach it in the clear.
    """

    def __init__(self, address: str, timeout: float = 20.0, context: ssl.SSLContext | None = None):
        self.address = normalise_address(address)
        self.timeout = timeout
        handlers = [urllib.request.HTTPSHandler(context=context or tls_context()), _NoRedirect]
        if urllib.parse.urlsplit(self.address).hostname in LOCAL_HOSTS:
            handlers.append(urllib.request.ProxyHandler({}))
        self._opener = urllib.request.build_opener(*handlers)

    def __repr__(self):
        return f"HttpRepository({self.address!r})"

    # The requests of the port

    def info(self) -> dict:
        data = self._json("GET", "/v1")
        return self._shaped(data, protocol=_is_text, name=_is_text)

    def search(self, query: dict, cursor: str | None) -> dict:
        wanted = {key: query.get(key) for key in BOOK_PARAMETERS}
        wanted["match"] = self._match(wanted["match"])
        wanted["cursor"] = cursor
        data = self._json("GET", "/v1/books" + self._query(wanted))
        return self._shaped(data, books=lambda v: isinstance(v, list), next=_is_cursor)

    def summary(self, book: str) -> dict:
        return self._shaped(self._json("GET", self._book(book)), id=_is_text)

    def document(self, book: str) -> tuple[bytes, int]:
        status, headers, body = self._send("GET", self._book(book) + "/document", long=True)
        self._need_json(self._decode(body))
        revision = (headers.get("Revision") or "").strip()
        if not REVISION.fullmatch(revision):
            raise self._not_a_repository(status)
        return body, int(revision)

    def changes(self, book: str, since: int, token: str | None) -> dict:
        path = self._book(book) + "/changes" + self._query({"since": since})
        data = self._json("GET", path, token=token, long=True)
        return self._shaped(data, revision=_is_int, records=lambda v: isinstance(v, list))

    def book_records(self, book: str, review: str | None, part: str | None, cursor: str | None,
                     token: str | None) -> dict:
        path = self._book(book) + "/records" + self._query({"review": review, "part": part, "cursor": cursor})
        data = self._json("GET", path, token=token, long=True)
        return self._shaped(data, revision=_is_int, records=lambda v: isinstance(v, list), next=_is_cursor)

    def records(self, query: dict, cursor: str | None) -> dict:
        text = query.get("q")
        if isinstance(text, str) and (len(text) > MOST_QUERY or not _encodable(text)):
            raise RepositoryError("invalid_request", BAD_QUERY, 400)
        wanted = {key: query.get(key) for key in RECORD_PARAMETERS}
        wanted["match"] = self._match(wanted["match"])
        wanted["cursor"] = cursor
        data = self._json("GET", "/v1/records" + self._query(wanted))
        return self._shaped(data, hits=lambda v: isinstance(v, list), next=_is_cursor)

    def places(self, q: str) -> dict:
        data = self._json("GET", "/v1/places" + self._query({"q": q}))
        return self._shaped(data, places=lambda v: isinstance(v, list))

    def archives(self) -> dict:
        data = self._json("GET", "/v1/archives")
        return self._shaped(data, archives=lambda v: isinstance(v, list))

    def history(self, book: str, record: str, token: str | None = None) -> dict:
        return self._entries(f"{self._book(book)}/records/{self._quote(record)}/history", token)

    def part_history(self, book: str, part: str, token: str | None = None) -> dict:
        return self._entries(f"{self._book(book)}/parts/{self._quote(part)}/history", token)

    def description_history(self, book: str, token: str | None = None) -> dict:
        return self._entries(f"{self._book(book)}/description/history", token)

    def commits(self, book: str, before: str | None = None, token: str | None = None) -> dict:
        path = self._book(book) + "/commits" + self._query({"limit": COMMITS_PAGE, "before": before})
        data = self._json("GET", path, token=token)
        if not _is_cursor(data.get("next")):
            raise self._not_a_repository(200)
        return self._shaped(data, commits=lambda v: isinstance(v, list))

    def commit(self, book: str, commit: str, cursor: str | None = None, token: str | None = None) -> dict:
        path = f"{self._book(book)}/commits/{self._quote(commit)}" + self._query({"limit": COMMITS_PAGE, "cursor": cursor})
        data = self._json("GET", path, token=token)
        if not _is_cursor(data.get("next")):
            raise self._not_a_repository(200)
        return self._shaped(data, commit=lambda v: isinstance(v, dict), entries=lambda v: isinstance(v, list))

    def discussion(self, book: str, after: str | None = None) -> dict:
        path = self._book(book) + "/discussion" + self._query({"after": after})
        data = self._json("GET", path)
        if not _is_cursor(data.get("next")):
            raise self._not_a_repository(200)
        return self._shaped(data, comments=lambda v: isinstance(v, list))

    def discussion_summary(self, book: str, token: str | None = None) -> dict:
        data = self._json("GET", self._book(book) + "/discussion/summary", token=token)
        return self._shaped(data, count=_is_int, unread=lambda v: v is None or _is_int(v))

    def discussion_people(self, book: str) -> dict:
        data = self._json("GET", self._book(book) + "/discussion/people")
        return self._shaped(data, people=lambda v: isinstance(v, list))

    def comment(self, token: str, book: str, text: str, parent: str | None, mentions: list[str]) -> dict:
        body = {"text": text, "parent": parent, "mentions": list(mentions)}
        data = self._json("POST", self._book(book) + "/discussion", token=token, body=body, ok=(201,))
        return self._shaped(data, id=_is_text, author=self._is_account, text=lambda v: isinstance(v, str))

    def mark_read(self, token: str, book: str, comment: str) -> None:
        self._nothing("POST", self._book(book) + "/discussion/read", token=token, body={"comment": comment})

    def remove_comment(self, token: str, book: str, comment: str) -> None:
        self._nothing("DELETE", f"{self._book(book)}/discussion/{self._quote(comment)}", token=token)

    def request_code(self, email: str) -> None:
        self._nothing("POST", "/v1/auth/code", body={"email": email})

    def messages(self) -> dict:
        return self._shaped(self._json("GET", "/v1/messages"), messages=lambda v: isinstance(v, list))

    def open_session(self, email: str, code: str, name: str | None = None,
                     rules: bool | None = None) -> dict:
        body = {"email": email, "code": code}
        if name is not None:
            body["name"] = name
        if rules is not None:
            body["rules"] = rules
        data = self._json("POST", "/v1/auth/session", body=body)
        return self._shaped(data, token=_is_text, expiresAt=_is_text, account=self._is_account)

    def close_session(self, token: str) -> None:
        self._nothing("DELETE", "/v1/auth/session", token=token)

    def account(self, token: str) -> dict:
        data = self._json("GET", "/v1/account", token=token)
        return self._shaped(data, id=_is_text, name=_is_text, role=_is_text)

    def publish(self, token: str, document: bytes) -> dict:
        data = self._json("POST", "/v1/books", token=token, raw=document, ok=(201,), long=True)
        return self._shaped(data, id=_is_text, revision=_is_int)

    def push(self, token: str, book: str, inputs: list[dict], message: str | None = None) -> dict:
        body = {"changes": inputs} | ({} if message is None else {"message": message})
        data = self._json("POST", self._book(book) + "/changes", token=token, body=body, long=True)
        if not _is_int(data.get("revision")) or not isinstance(data.get("results"), list) \
                or len(data["results"]) != len(inputs):
            raise RepositoryError("bad_answer", BAD_ANSWER, 200)
        return data

    def withdraw(self, token: str, suggestion: str) -> None:
        self._nothing("DELETE", f"/v1/suggestions/{self._quote(suggestion)}", token=token)

    # Making a request

    @staticmethod
    def _quote(part: str) -> str:
        if str(part) in ("", ".", ".."):
            raise ValueError("That is not an id a repository gives.")
        return urllib.parse.quote(str(part), safe="")

    def _book(self, book: str) -> str:
        return f"/v1/books/{self._quote(book)}"

    @staticmethod
    def _match(value):
        """`value`, a search's `match`, as it is sent: not at all when it is the default, 100."""
        return None if value == DEFAULT_MATCH else value

    @staticmethod
    def _query(values: dict) -> str:
        sent = {key: value for key, value in values.items() if value is not None and value != ""}
        return "?" + urllib.parse.urlencode(sent, quote_via=urllib.parse.quote) if sent else ""

    @staticmethod
    def _is_account(value) -> bool:
        return isinstance(value, dict) and _is_text(value.get("id")) and _is_text(value.get("name"))

    def _entries(self, path: str, token: str | None) -> dict:
        return self._shaped(self._json("GET", path, token=token), entries=lambda v: isinstance(v, list))

    def _json(self, method, path, token=None, body=None, raw=None, ok=(200,), long=False) -> dict:
        _, _, data = self._send(method, path, token, body, raw, ok, long)
        return self._need_json(self._decode(data))

    def _nothing(self, method, path, token=None, body=None) -> None:
        """A request whose answer is 204 and has no body."""
        self._send(method, path, token, body, ok=(204,))

    def _send(self, method, path, token=None, body=None, raw=None, ok=(200,), long=False):
        """Make the request; return the status, the headers and the body of an answer with a
        status in `ok`. Everything else is raised as a RepositoryError: one mapping covers
        the request, the reading of a body and the reading of an error's body."""
        headers = {"Accept": "application/json", "User-Agent": f"Reviewer/{VERSION}"}
        if token is not None:
            if not token or not token.isascii() or not token.isprintable() or " " in token:
                # Not something a repository ever issued; the header would be refused with a
                # message that quotes it.
                raise RepositoryError("unauthorized", "The session is not valid: sign in again.")
            headers["Authorization"] = f"Bearer {token}"
        data = raw
        if body is not None:
            data = json.dumps(body, ensure_ascii=False).encode("utf-8")
        if data is not None:
            headers["Content-Type"] = "application/json; charset=utf-8"
        request = urllib.request.Request(self.address + path, data=data, headers=headers, method=method)
        deadline = time.monotonic() + (max(self.timeout, LONG_BUDGET) if long else self.timeout)
        try:
            try:
                answer = self._opener.open(request, timeout=self.timeout)
            except urllib.error.HTTPError as error:
                answer = error
            with answer:
                status, received = answer.status, answer.headers
                content = self._read(answer, deadline, status)
        except RepositoryError:
            raise
        except (socket.timeout, TimeoutError):
            raise RepositoryError("unreachable", "The repository did not answer in time.") from None
        except ssl.SSLError:
            raise RepositoryError("unreachable", "A secure connection to the repository could not be made.") from None
        except urllib.error.URLError as error:
            if isinstance(error.reason, (socket.timeout, TimeoutError)):
                raise RepositoryError("unreachable", "The repository did not answer in time.") from None
            if isinstance(error.reason, ssl.SSLError):
                raise RepositoryError("unreachable", "A secure connection to the repository could not be made.") \
                    from None
            # Refused, or the name not found: no connection was made, so nothing was sent.
            never = isinstance(error.reason, (ConnectionRefusedError, socket.gaierror))
            raise RepositoryError("unreachable", "The repository cannot be reached.", sent=not never) from None
        except (OSError, http.client.HTTPException, UnicodeError):
            raise RepositoryError("unreachable", "The repository cannot be reached.") from None
        if status in ok:
            return status, received, content
        if status >= 400:
            raise self._refusal(status, content, received)
        raise self._not_a_repository(status)

    @staticmethod
    def _read(answer, deadline: float, status: int) -> bytes:
        """The whole body, at most 25 MB, in pieces, and within the deadline of the call."""
        read = getattr(answer, "read1", None) or answer.read
        pieces, size = [], 0
        while True:
            if time.monotonic() > deadline:
                raise RepositoryError("unreachable", "The repository did not answer in time.")
            piece = read(CHUNK)
            if not piece:
                promised = (answer.headers.get("Content-Length") or "").strip()
                if promised.isascii() and promised.isdigit() and size < int(promised):
                    raise RepositoryError("unreachable", "The repository's answer was cut short.")
                return b"".join(pieces)
            pieces.append(piece)
            size += len(piece)
            if size > MAX_ANSWER:
                raise RepositoryError("too_large", "The repository's answer is larger than this app accepts (25 MB).",
                                      status)

    # Understanding an answer

    @staticmethod
    def _not_a_repository(status: int | None) -> RepositoryError:
        return RepositoryError("not_a_repository", "That address answered, but not as a transcription repository does.",
                               status)

    def _decode(self, data: bytes):
        try:
            return json.loads(data.decode("utf-8"))
        except Exception:  # not UTF-8, not JSON, or nested too deep for the parser
            raise self._not_a_repository(200) from None

    def _need_json(self, data) -> dict:
        if not isinstance(data, dict):
            raise self._not_a_repository(200)
        return data

    def _shaped(self, data: dict, **checks) -> dict:
        for key, fits in checks.items():
            if key not in data or not fits(data[key]):
                raise self._not_a_repository(200)
        return data

    def _refusal(self, status: int, body: bytes, headers) -> RepositoryError:
        """What a non-2xx answer is: the protocol's error object, or not a repository.

        A 429 is `too_many_requests` whatever its body (a proxy in front of the repository may
        answer it), with `retryAfter`: the seconds of its Retry-After (1 to 86400), or a minute; a
        503 `unavailable` has its `retryAfter` the same way. A removed book's `note` is text or
        None."""
        try:
            error = json.loads(body.decode("utf-8")).get("error")
        except Exception:  # anything that is not the protocol's JSON
            error = None
        shaped = isinstance(error, dict) and _is_text(error.get("code")) and _is_text(error.get("message"))
        if status == 429:
            return RepositoryError("too_many_requests", error["message"] if shaped else TOO_MANY, status,
                                   {"retryAfter": _retry_after(headers)})
        if 400 <= status < 600 and shaped:
            if status == 410 and error["code"] == "book_removed":
                note = error.get("note")
                return RepositoryError("book_removed", error["message"], status, {"note": note if _is_text(note) else None})
            extra = {key: value for key, value in error.items() if key not in ("code", "message")}
            if status == 503 and error["code"] == "unavailable":
                extra = {"retryAfter": _retry_after(headers)}
            return RepositoryError(error["code"], error["message"], status, extra)
        return self._not_a_repository(status)


def _is_cursor(value) -> bool:
    return value is None or _is_text(value)


def _encodable(text: str) -> bool:
    try:
        text.encode("utf-8")
    except UnicodeEncodeError:
        return False
    return True


def _retry_after(headers) -> int:
    value = (headers.get("Retry-After") or "").strip() if headers is not None else ""
    seconds = int(value) if value.isascii() and RETRY_AFTER.fullmatch(value) else RETRY_AFTER_DEFAULT
    return min(max(seconds, 1), RETRY_AFTER_MOST)
