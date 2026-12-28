import test from 'node:test';
import assert from 'node:assert/strict';
import { MEDIA, bodyCorners, mediumOf, shapeMedia } from '../engine/media.js';

const course = (n) => Array.from({ length: n }, (_, i) => ({ L: 1, line: 0, arc: i * 10, a: 10, b: 10, ang: i * 0.02, seed: (i * 0.37) % 1, lin: [0.2, 0.3, 0.4], lin2: [0.2, 0.3, 0.4] }));
const picture = (cfg, region = {}) => ({ path: 'x.js', cfg, regions: [null, { name: 'sky', ...region }] });

test('a picture that names no medium is stone, and its stones are left as they were cut', () => {
  const tiles = course(12), before = structuredClone(tiles);
  shapeMedia(picture({}), tiles);
  assert.deepEqual(tiles, before);
});

test('a region may be in a medium of its own, and an unknown one is refused by name', () => {
  assert.equal(mediumOf(picture({ medium: 'paint' }), { medium: 'thread' }).code, MEDIA.thread);
  assert.equal(mediumOf(picture({ medium: 'paint' }), { medium: 'stone' }), null);
  assert.throws(() => mediumOf(picture({ medium: 'jelly' }), {}), /no medium jelly/);
});

test('a stroke runs along its course, bends with it, and stops near its ends', () => {
  const tiles = course(12);
  shapeMedia(picture({ medium: 'paint' }), tiles);
  const [first, middle, last] = [tiles[0], tiles[6], tiles[11]];
  assert.ok(first.body.on > first.body.back && last.body.back > last.body.on);
  assert.ok(Math.abs(middle.body.bend - 0.002) < 1e-9);
  assert.ok(middle.body.on + middle.body.back > 2 * middle.body.w);
});

test('the corners of a piece run counter-clockwise with y up, along its own axis', () => {
  const c = bodyCorners({ ang: 0.7, body: { back: 20, on: 30, w: 5 } });
  let area = 0;
  c.forEach((p, i) => { const q = c[(i + 1) % 4]; area += (p[0] * q[1] - q[0] * p[1]) / 2; });
  assert.ok(Math.abs(area - 0.05 * 0.01) < 1e-12);
  assert.ok(Math.abs(Math.atan2(c[1][1] - c[0][1], c[1][0] - c[0][0]) + 0.7) < 1e-12);
});

test('a camera goes round the picture by its orbit, and focuses off the wall', async () => {
  const { makeTimeline } = await import('../engine/timeline.js');
  const cam = (orbit, focus) => ({ X: () => 0, Y: () => 0, W: () => 1000, tilt: () => 0, yaw: () => 0, roll: () => 0, orbit: () => orbit, focus: () => focus, drift: 0, focusShift: 0 });
  const at = (orbit, focus) => makeTimeline({ table: { look: [[0, 1]] }, scenes: [{ start: 0, end: 1, layer: { world: [0, 0], cam: cam(orbit, focus), pic: { cfg: {} } } }], layers: [] }, 1600, 900).cameraAt(0.5);
  const flat = at(0, 0), round = at(30, 200);
  assert.ok(Math.abs(Math.hypot(...round.eye) - flat.dist) < 1e-9);
  assert.ok(Math.abs(round.eye[0] - flat.dist / 2) < 1e-9);
  assert.ok(Math.abs(flat.focus - round.focus - 0.2) < 1e-9);
});
