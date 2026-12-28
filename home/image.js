// An image as a picture, for the studio on the page: its pixels are analysed in the worker that
// cuts them, so the page stays responsive. `image` is { width, height, data } in RGBA, `options`
// are imageToPicture's, and `medium` is what the picture is made of.
import { analyzeImage } from "../engine/image.js";

export function imagePicture({ image, options, medium = "stone" }) {
  const picture = analyzeImage(image, options);
  // The page's frame hangs on a pale wall, so a picture is lit more than on the studio's dark one.
  const light = medium === "light" ? { ...picture.cfg.light, exposure: 0.1, grout: "#010203" } : { ...picture.cfg.light, exposure: 0.5 };
  return { ...picture, cfg: { ...picture.cfg, medium, light } };
}
