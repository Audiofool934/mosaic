import test from "node:test";
import assert from "node:assert/strict";
import { validateProject } from "../engine/project.js";
import { MEDIA } from "../home/names.js";
import { firstFilm, layout } from "../home/first.js";
import { closeFilm, theatreFilm } from "../home/pictures.js";
import { imagePicture } from "../home/image.js";

test("the page's films are valid projects at a wide and a tall shape", () => {
  for (const [w, h] of [[1600, 900], [880, 1904]]) {
    const band = [w, h];
    for (const { project } of [firstFilm({ w, h, band }), closeFilm({ aspect: w / h, band }), theatreFilm({ aspect: w / h, band })]) validateProject(project);
  }
});

test("the first screen keeps its name, words, and links on the screen and apart", () => {
  for (const [w, h] of [[1600, 1000], [1600, 760], [900, 1200], [880, 1904], [880, 1560]]) {
    const { cap, rows, lines, links } = layout({ w, h });
    let foot = 0;
    for (const { y, height } of [...rows.map((r) => ({ y: r.y, height: cap })), ...lines.map((l) => ({ y: l.y, height: l.cap })), { y: links[0].y, height: links[0].cap }]) {
      assert.ok(y - height > foot, `${w} by ${h}: a line at ${y} clears the one above it`);
      foot = y;
    }
    assert.ok(foot < h);
    links.forEach((link, i) => assert.ok(link.x >= (i ? links[i - 1].x + links[i - 1].width : 0) && link.x + link.width <= w));
  }
});

test("the camera's views from close by stay on the drawing at any shape", () => {
  for (const aspect of [0.42, 0.75, 1.6, 2.4]) {
    const { stops, project } = closeFilm({ aspect, band: [1000, 1000] });
    assert.equal(stops.length, MEDIA.length);
    const { keys } = project.scenes[0].picture.args.camera;
    keys.forEach(([t, x, y, w], i) => {
      if (i) assert.ok(t >= keys[i - 1][0], "keys run in order");
      assert.ok(x - w / 2 >= 0 && x + w / 2 <= 1600 && y - w / aspect / 2 >= 0 && y + w / aspect / 2 <= 900, `the view at ${t} s, ${aspect} wide`);
    });
  }
});

test("an image can be made in any medium, and its palette is the same in each", () => {
  const image = { width: 16, height: 9, data: new Uint8ClampedArray(16 * 9 * 4).map((_, i) => (i % 4 === 3 ? 255 : (i * 37) % 256)) };
  const [stone, ...rest] = MEDIA.map((medium) => imagePicture({ image, medium, options: { stoneSize: 40, maxDimension: 64 } }));
  assert.equal(stone.cfg.medium, "stone");
  rest.forEach((picture, i) => {
    assert.equal(picture.cfg.medium, MEDIA[i + 1]);
    assert.deepEqual(picture.metadata.palette, stone.metadata.palette);
  });
});
