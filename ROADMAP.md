# Other Angle roadmap

A creator can request a five-second moment, the other camera owner chooses what to share and both can replay the result.

**22 of 22 build tasks verified** · 2026-12-30T18:50:16Z · [Interactive Gantt](planning/roadmap.html)

The baseline estimates elapsed time from kickoff in UTC. The history records actual milestones. Field checks require people or devices and are tracked separately.

![Gantt with the estimated schedule, current status and verification counts](planning/schedule.svg)

[Download the Mermaid source](planning/schedule.mmd)

## Acceptance and evidence

### P1 · Roadmap and recovery · done

Persist a Gantt baseline, dependencies, status history and restart instructions. Regenerate the same views from saved records.

The JSON event history regenerates the interactive Gantt, static timeline and roadmap. Tested all 66 selections in each theme. The standalone views carry their own background and foreground.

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

Thresholds frozen, the Rust engine suggested 199 of 223 extra locations correctly within 50 ms, withheld 24 and accepted no absent targets. The offline editor reran the same 223 microphone pairs as AAC video. Its 446 eight-file searches also gave 199 correct and zero false suggestions.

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

Both Android debug APKs passed signature and alignment checks. All 26 JVM tests and the live Kotlin exchange passed. The packaged Pad 933 and VAB roof audio matched at 7.340 s and 7.540 s after a 200 ms edit. Device checks still need hardware.

### W1 · Local search and replay · done

Choose recordings, find a match across multiple candidates, handle ties and no result, compare angles and exchange request files locally.

Depends on M1.

Opened the compiled app offline. Saved and reimported a .angle request across tabs. Two candidates returned the right 7.54 s offset for a 0.20 s crop. Repeated, absent and invalid cases passed.

### W2 · Invite and approval · done

Share a guest link or QR. A second client reads only the sound request. No source footage is uploaded before approval.

Depends on W1, B1.

A guest opened the private link and reviewed the export. An independent server-side capture received no media before explicit approval. The requester could share by link or QR and withdraw.

### W3 · Export and recovery · done

Re-encode the requested window on the responder device. Preview, approve, resume from the confirmed byte and sync the delivered angle.

Depends on W2, B2.

Six recovery scenarios passed on both databases. A reload restored the approval key and the 131,072-byte offset. The recovered export matched the preview. Withdrawal closed access, and successful completion cleared the pending export.

### T1 · Two-client walkthrough · done

Run independent client contexts against the real service. Validate the selected range, media preview, private uploads and playback.

Depends on W3, B3.

Two browser profiles matched and verified the requested NASA frames. Chromium and the Android Kotlin matcher and network client also exchanged files in both directions using SQLite and PostgreSQL. The native peer used host decoding.

### T2 · Reliability and privacy · done

Exercise a lost response, repeat completion, revocation, stale invites, ambiguous sound and a clean restart. Check clip boundaries.

Depends on T1.

All 101 Python, Chromium, build and roadmap cases passed. Tests include retry after a lost reply at byte 131,072, stale approvals, revocation, discarded uploads, cache isolation, private filenames, 150 output frames, a delayed microphone and stale builds.

### T3 · Layout and usability · done

Verify narrow and desktop screens, keyboard navigation, loading and error states. Supply a self-contained practice case.

Depends on W3.

Eleven offline cases and nine editor cases passed, including frame stepping, direct time entry, portrait QuickTime rotation, removal of location metadata and keyboard use. Checked seven screens with axe on each store and widths from 320 to 1,440 px.

### D1 · Footage and direction · done

Review professional multicam editors, document the chosen visual direction and verify the source, rights and timing of two real camera views.

Depends on P1.

DESIGN.md and docs/footage.md record the reference, camera IDs, source, credit and edit points. The compiled matcher recovered 7.34 s, 7.54 s after shifting A, two repeated peaks and no overlap on the short file.

### D2 · Edit and compare · done

Open on real footage. Provide direct, precise controls, accessible focus and quiet dark surfaces across the web app, Android and roadmap.

Depends on D1, W3, A3.

Real Artemis I camera views, keyboard and touch transport, a shared playhead, exact time entry and responsive filmstrips are in the web editor. Native, web and roadmap views use the same dark surround and yellow selection. Checked both camera names and the guest label.

### D3 · Picture review · done

Review the rendered app and timeline on phone and desktop, compare with earlier captures and rebuild the film from the tested flow.

Depends on D2.

Compared the earlier and current desktop and phone layouts, inspected the Kotlin screens and reviewed the delivered frames. The 32-second film uses 190 sampled browser frames and the verified guest download. Decoded all 960 frames and checked both sound passages.

### R1 · Reproducible launch · done

Document an offline demo, local setup, PostgreSQL deployment, TLS, test commands, architecture and data retention.

Depends on M2, B3, W3.

Both databases passed 24 HTTPS transfers each, first directly and again through Caddy. Resumption, partial reads, full bytes and withdrawal all passed. Rootless Docker replaced the app and PostgreSQL twice and preserved the upload offset, final bytes and delivery ID.

### R2 · Private release bundle · done

Collect checked artifacts, evidence, an interview walkthrough, checksums and a clean source snapshot. Keep the release private.

Depends on P1, A3, T1, T2, T3, D3, R1.

Both ZIPs passed checksums and clean installation. The private build ran without npm. Source rebuilt both web clients byte for byte. Each passed 24 HTTPS rooms and five browser or timeline checks. The private kit includes the 32-second walkthrough, offline editor, debug APKs and interview guide.

### R3 · Public source · done

Check the complete Git history for private material. Publish the standalone source and verify the commits and files through an anonymous clone.

Depends on P1, D1.

The signed-out GitHub checkout at 18f61d9 matched 78 commits and 177 files. A clean ./start reproduced both editors and completed the two-tab exchange. Later commits include a five-second camera replay. Each commit was pushed and checked separately.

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
