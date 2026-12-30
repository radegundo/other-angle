# How two recordings become one exchange

[Home](../README.md) · [Wire format and routes](protocol.md) · [Run the failure tests](runbook.md)

The difficult part is giving the second person a useful search key before they have sent anything back. Other Angle moves the comparison to their device. The relay coordinates one short exchange and has no library of original recordings to search.

## The path through a room

| Step | Requester | Relay | Respondent |
| --- | --- | --- | --- |
| 1 · Select | Pick five seconds and encode the sound | Store the request and its expiry | |
| 2 · Invite | Pass the private guest link to one person | Return revision 1 and the 7,144-byte packet to the guest | Select local recordings |
| 3 · Search | Wait or change the request | Accept a change only while waiting or declined | Compare locally, review alternatives, or decline |
| 4 · Approve | | Reserve bytes for that revision and hash | Watch the newly encoded silent file and choose whether to send it |
| 5 · Transfer | See confirmed progress | Commit bytes with their offset, verify the completed file and issue one delivery ID | Resume with HEAD after a lost reply |
| 6 · Replay | Verify SHA-256, play both views or save the excerpt | Release the approved bytes only to the requester | Withdraw future access at any time |

A request can also travel directly as a `.angle` file. That path needs no relay. Delivering a file outside the room is up to the two people, and the sender loses the room’s withdrawal control over such copies.

## Matching locally

[The Rust engine](../engine/src/lib.rs) turns mono 8 kHz audio into normalized, time-localized log-mel features. It takes 512-sample windows at 160-sample intervals, ignores the unstable edges of the query and quantizes 223 frames of 32 features. The packet occupies eight header bytes plus 7,136 signed values. Each search computes mean framewise cosine at 20 ms intervals. A different recording or a peak more than 500 ms away can be the runner-up. A suggestion needs a score of 0.25 and a lead of 0.07. The score measures similarity. It has no probability interpretation.

