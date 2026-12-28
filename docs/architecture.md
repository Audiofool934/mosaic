# Architecture

mosAIc uses one rendering pipeline for authored scenes, imported images, the browser studio, and command-line exports.
The agent skill directs that pipeline through files and commands.
It does not contain an independently maintained renderer.

## From picture to stone

An authored scene exports its panel configuration, named regions, and drawing function.
`engine/picture.js` turns that scene into color and region rasters.
For an imported image, `engine/image.js` performs bounded image analysis and produces the same picture representation.
Regions describe material, stone size, palette, and how courses follow the picture.

`engine/tessellate.js` uses region boundaries to construct an andamento field, lays courses through that field, and cuts stones along them.
A region whose mode is `grid` is set instead as opus tessellatum, one square stone on each cell of a grid from its `origin`, for small lettering in the stone type of `examples/type.js`, where courses would lose the letters' shapes.
The distance transform in `engine/util.js` supplies nearest-boundary distances and coordinates.
The resulting geometry represents individual stones with thickness and bevels, not colored squares painted over an image.

`engine/timeline.js` places scene layers on an explicit clock and evaluates camera, light, entry, and exit states at a requested time.
`engine/renderer.js` draws stone materials, mortar, shadows, depth of field, sampled motion blur, and tone mapping.
The frame darkens a little toward its edges, round and measured against its longer side, so a tall frame darkens toward its ends no more than a wide one toward its sides.
The studio and exports both use this renderer.

## Other media

A picture is cut into pieces that each have a place, a direction, a colour, and a life in time, and stone is one body those pieces can take.
`config.medium` names another for the whole picture, and a region's own `medium` names one for that region: `paint`, `thread`, `sequin`, `paper`, or `light`.
It may also be `{ kind, length, width }`, with the length and width counted in the region's stone size.
`engine/media.js` gives each piece its body: how far it runs along its course, stopping where the course stops, and how it bends there.
A region's `drift`, in millimetres a second, sends the pieces of a painted, stitched, or lit region along their courses, as a function of time alone.
Laid paint is drawn on and laid thread is pulled through in place, instead of falling.
In a flow between two media, a piece leaves as what it was, changes on its way, and lands as what it is.
`examples/media.json` takes one picture through stone, paint, light, and thread.

A layer with any piece that is not stone is drawn by a second build of the stone programs, with `MEDIA` defined.
A layer of stone alone is drawn by the programs it always had, so its frames do not change.
The shadow pass cuts each piece to the same outline as the picture pass.
Paper is the least finished of them.

## Off the wall

A picture module may export `planes`, a list of `{ name, depth, draw, shade }`.
Each stands `depth` millimetres off the wall, and the picture is whole behind it, so a camera that moves sees round it.
A plane is drawn on the panel where it is to be seen from the camera's first key: its pieces are made smaller by as much as its depth brings them nearer.
With `config.fit: false` planes keep the size they are drawn at instead, as the boards of a real stage do.
Each is a board, sawn round its drawing by `engine/boards.js`: `thick` and `lip` are its thickness and the bare wood left round the drawing, in millimetres, `bare: true` lays no pieces on it, and `board: false` leaves its pieces with nothing behind them.
Points of light on a plane hang on wires.
A board given a pin at `at: [x, y]` turns there by `angle`, clockwise in degrees, turns about the pin's upright by `turn`, and moves by `x` and `y` in millimetres; each takes one number or keys, and `sway: { deg, period, phase }` rocks it.
`parent` names an earlier plane whose board carries it, so a figure can be jointed.
`glow` on a plane, or on the config for the wall, sets how bright its points of light are, as one number or keys, and `cue` lists the times at which the lights of a settled plane come on, from left to right.
A plane that `stays` is not lowered between scenes, for a frame that two pictures share.
In a flow, boards come up as their picture's pieces set out, and go down as they leave.
With `boards: "form"` in the flow they are made where they stand instead, just ahead of the pieces landing on them, and the last picture's come apart as its pieces leave.
A plane with `shade: false` throws no shadow on what lies behind it, as when the wall stands for a distant sky.
`camera.orbit` takes the camera round the picture, in degrees, and `camera.focus` sets how far off the wall it is sharp, in millimetres; both take one number or keys.
`camera.free` lets it look past the panel, at the wall round it.
A camera that comes nearer than a plane passes through it.
In a flow, a piece leaves from its own plane and lands on the next picture's.
`examples/depth.json` is a toy theatre with a jointed heron.
`examples/theatre.json` is a minute of it set to music: `examples/theatre/score.js` holds the notes, `play.mjs` makes the track from them, and the puppets take their keys from the same notes, so nothing has to be found by listening.
Where a plane far out of focus passes in front of one in focus, the sharp one shows through the blur, so keep the two apart in the frame.

