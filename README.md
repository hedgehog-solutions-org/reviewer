<p align="center"><img src="docs/icon.png" width="128" alt="Reviewer"></p>

# Reviewer

A desktop app for checking transcripts of scanned documents against the scans. The scan
is on the left, the transcript on the right. Doubtful readings are coloured; you fix or
accept them one by one, and every edit is written straight to the transcript file.

![The review screen: a scanned spread of a 1758 confession list on the left, its transcript on the right with doubtful readings highlighted](docs/screenshot-review.png)

It was made for archive registers (parish books, civil registry acts) transcribed by AI,
where the transcript is mostly right and a person has to settle the uncertain places.

Everything stays on your computer: the app reads and writes only the folder you open.

## Install

Download the file for your system from the
[latest release](https://github.com/hedgehog-solutions-org/reviewer/releases/latest):

- **macOS** (12 or newer, Apple silicon or Intel): `Reviewer-<version>-macos-universal.dmg`.
  Open it and drag **Reviewer** onto **Applications**.
- **Windows** (10 or 11, 64-bit): `Reviewer-<version>-windows-x64.zip`. Extract it and open
  `Reviewer.exe` in the extracted folder. The app is not signed, so Windows warns at the
  first launch: press **More info**, then **Run anyway**.
- **Linux** (x64, Ubuntu 22.04 or a system as new): `Reviewer-<version>-linux-x64.tar.gz`.
  Extract it and run `Reviewer/Reviewer`.

On macOS the app is not signed with an Apple developer certificate, so macOS refuses the
first launch. Allow it once:

- **macOS 15 or newer:** open Reviewer and press Done in the warning. Then go to System
  Settings → Privacy & Security, scroll to Security, press **Open Anyway** and confirm.
- **macOS 12 to 14:** right-click Reviewer in Applications, choose **Open**, then
  **Open** again in the warning.

On a system without a build, run it from source (below).

## Use

A book is a folder that holds the scans and a transcript named `t.json`:

```
1946 births/
  120645240_00316.jpeg
  120645240_00317.jpeg
  t.json
```

Press **Open folder…** and choose it, or a folder that contains several such folders.

<p align="center"><img src="docs/screenshot-home.png" width="640" alt="The home screen: recent folders on the left, the Open folder button in the middle, theme and language at the bottom"></p>

| In `t.json` | Meaning | On screen |
|---|---|---|
| `__Слабко__` | uncertain reading | yellow |
| `~~Сират~~` | barely legible, the text is a guess | red, struck through |
| `[unreadable]` | nothing could be read | red |

Click a value and type to correct it. **▼ ▲** move between doubtful places, **✓ Dismiss**
accepts a reading, and the **Done** box marks a record as checked.

Keys, what the app writes and where, and the known limits are in
[the manual](docs/manual.md).

`t.json` follows the
[Genealogical Document Spec](https://github.com/hedgehog-solutions-org/genealogical-document-spec).
To make one from scans with Claude Code, see
[genealogical-transcribing-skills](https://github.com/hedgehog-solutions-org/genealogical-transcribing-skills).

## Development

The app is a small local web server (Python, standard library only) and an HTML page,
shown in a native window by pywebview and packed by PyInstaller. The page is TypeScript,
compiled module for module to native ES modules (no bundler), with a Sass style sheet.
You need Python 3.10+ and, to build, lint and test the page, Node 20+.

```
make setup    # the tools: ruff; eslint, typescript, sass
make lint     # ruff for Python; tsc and eslint (Airbnb's rules) for the page
make test     # Python and TypeScript tests
make web      # build the page: src/web/assets/css and src/web/assets/js
make run      # the page in a browser: make run FOLDER=path/to/books
make app      # the app window, from source
make build    # the app for this system, tested: dist/Reviewer.dmg (macOS), .zip (Windows), .tar.gz (Linux)
```

- In a browser the Open folder… button is disabled: pass the folder with `FOLDER=`.
- `REVIEWER_ARCH=universal2 make build` builds one app for Apple silicon and Intel, if
  your Python is a universal one.
- The page runs in the system's web view (WebKit on macOS), so it must work in Safari 15.
- The built page (`src/web/assets/css`, `src/web/assets/js`) is not kept in git: `make
  run`, `make app` and `make build` build it; `npm run watch:css` and `npm run watch:ts`
  rebuild it as you edit.
- Python's tests need the package on the path: `PYTHONPATH=src` (the Makefile sets it).
- `src/reviewer/vendor/gds_validate.py` is a copy of the spec's reference validator;
  change it in the spec repository and copy it again.

The Python code is layered, and imports only point inwards (domain ← application ←
infrastructure, interfaces):

| Path | Role |
|---|---|
| `src/reviewer/domain/` | the rules, with no I/O: the transcript document and its edits, doubt marks, spec versions, done marks, preferences |
| `src/reviewer/application/` | the use cases: the library of books, the session (open folder, position), the settings; `ports.py` says what they need from outside |
| `src/reviewer/infrastructure/` | the ports on the file system: book folders, backups, `.done.json`, the settings file, the clock |
| `src/reviewer/interfaces/` | the ways in: `http/` (the page's API and its files), `desktop/` (the window), `cli/` |
| `src/reviewer/composition.py` | wires the file-system adapters into the use cases |
| `src/reviewer/version.py` | the version number and spec version, shown in the app and written into the build |
| `app.py`, `server.py`, `check_books.py` | entry points: the app, the page in a browser, the transcript checker |

The page is classes, one per file, each given what it works with in its constructor. A
fixed set of values is an enum, never a union of literals (the linter refuses one).
Classes in the HTML and the style sheet are BEM: a block (`.record`), its elements
(`.record__head`) and modifiers (`.record--done`); the scripts find elements by them.

| Path | Role |
|---|---|
| `src/web/index.html` | the page |
| `src/web/assets/ts/main.ts` | `ReviewerApp`: builds the page and moves between the screens |
| `src/web/assets/ts/api/` | `ReviewerApi` (one method per endpoint), `HttpClient`, `Answer`, the types the server sends |
| `src/web/assets/ts/domain/` | the transcript (`BookDocument`, `RecordValues`) and its doubt marks (`MarkedText`), no DOM |
| `src/web/assets/ts/i18n/` | `Translator`, and the strings in English and Ukrainian |
| `src/web/assets/ts/platform/` | `DesktopBridge`: the app window around the page |
| `src/web/assets/ts/screens/home/` | `HomeScreen` |
| `src/web/assets/ts/screens/review/` | `ReviewScreen`, which builds the review screen's parts (one class each: loading books, rendering, saving, issues, the scan, the divider, shortcuts…); `views/` wraps one drawn element each |
| `src/web/assets/scss/` | the style sheet, one partial per BEM block: `abstracts/` (variables, theme palettes, mixins), `base/`, `components/`, `screens/` |
| `src/web/assets/fonts/`, `src/web/assets/img/` | fonts and the logo |
| `packaging/` | PyInstaller recipe, build script (`build.sh`, for macOS, Windows and Linux), the dmg's read-me, the icons |
| `tests/` | Python tests (`test_*.py`, with `fixtures.py`) and the page's tests (`*.test.ts`) |

### Releasing

1. Set the version in `src/reviewer/version.py` and add its section to `CHANGELOG.md`.
2. Merge to `main`.
3. On GitHub: Actions → **Release** → Run workflow. It tests, builds the app for macOS,
   Windows and Linux on a runner of each (`.github/workflows/build.yml`, which CI runs on
   every change too), tests that each build opens, tags `v<version>` and publishes a
   release with the three files and the changelog section.

## Licence

The code is under the [MIT licence](LICENSE). The fonts in `src/web/assets/fonts` (Gilroy,
Cy Grotesk) and the Hedgehog Solutions logo are not: they are licensed to Hedgehog
Solutions and may not be reused in other projects.

Made by [Hedgehog Solutions](https://github.com/hedgehog-solutions-org).
