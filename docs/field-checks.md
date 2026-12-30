# Field checks still to run

[Roadmap](../ROADMAP.md) · [Home](../README.md) · [What the current benchmark measures](benchmark.md)

These are open tasks. There are no participant results. The Android test APK has been assembled but has not run on a physical device.

## F1 · Two independent phones

Use two phones, at least one Android 9+ device for instrumentation, a private trusted HTTPS relay and an original scene both participants agree to record and exchange. Use a short action such as a bouncing ball with a clear impact audible at both phones. Keep bystanders and private material out of frame. Do not use an invitation link, QR code, camera original or raw sound packet as evidence.

1. Run the [Android instrumentation checks](../android/README.md) on the connected Android device. Record the OS, model family, camera orientation, encoder, pass/fail and measured offset. Verify all frames in the boundary fixture.
2. Start the cameras several seconds apart. Record 15–40 seconds with a distinctive sound and a visual marker common to both views. Keep one angle partly blocked. Include a second run with one phone in portrait orientation and a third with a deliberately repeated sound.
3. Send a request first from Android to the browser and then from the browser to Android. Also check a direct `.angle` request without a room. Confirm each participant selected only the intended files.
4. Compare the suggested offset with the same impact identified manually in both videos. Report signed error, frame rate and frame uncertainty. Note audio propagation delay as a possible source of error. A repeated sound should require a choice or yield a refusal.
5. Change the moment during review. Confirm the old preview cannot be sent. Decline a request. Confirm no excerpt was uploaded. Prepare another and verify the actual silent preview before approving.
6. Interrupt a real upload between parts on a private connection. Return to the app or tab, let it refresh and resume. Check the acknowledged offset, identity of the completed file, correct orientation and synchronized playback. Count completed delivery IDs without saving their values.
7. Withdraw and confirm a fresh request cannot fetch the file. Check expiry separately. Ask both people to remove temporary downloads after the test if that was agreed.

Record failures as well as successes. A hardware crash, leakage across the clip boundary, wrong authorization or repeat delivery blocks sign-off. For a failed run, save the device and step with the observed behavior and keep F1 open until a retest. Record claims only for the devices actually tested.

## F2 · Does a real pair get a usable clip faster?

Recruitment or outreach needs separate approval. Use five consenting pairs who already have recordings they are entitled and willing to share. Explain what data the test needs, that they can stop or decline, that a server operator can read an approved clip, and that withdrawal cannot recall a copy. Ask permission separately for any footage proposed for public use.

Each pair tries two comparable moments. Alternate which method goes first. Use a different moment for the second trial to reduce recall. The baseline is the pair’s normal message, timestamp and manual scrubbing workflow. For both, start the timer at the request and stop when the requester can play the correct second angle. Include waiting, review and transfer. Stop at five minutes and mark incomplete. Report the reason, including a deliberate refusal, separately from technical failures.

Keep an anonymous table like this in private study records. Use a per-study pair code with no name or contact data. Store no media by default.

| Pair code | Method and order | Scene type | Complete | Seconds | Correct view | Offset error, ms | Bytes sent | Decline or failure |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| | | | | | | | | |

Report each pair’s two times, the paired differences, the median among comparable completions, every refusal and incomplete trial, and separately the number of incorrect suggestions. An incomplete trial does not count as a fast completion. Ask what part was confusing or made someone hesitate. Five pairs can flag design problems. They cannot establish a population-wide effect.

Record the start of each check with the same command and the state set to `working`. After actual observation, append dated evidence using `python3 tools/plan.py set F1 done '…'` and later F2. Link only an approved aggregate record. Keep the existing history and any failed attempts.
