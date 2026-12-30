# Private build verification

[Home](../README.md) · [Aggregate checks and hashes](verification.json) · [Reproduction commands](runbook.md) · [Open field checks](field-checks.md)

## What ran on 30 December 2026

| Layer | Result | What was exercised |
| --- | ---: | --- |
| API and storage | 62 passed | 31 checks each on SQLite and PostgreSQL. Role boundaries, revisions, reservations, concurrent writes, rollback, retry, restart, expiry and media inspection. |
| Chromium | 26 passed | 10 offline cases plus eight served cases per database. Independent tabs and browser profiles, invitation removal, review, recovery, download, cache isolation, keyboard and accessibility. |
| Roadmap | 1 passed | Conflicting white-on-white host styles, both color schemes, 320, 728 and 1,024 pixel widths, progress selections and static SVG labels. |
| TypeScript | 9 passed | Decisions, candidate competition, timing, silence and audio-track alignment. |
| Rust | 4 passed | Reference bytes, offset, rejected requests and independent peaks. |
| WebAssembly | Passed | Rebuilt module matched the packaged binary. Node checked exact packet bytes, the 2.40 s fixture, repetition, silence and invalid bounds. |
| Kotlin/JVM | 14 passed | Shared sound vectors, invitation parsing, API, lifecycle and the native home screen via Robolectric. |
| Kotlin and live server | 1 passed | A JVM client created and revised a room, checked stale approval, sent the synthetic clip, verified the download and withdrew access from a real local relay. |
| Browser and Kotlin | 2 passed | Both roles exchanged files on each store. Kotlin searched a web request, then the browser matched a Kotlin request, lost a reply and resumed. |
| Development APKs | 2 verified | APK Signature Scheme v2, matching signer and ZIP alignment. Main activity `dev.otherangle.mobile.MainActivity`, min SDK 26, target 35. |
| Walkthrough | 960 frames decoded | 32 seconds at 1,920 × 1,080, H.264 and an original AAC instrumental. The transferred excerpt remains silent. |

The combined Python, Chromium and roadmap suite passed all 89 cases with no skips. [The aggregate file](verification.json) groups them by module. The browser test used Chromium 156 on Linux. The build used Python 3.13, PostgreSQL 17, Node 24, Rust 1.90, JDK 17 and Android SDK 35. The environment also passed TypeScript, Prettier, Ruff, Rust formatting and Clippy checks. Automated axe-core checks on six web screens per store complement keyboard and layout tests at 320, 390, 768, 820 and 1,280 pixels. They are not an accessibility certification.

## Browser and Kotlin interoperability

The [opt-in exercise](../tests/browser/interop.py) connects a real browser to the compiled debug app’s Kotlin matcher and network client running on the JVM through the live relay. In both directions each receiver sees the same five-second file that the sender approved. Both clients locate the moment at 7.34 seconds. Android’s production Kotlin code parses the invitation, computes a match, transfers the file, checks the digest and closes the room. One direction uses an intentionally interrupted browser upload. These two tests run separately from the 89 cases because they need compiled Android classes and a JDK.

The test checks the APK media against the browser assets and uses host FFmpeg for the Kotlin inputs and synthetic native-side export. The browser decodes and re-encodes normally. This setup cannot confirm the Android hardware decoder, Media3 encoder, picker or OS lifecycle. The synthetic H.264 transport fixture is checked for 150 frames starting at time zero with a duration of exactly five seconds. The client roles communicate only through the temporary relay and a local test pipe.

## Delivery experiment

[The exercise](../tools/exercise.py) launched a fresh service with an ephemeral loopback TLS certificate and six parallel client workers. For each of 24 new rooms per store it repeated creation, ignored one successful PATCH response, retrieved the committed cursor with HEAD, attempted a stale duplicate, finished twice, verified the received bytes, checked guest download denial, withdrew the room and checked subsequent denial.

| Store | Rooms | Resumed | Exact downloads | Distinct deliveries | Guest denials | Withdrawals |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| SQLite | 24 | 24 | 24 | 24 | 24 | 24 |
| PostgreSQL | 24 | 24 | 24 | 24 | 24 | 24 |

The same synthetic H.264 export was reused with a separate reference request to isolate transport. These are local integration trials. They do not measure carrier performance or unique real users. The [browser recovery test](../tests/browser/test_recovery.py) separately creates the actual export, drops its first write acknowledgement, reloads the tab and checks the next write begins at byte 131,072. The [two-profile test](../tests/browser/test_exchange.py) checks that no guest video leaves before approval. In the returned view the ball is visible above the rim at 2.34 seconds while it is hidden in the corresponding near-side frame.

## Audio and frame boundaries

[The research benchmark](benchmark.md) uses real paired microphone recordings. The in-app court example uses generated video and audio. On the JVM, the Kotlin matcher recovered **7,340 ms** after host FFmpeg decoded the files inside the APK. The browser found the same position in both the offline and hosted editions. Offsetting a microphone track by 800 ms moved the expected match to 8,140 ms. The browser regression checks both directions.

The browser also matched a non-keyframe boundary fixture at 2.40 seconds. Every one of the exported 150 frames was inside the green section. The file had one silent video track and none of the checked original metadata. Android instrumentation for a similar check is packaged separately.

## Check the downloaded files

Before starting an extracted distribution, enter its `OtherAngle/` directory and run `sha256sum -c SHA256SUMS`. On macOS use `shasum -a 256 -c SHA256SUMS`. The private bundle contains the offline HTML, film, high-contrast roadmap PNG and signed development APKs. The source archive omits those build products and supports rebuilding them. Keep the external download hashes separately when moving the files. A checksum records byte identity. It does not authenticate a distributor.

## Archive checks

A clean extraction of each distribution, in a path containing spaces, passed all internal checksums and retained executable permissions. The private bundle launched with SQLite. The source archive rebuilt the hosted web directory and portable HTML byte for byte and launched with a disposable PostgreSQL cluster. Each launcher passed the 24-room HTTPS exercise. The packaged clients also passed the offline demo, input validation, green-frame boundary, delayed microphone and Gantt checks after extraction. These repeat runs validate packaging and are excluded from the original 48-room count.

## Limits

No physical Android device was available. The [instrumentation](../android/app/src/androidTest/) and two-device capture scenarios still need hardware. No participants were contacted and no field-study results exist. The Compose configuration and Caddy example parsed successfully. The Docker daemon socket denied access, so the container runtime was not tested. No public deployment, app-store release, security audit or production performance test is implied.
