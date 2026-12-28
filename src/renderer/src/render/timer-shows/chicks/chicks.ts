import { lay, type PartName, type Pose } from './brood';
import type { Box, DrawShow, ShowFrame } from '../frame';
import {
  at,
  chicksTime,
  drawBarn,
  drawBefore,
  drawDust,
  drawEgg,
  drawHen,
  drawUnderLabel,
  eggNow,
  FLUFFS,
  henTop,
  huddle,
  isOff,
  kind,
  layPose,
  type Row,
  type Scene,
  sceneOf,
  shadow,
  type Sneak,
  sneakOf,
  type Spot,
  spring,
  sunk,
} from './henhouse';
import { inked } from '../others/cast';
import { drawQuiet, drawTime } from '../others/carved';
import {
  bench,
  between,
  cells,
  chance,
  clear,
  fontOf,
  labelled,
  lastSecond,
  mix,
  picture,
  put,
  resting,
  settle,
  smooth,
  unit,
} from '../kit';

/*
 * Ten little chicks (alpha.31; its pictures anew in alpha.32), for children: ten eggs in the straw of a barn and a hen who
 * cannot stay awake (henhouse.ts). In the last ten seconds one hatches each second, each with its own joke, so the number
 * and the chicks always make ten; at zero the biggest egg opens for the smallest of them all.
 * Nobody shall take them for food: from the first moment a small cousin is out already and helps to count, and somebody
 * looks out of most eggs.
 */

/** What lies behind words that come. */
const hush = '#140b05';

/** On its way from one spot to another in a leap `high` over the line between them. */
const leap = (a: Spot, b: Spot, p: number, high: number): Spot => ({
  x: mix(a.x, b.x, p),
  y: mix(a.y, b.y, p) - high * 4 * p * (1 - p),
});

/** A chick at a moment: its pose, where, how large, and what it wears or sits in. */
interface Chick extends Spot {
  u: number;
  pose: Pose;
  /** What it did before, and since when it does this: the one goes over into the other. */
  was?: Pose;
  since?: number;
  turn?: number;
  squash?: number;
  /** The ground under it, where it is in the air. */
  lies?: number;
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
  { 0: 'sideR', 480: 'wow', 760: 'blink' },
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
  const over = (seat - (labelled(f) ? num.top : f.h * 0.02)) / 2.15;
  const u = i === 4 ? Math.min(s.u, over) : i === 7 ? egg.u * 1.05 : s.u;
  const spot: Spot =
    i === 3
      ? { x: num.x + num.half * 0.6, y: num.top + tall * 0.45 + u * 0.9 }
      : i === 4
        ? { x: num.x - num.half * 0.42, y: seat }
        : i === 7
          ? henTop(f, s)
          : i === 8
            ? { x: num.x + num.half * 0.4 + u * 0.86, y: s.right.y - (s.tall ? 285 * s.q : 0) }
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
      const runs = { ...leap(home, spot, a / UP, s.q * 40), u: mix(small, u, p), turn: 0.2 };
      return { ...runs, pose: 'plain', place: 'front', wears: 'runs' };
    }
    // Up beside the number, or low before the nest where that is between: never over it.
    const on = leap(
      home,
      i === 3 ? { x: spot.x, y: spot.y + u * 1.1 } : spot,
      p,
      s.q * (i === 4 ? 30 : i === 1 || i === 5 ? -70 : 110),
    );
    const place = i === 3 || i === 4 ? 'behind' : 'front';
    return {
      ...on,
      u: mix(small, u, p),
      pose: 'cheer2',
      squash: -0.13 * Math.sin(p * Math.PI),
      lies: mix(home.y, i === 3 || i === 4 || i === 7 ? home.y : spot.y, p),
      place,
      wears,
      hat: 1,
    };
  }
  const does = at<Pose>(q, JOKES[i] ?? {}, 'plain');
  const chick: Chick = {
    ...spot,
    ...(i === 4 ? { lies: home.y } : {}),
    u,
    pose: does.is,
    was: does.for === q ? 'cheer2' : does.was,
    since: does.for,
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
    const other = smooth(between(q, 480, 720));
    chick.place = 'behind';
    chick.x = mix(spot.x, num.x - num.half * 0.62 - u * 0.95, other);
    const low = chick.y + u * 1.1 * (1 - settle(q / 130) + smooth(between(q, 370, 470)));
    chick.y = mix(low, num.foot - tall * 0.18, other);
    chick.turn = -0.42 * other;
  } else if (i === 4 && q > 830) {
    // The number it sat on has gone: it hung there until it noticed.
    const falls = q - 830;
    const p = between(falls, 300, 750);
    return {
      x: mix(spot.x, home.x, p),
      y: Math.min(spot.y + (falls / 1000) ** 2 * s.q * 3300, home.y),
      lies: home.y,
      u: mix(u, small, p),
      pose: falls < 250 ? 'fall' : 'cheer2',
      turn: -falls / 900,
      place: falls < 520 ? 'behind' : 'nest',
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
    ...leap(chick, home, p, s.q * (i === 1 || i === 5 ? -70 : 60)),
    lies: i === 3 ? home.y : mix(chick.y, home.y, p),
    u: mix(u, small, p),
    pose: 'cheer2',
    was: chick.pose,
    since: a - leaves,
    turn,
    squash,
    place: 'front',
  };
}

