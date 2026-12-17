"""Pull and push against the fake in the sequences a review of them found wrong: an applied
edit whose pull was lost and that was then rejected, a move after another's record moved here,
adds chained after a refused one, an account switch with suggestions waiting, an add after an
add still awaiting, and a local status where the base has none."""
import copy
import json
import unittest

from fake_repository import FakeRepository
from fixtures import R1, R2, book_copy
from reviewer.domain.changes import local_changes
from reviewer.domain.pull import apply_pull
from reviewer.domain.push import AWAITING, apply_results, awaiting, batches, held, push_round, suggestion_inputs
from reviewer.domain.sync import SyncState
from reviewer.infrastructure.http_repository import HttpRepository

A, B, C = "eeeeeeeeee01", "eeeeeeeeee02", "eeeeeeeeee03"
OLENA, BOHDAN = "olena@example.org", "bohdan@example.org"


def births(book) -> list[dict]:
    return book["parts"][0]["records"]


def rec(record_id, child, **fields) -> dict:
    return {"id": record_id, "scans": [], "fields": {"child": child} | fields}


class FakeCase(unittest.TestCase):
    """Olena and Bohdan signed in to a fake; a copy is pulled and pushed as the app does it."""

    def setUp(self):
        self.fake = FakeRepository()
        self.fake.start()
        self.addCleanup(self.fake.stop)
        self.repo = HttpRepository(self.fake.address, timeout=10)
        self.tokens = {}
        for email, name in ((OLENA, "Olena"), (BOHDAN, "Bohdan")):
            self.repo.request_code(email)
            session = self.repo.open_session(email, self.fake.code_for(email), name, True, rules=True)
            self.tokens[email] = (session["token"], session["account"]["id"])

    def publish(self, document, who=OLENA) -> str:
        return self.repo.publish(self.tokens[who][0], json.dumps(document, ensure_ascii=False).encode())["id"]

    def first(self, book_id, who=OLENA, local=None):
        token, me = self.tokens[who]
        start = SyncState("https://repo.example.org", book_id, 0, {}, [])
        return apply_pull(local or {"parts": []}, start, self.repo.changes(book_id, 0, token), me, None, True)

    def pull(self, book, state, who=OLENA):
        token, me = self.tokens[who]
        return apply_pull(book, state, self.repo.changes(state.book, state.revision, token), me, None, True)

    def push(self, book, state, who=OLENA, lose_answer=False):
        """(state, inputs, results); a lost answer leaves the state as noted before the push."""
        token, me = self.tokens[who]
        inputs, results = [], []
        round_ = push_round(local_changes(book, state, me), state, book)
        while round_.inputs:
            for batch in batches(round_.inputs):
                noted = awaiting(state, batch)
                answer = self.repo.push(token, state.book, batch)
                inputs += batch
                results += answer["results"]
                state = noted if lose_answer else apply_results(state, batch, answer["results"])[0]
                round_.took(batch, answer["results"])
            if lose_answer or not round_.waiting:
                break
            round_ = push_round(local_changes(book, state, me), state, book, round_)
        return state, inputs, results

    def served(self, book_id) -> list[str]:
        return [r["id"] for r in json.loads(self.fake.document_bytes(book_id))["parts"][0]["records"]]


class AppliedThenRejectedTest(FakeCase):
    def test_an_applied_edit_whose_pull_was_lost_then_rejected_is_not_sent_again(self):
        book_id = self.publish(book_copy())
        pulled = self.first(book_id)
        book, state = pulled.book, pulled.state
        births(book)[1]["fields"]["child"] = "R2 sent"
        state, _, results = self.push(book, state)
        self.assertIn("applied", results[0])
        self.fake.reject_items(book_id, "Рік не той.", records=[R2])  # the pull after the push was lost
        pulled = self.pull(book, state)
        self.assertEqual(pulled.state.rejected[R2].content["fields"]["child"], "R2 sent")
        self.assertEqual(local_changes(pulled.book, pulled.state, self.tokens[OLENA][1]), [])
        self.assertEqual(suggestion_inputs(local_changes(pulled.book, pulled.state, self.tokens[OLENA][1]),
                                           pulled.state, pulled.book), [])


