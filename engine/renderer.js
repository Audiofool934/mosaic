// WebGL2: bevelled stones as one merged mesh per layer, reading their data from a
// float texture; a key light with shadows, a fill, and up to four point lights;
// a procedural lime bed with the sinopia drawn on it; four jittered subframes of
// motion blur; thin-lens depth of field; AgX. Grown from piece/odyssey-lantern.
import { BOARD_STRIDE, FOCI, PLANES, frontAt, glowsAt, loweredAt, posesAt } from "./boards.js";
import { BODY_GLSL } from "./media.js";
import { meets, wallAt } from "./dome.js";
import { clamp, halton, invert, lookAt, mat4Mul, monotone, ortho, perspective, v3norm, xform } from "./util.js";

// Per stone, ten RGBA32F texels:
//   A: x, y (world, m), T (seat time), seed
//   B: corner 0 xy, corner 1 xy (world-oriented, relative to the centre, m)
//   C: corner 2 xy, corner 3 xy
//   D: linear rgb, material
//   E: thickness, bevel, tilt x, tilt y
//   F: emission, seated lift, drop height, fall duration
//   G: U (lift-off time), exit angle, exit speed, entry angle (>= 100 drops straight down), or,
//      for a stone that flies in from the film's light, the height it sets out from (m)
//   H: flight source x, y (world, m), launch time (before T: the stone flies in from the source), turn at launch
//   I: source linear rgb, source emission
//   J: ignition time, extinction time, glint amplitude, flags * 10 + exit duration
export const TEXELS = 10;
// A picture that does not rise, and flights of the usual height from the wall.
const NO_RISE = [0, 0, 0, 0], NO_FLY = [1, 0], NO_SHIFT = [0, 0];
const DRAWN = [0, 0, 0, 1];
// How far a picture that moves over the wall has slid at t, in world metres: smoothly through
// its keys, and at rest before the first and after the last.
function shiftAt(layer, t) {
  if (!layer.move) return NO_SHIFT;
  const keys = layer.move;
  layer.slide ??= [monotone(keys.map((k) => [k[0], k[1]]), 0), monotone(keys.map((k) => [k[0], k[2]]), 0)];
  const u = Math.min(keys.at(-1)[0], Math.max(keys[0][0], t));
  return [layer.slide[0](u), layer.slide[1](u)];
}
export const PER_ROW = 256;
export const FLAG_TYPE = 1;
// A stone of a region set still: it never answers the pointer, as a frame round a picture.
export const FLAG_STILL = 2;
// A piece on a plane that throws no shade on what lies behind it.
export const FLAG_SHADELESS = 4;
// The plane a piece is on, counted from 1, in the flags above the others.
export const FLAG_PLANE = 8;
export const POINTS = 4;
// The pointer's recent path: TRAIL samples, TRAIL_STEP seconds apart, newest first,
// long enough for the slowest stone's spring to come to rest.
export const TRAIL = 24;
export const TRAIL_STEP = 0.025;
// Each stone's spring under the pointer: natural frequency (rad/s), damping ratio, and
// how far each stone's own frequency strays from it.
const SPRING = { omega: 16, zeta: 0.55, spread: 0.15 };
// Insets, squares a picture sets into the wall whose stones answer the pointer on their own:
// how many within reach of the pointer a frame keeps, and the radius of an inset's curl, as a
// share of its shorter side.
export const INSETS = 16;
export const INSET_REACH = 0.3;

// A wall can be bent into a dome (the project's dome). Every stone, light and shadow is still
// worked out on the flat wall, and only then is the space in front of the wall mapped into the
// inside of a sphere, by a reflection in the wall and an inversion about the point opposite the
// crown. That map keeps every angle, so each stone keeps its shape and its bevels, a stone that
// hovers off the wall hovers inside the dome, and a flight between two places arcs across the
// room. uDome is the crown on the wall (world xy), the dome's radius (m), and how far the wall
// reaches from the crown (m), or 0 for a flat wall, which these leave exactly as it is.
const DOME_GLSL = `
uniform vec4 uDome;
vec3 roomAt(vec3 p) {
  if (uDome.w <= 0.0) return p;
  vec3 d = vec3(p.xy - uDome.xy, -p.z - 2.0 * uDome.z);
  return vec3(uDome.xy, 2.0 * uDome.z) + d * (4.0 * uDome.z * uDome.z / dot(d, d));
}
// A direction in the room, as the flat wall has it at p.
vec3 wallward(vec3 p, vec3 v) {
  if (uDome.w <= 0.0) return v;
  vec3 n = normalize(vec3(p.xy - uDome.xy, -p.z - 2.0 * uDome.z));
  v -= 2.0 * dot(n, v) * n;
  return vec3(v.xy, -v.z);
}
`;

const GLSL_COMMON = `
// Hash without Sine: David Hoskins, via David A Roberts MIT port.
// https://gist.github.com/davidar/5f9677a0ccfbd63d7a8657ad9af3a856
// See THIRD_PARTY_NOTICES.md.
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
vec3 noised(vec2 x) {
  vec2 i = floor(x);
  vec2 f = fract(x);
  vec2 u = f * f * (3.0 - 2.0 * f);
  vec2 du = 6.0 * f * (1.0 - f);
  float a = hash12(i);
  float b = hash12(i + vec2(1.0, 0.0));
  float c = hash12(i + vec2(0.0, 1.0));
  float d = hash12(i + vec2(1.0, 1.0));
  // Interpolate each horizontal pair, then vertically. Differentiate those
  // two linear interpolations with the cubic easing chain rule.
  float lower = mix(a, b, u.x);
  float upper = mix(c, d, u.x);
  float dx = mix(b - a, d - c, u.y) * du.x;
  float dy = (upper - lower) * du.y;
  return vec3(mix(lower, upper, u.y), dx, dy);
}
float fbm3(vec2 p) {
  float s = 0.0;
  float a = 0.5;
  for (int i = 0; i < 3; i++) {
    s += a * noised(p).x;
    p = p * 2.03 + vec2(17.1, 9.7);
    a *= 0.5;
  }
  return s;
}
const float PI = 3.14159265;
uniform vec3 uEye;
uniform vec3 uKeyDir;
uniform vec3 uKeyCol;
uniform vec3 uFillDir;
uniform vec3 uFillCol;
uniform vec4 uPt[${POINTS}];
uniform vec3 uPtCol[${POINTS}];
// A lamp held over the wall: its position and power, and its colour and the cosine of its
// cone's half angle. It is off while its power is zero.
uniform vec4 uLamp;
uniform vec4 uLampCol;
uniform vec3 uSky;
uniform vec3 uGround;
uniform highp sampler2DShadow uKeySh;
uniform mat4 uKeyM;
uniform vec2 uKeyTx;
uniform float uSpin;
${DOME_GLSL}
const vec2 PD[4] = vec2[4](vec2(0.33, 0.33), vec2(-0.86, 0.42), vec2(0.42, -0.86), vec2(-0.18, -0.18));
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
float pcf(highp sampler2DShadow sm, vec3 s, float r) {
  float a = (ign(gl_FragCoord.xy) + uSpin) * 6.2832;
  mat2 rot = mat2(cos(a), sin(a), -sin(a), cos(a));
  float acc = 0.0;
  for (int i = 0; i < 4; i++) acc += texture(sm, vec3(s.xy + rot * PD[i] * r, s.z));
  return acc * 0.25;
}
float shadowKey(vec3 P, vec3 N) {
  vec4 q = uKeyM * vec4(P + N * uKeyTx.y, 1.0);
  vec3 s = q.xyz * 0.5 + 0.5;
  if (s.x < 0.0 || s.y < 0.0 || s.x > 1.0 || s.y > 1.0 || s.z > 1.0) return 1.0;
  return pcf(uKeySh, s - vec3(0.0, 0.0, 0.0004), uKeyTx.x);
}
// The shadows of a light that stands near the wall. A stone's top is carried along the light's
// ray to the wall, so the map lies on the wall in view, as sharp in one place as in another, and
// holds how high off the wall the highest stone on each ray is. uCast is the light over the flat
// wall, and 1 if it throws shadows; uCastM takes the wall in view to the map; uCastTop is the
// height the map reaches.
uniform highp sampler2DShadow uCastSh;
uniform vec4 uCast;
uniform vec4 uCastM;
uniform vec3 uCastTx;
float shadowCast(vec3 P, vec3 N) {
  if (uCast.w < 0.5) return 1.0;
  vec3 p = P + N * uCastTx.y;
  float z = clamp(p.z, 0.0, 0.92 * uCast.z);
  vec2 q = uCast.xy + (p.xy - uCast.xy) * uCast.z / (uCast.z - z);
  vec2 s = (q - uCastM.xy) * uCastM.zw;
  if (s.x < 0.0 || s.y < 0.0 || s.x > 1.0 || s.y > 1.0) return 1.0;
  return pcf(uCastSh, vec3(s, 1.0 - z / uCastTx.z - 0.0006), uCastTx.x);
}
vec3 brdf(vec3 N, vec3 V, vec3 L, vec3 albedo, float metal, float rough, vec3 F0, float wrap) {
  vec3 H = normalize(L + V);
  float NdLr = dot(N, L);
  float NdL = max(NdLr, 0.0);
  float NdV = max(dot(N, V), 1e-3);
  float NdH = max(dot(N, H), 0.0);
  float VdH = max(dot(V, H), 0.0);
  float a = rough * rough;
  float a2 = a * a;
  float dd = NdH * NdH * (a2 - 1.0) + 1.0;
  float D = a2 / (PI * dd * dd);
  float k = (rough + 1.0) * (rough + 1.0) / 8.0;
  float G = (NdL / (NdL * (1.0 - k) + k)) * (NdV / (NdV * (1.0 - k) + k));
  vec3 F = F0 + (1.0 - F0) * pow(1.0 - VdH, 5.0);
  vec3 spec = D * G * F / max(4.0 * NdL * NdV, 1e-4);
  float diffL = max((NdLr + wrap) / (1.0 + wrap), 0.0);
  vec3 diff = (1.0 - F) * (1.0 - metal) * albedo / PI * diffL;
  return diff + spec * NdL;
}
vec3 shade(vec3 P, vec3 N, vec3 V, vec3 albedo, float metal, float rough, vec3 F0, float ao, float wrap, float sideAo) {
  vec3 col = vec3(0.0);
  float hemi = N.z * 0.5 + 0.5;
  col += (1.0 - metal) * albedo * mix(uGround, uSky, hemi) * ao;
  vec3 R = reflect(-V, N);
  float gloss = 1.0 - rough;
  vec3 env = mix(uGround * 0.6, uSky * 1.25, smoothstep(-0.25, 0.9, R.z));
  env += uKeyCol * 0.5 * pow(max(dot(R, uKeyDir), 0.0), mix(6.0, 90.0, gloss * gloss));
  env += uFillCol * 0.35 * pow(max(dot(R, uFillDir), 0.0), mix(4.0, 40.0, gloss * gloss));
  float fres = pow(1.0 - max(dot(N, V), 0.0), 5.0);
  vec3 Fe = F0 + (max(vec3(gloss), F0) - F0) * fres;
  col += env * Fe * ao * sideAo;
  float sk = shadowKey(P, N);
  col += brdf(N, V, uKeyDir, albedo, metal, rough, F0, wrap) * uKeyCol * sk * sideAo;
  col += brdf(N, V, uFillDir, albedo, metal, min(rough + 0.15, 1.0), F0, wrap + 0.3) * uFillCol * ao * sideAo;
  // Fire, lamps, and the eye: point lights that rake the stones, with the soft bounce
  // they throw around a dark room.
  vec3 at = roomAt(P);
  for (int i = 0; i < ${POINTS}; i++) {
    if (uPt[i].w <= 0.0) continue;
    vec3 Lv = wallward(P, uPt[i].xyz - at);
    float d2 = dot(Lv, Lv);
    vec3 L = Lv * inversesqrt(d2);
    vec3 c = uPtCol[i] * uPt[i].w;
    float shade = i == 0 ? shadowCast(P, N) : 1.0;
    col += brdf(N, V, L, albedo, metal, clamp(rough + 0.012 / sqrt(d2), 0.0, 1.0), F0, wrap) * c / (d2 + 0.0006) * sideAo * shade;
    col += (1.0 - metal) * albedo * c * (0.11 / (d2 + 0.005)) * (0.6 + 0.4 * hemi) * ao * sideAo;
    // In a dome gold sees the lit stones round the light as well as the light.
    if (uDome.w > 0.0) col += metal * F0 * c * (0.3 / (d2 + 0.02)) * pow(0.5 + 0.5 * dot(R, L), 4.0) * ao * sideAo;
  }
  // The lamp shines straight down in a cone with a soft edge, and polished stones mirror it.
  if (uLamp.w > 0.0) {
    vec3 Lv = uLamp.xyz - P;
    float d2 = dot(Lv, Lv);
    vec3 L = Lv * inversesqrt(d2);
    float cone = smoothstep(uLampCol.w, mix(uLampCol.w, 1.0, 0.55), L.z);
    vec3 c = uLampCol.rgb * uLamp.w * cone;
    col += brdf(N, V, L, albedo, metal, rough, F0, wrap) * c / (d2 + 0.0006) * sideAo;
    col += (1.0 - metal) * albedo * c * (0.05 / (d2 + 0.005)) * ao * sideAo;
  }
  return col;
}
`;

// The pointer's recent path, as the stones answer it. The stones and the mortar under them
// read the same motion.
// A rise: every seated stone of a picture lifts off the wall together, `rise.z` metres, over
// the times rise.x to rise.y, each starting a touch earlier or later by its seed but all
// risen by the end, and hovers there until it flies. A settle is the same the other way: the
// stones of a picture that flew in land hovering, and come down onto the wall together over
// its times.
const RISE = `
float rising(vec4 rise, float t, float seed) {
  float d = fract(seed * 7.31) * 0.4 * (rise.y - rise.x);
  return rise.z > 0.0 ? smoothstep(rise.x + d, rise.y - 0.4 * (rise.y - rise.x) + d, t) : 0.0;
}
// How far a stone hovers off the wall, in metres.
float hovering(vec4 rise, vec4 settle, float t, float seed) {
  float h = rise.z * rising(rise, t, seed);
  return settle.z > 0.0 ? max(h, settle.z * (1.0 - rising(settle, t, seed))) : h;
}
// The same, as a share of the highest it goes.
float risen(vec4 rise, vec4 settle, float t, float seed) {
  float top = max(rise.z, settle.z);
  return top > 0.0 ? hovering(rise, settle, t, seed) / top : 0.0;
}
`;

