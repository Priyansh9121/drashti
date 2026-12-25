import { lay, type PartName, type Pose } from './brood';
import { castTime, type Casting, inked } from '../others/cast';
import type { DrawShow, ShowFrame } from '../frame';
import {
  at,
  drawEgg,
  drawHen,
  EGG_FOOT,
  eggNow,
  FLUFFS,
  henTop,
  huddle,
  isOff,
  kind,
  LEG,
  type Row,
  type Scene,
  sceneOf,
  type Sneak,
  sneakOf,
  type Spot,
  spring,
} from './henhouse';
import {
  bench,
  between,
  cells,
  chance,
  clear,
  fontOf,
  labelled,
  lastSecond,
  type Metal,
  metalFor,
  mix,
  picture,
  put,
  quiet,
  resting,
  settle,
  smooth,
  tone,
  unit,
} from '../kit';

/*
 * Ten little chicks (alpha.31), for children: ten eggs in a nest and a hen who cannot stay awake (henhouse.ts). In the
 * last ten seconds one hatches each second, each with its own joke, so the number and the chicks always make ten; at
 * zero the biggest egg opens for the smallest of them all.
 * Nobody shall take them for food: from the first moment a small cousin is out already and helps to count, and most eggs
 * have eyes, feet and a tuft of down.
 */

/** On its way from one spot to another in a leap `high` over the line between them. */
const leap = (a: Spot, b: Spot, p: number, high: number): Spot => ({
  x: mix(a.x, b.x, p),
  y: mix(a.y, b.y, p) - high * 4 * p * (1 - p),
});

/** A chick at a moment: its pose, where, how large, and what it wears or sits in. */
interface Chick extends Spot {
  u: number;
  pose: Pose;
  turn?: number;
  squash?: number;
  flip?: boolean;
  /** Behind the number, before it, back in the nest, or there but out of its shell. */
  place: 'nest' | 'behind' | 'front' | 'huddle';
  wears?: 'hat' | 'egg' | 'cup' | 'shut' | 'runs' | null;
  /** How far over its head the hat still is. */
  hat?: number;
}
const worn = (i: number): Chick['wears'] => (i === 0 ? 'hat' : i === 1 ? 'egg' : i === 2 ? 'cup' : null);

/** How far the number is pressed down by the one that sits on it, a share of its height: more where a label is over it. */
const pressed = (f: ShowFrame): number => (labelled(f) ? 0.36 : 0.27);
/** How long a chick leaps, there and back (ms), and when it leaves for home. */
const UP = 420;
const outFor = (i: number): number => (i === 7 ? Infinity : i === 8 ? 760 : 1560);

/** What each does out there, from when it lands (ms). */
const JOKES: readonly Row<Pose>[] = [
  { 0: 'up', 230: 'wow', 620: 'blink' },
  {},
  { 0: 'plain', 180: 'yawn', 760: 'doze' },
  { 0: 'side', 480: 'wow', 760: 'blink' },
  { 0: 'sit', 580: 'blink', 640: 'plain', 800: 'fall' },
  { 0: 'up', 330: 'yawn', 520: 'sneeze', 900: 'wow' },
  { 0: 'dizzy' },
  {},
  { 0: 'plain', 60: 'smug', 270: 'wow' },
];

