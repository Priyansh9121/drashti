import type { Box, ShowFrame } from '../frame';
import { mix, resting, smooth, unit } from '../kit';
import type { Seen } from './drops-gl';
import { ROUND, type World, WORLDS } from './drops-shaders';

/*
 * The way through the worlds (alpha.32), worked out from the time alone: which world we are in, how far we have come in it,
 * and the drop of water that the next one comes in. It is out of the dew into the clouds and away from the Earth, about a
 * world a minute; in the last ten seconds a world with every number; and at zero the Earth, as the sun comes up.
 */

const LAST_TEN = 10_000;
/** About how long we stay in a world, and how long before that in the dew, where there is time for it. */
const STAY_MS = 60_000;
const DEW_MS = 12_000;
const LONG_ENOUGH = 40_000;
/** After the clouds, these, again and again; a countdown is back in the dew before its last ten seconds. */
const ON: readonly World[] = ['globe', 'valley', 'ringed', 'spiral', 'dew', 'sea'];
/** The last ten seconds, the world of ten first: out of the dew it is always the galaxy, which hangs largest there. */
const LAST: readonly World[] = [
  'spiral',
  'valley',
  'ringed',
  'sea',
  'globe',
  'dew',
  'spiral',
  'valley',
  'ringed',
  'sea',
];

/** How a drop comes: how soon it is seen before we are in it, how fast it nears, and how long until its world is all there is, ms. */
interface Pace {
  before: number;
  nears: number;
  after: number;
}
const SLOW: Pace = { before: 1900, nears: 560, after: 1050 };
const QUICK: Pace = { before: 500, nears: 235, after: 496 };
/** Into the world of ten, and to rest. */
const TO_TEN: Pace = { before: 1900, nears: 560, after: 496 };
const TO_REST: Pace = { before: 500, nears: 235, after: 1150 };
/** Its size as we touch it, and where: right of the time. */
const TOUCH = 0.3;
const MIDDLE = [0.4, -0.02] as const;

/** Where each world opens from as we fly, and its light: a hall's eyes are used to the dark. */
const HELD: Readonly<Record<World, readonly [x: number, y: number, light: number]>> = {
  dew: [0.1, 0, 0.96],
  sea: [0.3, -0.08, 0.94],
  valley: [0.12, -0.05, 0.96],
  ringed: [0.1, -0.2, 0.94],
  globe: [0.35, 0, 1],
  spiral: [0.307, -0.05, 0.98],
  dawn: [0.33, -0.1, 1],
};
/** The great drops of the dew that we fly into: where each hangs in the picture, and its radius. */
const HANGS: Partial<Record<World, readonly [x: number, y: number, r: number]>> = {
  sea: [-0.6463, 0.2667, 0.1037],
  spiral: [0.4306, -0.0185, 0.2778],
};
/** The picture's left edge, and a little more that nobody misses. */
const LEFT = -0.93;

/** A way: how many worlds it has before the last ten seconds, how long each is, and how long it is altogether. */
interface Way {
  legs: number;
  stay: number;
  total: number;
  /** Whether the first of them begins in the dew. */
  dew: number;
}
/** The one way of this moment: kept, so that no frame makes anything. */
const way: Way = { legs: 0, stay: STAY_MS, total: 0, dew: 0 };
function wayOf(total: number): void {
  way.total = total;
  const time = total - LAST_TEN;
  way.legs = time <= 0 ? 0 : Number.isFinite(time) ? Math.max(1, Math.round(time / STAY_MS)) : Infinity;
  way.stay = Number.isFinite(way.legs) && way.legs > 0 ? time / way.legs : STAY_MS;
  way.dew = way.stay >= LONG_ENOUGH ? 1 : 0;
}
/** The worlds are counted from the first: the last ten seconds begin with number `ten()`. */
const ten = (): number => (way.legs === 0 ? 0 : way.legs + way.dew);
/** When world `n` begins, in ms from the beginning. */
function begins(n: number): number {
  if (n >= ten()) return way.total - LAST_TEN + (n - ten()) * 1000;
  if (n === 0) return 0;
  return way.dew === 1 && n === 1 ? DEW_MS : (n - way.dew) * way.stay;
}
function worldOf(n: number): World {
  const beat = n - ten();
  if (beat >= 0) return LAST[beat] ?? 'dawn';
  const leg = n - way.dew;
  if (leg < 0 || (way.dew === 0 && way.legs === 1)) return 'dew';
  if (leg === 0) return 'sea';
  if (leg === way.legs - 1) return 'dew';
  const world = ON[(leg - 1) % ON.length] ?? 'valley';
  // Never the dew twice.
  return world === 'dew' && leg === way.legs - 2 ? 'sea' : world;
}
function paceInto(n: number): Pace {
  const beat = n - ten();
  if (beat < 0) return SLOW;
  return beat === 0 ? TO_TEN : beat === LAST.length ? TO_REST : QUICK;
}

