import type { ShowFrame } from '../frame';
import {
  between,
  chance,
  LABEL_FOOT,
  labelled,
  lastSecond,
  mix,
  resting,
  settle,
  smooth,
  unit,
} from '../kit';
import type { CAST } from './race-places';
import { type Ground, groundOf, raceNumber, raceTime } from './race-toys';

/*
 * The old race, moment by moment (alpha.31's story, joke for joke): the tortoise never stops, and where he is is the time
 * left. The hare has all the time in the world: he runs rings round him, does push-ups, reads, eats his carrot, and in the
 * last minute lies down to sleep. In the last ten seconds he wakes, and everything goes wrong, one joke a second; at zero
 * the tortoise wins by the length of his neck, and the hare laughs and lifts him up. Told in the picture's points.
 */

export type Pose = Exclude<keyof typeof CAST, `shade${string}`>;
/** The hare at one moment. */
export interface Hare {
  pose: Pose;
  /** The one before it, and how much of that is still seen. */
  was?: Pose;
  still?: number;
  x: number;
  /** The height of the ground he is on, and how high he is above it. */
  y: number;
  high?: number;
  left?: boolean;
  wide?: number;
  tall?: number;
  turn?: number;
  /** Asleep: how far his breath is in, 0 to 1. On his ears: how far they are down, −1 to 1. */
  breath?: number;
  /** Before the tortoise, not behind him. */
  front?: boolean;
}
/** A ball of dust: where, how large, how old (0 to 1), and its number. */
export type Dust = (x: number, y: number, r: number, age: number, n: number) => void;

/** One moment of the race. */
export interface Scene {
  f: ShowFrame;
  g: Ground;
  /** The whole time and how long the race has been on, ms. */
  whole: number;
  on: number;
  /** The left and right edge of what is seen, and its middle. */
  from: number;
  to: number;
  middle: number;
  /** Where the tortoise starts and where he is now. */
  start: number;
  slow: number;
  /** Where the two stand at the end: clear of the time, where a label has pushed it down. */
  place: number;
  dust: Dust;
}

/** The ground the hare runs on, that of the tortoise, and where the hare stands at the start. */
export const LANE = 988;
export const ROAD = 1016;
const BESIDE = 962;
/** His bed, as he was rendered on it. */
export const BED = { x: 943.3, y: 909.6 } as const;
/** The tortoise's nose from the point he stands on, the ribbon where it meets it, and how much longer his neck gets. */
export const NOSE = 262;
export const RIBBON = 1752;
export const REACH = 200;
/** Where he stands at zero: his nose is at the ribbon, his neck as long as it gets. */
const LAST = RIBBON - NOSE - REACH;
/** Thrown up and on his ears he is a little farther back. */
const AIR = 945;
const TALLER = 110;
/** Where the hare shows the hall how near the finish is, and where the two stand at the end. */
const BY_GATE = 1440;
const PLACE = 1225;

const OPENING = 2600;
const ACT = 8000;
/** A pose of the run stands this long, ms; the one before is gone in this long where he only changes his pose. */
const STRIDE = 44;
const FADE = 110;
/** Where he only moves an arm or his head; anything more is quick, or two hares are seen. */
const SITS = new Set<Pose>([
  'smile',
  'wave',
  'eat',
  'read',
  'oops',
  'yawn',
  'laugh',
  'lift',
  'press0',
  'press1',
]);
const QUICK = 45;
const fadeOf = (pose: Pose, was: Pose): number => (SITS.has(pose) && SITS.has(was) ? FADE : QUICK);
const RUN = ['run0', 'run1', 'run2', 'run3', 'run4', 'run5'] as const satisfies readonly Pose[];
const run = (ms: number): Pose => RUN[Math.floor(Math.max(0, ms) / STRIDE) % RUN.length] ?? 'run0';
/** A hop there and back, 0 to 1 to 0. */
export const hop = (p: number): number => (p <= 0 || p >= 1 ? 0 : 4 * p * (1 - p));