## A directed camera

A picture whose config sets `camera: { direct: true }` has no camera keys of its own: `engine/director.js` makes them when the film is built.
The keys are ordinary camera keys, kept in the picture's config, so every frame, seek, export, and a film cut in a worker have the same camera; `tilt`, `aperture`, and the music's `kick` apply to it as to any other.

A `laid` scene is followed as its stones land.
The director works in shots of about two and a half to five and a half seconds.
In each shot it chooses the closest frame, from about a quarter of the panel to all of it, that holds 72% of the stones landing in that shot, opens on where the first of them land, and drifts to where the last do.
It reaches the next shot in 0.7 seconds, as that shot begins, and a shot ends on the strongest onset of the film's music that falls where it may end, or after a middling while when there is no music.
After the last stone it pulls back over 1.6 seconds and rests on the whole panel.

A finished picture has nothing landing, so the director tours its subjects.
A stone stands out by how far its colour is from the panel's own, by how little of the panel shares that colour, by the glow of gold and lit glass, and by its region: a region that covers more than 15% of the panel is ground, and a region that fills the box around it counts for more than scattered marks or a long band.
The director looks at frames of several sizes, takes the place that holds the most for its width, grows the frame until it holds the whole of what stands out there, and looks again elsewhere, for up to five subjects.
This needs no named regions, so it works on an imported image too.
A tour gives each subject a shot of 2.6 to 6 seconds, as many as there is time for, the most striking last; each shot opens a little wide and pushes in, the camera travels to the next in 1.1 seconds, and the tour ends on the whole panel.

- A `settled` scene is toured from its start, opening close on a subject.
- A `laid` scene is toured after its laying, if at least six seconds remain.
- A scene that flows in is shown whole while its flock flies, so every stone of it lands, and is toured once the flock has landed.
- Every directed scene is back on the whole panel before the next scene's flock leaves, since a flock is made of the stones in view.

`examples/directed.json` is the two-scene film with both cameras directed.

## Browser controller

`engine/runtime.js` exposes `createMosaic(canvas, options)`.
Choose either a project URL or an image source and pass the target width, height, and temporal sample count.
The returned controller owns its graphics resources and must be disposed when its canvas is removed.
The compiled shader programs belong to the canvas's WebGL context instead: every artwork drawn on the same canvas reuses them, and a lost context compiles them again once it is restored.

```js
import { createMosaic } from './engine/runtime.js';

const canvas = document.querySelector('canvas');
const mosaic = await createMosaic(canvas, {
  project: new URL('./examples/nocturne.json', import.meta.url).href,
  width: 1280,
  height: 720,
  samples: 1,
  interactive: true,
});
mosaic.seek(2);

function move(event) {
  const bounds = canvas.getBoundingClientRect();
  mosaic.setPointer({
    x: (event.clientX - bounds.left) / bounds.width,
    y: (event.clientY - bounds.top) / bounds.height,
    active: true,
  });
}
function leave() { mosaic.setPointer({ active: false }); }
canvas.addEventListener('pointermove', move);
canvas.addEventListener('pointerleave', leave);

function dispose() {
  canvas.removeEventListener('pointermove', move);
  canvas.removeEventListener('pointerleave', leave);
  mosaic.dispose();
}
// Call dispose() when your application removes or replaces this artwork.
```

The controller also supports `setView`, `resize`, `play`, `pause`, `exportPNG`, and pointer recording.
`site/app.js` connects this API to import controls, pointer and keyboard input, reduced-motion preferences, and PNG saving.

Pass `worker: true` to cut a project's stones in a module worker, so the page stays responsive while they are cut.
The worker builds the film from plain data and hands back only the finished stone and bed buffers.
A scene's picture can therefore be a module path, or `{ module, export, args }`: a function in a module that returns a picture from plain arguments.
If a worker cannot start, or the browser cannot paint on an `OffscreenCanvas`, the film is built on the page instead.
An imported image is always analysed on the page.

## Sound