/** Where numbers go in `say`: four to each line. */
const [VIEW, DROP, HOW, FROM, TO, TIME, NOW] = [0, 4, 8, 12, 20, 28, 32] as const;

/** Lays down how world `world` is held, `t` ms after we came into it, `stay` ms before we leave. */
function hold(say: Float32Array, at: number, world: World, t: number, stay: number): void {
  const quick = stay <= 1000;
  const p = unit(t / stay);
  const come = 1 - Math.exp(-Math.max(0, t) / 800);
  const on = quick ? 0.35 * p : p;
  let size = 1.03 + 0.05 * come + 0.1 * on;
  let near = 0;
  let turned = 0;
  if (world === 'dew') {
    size = 1 + 0.035 * on;
    turned = 0.42 * on;
  } else if (world === 'spiral') turned = 0.1 * come + 0.5 * on;
  else if (world === 'globe') size = quick ? 1.2 - 0.05 * come - 0.03 * p : 1.4 - 0.05 * come - 0.3 * p;
  else if (world === 'dawn') size = 1.09 - 0.06 * smooth(unit(resting(t) / 2300));
  else if (world !== 'ringed') near = 0.13 * on + 0.05 * come;
  const [x, y, light] = HELD[world];
  say[at] = 1 / size;
  say[at + 1] = x * (1 - 1 / size);
  // At rest the Earth's edge lies lower: words stand over the night.
  say[at + 2] = y * (1 - 1 / size) + (world === 'dawn' ? 0.08 : 0);
  say[at + 3] = near;
  say[at + 4] = WORLDS.indexOf(world);
  say[at + 5] = turned;
  say[at + 6] = light;
  say[at + 7] = 0;
}
/** Has the eye fly on to the point (x, y): what is about it is `size` times as large. */
function flyTo(say: Float32Array, at: number, x: number, y: number, size: number): void {
  const k = say[at] ?? 1;
  say[at] = k / size;
  say[at + 1] = (say[at + 1] ?? 0) + k * x * (1 - 1 / size);
  say[at + 2] = (say[at + 2] ?? 0) + k * y * (1 - 1 / size);
}

/** The drop with the next world in it, `since` ms after we touched it (before: below zero), and how we fly into it. */
function drop(seen: Seen, since: number, { before, nears, after }: Pace): void {
  const { say } = seen;
  const law = TOUCH * Math.exp(Math.min(0, since) / nears);
  const gone = unit(since / after);
  let x: number = MIDDLE[0];
  let y: number = MIDDLE[1];
  let round = law;
  let there = smooth(unit((since + before) / (before * 0.4)));
  const hangs = seen.from === 'dew' ? HANGS[seen.to] : undefined;
  if (hangs) {
    // It hangs in the web: we come to where it is, and it becomes the world itself.
    const k = say[FROM] ?? 1;
    const own = hangs[2] / k;
    round = (own ** 5 + law ** 5) ** 0.2;
    // Its middle comes so far over that we do not look past the picture's edge.
    x = Math.min(x, ((hangs[0] - LEFT) * TOUCH) / hangs[2] + (say[VIEW + 2] ?? 0) - (say[VIEW] ?? 1) / 2);
    const near = smooth(unit((round / own - 1) / (Math.max(TOUCH / own, 1.12) - 1)));
    x = mix((hangs[0] - (say[FROM + 1] ?? 0)) / k, x, near);
    y = mix((hangs[1] - (say[FROM + 2] ?? 0)) / k, y, near);
    there = smooth(unit((since + 700) / 520));
  }
  const all =
    1.05 *
    Math.hypot(
      (say[VIEW] ?? 1) / 2 + Math.abs(x - (say[VIEW + 2] ?? 0)),
      (say[VIEW + 1] ?? 1) / 2 + Math.abs(y),
    );
  const wide = Math.log(Math.max(all / round, 1.2));
  // On as fast as it came, and faster.
  const pace = Math.min(1, after / (nears * wide));
  const opens = gone * (pace + (1 - pace) * gone);
  const now = since <= 0 ? round : round * Math.exp(wide * opens);
  if (hangs) {
    const larger = now / hangs[2];
    say[FROM] = 1 / larger;
    say[FROM + 1] = hangs[0] - x / larger;
    say[FROM + 2] = hangs[1] - y / larger;
  } else flyTo(say, FROM, x, y, 1 + 0.3 * (law / TOUCH) ** 2 + 1.3 * opens);
  say[DROP] = x;
  say[DROP + 1] = y;
  say[DROP + 2] = now;
  say[DROP + 3] = there;
  say[HOW] = 1 - smooth(gone);
  say[HOW + 1] = (1 - gone) ** 2;
  say[HOW + 2] = (hangs ? 0.02 : 0.11) * now * (1 - gone);
}

