import { lay, type Look, type PartName } from './brood';
import { inked } from '../others/cast';
import type { Box, ShowFrame } from '../frame';
import { between, cells, chance, labelled, lastSecond, mix, resting, settle, smooth, unit } from '../kit';

/*
 * Where "Ten little chicks" plays (alpha.31): the nest, the ten eggs in it before they hatch, and the hen. While she
 * sleeps, eggs put out two legs and tiptoe off along the edge, and sit as if nothing were when she opens an eye.
 */

export interface Spot {
  x: number;
  y: number;
}
export interface Scene {
  /** An upright screen: the hen sits in the middle, not at the right. */
  tall: boolean;
  /** A thousandth of the picture's height, or of its width where that is the shorter. */
  k: number;
  nest: { x: number; y: number; w: number; h: number };
  /** Where each egg stands, and half its height. */
  eggs: readonly (Spot & { u: number })[];
  /** Where the cousin stands, who is out already. */
  cousin: Spot & { u: number };
  /** What the hen sits on, how large she is, where her head is over that, in her own units. */
  hen: Spot & { u: number; headX: number; headY: number };
  /** Where the time stands: its box, top and foot. */
  time: readonly [Box, number, number];
  /** The large single number: its middle, top, foot, and half its width. */
  num: { x: number; top: number; foot: number; half: number };
  /** Where a chick stands beside that number, and how large it is there. */
  left: Spot;
  right: Spot;
  u: number;
  /** Where the biggest egg opens, before the nest. */
  stage: Spot;
}

/** Where the time's last digit ends. */
const inkRight = (f: ShowFrame, text: string, time: Box): number => {
  const last = cells({ ...f, text }, time).at(-1);
  return last ? last.x + last.w * 0.94 : f.w / 2;
};

/** Where the time stands. */
export const chicksTime = (f: ShowFrame): Box => inked(...sceneOf(f).time);

export function sceneOf(f: ShowFrame): Scene {
  const { w, h, numbers: n } = f;
  const tall = h > w * 1.1;
  const k = Math.min(h, w * 0.9) / 1000;
  const wide = w * (tall ? 0.98 : 0.93);
  const nest = { x: (w - wide) / 2, w: wide, h: wide / 5, y: 0 };
  nest.y = h * (tall ? 0.965 : 0.995) - nest.h * 0.83;
  const stand = nest.y + nest.h * 0.48;
  const from = nest.x + wide * (tall ? 0.075 : 0.112);
  const step = ((tall ? w - from : w * 0.985 - 408 * k) - k * 46 - from) / 9;
  const size = Math.min(k * 72, step / 1.55);
  // The numbers stand clear of the eggs (of the hen, on an upright screen), and of a label over them.
  const clear = tall ? nest.y + nest.h * 0.4 - w * 0.52 : stand - 2.1 * size;
  // At the end chicks dance under them, taller than their eggs were; upright, one sits on the hen's head.
  const lifts = tall && f.past !== null ? 0.075 * h : 0;
  const time = [
    n,
    // On a squarer screen they leave the hen her corner.
    Math.max(labelled(f) ? n.y : 0, n.y + n.h * mix(0.1, 0.02, between(w / h, 1.4, 1.7)) - lifts),
    Math.min(n.y + n.h * 0.9, clear + (tall ? 0.1 * h : f.past === null ? 0 : -0.6 * size)) - lifts,
  ] as const;
  const ink = Math.min(h * 0.58, w * 0.6);
  const foot = Math.min(n.y + n.h * 0.9, n.y + n.h / 2 + ink * 0.62, clear);
  const top = Math.max(foot - ink, labelled(f) ? n.y : h * 0.06);
  const half = (foot - top) * 0.345;
  const num = { x: n.x + n.w / 2, top, foot, half };
  // The hen has what is free beside the numbers, and grows and shrinks into it as they change.
  const last = lastSecond(f);
  const free = (text: string, one: number | null): number =>
    (w - (one === null ? inkRight(f, text, inked(...time)) : num.x + half * (one === 10 ? 2.1 : 1.05))) / k;
  const over = f.past === null ? null : resting(f.past);
  const room = f.text === '' ? 400 : free(f.text, last);
  const before =
    f.was === ''
      ? room
      : over !== null
        ? free('', 1)
        : free(f.was, last === null || last === 10 ? null : last + 1);
  // At zero she is quicker: the time is wide at once.
  const has = mix(before, room, settle(f.since / (over === null ? 700 : 260)));
  const open = between(has, 130, 380);
  const u = tall ? w * 0.158 : k * mix(118, 152, open);
  // A message has the middle: she sits lower for it.
  const sits = f.message && over !== null && !tall ? 0.6 * smooth(between(over, 0, 450)) : 0;
  const x = tall ? w / 2 : w * 0.985 - 1.5 * u;
  const hen = {
    x,
    y: tall ? nest.y + nest.h * 0.4 : nest.y + nest.h * 0.6 + 0.02 * h + sits * u,
    u,
    // Her face is clear of the last digit.
    headX: tall ? -0.35 : Math.max(-0.16, Math.min(0.45, (w - has * k - x) / u + 0.95)),
    headY: tall ? 1.95 : mix(1.45, 1.9, open),
  };
  const eggs = Array.from({ length: 10 }, (_, i) => ({
    x: from + i * step,
    y: stand + (i % 2 === 0 ? -0.02 : 0.03) * nest.h,
    u: size * (i === 9 ? 1.2 : 0.95 + 0.08 * chance(i, 3)),
  }));
  const own = Math.min(k * 118, (w / 2 - half) / 2.5);
  return {
    tall,
    k,
    time,
    nest,
    eggs,
    // On the edge of the nest; on an upright screen the eggs have all of that, and it stands before it.
    cousin: {
      x: tall ? w * 0.88 : nest.x + wide * 0.043,
      y: nest.y + nest.h * (tall ? 0.98 : 0.6),
      u: Math.min(k * 56, size * 0.8),
    },
    hen,
    num,
    u: own,
    left: { x: num.x - half - own * 1.32, y: foot + own * 0.2 },
    right: { x: num.x + half + own * 1.3, y: foot + own * 0.2 },
    stage: { x: num.x, y: nest.y + nest.h * 0.77 },
  };
}

