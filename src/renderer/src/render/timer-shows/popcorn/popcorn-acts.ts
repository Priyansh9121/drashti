import { type Box, END_MS, type ShowFrame } from '../frame';
import { between, type Cell, cells, chance, land, mix, settle, smooth, unit } from '../kit';
import { HILL, type Pose } from './popcorn-cast';
import { KIND, RIM, ROOM } from './popcorn-shaders';
import { type Kitchen, type Stage, type Tops, WHO } from './popcorn-stage';

/*
 * What happens in the kitchen, from the timer's clock alone (alpha.31, its timing kept in alpha.32): the bath, the tricks
 * of the last ten seconds, and the end. Everything is told in the points of the room's picture.
 */

/** Where everybody stands on a screen of this shape. */
export interface Place {
  /** The part of the picture that is seen, on which more may go on above it. */
  seen: Box;
  /** The time's box, and the one number's of the last ten seconds. */
  time: Box;
  alone: Box;
  tall: boolean;
  /** How large those on the table are. */
  size: number;
  /** The row on the table: the two who talk, then those who land there. */
  row: readonly (readonly [x: number, foot: number])[];
}

/** A leap and its fall, 0 at both ends and 1 between, `p` 0 to 1. */
export const leap = (p: number): number => (p <= 0 || p >= 1 ? 0 : 4 * p * (1 - p));
/** The squash of a landing, `ms` after it. */
const thud = (ms: number, much = 0.2): number =>
  ms < 0 || ms > 420 ? 0 : much * Math.exp(-ms / 110) * Math.cos(ms / 48) * (1 - ms / 420);

/** How tall a kernel is, and one that popped, in the points of the sheet. */
const TALL = 155;
/** Where they fly out of the pot, and where the sleeper lies. */
const MOUTH = { x: 1480, y: 330 } as const;
const BED = { x: 922, y: 1030 } as const;
/** The lid as it leans on their heads, in degrees. */
const LEANS = 22;

// ---- the pot -----------------------------------------------------------------------------------------

/** The lid now: how far open, how far from its hinge, and how much its front edge hides. One, written anew each frame. */
const lid = { open: LEANS, x: 0, y: 0, turn: 0 };
const LIDS: readonly (readonly [open: number, pose: Pose])[] = [
  [0, 'lid-00'],
  [8, 'lid-08'],
  [16, 'lid-16'],
  [23, 'lid-23'],
  [32, 'lid-32'],
];
/** The lid at any angle: the picture nearest to it, turned by what is missing; from one to the next one goes over the other. */
function drawLid(on: Stage): void {
  for (const [i, [open, pose]] of LIDS.entries()) {
    const [before, after] = [LIDS[i - 1]?.[0] ?? -Infinity, LIDS[i + 1]?.[0] ?? Infinity];
    const from = (before + open) / 2;
    const to = (after + open) / 2;
    if (lid.open < from - 0.3 || lid.open >= to + 0.3) continue;
    const there = before === -Infinity ? 1 : unit((lid.open - from + 0.3) / 0.6);
    on.lid(pose, lid.x, lid.y, (lid.open - open) * 0.0157 + lid.turn, there);
  }
}
/** How steeply its front edge rises from the hinge, and where it is at `x`. */
const steepOf = (open: number): number => 0.385 * Math.tan((open * Math.PI) / 180) * 2.36;
const edgeAt = (x: number): number => RIM[1] - steepOf(Math.max(0, lid.open)) * (1835 - x);

/** The bathers: where their heads are, and how large they are; those at the back first. */
const BATH = [
  { x: 1300, top: 326, size: 0.8 },
  { x: 1695, top: 322, size: 0.78 },
  { x: 1606, top: 340, size: 0.76 },
  { x: 1488, top: 300, size: 0.92 },
] as const;
const COOL: readonly Pose[] = ['smile', 'laugh', 'glad', 'smile', 'left', 'right', 'oh'];
/** The nearer it comes, the gladder they are, and the more of them have their dark glasses on. */
const KEEN: readonly Pose[] = ['shades', 'laugh', 'right', 'shades', 'left', 'glad'];
const WILD: readonly Pose[] = ['shades', 'laugh', 'glad', 'laugh', 'shades'];

