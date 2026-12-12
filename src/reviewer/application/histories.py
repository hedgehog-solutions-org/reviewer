"""A history of a record, a part's status or the description, a page of the book's log, a page of its
commits, or a commit and a page of its entries, as the page is given it: the protocol's keys of each
entry or commit, of their kinds. An entry has the e-mail address of the account that acted; none is
inside a diff (an `authors` line has no `email`)."""
import copy

from reviewer.application.refusals import bad_answer

# A history as the page is given it: the protocol's keys of an entry, each of its kind
# (anything else a repository adds is left out), the latest entries only when there are more.
ENTRY_KEYS = {"at": str, "by": str, "action": str}
ENTRY_OPTIONAL = {"email": str, "version": int, "suggestion": str, "note": str, "selfApproved": bool}
# What an entry of the book's log has besides: which item it is about, and its record's title.
LOG_OPTIONAL = {"item": str, "record": str, "part": str, "title": str}
HISTORY_LIMIT = 500
LOG_PAGE = 100  # the most entries of a page of the log: the protocol's largest page
COMMIT_PAGE = 100  # the most commits of a page, or entries of a commit's page: the protocol's largest
COMMIT_KEYS = {"id": str, "at": str, "by": str}
COMMIT_OPTIONAL = {"email": str, "message": str}


def _scrubbed(value):
    """`value` without any `email` key, however deep: no address leaves inside a diff."""
    if isinstance(value, dict):
        return {k: _scrubbed(v) for k, v in value.items() if k != "email"}
    if isinstance(value, list):
        return [_scrubbed(v) for v in value]
    return value


def _diff(lines) -> list[dict] | None:
    """A history entry's diff as the page is given it, each line {path, before?, after?}; None
    when it is not one."""
    if not isinstance(lines, list):
        return None
    found = []
    for line in lines:
        if not isinstance(line, dict) or not isinstance(line.get("path"), str):
            return None
        found.append({"path": line["path"]} | {key: _scrubbed(copy.deepcopy(line[key]))
                                                for key in ("before", "after") if key in line})
    return found


def _entry(entry, optional: dict) -> dict:
    """One entry as the page is given it: ENTRY_KEYS and the `optional` keys of their kinds, its
    diff; bad_answer when it lacks one of ENTRY_KEYS."""
    if not isinstance(entry, dict) or not all(isinstance(entry.get(k), kind) for k, kind in ENTRY_KEYS.items()):
        raise bad_answer()
    kept = {key: entry[key] for key in ENTRY_KEYS}
    for key, kind in (ENTRY_OPTIONAL | optional).items():
        value = entry.get(key)
        if isinstance(value, kind) and (kind is bool or not isinstance(value, bool)):
            kept[key] = value
    diff = _diff(entry.get("diff"))
    if diff is not None:
        kept["diff"] = diff
    return kept


def _listed(answer) -> list:
    """The `entries` list of an answer; bad_answer when it has none."""
    found = answer.get("entries") if isinstance(answer, dict) else None
    if not isinstance(found, list):
        raise bad_answer()
    return found


def entries(answer) -> list[dict]:
    """The entries of a history answer, as ENTRY_KEYS says; bad_answer when it is not one."""
    return [_entry(entry, {}) for entry in _listed(answer)[-HISTORY_LIMIT:]]


def log_entries(answer) -> dict:
    """A page of the book's log, {entries, next}: the entries as `entries` keeps them, newest
    first, with the keys of LOG_OPTIONAL, at most LOG_PAGE of them; `next` the repository's cursor
    or None. bad_answer when the answer is not one."""
    found = [_entry(entry, LOG_OPTIONAL) for entry in _listed(answer)[:LOG_PAGE]]
    return {"entries": found, "next": _cursor(answer)}


def _is_count(value) -> bool:
    return isinstance(value, int) and not isinstance(value, bool)


def _counts(value) -> dict:
    """A commit's `counts`, {item: {action: number}}: what is not of that shape is left out."""
    if not isinstance(value, dict):
        return {}
    found = {}
    for item, actions in value.items():
        if isinstance(actions, dict):
            counted = {action: number for action, number in actions.items() if _is_count(number)}
            if counted:
                found[item] = counted
    return found


def _commit(commit) -> dict:
    """One commit as the page is given it: COMMIT_KEYS and the COMMIT_OPTIONAL ones of their kinds,
    how many `entries` it holds and its `counts`; bad_answer when it lacks one of the first or
    has no whole `entries`."""
    if not isinstance(commit, dict) or not all(isinstance(commit.get(k), kind) for k, kind in COMMIT_KEYS.items()) \
            or not _is_count(commit.get("entries")):
        raise bad_answer()
    kept = {key: commit[key] for key in COMMIT_KEYS}
    for key, kind in COMMIT_OPTIONAL.items():
        if isinstance(commit.get(key), kind):
            kept[key] = commit[key]
    return kept | {"entries": commit["entries"], "counts": _counts(commit.get("counts"))}


def _cursor(answer) -> str | None:
    cursor = answer.get("next")
    return cursor if isinstance(cursor, str) and cursor else None


def commits_page(answer) -> dict:
    """A page of the book's commits, {commits, next}: each as `_commit` keeps it, newest first, at
    most COMMIT_PAGE of them; `next` the repository's cursor or None. bad_answer when the answer
    is not one."""
    found = answer.get("commits") if isinstance(answer, dict) else None
    if not isinstance(found, list):
        raise bad_answer()
    return {"commits": [_commit(commit) for commit in found[:COMMIT_PAGE]], "next": _cursor(answer)}


def commit_page(answer) -> dict:
    """A commit and a page of its entries, {commit, entries, next}: the entries as the log's are
    kept, oldest first, at most COMMIT_PAGE of them. bad_answer when the answer is not one."""
    if not isinstance(answer, dict):
        raise bad_answer()
    found = [_entry(entry, LOG_OPTIONAL) for entry in _listed(answer)[:COMMIT_PAGE]]
    return {"commit": _commit(answer.get("commit")), "entries": found, "next": _cursor(answer)}
