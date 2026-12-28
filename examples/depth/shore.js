// An original drawing for mosAIc, as a toy theatre: painted boards one behind
// another in a wooden frame, lights on wires, and a jointed heron that bends to the water.
import { circle, ellipse, poly, stroke } from "../../engine/paint.js";

const path = (d) => new Path2D(d);
const W = 2400, H = 1350;

export const config = {
  panel: { w: W, h: H }, res: 0.8, background: "sky", medium: "paint", sinopia: false, fit: false,
  camera: {
    keys: [[0, 1200, 675, 3250], [2, 1200, 675, 3080], [5.5, 1130, 690, 1440], [9, 1130, 700, 1400], [13.5, 1200, 675, 3350], [15, 1200, 675, 3420]],
    orbit: [[0, -22], [2, -20], [5.5, -9], [9, 7], [13.5, 30], [15, 32]], focus: [[0, 420], [5, 262], [9.5, 262], [13, 420]], aperture: 0.016, drift: 0, free: true
  },
  light: {
    key: { az: 118, el: 58, color: [1, 0.93, 0.8], power: 1.5 },
    fill: { az: -30, el: 35, color: [0.55, 0.72, 1], power: 0.42 },
    sky: [0.12, 0.17, 0.26], ground: [0.04, 0.035, 0.03], exposure: 1.1, grout: "#14222f", wet: [0.18, 1]
  }
};

export const regions = () => [
  { name: "sky", size: 21, mode: "flow", angle: 0, drift: 22, tray: ["#16294a", "#1f3a63", "#2c527e", "#3f6d95"] },
  { name: "glow", size: 17, mode: "radial", center: [1420, 420], drift: 26, tray: ["#4d7c9c", "#7ba3b0", "#a9c0b6"], emit: 0.12 },
  { name: "moon", size: 14, mode: "radial", center: [1420, 420], tray: ["#e9d9a4", "#f4e9c4", "#fff6dc"], emit: 0.55 },
  { name: "star", size: 9, medium: "light", tray: ["#dfe9ff", "#fff1d0"] },
  { name: "peak", size: 18, mode: "contour", tray: ["#22405e", "#2f5472", "#406a86"] },
  { name: "water", size: 18, mode: "flow", angle: 0, drift: 30, tray: ["#12304a", "#1c4463", "#2d6080", "#4a86a0"] },
  { name: "glint", size: 12, mode: "flow", angle: 0, drift: 40, tray: ["#d9c78d", "#f0e0ae"] },
  { name: "hill", size: 15, mode: "contour", tray: ["#12283a", "#1a3a48", "#24505a"] },
  { name: "bird", size: 9, mode: "contour", tray: ["#c9d3d0", "#e4e6da", "#f6f2e2"] },
  { name: "wing", size: 8, mode: "contour", tray: ["#8fa3ac", "#afc0c2", "#cbd6d2"] },
  { name: "bronze", size: 6, mode: "contour", tray: ["#a06b34", "#c98f48", "#e2b066"] },
  { name: "ink", size: 4.5, mode: "contour", tray: ["#0d1620", "#182632"], raise: 1.2 },
  { name: "rock", size: 14, mode: "contour", tray: ["#1d2a33", "#2c3d45", "#41555a"] },
  { name: "bark", size: 15, mode: "contour", tray: ["#1b1a24", "#2b2630", "#43343a"] },
  { name: "leaf", size: 13, mode: "contour", tray: ["#143434", "#1f4b42", "#34684e", "#5a8656"] },
  { name: "reed", size: 11, mode: "contour", tray: ["#23402f", "#46643a", "#86904c"] },
  { name: "frame", size: 30, tray: ["#8a6238"] },
  { name: "fly", size: 11, medium: "light", tray: ["#ffd56a", "#ffe79a"] }
];

const rand = (n) => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };

