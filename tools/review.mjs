// A film looked over before it is rendered: small frames of it, a few a second, are drawn and
// measured, and what usually spoils a film is reported with its time: light that burns out the
// picture, a sudden jump in light between two frames, and stretches of black. The film is also
// laid out on one sheet, with the frames reported below it. It judges light alone, and a jump
// or a dark stretch may well be meant; the sheet is there to tell.
import { link, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { frameHeight, mustBeNew } from './capture.mjs';
import { startServer } from './server.mjs';

// Light is measured from 0 to 1 on the picture as shown. A frame is too bright if BURNT of it
// is all but white, or if it is brighter than BRIGHT as a whole; black if all but a fiftieth of it is
// darker than DARK, for at least BLACK seconds; and a jump is a change of the whole frame's
// light by JUMP from one frame to the next.
export const BURNT = 0.2, BRIGHT = 0.75, DARK = 0.04, BLACK = 0.5, JUMP = 0.04;
const CHUNK = 30, TILES = 60, FOUND = 24;

// The faults in a film's measured frames: samples in order, each { frame, time, mean, burnt, lit },
// where lit is the share of the frame that is not dark, and jumps, [before, after] pairs of
// neighbouring frames.
export function faults(samples, jumps, step) {
  const spans = (test, peak) => {
    const found = [];
    let open = null;
    for (const s of samples) {
      if (!test(s)) { open = null; continue; }
      if (!open) found.push(open = { from: s.time, to: s.time, at: s });
      open.to = s.time;
      if (peak(s) > peak(open.at)) open.at = s;
    }
    return found.map(({ from, to, at }) => ({ from, to, time: at.time, frame: at.frame, mean: at.mean, burnt: at.burnt }));
  };
  return {
    bright: spans(s => s.burnt >= BURNT || s.mean >= BRIGHT, s => s.burnt + s.mean),
    black: spans(s => s.lit < 0.02, s => -s.mean).filter(s => s.to - s.from + step >= BLACK),
    jumps: jumps.map(([a, b]) => ({ time: b.time, frame: b.frame, change: b.mean - a.mean })).sort((a, b) => a.time - b.time)
  };
}

export const clock = t => { const s = Math.floor(t * 100 + 1e-6) / 100; return `${Math.floor(s / 60)}:${(s % 60).toFixed(2).padStart(5, '0')}`; };

function summarise({ bright, black, jumps }) {
  const lines = [], span = f => f.to > f.from ? `${clock(f.from)} to ${clock(f.to)}` : clock(f.from), pc = v => Math.round(v * 100) + '%';
  const say = (title, list, line) => { lines.push(`${title}: ${list.length || 'none'}`); for (const f of list.slice(0, 40)) lines.push('  ' + line(f)); if (list.length > 40) lines.push(`  and ${list.length - 40} more, in the measurements`); };
  say('Too bright', bright, f => `${span(f)}, worst at ${clock(f.time)} with ${pc(f.burnt)} of the frame burnt out and its light at ${pc(f.mean)}`);
  say('Sudden jumps in light', jumps, f => `${clock(f.time)} (frame ${f.frame}), ${f.change > 0 ? 'up' : 'down'} by ${pc(Math.abs(f.change))}`);
  say('Black', black, span);
  return lines.join('\n');
}

export async function review({ projectFile, project, width = 320, from = 0, to = project.frames, every = 0.25, out, signal, onProgress = () => {} }) {
  await mustBeNew(out);
  await mustBeNew(out + '.json');
  const fps = project.fps[0] / project.fps[1], height = frameHeight(project, width, 'still'), step = Math.max(1, Math.round(every * fps));
  const frames = [];
  for (let n = from; n < to; n += step) frames.push(n);
  if (frames.at(-1) !== to - 1) frames.push(to - 1);
  const chosen = Math.min(TILES, frames.length), onSheet = new Set(Array.from({ length: chosen }, (_, i) => frames[Math.round(i * (frames.length - 1) / Math.max(1, chosen - 1))]));
  const { launch } = await import('./browser.mjs');
  let server, browser;
  const abort = () => browser?.close().catch(() => {});
  signal?.addEventListener('abort', abort, { once: true });
  try {
    server = await startServer({ projectFile });
    browser = await launch();
    signal?.throwIfAborted();
    const samples = [], jumps = [], pictures = new Map();
    // The film is opened a stretch at a time, as a long one does not fit in a page at once.
    // Each stretch starts on the last frame of the one before.
    const perChunk = Math.max(1, Math.round(CHUNK * fps / step));
    for (let k = 0; k < Math.max(1, frames.length - 1); k += perChunk) {
      const list = frames.slice(k, k + perChunk + 1);
      const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
      let failure = null;
      page.on('pageerror', error => { failure = error; });
      const query = new URLSearchParams({ project: server.projectURL, width, height, samples: 1, shadow: 1024, from: list[0], to: list.at(-1) + 1 });
      await page.goto(`${server.url}/site/render.html?${query}`, { timeout: 120000 });
      await page.waitForFunction(() => window.ready !== undefined || window.captureError, null, { timeout: 30000 });
      await page.evaluate(() => window.ready.then(() => {}));
      if (failure) throw failure;
      const measure = async (n, keep = false) => {
        signal?.throwIfAborted();
        const got = await page.evaluate(({ t, keep, dark }) => {
          const canvas = document.querySelector('canvas'), gl = canvas.getContext('webgl2');
          window.mosaic.seek(t);
          const count = canvas.width * canvas.height, p = window.reviewed ||= new Uint8Array(count * 4);
          gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, p);
          let sum = 0, burnt = 0, lit = 0;
          for (let i = 0; i < p.length; i += 4) {
            const y = (0.2126 * p[i] + 0.7152 * p[i + 1] + 0.0722 * p[i + 2]) / 255;
            sum += y;
            if (y > 0.94) burnt++;
            if (y > dark) lit++;
          }
          return { mean: sum / count, burnt: burnt / count, lit: lit / count, picture: keep ? canvas.toDataURL('image/jpeg', 0.85) : null };
        }, { t: n / fps, keep, dark: DARK });
        const { picture, ...light } = got;
        if (picture) pictures.set(n, picture);
        return { frame: n, time: n / fps, ...light };
      };
      const seen = new Map();
      for (const n of list) {
        const s = await measure(n, onSheet.has(n));
        seen.set(n, s);
        if (!samples.length || samples.at(-1).frame < n) samples.push(s);
      }
      // Where the light has changed between two of these frames, the frames between them are
      // halved towards the larger change, to tell a jump from a fade.
      for (let i = 1; i < list.length; i++) {
        let a = seen.get(list[i - 1]), b = seen.get(list[i]);
        while (Math.abs(b.mean - a.mean) >= JUMP && b.frame - a.frame > 1) {
          const m = await measure((a.frame + b.frame) >> 1);
          if (Math.abs(m.mean - a.mean) > Math.abs(b.mean - m.mean)) b = m; else a = m;
        }
        if (Math.abs(b.mean - a.mean) >= JUMP) jumps.push([a, b]);
      }
      // The frames found wrong are kept for the sheet while their stretch is open.
      const wrong = faults(list.map(n => seen.get(n)), jumps.filter(([a]) => a.frame >= list[0]), step / fps);
      for (const f of [...wrong.bright, ...wrong.jumps, ...wrong.black]) if (!pictures.has(f.frame)) await measure(f.frame, true);
      await page.close();
      onProgress(`Looked over ${clock(list.at(-1) / fps)} of ${clock((to - 1) / fps)}`);
    }
    const found = faults(samples, jumps, step / fps);
    const shown = [...found.bright.map(f => [f, 'bright']), ...found.jumps.map(f => [f, f.change > 0 ? 'jump up' : 'jump down']), ...found.black.map(f => [f, 'black'])]
      .filter(([f]) => pictures.has(f.frame)).slice(0, FOUND).sort((a, b) => a[0].time - b[0].time);
    const tiles = [[...onSheet].map(n => ({ src: pictures.get(n), text: clock(n / fps) })), shown.map(([f, what]) => ({ src: pictures.get(f.frame), text: `${clock(f.time)} ${what}`, wrong: true }))];
    const sheet = await layOut(browser, tiles, width, height);
    signal?.throwIfAborted();
    const report = { version: 1, title: project.title || 'Untitled mosaic', from, to, fps: project.fps, width, height, everyFrames: step, limits: { BURNT, BRIGHT, DARK, BLACK, JUMP }, ...found, samples };
    await mkdir(path.dirname(out), { recursive: true });
    const temporary = await mkdtemp(path.join(path.dirname(out), '.mosaic-export-'));
    try {
      await writeFile(path.join(temporary, 'sheet.jpg'), sheet);
      await writeFile(path.join(temporary, 'review.json'), JSON.stringify(report) + '\n');
      await link(path.join(temporary, 'sheet.jpg'), out);
      await link(path.join(temporary, 'review.json'), out + '.json');
    } finally { await rm(temporary, { recursive: true, force: true }); }
    return { out, receipt: out + '.json', info: report, summary: summarise(found) };
  } catch (error) {
    signal?.throwIfAborted();
    throw error;
  } finally {
    signal?.removeEventListener('abort', abort);
    await Promise.allSettled([browser?.close(), server?.close()]);
  }
}

