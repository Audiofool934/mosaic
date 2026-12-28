import { PLANES, boardMesh, placed, posesAt } from "./boards.js";
import { MEDIA, bodyCorners, mediumOf, shapeMedia } from "./media.js";
import { readProject } from "./project.js";
// The director. A film is a list of scenes on one clock (shots/film-N.json); each scene
// is a picture, a layer of stones on the one wall. A scene comes in laid from the bare
// bed, or as a flock: the stones of the picture before it lift, fly, and seat as this
// one. It can go out by falling. Everything is decided once, at load, so that seek(t)
// is a pure function of t.
import { direct, subjectsOf, tour } from "./director.js";
import { domeCamera, domeOf, placeIn, wallAt } from "./dome.js";
import { loadPicture } from "./picture.js";
import { tessellate } from "./tessellate.js";
import { FLAG_PLANE, FLAG_SHADELESS, FLAG_STILL, FLAG_TYPE, TEXELS, drawLists, lightDir } from "./renderer.js";
import { clamp, clamp01, edt, fbm, hash, hexRgb, lerp, monotone, noise1, smoothstep, strSeed, toLinear } from "./util.js";

export const FOVY = (24 * Math.PI) / 180;

const MAT = { GOLD: 1, SILVER: 2, MARBLE: 3, BASALT: 4, LIMESTONE: 6, TERRACOTTA: 7 };
const NEVER = 1e6;
// The floats of one stone, as the renderer reads them.
const STRIDE = TEXELS * 4;
const MOST = 400000;

function linHex(hex) {
  return hexRgb(hex).map(toLinear);
}

// A number, or [[t, v], ...] keys, as a function of t.
function keyed(v, dflt) {
  if (v === undefined) return () => dflt;
  if (typeof v === "number") return () => v;
  if (v.length === 1) return () => v[0][1];
  const f = monotone(v, 0);
  return (t) => f(t);
}

function baseName(pic, r) {
  return r.behind ? pic.regions[r.base].name : r.name;
}

function matches(list, name) {
  return list.some((n) => n === name || (n.endsWith("*") && name.startsWith(n.slice(0, -1))));
}

// ---------------------------------------------------------------------------
// Build order for a laid scene: outward from one stone along geodesic distance,
// figures faster than the ground, each course run along its row once the front
// reaches it, then paced so the stones per second rise, hold, and ease.
// ---------------------------------------------------------------------------

function geodesic(pic, origin, speedOf) {
  const C = 4;
  const nx = Math.ceil(pic.W / C);
  const ny = Math.ceil(pic.H / C);
  const N = nx * ny;
  const cost = new Float32Array(N);
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const gx = Math.min(pic.GW - 1, Math.round((i * C + C / 2) * pic.res));
      const gy = Math.min(pic.GH - 1, Math.round((j * C + C / 2) * pic.res));
      cost[j * nx + i] = 1 / speedOf(pic.regions[pic.label[gy * pic.GW + gx]]);
    }
  }
  const dist = new Float64Array(N).fill(1e9);
  const cap = N * 9;
  const hd = new Float64Array(cap);
  const hi = new Int32Array(cap);
  let hn = 0;
  const push = (d, i) => {
    let c = hn++;
    hd[c] = d;
    hi[c] = i;
    while (c > 0) {
      const p = (c - 1) >> 1;
      if (hd[p] <= hd[c]) break;
      const td = hd[p]; hd[p] = hd[c]; hd[c] = td;
      const ti = hi[p]; hi[p] = hi[c]; hi[c] = ti;
      c = p;
    }
  };
  const pop = () => {
    const top = hi[0];
    const topD = hd[0];
    hn--;
    hd[0] = hd[hn];
    hi[0] = hi[hn];
    let c = 0;
    for (;;) {
      const l = c * 2 + 1;
      const r = l + 1;
      let m = c;
      if (l < hn && hd[l] < hd[m]) m = l;
      if (r < hn && hd[r] < hd[m]) m = r;
      if (m === c) break;
      const td = hd[m]; hd[m] = hd[c]; hd[c] = td;
      const ti = hi[m]; hi[m] = hi[c]; hi[c] = ti;
      c = m;
    }
    return [topD, top];
  };
  const si = clamp(Math.floor(origin[1] / C), 0, ny - 1) * nx + clamp(Math.floor(origin[0] / C), 0, nx - 1);
  dist[si] = 0;
  push(0, si);
  const nb = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]];
  while (hn) {
    const [d, i] = pop();
    if (d > dist[i]) continue;
    const x = i % nx;
    const y = (i / nx) | 0;
    for (const [dx, dy, l] of nb) {
      const X = x + dx;
      const Y = y + dy;
      if (X < 0 || Y < 0 || X >= nx || Y >= ny) continue;
      const j = Y * nx + X;
      const nd = d + C * l * 0.5 * (cost[i] + cost[j]);
      if (nd < dist[j]) {
        dist[j] = nd;
        push(nd, j);
      }
    }
  }
  return (x, y) => {
    const fx = clamp(x / C - 0.5, 0, nx - 1.001);
    const fy = clamp(y / C - 0.5, 0, ny - 1.001);
    const ix = fx | 0;
    const iy = fy | 0;
    const tx = fx - ix;
    const ty = fy - iy;
    const i = iy * nx + ix;
    return lerp(lerp(dist[i], dist[i + 1], tx), lerp(dist[i + nx], dist[i + nx + 1], tx), ty);
  };
}

function regionSpeed(pic, build, reg) {
  const name = baseName(pic, reg);
  const sp = build.speeds || {};
  if (sp[name] !== undefined) return sp[name];
  for (const k of Object.keys(sp)) if (k.endsWith("*") && name.startsWith(k.slice(0, -1))) return sp[k];
  return 1;
}

// Seat times by rank, so the count of seated stones follows a smooth curve.
function pace(tiles, start, end, rise, ease) {
  tiles.sort((a, b) => a.key - b.key);
  const n = tiles.length;
  const steps = 2000;
  const rate = (u) => smoothstep(0, rise, u) * (1 - 0.7 * smoothstep(1 - ease, 1, u)) + 0.02;
  const cum = [0];
  for (let i = 0; i < steps; i++) cum.push(cum[i] + rate((i + 0.5) / steps));
  const total = cum[steps];
  let j = 0;
  for (let i = 0; i < n; i++) {
    const want = ((i + 0.5) / n) * total;
    while (j < steps - 1 && cum[j + 1] < want) j++;
    const f = (want - cum[j]) / Math.max(cum[j + 1] - cum[j], 1e-9);
    tiles[i].T = start + ((j + f) / steps) * (end - start);
  }
}

// Seat times by rank, so the stones land with a film's music. Each onset of the track, at its
// time with a strength from 0 to 1, drops a handful of stones that land on it and just after,
// more of them the stronger it is, dying away over `ring` seconds; a `steady` share of the
// stones is laid evenly through the whole build, so a long rest is not quite still. An onset's
// share of the stones follows its strength raised to `contrast`, so above 1 the strong onsets
// take more of the stones from the weak ones, and the laying moves with the music's accents.
function pour(tiles, start, end, onsets, steady, ring, contrast) {
  tiles.sort((a, b) => a.key - b.key);
  const n = tiles.length;
  const steps = Math.max(1, Math.ceil((end - start) * 240));
  const step = (end - start) / steps;
  const burst = new Float64Array(steps);
  let all = 0;
  for (const [at, strength] of onsets) {
    for (let i = Math.max(0, Math.floor((at - start) / step)); i < steps; i++) {
      const after = start + (i + 0.5) * step - at;
      if (after < 0) continue;
      const g = Math.max(strength, 0.05) ** contrast * Math.exp(-after / ring);
      if (g < 1e-4) break;
      burst[i] += g;
      all += g;
    }
  }
  const cum = [0];
  for (let i = 0; i < steps; i++) cum.push(cum[i] + steady / steps + ((1 - steady) * burst[i]) / all);
  const total = cum[steps];
  let j = 0;
  for (let i = 0; i < n; i++) {
    const want = ((i + 0.5) / n) * total;
    while (j < steps - 1 && cum[j + 1] < want) j++;
    const f = (want - cum[j]) / Math.max(cum[j + 1] - cum[j], 1e-12);
    tiles[i].T = start + (j + f) * step;
  }
}