`controller.onContact(listener)` hears the stones the pointer sets off as it slides, like a handful of small stones poured onto a table.
A sliding pointer sets off stones near its path, about seventy for each width of the view it covers and at most sixty a second, the first as soon as it moves, and only where there are stones.
The slide is measured over the wall, so a still pointer over a page that scrolls is heard as the wall moves under it, while a jump of the view, as when it is cut again, is not.
Each contact has its kind (`touch`), the material and size in millimetres of its stone, a strength from 0 to 1 that grows with the pointer's speed, the seconds after now it is heard, and its position on the canvas.
`engine/sound.js` turns them into sound with `createStoneSound()`: each stone is heard as its own material landing on something solid, most of them softly and a few hard.
Each material's voice comes from published measurements of it: the speed of sound in it sets its pitch, its density how hard it lands, and its internal damping how long it rings.
So gold and silver ring longest and lowest, glass and the dense stones ring for a moment, and fired clay is the dullest of all.
[Sound](sound.md) gives the method, the measurements and their sources, and how to add a material.
The sounds are short and kept below the sharp range, with no hiss, and they are synthesised, with nothing recorded or downloaded.
Browsers start audio only from a click or a key, so pages keep it off until asked for and call `start()` from that click.
Contacts come only from live input; seeks, replays, and exports never produce them.

A film has a sound of its own: its stones heard as they land.
`engine/score.js` reads the landings from the film's stones: a few real stones of every moment, at most sixty a second, each with its time, material, size, place in the frame, and a strength that grows with how many stones land with it.
`controller.onLanding(listener)` hears them as the film plays forward, and `controller.score({ from, to })` returns them for a stretch of the film.
`renderScore()` in `engine/sound.js` mixes a score into two channels without a browser, and `render --sound` puts that mix into the MP4.
A stone that is set in place, that never arrives, or that lands out of view is not heard, so a film of settled stones is silent.

A film can be laid to music.
Its manifest names a track and its onsets as plain data: `"music": { "src": "./track.wav", "onsets": [[seconds, strength], ...] }`.
A scene that comes in `laid` then keeps the order in which its stones are laid, but seats them on the onsets: each onset drops a share of the stones that follows its strength raised to `contrast` (2), landing on it and dying away over `ring` seconds (0.05), and a `steady` share (0.03) is laid evenly through the build.
These stones fall for 0.16 seconds instead of 0.24, so each handful is seen to drop on its onset.
With `"kick"`, the camera leans in on each onset: its view narrows by that share on the strongest onset, less on the weaker by the same `contrast`, arriving with the stones and easing back out over a quarter of a second.
The kick is part of the scene's camera at every time, so stills, seeks, motion blur, and the film's score all see it; a film without `kick` keeps its camera exactly.
`"at"` starts the track that many seconds into the film, and a scene declines the music with `"in": { "type": "laid", "music": false }`.
The engine never reads the track: `tools/music.mjs` finds the onsets by spectral flux when `mosaic music` makes a project, and a person or an agent can write or edit them by hand.
`render --sound` mixes the track, at `gain` (0.7), with the stones, at `stones` (0.5), and turns the whole mix down if it would clip.
`controller.info.music` gives a page the track to play with the film, as the studio does.

## Walls of pictures

