# mosaic-stone

A fjord at night in stone mosaic behind the chat in the Claude Code desktop app, with the app's own colours in the Nord palette.

The mosAIc engine cuts the stones.
A steep wall of dark basalt rises from the water in the bottom-right corner, with a jagged snow ridge and short snow-filled couloirs.
A lower range stands behind it, and frost-blue glints lie on the water.
In the bottom-left corner, spruces stand on a low headland.
An aurora curtain of glass hangs in the top-right corner, green at its lower edge and frost blue above.
One shimmer travels along the aurora and the glints about every 46 seconds.
The chat panels are frosted over the scene with a Polar Night tint.

The app's surfaces, words, accents, and code take the colours of the [Nord](https://www.nordtheme.com) palette, in dark mode only.

## Install

At the prompt of a Claude Code terminal session:

```text
/plugin install mosaic-stone --marketplace Audiofool934/mosaic
```

Answer `y` to add the marketplace, then pick a scope; the user scope loads the theme in every session.

From a shell:

```bash
claude plugin install mosaic-stone --marketplace Audiofool934/mosaic
```

In the desktop app, where `/plugin` does not run: click + next to the prompt box, then Plugins, Add marketplace with `Audiofool934/mosaic`, then Add plugin.

## How it is made

- `art/fjord/` holds the scene: `aurora.js`, `left.js`, and `right.js` are mosAIc pictures (regions, course modes, and stone trays), and `scene.mjs` says where each one sits and how the light moves.
- `art/build.mjs` runs this repository's engine in headless Chromium, keeps its stone geometry and colour picks, and writes one SVG to `hooks/scenes/fjord.generated.ts`.
- `hooks/look.ts` makes the app's colours from a few Nord anchors with `make-colors.js`.
- `hooks/register.tsx` sets the colours and the backdrop at session start and draws the SVG on the desktop surface.

To change the scene, edit a picture, `scene.mjs`, or the build script, then run this command from the repository root:

```bash
node plugins/mosaic-stone/art/build.mjs fjord
```

The build needs the repository's dependencies (`npm ci`) and Chromium (`npx playwright-core install chromium`), as the other tools do.
Do not edit `hooks/scenes/fjord.generated.ts` or `hooks/make-colors.js` by hand.

## Limits

- A theme belongs to one session. A session shows the fjord once its own engine has started and set the theme; an idle session in the sidebar shows nothing until you send it a message.
- It needs Claude Code 2.1.325 or newer; it drew on 2.1.325 with desktop app 5.11492.5.
- Only the desktop app draws the scene. The terminal and the editor draw no theme at all.
- A window narrower than 1000 pixels leaves out the spruces, and a short window lifts the aurora or leaves it out, so the scene does not crowd the summit.
- Under reduced motion, the shimmer does not move.
- The SVG is about 90,000 of the 131,072 characters the backdrop allows.
- It reads no files, keeps no data, and sends nothing anywhere.
