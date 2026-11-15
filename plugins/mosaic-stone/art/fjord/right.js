// mosAIc picture: the bottom-right corner of the window, a fjord wall.
// A steep massif rises from dark water: basalt faces lit from the left, a jagged snow ridge,
// and short snow-filled couloirs below it. A lower far range stands behind it, and the aurora
// is caught in a few frost-blue glints on the water. Units are millimetres, drawn as CSS pixels.

import { glintLine, line, rect, ridge, shape, smooth01, waves } from "./shapes.js";

const W = 820;
const H = 600;
const WATER = 520;

const massifTop = ridge(
  [[392, WATER], [404, 446], [430, 372], [466, 306], [504, 246], [546, 176], [590, 116], [628, 62], [662, 96], [692, 80], [732, 124], [772, 110], [W, 142]],
  31, 0.14,
);
const farTop = ridge(
  [[34, WATER], [96, 468], [162, 430], [232, 448], [300, 394], [352, 414], [420, 372], [470, 400]],
  17, 0.12,
);

// The two summits, as the highest ridge points near where the keys put them.
const highest = (a, b) => massifTop.reduce((best, p, i) => (p[0] >= a && p[0] <= b && (best < 0 || p[1] < massifTop[best][1]) ? i : best), -1);
const S1 = highest(600, 660);
const S2 = highest(675, 712);

// Arêtes from each summit to the water split the face into three planes, each with its own
// fall line, so the courses run down the mountain instead of round it.
const arete1 = ridge([massifTop[S1], [586, 200], [548, 320], [512, 430], [494, WATER]], 51, 0.1, 3);
const arete2 = ridge([massifTop[S2], [708, 210], [700, 340], [712, 440], [706, WATER]], 53, 0.1, 3);
const centreFace = [...arete1, ...arete2.slice().reverse(), ...massifTop.slice(S1 + 1, S2).reverse()];
const eastFace = [...arete2, [W, WATER], ...massifTop.slice(S2 + 1).reverse()];

// The snow cap: the ridge itself from x = 530 on, and a ragged lower edge 30 to 100 below it.
function snowCap() {
  const top = massifTop.filter(([x]) => x >= 530);
  const depth = (x) => 46 + 30 * Math.sin(x / 23) + 22 * Math.sin(x / 9 + 1.3);
  const low = top.map(([x, y]) => [x + 4 * Math.sin(x / 5), y + Math.max(30, depth(x))]).reverse();
  return [...top, [W, top[top.length - 1][1] + 60], ...low];
}

// Couloirs: short, jagged runs of snow from the cap down the upper face, narrowing as they fall.
const COULOIRS = [
  { keys: [[598, 150], [590, 214], [584, 262]], width: 10, seed: 3 },
  { keys: [[664, 126], [672, 190], [664, 246], [670, 292]], width: 11, seed: 5 },
  { keys: [[736, 150], [744, 214], [738, 262]], width: 9, seed: 7 },
];

export const config = {
  panel: { w: W, h: H },
  res: 2,
  background: "sky",
  seed: 1115,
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

const WATER_TRAY = ["#22262e", "#272c35", "#2E3440", "#353c4a", "#3B4252", "#434C5E"];

export function regions() {
  return [
    { name: "sky", size: 40, mode: "contour", mat: "glass", tray: ["#2E3440"] },
    { name: "fjorda", size: 13, mode: "contour", mat: "glass", tray: WATER_TRAY },
    { name: "fjordb", size: 13, mode: "contour", mat: "glass", tray: WATER_TRAY },
    { name: "glint", size: 6, mode: "contour", mat: "glass", tray: ["#5E81AC", "#81A1C1", "#88C0D0", "#8FBCBB"] },
    { name: "far", size: 12, mode: "contour", mat: "basalt", tray: ["#353c4a", "#3B4252", "#434C5E", "#4C566A"] },
    { name: "west", size: 16, mode: "flow", angle: 2.05, mat: "basalt", tray: ["#3B4252", "#434C5E", "#4C566A", "#556076", "#5f6a80"] },
    { name: "centre", size: 17, mode: "flow", angle: Math.PI / 2, mat: "basalt", tray: ["#2E3440", "#353c4a", "#3B4252", "#434C5E", "#4C566A"] },
    { name: "east", size: 17, mode: "flow", angle: 1.15, mat: "basalt", tray: ["#22262e", "#262b34", "#2b303a", "#2E3440", "#353c4a"] },
    { name: "gully", size: 8, mode: "contour", mat: "limestone", tray: ["#6f7d94", "#8796ad", "#a2afc2"] },
    { name: "snow", size: 12, mode: "contour", mat: "marble", tray: ["#8c9db6", "#a6b4c8", "#c2ccda", "#D8DEE9", "#E5E9F0", "#ECEFF4"] }
  ];
}

export function draw(g, mode, D) {
  D.fill(rect(0, 0, W, H), "sky", "#2E3440");

  // The far range, lit a little at its crest.
  D.fill(shape([...farTop, [470, WATER]]), "far", D.linear(0, 372, 0, WATER, [[0, "#4C566A"], [1, "#353c4a"]]));

  // The massif in three planes: the west face lit, the centre in half light, the east in shadow.
  D.fill(shape([...massifTop, [W, WATER], [392, WATER]]), "west", D.linear(0, 120, 0, WATER, [[0, "#5f6a80"], [1, "#3B4252"]]));
  D.fill(shape(centreFace), "centre", D.linear(0, 80, 0, WATER, [[0, "#4C566A"], [1, "#2E3440"]]));
  D.fill(shape(eastFace), "east", D.linear(0, 100, 0, WATER, [[0, "#353c4a"], [1, "#22262e"]]));
  for (const c of COULOIRS) D.line(line(ridge(c.keys, c.seed, 0.25, 3)), c.width, "gully", "#8796ad");
  D.fill(shape(snowCap()), "snow", D.linear(540, 0, 760, 0, [[0, "#ECEFF4"], [0.4, "#D8DEE9"], [1, "#a6b4c8"]]));

  // Water in wavy bands, darkest under the massif, and the aurora caught in a few glints.
  for (const [band, region] of waves(W, WATER, H, 5, 9)) {
    D.fill(shape(band), region, D.linear(0, 0, W, 0, [[0, "#3B4252"], [0.45, "#2E3440"], [0.6, "#262b34"], [1, "#22262e"]]));
  }
  for (const [x, y, length] of [[286, 534, 66], [236, 550, 90], [334, 566, 46], [196, 584, 70]]) {
    D.line(line(glintLine(x, y, length)), 5, "glint", y < 560 ? "#88C0D0" : "#5E81AC");
  }
}

// Which stones stay: none of the sky, and water that thins out toward the open left.
export function keep(region, x) {
  if (region === "sky") return 0;
  if (region === "fjorda" || region === "fjordb" || region === "glint") return smooth01(10, 200, x);
  return 1;
}

// How strongly the moving aurora light lands on each region, as a mask grey.
export const sheen = { glint: "#888", snow: "#2a2a2a" };

// Light grout between snow stones, dark grout elsewhere.
export const mortar = { snow: "#6c778a", gully: "#4a5466" };
