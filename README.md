# mosAIc

![Moon over still water, an original mosaic made with the shared engine](site/preview.jpg)

Physical art in the digital world: pictures and films built from thousands of separate pieces that catch the light, made together with your agent.
It begins with mosaic, an old craft in a new hand.
Thousands of individually cut stones follow the contours of a picture, catch the light, cast shadows, and move beneath your pointer.
Glass, marble, gold, and mortar share one WebGL2 engine across the browser studio, still images, and animated films.

The project includes an interactive studio and a portable **mosAIc** agent skill.
See them at [mosaic.audiofool.ai](https://mosaic.audiofool.ai).
Start from a deliberately composed key picture or bring an image of your own.

## Try the studio

Use Node.js 20 or newer and a browser with WebGL2 enabled.
From this checkout:

```bash
npm ci
npm run dev
```

Open the local URL printed by the preview command.
The same server shows the project page at its root URL.
Move across the original artwork, change the light, look closer, or choose **Bring an image** to make your own mosaic.
Image analysis and rendering happen in your browser.
Choose glass, stone, or gold, adjust the stone size, and save a PNG.

## Make a piece

The agent and command-line workflows use the same scene files and renderer as the studio.

```bash
node tools/cli.mjs init ./my-mosaic
node tools/cli.mjs inspect ./my-mosaic/project.json
node tools/cli.mjs preview ./my-mosaic/project.json
```

Edit the generated `scene.js` to draw the composition and choose its materials.
Edit `project.json` to set the aspect ratio, timing, and scene transitions.
The included nocturne is a starting point, not a required style or subject.

Capture requires Chromium through Playwright Core:

```bash
npx playwright-core install chromium
node tools/cli.mjs still ./my-mosaic/project.json --time 2 --width 1920 --samples 4 --out ./output/art.png
```

For an MP4, install FFmpeg on your system and make it available on `PATH`:

```bash
node tools/cli.mjs render ./my-mosaic/project.json --width 1280 --samples 2 --to 120 --out ./output/art.mp4
```

A film is silent unless you add `--sound`.
With it, the film's stones are heard as they land, each in the voice of its material and from its side of the frame:

```bash
node tools/cli.mjs render examples/laid.json --width 1280 --samples 2 --sound --out ./output/laid.mp4
```

A film whose stones are already seated when it begins, such as a new project, has no landings and stays silent.
In the studio, turn on **Hear the stones** and play a film to hear the same landings.

Without `--to`, `render` draws every frame of the project.
Without a GPU, capture uses software WebGL and takes seconds per frame, so try a short range and a smaller width before a full film.

Look a film over before you render it, and draw a long one in pieces:

```bash
node tools/cli.mjs review ./my-film/project.json --out ./my-film/output/review.jpg
node tools/cli.mjs render ./my-film/project.json --sound --pieces ./my-film/output/pieces --workers 2 --out ./my-film/output/film.mp4
```

`review` draws small frames through the whole film and reports, with their times, light that burns out the picture, sudden jumps in light, and stretches of black; it lays the film out on one sheet.
With `--pieces`, a render that stops goes on from the pieces it has finished when you run the same command again, and after a change only the pieces it touches are drawn.
Each run writes a new film, so give `--out` a new name.

Lay an image of your own as a project, then capture it the same way:

```bash
node tools/cli.mjs import ./photo.jpg ./my-photo --material glass --stone-size 12
node tools/cli.mjs still ./my-photo/project.json --width 1600 --samples 4 --out ./output/photo.png
```

Lay a film to a track of your own, so that its stones land on the music:

```bash
node tools/cli.mjs music ./track.wav ./my-film
node tools/cli.mjs render ./my-film/project.json --width 1280 --samples 2 --sound --out ./my-film/output/film.mp4
```

`music` listens to the track, finds its onsets, the moments a note or a beat begins, and writes them into a new project.
Each onset drops a handful of stones that land on it, more of them the stronger it is, and the camera leans in a little with them.
The camera is directed: it follows the laying shot by shot, moves to each new shot on a strong onset, and pulls back at the end to the whole picture.
The render mixes the track with the stones.
The new project lays the nocturne; edit its `scene.js` to lay a picture of your own.
A WAV file needs nothing more, and any other format needs FFmpeg.

Preview the included two-scene film with `node tools/cli.mjs preview examples/film.json`.
`examples/media.json` takes one picture from stone to oil paint, points of light, and thread: set `medium` in a picture's config, or on one region, to make it of something other than stone.
`examples/depth.json` leaves the wall: a toy theatre of painted boards, with a jointed heron.
`examples/theatre.json` is a minute of that theatre moved by an original waltz; render it with `--sound`.
`examples/directed.json` is the same pair of pictures with a directed camera: the engine finds each picture's subjects and tours them, with no camera move written by hand.
Add `--direct` to `import` to give a photo of your own the same treatment.
The studio shows playback and scrubbing controls for a project manifest.

The frame range includes `--from` and excludes `--to`.
The project manifest controls frame rate, and output height follows its aspect ratio.
Exports include a receipt describing the source and render settings.
Use `node tools/cli.mjs --help` for the available options.

## Give your agent the skill

Build the portable skill and static website:

```bash
npm run build
```

Copy the complete `dist/mosaic/` directory into your agent's skills directory.
For example, Codex uses `~/.codex/skills/mosaic/` and Claude Code supports `~/.claude/skills/mosaic/`.
Keep the directory intact: it includes the instructions, references, command wrapper, and a self-contained runtime under `assets/runtime/`.
For capture, run `npm ci` and `npx playwright-core install chromium` inside that runtime directory.
MP4 films also need FFmpeg on your `PATH`.

```bash
mkdir -p ~/.claude/skills
rm -rf ~/.claude/skills/mosaic && cp -R dist/mosaic ~/.claude/skills/
cd ~/.claude/skills/mosaic/assets/runtime
npm ci && npx playwright-core install chromium
```

Remove the old copy before installing a new one, as above, so no file from an earlier version stays behind.

Ask your agent to use **mosAIc**, describe the image you want to make, and specify a still, interactive artwork, or film.
The skill guides scene authoring, preview, rendering, and visual inspection without requiring a specific model or paid service.
Its wrapper is `node <skill-directory>/scripts/mosaic.mjs` and supports the same commands as the checkout.

## Put it behind Claude Code

`plugins/mosaic-stone/` is a theme for the Claude Code desktop app: a fjord at night under an aurora, cut by this engine, with the app's colours in the Nord palette.
Install it at the prompt of a Claude Code terminal session:

```text
/plugin install mosaic-stone --marketplace Audiofool934/mosaic
```

In the desktop app, click + next to the prompt box, then Plugins, Add marketplace with `Audiofool934/mosaic`, then Add plugin.
Its [README](plugins/mosaic-stone/README.md) says how the scene is built and what it needs.

## Put it on a website

The `Pages` workflow tests and builds every push to `main` and publishes `dist/site/` to [mosaic.audiofool.ai](https://mosaic.audiofool.ai) with GitHub Pages.
To host it elsewhere, serve the contents of `dist/site/` from any static HTTP host.
The root is the project page and the studio lives at `site/`.
The build keeps all asset URLs relative, so the site can live under a subdirectory.
For example, after serving the build at `/mosaic/`, embed the complete studio with:

```html
<iframe
  src="/mosaic/site/"
  title="Interactive mosaic studio"
  style="width:100%;height:1000px;border:0"
  loading="lazy">
</iframe>
```

For a custom interface, import `createMosaic` from `engine/runtime.js` and attach it to your own canvas.
To cut a wall around the words of an existing page, start from `examples/page-wall/`: its page marks blocks with `data-wall`, and `wall.js` lays the stones around them.
The [architecture guide](docs/architecture.md) explains the controller and how to keep the stones, lighting, pointer response, and exports in sync.
It also covers cutting stones in a worker and walls of several pictures that a page scrolls across, as the project page does.

## What this alpha does

- Original key pictures with shaped stones, contour-following courses, physical materials, and lighting.
- Image conversion with a bounded palette and controllable stone size and material.
- Pointer-responsive websites, deterministic still capture, and scene-based film rendering.
- Pages laid as one live wall, cut around their own layout in background workers.
- The stones heard under the pointer like small stones poured onto a table, each material in its own voice, synthesised in the browser and off until asked for.
- Films heard as their stones land, in the same voices, mixed to the same samples every time.
- Films laid to music: a track's onsets decide when the stones land, and the track plays with them.
- A directed camera that follows a laying and tours a finished picture's subjects, for drawn scenes and imported images.
- A shared portable skill and reproducible distributions with source hashes and license notices.

Continuous video stylization is deferred.
The importer uses image analysis rather than semantic object recognition, so a clear composition and good source image matter.
A film's own sound is its stones landing, with a track if you give it one; the engine composes no music.
Onsets are found by how the spectrum grows, with no model of beat, bar, or key, so a track of clear attacks works best.

The initial GPU visual check uses Chromium on macOS Apple Silicon.
Windows, Linux, Safari, and Firefox have not yet completed visual acceptance.
Software rendering is available through the capture tools but can be slow, and different graphics drivers can produce small pixel differences.
This is an early public-project foundation, not a cross-platform compatibility guarantee.

## Develop

```bash
npm test
npm run check
npm run test:browser
npm run build
```

The project page is itself a live wall, cut in the visitor's browser around the page's own layout.
Its few pictures, the method plate, the short film, the share image, and the still shown without WebGL2, are rendered from `examples/` by the same engine.
The gallery's other works, in `home/works/`, were made by agents with the skill or in the sketchbook the engine came from, and [provenance](docs/provenance.md#gallery-works) records each source.
Run `npm run media` after a visual change to render them again; it needs the same Chromium and FFmpeg as capture.

Builds copy the canonical source rather than maintaining a second renderer.
The tests verify mathematical behavior, source-to-bundle equality, and repeatable GPU rendering.
The browser smoke test requires the same Chromium setup as capture.
See [verification](docs/verification.md) for the initial acceptance results and limits, and [architecture](docs/architecture.md), [sound](docs/sound.md), and [source provenance](docs/provenance.md) for implementation details.

Project-authored code is [MIT licensed](LICENSE).
Keep [third-party notices](THIRD_PARTY_NOTICES.md) with distributions, and retain the appropriate rights to any images or sound you import.
