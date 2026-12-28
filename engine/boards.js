// The boards a picture's planes are made on: sheets of plywood sawn round what is drawn on
// them, with a front to lay pieces on, edges that show their plies, and a bare back. A board
// may turn on a pin, and carry other boards with it, as a jointed paper puppet does.
import { edt, monotone } from "./util.js";

export const PLANES = 24;
export const BOARD_STRIDE = 7;
const FRONT = 0, EDGE = 1, BACK = 2, BRASS = 3, WIRE = 4;

// The board of a plane as triangles: places in metres in the picture's own frame, x across and
// y up from its top left corner and z off the wall, their normals, and what they are made of.
// a: the plane as painted, with its crop; solid: which labels stand on wood; at: takes a place
// on the panel, in millimetres, to where the plane has it; k: how much smaller the plane is
// than it was drawn.
export function boardMesh(a, solid, at, k, lights) {
  const { GW, GH, px, py, res } = a.crop;
  const thick = a.thick / 1000, top = a.depth / 1000, lip = a.lip / k;
  const step = Math.max(1, Math.round(4 * res)), nx = Math.ceil(GW / step) + 1, ny = Math.ceil(GH / step) + 1;
  const mask = new Uint8Array(GW * GH);
  for (let i = 0; i < mask.length; i++) mask[i] = solid[a.label[i]] ? 1 : 0;
  const { dist } = edt(mask, GW, GH);
  // How far inside the saw's cut a grid point is, in millimetres; the cut keeps a lip of bare
  // wood round the drawing.
  const f = new Float32Array(nx * ny).fill(-1);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const x = Math.min(GW - 1, i * step), y = Math.min(GH - 1, j * step);
    f[j * nx + i] = lip - dist[y * GW + x] / res;
  }
  const out = [];
  const put = (gx, gy, z, n, made) => {
    const [x, y] = at((gx * step + px) / res, (gy * step + py) / res);
    out.push(x / 1000, -y / 1000, z, n[0], n[1], n[2], made);
  };
  const faces = (poly) => {
    for (let i = 1; i + 1 < poly.length; i++) for (const [z, n, made] of [[top, [0, 0, 1], FRONT], [top - thick, [0, 0, -1], BACK]]) {
      for (const p of [poly[0], poly[i], poly[i + 1]]) put(p[0], p[1], z, n, made);
    }
  };
  const slope = (gx, gy) => {
    const i = Math.min(nx - 2, Math.max(1, Math.round(gx))), j = Math.min(ny - 2, Math.max(1, Math.round(gy)));
    const x = f[j * nx + i - 1] - f[j * nx + i + 1], y = f[(j + 1) * nx + i] - f[(j - 1) * nx + i], l = Math.hypot(x, y);
    return l > 1e-6 ? [x / l, y / l, 0] : null;
  };
  const wall = (p, q) => {
    const dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy);
    if (l < 1e-6) return;
    // The way out of the board is to one side of the cut, and the field says which.
    let flat = [dy / l, dx / l, 0];
    const s = slope((p[0] + q[0]) / 2, (p[1] + q[1]) / 2);
    if (s && s[0] * flat[0] + s[1] * flat[1] < 0) flat = [-flat[0], -flat[1], 0];
    const np = slope(...p) || flat, nq = slope(...q) || flat;
    for (const [r, z, n] of [[p, top, np], [q, top, nq], [q, top - thick, nq], [p, top, np], [q, top - thick, nq], [p, top - thick, np]]) put(r[0], r[1], z, n, EDGE);
  };
  for (let j = 0; j + 1 < ny; j++) {
    let run = -1;
    for (let i = 0; i <= nx - 1; i++) {
      const c = i + 1 < nx ? [f[j * nx + i], f[j * nx + i + 1], f[(j + 1) * nx + i + 1], f[(j + 1) * nx + i]] : null;
      const full = c && c.every((v) => v > 0);
      if (full) { if (run < 0) run = i; continue; }
      if (run >= 0) { faces([[run, j], [i, j], [i, j + 1], [run, j + 1]]); run = -1; }
      if (!c || c.every((v) => v <= 0)) continue;
      const P = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]], poly = [], cut = [];
      for (let e = 0; e < 4; e++) {
        const v = c[e], w = c[(e + 1) % 4], p = P[e], q = P[(e + 1) % 4];
        if (v > 0) poly.push(p);
        if (v > 0 !== w > 0) {
          const u = v / (v - w), r = [p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u];
          poly.push(r);
          cut.push(r);
        }
      }
      faces(poly);
      for (let e = 0; e + 1 < cut.length; e += 2) wall(cut[e], cut[e + 1]);
    }
  }
  // The edges of the panel saw a board off square.
  const side = (n, point, normal) => {
    for (let i = 0; i + 1 < n; i++) {
      const p = point(i), q = point(i + 1);
      if (f[p[1] * nx + p[0]] <= 0 || f[q[1] * nx + q[0]] <= 0) continue;
      for (const [r, z] of [[p, top], [q, top], [q, top - thick], [p, top], [q, top - thick], [p, top - thick]]) put(r[0], r[1], z, normal, EDGE);
    }
  };
  side(nx, (i) => [i, 0], [0, 1, 0]);
  side(nx, (i) => [i, ny - 1], [0, -1, 0]);
  side(ny, (j) => [0, j], [-1, 0, 0]);
  side(ny, (j) => [nx - 1, j], [1, 0, 0]);

  // A brass pin's domed head, where the board turns.
  if (a.pin) {
    const [cx, cy] = at(...a.at), r = a.pin / 1000, N = 20, M = 5;
    const dome = (i, j) => {
      const u = (i / N) * 2 * Math.PI, v = (j / M) * (Math.PI / 2), n = [Math.cos(u) * Math.cos(v), Math.sin(u) * Math.cos(v), Math.sin(v)];
      return [cx / 1000 + n[0] * r, -cy / 1000 + n[1] * r, top + 0.003 + n[2] * r * 0.55, ...n, BRASS];
    };
    for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) for (const [p, q] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) out.push(...dome(i + p, j + q));
  }
  // The wires its lights hang on, up out of the picture.
  const r = 0.0005, high = 0.3;
  for (const [X, Y] of lights) {
    const x = X / 1000, y = -Y / 1000;
    for (let i = 0; i < 4; i++) {
      const c = [[-r, -r], [r, -r], [r, r], [-r, r]], p = c[i], q = c[(i + 1) % 4], n = [(p[0] + q[0]) / (2 * r), 0, (p[1] + q[1]) / (2 * r)];
      for (const [s, h] of [[p, y], [q, y], [q, high], [p, y], [q, high], [p, high]]) out.push(x + s[0], h, top + s[1], ...n, WIRE);
    }
  }
  return new Float32Array(out);
}

