// The studio on the page, by the same engine as the standalone one. It makes one of the page's
// paintings, or an image of one's own, dropped on the frame or chosen, in any of the six media;
// each change flows there from the picture before it, piece by piece. The pieces can be fine,
// medium, or bold, the light and the view move, and the picture is saved as a PNG.
// An image never leaves the browser: it is read here, fitted to the frame, and cut in a worker.
// The frame is first filled when it comes near the screen, and cut again when its size changes.
import { contextLost, createMosaic } from "../engine/runtime.js";
import { whenLost } from "./context.js";
import { MEDIA, NAMES, mediaSwitch, radios } from "./names.js";

const MODULE = new URL("./image.js", import.meta.url).href;
// The image's longest side when it is analysed, in pixels.
const READ = 640;
// An image whose shape is within this ratio of the frame's is cropped to it; any other, as a
// portrait in a landscape frame, is laid whole on a surround of this dark glass.
const NEAR = 1.2, SURROUND = "#13212a";

// An image's pixels at the frame's shape: cropped round `focus`, a share of its width, when its
// shape is near the frame's or it is one of the page's own paintings, which always fill the
// frame, as a phone's tall one; and otherwise laid whole in the middle of the surround, so none
// of an image of one's own is lost.
async function pixels(source, aspect, focus = 0.5) {
  const blob = typeof source === "string" ? await (await fetch(source)).blob() : source;
  const bitmap = await createImageBitmap(blob);
  try {
    const canvas = document.createElement("canvas");
    canvas.width = READ;
    canvas.height = Math.round(READ / aspect);
    const context = canvas.getContext("2d", { willReadFrequently: true });
    context.imageSmoothingQuality = "high";
    const own = bitmap.width / bitmap.height;
    if (typeof source === "string" || Math.max(own / aspect, aspect / own) <= NEAR) {
      const sw = Math.min(bitmap.width, bitmap.height * aspect), sh = sw / aspect;
      const sx = Math.min(bitmap.width - sw, Math.max(0, bitmap.width * focus - sw / 2));
      context.drawImage(bitmap, sx, (bitmap.height - sh) / 2, sw, sh, 0, 0, canvas.width, canvas.height);
    } else {
      const k = Math.min(canvas.width / bitmap.width, canvas.height / bitmap.height), w = bitmap.width * k, h = bitmap.height * k;
      context.fillStyle = SURROUND;
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
    }
    const { width, height, data } = context.getImageData(0, 0, canvas.width, canvas.height);
    return { width, height, data };
  } finally {
    bitmap.close();
  }
}

// When a new picture's pieces set off from the last one and when they are all down, and the
// length of a picture's film.
const SET_OFF = 0.1, DOWN = 2.1, LENGTH = 2.6;

