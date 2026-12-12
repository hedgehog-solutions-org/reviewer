"""A newer release of the app: what GitHub's answer about the latest release must be to be
believed, how versions compare, and which of its files is the one for this system.

Nothing in the answer is trusted: a release that is a draft or a prerelease, a version that is
not three numbers, a page or a file that is not this app's own on GitHub, is no release at all.
"""
import re
from dataclasses import dataclass

REPOSITORY = "hedgehog-solutions-org/reviewer"
RELEASES_PAGE = f"https://github.com/{REPOSITORY}/releases"
LATEST_RELEASE = f"https://api.github.com/repos/{REPOSITORY}/releases/latest"
VERSION_TEXT = re.compile(r"(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})")
DIGEST = re.compile(r"sha256:([0-9a-fA-F]{64})")
MAX_NOTES = 20_000  # characters of the release's notes shown; a longer text is cut
MAX_ASSET = 1_000_000_000  # bytes: a file larger than this is not taken for the app

# The file of each system, as the Release workflow names it (packaging/build.sh builds it).
MAC = "macos"
WINDOWS = "windows"
LINUX = "linux"
X64_MACHINES = ("x86_64", "amd64")
ASSET_ENDINGS = {MAC: "macos-universal.dmg", WINDOWS: "windows-x64.zip", LINUX: "linux-x64.tar.gz"}

# Why a download is refused: the release says no digest of the file, or the file is not the one it says.
NO_DIGEST = "no_digest"
MISMATCH = "mismatch"


@dataclass(frozen=True)
class Asset:
    name: str
    url: str
    size: int
    sha256: str | None  # lower-case hex, None when the release gives no digest of it


@dataclass(frozen=True)
class Release:
    version: str
    notes: str  # Markdown, as the changelog has it
    page: str  # the release's page on GitHub
    assets: tuple[Asset, ...]


def parse_version(text) -> tuple[int, int, int] | None:
    """`1.10.0` as (1, 10, 0); None for anything that is not three whole numbers."""
    match = VERSION_TEXT.fullmatch(text) if isinstance(text, str) else None
    return (int(match[1]), int(match[2]), int(match[3])) if match else None


def is_newer(version: str, running: str) -> bool:
    """Whether `version` comes after `running`, number by number (1.10.0 after 1.9.0)."""
    new, old = parse_version(version), parse_version(running)
    return new is not None and old is not None and new > old


def release_from(data) -> Release | None:
    """The release GitHub described in `data` (the latest release's JSON), or None when it is
    not a published full release of this app."""
    if not isinstance(data, dict) or data.get("draft") is not False or data.get("prerelease") is not False:
        return None
    tag = data.get("tag_name")
    if not isinstance(tag, str) or not tag.startswith("v") or parse_version(tag[1:]) is None:
        return None
    version = tag[1:]
    page = f"{RELEASES_PAGE}/tag/{tag}"
    if data.get("html_url") != page:
        return None
    notes = data.get("body")
    notes = notes.replace("\r\n", "\n")[:MAX_NOTES] if isinstance(notes, str) else ""
    assets = data.get("assets")
    files = (_asset(entry, tag) for entry in (assets if isinstance(assets, list) else []))
    return Release(version, notes, page, tuple(asset for asset in files if asset is not None))


def _asset(entry, tag: str) -> Asset | None:
    """A file of the release, when it is one GitHub serves from this app's release `tag`."""
    if not isinstance(entry, dict) or entry.get("state", "uploaded") != "uploaded":
        return None
    name, url, size = entry.get("name"), entry.get("browser_download_url"), entry.get("size")
    if not isinstance(name, str) or not re.fullmatch(r"[A-Za-z0-9._-]+", name):
        return None
    if url != f"https://github.com/{REPOSITORY}/releases/download/{tag}/{name}":
        return None
    if not isinstance(size, int) or isinstance(size, bool) or not 0 < size <= MAX_ASSET:
        return None
    digest = entry.get("digest")
    match = DIGEST.fullmatch(digest) if isinstance(digest, str) else None
    return Asset(name, url, size, match[1].lower() if match else None)


def asset_name(version: str, system: str, machine: str) -> str | None:
    """The file of release `version` that runs here (`system` one of MAC, WINDOWS, LINUX;
    `machine` as platform.machine() says it): the dmg is for every Mac; Windows and Linux
    have x64 builds only. None where there is none."""
    if system != MAC and machine.lower() not in X64_MACHINES:
        return None
    ending = ASSET_ENDINGS.get(system)
    return f"Reviewer-{version}-{ending}" if ending else None


def asset_for(release: Release, system: str, machine: str) -> Asset | None:
    name = asset_name(release.version, system, machine)
    return next((asset for asset in release.assets if asset.name == name), None)


def download_problem(asset: Asset, size: int, sha256: str) -> str | None:
    """Why a downloaded file of `size` bytes and that SHA-256 (hex) is not to be installed, or
    None when it is the very file the release describes."""
    if asset.sha256 is None:
        return NO_DIGEST
    if size != asset.size or sha256.lower() != asset.sha256:
        return MISMATCH
    return None