/** Everybody in the pot. `all` gives one pose to them all, `hop` is their leap together. */
function bathe(on: Stage, t: number, heat: number, all: Pose | null, hop: number, since: number): void {
  const long = mix(4600, 1500, heat ** 2);
  for (const [i, b] of BATH.entries()) {
    const at = t + i * 1370;
    const n = Math.floor(at / long);
    const ms = at - n * long;
    const list = heat > 0.86 ? WILD : chance(n, 40 + i) < heat * 1.25 - 0.12 ? KEEN : COOL;
    let pose = all ?? list[Math.floor(chance(n, 50 + i) * list.length)] ?? 'smile';
    // A smile blinks.
    if (pose === 'smile' && at % 2300 < 130) pose = 'glad';
    // They bounce, the more the nearer it comes; and nobody's head goes through the lid.
    const dance = heat > 0.35 ? Math.abs(Math.sin(t / 210 + i * 1.1)) * 13 * between(heat, 0.35, 0.8) : 0;
    const up = b.top - dance - hop * (0.7 + 0.3 * chance(i, 3)) + 3 * Math.sin(t / 900 + i * 2);
    const top = Math.max(up, edgeAt(b.x) + 5 + 40 * unit(1 - lid.open / 7));
    const squash = (all === null ? thud(ms, 0.1) : thud(since, 0.1)) + 0.012 * Math.sin(t / 420 + i);
    const turn = 0.05 * Math.sin(t / 700 + i * 1.7) + 0.04 * (i - 1.5) * -1;
    on.put(WHO.bather + i, pose, b.x, top + TALL * b.size, b.size, turn, squash, 1, 1, 0, KIND.bathing);
  }
}
/** Steam: it rolls out where the lid is open and thins as it climbs. `half` 0 is behind the lid, 1 before it. */
function steam(on: Stage, t: number, much: number, half: number): void {
  for (let i = half; i < 12; i += 2) {
    const turn = t / 5200 + i / 12 + 0.05 * chance(i, 3);
    const age = turn - Math.floor(turn);
    const a = much * Math.min(1, age * 6) * (1 - age) ** 1.4;
    const x = 1310 + 150 * chance(i, 4) + age * (90 + 170 * chance(i, 5)) + 14 * Math.sin(t / 800 + i);
    const r = 70 + 170 * age;
    on.spot(KIND.steam, x, 330 - 400 * age ** 1.15 * (0.7 + 0.4 * chance(i, 6)), r, r * 1.25, a, i * 3.7);
  }
}
/** A pop: warm light, and crumbs that fly. */
function pop(on: Stage, x: number, y: number, size: number, ms: number, salt: number): void {
  if (ms < 0 || ms > 620) return;
  const p = ms / 620;
  on.spot(
    KIND.glow,
    x,
    y,
    size * (0.8 + settle(p)),
    size * (0.8 + settle(p)),
    0.34 * smooth(unit(ms / 70)) * (1 - p) ** 2,
  );
  on.spot(
    KIND.steam,
    x,
    y - 30 * p,
    size * (0.4 + settle(p)),
    size * (0.4 + settle(p)),
    0.4 * unit(ms / 60) * (1 - p) ** 1.5,
    salt,
  );
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * 2 * Math.PI + chance(i, salt);
    const far = size * (0.25 + 0.9 * settle(p)) * (0.7 + 0.5 * chance(i, salt + 1));
    on.put(
      WHO.crumb + i,
      PIECES[i % 8] ?? 'piece0',
      x + far * Math.cos(a),
      y + far * Math.sin(a) + size * 0.9 * p * p,
      (size / 150) * 0.36 * (1 - p * 0.7),
      a + p * 5,
      0,
      unit(ms / 60) * unit((1 - p) * 4),
      1,
      0.5,
      KIND.one,
    );
  }
}
const PIECES: readonly Pose[] = [
  'piece0',
  'piece1',
  'piece2',
  'piece3',
  'piece4',
  'piece5',
  'piece6',
  'piece7',
];

// ---- on the table ------------------------------------------------------------------------------------

/** The dark under somebody on the table, close under them and away from the window. */
function shade(on: Stage, x: number, foot: number, size: number, up = 0, a = 1): void {
  const far = unit(up / 260);
  const soft = 1 + 0.9 * far;
  on.spot(
    KIND.shade,
    x - size * 34 - up * 0.3,
    foot - 2,
    size * 104 * soft,
    size * 21 * soft,
    0.5 * a * (1 - 0.8 * far),
  );
  on.spot(KIND.shade, x - size * 4, foot - 3, size * 58 * soft, size * 13 * soft, 0.8 * a * (1 - far));
}
/** Somebody standing there. */
function stand(
  on: Stage,
  who: number,
  pose: Pose,
  x: number,
  foot: number,
  size: number,
  squash = 0,
  up = 0,
): void {
  shade(on, x, foot, size, up);
  on.put(who, pose, x, foot - up, size, 0, squash, 1, 1, 0, KIND.one);
}
/** Somebody in the air: their middle at `x`, `y`. */
function fly(
  on: Stage,
  who: number,
  pose: Pose,
  x: number,
  y: number,
  size: number,
  turn = 0,
  squash = 0,
  lit = 1,
): void {
  on.put(who, pose, x, y, size, turn, squash, 1, lit, 0.5, KIND.one);
}

/** Two who chat on the table; later their dark glasses are on, and they hop with every second. */
function talkers(on: Stage, f: ShowFrame, p: Place, heat: number, hush: boolean): void {
  const n = Math.floor(f.t / 2600);
  const ms = f.t - n * 2600;
  for (let i = 0; i < 2; i++) {
    const [x, foot] = p.row[i] ?? [0, 0];
    const talks = (n + i) % 2 === 0;
    let pose: Pose = talks ? (i === 0 ? 'right' : 'left') : n % 3 === 0 ? 'glad' : i === 0 ? 'right' : 'left';
    if (talks && ms > 700) pose = 'laugh';
    if (heat > 0.55 && chance(n, 70 + i) < heat) pose = talks ? 'shades' : 'laugh';
    if (heat >= 1) pose = i === 0 ? 'laugh' : 'shades';
    if (hush) pose = 'squeeze';
    const hop = heat >= 1 && !hush ? 26 * leap((f.since - 30 - i * 18) / 300) : 0;
    const squash =
      thud(ms, 0.08) +
      (talks ? 0.02 * Math.sin(f.t / 75) : 0.01 * Math.sin(f.t / 400)) +
      (heat >= 1 ? thud(f.since - 330 - i * 18, 0.08) : 0);
    stand(on, WHO.talker + i, pose, x, foot, p.size, hush ? 0.03 : squash, hop);
  }
}

/** The one who sleeps through it all: his breath and his bubble. `x`, `foot`: where he lies. */
function sleep(
  on: Stage,
  x: number,
  foot: number,
  size: number,
  t: number,
  bubble: number,
  hop: number,
): void {
  const breath = Math.sin(t / 620);
  if (foot === BED.y) shade(on, x + 24, foot - 2, 1.35);
  on.put(
    WHO.sleeper,
    'asleep',
    x,
    foot - hop,
    size,
    0.012 * Math.sin(t / 1240),
    -0.014 * breath,
    1,
    1,
    0,
    KIND.one,
  );
  const r = size * (19 + 20 * (0.5 + 0.5 * breath)) * bubble;
  on.spot(KIND.bubble, x + size * 22 - r * 0.45, foot - hop - size * 92 + r * 0.55, r, r, 1, r);
}

