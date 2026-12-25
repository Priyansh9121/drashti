import { type Chip, onChip, type Paint } from '../parts/chip';
import { BEADS, formOf, runsTo } from '../parts/forms';
import { type Box, type DrawShow, END_MS, type ShowFrame } from '../frame';
import { between, type Cell, cells, chance, labelled, lastSecond, mix, smooth, stoodFor, unit } from '../kit';
import { throwsBack } from '../others/matter';
import { DROPS, FOOT, GLASS, METAL, studioPicture } from './mercury-metal';
import {
  alone,
  type End,
  endOf,
  footOf,
  HOME_MS,
  lying,
  mercuryPlain,
  type Sent,
  sentBy,
} from './mercury-plain';

/*
 * Mercury (alpha.31): the numbers are liquid metal on black glass, round and bright, with a photographer's studio in
 * them. A digit lets go and runs through thin necks into the next one, while drops of it run along the glass into the
 * number beside it. More drops lie about there, and as the time goes they run home one after another. In the last ten
 * seconds a ring goes through the metal with each; at zero all of it draws together to one ball, which hangs, turns,
 * falls, and spreads along the glass to one still, bright line.
 */

const TAU = 2 * Math.PI;
/** A digit runs into the next one for so long. */
const RUN_MS = 460;
/** Digits that have risen less than this from the line at the end are not there yet. */
const STANDS = 0.02;
/** Drops that leave it for the air, and come back. */
const STRAYS = 2;
/** More than any stroke holds: a character that has run off so much is gone. */
const EMPTY = 0.0125;
/** How softly the metal runs together while a digit does. */
const NECK = 0.0075;

/** A character of the metal: from which other one it came, how long ago, and what runs to it and from it on the glass. */
interface Part {
  cell: Cell;
  was: string;
  since: number;
  sent: readonly Sent[];
  /** How far it has risen from the glass. */
  rises?: number;
}

const drops = new Float32Array(3 * DROPS);
let many = 0;
const drop = (x: number, y: number, r: number, less = 0): void => {
  if (r > 0 && many < DROPS) drops.set([x, y, r * r - less], 3 * many++);
};
/** The drops one character runs into the other in, `p` of the way, `thin` so much less, and the few that stray. */
function runs(
  f: ShowFrame,
  { cell: { ch }, was, since }: Part,
  p: number,
  thin: number,
  strays: number,
  salt: number,
): void {
  const from = formOf(f, was).beads;
  const to = runsTo(f, was, ch);
  const [a, b] = [from, to].map(
    (of) => (i: number) => [of[3 * i] ?? 0, of[3 * i + 1] ?? 0, of[3 * i + 2] ?? 0] as const,
  );
  if (!a || !b) return;
  for (let i = 0; i < BEADS; i++) {
    const late = 0.16 * chance(i, 11);
    const e = smooth(between(p, late, late + 0.62));
    const [ax, ay, ar] = a(i);
    const [bx, by, br] = b(i);
    // Out of its way a little, as a string is plucked.
    const out = Math.sin(Math.PI * e) * 0.3 * (chance(i, 12) - 0.5);
    const r = mix(ar, br, e) * (1 - 0.12 * Math.sin(Math.PI * e)) * (1 - smooth(between(p, 0.8, 1)));
    drop(mix(ax, bx, e) - (by - ay) * out, mix(ay, by, e) + (bx - ax) * out, r - 0.002, thin);
  }
  for (let i = 0; i < strays; i++) {
    const own = i + 7 * salt;
    const [ax, ay] = a(Math.floor(chance(own, 14) * BEADS));
    const [bx, by] = b(Math.floor(chance(own, 13) * BEADS));
    const q = between(since, 70 + 60 * i, HOME_MS - 90 * i);
    const turn = Math.atan2(ay - 0.5, ax - 0.31) + 0.8 * (chance(own, 15) - 0.5);
    const far = Math.sin(Math.PI * q ** 0.8) * mix(0.2, 0.36, chance(own, 16));
    const e = smooth(q);
    drop(
      mix(ax, bx, e) + far * Math.cos(turn),
      // Never down into the glass, nor up into a label.
      Math.min(0.88, Math.max(labelled(f) ? 0.08 : -0.16, mix(ay, by, e) + far * Math.sin(turn))),
      mix(0.012, 0.026, chance(own, 17)) * Math.min(1, 6 * Math.min(q, 1 - q)),
    );
  }
}

