import copy
import json
import os
import tempfile
import unittest
from pathlib import Path

from fixtures import B2, BOOK, JPEG, PNG, R1, R2, R3, STATE, book_copy, dump, make_tree, open_books, publish, three_parts
from reviewer.application.library import DetailsInvalid
from reviewer.domain.document import all_records, find_part, find_record
from reviewer.domain.errors import Conflict, Invalid, Unsupported, Unusable
from reviewer.domain.markers import count_issues
from reviewer.domain.spec import SPEC_MAJOR, check_spec
from reviewer.domain.sync import SyncState
from reviewer.vendor.gds_validate import BOOK_ORDER, RECORD_ORDER

BIRTHS = {"id": "births", "title": "Народження", "status": "draft", "records": 2, "done": 0}


class LibraryTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.folder = make_tree(self.root)
        self.path = self.folder / "t.json"
        self.store = open_books(self.root)
        self.version = self.store.load("0")[1]

    def test_count_issues(self):
        self.assertEqual(count_issues("__a__ ~~b~~ [unreadable] c"), 3)
        self.assertEqual(count_issues("Бугай?"), 0)

    def test_finds_every_folder_with_a_transcript(self):
        self.assertEqual(self.store.list_books(), [
            {"id": "0", "name": "Книга 1946", "title": "Тестова книга", "issues": 3,
             "records": 2, "done": 0, "status": "draft", "error": False, "repository": None, "parts": [BIRTHS]},
            {"id": "1", "name": "інше/b2", "title": "Друга книга", "issues": 0,
             "records": 1, "done": 0, "status": "draft", "error": False, "repository": None,
             "parts": [{**BIRTHS, "records": 1}]},
        ])

    def test_a_published_book_is_found_by_its_id_file(self):
        path = publish(self.folder)
        library = open_books(self.root)
        self.assertEqual(library.book_names(), ["Книга 1946", "інше/b2"])
        book, version = library.load("0")
        self.assertEqual(book["id"], "b1")
        library.save_value("0", version, R1, "no", "77")
        self.assertFalse((self.folder / "t.json").exists())
        self.assertIn('"no": "77"', path.read_text(encoding="utf-8"))
        self.assertEqual([p.name for p in (self.folder / ".backup").iterdir()], ["b1.20261201-120000.json"])

    def test_a_json_file_that_is_not_a_transcript_is_not_a_book(self):
        for name, text in (("entries.json", '{"id": "other"}'), ("list.json", "[1]"),
                           ("broken.json", "{"), ("nameless.json", '{"title": "x"}')):
            folder = self.root / "stray" / name
            folder.mkdir(parents=True)
            (folder / name).write_text(text, encoding="utf-8")
        self.assertEqual(open_books(self.root).book_names(), ["Книга 1946", "інше/b2"])

    def test_t_json_wins_over_an_id_file_beside_it(self):
        other = book_copy()
        other["id"], other["title"] = "zz", "Not this one"
        (self.folder / "zz.json").write_text(dump(other), encoding="utf-8")
        library = open_books(self.root)
        self.assertEqual(len(library.folders), 2)
        self.assertEqual(library.load("0")[0]["title"], "Тестова книга")

    def test_a_root_that_is_a_published_book_is_one_book(self):
        publish(self.folder)
        library = open_books(self.folder)
        self.assertEqual(library.book_names(), ["Книга 1946"])

    def test_a_conflict_names_the_published_file(self):
        path = publish(self.folder)
        library = open_books(self.root)
        version = library.load("0")[1]
        path.write_text(dump(book_copy() | {"id": "b1"}), encoding="utf-8")
        os.utime(path, ns=(1, 1))
        with self.assertRaises(Conflict) as caught:
            library.save_value("0", version, R1, "no", "9")
        self.assertEqual(str(caught.exception), "Книга 1946/b1.json changed on disk")

    def test_a_published_book_keeps_its_sync_state(self):
        publish(self.folder)
        library = open_books(self.root)
        self.assertIsNone(library.sync_state("0"))
        self.assertIsNone(library.list_books()[0]["repository"])
        library.save_sync_state("0", SyncState.from_dict(STATE))
        self.assertEqual(open_books(self.root).sync_state("0").to_dict(), STATE)
        self.assertEqual(open_books(self.root).list_books()[0]["repository"],
                         {"address": "https://repo.example.org", "revision": 37})
        self.assertTrue((self.folder / ".repository.json").is_file())

    def test_a_sync_file_that_does_not_fit_the_book_is_ignored_and_kept(self):
        path = self.folder / ".repository.json"
        for text in ("{", "[1]", json.dumps(STATE | {"book": "zz"})):  # the last: another book's
            path.write_text(text, encoding="utf-8")
            library = open_books(self.root)
            self.assertIsNone(library.sync_state("0"))
            self.assertFalse(library.list_books()[0]["error"])
            self.assertEqual(path.read_text(encoding="utf-8"), text)
        publish(self.folder, "other-id")
        self.assertIsNone(open_books(self.root).sync_state("0"))  # the state says b1

    def test_a_state_that_would_not_read_back_is_never_written(self):
        publish(self.folder)
        library = open_books(self.root)
        library.save_sync_state("0", SyncState.from_dict(STATE))
        state = SyncState.from_dict(STATE)
        state.suggestions.append(copy.deepcopy(state.suggestions[0]))  # one id twice: no reader takes it
        with self.assertRaises(Invalid):
            library.save_sync_state("0", state)
        self.assertEqual(open_books(self.root).sync_state("0").to_dict(), STATE)

    def test_a_state_for_another_book_is_refused(self):
        publish(self.folder, "other-id")
        with self.assertRaises(Invalid):
            open_books(self.root).save_sync_state("0", SyncState.from_dict(STATE))

    def test_a_damaged_published_book_is_listed_not_lost(self):
        path = publish(self.folder)
        open_books(self.root).save_sync_state("0", SyncState.from_dict(STATE))
        path.write_text("{", encoding="utf-8")
        library = open_books(self.root)
        self.assertEqual(library.book_names(), ["Книга 1946", "інше/b2"])
        self.assertTrue(library.list_books()[0]["error"])
        self.assertEqual(library.transcript_name("0"), "b1.json")

    def test_a_stray_json_named_after_its_id_is_not_a_book(self):
        (self.root / "manifest.json").write_text('{"id": "manifest", "name": "x"}', encoding="utf-8")
        self.assertEqual(open_books(self.root).book_names(), ["Книга 1946", "інше/b2"])

    def test_an_odd_json_file_does_not_stop_a_folder_from_opening(self):
        (self.root / "deep.json").write_text("[" * 100_000 + "]" * 100_000, encoding="utf-8")
        modules = self.root / "node_modules" / "pkg"
        modules.mkdir(parents=True)
        (modules / "t.json").write_text(dump(book_copy()), encoding="utf-8")
        self.assertEqual(open_books(self.root).book_names(), ["Книга 1946", "інше/b2"])

    def test_an_open_book_stays_the_file_it_was(self):
        path = publish(self.folder)
        library = open_books(self.root)
        version = library.load("0")[1]
        other = book_copy() | {"id": "aa", "title": "Another"}
        (self.folder / "aa.json").write_text(dump(other), encoding="utf-8")
        path.write_text(dump(book_copy() | {"id": "changed"}), encoding="utf-8")
        self.assertEqual(library.transcript_name("0"), "b1.json")
        self.assertEqual(library.load("0")[0]["id"], "changed")
        path.unlink()
        with self.assertRaises((KeyError, OSError)):
            library.save_value("0", version, R1, "no", "9")
        self.assertFalse((self.folder / "t.json").exists())
        self.assertFalse((self.folder / "b1.json").exists())

    def test_a_working_file_with_the_issued_id_has_its_sync_state(self):
        # A publication whose rename did not happen: the id is in, the name is still t.json.
        library = open_books(self.root)
        library.save_sync_state("0", SyncState.from_dict(STATE))
        self.assertEqual(open_books(self.root).sync_state("0").to_dict(), STATE)

    def test_list_counts_the_done_records(self):
        self.store.set_done("0", R2, True)
        first = self.store.list_books()[0]
        self.assertEqual((first["done"], first["records"], first["parts"][0]["done"]), (1, 2, 1))

    def test_a_folder_with_a_transcript_is_one_book(self):
        store = open_books(self.folder)
        self.assertEqual([(b["id"], b["name"]) for b in store.list_books()], [("0", "Книга 1946")])
        self.assertEqual(store.load("0")[0]["title"], "Тестова книга")

    def test_hidden_folders_are_not_books(self):
        self.store.save_value("0", self.version, R1, "fields.child", "x")  # creates .backup/
        hidden = self.root / ".git" / "x"
        hidden.mkdir(parents=True)
        (hidden / "t.json").write_text(dump(book_copy()), encoding="utf-8")
        self.assertEqual(len(open_books(self.root).list_books()), 2)

    def test_list_flags_unusable_books(self):
        for name, text in (("a-bad", "{"), ("a-shape", '{"title": "x", "parts": {}}'), ("a-list", "[]")):
            (self.root / name).mkdir()
            (self.root / name / "t.json").write_text(text, encoding="utf-8")
        listed = {b["name"]: b["error"] for b in open_books(self.root).list_books()}
        self.assertEqual(listed, {"a-bad": True, "a-list": True, "a-shape": True,
                                  "Книга 1946": False, "інше/b2": False})

    def put_book(self, name, **changes):
        book = book_copy()
        book.update(changes)
        (self.root / name).mkdir()
        (self.root / name / "t.json").write_text(dump(book), encoding="utf-8")
        return self.root / name / "t.json"

    def test_which_spec_versions_are_read(self):
        later = f"{SPEC_MAJOR + 1}.0"
        for fine in ({"spec": f"{SPEC_MAJOR}.0"}, {"spec": f"{SPEC_MAJOR}.7"}):
            check_spec(fine)
        for refused in (later, f"{SPEC_MAJOR + 9}.3", "", "2", "1.0.0", "latest", 1, None, [SPEC_MAJOR]):
            with self.assertRaises(Unsupported, msg=repr(refused)):
                check_spec({"spec": refused})
        message = str(Unsupported(later))
        self.assertIn(f"spec {later}", message)
        self.assertIn(f"reads spec {SPEC_MAJOR}.x and earlier", message)

    def test_a_document_of_a_later_spec_is_listed_but_not_read(self):
        later = f"{SPEC_MAJOR + 1}.0"
        self.put_book("a-new", spec=later)
        self.put_book("a-odd", spec=2)
        self.put_book("a-minor", spec=f"{SPEC_MAJOR}.9")
        store = open_books(self.root)
        listed = {b["name"]: b for b in store.list_books()}
        self.assertEqual((listed["a-new"]["error"], listed["a-new"]["spec"]), (True, later))
        self.assertEqual(listed["a-new"]["title"], "Тестова книга")
        self.assertEqual((listed["a-odd"]["error"], listed["a-odd"]["spec"]), (True, "2"))
        self.assertEqual(listed["a-minor"]["error"], False)
        self.assertNotIn("spec", listed["a-minor"])
        self.assertNotIn("spec", listed["Книга 1946"])
        new = next(b["id"] for b in store.list_books() if b["name"] == "a-new")
        with self.assertRaises(Unsupported) as caught:
            store.load(new)
        self.assertEqual(caught.exception.spec, later)

    def test_a_document_of_a_later_spec_is_never_written(self):
        path = self.put_book("a-new", spec=f"{SPEC_MAJOR + 1}.0")
        before = path.read_bytes()
        store = open_books(self.root)
        new = next(b["id"] for b in store.list_books() if b["name"] == "a-new")
        version = str(path.stat().st_mtime_ns)
        with self.assertRaises(Unsupported):
            store.save_value(new, version, R1, "fields.child", "x")
        with self.assertRaises(Unsupported):
            store.set_status(new, version, "births", "done")
        self.assertEqual(path.read_bytes(), before)
        self.assertFalse((path.parent / ".backup").exists())

    def test_save_value_writes_and_preserves_format(self):
        new = self.store.save_value("0", self.version, R1, "fields.child", "Дунай Володя")
        expected = book_copy()
        expected["parts"][0]["records"][0]["fields"]["child"] = "Дунай Володя"
        expected["updatedAt"] = "2026-12-01"
        self.assertEqual(self.path.read_text(encoding="utf-8"), dump(expected))
        self.assertEqual(new, self.store.load("0")[1])
        self.assertNotEqual(new, self.version)

    def test_an_edit_moves_updated_at_and_leaves_created_at(self):
        self.store.save_value("0", self.version, R2, "date", "12.01.1946")
        book = self.store.load("0")[0]
        self.assertEqual((book["createdAt"], book["updatedAt"]), ("2026-11-20", "2026-12-01"))

    def test_saving_the_same_text_keeps_the_date(self):
        self.store.save_value("0", self.version, R2, "fields.child", "Стадник Виктор")
        self.assertEqual(self.store.load("0")[0]["updatedAt"], "2026-11-21")

    def test_a_book_without_dates_gets_both_in_their_place(self):
        book = book_copy()
        del book["createdAt"], book["updatedAt"]
        self.path.write_text(dump(book), encoding="utf-8")
        self.store.save_value("0", self.store.load("0")[1], R1, "no", "1а")
        saved = self.store.load("0")[0]
        self.assertEqual((saved["createdAt"], saved["updatedAt"]), ("2026-12-01", "2026-12-01"))
        self.assertEqual(list(saved)[-3:], ["createdAt", "updatedAt", "parts"])

    def test_status_is_per_part(self):
        self.write("c-three", three_parts())
        store, book_id, path = self.opened("c-three")
        version = store.load(book_id)[1]
        new = store.set_status(book_id, version, "marriages", "done")
        book = store.load(book_id)[0]
        self.assertEqual([p["status"] for p in book["parts"]], ["draft", "done", "draft"])
        self.assertEqual(book["updatedAt"], "2026-11-21")
        self.assertEqual(store.set_status(book_id, new, "marriages", "done"), new)  # nothing to write
        self.assertEqual(len(list((path.parent / ".backup").glob("t.*.json"))), 1)
        for part, status in (("nope", "done"), (1, "done"), (None, "done"), ("births", "reviewed")):
            with self.assertRaises(Invalid, msg=f"{part} {status}"):
                store.set_status(book_id, new, part, status)
        with self.assertRaises(Conflict):
            store.set_status(book_id, "1", "births", "done")

    def test_a_book_is_done_when_every_part_is(self):
        book = three_parts()
        for part in book["parts"]:
            part["status"] = "done"
        self.write("c-done", book)
        book["parts"][2]["status"] = "draft"
        self.write("c-three", book)
        listed = {b["name"]: b["status"] for b in open_books(self.root).list_books()}
        self.assertEqual((listed["c-done"], listed["c-three"]), ("done", "draft"))

    def test_a_part_without_a_status_is_a_draft_and_gets_the_key_in_place(self):
        book = book_copy()
        del book["parts"][0]["status"]
        self.path.write_text(dump(book), encoding="utf-8")
        self.assertEqual(self.store.list_books()[0]["status"], "draft")
        self.store.set_status("0", self.store.load("0")[1], "births", "done")
        self.assertEqual(list(self.store.load("0")[0]["parts"][0]), ["id", "title", "status", "fields", "records"])

    def write(self, name, book):
        (self.root / name).mkdir(exist_ok=True)
        (self.root / name / "t.json").write_text(dump(book), encoding="utf-8")
        return self.root / name / "t.json"

    def opened(self, name):
        """A fresh store, the id of the book `name` in it, and the path of its transcript."""
        store = open_books(self.root)
        book_id = next(b["id"] for b in store.list_books() if b["name"] == name)
        return store, book_id, self.root / name / "t.json"

    def test_list_counts_through_the_parts(self):
        self.write("c-three", three_parts())
        store, book_id, _ = self.opened("c-three")
        entry = store.list_books()[int(book_id)]
        self.assertEqual((entry["records"], entry["issues"], entry["status"], entry["error"]), (3, 4, "draft", False))
        self.assertEqual(entry["parts"], [
            BIRTHS,
            {"id": "marriages", "title": "Шлюби", "status": "draft", "records": 1, "done": 0},
            {"id": "deaths", "title": "Смерті", "status": "draft", "records": 0, "done": 0},
        ])

    def test_a_document_without_spec_or_parts_is_listed_but_not_opened(self):
        for name, key in (("a-nospec", "spec"), ("a-noparts", "parts")):
            book = book_copy()
            del book[key]
            path = self.write(name, book)
            store, book_id, _ = self.opened(name)
            entry = store.list_books()[int(book_id)]
            self.assertEqual((entry["error"], "unusable" in entry, "spec" in entry, entry["parts"]), (True, False, False, []), key)
            with self.assertRaises(TypeError, msg=key):
                store.load(book_id)
            self.assertEqual(store.load_done(book_id), [])
            self.assertEqual(path.read_text(encoding="utf-8"), dump(book))

    def test_ids_that_cannot_be_addresses_make_a_book_unusable(self):
        def no_id(book):
            del book["parts"][0]["records"][1]["id"]

        def same_record(book):
            book["parts"][1]["records"][0]["id"] = R1

        def same_part(book):
            book["parts"][2]["id"] = "births"

        def no_part_id(book):
            del book["parts"][1]["id"]

        def number(book):
            book["parts"][0]["records"][0]["id"] = 7

        for n, change in enumerate((no_id, same_record, same_part, no_part_id, number)):
            book = three_parts()
            change(book)
            self.write(f"a-{n}", book)
            store, book_id, _ = self.opened(f"a-{n}")
            entry = store.list_books()[int(book_id)]
            self.assertEqual((entry["error"], entry.get("unusable")), (True, "ids"), change.__name__)
            with self.assertRaises(Unusable) as caught:
                store.load(book_id)
            self.assertEqual(str(caught.exception), "record ids are missing or repeated: run check_books.py")

    def test_all_records_and_find(self):
        book = three_parts()
        self.assertEqual([record["id"] for _, record in all_records(book)], [R1, R2, R3])
        self.assertEqual([part["id"] for part, _ in all_records(book)], ["births", "births", "marriages"])
        part, record = find_record(book, R3)
        self.assertEqual((part["id"], record["no"]), ("marriages", "5"))
        self.assertEqual(find_part(book, "deaths")["title"], "Смерті")
        for bad in ("nope", "", 0, None, ["x"]):
            with self.assertRaises(Invalid):
                find_record(book, bad)
            with self.assertRaises(Invalid):
                find_part(book, bad)

    def test_save_goes_to_the_record_of_that_id_in_any_part(self):
        path = self.write("c-three", three_parts())
        store, book_id, _ = self.opened("c-three")
        store.save_value(book_id, store.load(book_id)[1], R3, "fields.bride", "Анна")
        expected = three_parts()
        expected["parts"][1]["records"][0]["fields"]["bride"] = "Анна"
        expected["updatedAt"] = "2026-12-01"
        self.assertEqual(path.read_text(encoding="utf-8"), dump(expected))

    def test_a_field_of_another_part_is_refused(self):
        path = self.write("c-three", three_parts())
        store, book_id, _ = self.opened("c-three")
        version = store.load(book_id)[1]
        for key, value in (("fields.child", "x"), ("fields.deceased", "x"), ("fields.groom", "")):
            with self.assertRaises(Invalid, msg=key):
                store.save_value(book_id, version, R3, key, value)
        self.assertEqual(path.read_text(encoding="utf-8"), dump(three_parts()))

    def test_key_order_and_unknown_keys_survive_a_save(self):
        book = three_parts()
        book["x-shelf"] = 3
        book["parts"][1]["records"][0]["x-box"] = [0, 0, 1, 1]
        self.write("c-three", book)
        store, book_id, _ = self.opened("c-three")
        version = store.save_value(book_id, store.load(book_id)[1], R3, "fields.bride", "Анна")
        store.save_value(book_id, version, R3, "date", "10.11.1946")
        saved = store.load(book_id)[0]
        self.assertEqual(list(saved), [k for k in BOOK_ORDER if k in saved] + ["x-shelf"])
        self.assertEqual(saved["x-shelf"], 3)
        part = saved["parts"][1]
        self.assertEqual(list(part), ["id", "title", "yearFrom", "yearTo", "status", "fields", "records", "x-pages"])
        self.assertEqual(part["x-pages"], "40-52")
        record = part["records"][0]
        self.assertEqual(list(record), [k for k in RECORD_ORDER if k in record] + ["x-box"])
        self.assertEqual((record["date"], record["x-box"]), ("10.11.1946", [0, 0, 1, 1]))

    def test_a_file_that_became_unusable_is_not_written(self):
        path = self.write("c-three", three_parts())
        store, book_id, _ = self.opened("c-three")
        version = store.load(book_id)[1]
        broken = three_parts()
        broken["parts"][1]["records"][0]["id"] = R1
        path.write_text(dump(broken), encoding="utf-8")
        os.utime(path, ns=(int(version), int(version)))  # as if nothing had changed
        before = path.read_bytes()
        with self.assertRaises(Unusable):
            store.save_value(book_id, version, R3, "fields.bride", "Анна")
        with self.assertRaises(Unusable):
            store.set_status(book_id, version, "births", "done")
        with self.assertRaises(Unusable):
            store.set_done(book_id, R2, True)
        self.assertEqual(path.read_bytes(), before)
        self.assertEqual(sorted(p.name for p in path.parent.iterdir()), ["t.json"])

    def test_save_value_normalises_whitespace(self):
        self.store.save_value("0", self.version, R1, "fields.child", "  a\n b  ")
        self.assertEqual(self.store.load("0")[0]["parts"][0]["records"][0]["fields"]["child"], "a b")

    def test_conflict(self):
        st = self.path.stat()
        os.utime(self.path, ns=(st.st_atime_ns, st.st_mtime_ns + 1_000_000_000))
        before = self.path.read_text(encoding="utf-8")
        with self.assertRaises(Conflict):
            self.store.save_value("0", self.version, R1, "fields.child", "x")
        self.assertEqual(self.path.read_text(encoding="utf-8"), before)

    def test_empty_first_field_refused(self):
        with self.assertRaises(Invalid):
            self.store.save_value("0", self.version, R1, "fields.child", " ")

    def test_empty_optional_removes_key(self):
        v = self.store.save_value("0", self.version, R1, "fields.notes", "")
        self.store.save_value("0", v, R1, "date", "")
        record = self.store.load("0")[0]["parts"][0]["records"][0]
        self.assertNotIn("notes", record["fields"])
        self.assertNotIn("date", record)

    def test_readded_keys_keep_their_place(self):
        v = self.store.save_value("0", self.version, R1, "no", "")
        v = self.store.save_value("0", v, R1, "no", "1")
        v = self.store.save_value("0", v, R1, "fields.child", "x")
        v = self.store.save_value("0", v, R1, "fields.father", "y")
        v = self.store.save_value("0", v, R2, "date", "1.01.1946")
        records = self.store.load("0")[0]["parts"][0]["records"]
        self.assertEqual(list(records[0]), ["id", "type", "year", "no", "date", "scans", "fields"])
        self.assertEqual(list(records[0]["fields"]), ["child", "father", "notes"])
        self.assertEqual(list(records[1]), ["id", "type", "year", "no", "date", "scans", "fields"])

    def test_invalid_keys(self):
        for record, key in (("nope", "fields.child"), (0, "fields.child"), (None, "fields.child"), (R1, "type"),
                            (R1, "id"), (R1, "fields.mother"), (R1, "fields")):
            with self.assertRaises(Invalid, msg=f"{record} {key}"):
                self.store.save_value("0", self.version, record, key, "x")

    def test_unknown_books(self):
        for book_id in ("2", "-1", "../0", "x", "", "00"):
            with self.assertRaises(KeyError, msg=book_id):
                self.store.load(book_id)
        with self.assertRaises(KeyError):
            self.store.save_value("7", self.version, R1, "fields.child", "x")

    def test_backup_once_inside_the_book_folder(self):
        original = self.path.read_text(encoding="utf-8")
        v = self.store.save_value("0", self.version, R1, "fields.child", "one")
        self.store.save_value("0", v, R1, "fields.child", "two")
        backups = list((self.folder / ".backup").iterdir())
        self.assertEqual(len(backups), 1)
        self.assertRegex(backups[0].name, r"^t\.\d{8}-\d{6}\.json$")
        self.assertEqual(backups[0].read_text(encoding="utf-8"), original)

    def test_nothing_is_written_outside_the_book_folder(self):
        before = sorted(p.relative_to(self.root).as_posix() for p in self.root.rglob("*"))
        self.store.save_value("0", self.version, R1, "fields.child", "one")
        after = sorted(p.relative_to(self.root).as_posix() for p in self.root.rglob("*"))
        added = [p for p in after if p not in before]
        self.assertEqual([p.split("/")[:2] for p in added], [["Книга 1946", ".backup"]] * 2)
        self.assertEqual(sorted(p.name for p in self.folder.iterdir()),
                         [".backup", "120645240_00316.jpeg", "t.json"])

    def test_scans_come_from_the_book_folder(self):
        self.assertEqual(self.store.scan_path("0", "120645240_00316").read_bytes(), JPEG)
        self.assertEqual(self.store.scan_path("1", "120645240_00316").read_bytes(), JPEG + b"-other-book")
        self.assertEqual(self.store.scan_path("1", "page 1").read_bytes(), PNG)
        for scan in ("000000000_00000", "t", "../Книга 1946/120645240_00316", ".backup", ""):
            self.assertIsNone(self.store.scan_path("0", scan), scan)
        self.assertIsNone(self.store.scan_path("9", "120645240_00316"))

    def test_done_marks_are_record_ids(self):
        self.assertEqual(self.store.load_done("0"), [])
        self.assertEqual(self.store.set_done("0", R2, True), [R2])
        self.assertEqual((self.folder / ".done.json").read_text(encoding="utf-8"), f'["{R2}"]\n')
        self.assertEqual(self.store.set_done("0", R1, True), [R1, R2])  # in the order of the file
        self.assertEqual(self.store.set_done("0", R1, True), [R1, R2])
        self.assertEqual(open_books(self.root).load_done("0"), [R1, R2])  # survives a restart
        self.assertEqual(self.store.set_done("0", R2, False), [R1])
        self.assertEqual(self.store.load("0")[1], self.version)  # t.json is not touched
        self.assertNotIn("done", self.path.read_text(encoding="utf-8"))
        self.assertEqual(self.store.load_done("1"), [])  # each book has its own

    def test_done_rejects_a_record_that_does_not_exist(self):
        for record in ("nope", B2, 0, 1, True, None):
            with self.assertRaises(Invalid, msg=repr(record)):
                self.store.set_done("0", record, True)
        with self.assertRaises(Invalid):
            self.store.set_done("0", R1, "yes")
        with self.assertRaises(KeyError):
            self.store.set_done("7", R1, True)

    def test_numbers_in_the_done_file_are_not_marks(self):
        path = self.write("c-three", three_parts())
        done = path.parent / ".done.json"
        done.write_text("[0, 2]", encoding="utf-8")
        store, book_id, _ = self.opened("c-three")
        self.assertEqual(store.list_books()[int(book_id)]["done"], 0)
        self.assertEqual(store.load_done(book_id), [])
        self.assertEqual(done.read_text(encoding="utf-8"), "[0, 2]")  # reading writes nothing
        self.assertEqual(store.set_done(book_id, R2, True), [R2])

    def test_a_book_with_broken_fields_is_not_usable(self):
        def record_fields_list(book):
            book["parts"][0]["records"][0]["fields"] = []

        def field_without_key(book):
            del book["parts"][1]["fields"][0]["key"]

        def field_not_an_object(book):
            book["parts"][1]["fields"][0] = "groom"

        def no_records(book):
            del book["parts"][2]["records"]

        for n, change in enumerate((record_fields_list, field_without_key, field_not_an_object, no_records)):
            book = three_parts()
            change(book)
            self.write(f"a-{n}", book)
            store, book_id, path = self.opened(f"a-{n}")
            entry = store.list_books()[int(book_id)]
            self.assertEqual((entry["error"], "unusable" in entry), (True, False), change.__name__)
            with self.assertRaises(TypeError, msg=change.__name__):
                store.load(book_id)
            self.assertEqual(sorted(p.name for p in path.parent.iterdir()), ["t.json"])

    def test_ids_no_longer_in_the_book_are_dropped(self):
        (self.folder / ".done.json").write_text(f'["{R1}", "gone", "{R1}"]', encoding="utf-8")
        self.assertEqual(self.store.load_done("0"), [R1])
        self.assertEqual(self.store.list_books()[0]["done"], 1)
        (self.folder / ".done.json").write_text(f'["{R1}", 1]', encoding="utf-8")  # a number is no id
        self.assertEqual(self.store.load_done("0"), [R1])

    def test_an_unreadable_done_file_counts_as_nothing_done(self):
        (self.folder / ".done.json").write_text("{", encoding="utf-8")
        self.assertEqual(self.store.load_done("0"), [])
        self.assertEqual(self.store.set_done("0", R2, True), [R2])


