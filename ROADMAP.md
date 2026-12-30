# Other Angle roadmap

A creator can request a five-second moment, the other camera owner chooses what to share and both can replay the result.

**10 of 18 build tasks verified** · 2026-12-30T15:59:07Z · [Interactive Gantt](planning/roadmap.html)

The baseline estimates elapsed time from kickoff in UTC. The history records actual milestones. Field checks require people or devices and are tracked separately.

![Gantt with the estimated schedule, current status and verification counts](planning/schedule.svg)

[Download the Mermaid source](planning/schedule.mmd)

## Acceptance and evidence

### P1 · Roadmap and recovery · done

Persist a Gantt baseline, dependencies, status history and restart instructions. Regenerate the same views from saved records.

The JSON event history regenerates the interactive Gantt and Markdown roadmap. Fixed background and label contrast. Verified light and dark views, including all 56 phase and task selections.

### P2 · Exchange contract · done

Document the two roles, packet, expiry, versioning, approval and retry protocol. Supply identical audio fixtures for each client.

docs/protocol.md and engine/vectors. Reference identifies the 2.40 s fixture at a score of 0.783.

### M1 · Rust audio engine · done

Native and WebAssembly builds emit 7,144 bytes, recover a known offset, reject silence and identify competing peaks.

Depends on P2.

Four Rust tests and a WebAssembly check passed. Both builds match the 7,144-byte reference exactly and locate 2.40 s. They handle quiet audio and repeated peaks.

### M2 · Real recording benchmark · done

Re-evaluate the 100 selected cross-device pairs and withheld-match cases. Publish reproducible aggregate results and limitations.

Depends on M1.

Rust benchmark on 100 TAU Mobile pairs. 87 correct suggestions, 13 withheld, zero incorrect suggestions, zero accepted when the true recording was removed. Median accepted error 11.293 ms. See docs/benchmark.md.

### B1 · Rooms and permissions · done

Scope access by role. Rotate request revisions. Expire rooms. Retain no original media, filenames or plaintext capability tokens.

Depends on P2.

30 room checks across SQLite and PostgreSQL 17 passed. Tests cover token scope, private responses, revision conflicts, expiry, creation quotas, restart and five simultaneous create retries.

### B2 · Resumable clip delivery · done

Bind approval to the excerpt and revision. Accept offset-checked chunks and finalize once, even after a retry.

Depends on B1.

20 transfer checks passed across both databases, including wrong hashes, silent MP4 and WebM, crossing a 1 MiB block, competing writes, replayed completion and withdrawal during inspection.

### B3 · Database and failure tests · done

Exercise PostgreSQL and SQLite, competing writes, invalid inputs, authorization, restarts, expiry and cancellation.

Depends on B2.

62 API cases passed under SQLite and PostgreSQL 17 combined. Concurrency checks cover simultaneous edits and approvals, five finalizers, rollback after an injected database error, reservations and timed deletion.

### A1 · Native match and picker · done

Select local media, compute and import portable requests, synchronize a preview and test reference offsets on the JVM.

Depends on P2.

The Kotlin JVM tests reproduce the reference packet and 2,400 ms offset. They also cover repeated peaks, cross-file ties, silence and malformed requests. On-device preview remains a field check.

### A2 · Approval and transfer · done

Create or join a room, preview a real export before consent, resume interrupted delivery and play the returned excerpt.

Depends on A1.

The native app can create or join rooms, search the packaged recordings, preview an encoded silent clip and handle offset recovery. JVM and activity tests passed. Hardware playback remains open.

### A3 · Build and verify APK · done

Produce an installable signed development APK, verify its manifest and signature, and record JVM checks. Track device testing separately.

Depends on A2.

Android 8+ debug and device-test APKs pass v2 signature and alignment checks. Verified both bundled MP4s, 14 JVM tests and one live Kotlin-to-FastAPI exchange. Device checks still require hardware.

### W1 · Local search and replay · working

Choose recordings, find a match across multiple candidates, handle ties and no result, compare angles and exchange request files locally.

Depends on M1.

Preparing two original MP4 recordings with independent camera geometry, synthetic audio and a known 7.34 s offset.

### W2 · Invite and approval · working

Share a guest link or QR. A second client reads only the sound request. No source footage is uploaded before approval.

Depends on W1, B1.

The browser client validates invitation fragments, handles room revisions and contacts only its own server. Building the join, consent and withdrawal screens.

### W3 · Export and recovery · working

Re-encode the requested window on the responder device. Preview, approve, resume from the confirmed byte and sync the delivered angle.

Depends on W2, B2.

A real browser export encoded 150 frames in 5.000 seconds. All selected frames passed the color-boundary check with no source audio or location metadata. Connecting verified downloads and resume.

### T1 · Two-client walkthrough · queued

Run independent client contexts against the real service. Validate the selected range, media preview, private uploads and playback.

Depends on W3, B3.

### T2 · Reliability and privacy · queued

Exercise a lost response, repeat completion, revocation, stale invites, ambiguous sound and a clean restart. Check clip boundaries.

Depends on T1.

### T3 · Layout and usability · queued

Verify narrow and desktop screens, keyboard navigation, loading and error states. Supply a self-contained practice case.

Depends on W3.

### R1 · Reproducible launch · queued

Document an offline demo, local setup, PostgreSQL deployment, TLS, test commands, architecture and data retention.

Depends on M2, B3, W3.

### R2 · Private release bundle · queued

Collect checked artifacts, evidence, an interview walkthrough, checksums and a clean source snapshot. Keep the release private.

Depends on P1, A3, T1, T2, T3, R1.

### F1 · Two physical phones · waiting

Observe real Android playback, consent and interrupted transfer with independent recordings, without using a browser test as a substitute.

Depends on R2.

Device panel has no Android device. Native behavior remains unverified until hardware is available.

### F2 · Creator field study · waiting

Compare manual discovery with app-assisted recovery in five consenting pairs. Requires participants and separate outreach approval.

Depends on F1.

Requires volunteer recordings and permission for outreach. No one has been contacted.

## Resume work

Run `python3 tools/plan.py status` for current work, `python3 tools/plan.py set ID working 'scope'` to begin, and `python3 tools/plan.py set ID done 'evidence'` after checking the acceptance criteria. Use `waiting` and name the dependency for a blocked item. Regenerate views with `python3 tools/plan.py build`. The two JSON files in planning are the authoritative schedule and event log.