The browser decodes audio locally, reconciles delayed audio with video time and runs the Rust WebAssembly in a disposable worker. [The timing regression](../tests/browser/test_local.py) remuxes a track 800 ms later and checks matching in both directions. It also checks a normal AAC track with encoder priming. [Mediabunny’s track timing API](https://mediabunny.dev/guide/reading-media-files) provides the timestamps alongside the samples from [Web Audio](https://developer.mozilla.org/en-US/docs/Web/API/BaseAudioContext/decodeAudioData).

Android uses its own [Kotlin implementation](../android/app/src/main/java/dev/otherangle/mobile/AudioMatch.kt) and places decoded samples on the media clock. Shared PCM vectors check byte compatibility without needing a phone. Browser and Android decoders may differ on a particular container. The devices can share a packet without producing identical samples from every encoded file.

The algorithm is a sliding comparison, linear in candidate duration for a fixed query. The work per candidate is proportional to the time positions times 223 × 32. Searching the selected clips in sequence limits simultaneous decoding. For a large repeatedly queried library, a local index could retrieve candidate regions before the existing scorer checks them. The current scope is up to eight browser files or twelve Android files per search. Both accept search candidates from five seconds to five minutes. Android can take a requester recording up to 24 hours long, decoding the selected interval. The browser caps each input at 200 MiB.

## Precise review and verification

Copying video packets from the previous keyframe can include footage from before the chosen moment. The [web exporter](../web/src/export.ts) decodes to the requested point, draws only frames whose presentation timestamps fall inside the half-open interval, and emits a new 30 fps video without the input’s audio or tags. It samples 150 frames at a maximum long edge of 1,280 pixels. Android uses [Media3 re-encoding and a clean remux](../android/app/src/main/java/dev/otherangle/mobile/Excerpt.kt). Both players review the generated output before network approval.

The test fixture changes from red to green to blue across a long GOP. The correct window begins away from a keyframe. The browser test decodes every exported frame, requires green throughout, checks duration and rejects audio and source tags. The Android equivalent is packaged as a device test.

The server checks declared length and SHA-256. A separate [PyAV process](../api/inspect_clip.py) checks the container signature, stream count, format, allowed metadata keys, first keyframe, packet count and timing. It accepts a single H.264 MP4 or VP8/VP9 WebM video stream of up to 4,096 pixels on either axis. The observed span must be 4.75–5.12 seconds, allowing for codec and container rounding. The process has a wall timeout plus memory and CPU limits on Linux. These checks catch common mistakes. They cannot prove that a sender owns a recording, identify what the pixels depict, guarantee an arbitrary file has no hidden information, or confirm that a modified client presented a consent dialogue.

## Recovery invariants

1. **Room creation is replayable.** The server stores a digest of a random creation key and a request digest. Repeating the same creation returns the original credentials while the room lives. A different payload under that key conflicts. A 24-hour record prevents a delayed retry from recreating a deleted room during that period.
2. **An approval cannot silently change its subject.** The requester can revise a waiting or declined request. Approval checks its revision with the room write lock held. Successful approval closes editing. A repeated approval key must describe the same file. Discarding an unfinished upload consumes its key. A room permits at most 24 distinct starts.
3. **An offset is a commitment.** The upload ID and expected offset identify the next write. A single transaction updates the byte blocks and cursor. A stale write returns 409. HEAD supplies the committed cursor. The browser sends 128 KiB parts and Android uses up to 512 KiB. A packed 1 MiB block keeps row counts bounded even if a client sends tiny parts.
4. **Only one delivery wins.** Completion reads the immutable full upload, releases the transaction during inspection, then rechecks room access, expiry and upload ID under a write lock. A simultaneous completion sees the existing ID. A concurrent withdrawal or discard prevents the old result from being published. Successful retries can cause repeated inspection, but yield one logical delivery.
5. **The downloader checks the actual file.** The requesting client checks the size and SHA-256 before playback. Single byte ranges are supported for clients that need them. A digest detects mismatched bytes. Both peers still trust the relay.

## Why keep the bytes in the database?

Each room carries at most 32 MiB. Storing small, bounded chunks with their cursor makes atomic recovery straightforward. SQLite runs in WAL mode with `BEGIN IMMEDIATE` for writers. PostgreSQL uses shared reads and exclusive row locks for writes, letting independent rooms progress concurrently. A separate capacity row serializes reservations and room admission. The database enforces state, size and cursor constraints. The [race and rollback tests](../tests/test_durability.py) exercise both implementations.

This design copies bytes and can amplify write-ahead logs when a partially filled block is extended. A slow recipient also occupies an in-memory response slot. The relay caps simultaneous downloads and media inspections. Larger files or high sustained volume would warrant object storage with immutable part keys, a transactional manifest, delayed cleanup of orphaned parts and separate load tests. The 48-room transport experiment tests correctness under concurrency. It does not estimate throughput.

## Trust and data lifetime

| Data | Location and duration |
| --- | --- |
| Original video and candidate filenames | Local only. Browser source references are in memory. Android retains access to a requester document to allow reconnection. |
| Invitation and role keys | Guest capability in the URL fragment. The web app removes the fragment on load and retains recovery credentials in that tab’s session storage. The server stores role digests and keeps its service key separately. |
| Pending approved export | The browser tries to keep the export and its retry key in IndexedDB. It requests removal on success, discard or observed closure and purges expired pending entries on the next launch. If storage is unavailable, keep the tab open. Android keeps private room files. |
| Active room | Current sound packet, revision, role digests, status, timestamps, approval metadata, committed blocks and identifiers live on the trusted relay. Access is checked for expiry on every request. |
| Terminal room | Deletion removes the room and dependent rows. A background task sweeps expired rooms on startup and every 45 seconds by default. Creation digests, creation and forget times and the random room ID survive for up to 24 hours after creation plus sweep delay. |
| Downloaded files and backups | A recipient can retain a copy. Withdrawal cannot stop a download already authorized and in flight. Client storage, operating-system caches, database logs, free pages and backups can outlive a logical delete. |

Use TLS and a dedicated origin. A guest link grants the ability to read the sound request, answer, decline and withdraw. The browser cache allowlist covers shipped assets only. There are no analytics or external font calls. The relay is trusted with plaintext content. A server operator with the service secret and database could reconstruct credentials. Keep that key and database separate, and never publish a recording or invite by default.