// The sheet: the film in order, then the frames found wrong, each with its time.
async function layOut(browser, groups, width, height) {
  const page = await browser.newPage();
  const url = await page.evaluate(async ({ groups, width, height }) => {
    const across = 6, gap = 10, label = 26, w = Math.min(width, 320), h = Math.round(height * w / width);
    const rows = groups.map(g => Math.ceil(g.length / across)), between = rows[1] ? 30 : 0;
    const canvas = document.createElement('canvas'), c = canvas.getContext('2d');
    canvas.width = gap + across * (w + gap); canvas.height = gap + (rows[0] + rows[1]) * (h + label) + between;
    c.fillStyle = '#141414'; c.fillRect(0, 0, canvas.width, canvas.height);
    c.font = '15px system-ui, sans-serif'; c.textBaseline = 'middle';
    let top = gap;
    for (const [g, tiles] of groups.entries()) {
      for (const [i, tile] of tiles.entries()) {
        const image = new Image();
        image.src = tile.src;
        await image.decode();
        const x = gap + (i % across) * (w + gap), y = top + Math.floor(i / across) * (h + label);
        c.drawImage(image, x, y, w, h);
        c.fillStyle = tile.wrong ? '#ff9a6a' : '#b8b8b8';
        c.fillText(tile.text, x, y + h + label / 2);
      }
      top += rows[g] * (h + label) + between;
    }
    return canvas.toDataURL('image/jpeg', 0.9);
  }, { groups, width, height });
  await page.close();
  return Buffer.from(url.split(',')[1], 'base64');
}