/** How much something is squashed `ms` after it lands: springs there and back, less each time. */
export const spring = (ms: number, a = 0.2, slow = 150): number =>
  ms < 0 || !Number.isFinite(ms) ? 0 : a * Math.exp(-ms / slow) * Math.cos(ms / 42);

/** What something is from when on (ms). */
export type Row<T> = Readonly<Record<number, T>>;
/** What it is at `ms`, for how long it has been that, and what it was before. */
export function at<T>(ms: number, row: Row<T>, first: T): { is: T; was: T; for: number } {
  let now = { is: first, was: first, for: ms };
  for (const [from, is] of Object.entries(row))
    if (ms >= Number(from)) now = { is, was: now.is, for: ms - Number(from) };
  return now;
}

/** An egg at a moment: how it stands, how far it is cracked, which way somebody looks out of it. */
export interface Egg extends Spot {
  u: number;
  turn?: number;
  squash?: number;
  crack?: number;
  peeps?: 'left' | 'right' | 'shut' | null;
  /** Its feet are out before it, and a tuft of down at its top: how far they wag. */
  feet?: number | null;
  /** On its own two legs, so far out (0 to 1), and how many steps it has gone. */
  legs?: number;
  walk?: number;
}
/** Every third egg is of the other kind. */
export const kind = (i: number, cream: PartName, honey: PartName): PartName => (i % 3 === 1 ? honey : cream);
/** The point an egg stands on, in its picture. */
export const EGG_FOOT = [0.5, 0.905] as const;
/** Where a leg hangs, in its picture. */
export const LEG = [0.5, 0.295] as const;

/** The crack round an egg, from its left side to its right: shares of its half height, from its middle. */
const CRACK = [
  [-0.76, 0.06],
  [-0.52, -0.2],
  [-0.3, 0.12],
  [-0.06, -0.18],
  [0.16, 0.14],
  [0.4, -0.2],
  [0.6, 0.06],
  [0.76, -0.1],
] as const;

