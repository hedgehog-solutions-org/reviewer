import os
import tempfile
import unittest
from pathlib import Path

from fixtures import B2, JPEG, PNG, R1, R2, R3, book_copy, dump, make_tree, open_books, three_parts
from reviewer.domain.document import all_records, find_part, find_record
from reviewer.domain.errors import Conflict, Invalid, Unsupported, Unusable
from reviewer.domain.markers import count_issues
from reviewer.domain.spec import SPEC_MAJOR, check_spec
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
             "records": 2, "done": 0, "status": "draft", "error": False, "parts": [BIRTHS]},
            {"id": "1", "name": "інше/b2", "title": "Друга книга", "issues": 0,
             "records": 1, "done": 0, "status": "draft", "error": False,
             "parts": [{**BIRTHS, "records": 1}]},
        ])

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


if __name__ == "__main__":
    unittest.main()