// A laid build can be given in stages: [{ until, end }] splits the stones by rank so
// the first share is laid slowly (a silent word) and the rest faster.
// With music, the film's track, the stones land on its onsets instead, in the same order;
// returns whether they do.
function scheduleLaid(tiles, pic, build, music) {
  const geo = geodesic(pic, build.origin, (reg) => regionSpeed(pic, build, reg));
  const byLine = new Map();
  for (const t of tiles) {
    const n = fbm(t.x / 90, t.y / 90, 31, 3);
    t.B = Math.max(0, geo(t.x, t.y) * (1 + 0.14 * (n - 0.5)));
    if (t.line >= 0) {
      if (!byLine.has(t.line)) byLine.set(t.line, []);
      byLine.get(t.line).push(t);
    } else {
      t.key = t.B + (t.seed - 0.5) * 6;
    }
  }
  const rowRate = build.row || 2.2;
  for (const [line, row] of byLine) {
    let first = row[0];
    for (const t of row) if (t.B < first.B) first = t;
    const jitter = (hash(line, 77) - 0.5) * 8;
    for (const t of row) t.key = Math.max(t.B, first.B + jitter + Math.abs(t.arc - first.arc) / rowRate) + (t.seed - 0.5) * 1.5;
  }
  const onsets = (music?.onsets || []).map(([t, strength]) => [t + (music.at || 0), strength]).filter(([t]) => t >= build.start && t < build.end);
  if (onsets.length) {
    pour(tiles, build.start, build.end, onsets, music.steady ?? 0.03, music.ring ?? 0.05, music.contrast ?? 2);
    return true;
  }
  if (!build.stages) {
    pace(tiles, build.start, build.end, build.rise || 0.12, build.ease || 0.35);
    return;
  }
  // Stages: by geodesic reach, each stage paced on its own clock.
  tiles.sort((a, b) => a.key - b.key);
  let from = 0;
  let t0 = build.start;
  for (const st of build.stages) {
    const upto = st.reach === undefined ? tiles.length : tiles.findIndex((t) => t.B > st.reach);
    const to = upto < 0 ? tiles.length : Math.max(from, upto);
    pace(tiles.slice(from, to), t0, st.end, st.rise || 0.1, st.ease || 0.3);
    from = to;
    t0 = st.end;
  }
}

// ---------------------------------------------------------------------------
// The camera: monotone cubics through keys in seconds and panel millimetres, plus
// tilt, yaw, roll, and a breath of drift.
// ---------------------------------------------------------------------------

function cameraPath(cfg, panelW, panelH, aspect) {
  const cam = cfg.camera;
  // A camera with no keys of its own, as a directed one before it is directed, shows the panel.
  const keys = (cam.keys || [[0, panelW / 2, panelH / 2, panelW]]).map((k) => ({ t: k[0], x: k[1], y: k[2], w: k[3] }));
  const X = keys.length > 1 ? monotone(keys.map((k) => [k.t, k.x])) : () => keys[0].x;
  const Y = keys.length > 1 ? monotone(keys.map((k) => [k.t, k.y])) : () => keys[0].y;
  const Wl = keys.length > 1 ? monotone(keys.map((k) => [k.t, Math.log(k.w)])) : () => Math.log(keys[0].w);
  const tilt = keyed(cam.tilt, 0);
  const orbit = keyed(cam.orbit, 0);
  // The view never leaves the panel: the width is capped to what the panel can fill,
  // and the centre is held far enough from every edge. A tilted view reaches further
  // up and down the wall, so its height is padded by the tilt.
  // A free camera may look past the panel, at the wall round it.
  if (cam.free) return { X, Y, W: (t) => Math.exp(Wl(t)), ...rest() };
  const view = (t) => {
    const k = 1 + 1.6 * Math.sin((Math.abs(tilt(t)) * Math.PI) / 180);
    const side = 1 + 1.6 * Math.sin((Math.abs(orbit(t)) * Math.PI) / 180);
    const w = Math.min(Math.exp(Wl(t)), panelW / (side * 1.04), (panelH * aspect) / (k * 1.04));
    const hw = (w / 2) * side * 1.04;
    const hh = (w / aspect / 2) * k * 1.04;
    return { x: clamp(X(t), hw, panelW - hw), y: clamp(Y(t), hh, panelH - hh), w };
  };
  return { X: (t) => view(t).x, Y: (t) => view(t).y, W: (t) => view(t).w, ...rest() };
  function rest() { return {
    tilt,
    yaw: keyed(cam.yaw, 0),
    roll: keyed(cam.roll, 0),
    // How far the camera has gone round the picture to its right, in degrees, and how far off
    // the wall it is focused, in millimetres.
    orbit, focus: keyed(cam.focus, 0),
    focusShift: cam.focusShift || 0,
    aperture: cam.aperture,
    drift: cam.drift === undefined ? 0.005 : cam.drift
  }; }
}

// ---------------------------------------------------------------------------
// Stones as instance data. Positions are world metres: panel (x, y) mm sits at
// (world[0] + x / 1000, world[1] - y / 1000).
// ---------------------------------------------------------------------------

function toWorld(layer, x, y) {
  return [layer.world[0] + x / 1000, layer.world[1] - y / 1000];
}

// How far a flying piece turns, and, when it leaves or lands off the wall, the depth it leaves
// from: tens count whole millimetres from one, over a turn of less than five.
function turned(t) {
  const turn = t.dAng || 0;
  return t.depth || t.srcDepth ? turn + 10 * (1 + Math.round((t.srcDepth || 0) * 1000)) : turn;
}

function buildInstances(layer, aspect) {
  const tiles = layer.tiles;
  const n = tiles.length;
  const data = new Float32Array(n * STRIDE);
  for (let i = 0; i < n; i++) {
    const t = tiles[i];
    const c = Math.cos(t.ang);
    const sn = Math.sin(t.ang);
    let pts = t.quad.map((q) => [(q[0] * c - q[1] * sn) / 1000, -(q[0] * sn + q[1] * c) / 1000]);
    let area = 0;
    for (let k = 0; k < 4; k++) {
      const a = pts[k];
      const b = pts[(k + 1) % 4];
      area += a[0] * b[1] - b[0] * a[1];
    }
    if (area < 0) pts = pts.reverse();
    if (t.body) pts = bodyCorners(t);
    const s = Math.min(t.a, t.b);
    const st = t.stone;
    const mat = st.mat;
    const lin = t.lin2;
    const stone = mat === MAT.MARBLE || mat === MAT.BASALT || mat === MAT.LIMESTONE || mat === MAT.TERRACOTTA;
    const h2 = hash(i, 5);
    const thick = clamp(0.62 * s, 3.0, 7.2) * (0.9 + 0.2 * h2) / 1000;
    const bevel = clamp((stone ? 0.11 : 0.085) * s, 0.35, 1.1) / 1000;
    const tiltAmp = mat === MAT.GOLD || mat === MAT.SILVER ? 0.085 : mat === MAT.MARBLE ? 0.022 : stone ? 0.03 : 0.045;
    const tx = (hash(i, 11) - 0.5) * 2 * tiltAmp;
    const ty = (hash(i, 13) - 0.5) * 2 * tiltAmp;
    const lift = (clamp(0.24 * thick * 1000, 0.9, 1.8) + (hash(i, 17) - 0.5) * 0.4) / 1000 + (t.raise || 0);
    const camDist = layer.cam.W(t.T) / 1000 / (2 * Math.tan(FOVY / 2) * aspect);
    // A stone that flies out of the film's light sets out from its place over the wall.
    const lit = t.from ? toWorld(layer, t.from[0], t.from[1]) : null;
    const drop = (1.6 * s / 1000 + 0.014 * camDist) * (0.8 + 0.4 * hash(i, 19)) * (t.dropK || 1);
    const fall = (t.fall || 0.3) * (0.85 + 0.3 * hash(i, 23));
    const [X, Y] = toWorld(layer, t.x, t.y);
    const src = lit || t.src || [X, Y];
    const sLin = t.srcLin || lin;
    const flags = t.flags || 0;
    const exitDur = clamp(t.exitDur === undefined ? 0.45 : t.exitDur, 0, 9.99);
    const o = i * STRIDE;
    data.set([X, Y, t.T, t.seed], o);
    data.set([pts[0][0], pts[0][1], pts[1][0], pts[1][1]], o + 4);
    data.set([pts[2][0], pts[2][1], pts[3][0], pts[3][1]], o + 8);
    data.set([lin[0], lin[1], lin[2], mat + 10 * (t.medium || 0)], o + 12);
    // A piece that is not stone is thin, and keeps the bend of its course where a stone keeps
    // its bevel, in turns of its path for each metre, with y up.
    data.set(t.body ? [0.0003, -t.body.bend * 1000, t.body.drift ? t.body.drift / 1000 : tx, t.body.drift ? 9 : ty] : [thick, bevel, tx, ty], o + 16);
    data.set([st.emit || 0, t.body ? t.body.lift / 1000 + (t.raise || 0) : lift, drop, fall], o + 20);
    data.set([t.U === undefined ? NEVER : t.U, t.exitAng || 0, t.exitV || 0, lit ? t.from[2] / 1000 : t.entryAng === undefined ? 1000 : t.entryAng], o + 24);
    data.set([src[0], src[1], t.launch === undefined ? NEVER : t.launch, turned(t)], o + 28);
    data.set([sLin[0], sLin[1], sLin[2], (t.srcEmit || 0) + 100 * (t.srcMedium || 0)], o + 32);
    data.set([t.ignite === undefined ? -NEVER : t.ignite, t.extinguish === undefined ? NEVER : t.extinguish, t.ripple || 0, flags * 10 + exitDur], o + 36);
  }
  return data;
}

