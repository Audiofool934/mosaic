// Builds hooks/scene.generated.ts from the two mosAIc pictures in this folder.
//
// The mosAIc engine lays the courses and cuts the stones in headless Chromium.
// This script keeps the engine's stone geometry and colour picks, thins the outer sea glass
// into open water, and writes one SVG: mortar, shadow, bevel light, stones, and one raking light.
//
//   node plugins/mosaic-stone/art/build.mjs [--svg <file>]
//
// It uses this repository's own engine and Chromium launcher (MOSAIC_BROWSER as for the other tools).
// Do not edit hooks/scene.generated.ts by hand: change a picture or this script and run it again.

import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { launch } from "../../../tools/browser.mjs";

const ART = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(ART, "..", "hooks", "scene.generated.ts");
const ENGINE = path.resolve(ART, "..", "..", "..", "engine");
const LIMIT = 131072; // the Svg element's limit, in characters

const GROUND = "#12303f";
const MORTAR = "#34413f";

// Each corner: its picture, where it sits in the window, and where its glass thins out.
const CORNERS = [
  { key: "t", picture: "corner-tl.js", anchor: "top-left", corner: [0, 0], thin: [190, 284] },
  { key: "b", picture: "corner-br.js", anchor: "bottom-right", corner: [560, 560], thin: [372, 505] },
];

// How strongly the raking light lands on each material, as a mask grey.
const SHEEN = { gold: "#fff", marble: "#9c9c9c", glass: "#4a4a4a" };
const MATERIAL_NAMES = ["glass", "gold", "silver", "marble", "basalt", "emit", "limestone", "terracotta"];

async function tessellateAll() {
  const browser = await launch();
  try {
    const page = await browser.newPage();
    await page.route("http://mosaic.local/**", async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname === "/") return route.fulfill({ contentType: "text/html", body: "<!doctype html><title>build</title>" });
      const [, root, ...rest] = url.pathname.split("/");
      const base = root === "engine" ? ENGINE : root === "art" ? ART : null;
      if (!base) return route.fulfill({ status: 404, body: "" });
      const file = path.join(base, ...rest);
      if (!file.startsWith(base + path.sep)) return route.fulfill({ status: 403, body: "" });
      try {
        return route.fulfill({ contentType: "text/javascript", body: await readFile(file, "utf8") });
      } catch {
        return route.fulfill({ status: 404, body: "" });
      }
    });
    await page.goto("http://mosaic.local/");
    return await page.evaluate(async (pictures) => {
      const { loadPicture } = await import("/engine/picture.js");
      const { tessellate } = await import("/engine/tessellate.js");
      const out = {};
      for (const name of pictures) {
        const P = await loadPicture(`/art/${name}`);
        const T = tessellate(P);
        out[name] = {
          unowned: T.unowned,
          tiles: T.tiles.map((t) => {
            const c = Math.cos(t.ang);
            const s = Math.sin(t.ang);
            return {
              x: t.x,
              y: t.y,
              region: P.regions[t.L].name,
              hex: t.stone.hex,
              mat: t.stone.mat,
              seed: t.seed,
              quad: t.quad.map(([u, v]) => [t.x + u * c - v * s, t.y + u * s + v * c]),
            };
          }),
        };
      }
      return out;
    }, CORNERS.map((c) => c.picture));
  } finally {
    await browser.close();
  }
}

