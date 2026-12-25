import type { DrawShow, ShowFrame } from '../frame';
import {
  between,
  type Cell,
  chance,
  lastSecond,
  mix,
  quiet,
  resting,
  settle,
  smooth,
  sparkle,
  unit,
} from '../kit';
import {
  aloneAs,
  bubble,
  dust,
  evening,
  type Face,
  type Ground,
  groundOf,
  hare,
  labelled,
  meadow,
  NOSE,
  number,
  numbersOn,
  paper,
  type Pose,
  ribbon,
  shade,
  snore,
  thing,
  tortoise,
  whirl,
} from './race-toys';

/*
 * “Tortoise and hare” (alpha.31): the old race on a toy hill in the evening, under the numbers. The tortoise never
 * stops, and where he is is the time left. The hare has all the time in the world: he runs rings round him, does
 * push-ups, reads, combs his ears, and in the last minute lies down to sleep. In the last ten seconds he wakes, and
 * everything goes wrong, one joke a second; at zero the tortoise wins by the length of his neck, and the hare laughs and
 * lifts him up. Nothing stands behind the numbers or before them: the hare and the gate have their place beside them, and
 * where there is none he only runs along the road, or lies on it, and the gate comes with the last single digits.
 */

/** The hare at one moment. */
interface Hare {
  pose: Pose;
  x: number;
  /** How high above the ground, in his units. */
  high?: number;
  /** His lane: 0 is behind the numbers, 1 the far one, 2 the tortoise's. */
  lane?: number;
  left?: boolean;
  wide?: number;
  tall?: number;
  turn?: number;
  /** How large he is, of his size: smaller where he has little room to stand. */
  size?: number;
}
type Draw = (ctx: CanvasRenderingContext2D) => void;
/** What is on the hill at one moment. */
interface Scene {
  f: ShowFrame;
  g: Ground;
  /** The whole time and how long the race has been on, ms. */
  whole: number;
  on: number;
  /** One unit of the animals: they are nearer in the last ten seconds. */
  k: number;
  /** Where the tortoise starts, where the gate is, where the hare sleeps, and where the winner is lifted up. */
  start: number;
  gate: number;
  /** One unit of the gate, whether it stands under the numbers, and how long before zero it comes, ms. */
  post: number;
  under: boolean;
  comes: number;
  bed: number;
  place: number;
  /** Where the tortoise is. */
  slow: number;
  /** Whether the friends step back at the end: under a message, and where a narrow frame has no room beside the time. */
  back: boolean;
  /** Dust, crumbs and the like, drawn before the hare is, and what is before him. */
  round: Draw[];
  front: Draw[];
}

const OPENING = 2600;
const ACT = 8000;
/** How much nearer the animals are in the last ten seconds and at the end, and how far they step back. */
const NEAR = 1.31;
const BACK = 0.52;
/** How much room he needs to each side of him, to stand clear of the numbers. */
const ROOMY = 0.84;
/** How far the tortoise's neck comes out at the end, in his units; and how large he is beside the hare. */
const REACH = 1.15;
const SMALL = 0.74;
/** The gate beside the hare. */
const GATE = 0.9;
/** The lanes the hare runs on, low before the numbers; stands on beside them; and lies or does his push-ups on. */
const RUNS = 2.2;
const STANDS = 1.2;
const LIES = 1.7;

/** Running: a pose every 38 ms. */
const RUN: readonly Pose[] = ['run0', 'run1', 'run2', 'run3', 'run4', 'run5', 'run6', 'run7'];
const FLY: readonly Pose[] = ['fly0', 'fly1', 'fly2', 'fly3'];
const WHIRL: readonly Pose[] = ['whirl0', 'whirl1', 'whirl2'];
const turnOf = (poses: readonly Pose[], ms: number, each: number): Pose =>
  poses[Math.floor(Math.max(0, ms) / each) % poses.length] ?? 'run0';
const run = (ms: number): Pose => turnOf(RUN, ms, 38);
/** A hop there and back, 0 to 1 to 0. */
const hop = (p: number): number => (p <= 0 || p >= 1 ? 0 : 4 * p * (1 - p));

