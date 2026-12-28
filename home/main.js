// The page: the name that changes medium, the heron from close by, the theatre, the studio, the
// method, and the gallery, and the bar over them.
import { clamp } from "../engine/util.js";
import { createAtelier } from "./atelier.js";
import { createGallery } from "./gallery.js";
import { createLive, touch } from "./live.js";
import { MEDIA, NAMES, mediaSwitch } from "./names.js";
import { closeFilm, nameFilm, theatreFilm } from "./pictures.js";

const $ = (id) => document.getElementById(id);
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");

// ------------------------------------------------------------------ the name
{
  const host = $("hero-live");
  // Which medium the name is in or on its way to, the film's time, and the stretches of film
  // still to play to get to the one picked. Until one is picked the film runs on by itself.
  let at = 0, time = 0, legs = [], picked = reduceMotion.matches, back = false;
  const live = createLive(host, {
    onFail: () => { document.querySelector(".made").hidden = true; },
    // A phone sees a narrower, closer stretch of wall.
    film: ({ width, height, band }) => {
      const w = clamp(width * 1.11, 880, 1600);
      return nameFilm({ w, h: (w * height) / width, band });
    },
    onReady: (mosaic, film) => {
      legs = [];
      time = film.holds[at][0] + 0.01;
      mosaic.setTime(time);
    },
    onFrame: (dt, mosaic, film) => {
      if (legs.length) {
        const leg = legs[0], step = dt * leg.rate * Math.sign(leg.to - time || 1);
        time = Math.abs(leg.to - time) <= Math.abs(step) ? leg.to : time + step;
        if (time === leg.to) {
          legs.shift();
          if (legs.length) time = legs[0].from;
          // The film ends on the first medium again.
          else if (time >= film.loop) time = 0;
        }
      } else if (reduceMotion.matches || live.slow) return false;
      else if (picked) {
        // Its paint and lights go on moving, to and fro within the medium's own stretch.
        const [from, to] = film.holds[at];
        time += back ? -dt : dt;
        if (time >= to || time <= from) {
          time = clamp(time, from, to);
          back = time === to;
        }
        if (MEDIA[at] === "stone" || MEDIA[at] === "sequin" || MEDIA[at] === "paper") return false;
      } else {
        time += dt;
        if (time >= film.loop) time -= film.loop;
        const next = film.holds.findIndex(([, to]) => time < to + film.flow * 0.5);
        if (next !== at) show(at = next < 0 ? 0 : next);
      }
      mosaic.setTime(time);
    }
  });
  const show = mediaSwitch($("hero-switch"), (to) => {
    picked = true;
    const film = live.film;
    if (!film) { at = to; return; }
    if (reduceMotion.matches || live.slow) {
      at = to;
      time = film.holds[at][0] + 0.01;
      live.mosaic.setTime(time);
      return;
    }
    // The shorter way round, medium by medium, faster the further it is.
    const n = MEDIA.length, ahead = (to - at + n) % n, by = ahead <= n / 2 ? 1 : -1, count = by > 0 ? ahead : n - ahead;
    const rate = 1 + 0.5 * Math.max(0, count - 1);
    // Whatever is in flight lands first.
    const next = legs.slice(0, 1);
    // Picked while the film was on its way by itself, it finishes that flow.
    if (!next.length && time > film.holds[at][1]) next.push({ from: time, to: film.holds[at + 1]?.[0] ?? film.loop, rate: 1.6 });
    else if (!next.length && time < film.holds[at][0] && at) next.push({ from: time, to: film.holds[at][0], rate: 1.6 });
    for (let i = 0, k = at; i < count; i++) {
      const end = by > 0 ? k + 1 : k || n;
      next.push(by > 0 ? { from: film.holds[k][1], to: film.holds[end]?.[0] ?? film.loop, rate } : { from: film.holds[end]?.[0] ?? film.loop, to: film.holds[end - 1][1], rate });
      k = (k + by + n) % n;
    }
    if (next.length && !legs.length) time = next[0].from;
    legs = next;
    at = to;
    live.wake();
  });
  touch($("top"), live, { reduceMotion });
}

