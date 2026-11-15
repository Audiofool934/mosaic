// mosAIc picture: the top-left corner of the window, a smaller echo of corner-br.js.
// White marble at the corner, grey veined marble, then sea glass that thins out into water.
// No gilt here: the window has one gilt course, in the other corner.

const W = 320;
const H = 320;
const C = [0, 0];

const rect = (x, y, w, h) => {
  const p = new Path2D();
  p.rect(x, y, w, h);
  return p;
};
const disc = (r) => {
  const p = new Path2D();
  p.arc(C[0], C[1], r, 0, Math.PI * 2);
  return p;
};

export const config = {
  panel: { w: W, h: H },
  res: 2,
  background: "water",
  seed: 1114,
  camera: { keys: [[0, W / 2, H / 2, W], [4, W / 2, H / 2, W]], tilt: 0, yaw: 0, drift: 0 },
  light: {
    key: { az: 135, el: 30, color: [1, 0.92, 0.78], power: 1.05 },
    fill: { az: -45, el: 40, color: [0.62, 0.78, 1], power: 0.3 },
    sky: [0.07, 0.12, 0.16],
    ground: [0.03, 0.04, 0.05],
    exposure: 0.45,
    grout: "#2f3d41"
  }
};

export function regions() {
  return [
    {
      name: "water", size: 12, mode: "radial", center: C, mat: "glass",
      ramp: { center: C, from: 170, to: 300, a: 11.5, b: 13 },
      tray: ["#163746", "#1b3f4f", "#204858", "#275463", "#2f5f6c"]
    },
    { name: "vein", size: 10.5, mode: "radial", center: C, mat: "marble", tray: ["#5d6f6d", "#728481", "#8a9995", "#a2aea8"] },
    { name: "marble", size: 9.5, mode: "radial", center: C, mat: "marble", tray: ["#cdc7b9", "#d9d3c5", "#e3ded2", "#ebe7dc"] }
  ];
}

export function draw(g, mode, D) {
  D.fill(rect(0, 0, W, H), "water", D.linear(0, 0, 230, 230, [[0, "#275463"], [0.6, "#1b3f4f"], [1, "#163746"]]));
  D.fill(disc(158), "vein", "#5d6f6d");
  D.fill(disc(128), "vein", "#728481");
  D.fill(disc(100), "vein", "#8a9995");
  D.fill(disc(74), "marble", "#d9d3c5");
  D.fill(disc(40), "marble", "#e3ded2");
}
