"""The fake repository against PROTOCOL.md, over real HTTP: every later test leans on it, so it
is pinned here rule by rule (review per item, applied or a suggestion, last lines, diffs,
histories, record search, a removed book, the moderator's helpers and the switches)."""
import copy
import json
import unittest
import urllib.error
import urllib.parse
import urllib.request

from fake_repository import FakeRepository
from fixtures import R1, R2, R3, three_parts

OLENA, BOHDAN, MARIA = "olena@example.org", "bohdan@example.org", "maria@example.org"
NEW, NEW2, NEW3 = "newrecord0001", "newrecord0002", "newrecord0003"


def record(record_id, child, **keys):
    return {"id": record_id, "type": "birth", "year": 1946, "scans": [], "fields": {"child": child}, **keys}


def document():
    """three_parts() with births `done`: a waiting status, a draft one, and three records."""
    book = three_parts()
    book["parts"][0]["status"] = "done"
    return book


class Answer:
    def __init__(self, status, body, headers):
        self.status, self.body, self.headers = status, body, headers

    @property
    def code(self):
        return self.body["error"]["code"]


class Client:
    """The protocol's requests, sent as they are, so the fake is tested over HTTP."""

    def __init__(self, address):
        self.address = address

    def call(self, method, path, body=None, token=None) -> Answer:
        data = None if body is None else json.dumps(body, ensure_ascii=False).encode("utf-8")
        request = urllib.request.Request(self.address + urllib.parse.quote(path, safe="/?=&%"), data=data, method=method)
        if data is not None:
            request.add_header("Content-Type", "application/json")
        if token:
            request.add_header("Authorization", "Bearer " + token)
        try:
            with urllib.request.urlopen(request, timeout=10) as answer:
                status, raw, headers = answer.status, answer.read(), answer.headers
        except urllib.error.HTTPError as error:
            status, raw, headers = error.code, error.read(), error.headers
        if raw and "json" not in (headers.get("Content-Type") or ""):
            return Answer(status, raw.decode("utf-8"), headers)
        return Answer(status, json.loads(raw) if raw else None, headers)

    def get(self, path, token=None):
        return self.call("GET", path, token=token)


class FakeCase(unittest.TestCase):
    def setUp(self):
        self.fake = FakeRepository()
        self.addCleanup(self.fake.stop)
        self.http = Client(self.fake.start())
        self.olena = self.sign_in(OLENA, "Olena")
        self.bohdan = self.sign_in(BOHDAN, "Bohdan")
        self.maria = self.sign_in(MARIA, "Maria")
        self.fake.set_role(MARIA, "moderator")
        answer = self.http.call("POST", "/v1/books", document(), self.olena)
        self.assertEqual((answer.status, answer.body["revision"]), (201, 1))
        self.book = answer.body["id"]

    def seed_with_years(self, first, last) -> str:
        """A book of the fake with the years of the book `first` and `last`, one left out when it is None. The
        protocol's document has both; a repository that holds an older or a hand-made book may not."""
        book = self.fake.seed(variant())
        for key, value in (("yearFrom", first), ("yearTo", last)):
            if value is None:
                del self.fake.books[book].header[key]
            else:
                self.fake.books[book].header[key] = value
        return book

    def sign_in(self, email, name):
        self.assertEqual(self.http.call("POST", "/v1/auth/code", {"email": email}).status, 204)
        answer = self.http.call("POST", "/v1/auth/session",
                                {"email": email, "code": self.fake.code_for(email), "name": name, "rules": True})
        return answer.body["token"]

    def changes(self, since=0, token=None):
        answer = self.http.get(f"/v1/books/{self.book}/changes?since={since}", token)
        self.assertEqual(answer.status, 200, answer.body)
        return answer.body

    def entry(self, record_id, token=None):
        return next(r for r in self.changes(token=token)["records"] if r["id"] == record_id)

    def served(self):
        answer = self.http.get(f"/v1/books/{self.book}/document")
        return json.loads(json.dumps(answer.body))

    def content(self, record_id):
        return copy.deepcopy(next(r for p in self.served()["parts"] for r in p["records"] if r["id"] == record_id))

    def push(self, token, *inputs):
        answer = self.http.call("POST", f"/v1/books/{self.book}/changes", {"changes": list(inputs)}, token)
        self.assertEqual(answer.status, 200, answer.body)
        return answer.body

    def results(self, token, *inputs):
        return self.push(token, *inputs)["results"]

    def edit(self, record_id=R1, version=1, **fields):
        content = self.content(record_id)
        content["fields"].update(fields)
        return {"kind": "edit", "record": record_id, "version": version, "content": content}

    @staticmethod
    def add(record_id, after, child="Новий", part="births"):
        return {"kind": "add", "part": part, "after": after, "content": record(record_id, child)}

    def order(self, part=0):
        return [r["id"] for r in self.served()["parts"][part]["records"]]

    def history(self, record_id, token=None):
        return self.http.get(f"/v1/books/{self.book}/records/{record_id}/history", token).body["entries"]

    def account_of(self, token):
        return self.http.get("/v1/account", token).body

    def description_input(self, version=1, **header):
        served = self.served()
        head = {k: v for k, v in served.items() if k not in ("spec", "id", "createdAt", "updatedAt", "parts")} | header
        parts = [{k: v for k, v in p.items() if k not in ("records", "status")} for p in served["parts"]]
        return {"kind": "description", "version": version, "header": head, "parts": parts}


class PublishingTest(FakeCase):
    def test_every_item_waits_by_the_uploader_but_a_draft_status(self):
        olena = self.account_of(self.olena)
        author = {"id": olena["id"], "name": "Olena"}
        self.assertEqual(self.fake.account_id(OLENA), olena["id"])
        changes = self.changes()
        self.assertEqual(changes["revision"], 1)
        self.assertEqual(changes["progress"], {"records": 3, "accepted": 0})
        description = changes["description"]
        self.assertEqual((description["version"], description["review"], description["author"]), (1, "waiting", author))
        self.assertEqual((description["last"]["by"], description["last"]["action"]), ("Olena", "created"))
        self.assertRegex(description["last"]["at"], r"^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$")
        births, marriages, deaths = changes["parts"]
        self.assertEqual((births["status"], births["review"], births["author"]), ("done", "waiting", author))
        self.assertEqual((marriages["status"], marriages["review"]), ("draft", "accepted"))
        self.assertNotIn("author", marriages)
        self.assertEqual(marriages["x-pages"], "40-52")
        self.assertNotIn("records", births)
        self.assertEqual([r["id"] for r in changes["records"]], [R1, R2, R3])
        first = changes["records"][0]
        self.assertEqual({k: first[k] for k in ("part", "position", "version", "removed", "review", "author")},
                         {"part": "births", "position": 1024, "version": 1, "removed": False, "review": "waiting",
                          "author": author})
        self.assertEqual(first["last"]["action"], "created")
        self.assertEqual(first["content"]["id"], R1)
        self.assertEqual(changes["header"]["id"], self.book)
        self.assertEqual(changes["suggestions"] if "suggestions" in changes else None, None)
        self.assertEqual(self.changes(token=self.olena)["suggestions"], [])

    def test_the_summary_counts_and_names_the_uploader(self):
        summary = self.http.get(f"/v1/books/{self.book}").body
        self.assertEqual({k: summary[k] for k in ("records", "accepted", "descriptionReview", "uploader", "revision")},
                         {"records": 3, "accepted": 0, "descriptionReview": "waiting", "uploader": "Olena", "revision": 1})
        self.assertNotIn("status", summary)
        self.assertEqual([b["id"] for b in self.http.get("/v1/books?q=тестова").body["books"]], [self.book])

    def test_the_document_has_its_revision_and_no_review_state(self):
        answer = self.http.get(f"/v1/books/{self.book}/document")
        self.assertEqual(answer.headers["Revision"], "1")
        self.assertEqual(answer.body["id"], self.book)
        self.assertNotIn("review", json.dumps(answer.body))

    def test_the_requests_of_a_whole_book_replacement_and_of_suggestions_are_not_there(self):
        for method, path, body in (("PUT", f"/v1/books/{self.book}", {"revision": 1, "document": document()}),
                                   ("POST", f"/v1/books/{self.book}/suggestions", {"suggestions": []})):
            answer = self.http.call(method, path, body, self.olena)
            self.assertEqual((answer.status, answer.code), (404, "not_found"))

    def test_seed_without_an_uploader_and_with_one(self):
        seeded = self.fake.seed(document(), uploader=BOHDAN)
        changes = self.http.get(f"/v1/books/{seeded}/changes?since=0").body
        self.assertEqual(changes["records"][0]["author"], {"id": self.fake.account_id(BOHDAN), "name": "Bohdan"})
        self.assertEqual(self.http.get(f"/v1/books/{seeded}").body["uploader"], "Bohdan")
        anonymous = self.fake.seed(document())
        entry = self.http.get(f"/v1/books/{anonymous}/changes?since=0").body["records"][0]
        self.assertEqual(entry["review"], "waiting")
        self.assertEqual(self.results(self.olena, self.edit(child="Х"))[0]["applied"], {"version": 2})  # her own book
        theirs = self.http.call("POST", f"/v1/books/{anonymous}/changes",
                                {"changes": [{"kind": "edit", "record": R2, "version": 1,
                                              "content": record(R2, "Інший", no="2")}]}, self.olena)
        self.assertIn("suggestion", theirs.body["results"][0])