/** Where the tortoise is: a share of the way for the minutes, for the last one, and the rest in the last ten seconds. */
function placeOf(f: ShowFrame, whole: number, on: number, from: number, last: number): number {
  const to = f.w * 0.56;
  // With no end he walks across, and round, and across again.
  if (f.left === null) return f.w * (((on / 420_000 + 0.3) % 1.4) - 0.2);
  if (f.left <= 10_000) {
    const p = between(f.left, 10_000, 700);
    return mix(to, last, (p + smooth(p)) / 2);
  }
  if (whole <= 60_000) return mix(from, to, between(f.left, whole, 10_000));
  const minute = mix(from, to, 0.44);
  return f.left > 60_000
    ? mix(from, minute, between(f.left, whole, 60_000))
    : mix(minute, to, between(f.left, 60_000, 10_000));
}
function sceneOf(f: ShowFrame): Scene {
  const g = groundOf(f);
  const whole = f.left === null ? Infinity : Math.max(1, f.share > 0 ? f.left / f.share : 1);
  const on = f.left === null ? f.t : whole - Math.max(0, f.left);
  const near = f.left === null ? 0 : smooth(between(f.left, 10_000, 9500));
  // In a frame higher than it is wide there is no room beside the numbers, but some under them.
  const under = f.h > f.w;
  const back = f.message || under;
  const large = under ? 1 : NEAR;
  const start = Math.max(f.w * 0.1, 1.15 * SMALL * g.toy);
  // The gate stands whole within the frame, its far post too.
  const post = g.toy * (under ? 0.6 : GATE);
  const gate = f.w * 0.985 - 1.13 * post;
  const clear = (chars: string): boolean => gate - 1.2 * post > widest(f, chars)[1];
  // His nose is at the ribbon at zero, his neck as long as it gets.
  const last = gate + 0.5 * post - (NOSE + REACH) * SMALL * large * g.toy;
  return {
    f,
    g,
    whole,
    on,
    k:
      g.toy *
      mix(1, large, near) *
      (back ? mix(1, (BACK * NEAR) / large, smooth(unit((f.past ?? 0) / 600))) : 1),
    start,
    gate,
    post,
    under,
    comes: under || clear('0:00') ? 60_000 : clear('10') ? 10_000 : 9000,
    bed: f.w * 0.29,
    place: gate - 1.43 * NEAR * g.toy,
    slow: placeOf(f, whole, on, start, last),
    back,
    round: [],
    front: [],
  };
}

const puff = (s: Scene, x: number, y: number, r: number, age: number): void => {
  s.round.push((ctx) => {
    dust(ctx, x, y, r, age);
  });
};
/** Dust where he starts, brakes or lands: `n` balls thrown along the ground, `way` −1 to the left, 1 to the right. */
function cloud(s: Scene, x: number, lane: number, ms: number, n = 7, way = 0): void {
  if (ms <= 0 || ms >= 900) return;
  const y = s.g.at(x, lane);
  for (let i = 0; i < n; i++) {
    const late = ms - i * 22;
    const out = way === 0 ? (i / (n - 1) - 0.5) * 2.2 : way * (0.3 + 1.7 * chance(i, 5));
    const r = s.k * mix(0.3, 0.52, chance(i, 6));
    puff(s, x + out * settle(late / 700) * s.k * 0.8, y - 0.1 * s.k, r, late / (560 + 280 * chance(i, 7)));
  }
}
/** The dust behind one who runs: it stays where it rose. `path` is where he was at a time. */
function trail(s: Scene, lane: number, ms: number, end: number, path: (ms: number) => number): void {
  const each = 34;
  for (let i = Math.max(0, Math.floor((ms - 460) / each)); i * each < Math.min(ms, end); i++) {
    const x = path(i * each);
    const y = s.g.at(x, lane) - (0.06 + 0.16 * chance(i, 8)) * s.k;
    puff(s, x, y, s.k * mix(0.24, 0.44, chance(i, 9)), (ms - i * each) / 460);
  }
}
/** The hare on the move from `from` to `to`, there after `long` ms; behind him his dust. */
function dash(
  s: Scene,
  lane: number,
  ms: number,
  long: number,
  from: number,
  to: number,
  ease: (p: number) => number = (p) => p,
): Hare {
  const path = (at: number) => mix(from, to, ease(unit(at / long)));
  trail(s, lane, ms, long, path);
  // Low and long at full speed: he hides no digit as he passes.
  return { pose: run(ms), x: path(ms), lane, left: to < from, tall: 0.9, wide: 1.06 };
}
const starts = (p: number): number => (p * p + p) / 2;
const brakes = (p: number): number => p * (1.6 - 0.6 * p);
/** His legs are off, he is not yet. */
const revs = (s: Scene, ms: number, x: number, lane: number, left = false): Hare => ({
  pose: turnOf(WHIRL, ms, 36),
  x: x + 0.03 * s.k * Math.sin(ms / 9),
  lane,
  left,
  turn: left ? 0.04 : -0.04,
});

function drawHare(ctx: CanvasRenderingContext2D, s: Scene, h: Hare): void {
  const { lane = STANDS, high = 0, wide = 1, tall = 1, turn = 0, left = false, size = 1 } = h;
  const k = s.k * size;
  const y = s.g.at(h.x, lane);
  // Lying down he is a little farther back than where he stood.
  const lies = h.pose.startsWith('sleep');
  if (lane > 0.5) shade(ctx, h.x, y - (lies ? 0.12 * k : 0), k * (lies ? 0.95 : 0.46), high);
  hare(ctx, h.pose, { x: h.x, y: y - high * k, k, wide: left ? -wide : wide, tall, turn });
  if (h.pose.startsWith('whirl')) whirl(ctx, h.x - (left ? -0.12 : 0.12) * k, y - 0.45 * k, k, s.f.t);
}
/** The dust and all that is round the hare by now, once. */
function drawRound(ctx: CanvasRenderingContext2D, s: Scene): void {
  for (const draw of s.round.splice(0)) draw(ctx);
}

