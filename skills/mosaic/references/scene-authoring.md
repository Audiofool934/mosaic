# Scene authoring

A project manifest owns time and output framing.
All scene times and keyframe times are in seconds on the project clock.
Panel and stone dimensions are in millimetres; renderer world coordinates are metres.

```json
{
  "version": 1,
  "title": "An original mosaic",
  "seed": 42,
  "fps": [60, 1],
  "frames": 480,
  "band": [1920, 1080],
  "scenes": [
    { "id": "scene", "picture": "./scene.js", "start": 0, "end": 8, "in": { "type": "settled" } }
  ]
}
```

Each picture is an ES module exporting `config`, `regions()`, and `draw(g, mode, D)`.
The initialized example is a complete original scene and the most useful starting reference.
Imports are relative URLs, including the `.js` extension.
Do not put machine-specific absolute paths in manifests.

```javascript
import { circle, poly } from './engine/paint.js';
export const config = {
  panel: { w: 1600, h: 900 }, res: 1, background: 'sky',
  camera: { keys: [[0, 800, 450, 1600], [8, 800, 450, 1600]], tilt: 0, yaw: 0, drift: 0 },
  light: { exposure: .3, grout: '#35444b' }
};
export function regions() {
  return [
    { name: 'sky', size: 13, mode: 'contour', mat: 'glass', tray: ['#173b4b', '#35667c'] },
    { name: 'moon', size: 9, mode: 'radial', center: [1100, 230], mat: 'gold', tray: ['#b18a50', '#efcf91'] }
  ];
}
export function draw(g, mode, D) {
  D.fill(poly([[0,0], [1600,0], [1600,900], [0,900]]), 'sky', '#173b4b');
  D.fill(circle(1100,230,100), 'moon', '#efcf91');
}
```

`D.fill(path, regionName, colour)` and `D.line(path, width, regionName, colour)` paint both the region map and the reference colour.
Use these helpers for shapes so colour and geometry stay aligned.
`D.linear(x0,y0,x1,y1,stops)` provides a colour gradient without replacing region boundaries.
Path2D supports custom curves.
A region tray accepts hex colours or `{hex, mat, emit}` objects.
Materials are `glass`, `gold`, `silver`, `marble`, `basalt`, `emit`, `limestone`, and `terracotta`.
A config can set `insets`, a list of `[x, y, w, h]` squares in the picture's millimetres, such as samples on a board.
Each inset moves on its own under the pointer, in a small curl sized to it, and the stones round it stay still while the pointer is over it or near it.
The bundled `examples/materials.json` renders one sample of each, one per second.

Courses support `contour`, `radial` with a centre, and `flow` with an angle; consult the original example before introducing a new layout.
`grid` sets one square stone on each cell of a grid the region's size across, from its `origin`, for lettering too small for courses: set words with `examples/type.js`, whose capitals are five by seven cells, on that grid.
Use coarse stones in quiet backgrounds and finer stones around the focal silhouette.
Avoid tiny fragmented regions that tessellation cannot resolve.
The working raster has a 32-megapixel limit; increasing `res` is not the same as increasing final export resolution.

Camera keys are `[time, centreX, centreY, visibleWidth]`.
A visible width equal to the panel width gives a full composition when panel and output aspects match.
`tilt`, `yaw`, `roll`, `aperture`, and `drift` shape the physical view.
`camera: { direct: true }` in place of `keys` lets the engine direct the camera.
It follows a `laid` scene where the stones land, shot by shot, and tours a finished picture's subjects, close on each in turn with the most striking last; it changes shot on a strong onset of the film's music, and it always ends on the whole panel.
A scene that flows in is shown whole during the flight and toured after it lands.
Give each subject a region of its own, smaller than about a seventh of the panel, so the director can tell it from the ground.
Allow about three seconds for each subject and three more for the pull-back, and leave a laying a couple of seconds short of the scene's end.
The bundled `examples/directed.json` directs both scenes of the two-scene film; write `keys` yourself when the film needs a particular move.
Set drift to zero for a still or repeatable design inspection.
Lighting supports a directional key and fill, ambient sky/ground, point lights, and keyframed exposure.

