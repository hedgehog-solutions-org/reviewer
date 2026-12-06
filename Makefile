# Development tasks. `make setup` once, then `make lint test`.
# The page is a Preact app in src/web, built by Vite into build/web (not kept in git), which
# the server and the app serve: `make web` after a change, or `npm run dev` beside
# `python3 server.py --no-open` while working on it. The Python package is src/reviewer.
PYTHON ?= python3
FOLDER ?=

.PHONY: setup web lint test e2e e2e-page run app build clean

setup:
	$(PYTHON) -m pip install ruff
	npm install --no-audit --no-fund

web:
	npm run --silent build

lint:
	$(PYTHON) -m ruff check .
	npm run --silent lint

# The Python tests serve the built page, so it is built first; REVIEWER_REQUIRE_BUILD makes a
# missing build a failure, where a Python-only run skips those tests.
test: web
	REVIEWER_REQUIRE_BUILD=1 PYTHONPATH=src $(PYTHON) -m unittest discover -s tests
	npm test --silent

# The end-to-end test against a repository server run on this computer: it starts nothing
# itself (README, "The end-to-end test", says how to start the server). Without
# REPOSITORY_URL it is skipped; with an address that is not this computer's, it refuses.
#   make e2e REPOSITORY_URL=http://127.0.0.1:8787 REPOSITORY_LOG=/path/to/server.log
e2e:
	REPOSITORY_URL=$(REPOSITORY_URL) REPOSITORY_LOG=$(REPOSITORY_LOG) PYTHONPATH=src \
		$(PYTHON) -m unittest discover -s tests -p test_end_to_end.py -v

# The page in WebKit (Playwright) against this repository's own server, with settings
# and books of its own in a temporary folder. `npx playwright install webkit` once.
e2e-page:
	npm run --silent e2e

run: web
	$(PYTHON) server.py $(FOLDER)

app: web packaging/.venv
	packaging/.venv/bin/python app.py

build:
	packaging/build.sh

packaging/.venv:
	$(PYTHON) -m venv packaging/.venv
	packaging/.venv/bin/pip install -q -r packaging/requirements.txt

clean:
	rm -rf build dist