export function createAtelier(figure, { reduceMotion }) {
  const $ = (selector) => figure.querySelector(selector);
  const frame = $(".frame"), note = $("#atelier-note"), title = $("#atelier-title");
  let canvas = frame.querySelector("canvas");
  const picks = [...figure.querySelectorAll(".pick")], file = $("#atelier-file");
  const stones = [...figure.querySelectorAll("[data-material]")], sizes = [...figure.querySelectorAll("[data-size]")];
  const light = $("#atelier-light"), zoom = $("#atelier-zoom"), turn = $("#atelier-turn"), save = $("#atelier-save");
  const sourceOf = (pick) => ({ image: pick.dataset.image, name: pick.querySelector("img").alt, focus: Number(pick.dataset.focus ?? 0.5) });
  let source = sourceOf(picks.find((p) => p.getAttribute("aria-pressed") === "true"));
  // `before` is the picture in the frame, as the worker was asked for it, for the next to flow from.
  let medium = MEDIA[0], material = "glass", size = 15, mosaic = null, before = null, token = 0, started = false;
  // The frame's size in device pixels when it was last cut, and the wait for a new size to settle.
  let laidAt = "", resizing = 0;
  const pixelsOf = (r) => {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    return [Math.max(2, Math.round(r.width * dpr)), Math.max(2, Math.round(r.height * dpr))];
  };

  const say = (text) => {
    note.textContent = text;
    note.hidden = !text;
  };
  const press = (on) => { for (const b of picks) b.setAttribute("aria-pressed", String(b === on)); };
  const settle = () => mosaic?.setPointer({ active: false });
  const view = () => mosaic?.setView({ light: Number(light.value), zoom: Number(zoom.value), turn: Number(turn.value) });

  // A canvas whose context the browser has taken back draws no more, so the picture is made on a
  // fresh one in its place: at once when something is chosen, and on its own if the context
  // is not restored soon.
  let unwatch = whenLost(canvas, () => lay());
  function fresh() {
    unwatch();
    const next = canvas.cloneNode(false);
    canvas.replaceWith(next);
    canvas = next;
    unwatch = whenLost(canvas, () => lay());
  }

  async function lay() {
    if (!started) return;
    const mine = ++token;
    if (contextLost(canvas)) fresh();
    say(`Making it in ${NAMES[medium].toLowerCase()}`);
    save.disabled = true;
    try {
      const r = frame.getBoundingClientRect(), px = pixelsOf(r), at = px.join("x");
      const image = await pixels(source.image, r.width / r.height, source.focus);
      if (mine !== token) return;
      const picture = { module: MODULE, export: "imagePicture", args: { image, medium, options: { stoneSize: size, paletteSize: 14, material: medium === "stone" ? material : "glass", maxDimension: READ } } };
      // A picture for a frame of another shape has nothing to flow from.
      const from = before && mosaic && laidAt === at && !reduceMotion.matches ? before : null;
      const scenes = [{ id: "image", picture, start: 0, end: LENGTH, in: { type: "settled" } }];
      if (from) {
        scenes[0].in = { type: "flow", launch: [SET_OFF, 1.2], land: [1, DOWN], columns: 160, rows: 160 };
        scenes.unshift({ id: "before", picture: from, start: 0, end: DOWN + 0.1, in: { type: "settled" } });
      }
      const project = { version: 1, title: source.name, seed: 7, fps: [60, 1], frames: LENGTH * 60, band: px, bloom: { power: 0.8, floor: 0.9 }, scenes };
      const next = await createMosaic(canvas, { project, width: px[0], height: px[1], samples: 1, interactive: true, worker: true });
      if (mine !== token) return next.dispose();
      mosaic?.dispose();
      mosaic = next;
      before = picture;
      laidAt = at;
      view();
      mosaic.seek(from ? 0 : LENGTH - 0.1);
      if (from) mosaic.play();
      title.textContent = `${mosaic.info.stoneCount.toLocaleString("en")} pieces`;
      say("");
      save.disabled = false;
    } catch (error) {
      if (mine !== token) return;
      console.error("The image could not be made:", error);
      save.disabled = !mosaic;
      say(error?.message?.length < 90 ? error.message : "This image could not be cut. Try a PNG, JPEG, or WebP.");
    }
  }

  // The pointer lifts the pieces under it.
  function lift(event) {
    if (!mosaic || reduceMotion.matches) return;
    const r = canvas.getBoundingClientRect();
    mosaic.setPointer({ x: (event.clientX - r.left) / r.width, y: (event.clientY - r.top) / r.height, active: true });
  }
  frame.addEventListener("pointermove", lift, { passive: true });
  frame.addEventListener("pointerdown", lift, { passive: true });
  frame.addEventListener("pointerleave", settle);
  frame.addEventListener("pointercancel", settle);
  // The arrow keys move a point over the frame as the pointer would, and Escape lets it go.
  // They are heard on the frame, since its canvas may be swapped for a fresh one.
  let key = { x: 0.5, y: 0.5 };
  frame.addEventListener("keydown", (event) => {
    if (event.target !== canvas) return;
    if (event.key === "Escape") return settle();
    const step = { ArrowLeft: [-0.06, 0], ArrowRight: [0.06, 0], ArrowUp: [0, -0.06], ArrowDown: [0, 0.06] }[event.key];
    if (!step || !mosaic || reduceMotion.matches) return;
    event.preventDefault();
    key = { x: Math.min(1, Math.max(0, key.x + step[0])), y: Math.min(1, Math.max(0, key.y + step[1])) };
    mosaic.setPointer({ ...key, active: true });
  });
  frame.addEventListener("focusout", (event) => { if (event.target === canvas) settle(); });

  for (const pick of picks) {
    pick.addEventListener("click", () => {
      source = sourceOf(pick);
      press(pick);
      lay();
    });
  }
  const kinds = $("#atelier-stones");
  mediaSwitch($("#atelier-media"), (i) => {
    if (MEDIA[i] === medium) return;
    medium = MEDIA[i];
    kinds.hidden = medium !== "stone";
    lay();
  });
  radios(stones, (i) => {
    if (stones[i].dataset.material === material) return;
    material = stones[i].dataset.material;
    lay();
  });
  radios(sizes, (i) => {
    if (Number(sizes[i].dataset.size) === size) return;
    size = Number(sizes[i].dataset.size);
    lay();
  });
  const own = (picked) => {
    if (!picked) return;
    if (!picked.type.startsWith("image/")) return say("Choose a PNG, JPEG, WebP, AVIF, or GIF image.");
    source = { image: picked, name: picked.name.replace(/\.[^.]+$/, "") };
    press(null);
    lay();
  };
  file.addEventListener("change", () => own(file.files[0]));
  frame.addEventListener("dragover", (event) => {
    event.preventDefault();
    frame.classList.add("over");
  });
  frame.addEventListener("dragleave", () => frame.classList.remove("over"));
  frame.addEventListener("drop", (event) => {
    event.preventDefault();
    frame.classList.remove("over");
    own(event.dataTransfer.files[0]);
  });

  for (const slide of [light, zoom, turn]) slide.addEventListener("input", view);
  save.addEventListener("click", async () => {
    if (!mosaic) return;
    save.disabled = true;
    mosaic.pause();
    settle();
    mosaic.seek(LENGTH - 0.1);
    try {
      const url = URL.createObjectURL(await mosaic.exportPNG());
      const link = document.createElement("a");
      link.download = `${mosaic.info.title.replace(/[^\p{L}\p{N}_-]+/gu, "-")}-${medium}.png`;
      link.href = url;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      say(`The picture could not be saved: ${error.message}`);
    } finally {
      save.disabled = !mosaic;
    }
  });
  reduceMotion.addEventListener("change", settle);

  // Laid when it first comes within a screen of view.
  new IntersectionObserver((entries, observer) => {
    if (started || !entries.some((entry) => entry.isIntersecting)) return;
    started = true;
    observer.disconnect();
    lay();
  }, { rootMargin: "100%" }).observe(figure);

  // A frame that changes size, as when a phone turns, is cut again for its new size once the size
  // has held for a moment, so its picture is never stretched to fit.
  function refit() {
    const r = frame.getBoundingClientRect();
    if (started && r.width >= 2 && r.height >= 2 && pixelsOf(r).join("x") !== laidAt) lay();
  }
  new ResizeObserver(() => {
    clearTimeout(resizing);
    resizing = setTimeout(refit, 250);
  }).observe(frame);

  addEventListener("pagehide", () => {
    clearTimeout(resizing);
    token++;
    mosaic?.dispose();
    mosaic = null;
  });

  addEventListener("pageshow", (event) => { if (event.persisted) lay(); });
  save.disabled = true;
}
