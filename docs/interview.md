# Demonstrate Other Angle

[Home](../README.md) · [Verification](verification.md) · [Trade-offs](architecture.md)

## A 32-second walkthrough

In the private bundle, play `artifacts/OtherAngle-demo.mp4`. The court footage and instrumental score are original simulations. The screens come from the running app during a browser integration test. The right-hand video in the final comparison is the recovered download. The demonstration uses a controlled failure, and the media sent by the guest is silent.

| Time | Show | Say |
| --- | --- | --- |
| 0–5 s | The near camera loses the ball behind the post. | “My friend filmed this too, but started recording earlier.” |
| 5–9.5 s | A 7,144-byte request arrives. | “I choose five seconds. My phone sends a description of the sound.” |
| 9.5–13.5 s | The second view starts 7.34 seconds into the other recording. | “My friend searches their own footage locally.” |
| 13.5–17.5 s | Review the silent excerpt. | “They can decline or approve exactly what I’ll receive.” |
| 17.5–22.5 s | The test discards the reply to a committed upload part. | “The server already has 131,072 bytes. After a reload, the next write starts there.” |
| 22.5–32 s | Watch both views and the verified download. | “It went in. The file I received matches the approved preview byte for byte.” |

## Do it live

1. Run `./start`. Open [the app](http://127.0.0.1:8765/). Choose **Try the demo** and pause near **00:02.34**. Switch between the two cameras. The application calculates the offset on each run.
2. Select **Try with a friend**, then **Open demo in guest tab**. The second tab starts with only the guest role. Both tabs use the real API and share a browser profile. The integration suite also tests separate profiles.
3. In the new tab, select **Open request**, **Check demo video**, then **Prepare clip for review**. Check **Pause after 128 KiB** and select **Approve and send**. This option is specific to practice footage.
4. Refresh the guest tab, then press **Resume transfer**. This live rehearsal pauses at an acknowledged boundary. The film and the automated test exercise the harder case where the response disappears after the write commits.
5. On the requester’s tab, select **Verify and open clip**. Switch camera views and open **Delivery receipt**. Close the receipt before sharing a screenshot. In the guest tab, choose **Withdraw clip** and confirm. Point out that prior downloads remain on the recipient’s device.
6. If asked about failure cases, launch the practice clip again and select **Repeated sound**. Two peaks compete. **No overlap** returns no suggested clip.

## Résumé wording supported by the evidence

Use claims you can personally explain and reproduce. Keep contributions and any AI assistance accurate.

- Built a Kotlin and React video matching app with a Rust/WebAssembly audio engine. Evaluated 100 paired recordings across 82 locations, obtaining 87 correct suggestions with 11.3 ms median offset error and withholding 13.
- Implemented resumable, permission-scoped video delivery with FastAPI, PostgreSQL and SQLite. Verified byte-identical downloads and one delivery ID per room across 48 local HTTPS failure tests with six concurrent clients per run.

The second result measures recovery and integrity under a scripted fault. It makes no claim about production traffic. The first result comes from a selected audio development set, with the error calculated only among accepted results. Do not claim real users, time saved, app-store release, or testing on physical phones until those have happened.

## Questions worth preparing for

- **Why compare sound?** Clocks and filenames can disagree across phones. A common stretch of changing sound is a local reference. Quiet footage, looping music, microphone distance and edits can defeat it.
- **How do you avoid leaking earlier video?** Seeking to a keyframe permits decoding. Re-encoding and checking the output keep earlier frames out of the selected interval. Show the green-only fixture in the browser tests.
- **What if two clients finish at once?** Both may inspect the same immutable bytes. The last transaction rechecks the upload and state under a row lock. Only the first successful transition writes a delivery ID.
- **What happens when somebody withdraws during inspection?** The second lookup finds no active matching upload. The old completion cannot restore it.
- **Why no object store yet?** Keeping bounded clips and offsets in the same transaction simplifies recovery. Write amplification and large downloads are the reasons to re-evaluate that decision at higher volume.
- **What would you test next?** Measure time to a usable angle against ordinary messaging. Time the entire exchange, including the other person’s review. Collect refusal and mismatch cases.

## Recreate the film

Start from the [development setup](runbook.md) with a Chromium browser and a private empty directory. The capture test writes synthetic screens, a verified download and aggregate offsets. The renderer needs about 500 MB of temporary space. Set `SAPO_BULK` to a private scratch directory if needed. The input folder must contain only the generated practice run.

```sh
export OA_SCREENSHOTS="$(mktemp -d)"
uv run --frozen python -m pytest -q tests/browser/test_recovery.py -k lost_patch
uv run --frozen node web/demo/walkthrough.cjs
```

The renderer uses the first camera’s waveform, the downloaded clip, test screenshots and an original synthesized score. The court input generator lives in [web/demo](../web/demo/). For a clean rebuild, run `uv run --frozen npm --prefix web run demo` and rebuild the web package and APK. Media bytes may vary with encoder builds. The [release hashes](verification.md) refer to the checked artifacts.
