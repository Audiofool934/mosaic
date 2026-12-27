# Initial verification

These results were observed on 4 October 2026 on macOS with an Apple M2 Pro.
They describe the 0.1.0 local release candidate; other platforms have not been visually verified, and automated counts below note where they were taken.

## Automated checks

`npm test` passes 88 tests covering manifest validation, image analysis, distance transforms, command input, project generation and image import, the page-wall example, a film's score and its mix, a track's onsets and the stones laid on them, a dome's map and its camera, local preview isolation, and distribution integrity.
`npm run check` checks the syntax of all 76 JavaScript modules.
These two counts were last taken on 27 December 2026 on Linux with Node 22.
`npm run test:browser` passes seven GPU lifecycle and rendering checks using Chromium 153 with ANGLE Metal and 9,340 stones at 640 by 360 pixels.

- Seeking frames in different orders produces identical pixels.
- Explicit pointer input changes the frame and reproduces exactly.
- Clearing input restores the baseline frame.
- Resizing and restoring the canvas preserves the baseline.
- PNG export restores the prior time and rendered frame.
- A lost and restored WebGL context produces an identical fresh frame without GL errors.
- Disposing the controller cancels scheduled activity and rejects later renders.

The browser command writes a JSON receipt under `output/` and closes its own server and browser.
Pixel equality is tested within the same graphics stack, not across drivers.

## Visual acceptance

The original heron artwork and the two-scene moon-to-morning film were inspected as rendered images.
The studio was also inspected at desktop size and at a 390 by 844 mobile viewport, including image import and playback controls.
The film export contains 600 decoded frames at 60 fps, is 1920 by 1080 pixels, and lasts ten seconds.
It has no audio track.

A preserved frame from the original renderer was compared with the extracted engine at 1280 by 720 pixels.
The largest difference was one level in an 8-bit colour channel, affecting fewer than 0.003% of pixels.
This checks one representative frame, not every possible composition or graphics driver.

The image importer was inspected with an Earth photograph, a wide landscape, and a portrait.
These local test images came from NASA's [Apollo 17 Blue Marble](https://www.nasa.gov/image-article/apollo-17-blue-marble/), [Mount Sharp panorama](https://science.nasa.gov/photojournal/mount-sharp-panorama-in-white-balanced-colors/), and [Mae Jemison portrait S92-40463](https://images.nasa.gov/details/S92-40463).
They are excluded from the public distributions.
The portrait remains recognizable, but small facial features can merge at coarse stone sizes because the importer has no semantic model.

## Film sound

These results were observed on 11 November 2026 on macOS with an Apple M6, using Chromium 156 with ANGLE Metal.
That Chromium is newer than the one Playwright Core 1.63.0 installs, and was selected with `MOSAIC_BROWSER`.

`npm run test:browser` passed all 27 of its checks, two of them new.
The film's own mix differed from the browser's mix of the same landings by less than a ten-thousandth of the loudest sample.
A laid film gave the same landings each time, a part of it gave those of the whole, and a second of it played exactly its landings.

`render --sound` was run twice on `examples/laid.json` at 640 by 360 pixels.
Both MP4 files had the same hash, with 540 video frames and nine seconds of 48 kHz stereo AAC.
395 stones were heard over the 6.9 seconds in which the stones are laid, peaking at -10.7 dBFS.
`examples/film.json` gave 46 landings as its flow lands, and its first second, where no stone lands, was written without a sound track.
The studio played the laid film with no voices while **Hear the stones** was off, and about sixty a second once it was on.

The sound was checked by measurement and as a spectrogram, not by ear.
Its level and its density of sixty stones a second follow the pointer's sound and have not been tuned for films by listening.

## Films laid to music

These results were observed on 11 November 2026 on the same Mac and Chromium.
The test track was twenty seconds of kalimba and hand percussion made locally with Stable Audio 3; it is not part of the distributions.

`music` found 36 onsets in the track and made a project of 1,200 frames.
`render --sound` at 960 by 540 pixels wrote twenty seconds of video and of 48 kHz stereo AAC, with 545 stones heard at half their level under the track, peaking at -9.4 dBFS with no need to turn the mix down.
In the rendered frames, the picture changed 2.7 times as much in the frames around an onset as in the others, and more at the strong onsets than at the weak ones.
Two renders of the film's first 300 frames had the same hash.
In the studio, the track started at the film's own time once **Hear the stones** was on, played on without starting again, and stopped when the film was paused.