/** From where to where the numbers reach with their widest digits, for a time, or for one of the last seconds. */
function widest(f: ShowFrame, chars = f.text): [number, number] {
  const { numbers } = f;
  const across = Array.from(chars).reduce((sum, ch) => sum + (ch === ':' ? 0.3 : 0.62), 0);
  const middle = numbers.x + numbers.w / 2;
  const half = Math.min((chars.includes(':') ? numbers.h : aloneAs(f)) * across, numbers.w) / 2;
  return [middle - half, middle + half];
}
/** A place where he stands clear of the numbers: beside them, or in a high frame on the road under them. */
interface Spot {
  x: number;
  lane: number;
  size: number;
}
/** The one near `x`, to that side of the numbers from `from` to `to`; null where there is none. */
function spotAt(s: Scene, x: number, [from, to]: readonly [number, number]): Spot | null {
  const { f, g, k } = s;
  if (s.under) {
    const size = Math.min(1, (g.at(x, RUNS) - g.crest) / (2.5 * k));
    return { x: Math.min(Math.max(x, ROOMY * k), f.w - ROOMY * k), lane: RUNS, size };
  }
  const right = x > (from + to) / 2;
  const size = Math.min(1, (right ? f.w - to : from) / (2 * ROOMY * k));
  if (size < 0.7) return null;
  const own = ROOMY * k * size;
  return { x: right ? Math.max(x, to + own) : Math.min(x, from - own), lane: STANDS, size };
}

/** From the sleeping hare's ground point to his nose, in his units. */
const SNORE = { x: 0.04, y: -1.04 };
/** Asleep on his back since `ms`, his breath as deep as `deep`: his belly rises, and at his nose a bubble grows. */
function asleep(s: Scene, x: number, lane: number, ms: number, deep: number): Hare {
  const breath = 0.5 - 0.5 * Math.cos((ms / 2400) * 2 * Math.PI);
  const { k } = s;
  const y = s.g.at(x, lane);
  // The letters rise beside the numbers; under them they stay as low as he is.
  const rises = x - 1.3 * k < widest(s.f)[0] ? 0.85 : 0.1;
  s.round.push((ctx) => {
    for (let i = 0; i < 3; i++) {
      const from = ms - 1200 - i * 800;
      if (from < 0) break;
      const p = (from / 2400) % 1;
      const at = x - k * (1.2 + 0.6 * p - 0.07 * Math.sin(p * 7));
      const size = k * mix(0.26, 0.6, p) * (0.75 + 0.25 * deep);
      snore(ctx, s.f, at, y - k * (0.92 + rises * p), size, unit(p * 6) * unit((1 - p) * 3));
    }
  });
  const r = k * (0.05 + (0.08 + 0.12 * deep) * breath) * unit((ms - 1200) / 600);
  s.front.push((ctx) => {
    bubble(ctx, x + SNORE.x * k, y + (SNORE.y - 0.05 * deep * breath) * k - r * 0.85, r);
  });
  return {
    pose: breath > 0.35 ? 'sleep1' : 'sleep0',
    x,
    lane,
    tall: 1 + 0.09 * deep * breath,
    wide: (1 - 0.02 * deep * breath) * (1 + 0.12 * Math.exp(-ms / 90)),
  };
}

/** What the hare does in the minutes, `ms` into it, where he is: `low` before the numbers' feet, or beside them. */
interface Act {
  low?: true;
  play: (s: Scene, x: number, ms: number) => Hare;
}
const LENGTH = 5400;
const ACTS: readonly Act[] = [
  {
    // His ears are combed, and he likes what he sees.
    play: (_, x, ms) =>
      ms > 4300
        ? { pose: ms > 4900 ? 'smug' : 'wave', x }
        : { pose: Math.floor(ms / 420) % 2 === 0 ? 'comb0' : 'comb1', x, turn: 0.02 * Math.sin(ms / 134) },
  },
  {
    low: true,
    // Push-ups, up and down with the seconds.
    play: (_, x, ms) => {
      const a = (ms / 760) * 2 * Math.PI;
      return { pose: Math.sin(a) < 0 ? 'push1' : 'push0', x, tall: 1 - 0.05 * Math.sin(a) ** 2 };
    },
  },
  {
    // A word with the hall about the one who comes behind.
    play: (_, x, ms) => {
      if (ms < 1500) return { pose: 'wave', x, turn: 0.05 * Math.sin(ms / 75) };
      if (ms < 3400) return { pose: 'point', x, high: 0.05 * hop((ms % 480) / 480) };
      return { pose: ms < 4600 ? 'yawn' : 'smug', x };
    },
  },
  {
    // A good book; now and then a look over it.
    play: (_, x, ms) => ({
      pose: (ms > 2500 && ms < 3700) || ms > 4900 ? 'read1' : 'read0',
      x,
      tall: 1 + 0.012 * Math.sin(ms / 300),
    }),
  },
  {
    // A carrot, and its crumbs.
    play: (s, x, ms) => {
      if (ms > 4600) return { pose: 'smug', x };
      const bite = ms % 560;
      const p = bite / 560;
      const y = s.g.at(x, 1);
      s.round.push((ctx) => {
        ctx.fillStyle = '#ff8a24';
        for (let i = 0; i < 5 && ms > 300; i++) {
          const at = x + (0.55 + (chance(i, 12) - 0.4) * 0.7 * p) * s.k;
          const fall = 1.2 - 1.3 * p * p + 0.25 * p * chance(i, 13);
          ctx.fillRect(at, y - fall * s.k, 0.05 * s.k, 0.04 * s.k);
        }
      });
      return { pose: bite < 230 ? 'eat0' : 'eat1', x, tall: 1 - 0.03 * hop(bite / 230) };
    },
  },
  {
    low: true,
    // Forty winks.
    play: (s, x, ms) => asleep(s, x, LIES, ms, 0.6),
  },
];