/** The time in the picture's points, one character after another. */
const digits = (f: ShowFrame, box: Box, text = f.text): Cell[] => cells({ ...f, text }, box);
/** The top of a digit where one can stand: flat ones have theirs, the others their round. */
const topX = (cell: Cell): number => cell.x + cell.w * (cell.ch === '4' ? 0.62 : cell.ch === '1' ? 0.6 : 0.5);
const topY = (cell: Cell): number => cell.y + cell.h * 0.112;
/** Those on the numbers are small: over the time there is not much room. */
const ON_TOP = 0.6;

/** Those on the numbers jump down before the last ten seconds: how far, 0 to 1. */
const leaving = (f: ShowFrame): number => (f.left === null || f.left > 10_800 ? 0 : (10_800 - f.left) / 700);
/** When the one that popped lands on the numbers, and how far it has jumped down again. */
const LANDS = 900;
const gone = (f: ShowFrame, ms: number): number =>
  ms < LANDS ? 0 : Math.max(0, (ms - LANDS - 5600) / 600, leaving(f));

/** One that popped before its time: over it goes, onto the numbers, sees what it has become, is glad, and hops off. */
function popper(on: Stage, up: Tops, f: ShowFrame, cell: Cell, ms: number): void {
  const [x, y] = [topX(cell), topY(cell)];
  const half = 74 * ON_TOP;
  if (ms < LANDS) {
    const q = ms / LANDS;
    const size = mix(0.85, ON_TOP, smooth(q));
    const at = Math.max(mix(MOUTH.y, y - half, q) - 190 * leap(q), -400);
    fly(on, WHO.popper, 'fluffy-oh', mix(MOUTH.x, x, q), at, size, -2 * Math.PI * settle(q), -0.12 * (1 - q));
    return;
  }
  const stays = ms - LANDS;
  if (stays > 6200) return;
  const off = gone(f, ms);
  if (off > 0) {
    // With one leap it is back in the bath.
    if (off >= 1) return;
    const at = mix(y - half, MOUTH.y + 90, off * off) - 190 * leap(off);
    const kind = off > 0.6 ? KIND.bathing : KIND.one;
    on.put(
      WHO.popper,
      'fluffy-glad',
      mix(x, MOUTH.x - 40, off),
      at,
      mix(ON_TOP, 0.8, off),
      2 * Math.PI * off,
      0,
      1,
      1,
      0.5,
      kind,
    );
    return;
  }
  const pose =
    stays < 2300
      ? 'fluffy-oh'
      : stays < 3300
        ? 'fluffy-right'
        : stays % 1400 < 700
          ? 'fluffy-laugh'
          : 'fluffy-glad';
  // The digit under it changes each second: it is up in the air for a moment each time.
  const hop = Number.isFinite(f.since) ? 14 * leap(f.since / 260) : 0;
  const change = stays >= 3300 ? stays - 3300 : stays >= 2300 ? stays - 2300 : stays;
  up.top(WHO.popper, pose, x, y - hop, ON_TOP, 0, thud(change, 0.18), 1);
}
/** One lies in the sun on top of the numbers, until it gets up and bounces with the others. */
function sunny(up: Tops, f: ShowFrame, heat: number, first: Cell): void {
  const shaken = Number.isFinite(f.since) && first.changed ? 18 * leap(f.since / 300) : 0;
  const rises = smooth(between(heat, 0.49, 0.51));
  const off = leaving(f);
  const bounce = rises * 10 * Math.abs(Math.sin(f.t / 210));
  // Before the last ten seconds it leaps for joy, up and out of the picture.
  if (off >= 1) return;
  const y = topY(first) - shaken - 330 * off * off + 14 * leap(off * 2);
  const x = topX(first);
  const breath = 0.014 * Math.sin(f.t / 700);
  // It sits up over a moment: from the one picture into the other, turning.
  if (rises < 0.5) up.top(WHO.sunny, 'sun', x + 8, y + 4, ON_TOP * 1.05, 0.9 * rises, breath, 1);
  else
    up.top(WHO.sunny, 'shades', x, y - bounce, ON_TOP, -0.9 * (1 - rises), breath + 0.16 * leap(off * 2), 1);
}

// ---- before the last ten seconds ---------------------------------------------------------------------

/** The bath: rounds of 12 s, of 6 in the last minute, each ending with a push at the lid. */
interface Round {
  /** Milliseconds into the round, and into its push (below 0: not yet). */
  at: number;
  push: number;
  /** One pops in this round's push; one from the round before is still about. */
  pops: boolean;
  about: boolean;
  /** How hot it is, 0 to 1. */
  heat: number;
}
/** The push: the lid rises, hangs trembling, and is slapped down at SLAP. */
const PUSH = 3500;
const POP = 1150;
const SLAP = 1750;
export function roundOf(f: ShowFrame): Round {
  const { left, t, share } = f;
  if (left === null) {
    const n = Math.floor(t / 12000);
    const at = t % 12000;
    return { at, push: at - 12000 + PUSH, pops: n % 2 === 1, about: n % 2 === 0 && n > 0, heat: 0.3 };
  }
  const long = left > 60_000 ? 12000 : 6000;
  const n = Math.ceil(left / long);
  const at = n * long - left;
  const heat = left > 60_000 ? 0.3 * (1 - share) : mix(0.35, 1, 1 - left / 60_000);
  // Paused, or drawn once: nobody hangs in the air.
  if (!Number.isFinite(f.since)) return { at: 2000, push: -1, pops: false, about: false, heat };
  const before = left + at + (long === 6000 && n === 10 ? 12000 : long);
  const pops = (k: number, l: number): boolean => l === 6000 || k % 2 === 1;
  const first = share > 0 ? left / share : left;
  const last: boolean = long === 6000 && n === 10 ? false : pops(n + 1, long);
  return { at, push: at - long + PUSH, pops: pops(n, long), about: last && before <= first, heat };
}