// ---------------------------------------------------------------------------
// The bed: which stone owns each patch of mortar (and how far it is from that
// stone's edge), and the sinopia's brush coverage.
// ---------------------------------------------------------------------------

// The sinopia's brush coverage along the edges between a picture's regions, or between the
// groups its config.sinopia names, written into `sin`.
function drawSinopia(pic, sin) {
  const { GW, GH, res } = pic;
  const N = GW * GH;
  const groupOf = new Int32Array(pic.regions.length);
  const groups = (pic.cfg.sinopia && pic.cfg.sinopia.groups) || [];
  pic.regions.forEach((r, i) => {
    const name = baseName(pic, r);
    let g = 1000 + (r.behind ? r.base : i);
    groups.forEach((list, gi) => {
      if (matches(list, name)) g = gi + 1;
    });
    groupOf[i] = g;
  });
  const label = pic.label;
  const edge = new Uint8Array(N);
  for (let y = 1; y < GH - 1; y++) {
    for (let x = 1; x < GW - 1; x++) {
      const i = y * GW + x;
      const g = groupOf[label[i]];
      if (g !== groupOf[label[i + 1]] || g !== groupOf[label[i + GW]]) edge[i] = 1;
    }
  }
  const { dist } = edt(edge, GW, GH);
  // The sinopia as brush coverage, so mipmaps average lines instead of distances: the
  // width and pressure of the stroke wander along it, with a faint second pass.
  const G = 2;
  const gw = Math.ceil(pic.W / G) + 2;
  const gh = Math.ceil(pic.H / G) + 2;
  const wdG = new Float32Array(gw * gh);
  const prG = new Float32Array(gw * gh);
  for (let j = 0; j < gh; j++) {
    for (let i = 0; i < gw; i++) {
      wdG[j * gw + i] = 0.55 + 0.75 * fbm((i * G) / 31 + 17, (j * G) / 31, 17, 2);
      prG[j * gw + i] = 0.62 + 0.45 * fbm((i * G) / 47 + 3, (j * G) / 47, 23, 3);
    }
  }
  for (let y = 0; y < GH; y++) {
    const fy = (y + 0.5) / res / G;
    const j = Math.min(gh - 2, fy | 0);
    const ty = fy - j;
    for (let x = 0; x < GW; x++) {
      const i = y * GW + x;
      const d = dist[i] / res;
      if (d > 3) continue;
      const fx = (x + 0.5) / res / G;
      const q = Math.min(gw - 2, fx | 0);
      const tx = fx - q;
      const o = j * gw + q;
      const wd = lerp(lerp(wdG[o], wdG[o + 1], tx), lerp(wdG[o + gw], wdG[o + gw + 1], tx), ty);
      const pr = lerp(lerp(prG[o], prG[o + 1], tx), lerp(prG[o + gw], prG[o + gw + 1], tx), ty);
      const a = Math.max((1 - smoothstep(wd - 0.25, wd + 0.35, d)) * pr, (1 - smoothstep(wd + 0.9, wd + 1.8, d)) * 0.16 * pr);
      sin[i] = Math.round(255 * clamp01(a));
    }
  }
}

function bedData(layer) {
  const pic = layer.pic;
  const { GW, GH, res } = pic;
  const N = GW * GH;
  const label = pic.label;
  // The sinopia, unless the picture is laid straight onto the bare plaster, when it is a
  // single bare texel.
  const sin = new Uint8Array(pic.cfg.sinopia !== false ? N : 1);
  if (pic.cfg.sinopia !== false) drawSinopia(pic, sin);
  // Ownership. Stones of an arrival own their patch once they start to land; before
  // that the stones they replace do, which is the same patch.
  const tiles = layer.tiles;
  const lines = tiles.map((t) => {
    const c = Math.cos(t.ang);
    const s = Math.sin(t.ang);
    const p = t.quad.map((q) => [t.x + q[0] * c - q[1] * s, t.y + q[0] * s + q[1] * c]);
    const cx = (p[0][0] + p[1][0] + p[2][0] + p[3][0]) / 4;
    const cy = (p[0][1] + p[1][1] + p[2][1] + p[3][1]) / 4;
    const L = [];
    for (let k = 0; k < 4; k++) {
      const a = p[k];
      const b = p[(k + 1) % 4];
      let nx = b[1] - a[1];
      let ny = -(b[0] - a[0]);
      const l = Math.hypot(nx, ny) || 1;
      nx /= l;
      ny /= l;
      if ((cx - a[0]) * nx + (cy - a[1]) * ny > 0) {
        nx = -nx;
        ny = -ny;
      }
      L.push([nx, ny, -(a[0] * nx + a[1] * ny)]);
    }
    return L;
  });
  const make = (n) => new Uint8Array(n * 4).fill(255);
  const own = make(N);
  // The mortar arriving figures own, if the picture has any, or else a single empty texel.
  const own2 = make(layer.owners.length > 1 ? N : 1);
  layer.owners.forEach((src, k) => {
    const dst = k === 0 ? own : own2;
    const { owner, offset } = src;
    const c = src.crop || { GW, GH, px: 0, py: 0 };
    for (let j = 0; j < c.GW * c.GH; j++) {
      const si = owner[j];
      if (si < 0) continue;
      const ti = src.bySi[si];
      if (ti < 0) continue;
      const idx = ti + offset;
      const gx = (j % c.GW) + c.px;
      const gy = ((j / c.GW) | 0) + c.py;
      const i = gy * GW + gx;
      const px = (gx + 0.5) / res;
      const py = (gy + 0.5) / res;
      let d = -1e9;
      for (const e of lines[idx]) d = Math.max(d, e[0] * px + e[1] * py + e[2]);
      const o = i * 4;
      dst[o] = idx & 255;
      dst[o + 1] = (idx >> 8) & 255;
      dst[o + 3] = 255 - (idx >> 16);
      dst[o + 2] = clamp(Math.round(Math.max(0, d) * 48), 0, 255);
    }
  });
  // Slivers no stone claimed, at the edges of thin regions, take the mortar of the nearest
  // stone, so bare plaster does not show through the finished wall in a stair of specks.
  const free = (i) => own[i * 4] === 255 && own[i * 4 + 1] === 255 && own[i * 4 + 3] === 255;
  let gaps = [];
  for (let i = 0; i < N; i++) if (label[i] && free(i)) gaps.push(i);
  for (let pass = 0; pass < 6 && gaps.length; pass++) {
    const found = [];
    for (const i of gaps) {
      const x = i % GW;
      for (const j of [x > 0 ? i - 1 : -1, x < GW - 1 ? i + 1 : -1, i - GW, i + GW]) {
        if (j < 0 || j >= N || free(j)) continue;
        found.push(i, own[j * 4] + 256 * own[j * 4 + 1] + 65536 * (255 - own[j * 4 + 3]));
        break;
      }
    }
    for (let f = 0; f < found.length; f += 2) {
      const i = found[f], idx = found[f + 1], o = i * 4;
      const px = ((i % GW) + 0.5) / res;
      const py = (((i / GW) | 0) + 0.5) / res;
      let d = -1e9;
      for (const e of lines[idx]) d = Math.max(d, e[0] * px + e[1] * py + e[2]);
      own[o] = idx & 255;
      own[o + 1] = (idx >> 8) & 255;
      own[o + 3] = 255 - (idx >> 16);
      own[o + 2] = clamp(Math.round(Math.max(0, d) * 48), 0, 255);
    }
    gaps = gaps.filter(free);
  }
  return { w: GW, h: GH, own, own2, sin };
}

