import type { Box, ShowFrame } from '../frame';
import { labelled, LABEL_FOOT, unit } from '../kit';

/*
 * The place of the penguins (alpha.32): the points of our Blender render of it, 1920 by 1080 from its top left corner, what
 * of them a screen shows, and the line of the slide.
 */
export const [WIDE, HIGH] = [1920, 1080];
/** What `wide.webp` shows: more sea at the right, for a wide screen. */
export const FAR = { left: -64, wide: 3456 } as const;
/** So many points is one unit, one unit away from us; and where our eye's own height is. */
export const NEAR = 1493;
export const HORIZON = 500;

export interface Place {
  /** The part that is seen, in points: its corner and how many points across and down. */
  left: number;
  top: number;
  across: number;
  down: number;
  /** Pixels of the screen in a point. */
  k: number;
  /** Where the time stands, and a number of the last ten alone, in pixels. */
  time: Box;
  great: Box;
  /** On a tall screen the numbers stand high over it all, in a sky that goes on. */
  high: boolean;
}

export function placeOf(f: ShowFrame): Place {
  const { w, h } = f;
  const shape = w / h;
  // A narrow screen has all of its width and more sky; a wide one more sea, and only the widest a little less sky.
  const down = shape <= WIDE / HIGH ? WIDE / shape : Math.min(HIGH, FAR.wide / shape);
  const across = down * shape;
  const k = w / across;
  const left = FAR.left * unit((across - WIDE) / 500);
  const top = HIGH - down;
  const lid = labelled(f) ? LABEL_FOOT * h : 0;
  const tall = f.numbers.h * 0.8;
  const box = (x: number, to: number, y: number, foot: number): Box => ({
    x: (x - left) * k,
    y: (y - top) * k,
    w: (to - x) * k,
    h: (foot - y) * k,
  });
  /** The first point under a label, or under the screen's edge. */
  const lidAt = top + Math.max(lid, h * 0.07) / k;
  const room = 70 - lidAt;
  if (room > 380) {
    // In the open sky over them all.
    const middle = lidAt + room * 0.52;
    const half = Math.min(room, (tall * 1.12) / k) / 2;
    const alone = Math.min(room, (tall * 1.5) / k) / 2;
    return {
      ...{ left, top, across, down, k, high: true },
      time: box(110, WIDE - 110, middle - half, middle + half),
      great: box(110, WIDE - 110, middle - alone, middle + alone),
    };
  }
  if (across > 3000) {
    // On the widest, over the open sea beside them.
    const foot = lid > 0 ? 700 : 600;
    const middle = Math.max(lidAt + 14, 70) / 2 + foot / 2;
    const half = Math.min(foot - middle, (tall * 1.3) / k / 2);
    return {
      ...{ left, top, across, down, k, high: true },
      time: box(1990, left + across - 60, middle - half, middle + half),
      great: box(1990, left + across - 60, middle - half, middle + half),
    };
  }
  // In the sky at the right of the queue; under a label a little lower, over the sea.
  const right = Math.min(left + across - 40, 2000);
  const named = lid > 0;
  const from = named ? lidAt + 14 : Math.max(lidAt, 66);
  const foot = named ? 600 : 474;
  const half = Math.min(foot - from, tall / k) / 2;
  const middle = foot - half - (named ? 0 : 14);
  return {
    ...{ left, top, across, down, k, high: false },
    time: box(806, right, middle - half, middle + half),
    great: box(932, 1592, Math.max(from, foot - 404), named ? 578 : foot),
  };
}

/** The slide's line in the render, from its top to its lip, and how far each place of it is from us. */
const LINE = [
  [500, 462, 7.75],
  [543, 462.7, 7.74],
  [586, 464.4, 7.73],
  [630, 470.7, 7.7],
  [671, 479.4, 7.68],
  [712, 492.5, 7.63],
  [747, 509.2, 7.54],
  [774, 531, 7.43],
  [782, 559.6, 7.26],
  [762, 588.4, 7.09],
  [723, 608.6, 6.98],
  [673, 620.9, 6.9],
  [624, 631.2, 6.84],
  [572, 639.4, 6.78],
  [520, 647.5, 6.73],
  [466, 660.2, 6.65],
  [414, 675, 6.57],
  [363, 700, 6.45],
  [328, 736, 6.3],
  [328, 778.4, 6.14],
  [361, 808.5, 6.06],
  [405, 831.7, 5.99],
  [459, 847.2, 5.96],
  [513, 857.5, 5.94],
  [570, 866.4, 5.92],
  [626, 872, 5.91],
  [686, 876, 5.9],
  [742, 879, 5.9],
  [802, 882, 5.9],
  [859, 884.3, 5.9],
  [919, 885.7, 5.9],
  [976, 886, 5.9],
  [1036, 885.6, 5.9],
  [1093, 884.3, 5.9],
  [1152, 880.9, 5.9],
  [1209, 874, 5.9],
  [1267, 862.8, 5.91],
  [1321, 845.7, 5.92],
  [1373, 819.2, 5.94],
  [1419, 787.2, 5.96],
  [1462, 748, 5.98],
] as const;
/** A place on the slide, and the way it goes there. */
export interface Spot {
  x: number;
  y: number;
  far: number;
  dx: number;
  dy: number;
}
const spot: Spot = { x: 0, y: 0, far: 6, dx: 1, dy: 0 };
/** The place `s` of the slide: 0 its top, 1 its lip. The same object each time. */
export function slideAt(s: number): Spot {
  const at = unit(s) * (LINE.length - 1);
  const i = Math.min(LINE.length - 2, Math.floor(at));
  const p = at - i;
  const a = LINE[Math.max(0, i - 1)] ?? LINE[0];
  const b = LINE[i] ?? a;
  const c = LINE[i + 1] ?? b;
  const d = LINE[Math.min(LINE.length - 1, i + 2)] ?? c;
  // A smooth line through all of them, and its way.
  const on = (k: 0 | 1 | 2): number =>
    b[k] +
    (p / 2) *
      (c[k] - a[k] + p * (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k] + p * (3 * (b[k] - c[k]) + d[k] - a[k])));
  const way = (k: 0 | 1): number =>
    (c[k] -
      a[k] +
      p * (2 * (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) + 3 * p * (3 * (b[k] - c[k]) + d[k] - a[k]))) /
    2;
  spot.x = on(0);
  spot.y = on(1);
  spot.far = on(2);
  const [dx, dy] = [way(0), way(1)];
  const long = Math.hypot(dx, dy) || 1;
  spot.dx = dx / long;
  spot.dy = dy / long;
  return spot;
}
