// mosAIc picture: the bottom-left corner of the window, the near shore.
// A low far range, a dark headland with a stand of spruces, and water that thins out toward
// the middle of the window. Much of it sits under the sidebar, so the trees stand to its right.

import { glintLine, line, rect, ridge, shape, smooth01, spruce, waves } from "./shapes.js";

const W = 560;
const H = 440;
const WATER = 366;

const farTop = ridge(
  [[0, 196], [70, 172], [140, 206], [222, 190], [300, 238], [380, 280], [462, 330], [530, WATER]],
  23, 0.12,
);
const landTop = ridge(
  [[0, 286], [120, 276], [236, 282], [310, 300], [380, 328], [440, 352], [476, WATER]],
  41, 0.08,
);

// Spruces on the headland's slope: x, height, seed. Each stands on the ground below it.
const TREES = [[262, 96, 3], [292, 74, 5], [318, 104, 7], [348, 70, 11], [374, 86, 13], [404, 58, 17]];
function groundAt(x) {
  for (let i = 1; i < landTop.length; i++) {
    const [ax, ay] = landTop[i - 1];
    const [bx, by] = landTop[i];
    if (x >= ax && x <= bx) return ay + ((by - ay) * (x - ax)) / (bx - ax || 1);
  }
  return WATER;
}

export const config = {
  panel: { w: W, h: H },
  res: 2,
  background: "sky",
  seed: 1116,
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

const WATER_TRAY = ["#22262e", "#272c35", "#2E3440", "#353c4a", "#3B4252"];

export function regions() {
  return [
    { name: "sky", size: 40, mode: "contour", mat: "glass", tray: ["#2E3440"] },
    { name: "fjorda", size: 13, mode: "contour", mat: "glass", tray: WATER_TRAY },
    { name: "fjordb", size: 13, mode: "contour", mat: "glass", tray: WATER_TRAY },
    { name: "glint", size: 6, mode: "contour", mat: "glass", tray: ["#5E81AC", "#81A1C1", "#88C0D0"] },
    { name: "far", size: 12, mode: "contour", mat: "basalt", tray: ["#353c4a", "#3B4252", "#434C5E", "#4C566A"] },
    { name: "land", size: 14, mode: "contour", mat: "basalt", tray: ["#20242c", "#252a33", "#2b303a", "#323946"] },
    { name: "spruce", size: 6.5, mode: "contour", mat: "basalt", tray: ["#181b21", "#1d2128", "#22262e"] }
  ];
}

export function draw(g, mode, D) {
  D.fill(rect(0, 0, W, H), "sky", "#2E3440");
  D.fill(shape([...farTop, [0, WATER]]), "far", D.linear(0, 172, 0, WATER, [[0, "#4C566A"], [1, "#353c4a"]]));
  D.fill(shape([...landTop, [0, WATER]]), "land", D.linear(0, 276, 0, WATER, [[0, "#323946"], [1, "#22262e"]]));
  for (const [x, h, seed] of TREES) D.fill(shape(spruce(x, groundAt(x) + 4, h, seed)), "spruce", "#1d2128");
  for (const [band, region] of waves(W, WATER, H, 4, 13)) {
    D.fill(shape(band), region, D.linear(0, WATER, 0, H, [[0, "#2E3440"], [1, "#22262e"]]));
  }
  D.line(line(glintLine(404, 384, 54)), 5, "glint", "#5E81AC");
}

// None of the sky; water that thins out toward the open right.
export function keep(region, x) {
  if (region === "sky") return 0;
  if (region === "fjorda" || region === "fjordb" || region === "glint") return 1 - smooth01(390, 545, x);
  return 1;
}

export const sheen = { glint: "#666" };
