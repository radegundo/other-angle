# Credits and notices

[Home](../README.md) · [Verification](verification.md)

Footage, launch audio and sample stills are from NASA’s Artemis I launch at Kennedy Space Center. See the [camera log, source and use terms](footage.md). NASA has no involvement in this project. The [sound reference](../engine/reference.cjs) and boundary test use separate generated data. The screen captures are from the actual app. The approved video has no audio.

## Browser

The [production npm notices](notices/browser.txt) include React, React DOM, Scheduler, Lucide, QRCode, Mediabunny and the Inter and IBM Plex Mono font files, plus direct and transitive runtime packages present in the lock. Some listed type and command-line packages do not ship in the JavaScript bundle. [The lockfile](../web/package-lock.json) lists exact versions, integrity data and package sources.

The browser and portable HTML include Mediabunny 1.66.8 under the Mozilla Public License 2.0. Its source is unmodified. Download the [matching source archive](https://registry.npmjs.org/mediabunny/-/mediabunny-1.66.8.tgz) or inspect the installed `mediabunny/src` directory after `npm ci`. See the [license text](notices/browser.txt). The embedded fonts retain their SIL Open Font License notices.

## Android and build tooling

See the [resolved app and test runtime inventory](notices/android-runtime.txt) and [additional notices](notices/android-additional.txt) for OkHttp’s public suffix data, Hamcrest and JUnit. The [Apache License 2.0](notices/Apache-2.0.txt) accompanies the Gradle wrapper, AndroidX, Kotlin, Guava, OkHttp and Okio components. Versioned dependency declarations are in the [app build](../android/app/build.gradle). No Android SDK, JDK, Gradle cache or signing keys ship with the project.

To refresh the inventory after building the Android app and test APKs, run the following from the root with the development dependencies installed. Stage the APKs under `artifacts/android` using the names in [the release checks](verification.md).

```sh
(cd android && ./gradlew -I ../tools/android-notices.gradle :app:otherAngleInventory)
uv run --frozen python tools/notices.py
```

The server downloads its Python dependencies on first installation. See [the Python lock](../uv.lock) for precise distributions. The FFmpeg program used to generate and verify fixtures is a development dependency. It is not bundled as an executable in the release.

## Research recordings

Credit for the [TAU Urban Acoustic Scenes 2019 Mobile development set](https://doi.org/10.5281/zenodo.2589332) goes to the Audio Research Group at Tampere University of Technology. Those recordings and their metadata are for the separate non-commercial research experiment. Obtain them under the original terms and retain their complete copyright notice with every research copy. No corpus media, derived sound packets or source metadata are bundled here.

These notices identify third-party materials. They grant no additional license to the original project code or to any participant’s recording.