Scenes placed with `at: [x, y]` share one wall, in millimetres from its top left corner, instead of each being centred on its own.
With `worker: true`, each picture of such a wall is cut in its own worker, which also lists its stones for drawing, so the page only uploads them.
The wall is drawn from the moment the first picture is ready, and the others join it as they finish, one to an animation frame, so no frame waits on more than one picture's upload; `controller.ready` resolves once all of them have.
A page out of sight draws no frames, so pictures that finish while it is hidden join once it is shown.
`setView({ frame: { x, y, w } })` looks straight at part of the wall, in the wall's millimetres, instead of following the scene's camera.
A frame can also be a function of the film time, read once for every frame drawn, so a page can follow its own scroll, or move its view as its film plays; `requestFrame()` draws once on the next animation frame.
A picture whose config sets `rows: true` lists its stones by height, so each frame draws only the stones within reach of its view.
A wide picture whose config sets `columns`, a width in millimetres, lists its stones along the wall, and each frame draws only those seated within a column of its view, as far out as the shadows they can throw into it.
That suits a picture whose stones keep within a column of their seats, as a flow paired within columns keeps them; a stone that goes further, as one that scatters when it has no partner in a flow, is listed apart and drawn wherever the view is while any such stone is on its way, so a frame comes out the same to the pixel as one drawn whole.
Pictures without either keep their own drawing order and their exact pixels.
Pictures cut alike, as copies of one scene are, share one map of which stone owns each patch of mortar on the graphics card, and a picture with no figures arriving apart, or no sinopia, holds a single texel in place of that map, so a long wall of pictures takes less memory.
A picture placed with `at` can flow in from the scene before it and keeps its place; the flow takes in the whole picture, since on a wall the page frames the view rather than the picture's own camera, and the pictures of such a chain are cut in one worker.
A flow's wave runs out from its `focus`, a point in the incoming picture's millimetres, or from the nearest of a list of them, over `reach` millimetres, three quarters of the view's width unless set.
With `columns`, a width in millimetres, a flow pairs the stones within each column of the wall, counted from the incoming picture's left edge, so none flies further than its own column; a wall of screens side by side can then flow on every screen at once, each from its own middle, and draw only the screens in view.
With `rows` too, a height in millimetres counted down from the incoming picture's top, the stones are paired within each cell of that grid, and with `bands: 1` by place alone, so two pictures drawn on the same lines turn into one another where they lie, each stone hopping to a seat beside its own.
A scene set `front: true` stays in front of every stone flying past it.
A scene given `move`, a list of `[seconds, x, y]` keys in millimetres from where it is hung, slides over the wall through them: its stones, their shadows, and its mortar move together, so a figure set `front` can cross the pictures under it.
A region set `raise` seats its stones that many millimetres off the wall, so a picture can stand in relief and throw real shadows; its mortar stays on the wall.
Where its stones are seated the depth is cleared before they are drawn, it is shaded only by its own stones, and its mortar is laid last; where its stones have not landed yet, or have lifted off, whatever lies under them shows.
The mortar is drawn once for each pair of pictures, the newest two last, and a later pair covers an earlier one only where it has a stone or a seat, so a wall of more than two pictures keeps every picture's mortar.
`createMosaic(canvas, { loop: [from, to] })` plays on from `to` at `from` until paused.
`play({ to, rate })` plays toward a time, backward if it lies behind, `rate` times as fast, and stops there.
`setTime(t)` moves the film to a time and draws it at once, keeping live input, for a page that moves the clock itself.
`createMosaic(canvas, { lamp })` gives the page a lamp to hold over the wall: `setLamp({ x, y })` moves a cone of light, `lamp.height` millimetres above the wall, toward a point on the canvas, and `setLamp({ active: false })` puts it out.
The lamp glides and fades on its own, lights stones and mortar alike, and shines in live frames only, so exports never show it.
A flow can lift its stones on its own clock: with `rise: [from, to, mm]` the outgoing picture's stones lift off together before they fly, each a touch askew, with `arc` below 1 they fly closer to the wall, and with `settle: [from, to]` they land hovering and come down onto the wall together, so a flow played backward starts with a lift as well.
A view that jumps half its width or more from one frame to the next has been cut, not slid, so the pointer's trail starts again from it.
`fov` narrows the lens, so the camera stands back and looks straight at every part of a long, low panel, and `fringes: false` drops the lens's colour fringes.
`coat` sets the colour of the bare bed, which shows wherever no stone has been set yet, or a stone has come off its bed.
A project can name it too, as `"coat": "#rrggbb"` in its manifest, so a film rendered from the command line has it; the option, where given, comes first.
A browser may take back a canvas's WebGL context, as a phone short of memory does, and never restore it, and a canvas that has lost its context draws no more.
`contextLost(canvas)` says whether that has happened to the context a mosaic drew with on that canvas, so a page can draw on a fresh canvas instead.
`releaseContext(canvas)` gives the context back once a page is done with the canvas, since a browser keeps only so many.
While the context is lost, `setPointer`, `setLamp`, and `requestFrame` do nothing.
A film cut in a worker can be drawn again without cutting it again: `mosaic.cut` hands it over, `cutProject(project)` cuts one without drawing it, and `createMosaic(canvas, { cut })` draws it.

