# What the recording tests measure

## Exploratory sample

The production Rust engine ranked the right recording first in **99 of 100 searches**. With the fixed decision thresholds, 87 had a correct, distinct suggestion. It withheld 13. It never accepted a wrong recording in this test. Repeating the ranking with the true recording removed produced zero accepted suggestions across the 100 searches.

Absolute offsets among the 87 correct suggestions had a median of **11.293 ms**, a 90th percentile of **23.007 ms**, and a maximum of **36.848 ms**. Ground truth is the crop time on device B. These errors include any underlying delay between the devices. A 20 ms search grid does not provide sub-frame synchronization guarantees. A suggestion never triggers a transfer.

## New locations with thresholds frozen

Before retrieving the second sample, we saved the [location selection and scoring plan](evaluation-plan.md) in commit `1699554`. We excluded all 82 prior location identifiers and selected one pair at each of the 223 remaining identifiers with seed 30122027. Every five-second request was compared with the same pool of 223 ten-second candidates. The 223 × 223 experiment evaluated 49,729 query–recording combinations. The batch adapter uses the same Rust engine as the browser. The browser file picker itself is limited to eight recordings.

- The correct clip ranked first in **220 of 223** searches.
- **199 of 223** requests produced a correct suggestion. The remaining 24 were withheld, including one ambiguous result. All three top-ranked mistakes were withheld.
- All **199** accepted results were within **50 ms** of the known crop. Their median absolute error was **10.816 ms**, the 90th percentile was **24.395 ms**, and the largest error was **48.571 ms**.
- When all peaks from the correct clip were removed, the 223 reranked searches produced zero false acceptances.

A second run reproduced both JSON reports exactly. This holdout assesses new sites within the same recording collection and device pairing. It does not establish performance on independent cameras at concerts or sporting events. The candidate pools are shared across queries, so avoid treating the negatives as independent evidence of a zero false-positive rate.

## Method and limits

The audio comes from the Audio Research Group at Tampere University of Technology, [TAU Urban Acoustic Scenes 2019 Mobile, Development](https://doi.org/10.5281/zenodo.2589332). The experiments use synchronized microphone pairs spanning ten acoustic scenes. [DCASE recording details](https://dcase.community/challenge2019/task-acoustic-scene-classification) identify B and C as a Samsung Galaxy S7 and iPhone SE. Both tests are non-commercial experiments on subsets of a development collection. No corpus recordings or metadata are distributed here.

The original study selected ten recordings per scene with Python seed 30122026. Each five-second B query starts between 0.6 and 4.4 seconds into a ten-second recording, with a reproducible NumPy seed. The engine compared each request to the same shuffled pool of 100 C recordings, scoring 251 offsets per recording. A candidate needs a score of at least 0.25 and a lead of at least 0.07 over other recordings and peaks more than half a second away. The missing-target test removes every peak from the paired C recording before re-evaluating the decision.

The method assumes a common stretch of changing sound. Different camera pipelines, heavy edits and distant microphones may alter the timing. A [manual field trial](field-checks.md) remains separate.

## Reproduction

Obtain the licensed development set separately for permitted non-commercial research. Keep the full copyright notice with all copies. Point the script at the directory containing meta.csv and audio/. Use the locked Python environment and a Rust toolchain from the repository root.

```sh
uv sync --frozen
uv run python tools/benchmark.py /path/to/TAU-development --check docs/benchmark.json
uv run python tools/benchmark.py /path/to/TAU-development --new-locations --check docs/holdout.json
```

[Exploratory results](benchmark.json) · [Held-out results](holdout.json) · [Experiment script](../tools/benchmark.py) · [Production scorer](../engine/src/lib.rs)
