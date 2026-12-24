import { type Chip, onChip, type Paint } from './chip';
import { BEADS, formOf, runsTo } from './forms';
import { type Box, type DrawShow, END_MS, type ShowFrame } from './frame';
import { between, type Cell, cells, chance, labelled, lastSecond, mix, settle, smooth, unit } from './kit';
import { DROPS, GLASS, METAL, STRAYS, studioPicture, throwsBack } from './mercury-metal';
import { alone, type End, endOf, footOf, lying, mercuryPlain } from './mercury-plain';

/*
 * Mercury (alpha.31): the numbers are liquid metal on black glass, round and bright, with a photographer's studio in
 * them. A digit lets go, runs through thin necks into the next one, and what has strayed runs back in. Drops lie about on
 * the glass, and as the time goes they run home one after another. In the last ten seconds a ring goes through the metal
 * with each; at zero all of it draws together to one ball, which hangs, turns, and opens to a wide calm mirror.
 */

const TAU = 2 * Math.PI;
/** A digit runs into the next one for so long, and what strays from it is back after so long. */
const RUN_MS = 460;
const HOME_MS = 900;
/** More than any stroke holds: a character that has run off so much is gone. */
const EMPTY = 0.0125;

/** A character of the metal: how much of it has run off, 0 to 1, and from which other one it came, how long ago. */
interface Part {
  cell: Cell;
  was: string;
  since: number;
  less?: number;
}

