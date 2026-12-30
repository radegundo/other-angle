"""Non-commercial experiment on compressed microphone pairs through the built file UI.

The data and all temporary files stay local. See docs/evaluation-plan.md for
the sampling rule and docs/benchmark.md for the source, license and limits.
"""

import argparse
import json
import os
import random
import re
import shutil
import subprocess as sp
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from pathlib import Path

import imageio_ffmpeg
import numpy as np
from playwright.sync_api import TimeoutError as BrowserTimeout
from playwright.sync_api import sync_playwright

from tools.benchmark import ROOT, cue, new_locations, source_file

PORTABLE = ROOT / "artifacts/OtherAngle-offline.html"
POOL_SEED = 30122028


def pools(index, count):
    rng = random.Random(POOL_SEED + index)
    negative = rng.sample([n for n in range(count) if n != index], 8)
    positive = negative[:7] + [index]
    rng.shuffle(positive)
    rng.shuffle(negative)
    return positive, negative


def transcode(original, output, notice, device):
    # The two AAC streams take different routes through Chromium's resampler.
    rate, bitrate = ("44100", "64k") if device == "b" else ("48000", "96k")
    sp.run(
        [
            imageio_ffmpeg.get_ffmpeg_exe(),
            "-nostdin",
            "-loglevel",
            "error",
            "-f",
            "lavfi",
            "-i",
            "color=black:s=160x90:r=10:d=10",
            "-threads",
            "1",
            "-i",
            original,
            "-map_metadata",
            "-1",
            "-metadata",
            "copyright=" + notice,
            "-t",
            "10",
            "-c:v",
            "libx264",
            "-threads:v",
            "1",
            "-preset",
            "ultrafast",
            "-g",
            "10",
            "-c:a",
            "aac",
            "-ar",
            rate,
            "-ac",
            "1",
            "-b:a",
            bitrate,
            output,
        ],
        check=True,
        timeout=30,
    )
    return output


@contextmanager
def editor(browser):
    context = browser.new_context(offline=True, accept_downloads=True)
    page = context.new_page()
    failures = []
    page.on("pageerror", lambda _: failures.append("Uncaught browser error"))
    page.on(
        "request",
        lambda req: (
            failures.append("Unexpected network request")
            if req.url.startswith(("http:", "https:"))
            else None
        ),
    )
    try:
        page.goto(PORTABLE.as_uri())
        # Let the sample finish loading before the picker replaces the editor.
        page.locator('.timer[data-frame="70"]').wait_for()
        yield page
        assert not failures, failures
    finally:
        context.close()


def request(browser, file, start):
    with editor(browser) as p:
        p.locator("#source-picker").set_input_files(file)
        slider = p.get_by_label("Start of five-second moment")
        slider.or_(p.get_by_role("alert")).wait_for()
        if p.get_by_role("alert").count():
            raise RuntimeError(p.get_by_role("alert").inner_text())
        slider.fill(f"{start:.2f}")
        assert float(slider.input_value()) == start
        try:
            with p.expect_download(timeout=10000) as event:
                p.get_by_role("button", name="Save .angle request", exact=True).click()
        except BrowserTimeout:
            if "too quiet or steady" in p.get_by_role("alert").inner_text(timeout=500):
                return None
            raise
        data = event.value.path().read_bytes()
        assert len(data) == 7144 and data.startswith(b"OAF1")
        return {"name": "moment.angle", "mimeType": "application/octet-stream", "buffer": data}


def search(browser, packet, files):
    assert len(set(files)) == len(files) == 8
    with editor(browser) as p:
        p.locator("#request-picker").set_input_files(packet)
        p.locator("#candidate-picker").set_input_files(files)
        p.locator("#retry-picker").wait_for(state="attached")
        skipped = p.locator("details").filter(has=p.locator("summary", has_text="skipped"))
        if skipped.count():
            raise RuntimeError("Incomplete eight-file check: " + skipped.text_content())
        if p.locator(".found").count():
            match = re.fullmatch(r"Matched at 00:(\d{2}\.\d{2})", p.locator(".found").inner_text())
            assert match and p.locator(".match-info dd").first.text_content() == "8"
            name = p.locator(".match-info strong").inner_text()
            assert name in {f.name for f in files}
            return "suggested", name, round(float(match[1]) * 1000)
        if p.locator(".choices").count():
            return "ambiguous", None, None
        assert p.locator("h1").inner_text() == "No clear match"
        assert p.get_by_text("Checked 8 recordings", exact=True).count()
        return "absent", None, None


