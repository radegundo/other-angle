# Private build verification

[Home](../README.md) · [Aggregate checks and hashes](verification.json) · [Reproduction commands](runbook.md) · [Open field checks](field-checks.md)

## What ran on 30 December 2026

| Layer | Result | What was exercised |
| --- | ---: | --- |
| API and storage | 62 passed | 31 checks each on SQLite and PostgreSQL. Role boundaries, revisions, reservations, concurrent writes, rollback, retry, restart, expiry and media inspection. |
| Chromium | 36 passed | 11 offline and nine editing cases plus eight served cases per database. Independent tabs and profiles, exact time entry, variable frame rates, portrait views, invitation removal, review, recovery, download and cache isolation. |
| Roadmap | 2 passed | Conflicting white-on-white host styles, both color schemes, 320, 728 and 1,024 pixel widths, progress selections and static SVG labels. |
| Web build | 1 passed | Unchanged inputs launch without npm. New source, removed files and missing outputs require a rebuild. |
| TypeScript | 13 passed | Ranking, candidate competition, timing, silence, frame navigation and cue parsing. |
| Rust | 4 passed | Reference bytes, offset, rejected requests and independent peaks. |
| WebAssembly | Passed | Rebuilt module matched the packaged binary. Node checked exact packet bytes, the 2.40 s fixture, repetition, silence and invalid bounds. |
| Kotlin/JVM | 26 passed | Shared sound vectors, invitation parsing, API, lifecycle, timeline, camera labels and portrait and landscape screens via Robolectric. |
| Kotlin and live server | 1 passed | A JVM client created and revised a room, checked stale approval, sent a silent VAB roof clip, verified the download and withdrew access from a real local relay. |
| Browser and Kotlin | 2 passed | Both roles exchanged files on each store. Kotlin searched a web request, then the browser matched a Kotlin request, lost a reply and resumed. |
| Development APKs | 2 verified | APK Signature Scheme v2, matching signer and ZIP alignment. Main activity `dev.otherangle.mobile.MainActivity`, min SDK 26, target 35. |
| Walkthrough | 960 frames decoded | 32 seconds at 1,920 × 1,080, H.264 and AAC. Both launch passages correlate with Pad 933 audio. The walkthrough is silent during guest review and transfer. |

The combined Python, Chromium, web build and roadmap suite passed all 101 cases with no skips. [The aggregate file](verification.json) groups them by module. The browser test used Chromium 156 on Linux. The build used Python 3.13, PostgreSQL 17, Node 24, Rust 1.90, JDK 17 and Android SDK 35. The environment also passed TypeScript, Prettier, Ruff, Rust formatting and Clippy checks. Automated axe-core checks on seven web screens per store complement keyboard and layout tests at 320, 390, 768, 820, 1,280 and 1,440 pixels. They are not an accessibility certification.

## Browser and Kotlin interoperability

The [opt-in exercise](../tests/browser/interop.py) connects a real browser to the compiled debug app’s Kotlin matcher and network client running on the JVM through the live relay. In both directions each receiver sees the same five-second file that the sender approved. Both clients locate the moment at 7.34 seconds. Android’s production Kotlin code parses the invitation, computes a match, transfers the file, checks the digest and closes the room. One direction uses an intentionally interrupted browser upload. These two tests run separately from the 101 cases because they need compiled Android classes and a JDK.

The test checks the APK media against the browser assets and uses host FFmpeg for the Kotlin inputs and a substitute native-side export from the real roof recording. The browser decodes and re-encodes normally. This setup cannot confirm the Android hardware decoder, Media3 encoder, picker or OS lifecycle. The silent H.264 transport fixture is checked for 150 frames starting at time zero with a duration of exactly five seconds. The client roles communicate only through the temporary relay and a local test pipe.

## Delivery experiment

[The exercise](../tools/exercise.py) launched a fresh service with an ephemeral loopback TLS certificate and six parallel client workers. For each of 24 new rooms per store it repeated creation, ignored one successful PATCH response, retrieved the committed cursor with HEAD, attempted a stale duplicate, finished twice, verified the received bytes, checked guest download denial, withdrew the room and checked subsequent denial.

| Store | Rooms | Resumed | Exact downloads | Distinct deliveries | Guest denials | Withdrawals |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| SQLite | 24 | 24 | 24 | 24 | 24 | 24 |
| PostgreSQL | 24 | 24 | 24 | 24 | 24 | 24 |

