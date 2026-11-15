// mosAIc picture: the bottom-right corner of the window.
// Courses are laid in rings around the corner: white marble at the corner, one gilt course,
// grey veined marble, then sea glass whose stones grow coarse and thin out into open water.
// Units are millimetres of the panel; build.mjs draws one millimetre as one CSS pixel.

const W = 560;
const H = 560;
const C = [W, H];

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
  seed: 1214,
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
      ramp: { center: C, from: 330, to: 520, a: 11.5, b: 13.5 },
      tray: ["#163746", "#1b3f4f", "#204858", "#275463", "#2f5f6c"]
    },
    { name: "vein", size: 11, mode: "radial", center: C, mat: "marble", tray: ["#5d6f6d", "#728481", "#8a9995", "#a2aea8", "#b6beb6"] },
    { name: "gilt", size: 9, mode: "radial", center: C, mat: "gold", tray: ["#8d6839", "#b18a50", "#d8b571", "#efcf91"] },
    { name: "marble", size: 10, mode: "radial", center: C, mat: "marble", tray: ["#cdc7b9", "#d9d3c5", "#e3ded2", "#ebe7dc", "#efebe1"] }
  ];
}

export function draw(g, mode, D) {
  D.fill(rect(0, 0, W, H), "water", D.linear(W, H, W - 380, H - 380, [[0, "#2f5f6c"], [0.55, "#204858"], [1, "#163746"]]));

  // Veined marble darkens outward in steps, so its courses read as rings.
  D.fill(disc(296), "vein", "#5d6f6d");
  D.fill(disc(262), "vein", "#728481");
  D.fill(disc(228), "vein", "#8a9995");
  D.fill(disc(196), "vein", "#a2aea8");

  // One gilt course, about one stone wide.
  D.fill(disc(172), "gilt", D.linear(W - 120, H - 120, W, H, [[0, "#d8b571"], [1, "#b18a50"]]));

  // White marble brightens toward the corner.
  D.fill(disc(161), "marble", "#d9d3c5");
  D.fill(disc(118), "marble", "#e3ded2");
  D.fill(disc(76), "marble", "#ebe7dc");
  D.fill(disc(38), "marble", "#efebe1");
}
