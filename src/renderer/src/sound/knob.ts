/*
 * A level turned as a round knob (alpha.31, LevelKnob.tsx): what a hand on it means. Pure sums, so that they can be told
 * from the picture. Up is louder and down is quieter wherever the knob is held; taken at its top or its foot and moved
 * sideways, it goes round with the hand; held at its middle, right is louder.
 */

/** From silence to full: three quarters of a round, the open quarter at its foot. */
const SWEEP_DEG = 270;
/** How far a straight drag goes from silence to full. */
const TRAVEL_PX = 120;
/** A hand that has not moved this far has only pressed. */
const STILL_PX = 3;
/** Nearer its middle than this, there is no round to follow. */
const MIDDLE_PX = 6;
/** One notch of a mouse's wheel is five in a hundred; a trackpad's small steps add up. */
const WHEEL_PER_PX = 0.05;
/** A wheel at rest this long has ended its turn. */
const WHEEL_REST_MS = 200;

export const LAMPS = 21;

interface Point {
  x: number;
  y: number;
}

/** A hand on the knob: where it is from the knob's middle, what it has turned it to, and how it turns it. */
export interface Hand {
  at: Point;
  level: number;
  turns: 'up' | 'round' | 'aside' | null;
  /** How far it has been turned on past silence (below nought) or full, as levels go. */
  past: number;
}

const within = (level: number) => Math.min(100, Math.max(0, level));

/** How far round the knob's mark stands at a level, from the top (degrees). */
export const markAt = (level: number): number => (within(level) / 100 - 0.5) * SWEEP_DEG;

/** How many lamps burn at a level: none at silence, one as soon as there is any, all at full. */
export const lampsAt = (level: number): number =>
  level <= 0 ? 0 : Math.max(1, Math.round((within(level) / 100) * LAMPS));

/** Which way this hand turns it, once it has moved: by its first steps, and so until it lets go. */
function turnsBy(from: Point, x: number, y: number): Hand['turns'] {
  if (Math.hypot(x, y) < STILL_PX) return null;
  if (Math.abs(y) >= Math.abs(x)) return 'up';
  return Math.abs(from.y) > MIDDLE_PX ? 'round' : 'aside';
}

/** How far round the middle a hand went from one place to another, the short way (degrees, clockwise more). */
function roundBy(from: Point, to: Point): number {
  const by = ((Math.atan2(to.y, to.x) - Math.atan2(from.y, from.x)) * 180) / Math.PI;
  return by > 180 ? by - 360 : by < -180 ? by + 360 : by;
}

/** What is turned past its end gives a little (motion/rubber31.ts): this at most. */
const GIVE_DEG = 6;
/** How far past its end the mark is drawn, for a hand that has gone `past` it. */
export const giveAt = (past: number): number => (past / (Math.abs(past) + 20)) * GIVE_DEG;

/** The hand after it moved to `to`: at either end it turns back at once. */
export function handAt(hand: Hand, to: Point): Hand {
  const [x, y] = [to.x - hand.at.x, to.y - hand.at.y];
  const turns = hand.turns ?? turnsBy(hand.at, x, y);
  if (turns === null) return hand;
  const by =
    turns === 'round'
      ? (roundBy(hand.at, to) / SWEEP_DEG) * 100
      : ((turns === 'up' ? -y : x) / TRAVEL_PX) * 100;
  const level = within(hand.level + by);
  const over = hand.level + by - level;
  return { at: to, turns, level, past: over === 0 && by !== 0 ? 0 : hand.past + over };
}

/** A wheel's turn over the knob: when it was last heard, and whether it is the knob's. */
export interface Wheel {
  heardAt: number;
  ours: boolean;
}

/**
 * The wheel heard at `now`. A scroll that was under way as the pointer came over the knob stays that scroll's: the
 * sound never changes because a list ran on. `came` is when the pointer did.
 */
export function wheelAt(wheel: Wheel | null, came: number, now: number): Wheel {
  const since = now - (wheel?.heardAt ?? came);
  return { heardAt: now, ours: since > WHEEL_REST_MS || (wheel?.ours ?? false) };
}

/** The level after the wheel turned by `px` (down is quieter). */
export const wheeled = (level: number, px: number): number => within(level - px * WHEEL_PER_PX);

/** The keys a number is typed with. */
export const typesNumber = (key: string): boolean => /^(?:\d|Backspace)$/u.test(key);

/** What is typed after one of them: up to three digits, Backspace takes the last. */
export const typedAfter = (typed: string, key: string): string =>
  key === 'Backspace' ? typed.slice(0, -1) : `${typed}${key}`.slice(0, 3);

/** The level that was typed. */
export const typedLevel = (typed: string): number => within(Number(typed));
