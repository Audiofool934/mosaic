// Builds hooks/scenes/<scene>.generated.ts from the mosAIc pictures in art/<scene>/.
//
// The engine lays the courses and cuts the stones in headless Chromium. This script keeps the
// engine's stone geometry and colour picks, keeps the share of stones each picture asks for, and
// writes one SVG: mortar, shadow, bevel light, stones, and one moving light that lands on the
// regions a picture names.
//
//   node plugins/mosaic-stone/art/build.mjs <scene> [--svg <file>]
//
// art/<scene>/scene.mjs exports:
//   pictures  [{ file, key, anchor }], anchor one of top-left, top-right, bottom-left, bottom-right
//   defs, ground  SVG markup for what lies under the stones, in window space
//   mortar  { default }, relief { shadow, shadowOpacity, highlight }
//   light  { color, peak, slope, seconds, delay, moving }: the moving light, `moving` its share of the cycle
//   style  extra CSS, such as media rules on a picture's class `p-<key>`
// Each picture exports, beside config, regions() and draw():
//   keep(region, x, y)  the share of stones kept there, 0 to 1 (absent: all)
//   sheen  { region: grey }, how strongly the moving light lands there (absent: not at all)
//   mortar  { region: colour }, its grout (absent: the scene's default)
//
// It uses this repository's own engine and Chromium launcher (MOSAIC_BROWSER as for the other tools).
// Do not edit the generated files by hand: change a picture or this script and run it again.

import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { launch } from "../../../tools/browser.mjs";

const ART = path.dirname(fileURLToPath(import.meta.url));
const ENGINE = path.resolve(ART, "..", "..", "..", "engine");
const LIMIT = 131072; // the Svg element's limit, in characters
const MATERIAL_NAMES = ["glass", "gold", "silver", "marble", "basalt", "emit", "limestone", "terracotta"];

const name = process.argv[2];
if (!name || name.startsWith("-")) throw new Error("Name a scene: node plugins/mosaic-stone/art/build.mjs <scene> [--svg <file>]");
const SCENE_DIR = path.join(ART, name);
const scene = await import(pathToFileURL(path.join(SCENE_DIR, "scene.mjs")).href);
const OUT = path.join(ART, "..", "hooks", "scenes", `${name}.generated.ts`);

async function tessellateAll(files) {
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
      for (const file of pictures) {
        const P = await loadPicture(`/art/${file}`);
        const T = tessellate(P);
        out[file] = {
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
              quad: t.quad.map(([u, v]) => [t.x + u * c - v * s, t.y + u * s + v * c]),
            };
          }),
        };
      }
      return out;
    }, files);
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
  return `M${p.join(" ")}l${d.join(" ")}z`.replace(/ -/g, "-");
}

// The stones a picture keeps, in groups of one fill, one grout and one sheen.
function groupsOf(entry, picture, tiles) {
  const groups = new Map();
  let kept = 0;
  for (const t of tiles) {
    const share = picture.keep ? picture.keep(t.region, t.x, t.y) : 1;
    if (hash(t.x, t.y, 1) < 1 - share) continue;
    const material = MATERIAL_NAMES[t.mat];
    const step = Math.floor(hash(t.x, t.y, 2) * 3) - 1;
    const fill = shade(t.hex, step * (material === "gold" ? 0.06 : 0.035));
    const grout = picture.mortar?.[t.region] ?? scene.mortar.default;
    const sheen = picture.sheen?.[t.region] ?? "";
    const key = `${sheen} ${grout} ${fill}`;
    if (!groups.has(key)) groups.set(key, { sheen, grout, fill, d: "" });
    groups.get(key).d += quadPath(t.quad);
    kept++;
  }
  const list = [...groups.values()].sort((a, b) => a.sheen.localeCompare(b.sheen) || a.grout.localeCompare(b.grout) || a.fill.localeCompare(b.fill));
  list.forEach((g, i) => (g.id = `${entry.key}${i.toString(36)}`));
  return { list, kept };
}

const uses = (list) => list.map((g) => `<use href="#${g.id}"/>`).join("");

