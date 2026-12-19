import json
import os
import stat
import sys
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest import mock

from fake_repository import FakeRepository
from fixtures import make_settings
from reviewer.application.accounts import Accounts, SessionNotRemoved, SignInNeeded, parse_time
from reviewer.application.repository import RepositoryError
from reviewer.composition import build_accounts
from reviewer.domain.errors import Invalid
from reviewer.domain.preferences import BUILT_IN_ADDRESS, BUILT_IN_NAME
from reviewer.infrastructure.http_repository import HttpRepository, normalise_address
from reviewer.infrastructure.tokens_file import TokensFile

EMAIL = "olena@example.org"


class MovingClock:
    """The present moment, which a test moves."""

    def __init__(self):
        self.moment = datetime.now(timezone.utc)  # the fake gives a session seven days from now

    def now(self):
        return self.moment


class AccountsCase(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.dir = Path(tmp.name)
        self.settings_path = self.dir / "Reviewer" / "settings.json"
        self.fake = FakeRepository()
        self.address = self.fake.start()
        self.addCleanup(self.fake.stop)
        self.clock = MovingClock()
        self.settings = make_settings(self.settings_path)
        self.accounts = build_accounts(self.settings, self.settings_path, self.clock, built_in_address=self.address)
        self.tokens_path = self.settings_path.with_name("tokens.json")

    def sign_in(self, accounts=None, address=None, fake=None):
        fake = fake or self.fake
        accounts = accounts or self.accounts
        address = address or self.address
        accounts.request_code(address, EMAIL)
        code = fake.code_for(EMAIL)
        with self.assertRaises(RepositoryError) as asked:
            accounts.sign_in(address, EMAIL, code)
        self.assertEqual(asked.exception.code, "name_required")
        accounts.request_code(address, EMAIL)
        return accounts.sign_in(address, EMAIL, fake.code_for(EMAIL), "Олена", rules=True)


class ListTest(AccountsCase):
    def test_starts_with_the_built_in_one(self):
        self.assertEqual(self.accounts.list(), [
            {"address": self.address, "name": BUILT_IN_NAME, "builtIn": True, "account": None}])
        self.assertEqual(self.fake.requests, [])

    def test_the_real_built_in_address_is_the_default(self):
        self.assertEqual(BUILT_IN_ADDRESS, "https://ged.hedgehogsolutions.org")
        accounts = build_accounts(self.settings, self.settings_path)
        self.assertEqual(accounts.list()[0]["address"], BUILT_IN_ADDRESS)

    def test_add_takes_the_name_from_the_repository(self):
        with FakeRepository() as other:
            other.name = "Другий репозиторій"
            listed = self.accounts.add(other.address + "/")
            self.assertEqual([r["address"] for r in listed], [self.address, other.address])
            self.assertEqual(listed[1], {"address": other.address, "name": "Другий репозиторій",
                                         "builtIn": False, "account": None})
            again = build_accounts(make_settings(self.settings_path), self.settings_path, self.clock,
                                   built_in_address=self.address)
            self.assertEqual(again.list(), listed)
            self.assertEqual([(r["method"], r["path"]) for r in other.requests], [("GET", "/v1")])

    def test_the_address_is_normalised(self):
        with FakeRepository() as other:
            listed = self.accounts.add(other.address.replace("http://", "HTTP://") + "/")
            self.assertEqual(listed[1]["address"], other.address)

    def test_a_duplicate_is_refused(self):
        with FakeRepository() as other:
            self.accounts.add(other.address)
            for again in (other.address, other.address + "/", self.address):
                with self.assertRaises(Invalid):
                    self.accounts.add(again)
            self.assertEqual(len(self.accounts.list()), 2)

    def test_an_address_that_is_no_repository_is_refused(self):
        with FakeRepository() as other:
            other.answer_html = True
            with self.assertRaises(RepositoryError) as refused:
                self.accounts.add(other.address)
            self.assertEqual(refused.exception.code, "not_a_repository")
        with self.assertRaises(RepositoryError) as refused:
            self.accounts.add(other.address)  # stopped: nothing answers
        self.assertEqual(refused.exception.code, "unreachable")
        with self.assertRaises(Invalid):
            self.accounts.add("not an address")
        self.assertEqual(len(self.accounts.list()), 1)

    def test_add_refuses_unsupported_or_malformed_protocols(self):
        with FakeRepository() as other:
            for protocol in ("1.0", "2.0", "1.x", "1.1.1", None):
                with self.subTest(protocol=protocol):
                    other.fail_next(200, {"protocol": protocol, "name": other.name})
                    with self.assertRaises(RepositoryError) as refused:
                        self.accounts.add(other.address)
                    self.assertEqual(refused.exception.code, "not_a_repository")
            self.assertEqual(len(self.accounts.list()), 1)

    def test_add_accepts_a_later_minor_version(self):
        with FakeRepository() as other:
            other.fail_next(200, {"protocol": "1.10", "name": other.name})
            self.assertEqual(self.accounts.add(other.address)[1]["address"], other.address)

    def test_remove(self):
        with FakeRepository() as other:
            self.accounts.add(other.address)
            self.sign_in(address=other.address, fake=other)
            self.assertTrue(self.tokens_path.exists())
            listed = self.accounts.remove(other.address)
            self.assertEqual(len(listed), 1)
            self.assertIsNone(self.accounts.token(other.address))
            self.assertNotIn(other.address, self.tokens_path.read_text())

    def test_the_built_in_one_cannot_go(self):
        with self.assertRaises(Invalid):
            self.accounts.remove(self.address)
        self.assertEqual(len(self.accounts.list()), 1)

    def test_an_address_not_in_the_list_is_refused_everywhere(self):
        with FakeRepository() as other:
            for call in (lambda: self.accounts.request_code(other.address, EMAIL),
                         lambda: self.accounts.sign_in(other.address, EMAIL, "123456"),
                         lambda: self.accounts.sign_out(other.address),
                         lambda: self.accounts.require(other.address),
                         lambda: self.accounts.remove(other.address),
                         lambda: self.accounts.repository(other.address)):
                with self.assertRaises(Invalid) as refused:
                    call()
                self.assertEqual(str(refused.exception), "no such repository")
            self.assertEqual(other.requests, [])


class SignInTest(AccountsCase):
    def test_asking_for_a_code_does_not_probe_the_repository(self):
        self.accounts.request_code(self.address, EMAIL)
        self.assertEqual([(r["method"], r["path"]) for r in self.fake.requests], [("POST", "/v1/auth/code")])
        self.assertTrue(self.fake.code_for(EMAIL))

    def test_a_refused_code_request_is_not_retried(self):
        self.fake.fail_next(503, {"error": {"code": "unavailable", "message": "Temporarily unavailable."}})
        with self.assertRaises(RepositoryError) as refused:
            self.accounts.request_code(self.address, EMAIL)
        self.assertEqual((refused.exception.code, refused.exception.status), ("unavailable", 503))
        self.assertEqual([r["path"] for r in self.fake.requests], ["/v1/auth/code"])

    def test_the_rules_confirmed_are_sent_with_the_sign_in(self):
        self.accounts.request_code(self.address, EMAIL)
        self.accounts.sign_in(self.address, EMAIL, self.fake.code_for(EMAIL), "Олена", rules=True)
        self.assertEqual(json.loads(self.fake.requests[-1]["body"])["rules"], True)
        self.accounts.sign_out(self.address)
        self.accounts.request_code(self.address, EMAIL)
        with self.assertRaises(RepositoryError) as refused:
            self.accounts.sign_in(self.address, EMAIL, self.fake.code_for(EMAIL))
        self.assertEqual((refused.exception.status, refused.exception.code), (422, "rules_required"))
        self.assertNotIn("rules", json.loads(self.fake.requests[-1]["body"]))
        self.assertIsNone(self.accounts.token(self.address))

    def test_a_first_sign_in_needs_a_name(self):
        account = self.sign_in()
        self.assertEqual(account["name"], "Олена")
        self.assertEqual(set(account), {"id", "name", "role"})
        self.assertEqual(self.accounts.list()[0]["account"], account)

    def test_the_account_is_listed_without_asking_the_repository(self):
        self.sign_in()
        self.fake.refuse_connections = True
        self.assertEqual(self.accounts.list()[0]["account"]["name"], "Олена")

    def test_a_later_sign_in_needs_no_name(self):
        self.sign_in()
        self.accounts.sign_out(self.address)
        self.accounts.request_code(self.address, EMAIL)
        account = self.accounts.sign_in(self.address, EMAIL, self.fake.code_for(EMAIL), rules=True)
        self.assertEqual(account["name"], "Олена")

    def test_a_wrong_code_passes_through(self):
        self.accounts.request_code(self.address, EMAIL)
        with self.assertRaises(RepositoryError) as refused:
            self.accounts.sign_in(self.address, EMAIL, "000000")
        self.assertEqual(refused.exception.code, "wrong_code")
        self.assertIsNone(self.accounts.token(self.address))

    def test_the_token_is_kept_and_required(self):
        with self.assertRaises(SignInNeeded) as needed:
            self.accounts.require(self.address)
        self.assertEqual(needed.exception.address, self.address)
        self.sign_in()
        token = self.accounts.token(self.address)
        self.assertTrue(token)
        self.assertEqual(self.accounts.require(self.address), token)
        self.assertEqual(self.accounts.token(self.address + "/"), token)

    def test_sign_out_closes_the_session_and_forgets_it(self):
        self.sign_in()
        token = self.accounts.token(self.address)
        self.assertIs(self.accounts.sign_out(self.address), True)
        self.assertIsNone(self.accounts.token(self.address))
        self.assertIsNone(self.accounts.list()[0]["account"])
        self.assertNotIn(token, self.tokens_path.read_text())
        closed = [r for r in self.fake.requests if r["method"] == "DELETE"]
        self.assertEqual(len(closed), 1)

    def test_sign_out_forgets_when_the_repository_cannot_be_reached(self):
        self.sign_in()
        self.fake.refuse_connections = True
        self.assertIs(self.accounts.sign_out(self.address), False)
        self.assertIsNone(self.accounts.token(self.address))
        self.assertEqual(json.loads(self.tokens_path.read_text()), {})

    def test_sign_out_says_when_the_repository_refused_to_end_the_session(self):
        self.sign_in()
        self.fake.fail_next(500, {"error": {"code": "internal", "message": "Down for a moment."}})
        self.assertIs(self.accounts.sign_out(self.address), False)
        self.assertIsNone(self.accounts.token(self.address))

    def test_sign_out_of_a_session_the_repository_had_already_ended(self):
        self.sign_in()
        self.fake.expire(self.accounts.token(self.address))
        # The repository's `unauthorized`: there is no session left there to end.
        self.assertIs(self.accounts.sign_out(self.address), True)

    def test_sign_out_with_no_session_asks_nothing(self):
        before = len(self.fake.requests)
        self.assertIs(self.accounts.sign_out(self.address), True)
        self.assertEqual(len(self.fake.requests), before)

    def test_forget_drops_the_token(self):
        self.sign_in()
        self.accounts.forget(self.address)
        with self.assertRaises(SignInNeeded):
            self.accounts.require(self.address)

    def test_a_session_that_has_run_out_is_forgotten(self):
        self.sign_in()
        self.clock.moment += timedelta(days=6, hours=23)
        self.assertIsNotNone(self.accounts.token(self.address))
        self.clock.moment += timedelta(hours=2)
        self.assertIsNone(self.accounts.token(self.address))
        self.assertIsNone(self.accounts.list()[0]["account"])
        self.assertEqual(json.loads(self.tokens_path.read_text()), {})
        with self.assertRaises(SignInNeeded):
            self.accounts.require(self.address)

    def test_a_session_outlives_the_app(self):
        self.sign_in()
        token = self.accounts.token(self.address)
        again = build_accounts(make_settings(self.settings_path), self.settings_path, self.clock,
                               built_in_address=self.address)
        self.assertEqual(again.token(self.address), token)


class TokensFileTest(AccountsCase):
    def test_content_and_mode(self):
        self.sign_in()
        data = json.loads(self.tokens_path.read_text(encoding="utf-8"))
        session = data[self.address]
        self.assertEqual(set(session), {"token", "expiresAt", "account"})
        self.assertEqual(session["token"], self.accounts.token(self.address))
        self.assertEqual(set(session["account"]), {"id", "name", "role"})
        if sys.platform != "win32":
            self.assertEqual(stat.S_IMODE(self.tokens_path.stat().st_mode), 0o600)
        self.assertEqual([p.name for p in self.tokens_path.parent.iterdir() if p.suffix == ".tmp"], [])

    @unittest.skipIf(sys.platform == "win32", "mode bits do not apply")
    def test_a_file_with_wider_permissions_becomes_private(self):
        self.tokens_path.parent.mkdir(parents=True, exist_ok=True)
        self.tokens_path.write_text("{}")
        os.chmod(self.tokens_path, 0o644)
        stale = self.tokens_path.with_name("tokens.json.tmp")
        stale.write_text("{}")
        os.chmod(stale, 0o666)
        accounts = build_accounts(self.settings, self.settings_path, self.clock, built_in_address=self.address)
        self.sign_in(accounts)
        self.assertEqual(stat.S_IMODE(self.tokens_path.stat().st_mode), 0o600)

    def test_a_broken_file_is_empty(self):
        self.tokens_path.parent.mkdir(parents=True, exist_ok=True)
        for text in ("{not json", "[1]", '{"a": 5}', ""):
            self.tokens_path.write_text(text)
            self.assertIsNone(TokensFile(self.tokens_path).get(self.address))

    def test_a_file_that_cannot_be_written_keeps_the_session_in_memory(self):
        blocked = self.dir / "file"
        blocked.write_text("")
        tokens = TokensFile(blocked / "tokens.json")  # a folder cannot be made under a file
        accounts = Accounts(self.settings, HttpRepository, tokens, self.clock,
                            normalise_address, self.address)
        account = self.sign_in(accounts)
        self.assertEqual(account["name"], "Олена")
        self.assertIsNotNone(accounts.token(self.address))

    def test_no_secret_in_the_settings_file(self):
        self.sign_in()
        with FakeRepository() as other:
            self.accounts.add(other.address)
        text = self.settings_path.read_text(encoding="utf-8")
        self.assertNotIn(self.accounts.token(self.address), text)
        self.assertNotIn(EMAIL, text)
        self.assertIn(other.address, text)


class NameTest(AccountsCase):
    def added(self, name):
        with FakeRepository() as other:
            other.name = name
            return self.accounts.add(other.address)[1]["name"]

    def refused(self, name, reason):
        with FakeRepository() as other:
            other.name = name
            with self.assertRaises(Invalid) as refused:
                self.accounts.add(other.address)
        self.assertEqual(str(refused.exception), f"this repository's name cannot be used: {reason}")
        self.assertEqual(len(self.accounts.list()), 1)

    def test_white_space_is_collapsed_and_stripped(self):
        self.assertEqual(self.added("  Two \t  words\n here "), "Two words here")

    def test_what_is_empty_or_too_long(self):
        self.refused("  \n ", "it is empty")
        self.refused("x" * 101, "it is too long")

    def test_control_characters(self):
        for bad in ("a\u061cb", "a\u200bb", "a\u200cb", "a\u200db", "a\ufeffb", "a\x00b", "a\x1bb", "a\x85b",
                    "a\x9fb", "a\u200eb", "a\u200fb", "a\u202ab", "a\u202eb",
                    "a\u2066b", "a\u2069b"):
            self.refused(bad, "it has control characters")

    def test_the_name_of_the_built_in_one_or_of_another(self):
        self.refused("hedgehog  SOLUTIONS repository", "it is the name of another repository")
        self.added("Archive")
        with FakeRepository() as third:
            third.name = "ARCHIVE"
            with self.assertRaises(Invalid):
                self.accounts.add(third.address)


class RefreshNamesTest(AccountsCase):
    def setUp(self):
        super().setUp()
        self.other = FakeRepository()
        self.other.name = "Archive"
        self.addCleanup(self.other.stop)
        self.accounts.add(self.other.start())

    def names(self, listed=None):
        return [entry["name"] for entry in (listed if listed is not None else self.accounts.list())]

    def test_every_repository_is_named_as_it_names_itself_now(self):
        self.assertEqual(self.names(), [BUILT_IN_NAME, "Archive"])
        self.fake.name, self.other.name = "The  Repository ", "Archive of Dnipro"
        self.assertEqual(self.names(self.accounts.refresh_names()), ["The Repository", "Archive of Dnipro"])

    def test_the_names_outlive_the_app_and_need_no_connection(self):
        self.fake.name = "The Repository"
        self.accounts.refresh_names()
        self.fake.requests.clear()
        again = build_accounts(make_settings(self.settings_path), self.settings_path, self.clock,
                               built_in_address=self.address)
        self.assertEqual(self.names(again.list()), ["The Repository", "Archive"])
        self.assertEqual(self.fake.requests, [])

    def test_one_that_cannot_be_asked_keeps_its_name(self):
        self.other.name = "Renamed"
        self.other.refuse_connections = True
        self.fake.name = "The Repository"
        self.assertEqual(self.names(self.accounts.refresh_names()), ["The Repository", "Archive"])

    def test_a_name_that_cannot_be_used_is_not_taken(self):
        for bad in ("  ", "x" * 101, "a\u202eb", "FAKE repository"):
            self.other.name = bad
            self.assertEqual(self.names(self.accounts.refresh_names()), ["Fake Repository", "Archive"], bad)
        self.fake.name = "archive"
        self.assertEqual(self.names(self.accounts.refresh_names()), ["Fake Repository", "Archive"])

    def test_what_does_not_answer_as_a_repository_keeps_its_name(self):
        self.other.name = "Renamed"
        self.other.answer_html = True
        self.assertEqual(self.names(self.accounts.refresh_names()), ["Fake Repository", "Archive"])

    def test_a_repository_removed_meanwhile_is_not_put_back(self):
        accounts, other = self.accounts, self.other

        class Removing:
            def __init__(self, address):
                self._inner = HttpRepository(address)

            def __getattr__(self, name):
                return getattr(self._inner, name)

            def info(self):
                answer = self._inner.info()
                if self._inner.address == other.address:
                    accounts.remove(other.address)
                return answer

        self.other.name = "Renamed"
        slow = build_accounts(self.settings, self.settings_path, self.clock, factory=Removing,
                              built_in_address=self.address)
        self.assertEqual(self.names(slow.refresh_names()), ["Fake Repository"])
        self.assertEqual(make_settings(self.settings_path).repositories, [])

    def test_a_new_repository_may_not_take_the_built_in_ones_new_name(self):
        self.fake.name = "The Repository"
        self.accounts.refresh_names()
        with FakeRepository() as third:
            third.name = "the repository"
            with self.assertRaises(Invalid):
                self.accounts.add(third.address)
            third.name = BUILT_IN_NAME
            self.assertEqual(self.names(self.accounts.add(third.address))[-1], BUILT_IN_NAME)


class UnreadableListTest(AccountsCase):
    def test_what_does_not_normalise_duplicates_or_is_the_built_in_one_is_dropped(self):
        self.settings.add_repository("HTTP://127.0.0.1:1/", "Loud")
        self.settings.add_repository("http://127.0.0.1:2", "Good")
        self.settings.add_repository("http://127.0.0.1:2/", "Dup")
        self.settings.add_repository(self.address, "Built-in again")
        self.settings.add_repository("nonsense", "Nonsense")
        self.assertEqual([r["address"] for r in self.accounts.list()], [self.address, "http://127.0.0.1:2"])

    def test_token_of_an_unlisted_address_is_none(self):
        with FakeRepository() as other:
            self.sign_in(address=other.address, fake=other, accounts=self._open(other))
            self.assertIsNone(self.accounts.token(other.address))

    def _open(self, other):
        return build_accounts(self.settings, self.settings_path, self.clock, built_in_address=other.address)


class Odd:
    """A repository that answers a sign-in as given, and notes what it was asked to close."""

    def __init__(self, answer):
        self.answer = answer
        self.closed = []

    def open_session(self, email, code, name=None, rules=None):
        return self.answer

    def close_session(self, token):
        self.closed.append(token)


class OddSignInTest(AccountsCase):
    def attempt(self, answer):
        odd = Odd(answer)
        accounts = Accounts(self.settings, lambda _: odd, TokensFile(self.tokens_path), self.clock,
                            normalise_address, self.address)
        with self.assertRaises(RepositoryError) as refused:
            accounts.sign_in(self.address, EMAIL, "123456")
        self.assertEqual(refused.exception.code, "not_a_repository")
        self.assertEqual(refused.exception.message, "this address does not answer as a repository")
        self.assertIsNone(accounts.token(self.address))
        return odd

    def test_no_role_or_a_bad_expiry_is_refused_and_the_session_closed(self):
        good = {"id": "a", "name": "A", "role": "contributor"}
        expires = (self.clock.moment + timedelta(days=1)).isoformat()
        for answer in ({"token": "T1", "expiresAt": expires, "account": {"id": "a", "name": "A"}},
                       {"token": "T2", "expiresAt": "tomorrow", "account": good},
                       {"token": "T3", "expiresAt": expires, "account": "me"},
                       {"token": "T4", "expiresAt": expires}):
            self.assertEqual(self.attempt(answer).closed, [answer["token"]])


class CallTest(AccountsCase):
    def test_runs_the_action_with_the_repository_and_the_token(self):
        self.sign_in()
        seen = self.accounts.call(self.address, lambda repository, token: (repository.info()["name"], token))
        self.assertEqual(seen, ("Fake Repository", self.accounts.token(self.address)))

    def test_without_a_token_it_needs_a_sign_in(self):
        with self.assertRaises(SignInNeeded) as needed:
            self.accounts.call(self.address, lambda repository, token: self.fail("not to be run"))
        self.assertEqual(needed.exception.address, self.address)

    def test_an_address_not_in_the_list_is_refused(self):
        with self.assertRaises(Invalid):
            self.accounts.call("http://127.0.0.1:9", lambda repository, token: None)

    def test_unauthorized_forgets_the_token(self):
        self.sign_in()
        self.fake.expire(self.accounts.token(self.address))
        with self.assertRaises(SignInNeeded):
            self.accounts.call(self.address, lambda repository, token: repository.account(token))
        self.assertIsNone(self.accounts.token(self.address))
        self.assertEqual(json.loads(self.tokens_path.read_text()), {})

    def test_other_errors_pass_through_and_keep_the_token(self):
        self.sign_in()

        def action(repository, token):
            return repository.summary("nobody")
        with self.assertRaises(RepositoryError) as refused:
            self.accounts.call(self.address, action)
        self.assertEqual(refused.exception.code, "not_found")
        self.assertIsNotNone(self.accounts.token(self.address))

    def test_call_open_without_a_token(self):
        seen = self.accounts.call_open(self.address, lambda repository, token: (repository.info()["name"], token))
        self.assertEqual(seen, ("Fake Repository", None))

    def test_call_open_retries_without_an_ended_session(self):
        self.sign_in()
        self.fake.expire(self.accounts.token(self.address))
        tried = []

        def action(repository, token):
            tried.append(token)
            repository.account(token) if token else repository.info()
            return "done"
        self.assertEqual(self.accounts.call_open(self.address, action), "done")
        self.assertEqual(len(tried), 2)
        self.assertIsNone(tried[1])
        self.assertIsNone(self.accounts.token(self.address))

    def test_call_open_does_not_retry_other_errors(self):
        def action(repository, token):
            return repository.summary("nobody")
        with self.assertRaises(RepositoryError):
            self.accounts.call_open(self.address, action)


class SessionKeptTest(AccountsCase):
    def make_unwritable(self):
        if sys.platform == "win32" or os.geteuid() == 0:
            self.skipTest("permissions do not apply")
        folder = self.tokens_path.parent
        os.chmod(folder, 0o500)
        self.addCleanup(os.chmod, folder, 0o700)

    def test_a_forget_that_cannot_be_written_is_said(self):
        self.sign_in()
        self.make_unwritable()
        with self.assertRaises(SessionNotRemoved) as kept:
            self.accounts.sign_out(self.address)
        self.assertIn(str(self.tokens_path), str(kept.exception))
        self.assertTrue(str(kept.exception).startswith("the session could not be removed from this computer: "))
        self.assertIsNone(self.accounts.token(self.address))  # forgotten for as long as the app runs

    def test_removing_a_repository_says_it_too(self):
        with FakeRepository() as other:
            self.accounts.add(other.address)
            self.sign_in(address=other.address, fake=other)
            self.make_unwritable()
            with self.assertRaises(SessionNotRemoved):
                self.accounts.remove(other.address)

    def test_remove_closes_the_session_at_the_repository(self):
        with FakeRepository() as other:
            self.accounts.add(other.address)
            self.sign_in(address=other.address, fake=other)
            self.accounts.remove(other.address)
            self.assertEqual([r["method"] for r in other.requests].count("DELETE"), 1)


class TwoInstancesTest(AccountsCase):
    def setUp(self):
        super().setUp()
        self.one = TokensFile(self.tokens_path)
        self.two = TokensFile(self.tokens_path)

    def session(self, name):
        return {"token": "T" + name, "expiresAt": "2030-01-01T00:00:00Z", "account": {"id": name, "name": name, "role": "x"}}

    def mode(self):
        return stat.S_IMODE(self.tokens_path.stat().st_mode) if sys.platform != "win32" else 0o600

    def test_a_delete_is_not_undone_by_a_put_of_another_address(self):
        self.one.put("a", self.session("a"))
        self.assertIsNotNone(self.two.get("a"))
        self.one.delete("a")
        self.two.put("b", self.session("b"))
        self.assertEqual(set(json.loads(self.tokens_path.read_text())), {"b"})
        self.assertEqual(self.mode(), 0o600)

    def test_a_session_put_by_one_is_seen_by_the_other(self):
        self.assertIsNone(self.two.get("a"))
        self.one.put("a", self.session("a"))
        self.assertEqual(self.two.get("a")["token"], "Ta")
        self.assertEqual(self.mode(), 0o600)
        self.one.delete("a")
        self.assertIsNone(self.two.get("a"))
        self.assertEqual(self.mode(), 0o600)

    def test_both_keep_what_the_other_put(self):
        self.one.put("a", self.session("a"))
        self.two.put("b", self.session("b"))
        self.assertEqual(set(json.loads(self.tokens_path.read_text())), {"a", "b"})
        self.assertEqual(self.mode(), 0o600)

    def test_no_temporary_file_is_left(self):
        self.one.put("a", self.session("a"))
        self.assertEqual(sorted(p.name for p in self.tokens_path.parent.iterdir() if p.name.endswith(".tmp")), [])


class RemovedMeanwhileTest(AccountsCase):
    def test_a_session_opened_for_a_repository_removed_meanwhile_is_closed_and_not_kept(self):
        with FakeRepository() as other:
            self.accounts.add(other.address)
            real = HttpRepository(other.address)
            accounts = self.accounts

            class Racing:
                closed = []

                def open_session(self, email, code, name=None, rules=None):
                    answer = real.open_session(email, code, name, rules)
                    accounts.remove(other.address)  # the person removes it while the code is being checked
                    return answer

                def close_session(self, token):
                    self.closed.append(token)
                    real.close_session(token)

            racing = Racing()
            self.accounts._factory = lambda address: racing if address == other.address else HttpRepository(address)
            other.request_code = None
            real.request_code(EMAIL)
            with self.assertRaises(Invalid) as refused:
                accounts.sign_in(other.address, EMAIL, other.code_for(EMAIL), "Олена", rules=True)
            self.assertEqual(str(refused.exception), "no such repository")
            self.assertEqual(len(racing.closed), 1)
            self.assertNotIn(other.address, self.tokens_path.read_text() if self.tokens_path.exists() else "")
            self.assertIsNone(self.accounts.token(other.address))


class NewerSessionTest(AccountsCase):
    def test_an_unauthorized_answer_to_an_old_token_keeps_a_newer_session(self):
        self.sign_in()
        old = self.accounts.token(self.address)

        def action(repository, token):
            self.accounts.request_code(self.address, EMAIL)  # meanwhile the person signs in again
            self.accounts.sign_in(self.address, EMAIL, self.fake.code_for(EMAIL), rules=True)
            raise RepositoryError("unauthorized", "Your session has ended.", 401)
        with self.assertRaises(SignInNeeded):
            self.accounts.call(self.address, action)
        self.assertNotEqual(self.accounts.token(self.address), old)
        self.assertIsNotNone(self.accounts.token(self.address))

    def test_call_open_does_the_same(self):
        self.sign_in()
        tried = []

        def action(repository, token):
            tried.append(token)
            if token is not None:
                self.accounts.request_code(self.address, EMAIL)
                self.accounts.sign_in(self.address, EMAIL, self.fake.code_for(EMAIL), rules=True)
                raise RepositoryError("unauthorized", "Your session has ended.", 401)
            return "done"
        self.assertEqual(self.accounts.call_open(self.address, action), "done")
        self.assertIsNotNone(self.accounts.token(self.address))
        self.assertNotEqual(self.accounts.token(self.address), tried[0])


class TimestampTest(unittest.TestCase):
    """A session's end as a repository writes it, read the same on every Python the app runs on:
    before 3.11 `datetime.fromisoformat` takes neither `Z` nor a fraction of other than 3 or 6
    digits, so it must not be what reads them."""

    def setUp(self):
        class Strict(datetime):
            @classmethod
            def fromisoformat(cls, text):
                raise ValueError("as Python 3.10 does")
        patcher = mock.patch("reviewer.application.accounts.datetime", Strict)
        patcher.start()
        self.addCleanup(patcher.stop)

    def test_the_forms_a_repository_writes(self):
        utc = timezone.utc
        for text, moment in (("2026-11-28T12:30:05Z", datetime(2026, 11, 28, 12, 30, 5, tzinfo=utc)),
                             ("2026-11-28T12:30:05.123Z", datetime(2026, 11, 28, 12, 30, 5, 123000, tzinfo=utc)),
                             ("2026-11-28T12:30:05.1234567Z", datetime(2026, 11, 28, 12, 30, 5, 123456, tzinfo=utc)),
                             ("2026-11-28T12:30:05.5+02:00",
                              datetime(2026, 11, 28, 12, 30, 5, 500000, tzinfo=timezone(timedelta(hours=2)))),
                             ("2026-11-28T12:30:05", datetime(2026, 11, 28, 12, 30, 5, tzinfo=utc)),
                             ("2026-11-28 12:30:05z", datetime(2026, 11, 28, 12, 30, 5, tzinfo=utc))):
            with self.subTest(text=text):
                self.assertEqual(parse_time(text), moment)
        for bad in ("tomorrow", "2026-13-01T00:00:00Z", "2026-11-28", "2026-11-28T25:00:00Z", 5, None,
                    "2026-11-28T12:30:05Z ", "2026-11-28T12:30:05+2"):
            with self.subTest(bad=bad):
                self.assertIsNone(parse_time(bad))

    def test_a_sign_in_whose_session_ends_in_the_z_form(self):
        with FakeRepository() as fake:
            directory = tempfile.TemporaryDirectory()
            self.addCleanup(directory.cleanup)
            path = Path(directory.name) / "settings.json"
            accounts = build_accounts(make_settings(path), path, MovingClock(),
                                      factory=lambda address: HttpRepository(address, timeout=5),
                                      built_in_address=fake.address)
            accounts.request_code(fake.address, EMAIL)
            accounts.sign_in(fake.address, EMAIL, fake.code_for(EMAIL), "Олена", rules=True)
            self.assertIsNotNone(accounts.token(fake.address))
