# Demonstrate Other Angle

[Home](../README.md) · [Verification](verification.md) · [Trade-offs](architecture.md)

## A 32-second walkthrough

Play `artifacts/OtherAngle-demo.mp4` from the private build. The [Artemis I camera log](footage.md) identifies both NASA shots. They share the launch soundtrack, so use the [independent microphone study](benchmark.md) when talking about matching accuracy. The middle of the film is silent. Both audible passages come from Pad 933.

| Time | Picture | Suggested narration |
| --- | --- | --- |
| 0–5 s | Pad 933 fills with exhaust. | “I lost the shot at liftoff. Someone else filmed it from the roof.” |
| 5–8 s | The editor opens on the blocked frame. | “I select five seconds and invite them.” |
| 8–10.5 s | A 7,144-byte sound request arrives. | “My original stays here.” |
| 10.5–13.7 s | Search on the second device. | “Their recording started 7.34 seconds earlier.” |
| 13.7–17 s | The guest reviews the silent file. | “They decide whether to share this exact cut.” |
| 17–22 s | A successful write loses its reply. The guest reloads. | “The server confirms it already has 128 KiB. That’s where the next write starts.” |
| 22–29 s | Verify, replay and switch to the roof. | “The download matches the approved preview byte for byte. Here’s the view we were missing.” |
| 29–32 s | Project and NASA credit. | Let the credit run. |

## Do it live

1. Run `./start`. Open [the app](http://127.0.0.1:8765/). Choose **Match by sound**. Switch between the two cameras with **1** and **2**. Hold on the last second of liftoff. Select **3** to compare. The application calculates the offset on each run.
2. Select **Try with a friend**, then **Open demo in guest tab**. The second tab starts with only the guest role. Both tabs use the real API and share a browser profile. The integration suite also tests separate profiles.
3. In the new tab, select **Open request**, **Check demo video**, then **Prepare clip for review**. Check **Pause after 128 KiB** and select **Approve and send**. This option is specific to practice footage.
4. Refresh the guest tab, then press **Resume transfer**. This live rehearsal pauses at an acknowledged boundary. The film and the automated test exercise the harder case where the response disappears after the write commits.
5. On the requester’s tab, select **Verify and open clip**. Switch camera views and open **Delivery receipt**. Close the receipt before sharing a screenshot. In the guest tab, choose **Withdraw clip** and confirm. Point out that prior downloads remain on the recipient’s device.
6. If asked about failure cases, launch the practice clip again and select **Repeated sound**. Two peaks compete. **No overlap** returns no suggested clip.

## Résumé wording supported by the evidence

Use claims you can personally explain and reproduce. Keep contributions and any AI assistance accurate.

- Built a Kotlin and React video matching app with a Rust/WebAssembly audio engine. On 223 held-out recording pairs, returned 199 correct suggestions with 10.8 ms median offset error and withheld 24.
- Implemented resumable, permission-scoped video delivery with FastAPI, PostgreSQL and SQLite. Verified byte-identical downloads and one delivery ID per room across 48 local HTTPS failure tests with six concurrent clients per run.

The second result measures recovery and integrity under a scripted fault. It makes no claim about production traffic. The first result comes from 223 new locations in a single audio development set, with the error calculated only among accepted results. Do not claim real users, time saved, app-store release, or testing on physical phones until those have happened.

## Questions worth preparing for

- **Why compare sound?** Clocks and filenames can disagree across phones. A common stretch of changing sound is a local reference. Quiet footage, looping music, microphone distance and edits can defeat it.
- **How do you avoid leaking earlier video?** Seeking to a keyframe permits decoding. Re-encoding and checking the output keep earlier frames out of the selected interval. Show the green-only fixture in the browser tests.
- **What if two clients finish at once?** Both may inspect the same immutable bytes. The last transaction rechecks the upload and state under a row lock. Only the first successful transition writes a delivery ID.
- **What happens when somebody withdraws during inspection?** The second lookup finds no active matching upload. The old completion cannot restore it.
- **Why no object store yet?** Keeping bounded clips and offsets in the same transaction simplifies recovery. Write amplification and large downloads are the reasons to re-evaluate that decision at higher volume.
- **What would you test next?** Measure time to a usable angle against ordinary messaging. Time the entire exchange, including the other person’s review. Collect refusal and mismatch cases.

## Recreate the film

Begin with the [development setup](runbook.md) and a working Chromium build. Use an empty, private directory. The [integration test](../tests/browser/test_recovery.py) captures the actual browser views, the received file and an offset log. It uses only bundled media. Leave room links and participant footage out of all captures.

```sh
export OA_SCREENSHOTS="$(mktemp -d)"
OA_FILM_FRAMES=1 uv run --frozen python -m pytest -q tests/browser/test_recovery.py -k lost_patch_ack
uv run --frozen node web/demo/walkthrough.cjs
uv run --frozen python -c "from tools.record import film; print(film('artifacts/OtherAngle-demo.mp4'))"
```

The [renderer](../web/demo/walkthrough.cjs) uses about 800 MB of scratch space. It checks the SHA-256 digest and upload offsets first. It combines stills and 190 frames sampled by seeking the two browser views at 30 fps. It cuts from the verified replay to the actual downloaded file. The last two seconds of the launch fill the frame. The timing is edited for clarity and says nothing about network speed.

Use `OA_SAMPLE_FRAMES` to save representative stills instead of encoding a movie. `OA_FILM` overrides the destination and `SAPO_BULK` can point at an existing scratch directory. The sample media is already in the checkout. See the [camera log](footage.md) to recut it from the NASA master. Encoders can produce different bytes. The [file hashes](verification.json) identify the checked build.