export function drawEgg(ctx: CanvasRenderingContext2D, i: number, egg: Egg): void {
  const { x, y, u, turn = 0, squash = 0, crack = 0, peeps = null, feet = null, legs = 0, walk = 0 } = egg;
  if (legs > 0) {
    for (const side of [0, 1]) {
      const p = (walk + side) * Math.PI;
      lay(ctx, 'step', {
        x: x + (side - 0.5) * 0.5 * u,
        y: y - (0.12 + (walk === 0 ? 0 : 0.16 * Math.max(0, Math.cos(p)))) * u,
        u: 0.75 * legs * u,
        turn: walk === 0 ? 0 : Math.sin(p) * 0.6,
        foot: LEG,
      });
    }
  }
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(turn);
  ctx.scale(1 + squash * 0.8, 1 - squash);
  if (feet !== null) lay(ctx, 'tuft', { x: 0, y: -1.9 * u, u: 1.15 * u, turn: 0.1 + feet * 0.6 });
  const look =
    peeps === null
      ? kind(i, 'cream', 'honey')
      : peeps === 'shut'
        ? kind(i, 'shutCream', 'shutHoney')
        : peeps === 'left'
          ? kind(i, 'leftCream', 'leftHoney')
          : kind(i, 'rightCream', 'rightHoney');
  lay(ctx, look, { x: 0, y: 0, u, foot: EGG_FOOT });
  if (feet !== null && legs < 0.5) {
    // It sits as a baby does, its toes up.
    for (const side of [-1, 1])
      lay(ctx, 'step', {
        x: side * 0.36 * u,
        // Those that stand lower in the straw lift theirs higher.
        y: (i % 2 === 0 ? 0 : -0.1) * u,
        u: 0.62 * u,
        turn: Math.PI + side * 0.2 + feet,
        foot: LEG,
      });
  }
  if (crack > 0 && peeps === null) drawCrack(ctx, i, u, crack);
  ctx.restore();
}

function drawCrack(ctx: CanvasRenderingContext2D, i: number, u: number, crack: number): void {
  ctx.lineJoin = 'round';
  // From where it began, out to both sides; a light edge under the dark, for its thickness.
  const start = 2 + (i % 4);
  const far = Math.ceil(crack * 6);
  for (const [ink, wide, down] of [
    ['#fffaf0', 0.07, 0.045],
    ['#7a3f0c', 0.06, 0],
  ] as const) {
    ctx.strokeStyle = ink;
    ctx.lineWidth = wide * u;
    ctx.beginPath();
    for (const way of [-1, 1]) {
      for (let s = 0; s <= far; s++) {
        const p = CRACK[start + way * s];
        if (!p) break;
        const point = [p[0] * u, (p[1] - 1.08 + down) * u] as const;
        if (s === 0) ctx.moveTo(...point);
        else ctx.lineTo(...point);
      }
    }
    ctx.stroke();
  }
}

/** How long one try to get away takes (ms). Its moments are in `sneaks` and in the hen's looks below. */
const TRY = 26_000;
/** The first egg that is off, how many behind each other, and how long ago the try began. */
export interface Sneak {
  who: number;
  count: number;
  q: number;
}
export function sneakOf(f: ShowFrame): Sneak | null {
  if (f.past !== null) return null;
  const q = f.t % TRY;
  // Only a try that ends before the last minute.
  if (f.left !== null && f.left - (TRY - q) < 58_000) return null;
  // One is off at first, then two in a file, then three.
  const nth = Math.floor(f.t / TRY);
  const count = 1 + (nth % 3);
  return { who: 3 + Math.floor(chance(nth, 71) * (6 - count)), count, q };
}
export const isOff = (sneak: Sneak | null, i: number): boolean =>
  sneak !== null && i >= sneak.who && i < sneak.who + sneak.count;

/**
 * Off it goes along the edge of the nest, on two legs and with its eyes open: the moment the hen opens one of hers it is
 * nothing but an egg, and when she opens both it runs home.
 */