The project page is such a wall.
`home/wall.js` sets the name on the first screen, in white marble with its AI inlaid in gold, in front of four scenes from `examples/landscapes.js`: moonlit water, dunes at dusk, sweeping currents, and peaks at first light.
Each scene is drawn on a stage 1600 by 900 millimetres, scaled evenly until it covers the first screen, the way a cover image fills a frame: a narrow screen cuts its sides around the scene's focus, while a wide one cuts its foot.
A narrow screen shows the stage scaled up, so the moon and the sun shrink with how little of the stage it shows, to about half their size on a phone.
The name is set on one line on every screen, a phone's included, so the word reads whole, with its AI in gold in the middle of it.
Given a `total` width, a scene is drawn as a panorama that keeps the first screen as it is and runs on to the right with more of the same: more stars and reeds by the water, more rows of dunes, the currents carried on, and more peaks.
Where motion is welcome and the screen is tall enough, the page's screens stand side by side along one wide wall that scrolls sideways: the first screen, then each room.
The wheel scrolls it sideways as it would scroll a page down, gliding there, and a trackpad's sideways stroke, the keys, touch, links, the bar, an address naming a part of the page, and the browser's back and forward all move along it.
`wideFilm` in `home/wall.js` sets the whole wall in one film: the name, then the page's own blocks in front of each scene in turn as a panorama along all of the screens.
The name is set on the wall with the scenes, not in front of them: it holds its place, since every scene leaves a hole the shape of the name, but the stones flying past in a flow may cross it for a moment.
The page marks its blocks with `data-wall`: an emblem is a picture or film the page shows, which the wall frames in gold; a frame is the gold alone, round openings the page fills; and a sample is a square of one material, its stones following a disc in a square field, set in the wall in a thin gold rim.
Each sample is an inset of the wall, so the pointer moves only the stones of the sample it is on, in a small curl, and the wall round the samples stays still; the method's live band is an inset the same way.
The gold of every frame and rim is a region set `still`, whose stones never answer the pointer, so a frame holds still from whichever side the pointer comes.
The media, method, materials, and gallery rooms have no slab naming them: each shows its picture, samples, or works across the middle of the room, and names them only in the slabs under them.
The method's picture is the heron by the moon in four bands, each a stage of it, in one gold frame: the flat drawing, its courses, and its cut stones are images that `tools/media.mjs` renders from `examples/nocturne.js`, and the fourth band is live, an opening the wall fills with the rest of the same picture in its own stones, which lift under the pointer like the rest of the wall.
On a phone the method's picture is a vine scroll, `examples/vine.js`, the running ornament of Roman and Byzantine mosaic, in four bands down the room, each as wide as the room and named on a small tag in its top left corner.
A gold stem winds down a panel of deep blue glass, and at each swing a tendril springs from it and spirals in to a rosette of marble, clay, and gold.
Each band holds one swing and its rosette, so the bands are alike, and the stem runs on unbroken through the four stages: a flat drawing, courses, cut stones, and, live in the wall, finished stones.
The bands end where the vine's `BANDS` say, so the images, the live band, and the page agree.
On both, the live band shows the light its stage is named for: while it is in view, the wall's lamp sweeps slowly across it and rests at its far side, so its stones catch the light one at a time, and the wall draws only while the lamp moves.
The wall is laid outward from behind the name, or from the middle of the screen the page opens on, and then every few seconds one scene flows into the next on every screen at once, the stones of each screen flying within it, out from its middle, as the first screen's run out from behind the name.
A flow waits while the page is being scrolled, so the wall never moves two ways at once, and a button pauses the scenes where they are.
The bare bed is a deep slate, on the wide wall, in the column, and in the studio's frame, so a flow never flashes pale, and a stone the pointer lifts shows the same plain slate under it.
The wall's canvas is a screen wide, with a margin either side, and follows the scroll, and each scene draws only the screens near the one in view.
On a phone, with motion reduced, or on a short screen, the page scrolls down as a column of rooms instead, each a screen high, which the browser settles on one at a time; it is laid over the first scene, which runs on below the first screen to a long wave, where a second picture painted from the page's layout takes over.
Unless motion is reduced, the column's first screen then flows from scene to scene in the wide wall's chain, but only while the first screen is in view.
On a phone the column scrolls freely, one long wall with no room to stop at, and its words are few: the bar stands in two rows at the foot of the screen, the first screen says the page is better viewed on a desktop, there is no intro slab and no sound, and each room shows its work with no more than a name.
Under the first screen each room is as tall as its work, a short way below the one above it, and a room's pages run on as one.
A screen's height, which the first screen and the rooms take, is read from the window as `--screen-h` rather than left to `100svh`, which Safari on a phone gives too short just after a reload and corrects only while the page is open.
Every new height is taken until the reader first touches the page, while the browser may still be settling its bars; after that, where no pointer hovers, only a new width brings a new height, so the bars coming and going as the page scrolls move nothing.
The studio cuts its picture again whenever its frame changes size.
`home/rooms.js` makes sure a deliberate turn of the wheel always reaches the next room in the column where a browser would snap a short scroll back, and leaves scrolling itself to the browser.
The name's letters are drawn as shapes in `examples/letters.js` rather than set in a typeface, so the word is cut the same in every browser; `examples/inscription.json` sets the name in front of all four scenes, flowing into one another in turn, as a film of its own.
`home/bar.js` and `home/nav.js` set a bar of black glass over the top of the page, naming its sections in marble stone type, in a small canvas of its own at the screen's full resolution, with a link over each name.
The section in view is inlaid in gold, and the bar's own film flows the gold from name to name as the page moves.
On a narrow screen the names close up, and where that would make their stones too small to read they stand in two rows.
Its stones never lift under the pointer: the pointer holds a lamp over the bar instead, so the glass glitters and the name under it is lit, and a keyboard's focus is lit the same way.
The bar's lens is narrow, so it looks straight down at the whole bar and the lamp's reflection lands under the pointer.
The page's words are set the same way, on slabs of black glass in a thin gold rim: `home/slab.js` draws each slab marked `data-slab` as a picture of its own, its millimetres CSS pixels, with its headings, labels, and buttons in stone type over the glass, marked `data-type`, recesses of darker glass under buttons and code, marked `data-well`, and lines of gold, marked `data-rule`.
The glass round each line of stone type is laid on the type's own grid, a square stone to each cell, as round the letters of an inscription, so no stone of the plate's courses strays among the letters and even small type keeps its shape.
The bar lays the glass round each of its names the same way.
`home/slabs.js` sizes each line of stone type from its cell, so the page lays out around it, and sets it on more lines, from `data-type-narrow`, where it would not fit its slab; then it cuts and lights every slab at the screen's full resolution, the ones in view first, and keeps each as a still canvas behind the slab's words.
The camera stands four metres from every slab with a lens just wide enough for it, so it looks almost straight down and the whole slab stays within its reach.
The pointer holds the bar's lamp over the slab it is on, and so does a keyboard's focus: that slab is drawn again from the stones its still was cut into, on a canvas of its own, live over its still while the lamp is held, so it lights at once, even when the pointer goes straight from one slab to the next.
Where a pointer can hover, the slabs near the screen keep their cuts, and a slab further off lets its cut go and is cut again when it comes near.
A finger lights no slab: it would hide the lamp, and the lamp takes a graphics context of its own, which a phone can ill spare.
A slab low on the first screen, under the name, says what the page is about, "Physical art in the digital world", in two lines of stone type.
The media room shows the heron by the moon in six media, stone, paint, light, thread, sequins, and paper, a band of each side by side in one gold frame: six whole images lie one over another, each cut to its band, and pressing a band, or its name under it, opens that medium across the whole picture, with `home/media.js`.
Every medium but stone comes from a prototype that is not in this engine yet, so the images are kept as they were rendered, and the room says so.
The stage room, under the same name on the bar, holds one film with sound, Heron's waltz: it loads and plays only when its button is pressed, takes the browser's own controls while it plays, and stops when its room is left.
On a phone the media's bands lie across the picture instead of down it, and their names stand three to a row.
The gallery hangs every work at once in two rows, each in its frame with a slab under it for its plaque: each row's frames stand as high as each other and both rows reach the same width, so the hang's four outer edges are straight, and a work whose shape differs a little from its frame's is cropped to it; a film plays by itself while it is in view, unless motion is reduced, and any work opens whole, uncropped, as large as the screen allows, with its caption.
On a phone the works hang without their plaques in one column, the four films and then the two pictures side by side, and the materials' eight samples hang two to a row, each named on a small tag under it.
The studio's room holds the whole studio in a frame on the page, with `home/atelier.js`, so nobody leaves the page for it: it lays the studio's own artwork, its film, one of three flat paintings `tools/media.mjs` renders from the examples, or an image of one's own, dropped on the frame or chosen, in glass, stone, or gold, with fine, balanced, or bold stones.
The slab under the frame also changes the light, looks closer, lets the stones move under the pointer or holds them, saves what is in the frame as a PNG, and plays and scrubs the film; the gallery's link to scrub its film opens it there.
The slab keeps one layout whatever is laid, so the wall cut round it never moves: the material and the stone size are dimmed for the artwork and the film, which bring their own, and the film's transport shows only in the status line.
`site/` stays the standalone studio that ships with the skill.
The project page itself does not ship with the skill; `examples/page-wall/` is the small, general version that does, a wall cut around the blocks of any page that marks them with `data-wall`.
The studio takes its whole room, its frame as large as the screen allows; an image of one's own whose shape is far from the frame's, as a portrait, is laid whole on a surround of dark glass rather than cut to fit, while the page's own paintings always fill the frame, cropped round a focus.
The frame's gold reaches out as far as the slab under it on either side, as the gallery's frames reach as far as their plaques and the method's as far as the slab naming its bands.
On a phone the frame stands as tall as 4 by 5, so a photo taken upright fills it, or less where the screen is short, and the slab keeps only the paintings, the upload, the material, the stone size, and saving.
A chosen button, like a chosen picture, glows in a ring of gold.
The last room sets the skill for a coding agent, with the command line, across the room, its words beside its code, and the colophon under it as a band of four columns; on a phone one stands under the other, with only their names, the commands, and the licence.
The image is read on the page, cropped to the frame, and analysed and cut in a worker by `home/image.js`, so the page stays responsive, and it never leaves the browser.
`home/main.js` measures the layout, has the pictures cut in workers, keeps the canvas moving with the scroll, and cuts the wall again when a new size reflows the page, on the screen that was in view.
A part of the page whose context is lost and not restored within a moment, the wall, the bar, the studio, or a slab's easel, is laid again on a fresh canvas, with `home/context.js`, and the page gives back the context of every canvas it is done with.
The name is laid first, and the page waits there until the pictures it lays next have been cut, so none appears half laid; the wide wall's scenes flow only once every one of them has been cut.
Nothing is drawn while the stones are still: a column of rooms rests once laid, and the wide wall between flows.
Images imported through that studio are processed locally.
An application that loads remote image URLs still needs the server's normal cross-origin permission to read those images.