class RecordsTest(FakeCase):
    def test_an_own_waiting_record_is_changed_in_place(self):
        answer = self.push(self.olena, self.edit(child="Дунай Володимир"))
        self.assertIsInstance(answer.pop("commit"), str)
        self.assertEqual(answer, {"revision": 2, "results": [{"applied": {"version": 2}}]})
        entry = self.entry(R1)
        self.assertEqual((entry["version"], entry["review"], entry["last"]["action"], entry["last"]["by"]),
                         (2, "waiting", "changed", "Olena"))
        self.assertEqual(self.content(R1)["fields"]["child"], "Дунай Володимир")
        last = self.history(R1)[-1]
        self.assertEqual((last["action"], last["version"]), ("changed", 2))
        self.assertEqual(last["diff"], [{"path": "fields.child", "before": "Дунай __Володя__", "after": "Дунай Володимир"}])
        self.assertEqual([r["id"] for r in self.changes(since=1)["records"]], [R1])

    def test_another_s_waiting_record_takes_a_suggestion_and_keeps_its_text(self):
        (result,) = self.results(self.bohdan, self.edit(child="Інше"))
        suggestion = result["suggestion"]
        entry = self.entry(R1)
        self.assertEqual((entry["version"], entry["last"]["action"]), (1, "created"))  # never the suggestion
        self.assertEqual(self.fake.books[self.book].revision, 1)
        self.assertEqual(self.history(R1)[-1] | {"at": None, "commit": None},
                         {"at": None, "commit": None, "by": "Bohdan", "email": BOHDAN, "action": "suggested", "suggestion": suggestion,
                          "diff": [{"path": "fields.child", "before": "Дунай __Володя__", "after": "Інше"}]})
        self.assertEqual(self.changes(token=self.bohdan)["suggestions"],
                         [{"id": suggestion, "kind": "edit", "record": R1, "status": "waiting"}])
        self.assertEqual(self.changes(token=self.olena)["suggestions"], [])
        # A new suggestion of the same author for the record replaces the waiting one.
        (again,) = self.results(self.bohdan, self.edit(child="Ще інше"))
        self.assertEqual(self.fake.suggestions[suggestion].status, "withdrawn")
        self.assertEqual([e["action"] for e in self.history(R1)][-2:], ["withdrawn", "suggested"])
        self.assertIn("suggestion", again)

    def test_an_accepted_record_takes_a_suggestion_even_from_its_author(self):
        self.fake.accept(self.book, records=[R1])
        (result,) = self.results(self.olena, self.edit(child="Пізніше"))
        self.assertIn("suggestion", result)

    def test_an_add_is_applied_at_once_and_placed_right_after_its_anchor(self):
        self.fake.accept(self.book)
        answer = self.push(self.bohdan, self.add(NEW, R1), self.add(NEW2, R1))
        self.assertEqual(answer["results"], [{"applied": {"version": 1}}, {"applied": {"version": 1}}])
        self.assertEqual(answer["revision"], 3)
        self.assertEqual(self.order(), [R1, NEW2, NEW, R2])  # each right after R1, before what followed it
        self.results(self.bohdan, self.add(NEW3, R1))
        self.assertEqual(self.order(), [R1, NEW3, NEW2, NEW, R2])
        entry = self.entry(NEW)
        self.assertEqual((entry["review"], entry["author"]["name"], entry["last"]["action"]), ("waiting", "Bohdan", "created"))
        self.assertEqual(self.history(NEW)[0] | {"at": None, "commit": None},
                         {"at": None, "commit": None, "by": "Bohdan", "email": BOHDAN, "action": "created", "version": 1})

    def test_adds_at_the_start_and_after_an_add_of_the_same_push(self):
        self.results(self.bohdan, self.add(NEW, None), self.add(NEW2, NEW))
        self.assertEqual(self.order(), [NEW, NEW2, R1, R2])
        positions = {r["id"]: r["position"] for r in self.changes()["records"]}
        self.assertEqual(positions[NEW], 0)
        self.assertTrue(all(isinstance(p, int) for p in positions.values()))

    def test_an_add_is_refused_with_an_id_taken_or_a_part_or_anchor_unknown(self):
        self.results(self.olena, {"kind": "remove", "record": R2, "version": 1})
        for bad in (self.add(R2, None), self.add(R1, None), self.add(NEW, "nowhere"), self.add(NEW, R3),
                    self.add(NEW, None, part="nowhere"), self.add("Not An Id", None)):
            (result,) = self.results(self.bohdan, bad)
            self.assertEqual(result["error"]["code"], "invalid_request", bad)
        (result,) = self.results(self.bohdan, {"kind": "add", "part": "births", "after": None,
                                               "content": record(NEW, "", )})
        self.assertEqual(result["error"]["code"], "invalid_document")
        self.assertTrue(result["error"]["problems"])

    def test_an_own_removal_is_applied_and_another_s_is_a_suggestion(self):
        (result,) = self.results(self.olena, {"kind": "remove", "record": R2, "version": 1})
        self.assertEqual(result, {"applied": {"version": 2}})
        entry = self.entry(R2)
        self.assertEqual((entry["removed"], entry["review"], entry["last"]["action"], "content" in entry),
                         (True, "waiting", "removed", False))
        self.assertNotIn(R2, self.order())
        removed = self.history(R2)[-1]
        self.assertEqual(removed["diff"], [{"path": "type", "before": "birth"}, {"path": "year", "before": 1946},
                                           {"path": "no", "before": "2"}, {"path": "scans", "before": []},
                                           {"path": "fields.child", "before": "Стадник Виктор"}])
        (suggested,) = self.results(self.bohdan, {"kind": "remove", "record": R1, "version": 1})
        self.assertIn("suggestion", suggested)
        self.assertTrue(all("after" not in line for line in self.history(R1)[-1]["diff"]))
        (gone,) = self.results(self.olena, {"kind": "edit", "record": R2, "version": 2, "content": record(R2, "Х")})
        self.assertEqual(gone["error"]["code"], "invalid_request")

    def test_behind_one_input_per_item_and_a_change_that_changes_nothing(self):
        self.results(self.olena, self.edit(child="Один"))
        old = self.edit(child="Два") | {"version": 1}
        self.assertEqual(self.results(self.olena, old)[0]["error"]["code"], "behind")
        self.assertEqual(self.results(self.olena, {"kind": "remove", "record": R1, "version": 1})[0]["error"]["code"],
                         "behind")
        twice = self.results(self.olena, self.edit(version=2, child="Три"), {"kind": "remove", "record": R1, "version": 2})
        self.assertEqual(twice[0], {"applied": {"version": 3}})
        self.assertEqual(twice[1]["error"]["code"], "invalid_request")
        same = self.results(self.olena, self.edit(version=3))
        self.assertEqual(same[0]["error"]["code"], "invalid_request")
        for bad in ({"kind": "other"}, "x", {"kind": "edit", "record": R1, "version": "3", "content": self.content(R1)}):
            self.assertEqual(self.results(self.olena, bad)[0]["error"]["code"], "invalid_request", bad)

    def test_a_refused_input_keeps_nothing_and_the_revision_moves_only_when_something_is_applied(self):
        answer = self.push(self.bohdan, self.edit(child="Пропозиція"))
        self.assertEqual(answer["revision"], 1)
        self.assertEqual(self.push(self.olena)["results"], [])

    def test_a_whole_push_that_is_malformed_is_refused(self):
        for body in ({"changes": "x"}, {}, [], {"changes": [{}] * 501}):
            answer = self.http.call("POST", f"/v1/books/{self.book}/changes", body, self.olena)
            self.assertEqual((answer.status, answer.code), (400, "invalid_request"), body)
        self.assertEqual(self.http.call("POST", f"/v1/books/{self.book}/changes", {"changes": []}).status, 401)
        self.assertEqual(self.http.call("POST", "/v1/books/nowhere/changes", {"changes": []}, self.olena).status, 404)


class MovesTest(FakeCase):
    def test_the_author_moves_a_waiting_record_within_its_part_and_to_another(self):
        (result,) = self.results(self.olena, self.edit(R1) | {"version": 1, "part": "births", "after": R2})
        self.assertEqual(result, {"applied": {"version": 2}})
        self.assertEqual(self.order(), [R2, R1])
        self.assertEqual(self.history(R1)[-1]["diff"], [])
        moved = self.content(R2)
        (result,) = self.results(self.olena, {"kind": "edit", "record": R2, "version": 1, "content": moved,
                                              "part": "marriages", "after": None})
        self.assertIn("error", result)  # its fields are not the marriages part's
        self.assertEqual(result["error"]["code"], "invalid_document")
        to_deaths = {"id": R2, "type": "death", "year": 1946, "no": "2", "scans": [], "fields": {"deceased": "Стадник Виктор"}}
        (result,) = self.results(self.olena, {"kind": "edit", "record": R2, "version": 1, "content": to_deaths,
                                              "part": "deaths", "after": None})
        self.assertEqual(result, {"applied": {"version": 2}})
        self.assertEqual(self.order(2), [R2])
        paths = [line["path"] for line in self.history(R2)[-1]["diff"]]
        self.assertEqual(paths, ["type", "part", "fields.deceased", "fields.child"])  # the new part's field order first

    def test_a_record_moved_out_of_a_part_moves_that_part_s_text(self):
        moved = {"id": R1, "no": "1", "scans": [], "fields": {"groom": "Дунай"}}
        (result,) = self.results(self.olena, {"kind": "edit", "record": R1, "version": 1, "content": moved,
                                              "part": "marriages", "after": None})
        self.assertEqual(result, {"applied": {"version": 2}})
        self.assertIn("births", [p["id"] for p in self.changes(since=1).get("parts", [])])
        (behind,) = self.results(self.bohdan, {"kind": "status", "part": "births", "revision": 1, "status": "draft"})
        self.assertEqual(behind["error"]["code"], "behind")

    def test_another_s_move_at_an_old_version_is_behind(self):
        self.results(self.olena, self.edit(R1, child="Нове"))
        (result,) = self.results(self.bohdan, self.edit(R1, version=1, child="Інше") | {"part": "births", "after": R2})
        self.assertEqual(result["error"]["code"], "behind")

    def test_a_move_another_may_not_make_is_refused_and_nothing_of_it_is_kept(self):
        for token in (self.bohdan,):
            (result,) = self.results(token, self.edit(R1, child="Інше") | {"part": "births", "after": R2})
            self.assertEqual(result["error"]["code"], "cannot_move")
        self.fake.accept(self.book, records=[R1])
        (result,) = self.results(self.olena, self.edit(R1) | {"part": "births", "after": R2})
        self.assertEqual(result["error"]["code"], "cannot_move")
        self.assertEqual(self.order(), [R1, R2])
        self.assertEqual(self.changes(token=self.olena)["suggestions"], [])
        (half,) = self.results(self.olena, self.edit(R1, child="Інше") | {"part": "births"})
        self.assertEqual(half["error"]["code"], "invalid_request")
        (self_after,) = self.results(self.olena, self.edit(R2) | {"part": "births", "after": R2})
        self.assertEqual(self_after["error"]["code"], "invalid_request")


class RejectedTest(FakeCase):
    def reject_r1(self):
        return self.fake.reject_items(self.book, "No such entry on the scan.", records=[R1])

    def test_a_rejected_record_leaves_the_book_and_goes_back_to_its_author(self):
        self.assertEqual(self.reject_r1(), {"revision": 2, "rejected": 1, "skipped": []})
        self.assertNotIn(R1, self.order())
        self.assertEqual(self.changes()["progress"], {"records": 2, "accepted": 0})
        self.assertEqual(self.http.get(f"/v1/books/{self.book}").body["records"], 2)
        entry = self.entry(R1)
        self.assertEqual({k: entry.get(k) for k in ("version", "review", "note", "removed")},
                         {"version": 2, "review": "rejected", "note": "No such entry on the scan.", "removed": False})
        self.assertEqual((entry["author"]["name"], entry["last"]["action"], entry["last"]["by"]), ("Olena", "rejected", "Admin"))
        self.assertNotIn("content", entry)
        self.assertEqual(self.history(R1)[-1] | {"at": None, "commit": None},
                         {"at": None, "commit": None, "by": "Admin", "email": "admin@example.org", "action": "rejected", "version": 2,
                          "note": "No such entry on the scan."})

    def test_a_rejected_record_s_content_goes_to_its_author_and_to_moderators(self):
        self.reject_r1()
        path = f"/v1/books/{self.book}/records?review=rejected"
        self.assertEqual(self.http.get(path, self.olena).body["records"][0]["content"]["id"], R1)
        self.assertEqual(self.http.get(path, self.maria).body["records"][0]["content"]["id"], R1)
        self.assertNotIn("content", self.http.get(path, self.bohdan).body["records"][0])
        self.assertNotIn("content", self.http.get(path).body["records"][0])
        self.assertNotIn(R1, [r["id"] for r in self.http.get(f"/v1/books/{self.book}/records").body["records"]])

    def test_its_history_s_diffs_go_to_the_same_two(self):
        self.results(self.olena, self.edit(child="Один"))
        self.fake.reject_items(self.book, "No.", records=[R1])
        self.assertIn("diff", self.history(R1, self.olena)[1])
        self.assertIn("diff", self.history(R1, self.maria)[1])
        self.assertEqual([("diff" in e) for e in self.history(R1, self.bohdan)], [False, False, False])
        self.assertEqual([e["action"] for e in self.history(R1)], ["created", "changed", "rejected"])

    def test_another_s_rejected_record_is_refused_to_anyone_but_its_author(self):
        self.reject_r1()
        edit = {"kind": "edit", "record": R1, "version": 2, "content": record(R1, "Інше", no="1")}
        self.assertEqual(self.results(self.bohdan, edit)[0]["error"]["code"], "rejected_record")
        self.assertEqual(self.results(self.maria, {"kind": "remove", "record": R1, "version": 2})[0]["error"]["code"],
                         "rejected_record")

    def test_its_author_reworks_it_and_it_waits_again(self):
        self.reject_r1()
        content = self.http.get(f"/v1/books/{self.book}/records?review=rejected", self.olena).body["records"][0]["content"]
        content["fields"]["child"] = "Дунай Володимир"
        (result,) = self.results(self.olena, {"kind": "edit", "record": R1, "version": 2, "content": content})
        self.assertEqual(result, {"applied": {"version": 3}})
        entry = self.entry(R1)
        self.assertEqual((entry["review"], entry["last"]["action"], "note" in entry), ("waiting", "changed", False))
        self.assertIn(R1, self.order())

    def test_sent_again_unchanged_it_waits_again(self):
        self.reject_r1()
        content = self.http.get(f"/v1/books/{self.book}/records?review=rejected", self.olena).body["records"][0]["content"]
        (result,) = self.results(self.olena, {"kind": "edit", "record": R1, "version": 2, "content": content})
        self.assertEqual(result, {"applied": {"version": 3}})
        self.assertEqual(self.entry(R1)["review"], "waiting")
        self.assertEqual(self.history(R1)[-1]["diff"], [])

    def test_its_author_removes_it_and_it_stays_rejected(self):
        self.reject_r1()
        self.assertEqual(self.results(self.olena, {"kind": "remove", "record": R1, "version": 2}), [{"applied": {"version": 3}}])
        entry = self.entry(R1)
        self.assertEqual((entry["removed"], entry["review"]), (True, "rejected"))

    def test_a_reject_outdates_the_suggestions_on_the_record_and_is_skipped_when_it_changed(self):
        (suggested,) = self.results(self.bohdan, self.edit(child="Інше"))
        self.reject_r1()
        self.assertEqual(self.fake.suggestions[suggested["suggestion"]].status, "outdated")
        self.results(self.olena, self.edit(R2, child="Новіше"))
        answer = self.fake.reject_items(self.book, "No.", records=[R2], revision=2)
        self.assertEqual(answer, {"revision": 3, "rejected": 0, "skipped": [{"record": R2}]})
        with self.assertRaisesRegex(ValueError, "invalid_request"):
            self.fake.reject_items(self.book, "No.")
        with self.assertRaisesRegex(ValueError, "invalid_request"):
            self.fake.reject_items(self.book, " ", records=[R2])