/** What they do at home, those that do not just look about. */
const MOODS: Partial<Record<number, Pose>> = { 2: 'doze', 6: 'dizzy', 8: 'smug' };
const LOOKS: readonly Pose[] = ['plain', 'sideL', 'up', 'plain', 'sideR', 'sideR'];
/** A chick back in the nest: it looks about, and leaps a little each time another one hatches. */
function homeNow(f: ShowFrame, s: Scene, i: number, a: number): Chick {
  const egg = s.eggs[i] ?? { x: 0, y: 0, u: 0 };
  const spot = i === 7 ? henTop(f, s) : { x: egg.x, y: egg.y - egg.u * 0.3 };
  const wait = f.since - 40 * i;
  const hops = f.past === null && Number.isFinite(wait);
  const hop = hops ? 0.35 * Math.sin(between(wait, 0, 260) * Math.PI) : 0;
  // Each looks elsewhere at its own moment of a second.
  const late = (f.left ?? 0) / 1000 + chance(i, 41);
  const looks = (n: number): Pose => LOOKS[Math.floor(chance(n, i) * 6)] ?? 'plain';
  const [look, before] = [looks(Math.floor(late)), looks(Math.floor(late) + 1)];
  const back = a - outFor(i) - UP;
  const u = egg.u * (i === 7 ? 1.05 : 0.92);
  return {
    x: spot.x,
    y: spot.y - hop * u,
    u,
    ...(back < 400 && i !== 7
      ? { pose: 'blink', was: 'cheer2', since: back }
      : hops && wait > 0 && wait < 420
        ? { pose: 'cheer2', was: MOODS[i] ?? look, since: wait }
        : MOODS[i]
          ? { pose: MOODS[i], was: hops && wait > 0 ? 'cheer2' : MOODS[i], since: wait - 420 }
          : hops && wait > 0 && wait < 620
            ? { pose: look, was: 'cheer2', since: wait - 420 }
            : { pose: look, was: before, since: 1000 * (1 - (late % 1)) }),
    lies: egg.y - egg.u * 0.06,
    squash: spring(back, 0.24) + spring(wait - 260, 0.09),
    place: 'nest',
    wears: i === 2 ? 'shut' : worn(i),
  };
}
/** What the cousin does while eggs tiptoe off: it sees everything, and when the hen looks it has seen nothing. */
const SEES: Row<Pose> = {
  9300: 'sideR',
  13100: 'up',
  16300: 'sideR',
  18400: 'wow',
  20700: 'blink',
  22600: 'plain',
};
/** A small cousin, out since this morning with its shell still on its head: it looks about, and helps to count. */
function cousinNow(f: ShowFrame, s: Scene, sneak: Sneak | null): Chick {
  const { left, t, past } = f;
  const counts = left !== null && left <= 10_000 && past === null;
  const glance = Math.floor(t / 1900);
  const looks = (n: number): Pose => LOOKS[Math.floor(chance(n, 91) * 6)] ?? 'plain';
  const q = t % 1900;
  // Now and then it hops; in the last ten seconds with each of them.
  const hops = counts ? f.since : chance(glance, 92) < 0.3 ? q - 300 : -1;
  const hop = Number.isFinite(hops) ? Math.sin(between(hops, 0, 300) * Math.PI) : 0;
  const seen = sneak && sneak.q > 9300 ? at<Pose>(sneak.q, SEES, 'sideR') : null;
  return {
    ...s.cousin,
    y: s.cousin.y - hop * (counts ? 0.6 : 0.4) * s.cousin.u,
    lies: s.cousin.y,
    // Its eyes on the eggs, or on the number.
    ...(counts
      ? f.since < 480
        ? { pose: 'cheer2', was: 'sideR', since: f.since }
        : { pose: 'sideR', was: 'cheer2', since: f.since - 480 }
      : past !== null
        ? { pose: 'wow', was: 'sideR', since: past }
        : seen
          ? { pose: seen.is, was: seen.was, since: seen.for }
          : q > 1500 && q < 1620
            ? { pose: 'blink', was: 'blink' }
            : { pose: looks(glance), was: looks(glance - 1), since: q }),
    turn: Math.sin(t / 700) * 0.04,
    squash: spring(hops - 300, 0.16) + Math.sin(t / 420) * 0.012,
    place: 'front',
    wears: 'hat',
  };
}
/** How they look when they have her; the others laugh with their eyes shut. */
const CUDDLES: Partial<Record<number, Pose>> = { [-1]: 'doze', 2: 'doze', 3: 'sideR', 5: 'up', 7: 'sideL' };
/** Wings up and wings out, in turn: `beat` counts 330 ms each. */
const danceOf = (i: number, beat: number): Pose => ((Math.floor(beat) + i) % 2 === 0 ? 'cheer' : 'cheer2');
const beatOf = (past: number, i: number): number => (past - 760 - 30 * i) / 330;
/** Zero: all of them dance, wings up and down in turn; then all of them run and lean on their mother. */
function dancing(s: Scene, i: number, c: Chick, past: number): Chick {
  const from = beatOf(past, i) * 330;
  if (from < 0 || (c.place !== 'nest' && i >= 0)) return c;
  // The nearest first, and the one on the hen's head as she tips over.
  const goes = i === 7 ? 1000 : 1300 + 35 * (8 - i);
  const p = between(past, goes, goes + 520);
  const to = huddle(s, i);
  const leans = to.lean * settle((past - goes - 460) / 160);
  if (p > 0) {
    const steps = Math.sin(p * Math.PI * (i === 7 ? 1 : 4));
    const on = leap(c, to, smooth(p), i === 7 ? s.q * 60 : 0);
    // Down beside the last number, not over it.
    if (i === 7) on.x = mix(c.x, to.x, p ** 3);
    return {
      ...c,
      x: on.x,
      y: on.y - Math.abs(steps) * c.u * (i === 7 ? 0 : 0.35),
      u: c.u * mix(1, i < 0 ? 1 : i === 7 ? 1.2 : 1.36, p),
      lies: on.y,
      turn: leans + (p < 1 ? steps * 0.14 : 0),
      squash: spring(past - goes - 520, 0.16),
      pose: p < 1 ? 'cheer2' : (CUDDLES[i] ?? 'blink'),
      was: p < 1 ? danceOf(i, beatOf(goes, i)) : 'cheer2',
      since: past - goes - (p < 1 ? 0 : 520),
      // The cousin comes in over the edge.
      place: i < 0 && (s.tall || p < 0.3) ? 'front' : 'huddle',
      wears: c.wears === 'shut' ? 'cup' : (c.wears ?? null),
    };
  }
  const beat = from / 330;
  const up = Math.abs(Math.sin(beat * Math.PI));
  // The voice of the smallest blows them all aside first.
  const blown = Math.sign(c.x - s.num.x) * 0.55 * Math.exp(-from / 130) * unit(from / 40);
  const turn = blown + Math.sin(beat * Math.PI) * 0.14 * (i % 2 === 0 ? 1 : -1);
  return {
    ...c,
    y: c.y - up * c.u * 0.35,
    lies: c.lies ?? c.y,
    turn,
    squash: -0.06 * up,
    pose: danceOf(i, beat),
    was: beat < 1 ? c.pose : danceOf(i, beat - 1),
    since: (beat % 1) * 330,
    wears: c.wears === 'shut' ? 'cup' : (c.wears ?? null),
  };
}