## A dome

A project's `dome` bends its wall into the inside of a sphere: `at` is the crown, as `[x, y]` on the wall in millimetres, and `radius` is the sphere's, in millimetres too.
Everything is still worked out on the flat wall: the cut of the stones, their poses, their flights, and every shadow.
Only then is the space in front of the wall mapped into the room, by a reflection in the wall and an inversion about the point opposite the crown (`engine/dome.js` on the page, `DOME_GLSL` in the shaders).
The map keeps every angle, so a stone keeps its shape and its bevels, and a straight flight in front of the wall becomes an arc across the room.
Its scale grows away from the crown, to twice as large on the wall at the horizon as in the room, so a picture for a dome gives its regions a `ramp` from the crown outward to keep its stones one size.
Without a `dome` the map leaves every position as it is.

In a dome the film has one camera and one set of lights, and both have places in the room: an azimuth in degrees, turning right as seen from the middle; an altitude, 90 at the crown; and how far out, as a share of the radius.
`dome.camera` keys what the camera looks at (`look`), where it stands (`eye`), and how wide it sees (`fov`), with `roll`, `aperture`, and `focus`.
The project's own `light` replaces its pictures', and its `points` move by keys; the first point that `casts` throws the shadows of the stones, drawn on the flat wall from where it stands in front of it.
A point's `glow` draws the light itself, and the project's `bloom` spreads what is brighter than its `floor`.