/** The room round a digit's place that its metal and its light may need. */
const about = ({ x, y, w, h }: Box, room: number): Box => ({
  x: x - room * h,
  y: y - room * h,
  w: w + 2 * room * h,
  h: h + 2 * room * h,
});

/** Draws what was set over its place, and mirrored in the glass from `foot` down. */
function both(on: Paint, f: ShowFrame, place: Box, foot: number, mirrors: number): void {
  on.set('uGlass', 0, 0);
  on.over({ ...place, h: Math.min(place.h, foot - place.y) });
  if (mirrors <= 0) return;
  on.set('uGlass', foot, mirrors);
  on.over({ x: place.x, y: foot, w: place.w, h: Math.min(foot - place.y, 0.34 * f.h) });
}

const setForm = (chip: Chip, f: ShowFrame, at: number, ch: string): void => {
  chip.picture(at, `${f.font} ${ch}`, () => formOf(f, ch));
};
function part(chip: Chip, on: Paint, f: ShowFrame, one: Part, salt: number, line?: End): void {
  const { cell, was, since, sent, rises = 1 } = one;
  const { x, y, h } = cell;
  const runsOver = was !== '' && was !== cell.ch && since < HOME_MS;
  const p = runsOver ? unit(since / RUN_MS) : 1;
  const running = p < 1;
  many = 0;
  // The softer it all runs together, the more it would swell: so much less there is of each.
  const soft = Math.sin(Math.PI * p) ** 0.7;
  const neck = mix(line ? 0.0013 : 0.0008, NECK, soft);
  const thin = running ? 1.1 * neck * soft : 0;
  if (runsOver) runs(f, one, p, thin, line ? 0 : STRAYS, salt);
  const place = about(cell, runsOver ? 0.42 : 0.15);
  if (line) [place.x, place.w] = [x, cell.w];
  let gulps = 0;
  for (const { x: at, r, e, by } of sent)
    if (by === cell) {
      drop((at - x) / h, FOOT - r / h, r / h);
      const [from, to] = [Math.min(place.x, at - 2 * r), Math.max(place.x + place.w, at + 2 * r)];
      [place.x, place.w] = [from, to - from];
      // It swells a little as they run into it.
      if (!running) gulps += smooth(between(e, 0.86, 1)) * Math.min(1, (6 * r) / h);
    }
  if (many > 0) on.list('uDrops[0]', 3, drops);
  if (running) setForm(chip, f, 2, was);
  setForm(chip, f, 1, cell.ch);
  on.set('uCell', x, y, h);
  on.set('uHas', 1, running ? 1 : 0, many);
  on.set(
    'uLess',
    EMPTY * Math.max(0.3 * (1 - unit(rises)), 1 - smooth(between(p, 0.12, 0.84))) - 0.0009 * gulps + thin,
    EMPTY * smooth(between(p, 0, 0.66)) + thin,
  );
  on.set('uRise', rises);
  on.set('uNeck', neck);
  if (line) on.set('uBall', (line.middle.x - x) / h, (line.middle.y - y) / h, line.wide / h, line.high / h);
  both(on, f, place, footOf(cell), 0.5);
}

/** What all of the metal in a frame shares. */
function studio(chip: Chip, f: ShowFrame, spin = 0): Paint {
  const on = chip.with('mercury', METAL);
  chip.picture(0, 'studio', studioPicture);
  const turn = (ms: number, by = 0): number => (((f.t % ms) / ms) * TAU + by) % TAU;
  const round = spin + 0.16 * Math.sin(turn(17_000)) + 0.07 * Math.sin(turn(29_000, 1));
  on.set('uSpin', Math.cos(round), Math.sin(round));
  on.set('uSway', turn(7300), turn(9100, 2), turn(8300, 4), turn(11_900, 1));
  on.set('uLive', 0.075);
  on.set('uMetal', ...throwsBack(f));
  on.set('uGlow', 0.05, 0.045, 0.036);
  on.set('uBall', 0, 0, 0, 0);
  on.set('uRing', 0, 0, 0, 0);
  on.set('uRise', 1);
  on.set('uNeck', 0.0009);
  return on;
}

/** The drops that lie about on the glass. */
function around(on: Paint, f: ShowFrame, foot: number, row: readonly Cell[]): void {
  on.set('uHas', 0, 0, 0);
  for (const { x, y, r, wide } of lying(f, foot, row)) {
    on.set('uCell', x, y - 0.84 * r, r);
    on.set('uBall', 0, 0, wide, 0.86);
    both(on, f, { x: x - 1.8 * r, y: y - 2.2 * r, w: 3.6 * r, h: 2.2 * r }, y, 0.45);
  }
  on.set('uBall', 0, 0, 0, 0);
}