/** Round and round the tortoise, who looks after him as well as he can. */
function rings(s: Scene, ms: number): Hare {
  const at = (when: number): [number, number, number] => {
    const a = (when / 950) * 2 * Math.PI;
    return [s.slow - 1.7 * s.k * Math.cos(a), 1.95 + 0.3 * Math.sin(a), Math.sin(a)];
  };
  for (let i = 1; i < 9 && ms > i * 48; i++) {
    const [x, lane] = at(ms - i * 48);
    puff(s, x, s.g.at(x, lane) - 0.1 * s.k, s.k * 0.36, (i * 48) / 430);
  }
  const [x, lane, way] = at(ms);
  return { pose: run(ms), x, lane, left: way < 0, tall: 0.9, wide: 1.06 };
}
/** Out of the grass beside the numbers he looks up, here and there. */
function peek(s: Scene, ms: number): Hare | null {
  const turn = Math.floor(ms / 1500);
  const p = ms % 1500;
  const out = smooth(between(p, 100, 420)) - smooth(between(p, 1080, 1380));
  const pose = (['wave', 'smug', 'amazed', 'wave'] as const)[turn];
  const right = turn % 2 === 0;
  const spot = spotAt(s, right ? s.f.w * 0.84 : s.f.w * 0.16, widest(s.f));
  if (!spot || pose === undefined || ms < 0 || out <= 0) return null;
  return {
    pose,
    x: spot.x,
    size: spot.size,
    lane: 0.12,
    high: -2.5 * (1 - out),
    left: right,
    tall: 1 + 0.05 * hop(between(p, 300, 700)),
  };
}
/** Only past, along the road; and `again`, back the way he came. */
function lap(s: Scene, ms: number, again: boolean): Hare | null {
  const [out, off] = [-s.f.w * 0.16, s.f.w * 1.16];
  if (ms < 1600) return dash(s, RUNS, ms, 1300, out, off);
  return again && ms > 4200 ? dash(s, RUNS, ms - 4200, 1300, off, out) : null;
}

/** The race begins: side by side, and he is off in a cloud before the tortoise has lifted a foot. */
function opening(s: Scene): Hare | null {
  const { on, f } = s;
  const spot = spotAt(s, s.start - 0.05 * s.k, widest(f));
  // Where he cannot stand he comes running.
  if (!spot) return on < 500 ? null : lap(s, on - 500, false);
  const { x, lane, size } = spot;
  if (on < 900) return { pose: 'smug', ...spot };
  cloud(s, x, 1.4, on - 900, 7, -1);
  const p = smooth(between(on, 900, 1300));
  if (p < 1) return { ...revs(s, on, x, mix(lane, RUNS, p)), size: mix(size, 1, p) };
  return on < 2300 ? dash(s, RUNS, on - 1300, 850, x, f.w * 1.15, starts) : null;
}

/** The minutes: every eight seconds he comes round again, a lap ahead, and has something else to do. */
function minutes(s: Scene): Hare | null {
  const { f, on } = s;
  const to = f.left === null ? on - OPENING : ACT - ((f.left - 60_000) % ACT);
  const ms = ((to % ACT) + ACT) % ACT;
  const n = Math.floor((f.left === null ? to : f.left - 60_000) / ACT);
  // One that began before the race was on is left out.
  if (on - ms < OPENING - 1) return null;
  const out = -f.w * 0.16;
  // With hours up he only runs: past, there and back, and round the tortoise.
  const which = f.text.length > 5 ? ACTS.length + (n % 3 === 2 ? 1 : 0) : n % (ACTS.length + 2);
  const own = ACTS[which];
  if (!own) {
    // Rings round him need room on both sides of him.
    if (which === ACTS.length || s.slow < 2.4 * s.k)
      return f.text.length > 5 || !spotAt(s, 0, widest(f)) ? lap(s, ms, n % 3 !== 0) : peek(s, ms - 400);
    const by = s.slow - 1.7 * s.k;
    if (ms < 700) return dash(s, 1.95, ms, 700, out, by, settle);
    if (ms < 6400) return rings(s, ms - 700);
    return dash(s, RUNS, ms - 6400, 900, by, f.w * 1.15, starts);
  }
  const beside = s.slow < f.w * 0.5 ? 0.885 : 0.115;
  const at = f.w * (own.low ? (s.slow < f.w * 0.4 ? 0.6 : 0.24) : beside) + (chance(n, 3) - 0.5) * 0.03 * f.w;
  const spot = own.low ? { x: at, lane: LIES, size: 1 } : spotAt(s, at, widest(f));
  if (!spot) return lap(s, ms, true);
  const { x, lane, size } = spot;
  if (ms < 800) return dash(s, RUNS, ms, 800, out, x - 0.5 * s.k, brakes);
  cloud(s, x + 0.3 * s.k, lane + 0.3, ms - 780, 7, 1);
  if (ms < 1200) {
    const p = settle(between(ms, 800, 1100));
    // Before the numbers he slides in sitting.
    return {
      pose: own.low ? 'slip' : 'skid',
      x: x - 0.5 * s.k * (1 - p),
      lane: mix(RUNS, lane, p),
      size: mix(1, size, p),
    };
  }
  if (ms < 1200 + LENGTH) return { lane, size, ...own.play(s, x, ms - 1200) };
  const go = ms - 1200 - LENGTH;
  cloud(s, x, lane + 0.2, go, 7, -1);
  if (go < 320) return { ...revs(s, go, x, mix(lane, RUNS, go / 320)), size: mix(size, 1, go / 320) };
  return dash(s, RUNS, go - 320, 900, x, f.w * 1.15, starts);
}