/** Chick `i` (0 to 8), `a` ms after its egg opened. */
function chickNow(f: ShowFrame, s: Scene, i: number, a: number): Chick {
  const egg = s.eggs[i] ?? { x: 0, y: 0, u: 0 };
  const small = egg.u * 0.92;
  const home: Spot = { x: egg.x, y: egg.y - egg.u * 0.3 };
  const { num, left } = s;
  const tall = num.foot - num.top;
  // The one that sits on the number has only the room over it, and stays clear of a label.
  const seat = num.foot - tall * (1 - pressed(f));
  const over = (seat - (labelled(f) ? num.top : f.h * 0.02)) / 2.4;
  const u = i === 4 ? Math.min(s.u, over) : i === 7 ? egg.u * 1.05 : s.u;
  const spot: Spot =
    i === 3
      ? { x: num.x + num.half * 0.6, y: num.top + tall * 0.45 + u * 0.9 }
      : i === 4
        ? { x: num.x - num.half * 0.42, y: seat }
        : i === 7
          ? henTop(f, s)
          : i === 8
            ? { x: num.x + num.half * 0.3 + u * 1.04, y: left.y }
            : i % 5 === 1
              ? s.right
              : left;
  const q = a - UP;
  const leaves = outFor(i);
  const wears = worn(i);
  if (a >= leaves + (i === 8 ? 300 : UP) || (i === 7 && q >= 0)) return homeNow(f, s, i, a);
  if (q < 0) {
    const p = mix(a / UP, smooth(a / UP), 0.5);
    if (i === 6) {
      // Still in its egg, on its own two feet, and it cannot see where it is going.
      const runs = { ...leap(home, spot, a / UP, s.k * 40), u: mix(small, u, p), turn: 0.2 };
      return { ...runs, pose: 'plain', place: 'front', wears: 'runs' };
    }
    const on = leap(home, spot, p, s.k * (i === 4 ? 30 : 110));
    const place = i === 3 ? 'behind' : 'front';
    return {
      ...on,
      u: mix(small, u, p),
      pose: 'cheer2',
      squash: -0.13 * Math.sin(p * Math.PI),
      place,
      wears,
      hat: 1,
    };
  }
  const chick: Chick = {
    ...spot,
    u,
    pose: at<Pose>(q, JOKES[i] ?? {}, 'plain').is,
    squash: spring(q),
    place: 'front',
    wears,
  };
  if (i === 4 && q < 580) chick.y += u * 0.3;
  if (i === 0) {
    // The shell comes down on its head.
    chick.hat = 1 - settle(q / 230);
    chick.squash = spring(q) + spring(q - 230, 0.24);
  } else if (i === 1) chick.turn = Math.sin(q / 120) * 0.12;
  else if (i === 3) {
    // Its eyes come up behind the number, and it is gone; then out it leans at the other side.
    const other = settle((q - 480) / 160);
    chick.place = 'behind';
    chick.flip = q < 480;
    if (q > 480) {
      chick.x = num.x - num.half * 0.62 - u * 0.95 * other;
      chick.y = num.foot - tall * 0.18;
      chick.turn = -0.42 * other;
    } else chick.y += u * 1.1 * (1 - settle(q / 130) + smooth(between(q, 370, 470)));
  } else if (i === 4 && q > 830) {
    // The number it sat on has gone: it hung there until it noticed.
    const falls = q - 830;
    const p = between(falls, 300, 750);
    return {
      x: mix(spot.x, home.x, p),
      y: Math.min(spot.y + (falls / 1000) ** 2 * s.k * 3300, home.y),
      u: mix(u, small, p),
      pose: falls < 250 ? 'fall' : 'flap',
      turn: -falls / 900,
      place: 'front',
    };
  } else if (i === 5) {
    // It breathes in, and in, and sneezes itself back a step.
    chick.squash =
      spring(q) - 0.14 * between(q, 300, 500) * (1 - between(q, 500, 530)) + spring(q - 520, 0.22);
    chick.x -= u * 0.5 * settle((q - 520) / 220);
  } else if (i === 6) chick.turn = Math.sin(q / 150) * 0.16;
  else if (i === 8 && q > 60) {
    // It leans on the number, very much at its ease; the number does not like that.
    const slips = between(q, 270, 370);
    chick.flip = true;
    chick.turn = -mix(0.13, 1.2, smooth(slips));
    chick.y += slips * u * 0.2;
  }
  if (a < leaves) return chick;
  // At zero the last one is out of the way of the time already.
  const p = between(a, leaves, leaves + (i === 8 ? 300 : UP));
  const turn = (chick.turn ?? 0) * (1 - p);
  const squash = -0.1 * Math.sin(p * Math.PI);
  return {
    ...chick,
    ...leap(chick, home, p, s.k * 60),
    u: mix(u, small, p),
    pose: 'flap',
    turn,
    squash,
    place: 'front',
  };
}

