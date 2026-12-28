import test from "node:test";
import assert from "node:assert/strict";
import { validateProject } from "../engine/project.js";
import { MEDIA } from "../home/names.js";
import { closeFilm, nameFilm, theatreFilm } from "../home/pictures.js";
import { imagePicture } from "../home/image.js";

test("the page's films are valid projects at a wide and a tall shape", () => {
  for (const [w, h] of [[1600, 900], [880, 1904]]) {
    const band = [w, h];
    for (const { project } of [nameFilm({ w, h, band }), closeFilm({ aspect: w / h, band }), theatreFilm({ aspect: w / h, band })]) validateProject(project);
  }
});

test("the name is whole in each medium in turn, and ends as it began", () => {
  const { holds, loop, flow, project } = nameFilm({ w: 1600, h: 900, band: [1600, 900] });
  assert.equal(holds.length, MEDIA.length);
  holds.forEach(([from, to], i) => {
    assert.equal(project.scenes[i].picture.args.medium, MEDIA[i]);
    // Its own flow is over, and the next has not begun.
    if (i) assert.ok(project.scenes[i].in.land[1] <= from);
    assert.ok(project.scenes[i + 1].in.launch[0] >= to);
    assert.ok(Math.abs((holds[i + 1]?.[0] ?? loop) - to - flow) < 1e-9);
  });
  assert.equal(project.scenes.at(-1).picture.args.medium, MEDIA[0]);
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