// ---------------------------------------------------------------------------
// Loading a film.
// ---------------------------------------------------------------------------

// The places in a film's list of the scenes that a stretch of it, in seconds, is built from:
// those that touch it, and the one each flow comes from.
export function scenesFor(scenes, from, to) {
  const want = new Set();
  scenes.forEach((s, i) => {
    if (s.end >= from - 0.1 && s.start <= to + 0.1) {
      want.add(i);
      if (s.in && s.in.type === "flow" && i > 0) want.add(i - 1);
    }
  });
  return want;
}

export async function loadFilm(source, opts = {}) {
  const { table, baseURL } = await readProject(source, opts.baseURL);
  const fps = table.fps[0] / table.fps[1];
  const aspect = table.band[0] / table.band[1];
  const film = { table, fps, aspect, scenes: [], layers: [], no: table.title || "Untitled" };
  const t0 = opts.from === undefined ? 0 : opts.from / fps;
  const t1 = opts.to === undefined ? table.frames / fps : opts.to / fps;
  const log = opts.log || (() => {});

  const scenes = table.scenes.map((s, i) => Object.assign({}, s, { index: i }));
  const want = scenesFor(scenes, t0, t1);

  for (const s of scenes) {
    film.scenes.push(s);
    if (!s.picture || !want.has(s.index) || (opts.scenes && !opts.scenes.includes(s.id))) continue;
    const tStart = performance.now();
    const pic = await loadPicture(opts.resolvePicture ? await opts.resolvePicture(s.picture) : s.picture, baseURL);
    if (pic.seed === undefined) pic.seed = table.seed;
    const T = tessellate(pic);
    const cfg = pic.cfg;
    const rip = cfg.ripple;
    const layer = {
      scene: s, pic, W: pic.W, H: pic.H,
      grout: linHex((cfg.light && cfg.light.grout) || "#8a8174"),
      wet: (cfg.light && cfg.light.wet) || [0.6, 1.5],
      cam: cameraPath(cfg, pic.W, pic.H, aspect),
      flicker: cfg.flicker || 0,
      ripple: rip ? (() => {
        const l = Math.hypot(rip.dir[0], rip.dir[1]) || 1;
        // World y runs up the wall, panel y down it.
        return [rip.dir[0] / l, -rip.dir[1] / l, (2 * Math.PI) / (rip.wavelength / 1000), (2 * Math.PI * (rip.speed / 1000)) / (rip.wavelength / 1000)];
      })() : [1, 0, 0, 0],
      timing: { base: T.timing },
      // A scene set `move` slides over the wall: its place at each time, as offsets from where
      // it is hung, in world metres.
      move: s.move ? s.move.map(([t, x, y]) => [t, x / 1000, -y / 1000]) : null
    };
    const tiles = T.tiles.slice();
    const owners = [{ owner: T.cells.owner, stones: T.cells.stoneCount, bySi: null, offset: 0, tiles: T.tiles }];
    const arrivals = [];
    for (const a of pic.arrivals) {
      const c = a.crop;
      const A = tessellate(Object.assign({}, pic, { GW: c.GW, GH: c.GH, W: c.W, H: c.H, ox: c.ox, oy: c.oy, label: a.label, color: a.color, seed: strSeed(a.name) }));
      const offset = tiles.length;
      for (const t of A.tiles) {
        t.x += c.ox;
        t.y += c.oy;
        t.arrival = a.name;
        tiles.push(t);
      }
      owners.push({ owner: A.cells.owner, stones: A.cells.stoneCount, bySi: null, offset, tiles: A.tiles, crop: c });
      arrivals.push({ a, tiles: A.tiles });
    }
    // A plane's pieces are made smaller by as much as its depth brings them nearer, about where
    // the camera first looks, so from there the picture is seen as it was drawn. With config.fit false they keep the size
    // they are drawn at, as the boards of a real stage do.
    const planes = [], boards = [];
    layer.planes = [];
    layer.glow = cfg.glow;
    if ((pic.planes || []).length >= PLANES) throw new Error(`${s.id}: at most ${PLANES - 1} planes.`);
    const solid = pic.regions.map((r) => (r && mediumOf(pic, r)?.code !== MEDIA.light ? 1 : 0));
    solid[0] = 0;
    for (const a of pic.planes || []) {
      const c = a.crop, home = [layer.cam.X(s.start), layer.cam.Y(s.start)];
      const dist = layer.cam.W(s.start) / (2 * Math.tan(FOVY / 2) * aspect), k = cfg.fit === false ? 1 : 1 - a.depth / dist;
      if (k < 0.05) throw new Error(`${s.id}: the plane ${a.name} is behind the camera; it first stands ${Math.round(dist)} mm off the wall.`);
      const A = tessellate(Object.assign({}, pic, { GW: c.GW, GH: c.GH, W: c.W, H: c.H, ox: c.ox, oy: c.oy, label: a.label, color: a.color, seed: strSeed(a.name) }));
      for (const t of A.tiles) {
        t.x = home[0] + (t.x + c.ox - home[0]) * k;
        t.y = home[1] + (t.y + c.oy - home[1]) * k;
        t.quad = t.quad.map(([u, v]) => [u * k, v * k]);
        t.a *= k; t.b *= k; t.arc *= k;
        t.plane = a.name;
        t.flags = (a.shade ? 0 : FLAG_SHADELESS) + FLAG_PLANE * (layer.planes.length + 1);
        t.depth = a.depth / 1000;
      }
      if (a.bare) A.tiles.length = 0;
      for (const t of A.tiles) tiles.push(t);
      planes.push(A.tiles);
      const at = (x, y) => [home[0] + (x - home[0]) * k, home[1] + (y - home[1]) * k];
      // One wire to each light, though a light may be a few pieces.
      const lights = [];
      for (const t of A.tiles) if (!solid[t.L] && !lights.some(([x, y]) => Math.hypot(x - t.x, y - t.y) < 14)) lights.push([t.x, t.y]);
      let tone = [0, 0, 0], n = 0;
      for (const t of A.tiles) if (solid[t.L]) { tone = tone.map((v, i) => v + t.lin[i]); n++; }
      if (a.board) boards.push({ stays: a.stays, plane: layer.planes.length + 1, shade: a.shade, tone: n ? tone.map((v) => (0.55 * v) / n) : null, mesh: boardMesh(a, solid, at, k, lights) });
      layer.planes.push({ parent: a.parent ? pic.planes.findIndex((p) => p.name === a.parent) + 1 : 0, depth: a.depth, pivot: at(...a.at), angle: a.angle, turn: a.turn, x: a.x, y: a.y, sway: a.sway, glow: a.glow });
      // Lights with a cue come on one by one, from left to right, at its times.
      if (a.cue) {
        const order = lights.slice().sort((p, q) => p[0] - q[0]);
        for (const t of A.tiles) if (!solid[t.L]) t.cue = a.cue[order.findIndex(([x, y]) => Math.hypot(x - t.x, y - t.y) < 14) % a.cue.length];
      }
    }
    if (boards.length) layer.boards = boards;
    {
    }
    // The bed's ownership texture holds this many, and the 65536th stone shares its number with
    // an empty patch, so its mortar alone is left bare.
    if (tiles.length > MOST) throw new Error(`${s.id}: ${tiles.length} stones exceed the bed's ${MOST}-stone limit; enlarge the background stones.`);
    // Every stone the cut made can own a patch, even the last one, though a stone too small
    // to keep has no tile and leaves its patch to the mortar of its neighbours.
    for (const o of owners) {
      const m = new Int32Array(o.stones).fill(-1);
      o.tiles.forEach((t, i) => (m[t.si] = i));
      o.bySi = m;
    }
    layer.tiles = tiles;
    layer.owners = owners;

    // Per-stone colour with the small variation of any tray of cut stone, and the
    // region's own settings.
    tiles.forEach((t, i) => {
      const st = t.stone;
      const h1 = hash(i + (t.arrival ? 77777 : 0), 3);
      const h2 = hash(i + (t.arrival ? 77777 : 0), 5);
      const h3 = hash(i + (t.arrival ? 77777 : 0), 7);
      const v = 0.95 + 0.1 * h1;
      t.lin2 = [st.lin[0] * v * (1 + 0.03 * (h2 - 0.5)), st.lin[1] * v, st.lin[2] * v * (1 + 0.03 * (h3 - 0.5))];
      const reg = pic.regions[t.L];
      if (reg.type) t.flags = (t.flags || 0) | FLAG_TYPE;
      if (reg.still) t.flags = (t.flags || 0) | FLAG_STILL;
      if (reg.ripple) t.ripple = reg.ripple;
      // A region set `raise` stands that many millimetres off the wall, as relief does.
      if (reg.raise) t.raise = reg.raise / 1000;
      // Off its board by enough that its low end clears the wood.
      if (t.depth) t.raise = (t.raise || 0) + t.depth + 0.0008;
    });
    shapeMedia(pic, tiles);

    // Arrival into the scene.
    const base = tiles.filter((t) => !t.arrival && !t.plane);
    const kind = (s.in && s.in.type) || "laid";
    if (kind === "laid" && cfg.lay) {
      // The picture says itself when each stone lands, and where it flies in from: a place over
      // the wall, in the panel's millimetres, and how many off it, left at `launch`, glowing.
      for (const t of base) {
        const p = cfg.lay({ x: t.x, y: t.y, region: baseName(pic, pic.regions[t.L]), seed: t.seed, line: t.line });
        t.T = p.at;
        t.fall = p.fall || 0.2;
        if (p.from) {
          t.from = p.from;
          t.launch = p.launch;
          t.srcLin = p.lin || t.lin2;
          t.srcEmit = p.emit || 0;
        }
      }
    } else if (kind === "laid") {
      const onBeat = scheduleLaid(base, pic, Object.assign({}, cfg.build, s.in && s.in.build), s.in && s.in.music === false ? null : table.music);
      // Stones laid to music fall faster, so each handful is seen to drop on its onset.
      for (const t of base) t.fall = (s.in && s.in.fall) || (onBeat ? 0.16 : 0.24);
    } else {
      for (const t of base) {
        t.T = kind === "settled" ? s.start - 10 : s.start;
        t.fall = 0.24;
      }
    }

    // The planes come in with their picture, or after it when it is laid, the furthest first.
    let after = Math.max(...base.map((t) => t.T));
    for (const at of planes) {
      for (const t of at) {
        t.T = kind === "settled" ? s.start - 10 : kind === "laid" ? after + t.seed * 0.8 : s.start;
        t.fall = 0.24;
        if (t.cue !== undefined && kind !== "flow") { t.T = t.cue; t.fall = 0.12; }
      }
      if (kind === "laid") after += 0.4;
    }

    // A directed camera is given its keys here, from the picture and its stones' schedule, and
    // they are kept in the picture's config, so a film handed over from a worker has the same
    // camera. It follows a laying as the stones land, and tours a finished picture's subjects:
    // a settled one from its start, a laid one once it is whole if there is time, and one that
    // flows in after its flock has landed, having shown the whole picture for the flight. It is
    // back on the whole picture before the next scene's flock leaves.
    if (cfg.camera.direct) {
      const next = scenes[s.index + 1];
      const until = next && next.in && next.in.type === "flow" ? Math.min(s.end, next.in.launch[0]) : s.end;
      const music = s.in && s.in.music === false ? null : table.music;
      const frame = { panel: { w: pic.W, h: pic.H }, aspect, onsets: ((music && music.onsets) || []).map(([at, strength]) => [at + (music.at || 0), strength]) };
      const subjects = () => subjectsOf(base.map((t) => ({
        x: t.x, y: t.y, area: t.a * t.b, lin: t.lin2, glow: Math.max(t.stone.mat === MAT.GOLD ? 1 : 0, Math.min(1, t.stone.emit || 0)), region: baseName(pic, pic.regions[t.L])
      })), frame);
      let keys;
      if (kind === "laid") {
        keys = direct(base.map((t) => ({ x: t.x, y: t.y, T: t.T })), { ...frame, end: until });
        const whole = keys.at(-2);
        if (until - whole[0] >= 6) keys = keys.slice(0, -1).concat(tour(subjects(), { ...frame, from: whole[0], until, open: "whole" }).filter((k) => k[0] > whole[0]));
      } else if (kind === "flow") {
        keys = tour(subjects(), { ...frame, from: Math.min(s.in.land[1], until), until, open: "whole" });
      } else {
        keys = tour(subjects(), { ...frame, from: s.start, until, open: s.index ? "whole" : "close" });
      }
      pic.cfg = { ...cfg, camera: { ...cfg.camera, keys } };
      layer.cam = cameraPath(pic.cfg, pic.W, pic.H, aspect);
    }

    // Figures that come in during the scene.
    for (const { a, tiles: at } of arrivals) {
      const fr = a.from || [1, 0];
      const fl = Math.hypot(fr[0], fr[1]) || 1;
      const dir = [fr[0] / fl, fr[1] / fl];
      const proj = (t) => t.x * dir[0] + t.y * dir[1];
      let lo = Infinity;
      let hi = -Infinity;
      for (const t of at) {
        lo = Math.min(lo, proj(t));
        hi = Math.max(hi, proj(t));
      }
      const sweep = (t) => 1 - (proj(t) - lo) / Math.max(hi - lo, 1e-6);
      const entryAng = Math.atan2(-dir[1], dir[0]);
      for (const t of at) {
        t.T = a.at + sweep(t) * a.dur + (t.seed - 0.5) * 0.03;
        if (a.drop) {
          t.dropK = a.drop;
        } else {
          t.entryAng = entryAng;
          t.dropK = 1.6;
        }
        t.fall = a.fall || 0.24;
      }
      for (const t of base) {
        const r = pic.regions[t.L];
        if (r.behind !== a.name) continue;
        t.U = a.at + sweep(t) * a.dur - 0.12 + (t.seed - 0.5) * 0.03;
        t.exitAng = Math.atan2(-dir[1], dir[0]);
        t.exitV = a.exitV || 2.2;
      }
    }
    applyEvents(layer, pic.mod.events || {});
    layer.timing.total = Math.round(performance.now() - tStart);
    film.layers.push(layer);
    s.layer = layer;
    log(`${s.id}: ${tiles.length} stones in ${layer.timing.total} ms ${JSON.stringify(layer.timing.base)}`);
  }

  // Place each picture on the wall and hand the scenes over.
  let prev = null;
  for (const s of film.scenes) {
    const L = s.layer;
    if (!L) {
      prev = null;
      continue;
    }
    const kind = (s.in && s.in.type) || "laid";
    const inPlace = kind === "flow" && s.in.boards === "form";
    if (L.boards) L.scenery = { drop: (1.6 * L.H) / 1000, up: kind === "flow" && !inPlace ? [s.in.launch[0], s.in.land[0] + 0.2] : null, down: null };
    if (kind === "flow" && !inPlace && prev?.scenery) prev.scenery.down = [...s.in.launch];
    if (s.at) {
      // Pictures placed with at share one wall, whose top left corner is the world origin,
      // and keep their place when they flow in from the picture before them.
      L.world = [s.at[0] / 1000, -s.at[1] / 1000];
      if (kind === "flow" && prev) flowInto(film, prev, L, s.in);
    } else if (kind === "flow" && prev) {
      // The incoming picture is placed so its camera picks up where the last one is.
      const tc = s.in.launch[0];
      const [ax, ay] = toWorld(prev, prev.cam.X(tc), prev.cam.Y(tc));
      L.world = [ax - L.cam.X(tc) / 1000, ay + L.cam.Y(tc) / 1000];
      flowInto(film, prev, L, s.in);
    } else {
      L.world = [-L.W / 2000, L.H / 2000];
    }
    if (s.out && s.out.type === "fall") fallOut(film, L, s.out);
    if (s.out && s.out.type === "gather") gatherOut(film, L, s.out);
    prev = L;
  }

  for (const layer of film.layers) {
    layer.count = layer.tiles.length;
    layer.data = buildInstances(layer, aspect);
    layer.bed = bedData(layer);
    let first = layer.relayFrom === undefined ? Infinity : layer.relayFrom;
    let last = -Infinity;
    for (const t of layer.tiles) {
      first = Math.min(first, t.launch !== undefined && t.launch < t.T ? t.launch : t.T - (t.fall || 0.3) * 1.2);
      const gone = t.U === undefined || t.U >= NEVER ? layer.scene.end : t.U + (t.exitDur === undefined ? 0.45 : t.exitDur);
      last = Math.max(last, gone);
    }
    // A picture that times its own stones shows its bare wall and its drawing from its start.
    layer.first = layer.pic.cfg.lay ? Math.min(first, layer.scene.start) : first;
    // The bare wall stays when a picture's stones have gone back into the light.
    layer.last = layer.gather ? layer.scene.end : Math.min(last, layer.scene.end);
  }
  return film;
}

