"""Reproduce the fixed, non-commercial TAU Mobile cross-device experiment.

Corpus credit: Audio Research Group at Tampere University of Technology.
https://doi.org/10.5281/zenodo.2589332. Follow the supplied license. This
script reads the data in place and does not distribute audio or metadata.
"""

import argparse
import collections
import csv
import json
import math
import random
import struct
import subprocess as sp
from pathlib import Path

import numpy as np
from scipy import signal
from scipy.io import wavfile

ROOT = Path(__file__).resolve().parents[1]
SEED = 122030
LOCATION_SEED = 30122027


def select(root):
    labels = collections.defaultdict(list)
    with (root / "meta.csv").open() as meta:
        for record in csv.DictReader(meta, delimiter="\t"):
            if record["source_label"] == "b":
                labels[record["scene_label"]].append(
                    (Path(record["filename"]).name[:-6], record["identifier"])
                )
    assert len(labels) == 10 and all(len(items) == 108 for items in labels.values())
    rng = random.Random(30122026)
    pairs = [item for _, items in sorted(labels.items()) for item in rng.sample(sorted(items), 10)]
    rng.shuffle(pairs)
    return pairs


def new_locations(root):
    """Use one random pair at each location absent from the feasibility experiment."""
    excluded = {location for _, location in select(root)}
    choices = collections.defaultdict(list)
    with (root / "meta.csv").open() as meta:
        for record in csv.DictReader(meta, delimiter="\t"):
            loc = record["identifier"]
            if record["source_label"] == "b" and loc not in excluded:
                choices[loc].append(Path(record["filename"]).name[:-6])
    rng = random.Random(LOCATION_SEED)
    pairs = [(rng.choice(sorted(stems)), loc) for loc, stems in sorted(choices.items())]
    rng.shuffle(pairs)
    assert len(excluded) == 82 and len(pairs) == 223
    assert len({loc for _, loc in pairs}) == len(pairs)
    assert not excluded.intersection(loc for _, loc in pairs)
    return pairs


def source_file(root, i, stem, device):
    file = root / "audio" / f"{stem}-{device}.wav"
    if not file.exists():
        file = root / "pairs" / f"{i + 1:03d}-{device}.wav"
        assert json.loads((root / "sample.json").read_text())[i]["stem"] == stem
    return file


def cue(i):
    return float(np.random.default_rng([SEED, i + 1]).uniform(0.6, 4.4))


def read(root, i, stem, device):
    rate, raw = wavfile.read(source_file(root, i, stem, device))
    assert raw.ndim == 1 and raw.dtype.kind == "i" and 10 * rate <= len(raw) <= 10 * rate + 1
    start = 0
    if device == "b":
        start = round(cue(i) * rate)
        raw = raw[start : start + rate * 5]
    x = raw.astype(np.float32) / float(2 ** (raw.dtype.itemsize * 8 - 1))
    common = math.gcd(8000, rate)
    y = signal.resample_poly(x, 8000 // common, rate // common).astype("<f4")
    # A few files have one additional source sample. Neither yields an extra 20 ms window.
    y = y[: 8000 * (5 if device == "b" else 10)]
    assert len(y) == 8000 * (5 if device == "b" else 10) and np.isfinite(y).all()
    return start / rate, y.tobytes()


def run(root, holdout=False):
    pairs = new_locations(root) if holdout else select(root)
    order = list(range(len(pairs)))
    np.random.default_rng(SEED).shuffle(order)
    start_times = []
    data = bytearray(struct.pack("<I", len(order)))
    for i in order:
        data.extend(read(root, i, pairs[i][0], "c")[1])
    for i, (stem, _) in enumerate(pairs):
        start, samples = read(root, i, stem, "b")
        data.extend(samples)
        start_times.append(start)
    out = sp.check_output(
        ["cargo", "run", "--release", "--locked", "--bin", "evaluate"], input=data, cwd=ROOT / "engine"
    )
    matches = correct = wrong = false_accepts = ambiguous = 0
    errors = []
    for i, row in enumerate(out.decode().splitlines()):
        fields = row.split()
        assert len(fields) == 13
        results = [
            (order[int(fields[k])], int(fields[k + 1]) * 0.02, float(fields[k + 2]))
            for k in range(0, 12, 3)
        ]
        chosen, offset, score = results[0]
        accepted = fields[12] == "found"
        assert accepted == (score >= 0.25 and score - results[1][2] >= 0.07)
        ambiguous += fields[12] == "ambiguous"
        matches += chosen == i
        if accepted and chosen == i:
            correct += 1
            errors.append(abs(offset - start_times[i]) * 1000)
        elif accepted:
            wrong += 1
        negatives = [v for idx, _, v in results if idx != i]
        false_accepts += negatives[0] >= 0.25 and negatives[0] - negatives[1] >= 0.07
    assert len(out.splitlines()) == len(pairs)
    return {
        "corpus": "TAU Urban Acoustic Scenes 2019 Mobile, Development",
        "source": "https://doi.org/10.5281/zenodo.2589332",
        "credit": "Audio Research Group at Tampere University of Technology",
        "subset_seed": LOCATION_SEED if holdout else 30122026,
        **(
            {
                "split": "One B/C pair per unused location identifier, excluding the 82 development locations",
                "accepted_correct_within_50_ms": sum(error <= 50 for error in errors),
                "accepted_correct_within_100_ms": sum(error <= 100 for error in errors),
            }
            if holdout
            else {}
        ),
        "query_seed": SEED,
        "pairs": len(pairs),
        "locations": len({loc for _, loc in pairs}),
        "candidates_per_query": len(pairs),
        "distinct_positions_per_candidate": 251,
        "query_seconds": 5,
        "hop_ms": 20,
        "packet_bytes": 7144,
        "minimum_score": 0.25,
        "minimum_lead": 0.07,
        "raw_top1_correct": matches,
        "accepted_correct": correct,
        "accepted_wrong": wrong,
        "withheld": len(pairs) - correct - wrong,
        "ambiguous": ambiguous,
        "without_true_clip_false_accepts": false_accepts,
        "accepted_correct_error_ms": {
            k: round(float(np.percentile(errors, p)), 3)
            for k, p in [("median", 50), ("p90", 90), ("max", 100)]
        },
        "reference": "Absolute difference to B crop start, including any original inter-device delay. These are sound recordings, not independent video trials.",
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("corpus", type=Path)
    parser.add_argument("--check", type=Path)
    parser.add_argument(
        "--new-locations",
        action="store_true",
        help="Exclude all 82 feasibility locations, then select one pair per remaining location.",
    )
    args = parser.parse_args()
    result = run(args.corpus, args.new_locations)
    if args.check and json.loads(args.check.read_text()) != result:
        raise SystemExit("Results differ from the saved evidence")
    print(json.dumps(result, indent=2))
