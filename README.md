# Other Angle

Find the five seconds a second camera caught when your view was blocked. Other Angle searches by sound on the other person’s device. They pick the recordings, watch the cut and decide whether to share a silent excerpt. Both originals stay local.

![Two camera views of the Artemis I launch above a shared playhead, with the detected offset of 7.34 seconds in the inspector](docs/preview.webp)

[Watch the 5-second camera switch](https://raw.githubusercontent.com/radegundo/other-angle/main/docs/angle-switch.webp) · [Editor and mobile views](docs/editor.md) · [Architecture](docs/architecture.md) · [Verified results](docs/verification.md)

## See it work

From a checkout, run the launcher with Bash, [uv](https://docs.astral.sh/uv/), Node 24 and npm. The first run installs locked dependencies, builds the browser app and starts a local SQLite relay. The repository includes both sample videos and the compiled WebAssembly matcher.

```sh
git clone https://github.com/radegundo/other-angle.git
cd other-angle
./start
```

After a pull, restart with `./start`. The launcher rebuilds both editors when the web inputs change.

Open [the local editor](http://127.0.0.1:8765/) in a recent Chromium browser. For other platforms, see the [manual setup](docs/runbook.md#manual-launch-and-development).

1. Choose **Match by sound**. The first five seconds of Pad 933 begin **7.34 seconds** into VAB roof. Scrub toward the end to see the exhaust fill one camera while the other still sees the rocket.
2. Use **1** or **2** to switch cameras, **3** to compare them and the **arrow keys** to move one frame at a time. Try **Repeated sound** and **No overlap** to see how the app handles uncertainty.
3. Choose **Try with a friend**, then **Open demo in guest tab**. In the new tab choose **Open request**, **Check demo video** and **Prepare clip for review**. Watch the silent cut before approving.
4. Select **Pause after 128 KiB**, then **Approve and send**. Refresh the guest tab, resume the upload and choose **Verify and open clip** in the first tab. **Withdraw clip** in the guest tab closes access for both.

The [Artemis I footage](docs/footage.md) comes from NASA’s Kennedy Space Center. These two camera shots share an edited soundtrack. The [phone microphone tests](docs/benchmark.md) measure the harder case with independent recordings.

**Offline** · The build also writes `artifacts/OtherAngle-offline.html`. Open it directly to compare local recordings or exchange `.angle` request files. Invitations require the running relay.

**Android** · [Build the native app](android/README.md) to use the system picker, match locally and review clips. Use a trusted HTTPS server to connect separate devices. Hardware testing is still open.

## What the backend protects

- A room starts with a 7,144-byte sound description plus protocol data. The camera originals remain with the people who chose them.
- Approval binds one export to a specific request revision, start time, length and SHA-256. A changed request invalidates an old preview.
- Each offset and its data commit together. After a lost response, the client asks the server for the next byte. Concurrent completion attempts return the same delivery ID.
- The guest previews the actual silent five-second export. Only the requester can fetch it from the service. Either participant can withdraw access. Previously saved copies cannot be recalled.

Treat links and sound descriptions as sensitive. The server can read the description and the approved excerpt. There is no end-to-end encryption. Rooms created from the app expire after an hour. Use the private build with people and servers you trust.

## Evidence

After the initial 100 queries, the Rust matcher was tested on **223 additional locations** with the acceptance thresholds fixed in advance. It ranked the correct recording first 220 times, suggested 199 correct matches and withheld 24. All 199 suggestions were within 50 ms of the known start, with **10.8 ms median absolute error**. When the paired recording was removed, no search produced a false suggestion. These are batch tests of paired microphones from one research collection. Camera latency, real event conditions and the time people save require separate measurements.

The [offline editor check](docs/benchmark.md#compressed-audio-in-the-offline-editor) reused the same 223 pairs as AAC video files. Chromium ran 446 eight-file searches through the normal controls with networking disabled. It suggested 199 correct files, withheld 24 and made no false suggestions in the 223 searches with the target missing.

[Problem and prior work](docs/problem.md) · [Experiment and limits](docs/benchmark.md) · [Kotlin and browser exchange](docs/verification.md#browser-and-kotlin-interoperability) · [Device and creator test plan](docs/field-checks.md)

## Read the code

| Concern | Implementation |
| --- | --- |
| Local sound alignment | [Rust matcher](engine/src/lib.rs) · [WebAssembly bridge](engine/src/wasm.rs) · [Kotlin implementation](android/app/src/main/java/dev/otherangle/mobile/AudioMatch.kt) |
| Clip boundaries | [Browser encoder](web/src/export.ts) · [Android media pipeline](android/app/src/main/java/dev/otherangle/mobile/) · [Media inspection](api/inspect_clip.py) |
| Invitations and consent | [Role and revision checks](api/rooms.py) · [Web client](web/src/useStudio.ts) |
| Recovery after interruption | [Offset protocol](api/uploads.py) · [Database constraints](api/database.py) · [Browser recovery test](tests/browser/test_recovery.py) |

[Protocol](docs/protocol.md) · [Launch and tests](docs/runbook.md) · [Interview guide](docs/interview.md) · [Third-party notices](docs/third-party.md)

## Continue work

Open the [interactive Gantt](planning/roadmap.html) or the [task list with evidence](ROADMAP.md). `planning/plan.json` stores the baseline. `planning/history.json` records dated progress, blockers and verification. Use `python3 tools/plan.py status` after reopening the project. Preserve field observations separately from automated test results.

The codebase includes [third-party notices](docs/third-party.md) and generated boundary fixtures. The non-commercial research recordings and any personal media stay outside the repository and release archives.