// ---------------------------------------------------------------------------
// A built film as plain data and the buffers it can hand over, so a worker can build it
// and a page can draw it. The camera paths are made again from each picture's config. The
// stones come listed for drawing, so the page only uploads them.
// ---------------------------------------------------------------------------

export function packFilm(film) {
  const plain = ({ layer, picture, ...scene }) => scene;
  const layers = film.layers.map((L) => ({
    scene: film.scenes.indexOf(L.scene), W: L.W, H: L.H, world: L.world, grout: L.grout, wet: L.wet, flicker: L.flicker, ripple: L.ripple, rise: L.rise, settle: L.settle, gather: L.gather, fly: L.fly, move: L.move, planes: L.planes, boards: L.boards, scenery: L.scenery, glow: L.glow,
    timing: L.timing, count: L.count, data: L.data, bed: L.bed, lists: drawLists(L), first: L.first, last: L.last,
    // A picture's own schedule has done its work by now, and functions cannot be handed over.
    cfg: { ...L.pic.cfg, lay: undefined, leave: undefined }
  }));
  const film2 = { table: { ...film.table, scenes: film.table.scenes.map(plain) }, fps: film.fps, aspect: film.aspect, no: film.no, scenes: film.scenes.map(plain), layers };
  return { film: film2, transfer: layers.flatMap((L) => [L.data.buffer, L.bed.own.buffer, L.bed.own2.buffer, L.bed.sin.buffer, ...(L.boards || []).map((b) => b.mesh.buffer)]) };
}

