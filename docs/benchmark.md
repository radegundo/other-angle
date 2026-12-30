# What the recording test measures

The production Rust engine ranked the right recording first in **99 of 100 searches**. With the fixed decision thresholds, 87 had a correct, distinct suggestion. It withheld 13. It never accepted a wrong recording in this test. Repeating the ranking with the true recording removed produced zero accepted suggestions across the 100 searches.

Absolute offsets among the 87 correct suggestions had a median of **11.293 ms**, a 90th percentile of **23.007 ms**, and a maximum of **36.848 ms**. Ground truth is the crop time on device B. These errors include any underlying delay between the devices. A 20 ms search grid does not provide sub-frame synchronization guarantees. A suggestion never triggers a transfer.

## Method and limits

The audio comes from the Audio Research Group at Tampere University of Technology, [TAU Urban Acoustic Scenes 2019 Mobile, Development](https://doi.org/10.5281/zenodo.2589332). The experiment uses synchronized microphone pairs at 82 locations, spanning ten acoustic scenes. It is an exploratory, non-commercial reuse of a development subset. No corpus recordings or metadata are distributed here.

The original study selected ten recordings per scene with Python seed 30122026. Each five-second B query starts between 0.6 and 4.4 seconds into a ten-second recording, with a reproducible NumPy seed. The engine compared each request to the same shuffled pool of 100 C recordings, scoring 251 offsets per recording. A candidate needs a score of at least 0.25 and a lead of at least 0.07 over other recordings and peaks more than half a second away. Withholding removes every peak from the paired C recording before re-evaluating the decision.

This repeats the exploratory sample on the shipping matcher. It does not measure phone video latency, isolated performers at different distances, edited footage, adoption, or generalization to an untouched population. Zero observed errors in a small correlated sample cannot establish a zero true error rate. A manual field trial remains separate.

## Reproduction

Obtain the licensed development set separately for permitted non-commercial research. Keep the full copyright notice with all copies. Point the script at the directory containing meta.csv and audio/. Use the locked Python environment and a Rust toolchain from the repository root.

```sh
uv sync --frozen
uv run python tools/benchmark.py /path/to/TAU-development --check docs/benchmark.json
```

[Aggregate result](benchmark.json) · [Experiment script](../tools/benchmark.py) · [Production scorer](../engine/src/lib.rs)
