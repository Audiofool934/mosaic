// A long film drawn in pieces, so that a render that stops goes on where it was and a change
// redraws only what it touches. Each piece is a silent MP4 with a receipt beside it, which
// says what the piece was drawn from: a key of the engine, the settings, and the parts of the
// manifest that its frames depend on, and the hash of every project file its page asked for.
// A piece is kept only while all of them still match. The sound is mixed once, over the whole
// film, from the landings the receipts keep, so it has no seams.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { link, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { RATE } from '../engine/score.js';
import { scenesFor } from '../engine/timeline.js';
import { ANGLE, capture, engineHash, fileHash, fingerprints, frameHeight, hashOrNone, mixSound, mustBeNew, requireFFmpeg, secondsOf } from './capture.mjs';
import { ROOT } from './server.mjs';

const sha256 = data => createHash('sha256').update(data).digest('hex');
const MARK = 'mosaic-pieces.json';

// The pieces of a stretch of a film, [from, to) in frames. They are cut at the same frames
// whatever stretch is asked for, so that a test of a part serves the whole.
export function piecesOf(project, from, to, seconds) {
  const length = Math.max(1, Math.round(seconds * project.fps[0] / project.fps[1])), pieces = [];
  for (let a = from; a < to;) { const b = Math.min(to, (Math.floor(a / length) + 1) * length); pieces.push([a, b]); a = b; }
  return pieces;
}

// What a piece's frames follow from, but for the files its pictures are drawn from: the tools,
// the settings, the film's own look, and the scenes it is built from, with the one after them,
// which tells a directed camera when to be back.
export function pieceKey(project, [from, to], { width, height, samples, tools, angle }) {
  const { title, frames, scenes, music, ...look } = project, { src, gain, stones, ...onsets } = music || {};
  const span = secondsOf(project, from, to), want = scenesFor(scenes, span.from, span.to), last = Math.max(...want);
  if (scenes[last + 1]) want.add(last + 1);
  return sha256(JSON.stringify({ tools, angle, width, height, samples, from, to, look, onsets, scenes: [...want].sort((a, b) => a - b).map(i => [i, scenes[i]]) }));
}

// The seconds in which a piece hears its stones land. One stone at most is heard in each
// sixtieth of a second, so pieces meet between two of them and none is heard twice.
function heardIn(project, [from, to]) {
  const { from: a, to: b } = secondsOf(project, from, to), meet = s => Math.floor(s * RATE + 1e-6) / RATE;
  return { from: meet(a), to: to === project.frames ? b : meet(b) };
}

// The film's code as the pieces see it: the engine, and the tools that draw and encode a frame.
async function toolsHash() {
  const files = ['site/render.html', 'tools/browser.mjs', 'tools/capture.mjs'];
  return sha256([await engineHash(), ...await Promise.all(files.map(f => fileHash(path.join(ROOT, f))))].join());
}

// A directory of pieces is the tool's own, since it removes pieces that no longer match.
async function openPieces(directory) {
  await mkdir(directory, { recursive: true });
  const names = await readdir(directory);
  if (names.includes(MARK)) return;
  if (names.some(n => !n.startsWith('.'))) throw new Error(`${path.basename(directory)} holds other files. Give --pieces an empty or new directory.`);
  await writeFile(path.join(directory, MARK), JSON.stringify({ version: 1 }) + '\n');
}

function ffmpeg(args, signal, onOutput) {
  const child = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-n', ...args], { stdio: ['ignore', 'pipe', 'pipe'], signal });
  let stderr = '';
  child.stdout.on('data', data => onOutput?.(data));
  child.stderr.on('data', data => { stderr = (stderr + data).slice(-4000); });
  return new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('close', code => code === 0 ? resolve() : reject(new Error(`ffmpeg could not join the pieces: ${stderr.trim()}`)));
  });
}

// Joins the pieces, without encoding them again, with the film's sound. Returns the number of
// frames in the film, counted from the file written.
async function join(list, sound, out, signal) {
  await ffmpeg(['-f', 'concat', '-safe', '0', '-i', list, ...(sound ? ['-i', sound, '-map', '0:v', '-map', '1:a', '-c:a', 'aac', '-b:a', '192k'] : ['-map', '0:v']), '-c:v', 'copy', '-movflags', '+faststart', out], signal);
  // One line for each frame, after lines of comment.
  let lines = 0, comments = 0, start = true;
  await ffmpeg(['-i', out, '-map', '0:v', '-c', 'copy', '-f', 'framecrc', '-'], signal, data => {
    for (const byte of data) { if (start && byte === 35) comments++; start = byte === 10; if (start) lines++; }
  });
  return lines - comments;
}

