# Rendering and portability

The toolchain uses Node.js 20+, a WebGL2 browser, and FFmpeg for movie encoding.
Browser preview, initialization, and manifest inspection need no installed npm dependency.
Capture uses Playwright Core with Chromium.

For a repository checkout, run `npm ci` and `npx playwright-core install chromium` in the repository root.
For a packaged skill, run those commands in `<skill-directory>/assets/runtime`.
FFmpeg must already be available on PATH for MP4 export.
Do not install system software or use paid rendering infrastructure outside the user's authorization.

```bash
node <skill-directory>/scripts/mosaic.mjs init ./my-mosaic
node <skill-directory>/scripts/mosaic.mjs import ./photo.jpg ./my-photo
node <skill-directory>/scripts/mosaic.mjs inspect ./my-mosaic/project.json
node <skill-directory>/scripts/mosaic.mjs preview ./my-mosaic/project.json
node <skill-directory>/scripts/mosaic.mjs still ./my-mosaic/project.json --time 2 --width 1920 --samples 4 --out ./output/art.png
node <skill-directory>/scripts/mosaic.mjs render ./my-mosaic/project.json --width 1920 --samples 4 --from 0 --to 120 --out ./output/art.mp4
```

Add `--sound` to `render` to hear the film's stones as they land, each in the voice of its material; it takes no value.
The sound follows from the film and its seed, so it is the same in every render, and the receipt records it.
A film whose stones are settled from the start has no landings and stays silent; lay the stones (`"in": { "type": "laid" }`), bring figures in, or flow between scenes to give it a sound.
The engine makes no music or speech.

`music <track> <directory>` makes a film project of a supplied track: it copies the track, finds its onsets, and writes them into the manifest's `music`.
The project lays the bundled nocturne over the track's length; replace its `scene.js` to lay another picture, and keep `laid.js`, which sets the camera and the build to the film's duration.
A WAV track needs no extra tool; MP3, Ogg, M4A, AAC, FLAC, AIFF, and Opus need FFmpeg.
Render it with `--sound` to hear the track with the stones; without `--sound` the film is silent but its stones still land on the onsets.

`import <image> <directory> --direct` gives the imported image a directed camera, which tours its subjects over the project's eight seconds; render it as a film.

`--from` is inclusive and `--to` is exclusive in project frame numbers.
The manifest's rational FPS owns the output timing.
Preview uses fewer samples for responsiveness; four temporal samples are a useful movie export default.
Output height follows the manifest aspect ratio.
Use the actual tool help if a flag or command is unclear.

Before a full render, run `review <project.json> --out <sheet.jpg>` and look at the sheet: it reports frames that are too bright, sudden jumps in light, and black stretches, each with its time.
Some of them may be meant, such as a fade to black at the end; fix the others before rendering.
For a film longer than a minute or two, add `--pieces <directory>` to `render`: it draws the film in pieces of 20 seconds and joins them, and the same command run again after a stop or a change draws only the pieces that are missing or no longer match their sources.
Give `--out` a new name for each run, since exports never overwrite, and keep the pieces directory under the project's `output/`.
`--workers 2` draws two pieces at a time; whether that is faster depends on the GPU.
Without `--pieces`, every export is a fresh render.
Keep receipts for frame range, dimensions, settings, seed, and source identity.
The engine's arbitrary-time poses make out-of-order seeking possible.
Same-browser/GPU repeated renders can be compared exactly, while different drivers can differ in rasterization and floating-point results.

On macOS, capture defaults to ANGLE Metal; other systems default to SwiftShader software rendering.
An `ANGLE` environment override selects another installed backend.
A missing WebGL2 or floating-point framebuffer error usually indicates an unsupported graphics configuration.
Do not use `--disable-gpu` as a fix for an empty canvas.
Software rendering takes seconds per frame at 1920 pixels wide, so a full film can take half an hour or more.
Without a GPU, check a film with a short `--to` range, a smaller `--width`, and two samples before the full render.
`render` draws every frame of the project unless `--to` is given.

The common SKILL.md and Node entry point work in skill-aware coding agents.
Codex can install the bundle under `~/.codex/skills/mosaic`; Claude Code can use `~/.claude/skills/mosaic` or a project's `.claude/skills` directory.
Optional `agents/openai.yaml` only supplies Codex interface metadata.
Do not require a particular model, paid connector, or vendor-specific tool to author a scene.