A picture can say itself when each stone lands: `config.lay({ x, y, region, seed, line })` returns `at`, and, for a stone that flies out of the light, `from` as `[x, y, height]` in the picture's millimetres and `launch`.
A scene that goes out with `"type": "gather"` has every stone drawn off the wall into the place `to`, when `config.leave` says or in a wave from there, and the wall is left bare with its drawing on it.
A picture's `lay` and `leave` are used where the picture is cut and are not handed over from a worker.
A film can have up to 400,000 stones in a picture.

## Reproducible frames and live input

Exported frames are evaluated from explicit time, source, seed, and render settings.
Live pointer input is kept as timestamped samples, separate from film time.
Each stone answers the pointer's last 0.6 seconds as a damped spring of its own: it rises under the pointer, trails it, and rocks back into the mortar once the pointer has passed.
A resting pointer holds the plain curl, and drawing stops once the stones are still.
On a page that follows its own scroll, each point of that trail is where the pointer was over the wall at that moment, through the view as it was then, so a wall scrolling under a still pointer ripples the stones as a moving pointer does and they settle into the same resting curl.
Exports and replays have no such view, so their frames are unchanged.
The mortar under a stone answers the same motion: as a stone moves off its bed, the shadowed footprint it left there gives way to the bare bed, the coat alone.
The bare bed is one plain colour all over the wall, with no trace of the picture, wherever a stone has come off its bed: lifted by the pointer or by a flow, or gone.
A region set `still: true` never answers the pointer, as the gold frame round a picture.
A picture's config can set `insets`, squares as `[x, y, w, h]` in its millimetres, which move on their own under the pointer.
A stone in an inset answers only the stretch of the pointer's path that belongs to its inset, in a curl whose radius is three tenths of the inset's shorter side, and any other stone only the stretch clear of every inset.
A point of the path belongs to the nearest inset within its curl's reach, so a hand moving among insets set close together moves only the nearest, and the wall round them stays still.
`seek(time)` pauses live playback and clears unrecorded pointer input.
A film can carry a touch of its own: `"touch": { "radius", "path" }` in its manifest is a path over the wall on the film's clock, as `[seconds, x, y, strength]` samples in the wall's millimetres, and the stones answer it wherever no pointer is on them, in a seek, an export, and a film playing, so something can move under the stones of a rendered film.
An explicit pointer state or recorded trace can be passed when interaction is part of a reproducible render.
Stone rendering and shadow rendering use the same movement transform.
A stone the pointer lifts casts less shadow the higher it rises, and none once it is fully up, so no shade gathers round the hand; stones that rise and fly in a flow keep their shadows.

