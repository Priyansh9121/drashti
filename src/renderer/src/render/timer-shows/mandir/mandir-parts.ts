/*
 * What stands where in the mandir's picture (alpha.32), in its points of 1920 by 1080, y down: as `layers.py` wrote it down
 * from the model (its places.json).
 */

/** A kalash with the pole beside it, if it has one: its middle and size; where the pole stands, its top and its foot. */
export interface Finial {
  /** The last second it turns to gold in, its flag going up. */
  second: number;
  kalash: readonly [x: number, y: number, size: number];
  pole: readonly [x: number, top: number, foot: number] | null;
}
/** In the order of the map's numbers, the three of the porch as one: from the outermost in, the great one at zero. */
export const FINIALS: readonly Finial[] = [
  { second: 10, kalash: [779, 483, 8], pole: null },
  { second: 10, kalash: [690, 541, 8], pole: null },
  { second: 10, kalash: [863, 541, 8], pole: null },
  { second: 1, kalash: [786, 413, 10], pole: [773, 324, 440] },
  { second: 2, kalash: [993, 464, 11], pole: [1014, 390, 488] },
  { second: 3, kalash: [578, 464, 11], pole: [556, 390, 488] },
  { second: 4, kalash: [1067, 494, 11], pole: [1052, 412, 510] },
  { second: 5, kalash: [532, 494, 11], pole: [517, 412, 510] },
  { second: 6, kalash: [1109, 545, 11], pole: [1117, 456, 568] },
  { second: 7, kalash: [470, 545, 11], pole: [476, 456, 568] },
  { second: 8, kalash: [1205, 524, 11], pole: [1222, 460, 548] },
  { second: 9, kalash: [381, 524, 11], pole: [362, 460, 548] },
  { second: 0, kalash: [798, 163, 17], pole: [787, 74, 186] },
];

/** The flames of its diyas: where each stands, how high it is. */
export const DIYAS: readonly (readonly [x: number, y: number, high: number])[] = [
  [504, 799, 10],
  [471, 799, 8],
  [438, 799, 10],
  [406, 799, 10],
  [373, 799, 9],
  [413, 843, 8],
  [382, 843, 9],
  [352, 843, 8],
  [321, 843, 8],
  [291, 843, 8],
  [260, 843, 8],
  [340, 847, 7],
  [308, 847, 7],
  [277, 847, 6],
  [245, 847, 7],
  [214, 847, 7],
  [182, 847, 6],
  [151, 847, 6],
  [580, 826, 9],
  [573, 840, 10],
  [565, 855, 10],
  [558, 870, 10],
  [549, 886, 10],
  [541, 903, 10],
  [532, 920, 10],
  [397, 979, 13],
  [357, 990, 12],
  [310, 1002, 15],
  [254, 1017, 17],
  [186, 1035, 19],
  [101, 1058, 18],
  [1015, 799, 10],
  [1048, 799, 8],
  [1080, 799, 8],
  [1113, 799, 8],
  [1146, 799, 9],
  [1140, 843, 8],
  [1171, 843, 8],
  [1201, 843, 9],
  [1232, 843, 9],
  [1262, 843, 7],
  [1293, 843, 8],
  [1250, 847, 6],
  [1282, 847, 6],
  [1313, 847, 6],
  [1345, 847, 7],
  [1376, 847, 7],
  [1408, 847, 7],
  [1439, 847, 6],
  [946, 826, 9],
  [947, 840, 9],
  [949, 855, 10],
  [950, 870, 10],
  [952, 886, 10],
  [954, 903, 12],
  [956, 920, 11],
  [1052, 979, 11],
  [1066, 990, 14],
  [1082, 1002, 14],
  [1102, 1017, 16],
  [1126, 1035, 16],
  [1157, 1058, 21],
];