/** The lid before the last ten seconds: it rattles on their heads, and goes up and down with the push. */
function restless(r: Round, t: number): void {
  const beat = (t % 1500) / 230;
  const small = (1.6 + 3 * r.heat) * leap(beat);
  lid.x = lid.y = lid.turn = 0;
  // Slapped down, it is lifted again on their heads: at the end of this round's push, and in the next round's first moment.
  const after = r.push >= SLAP ? r.push - SLAP : -1;
  if (r.push < 0) lid.open = LEANS + small;
  else if (after < 0) {
    const down = unit((r.push - SLAP + 130) / 130) ** 2;
    const rise = smooth(unit(r.push / 900)) * 8 + (r.pops ? 13 * leap((r.push - POP) / 700) : 0);
    const shake = Math.sin(r.push / 24) * 0.7 * unit(r.push / 500);
    lid.open = mix(LEANS + small * unit(1 - r.push / 200) + rise + shake, 1, down);
    lid.y = r.pops ? -26 * leap((r.push - POP) / 700) * (1 - down) : 0;
  } else lid.open = mix(1 + 3.4 * leap(after / 190), LEANS, smooth(unit((after - 420) / 700)));
}

function bath(on: Stage, up: Tops, f: ShowFrame, p: Place, now: Kitchen): void {
  const { t } = f;
  const r = roundOf(f);
  restless(r, t);
  now.heat = r.heat;
  const slapped = r.push - SLAP;
  const all: Pose | null =
    r.push > 0 && r.push < SLAP ? 'oh' : slapped >= 0 && slapped < 1700 ? 'laugh' : null;
  steam(on, t, 0.8 + 0.2 * r.heat, 0);
  drawLid(on);
  bathe(on, t, r.heat, all, 26 * smooth(unit(r.push / 700)), all === 'oh' ? r.push : slapped);
  steam(on, t, 0.55 + 0.25 * r.heat, 1);
  const own = digits(f, p.time);
  // The one that pops goes up out of the pot, over the top, and down onto the numbers.
  const last = own[own.length - 1];
  const out = r.about ? r.at + PUSH - POP : r.pops ? r.push - POP : -1;
  if (r.pops) pop(on, MOUTH.x - 60, MOUTH.y - 40, 150, r.push - POP, 5);
  if (last && out >= 0) popper(on, up, f, last, out);
  const [first] = own;
  if (first) sunny(up, f, r.heat, first);
  talkers(on, f, p, r.heat, false);
  sleep(on, BED.x, BED.y, 1, t, 1, 12 * leap((slapped - 40) / 300));
}

// ---- the last ten seconds ----------------------------------------------------------------------------

/** It stands in the row from then on, and hops with each second: they count along. */
function counting(
  on: Stage,
  f: ShowFrame,
  p: Place,
  who: number,
  spot: number,
  kin: string,
  since: number,
): void {
  const hush = f.left !== null && f.left <= 1000;
  const hop = hush ? 0 : 28 * leap((f.since - 30 - spot * 18) / 300);
  const [x, foot] = p.row[spot] ?? [0, 0];
  const pose = (hush ? `${kin}-oh` : hop > 0 ? `${kin}-glad` : `${kin}-laugh`) as Pose;
  const squash = thud(since, 0.24) + (hop > 0 ? -0.04 : thud(f.since - 330 - spot * 18, 0.08));
  stand(on, WHO.trick + who, pose, x, foot, p.size, squash, hop);
}
/** From the pot to a place in the row, over a height, in `long` ms: then it stands there. `past`: how soon it is over there. */
function toRow(
  on: Stage,
  f: ShowFrame,
  p: Place,
  ms: number,
  who: number,
  spot: number,
  long: number,
  high: number,
  kin: string,
  turns: number,
  large = 0,
  past = 1,
): void {
  const q = ms / long;
  if (q >= 1) {
    counting(on, f, p, who, spot, kin, ms - long);
    return;
  }
  const [x, foot] = p.row[spot] ?? [0, 0];
  const half = 72 * p.size;
  const y = mix(MOUTH.y, foot - half, q ** 1.4) - high * leap(q);
  const at = mix(MOUTH.x, x, unit(q / past));
  if (q > 0.6) shade(on, x, foot, p.size, foot - half - y, between(q, 0.6, 0.8));
  fly(
    on,
    WHO.trick + who,
    `${kin}-laugh` as Pose,
    at,
    y,
    p.size * (1 + large * leap(q)),
    -turns * 2 * Math.PI * q,
    -0.16 * (1 - q) ** 3,
  );
}

/** How far somebody's head has the lid up at 4, `ms` after it began. */
const peeped = (ms: number): number =>
  ms > 800 ? 0 : ms < 700 ? settle(ms / 160) : 1 - unit((ms - 700) / 90) ** 2;

