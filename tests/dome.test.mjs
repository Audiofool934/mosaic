import test from 'node:test';
import assert from 'node:assert/strict';
import { domeCamera, domeOf, meets, onDome, placeIn, roomAt, wallAt } from '../engine/dome.js';
import { validateProject } from '../engine/project.js';

const table = { dome: { at: [2500, 2500], radius: 1200 } };
const near = (a, b, e = 1e-9) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < e, `${a} is not ${b}`));
const middle = (d) => [d.x, d.y, d.R];
const project = (more) => ({ fps: [60, 1], frames: 480, band: [1920, 1080], scenes: [{ id: 'one', picture: './scene.js', start: 0, end: 8, at: [0, 0], in: { type: 'settled' } }], ...table, ...more });

test('the flat wall becomes the inside of a sphere, and the way back is exact', () => {
  const d = domeOf(table);
  for (const p of [[d.x, d.y, 0], [d.x + 0.3, d.y - 0.8, 0], [d.x - 2.2, d.y + 0.4, 0]]) {
    const q = roomAt(d, p), m = middle(d);
    assert.ok(Math.abs(Math.hypot(q[0] - m[0], q[1] - m[1], q[2] - m[2]) - d.R) < 1e-9);
    near(wallAt(d, q), p);
  }
  near(roomAt(d, [d.x, d.y, 2 * d.R]), middle(d));
  // Anything in front of the wall is inside the dome.
  const inside = roomAt(d, [d.x + 1, d.y - 1.4, 0.05]), m = middle(d);
  assert.ok(Math.hypot(inside[0] - m[0], inside[1] - m[1], inside[2] - m[2]) < d.R);
});

test('a place on the picture and the same place in the room agree', () => {
  const d = domeOf(table);
  for (const [az, alt] of [[0, 90], [40, 0], [200, 35], [310, -12]]) {
    const [x, y] = onDome(1200, az, alt);
    near(roomAt(d, [d.x + x / 1000, d.y - y / 1000, 0]), placeIn(d, az, alt, 1));
  }
});

test('small shapes keep their form: the map keeps right angles and even scale', () => {
  const d = domeOf(table), p = [d.x + 1.1, d.y - 0.7, 0], h = 1e-5, o = roomAt(d, p);
  const [u, v, w] = [0, 1, 2].map((k) => roomAt(d, p.map((c, i) => c + (i === k ? h : 0))).map((c, i) => (c - o[i]) / h));
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  for (const [a, b] of [[u, v], [u, w], [v, w]]) assert.ok(Math.abs(dot(a, b)) < 1e-4);
  assert.ok(Math.abs(dot(u, u) - dot(v, v)) < 1e-4 && Math.abs(dot(u, u) - dot(w, w)) < 1e-4);
});

test('the camera looks at the stones it is told to, and is a function of time alone', () => {
  const d = domeOf(table), cam = domeCamera(d, { look: [[0, 0, 10], [2, 90, 40]], eye: [[0, 0, 0, 0.3], [2, 90, -10, 0.1]], fov: [[0, 50], [2, 80]] }, 16 / 9);
  const last = cam(2);
  near(last.target, placeIn(d, 90, 40, 1)); near(last.eye, placeIn(d, 90, -10, 0.1));
  const dir = last.target.map((v, i) => (v - last.eye[i]) / last.dist);
  near(meets(d, last.eye, dir), last.target, 1e-6);
  const mid = cam(1); cam(0); assert.deepEqual(cam(1), mid);
});

test('a manifest can bend its wall into a dome, light it, and send its stones back to the light', () => {
  const good = { dome: { ...table.dome, camera: { look: [[0, 0, 12], [8, 360, 12]], eye: [0, 0, 0], fov: 60 } }, light: { points: [{ az: [[0, 0], [8, 360]], alt: 12, out: 0.7, power: 0.3, casts: true, glow: 0.3 }] }, bloom: { power: 1, floor: 2 } };
  assert.deepEqual(validateProject(project(good)).dome, good.dome);
  for (const dome of [{}, { at: [0, 0] }, { at: [0], radius: 5 }, { at: [0, 0], radius: 0 }, { ...table.dome, camera: { look: [[1, 0, 0], [0, 0, 0]] } }, { ...table.dome, camera: { eye: [[0, 1]] } }]) assert.throws(() => validateProject(project({ dome })), /dome/);
  for (const light of [[], { points: {} }, { points: Array(5).fill({ power: 1 }) }, { points: [{ az: 'left' }] }, { points: [{ casts: 1 }] }]) assert.throws(() => validateProject(project({ light })), /light/);
  assert.throws(() => validateProject(project({ bloom: { power: -1 } })), /bloom/);
  const p = project(); p.scenes[0].out = { type: 'gather', at: 4, dur: 2 };
  assert.throws(() => validateProject(p), /gather/);
  p.scenes[0].out.to = [0, 88, 0.4]; validateProject(p);
});