export async function renderPieces({ projectFile, project, width, samples, from = 0, to = project.frames, sound = false, out, pieces: directory, seconds = 20, workers = 1, signal, onProgress = () => {} }) {
  const started = Date.now();
  if (path.extname(out).toLowerCase() !== '.mp4') throw new Error('render output must end in .mp4.');
  await mustBeNew(out);
  await mustBeNew(out + '.json');
  requireFFmpeg();
  const height = frameHeight(project, width, 'render'), root = path.dirname(projectFile);
  await openPieces(directory);
  const settings = { width, height, samples, tools: await toolsHash(), angle: ANGLE() };
  const pieces = piecesOf(project, from, to, seconds).map(range => ({
    range, key: pieceKey(project, range, settings), file: path.join(directory, range.map(n => String(n).padStart(7, '0')).join('-') + '.mp4')
  }));

  // A piece's receipt, if the piece is whole and what it was drawn from is unchanged.
  async function kept(piece, hashes) {
    let receipt;
    try { receipt = JSON.parse(await readFile(piece.file + '.json', 'utf8')); } catch { return null; }
    if (receipt.piece?.key !== piece.key) return null;
    for (const [name, hash] of Object.entries(receipt.piece.files)) {
      if (!hashes.has(name)) hashes.set(name, await hashOrNone(path.join(root, name)));
      if (hashes.get(name) !== hash) return null;
    }
    return await hashOrNone(piece.file) === receipt.outputHash ? receipt : null;
  }
  const hashes = new Map(), todo = [];
  for (const piece of pieces) {
    signal?.throwIfAborted();
    piece.receipt = await kept(piece, hashes);
    if (!piece.receipt) todo.push(piece);
  }
  const drawn = todo.length;
  onProgress(`${pieces.length} pieces, ${pieces.length - drawn} kept, ${drawn} to draw.`);

  // The first failure stops the other workers; the pieces already made are kept.
  const stop = new AbortController(), abort = () => stop.abort(signal.reason);
  signal?.addEventListener('abort', abort, { once: true });
  if (signal?.aborted) abort();
  let made = 0;
  const began = Date.now();
  try {
    const results = await Promise.allSettled(Array.from({ length: Math.min(workers, drawn) }, async () => {
      try {
        for (let piece; !stop.signal.aborted && (piece = todo.shift());) {
          await Promise.all([piece.file, piece.file + '.json'].map(f => rm(f, { force: true })));
          const [a, b] = piece.range;
          piece.receipt = (await capture({ kind: 'render', projectFile, project, width, samples, from: a, to: b, out: piece.file, piece: { key: piece.key, heard: heardIn(project, piece.range) }, signal: stop.signal })).info;
          const left = Math.round((Date.now() - began) / 1000 / ++made * (drawn - made));
          onProgress(`Piece ${made}/${drawn}: frames ${a} to ${b}${made < drawn ? `, about ${left < 90 ? left + ' s' : Math.round(left / 60) + ' min'} left` : ''}.`);
        }
      } catch (error) { stop.abort(error); throw error; }
    }));
    signal?.throwIfAborted();
    const failed = results.find(r => r.status === 'rejected');
    if (failed) throw new Error(`${stop.signal.reason?.message || failed.reason.message} The ${pieces.length - drawn + made} finished pieces are kept; run the same command to go on.`);
  } finally { signal?.removeEventListener('abort', abort); }

  // A film whose files changed while it was drawn would not match itself from end to end.
  const now = new Map();
  for (const { receipt } of pieces) {
    for (const [name, hash] of Object.entries(receipt.piece.files)) {
      if (!now.has(name)) now.set(name, await hashOrNone(path.join(root, name)));
      if (now.get(name) !== hash) throw new Error(`${name} changed while the film was drawn. Run the same command to draw its pieces again.`);
    }
  }

  await mkdir(path.dirname(out), { recursive: true });
  const temporary = await mkdtemp(path.join(path.dirname(out), '.mosaic-export-'));
  try {
    let audio = false;
    const span = secondsOf(project, from, to);
    if (sound) {
      const landings = pieces.flatMap(p => p.receipt.piece.landings).filter(e => e.time >= span.from && e.time < span.to);
      audio = await mixSound({ landings, projectFile, project, from, to, file: path.join(temporary, 'sound.wav'), signal, onProgress });
    }
    onProgress('Joining the pieces...');
    const list = path.join(temporary, 'pieces.txt'), joined = path.join(temporary, 'render.mp4');
    await writeFile(list, pieces.map(p => `file '${p.file.replaceAll("'", "'\\''")}'\n`).join(''));
    const frames = await join(list, audio && path.join(temporary, 'sound.wav'), joined, signal);
    if (frames !== to - from) throw new Error(`The joined film has ${frames} frames, not ${to - from}. The pieces are kept.`);
    const stones = new Map(pieces.flatMap(p => p.receipt.stones).map(s => [s.shot, s]));
    const receipt = {
      version: 1, engine: pieces[0].receipt.engine, kind: 'render', createdAt: new Date().toISOString(), title: project.title || 'Untitled mosaic',
      width, height, fps: project.fps, seed: project.seed, from, to, frames, duration: span.to - span.from,
      settings: { ...pieces[0].receipt.settings, audio }, pieces: { seconds, count: pieces.length, drawn, workers, outputHashes: pieces.map(p => p.receipt.outputHash) },
      inputHashes: await fingerprints(projectFile, out, directory), outputHash: await fileHash(joined),
      stones: [...stones.values()], elapsedMs: Date.now() - started
    };
    const temporaryReceipt = path.join(temporary, 'receipt.json');
    await writeFile(temporaryReceipt, JSON.stringify(receipt, null, 2) + '\n');
    await link(joined, out);
    await link(temporaryReceipt, out + '.json');
    return { out, receipt: out + '.json', info: receipt };
  } finally { await rm(temporary, { recursive: true, force: true }); }
}