/** One trick with each number, `ms` after its second began; `digit` is where that number stands. */
function trick(on: Stage, up: Tops, f: ShowFrame, p: Place, n: number, ms: number, digit: Cell): void {
  if (ms < 0) return;
  const who = WHO.trick + n;
  if (n === 10) toRow(on, f, p, ms, n, 2, 900, 170, 'fluffy', 0, 0.75);
  // Three somersaults, over the number and down on its far side.
  else if (n === 9) toRow(on, f, p, ms, n, 3, 1050, p.tall ? 420 : 900, 'third', 3, 0, p.tall ? 1 : 0.62);
  // A bouncing ball, along the table.
  else if (n === 2) {
    const q = ms / 420;
    const [x, foot] = p.row[7] ?? [0, 0];
    if (q < 1) toRow(on, f, p, ms, n, 6, 420, 120, 'second', 1);
    else if (ms < 840) {
      const [from, low] = p.row[6] ?? [0, 0];
      const b = (ms - 420) / 420;
      const y = mix(low, foot, b) - 72 * p.size - 150 * leap(b);
      shade(on, mix(from, x, b), foot, p.size, 150 * leap(b));
      fly(on, who, 'second-laugh', mix(from, x, b), y, p.size, 2 * Math.PI * b, thud(ms - 420, 0.25));
    } else counting(on, f, p, n, 7, 'second', ms - 840);
  } else if (n === 8) {
    // Down it comes under a dome of popcorn, in no hurry, and sits down on the sleeper's cap: he sleeps on.
    const size = 0.72;
    const seat = { x: BED.x + 88, y: BED.y - 283 };
    const [hx, hy] = [1190, 60];
    if (ms < 380) {
      const q = settle(ms / 380);
      fly(on, who, 'fluffy-oh', mix(MOUTH.x, hx, q), mix(MOUTH.y, hy, q), size, 0, -0.14 * (1 - q));
      return;
    }
    const q = unit((ms - 380) / 2320);
    if (q < 1) {
      const swing = Math.sin(ms / 420) * 0.2 * between(ms, 2700, 2100);
      const x = mix(hx, seat.x, smooth(q)) + Math.sin(ms / 420) * 26 * (1 - q);
      const y = mix(hy, seat.y - 52, q ** 1.3);
      const open = land(unit((ms - 380) / 300));
      const far = 112;
      const [cx, cy] = [x + Math.sin(swing) * far, y - Math.cos(swing) * far];
      fly(on, WHO.canopy, 'canopy', cx, cy, 0.78 * open, swing);
      fly(on, who, q > 0.8 ? 'fluffy-glad' : 'fluffy-laugh', x, y, size, swing);
      return;
    }
    const hush = f.left !== null && f.left <= 1000;
    const hop = hush ? 0 : 20 * leap(f.since / 280);
    // The dome falls apart behind him, piece by piece.
    const fall = ms - 2700;
    if (fall < 700)
      for (let i = 0; i < 5; i++) {
        const b = fall / 700;
        const x = seat.x + (i - 2) * 46 * (1 + 1.6 * b);
        on.put(
          WHO.brim + 20 + i,
          PIECES[i] ?? 'piece0',
          x,
          seat.y - 160 + 20 * Math.abs(i - 2) + 420 * b * b - 60 * b,
          0.42,
          i + b * 3,
          0,
          1 - between(b, 0.7, 1),
          1,
          0.5,
          KIND.one,
        );
      }
    on.put(
      who,
      hush ? 'fluffy-oh' : hop > 0 ? 'fluffy-glad' : 'fluffy-laugh',
      seat.x,
      seat.y - hop + 6,
      size,
      0,
      thud(fall, 0.22) + thud(f.since - 290, 0.08),
      1,
      1,
      0,
      KIND.one,
    );
  } else if (n === 7) {
    // It lands on the flat of the 7 and bows; the 6 is round, and down it slides.
    const [x, y] = [digit.x + digit.w * 0.5, topY(digit)];
    const half = 74 * ON_TOP;
    if (ms < 420) {
      const q = ms / 420;
      fly(
        on,
        who,
        'fluffy-laugh',
        mix(MOUTH.x, x, q),
        mix(MOUTH.y, y - half, q) - 70 * leap(q),
        mix(p.size, ON_TOP, q),
        -0.5 * leap(q),
      );
    } else if (ms < 1000) {
      const pose = ms < 540 || ms > 900 ? 'fluffy-laugh' : 'fluffy-bow';
      up.top(who, pose, x, y, ON_TOP, 0, thud(ms - 420, 0.24), 1);
    } else if (ms < 1700) {
      const q = (ms - 1000) / 700;
      const [rx, foot] = p.row[4] ?? [0, 0];
      const slide = digit.x + digit.w * mix(0.5, 1.24, Math.sin(Math.min(1, q * 1.9) * 1.57));
      const size = mix(ON_TOP, p.size, q);
      const at = mix(slide, rx, smooth(between(q, 0.45, 1)));
      const high = mix(y, foot, q ** 2.1);
      if (q < 0.3) up.top(who, 'fluffy-oh', at, high, size, 0.5 * Math.sin(q * Math.PI), 0, 1);
      else fly(on, who, 'fluffy-oh', at, high - size * 74, size, 0.5 * Math.sin(q * Math.PI));
    } else counting(on, f, p, n, 4, 'fluffy', ms - 1700);
  } else if (n === 6) {
    // Two at once, and they bump into each other in the air.
    const q = ms / 1050;
    const mid = p.tall ? 1100 : 1010;
    const high = p.tall ? 40 : 190;
    for (let s = -1; s < 2; s += 2) {
      const spot = s < 0 ? 5 : 6;
      const [kin, one] = s < 0 ? (['second', n] as const) : (['third', 1] as const);
      if (q >= 1) {
        counting(on, f, p, one, spot, kin, ms - 1050);
        continue;
      }
      const [x, foot] = p.row[spot] ?? [0, 0];
      const meet = mid + s * 62 * p.size;
      const [a, b] = [unit(q / 0.42), unit((q - 0.42) / 0.58)];
      const at = mix(mix(MOUTH.x, meet, settle(a)), x, b);
      const y = b > 0 ? mix(high, foot - 72 * p.size, b ** 2) : mix(MOUTH.y, high, settle(a));
      if (b > 0.5) shade(on, x, foot, p.size, foot - y, between(b, 0.5, 0.8));
      fly(
        on,
        WHO.trick + one,
        `${kin}-${b > 0 && b < 0.4 ? 'oh' : 'laugh'}` as Pose,
        at,
        y,
        p.size,
        s * (0.22 * (1 - b) + 2 * Math.PI * smooth(b)),
        thud(ms - 440, 0.16),
      );
    }
    pop(on, mid, high, 80, ms - 440, 6);
  } else if (n === 5) {
    // One swims home, past behind the number, in no hurry.
    const q = ms / 2300;
    if (q >= 1) return;
    const x = mix(MOUTH.x - 60, p.seen.x - 160, q);
    const y = mix(MOUTH.y - 90, digit.y + digit.h * 0.52, smooth(unit(q * 2))) + Math.sin(ms / 170) * 12;
    fly(on, who, 'fluffy-swim', x, y, 0.95, 0.16 * Math.sin(ms / 170), 0.07 * Math.sin(ms / 120));
  } else if (n === 4) {
    // The lid itself goes up on somebody's head: he looks left, he looks right, and it is slapped down.
    if (ms > 900) return;
    const far = peeped(ms);
    const squash = ms > 700 ? 0.2 * unit((ms - 700) / 80) : thud(ms - 480, 0.08);
    on.put(who, ms < 480 ? 'left' : 'right', 1500, 520 - 150 * far, 1.18, 0, squash, 1, 1, 0, KIND.bathing);
  } else if (n === 3) {
    // Straight at the audience, and flat on the glass between us; then it slides down it.
    const at = { x: p.tall ? 1330 : 1420, y: 470 };
    if (ms < 260) {
      const q = (ms / 260) ** 1.6;
      fly(on, who, 'splat', mix(MOUTH.x, at.x, q), mix(MOUTH.y, at.y, q), mix(0.28, 1.5, q), 0.5 * (1 - q));
      return;
    }
    if (ms > 2300) return;
    const slide = 1000 * unit((ms - 900) / 1400) ** 1.8;
    const s = thud(ms - 260, 0.22);
    on.put(
      who,
      'splat',
      at.x + 4 * Math.sin(ms / 260),
      at.y + slide,
      1.5,
      0.05 * Math.sin(ms / 500),
      s + 0.1 * unit(slide / 1000),
      1,
      1,
      0.5,
      KIND.one,
    );
  }
}