type Steps = readonly (readonly [from: number, pose: Pose])[];
/** The pose of steps told by when they begin, and the one before it as it goes. */
function posed(steps: Steps, ms: number): Pick<Hare, 'pose' | 'was' | 'still'> {
  let i = 0;
  while (i + 1 < steps.length && (steps[i + 1]?.[0] ?? Infinity) <= ms) i++;
  const [from, pose] = steps[i] ?? [0, 'smile' as const];
  const was = steps[i - 1]?.[1];
  return was === undefined ? { pose } : { pose, was, still: 1 - unit((ms - from) / fadeOf(pose, was)) };
}

/** Where the tortoise is: a share of the way for the minutes, for the last one, and the rest in the last ten seconds. */
function placeOf(left: number | null, whole: number, on: number, start: number, g: Ground): number {
  const to = mix(start, LAST, 0.7);
  // With no end he walks across, and round, and across again.
  if (left === null) return g.x + g.w * (((on / 420_000 + 0.3) % 1.5) - 0.25);
  if (left <= 10_000) {
    const p = between(left, 10_000, 0);
    return mix(to, LAST, (p + smooth(p)) / 2);
  }
  if (whole <= 60_000) return mix(start, to, between(left, whole, 10_000));
  const minute = mix(start, to, 0.44);
  return left > 60_000
    ? mix(start, minute, between(left, whole, 60_000))
    : mix(minute, to, between(left, 60_000, 10_000));
}
/** Where he lifts his friend: the tortoise is then as high as the time, if that stands low. */
function placeFor(f: ShowFrame, g: Ground): number {
  const time = raceTime(f);
  if (f.message || g.y + (time.y + time.h) / g.one < 400) return PLACE;
  return Math.min(1490, Math.max(PLACE, g.x + g.w / 2 + (1.08 * time.h) / g.one + 205));
}
export function sceneOf(f: ShowFrame, dust: Dust): Scene {
  const g = groundOf(f);
  const whole = f.left === null ? Infinity : Math.max(1, f.share > 0 ? f.left / f.share : 1);
  const on = f.left === null ? f.t : whole - Math.max(0, f.left);
  const start = g.x + 235;
  return {
    ...{ f, g, whole, on, start, dust },
    ...{ from: g.x, to: g.x + g.w, middle: g.x + g.w / 2 },
    ...{ slow: placeOf(f.left, whole, on, start, g), place: placeFor(f, g) },
  };
}

/** Dust where he starts, brakes or lands: `n` balls thrown along the ground, `way` −1 to the left, 1 to the right. */
function cloud(s: Scene, x: number, y: number, ms: number, n = 7, way = 0): void {
  if (ms <= 0 || ms >= 900) return;
  for (let i = 0; i < n; i++) {
    const late = ms - i * 22;
    const out = way === 0 ? (i / (n - 1) - 0.5) * 2.2 : way * (0.3 + 1.7 * chance(i, 5));
    s.dust(
      x + out * settle(late / 700) * 170,
      y - 20,
      mix(46, 84, chance(i, 6)),
      late / (560 + 280 * chance(i, 7)),
      i,
    );
  }
}
/** The dust behind one who runs: it stays where it rose. `path` is where he was at a time. */
function trail(s: Scene, y: number, ms: number, end: number, path: (ms: number) => number): void {
  const each = 42;
  for (let i = Math.max(0, Math.floor((ms - 460) / each)); i * each < Math.min(ms, end); i++)
    s.dust(path(i * each), y - 14 - 30 * chance(i, 8), mix(34, 66, chance(i, 9)), (ms - i * each) / 460, i);
}
/** The hare on the move from `from` to `to`, there after `long` ms; behind him his dust. */
function dash(
  s: Scene,
  ms: number,
  long: number,
  from: number,
  to: number,
  ease: (p: number) => number = (p) => p,
  y = LANE,
): Hare {
  const path = (at: number) => mix(from, to, ease(unit(at / long)));
  trail(s, y, ms, long, path);
  return { pose: run(ms), x: path(ms), y, left: to < from };
}
const starts = (p: number): number => (p * p + p) / 2;
const brakes = (p: number): number => p * (1.6 - 0.6 * p);
/** His legs are off, he is not yet. */
function revs(s: Scene, ms: number, x: number, left = false, y = LANE): Hare {
  const way = left ? 1 : -1;
  for (let i = Math.max(0, Math.floor((ms - 420) / 60)); i * 60 < ms; i++)
    s.dust(
      x + way * (120 + 150 * chance(i, 31)),
      y - 16 - 26 * chance(i, 32),
      mix(36, 62, chance(i, 33)),
      (ms - i * 60) / 420,
      i,
    );
  return { pose: run(ms * 1.25), x: x + 5 * Math.sin(ms / 9), y, left, turn: way * 0.05 };
}

