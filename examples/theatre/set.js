// An original toy theatre for mosAIc, moved by its music: score.js says when, and everything
// here follows. The same boards are made of wood and paint, or of points of light.
import { circle, ellipse, poly, stroke } from "../../engine/paint.js";
import { BAR, BEAT, leaps, steps, tune } from "./score.js";

const path = (d) => new Path2D(d);
const W = 2400, H = 1350, END = 60;
const rand = (n) => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };

// ------------------------------------------------------------------ the movements, as keys

const sorted = (keys) => keys.sort((a, b) => a[0] - b[0]).filter((k, i, all) => !i || k[0] > all[i - 1][0] + 1e-4);
// Rows of waves, pushed to and fro once a bar, each a third of a bar behind the last.
const push = (size, lag) => Array.from({ length: 62 }, (_, i) => [i * (BAR / 2) - BAR + lag * BEAT, i % 2 ? size : -size]);
const heave = (size, lag) => Array.from({ length: 122 }, (_, i) => [i * (BAR / 4) - BAR + lag * BEAT, i % 2 ? size : -size]);
// A fish on its arm goes once round for every leap, and waits under the water between them.
const leap = (times) => sorted([[0, -103], ...times.flatMap((t, i) => [[t, -103 + 360 * i], [t + 0.35, -66 + 360 * i], [t + 1.5, 70 + 360 * i], [t + 1.95, 257 + 360 * i]]), [END, 257 + 360 * (times.length - 1)]]);
// The heron holds its head as high as the tune is.
const high = (midi) => Math.min(1, Math.max(0, (midi - 62) / 19));
const DROOP = { neck: 30, nape: 34, head: -30 }, ASLEEP = { neck: 26, nape: -96, head: 128 };
const follow = (part) => {
  const keys = [[0, ASLEEP[part]], [7.2, ASLEEP[part]]];
  for (const n of tune) {
    if (n.at < 4 * BAR || n.beats < 1 || n.at >= 57) continue;
    const at = DROOP[part] * (1 - high(n.midi));
    keys.push([n.at + 0.1, at]);
    if (n.beats >= 1.5) keys.push([n.at + n.beats * BEAT - 0.22, at * 0.85]);
  }
  // It bows on the last chord.
  const bow = { neck: 52, nape: 40, head: -30 }[part];
  return sorted([...keys, [57.3, 0], [58.5, bow], [59.4, bow * 0.96], [END, bow * 0.9]]);
};
const lift = (size) => sorted([[0, 0], ...steps.flatMap((t) => [[t + 0.25, 0], [t + BEAT + 0.05, size], [t + 1.7 * BEAT, size], [t + 2 * BEAT, 0]]), [END, 0]]);
// In the light it flies: a wingbeat to every bar, and one to every beat at the top of the tune.
const beats = [...[20, 21, 22].map((b) => [b * BAR, BAR]), ...Array.from({ length: 6 }, (_, i) => [46 + i * BEAT, BEAT])];
const wing = sorted([[0, 0], ...[14, 16, 18].flatMap((b) => [0, 1, 2].flatMap((k) => [[b * BAR + k * BEAT, 0], [b * BAR + (k + 0.4) * BEAT, 16]])), [38.6, 0], ...beats.flatMap(([t, d]) => [[t, 18], [t + 0.42 * d, 96]]), [50.6, 20], [51.6, 0], [END, 0]]);
const soar = sorted([[0, 0], [39.4, 0], [41, -40], [42.3, -80], [44.3, -140], [46.5, -205], [49, -225], [50.4, -150], [52.2, 0], [END, 0]]);
const trail = (size) => [[0, 0], [39.6, 0], [42, size], [49.4, size], [51.8, 0], [END, 0]];
const sum = (a, b) => (t) => at(a, t) + at(b, t);
const at = (keys, t) => { let i = 1; while (i < keys.length - 1 && keys[i][0] < t) i++; const [p, q] = [keys[i - 1], keys[i]], u = Math.min(1, Math.max(0, (t - p[0]) / (q[0] - p[0]))); return p[1] + (q[1] - p[1]) * u * u * (3 - 2 * u); };
const both = (a, b) => sorted([...a, ...b].map(([t]) => [t, sum(a, b)(t)]));
// Every note of the tune rings in the lights, and dies away.
const ring = (base, size, notes) => sorted([[0, base], ...notes.flatMap((n) => [[n.at - 0.03, base + size * 0.12], [n.at + 0.05, base + size]]), [END, base]]);