With the camera's kick of 0.035 that `music` now writes, the same track gave 542 stones heard, as the view at each landing is a little narrower.
The kick itself is checked by the automated tests: the view narrows by the whole kick on the strongest onset, by a quarter of it on one half as strong, and returns between onsets.

With the directed camera that the `music` project now uses, one frame a second of the same film was inspected.
The camera held the moon for the first four seconds, widened to the moon and the water, moved left to the heron as it was laid, and showed the whole panel from the fifteenth second; 604 stones were heard.

The director's tour was inspected the same way, one frame a second at 640 by 360 pixels.
In `examples/directed.json` the camera showed the whole heron, moved to the moon, drew back to the whole nocturne before the flock left, showed the dawn whole as the flock landed, then the headland, then the sun, and the whole dawn at the end.
An import of the shipped heron photo with `--direct` showed its moon, then its heron, then the whole image.
A subject that touches the panel's edge is not centred in its shot, since the view never leaves the panel: the dawn's headland sits at the left of its frame.

The film was checked by these measurements and by its frames, not by ear or by eye in motion.
Whether the stones feel on the beat, and how the track and the stones balance, still need a listener.

## A wall bent into a dome

These results were observed on 24 December 2026 on an Apple M6 with macOS 27 and Chromium 156, ANGLE Metal.
The film was a test of 46 seconds with up to 116,735 stones in one dome, 100,064 of them in one picture; it is not part of the distributions, and no shipped example has a dome yet.

The film was rendered whole at 60 frames a second, wide, square and tall, and inspected on contact sheets and in single frames.
A frame with the stones flying out of the light, and one with them going back to it, each had the same bytes in two separate renders.
Four flat examples, `nocturne`, `inscription`, `materials` and `vine`, were compared with the engine before the dome, one frame each at 960 pixels wide.
Between 23 and 54 pixels of each frame differed, by at most 4 levels of 255.
The dome's map, its camera and its manifest are covered by the automated tests, but `npm run test:browser` draws no dome.

## Long films in pieces, and the review

These results were observed on 27 December 2026 on Linux with Chromium and SwiftShader software rendering; neither command has been run on a GPU yet.

A ten-second film of four scenes, each flowing into the next, was rendered whole and in five pieces by three workers.
Eight frames, taken on both sides of the joins, had the same pixels in a piece as in the whole film, and the mixed sound had the same hash.
The joined film had all 300 frames, evenly spaced.
Run again, it kept all five pieces and wrote the same file; after one picture's module changed it drew the two pieces that show it, and after a piece was cut short it drew that piece again.
A run stopped after its first piece went on from there.
Seven frames of `film.json`, `laid.json`, and `directed.json`, and their scores, are the same as before the change.

The sound of a film of 43 minutes and 32 seconds was mixed with its track in 32 seconds, with 2.5 GB of memory at most, and the track's onsets were found in 44 seconds.

The review was tried on two short stretches of a film of 79 scenes, as it was before two faults in its light were corrected by hand and as it was after.
Before, it named a drop in light to the frame and a burst that burnt out the picture for two seconds; after, neither was reported.
The burst's own sudden start, which is meant, was reported both times.

## Agent portability

A fresh Codex agent used a complete copied skill bundle outside the checkout to author and render an original copper leaf.
A separate Claude Code run used the same skill format to author and render a gold crescent over jade waves.
Both produced real PNGs and export receipts from the shared engine.
These trials used the development name before it changed to `mosaic`; final packaging separately checks the renamed wrapper and bundled source integrity.

## Remaining acceptance

Safari, Firefox, Windows, and Linux still need visual acceptance.
Image import is intentionally bounded and may simplify texture or small details.
Continuous video conversion is outside this release.
The `Verify` workflow runs `npm test`, `npm run check`, and `npm run build` on Node 20 and 24 for every push, and the `Pages` workflow publishes the website from `main`; neither runs the GPU browser check.