// A deterministic 0..1 value per stone, so every build is the same.
function hash(x, y, salt) {
  let h = Math.imul(Math.round(x * 16) + 11, 374761393) ^ Math.imul(Math.round(y * 16) + 7, 668265263) ^ Math.imul(salt + 3, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

const smooth = (a, b, v) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// A small shift of a stone's brightness, so no two neighbours are cut from quite the same slab.
function shade(hex, k) {
  const n = parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.round(Math.min(255, Math.max(0, v * (1 + k)))));
  return "#" + ch.map((v) => v.toString(16).padStart(2, "0")).join("");
}

const num = (v) => {
  const s = String(Math.round(v * 10) / 10).replace(/^(-?)0\./, "$1.");
  return s === "-0" ? "0" : s;
};

function quadPath(q) {
  const p = [num(q[0][0]), num(q[0][1])];
  const d = [];
  for (let k = 1; k < 4; k++) d.push(num(q[k][0] - q[k - 1][0]), num(q[k][1] - q[k - 1][1]));
  return `M${p.join(" ")}l${d.join(" ").replace(/ -/g, "-")}z`.replace(/ -/g, "-");
}

function cornerGroups(corner, tiles) {
  const groups = new Map();
  let kept = 0;
  for (const t of tiles) {
    const d = Math.hypot(t.x - corner.corner[0], t.y - corner.corner[1]);
    if (t.region === "water" && hash(t.x, t.y, 1) < smooth(corner.thin[0], corner.thin[1], d)) continue;
    const material = MATERIAL_NAMES[t.mat] === "gold" ? "gold" : MATERIAL_NAMES[t.mat] === "glass" ? "glass" : "marble";
    const step = Math.floor(hash(t.x, t.y, 2) * 3) - 1;
    const fill = shade(t.hex, step * (material === "gold" ? 0.06 : 0.035));
    const key = `${material} ${fill}`;
    if (!groups.has(key)) groups.set(key, { material, fill, d: "" });
    groups.get(key).d += quadPath(t.quad);
    kept++;
  }
  const list = [...groups.values()].sort((a, b) => a.material.localeCompare(b.material) || a.fill.localeCompare(b.fill));
  list.forEach((g, i) => (g.id = `${corner.key}${i.toString(36)}`));
  return { list, kept };
}

function cornerLayers(list) {
  const uses = (filter) => list.filter(filter).map((g) => `<use href="#${g.id}"/>`).join("");
  const all = uses(() => true);
  return [
    `<g fill="${MORTAR}" stroke="${MORTAR}" stroke-width="2.6" stroke-linejoin="round">${all}</g>`,
    `<g fill="#05141a" fill-opacity=".75" transform="translate(.8 1.1)">${all}</g>`,
    `<g fill="#fff" fill-opacity=".14" transform="translate(-.5 -.6)">${all}</g>`,
    list.map((g) => `<use href="#${g.id}" fill="${g.fill}"/>`).join(""),
  ].join("");
}

function cornerSheen(list) {
  return Object.entries(SHEEN)
    .map(([material, grey]) => `<g fill="${grey}">${list.filter((g) => g.material === material).map((g) => `<use href="#${g.id}"/>`).join("")}</g>`)
    .join("");
}

// The bottom-right picture hangs from the window's corner, whatever the window's size.
function place(corner, body) {
  if (corner.anchor === "top-left") return body;
  return `<svg x="100%" y="100%" overflow="visible"><g transform="translate(-${corner.corner[0]} -${corner.corner[1]})">${body}</g></svg>`;
}

const STYLE = [
  // One raking light crosses the window in about 16 seconds, then the wall rests until the next minute.
  ".sweep{transform-box:view-box;animation:rake 72s cubic-bezier(.42,0,.58,1) 3s infinite backwards}",
  "@keyframes rake{0%{transform:translateX(0)}22%,100%{transform:translateX(175%)}}",
  "@media (prefers-reduced-motion:reduce){.sweep{animation:none;visibility:hidden}}",
].join("");

function svgOf(built) {
  const paths = built.flatMap(({ list }) => list.map((g) => `<path id="${g.id}" d="${g.d}"/>`)).join("");
  const rake =
    '<linearGradient id="rake" x1="0" y1="0" x2="1" y2=".3">' +
    '<stop offset="0" stop-color="#fff3d6" stop-opacity="0"/>' +
    '<stop offset=".5" stop-color="#fff3d6" stop-opacity=".6"/>' +
    '<stop offset="1" stop-color="#fff3d6" stop-opacity="0"/></linearGradient>';
  const mask =
    '<mask id="lit" maskUnits="userSpaceOnUse" x="0" y="0" width="100%" height="100%">' +
    built.map(({ corner, list }) => place(corner, cornerSheen(list))).join("") +
    "</mask>";
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%">' +
    `<style>${STYLE}</style>` +
    `<defs>${paths}${rake}${mask}</defs>` +
    `<rect width="100%" height="100%" fill="${GROUND}"/>` +
    built.map(({ corner, list }) => place(corner, cornerLayers(list))).join("") +
    '<g mask="url(#lit)"><rect class="sweep" x="-60%" width="60%" height="100%" fill="url(#rake)"/></g>' +
    "</svg>"
  );
}

const tessellated = await tessellateAll();
const built = CORNERS.map((corner) => {
  const { tiles, unowned } = tessellated[corner.picture];
  const { list, kept } = cornerGroups(corner, tiles);
  console.log(`${corner.picture}: ${tiles.length} stones cut, ${kept} kept, ${list.length} colour groups, ${unowned} unowned cells`);
  return { corner, list };
});
const svg = svgOf(built);
console.log(`SVG: ${svg.length} characters of ${LIMIT}`);
if (svg.length > LIMIT) throw new Error(`The scene is ${svg.length} characters; the Svg element takes at most ${LIMIT}.`);

await mkdir(path.dirname(OUT), { recursive: true });
await writeFile(
  OUT,
  "// Generated by art/build.mjs from art/corner-tl.js and art/corner-br.js with the mosAIc engine. Do not edit.\n" +
    `export const SCENE = ${JSON.stringify(svg)}\n`,
);
const at = process.argv.indexOf("--svg");
if (at > 0 && process.argv[at + 1]) await writeFile(process.argv[at + 1], svg);