/** Asleep on his back since `ms`: his belly rises and falls. */
const BREATH = 2400;
const breathOf = (ms: number): number => 0.5 - 0.5 * Math.cos((ms / BREATH) * 2 * Math.PI);
const asleep = (ms: number, was: Pose = 'slip'): Hare => ({
  ...{ pose: 'sleep', was, still: 1 - unit(ms / QUICK), x: BED.x, y: BED.y },
  breath: breathOf(ms),
});

/** What the hare does in the minutes, `ms` into it, where he is: `low` in the middle, under the numbers, or beside them. */
interface Act {
  low?: true;
  bed?: true;
  play: (s: Scene, x: number, ms: number) => Omit<Hare, 'x' | 'y'> & { x?: number; y?: number };
}
const LENGTH = 5400;
const LAUGHS: Steps = [
  [0, 'smile'],
  [900, 'wave'],
  [2300, 'laugh'],
  [4700, 'smile'],
];
const TALKS: Steps = [
  [0, 'wave'],
  [1700, 'smile'],
  [2900, 'wave'],
  [3900, 'yawn'],
  [5000, 'smile'],
];
const READS: Steps = [
  [0, 'smile'],
  [300, 'read'],
  [2700, 'smile'],
  [3700, 'read'],
];
const EATS: Steps = [
  [0, 'smile'],
  [250, 'eat'],
  [4600, 'smile'],
];
const ACTS: readonly Act[] = [
  {
    // That one behind, on foot: he can only laugh.
    play: (_, __, ms) => ({
      ...posed(LAUGHS, ms),
      high: ms > 2300 && ms < 4700 ? 9 * hop((ms % 330) / 330) : 0,
    }),
  },
  {
    low: true,
    // Push-ups, up and down with the seconds: each of the two poses is drawn out or pressed until it is like the other.
    play: (_, __, ms) => {
      const p = (ms % 760) / 760;
      const up = 0.5 + 0.5 * Math.cos(2 * Math.PI * p);
      const high = p < 0.25 || p >= 0.75;
      const since = (p < 0.25 ? p + 0.25 : high ? p - 0.75 : p - 0.25) * 760;
      const [pose, was] = high ? (['press0', 'press1'] as const) : (['press1', 'press0'] as const);
      const tall = high ? mix(0.88, 1, smooth(up * 2 - 1)) : mix(1, 1.1, smooth(up * 2));
      return { pose, was, still: 1 - unit(since / QUICK), tall };
    },
  },
  {
    // A word with the hall about the one who comes behind.
    play: (_, __, ms) => ({
      ...posed(TALKS, ms),
      turn: ms < 1700 ? 0.035 * Math.sin(ms / 95) * unit(ms / 200) * unit((1700 - ms) / 200) : 0,
    }),
  },
  {
    // A good book; now and then a look over it.
    play: (_, __, ms) => ({ ...posed(READS, ms), tall: 1 + 0.006 * Math.sin(ms / 380) }),
  },
  {
    // A carrot, bite by bite.
    play: (_, __, ms) => ({
      ...posed(EATS, ms),
      tall: ms > 300 && ms < 4600 ? 1 - 0.016 * hop(((ms - 300) % 540) / 230) : 1,
    }),
  },
  {
    bed: true,
    // Forty winks.
    play: (_, __, ms) => asleep(ms),
  },
];

