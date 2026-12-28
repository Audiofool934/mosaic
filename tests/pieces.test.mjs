import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { scoreLandings } from '../engine/score.js';
import { TEXELS } from '../engine/renderer.js';
import { captureOptions, parseArgs, reviewOptions } from '../tools/cli.mjs';
import { pieceKey, piecesOf } from '../tools/pieces.mjs';
import { clock, faults } from '../tools/review.mjs';

const scene = (id, start, end, type = 'flow') => ({ id, picture: `./${id}.js`, start, end, in: type === 'flow' ? { type, launch: [start, start + 0.5], land: [start + 0.6, start + 1] } : { type } });
const film = () => ({ version: 1, title: 'Long', seed: 5, fps: [30, 1], frames: 3000, band: [1920, 1080], music: { src: './track.wav', gain: 0.7, onsets: [[1, 1]] },
  scenes: [scene('a', 0, 22, 'settled'), scene('b', 20, 42), scene('c', 40, 62), scene('d', 60, 82), scene('e', 80, 100)] });
const settings = { width: 1920, height: 1080, samples: 4, tools: 'x', angle: 'metal' };

test('a film is cut into pieces at the same frames whatever stretch is asked for', () => {
  assert.deepEqual(piecesOf(film(), 0, 1500, 20), [[0, 600], [600, 1200], [1200, 1500]]);
  assert.deepEqual(piecesOf(film(), 500, 1300, 20), [[500, 600], [600, 1200], [1200, 1300]]);
  // A rational frame rate is cut at whole frames, with none left out or drawn twice.
  const pieces = piecesOf({ ...film(), fps: [30000, 1001] }, 0, 3000, 7);
  assert.equal(pieces[0][0], 0); assert.equal(pieces.at(-1)[1], 3000);
  assert.ok(pieces.every(([a, b], i) => Number.isInteger(b) && b > a && (!i || a === pieces[i - 1][1])));
  assert.deepEqual(piecesOf(film(), 0, 2, 0.001), [[0, 1], [1, 2]]);
});

test('a piece is drawn again when what its frames depend on changes, and only then', () => {
  const key = (change = () => {}, range = [0, 600], set = settings) => { const p = film(); change(p); return pieceKey(p, range, set); };
  const first = key(), third = key(undefined, [1200, 1800]);
  // The sound's levels, the title, the film's length, and scenes far away leave a piece alone.
  for (const change of [p => { p.title = 'Other'; }, p => { p.frames = 3100; }, p => { p.music.gain = 1; }, p => { p.music.src = './other.wav'; }, p => { p.scenes[4].end = 99; }]) assert.equal(key(change), first);
  // Its own scenes, the film's look, its onsets, and the settings do not.
  for (const change of [p => { p.scenes[0].end = 21; }, p => { p.scenes[1].in.launch[0] = 19.9; }, p => { p.seed = 6; }, p => { p.coat = '#101010'; }, p => { p.music.onsets.push([2, 1]); }]) assert.notEqual(key(change), first);
  for (const set of [{ width: 1280 }, { samples: 8 }, { tools: 'y' }, { angle: 'swiftshader' }]) assert.notEqual(key(undefined, [0, 600], { ...settings, ...set }), first);
  // A flow draws the picture it comes from, even one that has ended before the piece begins.
  assert.notEqual(key(p => { p.scenes[1].picture = './other.js'; }, [1200, 1800]), third);
  assert.equal(key(p => { p.scenes[0].picture = './other.js'; }, [1290, 1800]), key(undefined, [1290, 1800]));
});

test('a part of a film built from its own scenes alone hears the stones the whole film hears', () => {
  const layer = (index) => {
    const count = 3200, data = new Float32Array(count * TEXELS * 4);
    for (let i = 0; i < count; i++) {
      const o = i * TEXELS * 4;
      data[o] = (i % 160) * 0.01; data[o + 1] = -Math.floor(i / 160) * 0.01; data[o + 2] = index + i / count; data[o + 4] = 0.004; data[o + 23] = 0.25; data[o + 24] = Infinity;
    }
    return { data, count, scene: { index } };
  };
  const viewAt = () => ({ x: 0.8, y: -0.1, w: 1.6, h: 0.4 }), whole = scoreLandings([layer(0), layer(1), layer(2)], { viewAt, seed: 4 });
  assert.deepEqual(scoreLandings([layer(1), layer(2)], { viewAt, seed: 4, from: 2, to: 3 }), whole.filter(e => e.time >= 2));
});

test('pieces are asked for by directory, and their options need it', () => {
  const parsed = captureOptions(parseArgs(['render', 'film.json', '--pieces', 'output/pieces', '--piece', '10', '--workers', '2']), film());
  assert.equal(parsed.pieces, path.resolve('output/pieces')); assert.equal(parsed.seconds, 10); assert.equal(parsed.workers, 2);
  assert.equal(captureOptions(parseArgs(['render']), film()).pieces, undefined);
  for (const args of [['--piece', '10'], ['--workers', '2'], ['--pieces', 'p', '--workers', '0'], ['--pieces', 'p', '--piece', '0']]) assert.throws(() => captureOptions(parseArgs(['render', ...args]), film()));
  const review = reviewOptions(parseArgs(['review', 'film.json']), film());
  assert.equal(review.to, 3000); assert.equal(path.basename(review.out), 'review.jpg');
  assert.throws(() => reviewOptions(parseArgs(['review', '--out', 'sheet.png']), film()), /\.jpg/);
});

test('a review reports light that burns out, jumps, and black that lasts', () => {
  const at = (i, light) => ({ frame: i * 6, time: i / 4, mean: 0.3, burnt: 0, lit: 0.9, ...light });
  const samples = [at(0), at(1, { burnt: 0.3, mean: 0.6 }), at(2, { burnt: 0.5, mean: 0.7 }), at(3), at(4, { mean: 0.8 }), at(5, { lit: 0, mean: 0.01 }), at(6), at(7, { lit: 0.01, mean: 0.01 }), at(8, { lit: 0, mean: 0 })];
  const found = faults(samples, [[at(6), { ...at(7), mean: 0.01 }]], 0.25);
  assert.deepEqual(found.bright.map(f => [f.from, f.to, f.time]), [[0.25, 0.5, 0.5], [1, 1, 1]]);
  // One dark sample is a blink; two in a row last half a second.
  assert.deepEqual(found.black.map(f => [f.from, f.to]), [[1.75, 2]]);
  assert.equal(found.jumps.length, 1); assert.ok(Math.abs(found.jumps[0].change + 0.29) < 1e-9);
  assert.equal(clock(2567.2), '42:47.20'); assert.equal(clock(59.999), '0:59.99');
});