class MovedAfterAnothersTest(FakeCase):
    def test_an_own_move_after_anothers_record_moved_here_settles(self):
        document = book_copy()
        W, Z, V = "wwwwwwwwww01", "zzzzzzzzzz01", "vvvvvvvvvv01"
        births(document)[:] = [rec(W, "W"), rec(Z, "Z"), rec(R1, "R1"), rec(V, "V")]
        book_id = self.publish(document)
        self.fake.accept(book_id, records=[W, R1, V])
        pulled = self.first(book_id)
        book, state = pulled.book, pulled.state
        by_id = {r["id"]: r for r in births(book)}
        births(book)[:] = [by_id[R1], by_id[V], by_id[W], by_id[Z]]
        state, inputs, results = self.push(book, state)
        self.assertEqual([(i["record"], i["after"]) for i in inputs], [(Z, V)])
        self.assertIn("applied", results[0])
        pulled = self.pull(book, state)
        version = self.fake.books[book_id].rows[Z].version
        state, inputs, _ = self.push(pulled.book, pulled.state)
        self.assertEqual(inputs, [])
        self.assertEqual(self.fake.books[book_id].rows[Z].version, version)


class RefusedAddTest(FakeCase):
    def test_adds_chained_after_a_refused_one_go_at_the_next_push(self):
        book_id = self.publish(book_copy())
        self.fake.accept(book_id, records=[R1, R2], description=True)
        pulled = self.first(book_id, BOHDAN)
        book, state = pulled.book, pulled.state
        book["parts"][0]["fields"].append({"key": "mother", "label": {"uk": "Мати", "en": "Mother"}})
        births(book)[1:1] = [rec(A, "X", mother="M"), rec(B, "Y"), rec(C, "Z")]
        state, _, results = self.push(book, state, BOHDAN)
        codes = [r.get("error", {}).get("code") for r in results]
        self.assertEqual(codes[1], "invalid_document")  # the description goes as a suggestion: A is not valid yet
        pulled = self.pull(book, state, BOHDAN)
        state, inputs, results = self.push(pulled.book, pulled.state, BOHDAN)
        by_record = {(i.get("content") or {}).get("id"): r for i, r in zip(inputs, results)}
        self.assertEqual(by_record[A]["error"]["code"], "invalid_document")
        self.assertIn("applied", by_record[B])
        self.assertIn("applied", by_record[C])
        self.assertEqual(self.served(book_id), [R1, B, C, R2])


class AccountSwitchTest(FakeCase):
    def test_the_earlier_accounts_suggestions_are_not_counted_as_replaced(self):
        book_id = self.publish(book_copy(), BOHDAN)
        self.fake.accept(book_id, records=[R1, R2], description=True)
        pulled = self.first(book_id)
        book, state = pulled.book, pulled.state
        births(book)[0]["fields"]["child"] = "Olena's"
        state, _, results = self.push(book, state)
        self.assertIn("suggestion", results[0])
        self.assertEqual(self.pull(book, state, BOHDAN).superseded, 0)


class AddAfterAwaitingTest(FakeCase):
    def test_an_add_after_an_add_still_awaiting_waits_for_the_pull(self):
        book_id = self.publish(book_copy())
        pulled = self.first(book_id)
        book, state = pulled.book, pulled.state
        births(book).insert(1, rec(A, "A"))
        state, _, _ = self.push(book, state, lose_answer=True)
        births(book).insert(2, rec(B, "B"))
        me = self.tokens[OLENA][1]
        changes = local_changes(book, state, me)
        self.assertEqual([(c.record, why) for c, why in held(changes, state, book)], [(A, AWAITING), (B, AWAITING)])
        self.assertEqual(suggestion_inputs(changes, state, book), [])
        pulled = self.pull(book, state)
        state, inputs, _ = self.push(pulled.book, pulled.state)
        self.assertEqual([(i["kind"], i["after"]) for i in inputs], [("add", A)])
        pulled = self.pull(pulled.book, state)
        self.assertEqual(local_changes(pulled.book, pulled.state, me), [])
        self.assertEqual(self.served(book_id), [R1, A, B, R2])


class StatusWithoutBaseTest(FakeCase):
    def test_a_local_status_where_the_base_has_none_is_kept_and_said(self):
        book_id = self.publish(book_copy())
        local = copy.deepcopy(book_copy())
        local["id"] = book_id
        local["parts"][0]["status"] = "done"
        pulled = self.first(book_id, local=local)
        self.assertEqual(pulled.book["parts"][0]["status"], "done")
        self.assertEqual(pulled.kept["parts"], ["births"])
        [change] = local_changes(pulled.book, pulled.state, self.tokens[OLENA][1])
        self.assertEqual((change.kind, change.before, change.after), ("status", "draft", "done"))


if __name__ == "__main__":
    unittest.main()