/** How long the last minute has gone on for the hare. */
const lateOf = (s: Scene): number => Math.min(60_000 - (s.f.left ?? 0), s.on - OPENING);
/** When he is asleep in it. */
const SLEEPS = 5600;
/** The lane of his bed: only the lowest of a digit is behind him, and the tortoise has the road. */
const BED = 1.45;
/** He comes, shows the hall how near the finish is, yawns, trots back and lies down under the numbers. */
function lastMinute(s: Scene): Hare | null {
  const { f, bed, k } = s;
  // Under the gate, or beside it, or where it will stand.
  const here = s.comes === 60_000;
  const spot: Spot | null =
    here && !s.under
      ? { x: s.gate, lane: LIES, size: 1 }
      : spotAt(s, here ? s.gate - 1.2 * s.post - ROOMY * k : f.w * 0.9, widest(f));
  const ms = lateOf(s);
  if (ms < 500) return null;
  const gate = spot?.x ?? f.w * 1.16;
  if (ms < 1300) return dash(s, RUNS, ms - 500, 800, -f.w * 0.16, gate - 0.4 * k, brakes);
  if (spot && ms < 4200) {
    const { lane } = spot;
    cloud(s, gate + 0.3 * k, lane + 0.1, ms - 1280, 7, 1);
    const p = settle(between(ms, 1300, 1600));
    const size = mix(1, spot.size, p);
    if (ms < 1650) return { pose: 'skid', x: gate - 0.4 * k * (1 - p), lane: mix(RUNS, lane, p), size };
    if (ms < 2700)
      return { pose: here ? 'point' : 'wave', x: gate, lane, size, high: 0.05 * hop((ms % 480) / 480) };
    return { pose: 'yawn', x: gate, lane, size, tall: 1 + 0.07 * hop(between(ms, 2700, 4200)) };
  }
  if (ms < 4200) return null;
  if (ms < 5200) return dash(s, RUNS, ms - 4200, 1000, gate, bed + 0.5 * k, brakes);
  const falls = between(ms, 5200, SLEEPS);
  if (falls < 1)
    return {
      pose: 'slip',
      x: bed + 0.5 * k * (1 - falls),
      lane: mix(RUNS, BED, falls),
      left: true,
      high: 0.1 * hop(falls),
    };
  cloud(s, bed, 1.5, ms - SLEEPS, 7);
  return asleep(s, bed, BED, ms - SLEEPS, between(ms, SLEEPS, 30_000));
}

/** When the hare runs into the number, and how far it leans, `ms` after. */
const HIT = 330;
const shaken = (ms: number): number =>
  ms <= 0 ? 0 : 0.17 * Math.exp(-ms / 210) * Math.sin(Math.min(ms, 1200) / 62);

