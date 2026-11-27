# Changelog

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). The version
is the one in `src/reviewer/version.py`.

## [Unreleased]

### Added

- The app states the highest version of the Genealogical Document Spec it reads: `SPEC`
  in `src/reviewer/version.py`, shown beside the app's version on the home screen.
- A transcript of a later major version of the spec is not opened and never changed. It
  stays in the book list, greyed out, with its version and the one the app reads; the
  other books of the folder work as usual. `check_books.py` reports it the same way.
- A book with a missing or repeated record id is listed, greyed out, and is not opened:
  an edit could land on the wrong record.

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