// ------------------------------------------------------------------ close by
{
  const section = $("media"), host = $("close-live"), steps = [...$("steps").children], rail = $("rail");
  const n = MEDIA.length;
  let shown = -1, time = null;
  // Stills of the other media, for the page without a live picture.
  const stills = [host.querySelector("img")];
  const links = MEDIA.map((medium, i) => {
    const link = document.createElement("a");
    link.href = `#${medium}`;
    link.textContent = NAMES[medium];
    link.addEventListener("click", (event) => {
      event.preventDefault();
      const room = section.offsetHeight - innerHeight;
      scrollTo({ top: section.offsetTop + (room * (i + 0.5)) / n, behavior: reduceMotion.matches ? "instant" : "smooth" });
    });
    return link;
  });
  rail.replaceChildren(...links);

  // How far the reader is through the section, in media.
  const through = () => clamp((scrollY - section.offsetTop) / Math.max(1, section.offsetHeight - innerHeight), 0, 1) * n;
  // The film's time for that: it lingers in the middle of each medium and hurries between them.
  function timeOf(p, film) {
    const i = Math.min(n - 1, Math.floor(p)), u = p - i, part = film.stops[1] - film.stops[0];
    if (reduceMotion.matches) return film.stops[i];
    const s = u < 0.24 ? (u / 0.24) * 0.4 : u > 0.76 ? 0.6 + ((u - 0.76) / 0.24) * 0.4 : 0.4 + ((u - 0.24) / 0.52) * 0.2;
    return (i + s) * part;
  }
  function still(i) {
    if (!stills[i]) {
      stills[i] = Object.assign(new Image(1600, 900), { alt: "", src: `home/media/close-${MEDIA[i]}.webp` });
      host.prepend(stills[i]);
    }
    stills.forEach((img, k) => img?.classList.toggle("on", k === i));
  }
  function update() {
    const p = through(), i = Math.min(n - 1, Math.floor(p)), u = p - i;
    const on = (u > 0.12 || i === 0) && (u < 0.88 || i === n - 1);
    steps.forEach((step, k) => step.classList.toggle("on", k === i && on));
    if (i !== shown) {
      shown = i;
      links.forEach((link, k) => (k === i ? link.setAttribute("aria-current", "true") : link.removeAttribute("aria-current")));
      if (!live.mosaic) still(i);
    }
    live.wake();
  }
  const live = createLive(host, {
    film: closeFilm,
    onReady: (mosaic, film) => { time = null; mosaic.setTime(timeOf(through(), film)); },
    onFrame: (dt, mosaic, film) => {
      const goal = timeOf(through(), film);
      time = time === null ? goal : time + (goal - time) * (1 - Math.exp(-dt / 0.11));
      const there = Math.abs(goal - time) < 0.002;
      if (there) time = goal;
      mosaic.setTime(time);
      return !there;
    }
  });
  addEventListener("scroll", update, { passive: true });
  update();
  touch(section.querySelector(".pin"), live, { reduceMotion });
}

// ------------------------------------------------------------------ the theatre
{
  const host = $("theatre-live"), walk = $("walk"), most = Number(walk.max);
  let turn = 0, goal = 0, clock = 0, held = false;
  const live = createLive(host, {
    film: theatreFilm,
    onFail: () => { walk.parentElement.hidden = true; },
    onReady: (mosaic, film) => { mosaic.setTime(film.span[0]); mosaic.setView({ turn }); },
    onFrame: (dt, mosaic, film) => {
      const moving = !reduceMotion.matches && !live.slow;
      if (moving) clock += dt;
      const before = turn;
      turn += (goal - turn) * (reduceMotion.matches ? 1 : 1 - Math.exp(-dt / 0.16));
      if (Math.abs(goal - turn) < 0.01) turn = goal;
      // Setting the view draws it, so the time is only set when the heron moves.
      const [from, to] = film.span, half = to - from, u = (clock / half) % 2;
      if (turn !== before || !moving) mosaic.setView({ turn });
      if (moving) mosaic.setTime(from + half * (u < 1 ? u : 2 - u));
      return moving || turn !== goal;
    }
  });
  const set = (degrees) => {
    goal = clamp(degrees, -most, most);
    walk.value = String(goal);
    live.wake();
  };
  walk.addEventListener("input", () => set(Number(walk.value)));
  // A mouse turns it by where it is; a finger drags it round.
  host.addEventListener("pointermove", (event) => {
    if (event.pointerType === "mouse") {
      const r = host.getBoundingClientRect();
      set(((event.clientX - r.left) / r.width - 0.5) * 2 * most);
    } else if (held) set(goal + (event.movementX || 0) * -0.12);
  });
  host.addEventListener("pointerdown", (event) => { if (event.pointerType !== "mouse") held = true; });
  for (const type of ["pointerup", "pointercancel"]) host.addEventListener(type, () => { held = false; });

  const waltz = $("waltz"), film = waltz.querySelector("video");
  $("waltz-open").addEventListener("click", () => {
    waltz.showModal();
    film.play().catch(() => {});
  });
  waltz.querySelector(".shut").addEventListener("click", () => waltz.close());
  waltz.addEventListener("click", (event) => { if (event.target === waltz) waltz.close(); });
  waltz.addEventListener("close", () => film.pause());
}

