"""The rules of a newer release (domain/updates.py) and of the version skipped (domain/preferences.py):
no network, no files."""
import copy
import unittest

from reviewer.domain.preferences import Preferences
from reviewer.domain.updates import (
    LINUX,
    MAC,
    MAX_ASSET,
    MAX_NOTES,
    MISMATCH,
    NO_DIGEST,
    RELEASES_PAGE,
    WINDOWS,
    Asset,
    asset_for,
    asset_name,
    download_problem,
    is_newer,
    parse_version,
    release_from,
)

DIGEST = "ab" * 32
DOWNLOADS = "https://github.com/hedgehog-solutions-org/reviewer/releases/download/v1.2.0/"
NOTES = "### Added\n\n- **Updates.** The app learns of a newer version\n  and installs it.\n"


def file_of(name: str, size: int = 1000, digest: object = f"sha256:{DIGEST}") -> dict:
    return {"name": name, "browser_download_url": DOWNLOADS + name, "size": size, "digest": digest,
            "state": "uploaded", "content_type": "application/octet-stream"}


# GitHub's answer for the latest release, as the Release workflow publishes it (the keys the app reads, and a few more).
LATEST = {
    "tag_name": "v1.2.0",
    "name": "Reviewer 1.2.0",
    "draft": False,
    "prerelease": False,
    "html_url": f"{RELEASES_PAGE}/tag/v1.2.0",
    "body": NOTES.replace("\n", "\r\n"),
    "author": {"login": "someone"},
    "assets": [file_of("Reviewer-1.2.0-macos-universal.dmg"), file_of("Reviewer-1.2.0-windows-x64.zip"),
               file_of("Reviewer-1.2.0-linux-x64.tar.gz")],
}


def latest(**changes) -> dict:
    answer = copy.deepcopy(LATEST)
    answer.update(changes)
    return answer


class VersionTest(unittest.TestCase):
    def test_a_version_is_three_whole_numbers(self):
        self.assertEqual(parse_version("1.10.0"), (1, 10, 0))
        for text in ("1.2", "1.2.3.4", "v1.2.3", "1.2.3-beta", "01.2.3", "1.2.x", " 1.2.3", "", None, 1.2, "1" * 20 + ".0.0"):
            self.assertIsNone(parse_version(text), text)

    def test_versions_are_compared_number_by_number(self):
        self.assertTrue(is_newer("1.10.0", "1.9.0"))
        self.assertTrue(is_newer("2.0.0", "1.99.99"))
        self.assertTrue(is_newer("1.1.1", "1.1.0"))
        self.assertFalse(is_newer("1.9.0", "1.10.0"))
        self.assertFalse(is_newer("1.1.0", "1.1.0"))
        self.assertFalse(is_newer("1.0.9", "1.1.0"))

    def test_a_version_that_is_not_one_is_never_newer(self):
        self.assertFalse(is_newer("9.9", "1.1.0"))
        self.assertFalse(is_newer("2.0.0", "unknown"))


class AssetChoiceTest(unittest.TestCase):
    def test_every_mac_takes_the_universal_dmg(self):
        for machine in ("arm64", "x86_64"):
            self.assertEqual(asset_name("1.2.0", MAC, machine), "Reviewer-1.2.0-macos-universal.dmg")

    def test_windows_and_linux_take_their_x64_builds(self):
        self.assertEqual(asset_name("1.2.0", WINDOWS, "AMD64"), "Reviewer-1.2.0-windows-x64.zip")
        self.assertEqual(asset_name("1.2.0", LINUX, "x86_64"), "Reviewer-1.2.0-linux-x64.tar.gz")

    def test_there_is_no_build_for_another_machine_or_system(self):
        self.assertIsNone(asset_name("1.2.0", LINUX, "aarch64"))
        self.assertIsNone(asset_name("1.2.0", WINDOWS, "ARM64"))
        self.assertIsNone(asset_name("1.2.0", "", "x86_64"))
        self.assertIsNone(asset_name("1.2.0", "freebsd", "amd64"))

    def test_the_file_of_this_system_is_found_in_the_release(self):
        release = release_from(LATEST)
        self.assertEqual(asset_for(release, LINUX, "x86_64"),
                         Asset("Reviewer-1.2.0-linux-x64.tar.gz", DOWNLOADS + "Reviewer-1.2.0-linux-x64.tar.gz", 1000, DIGEST))
        self.assertIsNone(asset_for(release_from(latest(assets=LATEST["assets"][:1])), LINUX, "x86_64"))