Repeated renders can be compared exactly within a fixed browser and graphics environment.
Different drivers can differ in rasterization and floating-point rounding, so a matching source hash is not a claim of universal pixel identity.

## Tools and skill

`tools/cli.mjs` exposes `init`, `import`, `music`, `inspect`, `preview`, `review`, `still`, and `render`.
Initialization creates a project manifest and editable scene source.
Import copies an image into a new project with `examples/photo/photo.js`, a picture function that analyses it in the browser, and sets the manifest's band to the image's upright shape, read from its header.
Preview serves the project to a browser, while capture evaluates the same engine at explicit times.
MP4 encoding uses a separately installed FFmpeg executable.

`render --pieces <directory>` draws a long film in pieces of `--piece` seconds (20), `--workers` of them at a time (1), and joins them without encoding them again.
Each piece loads only the scenes it shows, so a film of many scenes never has to fit in a page at once.
A piece is kept for the next run only while everything it was drawn from is unchanged: the engine and the capture tools, the size and samples, the film's own look and onsets, the scenes it is built from and the one after them, and the hash of every project file its page asked for.
The page's own requests give that list of files, so a change to one picture's module draws again only the pieces that show it, and a change to a module they all share draws them all.
Each piece is checked against its receipt before it is kept, so a damaged one is drawn again.
The pieces are silent; their receipts hold the landings heard in them, and the sound is mixed once over the whole film, so it has no seams and is the same as in a render without pieces.
The browser's version is not part of the check, so empty the directory after changing browser or graphics driver.
The directory needs about as much space as the film, and can be deleted once the film is done.

`review` draws a frame every `--every` seconds (0.25) at 320 pixels wide with one sample, and measures its light.
It reports frames with a fifth of the picture all but white or a mean light above three quarters, stretches of black of half a second or more, and changes of a twenty-fifth or more of the full range of light from one frame to the next.
Where two of its frames differ in light it halves the frames between them towards the larger change, so a jump is told from a fade and named to the frame.
A flash that comes and goes wholly between two of its frames is missed; a smaller `--every` finds it.
It judges light alone, and what it reports may be meant.

The source skill lives in `skills/mosaic/`.
Its wrapper first checks for `assets/runtime/tools/cli.mjs` inside an installed bundle, then falls back to the checkout while developing the skill.
This lets the instructions and executable examples stay portable without absolute workstation paths.

## Distribution layout

`npm run build` generates two ignored directories:

```text
dist/
  site/
    index.html                 Project page, or a redirect to the studio when built without one
    home/                      Project page scripts, styles, media, and gallery works
    site/                      Studio HTML, CSS, and JavaScript
    engine/                    Canonical shared engine
    examples/                  Original example source, with page-wall/ and photo/
    docs/                      Public architecture and provenance
    README.md
    LICENSE
    THIRD_PARTY_NOTICES.md
    manifest.json
  mosaic/
    SKILL.md
    scripts/
    references/
    agents/
    assets/runtime/            Engine, tools, studio, examples, tests, docs; never the project page
    manifest.json
```

The runtime includes the canonical package manifest and lockfile, but no installed npm dependencies, browsers, or FFmpeg binary.
It also includes tests and public development documents so the package's development commands remain available.
Running the build from an installed runtime finds the enclosing skill source and excludes its already generated runtime to prevent recursive copying.

Each distribution manifest records its kind, package version, and every distributed file's relative destination, canonical source name, byte count, and SHA-256 digest.
Generated files use a null source name.
The manifest does not include itself, timestamps, or absolute paths.
Source bytes are read once per build so duplicated web and skill files agree exactly.
Tests compare generated files with their canonical sources, verify notice inclusion, exercise the installed wrapper, and rebuild from the copied runtime.

## Limits and verification

Keep scene layers within 400,000 stones and authored pictures within 254 named regions.
The engine rejects oversized working rasters and requires WebGL2 with the floating-point framebuffer features used by the renderer.
Image conversion approximates colors and boundaries; it does not identify semantic objects or maintain coherence across video frames.

Unit and packaging checks establish numerical behavior and distribution integrity.
They do not replace rendered inspection, pointer testing, or playback of an exported film.
The initial GPU visual check targets Chromium on macOS Apple Silicon; other platform and browser acceptance remains pending.