/** The part of the picture that is seen, and the time in it: the picture's own shape or wider, or narrower, or tall. */
export const isTall = (f: ShowFrame): boolean => f.w < 1.25 * f.h;
function look(f: ShowFrame, say: Float32Array): void {
  const aspect = f.w / f.h;
  const part = Math.min(1, 16 / 9 / aspect);
  say[VIEW] = aspect * part;
  say[VIEW + 1] = part;
  // A tall screen has the great drop in its middle.
  say[VIEW + 2] = isTall(f) ? Math.min(0.4, 8 / 9 - aspect / 2) : aspect < 1.5 ? 0.02 : 0;
  say[VIEW + 3] = 0;
}

/** Tells `seen` all that is seen at a moment; `time`: where the time stands. */
export function seeWorlds(f: ShowFrame, seen: Seen, time: Box): Seen {
  const { say } = seen;
  say.fill(0);
  look(f, say);
  const total = f.left === null ? Infinity : Math.round(f.left / Math.max(f.share, 1e-9) / 1000) * 1000;
  const past = f.past;
  let gone: number;
  let n: number;
  if (f.left === null) {
    wayOf(Infinity);
    gone = f.counted ?? f.t;
    n = gone < DEW_MS ? 0 : 1 + Math.floor(gone / way.stay);
  } else {
    wayOf(past === null ? Math.max(1000, total) : LAST_TEN);
    gone = way.total - (past === null ? f.left : -past);
    if (past !== null) n = ten() + LAST.length;
    else if (f.left <= LAST_TEN) n = ten() + 10 - Math.ceil(f.left / 1000);
    else n = way.dew === 1 && gone < DEW_MS ? 0 : Math.min(ten() - 1, Math.floor(gone / way.stay) + way.dew);
  }
  const start = begins(n);
  const end = begins(n + 1);
  const next = paceInto(n + 1);
  const pace = paceInto(n);
  if (n - ten() < LAST.length && gone > end - next.before) {
    seen.from = worldOf(n);
    seen.to = worldOf(n + 1);
    hold(say, FROM, seen.from, gone - start, end - start);
    hold(say, TO, seen.to, 0, begins(n + 2) - end);
    drop(seen, gone - end, next);
  } else if (start > 0 && gone - start < pace.after) {
    seen.from = worldOf(n - 1);
    seen.to = worldOf(n);
    hold(say, FROM, seen.from, gone - begins(n - 1), start - begins(n - 1));
    hold(say, TO, seen.to, gone - start, end - start);
    drop(seen, gone - start, pace);
  } else {
    seen.from = seen.to = worldOf(n);
    hold(say, FROM, seen.from, gone - start, end - start);
  }
  say[HOW + 3] = 0.25 + (past === null ? 0 : 0.75 * smooth(unit((resting(past) - 300) / 2100)));
  const across = say[VIEW] ?? 1;
  const up = say[VIEW + 1] ?? 1;
  say[TIME] = ((time.x + time.w / 2) / f.w - 0.5) * across + (say[VIEW + 2] ?? 0);
  say[TIME + 1] = (0.5 - (time.y + time.h / 2) / f.h) * up;
  say[TIME + 2] = (time.w / f.w) * across * 0.68;
  // A number that stands alone is taller.
  const alone =
    f.left === null ? 0 : smooth(unit((LAST_TEN - f.left) / 260)) * (1 - unit(((past ?? 0) - 450) / 50));
  say[TIME + 3] = (time.h / f.h) * up * (0.86 + 0.5 * alone);
  say[NOW] = (f.t / 1000) % ROUND;
  say[NOW + 1] = up / f.h;
  // The dusk about the time goes with it, and comes again where 0:00 does.
  say[NOW + 2] =
    past === null
      ? 1
      : Math.max(1 - smooth(unit(past / 450)), f.text === '' ? 0 : smooth(unit((past - 500) / 550)));
  // The light comes up in the first moments.
  say[NOW + 3] = past === null ? 0.62 + 0.38 * smooth(unit(gone / 2600)) : 1;
  return seen;
}