// Each film unpacked has scenes of its own, so one packed film can be drawn by several mosaics.
export function unpackFilm(packed) {
  const film = { ...packed, scenes: packed.scenes.map((scene) => ({ ...scene })), layers: [] };
  for (const L of packed.layers) {
    const scene = film.scenes[L.scene];
    const layer = { ...L, scene, pic: { cfg: L.cfg }, cam: cameraPath(L.cfg, L.W, L.H, packed.aspect) };
    scene.layer = layer;
    film.layers.push(layer);
  }
  return film;
}

// ---------------------------------------------------------------------------
// Events inside a scene, on the film's clock.
// ---------------------------------------------------------------------------

function applyEvents(layer, ev) {
  const pic = layer.pic;
  const nameOf = (t) => baseName(pic, pic.regions[t.L]);
  // spec.arrival: a name picks that arrival's stones; present but undefined picks the
  // base picture's; absent picks both.
  const pick = (spec) => layer.tiles.filter((t) => {
    if ("arrival" in spec && t.arrival !== spec.arrival) return false;
    if (spec.regions && !matches(spec.regions, nameOf(t))) return false;
    if (spec.within) {
      const [x0, y0, x1, y1] = spec.within;
      if (t.x < x0 || t.x > x1 || t.y < y0 || t.y > y1) return false;
    }
    return true;
  });
  // Lit smalti catch, spreading from a point at a given speed (mm/s).
  for (const e of ev.ignite || []) {
    for (const t of pick(e)) {
      const d = e.from ? Math.hypot(t.x - e.from[0], t.y - e.from[1]) : 0;
      t.ignite = e.at + (e.speed ? d / e.speed : 0) + (t.seed - 0.5) * (e.jitter || 0.1);
      if (e.out !== undefined) t.extinguish = e.out + (t.seed - 0.5) * 0.04;
    }
  }
  // A figure that breaks into stones and drifts away like smoke, a share at a time.
  for (const e of ev.dissolve || []) {
    const n = e.times.length;
    for (const t of pick(e)) {
      const k = Math.min(n - 1, Math.floor(hash(Math.round(t.x * 7), Math.round(t.y * 7)) * n));
      t.U = e.times[k] + (t.seed - 0.5) * 0.25 + (e.rise ? (t.y - e.rise) / 900 : 0);
      t.exitAng = Math.PI / 2 + (t.seed - 0.5) * 1.4;
      t.exitV = (e.speed || 0.18) * (0.6 + 0.8 * t.seed);
      t.exitDur = e.dur || 1.6;
    }
  }
  // Violence: stones thrown off the wall from a centre.
  for (const e of ev.burst || []) {
    for (const t of pick(e)) {
      const dx = t.x - e.center[0];
      const dy = t.y - e.center[1];
      const d = Math.hypot(dx, dy);
      t.U = e.at + d / (e.speed || 4000) + (t.seed - 0.5) * 0.02;
      t.exitAng = Math.atan2(-dy, dx) + (t.seed - 0.5) * 0.4;
      t.exitV = (e.v || 3.5) * (0.7 + 0.6 * t.seed);
      t.exitDur = e.dur || 0.6;
    }
  }
}

// Every stone of the scene falls off the wall, in a wave, tumbling.
function fallOut(film, L, out) {
  const at = out.at;
  const dur = out.dur || 0.5;
  for (const t of L.tiles) {
    if (t.U !== undefined && t.U < at) continue;
    if (t.T > at) {
      t.U = at;
      t.exitDur = 0;
      continue;
    }
    const u = clamp01(1 - t.y / L.H) * 0.6 + 0.4 * hash(Math.round(t.x), Math.round(t.y));
    t.U = at + u * dur;
    t.exitAng = -Math.PI / 2 + (t.seed - 0.5) * 0.7;
    t.exitV = 0.5 + 1.1 * t.seed;
    t.exitDur = out.exitDur || 1.2;
  }
}

// Every stone of the scene is drawn off the wall into one point in front of it, `to`: a place in
// a dome's room, [azimuth, altitude, out], or millimetres across, down, and off the picture. The
// picture's config.leave says when each stone works loose and how long it takes to get there;
// without it they leave in a wave outward from the point.
function gatherOut(film, L, out) {
  const [a, b, c] = out.to;
  const dome = domeOf(film.table);
  const to = dome ? wallAt(dome, placeIn(dome, a, b, c)) : [...toWorld(L, a, b), c / 1000];
  L.gather = [...to, 1];
  const far = Math.hypot(L.W, L.H) / 2;
  for (const t of L.tiles) {
    const p = L.pic.cfg.leave?.({ x: t.x, y: t.y, region: baseName(L.pic, L.pic.regions[t.L]), seed: t.seed, line: t.line });
    const [x, y] = toWorld(L, t.x, t.y);
    const at = p ? p.at : out.at + (out.dur || 2) * 0.6 * clamp01((1000 * Math.hypot(x - to[0], y - to[1])) / far) + 0.2 * t.seed;
    if (t.U !== undefined && t.U < at) continue;
    t.U = Math.max(at, t.T);
    t.exitDur = p?.dur || (out.dur || 2) * (0.35 + 0.1 * t.seed);
  }
}

// ---------------------------------------------------------------------------
// The flock. The stones of A that the camera sees lift and fly to become the stones
// of B that it will see. Pairs are made by tone first and then by place on the
// screen, so dark stones go to dark places and nearby stones travel together. The
// flock launches in a wave and seats in a wave outward from B's focus.
// ---------------------------------------------------------------------------

function hilbert(n, x, y) {
  let d = 0;
  for (let s = n >> 1; s > 0; s >>= 1) {
    const rx = (x & s) > 0 ? 1 : 0;
    const ry = (y & s) > 0 ? 1 : 0;
    d += s * s * ((3 * rx) ^ ry);
    if (ry === 0) {
      if (rx === 1) {
        x = s - 1 - x;
        y = s - 1 - y;
      }
      const tmp = x;
      x = y;
      y = tmp;
    }
  }
  return d;
}

// The stretch of a picture in view at t, padded. A picture placed on a wall with at is
// framed by the page rather than its own camera, so all of it counts as in view.
function viewRect(film, L, t, pad) {
  if (L.scene.at) return [L.world[0], L.world[0] + L.W / 1000, L.world[1] - L.H / 1000, L.world[1]];
  const w = L.cam.W(t) / 1000;
  const h = w / film.aspect;
  const [cx, cy] = toWorld(L, L.cam.X(t), L.cam.Y(t));
  const p = pad === undefined ? 0.15 : pad;
  return [cx - w * (0.5 + p), cx + w * (0.5 + p), cy - h * (0.5 + p), cy + h * (0.5 + p)];
}