/** What they do at home, those that do not just look about. */
const MOODS: Partial<Record<number, Pose>> = { 2: 'doze', 6: 'dizzy', 8: 'smug' };
const LOOKS: readonly Pose[] = ['plain', 'side', 'up', 'blink', 'plain', 'side'];
/** A chick back in the nest: it looks about, and leaps a little each time another one hatches. */
function homeNow(f: ShowFrame, s: Scene, i: number, a: number): Chick {
  const egg = s.eggs[i] ?? { x: 0, y: 0, u: 0 };
  const spot = i === 7 ? henTop(f, s) : { x: egg.x, y: egg.y - egg.u * 0.3 };
  const wait = f.since - 40 * i;
  const hops = f.past === null && Number.isFinite(wait);
  const hop = hops ? 0.35 * Math.sin(between(wait, 0, 260) * Math.PI) : 0;
  const look = LOOKS[Math.floor(chance(Math.floor((f.left ?? 0) / 1000), i) * 6)] ?? 'plain';
  const back = a - outFor(i) - UP;
  const u = egg.u * (i === 7 ? 1.05 : 0.92);
  return {
    x: spot.x,
    y: spot.y - hop * u,
    u,
    pose: back < 400 && i !== 7 ? 'blink' : hops && wait > 0 && wait < 420 ? 'cheer2' : (MOODS[i] ?? look),
    flip: i < 5,
    squash: spring(back, 0.24) + spring(wait - 260, 0.09),
    place: 'nest',
    wears: i === 2 ? 'shut' : worn(i),
  };
}
/** What the cousin does while eggs tiptoe off: it sees everything, and when the hen looks it has seen nothing. */
const SEES: Row<Pose> = {
  9300: 'side',
  13100: 'up',
  16300: 'side',
  18400: 'wow',
  20700: 'blink',
  22600: 'plain',
};
/** A small cousin, out since this morning with its shell still on its head: it looks about, and helps to count. */
function cousinNow(f: ShowFrame, s: Scene, sneak: Sneak | null): Chick {
  const { left, t, past } = f;
  const counts = left !== null && left <= 10_000 && past === null;
  const glance = Math.floor(t / 1900);
  const looks = LOOKS[Math.floor(chance(glance, 91) * 6)] ?? 'plain';
  const q = t % 1900;
  // Now and then it hops; in the last ten seconds with each of them.
  const hops = counts ? f.since : chance(glance, 92) < 0.3 ? q - 300 : -1;
  const hop = Number.isFinite(hops) ? Math.sin(between(hops, 0, 300) * Math.PI) : 0;
  return {
    ...s.cousin,
    y: s.cousin.y - hop * (counts ? 0.6 : 0.4) * s.cousin.u,
    pose: counts
      ? f.since < 480
        ? 'cheer2'
        : 'side'
      : past !== null
        ? 'wow'
        : sneak && sneak.q > 9300
          ? at<Pose>(sneak.q, SEES, 'side').is
          : looks,
    // Its eyes on the eggs, or on the number.
    flip: s.tall !== (counts || (sneak !== null && sneak.q > 9300) || glance % 3 !== 1),
    turn: Math.sin(t / 700) * 0.04,
    squash: spring(hops - 300, 0.16) + Math.sin(t / 420) * 0.012,
    place: 'front',
    wears: 'hat',
  };
}
/** How they look when they have her; the others laugh with their eyes shut. */
const CUDDLES: Partial<Record<number, Pose>> = { [-1]: 'doze', 2: 'doze', 3: 'side', 5: 'up', 7: 'side' };
/** Zero: all of them dance, wings up and down in turn; then all of them run and lean on their mother. */
function dancing(s: Scene, i: number, c: Chick, past: number): Chick {
  const from = past - 760 - 30 * i;
  if (from < 0 || (c.place !== 'nest' && i >= 0)) return c;
  // The nearest first, and the one on the hen's head as she tips over.
  const goes = i === 7 ? 1000 : 1400 + 35 * (8 - i);
  const p = between(past, goes, goes + 520);
  const to = huddle(s, i);
  const leans = to.lean * settle((past - goes - 460) / 160);
  if (p > 0) {
    const steps = Math.sin(p * Math.PI * (i === 7 ? 1 : 4));
    const on = leap(c, to, smooth(p), i === 7 ? s.k * 60 : 0);
    // Down beside the last number, not over it.
    if (i === 7) on.x = mix(c.x, to.x, p ** 3);
    return {
      ...c,
      x: on.x,
      y: on.y - Math.abs(steps) * c.u * (i === 7 ? 0 : 0.35),
      u: c.u * mix(1, 1.08, p),
      turn: leans + (p < 1 ? steps * 0.14 : 0),
      squash: spring(past - goes - 520, 0.16),
      pose: p < 1 ? 'cheer2' : (CUDDLES[i] ?? 'blink'),
      flip: !s.tall || i < 5,
      // The cousin comes in over the edge.
      place: i < 0 && (s.tall || p < 0.3) ? 'front' : 'huddle',
      wears: c.wears === 'shut' ? 'cup' : (c.wears ?? null),
    };
  }
  const beat = from / 330;
  const up = Math.abs(Math.sin(beat * Math.PI));
  const pose: Pose = (Math.floor(beat) + i) % 2 === 0 ? 'cheer' : 'cheer2';
  // The voice of the smallest blows them all aside first.
  const blown = Math.sign(c.x - s.num.x) * 0.55 * Math.exp(-from / 130) * unit(from / 40);
  const turn = blown + Math.sin(beat * Math.PI) * 0.2 * (i % 2 === 0 ? 1 : -1);
  return {
    ...c,
    y: c.y - up * c.u * 0.35,
    turn,
    squash: -0.06 * up,
    pose,
    wears: c.wears === 'shut' ? 'cup' : (c.wears ?? null),
  };
}