function layers(list) {
  const grouts = [...new Set(list.map((g) => g.grout))];
  const { shadow, shadowOpacity, highlight } = scene.relief;
  return [
    ...grouts.map((c) => `<g fill="${c}" stroke="${c}" stroke-width="2.6" stroke-linejoin="round">${uses(list.filter((g) => g.grout === c))}</g>`),
    `<g fill="${shadow}" fill-opacity="${shadowOpacity}" transform="translate(.8 1.1)">${uses(list)}</g>`,
    `<g fill="#fff" fill-opacity="${highlight}" transform="translate(-.5 -.6)">${uses(list)}</g>`,
    list.map((g) => `<use href="#${g.id}" fill="${g.fill}"/>`).join(""),
  ].join("");
}

function sheens(list) {
  const greys = [...new Set(list.map((g) => g.sheen).filter(Boolean))];
  return greys.map((grey) => `<g fill="${grey}">${uses(list.filter((g) => g.sheen === grey))}</g>`).join("");
}

// A picture hangs from its corner of the window, whatever the window's size.
function place(entry, size, body) {
  const [w, h] = size;
  const at = {
    "top-left": ["", ""],
    "top-right": [' x="100%"', `translate(-${w} 0)`],
    "bottom-left": [' y="100%"', `translate(0 -${h})`],
    "bottom-right": [' x="100%" y="100%"', `translate(-${w} -${h})`],
  }[entry.anchor];
  if (!at) throw new Error(`${entry.file}: unknown anchor ${entry.anchor}`);
  const inner = at[1] ? `<svg${at[0]} overflow="visible"><g transform="${at[1]}">${body}</g></svg>` : body;
  return `<g class="p-${entry.key}">${inner}</g>`;
}

function svgOf(built) {
  const { color, peak, slope, seconds, delay, moving } = scene.light;
  const style =
    `.sweep{transform-box:view-box;animation:sweep ${seconds}s cubic-bezier(.42,0,.58,1) ${delay}s infinite backwards}` +
    `@keyframes sweep{0%{transform:translateX(0)}${Math.round(moving * 100)}%,100%{transform:translateX(175%)}}` +
    "@media (prefers-reduced-motion:reduce){.sweep{animation:none;visibility:hidden}}" +
    scene.style;
  const paths = built.flatMap(({ list }) => list.map((g) => `<path id="${g.id}" d="${g.d}"/>`)).join("");
  const band =
    `<linearGradient id="band" x1="0" y1="0" x2="1" y2="${slope}">` +
    `<stop offset="0" stop-color="${color}" stop-opacity="0"/>` +
    `<stop offset=".5" stop-color="${color}" stop-opacity="${peak}"/>` +
    `<stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient>`;
  const mask =
    '<mask id="lit" maskUnits="userSpaceOnUse" x="0" y="0" width="100%" height="100%">' +
    built.map(({ entry, size, list }) => place(entry, size, sheens(list))).join("") +
    "</mask>";
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%">' +
    `<style>${style}</style>` +
    `<defs>${paths}${scene.defs}${band}${mask}</defs>` +
    scene.ground +
    built.map(({ entry, size, list }) => place(entry, size, layers(list))).join("") +
    '<g mask="url(#lit)"><rect class="sweep" x="-60%" width="60%" height="100%" fill="url(#band)"/></g>' +
    "</svg>"
  );
}

const files = scene.pictures.map((p) => `${name}/${p.file}`);
const tessellated = await tessellateAll(files);
const built = [];
for (const entry of scene.pictures) {
  const picture = await import(pathToFileURL(path.join(SCENE_DIR, entry.file)).href);
  const { tiles, unowned } = tessellated[`${name}/${entry.file}`];
  const { list, kept } = groupsOf(entry, picture, tiles);
  console.log(`${name}/${entry.file}: ${tiles.length} stones cut, ${kept} kept, ${list.length} groups, ${unowned} unowned cells`);
  built.push({ entry, size: [picture.config.panel.w, picture.config.panel.h], list });
}
const svg = svgOf(built);
console.log(`SVG: ${svg.length} characters of ${LIMIT}`);
if (svg.length > LIMIT) throw new Error(`The scene is ${svg.length} characters; the Svg element takes at most ${LIMIT}.`);

await mkdir(path.dirname(OUT), { recursive: true });
await writeFile(
  OUT,
  `// Generated by art/build.mjs from art/${name}/ with the mosAIc engine. Do not edit.\n` +
    `export const SCENE = ${JSON.stringify(svg)}\n`,
);
const at = process.argv.indexOf("--svg");
if (at > 0 && process.argv[at + 1]) await writeFile(process.argv[at + 1], svg);
