# Working with two cameras

[Open the project](../README.md) · [Android](../android/README.md) · [What the server stores](architecture.md#trust-and-data-lifetime)

Try the last second of the [Artemis I sample](footage.md). The rocket leaves the frame of camera 933. Switch to the roof camera without moving the playhead. The towers and the rocket are still in view.

[Watch the five-second replay](angle-switch.webp) · The playhead advances from the pad view to a split screen, then to the roof camera. The last split shows both cameras at the same instant.

## Choose a moment

On the web, drop a video on the opening shot or select **Import video**. On Android use **Import my video**. Pick a voice, a beat change or an impact that both cameras heard. If you have the second file, compare locally. Otherwise send a request to its owner.

In the web editor, drag the yellow window over the waveform. Click the time range to type a start such as `12.48` or `01:12.48`. Press **Enter** to accept the displayed 20 ms position, or **Escape** to cancel. The window is always five seconds. The filmstrip moves through the selected excerpt. The larger waveform moves the selection itself.

## Check the second camera

| Android · Switch views | Browser · Check the silent cut |
| --- | --- |
| <img src="native-replay.webp" width="300" alt="Android showing the roof view with the A and B tracks at 2.334 seconds and a match at 7.340 seconds"> | <img src="guest-review.webp" width="300" alt="Browser guest reviewing the five-second silent export before choosing Approve and send or Discard preview"> |

The Android image is a [Robolectric render](../android/app/src/test/java/dev/otherangle/mobile/StudioUiTest.kt). The guest view comes from a [Chromium exchange](../tests/browser/test_exchange.py). Both use the sample media.

A five-second range can line up with several choruses of the same song. If two moments look plausible, inspect both. If the microphones were too far apart or one recording has different music, choose a new section or decline.

## Playback in the browser

| Action | Key or control |
| --- | --- |
| Play or pause | Space or the play button |
| Step through the picture | Left and right arrows |
| Camera A, camera B, split | 1, 2, 3 |
| Hear or mute the original | M, where sound is available |
| Enter or leave full screen | F |
| Slow playback on a wide screen | Select 1× to cycle through ½× and ¼× |

## Share deliberately

**Save .angle request** creates a sound description. Treat it as private. A guest can open this file offline and check their own recordings. An invitation additionally lets the guest send a clip through a private room. The invitation requires a running server reachable by both people.

Play the export before approving. Check both ends, especially people or details that should stay out of view. If the transfer pauses, use **Resume transfer** in the same browser profile. Withdrawing blocks further access through the room. Someone who already saved the excerpt keeps their copy.