/** A chick's shade on the straw, fainter and further off the higher it is. */
function shade(ctx: CanvasRenderingContext2D, { x, y, u, lies = y }: Chick): void {
  const over = Math.max(0, (lies - y) / u);
  shadow(ctx, x + 0.12 * over * u, lies, 0.62 * u, 1 / (1 + 1.4 * over));
}
function drawChick(ctx: CanvasRenderingContext2D, f: ShowFrame, i: number, c: Chick): void {
  const { x, y, u, turn = 0, squash = 0, hat = 0, lies = y } = c;
  if (c.wears === 'runs') {
    const over = Math.max(0, (lies - y) / u);
    drawEgg(ctx, i, {
      x,
      y: y - 0.4 * u,
      u: u * 0.9,
      over: 0.4 + over,
      turn,
      crack: 1,
      legs: 1,
      walk: x / (0.5 * u),
    });
    return;
  }
  const over = Math.max(0, (lies - y) / u);
  // Behind the number and on it there is nothing for its shade to lie on; of those that run to her it lies already.
  if (c.place !== 'behind' && c.place !== 'huddle' && over < 2.5) shade(ctx, c);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(turn);
  if (c.wears === 'egg') {
    // This one came out the wrong way up: its legs are out of the top.
    for (const side of [-1, 1])
      lay(ctx, 'leg', {
        x: side * 0.24 * u,
        y: -1.42 * u,
        u: u * 0.86,
        turn: Math.PI + side * 0.28 + Math.sin(f.t / 85 + side) * 0.3,
      });
    lay(ctx, 'topOpen', { x: 0, y: -0.02 * u, u: u * 0.92, squash });
  } else {
    // In a half shell it sits in it, not on it.
    const cup = c.wears === 'cup' || c.wears === 'shut';
    const low = c.wears === 'shut' ? -0.42 : cup ? -0.12 : 0;
    const now = { is: c.pose, was: c.was ?? c.pose, for: c.since ?? Infinity };
    layPose(ctx, now, { x: 0, y: low * u, u, squash });
    if (cup) lay(ctx, 'frontPale', { x: 0, y: 0.1 * u, u: u * 1.02, squash });
    if (c.wears === 'hat')
      lay(ctx, i < 0 ? 'lidHoney' : 'lidPale', {
        x: (hat > 0 ? 0 : (HATS[c.pose]?.[0] ?? 0.04)) * u,
        y: (-1.5 * (1 - squash) - (HATS[c.pose]?.[1] ?? 0) - hat * 2.6) * u,
        u: u * 0.98,
        turn: 0.1 + hat * 5.7,
      });
  }
  ctx.restore();
}
/** Where its head is in some poses, from where it mostly is: the shell on it goes along. */
const HATS: Partial<Record<Pose, readonly [number, number]>> = {
  sideR: [0.14, 0],
  sideL: [-0.12, 0],
  wow: [0.04, 0.06],
  cheer2: [0.04, 0],
  doze: [0.04, -0.42],
};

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
    lay(ctx, part, { x, y, u: egg.u * size, turn: n + (vx + 1) * s * 2.4, a: seen });
  };
  // The first wears its lid, the second is still in there.
  if (i > 1) flies(0, i % 2 === 0 && i !== 6 ? -3.4 : 3.4, 9.5, kind(i, 'lidPale', 'lidHoney'), 1.2);
  for (let n = 0; n < 7; n++) {
    const by = (salt: number): number => chance(n + i * 9, salt);
    const part = (['bit0', 'bit1', 'bit2'] as const)[n % 3] ?? 'bit0';
    flies(n, (by(21) - 0.5) * 11, mix(5, 11, by(22)), part, mix(0.35, 0.75, by(23)));
  }
}

