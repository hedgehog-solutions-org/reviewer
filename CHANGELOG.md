# Changelog

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). The version
is the one in `src/reviewer/version.py`.

## [1.2.0] - 2026-12-12

### Added

- **Updates.** The app learns of a new version when it starts, shows what is new in it, and
  on **Update** downloads it, puts it in place and starts again. **Later** and **Skip this
  version** leave the app as it is. Where the app cannot replace itself, it opens the
  download page.
- **Commits.** **Push** asks what the push is, in a few words. The book's log lists what was
  done a push or a decision at a time, newest first, and a click shows the changes in it.
- **A repository's rules.** A **Rules** link beside each repository opens its rules, and
  every sign-in asks you to accept them.
- **Messages from a repository.** The bell shows what a repository's admin wrote to everyone
  who uses it; a dot marks what you have not seen, and an important message opens by itself.
- A **GitHub** button on the home screen opens the app's page.

The commits, the rules and the messages need a repository of the Genealogical Repository
Protocol 1.1; with an older one the app works as before.

## [1.1.0] - 2026-12-12

### Added

- **Repositories.** Find a book or a record in a shared repository and download it. Send
  your corrections with **Push** and take in what others wrote with **Pull**. A moderator
  reviews what you send, record by record. **Publish** sends a book of your own. Only
  transcripts are sent, never scans.
- **Sign-in** by a code sent to your e-mail, in **Settings**.
- **History.** Every record shows who changed it last, and a click opens its whole history.
  The book's log lists everything done in the book.
- **Discussion** for each book of a repository: comments in threads, `@` to tag someone,
  answers by e-mail.
- **Find in the book** with ⌘F (Ctrl+F).
- **Keys for marking:** ⌘U uncertain, ⌘G a guess, ⌘R unreadable. ⌘P pulls and ⌘K pushes.
- **Offline** is shown in place of Pull and Push when there is no network.
- A transcript may be named `<id>.json`, after the book's `id`.
- A book the app cannot read safely is listed greyed out and not opened: one of a later
  version of the spec, or with missing or repeated record ids.
- The home screen shows which version of the Genealogical Document Spec the app reads.

### Changed

- A book is made of **parts**, as the Genealogical Document Spec 1.0 has them. A part folds
  under its heading and has its own Draft / Done.
- A button's hint is the app's own tooltip, in place of the system's: it fades in and out,
  and shows on keyboard focus too.
- Parts, dialogs and the discussion open and close with a short motion. With **Reduce
  motion** on nothing moves.
- A wait shows the grey shape of what is coming, and a turning ring on the button at work,
  instead of «Loading…».
- Records are known by id: `.done.json` holds record ids.
- `check_books.py` uses the spec's current validator.
- The page is rewritten in Preact and the code is reorganised under `src/`. The app is
  started from source with `app.py` (was `reviewer.py`).

### Fixed

- Text typed while an earlier save was under way is no longer lost.
- Enter that confirms a word typed with an input method no longer ends the edit.
- The caret stays in the value after a doubt mark is dismissed or added.
- **Next issue** no longer skips a book.
- A book whose values are numbers, or whose records lack scans, opens.
- A settings file written by a newer version no longer opens a blank window.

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