/** Round and round the tortoise, who looks after him as well as he can. */
function rings(s: Scene, ms: number): Hare {
  const a = (ms / 1300) * 2 * Math.PI;
  const y = (when: number): number => 992 + 46 * Math.sin((when / 1300) * 2 * Math.PI);
  const x = (when: number): number => s.slow - 400 * Math.cos((when / 1300) * 2 * Math.PI);
  for (let i = Math.max(0, Math.floor((ms - 460) / 46)); i * 46 < ms; i++)
    s.dust(x(i * 46), y(i * 46) - 24, mix(36, 62, chance(i, 9)), (ms - i * 46) / 460, i);
  const way = Math.sin(a);
  // Where he turns he comes at us, and is seen from before: narrower.
  return {
    pose: run(ms),
    x: x(ms),
    y: y(ms),
    left: way < 0,
    wide: mix(0.45, 1, unit(Math.abs(way) * 2.2)),
    front: way < 0,
  };
}
/** Only past, along the road; and `again`, back the way he came. */
function lap(s: Scene, ms: number, again: boolean): Hare | null {
  const [out, off] = [s.from - 380, s.to + 380];
  if (ms < 1700) return dash(s, ms, 1500, out, off);
  return again && ms > 4200 ? dash(s, ms - 4200, 1500, off, out) : null;
}

/** The race begins: side by side, and he is off in a cloud before the tortoise has lifted a foot. */
function opening(s: Scene): Hare | null {
  const x = s.start + 70;
  if (s.on < 900) return { pose: 'smile', x, y: BESIDE, high: 14 * hop(between(s.on, 380, 640)) };
  cloud(s, x, BESIDE, s.on - 900, 7, -1);
  if (s.on < 1300)
    return { ...revs(s, s.on - 900, x, false, BESIDE), was: 'smile', still: 1 - unit((s.on - 900) / QUICK) };
  return s.on < 2300 ? dash(s, s.on - 1300, 850, x, s.to + 400, starts, BESIDE) : null;
}

/** How long the last minute has gone on for the hare. */
const lateOf = (s: Scene): number => Math.min(60_000 - (s.f.left ?? 0), s.on - OPENING);
/** When he is asleep in it. */
const SLEEPS = 5600;

/** He slides in sitting, and sits. */
const SLIDE = 420;
function slides(s: Scene, x: number, y: number, ms: number, by = 150): Hare {
  const p = settle(ms / SLIDE);
  cloud(s, x + 60, y, ms, 7, 1);
  return {
    ...posed(
      [
        [-FADE, 'run4'],
        [0, 'slip'],
      ],
      ms,
    ),
    x: x - by * (1 - p),
    y: mix(LANE, y, p),
    turn: -0.1 * (1 - p),
  };
}