function drawChick(ctx: CanvasRenderingContext2D, f: ShowFrame, i: number, c: Chick): void {
  const { x, y, u, turn = 0, squash = 0, flip = false, hat = 0 } = c;
  if (c.wears === 'shut') {
    const nod = { turn: Math.sin(f.t / 500) * 0.05, squash: Math.sin(f.t / 450) * 0.02 };
    drawEgg(ctx, i, { x, y: y + 0.28 * u, u: u * 1.1, ...nod, peeps: 'shut', feet: 0 });
    return;
  }
  if (c.wears === 'runs') {
    drawEgg(ctx, i, { x, y: y - 0.55 * u, u: u * 1.05, turn, crack: 1, legs: 1, walk: x / (0.5 * u) });
    return;
  }
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(turn);
  if (c.wears === 'egg') {
    // This one came out the wrong way up: its legs are out of the top.
    for (const side of [-1, 1]) {
      const kicks = Math.PI + side * 0.28 + Math.sin(f.t / 85 + side) * 0.36;
      lay(ctx, 'leg', { x: side * 0.3 * u, y: -1.75 * u, u: u * 1.05, turn: kicks, foot: LEG });
    }
    drawEgg(ctx, i, { x: 0, y: -0.05 * u, u: u * 1.08, squash, crack: 1 });
  } else {
    lay(ctx, c.pose, { x: 0, y: c.wears === 'cup' ? -0.1 * u : 0, u, squash, flip });
    if (c.wears === 'cup') lay(ctx, 'cupCream', { x: 0, y: 0.2 * u, u: u * 1.28, squash, foot: EGG_FOOT });
    if (c.wears === 'hat') {
      const on = -1.86 * (1 - squash) - hat * 2.6;
      lay(ctx, i < 0 ? 'lidHoney' : 'lidCream', {
        x: 0.1 * u,
        y: on * u,
        u: u * 1.02,
        turn: 0.16 + hat * 5.7,
        foot: [0.5, 0.42],
      });
    }
  }
  ctx.restore();
}