`in.type: "settled"` displays completed stonework immediately.
`"laid"` schedules stones into the mortar using the picture's `build` configuration.
The bundled `examples/laid.json` lays the nocturne outward from the moon while the camera pulls back; `"bed": 0` shows the bare mortar and its sinopia from the first frame.
The sinopia outlines every region, or the groups of regions listed in the config's `sinopia: { groups }`; `sinopia: false` lays the stones straight onto bare plaster with no drawing first.
With `"music": { "src": "./track.wav", "onsets": [[seconds, strength], ...] }` in the project, a laid scene's stones land on the onsets instead of at a smooth pace, in the same order, between the build's `start` and `end`.
Strength runs from 0 to 1, and an onset's share of the stones follows it raised to `"contrast"` (2): raise the contrast to give the accents more of the stones, or set it to 1 for an even hand.
`"steady"` (0.03) is the share laid evenly, `"ring"` (0.05) the seconds over which an onset's stones die away, and `"at"` the seconds into the film at which the track starts.
`"kick"` leans the camera in on each onset, by that share of the view's width on the strongest one; the `music` command writes 0.035, 0 or no `kick` keeps the camera still, and above about 0.08 it reads as a jolt.
`"gain"` (0.7) and `"stones"` (0.5) set the levels of the track and of the stones in a render with `--sound`.
The `music` command writes the onsets from a track, and they can be edited or written by hand, for example to keep only the downbeats.
`"coat": "#1e2b33"` in the project sets the colour of the bare bed, which shows before a stone is laid and while a flow's stones are in flight; a film of dark pictures can set a dark coat, so its flows do not flash pale.
`"touch": { "radius": 300, "path": [[seconds, x, y], ...] }` in the project moves a touch over the wall, in the wall's millimetres as `at` gives them: the stones lift and rock where it passes, as they do under a pointer, in exports too; a sample can end with a strength from 0 to 1, and `radius` sets its reach.
`"flow"` pairs outgoing stones with an incoming picture; its `launch` and `land` intervals are on the project clock.
A flow can lift the outgoing picture's stones off the wall together first with `"rise": [from, to, millimetres]`, fly them closer to the wall with an `"arc"` below 1, as for a long flight across it, and land them hovering to settle onto the wall together with `"settle": [from, to]`, so the flow reads the same played backward.
Scenes with `"at": [x, y]` are placed side by side on one wall, in millimetres from its top left corner, and can share the same clock.
A scene can slide over the wall: `"move": [[seconds, x, y], ...]` gives its place at each time, in millimetres from where `at` hangs it, and it glides smoothly through them; set it `front` so it passes over the pictures under it.
A region's `raise`, in millimetres, sets its stones that far off the wall, as relief; a figure that arrives with a negative `drop` comes up out of the wall to that height.
A scene placed with `at` can flow in from the scene before it and keeps its place; the whole picture flows, since on a wall the page frames the view rather than the picture's own camera.
A flow's wave runs out from `"focus"`, a point in the incoming picture's millimetres or a list of points, from the nearest, over `"reach"` millimetres.
With `"columns"`, a width in millimetres, a flow pairs the stones within each column of the wall, so a wall of screens side by side flows on every screen at once, each screen from its own middle; give the pictures `columns` of the same width in their config, so each frame draws only the screens in view.
With `"rows"` as well, a height in millimetres, a flow pairs the stones within each cell of that grid, so every stone lands near where it left and a picture turns into another where it lies; `"bands": 1` pairs them by place alone, not by tone first.
`"front": true` keeps a scene's stones and mortar in front of every stone flying past it, so a name or emblem stays clear while the pictures behind it flow; give the pictures behind it a hole in its shape.
`"dome": { "at": [x, y], "radius": millimetres, "camera": { "look": [[seconds, azimuth, altitude], ...], "eye": [[seconds, azimuth, altitude, out], ...], "fov": [[seconds, degrees], ...] } }` in the project bends the wall into the inside of a dome with its crown at `at`, and stands one camera in it; draw the picture round the crown with `onDome(radius, azimuth, altitude)` from `engine/dome.js`.
In a dome, light the film with the project's own `light`: each of its `points` takes `az`, `alt`, `out`, and `power` as numbers or keys, `"casts": true` on the first to throw shadows, and `glow` in metres to be seen; `"bloom": { "power": 1, "floor": 2 }` spreads the brightest of it.
A picture's `config.lay` can time every stone itself and fly it out of a light, and `"out": { "type": "gather", "at": seconds, "dur": seconds, "to": [azimuth, altitude, out] }` draws the scene's stones back into one.
The bundled `examples/inscription.json` sets the mosAIc name in front of four scenes that flow in turn, and `examples/inscription-tall.json` is the same film on a tall screen.
A scene's `picture` can be a module path, or `{ "module": "./scenes.js", "export": "scene", "args": { ... } }`, a function in a local module that returns a picture from plain arguments, so one module can draw a family of pictures.
For a first film, inspect the timeline implementation and adapt a small two-scene test before scaling to a long sequence.
Scenes can also export `events` for ignition, dissolution, and bursts, or `arrivals` for separately tessellated figures.
These are advanced authored effects, not inferred motion from a source image.

## Other media

`config.medium` names what the whole picture is made of, and a region's own `medium` what that region is: `stone`, `paint`, `thread`, `sequin`, `paper`, or `light`.
It may also be `{ kind, length, width }`, with the length and width counted in the region's stone size.
Give a region of paint, thread, or light a `drift`, in millimetres a second, to send its pieces along their courses.
Points of light bring their own light, so set the picture's `light.exposure` low, near 0.1, with a near-black `light.grout`, and give the project a `bloom` such as `{ "power": 0.8, "floor": 0.9 }`.
Two scenes of one drawing in two media, the second coming in with a `flow`, turn one into the other piece by piece.
`examples/media.json` takes one picture through stone, paint, light, and thread, and `examples/depth.json` builds a theatre of painted boards.
Paper is the least finished of the media, so inspect it closely before showing it.
