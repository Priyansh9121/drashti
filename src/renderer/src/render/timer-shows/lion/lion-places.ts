/*
 * Where the parts of the sleepy lion are (alpha.32), written by pack.py beside his film: on the sheet `parts` (its corner and
 * its size), and in the first picture, 1920 by 1080, whose points everything here is told in (its corner and its size).
 */
export type Place = readonly [
  sheetX: number,
  sheetY: number,
  sheetW: number,
  sheetH: number,
  x: number,
  y: number,
  w: number,
  h: number,
];
/** The sheet itself, in its own pixels. */
export const SHEET = [2048, 1552] as const;

export const PLACES = {
  body: [718, 0, 1219, 553, 300, 359.6, 1324.8, 600.7],
  head: [0, 0, 712, 638, 400, 335, 712, 638],
  earLeft: [1711, 889, 196, 209, 498, 414, 196, 209],
  earRight: [0, 1182, 193, 203, 835, 463, 193, 203],
  eyesOpen: [199, 1182, 318, 196, 585, 601, 318, 196],
  eyesCross: [523, 1182, 318, 196, 585, 601, 318, 196],
  eyesTight: [847, 1182, 318, 196, 585, 601, 318, 196],
  mouthSmall: [394, 1391, 266, 150, 603, 755, 266, 150],
  mouthWide: [1711, 644, 302, 239, 575, 748, 302, 239],
  mouthPuffed: [0, 1391, 388, 154, 522.2, 738.3, 431.6, 171.4],
  mouthSmile: [1765, 1182, 268, 151, 609, 758, 268, 151],
  pawLeft: [1572, 1182, 187, 163, 482, 840, 187, 163],
  pawRight: [1171, 1182, 395, 173, 694, 825, 395, 173],
  armLeft: [1363, 644, 153, 392, 713, 463, 212.9, 545.7],
  armRight: [1190, 644, 167, 393, 976, 464.3, 231.8, 545.8],
  over: [0, 644, 1184, 532, 338, 377.2, 1286.7, 578.1],
  moth: [1913, 889, 72, 196, 700.8, 544.4, 115.6, 315.9],
  wing: [1522, 644, 183, 284, 960, 492.5, 295.5, 458.3],
} as const satisfies Record<string, Place>;