/** What flies as egg `i` opens: its lid and bits of shell, `a` ms after. */
function drawBurst(ctx: CanvasRenderingContext2D, i: number, egg: Spot & { u: number }, a: number): void {
  if (a < 0 || a > 900) return;
  const s = a / 1000;
  // The biggest opens under the time: wide, and not so high.
  const [wide, high] = i === 9 ? [1.9, 0.72] : [1, 1];
  const flies = (n: number, vx: number, vy: number, part: PartName, size: number): void => {
    const x = egg.x + vx * wide * s * egg.u;
    const y = egg.y + (13 * s * s - vy * s * high - 1.2) * egg.u;
    const seen = 1 - smooth(between(a, 600, 900));
    lay(ctx, part, { x, y, u: egg.u * size, turn: n + (vx + 1) * s * 2.4, a: seen, foot: [0.5, 0.5] });
  };
  // The first wears its lid, the second is still in there.
  if (i > 1) flies(0, i % 2 === 0 ? -3.4 : 3.4, 9.5, kind(i, 'lidCream', 'lidHoney'), 1);
  for (let n = 0; n < 7; n++) {
    const by = (salt: number): number => chance(n + i * 9, salt);
    const part = (['bit0', 'bit1', 'bit2'] as const)[n % 3] ?? 'bit0';
    flies(n, (by(21) - 0.5) * 11, mix(5, 11, by(22)), part, mix(0.16, 0.3, by(23)));
  }
}

/** Feathers thrown up from a spot, `count` of them, as `wide` as that, then sinking from side to side for `long` ms. */
function drawPlumes(
  ctx: CanvasRenderingContext2D,
  from: Spot,
  ms: number,
  k: number,
  { count, wide, long }: { count: number; wide: number; long: number },
): void {
  if (ms < 0 || ms > long) return;
  for (let n = 0; n < count; n++) {
    const by = (salt: number): number => chance(n + count * 97, salt);
    const out = 1 - Math.exp(-ms / mix(180, 420, by(1)));
    const way = mix(-1, 1, by(2));
    const sinks = (ms / 1000) ** 1.25 * mix(60, 170, by(3));
    const sways = Math.sin(ms / mix(260, 480, by(4)) + n) * 26;
    // Mostly white: more of the others would look like leaves in autumn.
    lay(ctx, n % 6 === 2 ? 'gold' : n % 6 === 5 ? 'brown' : 'white', {
      x: from.x + (way * wide * out + sways) * k,
      y: from.y + (sinks - mix(120, 560, by(5)) * out * (1 - 0.35 * Math.abs(way))) * k,
      u: k * mix(22, 40, by(6)),
      turn: way * 1.4 + Math.sin(ms / 420 + n) * 0.7,
      a: 1 - smooth(between(ms, long * 0.72, long)),
      foot: [0.5, 0.5],
    });
  }
}

/** Cream and honey, deep at their sides: big wooden toy numbers. */
const OWN: Metal = ['#fff0c8', '#ffdd8c', '#fff3d0', '#ffbb48', '#dd7f1c'];
const toy = (f: ShowFrame): Casting => {
  const metal = metalFor(f, OWN);
  return {
    metal,
    round: 0.085,
    deep: 0.055,
    sides: metal === OWN ? ['#d4711c', '#7a3408'] : [tone(metal[1], -0.35), tone(metal[1], -0.75)],
    under: '#ffae42',
    edge: '#ff9a2a',
    hot: '#fff6df',
    poured: 0,
  };
};

/** A pool of light, its middle no whiter than its edge. */
function pool(
  ctx: CanvasRenderingContext2D,
  [x, y, rx, ry]: readonly number[],
  ink: string,
  a: number,
): void {
  ctx.setTransform(rx ?? 1, 0, 0, ry ?? 1, x ?? 0, y ?? 0);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  [1, 0.8, 0.42, 0.13, 0].forEach((v, i) => {
    g.addColorStop(i / 4, clear(ink, a * v));
  });
  ctx.fillStyle = g;
  ctx.fillRect(-1, -1, 2, 2);
}
/** The warm light the nest lies in, gone before the picture's edges: made once for its size. */
const lamp = (f: ShowFrame, s: Scene): HTMLCanvasElement =>
  picture(`chicks light ${String(f.w)} ${String(f.h)}`, f.w, f.h, (ctx, w, h) => {
    pool(ctx, [w / 2, 0.52 * h, w / 2, 0.52 * h], '#8a4312', 0.78);
    pool(ctx, [w / 2, s.nest.y + s.nest.h / 2, 0.49 * w, 0.26 * h], '#d98324', 0.6);
  });
