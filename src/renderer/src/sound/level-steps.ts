/*
 * The steps a level goes by in the Sound desk (alpha.31, SoundLevels.tsx): a press of − or +, an arrow key, and the
 * wheel or two fingers over its row. Pure sums, so that they can be told from the picture.
 */

/** One press of − or +. */
export const KEY_STEP = 5;
/** One arrow key, and one step of the wheel. */
export const FINE_STEP = 2;

/** Half the rail's thumb, and the line round the rail (sound-desk.css): the thumb's middle stands so far in at an end. */
const THUMB_PX = 10;
const END_PX = THUMB_PX + 1;
const way = (width: number) => Math.max(1, width - 2 * END_PX);

/** The level `x` px along a rail this wide; beyond either end, less than nought or more than a hundred. */
export const levelAt = (x: number, width: number): number => ((x - END_PX) / way(width)) * 100;

/**
 * What a hand laid on the rail keeps, in the level's hundredths: how far from its middle it took the thumb, so that the
 * level never jumps to the hand; nought beside the thumb, where the level goes to the hand.
 */
export function gripAt(x: number, width: number, level: number): number {
  const off = levelAt(x, width) - level;
  return (Math.abs(off) / 100) * way(width) <= THUMB_PX + 1 ? off : 0;
}

/** How far two fingers go for one step; a mouse's wheel is a step at each notch, however long that is said to be. */
const STEP_PX = 24;
/** The least a notch is: less is two fingers just laid down. */
const NOTCH_PX = 3;
/** A wheel at rest this long has ended its turn. */
const REST_MS = 200;

/** A turn of the wheel over a level: when it was last heard, whether it is the level's, and what no step has used yet. */
export interface Wheel {
  heardAt: number;
  ours: boolean;
  left: number;
}

/**
 * The wheel turned by `px` at `now` (down is more), and the steps the level goes: never more than one at a time. A turn
 * that was under way as the pointer came over the level stays the list's it began in: the sound never changes because a
 * list ran on. `came` is when the pointer did.
 */
export function wheeled(
  wheel: Wheel | null,
  came: number,
  now: number,
  px: number,
): { wheel: Wheel; steps: -1 | 0 | 1 } {
  const fresh = now - (wheel?.heardAt ?? came) > REST_MS;
  if (!fresh && !wheel?.ours) return { wheel: { heardAt: now, ours: false, left: 0 }, steps: 0 };
  const left = (fresh || !wheel || wheel.left * px < 0 ? 0 : wheel.left) + px;
  const goes = Math.abs(left) >= (fresh ? NOTCH_PX : STEP_PX);
  return {
    wheel: { heardAt: now, ours: true, left: goes ? 0 : left },
    steps: !goes ? 0 : left < 0 ? 1 : -1,
  };
}
