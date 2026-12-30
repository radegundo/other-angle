"""Build private, checksum-verified distributions from a clean Git commit and checked products."""

import hashlib
import io
import json
import os
import re
import shutil
import stat
import subprocess as sp
import sys
import tarfile
import time
from pathlib import Path, PurePosixPath
from tempfile import TemporaryDirectory
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "artifacts"
RELEASE_FILES = (
    "OtherAngle-offline.html",
    "OtherAngle-demo.mp4",
    "android/OtherAngle-debug.apk",
    "android/OtherAngle-device-checks.apk",
)
SOURCE = "OtherAngle-source.zip"
BUNDLE = "OtherAngle-private.zip"
ROADMAP = "OtherAngle-roadmap.png"
EXCLUDE = {
    "var",
    ".env",
    ".git",
    "node_modules",
    ".cache",
    ".venv",
    "__pycache__",
    ".gradle",
    "local.properties",
    "pairs",
    "meta.csv",
    "sample.json",
    "build",
    "target",
}


def git(*args):
    return sp.check_output(["git", *args], cwd=ROOT)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def validate(name, data):
    p = PurePosixPath(name)
    if (
        p.is_absolute()
        or ".." in p.parts
        or set(p.parts) & EXCLUDE
        or not name.isprintable()
        or p.suffix.lower()
        in {
            ".log",
            ".wav",
            ".xml~",
            ".jks",
            ".key",
            ".pem",
            ".db",
            ".sqlite",
            ".keystore",
            ".sqlite3",
            ".p12",
        }
        or p.name.startswith(".env")
        or "\\" in name
    ):
        raise ValueError(f"Unexpected file {name}")
    if b"\x00" not in data[:512] and (
        re.search(rb"#join=[a-f0-9]{32}\.[A-Za-z0-9_-]{43}", data)
        or re.search(rb"-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----", data)
    ):
        raise ValueError(f"Unexpected credentials in {name}")


def snapshot(commit):
    tar = git("archive", "--format=tar", commit)
    files = {}
    with tarfile.open(fileobj=io.BytesIO(tar), mode="r:") as archive:
        for record in archive:
            if record.isdir():
                continue
            if not record.isfile() or record.name.startswith("artifacts/"):
                raise ValueError(record.name)
            contents = archive.extractfile(record).read()
            files[record.name] = (contents, bool(record.mode & stat.S_IXUSR))
    return files


def products(source):
    sp.run([sys.executable, "tools/build_web.py", "--check"], cwd=ROOT, check=True)
    files = {"artifacts/web-inputs.sha256": ((OUT / "web-inputs.sha256").read_bytes(), False)}
    evidence = json.loads(source["docs/verification.json"][0])
    for name in RELEASE_FILES:
        path = OUT / name
        data = path.read_bytes()
        if path.is_symlink() or evidence["artifact_sha256"][name] != sha(data):
            raise ValueError(f"Changed build product: {name}")
        files["artifacts/" + name] = (data, False)
    dist = ROOT / "web/dist"
    expected_public = {
        name.removeprefix("web/public/"): b
        for name, (b, _) in source.items()
        if name.startswith("web/public/")
    }
    for name, b in expected_public.items():
        if (dist / name).read_bytes() != b:
            raise ValueError(f"Rebuild the client: {name}")
    for path in sorted(dist.rglob("*")):
        if path.is_symlink():
            raise ValueError(path.name)
        if not path.is_file():
            continue
        name = path.relative_to(dist).as_posix()
        if name not in {*expected_public, "index.html", "sw.js"} and not re.fullmatch(
            r"assets/[\w.-]+\.(?:woff2|css|js)", name
        ):
            raise ValueError(f"Unexpected browser asset: {name}")
        files["web/dist/" + name] = (path.read_bytes(), False)
    if not {"web/dist/index.html", "web/dist/sw.js"} <= files.keys():
        raise ValueError("Missing web build.")
    return files


def manifest(entries):
    return "".join(f"{sha(data)}  {name}\n" for name, (data, _) in sorted(entries.items())).encode()


def write(path, files, commit, stamp):
    entries = dict(files)
    entries["VERSION.txt"] = (
        f"Other Angle  /  private development build\nSource commit {commit}\n".encode(),
        False,
    )
    entries["SHA256SUMS"] = (manifest(entries), False)
    with ZipFile(path, "w", compression=ZIP_DEFLATED, compresslevel=7) as z:
        for name, (data, executable) in sorted(entries.items()):
            validate(name, data)
            item = ZipInfo("OtherAngle/" + name, date_time=stamp)
            item.create_system = 3
            item.compress_type = ZIP_DEFLATED
            item.external_attr = (stat.S_IFREG | (0o755 if executable else 0o644)) << 16
            z.writestr(item, data)
    verify(path)
    print(path.name, len(entries), "members", path.stat().st_size, "bytes")


def verify(path):
    with ZipFile(path) as z:
        if z.testzip() is not None:
            raise ValueError("CRC failure")
        items = {i.filename.removeprefix("OtherAngle/"): i for i in z.infolist()}
        if len(items) != len(z.infolist()) or not all(
            i.filename.startswith("OtherAngle/") for i in items.values()
        ):
            raise ValueError("Invalid archive paths")
        actual = {}
        for name, i in items.items():
            value = z.read(i)
            validate(name, value)
            actual[name] = (value, bool((i.external_attr >> 16) & stat.S_IXUSR))
        saved = actual.pop("SHA256SUMS")[0]
        if saved != manifest(actual):
            raise ValueError("Checksum manifest differs")
        for exe in ("start", "tools/wasm.sh", "android/gradlew"):
            if not actual[exe][1]:
                raise ValueError(f"Missing execute permission on {exe}")


def static_copy():
    # Keep a version for viewers that recolor SVG text or block scripts.
    from playwright.sync_api import sync_playwright

    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM") or shutil.which("chromium"))
        try:
            page = browser.new_page(viewport={"width": 1024, "height": 750}, device_scale_factor=2)
            page.goto((ROOT / "planning/schedule.svg").as_uri())
            page.evaluate("document.fonts.ready")
            return page.locator("svg").screenshot()
        finally:
            browser.close()


def main():
    if len(sys.argv) > 1:
        for path in sys.argv[1:]:
            verify(Path(path))
            print(Path(path).name, "verified")
        return
    if git("status", "--porcelain"):
        raise SystemExit("Commit changes or use a clean checkout before packaging.")
    sp.run([sys.executable, "tools/plan.py", "check"], cwd=ROOT, check=True)
    commit = git("rev-parse", "HEAD").decode().strip()
    stamp = time.gmtime(int(git("show", "-s", "--format=%ct", commit)))[:6]
    source = snapshot(commit)
    extras = products(source)
    with TemporaryDirectory(dir=OUT) as tmp:
        stage = Path(tmp)
        png = static_copy()
        (stage / ROADMAP).write_bytes(png)
        extras["artifacts/" + ROADMAP] = (png, False)
        write(stage / SOURCE, source, commit, stamp)
        write(stage / BUNDLE, {**source, **extras}, commit, stamp)
        external = {
            n: (p[0], False)
            for n, p in (
                (k.removeprefix("artifacts/"), v) for k, v in extras.items() if k.startswith("artifacts/")
            )
        }
        for name in [SOURCE, BUNDLE]:
            external[name] = ((stage / name).read_bytes(), False)
        checks = "SHA256SUMS.sha256"
        (stage / checks).write_bytes(manifest(external))
        for name in [SOURCE, BUNDLE, ROADMAP, checks]:
            (stage / name).replace(OUT / name)


if __name__ == "__main__":
    main()
