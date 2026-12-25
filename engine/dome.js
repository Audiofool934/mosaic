// A wall bent into a dome, and the camera that stands in it. The renderer's shaders map the
// space in front of the flat wall into the inside of a sphere (DOME_GLSL); this is the same map
// on the page, with the places in the room that a film's camera and lights are given by.
//
// The room is measured from the dome's middle. A place in it is [azimuth, altitude, out]:
// azimuth in degrees, turning right as seen from the middle; altitude in degrees above the
// horizon, 90 at the crown; and how far out it is, as a share of the dome's radius, 1 on the
// stones. The world's z axis runs down from the crown, since the flat wall faces it.
import { monotone, v3norm } from "./util.js";

const RAD = Math.PI / 180;

// A project's dome, in world metres: its crown on the wall and its radius.
export function domeOf(table) {
  const d = table.dome;
  if (!d) return null;
  return { x: d.at[0] / 1000, y: -d.at[1] / 1000, R: d.radius / 1000 };
}

// The direction of an azimuth and an altitude, in the world.
export function toward(az, alt) {
  const a = az * RAD, e = alt * RAD;
  return [Math.cos(e) * Math.cos(a), Math.cos(e) * Math.sin(a), -Math.sin(e)];
}

export function placeIn(dome, az, alt, out) {
  const d = toward(az, alt);
  return [dome.x + d[0] * out * dome.R, dome.y + d[1] * out * dome.R, dome.R + d[2] * out * dome.R];
}

// A point of the space in front of the flat wall, in the room.
export function roomAt(dome, [x, y, z]) {
  const d = [x - dome.x, y - dome.y, -z - 2 * dome.R];
  const k = (4 * dome.R * dome.R) / (d[0] * d[0] + d[1] * d[1] + d[2] * d[2]);
  return [dome.x + d[0] * k, dome.y + d[1] * k, 2 * dome.R + d[2] * k];
}

// The same the other way: a point in the room, in front of the flat wall.
export function wallAt(dome, [x, y, z]) {
  const d = [x - dome.x, y - dome.y, z - 2 * dome.R];
  const k = (4 * dome.R * dome.R) / Math.max(d[0] * d[0] + d[1] * d[1] + d[2] * d[2], 1e-12);
  return [dome.x + d[0] * k, dome.y + d[1] * k, -(2 * dome.R + d[2] * k)];
}

// Where on the wall, in the picture's own millimetres from the crown, an azimuth and an
// altitude lie: what a picture for a dome is drawn with.
export function onDome(radius, az, alt) {
  const rho = 2 * radius * Math.tan(((90 - alt) / 2) * RAD), a = az * RAD;
  return [rho * Math.cos(a), -rho * Math.sin(a)];
}

// Where a ray from inside the dome meets it.
export function meets(dome, eye, dir) {
  const o = [eye[0] - dome.x, eye[1] - dome.y, eye[2] - dome.R];
  const b = o[0] * dir[0] + o[1] * dir[1] + o[2] * dir[2];
  const c = o[0] * o[0] + o[1] * o[1] + o[2] * o[2] - dome.R * dome.R;
  const t = -b + Math.sqrt(Math.max(b * b - c, 0));
  return [eye[0] + dir[0] * t, eye[1] + dir[1] * t, eye[2] + dir[2] * t];
}

// A list of [seconds, a, b, ...] keys as a function of time that gives [a, b, ...], or a
// fixed list.
function path(keys, dflt) {
  const list = keys === undefined ? dflt : keys;
  if (typeof list === "number") return () => [list];
  if (!Array.isArray(list[0])) return () => list;
  if (list.length === 1) return () => list[0].slice(1);
  const fs = list[0].slice(1).map((_, i) => monotone(list.map((k) => [k[0], k[i + 1]]), 0));
  const [t0, t1] = [list[0][0], list.at(-1)[0]];
  return (t) => fs.map((f) => f(Math.min(t1, Math.max(t0, t))));
}

// The camera of a film in a dome: where it looks on the stones, as azimuth and altitude; where
// it stands, as a place in the room; how wide it sees, in degrees across the frame; and its
// roll, its aperture in metres, and how far past the stones it looks at it is focused.
export function domeCamera(dome, spec, aspect) {
  const look = path(spec.look, [90, 20]), eye = path(spec.eye, [0, 0, 0]), fov = path(spec.fov, 60);
  const roll = path(spec.roll, 0), aperture = path(spec.aperture, 0.004), focus = path(spec.focus, 0);
  return (t) => {
    const [az, alt] = look(t), from = placeIn(dome, ...eye(t)), target = placeIn(dome, az, alt, 1);
    const dist = Math.hypot(target[0] - from[0], target[1] - from[1], target[2] - from[2]);
    // Up in the frame is up the dome at the point looked at, so a look can pass over the crown.
    const a = az * RAD, e = alt * RAD, r = roll(t)[0] * RAD;
    const up = [-Math.sin(e) * Math.cos(a), -Math.sin(e) * Math.sin(a), -Math.cos(e)];
    const f = v3norm([target[0] - from[0], target[1] - from[1], target[2] - from[2]]);
    const side = v3norm([f[1] * up[2] - f[2] * up[1], f[2] * up[0] - f[0] * up[2], f[0] * up[1] - f[1] * up[0]]);
    const over = [side[1] * f[2] - side[2] * f[1], side[2] * f[0] - side[0] * f[2], side[0] * f[1] - side[1] * f[0]];
    const tan = Math.tan((fov(t)[0] / 2) * RAD);
    return {
      eye: from, target, dist, focus: dist * (1 + focus(t)[0]), aperture: aperture(t)[0],
      up: over.map((v, i) => v * Math.cos(r) + side[i] * Math.sin(r)),
      w: 2000 * dist * tan, fovy: 2 * Math.atan(tan / aspect), near: Math.max(0.003, Math.min(dist * 0.04, 0.02)), far: 2.2 * dome.R
    };
  };
}
