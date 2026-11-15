// Shapes the fjord pictures share: jagged ridgelines, spruces, and the aurora's wavy band.
// Pure functions of their seeds, so every build cuts the same stones. Path2D is used only when
// a picture draws, so the build can also import this file in Node to read the bands.

export function rand(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Midpoint displacement between key points: a rough edge that stays near the keys.
export function ridge(keys, seed, rough = 0.16, depth = 4) {
  const r = rand(seed);
  let pts = keys.map(([x, y]) => [x, y]);
  for (let d = 0; d < depth; d++) {
    const next = [pts[0]];
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1];
      const [bx, by] = pts[i];
      const len = Math.hypot(bx - ax, by - ay) || 1;
      const off = (r() - 0.5) * 2 * rough * len;
      next.push([(ax + bx) / 2 - ((by - ay) / len) * off, (ay + by) / 2 + ((bx - ax) / len) * off], [bx, by]);
    }
    pts = next;
    rough *= 0.62;
  }
  return pts;
}

export function shape(points) {
  const p = new Path2D();
  points.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y)));
  p.closePath();
  return p;
}

export function line(points) {
  const p = new Path2D();
  points.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y)));
  return p;
}

export function rect(x, y, w, h) {
  const p = new Path2D();
  p.rect(x, y, w, h);
  return p;
}

export function ellipse(x, y, rx, ry) {
  const p = new Path2D();
  p.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  return p;
}

// A spruce: tiers of branches narrowing to the tip, standing on (x, base).
export function spruce(x, base, height, seed) {
  const r = rand(seed);
  const tiers = 5;
  const width = height * 0.42;
  const rows = [];
  for (let i = 0; i < tiers; i++) {
    const top = base - height + (height * 0.92 * i) / tiers;
    const low = base - height + (height * 0.92 * (i + 1)) / tiers + height * 0.06;
    const half = (width / 2) * ((i + 1) / tiers) * (0.85 + 0.3 * r());
    rows.push({ notch: top + (low - top) * 0.25, low, half });
  }
  const right = rows.flatMap((t) => [[x + t.half * 0.45, t.notch], [x + t.half, t.low]]);
  const left = rows.slice().reverse().flatMap((t) => [[x - t.half, t.low], [x - t.half * 0.45, t.notch]]);
  return [[x, base - height], ...right, [x + width * 0.06, base], [x - width * 0.06, base], ...left];
}

// Wavy bands of water between WATER and the panel's foot: alternating regions, so the engine
// lays its courses along each wave. Returns [[points, regionName], ...].
export function waves(width, water, foot, count, seed) {
  const r = rand(seed);
  const phase = Array.from({ length: count + 1 }, () => r() * 6.28);
  const edge = (k) => {
    const pts = [];
    const y0 = water + ((foot - water) * k) / count;
    for (let x = -10; x <= width + 10; x += 10) {
      pts.push([x, k === 0 ? water : k === count ? foot + 2 : y0 + 2.4 * Math.sin(x / 41 + phase[k]) + 1.4 * Math.sin(x / 17 + 2 * phase[k])]);
    }
    return pts;
  };
  const bands = [];
  for (let k = 0; k < count; k++) bands.push([[...edge(k), ...edge(k + 1).reverse()], k % 2 ? "fjordb" : "fjorda"]);
  return bands;
}

// A short wavy stroke of light on the water, as points.
export function glintLine(x, y, length) {
  const pts = [];
  for (let t = 0; t <= length; t += 6) pts.push([x + t, y + 1.6 * Math.sin(t / 9)]);
  return pts;
}

export const smooth01 = (a, b, v) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