class StatusTest(FakeCase):
    def test_the_author_sets_a_waiting_done_back_to_draft(self):
        (result,) = self.results(self.olena, {"kind": "status", "part": "births", "revision": 1, "status": "draft"})
        self.assertEqual(result, {"applied": {}})
        births = self.changes()["parts"][0]
        self.assertEqual((births["status"], births["review"], births["last"]["action"]), ("draft", "accepted", "changed"))
        self.assertNotIn("author", births)
        history = self.http.get(f"/v1/books/{self.book}/parts/births/history").body["entries"]
        self.assertEqual([(e["action"], e.get("diff")) for e in history],
                         [("created", None), ("changed", [{"path": "status", "before": "done", "after": "draft"}])])
        self.assertTrue(all("version" not in e for e in history))

    def test_any_other_status_change_is_a_suggestion_made_against_the_part(self):
        (result,) = self.results(self.olena, {"kind": "status", "part": "marriages", "revision": 1, "status": "done"})
        self.assertIn("suggestion", result)
        self.assertEqual(self.changes(token=self.olena)["suggestions"][0]["part"], "marriages")
        self.results(self.olena, {"kind": "edit", "record": R3, "version": 1,
                                  "content": self.content(R3) | {"no": "6"}})
        self.assertEqual(self.fake.suggestions[result["suggestion"]].status, "outdated")
        (behind,) = self.results(self.bohdan, {"kind": "status", "part": "marriages", "revision": 1, "status": "done"})
        self.assertEqual(behind["error"]["code"], "behind")
        (taken,) = self.results(self.bohdan, {"kind": "status", "part": "marriages", "revision": 2, "status": "done"})
        self.assertIn("suggestion", taken)
        for bad in ({"part": "marriages", "revision": 2, "status": "draft"}, {"part": "nope", "revision": 1, "status": "done"},
                    {"part": "marriages", "revision": 9, "status": "done"}, {"part": "marriages", "revision": 1, "status": "x"}):
            self.assertEqual(self.results(self.bohdan, {"kind": "status"} | bad)[0]["error"]["code"], "invalid_request", bad)
        self.assertIn("suggestion", self.results(self.bohdan, {"kind": "status", "part": "births", "revision": 2,
                                                               "status": "draft"})[0])

    def test_a_reject_of_a_waiting_done_makes_it_draft_with_the_note_for_its_author(self):
        answer = self.fake.reject_items(self.book, "Records 14 to 20 are not checked.", statuses=["births"])
        self.assertEqual(answer["rejected"], 1)
        births = self.changes()["parts"][0]
        self.assertEqual({k: births.get(k) for k in ("status", "review", "note")},
                         {"status": "draft", "review": "accepted", "note": "Records 14 to 20 are not checked."})
        self.assertEqual(births["last"]["action"], "rejected")
        last = self.http.get(f"/v1/books/{self.book}/parts/births/history").body["entries"][-1]
        self.assertEqual((last["note"], last["diff"]), ("Records 14 to 20 are not checked.",
                                                       [{"path": "status", "before": "done", "after": "draft"}]))


class DescriptionTest(FakeCase):
    def test_the_author_changes_the_waiting_description(self):
        (result,) = self.results(self.olena, self.description_input(title="Нова назва"))
        self.assertEqual(result, {"applied": {"version": 2}})
        changes = self.changes(since=1)
        self.assertEqual((changes["header"]["title"], changes["description"]["version"],
                          changes["description"]["last"]["action"]), ("Нова назва", 2, "changed"))
        entries = self.http.get(f"/v1/books/{self.book}/description/history").body["entries"]
        self.assertEqual([(e["action"], e.get("version")) for e in entries], [("created", 1), ("changed", 2)])
        self.assertEqual(entries[-1]["diff"], [{"path": "title", "before": "Тестова книга", "after": "Нова назва"}])
        # The description's version moved: its parts come with it, though only the title changed.
        self.assertEqual([p["id"] for p in changes["parts"]], ["births", "marriages", "deaths"])

    def test_another_s_change_is_a_suggestion_and_behind_on_an_old_version(self):
        self.assertIn("suggestion", self.results(self.bohdan, self.description_input(title="Інша"))[0])
        self.results(self.olena, self.description_input(title="Нова"))
        self.assertEqual(self.results(self.bohdan, self.description_input(title="Ще")
                                      | {"version": 1})[0]["error"]["code"], "behind")

    def test_parts_added_reordered_and_a_part_that_held_records_cannot_be_dropped(self):
        change = self.description_input()
        change["parts"] = [change["parts"][0], change["parts"][1],
                           {"id": "other", "title": "Інше", "fields": [{"key": "who", "label": {"uk": "Хто", "en": "Who"}}]}]
        self.assertEqual(self.results(self.olena, change)[0], {"applied": {"version": 2}})  # deaths dropped
        parts = self.changes(since=1)["parts"]
        self.assertEqual([(p["id"], p["status"], p["review"]) for p in parts],
                         [("births", "done", "waiting"), ("marriages", "draft", "accepted"), ("other", "draft", "accepted")])
        diff = self.http.get(f"/v1/books/{self.book}/description/history").body["entries"][-1]["diff"]
        self.assertEqual([line["path"] for line in diff], ["parts.other", "parts.deaths"])
        change = self.description_input(version=2)
        change["parts"] = change["parts"][1:]
        (dropped,) = self.results(self.olena, change)
        self.assertEqual(dropped["error"]["code"], "invalid_document")
        self.assertIn("cannot be dropped", dropped["error"]["problems"][0])
        change = self.description_input(version=2)
        change["parts"].reverse()
        self.results(self.olena, change)
        diff = self.http.get(f"/v1/books/{self.book}/description/history").body["entries"][-1]["diff"]
        self.assertEqual(diff[0]["path"], "parts")
        self.assertEqual(self.results(self.olena, self.description_input(version=3))[0]["error"]["code"], "invalid_request")

    def test_a_diff_of_the_authors_has_no_e_mail_and_a_credited_author_stays(self):
        self.fake.approve(self.results(self.bohdan, self.edit(child="Пропозиція"))[0]["suggestion"])
        change = self.description_input(authors=[{"name": "Olena Example", "email": OLENA}, {"name": "Нова", "email": "nova@example.org"}])
        self.assertEqual(self.results(self.olena, change)[0], {"applied": {"version": 2}})
        authors = self.changes()["header"]["authors"]
        self.assertEqual([a["email"] for a in authors], [OLENA, "nova@example.org", BOHDAN])
        diff = self.http.get(f"/v1/books/{self.book}/description/history").body["entries"][-1]["diff"]
        self.assertNotIn("@", json.dumps(diff))
        self.assertEqual(diff[0]["path"], "authors")


class AcceptTest(FakeCase):
    def test_one_record_a_part_and_the_book(self):
        self.assertEqual(self.fake.accept(self.book, records=[R1], by=MARIA), {"revision": 2, "accepted": 1, "skipped": []})
        entry = self.entry(R1)
        self.assertEqual((entry["review"], entry["last"]["action"], entry["last"]["by"], "author" in entry),
                         ("accepted", "accepted", "Maria", False))
        self.assertEqual(entry["version"], 1)
        self.assertEqual(self.history(R1)[-1] | {"at": None, "commit": None},
                         {"at": None, "commit": None, "by": "Maria", "email": MARIA, "action": "accepted", "version": 1})
        answer = self.fake.accept(self.book, part="births")
        self.assertEqual((answer["accepted"], answer["skipped"]), (2, []))  # R2 and the waiting done
        self.assertEqual(self.changes()["parts"][0]["review"], "accepted")
        answer = self.fake.accept(self.book)
        self.assertEqual((answer["accepted"], answer["revision"]), (2, 4))  # R3 and the description
        self.assertEqual(self.changes()["progress"], {"records": 3, "accepted": 3})
        self.assertEqual(self.http.get(f"/v1/books/{self.book}").body["descriptionReview"], "accepted")
        self.assertEqual(self.fake.accept(self.book), {"revision": 4, "accepted": 0, "skipped": []})

    def test_what_changed_after_the_revision_is_skipped_and_a_named_item_not_waiting_says_its_state(self):
        self.results(self.olena, self.edit(child="Пізніше"))
        self.fake.accept(self.book, records=[R3])
        answer = self.fake.accept(self.book, records=[R1, R2, R3], statuses=["births"], description=True, revision=1)
        self.assertEqual(answer["skipped"], [{"record": R1}, {"record": R3, "review": "accepted"}, {"part": "births"}])
        self.assertEqual(answer["accepted"], 2)  # R2 and the description
        self.assertEqual(self.entry(R1)["review"], "waiting")
        with self.assertRaisesRegex(ValueError, "invalid_request"):
            self.fake.accept(self.book, records=["nowhere"])
        with self.assertRaisesRegex(ValueError, "invalid_request"):
            self.fake.accept(self.book, revision=99)

    def test_the_author_is_credited_but_the_uploader_and_a_self_accept_is_marked(self):
        self.results(self.bohdan, self.add(NEW, R1))
        self.fake.accept(self.book, records=[NEW, R1])
        self.assertEqual([a["email"] for a in self.changes()["header"]["authors"]], [OLENA, BOHDAN])
        self.fake.set_role(BOHDAN, "moderator")
        self.results(self.bohdan, self.add(NEW2, R1))
        self.fake.accept(self.book, records=[NEW2], by=BOHDAN)
        self.assertEqual(self.history(NEW2)[-1]["selfApproved"], True)
        self.assertEqual([a["email"] for a in self.changes()["header"]["authors"]], [OLENA, BOHDAN])

    def test_changes_since_gives_what_an_accept_changed(self):
        self.fake.accept(self.book, records=[R2])
        changes = self.changes(since=1)
        self.assertEqual([r["id"] for r in changes["records"]], [R2])
        self.assertNotIn("header", changes)
        self.assertNotIn("parts", changes)
        empty = self.changes(since=2)
        self.assertEqual((empty["records"], empty["revision"]), ([], 2))
        self.assertEqual(self.http.get(f"/v1/books/{self.book}/changes?since=3").status, 400)


