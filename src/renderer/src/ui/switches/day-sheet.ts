/*
 * The glass of the sun switch lies on one still picture (assets/day, drawn by tools/ui-art/day-glass.mjs, which reads this
 * file): the pills, the knobs, the round keys, and what has a soft edge in the knob's sign. All in hundredths of the pill's
 * height, each place a whole number of pixels in both sizes; the round key's glass larger, as it is shown.
 */

/** The whole sheet, wide and high. */
export const SHEET = [650, 550] as const;

/** Each part's place on it: from the left, from the top, wide, high; the sign's also in the sign's own measure. */
export const CELLS = {
  glass0: [0, 0, 410, 100],
  glass1: [0, 112.5, 410, 100],
  glass2: [0, 225, 410, 100],
  glass3: [0, 337.5, 410, 100],
  face0: [425, 0, 108, 88],
  face1: [425, 100, 108, 88],
  face2: [425, 200, 108, 88],
  face3: [425, 300, 108, 88],
  round0: [550, 0, 100, 100],
  round1: [550, 112.5, 100, 100],
  round2: [550, 225, 100, 100],
  round3: [550, 337.5, 100, 100],
  halo: [425, 400, 90, 90, 60],
  ring: [525, 450, 48, 48, 32],
  disc: [587.5, 450, 48, 48, 32],
  spark: [525, 512.5, 27, 27, 18],
} as const;