/** The lid in the last ten seconds: thrown open for each trick, held down with all its might at the last. */
function lidOf(second: number, ms: number): void {
  lid.x = lid.y = lid.turn = 0;
  if (second === 4) {
    lid.open =
      mix(ms > 700 ? 1 + 21 * smooth(unit((ms - 860) / 140)) : LEANS, 36, peeped(ms)) +
      (ms < 700 ? 1.2 * Math.sin(ms / 70) : 0);
    lid.y = -44 * peeped(ms);
  } else if (second === 1) {
    lid.open = mix(LEANS, 0.4, unit(ms / 130) ** 2) + Math.abs(Math.sin(ms / 23)) * 1.5 * unit(ms / 500);
    lid.x = Math.sin(ms / 31) * 2.4 * unit(ms / 400);
  } else {
    lid.open = LEANS + 19 * leap(ms / 560) + 4 * leap((ms - 560) / 200);
    lid.y = -30 * leap(ms / 560);
  }
}

function lastTen(on: Stage, up: Tops, f: ShowFrame, p: Place, now: Kitchen, second: number): void {
  const { t, since } = f;
  const left = f.left ?? 0;
  const ms = Number.isFinite(since) ? second * 1000 - left : 900;
  const own = digits(f, p.alone, String(second));
  const digit = own[own.length - 1];
  if (!digit) return;
  const hush = second === 1;
  const act = (n: number): void => {
    const age = n * 1000 - left;
    if (age >= 0) trick(on, up, f, p, n, Number.isFinite(since) ? age : Math.max(age, 3000), digit);
  };
  now.heat = 1;
  // The one who swims by is behind them all.
  act(5);
  lidOf(second, ms);
  steam(on, t, 1, 0);
  drawLid(on);
  if (second !== 4) bathe(on, t, 0.95, null, hush ? 0 : 20 * leap(ms / 330), ms);
  else {
    bathe(on, t, 0.95, null, 0, ms);
    act(4);
  }
  steam(on, t, 0.85, 1);
  if (hush)
    // It hisses out on both sides, all the while it is held down.
    for (let i = 0; i < 8; i++) {
      const turn = t / 620 + i / 8;
      const age = turn - Math.floor(turn);
      const side = i % 2 === 0 ? -1 : 1;
      const r = 26 + 90 * age;
      on.spot(
        KIND.steam,
        RIM[0] + side * (285 + 150 * settle(age)),
        372 - 70 * age,
        r * 1.3,
        r,
        0.7 * unit(ms / 300) * unit(age * 8) * (1 - age),
        i * 2.3,
      );
    }
  if (!hush && second !== 4) pop(on, MOUTH.x - 60, MOUTH.y - 40, 150, ms, second);
  talkers(on, f, p, 1, hush);
  act(10);
  act(9);
  act(6);
  sleep(
    on,
    BED.x,
    BED.y,
    1,
    t,
    hush ? 1 + 0.9 * smooth(unit(ms / 900)) : 1,
    hush ? 0 : 7 * leap((ms - 60) / 240),
  );
  act(7);
  act(8);
  act(2);
  act(3);
}

