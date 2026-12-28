// What a picture is made of. A picture is cut into pieces that each have a place, a direction,
// a colour, and a life in time, and the medium is the body those pieces take: a stone, a
// stroke of oil, a stitch of thread, a sequin, a scrap of paper, or a point of light. Stone is
// the medium of any picture that names none, and is drawn by its own programs, so it never
// changes with what is here.
//
// A picture sets config.medium, and any of its regions may set its own medium: a name, or
// { kind, length, width } with the length and width counted in the region's stone size.
export const MEDIA = { stone: 0, paint: 1, thread: 2, sequin: 3, paper: 4, light: 5 };

// The shape each medium takes, in stone sizes: its length along the course and its width
// across it. `lift` is the height, in millimetres, its pieces are stacked through.
const SHAPES = {
  paint: { length: 5.2, width: 1.7, lift: 2.6 },
  thread: { length: 5.5, width: 1.15, lift: 1.6 },
  sequin: { length: 1.55, width: 1.55, lift: 1.4 },
  paper: { length: 4.6, width: 3.3, lift: 7 },
  light: { length: 1, width: 1, lift: 14 }
};
const round = (kind) => kind === "sequin" || kind === "light";

export function mediumOf(pic, region) {
  const m = region.medium ?? pic.cfg.medium ?? "stone";
  const set = typeof m === "string" ? { kind: m } : m;
  if (!(set.kind in MEDIA)) throw new Error(`${pic.path}: no medium ${set.kind}; choose ${Object.keys(MEDIA).join(", ")}.`);
  return set.kind === "stone" ? null : { ...SHAPES[set.kind], ...set, code: MEDIA[set.kind] };
}

const luma = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

// Gives every piece of a picture that is not stone its body: how far it runs before and after
// its middle along its course, stopping where the course does, and how the course bends there.
export function shapeMedia(pic, tiles) {
  const media = pic.regions.map((r) => (r ? mediumOf(pic, r) : null));
  if (!media.some(Boolean)) return;
  const courses = new Map();
  for (const t of tiles) {
    const m = media[t.L];
    if (!m) continue;
    t.medium = m.code;
    const key = `${t.arrival || ""}:${t.plane || ""}:${t.line}:${t.L}`;
    if (!courses.has(key)) courses.set(key, []);
    courses.get(key).push(t);
  }
  for (const course of courses.values()) {
    course.sort((a, b) => a.arc - b.arc);
    const first = course[0], last = course[course.length - 1];
    course.forEach((t, i) => {
      const m = media[t.L], h1 = (t.seed * 57.31) % 1, h2 = (t.seed * 23.17) % 1, h3 = (t.seed * 91.7) % 1;
      const p = course[Math.max(0, i - 1)], q = course[Math.min(course.length - 1, i + 1)];
      let turn = q.ang - p.ang;
      turn = Math.atan2(Math.sin(turn), Math.cos(turn));
      let w = (t.b * m.width * (0.85 + 0.3 * h1)) / 2, half = (t.b * m.length * (0.75 + 0.5 * h2)) / 2;
      if (m.kind === "light") w = half = t.b * m.width * (0.14 + 0.75 * Math.sqrt(luma(t.lin2))) * (0.75 + 0.5 * h1);
      const flat = round(m.kind);
      const back = flat ? half : Math.min(half, t.arc - first.arc + 0.5 * first.a), on = flat ? half : Math.min(half, last.arc - t.arc + 0.5 * last.a);
      const bend = flat || t.line < 0 || q.arc - p.arc < 1e-3 ? 0 : turn / (q.arc - p.arc);
      const most = 1.1 / Math.max(back + on, 1e-3);
      // A piece on a course too short for it is a dab, still longer than it is wide.
      const least = flat ? half : m.kind === "paper" ? w : w * 1.5;
      if (t.line < 0 || course.length < 3) w *= flat ? 1 : 0.8;
      t.body = {
        back: Math.max(back, least), on: Math.max(on, least), w,
        // How fast its pieces travel along their courses, in millimetres a second.
        drift: m.kind === "paper" || m.kind === "sequin" ? 0 : (pic.regions[t.L].drift ?? 0) * (0.7 + 0.6 * h2), bend: Math.max(-most, Math.min(most, bend)),
        // Later regions lie over earlier ones, as they are drawn.
        lift: (t.line < 0 ? 0 : 0.4) + m.lift * (0.45 * h3 + 0.55 * (t.L / pic.regions.length))
      };
      // Paint and thread are mixed from the drawing's own colour as well as from the tray.
      const own = m.kind === "paint" ? 0.45 : m.kind === "thread" ? 0.25 : 0;
      if (own) t.lin2 = t.lin2.map((v, k) => v * (1 - own) + t.lin[k] * own);
    });
  }
}

// The four corners of a piece in metres about its middle, counter-clockwise with y up; the
// shader reads its axis and reach back from them.
export function bodyCorners(t) {
  const { back, on, w } = t.body, c = Math.cos(t.ang), s = -Math.sin(t.ang);
  return [[-back, -w], [on, -w], [on, w], [-back, w]].map(([u, v]) => [(u * c - v * s) / 1000, (u * s + v * c) / 1000]);
}

// Shared by the picture pass and the shadow pass, so a piece's shade has its own outline.
export const BODY_GLSL = `
float bh(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
float bn(float x, float s) {
  float i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(bh(i + s * 91.0), bh(i + 1.0 + s * 91.0), f);
}
// p: along from its start (0 to 1) and across (-1 to 1); size: its length and half width, in
// metres. False where the piece has no body.
bool bodyAt(int kind, vec2 p, vec2 size, float seed, float grown) {
  if (abs(p.y) > 1.0 || p.x < 0.0 || p.x > 1.0) return false;
  float r = size.x / size.y;
  if (kind == 1) {
    float edge = 0.98 - 0.2 * bn(p.x * r * 1.7, seed + (p.y > 0.0 ? 3.0 : 0.0));
    if (abs(p.y) > edge) return false;
    // The brush sets down round and lifts off dry, hair by hair.
    float x = p.x * r;
    if (x < 1.0 - sqrt(max(0.0, 1.0 - p.y * p.y))) return false;
    float hair = bn(p.y * 9.0 + 20.0, seed), fine = bn(p.y * 23.0 + 50.0, seed);
    return p.x < grown * (1.0 - min(0.5, 1.6 / r) * (0.65 * hair + 0.35 * fine));
  }
  if (kind == 2) {
    float end = min(p.x, 1.0 - p.x) * r;
    return abs(p.y) < min(1.0, 0.45 + end * 0.7) && p.x < grown;
  }
  if (kind == 3) {
    vec2 q = vec2(p.x * 2.0 - 1.0, p.y);
    return dot(q, q) < 1.0 && length(q - vec2(-0.62, 0.0)) > 0.13;
  }
  if (kind == 4) {
    float tear = 0.12 * bn(p.x * r * 5.0, seed + (p.y > 0.0 ? 3.0 : 0.0)) + 0.05 * bn(p.x * r * 19.0, seed + 7.0);
    float ends = 0.25 * bn(p.y * 3.0 + 9.0, seed + (p.x > 0.5 ? 5.0 : 1.0));
    return abs(p.y) < 0.98 - tear - 0.12 * abs(p.x - 0.5) && min(p.x, 1.0 - p.x) * r > ends;
  }
  vec2 q = vec2(p.x * 2.0 - 1.0, p.y);
  return dot(q, q) < 1.0;
}
`;