const POINTER_CURL = `
// Cull centre xy and cull radius of the trail, and the curl radius (m); no input culls everything.
uniform vec4 uPointer;
// Wall xy and strength of each trail sample (k + 0.5) * TRAIL_STEP seconds ago, and the
// inset it belongs to, counted from 1, or 0 for none (markTrail).
uniform vec4 uTrail[${TRAIL}];
// The insets within reach of the pointer, as wall x0, y0, x1, y1 (m), and how many there are.
uniform vec4 uInset[${INSETS}];
uniform int uInsets;
// The inset a point of the wall is in, counted from 1, or 0 for none.
int insetAt(vec2 p) {
  for (int i = 0; i < ${INSETS}; i++) {
    if (i >= uInsets) break;
    vec4 r = uInset[i];
    if (p.x >= r.x && p.x <= r.z && p.y >= r.y && p.y <= r.w) return i + 1;
  }
  return 0;
}
// How far a stone the pointer lifts has left its bed, from 0 to 1. Its bed shows bare by
// as much, and its shadow is gone by the time it is fully up.
float curlBare(float lift) { return smoothstep(0.03, 0.5, lift); }
// How the pointer's recent path moves the stone seated at seat: its sideways shift and its
// turn, both still to be scaled by radius, its lift as a share of the full curl, and the
// radius of the curl it answers. Each stone answers the path as a damped spring of its own,
// so it rises under the hand, trails it, and rocks back into the mortar once the hand has
// passed. A resting pointer holds the plain curl. A stone set in an inset answers only the
// stretch of the path that belongs to its inset, in a curl sized to the inset (insetRadius),
// and any other stone only the stretch clear of every inset, so an inset moves on its own.
bool pointerCurl(vec2 seat, float seed, out vec2 shift, out vec3 turn, out float lift, out float radius) {
  shift = vec2(0.0);
  turn = vec3(0.0);
  lift = 0.0;
  radius = uPointer.w;
  if (uPointer.z <= 0.0 || distance(seat, uPointer.xy) >= uPointer.z) return false;
  int inset = insetAt(seat);
  if (inset > 0) {
    vec4 r = uInset[inset - 1];
    radius = min(radius, ${INSET_REACH.toFixed(3)} * min(r.z - r.x, r.w - r.y));
  }
  float w0 = ${SPRING.omega.toFixed(3)} * (1.0 + ${SPRING.spread.toFixed(3)} * (2.0 * fract(seed * 71.3) - 1.0));
  float ed = exp(-${SPRING.zeta.toFixed(3)} * w0 * ${TRAIL_STEP});
  float wd = ${Math.sqrt(1 - SPRING.zeta ** 2).toFixed(4)} * w0 * ${TRAIL_STEP};
  vec2 turnStep = vec2(cos(wd), sin(wd));
  // The spring's impulse response at each sample's age, stepped by recurrence.
  float env = sqrt(ed);
  vec2 phase = vec2(cos(0.5 * wd), sin(0.5 * wd));
  float norm = 0.0;
  for (int k = 0; k < ${TRAIL}; k++) {
    float g = env * phase.y;
    norm += g;
    env *= ed;
    phase = vec2(phase.x * turnStep.x - phase.y * turnStep.y, phase.x * turnStep.y + phase.y * turnStep.x);
    vec4 s = uTrail[k];
    if (int(s.w + 0.5) != inset) continue;
    vec2 delta = seat - s.xy;
    float d = length(delta);
    float q = clamp(1.0 - d / radius, 0.0, 1.0);
    float weight = q * q * (3.0 - 2.0 * q) * s.z * g;
    if (weight == 0.0) continue;
    vec2 tangent = vec2(-delta.y, delta.x) / max(d, radius * 0.15);
    shift += tangent * weight;
    turn += normalize(vec3(tangent.y, -tangent.x, 0.25)) * weight;
    lift += weight;
  }
  shift /= norm;
  turn /= norm;
  lift /= norm;
  return true;
}
`;

// Where a stone is, and how it is turned, at uTime.
const STONE_POSE = `
uniform highp sampler2D uInst;
uniform mat4 uVP;
uniform float uTime;
uniform vec4 uRipple;
uniform float uFlicker;
// This picture's rise, if it lifts off before flying on to the next, and its own flights:
// how high they arc, as a share of the usual, and how high they set out from, in metres.
uniform vec4 uRise;
uniform vec4 uSettle;
// Where the stones that leave are drawn to, in front of the wall, and 1; or 0 for the ones that
// are swept off along it.
uniform vec4 uGather;
uniform vec2 uFly;
// How far this picture has slid over the wall, if it moves.
uniform vec2 uShift;
${RISE}
${POINTER_CURL}
${DOME_GLSL}
vec4 iA;
vec4 iB;
vec4 iC;
vec4 iD;
vec4 iE;
vec4 iF;
vec4 iG;
vec4 iH;
vec4 iI;
vec4 iJ;
void fetchStone(uint id) {
  ivec2 b = ivec2(int(id % ${PER_ROW}u) * ${TEXELS}, int(id / ${PER_ROW}u));
  iA = texelFetch(uInst, b, 0);
  iB = texelFetch(uInst, b + ivec2(1, 0), 0);
  iC = texelFetch(uInst, b + ivec2(2, 0), 0);
  iD = texelFetch(uInst, b + ivec2(3, 0), 0);
  iE = texelFetch(uInst, b + ivec2(4, 0), 0);
  iF = texelFetch(uInst, b + ivec2(5, 0), 0);
  iG = texelFetch(uInst, b + ivec2(6, 0), 0);
  iH = texelFetch(uInst, b + ivec2(7, 0), 0);
  iI = texelFetch(uInst, b + ivec2(8, 0), 0);
  iJ = texelFetch(uInst, b + ivec2(9, 0), 0);
}
mat3 rotAxis(vec3 a, float ang) {
  float c = cos(ang);
  float s = sin(ang);
  float t = 1.0 - c;
  return mat3(t * a.x * a.x + c, t * a.x * a.y + s * a.z, t * a.x * a.z - s * a.y,
              t * a.x * a.y - s * a.z, t * a.y * a.y + c, t * a.y * a.z + s * a.x,
              t * a.x * a.z + s * a.y, t * a.y * a.z - s * a.x, t * a.z * a.z + c);
}
#ifdef MEDIA
// Where the wall and each board stand.
uniform mat4 uPlanes[${PLANES}];
uniform float uGlow[${PLANES}];
#endif
float stoneFlags() { return floor(iJ.w / 10.0); }
float exitDur() { return iJ.w - 10.0 * floor(iJ.w / 10.0); }
bool flies() { return iH.z < iA.z - 1e-4; }
bool stoneHidden() {
  float appear = flies() ? iH.z : iA.z - iF.w;
  if (uTime < appear) return true;
  if (uTime > iG.x + exitDur()) return true;
  // A stone that sits on its own seat, or falls onto it, can be culled off screen.
  if (uTime < iG.x && !(flies() && uTime < iA.z)) {
#ifdef MEDIA
    vec4 cc = uVP * vec4(roomAt((uPlanes[int(iJ.w / ${(10 * FLAG_PLANE).toFixed(1)})] * vec4(iA.xy + uShift, iF.y, 1.0)).xyz), 1.0);
#else
    vec4 cc = uVP * vec4(roomAt(vec3(iA.xy + uShift, 0.0)), 1.0);
#endif
    if (cc.w > 0.0) {
      float m = cc.w * 1.25 + 0.05;
      if (abs(cc.x) > m || abs(cc.y) > m) return true;
    }
  }
  return false;
}
// Arrival: dropped from h0 above the seat, thrown in along the bed from one side, or
// flown in from another picture's stone along an arc toward the lens; then rocked into
// the mortar by a damped spring (omega 36, zeta 0.4). Letters seat without overshoot.
// Departure: popped out of the mortar and swept off along the exit angle, turning.
// flight is the share of a flight done, and 1 for a stone that is not flying; bare is how far
// the pointer has lifted it off its bed (curlBare).
void stonePose(out mat3 R, out vec3 off, out float flight, out float bare) {
  float T = iA.z;
  float seed = iA.w;
  float fall = iF.w;
  float thick = iE.x;
  bool letter = mod(stoneFlags(), 2.0) > 0.5;
  bool still = mod(floor(stoneFlags() / 2.0), 2.0) > 0.5;
  vec2 tilt = iE.zw;
#ifdef MEDIA
  if (tilt.y > 8.0) tilt = vec2(0.0);
#endif
  // Water: the stone rocks with a wave that runs across the wall, so the glint travels.
  if (iJ.z > 0.0) {
    float ph = dot(uRipple.xy, iA.xy) * uRipple.z - uRipple.w * uTime + seed * 1.7;
    tilt += iJ.z * vec2(sin(ph), 0.6 * cos(ph * 0.83 + seed * 4.0));
  }
  R = rotAxis(vec3(1.0, 0.0, 0.0), tilt.x) * rotAxis(vec3(0.0, 1.0, 0.0), tilt.y);
  off = vec3(iA.xy, iF.y - 0.5 * thick);
  flight = 1.0;
  float h0 = iF.z;
  float h1 = fract(seed * 91.37);
  float h2 = fract(seed * 47.11);
  float h3 = fract(seed * 13.91);
  vec3 axis = normalize(vec3(cos(h1 * 6.2832), sin(h1 * 6.2832), (h2 - 0.5) * 0.7));
  float spin = letter ? 0.0 : (0.7 + 1.5 * h3) * (h2 > 0.5 ? 1.0 : -1.0);
  float resid = letter ? 0.0 : 0.07 + 0.07 * h2;
  if (uTime < T) {
    if (flies()) {
      float L = iH.z;
      float s = clamp((uTime - L) / (T - L), 0.0, 1.0);
      flight = s;
      float e = s * s * (3.0 - 2.0 * s);
      vec2 src = iH.xy;
      float dist = length(iA.xy - src);
      float arc = clamp(0.3 * dist, 0.012, 0.55) * (0.6 + 0.8 * h1) * uFly.x;
      off.xy = mix(src, iA.xy, e);
      off.z += arc * sin(3.14159265 * s);
      // Set out from the height the stones rose to, or from the light's own, and land at the
      // height they settle from. A stream out of the light swirls as it opens.
      bool lit = iG.w < 100.0;
      off.z += (lit ? iG.w : uFly.y) * (1.0 - e) + uSettle.z * e;
      if (lit) {
        vec2 dir = iA.xy - src;
        off.xy += vec2(-dir.y, dir.x) * sin(3.14159265 * s) * (0.55 * (h3 - 0.35)) + dist * 0.12 * sin(6.2831853 * s) * vec2(cos(h2 * 6.2832), sin(h2 * 6.2832));
      }
      float turn = iH.w;
#ifdef MEDIA
      if (turn > 5.0) {
        float tens = floor((turn + 5.0) / 10.0);
        turn -= 10.0 * tens;
        off.z += ((tens - 1.0) / 1000.0 - iF.y) * (1.0 - e);
      }
#endif
      R = rotAxis(vec3(0.0, 0.0, 1.0), turn * (1.0 - e)) * rotAxis(axis, spin * 2.4 * sin(3.14159265 * s) + resid * e) * R;
      if (lit) R *= 0.08 + 0.92 * smoothstep(0.0, 0.3, s);
    } else {
      float s = clamp((uTime - (T - fall)) / fall, 0.0, 1.0);
      float u = 1.0 - s;
      if (iG.w < 100.0) {
        vec2 d = vec2(cos(iG.w), sin(iG.w));
        off.xy += d * h0 * 2.2 * u * u;
        off.z += h0 * 0.6 * (1.0 - s * s);
      } else {
        off.z += h0 * (1.0 - s * s);
        off.xy += vec2(cos(h3 * 6.2832 + 1.0), sin(h3 * 6.2832 + 1.0)) * h0 * 0.16 * u * u;
      }
      R = rotAxis(axis, resid + spin * u * u) * R;
    }
  } else if (uTime < iG.x) {
    float tt = uTime - T;
    float w0 = 36.0;
    float zeta = 0.4;
    float wd = w0 * sqrt(1.0 - zeta * zeta);
    float env = exp(-zeta * w0 * tt);
    if (!letter) off.z -= 0.0006 * env * sin(wd * tt);
    R = rotAxis(axis, resid * env * cos(wd * tt)) * R;
    // A risen stone hovers a little askew, each its own way, and comes level again just
    // before it flies, so its flight sets out from where it hovered.
    float up = risen(uRise, uSettle, uTime, seed);
    off.z += hovering(uRise, uSettle, uTime, seed);
    if (up > 0.0) R = rotAxis(axis, 0.42 * (h2 - 0.5) * up * (1.0 - smoothstep(iG.x - 0.12, iG.x, uTime))) * R;
  } else if (uGather.w > 0.5) {
    // Drawn back into the light: it works loose, hangs over its bed, and is then swept up in
    // a whirl that tightens as it nears.
    float s = clamp((uTime - iG.x) / max(exitDur(), 1e-3), 0.0, 1.0);
    float e = s * s * s * (0.35 + 0.65 * s);
    float loose = smoothstep(0.0, 0.45, s);
    vec2 arm = (iA.xy - uGather.xy) * (1.0 - e);
    float turn = (0.5 + 1.5 * h1) * s * s;
    off.xy = uGather.xy + mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * arm;
    off.z = mix(off.z + (0.02 + 0.09 * h3) * loose, uGather.z, e) + uGather.z * h2 * h2 * 1.1 * sin(3.14159265 * e);
    R = rotAxis(axis, (spin == 0.0 ? 1.2 : spin) * (0.7 * loose + 7.0 * s * s)) * R * (1.0 - 0.92 * smoothstep(0.8, 1.0, s));
  } else {
    float tt = uTime - iG.x;
    off.z += hovering(uRise, uSettle, iG.x, seed);
    vec2 d = vec2(cos(iG.y), sin(iG.y));
    float v = iG.z * (0.8 + 0.4 * h1);
    off.z += 0.006 * (1.0 - exp(-tt / 0.03)) + v * 0.55 * tt;
    off.xy += d * (v * tt + 2.6 * v * tt * tt);
    R = rotAxis(axis, (spin == 0.0 ? 1.2 : spin) * (tt * 9.0 + tt * tt * 14.0)) * R;
  }
  // A bounded curl around the pointer. The shadow pass shares this pose.
  vec2 shift;
  vec3 turn;
  float lift;
  float radius;
  bare = 0.0;
  if (!still && uTime >= T && uTime < iG.x && pointerCurl(iA.xy, seed, shift, turn, lift, radius)) {
    bare = curlBare(lift);
    off.xy += shift * radius * 0.12;
    // The rebound rocks the stone; the mortar keeps it from sinking more than half a millimetre.
    off.z += radius * 0.085 * max(lift, -0.02);
    float a = length(turn);
    if (a > 1e-6) R = rotAxis(turn / a, 0.32 * a) * R;
  }
  off.xy += uShift;
}
// Lit smalti: on from its ignition, out at its extinction, flickering on seeded
// noise; a laid stone glows as it lands, and a flying one carries its source's light.
float stoneEmission(float flight) {
  float on = smoothstep(iJ.x, iJ.x + 0.3, uTime) * (1.0 - smoothstep(iJ.y, iJ.y + 0.25, uTime));
  float fl = 1.0 + uFlicker * (0.5 * sin(uTime * 11.3 + iA.w * 61.0) + 0.3 * sin(uTime * 23.7 + iA.w * 17.0) + 0.2 * sin(uTime * 5.1 + iA.w * 29.0));
  float e = iF.x * on * fl;
  #ifdef MEDIA
  if (flight < 1.0) return mix(mod(iI.w, 100.0), e, smoothstep(0.1, 0.9, flight));
#endif
  if (flight < 1.0) return mix(iI.w, e, smoothstep(0.1, 0.9, flight));
  if (!flies()) e *= smoothstep(iA.z - 0.04, iA.z + 0.4, uTime);
  if (uGather.w > 0.5 && uTime > iG.x) {
    float s = (uTime - iG.x) / max(exitDur(), 1e-3);
    e = max(e, 0.55 * smoothstep(0.08, 0.5, s) + 2.0 * smoothstep(0.6, 1.0, s));
  }
  return e;
}
#ifdef MEDIA
// The medium a piece is made of now, and how far it is drawn in: a piece that flies from a
// picture in another medium closes to a dab, changes there, and opens again.
int mediumAt(float flight, out float open) {
  int own = int(iD.w / 10.0), from = int(iI.w / 100.0);
  open = 1.0;
  if (flight >= 1.0) return own;
  open = max(0.0, abs(2.0 * flight - 1.0));
  open = open * open * (3.0 - 2.0 * open);
  return flight < 0.5 ? from : own;
}
void bodyPose(int kind, float open, float flight, inout mat3 R, inout vec3 off, out vec2 along, out vec4 body, out float grown) {
  vec2 a = iB.zw - iB.xy;
  along = normalize(a);
  body = vec4(-dot(iB.xy, along), dot(iB.zw, along), 0.5 * length(iC.zw - iB.xy), iE.y);
  float dab = body.z;
  body.xy = mix(vec2(dab), body.xy, open);
  body.w *= open;
  // Sequins and lights are round, whatever they are on their way to being.
  if (kind == 3 || kind == 5) {
    if (kind == 5 && int(iD.w / 10.0) != 5) body.z *= 0.5;
    body = vec4(body.zzz, 0.0);
  }
  grown = 1.0;
  // Paint is drawn on and thread is pulled through where they lie, instead of falling there.
  if (!flies() && uTime < iA.z && (kind < 3 || kind == 5)) {
    grown = clamp((uTime - iA.z + iF.w) / iF.w, 0.0, 1.0);
    R = mat3(1.0);
    off = vec3(iA.xy + uShift, iF.y);
  }
  if (kind == 5) body.xyz *= max(grown, 0.02);
  float rake = kind == 1 ? 0.012 : kind == 2 ? 0.02 : kind == 3 ? 0.16 : kind == 4 ? 0.035 : 0.0;
  // A drifting piece runs along its course for a few seconds, and fades out at the end of its
  // run as it comes back in at the start, each in its own time. It lies still as it lands.
  if (iE.w > 8.0 && flight >= 1.0) {
    float live = smoothstep(iA.z, iA.z + 1.2, uTime) * (1.0 - smoothstep(iG.x - 0.6, iG.x, uTime));
    float ph = fract(uTime / 4.0 + iA.w * 7.31), s = (ph - 0.5) * 4.0 * iE.z * live;
    float turn = body.w * s, size = mix(1.0, smoothstep(0.0, 0.25, ph) * (1.0 - smoothstep(0.75, 1.0, ph)), live);
    off.xy += along * s + vec2(-along.y, along.x) * 0.5 * turn * s;
    along = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * along;
    body.xyz *= max(size, 0.02);
    body.w /= max(size, 0.2);
  }
  // Each lies a little over the one before it along the course, like shingles.
  R = R * rotAxis(vec3(-along.y, along.x, 0.0), -rake * (0.7 + 0.6 * fract(iA.w * 31.7)));
}
const float STONE_THICK = 0.005;
vec2[4] asStone() {
  vec2 a = normalize(iB.zw - iB.xy) * 0.3 * length(iC.zw - iB.xy), b = vec2(-a.y, a.x);
  return vec2[4](-a - b, a - b, a + b, b - a);
}
mat4 planeOf() { return uPlanes[int(iJ.w / ${(10 * FLAG_PLANE).toFixed(1)})]; }
// Carries a piece with its board; one still flying comes to where the board is as it lands.
void ride(float flight, inout mat3 R, inout vec3 off) {
  if (iJ.w < ${(10 * FLAG_PLANE).toFixed(1)}) return;
  mat4 M = planeOf();
  float e = flight * flight * (3.0 - 2.0 * flight);
  off = mix(off, (M * vec4(off, 1.0)).xyz, e);
  R = (e < 1.0 ? mat3(1.0) : mat3(M)) * R;
}
vec2 bodyCorner(int k, vec4 b) {
  float reach = max(b.x, b.y), sag = 0.5 * b.w * reach * reach;
  float u = k == 1 || k == 2 ? b.y : -b.x;
  float v = k < 2 ? -b.z + min(sag, 0.0) : b.z + max(sag, 0.0);
  return vec2(u, v);
}
#endif
`;

