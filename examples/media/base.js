// The nocturne again, in another medium: the drawing, its courses, and its camera are the same.
import * as nocturne from "../nocturne.js";

// How fast the pieces of each region travel along their courses, in millimetres a second.
const DRIFT = { sky: 14, water: 18, current: 30, foam: 34, halo: 8, reflection: 12 };

export function inMedium(medium, light) {
  const { sinopia, ...config } = nocturne.config;
  return {
    config: {
      ...config, medium, light: { ...config.light, ...light },
      camera: { keys: [[0, 800, 450, 1560], [2.2, 800, 450, 1500], [5.2, 660, 420, 820], [6.8, 700, 420, 900], [9.4, 800, 450, 1560], [12.4, 1000, 330, 900], [15, 1010, 320, 760]], tilt: 0, yaw: 0, aperture: 0.014, drift: 0 }
    },
    regions: () => nocturne.regions().map((r) => ({ ...r, drift: DRIFT[r.name] })),
    draw: nocturne.draw
  };
}
