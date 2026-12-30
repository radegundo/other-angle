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

## Compressed audio in the offline editor

Would those results hold up after the browser decoded a video file? We reused the same 223 location pairs for a [separate check of the shipped HTML](browser-audio.json). The [follow-up plan](evaluation-plan.md#follow-up--compressed-video-through-the-offline-editor) was committed in `9ef1a3d`. These trials add no new locations.

The two channels were separately encoded as mono AAC in ten-second MP4s, with black H.264 frames. B used 44.1 kHz at 64 kb/s and C used 48 kHz at 96 kb/s. With networking disabled, Chromium 156 opened the portable editor, imported B through the picker and saved the five-second request. Two fresh browser contexts opened that file and searched eight recordings each. One set included the matching recording. The other replaced it with another distractor. Each pair of searches shared seven distractors.

| What was in the eight files | Correct suggestions | False suggestions | Ambiguous | No match |
| --- | ---: | ---: | ---: | ---: |
| One matching recording | 199 | 0 | 0 | 24 |
| No matching recording | — | 0 | 0 | 223 |

All 223 requests were created. The 446 searches checked 3,568 candidate placements without skipping a file. All 199 correct suggestions fell within 50 ms, and therefore also within 100 ms. Median absolute error was **0 ms** on the editor’s 20 ms grid, with a 90th percentile of **20 ms** and a maximum of **40 ms**. A zero here means the editor picked the same grid position as the rounded cue. It says nothing about sub-frame accuracy or camera latency.

The candidate pool, input codec, sample rates and cue rounding changed together. The same total of 199 correct suggestions in both experiments cannot establish that the same individual queries succeeded or that compression has no effect.

## Method and limits

The audio comes from the Audio Research Group at Tampere University of Technology, [TAU Urban Acoustic Scenes 2019 Mobile, Development](https://doi.org/10.5281/zenodo.2589332). The experiments use synchronized microphone pairs spanning ten acoustic scenes. [DCASE recording details](https://dcase.community/challenge2019/task-acoustic-scene-classification) identify B and C as a Samsung Galaxy S7 and iPhone SE. All three checks are non-commercial experiments on subsets of a development collection. No corpus recordings or metadata are distributed here.

The original study selected ten recordings per scene with Python seed 30122026. Each five-second B query starts between 0.6 and 4.4 seconds into a ten-second recording, with a reproducible NumPy seed. The engine compared each request to the same shuffled pool of 100 C recordings, scoring 251 offsets per recording. A candidate needs a score of at least 0.25 and a lead of at least 0.07 over other recordings and peaks more than half a second away. The missing-target test removes every peak from the paired C recording before re-evaluating the decision.

The method assumes a common stretch of changing sound. Different camera pipelines, heavy edits and distant microphones may alter the timing. A [manual field trial](field-checks.md) remains separate.

## Reproduction

Obtain the licensed development set separately for permitted non-commercial research. Keep the full copyright notice with all copies. Point the script at the directory containing meta.csv and audio/. Use the locked Python environment and a Rust toolchain from the repository root.

```sh
uv sync --frozen
uv run python tools/benchmark.py /path/to/TAU-development --check docs/benchmark.json
uv run python tools/benchmark.py /path/to/TAU-development --new-locations --check docs/holdout.json
```

To repeat the browser check, keep the corpus’s complete `LICENSE` at its root. Use a recent Chromium with AAC and H.264 support. Set `CHROMIUM` if it is outside PATH. The tool creates temporary media and deletes it on exit. Use `--scratch` with an existing local directory for fast file access. For a three-pair smoke test, replace `--check docs/browser-audio.json` with `--limit 3`. The full comparison includes the browser major version.

```sh
npm --prefix web ci --no-fund --no-audit
uv run --frozen python tools/build_web.py
uv run --frozen python -m tools.browser_audio /path/to/TAU-development --check docs/browser-audio.json
```

[Browser results](browser-audio.json) · [Browser experiment](../tools/browser_audio.py) · [Exploratory results](benchmark.json) · [Held-out results](holdout.json) · [Experiment script](../tools/benchmark.py) · [Production scorer](../engine/src/lib.rs)
