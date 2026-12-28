import test from 'node:test';
import assert from 'node:assert/strict';
import { BOARD_STRIDE, boardMesh, frontAt, loweredAt, placed, posesAt } from '../engine/boards.js';

const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${a} is not ${b}`);

test('a board is sawn round its drawing with a lip, closed on every side', () => {
  const GW = 120, GH = 100, label = new Uint8Array(GW * GH);
  for (let y = 40; y < 60; y++) for (let x = 40; x < 80; x++) label[y * GW + x] = 1;
  const a = { label, crop: { GW, GH, px: 0, py: 0, res: 1 }, thick: 9, depth: 200, lip: 5 };
  const m = boardMesh(a, [0, 1], (x, y) => [x, y], 1, []);
  let volume = 0, x0 = Infinity, x1 = -Infinity;
  const at = (i) => [m[i * BOARD_STRIDE], m[i * BOARD_STRIDE + 1], m[i * BOARD_STRIDE + 2]];
  const area = { 0: 0, 2: 0 };
  for (let i = 0; i < m.length / BOARD_STRIDE; i += 3) {
    const [p, q, r] = [at(i), at(i + 1), at(i + 2)], made = m[i * BOARD_STRIDE + 6];
    for (const v of [p, q, r]) { x0 = Math.min(x0, v[0]); x1 = Math.max(x1, v[0]); assert.ok(v[2] <= 0.2001 && v[2] >= 0.1909); }
    if (made in area) area[made] += Math.abs((q[0] - p[0]) * (r[1] - p[1]) - (r[0] - p[0]) * (q[1] - p[1])) / 2;
  }
  near(area[0], area[2], 1e-7);
  near(x0, 0.035, 0.0015);
  near(x1, 0.084, 0.0015);
  assert.ok(area[0] > 0.04 * 0.02 && area[0] < 0.05 * 0.03);
});

test('a jointed board turns on its pin and carries what hangs on it', () => {
  const layer = { world: [0, 0], planes: [
    { parent: 0, depth: 100, pivot: [0, 0], angle: 90 },
    { parent: 1, depth: 100, pivot: [100, 0], angle: [[0, 0], [1, -90]] }
  ] };
  const [, arm, hand] = posesAt(layer, 1);
  // Clockwise as seen, with y up on the wall.
  const elbow = placed(arm, [0.1, 0, 0.1]);
  near(elbow[0], 0); near(elbow[1], -0.1);
  const tip = placed(hand, [0.2, 0, 0.1]);
  near(tip[0], 0.1); near(tip[1], -0.1); near(tip[2], 0.1);
});

test('scenery comes up as its picture arrives and goes down as the next one does', () => {
  const layer = { scenery: { drop: 2, up: [1, 2], down: [5, 6] } };
  assert.deepEqual([0, 3, 7].map((t) => loweredAt(layer, t)), [2, 0, 2]);
  assert.equal(loweredAt({}, 3), 0);
});

test('boards that form in place stay at their height and follow the wave of their pieces', () => {
  const wave = { foci: [[1, -1]], reach: 2, curve: 1 };
  const layer = { scenery: { drop: 2, up: null, down: null, form: { ...wave, times: [1, 2] }, unform: { ...wave, times: [8, 9] } } };
  assert.deepEqual([0, 1.5, 5, 9].map((t) => loweredAt(layer, t)), [0, 0, 0, 0]);
  assert.deepEqual([0, 1.5, 5, 8.5, 10].map((t) => frontAt(layer, t)?.sense ?? 0), [1, 1, 0, -1, -1]);
  // The wood is there before its pieces land, and until they have left.
  assert.ok(frontAt(layer, 1.5).wave[0] < 1 && frontAt(layer, 8.5).wave[0] > 8);
  assert.deepEqual([...frontAt(layer, 1).foci], [1, -1, 1, -1, 1, -1, 1, -1]);
  assert.equal(frontAt({}, 1), null);
});