// ---- zero --------------------------------------------------------------------------------------------

/** The heap's upper edge at `x`. */
const hill = (x: number): number => {
  const at = unit(x / ROOM[0]) * (HILL.length - 1);
  const i = Math.floor(at);
  return mix(HILL[i] ?? 840, HILL[i + 1] ?? HILL[i] ?? 840, at - i);
};
/** How far the heap has welled up, and how far it is still below its place at `x`; as the shader has it (popcorn-shaders.ts). */
const grownAt = (past: number): number => between(past, 250, 1900);
function sunkAt(x: number, grown: number): number {
  const late = Math.abs(x - 1300) / 2600 + 0.1 * Math.sin(x * 0.011) + 0.05 * Math.sin(x * 0.027 + 2);
  return 380 * (1 - unit(1.6 * grown - 0.6 * late)) ** 2;
}
/** Pieces that hop on the heap as it rises, and come to rest in it. */
function tumble(on: Stage, past: number): void {
  const grown = grownAt(past);
  for (let i = 0; i < 26; i++) {
    const x = ROOM[0] * ((i + 0.2 + 0.6 * chance(i, 41)) / 26);
    const down = sunkAt(x, grown);
    const calm = between(past, 1500 + 500 * chance(i, 44), 2300 + 500 * chance(i, 44));
    const beat = past / (260 + 140 * chance(i, 42)) + chance(i, 43);
    const hop = 46 * leap(beat - Math.floor(beat)) * (1 - calm);
    const turn = chance(i, 45) * 6 + 1.4 * Math.sin(past / 300 + i) * (1 - calm);
    on.put(
      WHO.piece + FLYING + i,
      PIECES[(i * 5) % 8] ?? 'piece0',
      x,
      hill(x) + 26 + down - hop + 14 * calm,
      0.76,
      turn,
      0,
      smooth(unit((past - 300) / 200)) * (1 - calm),
      0.94,
      0.5,
      KIND.one,
    );
  }
}
/** Those who look out of the heap: where, and when. */
const HEADS = [
  { x: 330, at: 1200, kin: 'fluffy' },
  { x: 590, at: 1320, kin: 'third' },
  { x: 850, at: 1460, kin: 'second' },
  { x: 1440, at: 1260, kin: 'third' },
  { x: 1660, at: 1380, kin: 'fluffy' },
  { x: 1890, at: 1540, kin: 'second' },
] as const;
/** The last one: where the heap has lifted him, when he wakes, and when he pops. */
const LATE = 1160;
const WAKES = 2080;
const POPS = 2480;
/** How many fly, and how many of them go by near to us. */
const FLYING = 104;

/** The fountain at one moment: each piece thrown up from the pot by the same law; `near`: those that go by before us. */
function fountain(on: Stage, p: Place, past: number, part: 0 | 1 | 2, calm: boolean): void {
  for (let i = 0; i < FLYING; i++) {
    const near = i % 15 === 0;
    if ((near ? 2 : i % 5 < 3 ? 0 : 1) !== part || (near && calm)) continue;
    const age = (past - 1250 * chance(i, 21) ** 1.5) / 1000;
    if (age <= 0 || age > 2.4) continue;
    const c = chance(i, 23);
    // The near ones go by at the right, where no number stands.
    const reach = near ? mix(0.08, 0.36, c) : mix(-0.86, 0.42, c);
    const size = near ? mix(1.5, 2.5, chance(i, 25)) : mix(0.3, 0.78, chance(i, 25) ** 1.3);
    const top = near ? mix(80, 300, chance(i, 24)) : mix(p.tall ? 30 : -60, 260, chance(i, 24));
    // Up to its height and down again: the time to the top follows from it.
    const pull = 3000;
    const rise = Math.sqrt((2 * Math.max(1, MOUTH.y - top)) / pull);
    const y = top + (pull * (age - rise) ** 2) / 2;
    const x = MOUTH.x + reach * 1500 * (1 - Math.exp(-1.5 * age)) * 1.28;
    const lands = hill(x) + (part === 0 ? 40 : 90 + 130 * chance(i, 28));
    const there = near ? 1 - between(y, 1150, 1300) : age < rise ? 1 : 1 - between(y, lands - 10, lands + 30);
    const spin = chance(i, 26) * 6 + age * mix(-6, 6, chance(i, 27));
    on.put(
      WHO.piece + i,
      PIECES[i % 8] ?? 'piece0',
      x,
      y,
      size * unit(age * (near ? 3 : 8)),
      spin,
      0,
      there,
      near ? 0.86 : 1,
      0.5,
      near ? KIND.soft : KIND.one,
    );
  }
}

