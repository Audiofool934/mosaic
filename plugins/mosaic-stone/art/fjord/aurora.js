// mosAIc picture: the top-right corner of the window, the aurora over the fjord wall.
// One curtain of glass whose courses run upright: green at its lower edge, frost blue above.
// It hangs in the right margin and falls toward the massif's summit, clear of the column where
// the words sit. Its rays are in the colour: each narrow column glows to its own height and then
// darkens into the night, as the rays of a real aurora do. The curtain's upper edge rises and
// falls with the rays, a stone or two above where each one starts to glow, and the stones are cut
// to that edge as they are to the lower one. The curtain narrows to a wisp at its western end.

import { rand, rect, shape, smooth01 } from "./shapes.js";

const W = 560;
const H = 460;
const FROM = 250;
const TIP = 280; // where the curtain's western point begins, below the window's title bar

// The curtain's full extent, falling to the east: its highest reach and its depth along x, which
// comes to a point at the tip.
const top = (x) => 22 + 0.55 * (x - FROM) + 14 * Math.sin(x / 48 + 0.6) + 6 * Math.sin(x / 19 + 2);
const deep = (x) =>
  (110 + 14 * Math.sin(x / 60 + 1.1)) * (0.15 + 0.85 * smooth01(FROM, 380, x)) * smooth01(TIP, TIP + 50, x);

// Rays: each 8-unit column glows to its own height, 1 the whole depth, 0 only its lower edge.
const RAY = 8;
const reach = (() => {
  const r = rand(1117);
  const raw = [];
  for (let i = 0; i <= Math.ceil(W / RAY); i++) raw.push(r());
  // Neighbours lean together, twice over, so rays come in bundles that rise and fall.
  const blur = (a) => a.map((v, i) => 0.25 * (a[i - 1] ?? v) + 0.5 * v + 0.25 * (a[i + 1] ?? v));
  const soft = blur(blur(raw));
  return soft.map((v, i) => Math.min(1, Math.max(0, 0.5 + 1.6 * (v - 0.5) + 0.2 * Math.sin(i / 9))));
})();

// A ray's reach at x, running straight from one column's value to the next, so the edge flows.
function rayAt(x) {
  const f = Math.max(0, Math.min(reach.length - 1, x / RAY));
  const i = Math.min(reach.length - 2, Math.floor(f));
  return reach[i] + (reach[i + 1] - reach[i]) * (f - i);
}

// Where the glow begins, as a share of the depth from the lower edge, and the stones' upper edge
// a little above it.
const glowFrom = (ray) => 0.25 + 0.7 * ray;
const bottom = (x) => top(x) + deep(x);
const crest = (x) => bottom(x) - deep(x) * Math.min(1, glowFrom(rayAt(x)) + 0.12);

// One column of the curtain, from its upper edge to its lower edge.
function column(x0) {
  const x1 = x0 + RAY;
  return [[x0, crest(x0)], [x1, crest(x1)], [x1, bottom(x1)], [x0, bottom(x0)]];
}

// The column's colour from top to bottom: night above the ray's reach, then blue, frost and green.
function glow(x0) {
  const lit = 1 - glowFrom(rayAt(x0 + RAY / 2)); // where the glow begins, as a share of the depth from the top
  return [
    [0, "#2E3440"],
    [Math.max(0.02, lit - 0.1), "#353c4a"],
    [lit, "#4C566A"],
    [lit + (0.82 - lit) * 0.5, "#5E81AC"],
    [0.82, "#88C0D0"],
    [0.92, "#8FBCBB"],
    [1, "#A3BE8C"],
  ].sort((a, b) => a[0] - b[0]);
}

export const config = {
  panel: { w: W, h: H },
  res: 2,
  background: "sky",
  seed: 1117,
  camera: { keys: [[0, W / 2, H / 2, W], [4, W / 2, H / 2, W]], tilt: 0, yaw: 0, drift: 0 },
  light: {
    key: { az: 200, el: 26, color: [0.78, 0.9, 1], power: 0.9 },
    fill: { az: 20, el: 40, color: [0.62, 0.8, 0.76], power: 0.3 },
    sky: [0.05, 0.06, 0.08],
    ground: [0.02, 0.025, 0.03],
    exposure: 0.45,
    grout: "#1d2129"
  }
};

export function regions() {
  return [
    { name: "sky", size: 40, mode: "contour", mat: "glass", tray: ["#2E3440"] },
    {
      name: "aurora", size: 8, mode: "flow", angle: Math.PI / 2, mat: "glass",
      tray: ["#2E3440", "#353c4a", "#3B4252", "#434C5E", "#4C566A", "#5E81AC", "#81A1C1", "#88C0D0", "#8FBCBB", "#A3BE8C", "#b6cfa2"]
    }
  ];
}

export function draw(g, mode, D) {
  D.fill(rect(0, 0, W, H), "sky", "#2E3440");
  for (let x = TIP; x < W; x += RAY) {
    const y0 = Math.min(top(x), top(x + RAY));
    const y1 = Math.max(bottom(x), bottom(x + RAY));
    D.fill(shape(column(x)), "aurora", D.linear(0, y0, 0, y1, glow(x)));
  }
}

// None of the sky, and every stone of the curtain.
export function keep(region) {
  return region === "aurora" ? 1 : 0;
}

export const sheen = { aurora: "#fff" };