function stoneMesh() {
  const v = [];
  const idx = [];
  const quad = (a, b, c, d) => {
    const base = v.length / 4;
    v.push(...a, ...b, ...c, ...d);
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  quad([0, 0, 0, 0], [1, 0, 0, 0], [2, 0, 0, 0], [3, 0, 0, 0]);
  for (let e = 0; e < 4; e++) {
    const f = (e + 1) % 4;
    quad([e, 0, 1, e], [e, 1, 1, e], [f, 1, 1, e], [f, 0, 1, e]);
    quad([e, 1, 2, e], [e, 2, 2, e], [f, 2, 2, e], [f, 1, 2, e]);
  }
  quad([3, 2, 3, 0], [2, 2, 3, 0], [1, 2, 3, 0], [0, 2, 3, 0]);
  const tpl = [];
  for (let i = 0; i < v.length; i += 4) tpl.push("vec4(" + v.slice(i, i + 4).map((x) => x.toFixed(1)).join(", ") + ")");
  return { verts: v.length / 4, index: idx, tpl: tpl.join(", ") };
}

function shadowMesh() {
  const v = [];
  const idx = [];
  for (let k = 0; k < 4; k++) v.push(k, 3, 0, 0);
  for (let k = 0; k < 4; k++) v.push(k, 2, 0, 0);
  idx.push(0, 1, 2, 0, 2, 3);
  for (let e = 0; e < 4; e++) {
    const f = (e + 1) % 4;
    idx.push(e, 4 + e, 4 + f, e, 4 + f, f);
  }
  return { verts: v.length / 4, index: idx };
}

const MESH = stoneMesh();

const TILE_VS = `#version 300 es
precision highp float;
layout(location=0) in uint aID;
${STONE_POSE}
const vec4 TPL[40] = vec4[40](${MESH.tpl});
out vec3 vP;
out vec3 vN;
out vec3 vL;
out vec3 vAx;
out vec3 vAy;
flat out vec4 vD;
flat out vec4 vX;
flat out float vHalf;
#ifdef MEDIA
out vec2 vS;
flat out vec4 vBody;
flat out vec4 vKind;
#endif
void main() {
  fetchStone(aID >> 6u);
  vec4 aV = TPL[int(aID & 63u)];
  if (stoneHidden()) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  mat3 R;
  vec3 off;
  float flight;
  float bare;
  stonePose(R, off, flight, bare);
  int k = int(aV.x + 0.5);
  int level = int(aV.y + 0.5);
  int face = int(aV.z + 0.5);
  int e = int(aV.w + 0.5);
#ifdef MEDIA
  float open;
  int kind = mediumAt(flight, open);
  vKind = vec4(0.0);
  vS = vec2(0.0);
  vBody = vec4(1.0);
  if (kind > 0) {
    if (face == 1 || face == 2) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }
    vec2 along;
    float grown;
    bodyPose(kind, open, flight, R, off, along, vBody, grown);
    ride(flight, R, off);
    vS = bodyCorner(k, vBody);
    vec2 across = vec2(-along.y, along.x);
    vP = R * vec3(along * vS.x + across * vS.y, 0.0) + off;
    vN = R[2] * (face == 0 ? 1.0 : -1.0);
    vL = vec3(vS, 0.0);
    vAx = R * vec3(along, 0.0);
    vAy = R * vec3(across, 0.0);
    vD = vec4(flight < 1.0 ? mix(iI.rgb, iD.rgb, smoothstep(0.1, 0.9, flight)) : iD.rgb, mod(iD.w, 10.0));
    vX = vec4(iA.w, float(face), kind == 5 ? uGlow[int(iJ.w / ${(10 * FLAG_PLANE).toFixed(1)})] : 1.0, stoneEmission(flight));
    vHalf = 1.0;
    vKind = vec4(float(kind), grown, open, uTime);
    gl_Position = uVP * vec4(roomAt(vP), 1.0);
    return;
  }
#endif
  vec2 c[4] = vec2[4](iB.xy, iB.zw, iC.xy, iC.zw);
  float thick = iE.x;
  float bev = iE.y;
#ifdef MEDIA
  ride(flight, R, off);
  // A piece still flying as the stone it was has a stone's body, of its new width.
  if (iD.w >= 10.0) {
    c = asStone();
    thick = STONE_THICK;
    bev = 0.0007;
  }
#endif
  vec2 p = c[k];
  if (level == 0) {
    vec2 e1 = normalize(c[k] - c[(k + 3) % 4]);
    vec2 e2 = normalize(c[(k + 1) % 4] - c[k]);
    vec2 n1 = vec2(-e1.y, e1.x);
    vec2 n2 = vec2(-e2.y, e2.x);
    vec2 m = n1 + n2;
    float ml = length(m);
    m = ml > 1e-4 ? m / ml : n1;
    p += m * min(bev / max(dot(m, n1), 0.3), bev * 2.5);
  }
  float z = level == 0 ? thick : (level == 1 ? thick - bev : 0.0);
  vec2 ed = c[(e + 1) % 4] - c[e];
  vec2 on = normalize(vec2(ed.y, -ed.x));
  vec3 n;
  if (face == 0) n = vec3(0.0, 0.0, 1.0);
  else if (face == 1) n = level == 0 ? normalize(vec3(on * 0.5, 1.0)) : normalize(vec3(on, 0.6));
  else if (face == 2) n = vec3(on, 0.0);
  else n = vec3(0.0, 0.0, -1.0);
  vec3 wp = R * vec3(p, z - 0.5 * thick) + off;
  vP = wp;
  vN = R * n;
  vL = vec3(p, z);
  vAx = R * vec3(1.0, 0.0, 0.0);
  vAy = R * vec3(0.0, 1.0, 0.0);
  vD = vec4(flight < 1.0 ? mix(iI.rgb, iD.rgb, smoothstep(0.1, 0.9, flight)) : iD.rgb, iD.w);
#ifdef MEDIA
  vD.w = mod(vD.w, 10.0);
#endif
  vX = vec4(iA.w, float(face), 1.0, stoneEmission(flight));
  vHalf = 250.0 * (length(c[0]) + length(c[1]) + length(c[2]) + length(c[3]));
  gl_Position = uVP * vec4(roomAt(wp), 1.0);
}
`;

const SHADOW_VS = `#version 300 es
precision highp float;
layout(location=0) in uint aID;
${STONE_POSE}
// For a light near the wall: where it is over the flat wall, and 1; or 0 for the key light.
uniform vec4 uThrow;
#ifdef MEDIA
out vec2 vS;
flat out vec4 vBody;
flat out vec4 vKind;
#endif
void main() {
  fetchStone(aID >> 6u);
  int tv = int(aID & 63u);
  if (stoneHidden()) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  mat3 R;
  vec3 off;
  float flight;
  float bare;
  stonePose(R, off, flight, bare);
  vec2 c[4] = vec2[4](iB.xy, iB.zw, iC.xy, iC.zw);
  float z = tv < 4 ? iE.x : 0.0;
#ifdef MEDIA
  if (iD.w < 10.0) ride(flight, R, off);
  if (iD.w >= 10.0 && flight < 0.5) {
    c = asStone();
    z = tv < 4 ? STONE_THICK : 0.0;
  }
#endif
  // A stone the pointer lifts casts less shadow the higher it rises, and none once it is fully
  // up: its caster shrinks round its middle. So no shade gathers round the hand, and the bed
  // a stone leaves stays one plain colour.
  // So does one that flies up to the light itself, whose shade would cover the wall.
  float near = uThrow.w > 0.5 ? 1.0 - smoothstep(0.25, 0.7, off.z / uThrow.z) : 1.0;
  vec3 wp = R * vec3(c[tv & 3] * (1.0 - bare) * near, z - 0.5 * iE.x) + off;
#ifdef MEDIA
  float open;
  int kind = mediumAt(flight, open);
  // Points of light throw no shade, nor do the pieces of a plane that is set not to.
  if (kind == 5 || mod(floor(stoneFlags() / 4.0), 2.0) > 0.5) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  vS = vec2(0.0);
  vBody = vec4(1.0);
  vKind = vec4(0.0);
  if (kind > 0) {
    vec2 along;
    float grown;
    bodyPose(kind, open, flight, R, off, along, vBody, grown);
    ride(flight, R, off);
    vS = bodyCorner(tv & 3, vBody);
    wp = R * vec3((along * vS.x + vec2(-along.y, along.x) * vS.y) * (1.0 - bare) * near, 0.0) + off;
    vKind = vec4(float(kind), grown, iA.w, 0.0);
  }
#endif
  if (uThrow.w > 0.5) {
    float h = clamp(wp.z, 0.0, 0.92 * uThrow.z);
    wp = vec3(uThrow.xy + (wp.xy - uThrow.xy) * uThrow.z / (uThrow.z - h), h);
  }
  gl_Position = uVP * vec4(wp, 1.0);
}
`;

const TILE_FS = `#version 300 es
precision highp float;
in vec3 vP;
in vec3 vN;
in vec3 vL;
in vec3 vAx;
in vec3 vAy;
flat in vec4 vD;
flat in vec4 vX;
flat in float vHalf;
uniform float uEmit;
out vec4 o;
${GLSL_COMMON}
#ifdef MEDIA
in vec2 vS;
flat in vec4 vBody;
flat in vec4 vKind;
${BODY_GLSL}
vec3 mediumColour(vec3 V) {
  int kind = int(vKind.x + 0.5);
  float seed = vX.x, len = vBody.x + vBody.y, w = vBody.z, r = len / w;
  vec2 p = vec2((vS.x + vBody.x) / len, (vS.y - 0.5 * vBody.w * vS.x * vS.x) / w);
  if (!bodyAt(kind, p, vec2(len, w), seed, vKind.y)) discard;
  vec3 albedo = vD.rgb, N = normalize(vN), Ax = normalize(vAx), Ay = normalize(vAy), F0 = vec3(0.04);
  // How wide a pixel is, in half widths of the piece, for fading what is too fine to see.
  float px = max(length(fwidth(vS)) / w, 1e-4);
  float rough = 0.4, metal = 0.0, wrap = 0.2, bend = vBody.w * vS.x;
  if (kind == 1) {
    // Oil: ridges left by the hairs, a bank of paint pushed out to each side, and a wet gloss.
    float e = 0.02, y = p.y * 9.0 + 20.0, z = p.y * 23.0 + 50.0, wob = 0.8 * bn(p.x * r * 0.9, seed + 5.0);
    float big = (bn(y + wob + e, seed) - bn(y + wob - e, seed)) / (2.0 * e) * 9.0;
    float fine = (bn(z + wob + e, seed) - bn(z + wob - e, seed)) / (2.0 * e) * 23.0;
    float f1 = 1.0 - smoothstep(0.08, 0.3, px), f2 = 1.0 - smoothstep(0.03, 0.12, px);
    float bank = 1.5 * pow(abs(p.y), 5.0) * sign(p.y);
    N = normalize(N - Ay * (0.085 * big * f1 + 0.02 * fine * f2 + bank * 0.35) - Ax * 0.35 * exp(-p.x * r * 2.0));
    float tone = bn(y + wob, seed + 11.0) - 0.5;
    albedo *= 1.0 + 0.5 * tone * f1;
    albedo = mix(albedo, albedo * vec3(1.12, 0.98, 0.86), bn(p.y * 3.0, seed + 2.0) - 0.5);
    rough = 0.36;
  } else if (kind == 2) {
    // Floss: strands lying side by side, each round and twisted, so the light runs along them.
    float n = 3.0, y = (p.y * 0.5 + 0.5) * n, strand = floor(y), h = fract(y) * 2.0 - 1.0;
    float f1 = 1.0 - smoothstep(0.2, 0.75, px * n * 0.5), f2 = 1.0 - smoothstep(0.08, 0.35, px * n * 0.5);
    float ply = sin((p.x * r * 1.3 + h * 0.55 + bh(strand + seed)) * 6.2832);
    float end = min(p.x, 1.0 - p.x) * r;
    N = normalize(N + Ay * (h * 1.05 * f1 + 0.45 * p.y * (1.0 - f1) + 0.3 * ply * f2) + Ax * (0.22 * ply * f2 - (p.x < 0.5 ? 0.6 : -0.6) * exp(-end * 2.2)));
    albedo *= (1.0 - 0.55 * pow(abs(h), 4.0) * f1) * (0.94 + 0.12 * bh(strand + seed * 7.0)) * 1.15;
    rough = 0.42;
    F0 = vec3(0.075);
    wrap = 0.35;
  } else if (kind == 3) {
    // A sequin: a cupped disc of metal film, its colour turning with the angle.
    vec2 q = vec2(p.x * 2.0 - 1.0, p.y);
    float d = length(q);
    N = normalize(N + (Ax * q.x + Ay * q.y) * (0.16 + 0.5 * smoothstep(0.72, 0.8, d) * (1.0 - smoothstep(0.86, 0.97, d))));
    float face = max(dot(N, V), 0.0);
    vec3 film = 0.5 + 0.5 * cos(6.2832 * (vec3(0.0, 0.33, 0.67) + 1.1 * face + 0.25 * seed));
    albedo = mix(albedo * 1.7 + 0.03, film * (0.1 + 1.2 * dot(albedo, vec3(0.4))), 0.12);
    metal = 0.85;
    F0 = mix(vec3(0.05), albedo, metal);
    rough = 0.2;
  } else if (kind == 4) {
    // Torn paper: matte and fibrous, curling at its ends, with a white torn edge.
    vec2 mm = vS * 1000.0 + seed * 173.0;
    float f = 1.0 - smoothstep(0.1, 0.6, length(fwidth(vS * 1000.0)));
    vec3 n1 = noised(mm / 0.5);
    N = normalize(N + Ax * (p.x - 0.5) * 0.35 + Ay * p.y * 0.12 - (Ax * n1.y + Ay * n1.z) * 0.06 * f);
    vec2 grow = vec2(p.x + sign(p.x - 0.5) * 0.11 / r, p.y * 1.11);
    if (!bodyAt(4, grow, vec2(len, w), seed, 1.0)) albedo = mix(albedo, vec3(0.8, 0.77, 0.7), bh(seed) > 0.72 ? 0.5 : 0.05);
    albedo *= 0.95 + 0.1 * noised(mm / 4.0).x;
    rough = 0.85;
    F0 = vec3(0.03);
    wrap = 0.45;
  } else {
    // A point of light: a white heart in its own colour.
    vec2 q = vec2(p.x * 2.0 - 1.0, p.y);
    float d2 = dot(q, q), heart = exp(-d2 * 9.0);
    vec3 hue = albedo / max(max(albedo.r, albedo.g), max(albedo.b, 0.02));
    float power = 0.12 + 2.4 * dot(albedo, vec3(0.2126, 0.7152, 0.0722));
    power *= 0.75 + 0.25 * sin(vKind.w * (0.7 + 1.6 * bh(seed)) + seed * 40.0);
    return (hue * exp(-d2 * 2.6) * 2.0 + mix(hue, vec3(1.0), 0.45) * heart * 6.0) * (1.0 - d2) * power * vX.z * uEmit;
  }
  vec3 dN = fwidth(N);
  rough = sqrt(clamp(rough * rough + min(dot(dN, dN) * 0.5, 0.2), 0.0, 1.0));
  vec3 col = shade(vP, N, V, albedo, metal, rough, F0, 1.0, wrap, 1.0);
  return col + vD.rgb * vX.w * uEmit * 0.8;
}
#endif
void main() {
#ifdef MEDIA
  if (vKind.x > 0.5) {
    vec3 col = mediumColour(normalize(wallward(vP, uEye - roomAt(vP))));
    o = vec4(col.r + col.g + col.b < 1e4 ? max(col, 0.0) : vec3(0.0), 1.0);
    return;
  }
#endif
  int face = int(vX.y + 0.5);
  float seed = vX.x;
  int mat = int(vD.w + 0.5);
  vec3 albedo = vD.rgb;
  vec3 N = normalize(vN);
  vec3 V = normalize(wallward(vP, uEye - roomAt(vP)));
  vec2 q = vL.xy * 1000.0 + seed * 173.0;
  float fp = max(length(fwidth(vL.xy * 1000.0)), 1e-4);
  float rough = 0.24;
  float metal = 0.0;
  vec3 F0 = vec3(0.05);
  float wrap = 0.2;
  float amp = 0.0;
  vec2 g = vec2(0.0);
  if (mat == 1 || mat == 2) {
    // Gold and silver leaf under a thin glass skin: metal, softly hammered.
    metal = 1.0;
    F0 = albedo;
    rough = 0.17;
    vec3 n1 = noised(q / 1.4);
    float f = 1.0 - smoothstep(0.2, 0.9, fp);
    g = n1.yz / 1.4 * 0.9;
    amp = 0.05 * f;
    rough = mix(0.3, rough, f);
  } else if (mat == 3) {
    rough = 0.52;
    F0 = vec3(0.04);
    wrap = 0.45;
    vec3 n1 = noised(q / 0.45);
    float f = 1.0 - smoothstep(0.08, 0.35, fp);
    g = n1.yz / 0.45;
    amp = 0.035 * f;
    albedo *= 0.94 + 0.12 * noised(q / 5.0 + vec2(seed * 31.0)).x;
  } else if (mat == 4) {
    rough = 0.42;
    F0 = vec3(0.045);
    wrap = 0.05;
    vec3 n1 = noised(q / 0.55);
    float f = 1.0 - smoothstep(0.1, 0.45, fp);
    g = n1.yz / 0.55;
    amp = 0.07 * f;
    rough = mix(0.5, rough, f);
    vec2 cell = floor(q / 0.42);
    float sp = hash12(cell + 7.0);
    float fs = 1.0 - smoothstep(0.06, 0.2, fp);
    if (sp > 0.92 && fs > 0.0) {
      vec2 rn = vec2(hash12(cell + 1.3), hash12(cell + 9.1)) - 0.5;
      g += rn * 9.0 * fs;
      rough = mix(rough, 0.07, fs);
    }
  } else if (mat == 6) {
    // Limestone: matte, with small pits and a soft grain.
    rough = 0.7;
    F0 = vec3(0.035);
    wrap = 0.4;
    vec3 n1 = noised(q / 0.6);
    float f = 1.0 - smoothstep(0.08, 0.4, fp);
    g = n1.yz / 0.6;
    amp = 0.05 * f;
    float pit = noised(q / 0.28 + 3.7).x;
    albedo *= (0.93 + 0.12 * noised(q / 3.5 + vec2(seed * 17.0)).x) * (1.0 - 0.3 * smoothstep(0.82, 0.95, pit) * f);
  } else if (mat == 7) {
    // Terracotta: fired clay, matte, warmer in its hollows.
    rough = 0.78;
    F0 = vec3(0.03);
    wrap = 0.3;
    vec3 n1 = noised(q / 0.9);
    float f = 1.0 - smoothstep(0.1, 0.5, fp);
    g = n1.yz / 0.9;
    amp = 0.06 * f;
    float m2 = noised(q / 2.2 + vec2(seed * 7.0)).x;
    albedo *= 0.9 + 0.18 * m2;
  } else {
    // Glass smalti, broken face up: soft conchoidal ripples and a few bubbles.
    rough = 0.2;
    F0 = vec3(0.05);
    wrap = 0.3;
    vec3 n1 = noised(q / 3.1);
    float f1 = 1.0 - smoothstep(0.35, 1.4, fp);
    float f2 = 1.0 - smoothstep(0.12, 0.5, fp);
    g = n1.yz / 3.1 * f1;
    if (f2 > 0.0) {
      vec3 n2 = noised(q / 1.05 + 4.1);
      g += n2.yz / 1.05 * 0.5 * f2;
      float bub = noised(q / 0.32 + 9.0).x;
      albedo *= 1.0 - 0.25 * smoothstep(0.86, 0.95, bub) * f2;
    }
    amp = 0.36;
    rough = mix(0.3, 0.23, f1);
  }
  if (face == 0) {
    N = normalize(N - amp * (g.x * normalize(vAx) + g.y * normalize(vAy)));
  } else if (face == 1) {
    rough *= 0.75;
  } else {
    rough = clamp(rough + 0.25, 0.0, 1.0);
    albedo *= mat == 0 || mat == 5 ? 0.82 : 0.9;
  }
  vec3 dN = fwidth(N);
  float var = min(dot(dN, dN) * 0.5, 0.2);
  rough = sqrt(clamp(rough * rough + var, 0.0, 1.0));
  float sideAo = face == 2 ? mix(0.3, 1.0, smoothstep(-0.0015, 0.0025, vP.z)) : 1.0;
  if (face == 3) sideAo = 0.3;
  vec3 col = shade(vP, N, V, albedo, metal, rough, F0, 1.0, wrap, sideAo);
  if (vX.w > 0.0) {
    vec2 c4 = vL.xy * 1000.0 / max(vHalf, 0.5);
    float heart = exp(-dot(c4, c4) * 2.0);
    vec3 deep = vD.rgb * vec3(1.0, 0.72, 0.42);
    vec3 glow = mix(deep, vD.rgb, heart) * (0.55 + 0.75 * heart);
    float faceK = face == 0 ? 1.0 : (face == 1 ? 0.8 : 0.45);
    col += glow * vX.w * vX.z * uEmit * faceK;
  }
  o = vec4(col, 1.0);
}
`;

const SHADOW_FS = `#version 300 es
precision mediump float;
out vec4 o;
#ifdef MEDIA
precision highp float;
in vec2 vS;
flat in vec4 vBody;
flat in vec4 vKind;
${BODY_GLSL}
#endif
void main() {
#ifdef MEDIA
  if (vKind.x > 0.5) {
    float len = vBody.x + vBody.y;
    vec2 p = vec2((vS.x + vBody.x) / len, (vS.y - 0.5 * vBody.w * vS.x * vS.x) / vBody.z);
    if (!bodyAt(int(vKind.x + 0.5), p, vec2(len, vBody.z), vKind.z, vKind.y)) discard;
  }
#endif
  o = vec4(1.0);
}
`;

// The stone that owns a patch of mortar: its number's low bits in red and green, and its high
// bits counted down from 255 in alpha. Red and green full with alpha full is an empty patch.
const OWNER_GLSL = `
const int EMPTY = 65535;
int stoneOf(vec4 ow) { return int(ow.r * 255.0 + 0.5) + 256 * int(ow.g * 255.0 + 0.5) + 65536 * (255 - int(ow.a * 255.0 + 0.5)); }
`;

// Clears the depth wherever a picture set in front has a stone seated, with its mortar, so
// that both, drawn next, stay in front of any stone flying past. Where its stone has not yet
// landed, or has lifted off, whatever lies under it shows.
const CLEAR_FS = `#version 300 es
precision highp float;
in vec3 vP;
uniform float uTime;
uniform highp sampler2D uInstB;
uniform highp sampler2D uOwnB;
uniform vec4 uPanelB;
${OWNER_GLSL}
out vec4 o;
void main() {
  vec2 uv = vec2((vP.x - uPanelB.x) * 1000.0, (uPanelB.y - vP.y) * 1000.0) / uPanelB.zw;
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) discard;
  vec4 ow = texelFetch(uOwnB, ivec2(uv * vec2(textureSize(uOwnB, 0))), 0);
  int id = stoneOf(ow);
  if (id == EMPTY) discard;
  ivec2 at = ivec2((id % ${PER_ROW}) * ${TEXELS}, id / ${PER_ROW});
  float T = texelFetch(uInstB, at, 0).z, U = texelFetch(uInstB, at + ivec2(6, 0), 0).x;
  if (uTime < T || uTime >= U) discard;
  o = vec4(0.0);
  gl_FragDepth = 1.0;
}
`;

// The bed. One quad over the wall (a grid, in a dome); per pixel it decides whose mortar it is: the
// outgoing picture's while its stone is still seated there, the incoming one's after. A wall
// of more than two pictures draws it again for each further pair, newest last, where that
// pair has a stone or a seat, and once more for each picture set in front.
const BED_VS = `#version 300 es
precision highp float;
layout(location=0) in vec2 aP;
uniform mat4 uVP;
// In a dome the bed is a grid of uGrid squares a side over the wall in view, uSpan as x0, y0,
// x1, y1, so that it bends with the wall.
uniform int uGrid;
uniform vec4 uSpan;
${DOME_GLSL}
out vec3 vP;
void main() {
  vec2 p = aP;
  if (uGrid > 0) {
    int cell = gl_VertexID / 6, k = gl_VertexID % 6;
    vec2 q = vec2(float(cell % uGrid), float(cell / uGrid));
    q += vec2(k == 1 || k == 2 || k == 4 ? 1.0 : 0.0, k == 2 || k == 4 || k == 5 ? 1.0 : 0.0);
    p = mix(uSpan.xy, uSpan.zw, q / float(uGrid));
  }
  vP = vec3(p, 0.0);
  gl_Position = uVP * vec4(roomAt(vP), 1.0);
}
`;

const BED_FS = `#version 300 es
precision highp float;
in vec3 vP;
uniform float uTime;
uniform int uHasA;
uniform int uOver;
uniform int uFront;
uniform vec4 uRiseA;
uniform vec4 uRiseB;
uniform vec4 uSettleA;
uniform vec4 uSettleB;
uniform highp sampler2D uInstA;
uniform highp sampler2D uOwnA;
uniform highp sampler2D uOwn2A;
uniform sampler2D uSinA;
uniform vec4 uPanelA;   // world x of panel x=0, world y of panel y=0, width mm, height mm
uniform vec3 uGroutA;
uniform vec2 uWetA;     // fresh lime lead and drying time, s
uniform highp sampler2D uInstB;
uniform highp sampler2D uOwnB;
uniform highp sampler2D uOwn2B;
uniform sampler2D uSinB;
uniform vec4 uPanelB;
uniform vec3 uGroutB;
uniform vec2 uWetB;
uniform vec3 uCoat;
uniform vec3 uSinopia;
${OWNER_GLSL}
out vec4 o;
${GLSL_COMMON}
${RISE}
${POINTER_CURL}
vec4 seatA(highp sampler2D inst, int id) { return texelFetch(inst, ivec2((id % ${PER_ROW}) * ${TEXELS}, id / ${PER_ROW}), 0); }
float seatT(highp sampler2D inst, int id) { return texelFetch(inst, ivec2((id % ${PER_ROW}) * ${TEXELS}, id / ${PER_ROW}), 0).z; }
bool stoneStill(highp sampler2D inst, int id) { return mod(floor(texelFetch(inst, ivec2((id % ${PER_ROW}) * ${TEXELS} + 9, id / ${PER_ROW}), 0).w / 20.0), 2.0) > 0.5; }
float liftU(highp sampler2D inst, int id) { return texelFetch(inst, ivec2((id % ${PER_ROW}) * ${TEXELS} + 6, id / ${PER_ROW}), 0).x; }
// Points of light lie on black.
vec3 stoneRgb(highp sampler2D inst, int id) {
  vec4 d = texelFetch(inst, ivec2((id % ${PER_ROW}) * ${TEXELS} + 3, id / ${PER_ROW}), 0);
  return d.w > 49.0 ? vec3(0.0) : d.rgb;
}
// mm coordinates of this point on a panel.
vec2 panelMM(vec4 pan) { return vec2((vP.x - pan.x) * 1000.0, (pan.y - vP.y) * 1000.0); }
// One picture's mortar at this point. alive is true while a stone of this picture
// still sits here, which is what decides whose mortar shows during a re-lay.
void layer(highp sampler2D inst, highp sampler2D own0, highp sampler2D own2, sampler2D sinTex, vec4 pan, vec3 grout, vec2 wetT, vec4 rise, vec4 settle,
           out vec3 albedo, out float ao, out float sheen, out bool alive, out bool owned, out bool spread) {
  vec2 mm = panelMM(pan);
  vec2 uv = mm / pan.zw;
  albedo = uCoat;
  ao = 1.0;
  sheen = 0.0;
  alive = false;
  owned = false;
  spread = false;
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return;
  // The sinopia's brush coverage, baked with the stroke's wandering width and pressure.
  float a = texture(sinTex, uv).r;
  vec3 coat = mix(uCoat, uSinopia, a);
  albedo = coat;
  ivec2 ip = ivec2(uv * vec2(textureSize(own0, 0)));
  vec4 ow = texelFetch(own0, ip, 0);
  int id = stoneOf(ow);
  float e = texture(own0, uv).b * 255.0 / 48.0;
  // A figure that arrives later owns this mortar from the moment it starts to land.
  vec4 ow2 = texelFetch(own2, min(ip, textureSize(own2, 0) - 1), 0);
  int id2 = stoneOf(ow2);
  if (id2 != EMPTY && uTime >= seatT(inst, id2) - 0.15) {
    id = id2;
    e = texture(own2, uv).b * 255.0 / 48.0;
  }
  if (id != EMPTY) {
    owned = true;
    float T = seatT(inst, id);
    float U = liftU(inst, id);
    float seated = smoothstep(T - 0.01, T + 0.08, uTime) * (1.0 - smoothstep(U, U + 0.06, uTime));
    // Mortar that a stone has been moved off loses the shadowed footprint the stone left in it.
    float moved = 0.0;
    vec4 seat = seatA(inst, id);
    vec2 shift;
    vec3 turn;
    float lift;
    float radius;
    if (seated > 0.0 && !stoneStill(inst, id) && pointerCurl(seat.xy, seat.w, shift, turn, lift, radius)) moved = curlBare(lift) * seated;
    moved = max(moved, risen(rise, settle, min(uTime, U), seat.w) * seated);
    float wet = smoothstep(T - wetT.x, T - wetT.x * 0.4, uTime);
    spread = uTime >= T - wetT.x;
    float dry = smoothstep(T + 0.3, T + wetT.y, uTime);
    sheen = wet * (1.0 - dry);
    // The lime spread ahead of a stone is plain. Once the stone is set, the grout pressed
    // in round it is tinted to suit it, darker under dark glass.
    float set = smoothstep(T - 0.01, T + 0.12, uTime);
    vec3 tint = mix(grout, mix(grout, stoneRgb(inst, id), 0.9), set);
    vec3 bed = mix(tint * 0.62, tint, dry);
    // Wherever a stone has come off its bed, lifted by the hand or by a flow, or gone, the bed
    // shows bare: the coat alone, one plain colour all over the wall, with no trace of the
    // picture; or, for a picture gone back into the light (rise.w), with its drawing.
    float bare = max(moved, set * smoothstep(U, U + 0.06, uTime));
    albedo = mix(mix(coat, bed, wet), mix(uCoat, coat, rise.w), bare);
    ao = 1.0 - seated * (1.0 - moved) * 0.5 * exp(-e / 0.4);
    alive = uTime < U + 0.05;
  }
}
void main() {
  // A dome's wall ends in a ring.
  if (uDome.w > 0.0 && distance(vP.xy, uDome.xy) > uDome.w) discard;
  vec3 V = normalize(wallward(vP, uEye - roomAt(vP)));
  vec3 albedo;
  float ao;
  float sheen;
  bool alive;
  bool owned;
  bool spread;
  layer(uInstB, uOwnB, uOwn2B, uSinB, uPanelB, uGroutB, uWetB, uRiseB, uSettleB, albedo, ao, sheen, alive, owned, spread);
  // A picture set in front lays its mortar only where its lime is spread and its stone has not
  // lifted off again.
  if (uFront == 1 && !(owned && alive && spread)) discard;
  bool alive2 = false;
  if (uHasA == 1) {
    vec3 a2;
    float ao2;
    float sh2;
    bool owned2;
    bool spread2;
    layer(uInstA, uOwnA, uOwn2A, uSinA, uPanelA, uGroutA, uWetA, uRiseA, uSettleA, a2, ao2, sh2, alive2, owned2, spread2);
    // The drawing of a picture gone back into the light shows until fresh lime covers it.
    if (alive2 || (uRiseA.w > 0.5 && !(owned && spread))) {
      albedo = a2;
      ao = ao2;
      sheen = sh2;
    }
  }
  // A later pair leaves the mortar of the pairs before it wherever it has no stone.
  if (uOver == 1 && !owned && !alive2) discard;
  vec2 mm = vP.xy * 1000.0;
  float fp = max(length(fwidth(mm)), 1e-4);
  float f1 = 1.0 - smoothstep(0.06, 0.25, fp);
  float f2 = 1.0 - smoothstep(0.6, 2.5, fp);
  vec2 g = vec2(0.0);
  float n0 = fbm3(mm / 23.0 + 5.0);
  albedo *= 0.9 + 0.2 * n0;
  if (f1 > 0.0) {
    vec3 n1 = noised(mm / 0.35);
    g += n1.yz / 0.35 * 0.05 * f1 * (1.0 - 0.6 * sheen);
    albedo *= 0.92 + 0.16 * n1.x * f1;
  }
  if (f2 > 0.0) g += noised(mm / 4.0 + 3.0).yz / 4.0 * 0.12 * f2;
  vec3 N = normalize(vec3(-g, 1.0));
  float rough = mix(0.92, 0.38, sheen);
  vec3 col = shade(vP, N, V, albedo, 0.0, rough, vec3(0.04), ao, 0.0, 1.0);
  o = vec4(col, 1.0);
}
`;

const QUAD_VS = `#version 300 es
precision highp float;
const vec2 P[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
out vec2 vUv;
void main() {
  vec2 p = P[gl_VertexID];
  vUv = p * 0.5 + 0.5;
  gl_Position = vec4(p, 0.0, 1.0);
}
`;

const ACC_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uSrc;
uniform float uW;
out vec4 o;
void main() { o = vec4(texture(uSrc, vUv).rgb * uW, uW); }
`;

const LENS_GLSL = `
uniform vec4 uLens;
float linDepth(float d) {
  float z = d * 2.0 - 1.0;
  return 2.0 * uLens.x * uLens.y / (uLens.y + uLens.x - z * (uLens.y - uLens.x));
}
float cocOf(float d) { return clamp(uLens.w * (1.0 / uLens.z - 1.0 / linDepth(d)), -64.0, 64.0); }
`;

const PREP_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uSrc;
uniform highp sampler2D uDepth;
uniform vec2 uTexel;
${LENS_GLSL}
out vec4 o;
void main() {
  vec3 c = vec3(0.0);
  float dmin = 1.0;
  for (int i = 0; i < 4; i++) {
    vec2 off = (vec2(float(i & 1), float(i >> 1)) - 0.5) * uTexel;
    c += texture(uSrc, vUv + off).rgb;
    dmin = min(dmin, texture(uDepth, vUv + off).r);
  }
  o = vec4(c * 0.25, cocOf(dmin));
}
`;

const TILEMAX_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uHalf;
uniform vec2 uHalfSize;
out vec4 o;
void main() {
  vec2 base = floor(vUv * uHalfSize / 8.0) * 8.0;
  float m = 0.0;
  for (int y = 0; y < 8; y++) {
    for (int x = 0; x < 8; x++) {
      float c = texture(uHalf, (base + vec2(float(x), float(y)) + 0.5) / uHalfSize).a;
      m = max(m, -c);
    }
  }
  o = vec4(m);
}
`;

const DILATE_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTile;
uniform vec2 uTileTexel;
out vec4 o;
void main() {
  float m = 0.0;
  for (int y = -3; y <= 3; y++) {
    for (int x = -3; x <= 3; x++) {
      m = max(m, texture(uTile, vUv + vec2(float(x), float(y)) * uTileTexel).r);
    }
  }
  o = vec4(m);
}
`;

const BLUR_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uHalf;
uniform sampler2D uTile;
uniform vec2 uTexel;
uniform float uMaxR;
layout(location=0) out vec4 oFar;
layout(location=1) out vec4 oNear;
void main() {
  vec4 cen = texture(uHalf, vUv);
  float rc = abs(cen.a) * 0.5;
  float rn = texture(uTile, vUv).r * 0.5;
  float R = min(max(rc, rn), uMaxR);
  float w0 = 1.0 / max(rc * rc, 1.0);
  vec3 facc = cen.rgb * w0;
  float fw = w0;
  vec3 nacc = vec3(0.0);
  float nw = 0.0;
  if (cen.a < -1.0) {
    nacc = cen.rgb;
    nw = 1.0;
  }
  for (int i = 0; i < 36; i++) {
    float fi = float(i) + 0.5;
    float r = sqrt(fi / 36.0) * R;
    float a = fi * 2.39996323;
    vec4 s = texture(uHalf, vUv + vec2(cos(a), sin(a)) * r * uTexel);
    float sr = abs(s.a) * 0.5;
    if (s.a < -1.0) {
      float cover = smoothstep(r - 1.0, r + 0.5, sr);
      nacc += s.rgb * cover;
      nw += cover;
    }
    if (s.a >= cen.a - 0.5) {
      float se = min(sr, rc);
      float w = smoothstep(r - 1.0, r + 0.5, se) / max(se * se, 1.0);
      facc += s.rgb * w;
      fw += w;
    }
  }
  oFar = vec4(facc / fw, rc);
  float alpha = clamp(nw / 37.0 * 2.2, 0.0, 1.0);
  oNear = vec4(nw > 0.0 ? nacc / nw : vec3(0.0), alpha);
}
`;

const FINAL_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uAcc;
uniform sampler2D uFar;
uniform sampler2D uNear;
uniform highp sampler2D uDepth;
uniform float uDof;
uniform float uExposure;
uniform float uFade;
uniform float uFrame;
uniform float uAspect;
uniform float uCA;
uniform sampler2D uBloomT;
uniform float uBloom;
${LENS_GLSL}
out vec4 o;
vec3 agxContrast(vec3 x) {
  vec3 x2 = x * x;
  vec3 x4 = x2 * x2;
  return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232;
}
// Minimal AgX: Benjamin Wrensch / Missing Deadlines, MIT (2024).
// https://iolite-engine.com/blog_posts/minimal_agx_implementation
// Modified look and exposure/output handling. See THIRD_PARTY_NOTICES.md.
vec3 agx(vec3 v) {
  const mat3 m = mat3(0.842479062253094, 0.0423282422610123, 0.0423756549057051,
                      0.0784335999999992, 0.878468636469772, 0.0784336,
                      0.0792237451477643, 0.0791661274605434, 0.879142973793104);
  const mat3 mi = mat3(1.19687900512017, -0.0528968517574562, -0.0529716355144438,
                       -0.0980208811401368, 1.15190312990417, -0.0980434501171241,
                       -0.0990297440797205, -0.0989611768448433, 1.15107367264116);
  v = m * v;
  v = clamp(log2(max(v, vec3(1e-10))), -12.47393, 4.026069);
  v = (v + 12.47393) / (4.026069 + 12.47393);
  v = agxContrast(v);
  float l = dot(v, vec3(0.2126, 0.7152, 0.0722));
  v = pow(max(v, vec3(0.0)), vec3(1.22));
  v = l + 1.25 * (v - l);
  return mi * v;
}
vec3 lensAt(vec2 uv) {
  vec3 c = texture(uAcc, uv).rgb;
  if (uDof > 0.5) {
    float coc = abs(cocOf(texture(uDepth, uv).r));
    vec4 far = texture(uFar, uv);
    c = mix(c, far.rgb, smoothstep(0.7, 2.4, coc));
    vec4 nr = texture(uNear, uv);
    c = mix(c, nr.rgb, nr.a);
  }
  return c;
}
void main() {
  // A touch of lateral colour toward the edges of the frame.
  vec2 d0 = vUv - 0.5;
  vec2 shift = d0 * dot(d0, d0) * uCA;
  vec3 c = vec3(lensAt(vUv + shift).r, lensAt(vUv).g, lensAt(vUv - shift).b);
  // A round vignette, measured against the longer side, so a tall frame darkens toward its
  // ends no more than a wide one toward its sides.
  vec2 d = d0 * (uAspect >= 1.0 ? vec2(1.0, 1.0 / uAspect) : vec2(uAspect, 1.0)) * 1.9;
  float vig = 1.0 / (1.0 + dot(d, d) * 0.3);
  // What the brightest stones spill over the lens.
  if (uBloom > 0.0) c += texture(uBloomT, vUv).rgb * uBloom;
  c *= uExposure * vig * vig;
  c = agx(c) * uFade;
  float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy + uFrame * vec2(5.588238, 3.17), vec2(0.06711056, 0.00583715))));
  float n2 = fract(n * 7.13 + 0.37);
  c += (n + n2 - 1.0) / 255.0;
  o = vec4(clamp(c, 0.0, 1.0), 1.0);
}
`;

// Bloom: the frame's light above a threshold, halved step by step, and gathered back up.
const BRIGHT_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uSrc;
uniform vec2 uTexel;
uniform float uFloor;
out vec4 o;
void main() {
  vec3 c = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    vec3 s = texture(uSrc, vUv + (vec2(float(i & 1), float(i >> 1)) - 0.5) * 2.0 * uTexel).rgb;
    float l = max(s.r, max(s.g, s.b));
    // Weighed down by its own brightness, so a single glint does not flicker as a blot.
    c += s * smoothstep(uFloor, uFloor * 3.0, l) / (1.0 + l * 0.12);
  }
  o = vec4(c * 0.25, 1.0);
}
`;
const SPREAD_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uSrc;
uniform vec2 uTexel;
uniform float uW;
out vec4 o;
void main() {
  vec3 c = texture(uSrc, vUv).rgb * 4.0;
  for (int i = 0; i < 4; i++) {
    vec2 d = vec2(float(i & 1), float(i >> 1)) * 2.0 - 1.0;
    c += texture(uSrc, vUv + d * uTexel).rgb;
    c += texture(uSrc, vUv + (i < 2 ? vec2(d.x, 0.0) : vec2(0.0, float(i) * 2.0 - 5.0)) * uTexel).rgb * 2.0;
  }
  o = vec4(c / 16.0 * uW, 1.0);
}
`;
// A light one can see: a small bright heart in a soft glow, set in the room, behind whatever
// stands in front of it.
const GLOW_VS = `#version 300 es
precision highp float;
uniform mat4 uVP;
uniform vec4 uAt;
uniform vec2 uSize;
out vec2 vQ;
void main() {
  vec2 q = vec2(gl_VertexID == 1 || gl_VertexID == 2 || gl_VertexID == 4 ? 1.0 : -1.0, gl_VertexID == 2 || gl_VertexID == 4 || gl_VertexID == 5 ? 1.0 : -1.0);
  vQ = q;
  vec4 c = uVP * vec4(uAt.xyz, 1.0);
  gl_Position = vec4(c.xy + q * uAt.w * uSize, c.zw);
}
`;
const GLOW_FS = `#version 300 es
precision highp float;
in vec2 vQ;
uniform vec3 uTint;
out vec4 o;
void main() {
  float r = length(vQ);
  if (r > 1.0) discard;
  float edge = 1.0 - smoothstep(0.55, 1.0, r);
  float heart = exp(-r * r * 900.0) * 14.0 + exp(-r * r * 120.0) * 1.6 + 0.018 / (r * r + 0.012) * edge * 0.35;
  o = vec4(uTint * heart * edge, 0.0);
}
`;

