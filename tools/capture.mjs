import { spawn, spawnSync } from 'node:child_process';
import { access, link, mkdir, mkdtemp, readFile, readdir, realpath, rm, stat, writeFile } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import path from 'node:path';
import { renderScore, wavOf } from '../engine/sound.js';
import { decodeTrack } from './music.mjs';
import { ROOT, startServer } from './server.mjs';

const digest = data => createHash('sha256').update(data).digest('hex');
const checkAbort = signal => { if (signal?.aborted) throw signal.reason || new Error('Capture interrupted.'); };

export async function mustBeNew(file) {
  try { await access(file); }
  catch (error) { if (error.code === 'ENOENT') return; throw error; }
  throw new Error(`Output already exists: ${path.basename(file)}. Choose a new output name; exports never resume or overwrite old work.`);
}

const SNAPSHOT_EXCLUDE = new Set(['output', 'out', 'exports', 'dist', 'node_modules', 'coverage']);
const SNAPSHOT_PRIVATE = new Set(['package.json', 'package-lock.json', 'credentials.json', 'secrets.json']);
const SNAPSHOT_TYPES = /\.(?:js|mjs|json|css|html|svg|png|jpe?g|webp|avif|gif|woff2|mp3|wav|ogg)$/i;

export async function fileHash(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

// A file's hash, or null if there is no such file: a page may ask for one that is not there.
export async function hashOrNone(file) {
  try { return await fileHash(file); }
  catch (error) { if (['ENOENT', 'ENOTDIR', 'EISDIR'].includes(error.code)) return null; throw error; }
}
const settled = async used => Object.fromEntries(await Promise.all([...used].map(async ([name, hash]) => [name, await hash])));

// A conservative source snapshot also identifies imported drawing helpers, images,
// and other local inputs without trying to parse JavaScript import expressions.
// Hidden files, dependency/build/export directories and package/private metadata
// are excluded. It is bounded to 4096 files and 2 GiB of public source/assets, which leaves
// room for the track of a long film. `omit` names a directory of exports to leave out.
const SNAPSHOT_BYTES = 2 * 1024 ** 3;
export async function fingerprintProject(projectFile, { outputFile, omit } = {}) {
  const root = await realpath(path.dirname(projectFile));
  const files = {};
  const directories = new Set();
  let count = 0, bytes = 0;
  const omitted = new Set([...(outputFile ? [outputFile, outputFile + '.json'] : []), ...(omit ? [omit] : [])].map(f => path.resolve(f)));
  async function walk(directory, relative = '') {
    const realDirectory = await realpath(directory);
    if (directories.has(realDirectory)) return;
    directories.add(realDirectory);
    for (const entry of (await readdir(directory, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
      if (entry.name.startsWith('.') || SNAPSHOT_EXCLUDE.has(entry.name.toLowerCase()) || SNAPSHOT_PRIVATE.has(entry.name.toLowerCase())) continue;
      const file = path.join(directory, entry.name);
      if (omitted.has(path.resolve(file))) continue;
      const actual = await realpath(file);
      if (actual !== root && !actual.startsWith(root + path.sep)) throw new Error('A project input symlink leaves its directory; copy the source or asset into the project.');
      const info = entry.isSymbolicLink() ? await stat(actual) : entry;
      const name = relative ? `${relative}/${entry.name}` : entry.name;
      if (info.isDirectory()) await walk(file, name);
      else if (info.isFile() && SNAPSHOT_TYPES.test(entry.name)) {
        const size = (await stat(file)).size;
        bytes += size; count++;
        if (count > 4096 || bytes > SNAPSHOT_BYTES) throw new Error('Project snapshot exceeds 4096 files or 2 GiB. Put the artwork and its inputs in a smaller project directory.');
        files[name] = await fileHash(file);
      }
    }
  }
  await walk(root);
  return {
    project: await fileHash(projectFile), files,
    sourceTree: digest(JSON.stringify(files)),
    scope: { extensions: 'js,mjs,json,css,html,svg,png,jpg,jpeg,webp,avif,gif,woff2,mp3,wav,ogg', excludedDirectories: [...SNAPSHOT_EXCLUDE], hiddenFiles: false, packageAndPrivateMetadata: false, maxFiles: 4096, maxBytes: SNAPSHOT_BYTES }
  };
}

export async function engineHash() {
  const engine = createHash('sha256');
  for (const filename of (await readdir(path.join(ROOT, 'engine'))).filter(f => f.endsWith('.js')).sort()) {
    engine.update(filename + '\0');
    engine.update(await readFile(path.join(ROOT, 'engine', filename)));
  }
  return engine.digest('hex');
}

export async function fingerprints(projectFile, out, omit) {
  const inputs = await fingerprintProject(projectFile, { outputFile: out, omit });
  inputs.engine = await engineHash();
  return inputs;
}

export function requireFFmpeg() {
  const probe = spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' });
  if (probe.error || probe.status !== 0) throw new Error('Video capture requires ffmpeg on PATH. Install ffmpeg, then run this command again.');
}

export function frameHeight(project, width, kind) {
  const expected = width * project.band[1] / project.band[0];
  const height = kind === 'render' ? Math.max(2, Math.round(expected / 2) * 2) : Math.max(2, Math.round(expected));
  if (height > 8192) throw new Error('The image would exceed 8192 pixels high; choose a smaller width.');
  return height;
}

export const secondsOf = (project, from, to) => ({ from: from * project.fps[1] / project.fps[0], to: to * project.fps[1] / project.fps[0] });
export const ANGLE = () => process.env.ANGLE || (process.platform === 'darwin' ? 'metal' : 'swiftshader');

// The film's sound: the page tells which stones are heard landing, and they are mixed here,
// with the film's track if it has one, into a 16-bit stereo WAV file of exactly the film's
// length. A stretch with no track in which no stone lands has no sound track. Returns what a
// receipt says of the sound, or false if there is none and no file was written.
export async function mixSound({ landings, projectFile, project, from, to, file: soundFile, signal, onProgress = () => {} }) {
  const rate = 48000, { from: start, to: end } = secondsOf(project, from, to), duration = end - start, length = Math.max(1, Math.round(duration * rate));
  let channels = landings.length ? renderScore(landings, { from: start, duration, rate }) : null, music = null, scale = 1;
  if (project.music) {
    const file = path.resolve(path.dirname(projectFile), project.music.src);
    const track = await decodeTrack(file, { rate, channels: 2, signal });
    const gain = project.music.gain ?? 0.7, level = project.music.stones ?? 0.5;
    const offset = Math.round((start - (project.music.at || 0)) * rate), fade = Math.min(length, Math.round(rate / 50));
    // The track is mixed into the stones' own samples, so that a long film is not held twice.
    const mix = channels || [new Float32Array(length), new Float32Array(length)];
    let peak = 0;
    for (let c = 0; c < 2; c++) {
      for (let i = 0; i < length; i++) {
        const j = i + offset;
        // A track cut off by the film's end is faded over its last fiftieth of a second.
        const v = (j >= 0 && j < track.channels[c].length ? track.channels[c][j] * gain * Math.min(1, (length - 1 - i) / fade) : 0) + (channels ? channels[c][i] * level : 0);
        mix[c][i] = v;
        peak = Math.max(peak, Math.abs(v));
      }
    }
    // A mix that would clip is turned down as a whole, and the receipt says by how much.
    if (peak > 0.98) { scale = 0.98 / peak; for (const c of mix) for (let i = 0; i < length; i++) c[i] *= scale; }
    channels = mix;
    music = { src: project.music.src, at: project.music.at || 0, gain, stones: level, scale, hash: await fileHash(file) };
  }
  if (!channels) { onProgress('No stone lands in these frames, so the film has no sound.'); return false; }
  const wav = wavOf(channels, rate);
  await writeFile(soundFile, wav);
  onProgress(`${landings.length} stones heard landing${music ? ', with the track' : ''}.`);
  return { codec: 'aac', bitrate: '192k', sampleRate: rate, channels: 2, landings: landings.length, ...(music && { music }), sourceHash: digest(wav) };
}

function encoder(out, width, height, fps, total, sound) {
  const process = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-n', '-f', 'rawvideo', '-pixel_format', 'rgba', '-video_size', `${width}x${height}`, '-framerate', `${fps[0]}/${fps[1]}`, '-i', 'pipe:0',
    ...(sound ? ['-i', sound, '-map', '0:v', '-map', '1:a', '-c:a', 'aac', '-b:a', '192k'] : ['-an']),
    '-vf', 'vflip,scale=out_color_matrix=bt709:out_range=tv', '-c:v', 'libx264', '-preset', 'medium', '-crf', '16', '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-frames:v', String(total), '-movflags', '+faststart', out], { stdio: ['pipe', 'ignore', 'pipe'] });
  let stderr = '', failure = null;
  process.stderr.on('data', data => { stderr = (stderr + data.toString()).slice(-16000); });
  process.stdin.on('error', error => { failure ||= error; });
  const closed = new Promise((resolve, reject) => {
    process.once('error', error => { failure = error; reject(error); });
    process.once('close', (code, signal) => {
      if (code === 0) resolve();
      else { failure = new Error(`ffmpeg ${signal ? 'was stopped by ' + signal : 'exited ' + code}: ${stderr.trim()}`); reject(failure); }
    });
  });
  // The producer may still be drawing a GPU frame when ffmpeg fails.
  closed.catch(() => {});
  return {
    process, closed,
    async write(bytes) {
      if (failure) throw failure;
      await new Promise((resolve, reject) => process.stdin.write(bytes, error => error ? reject(error) : resolve()));
      if (failure) throw failure;
    },
    async stop() {
      if (process.exitCode !== null || process.signalCode !== null) return;
      process.stdin.destroy();
      process.kill('SIGTERM');
      const timer = setTimeout(() => process.kill('SIGKILL'), 3000);
      timer.unref();
      try { await closed; } catch { /* Stopping a task-owned encoder is expected on failure. */ }
      finally { clearTimeout(timer); }
    }
  };
}

/** Fresh deterministic capture. A receipt is committed only with a complete output.
 * A `piece` of a longer film, as tools/pieces.mjs draws it, is { key, heard }: it is
 * silent, and its receipt keeps the key, the landings heard in the seconds `heard`, and the
 * hash of every project file its page asked for, in place of a snapshot of the project. */
export async function capture({ kind, projectFile, project, width, samples, from = 0, to = project.frames, time = 0, sound = false, piece, out, signal, onProgress = () => {} }) {
  checkAbort(signal);
  const extension = kind === 'still' ? '.png' : '.mp4';
  if (path.extname(out).toLowerCase() !== extension) throw new Error(`${kind} output must end in ${extension}.`);
  await mustBeNew(out);
  await mustBeNew(out + '.json');
  if (kind === 'render') requireFFmpeg();
  const height = frameHeight(project, width, kind);
  const inputs = piece ? null : await fingerprints(projectFile, out);
  // The manifest itself is left out of a piece's files, as its key holds what matters of it.
  const used = new Map(), manifest = path.basename(projectFile);
  const onProjectFile = piece && (name => {
    if (name === manifest || used.has(name)) return;
    const hash = hashOrNone(path.join(path.dirname(projectFile), name));
    hash.catch(() => {}); // Heard when the receipt is written.
    used.set(name, hash);
  });
  const pkg = JSON.parse(await readFile(path.join(ROOT, 'package.json'), 'utf8'));
  await mkdir(path.dirname(out), { recursive: true });
  const temporary = await mkdtemp(path.join(path.dirname(out), '.mosaic-export-'));
  const temporaryOut = path.join(temporary, 'render' + extension);
  const token = `/__capture/${randomUUID()}`;
  const maxBytes = width * height * 4 + 1024 * 1024;
  let browser, server, page, ffmpeg, pending = null, committed = false, pageFailure = null;
  const started = Date.now();
  const failPending = error => {
    if (!pending) return;
    const p = pending;
    pending = null;
    clearTimeout(p.timer);
    p.reject(error);
  };
  const abort = () => {
    failPending(signal?.reason || new Error('Capture interrupted.'));
    if (browser) browser.close().catch(() => {});
    if (ffmpeg) ffmpeg.stop().catch(() => {});
  };
  signal?.addEventListener('abort', abort, { once: true });
  try {
    server = await startServer({ projectFile, onProjectFile, intercept: async (req, res) => {
      if (req.url !== token || req.method !== 'POST') return false;
      if (!pending) { res.writeHead(409).end('No frame is pending.'); return true; }
      const receiving = pending;
      const chunks = [];
      let bytes = 0;
      try {
        for await (const chunk of req) {
          bytes += chunk.length;
          if (bytes > maxBytes) throw new Error('Frame transfer exceeded its expected size.');
          chunks.push(chunk);
        }
        if (pending !== receiving) throw new Error('This frame transfer expired.');
        if (kind === 'render' && bytes !== width * height * 4) throw new Error(`Incomplete frame: ${bytes} bytes received.`);
        const buffer = Buffer.concat(chunks);
        if (kind === 'still' && !buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) throw new Error('Capture did not return a PNG.');
        pending = null;
        clearTimeout(receiving.timer);
        res.writeHead(200).end('ok');
        receiving.resolve(buffer);
      } catch (error) {
        failPending(error);
        if (!res.headersSent) res.writeHead(400).end(error.message);
      }
      return true;
    } });
    checkAbort(signal);
    const { launch } = await import('./browser.mjs');
    browser = await launch();
    checkAbort(signal);
    page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    page.on('pageerror', error => { pageFailure = error; failPending(error); });
    const search = new URLSearchParams({ project: server.projectURL, width: String(width), height: String(height), samples: String(samples) });
    if (kind === 'render') { search.set('from', String(from)); search.set('to', String(to)); }
    else { const frame = Math.floor(time * project.fps[0] / project.fps[1]); search.set('from', String(frame)); search.set('to', String(frame + 1)); }
    onProgress(`Preparing ${width}×${height} mosaic...`);
    await page.goto(`${server.url}/site/render.html?${search}`, { timeout: 120000 });
    await page.waitForFunction(() => window.ready !== undefined || window.captureError, null, { timeout: 30000 });
    const info = await page.evaluate(() => window.ready);
    if (pageFailure) throw pageFailure;
    checkAbort(signal);
    onProgress(`${info.stoneCount} stones, setup ${(info.setupMs / 1000).toFixed(1)} s.`);
    async function frameBytes(t, png) {
      checkAbort(signal);
      if (pageFailure) throw pageFailure;
      const received = new Promise((resolve, reject) => {
        const timer = setTimeout(() => failPending(new Error('Frame transfer timed out.')), 120000);
        pending = { resolve, reject, timer };
      });
      try {
        const [bytes] = await Promise.all([received, page.evaluate(async ({ t, token, png }) => window.captureFrame(t, token, png), { t, token, png })]);
        return bytes;
      } catch (error) { failPending(error); throw error; }
    }
    let audio = false, soundFile = null, landings = null;
    if (kind === 'render' && (sound || piece)) {
      const { from: start, to: end } = piece?.heard || secondsOf(project, from, to);
      landings = await page.evaluate(range => window.mosaic.score(range), { from: start, to: end });
      checkAbort(signal);
      if (!piece) {
        audio = await mixSound({ landings, projectFile, project, from, to, file: path.join(temporary, 'sound.wav'), signal, onProgress });
        if (audio) soundFile = path.join(temporary, 'sound.wav');
      }
    }
    if (kind === 'still') {
      await writeFile(temporaryOut, await frameBytes(time, true));
    } else {
      ffmpeg = encoder(temporaryOut, width, height, project.fps, to - from, soundFile);
      for (let n = from; n < to; n++) {
        const bytes = await frameBytes(n * project.fps[1] / project.fps[0], false);
        await ffmpeg.write(bytes);
        if ((n - from + 1) % 12 === 0 || n === to - 1) onProgress(`Frame ${n - from + 1}/${to - from} (${n})`);
      }
      ffmpeg.process.stdin.end();
      await ffmpeg.closed;
    }
    checkAbort(signal);
    const receipt = {
      version: 1, engine: { name: pkg.name, version: pkg.version }, kind,
      createdAt: new Date().toISOString(), title: project.title || 'Untitled mosaic',
      width, height, fps: project.fps, seed: project.seed,
      ...(kind === 'render' ? { from, to, frames: to - from, duration: (to - from) * project.fps[1] / project.fps[0] } : { time }),
      settings: { samples, shadowSize: 4096, interaction: project.touch ? 'touch' : 'none', angle: ANGLE(), ...(kind === 'render' ? { codec: 'libx264', crf: 16, pixelFormat: 'yuv420p', audio } : {}) },
      ...(piece ? { piece: { key: piece.key, heard: piece.heard, files: await settled(used), landings } } : { inputHashes: inputs }), outputHash: await fileHash(temporaryOut),
      stones: info.stones, setupMs: info.setupMs, elapsedMs: Date.now() - started
    };
    const temporaryReceipt = path.join(temporary, 'receipt.json');
    await writeFile(temporaryReceipt, JSON.stringify(receipt, null, 2) + '\n');
    // Hard-linking within the output filesystem is atomic and fails on EEXIST.
    // A concurrent export cannot replace an output checked earlier.
    await link(temporaryOut, out);
    committed = true;
    await link(temporaryReceipt, out + '.json');
    return { out, receipt: out + '.json', info: receipt };
  } finally {
    signal?.removeEventListener('abort', abort);
    failPending(new Error('Capture closed.'));
    const cleanup = await Promise.allSettled([ffmpeg?.stop(), browser?.close(), server?.close()]);
    await rm(temporary, { recursive: true, force: true });
    const failed = cleanup.find(result => result.status === 'rejected');
    if (failed) throw new Error(`Capture resource cleanup failed: ${failed.reason.message}`);
    // A valid completed image remains useful if only receipt installation failed.
    if (committed) onProgress('Capture complete.');
  }
}
