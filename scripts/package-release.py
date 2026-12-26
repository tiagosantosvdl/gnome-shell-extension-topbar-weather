#!/usr/bin/env python3
"""Package a build output as the Debian package of this GNOME Shell extension.

The release version is the integer `version` in metadata.json; it is also the
Debian version and the release tag (v<version>). The output directory receives
the .deb, on request a .zip for `gnome-extensions install`, and SHA256SUMS.
"""

import argparse
import gzip
import hashlib
import json
import shutil
import stat
import subprocess
import tempfile
import zipfile
from pathlib import Path

# Per-extension settings.
NAME = "topbar-weather"
TITLE = "Topbar Weather"
BUILD_DIR = Path("_build")
REQUIRED = ("extension.js", "prefs.js", "schemas/gschemas.compiled")
# Copyright notice followed by the full GPL-3.0 text.
LICENSES = ("LICENSE",)
NOTICE = "NOTICE"
EXTRA_DEPENDS = ", gnome-weather"
SUMMARY = "Current weather next to the GNOME Shell clock"
DESCRIPTION = (
    "Show the current weather from GNOME Weather's location next to the",
    "clock in the top bar, with optional apparent temperature and conditions.",
)


def write_zip(build_dir, path):
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as archive:
        for file in sorted(build_dir.rglob("*")):
            if file.is_file():
                # The time of the build and the checkout's permissions must not change the file.
                entry = zipfile.ZipInfo(file.relative_to(build_dir).as_posix())
                entry.external_attr = (stat.S_IFREG | 0o644) << 16
                entry.compress_type = zipfile.ZIP_DEFLATED
                archive.writestr(entry, file.read_bytes())


def package(build_dir, output_dir, *, uuid, package_name, url, release_url, replaces="", zip_file=False):
    for name in ("metadata.json", *REQUIRED, *LICENSES, NOTICE):
        if not (build_dir / name).is_file():
            raise ValueError(f"Missing {name}; build the extension first")
    metadata = json.loads((build_dir / "metadata.json").read_text())
    version = metadata.get("version")
    if type(version) is not int or version < 1:
        raise ValueError("metadata.json version must be a positive integer")
    if metadata.get("uuid") != uuid:
        raise ValueError(f"metadata.json uuid must be {uuid}")
    if metadata.get("url") != url:
        raise ValueError(f"metadata.json url must be {url}")
    if "version-name" in metadata:
        raise ValueError("metadata.json must not set version-name; the release version is the integer version")
    shells = sorted(int(value) for value in metadata.get("shell-version", []))
    if not shells or shells != list(range(shells[0], shells[-1] + 1)):
        raise ValueError("Debian dependency range requires contiguous GNOME Shell versions")
    output_dir.mkdir(parents=True, exist_ok=True)
    deb_path = output_dir / f"{package_name}_{version}_all.deb"
    paths = [deb_path]
    with tempfile.TemporaryDirectory(prefix=NAME + "-package-") as temporary:
        root = Path(temporary)
        extension = root / "usr/share/gnome-shell/extensions" / uuid
        shutil.copytree(build_dir, extension)
        docs = root / "usr/share/doc" / package_name
        docs.mkdir(parents=True)
        (docs / "copyright").write_bytes(b"\n".join((extension / name).read_bytes() for name in (NOTICE, *LICENSES)))
        (docs / "changelog.gz").write_bytes(gzip.compress(
            f"{TITLE} {version}\n\nRelease notes: {release_url}v{version}\n".encode(), mtime=0))
        # Source checkout permissions must not determine installed file permissions.
        for path in [root, *root.rglob("*")]:
            path.chmod(0o755 if path.is_dir() else 0o644)
        installed_size = sum((path.stat().st_size + 1023) // 1024 for path in root.rglob("*") if path.is_file())
        depends = f"gnome-shell (>= {shells[0]}~), gnome-shell (<< {shells[-1] + 1}~), gir1.2-adw-1" + EXTRA_DEPENDS
        control = root / "DEBIAN"
        control.mkdir(mode=0o755)
        (control / "control").write_text(
            f"Package: {package_name}\n"
            f"Version: {version}\n"
            "Section: gnome\nPriority: optional\nArchitecture: all\n"
            "Maintainer: Tiago Santos <7319608+tiagosantosvdl@users.noreply.github.com>\n"
            f"Installed-Size: {installed_size}\n"
            f"Depends: {depends}\n"
            + (f"Breaks: {replaces}\nReplaces: {replaces}\n" if replaces else "")
            + f"Homepage: {url}\n"
            f"Description: {SUMMARY}\n"
            + "".join(f" {line}\n" for line in DESCRIPTION)
        )
        (control / "control").chmod(0o644)
        subprocess.run(["dpkg-deb", "--root-owner-group", "--build", str(root), str(deb_path)],
                       check=True, stdout=subprocess.DEVNULL)
    if zip_file:
        paths.append(output_dir / f"{package_name}_{version}.zip")
        write_zip(build_dir, paths[-1])
    checksum_path = output_dir / "SHA256SUMS"
    checksum_path.write_text("".join(
        f"{hashlib.sha256(path.read_bytes()).hexdigest()}  {path.name}\n" for path in paths))
    for path in (*paths, checksum_path):
        print(path)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--build-dir", type=Path, default=BUILD_DIR)
    parser.add_argument("--output-dir", type=Path, default=Path("dist"))
    parser.add_argument("--uuid", required=True)
    parser.add_argument("--package", required=True, help="name of the Debian package")
    parser.add_argument("--url", required=True, help="home page")
    parser.add_argument("--release-url", required=True, help="address of a release, up to its tag")
    parser.add_argument("--replaces", default="", help="names of packages that this one takes the place of")
    parser.add_argument("--zip", action="store_true", help="also write a .zip")
    args = parser.parse_args()
    try:
        package(args.build_dir, args.output_dir, uuid=args.uuid, package_name=args.package, url=args.url,
                release_url=args.release_url, replaces=args.replaces, zip_file=args.zip)
    except ValueError as error:
        parser.error(str(error))


if __name__ == "__main__":
    main()
