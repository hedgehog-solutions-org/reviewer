"""Taking a downloaded app out of its archive, safely: nothing may be written outside the
folder it is unpacked into.

Every entry is looked at before anything is written. A name that is absolute or has `..` in it,
a path or a link that leads out once the archive's own links are followed, a link in a zip, a
device, two entries of one name, or more than MAX_UNPACKED bytes in all: the archive is refused
whole.
"""
import posixpath
import stat
import tarfile
import zipfile
from pathlib import Path

from reviewer.application.updating import InstallFailed

MAX_UNPACKED = 4_000_000_000  # bytes: the app unpacked is a few hundred megabytes
MAX_HOPS = 40  # links followed one after another: more is a loop


def extract_tar(archive: Path, into: Path) -> None:
    """The .tar.gz `archive` unpacked into the folder `into`. InstallFailed when it is not a
    tar or not a safe one."""
    try:
        with tarfile.open(archive, "r:*") as tar:
            members = tar.getmembers()
            _check_tar(members)
            into.mkdir(parents=True, exist_ok=True)
            if hasattr(tarfile, "data_filter"):
                # The filter checks again, as the files are written, where each link really leads.
                tar.extractall(into, filter="data")
            else:
                tar.extractall(into)
    except (tarfile.TarError, EOFError) as problem:
        raise InstallFailed(f"the archive cannot be read: {problem}") from None


def extract_zip(archive: Path, into: Path) -> None:
    """The .zip `archive` unpacked into the folder `into`. InstallFailed when it is not a zip
    or not a safe one."""
    try:
        with zipfile.ZipFile(archive) as packed:
            entries = packed.infolist()
            names = [entry.filename for entry in entries]
            _check_names(names)
            if any(stat.S_ISLNK(entry.external_attr >> 16) for entry in entries):
                raise InstallFailed("the archive holds a link")
            if sum(entry.file_size for entry in entries) > MAX_UNPACKED:
                raise InstallFailed("the archive is too large unpacked")
            into.mkdir(parents=True, exist_ok=True)
            packed.extractall(into)
    except (zipfile.BadZipFile, EOFError) as problem:
        raise InstallFailed(f"the archive cannot be read: {problem}") from None


def _check_tar(members: list[tarfile.TarInfo]) -> None:
    _check_names([member.name for member in members])
    if any(not (member.isfile() or member.isdir() or member.issym() or member.islnk()) for member in members):
        raise InstallFailed("the archive holds a device or a pipe")
    if sum(member.size for member in members if member.isfile()) > MAX_UNPACKED:
        raise InstallFailed("the archive is too large unpacked")
    links = {posixpath.normpath(member.name): member.linkname for member in members if member.issym()}
    for member in members:
        folder = posixpath.dirname(posixpath.normpath(member.name))
        if _resolved(folder, links) is None:
            raise InstallFailed(f"a path goes out of the archive through a link: {member.name}")
        if member.issym() and (member.linkname.startswith("/")
                               or _resolved(posixpath.join(folder, member.linkname), links) is None):
            raise InstallFailed(f"a link leads out of the archive: {member.name}")
        if member.islnk() and (not _inside(member.linkname) or _resolved(member.linkname, links) is None):
            raise InstallFailed(f"a link leads out of the archive: {member.name}")


def _resolved(path: str, links: dict[str, str], hops: int = 0) -> str | None:
    """Where the archive's path `path` leads once unpacked, each of its links followed: a path
    inside the folder ("" for the folder itself), or None when it leads out, or round in a loop."""
    if hops > MAX_HOPS:
        return None
    parts: list[str] = []
    for part in path.split("/"):
        if part in ("", "."):
            continue
        if part == "..":
            if not parts:
                return None
            parts.pop()
            continue
        parts.append(part)
        target = links.get("/".join(parts))
        if target is not None:
            if target.startswith("/"):
                return None
            led = _resolved("/".join([*parts[:-1], target]), links, hops + 1)
            if led is None:
                return None
            parts = led.split("/") if led else []
    return "/".join(parts)


def _check_names(names: list[str]) -> None:
    cleaned = []
    for name in names:
        if not _inside(name):
            raise InstallFailed(f"a path leads out of the archive: {name}")
        cleaned.append(_clean(name))
    if len(set(cleaned)) != len(cleaned):
        raise InstallFailed("the archive names one path twice")


def _inside(name: str) -> bool:
    """Whether the archive's path `name` is a plain path under the folder it is unpacked into
    (where it leads through the archive's links is `_resolved`'s)."""
    if not name or name.startswith("/") or "\\" in name or ":" in name or "\0" in name:
        return False
    return ".." not in name.split("/")


def _clean(name: str) -> str:
    return posixpath.normpath(name)
