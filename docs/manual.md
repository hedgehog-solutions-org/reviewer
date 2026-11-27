# Reviewer: the manual

## Opening a folder

A book is a folder that holds the scans and a transcript named `t.json`:

```
1946 births/
  120645240_00316.jpeg
  120645240_00317.jpeg
  ...
  t.json
```

Press **Open folder…** and choose such a folder, or drag the folder from Finder onto
the window. To review several books in one sitting,
choose a folder that contains such folders at any depth; each folder with a `t.json` is
one book, and you move between them in the book list.

- Folders you have opened are listed in the **Recent** sidebar, the last ten, newest
  first. Click one to open it again. ✕ (shown when the pointer is over an entry) takes it
  off the list and does not touch the folder. A folder that no longer exists is greyed.
- Opening a folder again brings you back to the book and the record you were on.
- **← Folders** in the header of the review screen goes back to this screen.
- At the bottom right: the **theme** (Light, Dark, or System, which follows the
  computer's setting) and the **language** of the interface (English or Ukrainian; until
  you choose, it follows the computer's language). The version is at the bottom left,
  with the highest version of the spec this version of the app reads.
- The window is small on this screen and grows when a folder is opened.

## Reviewing

Text is black when the transcriber was sure of it. Doubt is marked inside the text of
`t.json` and shown in colour:

| In `t.json` | Meaning | On screen |
|---|---|---|
| `__Слабко__` | uncertain reading | yellow |
| `~~Сират~~` | barely legible, the text is a guess | red, struck through |
| `[unreadable]` | nothing could be read | red |

Click any value and type to correct it. Enter, or leaving the field, saves; Esc cancels.

| Action | Button | Keys |
|---|---|---|
| Next / previous issue | ▼ ▲ | Alt+↓ / Alt+↑, or F7 / Shift+F7 |
| Dismiss: the reading is right, remove the mark | ✓ Dismiss | Alt+Enter |
| Next / previous book | ▶ ◀ | Alt+] / Alt+[ |
| Mark the selected text as uncertain | Mark uncertain | |
| Mark the selected text as a guess from a few strokes | Mark guess | |
| Insert `[unreadable]` at the caret, or in place of the selected text | Mark unreadable | |
| Previous / next scan of the current record | 1 2 | Ctrl+← / Ctrl+→, or Alt+1, Alt+2 |
| Zoom the scan in / out | | Ctrl+Plus / Ctrl+Minus |
| Fit the scan to the pane | | Ctrl+0, or a double click on the scan |

On a Mac, Cmd works in place of Ctrl for the scan keys, and is the one to use where
macOS keeps Ctrl+← / Ctrl+→ for switching desktops. Cmd+← / Cmd+→ therefore do not jump
to the start or end of the line while you type in a value.

Each record has a **Done** checkbox in its upper right corner. Tick it when the record is
checked against the scan: the card turns grey and the list moves down to the next record.
Unticking brings it back. A done record can still be edited.

- `[unreadable]` cannot be dismissed. Jumping to it selects it, so typing replaces it
  with the reading; or delete it.
- Dismissing keeps you on the same record; ▼ then moves to the issue after the dismissed one.
- After the last issue of a book, ▼ moves on to the next book that has issues.
- Drag the line between the scan and the transcript to give either more room; a double
  click on it sets half and half. The app remembers where you left it.
- Scan: the wheel zooms, dragging pans, a double click fits the page to the pane. The
  scan keys work while you are typing in a value too.
- Going back to the folders or closing the window saves the value you are editing. If
  it cannot be saved (the file changed on disk, for instance), the app asks whether to
  go back to the edit or discard it.
- A book is shown part by part (births, marriages, deaths; or its one part), each under
  a heading with the part's title, its place and years when the part has its own, and
  how many of its records are ticked as done («5 / 182»).
- Parts are folded when a book is opened: only the headings show. Click a heading (or
  press Enter on it) to unfold or fold its records. A part also unfolds by itself when
  you land in it: ▼ / ▲ to an issue, the next record after a Done tick, or the place
  where you stopped last time. A book with a single part opens unfolded.
- **Draft / Done** beside a part's heading is the status of that part, written to
  `t.json` as the part's `status`. A new transcript is a draft; set Done when every
  record of the part is checked. A book whose parts are all done has a ✓ in the book
  list. It is your statement, not a count: the tool does not change it when you tick
  records.
- The panel shows how many records of the book are ticked as done out of all of them
  («12 / 47 done», green when the book is finished), and how many issues are left in the
  book and in all books. The book list shows the same two numbers for every book.

## What it writes

Inside the book's own folder:

- `t.json`: rewritten on every edit (UTF-8, two-space indent, keys in a fixed order).
  The file is replaced in one step, so a crash cannot leave half a file. An edit that
  changes a value also sets the book's `updatedAt` to today; ticking Done does not.
- `.backup/t.<date>-<time>.json`: a copy of the transcript as it was before the first
  edit of each time the folder is opened. Delete these when you no longer need them.
- `.done.json`: the records ticked as done, as a list of record ids. It is kept beside
  the transcript and not in it, so `t.json` stays a plain document of the spec. Delete
  the file to start a book's review over. Adding, moving or removing records in a text
  editor does not disturb the ticks of the others.

Outside the book folders there is one file, the app's own settings (the theme, the
language, list of recent folders and where you stopped in each): `~/Library/Application Support/Reviewer/settings.json`.