/** The minutes: every eight seconds he comes round again, a lap ahead, and has something else to do. */
function minutes(s: Scene): Hare | null {
  const { f, on } = s;
  const to = f.left === null ? on - OPENING : ACT - ((f.left - 60_000) % ACT);
  const ms = ((to % ACT) + ACT) % ACT;
  const n = Math.floor((f.left === null ? to : f.left - 60_000) / ACT);
  // One that began before the race was on is left out.
  if (on - ms < OPENING - 1) return null;
  const which = n % (ACTS.length + 2);
  const act = ACTS[which];
  // Where the tortoise was as this one began: what he does is not changed half-way.
  const slow = placeOf(f.left === null ? null : f.left + ms, s.whole, on - ms, s.start, s.g);
  const out = s.from - 380;
  const off = s.to + 400;
  if (!act) {
    if (which === ACTS.length || slow < s.from + 330) return lap(s, ms, n % 3 !== 0);
    const by = s.slow - 400;
    if (ms < 700) return dash(s, ms, 700, out, by, settle, 992);
    if (ms < 5900) return rings(s, ms - 700);
    return dash(s, ms - 5900, 1000, by, off, starts, 992);
  }
  // Beside the numbers, on the side where the tortoise was not.
  const beside = slow < s.middle ? Math.min(BY_GATE, s.to - 200) : s.from + 230;
  const x = act.bed
    ? BED.x
    : act.low
      ? slow < s.middle
        ? slow + 720
        : slow - 640
      : beside + (chance(n, 3) - 0.5) * 40;
  const y = act.bed ? BED.y : LANE;
  if (ms < 800) return dash(s, ms, 800, out, x - 150, brakes);
  if (ms < 1220) return slides(s, x, y, ms - 800);
  const goes = 1220 + LENGTH;
  if (ms < goes) {
    const own = act.play(s, x, ms - 1220);
    // Out of his slide into the first pose of it.
    const first = ms - 1220 < QUICK ? { was: 'slip' as const, still: 1 - (ms - 1220) / QUICK } : {};
    return { x, y, ...own, ...first };
  }
  const go = ms - goes;
  cloud(s, x, LANE, go, 7, -1);
  if (go < 320)
    return {
      ...revs(s, go, x),
      y: mix(y, LANE, go / 320),
      was: act.play(s, x, LENGTH - 1).pose,
      still: 1 - unit(go / QUICK),
    };
  return dash(s, go - 320, 900, x, off, starts);
}

/** He comes, shows the hall how near the finish is, yawns, trots back and lies down. */
function lastMinute(s: Scene): Hare | null {
  const ms = lateOf(s);
  if (ms < 500) return null;
  const gate = Math.min(BY_GATE, s.to - 220);
  if (ms < 1300) return dash(s, ms - 500, 800, s.from - 380, gate - 150, brakes);
  if (ms < 1720) return slides(s, gate, LANE, ms - 1300);
  if (ms < 4200)
    return {
      ...posed(
        [
          [0, 'slip'],
          [1720, 'wave'],
          [2700, 'yawn'],
          [4000, 'smile'],
        ],
        ms,
      ),
      ...{ x: gate, y: LANE, high: ms < 2700 ? 12 * hop(((ms - 1720) % 490) / 490) : 0 },
    };
  if (ms < 5200)
    return {
      ...dash(s, ms - 4200, 1000, gate, BED.x + 170, brakes),
      was: 'smile',
      still: 1 - unit((ms - 4200) / QUICK),
    };
  if (ms < SLEEPS) {
    const p = between(ms, 5200, SLEEPS);
    return {
      ...posed(
        [
          [0, 'run4'],
          [5200, 'slip'],
        ],
        ms,
      ),
      x: BED.x + 170 * (1 - settle(p)),
      y: mix(LANE, BED.y, smooth(p)),
      high: 40 * hop(p),
      left: false,
    };
  }
  cloud(s, BED.x, BED.y + 20, ms - SLEEPS, 7);
  return asleep(ms - SLEEPS);
}
/** How long he has been asleep in his bed in the last minute, ms; below 0 while he is not. */
export const sleptFor = (s: Scene): number =>
  s.f.left === null || s.f.left > 60_000 || s.f.left <= 10_000 || s.on < OPENING ? -1 : lateOf(s) - SLEEPS;

/** When the hare runs into the number, and how far it leans, `ms` after. */
export const HIT = 330;
export const shaken = (ms: number): number =>
  ms <= 0 ? 0 : 0.11 * Math.exp(-ms / 210) * Math.sin(Math.min(ms, 1200) / 62);