function fail(msg) { throw new Error(msg); }

function compile(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    const lines = src.split("\n").map((l, i) => (i + 1) + ": " + l).join("\n");
    const message = (gl.getShaderInfoLog(s) || "shader") + "\n" + lines;
    gl.deleteShader(s);
    fail(message);
  }
  return s;
}

function program(gl, vs, fs) {
  const p = gl.createProgram();
  const shaders = [];
  try {
    shaders.push(compile(gl, gl.VERTEX_SHADER, vs));
    shaders.push(compile(gl, gl.FRAGMENT_SHADER, fs));
    for (const s of shaders) gl.attachShader(p, s);
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) fail(gl.getProgramInfoLog(p) || "link");
  } catch (error) {
    gl.deleteProgram(p);
    throw error;
  } finally {
    for (const s of shaders) gl.deleteShader(s);
  }
  const u = {};
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) {
    const info = gl.getActiveUniform(p, i);
    u[info.name.replace(/\[0\]$/, "")] = gl.getUniformLocation(p, info.name);
  }
  return { p, u };
}

// The renderer's programs, from their vertex and fragment shaders.
const PROGRAMS = {
  tileProg: [TILE_VS, TILE_FS], shadowProg: [SHADOW_VS, SHADOW_FS], bedProg: [BED_VS, BED_FS], clearProg: [BED_VS, CLEAR_FS],
  accProg: [QUAD_VS, ACC_FS], prepProg: [QUAD_VS, PREP_FS], tileMaxProg: [QUAD_VS, TILEMAX_FS], dilateProg: [QUAD_VS, DILATE_FS],
  blurProg: [QUAD_VS, BLUR_FS], finalProg: [QUAD_VS, FINAL_FS]
};
// Compiling the programs keeps the page waiting some tens of milliseconds, so each GL context
// compiles them once and keeps them until it is lost. Every renderer on that context draws
// with them, so a slab's easel, which lays one slab after another, compiles them once, and a
// canvas drawn again at a new size compiles none. Each draw sets every uniform it reads, so no
// renderer sees another's values.
const compiled = new WeakMap();
function programsFor(gl) {
  if (compiled.has(gl)) return compiled.get(gl);
  const programs = {};
  try {
    for (const [name, [vs, fs]] of Object.entries(PROGRAMS)) programs[name] = program(gl, vs, fs);
  } catch (error) {
    for (const { p } of Object.values(programs)) gl.deleteProgram(p);
    throw error;
  }
  compiled.set(gl, programs);
  // A lost context takes its programs with it, and compiles them again once it is restored.
  gl.canvas.addEventListener("webglcontextlost", () => compiled.delete(gl), { once: true });
  return programs;
}

