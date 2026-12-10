# Changelog

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). The version
is the one in `src/reviewer/version.py`.

## [Unreleased]

### Added


- **⌘F** (Ctrl+F) finds a text in the open book, as a browser does in a page. A bar above the
  transcript takes the text and says which place of how many you are at («3 of 17»); every
  place is drawn in violet over the values, the current one stronger. It looks in every
  value, in folded parts too, whatever the case of the letters. Enter and Shift+Enter (or ▼ ▲,
  or ⌘G and ⇧⌘G while the bar is open) go from place to place, each selecting its record and
  unfolding its part; Esc closes the bar and leaves the place selected in its value. A button with a magnifying
  glass, under the book-details one, opens the bar too.

### Changed

- Pull is now **⌘P** (Ctrl+P): ⌘F, which it was, finds a text. The Pull button's title says
  the new key.
- What opens and closes now moves instead of appearing at once: a part of the transcript
  unfolds and folds by its height, every dialog fades in and out with a slight rise, and the
  discussion and the records cross-fade when one takes the other's place. The list of people
  to tag and the question before a form's changes are discarded fade in. It takes under a
  fifth of a second. With **Reduce motion** on in the system settings nothing moves: a short
  fade is left, and a part folds at once.
- A wait is now drawn, not written as «Loading…». What is being read shows the grey shape of
  what is coming, in its place, so nothing jumps when it arrives: the rows of an item's
  history, of the book's history of changes, of the changes to push and of the repositories,
  the comments of a discussion, the books or records being searched for, the fields of the
  book's details, and the parts of a book that is opening. A button at work shows a small
  turning ring beside its words and is not dimmed with the others (**Pulling…**,
  **Pushing…**, **Keeping…**, **Publishing…**, **Saving…**, **Downloading…**, **Adding…**,
  **Signing out…**, **Removing…**, and **Loading…** on **Load more**); so do **Opening…** on
  the home page, the search for the archive file before publishing, the next page of the
  book's history of changes, and, new, the button that sends a comment, the sign-in code or
  the sign-in itself. Neither is shown for a wait shorter than a fifth of a second, so
  nothing flashes. A screen reader still hears the words, and that the list is busy. With
  **Reduce motion** on the grey shapes do not shimmer, and the ring turns slowly.

### Fixed

- The line on a record, a part's status and the description of a book downloaded before the
  line named who wrote the text no longer names the moderator who accepted or approved it
  («accepted · …»): until the next pull such an item shows a line only when its last action
  wrote the text, and the next pull, signed in or not, takes every item's line again.

## [1.2.0] - 2026-12-06

### Added

- A discussion for each book of a repository. The speech-bubble icon in the bar shows how
  many comments the book has, with a dot while some are new to you. It opens the comments in
  the right-hand pane, in place of the records, in threads, where you can answer any of them, tag someone by typing `@` and their name, and
  remove your own comment (a moderator can remove any). Comments are plain text. Anyone can
  read them; you sign in to write. The repository e-mails the person who published the book
  about every comment, and everyone else only about answers to their comments and comments
  that tag them. A reply to such an e-mail goes into the discussion, marked **by e-mail**.

### Changed

- The line on a record, a part's status and the description, and the line of a record found by
  a search, no longer show an e-mail address: the item's history and the book's log keep it,
  beside each entry.
- The page is rewritten as a Preact app, bundled by Vite, with no change in what it does
  or how it looks. Its sources are under `src/web/src`; the app carries the built page.

### Fixed

- Text you typed is no longer lost when the answer to an earlier save of the same value
  arrives after you typed more, when you fold a part while an earlier save is under way,
  or when a save is refused after you typed more.
- Enter that confirms a word typed with an input method (composition) no longer ends the
  edit.
- After dismissing or adding a doubt mark, the caret stays in the value.
- Moving to the next issue across books no longer skips a book when the book list's count
  of its issues is out of date.
- Typing into a book just opened, before its repository state arrives, no longer shows
  the previous book's repository marks; Alt+N waits until the book's own state has
  arrived.
- **Undo**, **Keep mine**, **Take theirs**, **Send again** or **Remove** refused, or left
  unanswered, after you closed the commit dialog is said at once, and shown again on its
  card the next time the dialog opens.
- The focus goes back to **Book details** when its form closes; **Move up** in the form
  keeps the focus on the author moved; the book's log puts the focus in its list when it
  opens.
- **Find a book or a record…** asks afresh which books you already have each time it
  opens; it kept an out-of-date list before.
- When choosing a book in the list gets no answer from the app, the list shows the open
  book again.
- When **Publish** cannot check the repository for the same book because the app does not
  answer, it says so as it asks you to confirm.
- Text typed into one value is kept when the book is read again after another value's
  save met a newer version of the file.
- Dismissing a doubt mark that touches the one before it takes away the mark the caret is
  in, and a dismiss the app refuses brings the mark's count back.
- A book whose values are numbers, whose fields have a plain label, or whose records lack
  scans opens, with those values shown as text, instead of saying the app is not
  responding.
- A settings file written by a newer version, with a theme this one does not know, opens
  in the system theme instead of a blank window.
- A tick, a value saved, or a sign-in asked for while the same book was read again, or
  after another book was opened, is applied to the right book or not at all.
