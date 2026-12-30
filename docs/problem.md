# Asking for one missing shot

A friend filmed the same finish line from across the track. They have eight clips, their clock is a minute off and both of you have gone home. You can describe the shot, but the only part you are sure you have in common is the cheering. How little do you have to exchange to find it?

Other Angle starts with five seconds of sound. You choose the moment. Your friend picks the recordings to check, reviews a silent excerpt and decides whether to send it. The two people can use a link or pass a small request file to one another.

## Why this workflow

Guest footage can fill a gap in an edit. [Kudrya Studio’s collection guide](https://kudryastudio.com/876/post-wedding-guest-video-original-files-for-your-film) recommends asking for specific moments, keeping track of permission and checking the originals. That is a useful account of a working editor’s process. It also exposes a limit of this app. A silent, re-encoded preview is useful for finding and reviewing a shot. A professional editor may still need the original and separate permission to publish it.

| Starting point | A fitting approach |
| --- | --- |
| The phones can join the same session before the game. | [KplaWY](https://kplawy.app/en/features/multi-camera-replay) pairs them to save a play together. |
| The owners are nearby and the timestamps overlap. | [Memory Multi View](https://apps.apple.com/us/app/memory-multi-view/id6832116660) groups recordings by time, supports nearby sharing and lets the user correct a clock offset. |
| The team is gathering footage in one place. | [Meddly](https://meddly.app/guides/sync-videos-from-multiple-cameras-app) uses shared sound to align recordings after upload. |
| The cameras were never paired, the owners are apart and one person wants to keep the rest of the recording private. | Other Angle searches on the responding device before offering a transfer. The service can read the sound request and the approved excerpt. |

Audio alignment has a long history. Kennedy and Naaman [synchronized contributors’ concert clips using audio fingerprints](https://www.ee.columbia.edu/~lyndon/pubs/www2009-sync.pdf) in 2009. The engineering work here combines that general idea with a small portable request, local scoring, explicit review and a [transfer that can survive a lost reply](architecture.md#recovery-invariants).

## How to tell whether this helps

If there is only one short clip, sending a message may be quicker. If the two cameras heard very different things, the proposed moment may be wrong. The app can withhold an uncertain answer, and a guest can decline. A shared soundtrack dubbed over unrelated pictures can also create a strong match. Always check the picture.

The [microphone experiments](benchmark.md) measure retrieval and timing. The [field plan](field-checks.md) compares asking by message with using the app, including the guest’s time and every failed attempt. Until those trials run, the time saved and willingness to participate are open questions.