/** Feathers thrown up from a spot, `count` of them, as `wide` as that, then sinking from side to side for `long` ms. */
function drawPlumes(
  ctx: CanvasRenderingContext2D,
  from: Spot,
  ms: number,
  q: number,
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
      x: from.x + (way * wide * out + sways) * q,
      y: from.y + (sinks - mix(120, 560, by(5)) * out * (1 - 0.35 * Math.abs(way))) * q,
      u: q * mix(24, 44, by(6)),
      turn: way * 1.4 + Math.sin(ms / 420 + n) * 0.7,
      a: 1 - smooth(between(ms, long * 0.72, long)),
    });
  }
}

/** What the biggest egg lets out: warm, its middle no whiter than its edge. */
const shine = (): HTMLCanvasElement =>
  picture('chicks shine', 256, 256, (ctx) => {
    const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
    for (let i = 0; i <= 8; i++) g.addColorStop(i / 8, clear('#d98a35', 0.5 * (1 - smooth(i / 8)) ** 1.4));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
  });

/** Where each of the last ten numbers stands. */
const alone = ({ num }: Scene): Box => {
  const wide = 1.6 * (num.foot - num.top);
  return inked({ x: num.x - wide / 2, y: num.top, w: wide, h: num.foot - num.top }, num.top, num.foot);
};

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
  const side = Math.ceil(s.u * 5);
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
  for (const cell of cells({ ...f, text }, alone(s))) {
    on.font = fontOf(f, cell.h);
    for (const down of [0, 0.022, 0.045]) put(on, cell.ch, { ...cell, y: cell.y + down * cell.h });
  }
  on.restore();
  ctx.drawImage(on.canvas, x, y);
}