- A refusal on the commit dialog that comes after it was opened again is shown on its card.

## [1.1.0] - 2026-12-01

### Added

- Working with transcription repositories, servers of the Genealogical Repository
  Protocol. **Find a book or a record…** on the home screen searches one, its books by
  title, place or description, or its records by a name (spellings match, «Сергій» finds
  «Сергей»; forms of a name do not), and downloads a book into a folder, at a record when
  found by one; a book already in a recent folder offers **Open**. **Settings** lists the
  repositories, adds one by its address (shown beside its name) and signs in and out, by a
  code sent by e-mail, a first sign-in asking for a name and consent. A repository reviews
  a book item by item: each record, each part's Done and the description is not reviewed,
  accepted or (a record) rejected. A book from a repository has, in the top bar, two numbers
  (↓ what is new there, ↑ what you would send) and three icon buttons: the book's log, Pull
  and Push; Alt+N goes to the next record not reviewed. What you wrote and no moderator
  accepted yet goes in at once, anything else as a suggestion. **Push** opens a commit
  dialog: every local change with a tick, so that you send only what you choose (a part's
  Done only with its records), and says what became of each one sent
  (rejected with the moderator's note, outdated), a moved record's place before and after,
  the records and suggestions a moderator rejected with **Edit**, **Send again** and
  **Remove**, conflicts side by side with **Keep mine** and **Take theirs**,
  and **Undo**. Every record, part status and the description shows
  a line (date, what was done, who wrote the text, with the address, which a click copies;
  an amber edge marks your waiting suggestion), and its whole history opens in a dialog,
  newest first, with what each change changed. The book's log, one click from the bar, lists
  everything anyone did in the book, with a details pane and **Show in the book**. E-mail
  addresses are shown beside names, to everyone, as in a public repository; the consent
  sentence says so. A part's heading stays at the top while its records scroll.
  **Book details** edits a book's details in a form, the first step of **Publish…**, which
  sends a local book, warning of other transcripts of the same archive file and settling a
  publication that was cut short. A book a moderator removed says so with the note, and
  **Keep as a local book** keeps it. The Hedgehog Solutions Repository is built in. Only
  transcripts are sent, never scans; what the app keeps of a repository is in
  `.repository.json` beside the book, and sign-in sessions in `tokens.json`, readable only
  by you. A book published or downloaded earlier is brought up to date by its first pull,
  which changes nothing in its transcript; until then, opening it writes no file. The
  manual has a new chapter, "Working with a repository".

- A book's transcript may be named `<id>.json`, after its `id`, as documents in a
  published collection are. `check_books.py` checks such a file under its name.
- The app states the highest version of the Genealogical Document Spec it reads: `SPEC`
  in `src/reviewer/version.py`, shown beside the app's version on the home screen.
- A transcript of a later major version of the spec is not opened and never changed. It
  stays in the book list, greyed out, with its version and the one the app reads; the
  other books of the folder work as usual. `check_books.py` reports it the same way.
- A book with a missing or repeated record id is listed, greyed out, and is not opened:
  an edit could land on the wrong record.
- The marking buttons are icons beside the issue arrows, with keys of their own: ⌘U (Ctrl+U
  on Windows) marks the selected text as uncertain, ⌘G as a guess, ⌘R as unreadable
  (Alt+Enter dismisses, as before). ⌘F pulls and ⌘K opens Push.
- With no network connection, the top bar of a book from a repository says **Offline** in
  place of the log, Pull and Push.

### Changed

- The code is reorganised, with no change in what the app does. The sources are under
  `src/`: the Python is the `src/reviewer` package in layers (domain, application,
  infrastructure, interfaces), and the page is `src/web`: its script is TypeScript
  (classes, checked by Airbnb's rules), its style sheet Sass with BEM classes, and its
  fonts and pictures are under `src/web/assets`. The app is started from source with
  `app.py` (was `reviewer.py`).
- The app reads the Genealogical Document Spec 1.0 as it now stands: a book made of
  parts, each with its own fields, records and status, and records with ids. Parts are
  shown one after another under headings.
- A part's records fold under its heading. Parts are folded when a book is opened, and
  unfold on a click or when the next issue, the next record or the remembered place is
  in them; a book with one part opens unfolded. The heading shows how many of the
  part's records are done.
- Draft / Done is set per part, beside the part's heading. A book has a ✓ in the list
  when all its parts are done.
- Records are named by id in saves, Done ticks and the remembered place. `.done.json`
  holds record ids.
- `check_books.py` uses the spec's current validator and names a missing scan by part
  and record.

## [1.0.0] - 2026-11-26

The first public release.

### Added

- Review screen: the scan beside the transcript, doubtful readings in colour, moving
  between them, dismissing, marking, a Done tick per record and a status per book.
- Home screen: open a folder or drop one on the window, recent folders, light and dark
  themes, English and Ukrainian.
- Every edit is saved to `t.json` at once, with a backup per session and a refusal to
  overwrite a file that changed on disk.
- Transcripts follow the Genealogical Document Spec 1.0. `check_books.py` checks them
  with the spec's reference validator; keys the app does not know are kept.
- The app for macOS (Apple silicon and Intel, a dmg), Windows (x64, a zip) and Linux (x64, a tar.gz).
  Each is built on its own system and opened there before it is released.