/** The last ten seconds, a joke in each. `n` is the number that stands, `ms` how long it has. */
function lastTen(s: Scene, n: number, ms: number, row: readonly Cell[]): Hare | null {
  const { f, k } = s;
  const [first, last] = [row[0], row[row.length - 1]];
  if (!first || !last) return null;
  // To the left of the widest of them, and to the right of this one.
  const spot = spotAt(s, f.w * 0.15, widest(f, '10')) ?? { x: f.w * 0.15, lane: 1, size: 1 };
  const { x: left, lane, size } = spot;
  const wall = first.x - 0.68 * k;
  const edge = last.x + last.w;
  const right = edge + 0.75 * k;
  const aside = Math.min(right + 0.3 * k, f.w - 0.55 * k);
  // How high his ears carry him over the road: under a label.
  const top = f.h * (labelled(f) ? 0.27 : 0.03);
  const flies = Math.min(1.28, (s.g.at(left, 1) - top) / k - 2.35);
  if (n === 10) {
    // The number lands, and he with it: from his back into the air, clear of it.
    const up = between(ms, 30, 560);
    if (ms >= 560) {
      cloud(s, left, 1.2, ms - 560, 6);
      return { pose: 'shock', ...spot, tall: 1 - 0.2 * Math.exp(-(ms - 560) / 90) };
    }
    const x = mix(s.bed, left, settle(up * 1.5));
    return {
      pose: ms < 30 ? 'sleep1' : 'shock',
      x,
      lane: mix(BED, lane, up),
      size: mix(1, size, up),
      high: Math.max(0.1, Math.min(0.9, flies - 0.4)) * hop(up),
      turn: -0.9 * (1 - unit(up * 2.2)),
    };
  }
  if (n === 9) {
    // “Oh.” A look at the hall; then his legs are off, but he is not.
    if (ms < 420) return { pose: 'oops', ...spot, tall: 1 + 0.08 * hop(ms / 200) };
    cloud(s, left - 0.2 * k, 1.2, ms - 420, 8, -1);
    return { ...revs(s, ms, left, lane), size };
  }
  if (n === 8) {
    cloud(s, left - 0.2 * k, 1.2, ms + 580, 8, -1);
    if (ms < 260) return { ...revs(s, ms, left, lane), size };
    // His feet get there before him.
    const fall = between(ms, 260, 620);
    cloud(s, left + 0.2 * k, 1.2, ms - 600, 7);
    const flat = ms < 620 ? 0 : 0.24 * Math.exp(-(ms - 620) / 80);
    return {
      pose: 'slip',
      x: left + 0.25 * k * settle(fall),
      lane,
      size,
      high: 0.75 * hop(fall),
      turn: -0.5 * hop(fall),
      tall: 1 - flat,
    };
  }
  if (n === 7) {
    // Up and away, as fast as he can; the wrong way.
    const from = left + 0.25 * k;
    if (ms < 300) return { ...revs(s, ms, from, lane, true), size };
    cloud(s, from, 1.2, ms - 240, 8, 1);
    return ms < 900 ? dash(s, lane, ms - 300, 520, from, -0.2 * f.w, starts) : null;
  }
  // One ear, an eye, and all of him: he looks in from the side, and it dawns on him.
  const inside = 0.62 * k;
  const off = 640;
  const there = 1000 - off + HIT;
  if (n === 6) {
    if (ms < off) {
      const out = smooth(between(ms, 60, 300));
      return {
        pose: ms < 330 ? 'oops' : 'amazed',
        x: mix(-0.9 * k, inside, out),
        lane,
        size,
        turn: 0.22 * out * (1 - between(ms, 560, off)),
      };
    }
    cloud(s, inside, 1.2, ms - off, 7, -1);
    return { ...dash(s, lane, ms - off, there, inside, wall), lane: mix(lane, 1, (ms - off) / there) };
  }
  const thrown = Math.min(f.w * 0.14, first.x - 0.75 * k);
  if (n === 5) {
    if (ms < HIT)
      return {
        ...dash(s, lane, ms + 1000 - off, there, inside, wall),
        lane: mix(lane, 1, (ms + 1000 - off) / there),
      };
    const after = ms - HIT;
    cloud(s, wall, 1.2, after, 7, -1);
    // Flat against the number for a moment, then it throws him back.
    if (after < 130)
      return {
        pose: 'shock',
        x: wall + 0.34 * k,
        wide: 0.45 + 0.1 * (after / 130),
        tall: Math.min(1.16, (flies + 2.35) / 2.8),
      };
    const p = between(after, 130, 670);
    return {
      pose: 'shock',
      x: mix(wall, thrown, settle(p)) + 0.6 * k * hop(p * 0.8),
      high: mix(0, flies, p) + Math.max(0, Math.min(0.35, flies - 0.4)) * hop(p),
      turn: -0.9 * hop(p * 0.8),
    };
  }
  if (n === 4) {
    // Nothing for it but his ears: beside the number, a whoosh behind it, and past it.
    const p = smooth(between(ms, 260, 560));
    const deep = hop(p) > 0 ? 0.3 : 1;
    return {
      pose: turnOf(FLY, ms, 34),
      x: mix(thrown, right, p),
      high: flies + 0.06 * Math.sin(ms / 60) - (s.g.at(right, 1) - s.g.at(right, deep)) / k,
      lane: deep,
      turn: 0.3 * hop(p),
    };
  }
  if (n === 3) {
    // The ears are tired: slower, and slower, and down.
    if (ms < 420) return { pose: turnOf(FLY, ms, 34 + ms / 4), x: right, high: flies - 0.1 * (ms / 420) };
    const p = between(ms, 420, 700);
    if (p < 1) return { pose: 'amazed', x: mix(right, aside, p), high: (flies - 0.1) * (1 - p * p) };
    cloud(s, aside, 1.2, ms - 700, 7);
    const flat = 0.42 * Math.exp(-(ms - 700) / 85);
    return { pose: 'skid', x: aside, tall: 1 - flat, wide: 1 + flat * 0.6 };
  }
  // Side by side, nose to nose; now one is ahead by a hair, now the other.
  const nose = s.slow + (NOSE + stretch(f)) * SMALL * k;
  const level = Math.max(nose - 0.62 * k, edge + 0.66 * k);
  if (n === 2) {
    const by = level + 0.13 * k * Math.sin(ms / 95);
    trail(s, 1.1, ms + 200, Infinity, (at) => mix(aside, by, settle((at - 200) / 420)) - 0.5 * k);
    return { pose: run(ms), x: mix(aside, by, settle(ms / 420)) };
  }
  // The 1 is narrow; where he has no room to leap beside it he only runs.
  const leaps = Math.max(nose - 0.95 * k, edge - 0.1 * last.h + 1.35 * k);
  if (leaps > f.w - 0.7 * k) return { pose: run(ms), x: level };
  if (ms < 180) return { pose: run(ms), x: mix(level, leaps, ms / 180), tall: 1 - 0.1 * hop(ms / 180) };
  cloud(s, nose - 0.9 * k, 1.2, ms - 180, 7, -1);
  const p = ms / 1000;
  return {
    pose: 'leap',
    x: leaps + 0.05 * k * Math.sin(ms / 50),
    high: 0.2 + 0.6 * hop(mix(0.1, 0.62, p)),
    turn: 0.1 * p,
    wide: 1 + 0.08 * p,
  };
}