function ending(on: Stage, f: ShowFrame, p: Place, now: Kitchen, past: number): void {
  const { t } = f;
  const calm = f.message || f.text === '';
  now.heat = 1 - 0.6 * smooth(unit(past / 900));
  now.fire = 1 - smooth(unit((past - 80) / 520));
  now.hides = 0;
  now.grown = grownAt(past);
  steam(on, t, 0.5 * (1 - 0.7 * unit(past / 2000)), 0);
  // The pot is full to its brim, and over it.
  for (let i = 0; i < 9; i++) {
    const grown = settle(unit((past - 20 - 45 * chance(i, 31)) / 300));
    const x = RIM[0] + (i - 4) * 58 + 16 * (chance(i, 32) - 0.5);
    const y = 372 - 22 * (1 - ((i - 4) / 4.6) ** 2) + 130 * (1 - grown);
    on.put(WHO.brim + i, PIECES[(i * 3) % 8] ?? 'piece0', x, y, 0.8, i * 1.3, 0, 1, 1, 0.5, KIND.bathing);
  }
  fountain(on, p, past, 0, calm);
  pop(on, MOUTH.x, MOUTH.y, 320, past * 0.8, 90);
  // Those in the row leap for joy, the two who only talked pop at last, and the popcorn rises over their heads.
  if (past < 1700)
    for (let i = 0; i < 8; i++) {
      const [x, foot] = p.row[i] ?? [0, 0];
      const pops = i < 2 ? 90 + 130 * i : 0;
      const up = (i < 2 ? 170 : 100) * leap((past - 20 * i - pops) / 520);
      const sunk = 260 * smooth(between(past, 700, 1500));
      if (i < 2) pop(on, x, foot - 80, 90, past - pops, 80 + i);
      const kin = i % 3 === 0 ? 'third' : i % 3 === 1 ? 'fluffy' : 'second';
      const pose = (past < pops ? 'squeeze' : up > 0 ? `${kin}-laugh` : `${kin}-glad`) as Pose;
      on.put(
        ROW[i] ?? 0,
        pose,
        x,
        foot - up + sunk,
        p.size,
        0,
        thud(past - 520 - 20 * i - pops, 0.18),
        1,
        1,
        0,
        KIND.one,
      );
    }
  // Out they come from behind it, one after another, and look about; then all at the last one.
  for (const [i, one] of HEADS.entries()) {
    if (past < one.at) continue;
    const out = land(unit((past - one.at) / 340));
    const looks = past > WAKES + 60 + i * 30;
    const pose = (
      past > POPS + 260
        ? `${one.kin}-glad`
        : looks
          ? one.x > LATE
            ? 'fluffy-left'
            : 'fluffy-right'
          : `${one.kin}-${i % 2 === 0 ? 'laugh' : 'oh'}`
    ) as Pose;
    const squash = thud(past - WAKES - 60 - i * 30, 0.1) + 0.012 * Math.sin(t / 380 + i);
    on.put(
      WHO.head + i,
      pose,
      one.x,
      hill(one.x) + 14 + 150 * (1 - out),
      1.16,
      0.05 * Math.sin(t / 500 + i * 2),
      squash,
      1,
      1,
      0,
      KIND.one,
    );
  }
  // The one who slept: the heap has lifted him up, bubble and all. He wakes; he sees them look; pop.
  const x = mix(BED.x, LATE - 30, smooth(between(past, 520, 1750)));
  const foot = Math.min(BED.y, hill(x + 40) + sunkAt(x, now.grown) + 12);
  if (past < 700) {
    const q = past / 700;
    fly(
      on,
      WHO.trick + 8,
      'fluffy-laugh',
      BED.x + 88 - 190 * q,
      BED.y - 330 - 190 * leap(q) + 330 * q ** 2.2,
      0.72,
      -2.4 * q,
    );
  }
  if (past < WAKES) sleep(on, x, foot, 1, t, mix(0.35, 1.25, unit(past / 1200)), 0);
  else if (past < POPS) {
    const ms = past - WAKES;
    on.put(
      WHO.sleeper,
      'woken',
      x + (ms > 300 ? Math.sin(ms / 14) * 2 : 0),
      foot,
      1,
      0,
      thud(ms, -0.12),
      1,
      1,
      0,
      KIND.one,
    );
  } else {
    const ms = past - POPS;
    const high = (calm ? 24 : 70) * leap(ms / 420);
    const squash = ms < 420 ? -0.08 * (1 - ms / 420) : thud(ms - 420, 0.16);
    on.put(
      WHO.sleeper,
      ms < 400 ? 'late-oh' : 'late-glad',
      x + 40,
      foot - high,
      1.06,
      0,
      squash,
      1,
      1,
      0,
      KIND.one,
    );
    pop(on, x + 40, foot - 120, calm ? 110 : 150, ms, 77);
  }
  on.heap(p.seen, unit((past - 200) / 60));
  tumble(on, past);
  fountain(on, p, past, 1, calm);
  // Those nearest to us go by last, soft and large; and the lid is gone through the roof.
  if (past < 900) {
    const q = past / 900;
    lid.open = mix(2, 34, settle(past / 170));
    lid.x = -40 * q;
    lid.y = (p.tall ? -1700 : -900) * q ** 0.85;
    lid.turn = 0.9 * q;
    drawLid(on);
  }
  fountain(on, p, past, 2, calm);
}
/** Who stands where in the row, by their numbers. */
const ROW = [10, 11, 30, 29, 27, 26, 21, 22] as const;

/** All of one moment, onto the stage; and what the kitchen as a whole is like then. */
export function play(on: Stage, up: Tops, f: ShowFrame, p: Place, now: Kitchen): void {
  const second =
    f.left !== null && f.left > 0 && f.left <= 10_000 && f.text !== '' ? Math.ceil(f.left / 1000) : null;
  now.seen = p.seen;
  // The dusk is as wide as a time of four characters, whatever stands there.
  const wide = Math.min(p.time.w, p.time.h * 2.3);
  now.time = { ...p.time, x: p.time.x + (p.time.w - wide) / 2, w: wide };
  now.seconds = (f.t % 600_000) / 1000;
  now.fire = 1;
  now.dusk = 0.5;
  now.hides = 1;
  now.grown = 0;
  if (f.past !== null) ending(on, f, p, now, Math.min(f.past, END_MS));
  else if (second !== null) lastTen(on, up, f, p, now, second);
  else bath(on, up, f, p, now);
  now.steep = steepOf(Math.max(0, lid.open)) - lid.y / 600;
}