The same silent Artemis I H.264 export was reused with a separate reference request to isolate transport. These are local integration trials. They do not measure carrier performance or unique real users. The [browser recovery test](../tests/browser/test_recovery.py) separately creates the actual export, drops its first write acknowledgement, reloads the tab and checks the next write begins at byte 131,072. The [two-profile test](../tests/browser/test_exchange.py) checks that no guest video leaves before approval. The [walkthrough](interview.md) samples both browser views, then shows the received VAB roof clip at liftoff. The browser test checks the pixels in both views against the source shots at 2.34 seconds.

## Reverse proxy

A [separate run behind Caddy](runbook.md#repeat-the-delivery-test-behind-caddy) repeated the 24-room scenario on each database with TLS ending at Caddy 2.6.2. The proxy used the example’s body limit and forwarding rules with two loopback ports and a temporary certificate. All 48 transfers resumed at the committed offset, returned one distinct delivery per room and matched the original bytes. Every partial response returned status 206 and exactly the requested bytes spanning the first upload boundary. Each withdrawal stopped further reads.

This repeats the same workload through a second network path. The counts are separate from the direct TLS table and the container replacements below.

## Container recovery

The [Compose test](../tools/compose_check.py) built the app and started a PostgreSQL 17.12 database with rootless Docker. Both containers were replaced after the server committed byte 131,071. Replaying room creation recovered the same roles and the current upload state. The guest resumed from offset 131,072. After finalization, both containers were replaced again. The delivery ID survived. The requester received all 1,968,207 bytes unchanged, the guest could not fetch the file, and withdrawal closed access.

The three container generations shared two volumes on one host. This tests container replacement with persistent storage. It does not test disk loss or high availability. This separate loopback HTTP run is excluded from the 48 HTTPS rooms above.

## Audio and frame boundaries

[The research benchmark](benchmark.md) uses real paired microphone recordings. The [in-app example](footage.md) uses NASA launch footage from two cameras with a shared soundtrack. On the JVM, the Kotlin matcher recovered **7,340 ms** after host FFmpeg decoded the files inside the APK. Moving the first selection forward 200 ms moved the native match to **7,540 ms**. Chromium found the same starting position in both the offline file and the served editor. Offsetting a microphone track by 800 ms moved the expected match to 8,140 ms. The browser regression checks both directions.

The browser also matched a non-keyframe boundary fixture at 2.40 seconds. Every one of the exported 150 frames was inside the green section. The file had one silent video track and none of the checked original metadata. Android instrumentation for a similar check is packaged separately.

A [QuickTime test](../tests/browser/test_editor.py) uses sideways pixels, a 90° rotation tag, a dummy location and a title. The silent portrait export matched the upright source frame and contained none of the checked tags. A [two-person import](../tests/browser/test_recovery.py) selected files with distinct private names, moved the request by 200 ms, reloaded and reattached the correct original after rejecting a different one. Neither filename appeared in the observed requests to the relay. The received clip matched the guest preview byte for byte.

## Check the downloaded files

Before starting an extracted distribution, enter its `OtherAngle/` directory and run `sha256sum -c SHA256SUMS`. On macOS use `shasum -a 256 -c SHA256SUMS`. The private bundle contains the offline HTML, film, high-contrast roadmap PNG and signed development APKs. The source archive omits those build products and supports rebuilding them. Keep the external download hashes separately when moving the files. A checksum records byte identity. It does not authenticate a distributor.

## Archive checks

A signed-out GitHub clone passed the [README walkthrough](../README.md#see-it-work) in two tabs using the default launcher on loopback. The guest paused at 131,072 bytes, reloaded and resumed. The silent 150-frame download matched the preview. Withdrawal closed both tabs’ access. The fresh build matched the original served and portable files byte for byte and left the checkout clean.

To test a source update, we changed the title in a disposable copy while preserving its timestamp. The launcher rebuilt both editors. A second launch with unchanged content needed no npm. Restoring the previous title reproduced the original builds exactly.

A clean extraction of each distribution, in a path containing spaces, passed all internal checksums and retained executable permissions. The private bundle launched with SQLite. The source archive rebuilt the hosted web directory and portable HTML byte for byte and launched with a disposable PostgreSQL cluster. Each launcher passed the 24-room HTTPS exercise. The packaged clients also passed the offline demo, input validation, green-frame boundary, delayed microphone and Gantt checks after extraction. These repeat runs validate packaging and are excluded from the original 48-room count.

## Limits

No physical Android device was available. The [instrumentation](../android/app/src/androidTest/) and two-device capture scenarios still need hardware. No participants were contacted and no field-study results exist. The proxy and Compose checks ran on loopback. DNS, certificate renewal and carrier networks remain untested. No public deployment, app-store release, security audit or production performance test is implied.