/** What the biggest egg lets out. */
const shine = (): HTMLCanvasElement =>
  picture('chicks shine', 256, 256, (ctx) => {
    pool(ctx, [128, 128, 128, 128], '#f09a2c', 0.62);
  });

/** A deeper orange round the smallest, or it would be lost before its brothers and sisters: dark, they would turn green. */
const shade = (): HTMLCanvasElement =>
  picture('chicks shade', 128, 128, (ctx) => {
    pool(ctx, [64, 64, 64, 64], '#b4500c', 0.85);
  });

/** How the number is jolted by what the chicks do with it: `age` says how long ago one hatched. */
function jolt(
  f: ShowFrame,
  s: Scene,
  age: (i: number) => number,
): { dx: number; turn: number; squash: number } {
  const n = lastSecond(f);
  const still = { dx: 0, turn: 0, squash: 0 };
  if (n === 10) return { ...still, squash: spring(f.since - 620, 0.05) };
  if (n === 5) {
    // The one that sits down on it is heavier than it looks.
    const sits = age(4) - 380;
    const turn = Math.sin(sits / 110) * 0.02 * unit(sits / 200);
    return { ...still, turn, squash: pressed(f) * smooth(unit(sits / 70)) - spring(sits - 70, 0.09) };
  }
  const sneezed = age(5) - 940;
  if (n === 4) {
    // Up it springs, as the one that sat there is left in the air; and then somebody sneezes.
    const springs = f.since < 90 ? pressed(f) : -spring(f.since - 90, 0.08);
    return { ...still, turn: sneezed > 0 ? 0.09 * Math.sin(sneezed / 60) : 0, squash: springs };
  }
  // Somebody in an egg ran into it.
  if (n === 3)
    return { dx: -spring(age(6) - UP, 0.12) * s.num.half, turn: -spring(age(6) - UP, 0.09), squash: 0 };
  if (n !== 1) return still;
  const leans = smooth(between(age(8), UP, UP + 150)) * (1 - settle((age(8) - UP - 270) / 90));
  return { ...still, turn: -0.075 * leans };
}

/** What it is drawn with, jolted about its foot. */
function onNumber(ctx: CanvasRenderingContext2D, s: Scene, by: ReturnType<typeof jolt>): void {
  ctx.translate(s.num.x + by.dx, s.num.foot);
  ctx.rotate(by.turn);
  ctx.scale(1 + by.squash * 0.6, 1 - by.squash);
  ctx.translate(-s.num.x, -s.num.foot);
}

/** A chick behind the number: cut out by it, for under the number's own soft dark its yellow would turn to olive. */
function drawBehind(
  ctx: CanvasRenderingContext2D,
  f: ShowFrame,
  s: Scene,
  { i, c }: { i: number; c: Chick },
  by: ReturnType<typeof jolt>,
): void {
  const side = Math.ceil(s.u * 4.6);
  const on = bench('chicks behind', side, side);
  if (!on) return;
  const [x, y] = [c.x - side / 2, c.y - c.u - side / 2];
  on.save();
  on.translate(-x, -y);
  drawChick(on, f, i, c);
  onNumber(on, s, by);
  on.globalCompositeOperation = 'destination-out';
  on.fillStyle = '#fff';
  const text = String(lastSecond(f) ?? '');
  for (const cell of cells({ ...f, text }, inked(f.numbers, s.num.top, s.num.foot))) {
    on.font = fontOf(f, cell.h);
    for (const down of [0, 0.03, 0.055]) put(on, cell.ch, { ...cell, y: cell.y + down * cell.h });
  }
  on.restore();
  ctx.drawImage(on.canvas, x, y);
}

/** Its voice, as wide as the hall: round the time, behind it. */
function drawVoice(ctx: CanvasRenderingContext2D, { stage, k }: Scene, past: number): void {
  for (let n = 0; n < 4; n++) {
    const p = between(past, 760 + n * 110, 1380 + n * 110);
    if (p <= 0 || p >= 1) continue;
    ctx.strokeStyle = clear('#ffd27a', 0.75 * (1 - p));
    ctx.lineWidth = k * mix(16, 4, p);
    ctx.beginPath();
    ctx.arc(stage.x, stage.y - k * 110, k * mix(90, 860, settle(p)), Math.PI + 0.1, -0.1);
    ctx.stroke();
  }
}