If `t.json` changes on disk while the book is open (another editor, a sync tool), the
next save is refused and the app reloads the file instead of overwriting it.

## The transcript format

`t.json` is a document of the
[Genealogical Document Spec](https://github.com/hedgehog-solutions-org/genealogical-document-spec),
version 1. The spec describes every key; this is what matters while reviewing:

- A book is made of `parts`. Each part has its own `fields`, `records` and `status`.
- A part's `fields` declares the columns of its records, in display order. The first is
  a record's headline and must be filled in every record of the part. Labels are shown
  in the interface language when the book has it, otherwise in English, otherwise in
  the book's own.
- Every record has an `id`, unique in the book. The app names a record by it when it
  saves a value, ticks Done or remembers where you stopped, so the id must not change.
- A record's `scans` are image file names in the same folder, without the extension
  (`.jpeg`, `.jpg`, `.png`, `.webp`, `.gif`). Use `[]` for a record with no scan.
- `updatedAt` is the day a value was last changed; the app keeps it itself.
- A part's `status` is `draft` (a machine reading no person has checked) or `done`.
- A record's `type` is shown when it has one; a record needs neither `type` nor `year`.
- You can edit record text, `no` and `date` in the app. Adding or deleting records and
  changing the book header or a part's fields are done in a text editor. A record you
  add by hand needs an id of its own: any 12 lower-case Latin letters and digits that
  no other record of the book has, for example `k3f9x2mq7a1c`.
- Keys the app does not know (`x-…`) are kept as they are.

### Books the app lists but does not open

A book the app cannot safely edit stays in the book list, greyed out, and is never
changed. The other books of the folder work as usual.

- **«record ids are missing or repeated: run check_books.py»**: a record has no `id`, or
  two records (or two parts) share one, usually after a record was copied in a text
  editor. With ids as addresses an edit could land on the wrong record, so the app
  stays out. `check_books.py` says which records; give each an id of its own.

### Which versions of the spec the app reads

Every version of the app reads the spec up to one version and no further: `SPEC` in
`src/reviewer/version.py`, shown beside the app's version on the home screen («Version 1.0.0 · spec
1.0»). A transcript says which version it follows in its `spec` key.

- A later minor version of the same major one (`1.3` in an app that reads `1.0`) opens:
  a minor version only adds keys, and the app keeps the keys it does not know.
- A later major version (`2.0`) is not opened and never changed: the app does not know
  its structure, and a guess could damage the file. The book stays in the list, greyed
  out, with its version and the one the app reads («… — spec 2.0, this app reads 1.x and
  earlier: update the app»). The other books of the folder work as usual, and
  `check_books.py` reports the book the same way.

## Checking transcripts

```
python3 check_books.py path/to/folder
```

Prints `N books, M records, K issues OK`, or one line per problem: anything the spec does
not allow (a missing or unknown key, a field that is not declared, an empty headline, a
year outside the book's years), and a scan that is not an image in the folder.

## Known limits

- One person at a time. There is no locking beyond the changed-on-disk check.
- Text typed right after a coloured word joins that word's mark. To add plain text
  there, dismiss the mark first.
- A literal `__` or `~~` in the source text is read as a mark.
- Undo (Cmd/Ctrl+Z) works while you are in a field, not after it has been saved.