class DetailsTest(unittest.TestCase):
    """The book's details read and written through the library: checked by the validator and
    by the file's version, nothing written when either refuses."""

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.folder = make_tree(self.root)
        self.path = self.folder / "t.json"
        book = book_copy()
        book["x-note"] = "the book's own"
        self.path.write_text(dump(book), encoding="utf-8")
        self.store = open_books(self.root)

    def header(self) -> dict:
        return self.store.details("0")["header"]

    def test_what_the_form_is_given(self):
        found = self.store.details("0")
        self.assertEqual(found["version"], self.store.load("0")[1])
        self.assertEqual(found["header"]["title"], "Тестова книга")
        self.assertEqual([p["id"] for p in found["parts"]], ["births"])
        self.assertEqual(found["readOnly"]["id"], "b1")
        self.assertEqual(found["credited"], [])  # a local book: no repository credited anyone

    def test_a_write_and_what_it_keeps(self):
        version = self.store.details("0")["version"]
        new = self.store.set_details("0", version, self.header() | {"title": "Нова назва"},
                                     {"births": {"title": "Народження", "yearFrom": 1946, "yearTo": 1946}})
        book, current = self.store.load("0")
        self.assertEqual(new, current)
        self.assertNotEqual(new, version)
        self.assertEqual((book["title"], book["parts"][0]["yearFrom"]), ("Нова назва", 1946))
        for key in ("id", "createdAt", "updatedAt", "x-note"):
            self.assertEqual(book[key], (BOOK | {"x-note": "the book's own"})[key], key)
        self.assertEqual(book["parts"][0]["records"], BOOK["parts"][0]["records"])
        self.assertEqual([p.name for p in (self.folder / ".backup").iterdir()], ["t.20261201-120000.json"])

    def test_the_same_details_write_nothing(self):
        found = self.store.details("0")
        self.assertEqual(self.store.set_details("0", found["version"], found["header"], {}), found["version"])
        self.assertFalse((self.folder / ".backup").exists())

    def refused(self, header: dict, parts: dict | None = None) -> list[str]:
        before = self.path.read_bytes()
        with self.assertRaises(DetailsInvalid) as refused:
            self.store.set_details("0", self.store.details("0")["version"], header, parts or {})
        self.assertEqual(self.path.read_bytes(), before)
        self.assertFalse((self.folder / ".backup").exists())
        return refused.exception.problems

    def test_an_emptied_title_is_refused_with_the_validator_s_line(self):
        self.assertEqual(self.refused(self.header() | {"title": ""}), ["title must be non-empty text"])

    def test_years_the_wrong_way_round_are_refused(self):
        self.assertIn("yearFrom is after yearTo", self.refused(self.header() | {"yearFrom": 1947}))

    def test_years_that_leave_a_record_outside_are_refused(self):
        self.assertEqual(self.refused(self.header() | {"yearFrom": 1950, "yearTo": 1950}), [
            "part 'births', record 1: year 1946 is outside the book's years",
            "part 'births', record 2: year 1946 is outside the book's years"])

    def with_problem(self, change) -> None:
        book = json.loads(self.path.read_text(encoding="utf-8"))
        change(book)
        self.path.write_text(dump(book), encoding="utf-8")
        self.store = open_books(self.root)

    def test_a_problem_already_in_the_book_does_not_stop_a_save_and_the_form_is_told_of_it(self):
        # A record still being worked on: its first field not filled.
        self.with_problem(lambda book: book["parts"][0]["records"][1].update(fields={"father": "X"}))
        found = self.store.details("0")
        self.assertEqual(found["problems"], ["part 'births', record 2: first field 'child' is empty"])
        self.store.set_details("0", found["version"], found["header"] | {"title": "Нова"}, {})
        self.assertEqual(self.store.load("0")[0]["title"], "Нова")

    def test_only_what_the_edit_adds_is_refused(self):
        self.with_problem(lambda book: book["parts"][0]["records"][1].update(fields={"father": "X"}))
        self.assertEqual(self.refused(self.header() | {"title": ""}), ["title must be non-empty text"])

    def test_an_edit_that_makes_a_problem_worse_is_refused(self):
        # Record 1 is outside the book's years already; narrower years put record 2 outside too.
        self.with_problem(lambda book: book["parts"][0]["records"][0].update(year=1950))
        self.assertEqual(self.store.details("0")["problems"], ["part 'births', record 1: year 1950 is outside the book's years"])
        self.assertEqual(self.refused(self.header() | {"yearFrom": 1947, "yearTo": 1947}),
                         ["part 'births', record 2: year 1946 is outside the book's years"])

    def test_a_published_file_is_checked_against_its_name(self):
        publish(self.folder)
        self.store = open_books(self.root)
        self.store.set_details("0", self.store.details("0")["version"], self.header() | {"title": "Інша"}, {})
        self.assertEqual(self.store.load("0")[0]["title"], "Інша")

    def test_an_old_version_is_refused_and_nothing_is_written(self):
        version = self.store.details("0")["version"]
        self.store.save_value("0", version, R1, "no", "77")
        before = self.path.read_bytes()
        with self.assertRaises(Conflict):
            self.store.set_details("0", version, self.header() | {"title": "Нова назва"}, {})
        self.assertEqual(self.path.read_bytes(), before)

    def test_what_the_form_does_not_edit_is_refused(self):
        version = self.store.details("0")["version"]
        for header, parts in ((self.header() | {"id": "zz"}, {}), (self.header(), {"nowhere": {"title": "x"}}),
                              (self.header(), {"births": {"status": "done"}})):
            with self.assertRaises(Invalid):
                self.store.set_details("0", version, header, parts)
        self.assertFalse((self.folder / ".backup").exists())

    def test_the_editors_the_repository_credited(self):
        publish(self.folder)
        editor = {"name": "Maria", "email": "Maria@Example.org", "role": "editor"}
        state = SyncState.from_dict(STATE)
        state.header["authors"] = state.header["authors"] + [editor, {"name": "Gone", "email": "gone@example.org",
                                                                     "role": "editor"}]
        book = json.loads((self.folder / "b1.json").read_text(encoding="utf-8"))
        book["authors"] += [editor | {"email": "maria@example.org"}, {"name": "Maria too", "email": "MARIA@example.org"}]
        (self.folder / "b1.json").write_text(dump(book), encoding="utf-8")
        self.store = open_books(self.root)
        self.store.save_sync_state("0", state)
        # Positions in the document's authors: no address is told, and both of one address are covered.
        self.assertEqual(self.store.details("0")["credited"], [1, 2])

    def test_a_value_that_cannot_be_written_is_refused_before_any_backup(self):
        for header in (self.header() | {"title": "Книга \ud800"}, self.header() | {"place": "a\x00b"},
                       self.header() | {"title": "к" * 2001}):
            before = self.path.read_bytes()
            with self.assertRaises(Invalid):
                self.store.set_details("0", self.store.details("0")["version"], header, {})
            self.assertEqual(self.path.read_bytes(), before)
            self.assertFalse((self.folder / ".backup").exists())
            self.assertEqual(sorted(p.name for p in self.folder.iterdir()),
                             ["120645240_00316.jpeg", "t.json"])