/** The last ten seconds, a joke in each. `n` is the number that stands, `ms` how long it has. */
function lastTen(s: Scene, n: number, ms: number): Hare | null {
  const { g, middle } = s;
  const number = raceNumber(s.f);
  // Half of one digit's width, and how high over the ground the number's middle is.
  const half = (0.31 * number.h) / g.one;
  const centre = LANE - (g.y + (number.y + number.h / 2) / g.one);
  // To the left of the widest of them, and to the right.
  const left = Math.max(s.from + 200, middle - 2 * half - 185);
  const right = Math.min(Math.max(middle + half + 225, 1290), 1500);
  // How high his ears carry him: no higher than the picture, his ears counted, nor behind a label.
  const roof = labelled(s.f) ? g.y + (LABEL_FOOT * s.f.h) / g.one : g.y + 65;
  const flies = Math.max(40, Math.min(400, AIR - roof - 590));
  const wall = middle - half - 205;
  if (n === 10) {
    // The number lands, and he with it: from his back into the air.
    const up = between(ms, 40, 600);
    if (up >= 1) {
      cloud(s, left, LANE, ms - 600, 6);
      return {
        ...posed(
          [
            [0, 'shock'],
            [600, 'oops'],
          ],
          ms,
        ),
        x: left,
        y: LANE,
        tall: 1 - 0.16 * Math.exp(-(ms - 600) / 90),
      };
    }
    if (ms < 40) return { ...asleep(9000), was: 'sleep', still: 0, breath: breathOf(0) };
    const from = mix(BED.y, LANE, up);
    return {
      ...posed(
        [
          [0, 'sleep'],
          [40, 'shock'],
        ],
        ms,
      ),
      x: mix(BED.x, left, settle(up * 1.25)),
      y: from,
      high: 40 + 200 * hop(up) - 40 * up,
      turn: -0.75 * (1 - unit(up * 2.4)),
    };
  }
  if (n === 9) {
    // “Oh.” A look at the hall; then his legs are off, but he is not.
    if (ms < 420) return { pose: 'oops', x: left, y: LANE, high: 26 * hop(ms / 210) };
    cloud(s, left, LANE, ms - 420, 8, -1);
    return { ...revs(s, ms - 420, left), was: 'oops', still: 1 - unit((ms - 420) / QUICK) };
  }
  if (n === 8) {
    cloud(s, left, LANE, ms + 580, 8, -1);
    if (ms < 260) return revs(s, ms + 580, left);
    // His feet get there before him.
    const fall = between(ms, 260, 620);
    cloud(s, left + 45, LANE, ms - 600, 7);
    const flat = ms < 620 ? 0 : 0.15 * Math.exp(-(ms - 620) / 80);
    return {
      ...posed(
        [
          [0, 'run2'],
          [260, 'slip'],
        ],
        ms,
      ),
      x: left + 55 * settle(fall),
      y: LANE,
      high: 150 * hop(fall),
      turn: -0.45 * hop(fall),
      tall: 1 - flat,
    };
  }
  if (n === 7) {
    // Up and away, as fast as he can; the wrong way.
    const from = left + 55;
    if (ms < 300) return { ...revs(s, ms, from, true), was: 'slip', still: 1 - unit(ms / QUICK) };
    cloud(s, from, LANE, ms - 240, 8, 1);
    return ms < 900 ? dash(s, ms - 300, 520, from, s.from - 420, starts) : null;
  }
  // One ear, an eye, and all of him: he looks in from the side, and it dawns on him.
  const inside = s.from + 95;
  const off = 640;
  const there = 1000 - off + HIT;
  const leapt = (p: number): Partial<Hare> => ({
    high: Math.max(0, centre - 175) * smooth(unit((p - 0.45) / 0.55)),
    turn: -0.32 * hop(unit((p - 0.4) / 0.6)),
  });
  if (n === 6) {
    if (ms < off) {
      const out = smooth(between(ms, 60, 320));
      return {
        pose: 'oops',
        x: mix(s.from - 230, inside, out),
        y: LANE,
        turn: 0.2 * out * (1 - between(ms, 520, off)),
      };
    }
    cloud(s, inside, LANE, ms - off, 7, -1);
    return {
      ...dash(s, ms - off, there, inside, wall),
      ...leapt((ms - off) / there),
      was: 'oops',
      still: 1 - unit((ms - off) / QUICK),
    };
  }
  const thrown = Math.max(wall - 150, s.from + 250);
  const hit = Math.max(0, centre - 175);
  if (n === 5) {
    const p = (ms + 1000 - off) / there;
    if (ms < HIT) return { ...dash(s, ms + 1000 - off, there, inside, wall), ...leapt(p) };
    const after = ms - HIT;
    // Flat against the number for a moment, then it throws him back.
    const back = between(after, 110, 670);
    const flat = 1 - smooth(unit((after - 60) / 120));
    return {
      ...posed(
        [
          [0, 'run3'],
          [HIT, 'shock'],
        ],
        ms,
      ),
      ...{
        x: mix(wall + 60, thrown, settle(back)) - 60 * hop(back),
        y: mix(LANE, AIR, smooth(back)),
        // His ears stand up: with them he is taller than on them.
        high: Math.max(0, mix(Math.min(hit - 130, LANE - g.y - 775), flies - TALLER, smooth(back))),
      },
      ...{ wide: mix(1, 0.5, flat), tall: mix(1, 1.05, flat), turn: -0.5 * hop(back) },
    };
  }
  const beats = (rate: number): number => Math.sin(ms / rate);
  if (n === 4) {
    // Nothing for it but his ears: beside the number, a whoosh behind it, and past it.
    const p = smooth(between(ms, 240, 700));
    return {
      ...posed(
        [
          [-FADE, 'shock'],
          [0, 'hang'],
        ],
        ms,
      ),
      x: mix(thrown, right, p),
      y: AIR,
      high:
        Math.max(0, flies - TALLER * (1 - smooth(unit(ms / 260)))) + 10 * Math.sin(ms / 75) * unit(ms / 200),
      breath: beats(17),
      turn: 0.22 * hop(p),
    };
  }
  if (n === 3) {
    // The ears are tired: slower, and slower, and down.
    if (ms < 420)
      return {
        pose: 'hang',
        x: right,
        y: AIR,
        high: flies + 10 * Math.sin((ms + 1000) / 75) * (1 - ms / 420) - 46 * (ms / 420) ** 2,
        breath: Math.sin(1000 / 17 + ms / 17 - (ms * ms) / 26_000),
      };
    const p = between(ms, 420, 720);
    if (p < 1)
      return {
        ...posed(
          [
            [0, 'hang'],
            [420, 'shock'],
          ],
          ms,
        ),
        x: right,
        y: mix(AIR, LANE, p),
        high: (flies - 46) * (1 - p * p),
      };
    cloud(s, right, LANE, ms - 720, 8);
    const flat = 0.24 * Math.exp(-(ms - 720) / 85);
    return {
      ...posed(
        [
          [0, 'shock'],
          [720, 'slip'],
        ],
        ms,
      ),
      x: right,
      y: LANE,
      tall: 1 - flat,
      wide: 1 + flat * 0.5,
    };
  }
  // Nose to nose; now one is ahead by a hair, now the other.
  const nose = s.slow + NOSE + stretch(s.f) - 285;
  if (n === 2) {
    const by = (at: number): number => mix(right, nose + 34 * Math.sin(at / 95), settle(at / 420));
    trail(s, LANE, ms, Infinity, (at) => by(at) - 150);
    return {
      ...posed(
        [
          [-FADE, 'slip'],
          [0, run(ms)],
        ],
        ms,
      ),
      was: 'slip',
      x: by(ms),
      y: LANE,
    };
  }
  const from = nose + 34 * Math.sin((1000 + Math.min(ms, 180)) / 95);
  cloud(s, from - 60, LANE, ms - 180, 7, -1);
  if (ms < 180) return { pose: run(1000 + ms), x: from, y: LANE, tall: 1 - 0.08 * hop(ms / 180) };
  // He leaps; and he would be there first, but for a neck.
  const p = between(ms, 180, 1000);
  return {
    ...posed(
      [
        [0, 'run1'],
        [180, 'run2'],
        [280, 'run3'],
      ],
      ms,
    ),
    x: mix(from, FINISH, p),
    y: LANE,
    high: 150 * hop(mix(0, 0.72, p)),
    turn: mix(-0.1, 0.06, p),
  };
}
/** Where the hare is at zero, and how high: by a nose too far back. */
const FINISH = RIBBON - 345;
const HIGH_AT_ZERO = 150 * 4 * 0.72 * 0.28;

