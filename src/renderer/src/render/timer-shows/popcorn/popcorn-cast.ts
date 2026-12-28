/*
 * Where everybody stands in the sheet `cast.webp` (alpha.32), written by sheets.py beside our Blender scene: the corner and
 * the size of each one's place in points of the sheet, and the middle of its foot in it. A lid has its corner in the room's
 * picture there instead, for it is drawn where it lies.
 */

export const SHEET = [1792, 1192] as const;
/** The lids are drawn in the sheet at this size. */
export const LID_SIZE = 0.72;

/** x, y, width, height; the foot's x and y. */
export const CAST = {
  asleep: [0, 0, 350, 310, 71, 305],
  canopy: [1287, 312, 303, 191, 159, 186],
  'fluffy-bow': [455, 563, 180, 171, 85, 166],
  'fluffy-glad': [1066, 746, 179, 148, 103, 143],
  'fluffy-laugh': [1247, 746, 179, 148, 103, 143],
  'fluffy-left': [890, 746, 174, 149, 110, 144],
  'fluffy-oh': [1428, 746, 179, 148, 103, 143],
  'fluffy-right': [0, 913, 159, 146, 79, 141],
  'fluffy-swim': [763, 563, 154, 167, 51, 162],
  glad: [1046, 563, 129, 165, 59, 160],
  'late-glad': [704, 0, 329, 288, 142, 283],
  'late-oh': [1035, 0, 329, 288, 142, 283],
  laugh: [1177, 563, 129, 165, 59, 160],
  left: [919, 563, 125, 166, 57, 161],
  'lid-00': [131, 746, 456, 162, 1175, 196],
  'lid-08': [0, 563, 453, 181, 1181, 151],
  'lid-16': [842, 312, 443, 204, 1197, 113],
  'lid-23': [410, 312, 430, 223, 1218, 84],
  'lid-32': [0, 312, 408, 249, 1255, 45],
  oh: [1308, 563, 129, 165, 59, 160],
  piece0: [148, 1061, 163, 122, 71, 117],
  piece1: [317, 913, 147, 142, 61, 137],
  piece2: [589, 746, 152, 156, 67, 151],
  piece3: [466, 913, 131, 141, 63, 136],
  piece4: [0, 1061, 146, 128, 67, 123],
  piece5: [1607, 913, 149, 130, 65, 125],
  piece6: [161, 913, 154, 144, 78, 139],
  piece7: [1609, 746, 155, 147, 77, 142],
  right: [637, 563, 124, 168, 57, 163],
  'second-glad': [1118, 913, 161, 133, 65, 128],
  'second-laugh': [1281, 913, 161, 133, 65, 128],
  'second-oh': [1444, 913, 161, 133, 65, 128],
  shades: [1439, 563, 129, 165, 59, 160],
  smile: [1570, 563, 129, 165, 59, 160],
  splat: [1366, 0, 379, 287, 222, 282],
  squeeze: [0, 746, 129, 165, 59, 160],
  sun: [743, 746, 145, 150, 93, 145],
  'third-glad': [599, 913, 171, 137, 82, 132],
  'third-laugh': [772, 913, 171, 137, 82, 132],
  'third-oh': [945, 913, 171, 137, 82, 132],
  woken: [352, 0, 350, 310, 71, 305],
} as const;
export type Pose = keyof typeof CAST;

/** Where those who stand on the numbers have their corner in `tops.webp`; all of them at its top. */
export const TOPS = {
  sun: 2,
  shades: 149,
  'fluffy-laugh': 280,
  'fluffy-oh': 461,
  'fluffy-right': 642,
  'fluffy-glad': 803,
  'fluffy-bow': 984,
} as const;
export type OnTop = keyof typeof TOPS;

/** The heap's upper edge, from the left to the right of the room's picture. */
export const HILL = [
  864, 863, 859, 851, 867, 844, 857, 845, 847, 873, 876, 840, 837, 813, 780, 757, 781, 780, 775, 823, 800,
  832, 828, 831, 836, 841, 868, 833, 859,
] as const;