function flowInto(film, A, B, flow) {
  const [l0, l1] = flow.launch;
  const [d0, d1] = flow.land;
  B.relayFrom = l0 - 0.05;
  // A rise lifts every stone of the outgoing picture together, `rise[2]` millimetres, from
  // rise[0] to rise[1], and the incoming picture's flights set out from that height. With a
  // settle, they land at that height too, and come down onto the wall together from
  // settle[0] to settle[1]. An arc below 1 keeps flights closer to the wall, for long ones
  // across it.
  const lift = flow.rise ? flow.rise[2] / 1000 : 0;
  if (flow.rise) A.rise = [flow.rise[0], flow.rise[1], lift, 0];
  if (flow.settle) B.settle = [flow.settle[0], flow.settle[1], lift, 0];
  B.fly = [flow.arc ?? 1, lift];
  const rA = viewRect(film, A, l0);
  const rB = viewRect(film, B, d1);
  const inside = (r, p) => p[0] > r[0] && p[0] < r[1] && p[1] > r[2] && p[1] < r[3];
  const norm = (r, p) => [clamp01((p[0] - r[0]) / (r[1] - r[0])), clamp01((r[3] - p[1]) / (r[3] - r[2]))];
  const lum = (c) => Math.cbrt(0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]);
  const NB = flow.bands || 14;
  const HN = 256;
  const keyOf = (t, layer, r) => {
    const p = norm(r, toWorld(layer, t.x, t.y));
    const band = Math.min(NB - 1, Math.floor(lum(t.lin2) * NB));
    return band * HN * HN + hilbert(HN, Math.min(HN - 1, (p[0] * HN) | 0), Math.min(HN - 1, (p[1] * HN) | 0));
  };
  const As = [];
  for (const t of A.tiles) {
    if (t.U !== undefined && t.U < l0) continue;
    if (t.T > l0) {
      // Not yet seated when the flock leaves: it never arrives.
      t.U = Math.max(t.T - (t.fall || 0.3) * 1.3, l0 - 1);
      t.exitDur = 0;
      continue;
    }
    if (inside(rA, toWorld(A, t.x, t.y))) {
      As.push(t);
    } else {
      t.U = l0;
      t.exitDur = 0;
    }
  }
  const Bs = [];
  for (const t of B.tiles) {
    if (t.arrival) continue;
    if (inside(rB, toWorld(B, t.x, t.y))) {
      Bs.push(t);
    } else {
      t.T = d0;
      t.fall = 0.0005;
    }
  }
  // The wave runs out from the nearest of its focus points, over `reach` millimetres.
  const foci = (Array.isArray(flow.focus?.[0]) ? flow.focus : [flow.focus || [B.cam.X(d1), B.cam.Y(d1)]]).map((f) => toWorld(B, ...f));
  const reach = flow.reach ? flow.reach / 1000 : 0.75 * (B.cam.W(d1) / 1000);
  // Boards that form in place are made and unmade along the same wave as their pieces.
  if (flow.boards === "form") {
    const wave = { foci, reach, curve: flow.curve || 1 };
    if (B.scenery) B.scenery.form = { ...wave, times: [d0, d1] };
    if (A.scenery) A.scenery.unform = { ...wave, times: [l0, l1] };
  }
  const order = (t) => {
    const p = toWorld(B, t.x, t.y);
    let d = Infinity;
    for (const f of foci) d = Math.min(d, Math.hypot(p[0] - f[0], (p[1] - f[1]) * 1.3));
    return clamp01(d / reach);
  };
  // A wall set as columns `columns` millimetres wide, side by side from the left of the
  // incoming picture, pairs its stones within each column, so none flies further than its
  // own; otherwise they are paired across the whole. With `rows` as well, a height in
  // millimetres counted down from the incoming picture's top, they are paired within each
  // cell of that grid, so a picture can turn into another where it lies.
  const colW = flow.columns ? flow.columns / 1000 : 0;
  const rowH = flow.rows ? flow.rows / 1000 : 0;
  const cellOf = (layer, t) => {
    const [x, y] = toWorld(layer, t.x, t.y);
    return [colW ? Math.floor((x - B.world[0]) / colW) : 0, rowH ? Math.floor((B.world[1] - y) / rowH) : 0];
  };
  const columns = new Map();
  for (const [list, layer, side] of [[As, A, 0], [Bs, B, 1]]) {
    for (const t of list) {
      const [c, r] = cellOf(layer, t), cell = c + 65536 * r;
      if (!columns.has(cell)) columns.set(cell, { c, r, sides: [[], []] });
      columns.get(cell).sides[side].push(t);
    }
  }
  for (const { c, r, sides: [Ac, Bc] } of columns.values()) {
    const span = (rect) => [
      ...(colW ? [B.world[0] + c * colW, B.world[0] + (c + 1) * colW] : [rect[0], rect[1]]),
      ...(rowH ? [B.world[1] - (r + 1) * rowH, B.world[1] - r * rowH] : [rect[2], rect[3]])
    ];
    pairUp(Ac, Bc, span(rA), span(rB));
  }
  for (const t of As) delete t.k;
  for (const t of Bs) delete t.k;

  function pairUp(As, Bs, rA, rB) {
    for (const t of As) t.k = keyOf(t, A, rA);
    for (const t of Bs) t.k = keyOf(t, B, rB);
    As.sort((a, b) => a.k - b.k);
    Bs.sort((a, b) => a.k - b.k);
    const used = new Uint8Array(As.length);
    for (let i = 0; i < Bs.length; i++) {
      const b = Bs[i];
      if (!As.length) {
        b.T = d0 + order(b) * (d1 - d0);
        continue;
      }
      const j = Math.min(As.length - 1, Math.floor(((i + 0.5) * As.length) / Bs.length));
      const a = As[j];
      const u = Math.pow(order(b), flow.curve || 1);
      const jit = (b.seed - 0.5) * 0.06;
      b.launch = l0 + u * (l1 - l0) + jit;
      b.T = Math.max(d0 + u * (d1 - d0) + jit, b.launch + 0.25);
      b.src = toWorld(A, a.x, a.y);
      if (a.depth) {
        // It leaves from where its board has it by then.
        const at = placed(posesAt(A, b.launch)[Math.floor(a.flags / FLAG_PLANE)], [...b.src, a.depth]);
        b.src = [at[0], at[1]];
      }
      b.srcLin = a.lin2;
      b.srcEmit = a.stone.emit || 0;
      b.srcMedium = a.medium;
      b.srcDepth = a.depth;
      let dAng = b.ang - a.ang;
      dAng = ((dAng + Math.PI / 2) % Math.PI + Math.PI) % Math.PI - Math.PI / 2;
      b.dAng = dAng;
      b.fall = 0.3;
      if (!used[j] || b.launch < a.U) a.U = b.launch;
      used[j] = 1;
      a.exitDur = 0;
    }
    // Stones of A with no partner scatter toward the lens.
    for (let j = 0; j < As.length; j++) {
      if (used[j]) continue;
      const a = As[j];
      const p = norm(rA, toWorld(A, a.x, a.y));
      a.U = l0 + (0.3 + 0.7 * a.seed) * (l1 - l0);
      a.exitAng = Math.atan2(0.5 - p[1], p[0] - 0.5) + (a.seed - 0.5) * 0.8;
      a.exitV = 0.8 + 0.8 * a.seed;
      a.exitDur = 0.7;
    }
  }
}

// ---------------------------------------------------------------------------
// What the renderer asks for, at any t.
// ---------------------------------------------------------------------------

