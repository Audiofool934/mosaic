// Plays score.js into a WAV file: node examples/theatre/play.mjs waltz.wav
// Everything is made here from sines, noise, and plucked delay lines, the same every time.
import { writeFileSync } from "node:fs";
import { BAR, BEAT, LENGTH, chords, leaps, steps, tune } from "./score.js";

const RATE = 44100, N = RATE * (LENGTH + 2);
const dry = [new Float32Array(N), new Float32Array(N)], wet = [new Float32Array(N), new Float32Array(N)];
const hz = (m) => 440 * 2 ** ((m - 69) / 12);
let seed = 7;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2147483648 - 1; };

function put(at, make, seconds, pan, send) {
  const from = Math.round(at * RATE), n = Math.min(Math.round(seconds * RATE), N - from);
  const l = Math.cos((pan + 1) * Math.PI / 4), r = Math.sin((pan + 1) * Math.PI / 4);
  for (let i = 0; i < n; i++) {
    const v = make(i / RATE, i);
    dry[0][from + i] += v * l; dry[1][from + i] += v * r;
    wet[0][from + i] += v * l * send; wet[1][from + i] += v * r * send;
  }
}
// A comb of steel: a clear note, two bright partials that die at once, and the tooth's click.
function box(at, m, gain, pan = 0.15) {
  const f = hz(m), w = 2 * Math.PI * f;
  put(at, (t) => gain * Math.min(1, t * 900) * (Math.sin(w * t) * Math.exp(-t * 2.1) + 0.32 * Math.sin(w * 2.001 * t) * Math.exp(-t * 3.6) + 0.2 * Math.sin(w * 5.42 * t) * Math.exp(-t * 11) + 0.08 * Math.sin(w * 8.9 * t) * Math.exp(-t * 26)), 2.6, pan, 0.55);
}
// A plucked string.
function pluck(at, m, gain, pan, bright = 0.5, seconds = 2.2) {
  const n = RATE / hz(m) - 0.5, size = Math.floor(n), frac = n - size, line = new Float32Array(size + 1);
  let low = 0;
  for (let i = 0; i <= size; i++) { low += (rnd() - low) * bright; line[i] = low; }
  let p = 0, last = 0;
  put(at, () => {
    const q = (p + 1) % (size + 1), v = line[p] * frac + line[q] * (1 - frac), y = 0.997 * (0.5 * v + 0.5 * last);
    last = v; line[p] = y; p = q;
    return gain * y * 1.6;
  }, seconds, pan, 0.35);
}
// Bowed strings: a few detuned voices, softly filtered, that swell and fade.
function bow(at, m, seconds, gain, pan) {
  const f = hz(m), voices = [-0.06, 0.02, 0.07].map((d) => ({ f: f * 2 ** (d / 12), p: (rnd() + 1) / 2 }));
  let a = 0, b = 0;
  const cut = 1 - Math.exp((-2 * Math.PI * Math.min(2600, f * 4)) / RATE);
  put(at, (t) => {
    let v = 0;
    const vib = 1 + 0.0035 * Math.sin(2 * Math.PI * 5.1 * t + m) * Math.min(1, t * 1.5);
    for (const o of voices) { o.p = (o.p + (o.f * vib) / RATE) % 1; v += 2 * o.p - 1; }
    a += (v - a) * cut; b += (a - b) * cut;
    return gain * b * 0.33 * Math.min(1, t / 0.35) * Math.min(1, Math.max(0, seconds + 0.5 - t) / 0.7);
  }, seconds + 0.5, pan, 0.6);
}
const wood = (at, f, gain, pan) => put(at, (t) => gain * (Math.sin(2 * Math.PI * f * t) * Math.exp(-t * 60) + 0.5 * Math.sin(2 * Math.PI * f * 2.7 * t) * Math.exp(-t * 95) + 0.25 * rnd() * Math.exp(-t * 300)), 0.2, pan, 0.4);
function splash(at, gain, pan) {
  let low = 0, band = 0;
  put(at, (t) => { const c = 0.12 + 0.3 * Math.exp(-t * 7); low += (rnd() - low) * c; band += (low - band) * 0.05; return gain * (low - band) * Math.min(1, t * 90) * Math.exp(-t * 6.5); }, 0.9, pan, 0.6);
}