const HERE_I_AM: Row<Pose> = { 330: 'plain', 480: 'blink', 560: 'yawn', 760: 'cheer', 1350: 'cheer2' };
/** The smallest chick, from the biggest egg: up it comes, looks at everybody, takes a deep breath, and is heard. */
function drawSmallest(ctx: CanvasRenderingContext2D, f: ShowFrame, s: Scene, past: number): void {
  const { stage, k } = s;
  const u = k * 38;
  // It stays under the time, or under the words.
  const top = { x: stage.x, y: stage.y - k * 72 };
  const cry = past - 760;
  const big = u * (1 + 0.4 * settle(cry / 120));
  const runs = between(past, 1500, 1800);
  const cup = (): void => {
    lay(ctx, 'cupCream', {
      ...stage,
      u: (s.eggs[9]?.u ?? 0) * 1.25,
      squash: spring(past, 0.2) + spring(past - 1500, 0.12),
      foot: EGG_FOOT,
      a: 1 - between(past, 1600, 1900),
    });
  };
  if (runs > 0) {
    cup();
    // It ends on its mother's head, along the nest and up: so much noise makes one very tired.
    const on = henTop(f, s);
    const goes = between(past, 1800, 2080);
    const before = { x: mix(top.x, on.x, runs), y: top.y - Math.abs(Math.sin(runs * Math.PI * 3)) * k * 24 };
    const breath = goes < 1 ? -0.1 * Math.sin(goes * Math.PI) : Math.sin(f.t / 900) * 0.03;
    lay(ctx, goes < 1 ? 'flap' : past < 2280 ? 'yawn' : 'doze', {
      ...(goes > 0 ? leap(before, on, goes, k * 60) : before),
      u: big,
      squash: breath + spring(past - 2080, 0.22),
    });
    return;
  }
  const spot = leap({ x: stage.x, y: stage.y - k * 70 }, top, settle(between(past, 60, 330)), k * 60);
  const dark = 170 * k * between(past, 200, 500) * (1 - between(past, 1350, 1500));
  if (dark > 0) ctx.drawImage(shade(), stage.x - dark, stage.y - 150 * k - dark, 2 * dark, 2 * dark);
  if (cry > 0) spot.y -= Math.abs(Math.sin(cry / 95)) * k * 26 * (1 - between(past, 1250, 1500));
  const breath = 0.26 * between(past, 560, 740) * (1 - between(past, 760, 800));
  const { is } = at<Pose>(past, HERE_I_AM, 'up');
  lay(ctx, is, { ...spot, u: big, squash: spring(past - 330, 0.2) - breath });
  cup();
}