export function makeTimeline(film, W, H) {
  const aspect = W / H;
  const live = film.scenes.filter((s) => s.layer);
  // The scene that owns the frame, and the one handing over to it.
  const ownerAt = (t) => {
    let cur = live[0];
    for (const s of live) if (t >= s.start - 1e-9) cur = s;
    return cur;
  };
  const blendAt = (t) => {
    const s = ownerAt(t);
    const i = live.indexOf(s);
    const prev = i > 0 ? live[i - 1] : null;
    if (prev && s.in && s.in.type === "flow") {
      const a = s.in.launch[0];
      const b = s.in.land[1];
      if (t < b) return { from: prev, to: s, u: smoothstep(a, b, t) };
    }
    return { from: s, to: s, u: 1 };
  };

  function camOf(L, t) {
    const c = L.cam;
    const [tx, ty] = toWorld(L, c.X(t), c.Y(t));
    return { tx, ty, w: c.W(t), tilt: c.tilt(t), yaw: c.yaw(t), roll: c.roll(t), drift: c.drift, focusShift: c.focusShift, aperture: c.aperture, orbit: c.orbit(t), focus: c.focus(t) };
  }
  // The camera's kick: with music, it leans in on each onset, the more the stronger the onset,
  // as far as `kick` of its view's width on the strongest, and eases back out over a quarter
  // of a second. It reaches the onset just as the onset's stones land.
  const music = film.table.music;
  const kicks = music?.kick > 0 ? (music.onsets || []).map(([at, strength]) => [at + (music.at || 0), Math.max(strength, 0.05) ** (music.contrast ?? 2)]) : [];
  function kickAt(t) {
    let lo = 0, hi = kicks.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (kicks[mid][0] <= t + 0.05) lo = mid + 1; else hi = mid; }
    let lean = 0;
    for (let i = lo - 1; i >= 0 && t - kicks[i][0] < 2; i--) {
      const after = t - kicks[i][0];
      // It starts a twentieth of a second ahead, so that it arrives with the stones.
      lean += kicks[i][1] * (after < 0 ? smoothstep(-0.05, 0, after) : Math.exp(-after / 0.25));
    }
    return music.kick * Math.min(lean, 1.25);
  }
  // In a dome, the film has one camera, which stands in the room.
  const dome = domeOf(film.table);
  const inDome = dome && domeCamera(dome, film.table.dome.camera || {}, aspect);
  function cameraAt(t) {
    if (inDome) return inDome(t);
    const B = blendAt(t);
    let c = camOf(B.to.layer, t);
    if (B.u < 1) {
      const a = camOf(B.from.layer, t);
      const u = B.u;
      c = {
        tx: lerp(a.tx, c.tx, u), ty: lerp(a.ty, c.ty, u), w: Math.exp(lerp(Math.log(a.w), Math.log(c.w), u)),
        tilt: lerp(a.tilt, c.tilt, u), yaw: lerp(a.yaw, c.yaw, u), roll: lerp(a.roll, c.roll, u), drift: lerp(a.drift, c.drift, u),
        focusShift: lerp(a.focusShift, c.focusShift, u), aperture: lerp(a.aperture || 0.03, c.aperture || 0.03, u),
        orbit: lerp(a.orbit, c.orbit, u), focus: lerp(a.focus, c.focus, u)
      };
    }
    if (kicks.length) c = { ...c, w: c.w * (1 - kickAt(t)) };
    const dist = c.w / 1000 / (2 * Math.tan(FOVY / 2) * aspect);
    const tilt = (c.tilt * Math.PI) / 180;
    const drift = c.drift * Math.sin(t * 0.37 + 0.4) + c.drift * 0.6 * noise1(t * 0.23, 5);
    const yaw = (c.yaw * Math.PI) / 180 + drift;
    const roll = (c.roll * Math.PI) / 180;
    const dir = [Math.sin(tilt) * Math.sin(yaw), -Math.sin(tilt) * Math.cos(yaw), Math.cos(tilt)];
    if (c.orbit) {
      const o = (c.orbit * Math.PI) / 180, [x, , z] = dir;
      dir[0] = Math.cos(o) * x + Math.sin(o) * z;
      dir[2] = Math.cos(o) * z - Math.sin(o) * x;
    }
    const eye = [c.tx + dir[0] * dist, c.ty + dir[1] * dist, dir[2] * dist];
    const up = [-Math.sin(yaw + roll), Math.cos(yaw + roll), 0];
    return { eye, target: [c.tx, c.ty, 0], up, dist, w: c.w, focus: Math.max(0.05 * dist, dist * (1 + c.focusShift) - c.focus / 1000), aperture: c.aperture };
  }

  // The light of a scene at t.
  const rigFns = new Map();
  for (const s of live) {
    const L = s.layer;
    // A film can have one light of its own, in place of each picture's.
    const lt = film.table.light || L.pic.cfg.light || {};
    const k = lt.key || { az: 135, el: 40, color: [1, 1, 1], power: 1 };
    const f = lt.fill || { az: -45, el: 30, color: [0.6, 0.7, 0.9], power: 0.2 };
    const kp = keyed(k.power, 1);
    const fp = keyed(f.power, 0.2);
    const kaz = keyed(k.az, 135);
    const kel = keyed(k.el, 40);
    const ev = keyed(lt.exposure, 0);
    const pts = (lt.points || []).map((p, i) => ({
      p, power: keyed(p.power, 1), shine: keyed(p.shine, 1), az: keyed(p.az, 0), alt: keyed(p.alt, 0), out: keyed(p.out, 0), px: keyed(p.x, 0), py: keyed(p.y, 0), pz: keyed(p.z, 60), seed: 31 + i * 7
    }));
    rigFns.set(s, (t) => {
      let flash = 0;
      for (const fl of lt.flashes || []) {
        if (t < fl.t) continue;
        const dt = t - fl.t;
        // A strike: a hard white flash, a flicker, and a tail.
        flash += fl.power * (Math.exp(-dt / (fl.decay || 0.08)) + 0.5 * Math.exp(-Math.abs(dt - 0.09) / 0.02));
      }
      const fc = (lt.flashColor || [0.85, 0.9, 1]);
      const keyCol = k.color.map((v, i) => v * kp(t) + fc[i] * flash);
      const points = pts.map(({ p, power, shine, az, alt, out, px, py, pz, seed }) => {
        const on = p.on ? smoothstep(p.on[0], p.on[0] + (p.on[2] || 0.25), t) * (p.on[1] !== undefined && p.on[1] !== null ? 1 - smoothstep(p.on[1], p.on[1] + 0.25, t) : 1) : 1;
        const fl = 1 + (p.flicker || 0) * (0.55 * noise1(t * 2.7, seed) + 0.3 * noise1(t * 6.1, seed + 1) + 0.15 * noise1(t * 13.3, seed + 2));
        // In a dome a light has its place in the room.
        if (dome) return { pos: placeIn(dome, az(t), alt(t), out(t)), power: power(t) * on * fl, color: linHex(p.color || "#ffb060"), casts: p.casts, glow: p.glow, shine: shine(t) * on * fl };
        const [wx, wy] = toWorld(L, px(t), py(t));
        return { pos: [wx, wy, pz(t) / 1000], power: power(t) * on * fl, color: linHex(p.color || "#ffb060") };
      });
      return {
        keyDir: lightDir(kaz(t), kel(t)), keyCol,
        fillDir: lightDir(f.az, f.el), fillCol: f.color.map((v) => v * fp(t)),
        sky: lt.sky || [0.1, 0.11, 0.13], ground: lt.ground || [0.02, 0.02, 0.02],
        exposure: ev(t), points
      };
    });
  }
  const mixRig = (a, b, u) => {
    const m = (x, y) => x.map((v, i) => lerp(v, y[i], u));
    // Point lights are not mixed: the outgoing scene's fade out and the incoming's in.
    const points = a.points.map((p) => Object.assign({}, p, { power: p.power * (1 - u) }))
      .concat(b.points.map((p) => Object.assign({}, p, { power: p.power * u })))
      .sort((x, y) => y.power - x.power).slice(0, 4);
    return {
      keyDir: v3lerpNorm(a.keyDir, b.keyDir, u), keyCol: m(a.keyCol, b.keyCol), fillDir: v3lerpNorm(a.fillDir, b.fillDir, u), fillCol: m(a.fillCol, b.fillCol),
      sky: m(a.sky, b.sky), ground: m(a.ground, b.ground), exposure: lerp(a.exposure, b.exposure, u), points
    };
  };
  function rigAt(t) {
    if (film.table.light) return rigFns.get(live[0])(t);
    const B = blendAt(t);
    const b = rigFns.get(B.to)(t);
    if (B.u >= 1) return b;
    return mixRig(rigFns.get(B.from)(t), b, B.u);
  }
  // The film's own light: [[t, fade], ...], for the dark at the start, the wreck, the end.
  const fade = keyed(film.table.look, 1);
  const bloom = keyed(film.table.bloom?.power, 0);
  function lookAt(t) {
    const r = rigAt(t);
    return { exposure: Math.pow(2, r.exposure), fade: clamp01(fade(t)), ca: 0.0015, bloom: bloom(t), bloomFloor: film.table.bloom?.floor ?? 1 };
  }
  function layersAt(t) {
    return film.layers.filter((L) => t >= L.first && t <= L.last).sort((a, b) => a.scene.index - b.scene.index);
  }
  return { cameraAt, rigAt, lookAt, layersAt, ownerAt, dome };
}

function v3lerpNorm(a, b, u) {
  const v = [lerp(a[0], b[0], u), lerp(a[1], b[1], u), lerp(a[2], b[2], u)];
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}