// ------------------------------------------------------------------ the method
{
  const stages = $("stages"), wipe = $("wipe"), images = [...stages.children], words = [...$("stage-words").children];
  let raf = 0;
  function show(value) {
    wipe.value = String(value);
    images.forEach((img, i) => { if (i) img.style.clipPath = `inset(0 ${100 - clamp(value - i + 1, 0, 1) * 100}% 0 0)`; });
    const near = Math.round(value);
    words.forEach((word, i) => word.classList.toggle("on", i === near));
  }
  function go(to) {
    cancelAnimationFrame(raf);
    if (reduceMotion.matches) return show(to);
    const from = Number(wipe.value), began = performance.now(), length = 500 + 250 * Math.abs(to - from);
    const step = (now) => {
      const u = clamp((now - began) / length, 0, 1);
      show(from + (to - from) * u * u * (3 - 2 * u));
      if (u < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
  }
  wipe.addEventListener("input", () => { cancelAnimationFrame(raf); show(Number(wipe.value)); });
  words.forEach((word, i) => word.querySelector("button").addEventListener("click", () => go(i)));
  // Dragged across, the picture is wiped from the stage it is at.
  let drag = null;
  stages.addEventListener("pointerdown", (event) => {
    cancelAnimationFrame(raf);
    drag = { x: event.clientX, value: Number(wipe.value) };
    stages.setPointerCapture(event.pointerId);
    event.preventDefault();
  });
  stages.addEventListener("pointermove", (event) => { if (drag) show(clamp(drag.value + (event.clientX - drag.x) / stages.clientWidth, 0, 3)); });
  for (const type of ["pointerup", "pointercancel"]) stages.addEventListener(type, () => { drag = null; });
  show(Number(wipe.value));
}

createAtelier(document.querySelector(".atelier"), { reduceMotion });
createGallery($("gallery"), { reduceMotion });

// ------------------------------------------------------------------ the bar
{
  const bar = $("bar"), links = [...bar.querySelectorAll("nav a")], sections = links.map((link) => document.querySelector(link.hash));
  // What the bar stands on: a strip of whatever is behind it, but over the pictures only words.
  const grounds = [["on-wall", ".wall"], ["on-stage", ".theatre"], ["on-night", ".skill"]].map(([name, rooms]) => [name, [...document.querySelectorAll(rooms)]]);
  const update = () => {
    const under = bar.offsetHeight / 2;
    const on = (el) => { const r = el.getBoundingClientRect(); return r.top <= under && r.bottom > under; };
    for (const [name, rooms] of grounds) bar.classList.toggle(name, rooms.some(on));
    let here = -1;
    sections.forEach((el, i) => { const r = el.getBoundingClientRect(); if (r.top <= innerHeight * 0.4 && r.bottom > innerHeight * 0.4) here = i; });
    links.forEach((link, i) => (i === here ? link.setAttribute("aria-current", "true") : link.removeAttribute("aria-current")));
  };
  addEventListener("scroll", update, { passive: true });
  addEventListener("resize", update);
  update();
}

// ------------------------------------------------------------------ the ways to run it
{
  const ways = [...document.querySelectorAll('.ways [role="tab"]')];
  const choose = (tab) => {
    for (const other of ways) {
      other.setAttribute("aria-selected", String(other === tab));
      other.tabIndex = other === tab ? 0 : -1;
      $(other.getAttribute("aria-controls")).hidden = other !== tab;
    }
  };
  for (const tab of ways) {
    tab.addEventListener("click", () => choose(tab));
    tab.addEventListener("keydown", (event) => {
      const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
      if (!step) return;
      event.preventDefault();
      const next = ways[(ways.indexOf(tab) + step + ways.length) % ways.length];
      choose(next);
      next.focus();
    });
  }
  const copy = document.querySelector(".copy");
  copy.addEventListener("click", async () => {
    const code = document.querySelector(".code pre:not([hidden]) code");
    try {
      // A line that starts with # is a note to the reader and is not copied: zsh, the shell a
      // Mac opens, runs a pasted note as a command unless set to allow comments.
      await navigator.clipboard.writeText(code.textContent.replace(/^#.*\n?/gm, "").trimEnd());
      copy.textContent = "Copied";
    } catch {
      getSelection().selectAllChildren(code);
      copy.textContent = "Selected";
    }
    setTimeout(() => { copy.textContent = "Copy"; }, 1800);
  });
}
