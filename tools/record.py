"""Write checked, non-identifying release facts. Keep raw test output outside the checkout."""

import argparse
import hashlib
import json
import re
import subprocess as sp
from collections import Counter
from pathlib import Path
from xml.etree import ElementTree

import av
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
DOCS = ROOT / "docs"


def digest(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def passed(files):
    counts = Counter()
    for source in files:
        result = ElementTree.parse(source)
        suites = list(result.iter("testsuite"))
        assert suites
        for suite in suites:
            assert all(int(suite.get(key)) == 0 for key in ["failures", "errors", "skipped"])
            cases = list(suite.iter("testcase"))
            assert len(cases) == int(suite.get("tests")) > 0
            for case in cases:
                name = case.get("classname")
                assert re.fullmatch(r"(?:tests\.|dev\.otherangle\.mobile\.)[A-Za-z._]+", name)
                counts[name.rsplit(".", 1)[1]] += 1
    assert counts
    return dict(sorted(counts.items()))


def transport(file, store, termination="Uvicorn"):
    raw = json.loads(file.read_text())
    assert raw["tls_termination"] == termination
    assert raw["store"] == store and raw["rooms"] == 24 and raw["concurrent_clients"] == 6
    fields = (
        "rooms",
        "reissued_creations",
        "ignored_patch_responses",
        "resumes_via_head",
        "stale_patch_conflicts",
        "distinct_delivery_ids",
        "byte_identical_downloads",
        "verified_byte_ranges",
        "denied_guest_downloads",
        "withdrawals",
    )
    assert all(raw[k] == raw["rooms"] for k in fields)
    assert raw["finalization_attempts_minimum"] >= 2 * raw["rooms"]
    return {
        k: raw[k]
        for k in ("tls_termination", "concurrent_clients", *fields, "finalization_attempts_minimum")
    }


def compose(path):
    report = json.loads(path.read_text())
    assert report["store"] == "PostgreSQL" and report["container_pairs_started"] == 3
    assert report["recovered_offset_bytes"] == 131072 < report["verified_bytes"]
    assert report["delivery_id_stable_after_recreation"] is True
    assert report["withdrawal_confirmed"] is True
    return {
        k: report[k]
        for k in (
            "store",
            "container_pairs_started",
            "recovered_offset_bytes",
            "verified_bytes",
            "delivery_id_stable_after_recreation",
            "withdrawal_confirmed",
        )
    }


def soundtrack(path):
    with av.open(str(path)) as media:
        assert len(media.streams.audio) == 1
        sampler = av.AudioResampler(format="fltp", layout="mono", rate=48000)
        waves = [y.to_ndarray().ravel() for x in media.decode(audio=0) for y in sampler.resample(x)]
        return np.concatenate(waves)


def film(path):
    with av.open(str(path)) as media:
        video = media.streams.video[0]
        audio = media.streams.audio[0]
        assert video.codec_context.name == "h264" and audio.codec_context.name == "aac"
        assert (video.width, video.height) == (1920, 1080)
        assert video.duration * video.time_base == audio.duration * audio.time_base == 32
        assert sum(1 for _ in media.decode(video=0)) == 960

    # Compare both launch passages after resampling. Leave a margin for the
    # editing fades and AAC block boundaries. Review and delivery stay silent.
    program = soundtrack(path)
    source = soundtrack(ROOT / "web/public/demo/launch_a.mp4")
    hz = 48000
    for at in (0, 24 * hz):
        assert np.corrcoef(source[hz // 4 : 4 * hz], program[at + hz // 4 : at + 4 * hz])[0, 1] > 0.97
    assert np.abs(program[6 * hz : 23 * hz]).max() < 0.0001
    assert np.abs(program[30 * hz : 31 * hz]).max() < 0.0001
    return {
        "seconds": 32,
        "frames": 960,
        "video": "1920x1080 H.264",
        "audio": "Pad 933 launch audio at opening and replay, AAC",
    }


def browser_experiment(folder):
    report = DOCS / "browser-audio.json"
    data = json.loads(report.read_text())
    assert data == json.loads((folder / "encoded-browser.json").read_text())
    holdout = json.loads((DOCS / "holdout.json").read_text())
    assert data["source"] == holdout["source"] and data["trials"] == holdout["pairs"]
    assert data["candidates_per_search"] == 8 and data["pool_seed"] == 30122028
    searches = data["trials"] - data["request_refused"]
    assert data["searches_per_condition"] == searches
    assert sum(data["present"].values()) == sum(data["missing"].values()) == searches
    assert 0 <= data["correct_suggestions_within_50_ms"] <= data["correct_suggestions_within_100_ms"]
    assert data["correct_suggestions_within_100_ms"] <= data["present"]["correct_suggestions"]
    return digest(report)


def evidence(folder, android):
    tests = passed([folder / "all-private.xml"])
    assert {
        "test_local",
        "test_editor",
        "test_exchange",
        "test_recovery",
        "test_roadmap",
        "test_build",
        "test_accessibility",
        "test_rooms",
        "test_uploads",
        "test_durability",
    } <= tests.keys()
    assert tests["test_exchange"] >= 2
    interop = passed([folder / "interop.xml"])
    assert interop["interop"] == 2
    web = json.loads((folder / "web-tests.json").read_text())
    assert web["numPassedTests"] == web["numTotalTests"] > 0 and web["success"]
    java = passed(sorted((android / "ordinary-jvm").glob("TEST-*.xml")))
    native = passed([android / "live-room-result.xml"])
    demo = json.loads((android / "demo-audio.json").read_text())
    assert demo["adjusted_query_ms"] == 200 and demo["adjusted_offset_ms"] == 7540
    assert demo["offset_ms"] == 7340 and demo["packet_bytes"] == 7144 and demo["state"] == "FOUND"
    assert json.loads((folder / "benchmark-confirmed.json").read_text()) == json.loads(
        (DOCS / "benchmark.json").read_text()
    )
    assert json.loads((folder / "independent-repeat.json").read_text()) == json.loads(
        (DOCS / "holdout.json").read_text()
    )
    result = sp.check_output(
        ["cargo", "test", "--locked", "--manifest-path", ROOT / "engine/Cargo.toml"], text=True
    )
    total = sum(map(int, re.findall(r"test result: ok\. (\d+) passed", result)))
    assert total > 0
    sp.run(["node", "engine/tests/wasm.mjs"], cwd=ROOT, check=True)
    artifacts = ROOT / "artifacts"
    files = (
        "OtherAngle-demo.mp4",
        "OtherAngle-offline.html",
        "android/OtherAngle-debug.apk",
        "android/OtherAngle-device-checks.apk",
    )
    return {
        "pytest_passed": tests,
        "browser_kotlin_interop_passed": interop["interop"],
        "vitest_passed": web["numPassedTests"],
        "rust_passed": total,
        "wasm_vector_check": "passed",
        "kotlin_jvm_passed": java,
        "kotlin_live_loopback_passed": native,
        "android_host_decoded_demo": {
            k: demo[k]
            for k in ("offset_ms", "adjusted_query_ms", "adjusted_offset_ms", "packet_bytes", "score")
        },
        "https_loopback": {
            store: transport(folder / "transport" / f"direct-{file}.json", store)
            for store, file in [("SQLite", "sqlite"), ("PostgreSQL", "pg")]
        },
        "caddy_loopback": {
            store: transport(folder / "transport" / f"caddy-{file}.json", store, "Caddy")
            for store, file in [("SQLite", "sqlite"), ("PostgreSQL", "pg")]
        },
        "compose_recovery": compose(folder / "compose-results.json"),
        "walkthrough": film(artifacts / files[0]),
        "artifact_sha256": {f: digest(artifacts / f) for f in files},
        "benchmark_file_sha256": digest(DOCS / "benchmark.json"),
        "holdout_file_sha256": digest(DOCS / "holdout.json"),
        "browser_audio_file_sha256": browser_experiment(folder),
        "unverified": [
            "physical Android media and lifecycle",
            "creator comparisons",
            "public deployment",
        ],
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("reports", type=Path, help="Local folder with sanitized XML and aggregate results")
    parser.add_argument("--android", type=Path, default=ROOT / "android/app/build/reports")
    args = parser.parse_args()
    output = evidence(args.reports, args.android)
    (DOCS / "verification.json").write_text(json.dumps(output, indent=2) + "\n")
    print("Saved aggregate evidence.", sum(output["pytest_passed"].values()), "Python and browser tests.")