class ReleaseTest(unittest.TestCase):
    def test_the_latest_release_is_read(self):
        release = release_from(LATEST)
        self.assertEqual(release.version, "1.2.0")
        self.assertEqual(release.page, "https://github.com/hedgehog-solutions-org/reviewer/releases/tag/v1.2.0")
        self.assertEqual(release.notes, NOTES)
        self.assertEqual([asset.name for asset in release.assets],
                         ["Reviewer-1.2.0-macos-universal.dmg", "Reviewer-1.2.0-windows-x64.zip", "Reviewer-1.2.0-linux-x64.tar.gz"])

    def test_a_draft_or_a_prerelease_is_no_release(self):
        for changes in ({"draft": True}, {"prerelease": True}, {"draft": None}, {"prerelease": "false"}):
            self.assertIsNone(release_from(latest(**changes)), changes)
        without = copy.deepcopy(LATEST)
        del without["draft"]
        self.assertIsNone(release_from(without))

    def test_what_is_not_a_release_of_this_app_is_none(self):
        for answer in (None, [], "v1.2.0", 12, {"message": "API rate limit exceeded"}, {}):
            self.assertIsNone(release_from(answer), answer)
        for tag in ("1.2.0", "v1.2", "v1.2.0-rc.1", "release-1.2.0", None, 120, "v1.2.0/../../x"):
            self.assertIsNone(release_from(latest(tag_name=tag, html_url=f"{RELEASES_PAGE}/tag/{tag}")), tag)

    def test_a_page_other_than_the_releases_own_on_github_is_refused(self):
        for page in ("https://evil.example/hedgehog-solutions-org/reviewer/releases/tag/v1.2.0",
                     "javascript:alert(1)", f"{RELEASES_PAGE}/tag/v1.3.0", None, f"{RELEASES_PAGE}/tag/v1.2.0?x=1"):
            self.assertIsNone(release_from(latest(html_url=page)), page)

    def test_notes_that_are_not_text_are_none_and_long_ones_are_cut(self):
        for body in (None, 12, ["- a"], {"text": "a"}):
            self.assertEqual(release_from(latest(body=body)).notes, "", body)
        self.assertEqual(len(release_from(latest(body="x" * (MAX_NOTES * 3))).notes), MAX_NOTES)

    def test_a_file_not_served_from_this_release_on_github_is_left_out(self):
        name = "Reviewer-1.2.0-linux-x64.tar.gz"
        hostile = [
            "not a file", None, [name],
            file_of(name) | {"browser_download_url": "https://evil.example/" + name},
            file_of(name) | {"browser_download_url": DOWNLOADS.replace("v1.2.0", "v1.1.0") + name},
            file_of(name) | {"browser_download_url": "http://github.com/hedgehog-solutions-org/reviewer/releases/download/v1.2.0/" + name},
            file_of("../" + name) | {"browser_download_url": DOWNLOADS + "../" + name},
            file_of(name, size=0), file_of(name, size=-5), file_of(name, size=True), file_of(name, size="1000"),
            file_of(name, size=MAX_ASSET + 1), file_of(name) | {"state": "open"}, {"name": name},
        ]
        for entry in hostile:
            self.assertEqual(release_from(latest(assets=[entry])).assets, (), entry)
        self.assertEqual(release_from(latest(assets="all")).assets, ())

    def test_a_digest_that_is_not_a_sha256_is_none(self):
        name = "Reviewer-1.2.0-linux-x64.tar.gz"
        for digest in (None, "", DIGEST, "sha512:" + DIGEST, "sha256:" + DIGEST[:-1], "sha256:" + "zz" * 32, 12):
            self.assertIsNone(release_from(latest(assets=[file_of(name, digest=digest)])).assets[0].sha256, digest)
        upper = release_from(latest(assets=[file_of(name, digest="sha256:" + DIGEST.upper())]))
        self.assertEqual(upper.assets[0].sha256, DIGEST)


class DownloadCheckTest(unittest.TestCase):
    ASSET = Asset("Reviewer-1.2.0-linux-x64.tar.gz", DOWNLOADS + "Reviewer-1.2.0-linux-x64.tar.gz", 1000, DIGEST)

    def test_the_file_the_release_describes_is_taken(self):
        self.assertIsNone(download_problem(self.ASSET, 1000, DIGEST))
        self.assertIsNone(download_problem(self.ASSET, 1000, DIGEST.upper()))

    def test_another_size_or_digest_is_refused(self):
        self.assertEqual(download_problem(self.ASSET, 999, DIGEST), MISMATCH)
        self.assertEqual(download_problem(self.ASSET, 1001, DIGEST), MISMATCH)
        self.assertEqual(download_problem(self.ASSET, 1000, "cd" * 32), MISMATCH)

    def test_a_file_the_release_gives_no_digest_of_is_refused(self):
        unsigned = Asset(self.ASSET.name, self.ASSET.url, 1000, None)
        self.assertEqual(download_problem(unsigned, 1000, DIGEST), NO_DIGEST)


class SkippedVersionTest(unittest.TestCase):
    def test_the_version_skipped_is_kept(self):
        preferences = Preferences()
        preferences.skip("1.2.0")
        self.assertEqual(Preferences.from_dict(preferences.to_dict()).skipped, "1.2.0")

    def test_none_is_skipped_at_first(self):
        self.assertEqual(Preferences.from_dict({}).skipped, "")
        self.assertEqual(Preferences().to_dict()["skipped"], "")

    def test_a_stored_value_that_is_not_a_version_is_none(self):
        for value in ("1.2", 120, None, ["1.2.0"], "latest"):
            self.assertEqual(Preferences.from_dict({"skipped": value}).skipped, "", value)

    def test_only_a_version_can_be_skipped(self):
        with self.assertRaises(ValueError):
            Preferences().skip("soon")


if __name__ == "__main__":
    unittest.main()
