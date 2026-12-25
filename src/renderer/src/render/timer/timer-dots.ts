import type { AudienceTimerLook } from '../../../../shared/messages-and-timers/timer-look';
import { LAUNCH_MS, launchSecond } from '../../../../shared/messages-and-timers/audience-timer';
import { changedAt, type TimerState, zeroAt } from '../../../../shared/messages-and-timers/timers';
import { EASE, seg } from '../transition/easing';
import { lerp } from '../../../../shared/lerp';

/*
 * A time drawn as a board of round lamps (alpha.31, the owner's "Dot matrix"), as pure functions of what it says and
 * the engine's time, so every screen draws the same frame. Each digit is five lamps across and seven down; the colon is
 * two lamps, a minus three. A digit that changes changes only the lamps that differ, in 120 ms, all together: nothing
 * rolls and no light travels. In the last ten seconds of a countdown full screen the seconds stand alone and large, each
 * settling into its place (shared/messages-and-timers/audience-timer.ts launchSecond). Lamps are written as one path of points a kind
 * (render/timer/DotTime.tsx draws each point as a round lamp), never an element a lamp.
 */

export const LAMPS_DOWN = 7;
/** A lit lamp's width, as a share of the distance from one lamp to the next. */
export const LAMP_SIZE = 0.86;

/** Every character a board can show, as its rows, top to bottom ("#" a lit lamp, "." an unlit one, " " no lamp). */
const FACES: Readonly<Record<string, readonly string[]>> = {
  '0': ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  '1': ['..#..', '.##..', '..#..', '..#..', '..#..', '..#..', '.###.'],
  '2': ['.###.', '#...#', '....#', '...#.', '..#..', '.#...', '#####'],
  '3': ['#####', '...#.', '..#..', '...#.', '....#', '#...#', '.###.'],
  '4': ['...#.', '..##.', '.#.#.', '#..#.', '#####', '...#.', '...#.'],
  '5': ['#####', '#....', '####.', '....#', '....#', '#...#', '.###.'],
  '6': ['..##.', '.#...', '#....', '####.', '#...#', '#...#', '.###.'],
  '7': ['#####', '....#', '...#.', '..#..', '.#...', '.#...', '.#...'],
  '8': ['.###.', '#...#', '#...#', '.###.', '#...#', '#...#', '.###.'],
  '9': ['.###.', '#...#', '#...#', '.####', '....#', '...#.', '.##..'],
  // A clock's morning and afternoon.
  A: ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  M: ['#...#', '##.##', '#.#.#', '#.#.#', '#...#', '#...#', '#...#'],
  P: ['####.', '#...#', '#...#', '####.', '#....', '#....', '#....'],
  // Lamps only where they are lit: a mark is never read as a digit.
  ':': [' ', ' ', '#', ' ', '#', ' ', ' '],
  '-': ['   ', '   ', '   ', '###', '   ', '   ', '   '],
  '.': [' ', ' ', ' ', ' ', ' ', ' ', '#'],
  ' ': [' ', ' ', ' ', ' ', ' ', ' ', ' '],
};

/** A character as the board knows it: a clock's narrow space, a true minus, and its small letters. */
function faceOf(char: string): readonly string[] | undefined {
  if (/\s/u.test(char)) return FACES[' '];
  if (char === '\u2212') return FACES['-'];
  return FACES[char.toUpperCase()];
}

/** One lamp's place on its board: across and down from the top left, in lamps ("4,2"). */
export type Lamp = string;

/** A time as a board: how many lamps wide, which are lit, and every lamp there is. */
export interface Board {
  across: number;
  lit: readonly Lamp[];
  lamps: readonly Lamp[];
  /** How wide each character is: two boards of one shape have every lamp in the same place. */
  shape: string;
}

/** The boards made last: a countdown asks for the same two for a second, a clock for a minute. */
const made = new Map<string, Board | null>();
const KEPT = 40;

/** `text` as a board, or null where it has a character no board here can show (it is drawn in letters then). */
export function boardOf(text: string): Board | null {
  const had = made.get(text);
  if (had !== undefined) return had;
  const board = makeBoard(text);
  if (made.size >= KEPT) made.clear();
  made.set(text, board);
  return board;
}