class ApprovalTest(FakeCase):
    def test_an_approved_edit_accepts_the_record_and_credits_both(self):
        self.fake.seed(document())  # another book, so the ids are not the only ones
        (mine,) = self.results(self.bohdan, self.edit(child="Один"))
        (theirs,) = self.results(self.maria, self.edit(child="Два"))
        self.assertEqual(self.fake.approve(mine["suggestion"], note="Checked.", by=MARIA), 2)
        self.assertEqual(self.fake.suggestions[theirs["suggestion"]].status, "outdated")
        entry = self.entry(R1)
        self.assertEqual((entry["version"], entry["review"], entry["last"]["action"], entry["last"]["by"]),
                         (2, "accepted", "approved", "Maria"))
        approved = self.history(R1)[-1]
        self.assertEqual({k: approved[k] for k in ("action", "version", "suggestion", "note")},
                         {"action": "approved", "version": 2, "suggestion": mine["suggestion"], "note": "Checked."})
        self.assertEqual(approved["diff"], [{"path": "fields.child", "before": "Дунай __Володя__", "after": "Один"}])
        self.assertEqual([a["email"] for a in self.changes()["header"]["authors"]], [OLENA, BOHDAN])
        self.assertEqual(self.changes(token=self.bohdan)["suggestions"][0] | {},
                         {"id": mine["suggestion"], "kind": "edit", "record": R1, "status": "approved", "note": "Checked."})
        with self.assertRaisesRegex(ValueError, "not_waiting"):
            self.fake.approve(theirs["suggestion"])

    def test_an_approved_removal_has_two_entries_and_an_outdated_one_is_not_waiting(self):
        (remove,) = self.results(self.bohdan, {"kind": "remove", "record": R2, "version": 1})
        (edit,) = self.results(self.bohdan, self.edit(R1, child="Один"))
        self.results(self.olena, self.edit(R1, child="Її"))  # her applied change outdates it
        with self.assertRaisesRegex(ValueError, "not_waiting"):
            self.fake.approve(edit["suggestion"])
        self.fake.approve(remove["suggestion"])
        entry = self.entry(R2)
        self.assertEqual((entry["removed"], entry["review"], entry["last"]["action"]), (True, "accepted", "removed"))
        actions = [(e["action"], "diff" in e, e.get("suggestion")) for e in self.history(R2)]
        self.assertEqual(actions, [("created", False, None), ("suggested", True, remove["suggestion"]),
                                   ("approved", False, remove["suggestion"]), ("removed", True, remove["suggestion"])])

    def test_a_rejected_suggestion_is_in_the_history_and_never_the_last_line(self):
        (edit,) = self.results(self.bohdan, self.edit(child="Один"))
        self.fake.reject(edit["suggestion"], "The scan says otherwise.")
        last = self.history(R1)[-1]
        self.assertEqual((last["action"], last["suggestion"], last["note"], "diff" in last),
                         ("rejected", edit["suggestion"], "The scan says otherwise.", False))
        self.assertEqual(self.entry(R1)["last"]["action"], "created")

    def test_a_status_and_a_description_suggestion(self):
        (status,) = self.results(self.bohdan, {"kind": "status", "part": "marriages", "revision": 1, "status": "done"})
        (description,) = self.results(self.bohdan, self.description_input(title="Інша"))
        self.fake.approve(status["suggestion"])
        self.fake.approve(description["suggestion"])
        changes = self.changes()
        self.assertEqual((changes["parts"][1]["status"], changes["parts"][1]["review"]), ("done", "accepted"))
        self.assertEqual((changes["description"]["version"], changes["description"]["review"],
                          changes["header"]["title"]), (2, "accepted", "Інша"))

    def test_withdrawing(self):
        (edit,) = self.results(self.bohdan, self.edit(child="Один"))
        suggestion = edit["suggestion"]
        self.assertEqual(self.http.call("DELETE", f"/v1/suggestions/{suggestion}", token=self.olena).status, 403)
        self.assertEqual(self.http.call("DELETE", f"/v1/suggestions/{suggestion}", token=self.bohdan).status, 204)
        again = self.http.call("DELETE", f"/v1/suggestions/{suggestion}", token=self.bohdan)
        self.assertEqual((again.status, again.code), (409, "not_waiting"))
        self.assertEqual(self.http.call("DELETE", "/v1/suggestions/nowhere", token=self.bohdan).status, 404)
        self.assertEqual(self.history(R1)[-1]["action"], "withdrawn")


class WrittenAndLogTest(FakeCase):
    def log(self, query="", token=None):
        answer = self.http.get(f"/v1/books/{self.book}/log{query}", token)
        self.assertEqual(answer.status, 200, answer.body)
        return answer.body

    def test_every_line_has_the_address_and_written_is_who_wrote_the_text(self):
        (edit,) = self.results(self.bohdan, self.edit(child="Один"))
        self.fake.approve(edit["suggestion"], by=MARIA)
        entry = self.entry(R1)
        self.assertEqual(entry["last"], {"at": entry["last"]["at"], "by": "Maria", "email": MARIA, "action": "approved"})
        self.assertEqual(entry["written"], {"at": entry["last"]["at"], "by": "Bohdan", "email": BOHDAN, "action": "changed"})
        self.fake.accept(self.book, records=[R2], by=MARIA)
        other = self.entry(R2)
        self.assertEqual((other["last"]["action"], other["last"]["email"]), ("accepted", MARIA))
        self.assertEqual((other["written"]["action"], other["written"]["email"]), ("created", OLENA))
        changes = self.changes()
        self.assertEqual(changes["description"]["written"]["email"], OLENA)
        self.assertTrue(all(p["written"]["email"] == OLENA for p in changes["parts"]))
        hit = self.http.get("/v1/records?q=%D0%9E%D0%B4%D0%B8%D0%BD").body["hits"][0]
        self.assertEqual(hit["written"]["email"], BOHDAN)
        listed = self.http.get(f"/v1/books/{self.book}/records").body["records"]
        self.assertTrue(all("written" in r for r in listed))

    def test_an_approved_removal_is_written_by_its_author_and_a_rejected_done_by_the_moderator(self):
        (remove,) = self.results(self.bohdan, {"kind": "remove", "record": R2, "version": 1})
        self.fake.approve(remove["suggestion"], by=MARIA)
        entry = self.entry(R2)
        self.assertEqual((entry["last"]["by"], entry["last"]["action"]), ("Maria", "removed"))
        self.assertEqual((entry["written"]["by"], entry["written"]["email"], entry["written"]["action"]),
                         ("Bohdan", BOHDAN, "removed"))
        self.fake.reject_items(self.book, "Not yet.", statuses=["births"], by=MARIA)
        done = self.changes()["parts"][0]
        self.assertEqual((done["last"]["action"], done["written"]["action"], done["written"]["by"]),
                         ("rejected", "rejected", "Maria"))

    def test_the_log_is_every_entry_newest_first_in_pages(self):
        (edit,) = self.results(self.bohdan, self.edit(child="Один"))
        everything = self.log()
        self.assertIsNone(everything["next"])
        top = everything["entries"][0]
        self.assertEqual((top["action"], top["email"], top["item"], top["record"], top["part"], top["title"]),
                         ("suggested", BOHDAN, "record", R1, "births", "Дунай __Володя__"))
        self.assertEqual({e["item"] for e in everything["entries"]}, {"record", "status", "description"})
        status = next(e for e in everything["entries"] if e["item"] == "status")
        self.assertEqual((status["part"], "record" in status, "title" in status), ("deaths", False, False))
        self.assertEqual(everything["entries"][-1]["action"], "created")
        first = self.log("?limit=2")
        self.assertEqual(len(first["entries"]), 2)
        second = self.log(f"?limit=2&before={first['next']}")
        self.assertEqual(first["entries"] + second["entries"][:2], everything["entries"][:4])
        rest, cursor = [], first["next"]
        while cursor:
            page = self.log(f"?limit=2&before={cursor}")
            rest, cursor = rest + page["entries"], page["next"]
        self.assertEqual(first["entries"] + rest, everything["entries"])
        self.assertEqual(self.http.get(f"/v1/books/{self.book}/log?limit=0").status, 400)
        self.assertEqual(self.http.get(f"/v1/books/{self.book}/log?before=nowhere").status, 400)
        self.assertEqual(self.http.get("/v1/books/nowhere/log").status, 404)
        self.assertEqual(edit["suggestion"], top["suggestion"])

    def test_a_rejected_records_diffs_are_for_its_author_and_moderators(self):
        self.results(self.olena, self.edit(R1, child="Моє"))
        self.fake.reject_items(self.book, "No.", records=[R1], by=MARIA)
        for token, seen in ((None, False), (self.bohdan, False), (self.olena, True), (self.maria, True)):
            entries = [e for e in self.log(token=token)["entries"] if e.get("record") == R1 and e["action"] == "changed"]
            self.assertEqual([("diff" in e) for e in entries], [seen], token)