const drops = new Float32Array(3 * DROPS);
const drop = (i: number, x: number, y: number, r: number): void => {
  drops.set([x, y, r > 0 ? r * r : -1], 3 * i);
};
/** The drops one character runs into the other in, `p` of the way, and the few that stray. */
function runs(f: ShowFrame, { cell: { ch }, was, since }: Part, p: number, salt: number): void {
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
    drop(i, mix(ax, bx, e) - (by - ay) * out, mix(ay, by, e) + (bx - ax) * out, r - 0.002);
  }
  for (let i = 0; i < STRAYS; i++) {
    const own = i + 7 * salt;
    const [ax, ay] = a(Math.floor(chance(own, 14) * BEADS));
    const [bx, by] = b(Math.floor(chance(own, 13) * BEADS));
    const q = between(since, 70 + 60 * i, HOME_MS - 90 * i);
    const turn = Math.atan2(ay - 0.5, ax - 0.31) + 0.8 * (chance(own, 15) - 0.5);
    const far = Math.sin(Math.PI * q ** 0.8) * mix(0.2, 0.36, chance(own, 16));
    const e = smooth(q);
    drop(
      BEADS + i,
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

const useForm = (chip: Chip, f: ShowFrame, at: number, ch: string): void => {
  chip.picture(at, `${f.font} ${ch}`, () => formOf(f, ch));
};
function part(chip: Chip, on: Paint, f: ShowFrame, one: Part, salt: number, mirrors = 0.5): void {
  const { cell, was, since, less = 0 } = one;
  if (less >= 1) return;
  const strays = was !== '' && was !== cell.ch && since < HOME_MS;
  const p = strays ? unit(since / RUN_MS) : 1;
  const running = p < 1;
  if (strays) {
    runs(f, one, p, salt);
    on.list('uDrops[0]', 3, drops);
  }
  if (running) useForm(chip, f, 2, was);
  useForm(chip, f, 1, cell.ch);
  on.set('uCell', cell.x, cell.y, cell.h);
  on.set('uHas', 1, running ? 1 : 0, strays ? 1 : 0);
  on.set(
    'uLess',
    EMPTY * Math.max(less, 1 - smooth(between(p, 0.3, 0.88))),
    EMPTY * smooth(between(p, 0, 0.45)),
  );
  on.set('uNeck', mix(0.0008, 0.0042, Math.sin(Math.PI * p) ** 0.7));
  both(on, f, about(cell, strays ? 0.42 : 0.15), footOf(cell), mirrors);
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
  on.set('uFlat', 1, 0);
  on.set('uCalm', 0);
  on.set('uHalo', 0);
  on.set('uRing', 0, 0, 0, 0);
  on.set('uNeck', 0.0009);
  return on;
}

/** The drops that lie about on the glass. */
function around(on: Paint, f: ShowFrame, foot: number, all: readonly Part[]): void {
  on.set('uHas', 0, 0, 0);
  on.set('uFlat', 0.93, 0.92);
  for (const { x, y, r, wide } of lying(
    f,
    foot,
    all.map(({ cell }) => cell),
  )) {
    on.set('uCell', x, y - 0.84 * r, r);
    on.set('uBall', 0, 0, wide, 0.86);
    both(on, f, { x: x - 1.8 * r, y: y - 2.2 * r, w: 3.6 * r, h: 2.2 * r }, y, 0.45);
  }
  on.set('uBall', 0, 0, 0, 0);
  on.set('uFlat', 1, 0);
}

function ground(chip: Chip, f: ShowFrame, foot: number, warm: number): void {
  const on = chip.with('mercury glass', GLASS);
  on.set('uFloor', foot / f.h, 0.05, warm);
  on.over({ x: 0, y: 0, w: f.w, h: f.h });
}

/** Zero: the last number, the ball, the mirror. */
const end = (ctx: CanvasRenderingContext2D, f: ShowFrame, past: number, own: End): boolean =>
  onChip(ctx, f.w, f.h, (chip) => {
    const { cell, foot, middle, wide, high, r, t, gathers, opens, lit } = own;
    ground(chip, f, foot, mix(1, 1.5, lit));
    const on = studio(chip, f, TAU * smooth(between(t, 350, 2500)));
    const { x, y, h } = cell;
    on.set('uCell', x, y, h);
    on.set('uBall', (middle.x - x) / h, (middle.y - y) / h, wide / h, high / h);
    on.set('uFlat', mix(r, 0.045 * f.h, opens) / h, mix(r, 0.04 * f.h, opens) / h);
    // Dark before it is flat, or it would throw the whole lamp back at the hall.
    on.set('uCalm', smooth(between(t, 1250, 1650)));
    on.set('uLive', 0.075 * (1 - 0.8 * opens));
    on.set('uHalo', lit * 0.9);
    if (gathers < 1) {
      const { beads } = formOf(f, '1');
      for (let i = 0; i < DROPS; i++) {
        const [ax = 0, ay = 0, ar = 0] = beads.subarray(3 * (i % BEADS), 3 * (i % BEADS) + 3);
        const e = smooth(between(gathers, 0.2 * chance(i, 31), 0.75 + 0.2 * chance(i, 32)));
        const [to, down] = [(middle.x - x) / h, (middle.y - y) / h];
        drop(i, mix(ax, to, e), mix(ay, down, e), i < BEADS ? ar * (1 - 0.5 * smooth(gathers)) : -1);
      }
      on.list('uDrops[0]', 3, drops);
      useForm(chip, f, 1, '1');
      on.set('uLess', EMPTY * smooth(between(gathers, 0, 0.55)), 0);
      on.set('uNeck', 0.0022);
    }
    on.set('uHas', gathers < 1 ? 1 : 0, 0, gathers < 1 ? 1 : 0);
    const room = (0.05 + 0.25 * lit) * f.h;
    const [half, tall] = [wide, high].map((v) => Math.max(v, 0.55 * h * (1 - gathers)) + room) as [
      number,
      number,
    ];
    both(on, f, { x: middle.x - half, y: middle.y - tall, w: 2 * half, h: 2 * tall }, foot, 0.42);
    // The time stands up out of the mirror.
    studio(chip, f);
    const less = 1 - own.rises;
    own.time.forEach((one, i) => {
      part(
        chip,
        on,
        f,
        { cell: one, was: one.changed && past >= END_MS ? one.was : '', since: f.since, less },
        i,
        0,
      );
    });
  });

const metalWay = (ctx: CanvasRenderingContext2D, f: ShowFrame): boolean => {
  if (f.past !== null) return end(ctx, f, f.past, endOf(ctx, f, f.past));
  const n = lastSecond(f);
  const since = n === null ? f.since : 1000 * n - (f.left ?? 0);
  const now = (n === null ? cells(f) : alone(ctx, f, n, since)).map((cell): Part => ({
    cell,
    was: cell.changed ? cell.was : '',
    since,
  }));
  const foot = Math.max(...now.map(({ cell }) => footOf(cell)));
  return onChip(ctx, f.w, f.h, (chip) => {
    ground(chip, f, foot, 1);
    const on = studio(chip, f);
    around(on, f, foot, now);
    if (n !== null) {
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