def evaluate(root, working, limit):
    pairs = new_locations(root)
    notice = (root / "LICENSE").read_text()
    assert "Tampere University" in notice and "non-commercial" in notice
    (working / "LICENSE").write_text(notice)

    def prepare(key):
        index, device = key
        original = source_file(root, index, pairs[index][0], device)
        return transcode(original, working / f"{device}-{index:03d}.mp4", notice, device)

    size = min(limit or len(pairs), len(pairs))
    wanted = {x for i in range(size) for pool in pools(i, len(pairs)) for x in pool}
    with ThreadPoolExecutor(max_workers=2) as workers:
        inputs = sorted([(i, "b") for i in range(size)] + [(j, "c") for j in wanted])
        clips = dict(zip(inputs, workers.map(prepare, inputs), strict=True))
    print("Compressed test media prepared", file=sys.stderr, flush=True)
    errors = []
    refused = wrong = false_accepts = ambiguous = absent = negative_ties = 0
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            executable_path=os.getenv("CHROMIUM") or shutil.which("chromium"), downloads_path=working
        )
        try:
            major = int(browser.version.split(".")[0])
            for i in range(size):
                if i % 10 == 0:
                    print(f"Starting batch at {i + 1}/{size}", file=sys.stderr, flush=True)
                start = round(cue(i) * 50) / 50
                query = request(browser, clips[i, "b"], start)
                if query is None:
                    refused += 1
                    continue
                present, missing = pools(i, len(pairs))
                state, selected, ms = search(browser, query, [clips[j, "c"] for j in present])
                absent += state == "absent"
                ambiguous += state == "ambiguous"
                if selected is not None:
                    if selected == clips[i, "c"].name:
                        errors.append(abs(ms - round(start * 1000)))
                    else:
                        wrong += 1
                negative, _, _ = search(browser, query, [clips[j, "c"] for j in missing])
                false_accepts += negative == "suggested"
                negative_ties += negative == "ambiguous"
                if (i + 1) % 10 == 0 or i + 1 == size:
                    print(f"Processed {i + 1}/{size}", file=sys.stderr, flush=True)
        finally:
            browser.close()
    assert len(errors) + refused + wrong + absent + ambiguous == size
    return {
        "source": "https://doi.org/10.5281/zenodo.2589332",
        "credit": "Audio Research Group at Tampere University of Technology",
        "subset": "Same paired recordings as the location holdout, reused for an offline browser check",
        "chromium_major": major,
        "trials": size,
        "pool_seed": POOL_SEED,
        "candidates_per_search": 8,
        "request_refused": refused,
        "searches_per_condition": size - refused,
        "present": {
            "correct_suggestions": len(errors),
            "incorrect_suggestions": wrong,
            "ambiguous": ambiguous,
            "no_match": absent,
        },
        "missing": {
            "false_suggestions": false_accepts,
            "ambiguous": negative_ties,
            "no_match": size - refused - false_accepts - negative_ties,
        },
        "correct_suggestions_within_50_ms": sum(e <= 50 for e in errors),
        "correct_suggestions_within_100_ms": sum(e <= 100 for e in errors),
        "absolute_start_error_ms": {
            "median": float(np.median(errors)),
            "p90": round(float(np.percentile(errors, 90)), 3),
            "max": max(errors),
        }
        if errors
        else None,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("corpus", type=Path)
    parser.add_argument("--check", type=Path)
    parser.add_argument("--scratch", type=Path, help="Existing local directory for temporary video files")
    parser.add_argument("--limit", type=int, help="Use a prefix only for a quick smoke test")
    args = parser.parse_args()
    if args.limit is not None and not 1 <= args.limit <= 223:
        parser.error("--limit must be 1–223")
    if not PORTABLE.is_file():
        parser.error("Build the offline editor with python tools/build_web.py first.")
    with tempfile.TemporaryDirectory(dir=args.scratch, prefix="angle-compressed-") as tmp:
        result = evaluate(args.corpus, Path(tmp), args.limit)
    print(json.dumps(result, indent=2))
    if args.check and json.loads(args.check.read_text()) != result:
        sys.exit("Differences from the stored browser report. Compare browser and encoder versions.")


if __name__ == "__main__":
    main()