if __name__ == "__main__":
    unittest.main()


class OneStepWritesTest(unittest.TestCase):
    """Every file the app writes in one step goes through a temporary file of a name of its
    own: two writers never share one, a stale one is in nobody's way, and none is left behind."""

    def setUp(self):
        from reviewer.infrastructure.book_folders import DoneFiles, SyncFiles, TranscriptFiles
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name).resolve()
        self.folder = self.root / "Книга"
        self.folder.mkdir()
        (self.folder / "t.json").write_text(dump(book_copy()), encoding="utf-8")
        self.transcripts = TranscriptFiles(self.root, lambda: "stamp")
        self.transcripts.books()
        self.sync, self.done = SyncFiles(), DoneFiles()

    def writes(self):
        _, version = self.transcripts.read(self.folder)
        return [lambda: self.sync.write(self.folder, {"a": 1}), lambda: self.sync.write_mark(self.folder, {"a": {}}),
                lambda: self.done.write(self.folder, [R1]),
                lambda: self.transcripts.write(self.folder, book_copy(), version)]

    def leftovers(self) -> list[str]:
        return sorted(str(p.relative_to(self.folder)) for p in self.folder.rglob("*.tmp"))

    def test_a_stale_temporary_file_of_the_old_name_is_in_nobody_s_way(self):
        (self.folder / ".backup").mkdir()
        for name in (".repository.json.tmp", ".publishing.json.tmp", ".done.json.tmp", ".backup/t.json.tmp"):
            (self.folder / name).mkdir()  # a folder: nothing can be written in its place
        for write in self.writes():
            write()
        self.assertEqual(json.loads((self.folder / ".repository.json").read_text(encoding="utf-8")), {"a": 1})
        self.assertEqual(json.loads((self.folder / ".done.json").read_text(encoding="utf-8")), [R1])

    def test_nothing_is_left_when_the_last_step_fails(self):
        from unittest import mock
        for write in self.writes():
            with mock.patch("os.replace", side_effect=OSError(28, "No space left on device")), \
                    self.assertRaises(OSError):
                write()
        self.assertEqual(self.leftovers(), [])