function ground(chip: Chip, f: ShowFrame, foot: number, line?: End): void {
  const on = chip.with('mercury glass', GLASS);
  on.set('uFloor', foot / f.h, 0.05, line ? 1 - 0.9 * line.lit : 1);
  if (line) on.set('uLine', line.middle.x / f.h, line.wide / f.h, line.lit);
  else on.set('uLine', 0, 0, 0);
  on.over({ x: 0, y: 0, w: f.w, h: f.h });
}

/** Zero: the last number, the ball, the line of metal, and the time that rises from it. */
const end = (ctx: CanvasRenderingContext2D, f: ShowFrame, past: number, own: End): boolean =>
  onChip(ctx, f.w, f.h, (chip) => {
    const { cell, foot, middle, wide, high, t, gathers, lit } = own;
    ground(chip, f, foot, own);
    const on = studio(chip, f, TAU * smooth(between(t, 300, 1560)));
    const { x, y, h } = cell;
    on.set('uCell', x, y, h);
    on.set('uBall', (middle.x - x) / h, (middle.y - y) / h, wide / h, high / h);
    const dim = 1 - lit;
    on.set('uGlow', 0.05 * dim, 0.045 * dim, 0.036 * dim);
    many = 0;
    if (gathers < 1) {
      const { beads } = formOf(f, '1');
      const [to, down] = [(middle.x - x) / h, (middle.y - y) / h];
      for (let i = 0; i < BEADS; i++) {
        const [ax = 0, ay = 0, ar = 0] = beads.subarray(3 * i, 3 * i + 3);
        const e = smooth(between(gathers, 0.2 * chance(i, 31), 0.75 + 0.2 * chance(i, 32)));
        drop(mix(ax, to, e), mix(ay, down, e), ar * (1 - 0.5 * smooth(gathers)));
      }
      on.list('uDrops[0]', 3, drops);
      setForm(chip, f, 1, '1');
      // All of it, where its strokes meet and more stands too.
      on.set('uLess', 2.2 * EMPTY * smooth(between(gathers, 0, 0.62)), 0);
      on.set('uNeck', 0.0022);
    }
    on.set('uHas', gathers < 1 ? 1 : 0, 0, many);
    // Room for the number too, as long as something of it stands.
    const stands = 1 - smooth(between(gathers, 0.5, 1));
    const half = Math.max(wide, 0.55 * h * stands) + 0.1 * f.h;
    const tall = Math.max(high, Math.max(0.55 * h, middle.y - y) * stands) + 0.1 * f.h;
    const [first, last] = [own.time[0], own.time[own.time.length - 1]];
    const [from, to] = [middle.x - half, middle.x + half];
    const over = (left: number, right: number): void => {
      both(on, f, { x: left, y: middle.y - tall, w: right - left, h: 2 * tall }, foot, 0.5);
    };
    if (!first || !last || own.rises <= STANDS) {
      over(from, to);
      return;
    }
    // The time stands up from it: each digit is drawn with its own part of the line, and the line alone beside them.
    over(from, first.x);
    over(last.x + last.w, to);
    own.time.forEach((one, i) => {
      const was = one.changed && past >= END_MS ? one.was : '';
      part(chip, on, f, { cell: one, was, since: f.since, sent: [], rises: own.rises }, i, own);
    });
  });

const metalWay = (ctx: CanvasRenderingContext2D, f: ShowFrame): boolean => {
  if (f.past !== null) return end(ctx, f, f.past, endOf(ctx, f, f.past));
  const n = lastSecond(f);
  const since = stoodFor(f, n);
  const row = n === null ? cells(f) : alone(ctx, f, n, since);
  const sent = sentBy(row, since);
  const now = row.map((cell): Part => ({ cell, was: cell.changed ? cell.was : '', since, sent }));
  const foot = Math.max(...row.map(footOf));
  return onChip(ctx, f.w, f.h, (chip) => {
    ground(chip, f, foot);
    const on = studio(chip, f);
    around(on, f, foot, row);
    if (n !== null && since < 1000) {
      const q = since / 1000;
      on.set('uRing', 0.31, 0.5, 1.1 * q ** 0.8, 0.9 * (1 - unit(q * 1.15)) ** 1.5);
    }
    now.forEach((one, i) => {
      part(chip, on, f, one, i);
    });
  });
};

export const mercury: DrawShow = (ctx, f) => {
  if (!metalWay(ctx, f)) mercuryPlain(ctx, f);
};
