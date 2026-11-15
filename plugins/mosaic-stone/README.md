# mosaic-stone

A stone mosaic behind the chat in the Claude Code desktop app.

The mosAIc engine cuts the stones.
White marble sits in the bottom-right corner, with one gilt course, then grey veined marble and sea glass that thins out into sea blue `#12303f`.
A smaller echo without gold sits in the top-left corner.
One raking light crosses the stones about once a minute, and it shines most on the gold.
The chat panels are frosted over the scene with a sea-blue tint.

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

- `art/corner-br.js` and `art/corner-tl.js` are mosAIc pictures: regions, course modes, and stone trays.
- `art/build.mjs` runs this repository's engine in headless Chromium, keeps its stone geometry and colour picks, and writes one SVG to `hooks/scene.generated.ts`.
- `hooks/register.tsx` sets the backdrop at session start and draws the SVG on the desktop surface.

To change the scene, edit a picture or the build script, then run this command from the repository root:

```bash
node plugins/mosaic-stone/art/build.mjs
```

The build needs the repository's dependencies (`npm ci`) and Chromium (`npx playwright-core install chromium`), as the other tools do.
Do not edit `hooks/scene.generated.ts` by hand.

## Limits

- A theme belongs to one session. A session shows the stones once its own engine has started and set the theme; an idle session in the sidebar shows nothing until you send it a message.
- It drew on Claude Code 2.1.325 with desktop app 5.11492.5. On 2.1.321 the engine reported that no window draws themes.
- Only the desktop app draws it; the terminal, the editor, and the mobile app show nothing.
- Under reduced motion, the light does not move and the stones stay still.
- The SVG is about 59,000 of the 131,072 characters the backdrop allows.
- It reads no files, keeps no data, and sends nothing anywhere.
