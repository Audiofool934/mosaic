// The page's other pictures, each a function of plain arguments, so workers can cut them: the
// heron by the moon seen from close by, one drawing taken through all six media, and the
// inlet's theatre. The first screen's is in first.js.
import * as nocturne from "../examples/nocturne.js";
import * as shore from "../examples/depth/shore.js";
import { MEDIA } from "./names.js";

const MODULE = import.meta.url;

// How a picture is lit in each medium: points of light bring their own, on a black ground.
const lightIn = (medium) => (medium === "light" ? { exposure: 0.1, grout: "#010203" } : { exposure: 1.25 });
// How fast the pieces of each region travel along their courses, in millimetres a second.
const DRIFT = { sky: 14, water: 18, current: 30, foam: 34, halo: 8, reflection: 12 };

// ------------------------------------------------------------------ seen from close by

// Where the camera stops in each medium, in the drawing's millimetres: the middle of its view,
// how wide the view is, and how far round to the side it stands, in degrees; then, where a
// tall screen wants another, the middle across for it.
const STOPS = {
  stone: [650, 330, 330, 24], paint: [500, 540, 420, -26, 600], thread: [1090, 250, 380, 28],
  sequin: [640, 420, 320, -24], paper: [1110, 240, 420, 22], light: [560, 420, 640, -14, 640]
};
// Seconds of film for each medium, and how much of them the camera stays at its stop.
const PART = 4, STAY = 1;

export function closeFilm({ aspect, band }) {
  const n = MEDIA.length, end = n * PART;
  const fit = (x, y, w, turn) => {
    const width = Math.min(w, 860 * aspect, 1560), height = width / aspect;
    return { x: Math.min(1590 - width / 2, Math.max(10 + width / 2, x)), y: Math.min(890 - height / 2, Math.max(10 + height / 2, y)), width, turn };
  };
  const keys = [], orbit = [];
  const at = (t, c) => { keys.push([t, c.x, c.y, c.width]); orbit.push([t, c.turn]); };
  MEDIA.forEach((medium, i) => {
    const [x, y, w, turn, tall = x] = STOPS[medium], t = i * PART;
    // Portrait screens see a taller stretch, so the view is as wide as half the landscape one.
    const stop = fit(aspect < 1 ? tall : x, y, aspect < 1 ? w * 0.72 : w, turn);
    if (!i) at(0, stop); else at(t + PART / 2 - STAY / 2, stop);
    at(t + PART / 2 + STAY / 2, stop);
    if (i < n - 1) at(t + PART, fit(800, 450, 1500, 0));
  });
  keys.push([end, ...keys.at(-1).slice(1)]);
  orbit.push([end, orbit.at(-1)[1]]);
  const camera = { keys, orbit, tilt: 0, yaw: 0, aperture: 1e-5, drift: 0 };
  return {
    stops: MEDIA.map((_, i) => (i + 0.5) * PART),
    project: {
      version: 1, title: "One picture, six media", seed: 42, fps: [60, 1], frames: end * 60, band, coat: "#0a141d", look: [[0, 1], [end, 1]], bloom: { power: 0.8, floor: 0.9 },
      scenes: MEDIA.map((medium, i) => {
        const t = i * PART;
        return {
          id: medium, picture: { module: MODULE, export: "heronPicture", args: { medium, camera } },
          start: i ? t - 0.8 : 0, end: i < n - 1 ? t + PART + 0.8 : end,
          in: i ? { type: "flow", launch: [t - 0.8, t + 0.1], land: [t - 0.1, t + 0.8], focus: [640, 400], columns: 220, rows: 220 } : { type: "settled" }
        };
      })
    }
  };
}

export function heronPicture({ medium, camera }) {
  const { sinopia, ...config } = nocturne.config;
  return {
    config: { ...config, medium, camera, light: { ...config.light, ...lightIn(medium) } },
    regions: () => nocturne.regions().map((r) => ({ ...r, drift: DRIFT[r.name] })),
    draw: nocturne.draw
  };
}

// ------------------------------------------------------------------ the theatre

// The inlet's theatre seen straight on, for the page to turn: the camera itself holds still.
export function theatrePicture({ aspect }) {
  const w = Math.min(2900, 1750 * aspect);
  return {
    config: { ...shore.config, camera: { ...shore.config.camera, keys: [[0, 1200, 690, w], [15, 1200, 690, w]], orbit: 0, focus: 262, aperture: 0.008 } },
    regions: shore.regions, draw: shore.draw, planes: shore.planes
  };
}
export function theatreFilm({ aspect, band }) {
  return {
    // The stretch of film the heron moves in.
    span: [3.5, 12.5],
    project: {
      version: 1, title: "The inlet theatre", seed: 42, fps: [60, 1], frames: 900, band, coat: "#4a4038", look: [[0, 1], [15, 1]], bloom: { power: 0.8, floor: 0.9 },
      scenes: [{ id: "shore", picture: { module: MODULE, export: "theatrePicture", args: { aspect } }, start: 0, end: 15, in: { type: "settled" } }]
    }
  };
}