export const chicks: DrawShow = (ctx, f) => {
  const s = sceneOf(f);
  const { left, numbers: n } = f;
  const { num, nest, k, stage } = s;
  const past = f.past === null ? null : resting(f.past);
  const sneak = sneakOf(f);
  // How long ago each hatched.
  const age = (i: number): number => (left === null ? -Infinity : (9 - i) * 1000 + (past ?? -left));
  const out = s.eggs.slice(0, 9).flatMap((egg, i) => {
    if (age(i) < 0) return [];
    const c = chickNow(f, s, i, age(i));
    return [{ i, egg, c: past === null ? c : dancing(s, i, c, past) }];
  });
  const cousin = cousinNow(f, s, sneak);
  const all = [{ i: -1, c: past === null ? cousin : dancing(s, -1, cousin, past) }, ...out];
  const lot = (place: Chick['place']): void => {
    for (const { i, c } of all) if (c.place === place) drawChick(ctx, f, i, c);
  };
  const straw = (part: 'back' | 'front'): void => {
    lay(ctx, part, { x: nest.x, y: nest.y, u: nest.w / 15, stands: true });
  };

  ctx.drawImage(lamp(f, s), 0, 0);
  const warm = past === null ? 0 : 0.5 * settle(past / 500) * (1 - 0.7 * between(past, 1200, 2400));
  if (warm > 0) {
    ctx.globalAlpha = 2 * warm;
    ctx.drawImage(shine(), num.x - 640 * k, num.foot - 740 * k, 1280 * k, 1280 * k);
    ctx.globalAlpha = 1;
  }
  straw('back');
  // Behind a message it is quiet, over the hen too while she stands.
  const words = past === null || !f.message ? 0 : between(past, 0, 300);
  if (words > 0) quiet(ctx, f, 0.75 * words);
  if (past !== null) {
    // What flies up at zero flies behind the time.
    if (!f.message) drawVoice(ctx, s, past);
    const count = f.message ? 12 : 34;
    drawPlumes(ctx, { x: num.x, y: nest.y }, past - 60, k, { count, wide: 900, long: 2440 });
  }
  drawHen(ctx, f, s, sneak);
  if (words > 0) quiet(ctx, f, 0.6 * words);
  const moved = jolt(f, s, age);
  ctx.save();
  if (lastSecond(f) !== null) {
    onNumber(ctx, s, moved);
  }
  castTime(ctx, f, toy(f), 0.25, { usual: inked(...s.time), large: [n, num.top, num.foot], back: 0 });
  ctx.restore();
  for (const one of out) if (one.c.place === 'behind') drawBehind(ctx, f, s, one, moved);

  const eggs = s.eggs.map((_, i) => (age(i) >= 0 ? null : eggNow(f, s, i, sneak)));
  const abroad = sneak !== null && sneak.q > 9900 && sneak.q < 20_500;
  const ends = left !== null && left < 1000;
  eggs.forEach((egg, i) => {
    if (!egg || (i === 9 && ends) || (abroad && isOff(sneak, i))) return;
    // About to open it swells, and is quite still for a moment.
    const near = between(age(i), -260, 0);
    const squash = (egg.squash ?? 0) + 0.14 * Math.sin(near * Math.PI);
    drawEgg(ctx, i, { ...egg, squash, u: egg.u * (1 + 0.08 * near) });
  });
  lot('nest');
  for (const { i, egg } of out) {
    // Where one hatched its shell stays; not where it took it along, or ran it to pieces.
    if (i === 1 || i === 2 || i === 6) continue;
    lay(ctx, kind(i, 'cupCream', 'cupHoney'), { ...egg, squash: spring(age(i), 0.2), foot: EGG_FOOT });
  }
  // The nearest to her is the furthest back, so that every face is seen.
  for (const { i, c } of [...all].reverse()) if (c.place === 'huddle') drawChick(ctx, f, i, c);
  straw('front');
  eggs.forEach((egg, i) => {
    if (egg && abroad && isOff(sneak, i)) drawEgg(ctx, i, egg);
  });
  const big = s.eggs[9];
  if (big && ends && past === null) {
    // The biggest goes to the front, for the end.
    const a = 1000 - left;
    const p = between(a, 120, 520);
    const shakes = Math.sin(a / 22) * 0.09 * between(a, 560, 960);
    const turn = p < 1 ? p * 0.3 * Math.sin(p * 9) : shakes;
    const spot = leap(big, stage, smooth(p), k * 60);
    drawEgg(ctx, 9, { ...spot, u: big.u * mix(1, 1.25, p), crack: 1, turn, squash: spring(a - 520, 0.2) });
  }
  // The seventh takes its egg along, until it runs into the number.
  for (const { i, egg, c } of out) drawBurst(ctx, i, i === 6 ? c : egg, i === 6 ? age(i) - UP : age(i));
  lot('front');
  drawPlumes(ctx, { x: s.left.x + s.u, y: s.left.y - s.u }, age(5) - 940, k * 0.8, {
    count: 9,
    wide: 420,
    long: 1500,
  });
  if (past === null) return;
  drawBurst(ctx, 9, { ...stage, u: (big?.u ?? 0) * 1.25 }, past);
  drawPlumes(ctx, { x: s.hen.x, y: s.hen.y - s.hen.u }, past - FLUFFS, k, {
    count: 14,
    wide: 260,
    long: 940,
  });
  drawSmallest(ctx, f, s, past);
};