function sneaks(s: Scene, i: number, egg: Egg, sneak: Sneak): Egg {
  const { q, who } = sneak;
  if (q < 9000 || q > 20_620) return { ...egg, turn: 0, squash: spring(q - 20_620, 0.24) };
  // Each a little after the one before it, but all stop at once.
  const late = 330 * (i - who);
  const step = (s.eggs[1]?.x ?? 0) - (s.eggs[0]?.x ?? 0);
  const [near, far] = [1.3 * step, Math.min(3.3, who - 0.1) * step];
  const first = between(Math.min(q, 13_050) - late, 10_700, 13_050);
  const second = between(Math.min(q, 18_400) - late, 16_500, 18_400);
  const went = near * first + (far - near) * second;
  const out = smooth(between(q - late, 9900, 10_300)) * (1 - smooth(between(q, 20_250, 20_600)));
  const hop =
    Math.sin(between(q - late, 9900, 10_300) * Math.PI) + Math.sin(between(q, 20_250, 20_600) * Math.PI);
  const sits = between(q, 13_060, 13_160) * (1 - between(q, 16_100, 16_300));
  const legs = between(q - late, 9300, 9450) * (1 - sits) * (1 - between(q, 20_300, 20_450));
  const runs = q > 18_800;
  const walks = runs ? q < 20_250 : (first > 0 && q < 13_050) || (second > 0 && q < 18_400);
  const walk = walks ? (q - late) / (runs ? 95 : 250) : 0;
  const scare = Math.sin(between(q, 18_400, 18_760) * Math.PI);
  const wakes = Math.sin(q / 60) * 0.12 * between(q, 9000, 9100) * (1 - between(q, 9250, 9300));
  const steps = walks ? 0.1 * Math.abs(Math.sin(walk * Math.PI)) : 0;
  return {
    x: egg.x - went * (1 - between(q, 18_800, 20_250)),
    y: egg.y + out * s.nest.h * 0.17 - (hop * 0.7 + legs * 0.58 + scare * 0.8 + steps) * egg.u,
    u: egg.u * (1 + 0.22 * out),
    peeps:
      legs < 0.5
        ? sits > 0
          ? 'shut'
          : egg.peeps
        : (q > 16_100 && q < 16_600) || (q > 18_400 && q < 18_800)
          ? 'right'
          : 'left',
    feet: legs > 0 || sits > 0 ? 0 : egg.feet,
    turn: walks ? (runs ? 0.24 : -0.08) + Math.sin(walk * Math.PI) * 0.09 : wakes,
    squash: spring(q - 13_160, 0.16) + spring(q - late - 9450, -0.18) - scare * 0.12,
    legs,
    walk,
  };
}

/** Who looks out of its egg from the start, so that nobody takes them for breakfast; two more do in the last minute. */
const LOOKOUTS = [0, 3, 5, 7, 8];
const LATER = [2, 4];
/** Where egg `i` looks: about, or at the seconds of the last minute; when the hen looks at them, they all shut their eyes. */
function peepsOf(f: ShowFrame, i: number, sneak: Sneak | null): Egg['peeps'] {
  const { left, t } = f;
  if (left === null || left > 10_000) {
    const hen = henNow(f, sneak);
    const looks = (look: Look): boolean => look === 'left' || look === 'cry' || look === 'wide';
    // Shut in a moment, and open again one after the other.
    const waits = looks(hen.is) ? 40 + 20 * i : 80 + 420 * chance(i, 17);
    if (looks(hen.for < waits ? hen.was : hen.is)) return 'shut';
    const blinks = 3400 + 1900 * chance(i, 6);
    if ((t + i * 1777) % blinks > blinks - 150) return 'shut';
  }
  if (left !== null && left <= 60_000) return Math.floor(left / 1000) % 2 === 0 ? 'left' : 'right';
  return chance(Math.floor((t + i * 613) / 1700), i + 40) < 0.5 ? 'left' : 'right';
}