export function draw(g, mode, D) {
  D.fill(poly([[0, 0], [W, 0], [W, H], [0, H]]), "sky", D.linear(0, 0, 0, 760, [[0, "#16294a"], [0.6, "#2c527e"], [1, "#5686a5"]]));
  D.fill(circle(1420, 420, 235), "glow", "#7ba3b0");
  D.fill(circle(1420, 420, 132), "moon", "#f4e9c4");
  for (let i = 0; i < 70; i++) {
    const x = rand(i) * W, y = rand(i + 300) * 520;
    if (Math.hypot(x - 1420, y - 420) > 270) D.fill(circle(x, y, 5 + 4 * rand(i + 77)), "star", "#dfe9ff");
  }
  D.fill(path("M0 640 L260 470 L430 580 L720 400 L980 610 L1190 540 L1500 690 L1790 520 L2060 640 L2260 560 L2400 610 V800 H0Z"), "peak", D.linear(0, 400, 0, 760, [[0, "#406a86"], [1, "#22405e"]]));
  D.fill(poly([[0, 745], [W, 745], [W, H], [0, H]]), "water", D.linear(0, 745, 0, H, [[0, "#4a86a0"], [0.3, "#2d6080"], [1, "#12304a"]]));
  for (let i = 0; i < 16; i++) D.fill(ellipse(1420 + (rand(i + 9) - 0.5) * (70 + i * 13), 772 + i * 30, 50 + 60 * rand(i + 40), 8), "glint", "#f0e0ae");
}

const tree = (D, x, w, lean) => D.fill(path(`M${x - w} 1400 C${x - w * 0.7} 900 ${x - w * 0.6 + lean} 500 ${x - w * 0.5 + lean} -40 H${x + w * 0.5 + lean} C${x + w * 0.5 + lean} 480 ${x + w * 0.7} 900 ${x + w} 1400Z`), "bark", "#2b2630");
const leaves = (D, cx, cy, rx, ry, n, seed) => {
  for (let i = 0; i < n; i++) {
    const a = rand(seed + i) * 6.283, r = Math.sqrt(rand(seed + i + 500));
    D.fill(ellipse(cx + Math.cos(a) * rx * r, cy + Math.sin(a) * ry * r, 46 + 26 * rand(seed + i + 90), 17, (rand(seed + i + 40) - 0.5) * 1.8), "leaf", ["#143434", "#1f4b42", "#34684e", "#5a8656"][Math.floor(rand(seed + i + 7) * 4)]);
  }
};
const flies = (D, n, seed) => { for (let i = 0; i < n; i++) D.fill(circle(280 + rand(seed + i) * 1840, 480 + rand(seed + i + 60) * 620, 7), "fly", "#ffd56a"); };

// The heron's joints. Angles are in degrees, clockwise, at times in seconds.
const HIP = [1045, 890], KNEE = [1030, 1000], HIP2 = [1100, 885], KNEE2 = [1134, 998], NECK = [1158, 770], BEND = [1112, 622], NAPE = [1118, 492], WING = [1080, 806];
const still = (t0, t1, keys) => [[0, 0], [t0, 0], ...keys, [t1, 0], [15, 0]];
const limb = (from, to, w0, w1, name, tone) => (g, mode, D) => {
  D.fill(stroke([from, [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2], to], w0, w1), name, tone);
  D.fill(circle(...from, w0 / 2), name, tone);
  D.fill(circle(...to, w1 / 2), name, tone);
};

