# Camera log · Artemis I

The sample uses the [NASA Kennedy Space Center recording](https://images.nasa.gov/details/KSC-20221116-MH-AJN01-0001-Artemis_I_Isolated_Launch_Views-3314595) of the Artemis I launch at pad 39B on 16 November 2022. NASA credited the recording to NASA. The [archive record](https://commons.wikimedia.org/wiki/File:Artemis_I_Isolated_Launch_Views_(KSC-20221116-MH-AJN01-0001-Artemis_I_Isolated_Launch_Views-3314595).webm) identifies the author and U.S. public-domain status. The credit applies to the camera pictures, original launch audio, thumbnails and extracts in the sample and private walkthrough. NASA has no involvement in this project. Follow its [media guidelines](https://www.nasa.gov/nasa-brand-center/images-and-media/) before any new use.

At ignition, spray passes in front of camera 933. From the roof of the Vehicle Assembly Building (VAB), the wide lens keeps the rocket, the pad and the surrounding towers in view. NASA identifies that camera with the slate “VAB ROOF” about 233 seconds into the original. The 933 identifier is part of the near camera’s picture.

| Angle | Camera in source | Start in the 4K master | Sample duration | Poster in sample |
| --- | --- | ---: | ---: | ---: |
| A | 933 · Pad V8 full stack | 1065.8000 s | 6 s | 2.333 s |
| B | VAB roof | 238.6910884 s | 14 s | 9.673 s |

## What this tests

NASA edited several cameras into one reel with a common launch soundtrack. Cross-correlating five seconds of the master at 44.1 kHz put the sound from 1065.8000 s in the pad shot at 246.0310884 s in the roof shot. Subtract the roof clip’s in point of 238.6910884 s to get **7.340 s**. The [editor](../web/src/matcher.ts) decodes both clips and runs the same local search it uses for imported media. It receives no alignment metadata. The export should contain B from 7.34 s to 12.34 s, without audio.

The camera pictures are genuine. The shared mix makes this an easy synchronization example. Use the [separate evaluation](benchmark.md) for measurements on independent phone microphones. The sample cannot demonstrate field accuracy, clock drift, consent in real groups or time savings.

## Replay on GitHub

The [five-second camera switch](angle-switch.webp) uses the offline editor’s sample project. The [capture script](../tools/camera_preview.py) opens it with networking disabled, runs the sound match and checks the 7.34 s difference at each of 75 playhead positions. Chromium captures the actual controls and video frames. The silent WebP plays those samples at 15 fps. It contains only the two credited NASA views and the editor interface.

After the [development build](runbook.md#manual-launch-and-development), run `uv run --frozen python -m tools.camera_preview` to recreate it. Pass a destination filename to keep the checked copy unchanged.

## Recut the sample

The web and Android builds share the small H.264 excerpts committed under [web/public/demo](../web/public/demo/). Building either app requires no footage download. The alternative trials re-encode two consecutive copies of B after a five-second trim, or only B’s first six seconds. They test repeated sound and missing overlap.

For an exact edit list, see [render.cjs](../web/demo/render.cjs) and [variants.cjs](../web/demo/variants.cjs). To recreate the footage, use the [original MP4](https://images-assets.nasa.gov/video/KSC-20221116-MH-AJN01-0001-Artemis_I_Isolated_Launch_Views-3314595/KSC-20221116-MH-AJN01-0001-Artemis_I_Isolated_Launch_Views-3314595~orig.mp4) from [NASA's list of assets](https://images-api.nasa.gov/asset/KSC-20221116-MH-AJN01-0001-Artemis_I_Isolated_Launch_Views-3314595). The original is 2,612,511,403 bytes at 3840 × 2160 and 60000/1001 fps. Use local storage outside this repository. An editor can also use range requests for the relevant media and header. This edit used those byte ranges.

```sh
# From the project root after installing development dependencies
ARTEMIS_MASTER="/path/to/Artemis-I-original.mp4" uv run --frozen npm --prefix web run demo
```

The renderer keeps the complete 16:9 frame and any camera identifiers. It downscales to 1280 × 720, samples 30 frames per second, mixes down the stereo track to mono AAC and removes master metadata. Codec builds can differ in compressed bytes. Verify behavior using the media tests and the release manifest.