/** Where an egg is, before it hatches. */
export function eggNow(f: ShowFrame, s: Scene, i: number, sneak: Sneak | null): Egg {
  const { left, t } = f;
  const gone = left === null ? 0 : 60_000 - left;
  const opens = 14_000 + i * 5000;
  const egg: Egg = { ...(s.eggs[i] ?? { x: 0, y: 0, u: 0 }) };
  if (LOOKOUTS.includes(i) || (LATER.includes(i) && gone > opens)) egg.peeps = peepsOf(f, i, sneak);
  // The sixth has its feet out and sees nothing: it is the one that will run into a number.
  if (egg.peeps || i === 6) egg.feet = egg.peeps === 'shut' ? 0 : 0.13 * Math.sin(t / 340 + i * 2);
  if (isOff(sneak, i) && sneak) return sneaks(s, i, egg, sneak);
  if (left === null || left > 60_000) {
    // Now and then one stirs in its sleep, or hops.
    const each = 3100 + 700 * chance(i, 5);
    const q = (t + i * 977) % each;
    const lot = chance(Math.floor((t + i * 977) / each) * 13 + i, 9);
    if (lot < 0.34) egg.turn = Math.sin(q / 70) * 0.16 * Math.sin(unit(q / 900) * Math.PI);
    else if (lot < 0.44) {
      egg.y -= egg.u * 0.5 * Math.sin(between(q, 140, 440) * Math.PI);
      egg.squash = q < 140 ? 0.12 * smooth(q / 140) : q < 440 ? -0.08 : spring(q - 440, 0.16);
    }
    return egg;
  }
  // The last minute: they shiver with each second, more and more, and crack.
  const q = f.since - 30 * i * chance(i, 8);
  const shiver = mix(0.03, 0.13, (gone / 60_000) ** 2);
  egg.turn = q > 0 && Number.isFinite(q) ? Math.sin(q / 26 + i) * shiver * Math.exp(-q / 420) : 0;
  egg.crack = between(gone, 6000 + 26_000 * chance(i, 12), 44_000 + 8000 * chance(i, 13));
  if (LATER.includes(i)) egg.squash = -spring(gone - opens, 0.18);
  if (left <= 10_000 && left > 9000) {
    // Ten: every one of them leaps.
    const p = between(10_000 - left, 40 + i * 22, 420 + i * 22);
    egg.y -= egg.u * 0.45 * Math.sin(p * Math.PI);
    egg.squash = p > 0 && p < 1 ? -0.1 : spring(9580 - left - i * 22, 0.2);
  }
  return egg;
}

/** The hen while an egg is off, and in the last minute, when sleep nearly has her again and again. */
const WATCHES: Row<Look> = {
  13000: 'half',
  13500: 'left',
  15200: 'half',
  15800: 'sleep',
  18400: 'cry',
  20700: 'proud',
  22400: 'half',
  24000: 'sleep',
};
const NODS: Row<Look> = {
  900: 'awake',
  2600: 'left',
  4600: 'proud',
  6600: 'awake',
  8200: 'half',
  10000: 'sleep',
};
/** Her look at each of the last ten seconds, from ten down. */
const TEN: readonly Look[] = [
  'wide',
  'cry',
  'wide',
  'sleep',
  'left',
  'awake',
  'cry',
  'wide',
  'cluck',
  'proud',
];

/** The hen's look, the one before it, for how long she has had it, and how far she leaps with it. */
function henNow(f: ShowFrame, sneak: Sneak | null): { is: Look; was: Look; for: number; leaps: number } {
  const { left, past } = f;
  if (past !== null) return { ...at<Look>(past, { 520: 'cluck', [FLUFFS]: 'proud' }, 'wide'), leaps: 0 };
  if (left !== null && left <= 10_000) {
    const n = Math.ceil(left / 1000);
    return {
      is: TEN[10 - n] ?? 'wide',
      was: TEN[9 - n] ?? 'sleep',
      for: n * 1000 - left,
      leaps: n === 10 ? 0.5 : 0.12,
    };
  }
  if (left !== null && left <= 60_000)
    return { ...at<Look>((60_000 - left) % 12_500, NODS, 'wide'), leaps: 0 };
  return sneak
    ? { ...at<Look>(sneak.q, WATCHES, 'sleep'), leaps: 0 }
    : { is: 'sleep', was: 'sleep', for: Infinity, leaps: 0 };
}
/** The top of the hen's head, where a chick can sit. */
export function henTop(f: ShowFrame, s: Scene): Spot {
  const { x, y, u, headX, headY } = s.hen;
  const now = henNow(f, null);
  return {
    x: x + headX * u,
    y: y - (headY + 0.5 + now.leaps * Math.sin(unit(now.for / 260) * Math.PI)) * u,
  };
}
/** When, after zero, she fluffs herself up. */
export const FLUFFS = 1430;
/** Where a chick leans on her then, and to which side: on an upright screen from both. */
export function huddle(s: Scene, i: number): Spot & { lean: number } {
  const { hen, eggs } = s;
  const y = (eggs[Math.max(0, i)]?.y ?? 0) + s.nest.h * 0.04;
  if (s.tall) {
    // The cousin has its own place there.
    if (i < 0) return { ...s.cousin, lean: 0 };
    const [side, nth] = i < 5 ? [-1, 4 - i] : [1, i - 5];
    const gap = (hen.x - 0.8 * hen.u - (eggs[0]?.x ?? 0)) / 4;
    return { x: hen.x + side * (0.8 * hen.u + nth * gap), y, lean: -0.2 * side };
  }
  return { x: hen.x - 0.66 * hen.u - (8 - i) * 1.62 * (eggs[4]?.u ?? 0), y, lean: 0.2 };
}