function makeBoard(text: string): Board | null {
  const lit: Lamp[] = [];
  const lamps: Lamp[] = [];
  const widths: number[] = [];
  let across = 0;
  for (const char of text) {
    const face = faceOf(char);
    if (!face) return null;
    if (widths.length > 0) across += 1;
    face.forEach((row, y) => {
      Array.from(row).forEach((lamp, x) => {
        if (lamp === ' ') return;
        const place = `${String(across + x)},${String(y)}`;
        lamps.push(place);
        if (lamp === '#') lit.push(place);
      });
    });
    const width = face[0]?.length ?? 0;
    widths.push(width);
    across += width;
  }
  return widths.length === 0 ? null : { across, lit, lamps, shape: widths.join(' ') };
}

/** A board as it changes: the lamps lit before and after, those coming on, and those going out. */
export interface BoardChange {
  steady: readonly Lamp[];
  on: readonly Lamp[];
  off: readonly Lamp[];
}

/** From `was` to `now`: only the lamps that differ. A board of another shape (9:59 after 10:00) is there at once. */
export function boardChange(now: Board, was: Board | null): BoardChange {
  if (was?.shape !== now.shape) return { steady: now.lit, on: [], off: [] };
  const before = new Set(was.lit);
  const after = new Set(now.lit);
  return {
    steady: now.lit.filter((l) => before.has(l)),
    on: now.lit.filter((l) => !before.has(l)),
    off: was.lit.filter((l) => !after.has(l)),
  };
}

/** Lamps as one path: a point at each one's middle, which a round line end draws as a round lamp. */
export const lampPath = (lamps: readonly Lamp[]): string =>
  lamps
    .map((l) => {
      const [x = '0', y = '0'] = l.split(',');
      return `M${String(Number(x) + 0.5)} ${String(Number(y) + 0.5)}h0`;
    })
    .join('');

/** How long a changed lamp takes to come on or go out. */
export const LAMP_FADE_MS = 120;

/** A changed lamp's light `t` ms after its second turned: one coming on, one going out; the two add up to one. */
export function lampFrame(t: number): { on: number; off: number } {
  const p = seg(t, 0, LAMP_FADE_MS, EASE.smooth);
  return { on: p, off: 1 - p };
}

/** How long a second standing alone takes to settle, and how much bigger it starts. */
export const SETTLE_MS = 250;
export const SETTLE_SCALE = 1.06;

/** A second standing alone `t` ms after it came: itself, and what it came in place of, gone in half the time. */
export function settleFrame(t: number): { opacity: number; scale: number; leaving: number } {
  const p = seg(t, 0, SETTLE_MS, EASE.out);
  return { opacity: p, scale: lerp(SETTLE_SCALE, 1, p), leaving: 1 - seg(t, 0, LAMP_FADE_MS, EASE.smooth) };
}

/** A timer as it was just before `at`: one started since was still waiting. */
function before(timer: TimerState, at: number): TimerState {
  return timer.kind !== 'countdown_to_time' && timer.startedAt !== null && at - 1 < timer.startedAt
    ? { ...timer, startedAt: null }
    : timer;
}

/** What a full-screen countdown in dots is changing from: as it was at `at`, less a moment. */
export interface Came {
  /** When it changed (the engine's clock). */
  at: number;
  timer: TimerState;
  /** The second that stood alone then, or null: the whole timer, with its label and ring. */
  second: number | null;
}

/**
 * The change part-way at `now`, if any: into the last ten seconds, from one of them to the next, or out of them at zero.
 * Null while nothing of the kind is changing, and for every timer whose seconds never stand alone.
 */
export function launchCame(look: AudienceTimerLook, timer: TimerState, now: number): Came | null {
  const second = launchSecond(look, timer, now);
  const zero = zeroAt(timer, now);
  if (zero === null) return null;
  // Out of them at zero; else the second's own turn.
  const at = second === null ? zero : changedAt(timer, now);
  if (at === null || now < at || now - at >= SETTLE_MS || at < zero - LAUNCH_MS) return null;
  const was = before(timer, at);
  const then = launchSecond(look, was, at - 1);
  return then === second ? null : { at, timer: was, second: then };
}