class CommitsTest(FakeCase):
    def commits(self, query="", token=None):
        answer = self.http.get(f"/v1/books/{self.book}/commits{query}", token)
        self.assertEqual(answer.status, 200, answer.body)
        return answer.body

    def commit(self, commit, query="", token=None):
        answer = self.http.get(f"/v1/books/{self.book}/commits/{commit}{query}", token)
        self.assertEqual(answer.status, 200, answer.body)
        return answer.body

    def pushed(self, message=None, token=None, *inputs):
        body = {"changes": list(inputs or [self.edit(child="Один")])} | ({} if message is None else {"message": message})
        answer = self.http.call("POST", f"/v1/books/{self.book}/changes", body, token or self.bohdan)
        self.assertEqual(answer.status, 200, answer.body)
        return answer.body

    def edit(self, record_id=R1, version=1, **fields):
        content = copy.deepcopy(next(r for p in self.http.get(f"/v1/books/{self.book}/document").body["parts"]
                                     for r in p["records"] if r["id"] == record_id))
        content["fields"].update(fields)
        return {"kind": "edit", "record": record_id, "version": version, "content": content}

    def test_publishing_made_one_commit_of_every_created_entry(self):
        [published] = self.commits()["commits"]
        self.assertEqual((published["by"], published["email"], "message" in published), ("Olena", OLENA, False))
        self.assertEqual(published["entries"], 1 + 3 + 3)  # the description, three parts, three records
        self.assertEqual(published["counts"], {"description": {"created": 1}, "status": {"created": 3},
                                               "record": {"created": 3}})
        self.assertEqual(self.history(R1)[0]["commit"], published["id"])

    def test_a_push_is_one_commit_with_its_message_trimmed_and_it_answers_its_id(self):
        answer = self.pushed("  The January births,\nread again.  ")
        [pushed, _] = self.commits()["commits"]
        self.assertEqual(answer["commit"], pushed["id"])
        self.assertEqual((pushed["message"], pushed["by"], pushed["entries"], pushed["counts"]),
                         ("The January births,\nread again.", "Bohdan", 1, {"record": {"suggested": 1}}))
        self.assertEqual(self.history(R1)[-1]["commit"], pushed["id"])

    def test_a_push_without_a_message_or_with_an_empty_one_has_none(self):
        self.pushed(None, self.bohdan, self.edit(child="Один"))
        self.pushed("  \n ", self.bohdan, self.edit(child="Два"))
        [second, first, _] = self.commits()["commits"]
        self.assertEqual(("message" in first, "message" in second), (False, False))

    def test_a_message_that_is_not_text_or_is_too_long_refuses_the_push(self):
        for message in (5, ["a"], "я" * 501, " " + "я" * 501):
            answer = self.http.call("POST", f"/v1/books/{self.book}/changes",
                                    {"changes": [self.edit(child="Один")], "message": message}, self.bohdan)
            self.assertEqual((answer.status, answer.code), (400, "invalid_request"), message)
        self.pushed("я" * 500)
        self.assertEqual(len(self.commits()["commits"]), 2)

    def test_a_push_that_writes_nothing_makes_no_commit(self):
        answer = self.pushed("Nothing.", self.bohdan)
        self.assertEqual(len(self.commits()["commits"]), 2)
        empty = self.http.call("POST", f"/v1/books/{self.book}/changes", {"changes": [], "message": "None."}, self.bohdan)
        self.assertEqual((empty.status, "commit" in empty.body), (200, False))
        refused = self.http.call("POST", f"/v1/books/{self.book}/changes",
                                 {"changes": [{"kind": "remove", "record": "nowhere", "version": 1}], "message": "No."},
                                 self.bohdan)
        self.assertEqual("commit" in refused.body, False)
        self.assertEqual(len(self.commits()["commits"]), 2)
        self.assertEqual("commit" in answer, True)

    def test_a_withdrawal_and_every_moderation_make_a_commit_each(self):
        (suggested,) = self.pushed()["results"]
        withdrawn = self.http.call("DELETE", f"/v1/suggestions/{suggested['suggestion']}", token=self.bohdan)
        self.assertEqual(withdrawn.status, 204)
        self.assertEqual(self.commits()["commits"][0]["counts"], {"record": {"withdrawn": 1}})
        (again,) = self.pushed(None, self.bohdan, self.edit(child="Два"))["results"]
        self.fake.approve(again["suggestion"], by=MARIA)
        self.assertEqual(self.commits()["commits"][0]["counts"], {"record": {"approved": 1}})
        self.fake.accept(self.book, part="births", by=MARIA)
        accepted = self.commits()["commits"][0]
        self.assertEqual((accepted["by"], accepted["counts"]), ("Maria", {"record": {"accepted": 1}, "status": {"accepted": 1}}))
        self.fake.reject_items(self.book, "No.", records=[R3], by=MARIA)
        self.assertEqual(self.commits()["commits"][0]["counts"], {"record": {"rejected": 1}})
        self.assertEqual(len(self.commits()["commits"]), 7)

    def test_an_approval_makes_one_commit_of_the_approved_and_the_outdated(self):
        (first,) = self.pushed(None, self.bohdan, self.edit(child="Один"))["results"]
        (second,) = self.pushed(None, self.maria, self.edit(child="Інше"))["results"]
        self.fake.approve(first["suggestion"], by=MARIA)
        self.assertEqual(self.commits()["commits"][0]["counts"], {"record": {"approved": 1, "outdated": 1}})
        self.assertEqual(self.fake.suggestions[second["suggestion"]].status, "outdated")

    def test_the_commits_come_newest_first_in_pages(self):
        for n in range(4):
            self.pushed(f"Push {n}", self.bohdan, self.edit(child=f"Один {n}", version=1))
        everything = self.commits()
        self.assertEqual([c.get("message") for c in everything["commits"]],
                         ["Push 3", "Push 2", "Push 1", "Push 0", None])
        self.assertIsNone(everything["next"])
        first = self.commits("?limit=2")
        second = self.commits(f"?limit=2&before={first['next']}")
        third = self.commits(f"?limit=2&before={second['next']}")
        self.assertEqual(first["commits"] + second["commits"] + third["commits"], everything["commits"])
        self.assertEqual((len(third["commits"]), third["next"]), (1, None))
        self.assertEqual(self.http.get(f"/v1/books/{self.book}/commits?limit=0").status, 400)
        self.assertEqual(self.http.get(f"/v1/books/{self.book}/commits?before=nowhere").status, 400)
        self.assertEqual(self.http.get("/v1/books/nowhere/commits").status, 404)

    def test_one_commit_gives_its_entries_oldest_first_in_pages(self):
        [published] = self.commits()["commits"]
        everything = self.commit(published["id"])
        self.assertEqual(everything["commit"], published)
        self.assertEqual((len(everything["entries"]), everything["entries"][0]["item"], everything["next"]),
                         (7, "description", None))
        self.assertTrue(all(e["commit"] == published["id"] for e in everything["entries"]))
        self.assertEqual(everything["entries"][1]["item"], "status")
        self.assertEqual(everything["entries"][1]["part"], "births")
        first = self.commit(published["id"], "?limit=3")
        self.assertEqual(first["commit"], published)
        second = self.commit(published["id"], f"?limit=3&cursor={first['next']}")
        third = self.commit(published["id"], f"?limit=3&cursor={second['next']}")
        self.assertEqual(first["entries"] + second["entries"] + third["entries"], everything["entries"])
        self.assertIsNone(third["next"])
        self.assertEqual(self.http.get(f"/v1/books/{self.book}/commits/{published['id']}?cursor=nowhere").status, 400)

    def test_a_commit_of_another_book_or_none_is_not_found(self):
        [published] = self.commits()["commits"]
        other = self.http.call("POST", "/v1/books", document(), self.olena).body["id"]
        for book, commit in ((self.book, "nowhere"), (other, published["id"]), ("nowhere", published["id"])):
            answer = self.http.get(f"/v1/books/{book}/commits/{commit}")
            self.assertEqual((answer.status, answer.code), (404, "not_found"), (book, commit))

    def test_a_rejected_records_diffs_in_a_commit_are_for_its_author_and_moderators(self):
        self.pushed(None, self.olena, self.edit(R1, child="Моє"))
        self.fake.reject_items(self.book, "No.", records=[R1], by=MARIA)
        pushed = self.commits()["commits"][1]
        for token, seen in ((None, False), (self.bohdan, False), (self.olena, True), (self.maria, True)):
            entries = [e for e in self.commit(pushed["id"], token=token)["entries"] if e["action"] == "changed"]
            self.assertEqual([("diff" in e) for e in entries], [seen], token)

    def history(self, record_id):
        return self.http.get(f"/v1/books/{self.book}/records/{record_id}/history").body["entries"]


class RemovedBookTest(FakeCase):
    def test_every_request_naming_it_answers_410_with_the_note(self):
        (edit,) = self.results(self.bohdan, self.edit(child="Один"))
        self.fake.remove_book(self.book, "A second upload.")
        for method, path in (("GET", ""), ("GET", "/document"), ("GET", "/changes?since=0"), ("GET", "/records"),
                             ("GET", f"/records/{R1}/history"), ("GET", "/parts/births/history"),
                             ("GET", "/description/history"), ("GET", "/commits"), ("POST", "/changes")):
            answer = self.http.call(method, f"/v1/books/{self.book}{path}",
                                    {"changes": []} if method == "POST" else None, self.olena)
            self.assertEqual((answer.status, answer.code, answer.body["error"]["note"]),
                             (410, "book_removed", "A second upload."), path)
        self.assertEqual(self.http.get("/v1/books").body["books"], [])
        self.assertEqual(self.fake.suggestions[edit["suggestion"]].status, "outdated")
        withdraw = self.http.call("DELETE", f"/v1/suggestions/{edit['suggestion']}", token=self.bohdan)
        self.assertEqual((withdraw.status, withdraw.code), (409, "not_waiting"))
        self.assertEqual(self.http.get("/v1/records?q=дунай").body["hits"], [])

    def test_a_book_in_which_anything_was_accepted_cannot_be_removed(self):
        self.fake.accept(self.book, records=[R1])
        with self.assertRaisesRegex(ValueError, "forbidden"):
            self.fake.remove_book(self.book, "No.")
        other = self.fake.seed(document(), uploader=BOHDAN)
        self.fake.reject_items(other, "No.", statuses=["births"])  # a draft a reject leaves is no acceptance
        self.fake.remove_book(other, "Junk.")


class RecordSearchTest(FakeCase):
    def search(self, q, **more):
        query = urllib.parse.urlencode({"q": q, **more})
        return self.http.get(f"/v1/records?{query}")

    def test_a_hit_and_its_shape(self):
        answer = self.search("дунай вол")
        self.assertEqual(answer.status, 200)
        (hit,) = answer.body["hits"]
        self.assertEqual(hit["book"], {"id": self.book, "title": "Тестова книга", "place": "Домоткань", "yearFrom": 1946,
                                       "yearTo": 1946, "archive": document()["archive"]})
        self.assertEqual(hit["part"], {"id": "births", "title": "Народження"})
        self.assertEqual(hit["record"], {"id": R1, "type": "birth", "year": 1946, "no": "1", "date": "11.01.1946"})
        self.assertEqual(hit["values"], [{"key": "child", "label": {"uk": "Дитина", "en": "Child"}, "value": "Дунай __Володя__"},
                                         {"key": "notes", "label": {"uk": "Примітки", "en": "Notes"}, "value": "~~Сират~~ [unreadable]"}])
        self.assertEqual((hit["review"], hit["last"]["action"]), ("waiting", "created"))
        self.assertIsNone(answer.body["next"])

    def test_the_fold_word_starts_and_doubt_marks(self):
        for q, found in (("ВОЛОДЯ", [R1]), ("олодя", []), ("сират", [R1]), ("unreadable", []), ("Віктор", [R2]),
                         ("Викторъ", [R2]), ("Анна бугай", [R3]), ("Йван", [R3]), ("Іванъ", [R3]), ("дунай петро", [])):
            self.assertEqual([h["record"]["id"] for h in self.search(q).body["hits"]], found, q)

    def test_rejected_and_removed_records_are_not_found_and_book_narrows(self):
        self.fake.reject_items(self.book, "No.", records=[R1])
        self.results(self.olena, {"kind": "remove", "record": R2, "version": 1})
        self.assertEqual(self.search("дунай").body["hits"], [])
        self.assertEqual(self.search("стадник").body["hits"], [])
        other = self.fake.seed(document())
        self.assertEqual([h["book"]["id"] for h in self.search("бугай").body["hits"]], [other, self.book])
        self.assertEqual([h["book"]["id"] for h in self.search("бугай", book=other).body["hits"]], [other])
        self.assertEqual(self.search("бугай", book="nowhere").body["hits"], [])

    def test_twenty_a_page_and_at_most_two_hundred(self):
        self.results(self.olena, *[self.add(f"many{n:04}", None, child=f"Петренко {n}") for n in range(230)])
        answer, seen = self.search("петренко"), 0
        while True:
            self.assertLessEqual(len(answer.body["hits"]), 20)
            seen += len(answer.body["hits"])
            if answer.body["next"] is None:
                break
            answer = self.search("петренко", cursor=answer.body["next"])
        self.assertEqual(seen, 200)

    def test_a_query_that_cannot_be_asked(self):
        for q in ("", "a", "x" * 101, "a b c", " ".join(f"w{n}" for n in range(9))):
            answer = self.search(q)
            self.assertEqual((answer.status, answer.code), (400, "invalid_request"), q)
        self.assertEqual(self.http.get("/v1/records").status, 400)
        self.assertEqual(self.search("дунай", cursor="bad").status, 400)


def variant(years=None, **header):
    """document() with these keys of the header changed (a key `None` is taken out) and, for `years`
    (yearFrom, yearTo), the years of the book, of its parts and of its records moved into them."""
    book = document()
    for key, value in header.items():
        if value is None:
            book.pop(key, None)
        else:
            book[key] = value
    if years:
        book["yearFrom"], book["yearTo"] = years
        for part in book["parts"]:
            part.pop("yearFrom", None)
            part.pop("yearTo", None)
            for found in part["records"]:
                if "year" in found:
                    found["year"] = years[0]
    return book