class NestedTooDeepTest(unittest.TestCase):
    def test_a_sync_file_or_marker_nested_too_deep_is_unreadable(self):
        from reviewer.infrastructure.book_folders import DoneFiles, SyncFiles
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            deep = "[" * 100000 + "]" * 100000
            for name in (".repository.json", ".publishing.json", ".done.json"):
                (folder / name).write_text(deep, encoding="utf-8")
            self.assertEqual((SyncFiles().read(folder), SyncFiles().read_mark(folder), DoneFiles().read(folder)),
                             (None, None, None))


class OneStepModesTest(unittest.TestCase):
    """A file written in one step has the mode it would have had written in place: the umask's
    for a new one, its own for one replaced."""

    def test_new_and_replaced_files(self):
        from reviewer.infrastructure.files import replace_text
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            old = os.umask(0o027)
            try:
                replace_text(folder / "new.json", "{}\n")
                existing = folder / "existing.json"
                existing.write_text("{}\n", encoding="utf-8")
                existing.chmod(0o604)
                replace_text(existing, "[]\n")
            finally:
                os.umask(old)
            self.assertEqual(((folder / "new.json").stat().st_mode & 0o777, existing.stat().st_mode & 0o777),
                             (0o640, 0o604))
            self.assertEqual(existing.read_text(encoding="utf-8"), "[]\n")
