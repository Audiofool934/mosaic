// "Heron's waltz", an original minute of music for the inlet theatre, as plain notes: the
// puppets read it to move, and play.mjs reads it to sound. Three beats to a bar, a bar to two
// seconds.
export const BEAT = 2 / 3, BAR = 2, LENGTH = 60;

const NAMES = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
export const pitch = (n) => 12 * (+n.at(-1) + 1) + NAMES[n[0]] + (n[1] === "#" ? 1 : n[1] === "b" ? -1 : 0);

// The tune, bar by bar: a note and how many beats it lasts.
const TUNE = [
  "D5 1 A5 1 F5 1", "F5 1 D5 1 Bb4 1", "G4 1 Bb4 1 D5 1", "E5 1.5 D5 .5 C#5 1",
  "A4 2 D5 1", "F5 2 E5 1", "D5 1.5 C5 .5 D5 1", "A4 3", "Bb4 2 D5 1", "A4 1 F4 1 A4 1", "G4 1 Bb4 1 E5 1", "C#5 2 E5 1",
  "F5 1 A5 .5 G5 .5 F5 1", "E5 1 G5 .5 F5 .5 E5 1", "D5 1 F5 .5 E5 .5 D5 1", "Bb4 1 D5 1 F5 1",
  "A5 1 C6 .5 Bb5 .5 A5 1", "G5 1 Bb5 .5 A5 .5 G5 1", "F5 1 D5 1 Bb4 1", "A4 1 C#5 1 E5 1",
  "D6 2 C6 1", "E6 2 C6 1", "C6 1.5 B5 .5 A5 1", "D6 3", "F6 2 E6 .5 D6 .5", "E6 1 D6 1 C6 1",
  "A5 2 F5 1", "G5 1 D5 1 Bb4 1", "A4 2 C#5 1", "D5 3"
];
export const tune = [];
TUNE.forEach((bar, b) => {
  const w = bar.split(" ");
  let at = b * BAR;
  for (let i = 0; i < w.length; i += 2) {
    tune.push({ at, beats: +w[i + 1], midi: pitch(w[i]), bar: b });
    at += w[i + 1] * BEAT;
  }
});

// The harmony: a bass note and the notes over it.
export const chords = [
  "D3 F4 A4 E4", "Bb2 F4 A4 D4", "G2 F4 Bb4 D4", "A2 E4 G4 D4",
  "D3 F4 A4 D4", "C3 F4 A4 D4", "Bb2 F4 A4 D4", "A2 F4 A4 C4", "G2 D4 G4 Bb3", "F2 D4 F4 A3", "E2 D4 G4 Bb3", "A2 E4 G4 C#4",
  "F2 F4 A4 C4", "E2 E4 G4 C4", "D3 D4 F4 A3", "Bb2 D4 F4 Bb3", "F2 F4 A4 C4", "C3 E4 G4 C4", "Bb2 D4 F4 Bb3", "A2 E4 G4 C#4",
  "Bb2 F4 Bb4 D4", "C3 G4 C5 E4", "A2 E4 A4 C4", "D3 F4 A4 D4", "Bb2 F4 Bb4 D4", "C3 G4 C5 E4",
  "D3 F4 A4 D4", "G2 D4 G4 Bb3", "A2 E4 G4 C#4", "D2 E4 A4 F4"
].map((c) => c.split(" ").map(pitch));

// What the puppets do, by the bar: when the heron steps, and when each fish leaps.
export const steps = [6, 8, 10, 13, 15, 17, 19].map((b) => b * BAR);
export const leaps = { near: [12, 14, 16, 18].map((b) => b * BAR), far: [13, 15, 17].map((b) => b * BAR) };