const HERE_I_AM: Row<Pose> = {
  330: 'plain',
  480: 'blink',
  560: 'yawn',
  760: 'cheer',
  1350: 'cheer2',
  1960: 'yawn',
  2150: 'doze',
};
/** The smallest chick, from the biggest egg: up it comes, looks at everybody, takes a deep breath, and is heard. */
function drawSmallest(ctx: CanvasRenderingContext2D, f: ShowFrame, s: Scene, past: number): void {
  const { stage, q } = s;
  // It stays under the time, or under the words.
  const top = { x: stage.x, y: stage.y - 58 * q };
  const cry = past - 760;
  const u = q * 46 * (1 + 0.34 * settle(cry / 120));
  const runs = between(past, 1500, 1800);
  const shell = {
    ...stage,
    u: (s.eggs[9]?.u ?? 0) * 1.1,
    squash: spring(past, 0.2) + spring(past - 1500, 0.12),
  };
  shadow(ctx, stage.x, stage.y - 0.05 * shell.u, 0.74 * shell.u, 1);
  lay(ctx, 'cupPale', shell);
  const does = at<Pose>(past, HERE_I_AM, 'up');
  if (runs > 0) {
    // It ends on its mother's head, along the nest and up: so much noise makes one very tired.
    const on = henTop(f, s);
    const goes = between(past, 1800, 2080);
    const steps = Math.abs(Math.sin(runs * Math.PI * 3));
    const before = {
      x: mix(top.x, on.x - 130 * q, runs),
      y: mix(top.y, stage.y - 90 * q, runs) - steps * q * 24,
    };
    const breath = goes < 1 ? -0.1 * Math.sin(goes * Math.PI) : Math.sin(f.t / 900) * 0.02;
    const spot = goes > 0 ? leap(before, on, goes, q * 60) : before;
    layPose(ctx, does, { ...spot, u, squash: breath + spring(past - 2080, 0.22) });
    lay(ctx, 'frontPale', shell);
    return;
  }
  const spot = leap({ x: stage.x, y: stage.y - q * 20 }, top, settle(between(past, 60, 330)), q * 40);
  if (cry > 0) spot.y -= Math.abs(Math.sin(cry / 95)) * q * 26 * (1 - between(past, 1250, 1500));
  const breath = 0.2 * between(past, 560, 740) * (1 - between(past, 760, 800));
  layPose(ctx, does, { ...spot, u, squash: spring(past - 330, 0.2) - breath });
  lay(ctx, 'frontPale', shell);
}

/** How long ago chick `i` came out of its egg, ms; below zero, how long it still is until then. */
const hatched = (f: ShowFrame, i: number): number =>
  f.left === null ? -Infinity : (9 - i) * 1000 + (f.past === null ? -f.left : resting(f.past));
/** Chick `i` at a moment, -1 the cousin; null for one that is in its egg. */
export function chickAt(f: ShowFrame, i: number, s = sceneOf(f)): Chick | null {
  const age = hatched(f, i);
  if (i >= 0 && age < 0) return null;
  const c = i < 0 ? cousinNow(f, s, sneakOf(f)) : chickNow(f, s, i, age);
  return f.past === null ? c : dancing(s, i, c, resting(f.past));
}