/** How much longer the tortoise's neck gets in the last second and a half, in units. */
const stretch = (f: ShowFrame): number =>
  f.left === null
    ? 0
    : REACH * (0.25 * smooth(between(f.left, 1900, 1000)) + 0.75 * between(f.left, 1000, 0) ** 1.7);

/** The tortoise on his way: a step in each second, always. `other` is where the hare is. */
function walks(ctx: CanvasRenderingContext2D, s: Scene, other: number | null): void {
  const { f, k, on, slow } = s;
  const y = s.g.at(slow, 2);
  const n = lastSecond(f);
  const beat = f.left === null ? on : 1e9 - f.left;
  // In a hurry at last: as quick as he can, which is not very.
  const step = (beat / (n === null ? 2000 : n > 3 ? 1000 : 500)) % 1;
  const quietly =
    f.left !== null && f.left <= 60_000 && n === null && lateOf(s) > SLEEPS && Math.abs(slow - s.bed) < 2 * k;
  const comes = other !== null && other < slow && slow - other < 2.6 * k;
  let face: Face = 'head0';
  if (n !== null) face = n > 8 ? 'head1' : n > 3 ? 'head0' : 'head3';
  else if (comes || beat % 7000 < 1500) face = 'head1';
  if (beat % 3100 < 130) face = 'head2';
  shade(ctx, slow, y, 0.95 * k * SMALL);
  tortoise(ctx, { x: slow, y, k: k * SMALL }, { step, face, neck: stretch(f), tip: quietly ? 1 : 0 });
}

/** The gate as it stands: its ground point, and one unit of it. */
interface Gate {
  x: number;
  y: number;
  k: number;
}
/** The cup comes down, far too large for the one who has won it. */
const THUD = 1180;
/** Zero: the ribbon, the paper, the cup, and two friends. */
function finish(ctx: CanvasRenderingContext2D, s: Scene, past: number, gate: Gate): void {
  const { f, k, place } = s;
  const ms = resting(past);
  const size = SMALL * k;
  const thud = ms - THUD;
  const falls = between(ms, THUD - 330, THUD);
  const shakes = 0.3 * hop(thud / 340);
  // The hare: past the gate in his leap, a cloud, a look, out of the cup's way with a jump, a laugh, and up with his friend.
  const stop = gate.x + 0.1 * k;
  const from = s.slow + (NOSE + REACH) * size - 0.9 * k;
  const tossed = between(ms, 2060, 2400);
  let h: Hare;
  if (ms < 170) h = { pose: 'leap', x: mix(from, stop - 0.5 * k, ms / 170), high: 0.7 * (1 - ms / 170) };
  else if (ms < 620) h = { pose: 'skid', x: stop - 0.5 * k * (1 - settle(between(ms, 170, 520))) };
  else if (ms < 900) h = { pose: 'amazed', x: stop, left: true, tall: 1 + 0.08 * hop(between(ms, 620, 820)) };
  else if (ms < 1200) {
    const p = between(ms, 900, 1200);
    h = {
      pose: 'shock',
      x: mix(stop, place, smooth(p)),
      left: true,
      high: 0.7 * hop(p),
      turn: -0.2 * hop(p),
    };
  } else if (ms < 1450) h = { pose: 'amazed', x: place, high: shakes };
  else if (ms < 2020) h = { pose: Math.floor(ms / 130) % 2 === 0 ? 'laugh0' : 'laugh1', x: place };
  else {
    const beat = Math.floor((ms - 2220) / 330);
    const bends = 0.07 * Math.exp(-((ms - 2400) ** 2) / 9000);
    h = {
      pose: ms < 2420 || beat % 2 === 1 ? 'lift1' : 'lift0',
      x: place,
      lane: mix(1, 1.7, between(ms, 2020, 2200)),
      tall: 1 - bends,
    };
  }
  cloud(s, stop, 1.2, ms - 170, 9, 1);
  cloud(s, place, 1.2, ms - 1200, 6);
  drawRound(ctx, s);
  // The tortoise: his neck snaps back, he is through, and then he is in the air.
  // Until he is lifted he waits a step back, so that the cup does not come down before his face.
  const walked = mix(mix(s.slow, place - 0.42 * k, smooth(between(ms, 60, 700))), place, settle(tossed));
  const ground = s.g.at(walked, 1.85);
  const top = (1.87 - (Math.floor((ms - 2220) / 330) % 2 === 1 ? 0.1 : 0)) * k;
  const up = tossed > 0 ? top * settle(tossed) + 0.5 * k * hop(tossed) : shakes * 0.7 * k;
  const winner = (): void => {
    if (tossed === 0) shade(ctx, walked, ground, 0.95 * size, shakes);
    tortoise(
      ctx,
      { x: walked, y: ground - up, k: size, turn: -0.25 * hop(tossed) - 0.05 * tossed },
      {
        step: (ms / (ms < 2400 ? 420 : 760)) % 1,
        face: ms < 260 ? 'head5' : ms < THUD ? 'head2' : ms < THUD + 240 ? 'head5' : 'head4',
        neck: Math.max(0, REACH * Math.exp(-ms / 90) * Math.cos(ms / 60)),
        nod: -0.12 * tossed,
      },
    );
  };
  if (tossed > 0.5) {
    winner();
    drawHare(ctx, s, h);
  } else {
    drawHare(ctx, s, h);
    winner();
  }
  if (falls > 0) {
    const cupX = Math.min(gate.x, f.w - 0.97 * k);
    const y = s.g.at(cupX, 1.95);
    const squash = thud > 0 ? 0.16 * Math.exp(-thud / 110) * Math.cos(thud / 45) : 0;
    shade(ctx, cupX, y, 0.6 * k * falls);
    cloud(s, cupX, 1.95, thud, 9);
    drawRound(ctx, s);
    const high = (1 - falls * falls) * f.h;
    thing(ctx, 'cup', { x: cupX, y: y - high, k: k * 0.7, wide: 1 + squash * 0.7, tall: 1 - squash });
    const r = 0.45 * k;
    ctx.globalAlpha = hop(between(ms, 2300, 2700));
    ctx.drawImage(sparkle(), cupX - 0.37 * k - r, y - 1.2 * k - r, 2 * r, 2 * r);
    ctx.globalAlpha = 1;
  }
  // Paper from both posts of the gate, over everything but the words.
  const many = f.message ? 46 : 130;
  for (let i = 0; i < many; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const far =
      (f.message ? 0.35 : 1) * (side < 0 ? -1.5 : 0.25) * chance(i, 22) + 0.1 * (chance(i, 23) - 0.5);
    paper(ctx, i, ms - 220 * chance(i, 21), {
      from: [gate.x + side * 0.95 * gate.k, gate.y - 2.2 * gate.k],
      go: [far * f.w, -f.h * mix(0.35, f.message ? 0.7 : 1.25, chance(i, 24))],
      floor: s.g.at(gate.x, 0) + (0.3 + 2.2 * chance(i, 25)) * s.g.hill,
      size: mix(13, 27, chance(i, 26)) * (f.h / 1080) + 2,
    });
  }
}

