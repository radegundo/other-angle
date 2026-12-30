# Location holdout plan

The first 100 queries helped explore the design. Before retrieving more audio, freeze the matcher at its existing commit and check its behavior on the remainder of the location identifiers. Keep this plan in the local history alongside the scoring code.

## Selection

Use the same [TAU 2019 Mobile development set](https://doi.org/10.5281/zenodo.2589332), credited to the Audio Research Group at Tampere University of Technology. Exclude every location identifier present in the first 100 pairs. The metadata leaves 223 identifiers, spread across ten scene classes. Select one B/C pair per remaining identifier from sorted names with Python random seed 30122027, then shuffle the selected pairs. Each B query and C candidate comes from a distinct location relative to every other pair in this second experiment.

## Decisions fixed before scoring

- Use the existing Rust 7,144-byte request and 20 ms search grid without changes. Keep the 0.25 minimum similarity, 0.07 minimum lead, and the requirement to check peaks more than half a second from the strongest.
- Create one five-second B crop per pair, with the original NumPy start-time procedure and seed 122030. Evaluate each query against all 223 C recordings. Rerank after removing the paired C recording entirely. This is a batch stress test of the engine. A browser file picker accepts up to eight files in one search.
- Report raw first-place retrieval, correct and incorrect accepted file identities, withheld and ambiguous results, negative searches with a false acceptance, median, 90th percentile and maximum error, and counts of correct suggestions within 50 ms and 100 ms of the B crop time. Preserve failures and do not retune on this split.

The split is by recorded location identifier. It still shares collection, hardware models and cities with the original experiment. It does not evaluate unseen recording devices, time saved by people or video playback synchronization. Keep licensed inputs and their complete copyright notice separate from the software. Report aggregate measurements only.