export const chicks: DrawShow = (ctx, f) => {
  const s = sceneOf(f);
  const { left } = f;
  const { num, q, stage } = s;
  const past = f.past === null ? null : resting(f.past);
  const sneak = sneakOf(f);
  const age = (i: number): number => hatched(f, i);
  const out = s.eggs.slice(0, 9).flatMap((egg, i) => {
    const c = chickAt(f, i, s);
    return c ? [{ i, egg, c }] : [];
  });
  const cousin = chickAt(f, -1, s);
  const all = cousin ? [{ i: -1, c: cousin }, ...out] : out;
  const lot = (place: Chick['place']): void => {
    for (const { i, c } of all) if (c.place === place) drawChick(ctx, f, i, c);
  };

  drawBarn(ctx, f, s);
  const warm = past === null ? 0 : settle(past / 500) * (1 - 0.6 * between(past, 1200, 2400));
  if (warm > 0) {
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.6 * warm;
    ctx.drawImage(shine(), num.x - 900 * q, stage.y - 980 * q, 1800 * q, 1400 * q);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }
  drawDust(ctx, f, s);
  if (past !== null)
    // What flies up at zero flies behind the time.
    drawPlumes(ctx, { x: num.x, y: s.ground }, past - 60, q, {
      count: f.message ? 12 : 30,
      wide: 820,
      long: 2440,
    });
  // Of what is sneezed out nothing flies over the number.
  drawPlumes(ctx, { x: s.left.x + s.u, y: s.left.y - s.u }, age(5) - 940, q * 0.8, {
    count: 9,
    wide: 420,
    long: 1500,
  });
  drawUnderLabel(ctx, f);
  drawHen(ctx, f, s, sneak);
  if (past !== null && f.message) drawQuiet(ctx, f, hush, 0.9 * smooth(between(past, 0, 700)));
  const moved = jolt(f, s, age);
  ctx.save();
  if (lastSecond(f) !== null) onNumber(ctx, s, moved);
  drawTime(ctx, f, chicksTime(f), alone(s), { hush, quiet: 0, from: 1.12, to: 0.8 });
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
  // Where one hatched its shell stays; not where it took it along, or ran it to pieces.
  const shells = (whole: boolean): void => {
    for (const { i, egg } of out) {
      if (i === 1 || i === 2 || i === 6) continue;
      const part = whole ? kind(i, 'cupPale', 'cupHoney') : kind(i, 'frontPale', 'frontHoney');
      if (whole) shadow(ctx, egg.x, egg.y - 0.05 * egg.u, 0.74 * egg.u, 1);
      lay(ctx, part, { ...egg, squash: spring(age(i), 0.2) });
    }
  };
  for (const { c } of all) if (c.place === 'huddle') shade(ctx, c);
  shells(true);
  lot('nest');
  shells(false);
  // The nearest to her is the furthest back, so that every face is seen.
  for (const { i, c } of [...all].reverse()) if (c.place === 'huddle') drawChick(ctx, f, i, c);
  // Where they lie in the straw it is darker.
  for (const { x, y, u } of s.eggs) if (past === null) sunk(ctx, x, y, u);
  drawBefore(ctx, f, s);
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
    const u = big.u * mix(1, 1.1, p);
    const spot = leap(big, stage, smooth(p), q * 60);
    const over = (mix(big.y, stage.y, smooth(p)) - spot.y) / u;
    drawEgg(ctx, 9, { ...spot, u, over, crack: 1, turn, squash: spring(a - 520, 0.2) });
  }
  // The seventh takes its egg along, until it runs into the number.
  for (const { i, egg, c } of out)
    drawBurst(ctx, i, i === 6 ? { ...c, u: c.u * 0.9 } : egg, i === 6 ? age(i) - UP : age(i));
  lot('front');
  if (past === null) return;
  drawBurst(ctx, 9, { ...stage, u: (big?.u ?? 0) * 1.1 }, past);
  drawPlumes(ctx, { x: s.hen.x, y: s.hen.y - 150 * q }, past - FLUFFS, q, {
    count: 14,
    wide: 300,
    long: 940,
  });
  drawSmallest(ctx, f, s, past);
};