class BookSearchTest(FakeCase):
    """`GET /v1/books` as PROTOCOL.md's "Book search" and the table of parameters have it."""

    def search(self, **query):
        answer = self.http.get("/v1/books?" + urllib.parse.urlencode(query, quote_via=urllib.parse.quote))
        self.assertEqual(answer.status, 200, answer.body)
        return [b["id"] for b in answer.body["books"]]

    def test_every_term_must_be_in_the_book_whatever_the_case(self):
        self.assertEqual(self.search(q="ТЕСТОВА домоткань"), [self.book])
        self.assertEqual(self.search(q="  метрична  "), [])
        self.assertEqual(self.search(q="книга перевірок"), [self.book])  # the title and the description
        self.assertEqual(self.search(q="тестова нічого"), [])
        self.assertEqual(self.search(q="книга для перевірок"), [self.book])
        self.assertEqual(self.search(q="  "), [self.book])

    def test_the_archive_name_and_the_archive_reference_are_found_as_text(self):
        numbers = self.fake.seed(variant(archive={"name": "ДАКО", "fonds": "193", "inventory": "2", "file": "187"}))
        whole = self.fake.seed(variant(archive={"name": "Інший архів", "fonds": "88/689/0/-/19"}))
        for q, found in (("193-2-187", [numbers]), ("193-2", [numbers]), ("88/689", [whole]), ("88/689/0/-/19", [whole]),
                         ("Р-6508", [self.book]), ("р-6508-14-164", [self.book]), ("дако", [numbers]),
                         ("193-2-187 дако", [numbers]), ("193 4", []), ("інший 88/689", [whole]), ("14-164", [self.book])):
            self.assertEqual(self.search(q=q), found, q)

    def test_a_term_with_no_digit_is_found_by_words_that_fit_at_the_match(self):
        close = self.fake.seed(variant(title="Бугаєнко, записи", place="Кам'янське", description="Іванъ і Марія"))
        self.assertEqual(self.search(q="бугай"), [])
        self.assertEqual(self.search(q="бугай", match="100"), [])
        self.assertEqual(self.search(q="бугай", match="90"), [close])
        self.assertEqual(self.search(q="Бугай запис"), [])
        self.assertEqual(self.search(q="Бугай запис", match="90"), [close])
        self.assertEqual(self.search(q="иван марія"), [close])  # the fold: «Иван» is «Іванъ»
        self.assertEqual(self.search(q="кам'янськ"), [close])
        self.assertEqual(self.search(q="бугай", match="75"), [close])
        self.assertEqual(self.search(q="бугай", match="50"), [close])
        self.assertEqual(self.search(q="багай", match="30"), [])  # the first two letters are never changed

    def test_a_term_with_a_digit_is_found_as_typed_only(self):
        self.fake.seed(variant(title="Книга 1947"))
        self.assertEqual(self.search(q="1946", match="30"), [])
        self.assertEqual(len(self.search(q="1947", match="30")), 1)
        self.assertEqual(self.search(q="книг 1946", match="30"), [])
        self.assertEqual(len(self.search(q="книг 1947", match="30")), 1)

    def test_the_place_the_years_the_archive_and_the_reference_narrow_it(self):
        full = {"name": "ДАДнО", "fonds": "Р-6508", "inventory": "14", "file": "164"}
        other = self.fake.seed(variant(years=(1900, 1910), place="Кам'янське, повіт",
                                       archive={"name": "ДАКО", "fonds": "193", "inventory": "2", "file": "187"}))
        named = self.fake.seed(variant(archive={"name": "ДАБО"}))
        none = self.fake.seed(variant(archive=None))
        everything = [none, named, other, self.book]
        self.assertEqual(self.search(), everything)
        for query, found in ((dict(place="КАМ'ЯНСЬКЕ"), [other]), (dict(place="  ДОМОТ "), [none, named, self.book]),
                             (dict(place="камянське"), [other]), (dict(place="повіт"), [other]), (dict(place="nowhere"), []),
                             (dict(yearFrom="1946"), [none, named, self.book]), (dict(yearFrom="1947"), []),
                             (dict(yearFrom="1910"), everything), (dict(yearFrom="1911"), [none, named, self.book]),
                             (dict(yearFrom="1911", yearTo="1945"), []), (dict(yearTo="1899"), []), (dict(yearTo="1900"), [other]),
                             (dict(yearTo="1945"), [other]), (dict(yearFrom="1905", yearTo="1950"), everything),
                             (dict(yearFrom="1911", yearTo="1946"), [none, named, self.book]),
                             (dict(archive="ДАБО"), [named]), (dict(archive="дабо"), []), (dict(archive="ДАДнО"), []),
                             (dict(archive="ДАКО"), []),  # its fonds, inventory and file left out: only an archive with none
                             (dict(archive="ДАКО", fonds="193", inventory="2", file="187"), [other]),
                             (dict(archive="ДАДнО", fonds="Р-6508", inventory="14", file="164"), [self.book]),
                             (dict(archive="ДАКО", fonds="193"), []), (dict(fonds="193"), everything),
                             (dict(reference="193-2"), [other]), (dict(reference="Р-6508-14"), [self.book]),
                             (dict(reference="р-6508"), [self.book]), (dict(reference="-"), [other, self.book]),
                             (dict(reference="ДАБО"), []),
                             (dict(place="камянське", yearFrom="1946"), []),
                             (dict(q="тестова", reference="164", **{"archive": "ДАДнО", **{k: v for k, v in full.items() if k != "name"}}),
                              [self.book]),
                             (dict(place="", archive="", reference=" ", yearFrom="", yearTo=""), everything)):
            self.assertEqual(self.search(**query), found, query)

    def test_the_archive_name_narrows_by_the_name_whatever_the_reference(self):
        other = self.fake.seed(variant(archive={"name": "ДАКО", "fonds": "193", "inventory": "2", "file": "187"}))
        named = self.fake.seed(variant(archive={"name": "ДАБО"}))
        none = self.fake.seed(variant(archive=None))
        for query, found in ((dict(archiveName="ДАДнО"), [self.book]), (dict(archiveName=" ДАКО "), [other]),
                             (dict(archiveName="ДАБО"), [named]), (dict(archiveName="дако"), []), (dict(archiveName="ДА"), []),
                             (dict(archiveName=""), [none, named, other, self.book]),
                             (dict(archiveName="ДАКО", reference="164"), []), (dict(archiveName="ДАДнО", reference="164"), [self.book]),
                             (dict(archiveName="ДАКО", archive="ДАКО"), []),  # the duplicate check wants its fonds, inventory and file
                             (dict(archiveName="ДАКО", archive="ДАКО", fonds="193", inventory="2", file="187"), [other]),
                             (dict(archiveName="ДАБО", archive="ДАДнО", fonds="Р-6508", inventory="14", file="164"), [])):
            self.assertEqual(self.search(**query), found, query)

    def test_a_book_with_one_of_its_years_is_open_on_the_other_side_and_one_with_none_is_in_no_range(self):
        from_only = self.seed_with_years(1940, None)
        to_only = self.seed_with_years(None, 1900)
        neither = self.seed_with_years(None, None)
        for query, found in ((dict(yearTo="1946"), [to_only, from_only, self.book]), (dict(yearFrom="1950"), [from_only]),
                             (dict(yearTo="1939"), [to_only]), (dict(yearFrom="1901", yearTo="1939"), []),
                             (dict(yearFrom="1"), [to_only, from_only, self.book]), (dict(yearTo="9999"), [to_only, from_only, self.book]),
                             (dict(), [neither, to_only, from_only, self.book])):
            self.assertEqual(self.search(**query), found, query)

    def test_a_filter_and_a_text_must_both_hold_and_a_match_is_given_to_the_text_only(self):
        close = self.fake.seed(variant(title="Бугаєнко", place="Кам'янське"))
        self.assertEqual(self.search(q="бугай", match="90", place="домоткань"), [])
        self.assertEqual(self.search(q="бугай", match="90", place="кам'янс"), [close])
        self.assertEqual(self.search(q="бугай", match="90", place="кам'янс", yearFrom="1947"), [])

    def test_a_value_the_protocol_does_not_take(self):
        for query in (dict(match="60"), dict(match="abc"), dict(match="9 0"), dict(yearFrom="0"), dict(yearFrom="10000"),
                      dict(yearTo="abc"), dict(yearFrom="19.5"), dict(yearTo="-5"), dict(q="а" * 201),
                      dict(place="а" * 201), dict(archiveName="а" * 201), dict(reference="а" * 201), dict(place=" " + "а" * 201)):
            answer = self.http.get("/v1/books?" + urllib.parse.urlencode(query))
            self.assertEqual((answer.status, answer.code), (400, "invalid_request"), query)
        for name in ("q", "place", "archiveName", "reference"):
            self.assertEqual(self.http.get(f"/v1/books?{name}=" + "а" * 200).status, 200, name)
            self.assertEqual(self.http.get(f"/v1/books?{name}=%20" + "а" * 200 + "%20").status, 200, name)

    def test_it_speaks_protocol_1_2(self):
        self.assertEqual(self.http.get("/v1").body["protocol"], "1.2")


class RecordFiltersTest(FakeCase):
    """`GET /v1/records` as PROTOCOL.md's table of parameters has it, with `match` and the filters."""

    def search(self, q, **query):
        answer = self.http.get("/v1/records?" + urllib.parse.urlencode({"q": q, **query}, quote_via=urllib.parse.quote))
        self.assertEqual(answer.status, 200, answer.body)
        return [(h["book"]["id"], h["record"]["id"]) for h in answer.body["hits"]]

    def test_the_words_fit_at_the_match(self):
        self.assertEqual(self.search("дунаю"), [])
        self.assertEqual(self.search("дунаю", match="100"), [])
        self.assertEqual(self.search("дунаю", match="90"), [(self.book, R1)])
        self.assertEqual(self.search("дунаю володи", match="90"), [(self.book, R1)])
        self.assertEqual(self.search("дунаю віктор", match="30"), [])  # no record has both
        self.assertEqual(self.search("дунай бугай", match="30"), [])
        self.assertEqual(self.search("дануй", match="30"), [])  # the first two letters are never changed
        self.assertEqual(self.search("стаонк", match="30"), [(self.book, R2)])
        self.assertEqual(self.search("1946", match="30"), [])  # no value has a number

    def test_the_types_with_other_for_the_rest(self):
        book = variant()
        book["parts"][1]["records"][0]["type"] = "marriage"
        marriage = self.fake.seed(book)
        self.assertEqual(self.search("дунай", type="birth"), [(marriage, R1), (self.book, R1)])
        self.assertEqual(self.search("дунай", type="death"), [])
        self.assertEqual(self.search("дунай", type="other"), [])
        self.assertEqual(self.search("бугай"), [(marriage, R3), (self.book, R3)])
        self.assertEqual(self.search("бугай", type="marriage"), [(marriage, R3)])
        self.assertEqual(self.search("бугай", type="other"), [(self.book, R3)])  # a record with no type is `other`
        self.assertEqual(self.search("бугай", type="marriage,other"), [(marriage, R3), (self.book, R3)])
        self.assertEqual(self.search("бугай", type="death,birth"), [])
        self.assertEqual(self.search("бугай", type=""), [(marriage, R3), (self.book, R3)])

    def test_the_years_take_the_record_s_year_and_else_its_book_s(self):
        old = self.fake.seed(variant(years=(1900, 1910)))
        for query, found in ((dict(yearFrom="1946"), [(self.book, R1), (self.book, R3)]),
                             (dict(yearFrom="1947"), []), (dict(yearTo="1946"), [(old, R1), (old, R3), (self.book, R1), (self.book, R3)]),
                             (dict(yearTo="1900"), [(old, R1), (old, R3)]), (dict(yearTo="1899"), []),
                             (dict(yearFrom="1906", yearTo="1950"), [(old, R3), (self.book, R1), (self.book, R3)]),
                             (dict(yearFrom="1900", yearTo="1900"), [(old, R1), (old, R3)])):
            both = self.search("дунай", **query) + self.search("бугай", **query)
            expected = [hit for hit in found if hit[1] == R1] + [hit for hit in found if hit[1] == R3]
            self.assertEqual(both, expected, query)

    def test_the_book_filters_are_those_of_the_book_search(self):
        other = self.fake.seed(variant(place="Кам'янське", archive={"name": "ДАКО", "fonds": "193", "inventory": "2", "file": "187"}))
        named = self.fake.seed(variant(place="Арциз", archive={"name": "ДАБО"}))
        for query, found in ((dict(place="камянське"), [(other, R3)]), (dict(place="домоткань"), [(self.book, R3)]),
                             (dict(place="арциз"), [(named, R3)]), (dict(archiveName="ДАБО"), [(named, R3)]),
                             (dict(archiveName="ДАКО"), [(other, R3)]),  # by its name, whatever its fonds, inventory and file
                             (dict(archiveName="ДАДнО"), [(self.book, R3)]), (dict(archiveName=" ДАДнО "), [(self.book, R3)]),
                             (dict(archiveName="дабо"), []), (dict(archiveName="ДАКО", reference="164"), []),
                             (dict(archive="ДАБО"), [(named, R3), (other, R3), (self.book, R3)]),  # `archive` is not read here
                             (dict(reference="193-2"), [(other, R3)]),
                             (dict(reference="Р-6508"), [(self.book, R3)]), (dict(reference="ДАБО"), []),
                             (dict(reference="-"), [(other, R3), (self.book, R3)]), (dict(place="арциз", reference="1"), []),
                             (dict(book=other), [(other, R3)]), (dict(book=other, place="арциз"), [])):
            self.assertEqual(self.search("бугай", **query), found, query)

    def test_an_empty_year_is_no_filter(self):
        self.assertEqual(self.search("дунай", yearFrom="", yearTo=""), [(self.book, R1)])
        self.assertEqual(self.search("дунай", yearFrom=" ", yearTo="1946"), [(self.book, R1)])
        self.assertEqual(self.search("дунай", yearFrom="1947", yearTo=""), [])

    def test_a_record_with_no_year_goes_by_the_years_of_its_book_which_may_have_one(self):
        from_only = self.seed_with_years(1940, None)
        neither = self.seed_with_years(None, None)
        self.assertEqual(self.search("бугай", yearFrom="2000"), [(from_only, R3)])
        self.assertEqual(self.search("бугай", yearTo="1939"), [])
        self.assertEqual(self.search("бугай", yearTo="1946"), [(from_only, R3), (self.book, R3)])
        self.assertEqual(self.search("бугай"), [(neither, R3), (from_only, R3), (self.book, R3)])
        self.assertEqual(self.search("дунай", yearFrom="1946", yearTo="1946"), [(neither, R1), (from_only, R1), (self.book, R1)])

    def test_a_value_the_protocol_does_not_take(self):
        for query in (dict(match="60"), dict(match="x"), dict(type="baptism"), dict(type="birth,"), dict(type="Birth"),
                      dict(yearFrom="0"), dict(yearTo="10000"), dict(yearFrom="abc"), dict(place="а" * 201),
                      dict(archiveName="а" * 201), dict(reference="а" * 201)):
            answer = self.http.get("/v1/records?" + urllib.parse.urlencode({"q": "дунай", **query}))
            self.assertEqual((answer.status, answer.code), (400, "invalid_request"), query)
        for name in ("place", "archiveName", "reference"):
            self.assertEqual(self.http.get(f"/v1/records?q=%D0%B4%D1%83%D0%BD%D0%B0%D0%B9&{name}=" + "а" * 200).status, 200, name)


