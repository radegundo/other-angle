"""Generate licenses from the npm lock and resolved Android artifacts for a private bundle."""

import argparse
import json
import re
from pathlib import Path
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "docs/notices"


def normalize(contents):
    return "\n".join(line.rstrip() for line in contents.splitlines()).strip()


def browser():
    packages = json.loads((ROOT / "web/package-lock.json").read_text())["packages"]
    notices = {}
    for location, data in sorted(packages.items()):
        if not location or data.get("dev"):
            continue
        path = ROOT / "web" / location
        name = location.split("node_modules/")[-1]
        files = [
            p
            for p in path.iterdir()
            if p.is_file() and re.search(r"licen[sc]|notice|copying", p.name, re.IGNORECASE)
        ]
        if not files:
            raise ValueError(f"No notice for {name}. Inspect the dependency manually.")
        header = f"{name} {data['version']}  ({data['license']})"
        for license_file in sorted(files):
            notices.setdefault(normalize(license_file.read_text()), []).append(header)
    text = [
        "Production npm dependency inventory, including fonts, types and optional CLI dependencies.",
        "See web/package-lock.json for source tarballs, versions and integrity information.",
    ]
    for value, packages in notices.items():
        text.extend(["", "=" * 72, *packages, "", value])
    (OUT / "browser.txt").write_text("\n".join(text) + "\n")


def mobile(cache):
    inventory = ROOT / "android/app/build/reports/runtime-inventory.txt"
    data = inventory.read_text().splitlines()
    for row in data:
        if not re.fullmatch(r"[a-zA-Z0-9._:-]+  (app|app, checks|checks)", row):
            raise ValueError("Check the module list before distributing notices.")
    assert len(set(data)) == len(data) > 0
    (OUT / "android-runtime.txt").write_text(
        "Resolved Gradle modules by classpath for the two development APKs\n\n" + "\n".join(data) + "\n"
    )
    jar = next((cache / "org.hamcrest/hamcrest-core/1.3").glob("*/*.jar"))
    with ZipFile(jar) as source:
        hamcrest = source.read("LICENSE.txt").decode()
    with ZipFile(ROOT / "artifacts/android/OtherAngle-device-checks.apk") as tests:
        junit = tests.read("LICENSE-junit.txt").decode()
    with ZipFile(ROOT / "artifacts/android/OtherAngle-debug.apk") as app:
        suffix = app.read("okhttp3/internal/publicsuffix/NOTICE").decode()
    texts = [("OkHttp public suffix data", suffix), ("Hamcrest Core", hamcrest), ("JUnit", junit)]
    (OUT / "android-additional.txt").write_text(
        "\n\n".join(k + "\n\n" + normalize(v) for k, v in texts) + "\n"
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--gradle-home", type=Path, default=Path.home() / ".gradle")
    args = parser.parse_args()
    OUT.mkdir(exist_ok=True, parents=True)
    browser()
    mobile(args.gradle_home / "caches/modules-2/files-2.1")