// ------------------------------------------------------------------ the picture

export function set(medium) {
  const lit = medium === "light";
  const config = {
    panel: { w: W, h: H }, res: 0.8, background: "sky", medium, sinopia: false, fit: false,
    glow: ring(0.5, 0.7, tune.filter((n) => n.beats >= 1)),
    camera: {
      keys: [[0, 1200, 675, 3350], [7, 1200, 675, 2950], [13, 1130, 690, 1500], [22, 1150, 680, 1480], [27, 1370, 730, 1950], [36, 1400, 740, 1980], [41, 1180, 640, 1900], [46, 1150, 560, 1560], [50, 1180, 620, 2000], [55, 1200, 675, 2900], [60, 1200, 675, 3300]],
      orbit: [[0, -16], [7, -11], [14, -6], [23, 5], [30, 10], [37, 2], [42, -14], [48, 14], [52, 10], [60, -13]],
      focus: 262, aperture: 0.011, drift: 0, free: true
    },
    light: {
      key: { az: 118, el: 60, color: [1, 0.92, 0.78], power: [[0, 0.05], [6.6, 0.07], [9.5, 1.5], [38.6, 1.5], [40, 0.22], [50.8, 0.22], [52.4, 1.5], [56.8, 1.4], [59.7, 0.05]] },
      fill: { az: -30, el: 35, color: [0.5, 0.68, 1], power: [[0, 0.2], [6.6, 0.22], [9.5, 0.5], [38.6, 0.5], [40, 0.12], [50.8, 0.12], [52.4, 0.5], [56.8, 0.45], [59.7, 0.16]] },
      sky: [0.05, 0.075, 0.12], ground: [0.02, 0.018, 0.015], exposure: 1.1, grout: lit ? "#010204" : "#14222f", wet: [0.18, 1]
    }
  };
  // Paint where it is wood, and light everywhere where it is light; a set of its own sizes for each.
  const size = (paint, light) => (lit ? light : paint);
  const regions = () => [
    { name: "sky", size: size(21, 34), mode: "flow", angle: 0, drift: 20, tray: ["#16294a", "#1f3a63", "#2c527e", "#3f6d95"] },
    { name: "star", size: 9, medium: "light", tray: ["#dfe9ff", "#fff1d0"] },
    { name: "peak", size: size(18, 24), mode: "contour", tray: ["#22405e", "#2f5472", "#406a86"] },
    { name: "glow", size: size(17, 18), mode: "radial", center: [1420, 420], drift: 26, tray: ["#4d7c9c", "#7ba3b0", "#a9c0b6"], emit: 0.12 },
    { name: "moon", size: size(14, 13), mode: "radial", center: [1420, 420], tray: ["#e9d9a4", "#f4e9c4", "#fff6dc"], emit: 0.55 },
    { name: "water", size: size(17, 22), mode: "flow", angle: 0, drift: 28, tray: ["#12304a", "#1c4463", "#2d6080", "#4a86a0"] },
    { name: "wave", size: size(13, 13), mode: "contour", drift: 30, tray: ["#17415c", "#22607c", "#3a86a0"] },
    { name: "foam", size: size(9, 9), mode: "contour", tray: ["#a9ccd0", "#d3e6e2", "#f0f5ea"] },
    { name: "glint", size: 12, mode: "flow", angle: 0, drift: 40, tray: ["#d9c78d", "#f0e0ae"] },
    { name: "hill", size: size(15, 17), mode: "contour", tray: ["#12283a", "#1a3a48", "#24505a"] },
    { name: "bird", size: 9, mode: "contour", tray: ["#c9d3d0", "#e4e6da", "#f6f2e2"] },
    { name: "wing", size: 8, mode: "contour", tray: ["#8fa3ac", "#afc0c2", "#cbd6d2"] },
    { name: "bronze", size: 6, mode: "contour", tray: ["#a06b34", "#c98f48", "#e2b066"] },
    { name: "ink", size: 4.5, mode: "contour", tray: ["#0d1620", "#182632"], raise: 1.2 },
    { name: "fish", size: 8, mode: "contour", tray: ["#c4532f", "#e07b3c", "#f2a65a"] },
    { name: "rock", size: 14, mode: "contour", tray: ["#1d2a33", "#2c3d45", "#41555a"] },
    { name: "bark", size: 15, mode: "contour", tray: ["#1b1a24", "#2b2630", "#43343a"] },
    { name: "leaf", size: 13, mode: "contour", tray: ["#143434", "#1f4b42", "#34684e", "#5a8656"] },
    { name: "reed", size: 11, mode: "contour", tray: ["#23402f", "#46643a", "#86904c"] },
    { name: "frame", size: 30, tray: ["#8a6238"] },
    { name: "fly", size: 12, medium: "light", tray: ["#ffd56a", "#ffe79a"] }
  ];

  const draw = (g, mode, D) => {
    D.fill(poly([[0, 0], [W, 0], [W, H], [0, H]]), "sky", D.linear(0, 0, 0, 760, [[0, "#16294a"], [0.6, "#2c527e"], [1, "#5686a5"]]));
    for (let i = 0; i < 76; i++) D.fill(circle(40 + rand(i) * (W - 80), 30 + rand(i + 300) * 520, 5 + 4 * rand(i + 77)), "star", "#dfe9ff");
    D.fill(path("M0 640 L260 470 L430 580 L720 400 L980 610 L1190 540 L1500 690 L1790 520 L2060 640 L2260 560 L2400 610 V1350 H0Z"), "peak", D.linear(0, 400, 0, 760, [[0, "#406a86"], [1, "#22405e"]]));
  };

  const HIP = [1045, 890], KNEE = [1030, 1000], HIP2 = [1100, 885], KNEE2 = [1134, 998], NECK = [1158, 770], BEND = [1112, 622], NAPE = [1118, 492], WING = [1080, 806];
  const limb = (from, to, w0, w1, name, tone) => (g, mode, D) => {
    D.fill(stroke([from, [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2], to], w0, w1), name, tone);
    D.fill(circle(...from, w0 / 2), name, tone);
    D.fill(circle(...to, w1 / 2), name, tone);
  };
  const tree = (D, x, w, lean) => D.fill(path(`M${x - w} 1400 C${x - w * 0.7} 900 ${x - w * 0.6 + lean} 500 ${x - w * 0.5 + lean} -40 H${x + w * 0.5 + lean} C${x + w * 0.5 + lean} 480 ${x + w * 0.7} 900 ${x + w} 1400Z`), "bark", "#2b2630");
  const leaves = (D, cx, cy, rx, ry, n, seed) => {
    for (let i = 0; i < n; i++) {
      const a = rand(seed + i) * 6.283, r = Math.sqrt(rand(seed + i + 500));
      D.fill(ellipse(cx + Math.cos(a) * rx * r, cy + Math.sin(a) * ry * r, 46 + 26 * rand(seed + i + 90), 17, (rand(seed + i + 40) - 0.5) * 1.8), "leaf", ["#143434", "#1f4b42", "#34684e", "#5a8656"][Math.floor(rand(seed + i + 7) * 4)]);
    }
  };
  // A row of waves with curling crests, wide enough to be pushed without showing its ends.
  const waves = (y, step, tall, tone) => (g, mode, D) => {
    let d = `M-20 1400 V${y}`;
    for (let x = -20; x < W + 20; x += step) d += ` C${x + step * 0.35} ${y} ${x + step * 0.5} ${y - tall} ${x + step * 0.78} ${y - tall} C${x + step * 0.66} ${y - tall * 0.55} ${x + step * 0.8} ${y} ${x + step} ${y}`;
    D.fill(path(`${d} V1400Z`), "wave", D.linear(0, y - tall, 0, y + 260, [[0, tone], [1, "#17415c"]]));
    for (let x = -20; x < W + 20; x += step) D.fill(stroke([[x + step * 0.28, y - tall * 0.3], [x + step * 0.5, y - tall * 0.84], [x + step * 0.74, y - tall * 0.94]], 5, 13), "foam", "#d3e6e2");
  };
  const fish = (cx, cy, s, foot) => (g, mode, D) => {
    // The brass arm it swings on.
    D.fill(stroke([[cx, foot], [cx, (cy + foot) / 2], [cx, cy + 20 * s]], 9, 7), "bronze", "#a06b34");
    const p = (x, y) => `${cx + x * s} ${cy + y * s}`;
    D.fill(path(`M${p(112, 6)} C${p(70, -52)} ${p(-20, -56)} ${p(-72, -8)} L${p(-128, -52)} C${p(-112, -16)} ${p(-112, 18)} ${p(-130, 50)} L${p(-72, 12)} C${p(-20, 50)} ${p(66, 48)} ${p(112, 6)}Z`), "fish", D.linear(0, cy - 50 * s, 0, cy + 50 * s, [[0, "#c4532f"], [1, "#f2a65a"]]));
    D.fill(circle(cx + 70 * s, cy - 10 * s, 9 * s), "ink", "#0d1620");
  };
  // The first sixteen beats of the tune hang as lights, each as high as its note.
  const opening = tune.filter((n) => n.bar < 4), spots = opening.map((n, i) => [360 + (i * 1680) / (opening.length - 1), 930 - (n.midi - 67) * 34]);

  const planes = [
    { name: "moon", depth: 45, thick: 8, at: [1420, 200], y: sorted([[0, 620], [8, 620], [17.5, 0], [END, 0]]), draw(g, mode, D) {
      D.fill(circle(1420, 420, 215), "glow", "#7ba3b0");
      D.fill(circle(1420, 420, 128), "moon", "#f4e9c4");
    } },
    { name: "sea", depth: 90, draw(g, mode, D) {
      D.fill(poly([[-20, 745], [W + 20, 745], [W + 20, 1400], [-20, 1400]]), "water", D.linear(0, 745, 0, H, [[0, "#4a86a0"], [0.3, "#2d6080"], [1, "#12304a"]]));
      for (let i = 0; i < 9; i++) D.fill(ellipse(1420 + (rand(i + 9) - 0.5) * (70 + i * 13), 772 + i * 27, 50 + 60 * rand(i + 40), 8), "glint", "#f0e0ae");
    } },
    { name: "hills", depth: 125, draw(g, mode, D) {
      D.fill(path("M-20 800 C180 650 420 640 640 742 C720 780 800 800 880 812 L880 850 H-20Z"), "hill", "#1a3a48");
      D.fill(path("M2420 780 C2220 640 1990 670 1830 752 C1750 790 1690 806 1620 816 L1620 850 H2420Z"), "hill", "#24505a");
    } },
    { name: "waves far", depth: 160, thick: 7, x: push(26, 0), y: heave(5, 0), draw: waves(975, 240, 62, "#3a86a0") },
    { name: "fish far", depth: 178, thick: 5, pin: 6, at: [1960, 1120], angle: leap(leaps.far), draw: fish(1960, 770, 0.72, 1120) },
    { name: "waves middle", depth: 198, thick: 7, x: push(-32, 1), y: heave(6, 1), draw: waves(1065, 285, 74, "#2f7590") },
    { name: "lights", depth: 218, cue: opening.map((n) => n.at), glow: ring(0.75, 0.9, tune.filter((n) => n.bar >= 4)), draw(g, mode, D) { for (const [x, y] of spots) D.fill(circle(x, y, 8), "fly", "#ffd56a"); } },
    { name: "rock", depth: 238, thick: 14, draw(g, mode, D) {
      D.fill(path("M690 1400 C740 1150 930 1090 1100 1096 C1290 1090 1420 1180 1500 1400Z"), "rock", D.linear(0, 1090, 0, 1350, [[0, "#41555a"], [1, "#1d2a33"]]));
    } },
    { name: "leg", depth: 253, thick: 5, at: lit ? HIP : [1022, 1100], ...(lit && { angle: trail(62), y: soar }), draw(g, mode, D) { limb(HIP, KNEE, 26, 20, "bronze", "#c98f48")(g, mode, D); limb(KNEE, [1022, 1100], 20, 16, "bronze", "#c98f48")(g, mode, D); } },
    { name: "thigh", depth: 246, thick: 5, at: HIP2, angle: both(lift(-38), trail(48)), y: soar, draw: limb(HIP2, KNEE2, 26, 20, "bronze", "#a06b34") },
    { name: "shin", depth: 253, thick: 5, at: KNEE2, parent: "thigh", angle: both(lift(72), trail(16)), draw: limb(KNEE2, [1092, 1100], 20, 16, "bronze", "#a06b34") },
    { name: "body", depth: 262, thick: 6, at: HIP, sway: { deg: 1.4, period: BAR, phase: 0.1 }, angle: trail(-6), y: soar, draw(g, mode, D) {
      D.fill(path("M850 930 C870 850 960 800 1025 775 C1075 752 1100 722 1150 712 C1200 706 1216 760 1206 800 C1192 850 1160 880 1105 905 C1030 948 930 968 850 930Z"), "bird", D.linear(850, 700, 1200, 950, [[0, "#f6f2e2"], [0.6, "#e4e6da"], [1, "#c9d3d0"]]));
    } },
    { name: "neck", depth: 270, thick: 5, at: NECK, parent: "body", angle: follow("neck"), draw: limb(NECK, BEND, 92, 72, "bird", "#e4e6da") },
    { name: "nape", depth: 278, thick: 5, at: BEND, parent: "neck", angle: follow("nape"), draw: limb(BEND, NAPE, 72, 62, "bird", "#f6f2e2") },
    { name: "head", depth: 286, thick: 5, at: NAPE, parent: "nape", angle: follow("head"), draw(g, mode, D) {
      D.fill(path("M1090 502 C1086 446 1136 418 1178 424 C1220 430 1240 462 1224 496 C1206 526 1150 536 1118 528 C1098 522 1092 514 1090 502Z"), "bird", "#f6f2e2");
      D.fill(path("M1212 462 L1352 490 L1214 500Z"), "bronze", "#e2b066");
      D.fill(path("M1160 428 Q1080 404 1030 446 Q1096 436 1160 458Z"), "ink", "#0d1620");
      D.fill(circle(1190, 462, 11), "ink", "#0d1620");
    } },
    { name: "wing", depth: 294, thick: 5, at: WING, parent: "body", angle: wing, draw(g, mode, D) {
      D.fill(path("M846 922 C896 836 990 780 1078 766 C1120 762 1142 784 1130 816 C1096 868 1040 900 972 926 L850 962Z"), "wing", "#afc0c2");
    } },
    { name: "fish near", depth: 312, thick: 5, pin: 7, at: [1700, 1210], angle: leap(leaps.near), draw: fish(1700, 800, 0.95, 1210) },
    { name: "waves near", depth: 336, thick: 8, x: push(38, 2), y: heave(8, 2), draw: waves(1195, 330, 88, "#22607c") },
    { name: "trees", depth: 440, thick: 12, draw(g, mode, D) {
      tree(D, 330, 74, 40); tree(D, 2110, 84, -50);
      leaves(D, 380, 90, 420, 170, 70, 1000); leaves(D, 2010, 80, 430, 190, 80, 2000);
    } },
    { name: "near", depth: 580, draw(g, mode, D) {
      for (const [x0, i0] of [[0, 0], [1970, 40]]) {
        D.fill(path(x0 ? "M2420 1400 V1280 C2240 1240 2000 1270 1820 1332 L1760 1400Z" : "M-20 1400 V1290 C200 1240 420 1262 640 1330 L700 1400Z"), "reed", "#23402f");
        for (let i = i0; i < i0 + 17; i++) {
          const x = x0 + rand(i) * 430, h = 260 + 340 * rand(i + 5), lean = (rand(i + 9) - 0.5) * 220;
          D.fill(stroke([[x, 1390], [x + lean * 0.35, 1370 - h * 0.6], [x + lean, 1370 - h]], 21, 7), "reed", ["#23402f", "#46643a", "#86904c"][i % 3]);
        }
      }
    } },
    { name: "arch", depth: 700, thick: 22, bare: true, stays: true, shade: false, draw(g, mode, D) { D.fill(path("M0 0 H2400 V110 C1900 40 500 40 0 110Z"), "frame", "#8a6238"); } },
    { name: "frame", depth: 700, thick: 22, bare: true, stays: true, draw(g, mode, D) {
      D.fill(poly([[0, 90], [90, 90], [90, H], [0, H]]), "frame", "#8a6238");
      D.fill(poly([[W - 90, 90], [W, 90], [W, H], [W - 90, H]]), "frame", "#8a6238");
      D.fill(poly([[0, H - 80], [W, H - 80], [W, H], [0, H]]), "frame", "#8a6238");
    } }
  ].map((p) => (lit && !p.bare ? { ...p, board: false } : p));
  return { config, regions, draw, planes };
}