class PlacesAndArchivesTest(FakeCase):
    def test_each_place_with_its_books_the_most_first_then_by_the_text(self):
        for place in ("Кам'янське", "Кам'янське", "Кам'янське", "Арциз", "Арциз", "Яблуневе", "Бориспіль"):
            self.fake.seed(variant(place=place))
        self.assertEqual(self.http.get("/v1/places").body, {"places": [
            {"place": "Кам'янське", "books": 3}, {"place": "Арциз", "books": 2}, {"place": "Бориспіль", "books": 1},
            {"place": "Домоткань", "books": 1}, {"place": "Яблуневе", "books": 1}]})

    def test_a_text_the_place_must_contain_both_folded(self):
        for place in ("Кам'янське", "Кам'янське, повіт", "Арциз"):
            self.fake.seed(variant(place=place))
        for q, found in (("камянське", ["Кам'янське", "Кам'янське, повіт"]), (" ЦИЗ ", ["Арциз"]), ("повіт", ["Кам'янське, повіт"]),
                         ("nowhere", []), ("", ["Арциз", "Домоткань", "Кам'янське", "Кам'янське, повіт"])):
            answer = self.http.get("/v1/places?" + urllib.parse.urlencode({"q": q}, quote_via=urllib.parse.quote))
            self.assertEqual(sorted(p["place"] for p in answer.body["places"]), sorted(found), q)

    def test_two_spellings_are_two_places_and_at_most_twenty_are_given(self):
        for n in range(25):
            self.fake.seed(variant(place=f"Село {n:02}"))
        self.fake.seed(variant(place="Домоткань."))
        answer = self.http.get("/v1/places").body["places"]
        self.assertEqual(len(answer), 20)
        self.assertEqual(answer[0], {"place": "Домоткань", "books": 1})
        self.assertEqual([p["place"] for p in self.http.get("/v1/places?q=" + urllib.parse.quote("домоткань")).body["places"]],
                         ["Домоткань", "Домоткань."])

    def test_a_text_of_more_than_200_characters_is_refused(self):
        answer = self.http.get("/v1/places?q=" + "а" * 201)
        self.assertEqual((answer.status, answer.code), (400, "invalid_request"))
        self.assertEqual(self.http.get("/v1/places?q=" + "а" * 200).status, 200)
        self.assertEqual(self.http.get("/v1/places?q=%20" + "а" * 200 + "%20").status, 200)

    def test_a_removed_book_is_not_counted(self):
        other = self.fake.seed(variant(place="Арциз"))
        self.fake.remove_book(other, "Junk.")
        self.assertEqual(self.http.get("/v1/places?q=" + urllib.parse.quote("арциз")).body, {"places": []})
        self.assertEqual(self.http.get("/v1/archives").body, {"archives": [{"name": "ДАДнО", "books": 1}]})

    def test_each_archive_with_its_books_the_most_first_then_by_the_name(self):
        for name in ("ДАКО", "ДАКО", "ДАКО", "ДАХмО", "ДАДнО"):
            self.fake.seed(variant(archive={"name": name, "fonds": "1"}))
        self.fake.seed(variant(archive=None))
        self.assertEqual(self.http.get("/v1/archives").body, {"archives": [
            {"name": "ДАКО", "books": 3}, {"name": "ДАДнО", "books": 2}, {"name": "ДАХмО", "books": 1}]})

    def test_at_most_two_hundred_archives_are_given(self):
        for n in range(201):
            self.fake.seed(variant(archive={"name": f"Архів {n:03}"}))
        answer = self.http.get("/v1/archives").body["archives"]
        self.assertEqual((len(answer), answer[0], answer[-1]), (200, {"name": "Архів 000", "books": 1}, {"name": "Архів 199", "books": 1}))


class BookRecordsTest(FakeCase):
    def test_by_review_and_part_a_page_at_a_time(self):
        self.fake.accept(self.book, records=[R2])
        self.fake.page_size = 2
        path = f"/v1/books/{self.book}/records"
        first = self.http.get(path).body
        self.assertEqual(([r["id"] for r in first["records"]], first["revision"]), ([R1, R2], 2))
        second = self.http.get(path + "?cursor=" + first["next"]).body
        self.assertEqual(([r["id"] for r in second["records"]], second["next"]), ([R3], None))
        self.assertEqual([r["id"] for r in self.http.get(path + "?review=accepted").body["records"]], [R2])
        self.assertEqual([r["id"] for r in self.http.get(path + "?review=waiting&part=marriages").body["records"]], [R3])
        for bad in ("?review=other", "?part=nope", "?cursor=bad"):
            self.assertEqual(self.http.get(path + bad).status, 400, bad)


class AccountsTest(FakeCase):
    def test_an_author_id_is_the_account_id_and_no_answer_has_an_e_mail_but_a_document_s_authors(self):
        self.results(self.bohdan, self.add(NEW, R1), self.edit(R1, child="Інше"))
        self.fake.reject_items(self.book, "No.", records=[R2])
        bohdan = self.account_of(self.bohdan)["id"]
        self.assertEqual(bohdan, self.fake.account_id(BOHDAN))
        self.assertEqual(self.entry(NEW)["author"], {"id": bohdan, "name": "Bohdan"})
        listed = self.http.get(f"/v1/books/{self.book}/records?review=waiting").body["records"]
        self.assertEqual(next(r for r in listed if r["id"] == NEW)["author"]["id"], bohdan)
        self.assertEqual(self.changes()["description"]["author"]["id"], self.account_of(self.olena)["id"])
        answers = [self.changes(token=t) for t in (self.olena, self.bohdan, self.maria)]
        answers += [self.http.get(p, self.olena).body for p in (
            f"/v1/books/{self.book}", "/v1/books", f"/v1/books/{self.book}/records?review=rejected",
            f"/v1/books/{self.book}/records/{R1}/history", f"/v1/books/{self.book}/parts/births/history",
            f"/v1/books/{self.book}/description/history", "/v1/records?q=дунай", "/v1/account")]
        for answer in answers:
            if "header" in answer:
                answer = dict(answer, header={k: v for k, v in answer["header"].items() if k != "authors"})
            self.assertNotIn("@", json.dumps(self.without_lines(answer), ensure_ascii=False))

    @classmethod
    def without_lines(cls, value):
        """`value` without the `email` of a history entry, a last line or a `written` line: the one
        place an address is given, beside the account's own."""
        if isinstance(value, dict):
            return {k: cls.without_lines(v) for k, v in value.items() if k != "email"}
        if isinstance(value, list):
            return [cls.without_lines(v) for v in value]
        return value

    def test_account_id_of_an_unknown_address(self):
        with self.assertRaises(KeyError):
            self.fake.account_id("nobody@example.org")


class SwitchesTest(FakeCase):
    def test_throttle_answers_one_push_429_with_retry_after_and_stores_nothing(self):
        self.fake.throttle(120)
        answer = self.http.call("POST", f"/v1/books/{self.book}/changes", {"changes": [self.edit(child="Один")]}, self.olena)
        self.assertEqual((answer.status, answer.code, answer.headers["Retry-After"]), (429, "too_many_requests", "120"))
        self.assertEqual(self.entry(R1)["version"], 1)
        self.assertEqual(self.results(self.olena, self.edit(child="Один")), [{"applied": {"version": 2}}])

    def test_the_switches_kept(self):
        self.fake.fail_next(503)
        self.assertEqual(self.http.get("/v1").status, 503)
        self.assertEqual(self.http.get("/v1").body["protocol"], "1.2")
        self.fake.expire(self.olena)
        self.assertEqual(self.http.get("/v1/account", self.olena).status, 401)
        self.assertEqual(self.fake.document_bytes(self.book).decode()[-2:], "}\n")
        self.assertEqual(self.fake.requests[-1]["path"], "/v1/account")

    def test_a_method_the_protocol_does_not_list_is_not_found(self):
        for method in ("PATCH", "OPTIONS"):
            answer = self.http.call(method, "/v1/books")
            self.assertEqual((answer.status, answer.code), (404, "not_found"), method)
        request = urllib.request.Request(self.http.address + "/v1/books", method="HEAD")
        with urllib.request.urlopen(request, timeout=5) as answer:
            self.assertEqual((answer.status, answer.read()), (200, b""))

    def test_it_is_a_context_manager_and_its_address_is_local(self):
        with FakeRepository() as fake:
            self.assertRegex(fake.address, r"^http://127\.0\.0\.1:\d+$")
            self.assertEqual(Client(fake.address).get("/v1").body["protocol"], "1.2")
        with self.assertRaises(Exception):
            urllib.request.urlopen(fake.address + "/v1", timeout=1)


if __name__ == "__main__":
    unittest.main()


