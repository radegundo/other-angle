# Other Angle for Android

The native Kotlin editor opens on two shots from NASA’s Artemis I launch. Use **Match by sound** to find the first five seconds of Pad 933 in the VAB roof recording. The app searches their shared countdown audio and finds the second view at 7.34 seconds. Tap either angle in the matched timeline to switch at the same playhead. **Edit selection** lets you change Camera A’s start.

Scrub the filmstrip or use the frame transport to inspect the cut. For imported videos, the app reads frame presentation timestamps and samples thumbnails from that recording. If a container has no readable frame index, the controls change to 100-millisecond steps. The timeline and frame controls also support Android accessibility actions.

Original audio starts muted. The speaker control appears when the selected original excerpt has audible sound. Turning it on lets you hear the cue while playing or switching between audible originals. Returning from a silent view or the background requires opting in again. Review, exported and received excerpts always play silently.

## Use your own recordings

**Import my video** opens Android’s document picker. Select the five seconds to find, then search up to 12 videos of five seconds to five minutes each. The app reads their audio locally. A low score yields no match. Close scores expose the plausible moments for manual review. **Save offline request** writes a 7,144-byte OAF1 sound description that another phone can open with **Open .angle**. Treat this file as private.

For a two-phone room, choose **Create invite** and enter the address of the server you operate. The server address starts blank. The requester shares a guest invitation using the copy or text-share controls. On the other phone, choose **Join room**, check the server address, then search selected videos. Both phones can use their bundled demo recordings for these roles.

The respondent previews a five-second re-encoded silent H.264 file before choosing **Approve and send these five seconds**. Room uploads resume from the acknowledged byte and have a 32 MiB limit. The requester’s app verifies the delivered bytes before playback. WebM playback from web respondents depends on the codecs supported by the phone.

**Return to home** retains the ability to resume or withdraw the room. Closing it cuts off future server access for both people and deletes this phone’s private room files. Downloaded copies elsewhere remain under their recipient’s control. The app keeps read access to the requester’s source document for the life of the room. On restored sessions, older grants are released. Guest searches take temporary picker grants. If a provider revokes access, **Reconnect original video** checks a selected file against the original request. **Forget this room on this phone** only clears the local key and files.

## Build and test

Use JDK 17 and Android SDK 35 with Build Tools 35.0.0. Run from this directory in a complete checkout so Gradle can package the shared demo recordings and use the cross-platform vectors.

```sh
./gradlew :app:assembleDebug :app:testDebugUnitTest :app:assembleDebugAndroidTest
```

The installable debug APK is written to `app/build/outputs/apk/debug/app-debug.apk` and supports Android 8 or later. Debug builds support HTTP for private development servers. Release builds require HTTPS. The app requests Internet access and uses Android’s per-document picker for recordings.

The ordinary JVM suite runs the Kotlin matcher against the shared vectors, exercises upload recovery, credential handling, room and grant lifecycles, and renders the native home screen with Robolectric. The instrumentation APK is written to `app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk`. With a connected Android 9+ device, `./gradlew :app:connectedDebugAndroidTest` checks the packaged Artemis I two-angle sample on its decoder and checks every frame of a known non-keyframe cut for boundary leakage.

## Opt-in native client and server test

Start the project’s API locally, then point the test at its literal loopback address and a five-second silent H.264 test MP4. Use an absolute path for the fixture. The test creates a short-lived real room, revises its sound request, checks a stale approval, transfers the approved file, verifies the recipient download and withdraws access. Credentials are generated for that run.

```sh
./gradlew -PangleLive=true -PangleLiveUrl=http://127.0.0.1:8765 \
  "-PangleLiveClip=$PWD/five-second-fixture.mp4" \
  :app:testDebugUnitTest --tests dev.otherangle.mobile.LiveRoomTest
```

The normal test suite excludes this source set. The live test accepts only literal loopback addresses and requires both options explicitly.

NASA supplied the two views and their shared countdown audio. The project includes small thumbnail strips for instant sample startup. To rebuild the strips from the shared MP4s, run `python3 tools/sample_stills.py` with FFmpeg on the path and Pillow installed.
