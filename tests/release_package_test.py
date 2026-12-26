"""Build the real Debian package without installing it into the running session."""

import hashlib
import importlib.util
import io
import json
import subprocess
import tarfile
import tempfile
import unittest
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location("package_release", ROOT / "scripts/package-release.py")
PACKAGER = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(PACKAGER)

NAME = "topbar-weather"
SOURCE_METADATA = ROOT / "extension/metadata.json"
# Any identity can be packaged; the Makefile sets it.
UUID = NAME + "@example.org"
PACKAGE = "gnome-shell-extension-example-" + NAME
URL = "https://example.org/" + NAME
IDENTITY = {"uuid": UUID, "package_name": PACKAGE, "url": URL, "release_url": URL + "/releases/"}


class SourceMetadataTest(unittest.TestCase):
    def test_uuid_and_integer_version(self):
        metadata = json.loads(SOURCE_METADATA.read_text())
        self.assertEqual(metadata["uuid"], NAME + "@tiagosantosvdl.github.io")
        self.assertIs(type(metadata["version"]), int)
        self.assertEqual(metadata["version"], 13)
        self.assertEqual(metadata["settings-schema"], "org.gnome.shell.extensions.topbar-weather")
        self.assertNotIn("version-name", metadata)
        self.assertEqual(metadata["url"], "https://github.com/tiagosantosvdl/gnome-shell-extension-" + NAME)


class NoticeTest(unittest.TestCase):
    """The GPL asks a changed work to say that it was changed, and when."""

    def test_notice_names_the_original_and_the_date_of_the_changes(self):
        notice = (ROOT / "NOTICE").read_text()
        self.assertIn("modified version", notice)
        self.assertIn("https://github.com/albersonmiranda/topbar-weather", notice)
        self.assertRegex(notice, r"Modified by .+ since 20\d\d-\d\d-\d\d")


class ReleasePackageTest(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        self.build = self.root / "build"
        self.output = self.root / "dist"
        self.metadata = dict(json.loads(SOURCE_METADATA.read_text()), uuid=UUID, url=URL)
        self.write_metadata(self.metadata)
        for name in (*PACKAGER.REQUIRED, *PACKAGER.LICENSES, PACKAGER.NOTICE):
            path = self.build / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(f"content of {name}\n")
            path.chmod(0o600)

    def write_metadata(self, metadata):
        self.build.mkdir(exist_ok=True)
        (self.build / "metadata.json").write_text(json.dumps(metadata))

    def assertRejected(self, message):
        with self.assertRaisesRegex(ValueError, message):
            PACKAGER.package(self.build, self.output, **IDENTITY)
        self.assertFalse(self.output.exists())

    def test_debian_package_and_checksums(self):
        PACKAGER.package(self.build, self.output, **IDENTITY)
        version = self.metadata["version"]
        deb = self.output / f"{PACKAGE}_{version}_all.deb"
        self.assertEqual({path.name for path in self.output.iterdir()}, {deb.name, "SHA256SUMS"})
        fields = dict(line.split(": ", 1) for line in subprocess.check_output(
            ["dpkg-deb", "--field", str(deb), "Package", "Version", "Architecture"], text=True).splitlines())
        self.assertEqual(fields, {"Package": PACKAGE, "Version": str(version), "Architecture": "all"})
        control = subprocess.check_output(["dpkg-deb", "--field", str(deb)], text=True)
        shells = sorted(int(value) for value in self.metadata["shell-version"])
        self.assertIn(f"gnome-shell (>= {shells[0]}~), gnome-shell (<< {shells[-1] + 1}~)", control)
        self.assertRegex(control, r"\nDepends: [^\n]*, gnome-weather\n")
        # The fork had no earlier package, so nothing is replaced.
        self.assertNotIn("Breaks:", control)
        self.assertNotIn("Replaces:", control)
        unpacked = self.root / "unpacked"
        subprocess.run(["dpkg-deb", "--extract", str(deb), str(unpacked)], check=True)
        installed = unpacked / "usr/share/gnome-shell/extensions" / UUID
        self.assertEqual(json.loads((installed / "metadata.json").read_text()), self.metadata)
        staged = {path.relative_to(self.build): path.read_bytes()
                  for path in self.build.rglob("*") if path.is_file()}
        extracted = {path.relative_to(installed): path.read_bytes()
                     for path in installed.rglob("*") if path.is_file()}
        self.assertEqual(extracted, staged)
        # What was changed and whose work it is, then every licence in full.
        self.assertEqual((unpacked / "usr/share/doc" / PACKAGE / "copyright").read_text(),
                         "\n".join(f"content of {name}\n" for name in ("NOTICE", "LICENSE")))
        payload = subprocess.check_output(["dpkg-deb", "--fsys-tarfile", str(deb)])
        with tarfile.open(fileobj=io.BytesIO(payload)) as archive:
            for member in archive:
                self.assertEqual((member.uid, member.gid), (0, 0), member.name)
                self.assertEqual(member.mode, 0o755 if member.isdir() else 0o644, member.name)
        self.assertEqual((self.output / "SHA256SUMS").read_text(),
                         f"{hashlib.sha256(deb.read_bytes()).hexdigest()}  {deb.name}\n")
        self.assertEqual(json.loads((self.build / "metadata.json").read_text()), self.metadata)

    def test_zip_for_a_per_user_installation(self):
        PACKAGER.package(self.build, self.output, zip_file=True, **IDENTITY)
        name = f"{PACKAGE}_{self.metadata['version']}"
        self.assertEqual({path.name for path in self.output.iterdir()}, {name + "_all.deb", name + ".zip", "SHA256SUMS"})
        with zipfile.ZipFile(self.output / (name + ".zip")) as archive:
            self.assertEqual({entry: archive.read(entry) for entry in archive.namelist()},
                             {path.relative_to(self.build).as_posix(): path.read_bytes()
                              for path in self.build.rglob("*") if path.is_file()})
        self.assertEqual(len((self.output / "SHA256SUMS").read_text().splitlines()), 2)
        control = subprocess.check_output(["dpkg-deb", "--field", str(self.output / (name + "_all.deb"))], text=True)
        self.assertIn(f"Homepage: {URL}\n", control)
        self.assertNotIn("Breaks:", control)
        self.assertNotIn("Replaces:", control)

    def test_other_url_is_rejected(self):
        self.write_metadata(dict(self.metadata, url="https://example.org/other"))
        self.assertRejected("url")

    def test_version_must_be_a_positive_integer(self):
        for version in ("75", 74.1, True, 0, -1, None):
            with self.subTest(version=version):
                self.write_metadata(dict(self.metadata, version=version))
                self.assertRejected("positive integer")

    def test_version_name_is_rejected(self):
        self.write_metadata(dict(self.metadata, **{"version-name": "1.0"}))
        self.assertRejected("version-name")

    def test_other_uuid_is_rejected(self):
        self.write_metadata(dict(self.metadata, uuid="topbar-weather@datamares.netlify.app"))
        self.assertRejected("uuid")

    def test_missing_build_output_is_rejected(self):
        (self.build / PACKAGER.REQUIRED[-1]).unlink()
        self.assertRejected("Missing")

    def test_noncontiguous_shell_versions_are_rejected(self):
        for shells in ([], ["46", "48"]):
            with self.subTest(shells=shells):
                self.write_metadata(dict(self.metadata, **{"shell-version": shells}))
                self.assertRejected("contiguous")


if __name__ == "__main__":
    unittest.main()
