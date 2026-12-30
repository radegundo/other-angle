# Other Angle

Find five seconds from someone else’s recording when your view was blocked. Pick a moment with a distinctive sound. The other person searches the videos they choose, watches a newly rendered clip, and decides whether to share it.

![A blocked basketball shot in the requester’s recording next to the returned view from the far sideline](docs/preview.webp)

## Try it in one minute

**Private bundle** · Open `artifacts/OtherAngle-offline.html` in a recent Chromium browser. Select **Try the demo**. Switch from **Camera A** to **Camera B** near 2.34 seconds. The match at **00:07.34** comes from the two soundtracks. Try **Repeated sound** to choose between two plausible moments, then **No overlap** to see a refused match. The file works offline. It supports your own clips and portable `.angle` request files.

**Two people on one laptop** · Run the following in the project directory with [uv](https://docs.astral.sh/uv/) installed. The source checkout also needs Node and npm. The first launch installs locked dependencies.

```sh
./start
```

Open [the private app on this computer](http://127.0.0.1:8765/). Choose **Try the demo** → **Try with a friend** → **Open demo in guest tab**. In the new tab, select **Open request** → **Check demo video** → **Prepare clip for review**. Check **Pause after 128 KiB**, then **Approve and send**. Refresh the guest tab, resume, and open the verified clip in the original tab. Try **Withdraw clip** in the guest tab. The room closes for both people.

**Android** · The bundle includes `artifacts/android/OtherAngle-debug.apk`. The native app has a built-in demo and a document picker. To exchange clips across devices use a trusted HTTPS server reachable from both. The APK is a signed development build. Physical-device checks remain open. See [Android setup and testing](android/README.md).

## What the backend protects

- A room starts with a 7,144-byte sound description plus protocol data. The camera originals remain with the people who chose them.
- Approval binds one export to a specific request revision, start time, length and SHA-256. A changed request invalidates an old preview.
- Each offset and its data commit together. After a lost response, the client asks the server for the next byte. Concurrent completion attempts return the same delivery ID.
- The guest previews the actual silent five-second export. Only the requester can fetch it from the service. Either participant can withdraw access. Previously saved copies cannot be recalled.

Treat links and sound descriptions as sensitive. The server can read the description and the approved excerpt. There is no end-to-end encryption. Rooms created from the app expire after an hour. Use the private build with people and servers you trust.

## Evidence

After the initial 100 queries, the Rust matcher was tested on **223 additional locations** with the acceptance thresholds fixed in advance. It ranked the correct recording first 220 times, suggested 199 correct matches and withheld 24. All 199 suggestions were within 50 ms of the known start, with **10.8 ms median absolute error**. When the paired recording was removed, no search produced a false suggestion. These are batch tests of paired microphones from one research collection. Camera latency, real event conditions and the time people save require separate measurements.

[Experiment and limits](docs/benchmark.md) · [Kotlin and browser exchange](docs/verification.md#browser-and-kotlin-interoperability) · [Verification record](docs/verification.md) · [Device and creator test plan](docs/field-checks.md)

## Read the code

| Concern | Implementation |
| --- | --- |
| Local sound alignment | [Rust matcher](engine/src/lib.rs) · [WebAssembly bridge](engine/src/wasm.rs) · [Kotlin implementation](android/app/src/main/java/dev/otherangle/mobile/AudioMatch.kt) |
| Clip boundaries | [Browser encoder](web/src/export.ts) · [Android media pipeline](android/app/src/main/java/dev/otherangle/mobile/) · [Media inspection](api/inspect_clip.py) |
| Invitations and consent | [Role and revision checks](api/rooms.py) · [Web client](web/src/useStudio.ts) |
| Recovery after interruption | [Offset protocol](api/uploads.py) · [Database constraints](api/database.py) · [Browser recovery test](tests/browser/test_recovery.py) |

[Architecture](docs/architecture.md) · [Protocol](docs/protocol.md) · [Launch and tests](docs/runbook.md) · [Interview guide](docs/interview.md) · [Third-party notices](docs/third-party.md)

## Continue work

Open the [interactive Gantt](planning/roadmap.html) or the [task list with evidence](ROADMAP.md). `planning/plan.json` stores the baseline. `planning/history.json` records dated progress, blockers and verification. Use `python3 tools/plan.py status` after reopening the project. Preserve field observations separately from automated test results.

The court animation, soundtracks and boundary fixtures are generated for this project. The non-commercial research recordings are excluded from the repo and release archives.