export function drawHen(ctx: CanvasRenderingContext2D, f: ShowFrame, s: Scene, sneak: Sneak | null): void {
  const { x, u, headX, headY } = s.hen;
  let { y } = s.hen;
  const past = f.past === null ? -1 : resting(f.past);
  const now = henNow(f, sneak);
  const asleep = now.is === 'sleep' || now.is === 'half';
  const breath = Math.sin(f.t / (asleep ? 900 : 420)) * (asleep ? 0.022 : 0.01);
  y -= now.leaps * Math.sin(unit(now.for / 260) * Math.PI) * u;
  let turn = 0;
  if (past >= 600) {
    // At zero joy nearly has her over backwards; up she rocks again, and is twice the hen she was.
    const tips = Math.sin(smooth(between(past, 1000, FLUFFS)) * Math.PI);
    turn =
      Math.sin(past / 90) * 0.09 * between(past, 600, 1000) * (1 - between(past, 1300, 1600)) + 0.5 * tips;
    y -= u * 0.35 * Math.sin(between(past, FLUFFS - 60, FLUFFS + 200) * Math.PI);
  }
  const fluffs = past - FLUFFS;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(turn);
  const lands = now.leaps > 0 ? spring(now.for - 260, 0.1) : 0;
  lay(ctx, fluffs < 0 ? 'body' : 'cosy', {
    x: 0,
    y: 0,
    u,
    squash: breath + lands - spring(fluffs, 0.2, 190),
  });
  // Asleep her head sinks, slowly; each new look comes with a little start.
  const turns = now.is === 'sleep' ? smooth(between(now.for, 0, 1800)) : settle(now.for / 160);
  const low = (look: Look): number => (look === 'sleep' ? 1 : look === 'half' ? 0.45 : 0);
  const sinks = mix(low(now.was), low(now.is), turns);
  const start = now.is === 'cry' || now.is === 'wide' ? 0.2 : 0.09;
  const beats = past >= 520 && fluffs < 0 ? Math.abs(Math.sin(past / 105)) * 0.12 : 0;
  // Looking at the eggs, she leans out from behind the numbers.
  const out = (look: Look): number => (look === 'left' || look === 'cry' ? 0.42 : 0);
  const leans = mix(out(now.was), out(now.is), settle(now.for / 180));
  const head = {
    x: (headX - sinks * 0.06 + leans) * u,
    y: (-headY + 0.36 + sinks * 0.2 + breath * 2 - beats) * u,
  };
  const nod = Math.sin(f.t / (asleep ? 900 : 700)) * (asleep ? 0.035 : 0.02);
  const squash = now.is === 'sleep' ? 0 : -spring(now.for, start);
  lay(ctx, now.is, { ...head, u, turn: -sinks * 0.13 + nod, squash });
  if (now.is === 'sleep' && now.for > 1800) {
    // A feather dances on her breath.
    const lift = 0.5 + 0.5 * Math.sin(f.t / 900 - 1.2);
    const up = 0.5 + 0.7 * lift * smooth(between(now.for, 1800, 3000));
    const drift = Math.sin(f.t / 1400) * 0.14;
    const seen = between(now.for, 1800, 2400);
    lay(ctx, 'brown', {
      x: head.x + drift * u,
      y: head.y - up * u,
      u: 0.2 * u,
      turn: 1.3 + drift * 3,
      a: seen,
    });
  }
  ctx.restore();
}
