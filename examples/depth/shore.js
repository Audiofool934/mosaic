// An original drawing for mosAIc, in five planes: a heron at a moonlit inlet, seen through trees.
import { circle, ellipse, poly, stroke } from "../../engine/paint.js";

const path = (d) => new Path2D(d);
const W = 2400, H = 1350;

export const config = {
  panel: { w: W, h: H }, res: 0.8, background: "sky", medium: "paint", sinopia: false,
  camera: {
    keys: [[0, 1200, 675, 2000], [1.5, 1200, 675, 1960], [6.5, 1130, 690, 1420], [10, 1150, 690, 1330], [12, 1150, 690, 1340]],
    orbit: [[0, -3], [4, -7], [8, 5], [12, 10]], focus: [[0, 300], [5, 420], [12, 420]], aperture: 0.02, drift: 0
  },
  light: {
    key: { az: 60, el: 52, color: [0.78, 0.88, 1], power: 1.25 },
    fill: { az: -140, el: 35, color: [1, 0.72, 0.5], power: 0.3 },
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
  { name: "ink", size: 4.5, mode: "contour", tray: ["#0d1620", "#182632"] },
  { name: "rock", size: 14, mode: "contour", tray: ["#1d2a33", "#2c3d45", "#41555a"] },
  { name: "bark", size: 15, mode: "contour", tray: ["#1b1a24", "#2b2630", "#43343a"] },
  { name: "leaf", size: 13, mode: "contour", tray: ["#143434", "#1f4b42", "#34684e", "#5a8656"] },
  { name: "reed", size: 11, mode: "contour", tray: ["#23402f", "#46643a", "#86904c"] },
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

export const planes = [
  { name: "hills", depth: 170, draw(g, mode, D) {
    D.fill(path("M-20 800 C180 650 420 640 640 742 C720 780 800 800 880 812 L-20 840Z"), "hill", "#1a3a48");
    D.fill(path("M2420 780 C2220 640 1990 670 1830 752 C1750 790 1690 806 1620 816 L2420 850Z"), "hill", "#24505a");
    flies(D, 10, 11);
  } },
  { name: "heron", depth: 420, shade: false, draw(g, mode, D) {
    D.fill(path("M690 1400 C740 1150 930 1090 1100 1096 C1290 1090 1420 1180 1500 1400Z"), "rock", D.linear(0, 1090, 0, 1350, [[0, "#41555a"], [1, "#1d2a33"]]));
    D.fill(stroke([[1040, 900], [1030, 1000], [1022, 1108]], 15, 10), "bronze", "#c98f48");
    D.fill(stroke([[1090, 895], [1132, 1000], [1090, 1108]], 15, 10), "bronze", "#a06b34");
    D.fill(path("M850 930 C870 850 960 800 1025 775 C1090 748 1130 690 1122 632 C1116 588 1085 552 1090 502 C1096 446 1136 418 1178 424 C1220 430 1240 462 1224 496 C1206 522 1176 532 1168 566 C1158 616 1206 660 1212 726 C1218 806 1170 870 1105 905 C1030 948 930 968 850 930Z"), "bird", D.linear(850, 460, 1200, 950, [[0, "#f6f2e2"], [0.6, "#e4e6da"], [1, "#c9d3d0"]]));
    D.fill(path("M866 916 C906 836 990 788 1082 770 C1120 764 1146 778 1166 790 C1120 856 1050 900 972 930 L870 950Z"), "wing", "#afc0c2");
    D.fill(path("M1212 466 L1340 492 L1218 494Z"), "bronze", "#e2b066");
    D.fill(path("M1156 432 Q1090 414 1056 448 Q1108 438 1158 456Z"), "ink", "#0d1620");
    D.fill(circle(1196, 462, 9), "ink", "#0d1620");
  } },
  { name: "trees", depth: 800, shade: false, draw(g, mode, D) {
    tree(D, 330, 74, 40); tree(D, 2080, 90, -60); tree(D, 1800, 40, 30);
    leaves(D, 380, 90, 420, 170, 70, 1000); leaves(D, 2010, 80, 430, 190, 80, 2000);
    flies(D, 14, 31);
  } },
  { name: "near", depth: 1500, shade: false, draw(g, mode, D) {
    for (let i = 0; i < 34; i++) {
      const left = i % 2, x = left ? rand(i) * 430 : 1970 + rand(i) * 430, h = 260 + 380 * rand(i + 5), lean = (rand(i + 9) - 0.5) * 220;
      D.fill(stroke([[x, 1390], [x + lean * 0.35, 1370 - h * 0.6], [x + lean, 1370 - h]], 21, 5), "reed", ["#23402f", "#46643a", "#86904c"][i % 3]);
    }
    leaves(D, 120, -10, 330, 130, 26, 3000); leaves(D, 2300, 0, 300, 120, 24, 4000);
  } }
];