export const race: DrawShow = (ctx, f) => {
  const s = sceneOf(f);
  const { g } = s;
  const n = lastSecond(f);
  // At zero the time leaves the friends their room, where they stand beside it.
  const row = numbersOn(f, g, s.back ? f.numbers.x + f.numbers.w : s.place - 0.95 * SMALL * NEAR * g.toy);
  const steps = f.message ? mix(1, 0.58, smooth(unit((f.past ?? 0) / 600))) : 1;
  const gate = { x: s.gate, y: g.at(s.gate, s.under ? 2 : 1), k: s.post * steps };
  // It comes down as the last minute begins, in a short race it stands there from the start; or later, with room for it.
  const age = f.left === null ? 0 : s.comes === 60_000 && s.whole <= 66_000 ? 60_000 : s.comes - f.left;
  const numbers = (): void => {
    for (const cell of row) number(ctx, f, g, cell, n === 5 ? shaken(f.since - HIT) : 0);
  };
  const course = (): void => {
    meadow(ctx, f, g);
    if (age <= 0) return;
    const falls = between(age, 0, 380);
    const thud = age - 380;
    const squash = thud > 0 ? 0.14 * Math.exp(-thud / 120) * Math.cos(thud / 48) : 0;
    const y = gate.y - (1 - falls * falls) * f.h;
    thing(ctx, 'gate', { x: gate.x, y, k: gate.k, wide: 1 + squash * 0.5, tall: 1 - squash });
    if (thud > 0) ribbon(ctx, gate.x, gate.y, gate.k, f.past);
    cloud(s, gate.x, 1.6, thud, 9);
    drawRound(ctx, s);
  };

  // The low sun, too, stays out of the holes of a long time's last digit.
  const [, to] = widest(f);
  evening(ctx, f, g, to > s.gate ? Math.min(f.w * 0.965, to + 0.28 * g.toy) : s.gate);
  if (f.past !== null) {
    numbers();
    course();
    if (f.message) quiet(ctx, f, 0.75 * unit(f.past / 350));
    finish(ctx, s, f.past, gate);
    return;
  }
  const h =
    n !== null
      ? lastTen(s, n, Number.isFinite(f.since) ? f.since : 1000 - ((f.left ?? 0) % 1000), row)
      : s.on < OPENING
        ? opening(s)
        : f.left !== null && f.left <= 60_000
          ? lastMinute(s)
          : minutes(s);
  const lane = h?.lane ?? STANDS;
  // What is round him now is his: the gate's dust, which `course` lays down, comes after.
  const [round, front] = [s.round.splice(0), s.front];
  const own = (): void => {
    for (const draw of round) draw(ctx);
    if (h) drawHare(ctx, s, h);
    for (const draw of front) draw(ctx);
  };
  // Behind the numbers, behind the tortoise, or before him.
  if (lane < 0.5) own();
  numbers();
  course();
  if (lane >= 0.5 && lane < 1.95) own();
  walks(ctx, s, h?.x ?? null);
  if (lane >= 1.95) own();
};