/** How much longer the tortoise's neck gets in the last second and a half, in points. */
export const stretch = (f: ShowFrame): number =>
  f.left === null
    ? 0
    : f.past === null
      ? REACH * (0.25 * smooth(between(f.left, 1900, 1000)) + 0.75 * between(f.left, 1000, 0) ** 1.7)
      : REACH * Math.max(0, Math.exp(-f.past / 110) * Math.cos(f.past / 75));

/** The cup comes down, far too large for the one who has won it; the hare lifts him from here to there. */
export const THUD = 1180;
export const TOSSED = [2060, 2420] as const;
/** After zero: past the ribbon in his leap, a look, out of the cup's way with a jump, a laugh, and up with his friend. */
function finish(s: Scene, past: number): Hare {
  const { place } = s;
  const ms = resting(past);
  const y = LANE;
  const stop = FINISH + 90;
  if (ms < 190)
    return {
      pose: 'run3',
      x: mix(FINISH, stop - 70, ms / 190),
      y,
      high: HIGH_AT_ZERO * (1 - ms / 190),
      turn: 0.06,
    };
  cloud(s, stop, y, ms - 190, 9, 1);
  const steps: Steps = [
    [0, 'run4'],
    [190, 'slip'],
    [640, 'oops'],
    [900, 'shock'],
    [1240, 'oops'],
    [1520, 'laugh'],
    [s.f.message ? Infinity : TOSSED[0], 'lift'],
  ];
  const own = posed(steps, ms);
  if (ms < 900)
    return {
      ...own,
      x: stop - 70 * (1 - settle(between(ms, 190, 560))),
      y,
      high: 20 * hop(between(ms, 640, 840)),
    };
  const p = between(ms, 900, 1240);
  cloud(s, place, y, ms - 1240, 6);
  const shakes = 26 * hop((ms - THUD - 60) / 300);
  const bends = s.f.message ? 0 : 0.05 * Math.exp(-((ms - TOSSED[1]) ** 2) / 9000);
  const laughs = ms > 1520 && ms < (s.f.message ? 2410 : TOSSED[0]) ? 9 * hop(((ms - 1520) % 270) / 270) : 0;
  return {
    ...own,
    x: mix(stop, place, smooth(p)),
    y,
    high: 150 * hop(p) + (p < 1 ? 0 : shakes + laughs),
    turn: -0.14 * hop(p),
    tall: 1 - bends,
  };
}

/** Where the hare is and what he does; null while he is out of the picture. */
export function hareOf(s: Scene): Hare | null {
  const { f } = s;
  if (f.past !== null) return finish(s, f.past);
  const n = lastSecond(f);
  if (n !== null) return lastTen(s, n, Number.isFinite(f.since) ? f.since : 1000 - ((f.left ?? 0) % 1000));
  if (s.on < OPENING) return opening(s);
  return f.left !== null && f.left <= 60_000 ? lastMinute(s) : minutes(s);
}
