// A live picture on the page: cut in a worker once it comes near the screen, drawn over its
// still when it is ready, cut again when its shape changes, and let go when it is far off, so
// the page never holds more graphics contexts than it shows. If frames come slowly it draws
// fewer pixels, and if they still do it is `slow`, and its owner stops moving it on its own.
import { createMosaic, releaseContext } from "../engine/runtime.js";
import { whenLost } from "./context.js";

// The most pixels a picture is first drawn with, and the fewest.
const MOST = 3.6e6, FEWEST = 5e5;
// Frames slower than this many milliseconds are too slow.
const LATE = 27, WATCH = 40;

// Whether this browser can draw one at all, found out before anything is cut for it.
const able = (() => {
  const canvas = document.createElement("canvas"), gl = canvas.getContext("webgl2");
  if (gl) releaseContext(canvas);
  return Boolean(gl);
})();

// Pictures are cut one at a time, so the first is not held up by the rest.
let turn = Promise.resolve();
const queue = (job) => (turn = turn.then(job, job));

// film({ width, height, aspect }) gives { project, ... }. onReady(mosaic, film) is called with
// each fresh cut, onFrame(seconds since the last, mosaic, film) on every frame while the picture is
// in view, and onFail() if there can be no live picture, so its owner can put its controls away.
export function createLive(host, { film, onReady = () => {}, onFrame = () => {}, onFail = () => {} }) {
  let mosaic = null, made = null, canvas = null, unwatch = () => {}, token = 0;
  let near = false, visible = false, raf = 0, last = 0, budget = MOST, times = [], shape = 0, resizing = 0;
  const self = {
    slow: false,
    get mosaic() { return mosaic; },
    get film() { return made; },
    get visible() { return visible; },
    // Asks for frames until onFrame returns false.
    wake
  };

  function pixels() {
    const r = host.getBoundingClientRect(), k = Math.min(devicePixelRatio || 1, 2, Math.sqrt(budget / Math.max(1, r.width * r.height)));
    return [Math.max(2, Math.round(r.width * k)), Math.max(2, Math.round(r.height * k))];
  }
  function build() {
    if (!able) return onFail();
    const mine = ++token;
    queue(async () => {
      if (mine !== token || !near) return;
      const r = host.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) return;
      const [width, height] = pixels(), next = document.createElement("canvas");
      next.setAttribute("aria-hidden", "true");
      try {
        const plan = film({ width: r.width, height: r.height, aspect: r.width / r.height, band: [width, height] });
        const fresh = await createMosaic(next, { project: plan.project, width, height, samples: 1, interactive: true, worker: true, coat: plan.project.coat });
        if (mine !== token) {
          fresh.dispose();
          return releaseContext(next);
        }
        drop();
        mosaic = fresh; made = plan; canvas = next; shape = r.width / r.height;
        unwatch = whenLost(next, () => { drop(); if (near) build(); });
        onReady(mosaic, plan);
        host.append(next);
        requestAnimationFrame(() => next.classList.add("ready"));
        wake();
      } catch (error) {
        releaseContext(next);
        console.error("A picture could not be made live:", error);
        if (!mosaic) onFail();
      }
    });
  }
  function drop() {
    unwatch();
    unwatch = () => {};
    mosaic?.dispose();
    if (canvas) {
      releaseContext(canvas);
      canvas.remove();
    }
    mosaic = made = canvas = null;
  }

  function wake() {
    if (raf || !visible || !mosaic || document.hidden) return;
    last = 0;
    raf = requestAnimationFrame(step);
  }
  function step(now) {
    raf = 0;
    if (!visible || !mosaic) return;
    const gap = last ? now - last : 16;
    if (last) measure(gap);
    last = now;
    if (onFrame(Math.min(0.1, gap / 1000), mosaic, made) !== false) raf = requestAnimationFrame(step);
  }
  function measure(gap) {
    times.push(gap);
    if (times.length < WATCH) return;
    const middle = times.sort((a, b) => a - b)[WATCH >> 1];
    times = [];
    if (middle <= LATE) return;
    if (budget > FEWEST) {
      budget = Math.max(FEWEST, budget / 2);
      const [w, h] = pixels();
      if (w * h < mosaic.info.width * mosaic.info.height * 0.95) mosaic.resize(w, h);
    } else if (middle > 60) self.slow = true;
  }

  new IntersectionObserver(([entry]) => {
    const was = near;
    near = entry.isIntersecting;
    if (near && !was && !mosaic) build();
    else if (!near) {
      token++;
      drop();
    }
  }, { rootMargin: "120% 0px" }).observe(host);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    wake();
  }).observe(host);
  document.addEventListener("visibilitychange", wake);
  new ResizeObserver(() => {
    clearTimeout(resizing);
    resizing = setTimeout(() => {
      if (!mosaic) return;
      const r = host.getBoundingClientRect();
      if (Math.abs(r.width / r.height / shape - 1) > 0.03) return build();
      const [w, h] = pixels();
      if (w !== mosaic.info.width || h !== mosaic.info.height) {
        mosaic.resize(w, h);
        wake();
      }
    }, 250);
  }).observe(host);
  addEventListener("pagehide", () => { token++; drop(); });
  addEventListener("pageshow", (event) => { if (event.persisted && near) build(); });
  return self;
}

// The pointer lifts the pieces under it wherever it goes over `area`, unless motion is reduced.
export function touch(area, live, { reduceMotion }) {
  const over = (event) => {
    if (reduceMotion.matches || !live.mosaic) return;
    const r = live.mosaic && area.getBoundingClientRect();
    live.mosaic.setPointer({ x: (event.clientX - r.left) / r.width, y: (event.clientY - r.top) / r.height, active: true });
  };
  const off = () => live.mosaic?.setPointer({ active: false });
  area.addEventListener("pointermove", over, { passive: true });
  for (const type of ["pointerleave", "pointercancel"]) area.addEventListener(type, off);
  area.addEventListener("pointerup", (event) => { if (event.pointerType !== "mouse") off(); });
}