class RulesAndMessagesTest(FakeCase):
    def test_the_rules_are_a_page_for_people(self):
        answer = self.http.get("/v1/rules")
        self.assertEqual((answer.status, answer.headers["Content-Type"]), (200, "text/html; charset=utf-8"))
        self.assertEqual(answer.body, self.fake.rules_page)

    def test_the_messages_come_newest_first_and_a_message_taken_back_is_gone(self):
        self.assertEqual(self.http.get("/v1/messages").body, {"messages": []})
        first = self.fake.send_message("Maintenance", "On Saturday.\nReading works.", important=True)
        second = self.fake.send_message("News", "A new release.")
        messages = self.http.get("/v1/messages").body["messages"]
        self.assertEqual([m["id"] for m in messages], [second, first])
        self.assertEqual(messages[1], {"id": first, "at": messages[1]["at"], "by": "Admin", "title": "Maintenance",
                                       "text": "On Saturday.\nReading works.", "important": True})
        self.assertNotIn("important", messages[0])
        self.assertRegex(messages[0]["at"], r"^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$")
        self.fake.take_back_message(first)
        self.assertEqual([m["id"] for m in self.http.get("/v1/messages").body["messages"]], [second])

    def test_only_the_twenty_newest_are_served(self):
        ids = [self.fake.send_message(f"Message {n}", "Text") for n in range(25)]
        self.assertEqual([m["id"] for m in self.http.get("/v1/messages").body["messages"]], ids[:4:-1])

    def test_a_first_sign_in_requires_rules_even_at_the_admin_address(self):
        for email, role in (("new@example.org", "contributor"), (self.fake.admin_email, "admin")):
            with self.subTest(role=role):
                self.http.call("POST", "/v1/auth/code", {"email": email})
                body = {"email": email, "code": self.fake.code_for(email), "name": "New account"}
                for rules in ({}, {"rules": False}, {"rules": 1}, {"rules": "true"}):
                    answer = self.http.call("POST", "/v1/auth/session", body | rules)
                    self.assertEqual((answer.status, answer.code), (422, "rules_required"), rules)
                    self.assertNotIn(email, self.fake.rules_confirmed)
                    with self.assertRaises(KeyError):
                        self.fake.account_id(email)
                answer = self.http.call("POST", "/v1/auth/session", body | {"rules": True})
                self.assertEqual(answer.status, 200)
                self.assertEqual(answer.body["account"]["role"], role)
                self.assertRegex(self.fake.rules_confirmed[email], r"^\d{4}-")

    def test_a_returning_contributor_must_confirm_again_regardless_of_a_claimed_role(self):
        confirmed = self.fake.rules_confirmed[OLENA]
        self.http.call("POST", "/v1/auth/code", {"email": OLENA})
        body = {"email": OLENA, "code": self.fake.code_for(OLENA)}
        for fields in ({}, {"role": "admin", "rules": False}, {"role": "moderator"}):
            answer = self.http.call("POST", "/v1/auth/session", body | fields)
            self.assertEqual((answer.status, answer.code), (422, "rules_required"), fields)
            self.assertEqual(self.fake.rules_confirmed[OLENA], confirmed)
        answer = self.http.call("POST", "/v1/auth/session", body | {"rules": True})
        self.assertEqual(answer.status, 200)
        self.assertGreater(self.fake.rules_confirmed[OLENA], confirmed)

    def test_an_existing_moderator_or_admin_can_sign_in_without_recording_unconfirmed_rules(self):
        self.sign_in(self.fake.admin_email, "Admin")
        for email, role in ((MARIA, "moderator"), (self.fake.admin_email, "admin")):
            with self.subTest(role=role):
                del self.fake.rules_confirmed[email]
                confirmed = None
                for rules in ({}, {"rules": False}, {"rules": True}, {}):
                    self.http.call("POST", "/v1/auth/code", {"email": email})
                    answer = self.http.call("POST", "/v1/auth/session",
                                            {"email": email, "code": self.fake.code_for(email)} | rules)
                    self.assertEqual(answer.status, 200)
                    self.assertEqual(answer.body["account"]["role"], role)
                    if rules.get("rules") is True:
                        confirmed = self.fake.rules_confirmed[email]
                        self.assertRegex(confirmed, r"^\d{4}-")
                    elif confirmed is None:
                        self.assertNotIn(email, self.fake.rules_confirmed)
                    else:
                        self.assertEqual(self.fake.rules_confirmed[email], confirmed)


class PlacementTest(FakeCase):
    """An add or a move goes right after the record named, before any record that followed it;
    `after: null` is first in the part, every time."""

    def test_an_add_of_a_later_push_goes_before_an_earlier_one_after_the_same_record(self):
        self.results(self.bohdan, self.add(NEW, R1))
        self.results(self.bohdan, self.add(NEW2, R1))
        self.assertEqual(self.order(), [R1, NEW2, NEW, R2])

    def test_a_move_after_a_record_goes_before_an_add_placed_there_by_the_same_push(self):
        self.results(self.olena, self.add(NEW, R1), self.edit(R2) | {"part": "births", "after": R1})
        self.assertEqual(self.order(), [R1, R2, NEW])

    def test_after_null_is_first_every_time(self):
        self.results(self.bohdan, self.add(NEW, None))
        self.results(self.bohdan, self.add(NEW2, None))
        self.assertEqual(self.order(), [NEW2, NEW, R1, R2])
        self.results(self.bohdan, self.add(NEW3, None), {"kind": "edit", "record": NEW, "version": 1,
                                                         "content": self.content(NEW), "part": "births", "after": None})
        self.assertEqual(self.order(), [NEW, NEW3, NEW2, R1, R2])


class StatusInAPushTest(FakeCase):
    """A `status` in a push that also changes records of its part is judged against the part as
    stored, and waits with the push's revision as its base, whatever the order of the inputs."""

    def marriages_add(self):
        return {"kind": "add", "part": "marriages", "after": R3, "content": {"id": NEW, "scans": [], "fields": {"groom": "Новий"}}}

    def status(self, part="marriages", revision=1, status="done"):
        return {"kind": "status", "part": part, "revision": revision, "status": status}

    def test_add_then_status_and_status_then_add_both_wait(self):
        for order in ((0, 1), (1, 0)):
            with self.subTest(order):
                self.setUp()
                inputs = [self.marriages_add(), self.status()]
                answer = self.push(self.bohdan, *(inputs[i] for i in order))
                status = answer["results"][order.index(1)]
                self.assertIn("suggestion", status, answer)
                suggestion = self.fake.suggestions[status["suggestion"]]
                self.assertEqual((suggestion.status, suggestion.keys["revision"]), ("waiting", answer["revision"]))
                self.assertEqual(answer["revision"], 2)
                self.fake.approve(status["suggestion"])
                self.assertEqual(self.changes()["parts"][1]["status"], "done")

    def test_a_status_of_a_part_a_later_applied_input_drops_is_refused(self):
        change = self.description_input()
        change["parts"] = change["parts"][:2]  # deaths dropped
        answer = self.push(self.olena, self.status("deaths"), change)
        self.assertEqual(answer["results"][0]["error"]["code"], "invalid_request")
        self.assertEqual(answer["results"][1], {"applied": {"version": 2}})
        self.assertEqual(self.fake.suggestions, {})
        self.assertEqual(self.changes(token=self.olena)["suggestions"], [])

    def test_a_waiting_status_suggestion_is_outdated_when_a_later_push_drops_its_part(self):
        (taken,) = self.results(self.bohdan, self.status("deaths"))
        change = self.description_input()
        change["parts"] = change["parts"][:2]
        self.results(self.olena, change)
        self.assertEqual(self.fake.suggestions[taken["suggestion"]].status, "outdated")

    def test_and_when_it_redefines_it(self):
        (taken,) = self.results(self.bohdan, self.status("deaths"))
        change = self.description_input()
        change["parts"][2]["title"] = "Інша назва"
        self.results(self.olena, change)
        self.assertEqual(self.fake.suggestions[taken["suggestion"]].status, "outdated")


class RefusalOrderTest(FakeCase):
    def test_another_s_rejected_record_is_rejected_record_even_with_an_old_version(self):
        self.fake.reject_items(self.book, "No.", records=[R1])
        for change in (self.edit(R2) | {"record": R1, "version": 1, "content": self.content(R2) | {"id": R1}},
                       {"kind": "remove", "record": R1, "version": 1}):
            (result,) = self.results(self.bohdan, change)
            self.assertEqual(result["error"]["code"], "rejected_record")

    def test_a_move_at_an_old_version_is_behind_before_it_is_cannot_move(self):
        (result,) = self.results(self.bohdan, self.edit(R1, version=7) | {"part": "births", "after": R2})
        self.assertEqual(result["error"]["code"], "behind")
        (result,) = self.results(self.bohdan, self.edit(R1, version=1) | {"part": "births", "after": R2})
        self.assertEqual(result["error"]["code"], "cannot_move")

    def test_an_edit_whose_content_names_another_id_is_an_invalid_document(self):
        (result,) = self.results(self.olena, self.edit(R1) | {"content": self.content(R2)})
        self.assertEqual(result["error"]["code"], "invalid_document")
        self.assertTrue(result["error"]["problems"])


class HeldRecordsTest(FakeCase):
    def test_a_part_a_record_was_ever_in_cannot_be_dropped(self):
        deceased = {"kind": "add", "part": "deaths", "after": None,
                    "content": {"id": NEW, "type": "death", "year": 1946, "scans": [], "fields": {"deceased": "Хтось"}}}
        self.results(self.olena, deceased)
        moved = {"id": NEW, "type": "birth", "year": 1946, "scans": [], "fields": {"child": "Хтось"}}
        (result,) = self.results(self.olena, {"kind": "edit", "record": NEW, "version": 1, "content": moved,
                                              "part": "births", "after": R2})
        self.assertEqual(result, {"applied": {"version": 2}})
        change = self.description_input()
        change["parts"] = change["parts"][:2]
        (dropped,) = self.results(self.olena, change)
        self.assertEqual(dropped["error"]["code"], "invalid_document")
        self.assertIn("cannot be dropped", dropped["error"]["problems"][0])


class StrictRolesTest(FakeCase):
    def test_with_strict_roles_a_helper_refuses_a_by_that_is_no_moderator(self):
        self.fake.accept(self.book, records=[R1], by=BOHDAN)  # not strict: anyone
        self.fake.strict_roles = True
        for helper in (lambda: self.fake.accept(self.book, records=[R2], by=BOHDAN),
                       lambda: self.fake.reject_items(self.book, "No.", records=[R2], by=BOHDAN),
                       lambda: self.fake.remove_book(self.book, "No.", by=OLENA)):
            with self.assertRaises(ValueError) as caught:
                helper()
            self.assertTrue(str(caught.exception).startswith("forbidden"))
        suggestion = self.results(self.bohdan, self.edit(R2, child="Інше"))[0]["suggestion"]
        for helper in (lambda: self.fake.approve(suggestion, by=BOHDAN), lambda: self.fake.reject(suggestion, "No.", by=OLENA)):
            with self.assertRaises(ValueError):
                helper()
        self.fake.accept(self.book, records=[R2], by=MARIA)
        self.fake.reject(suggestion, "No.")  # the admin


class DeterminismTest(unittest.TestCase):
    def test_a_clock_and_an_id_source_can_be_given_and_times_strictly_increase(self):
        from datetime import datetime, timezone
        moment = datetime(2026, 11, 27, 12, 0, tzinfo=timezone.utc)
        made = iter(f"id{n:010d}" for n in range(1000))
        fake = FakeRepository(clock=lambda: moment, ids=lambda length: next(made)[:length])
        self.addCleanup(fake.stop)
        http = Client(fake.start())
        http.call("POST", "/v1/auth/code", {"email": OLENA})
        token = http.call("POST", "/v1/auth/session", {"email": OLENA, "code": fake.code_for(OLENA), "name": "Olena",
                                                       "rules": True}).body["token"]
        book = http.call("POST", "/v1/books", document(), token).body["id"]
        self.assertTrue(book.startswith("id"))
        adds = [{"kind": "add", "part": "births", "after": None, "content": record(f"newrecord000{n}", "Х")} for n in (1, 2)]
        http.call("POST", f"/v1/books/{book}/changes", {"changes": adds}, token)
        times = [http.get(f"/v1/books/{book}/records/{a['content']['id']}/history").body["entries"][0]["at"] for a in adds]
        self.assertEqual(times[0][:19], "2026-11-27T12:00:00")
        self.assertLess(times[0], times[1])
