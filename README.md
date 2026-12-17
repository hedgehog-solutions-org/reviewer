<p align="center"><img src="docs/icon.png" width="128" alt="Reviewer"></p>

# Reviewer

Reviewer is a cross-platform desktop app for creating, reading and reviewing transcripts of genealogical documents against their scans.

It helps you to work with your documents offline, but also provides an easy way for collaboration and sharing transcripts with others.

![The review screen: a scanned spread of a 1758 confession list on the left, its transcript on the right with doubtful readings highlighted](docs/screenshot-review.png)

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

If there is no build for your system, run it from source.

## Use

1. Download document scans you plan to work on.
2. Ask your AI agent to transcribe the scans. The transcription file must follow the [document spec](https://github.com/hedgehog-solutions-org/genealogical-document-spec). There is also a set of [skills](https://github.com/hedgehog-solutions-org/genealogical-transcribing-skills) that should make your life easier.
3. Run the application, click the "Open folder" button and find the scans directory.

## Development

The app is a small local web server (Python, standard library only) and a web page, shown
in a native window by pywebview and packed by PyInstaller. The page is a Preact app in
TypeScript with a Sass style sheet, bundled by Vite into `build/web`, which the server and
the app serve. You need Python 3.10+ and Node 22.12+, 24 or 26+ (the versions Vitest runs on).

```
make setup     # the tools: ruff; Vite, TypeScript, ESLint, Vitest, Playwright
make lint      # ruff for Python; tsc and ESLint (Airbnb's rules and the project's own) for the page
make test      # builds the page, then the Python tests and the page's tests (Vitest)
make web       # build the page into build/web
make e2e-page  # the page in WebKit (Playwright); `npx playwright install webkit` once
make run       # the page in a browser: make run FOLDER=path/to/books
make app       # the app window, from source
make build     # the app for this system, tested: dist/Reviewer.dmg (macOS), .zip (Windows), .tar.gz (Linux)
```

While working on the page, run the server and Vite's dev server side by side:

```
python3 server.py path/to/books --no-open   # the API and the scans on localhost:8765
npm run dev                                  # the page on localhost:5173, redrawn as you edit
```
