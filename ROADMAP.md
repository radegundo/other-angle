# Other Angle roadmap

A creator can request a five-second moment, the other camera owner chooses what to share and both can replay the result.

**3 of 18 build tasks verified** · 2026-12-30T15:37:00Z · [Interactive Gantt](planning/roadmap.html)

The baseline estimates elapsed time from kickoff in UTC. The history records actual milestones. Field checks require people or devices and are tracked separately.

```mermaid
gantt
    title Other Angle · planned work in UTC
    dateFormat YYYY-MM-DD HH:mm
    axisFormat %H:%M
    section Foundation
    Roadmap and recovery :done, P1, 2026-12-30 15:25, 15m
    Exchange contract :done, P2, 2026-12-30 15:25, 15m
    section Search
    Rust audio engine :done, M1, 2026-12-30 15:40, 40m
    Real recording benchmark :active, M2, 2026-12-30 16:20, 30m
    section Backend
    Rooms and permissions :active, B1, 2026-12-30 15:50, 55m
    Resumable clip delivery :B2, 2026-12-30 16:45, 40m
    Database and failure tests :B3, 2026-12-30 17:25, 45m
    section Android
    Native match and picker :active, A1, 2026-12-30 15:35, 85m
    Approval and transfer :A2, 2026-12-30 17:00, 115m
    Build and verify APK :A3, 2026-12-30 18:55, 50m
    section Web
    Local search and replay :W1, 2026-12-30 16:55, 80m
    Invite and approval :W2, 2026-12-30 18:15, 40m
    Export and recovery :W3, 2026-12-30 18:55, 60m
    section Integration
    Two-client walkthrough :T1, 2026-12-30 19:55, 35m
    Reliability and privacy :T2, 2026-12-30 20:30, 40m
    Layout and usability :T3, 2026-12-30 20:15, 50m
    section Release
    Reproducible launch :R1, 2026-12-30 21:00, 45m
    Private release bundle :R2, 2026-12-30 21:45, 40m
    section Field checks
    Two physical phones :crit, F1, 2026-12-30 22:25, 60m
    Creator field study :crit, F2, 2026-12-30 23:25, 120m
```

## Acceptance and evidence

### P1 · Roadmap and recovery · done

Persist a Gantt baseline, dependencies, status history and restart instructions. Regenerate the same views from saved records.

The JSON event history regenerates the interactive Gantt and Markdown roadmap. Desktop and mobile checks covered 56 selections each.

### P2 · Exchange contract · done

Document the two roles, packet, expiry, versioning, approval and retry protocol. Supply identical audio fixtures for each client.

docs/protocol.md and engine/vectors. Reference identifies the 2.40 s fixture at a score of 0.783.

### M1 · Rust audio engine · done

Native and WebAssembly builds emit 7,144 bytes, recover a known offset, reject silence and identify competing peaks.

Depends on P2.

Four Rust tests and a WebAssembly check passed. Both builds match the 7,144-byte reference exactly and locate 2.40 s. They handle quiet audio and repeated peaks.

### M2 · Real recording benchmark · working

Re-evaluate the 100 selected cross-device pairs and withheld-match cases. Publish reproducible aggregate results and limitations.

Depends on M1.

Repeat the fixed TAU Mobile cross-device study using the production Rust scorer and same-clip alternatives.

### B1 · Rooms and permissions · working

Scope access by role. Rotate request revisions. Expire rooms. Retain no original media, filenames or plaintext capability tokens.

Depends on P2.

Setting up isolated database and API dependencies.

### B2 · Resumable clip delivery · queued

Bind approval to the excerpt and revision. Accept offset-checked chunks and finalize once, even after a retry.

Depends on B1.

### B3 · Database and failure tests · queued

Exercise PostgreSQL and SQLite, competing writes, invalid inputs, authorization, restarts, expiry and cancellation.

Depends on B2.

### A1 · Native match and picker · working

Select local media, compute and import portable requests, synchronize a preview and test reference offsets on the JVM.

Depends on P2.

Local Android toolchain preparation and Kotlin source.

### A2 · Approval and transfer · queued

Create or join a room, preview a real export before consent, resume interrupted delivery and play the returned excerpt.

Depends on A1.

### A3 · Build and verify APK · queued

Produce an installable signed development APK, verify its manifest and signature, and record JVM checks. Track device testing separately.

Depends on A2.

### W1 · Local search and replay · queued

Choose recordings, find a match across multiple candidates, handle ties and no result, compare angles and exchange request files locally.

Depends on M1.

### W2 · Invite and approval · queued

Share a guest link or QR. A second client reads only the sound request. No source footage is uploaded before approval.

Depends on W1, B1.

### W3 · Export and recovery · queued

Re-encode the requested window on the responder device. Preview, approve, resume from the confirmed byte and sync the delivered angle.

Depends on W2, B2.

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
