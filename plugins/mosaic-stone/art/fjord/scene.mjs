// The fjord scene: a fjord wall under the aurora, in the Nord palette.
// Read by ../build.mjs; each picture module beside this file is tessellated by the engine.

export const pictures = [
  { file: "aurora.js", key: "a", anchor: "top-right" },
  { file: "left.js", key: "l", anchor: "bottom-left" },
  { file: "right.js", key: "r", anchor: "bottom-right" },
];

// Polar night: deeper toward the top, with a faint glow under the aurora.
export const defs =
  '<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">' +
  '<stop offset="0" stop-color="#1f232b"/><stop offset=".6" stop-color="#292e38"/><stop offset="1" stop-color="#2E3440"/></linearGradient>' +
  '<radialGradient id="glow" cx="1" cy="0" r=".75">' +
  '<stop offset="0" stop-color="#8FBCBB" stop-opacity=".08"/><stop offset="1" stop-color="#8FBCBB" stop-opacity="0"/></radialGradient>';
export const ground = '<rect width="100%" height="100%" fill="url(#sky)"/><rect width="100%" height="100%" fill="url(#glow)"/>';

// Grout by material where a picture names none for the region; stone relief.
export const mortar = { default: "#1d2129" };
export const relief = { shadow: "#0d1015", shadowOpacity: 0.7, highlight: 0.1 };

// One shimmer travels east along the aurora, then the sky rests.
export const light = { color: "#e6fff2", peak: 0.55, slope: 0, seconds: 46, delay: 2, moving: 0.45 };

// A narrow window keeps the mountain and drops the near shore, which would crowd it. A short
// window lifts the aurora clear of the summit, and a very short one leaves it out.
export const style =
  "@media (max-width:1000px){.p-l{display:none}}" +
  "@media (max-height:880px){.p-a{transform:translateY(-140px)}}" +
  "@media (max-height:700px){.p-a{display:none}}";