const track = (v) => (v === undefined ? () => 0 : typeof v === "number" ? () => v : v.length === 1 ? () => v[0][1] : monotone(v, 0));
const mul = (a, b) => {
  const o = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return o;
};
const shift = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
const ONE = shift(0, 0, 0);
const tracks = new WeakMap();

// Where every board of a layer stands at t, as column-major matrices over the wall's metres;
// the first is the wall itself. A plane is plain data, so it can be handed over from a worker.
export function posesAt(layer, t) {
  const poses = [ONE], [wx, wy] = layer.world;
  for (const p of layer.planes || []) {
    let fn = tracks.get(p);
    if (!fn) tracks.set(p, (fn = { angle: track(p.angle), turn: track(p.turn), x: track(p.x), y: track(p.y) }));
    const sway = p.sway ? p.sway.deg * Math.sin(((t / p.sway.period) + (p.sway.phase || 0)) * 2 * Math.PI) : 0;
    const a = (-(fn.angle(t) + sway) * Math.PI) / 180, b = (fn.turn(t) * Math.PI) / 180;
    const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
    const [x, y, z] = [wx + p.pivot[0] / 1000, wy - p.pivot[1] / 1000, p.depth / 1000];
    const turnAt = mul(shift(x + fn.x(t) / 1000, y - fn.y(t) / 1000, z), mul([cb, 0, -sb, 0, 0, 1, 0, 0, sb, 0, cb, 0, 0, 0, 0, 1], mul([ca, sa, 0, 0, -sa, ca, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], shift(-x, -y, -z))));
    poses.push(mul(poses[p.parent], turnAt));
  }
  return poses;
}
// How bright the points of light on the wall and on each board are, as a share of their own.
export function glowsAt(layer, t) {
  return [layer.glow, ...(layer.planes || []).map((p) => p.glow)].map((v) => {
    if (!Array.isArray(v)) return v ?? 1;
    let fn = tracks.get(v);
    if (!fn) tracks.set(v, (fn = track(v)));
    return Math.max(0, fn(t));
  });
}
export const placed = (m, [x, y, z]) => [0, 1, 2].map((r) => m[r] * x + m[4 + r] * y + m[8 + r] * z + m[12 + r]);

// The wave that boards forming in place are part way through at t, if any: for each focus it
// runs from, [x, y]; then its times, its reach and curve; and 1 as they form, -1 as they go.
// They form a moment before their pieces land, and go a moment after those have left.
export const FOCI = 4;
export function frontAt(layer, t) {
  const s = layer.scenery, form = s?.form, unform = s?.unform;
  const going = unform && t >= unform.times[0], w = going ? unform : form;
  if (!w || (!going && t > form.times[1] + 0.5)) return null;
  const shift = going ? 0.08 : -0.14;
  return {
    foci: Float32Array.from({ length: FOCI * 2 }, (_, i) => (w.foci[i >> 1] ?? w.foci[0])[i & 1]),
    wave: [w.times[0] + shift, w.times[1] + shift, w.reach, w.curve], sense: going ? -1 : 1
  };
}

// How far below its place a layer's scenery is, in metres: it comes up as the pieces that will
// lie on it set out, and goes down once they have left for the next picture.
export function loweredAt(layer, t) {
  const ease = (a, b) => { const u = Math.min(1, Math.max(0, (t - a) / (b - a))); return u * u * (3 - 2 * u); };
  const s = layer.scenery;
  if (!s) return 0;
  return s.drop * Math.max(s.up ? 1 - ease(...s.up) : 0, s.down ? ease(...s.down) : 0);
}