export const planes = [
  { name: "hills", depth: 110, draw(g, mode, D) {
    D.fill(path("M-20 800 C180 650 420 640 640 742 C720 780 800 800 880 812 L880 850 H-20Z"), "hill", "#1a3a48");
    D.fill(path("M2420 780 C2220 640 1990 670 1830 752 C1750 790 1690 806 1620 816 L1620 850 H2420Z"), "hill", "#24505a");
  } },
  { name: "lights", depth: 175, board: true, draw(g, mode, D) { flies(D, 12, 11); } },
  { name: "rock", depth: 238, thick: 14, draw(g, mode, D) {
    D.fill(path("M690 1400 C740 1150 930 1090 1100 1096 C1290 1090 1420 1180 1500 1400Z"), "rock", D.linear(0, 1090, 0, 1350, [[0, "#41555a"], [1, "#1d2a33"]]));
  } },
  { name: "thigh", depth: 246, thick: 5, at: HIP2, angle: still(9, 12, [[9.8, -38], [10.8, -38]]), draw: limb(HIP2, KNEE2, 26, 20, "bronze", "#a06b34") },
  { name: "shin", depth: 253, thick: 5, at: KNEE2, parent: "thigh", angle: still(9, 12, [[9.8, 74], [10.8, 70]]), draw: limb(KNEE2, [1092, 1100], 20, 16, "bronze", "#a06b34") },
  { name: "leg", depth: 253, thick: 5, at: [1022, 1100], draw(g, mode, D) { limb(HIP, KNEE, 26, 20, "bronze", "#c98f48")(g, mode, D); limb(KNEE, [1022, 1100], 20, 16, "bronze", "#c98f48")(g, mode, D); } },
  { name: "body", depth: 262, thick: 6, at: HIP, sway: { deg: 0.9, period: 5 }, angle: still(4.8, 8.8, [[6.2, 7], [7.6, 7]]), draw(g, mode, D) {
    D.fill(path("M850 930 C870 850 960 800 1025 775 C1075 752 1100 722 1150 712 C1200 706 1216 760 1206 800 C1192 850 1160 880 1105 905 C1030 948 930 968 850 930Z"), "bird", D.linear(850, 700, 1200, 950, [[0, "#f6f2e2"], [0.6, "#e4e6da"], [1, "#c9d3d0"]]));
  } },
  { name: "wing", depth: 271, thick: 5, at: WING, parent: "body", angle: [[0, 0], [8.6, 0], [8.9, 13], [9.15, 1], [9.4, 11], [9.7, 0], [15, 0]], draw(g, mode, D) {
    D.fill(path("M846 922 C896 836 990 780 1078 766 C1120 762 1142 784 1130 816 C1096 868 1040 900 972 926 L850 962Z"), "wing", "#afc0c2");
  } },
  { name: "neck", depth: 271, thick: 5, at: NECK, parent: "body", sway: { deg: 1.5, period: 3.7 }, angle: still(4.6, 8.9, [[6.2, 46], [7.6, 46]]), draw: limb(NECK, BEND, 92, 72, "bird", "#e4e6da") },
  { name: "nape", depth: 279, thick: 5, at: BEND, parent: "neck", sway: { deg: 1.5, period: 4.3, phase: 0.3 }, angle: still(4.6, 8.9, [[6.3, 42], [7.6, 42]]), draw: limb(BEND, NAPE, 72, 62, "bird", "#f6f2e2") },
  { name: "head", depth: 287, thick: 5, at: NAPE, parent: "nape", sway: { deg: 2, period: 5.1, phase: 0.6 }, angle: still(4.7, 9, [[6.4, -34], [6.9, -26], [7.2, -36], [7.6, -34]]), draw(g, mode, D) {
    D.fill(path("M1090 502 C1086 446 1136 418 1178 424 C1220 430 1240 462 1224 496 C1206 526 1150 536 1118 528 C1098 522 1092 514 1090 502Z"), "bird", "#f6f2e2");
    D.fill(path("M1212 462 L1352 490 L1214 500Z"), "bronze", "#e2b066");
    D.fill(path("M1160 428 Q1080 404 1030 446 Q1096 436 1160 458Z"), "ink", "#0d1620");
    D.fill(circle(1190, 462, 11), "ink", "#0d1620");
  } },
  { name: "trees", depth: 430, thick: 12, draw(g, mode, D) {
    tree(D, 330, 74, 40); tree(D, 2080, 90, -60); tree(D, 1800, 40, 30);
    leaves(D, 380, 90, 420, 170, 70, 1000); leaves(D, 2010, 80, 430, 190, 80, 2000);
  } },
  { name: "near lights", depth: 500, draw(g, mode, D) { flies(D, 9, 31); } },
  { name: "near", depth: 580, draw(g, mode, D) {
    D.fill(path("M-20 1400 V1290 C200 1240 420 1262 640 1330 L700 1400Z"), "reed", "#23402f");
    D.fill(path("M2420 1400 V1280 C2240 1240 2000 1270 1820 1332 L1760 1400Z"), "reed", "#23402f");
    for (let i = 0; i < 34; i++) {
      const left = i % 2, x = left ? rand(i) * 430 : 1970 + rand(i) * 430, h = 260 + 380 * rand(i + 5), lean = (rand(i + 9) - 0.5) * 220;
      D.fill(stroke([[x, 1390], [x + lean * 0.35, 1370 - h * 0.6], [x + lean, 1370 - h]], 21, 7), "reed", ["#23402f", "#46643a", "#86904c"][i % 3]);
    }
  } },
  { name: "frame", depth: 700, thick: 22, bare: true, draw(g, mode, D) {
    D.fill(path("M0 0 H2400 V110 C1900 40 500 40 0 110Z"), "frame", "#8a6238");
    D.fill(poly([[0, 0], [90, 0], [90, H], [0, H]]), "frame", "#8a6238");
    D.fill(poly([[W - 90, 0], [W, 0], [W, H], [W - 90, H]]), "frame", "#8a6238");
    D.fill(poly([[0, H - 80], [W, H - 80], [W, H], [0, H]]), "frame", "#8a6238");
  } }
];