// The programs only some films need are compiled the first time one is drawn.
// The stone programs again, for a layer with any piece in another medium.
const withMedia = (src) => src.replace("#version 300 es\n", "#version 300 es\n#define MEDIA\n");
const FORMED = `in vec3 vF;
// Boards that form in place do so along a wave: see frontAt in boards.js.
uniform vec2 uFoci[${FOCI}];
uniform vec4 uWave;
uniform vec2 uSense;
void formed() {
  if (uSense.x == 0.0) return;
  float d = 1e9;
  for (int i = 0; i < ${FOCI}; i++) d = min(d, length((vF.xy - uFoci[i]) * vec2(1.0, 1.3)));
  float u = pow(clamp(d / uWave.z, 0.0, 1.0), uWave.w);
  // In chips about as large as the pieces.
  vec2 c = floor(vF.xy * 90.0);
  float jit = fract(sin(dot(c, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
  if ((uSense.y - (uWave.x + u * (uWave.y - uWave.x) + 0.12 * jit)) * uSense.x < 0.0) discard;
}
`;
const BOARD_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aP;
layout(location=1) in vec3 aN;
layout(location=2) in float aMade;
uniform mat4 uVP;
uniform mat4 uBoard;
// Where the picture hangs, and how far its scenery is lowered.
uniform vec3 uHang;
out vec3 vP;
out vec3 vN;
out vec3 vL;
out vec3 vF;
flat out int vMade;
${DOME_GLSL}
void main() {
  vP = (uBoard * vec4(aP.xy + uHang.xy, aP.z, 1.0)).xyz - vec3(0.0, uHang.z, 0.0);
  vN = mat3(uBoard) * aN;
  vL = aP;
  vF = vec3(aP.xy + uHang.xy, aP.z);
  vMade = int(aMade + 0.5);
  gl_Position = uVP * vec4(uFlat ? vP : roomAt(vP), 1.0);
}
`.replace("uniform mat4 uVP;", "uniform mat4 uVP;\nuniform bool uFlat;");
const BOARD_FS = `#version 300 es
precision highp float;
in vec3 vP;
in vec3 vN;
in vec3 vL;
flat in int vMade;
// The ground the pieces are laid on, and 1; or 0 for a board left as bare wood.
uniform vec4 uTone;
out vec4 o;
${GLSL_COMMON}
${FORMED}
vec3 wood(vec2 mm, out float grain) {
  vec2 q = mm + 9.0 * noised(mm / 90.0).yz;
  float ring = noised(vec2(q.x / 7.0, q.y / 210.0)).x;
  float fine = noised(vec2(q.x / 0.9, q.y / 34.0)).x;
  grain = fine;
  return mix(vec3(0.50, 0.315, 0.155), vec3(0.66, 0.47, 0.27), ring) * (0.86 + 0.24 * fine);
}
void main() {
  formed();
  // Where a sliver's two sides meet, their normals can cancel.
  vec3 N = dot(vN, vN) > 1e-6 ? normalize(vN) : vec3(0.0, 0.0, 1.0), V = normalize(wallward(vP, uEye - roomAt(vP)));
  vec2 mm = vL.xy * 1000.0;
  float rough = 0.62, metal = 0.0, ao = 1.0, grain = 0.0;
  vec3 F0 = vec3(0.04), albedo;
  if (vMade == 0) {
    albedo = wood(mm, grain);
    // Brushed ground, thin enough in places to show the wood.
    if (uTone.a > 0.5) albedo = mix(albedo, uTone.rgb, 0.8 + 0.15 * noised(vec2(mm.x / 3.0, mm.y / 40.0)).x);
  } else if (vMade == 1) {
    // Plies, light and dark by turns as their grain runs across or along the cut.
    float ply = vL.z * 1000.0 / 1.5, band = step(0.5, fract(ply * 0.5));
    float f = 1.0 - smoothstep(0.3, 1.0, fwidth(ply));
    float n = noised(vec2((mm.x + mm.y) / 0.8, floor(ply) * 7.0)).x;
    albedo = mix(vec3(0.46, 0.29, 0.145), mix(vec3(0.33, 0.185, 0.085), vec3(0.64, 0.45, 0.255), band), f) * (0.85 + 0.25 * n);
    rough = 0.75;
  } else if (vMade == 2) {
    albedo = wood(mm, grain) * 0.9;
  } else if (vMade == 3) {
    metal = 1.0;
    albedo = vec3(0.83, 0.58, 0.24);
    F0 = albedo;
    rough = 0.24;
  } else {
    metal = 1.0;
    albedo = vec3(0.35, 0.27, 0.17);
    F0 = albedo;
    rough = 0.4;
  }
  vec3 col = shade(vP, N, V, albedo, metal, rough, F0, ao, 0.2, 1.0);
  o = vec4(col.r + col.g + col.b < 1e4 ? max(col, 0.0) : vec3(0.0), 1.0);
}
`;
const BOARD_SHADOW_FS = `#version 300 es
precision highp float;
out vec4 o;
${FORMED}
void main() { formed(); o = vec4(1.0); }
`;
const EXTRAS = {
  boardProg: [BOARD_VS, BOARD_FS], boardShadowProg: [BOARD_VS, BOARD_SHADOW_FS],
  mediaProg: [withMedia(TILE_VS), withMedia(TILE_FS)], mediaShadowProg: [withMedia(SHADOW_VS), withMedia(SHADOW_FS)],
  brightProg: [QUAD_VS, BRIGHT_FS], spreadProg: [QUAD_VS, SPREAD_FS], glowProg: [GLOW_VS, GLOW_FS] };
function extra(gl, name) {
  const programs = programsFor(gl);
  return (programs[name] ??= program(gl, ...EXTRAS[name]));
}

// How a layer's stones are listed for drawing. A tall picture that asks for rows
// (config.rows), such as a page that scrolls across one wall, lists its stones by height, and
// a frame draws only the rows within reach of its view. Stones that fly in or leave can be
// anywhere, so their picture is drawn whole. A wide picture set as columns (config.columns, in
// millimetres) lists its stones along the wall, and a frame draws only those within a column
// of its view: a stone that keeps within a column of its seat, as one flying within its column
// does in a flow paired within columns, never shows further off. Any other, such as one
// scattering when it has no partner in a flow, is listed after them, and drawn whole while
// any of them is on its way. Other pictures keep their own drawing order, and so their exact
// pixels. The lists follow from the stones and the picture's config alone, so the worker that
// cuts a picture can make them, and the page that draws it need not.
export function drawLists(L) {
  const byColumn = columns(L);
  return { columns: byColumn, rows: byColumn ? null : rows(L) };
}
function columns(L) {
  const w = L.pic?.cfg?.columns;
  if (!w) return null;
  const n = L.count, d = L.data, reach = w / 1000;
  const keep = [], roam = [];
  let from = Infinity, to = -Infinity, arc = 0, drop = 0, until = -Infinity;
  for (let i = 0; i < n; i++) {
    const o = i * TEXELS * 4;
    // How far it goes from its seat: leaving at speed, flying in from elsewhere, and falling
    // in from a side.
    const dur = d[o + 39] % 10, v = 1.2 * d[o + 26];
    const leaves = d[o + 24] < 1e5 && v > 0 && v * (dur + 2.6 * dur * dur) > reach;
    const flies = d[o + 30] < 1e5 && Math.abs(d[o + 28] - d[o]) > reach;
    const falls = d[o + 27] < 100 && 2.2 * d[o + 22] > reach;
    if (!leaves && !flies && !falls) {
      keep.push(i);
      // How high it rises on its way, for the shadow it throws: the arc of a flight, or the
      // height it falls from, until it is seated, or until it leaves.
      if (d[o + 30] < 1e5) arc = Math.max(arc, 1.4 * Math.min(0.55, 0.3 * Math.hypot(d[o + 28] - d[o], d[o + 29] - d[o + 1])));
      drop = Math.max(drop, d[o + 22]);
      until = Math.max(until, d[o + 2], d[o + 24] < 1e5 ? d[o + 24] : -Infinity);
      continue;
    }
    roam.push(i);
    from = Math.min(from, leaves ? d[o + 24] : flies ? d[o + 30] : d[o + 2] - d[o + 23] * 1.2);
    to = Math.max(to, leaves ? d[o + 24] + dur : d[o + 2]);
  }
  const byX = (a, b) => d[a * TEXELS * 4] - d[b * TEXELS * 4] || a - b;
  keep.sort(byX);
  roam.sort(byX);
  const xs = (list) => Float32Array.from(list, (i) => d[i * TEXELS * 4]);
  return { order: Uint32Array.from([...keep, ...roam]), x: xs(keep), roam: xs(roam), on: [from, to], reach, arc, drop, until };
}
function rows(L) {
  if (!L.pic?.cfg?.rows) return null;
  const n = L.count, d = L.data;
  let reach = 0.15;
  for (let i = 0; i < n; i++) {
    const o = i * TEXELS * 4;
    if (d[o + 24] < 1e5 || d[o + 30] < 1e5) return null;
    reach = Math.max(reach, d[o + 22] * 2.4 + 0.05);
  }
  const order = new Uint32Array(n).map((_, i) => i).sort((a, b) => d[a * TEXELS * 4 + 1] - d[b * TEXELS * 4 + 1] || a - b);
  return { order, y: Float32Array.from(order, (i) => d[i * TEXELS * 4 + 1]), reach };
}

// Whether any of a layer's pieces is, or flies in from, something other than stone, or stands
// on a plane off the wall.
function hasMedia({ data, count }) {
  for (let i = 0; i < count; i++) if (data[i * TEXELS * 4 + 15] >= 10 || data[i * TEXELS * 4 + 31] > 5 || data[i * TEXELS * 4 + 35] >= 100) return true;
  return false;
}
// How far off the wall a layer's pieces stand, in metres, where any stands on a plane.
function depthOf({ data, count }) {
  let z = 0;
  for (let i = 0; i < count; i++) if (data[i * TEXELS * 4 + 31] > 5) z = Math.max(z, data[i * TEXELS * 4 + 21], data[i * TEXELS * 4 + 31] / 10000);
  return z;
}

// Whether two arrays hold the same bytes, read four at a time where both allow it. It stops
// at the first difference, so only arrays that are the same are read to the end.
function equal(a, b) {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  const words = a.length % 4 === 0 && a.byteOffset % 4 === 0 && b.byteOffset % 4 === 0;
  const x = words ? new Int32Array(a.buffer, a.byteOffset, a.length / 4) : a;
  const y = words ? new Int32Array(b.buffer, b.byteOffset, b.length / 4) : b;
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false;
  return true;
}

// opts: W, H (band pixels), FOVY, shutter (s), aperture (m), timeline (cameraAt, rigAt, layersAt).
export function createRenderer(gl, opts) {
  const { W, H } = opts;
  const resources = [];
  const own = (kind, value) => { resources.push([kind, value]); return value; };
  let disposed = false;
  function dispose() {
    if (disposed) return;
    disposed = true;
    for (const [kind, value] of resources.reverse()) gl[`delete${kind}`](value);
    resources.length = 0;
  }
  try {
    if (!gl.getExtension("EXT_color_buffer_float")) fail("EXT_color_buffer_float is missing");
    const aniso = gl.getExtension("EXT_texture_filter_anisotropic");
    const { tileProg, shadowProg, bedProg, clearProg, accProg, prepProg, tileMaxProg, dilateProg, blurProg, finalProg } = programsFor(gl);

    // Rows of one-byte textures (the sinopia) are packed with no padding at any width.
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    function tex(w, h, internal, format, type, data, filter, mips) {
      const t = own("Texture", gl.createTexture());
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, type, data);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      if (mips) {
        gl.generateMipmap(gl.TEXTURE_2D);
        if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8);
      }
      return t;
    }

    // The triangles of every stone, listed in the given order so a run of stones can be drawn.
    function stoneVao(count, mesh, order) {
      const vao = own("VertexArray", gl.createVertexArray());
      gl.bindVertexArray(vao);
      const ids = new Uint32Array(count * mesh.verts);
      for (let i = 0; i < count; i++) for (let k = 0; k < mesh.verts; k++) ids[i * mesh.verts + k] = i * 64 + k;
      const per = mesh.index.length;
      const ix = new Uint32Array(count * per);
      for (let j = 0; j < count; j++) {
        const i = order ? order[j] : j;
        for (let k = 0; k < per; k++) ix[j * per + k] = i * mesh.verts + mesh.index[k];
      }
      const vb = own("Buffer", gl.createBuffer());
      gl.bindBuffer(gl.ARRAY_BUFFER, vb);
      gl.bufferData(gl.ARRAY_BUFFER, ids, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribIPointer(0, 1, gl.UNSIGNED_INT, 0, 0);
      const eb = own("Buffer", gl.createBuffer());
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, eb);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ix, gl.STATIC_DRAW);
      gl.bindVertexArray(null);
      return { vao, count: ix.length, per, buffers: [vb, eb] };
    }

    function boardVao(mesh) {
      const vao = own("VertexArray", gl.createVertexArray());
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, own("Buffer", gl.createBuffer()));
      gl.bufferData(gl.ARRAY_BUFFER, mesh, gl.STATIC_DRAW);
      for (const [i, size, at] of [[0, 3, 0], [1, 3, 3], [2, 1, 6]]) {
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(i, size, gl.FLOAT, false, BOARD_STRIDE * 4, at * 4);
      }
      gl.bindVertexArray(null);
      return { vao, count: mesh.length / BOARD_STRIDE };
    }

    // Pictures cut alike, as copies of one scene are, share one ownership map: a map that is the
    // same, texel for texel, as one already uploaded takes its texture.
    const owners = [];
    function ownTexture(L) {
      const { w, h, own } = L.bed;
      const same = owners.find((o) => o.w === w && o.h === h && equal(o.data, own));
      if (same) {
        L.bed.own = same.data;
        return same.tex;
      }
      const t = tex(w, h, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, own, gl.LINEAR, false);
      owners.push({ w, h, data: own, tex: t });
      return t;
    }

    // A layer: one shot's stones and its bed, uploaded once, and drawn by the lists the worker
    // that cut it made, or that are made here for a film cut on the page.
    function addLayer(L) {
      const instH = Math.ceil(L.count / PER_ROW);
      const data = new Float32Array(PER_ROW * TEXELS * instH * 4);
      data.set(L.data);
      const lists = (L.lists ??= drawLists(L)), order = (lists.columns ?? lists.rows)?.order;
      const g = {
        inst: tex(PER_ROW * TEXELS, instH, gl.RGBA32F, gl.RGBA, gl.FLOAT, data, gl.NEAREST, false),
        rows: lists.rows,
        media: hasMedia(L),
        depth: Math.max(depthOf(L), ...(L.planes || []).map((p) => p.depth / 1000)),
        boards: (L.boards || []).map((b) => ({ ...b, ...boardVao(b.mesh) })),
        columns: lists.columns,
        stones: stoneVao(L.count, MESH, order),
        casters: stoneVao(L.count, shadowMesh(), order),
        own: ownTexture(L),
        // A picture with no arriving figures, or no sinopia, has a single texel of each.
        own2: L.bed.own2.length === 4 ? tex(1, 1, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, L.bed.own2, gl.LINEAR, false) : tex(L.bed.w, L.bed.h, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, L.bed.own2, gl.LINEAR, false),
        sin: L.bed.sin.length === 1 ? tex(1, 1, gl.R8, gl.RED, gl.UNSIGNED_BYTE, L.bed.sin, gl.LINEAR, true) : tex(L.bed.w, L.bed.h, gl.R8, gl.RED, gl.UNSIGNED_BYTE, L.bed.sin, gl.LINEAR, true)
      };
      L.gpu = g;
      return L;
    }

    function depthTarget(size) {
      const t = own("Texture", gl.createTexture());
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, size, size, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
      const fb = own("Framebuffer", gl.createFramebuffer());
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, t, 0);
      gl.drawBuffers([gl.NONE]);
      gl.readBuffer(gl.NONE);
      return { t, fb, size };
    }
    const SH = opts.shadowSize || 4096;
    const keySh = depthTarget(SH);
    let frontSh = null, castSh = null;
    let blooms = null;

    function colorTarget(w, h, withDepth, attachments) {
      const fb = own("Framebuffer", gl.createFramebuffer());
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      const ts = [];
      for (let a = 0; a < (attachments || 1); a++) {
        const t = tex(w, h, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, null, gl.LINEAR, false);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + a, gl.TEXTURE_2D, t, 0);
        ts.push(t);
      }
      if (ts.length > 1) gl.drawBuffers(ts.map((_, a) => gl.COLOR_ATTACHMENT0 + a));
      let d = null;
      if (withDepth) {
        d = own("Texture", gl.createTexture());
        gl.bindTexture(gl.TEXTURE_2D, d);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, w, h, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, d, 0);
      }
      const st = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
      if (st !== gl.FRAMEBUFFER_COMPLETE) fail("framebuffer incomplete " + st);
      return { t: ts[0], ts, fb, d, w, h };
    }
    const scene = colorTarget(W, H, true);
    const acc = colorTarget(W, H, false);
    const hw = Math.ceil(W / 2);
    const hh = Math.ceil(H / 2);
    const half = colorTarget(hw, hh, false);
    const tileMax = colorTarget(Math.ceil(hw / 8), Math.ceil(hh / 8), false);
    const tileDil = colorTarget(Math.ceil(hw / 8), Math.ceil(hh / 8), false);
    const blurred = colorTarget(hw, hh, false, 2);

    const bedVao = own("VertexArray", gl.createVertexArray());
    const bedBuf = own("Buffer", gl.createBuffer());
    gl.bindVertexArray(bedVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, bedBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(12), gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    // The bed of a dome is a grid numbered by its vertices, with nothing to read.
    const gridVao = own("VertexArray", gl.createVertexArray());
    gl.bindVertexArray(null);

    function setLights(prog, L) {
      const u = prog.u;
      const r = L.rig;
      gl.uniform3fv(u.uEye, L.eye);
      gl.uniform4fv(u.uDome, bent);
      gl.uniform3fv(u.uKeyDir, r.keyDir);
      gl.uniform3fv(u.uKeyCol, r.keyCol);
      gl.uniform3fv(u.uFillDir, r.fillDir);
      gl.uniform3fv(u.uFillCol, r.fillCol);
      // Point lights: world position and power, and colour.
      const pts = new Float32Array(POINTS * 4);
      const cols = new Float32Array(POINTS * 3);
      (r.points || []).slice(0, POINTS).forEach((pt, i) => {
        pts.set([pt.pos[0], pt.pos[1], pt.pos[2], pt.power], i * 4);
        cols.set(pt.color, i * 3);
      });
      gl.uniform4fv(u.uPt, pts);
      gl.uniform3fv(u.uPtCol, cols);
      const lamp = L.lamp;
      gl.uniform4fv(u.uLamp, lamp ? [...lamp.pos, lamp.power] : [0, 0, 0, 0]);
      gl.uniform4fv(u.uLampCol, lamp ? [...lamp.color, lamp.cone] : [0, 0, 0, 1]);
      gl.uniform3fv(u.uSky, r.sky);
      gl.uniform3fv(u.uGround, r.ground);
      gl.uniformMatrix4fv(u.uKeyM, false, L.keyM);
      gl.uniform2f(u.uKeyTx, L.keyR, 0.00035);
      gl.uniform1f(u.uSpin, L.spin);
      gl.activeTexture(gl.TEXTURE5);
      gl.bindTexture(gl.TEXTURE_2D, keySh.t);
      gl.uniform1i(u.uKeySh, 5);
      // The shadows of the light near the wall, if one throws any.
      const cast = L.cast;
      gl.activeTexture(gl.TEXTURE6);
      gl.bindTexture(gl.TEXTURE_2D, (cast ? castSh : keySh).t);
      gl.uniform1i(u.uCastSh, 6);
      gl.uniform4fv(u.uCast, cast ? [...cast.at, 1] : [0, 0, 1, 0]);
      gl.uniform4fv(u.uCastM, cast ? cast.map : [0, 0, 1, 1]);
      gl.uniform3fv(u.uCastTx, cast ? [1.1 / SH, cast.lift, cast.top] : [0, 0, 1]);
    }

    // Footprint of the view on the wall, padded.
    function footprint(view, proj, eye) {
      const inv = invert(mat4Mul(proj, view));
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      if (dome) {
        // The view of a dome is found ray by ray, and goes no further than the pictures on it.
        for (let j = 0; j <= 12; j++) {
          for (let i = 0; i <= 20; i++) {
            const q = xform(inv, [i / 10 - 1, j / 6 - 1, 1]);
            const p = wallAt(dome, meets(dome, eye, v3norm([q[0] / q[3] - eye[0], q[1] / q[3] - eye[1], q[2] / q[3] - eye[2]])));
            x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]);
            y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]);
          }
        }
        const pad = 0.08 * Math.max(x1 - x0, y1 - y0) + 0.004;
        return [Math.max(x0 - pad, wall[0]), Math.min(x1 + pad, wall[1]), Math.max(y0 - pad, wall[2]), Math.min(y1 + pad, wall[3])];
      }
      for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0]]) {
        const a = xform(inv, [x, y, -1]);
        const b = xform(inv, [x, y, 1]);
        const p0 = [a[0] / a[3], a[1] / a[3], a[2] / a[3]];
        const p1 = [b[0] / b[3], b[1] / b[3], b[2] / b[3]];
        const dz = p1[2] - p0[2];
        const t = clamp(dz < -1e-6 ? -p0[2] / dz : 1, 0, 1);
        const px = p0[0] + (p1[0] - p0[0]) * t;
        const py = p0[1] + (p1[1] - p0[1]) * t;
        x0 = Math.min(x0, px); x1 = Math.max(x1, px);
        y0 = Math.min(y0, py); y1 = Math.max(y1, py);
      }
      const pad = 0.06 * Math.max(x1 - x0, y1 - y0) + 0.004;
      return [x0 - pad, x1 + pad, y0 - pad, y1 + pad];
    }

    function camMatrices(t, jitter) {
      const cam = opts.timeline.cameraAt(t);
      const near = cam.near ?? Math.max(0.004, cam.dist * 0.04);
      const far = cam.far ?? Math.min(8.0, cam.dist * 4 + 0.5);
      const view = lookAt(cam.eye, cam.target, cam.up);
      const proj = perspective(cam.fovy ?? opts.FOVY, W / H, near, far);
      proj[8] += (jitter[0] * 2) / W;
      proj[9] += (jitter[1] * 2) / H;
      return { cam, near, far, view, proj, vp: mat4Mul(proj, view) };
    }

    // The dome the wall is bent into, if it is, as its crown and radius, and the stretch of the
    // flat wall its pictures cover.
    const dome = opts.timeline.dome || null;
    // The last number is how far the wall reaches from the crown, or 0 for a flat one.
    const bent = dome ? [dome.x, dome.y, dome.R, 1] : [0, 0, 1, 0];
    let wall = [-1e9, 1e9, -1e9, 1e9];
    const GRID = 160;

    const noTrail = new Float32Array(TRAIL * 4);
    // The insets of the pictures in the frame being drawn, and the pointer as the stones read
    // it: its trail, each point marked with the inset it belongs to, and the insets within reach.
    let insets = [];
    const marked = new Float32Array(TRAIL * 4), near = new Float32Array(INSETS * 4);
    function setPointer(u, t) {
      const pointer = opts.pointerAt?.(t);
      const n = pointer ? insetsNear(pointer.head, insets, near) : 0;
      gl.uniform4fv(u.uPointer, pointer?.head || [0, 0, 0, 1]);
      gl.uniform4fv(u.uTrail, pointer ? markTrail(pointer.head, pointer.trail, near, n, marked) : noTrail);
      gl.uniform4fv(u.uInset, near);
      gl.uniform1i(u.uInsets, n);
    }
    // The first stone at or past h, in a layer's rows or columns.
    function rowAt(y, h) {
      let lo = 0, hi = y.length;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (y[mid] < h) lo = mid + 1; else hi = mid; }
      return lo;
    }
    // fp: the wall in view, [x0, x1, y0, y1]; stones listed by row or column outside it are
    // skipped. slope: how far the key light throws a shadow sideways for each metre a stone
    // rises, when drawing shadows.
    // Where a layer's boards stand at t, filled out to as many as the shaders hold.
    function posesFor(layer, t) {
      const poses = posesAt(layer, t), all = new Float32Array(PLANES * 16);
      for (let i = 0; i < PLANES; i++) all.set(poses[i] || poses[0], i * 16);
      return all;
    }
    function drawBoards(layer, vp, t, shadow) {
      if (!layer.gpu.boards.length) return;
      const prog = extra(gl, shadow ? "boardShadowProg" : "boardProg"), poses = posesAt(layer, t), slid = shiftAt(layer, t), front = frontAt(layer, t);
      gl.useProgram(prog.p);
      gl.uniformMatrix4fv(prog.u.uVP, false, vp);
      if (front) {
        gl.uniform2fv(prog.u.uFoci, front.foci);
        gl.uniform4fv(prog.u.uWave, front.wave);
      }
      gl.uniform1i(prog.u.uFlat, shadow || !dome ? 1 : 0);
      if (!shadow) setLights(prog, lit);
      gl.disable(gl.CULL_FACE);
      for (const b of layer.gpu.boards) {
        if (shadow && !b.shade) continue;
        gl.uniformMatrix4fv(prog.u.uBoard, false, poses[b.plane]);
        gl.uniform3f(prog.u.uHang, layer.world[0] + slid[0], layer.world[1] + slid[1], b.stays ? 0 : loweredAt(layer, t));
        gl.uniform2f(prog.u.uSense, front && !b.stays ? front.sense : 0, t);
        if (!shadow) gl.uniform4fv(prog.u.uTone, b.tone ? [...b.tone, 1] : [0, 0, 0, 0]);
        gl.bindVertexArray(b.vao);
        gl.drawArrays(gl.TRIANGLES, 0, b.count);
      }
      if (!shadow) gl.enable(gl.CULL_FACE);
    }
    function drawStones(prog, layer, geo, vp, t, fp, slope = 0) {
      const shadow = prog === shadowProg;
      if (layer.gpu.media) prog = extra(gl, shadow ? "mediaShadowProg" : "mediaProg");
      gl.useProgram(prog.p);
      if (layer.gpu.media) {
        gl.uniformMatrix4fv(prog.u.uPlanes, false, posesFor(layer, t));
        const glows = glowsAt(layer, t);
        if (!shadow) gl.uniform1fv(prog.u.uGlow, Float32Array.from({ length: PLANES }, (_, i) => glows[i] ?? 1));
      }
      if (layer.gpu.media && !shadow) {
        setLights(prog, lit);
        gl.uniform1f(prog.u.uEmit, 1.0);
      }
      gl.uniformMatrix4fv(prog.u.uVP, false, vp);
      // The key light's shadows are thrown on the flat wall.
      gl.uniform4fv(prog.u.uDome, shadow ? [0, 0, 1, 0] : bent);
      if (shadow) gl.uniform4fv(prog.u.uThrow, thrower);
      gl.uniform1f(prog.u.uTime, t);
      setPointer(prog.u, t);
      gl.activeTexture(gl.TEXTURE7);
      gl.bindTexture(gl.TEXTURE_2D, layer.gpu.inst);
      gl.uniform1i(prog.u.uInst, 7);
      // Each picture has its own water wave and its own flicker for lit smalti.
      gl.uniform4fv(prog.u.uRipple, layer.ripple || [1, 0, 0, 0]);
      gl.uniform1f(prog.u.uFlicker, layer.flicker || 0);
      gl.uniform4fv(prog.u.uRise, layer.rise || NO_RISE);
      gl.uniform4fv(prog.u.uSettle, layer.settle || NO_RISE);
      gl.uniform4fv(prog.u.uGather, layer.gather || NO_RISE);
      gl.uniform2fv(prog.u.uFly, layer.fly || NO_FLY);
      gl.uniform2fv(prog.u.uShift, shiftAt(layer, t));
      gl.bindVertexArray(geo.vao);
      const R = layer.gpu.rows, C = layer.gpu.columns;
      // The stretches of the layer's list to draw, as [first, last) pairs.
      const spans = [];
      if (C) {
        // A stone a little past the reach can still throw its shadow into the view, from as
        // high as it rises while any is on its way, or a pointer lifts it.
        const lift = Math.max(layer.fly?.[1] ?? 0, layer.rise?.[2] ?? 0, layer.settle?.[2] ?? 0);
        const high = (t <= Math.max(C.until, layer.settle?.[1] ?? -Infinity) ? C.arc * (layer.fly?.[0] ?? 1) + lift + C.drop : 0) + 0.02;
        const reach = C.reach + slope * high;
        spans.push(rowAt(C.x, fp[0] - reach), rowAt(C.x, fp[1] + reach));
        const n = C.x.length, all = t >= C.on[0] && t <= C.on[1];
        if (C.roam.length) spans.push(n + (all ? 0 : rowAt(C.roam, fp[0] - reach)), n + (all ? C.roam.length : rowAt(C.roam, fp[1] + reach)));
      } else if (R) spans.push(rowAt(R.y, fp[2] - R.reach), rowAt(R.y, fp[3] + R.reach));
      else spans.push(0, layer.count);
      for (let i = 0; i < spans.length; i += 2) {
        const [first, last] = [spans[i], spans[i + 1]];
        if (last > first) gl.drawElements(gl.TRIANGLES, (last - first) * geo.per, gl.UNSIGNED_INT, first * geo.per * 4);
      }
    }

    let thrower = [0, 0, 0, 0], lit = null;
    function lightsAt(t, layers) {
      const C = camMatrices(t, [0, 0]);
      if (dome) wall = layers.reduce((w, l) => [Math.min(w[0], l.world[0]), Math.max(w[1], l.world[0] + l.W / 1000), Math.min(w[2], l.world[1] - l.H / 1000), Math.max(w[3], l.world[1])], [1e9, -1e9, 1e9, -1e9]);
      if (dome) bent[3] = Math.max(1e-3, Math.min(dome.x - wall[0], wall[1] - dome.x, dome.y - wall[2], wall[3] - dome.y));
      const fp = footprint(C.view, C.proj, C.cam.eye);
      const rig = opts.timeline.rigAt(t);
      const cx = (fp[0] + fp[1]) / 2;
      const cy = (fp[2] + fp[3]) / 2;
      const kd = rig.keyDir;
      const keyView = lookAt([cx + kd[0], cy + kd[1], kd[2]], [cx, cy, 0], [0, 0, 1]);
      const deep = Math.max(...layers.map((l) => l.gpu.depth), 0);
      let lx0 = 1e9, lx1 = -1e9, ly0 = 1e9, ly1 = -1e9, lz0 = 1e9, lz1 = -1e9;
      for (const x of [fp[0], fp[1]]) {
        for (const y of [fp[2], fp[3]]) {
          for (const z of [0, Math.max(0.05, deep)]) {
            const p = xform(keyView, [x, y, z]);
            lx0 = Math.min(lx0, p[0]); lx1 = Math.max(lx1, p[0]);
            ly0 = Math.min(ly0, p[1]); ly1 = Math.max(ly1, p[1]);
            lz0 = Math.min(lz0, -p[2]); lz1 = Math.max(lz1, -p[2]);
          }
        }
      }
      // Over the wide stretches of a dome the light starts further off, to clear every stone.
      const keyM = mat4Mul(dome ? ortho(lx0, lx1, ly0, ly1, lz0 - 1, lz1 + 0.1) : deep ? ortho(lx0, lx1, ly0, ly1, lz0 - 0.6, lz1 + 0.1) : ortho(lx0, lx1, ly0, ly1, 0.2, 2.5), keyView);
      const L = { eye: C.cam.eye, rig, keyM, keyR: deep ? Math.max(0.8 / SH, 0.006 / (lx1 - lx0)) : 0.8 / SH, spin: 0, footprint: fp, lamp: opts.lampAt?.() || null };
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.disable(gl.BLEND);
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(1.5, 3.0);
      gl.disable(gl.CULL_FACE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, keySh.fb);
      gl.viewport(0, 0, SH, SH);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      const slope = Math.hypot(kd[0], kd[1]) / Math.max(kd[2], 0.05);
      for (const layer of layers) drawStones(shadowProg, layer, layer.gpu.casters, keyM, t, fp, slope);
      for (const layer of layers) drawBoards(layer, keyM, t, true);
      // A picture set in front is shaded only by its own stones, never by the stones flying
      // past behind it.
      const front = layers.filter((layer) => layer.scene.front);
      if (front.length) {
        frontSh ??= depthTarget(SH);
        gl.bindFramebuffer(gl.FRAMEBUFFER, frontSh.fb);
        gl.clear(gl.DEPTH_BUFFER_BIT);
        for (const layer of front) drawStones(shadowProg, layer, layer.gpu.casters, keyM, t, fp, slope);
      }
      const lead = rig.points?.[0];
      if (lead?.casts && lead.power > 0) {
        castSh ??= depthTarget(SH);
        const at = dome ? wallAt(dome, lead.pos) : lead.pos;
        const top = Math.min(0.9, 0.92 * at[2]), w = fp[1] - fp[0], h = fp[3] - fp[2];
        const m = new Float32Array([2 / w, 0, 0, 0, 0, 2 / h, 0, 0, 0, 0, -2 / top, 0, -(fp[0] + fp[1]) / w, -(fp[2] + fp[3]) / h, 1, 1]);
        L.cast = { at, map: [fp[0], fp[2], 1 / w, 1 / h], top, lift: Math.max(0.00035, (0.6 * Math.max(w, h)) / SH) };
        gl.bindFramebuffer(gl.FRAMEBUFFER, castSh.fb);
        gl.clear(gl.DEPTH_BUFFER_BIT);
        thrower = [...at, 1];
        for (const layer of layers) drawStones(shadowProg, layer, layer.gpu.casters, m, t, fp, 1);
        thrower = [0, 0, 0, 0];
      }
      gl.disable(gl.POLYGON_OFFSET_FILL);
      return L;
    }

    function bindTex(unit, t, loc) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.uniform1i(loc, unit);
    }

    function setBed(u, suffix, layer, unit0, t) {
      const slid = shiftAt(layer, t);
      bindTex(unit0, layer.gpu.inst, u["uInst" + suffix]);
      bindTex(unit0 + 1, layer.gpu.own, u["uOwn" + suffix]);
      bindTex(unit0 + 2, layer.gpu.own2, u["uOwn2" + suffix]);
      bindTex(unit0 + 3, layer.gpu.sin, u["uSin" + suffix]);
      gl.uniform4f(u["uPanel" + suffix], layer.world[0] + slid[0], layer.world[1] + slid[1], layer.W, layer.H);
      gl.uniform3fv(u["uGrout" + suffix], layer.grout);
      gl.uniform2fv(u["uWet" + suffix], layer.wet);
      if (u["uRise" + suffix]) gl.uniform4fv(u["uRise" + suffix], layer.rise || (layer.gather ? DRAWN : NO_RISE));
      if (u["uSettle" + suffix]) gl.uniform4fv(u["uSettle" + suffix], layer.settle || NO_RISE);
    }

    function renderScene(t, jitter, L, layers, lensOut) {
      const C = camMatrices(t, jitter);
      L.eye = C.cam.eye;
      lit = L;
      gl.bindFramebuffer(gl.FRAMEBUFFER, scene.fb);
      gl.viewport(0, 0, W, H);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.disable(gl.BLEND);
      gl.clearColor(0.004, 0.004, 0.005, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      // Stones first, so the mortar they cover is never shaded.
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.BACK);
      gl.useProgram(tileProg.p);
      setLights(tileProg, L);
      gl.uniform1f(tileProg.u.uEmit, 1.0);
      for (const layer of layers) if (!layer.scene.front) drawStones(tileProg, layer, layer.gpu.stones, C.vp, t, L.footprint);
      for (const layer of layers) if (!layer.scene.front) drawBoards(layer, C.vp, t, false);
      // The bed covers the footprint of the view.
      const fp = L.footprint;
      gl.bindBuffer(gl.ARRAY_BUFFER, bedBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, new Float32Array([fp[0], fp[2], fp[1], fp[2], fp[1], fp[3], fp[0], fp[2], fp[1], fp[3], fp[0], fp[3]]));
      // A picture set in front stays in front of every stone that flies past it.
      const drawBed = () => dome ? gl.drawArrays(gl.TRIANGLES, 0, GRID * GRID * 6) : gl.drawArrays(gl.TRIANGLES, 0, 6);
      const setSpan = (prog) => {
        gl.uniform1i(prog.u.uGrid, dome ? GRID : 0);
        gl.uniform4f(prog.u.uSpan, fp[0], fp[2], fp[1], fp[3]);
        gl.uniform4fv(prog.u.uDome, bent);
      };
      const front = layers.filter((layer) => layer.scene.front);
      if (front.length) {
        gl.disable(gl.CULL_FACE);
        gl.depthFunc(gl.ALWAYS);
        gl.colorMask(false, false, false, false);
        gl.useProgram(clearProg.p);
        gl.uniformMatrix4fv(clearProg.u.uVP, false, C.vp);
        gl.uniform1f(clearProg.u.uTime, t);
        setSpan(clearProg);
        gl.bindVertexArray(dome ? gridVao : bedVao);
        for (const layer of front) {
          setBed(clearProg.u, "B", layer, 8, t);
          drawBed();
        }
        gl.colorMask(true, true, true, true);
        gl.depthFunc(gl.LEQUAL);
        gl.enable(gl.CULL_FACE);
        gl.activeTexture(gl.TEXTURE5);
        gl.bindTexture(gl.TEXTURE_2D, frontSh.t);
        for (const layer of front) drawStones(tileProg, layer, layer.gpu.stones, C.vp, t, L.footprint);
        gl.activeTexture(gl.TEXTURE5);
        gl.bindTexture(gl.TEXTURE_2D, keySh.t);
      }
      gl.disable(gl.CULL_FACE);
      gl.useProgram(bedProg.p);
      setLights(bedProg, L);
      const u = bedProg.u;
      gl.uniformMatrix4fv(u.uVP, false, C.vp);
      gl.uniform1f(u.uTime, t);
      setPointer(u, t);
      gl.uniform3fv(u.uCoat, opts.coat);
      gl.uniform3fv(u.uSinopia, opts.sinopia);
      setSpan(bedProg);
      gl.bindVertexArray(dome ? gridVao : bedVao);
      // The pictures in pairs, the newest two last, and then each picture set in front on its
      // own, shaded only by its own stones.
      const back = layers.filter((layer) => !layer.scene.front), pairs = [];
      for (let i = back.length; i > 0; i -= 2) pairs.unshift([back[i - 1], i > 1 ? back[i - 2] : null]);
      // With no picture behind those set in front, the first of them lays the bare bed under
      // them all first.
      if (!pairs.length && front.length) pairs.push([front[0], null, true]);
      for (const layer of front) pairs.push([layer, null]);
      pairs.forEach(([B, A, bare], k) => {
        const inFront = B.scene.front && !bare;
        setBed(u, "B", B, 8, t);
        setBed(u, "A", A || B, 12, t);
        gl.uniform1i(u.uHasA, A ? 1 : 0);
        gl.uniform1i(u.uOver, k ? 1 : 0);
        gl.uniform1i(u.uFront, inFront ? 1 : 0);
        gl.activeTexture(gl.TEXTURE5);
        gl.bindTexture(gl.TEXTURE_2D, inFront ? frontSh.t : keySh.t);
        drawBed();
      });
      // The lights that can be seen, over the stones and the bed.
      const seen = (L.rig.points || []).filter((p) => p.glow > 0 && p.power > 0);
      if (seen.length) {
        const prog = extra(gl, "glowProg"), rig = opts.timeline.rigAt(t), f = 1 / Math.tan((C.cam.fovy ?? opts.FOVY) / 2);
        gl.useProgram(prog.p);
        gl.uniformMatrix4fv(prog.u.uVP, false, C.vp);
        gl.uniform2f(prog.u.uSize, f * H / W, f);
        gl.bindVertexArray(gridVao);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE);
        gl.depthMask(false);
        rig.points.forEach((p) => {
          if (!(p.glow > 0 && p.power > 0)) return;
          gl.uniform4f(prog.u.uAt, ...p.pos, p.glow);
          gl.uniform3fv(prog.u.uTint, p.color.map((v) => v * p.shine));
          gl.drawArrays(gl.TRIANGLES, 0, 6);
        });
        gl.depthMask(true);
        gl.disable(gl.BLEND);
      }
      if (lensOut) {
        const fpx = (H / 2) / Math.tan((C.cam.fovy ?? opts.FOVY) / 2);
        lensOut.near = C.near;
        lensOut.far = C.far;
        lensOut.focus = C.cam.focus || C.cam.dist;
        lensOut.k = (C.cam.aperture || opts.aperture) * fpx;
      }
    }

    function quad(prog) {
      gl.useProgram(prog.p);
      gl.bindVertexArray(null);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    function render(t, subframes) {
      const n = Math.max(1, subframes | 0);
      const layers = opts.timeline.layersAt(t);
      insets = wallInsets(layers);
      const look = opts.timeline.lookAt(t);
      gl.bindFramebuffer(gl.FRAMEBUFFER, acc.fb);
      gl.viewport(0, 0, W, H);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      const lens = {};
      if (layers.length && look.fade > 0) {
        const L = lightsAt(t, layers);
        for (let i = 0; i < n; i++) {
          const ts = n > 1 ? t + ((i + 0.5) / n - 0.5) * opts.shutter : t;
          const jitter = n > 1 ? [halton(i + 1, 2) - 0.5, halton(i + 1, 3) - 0.5] : [0, 0];
          L.spin = i / n;
          renderScene(ts, jitter, L, layers, lens);
          gl.bindFramebuffer(gl.FRAMEBUFFER, acc.fb);
          gl.viewport(0, 0, W, H);
          gl.disable(gl.DEPTH_TEST);
          gl.enable(gl.BLEND);
          gl.blendFunc(gl.ONE, gl.ONE);
          gl.useProgram(accProg.p);
          bindTex(0, scene.t, accProg.u.uSrc);
          gl.uniform1f(accProg.u.uW, 1 / n);
          quad(accProg);
          gl.disable(gl.BLEND);
        }
      }
      const useDof = lens.k > 0 && lens.k * (1 / (lens.focus * 0.85) - 1 / lens.focus) > 1.0;
      const lensV = [lens.near || 0.01, lens.far || 1, lens.focus || 1, lens.k || 0];
      gl.disable(gl.DEPTH_TEST);
      if (useDof) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, half.fb);
        gl.viewport(0, 0, hw, hh);
        gl.useProgram(prepProg.p);
        bindTex(0, acc.t, prepProg.u.uSrc);
        bindTex(1, scene.d, prepProg.u.uDepth);
        gl.uniform2f(prepProg.u.uTexel, 1 / W, 1 / H);
        gl.uniform4fv(prepProg.u.uLens, lensV);
        quad(prepProg);
        gl.bindFramebuffer(gl.FRAMEBUFFER, tileMax.fb);
        gl.viewport(0, 0, tileMax.w, tileMax.h);
        gl.useProgram(tileMaxProg.p);
        bindTex(0, half.t, tileMaxProg.u.uHalf);
        gl.uniform2f(tileMaxProg.u.uHalfSize, hw, hh);
        quad(tileMaxProg);
        gl.bindFramebuffer(gl.FRAMEBUFFER, tileDil.fb);
        gl.useProgram(dilateProg.p);
        bindTex(0, tileMax.t, dilateProg.u.uTile);
        gl.uniform2f(dilateProg.u.uTileTexel, 1 / tileMax.w, 1 / tileMax.h);
        quad(dilateProg);
        gl.bindFramebuffer(gl.FRAMEBUFFER, blurred.fb);
        gl.viewport(0, 0, hw, hh);
        gl.useProgram(blurProg.p);
        bindTex(0, half.t, blurProg.u.uHalf);
        bindTex(1, tileDil.t, blurProg.u.uTile);
        gl.uniform2f(blurProg.u.uTexel, 1 / hw, 1 / hh);
        gl.uniform1f(blurProg.u.uMaxR, 30 * W / 1920);
        quad(blurProg);
      }
      if (look.bloom > 0) {
        const bright = extra(gl, "brightProg"), spread = extra(gl, "spreadProg");
        blooms ??= Array.from({ length: 6 }, (_, i) => colorTarget(Math.max(2, W >> (i + 1)), Math.max(2, H >> (i + 1)), false));
        const pass = (prog, from, to, w) => {
          gl.bindFramebuffer(gl.FRAMEBUFFER, to.fb);
          gl.viewport(0, 0, to.w, to.h);
          gl.useProgram(prog.p);
          bindTex(0, from.t, prog.u.uSrc);
          gl.uniform2f(prog.u.uTexel, 1 / from.w, 1 / from.h);
          if (prog === bright) gl.uniform1f(prog.u.uFloor, w);
          else gl.uniform1f(prog.u.uW, w);
          quad(prog);
        };
        gl.disable(gl.BLEND);
        pass(bright, acc, blooms[0], look.bloomFloor);
        for (let i = 1; i < blooms.length; i++) pass(spread, blooms[i - 1], blooms[i], 1);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE);
        for (let i = blooms.length - 1; i > 0; i--) pass(spread, blooms[i], blooms[i - 1], 0.85);
        gl.disable(gl.BLEND);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, W, H);
      gl.useProgram(finalProg.p);
      bindTex(4, look.bloom > 0 ? blooms[0].t : acc.t, finalProg.u.uBloomT);
      gl.uniform1f(finalProg.u.uBloom, look.bloom > 0 ? look.bloom / 6 : 0);
      bindTex(0, acc.t, finalProg.u.uAcc);
      bindTex(1, blurred.ts[0], finalProg.u.uFar);
      bindTex(2, blurred.ts[1], finalProg.u.uNear);
      bindTex(3, scene.d, finalProg.u.uDepth);
      gl.uniform4fv(finalProg.u.uLens, lensV);
      gl.uniform1f(finalProg.u.uDof, useDof ? 1 : 0);
      gl.uniform1f(finalProg.u.uExposure, look.exposure);
      gl.uniform1f(finalProg.u.uFade, look.fade);
      gl.uniform1f(finalProg.u.uFrame, Math.round(t * 24));
      gl.uniform1f(finalProg.u.uAspect, W / H);
      gl.uniform1f(finalProg.u.uCA, look.ca === undefined ? 0.0015 : look.ca);
      quad(finalProg);
    }

    return { render, addLayer, dispose };
  } catch (error) { dispose(); throw error; }
}

// The insets the pictures in layers set into the wall, each in its config as [x, y, w, h] in
// the picture's millimetres, as wall rectangles [x0, y0, x1, y1] in metres.
export function wallInsets(layers) {
  const out = [];
  for (const L of layers) {
    for (const [x, y, w, h] of L.pic?.cfg?.insets || []) {
      out.push([L.world[0] + x / 1000, L.world[1] - (y + h) / 1000, L.world[0] + (x + w) / 1000, L.world[1] - y / 1000]);
    }
  }
  return out;
}

// The insets within reach of the pointer, those inside the cull circle of its head (x, y,
// radius), nearest first and at most INSETS, written to out as x0, y0, x1, y1. Returns how
// many.
export function insetsNear(head, insets, out) {
  if (!(head[2] > 0)) return 0;
  const near = [];
  for (const r of insets) {
    const d = Math.hypot(Math.max(r[0] - head[0], 0, head[0] - r[2]), Math.max(r[1] - head[1], 0, head[1] - r[3]));
    if (d < head[2]) near.push({ d, r });
  }
  near.sort((a, b) => a.d - b.d);
  const n = Math.min(near.length, INSETS);
  for (let i = 0; i < n; i++) out.set(near[i].r, i * 4);
  return n;
}

// The radius of an inset's curl (m), given the wall's: a share of its shorter side, and never
// more than the wall's own.
export function insetRadius(x0, y0, x1, y1, wall) {
  return Math.min(wall, INSET_REACH * Math.min(x1 - x0, y1 - y0));
}

// The pointer's trail, each point marked with the inset it belongs to, counted from 1, or 0
// for none, written to out. A point belongs to the nearest of the n insets within its curl's
// reach, so the hand moving among insets, over the narrow wall between them, still moves only
// the nearest, and the wall answers only a hand clear of them all. head is the pointer's head:
// x, y, cull radius, and the wall's curl radius.
export function markTrail(head, trail, insets, n, out) {
  out.set(trail);
  for (let k = 0; k < TRAIL; k++) {
    const x = trail[k * 4], y = trail[k * 4 + 1];
    let at = 0, best = Infinity;
    for (let i = 0; i < n; i++) {
      const [x0, y0, x1, y1] = insets.subarray(i * 4, i * 4 + 4);
      const d = Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(y0 - y, 0, y - y1));
      if (d < best && d <= insetRadius(x0, y0, x1, y1, head[3])) {
        at = i + 1;
        best = d;
      }
    }
    out[k * 4 + 3] = at;
  }
  return out;
}

// Directional light from azimuth and elevation in degrees (azimuth 0 is +x, 90 is +y up the wall).
export function lightDir(az, el) {
  const a = (az * Math.PI) / 180;
  const e = (el * Math.PI) / 180;
  return v3norm([Math.cos(a) * Math.cos(e), Math.sin(a) * Math.cos(e), Math.sin(e)]);
}
