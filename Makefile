# Development tasks. `make setup` once, then `make lint test`.
# The page is built from src/web/assets/scss and src/web/assets/ts into assets/css and
# assets/js (not kept in git): `make web` after a change, or `npm run watch:css` and
# `npm run watch:ts` while working on it. The Python package is src/reviewer.
PYTHON ?= python3
FOLDER ?=

.PHONY: setup web lint test run app build clean

setup:
	$(PYTHON) -m pip install ruff
	npm install --no-audit --no-fund

web:
	npm run --silent build

lint:
	$(PYTHON) -m ruff check .
	npm run --silent lint

test:
	PYTHONPATH=src $(PYTHON) -m unittest discover -s tests
	npm test --silent

run: web
	$(PYTHON) server.py $(FOLDER)

app: web packaging/.venv
	packaging/.venv/bin/python app.py

build:
	packaging/build_mac.sh

packaging/.venv:
	$(PYTHON) -m venv packaging/.venv
	packaging/.venv/bin/pip install -q -r packaging/requirements.txt

clean:
	rm -rf build dist src/web/assets/css src/web/assets/js