for (const n of tune) {
  const loud = n.bar < 4 ? 0.2 : n.bar < 20 ? 0.17 : n.bar < 26 ? 0.2 : 0.17;
  box(n.at, n.midi, loud);
  if (n.bar >= 20 && n.bar < 26) { box(n.at, n.midi - 12, 0.09, -0.2); bow(n.at, n.midi - 12, n.beats * BEAT, 0.12, 0.25); }
  if (n.bar >= 8 && n.bar < 12) bow(n.at, n.midi - 12, n.beats * BEAT, 0.075, 0.25);
}
chords.forEach(([bass, ...over], b) => {
  const at = b * BAR;
  if (b === 29) {
    [bass, bass + 12, ...over, 74].forEach((m, i) => pluck(at + i * 0.09, m, 0.26, -0.3 + i * 0.12, 0.45, 4));
    for (const m of [bass + 12, ...over]) bow(at, m, 2.2, 0.05, 0);
    return;
  }
  if (b >= 4) {
    pluck(at, bass, 0.42, -0.15, 0.3);
    if (b < 20 || b >= 26) for (const beat of [1, 2]) over.forEach((m, i) => pluck(at + beat * BEAT + i * 0.012, m, beat === 1 ? 0.15 : 0.12, -0.35 + i * 0.1, 0.5, 1.2));
    else [0, 1, 2, 3, 4, 5].forEach((i) => pluck(at + (i * BEAT) / 2, [over[2], over[0], over[1], over[2] + 12, over[1], over[0]][i], 0.16, -0.5 + i * 0.12, 0.6, 1.4));
  }
  const strings = b < 2 ? 0 : b < 4 ? 0.022 : b < 12 ? 0.034 : b < 20 ? 0.028 : b < 26 ? 0.07 : 0.045;
  if (strings) { bow(at, bass + 12, BAR, strings * 1.3, -0.3); over.forEach((m, i) => bow(at, m, BAR, strings, -0.1 + i * 0.2)); }
  if (b >= 20 && b < 26) bow(at, bass, BAR, 0.11, 0);
});
for (const at of steps) { wood(at + BEAT, 620, 0.16, -0.1); wood(at + 2 * BEAT, 470, 0.22, -0.1); }
for (const [side, list] of Object.entries(leaps)) for (const at of list) { splash(at + 0.3, 0.3, side === "near" ? 0.35 : 0.55); splash(at + 1.62, 0.42, side === "near" ? 0.5 : 0.7); }
// The theatre turns to light, and back to wood.
for (let i = 0; i < 26; i++) box(38.7 + i * 0.05, 74 + [0, 3, 7, 10, 12][i % 5] + 12 * Math.floor(i / 13), 0.022 + i * 0.0012, Math.sin(i * 2.4) * 0.8);
for (let i = 0; i < 20; i++) wood(51 + i * 0.05 + 0.02 * rnd(), 420 + 40 * (i % 7), 0.045, Math.sin(i * 1.9) * 0.7);

// The room: four combs and two all-passes to a side.
const out = [0, 1].map((side) => {
  const x = wet[side], y = new Float32Array(N);
  for (const [k, ms] of [31.7, 37.1, 41.3, 45.9].entries()) {
    const d = Math.round(((ms + side * 0.9) * RATE) / 1000), line = new Float32Array(d), g = 10 ** ((-3 * (ms / 1000)) / 2.4);
    let low = 0;
    for (let i = 0; i < N; i++) { const v = line[i % d]; low += (v - low) * 0.45; line[i % d] = x[i] + low * g; y[i] += v * (k % 2 ? -0.25 : 0.25); }
  }
  for (const ms of [5.3, 1.9]) {
    const d = Math.round((ms * RATE) / 1000), line = new Float32Array(d);
    for (let i = 0; i < N; i++) { const v = line[i % d], w = y[i] + 0.7 * v; line[i % d] = w; y[i] = v - 0.7 * w; }
  }
  return y.map((v, i) => dry[side][i] + 0.5 * v);
});
const count = RATE * LENGTH, bytes = Buffer.alloc(44 + count * 4);
let peak = 0;
for (const c of out) for (let i = 0; i < count; i++) peak = Math.max(peak, Math.abs(c[i]));
bytes.write("RIFF", 0); bytes.writeUInt32LE(36 + count * 4, 4); bytes.write("WAVEfmt ", 8); bytes.writeUInt32LE(16, 16); bytes.writeUInt16LE(1, 20); bytes.writeUInt16LE(2, 22);
bytes.writeUInt32LE(RATE, 24); bytes.writeUInt32LE(RATE * 4, 28); bytes.writeUInt16LE(4, 32); bytes.writeUInt16LE(16, 34); bytes.write("data", 36); bytes.writeUInt32LE(count * 4, 40);
for (let i = 0; i < count; i++) for (const s of [0, 1]) {
  const fade = Math.min(1, (count - i) / (RATE * 0.8));
  bytes.writeInt16LE(Math.round((out[s][i] / peak) * 0.89 * fade * 32767), 44 + i * 4 + s * 2);
}
writeFileSync(process.argv[2] || "waltz.wav", bytes);
console.log(`peak before level ${peak.toFixed(2)}`);
