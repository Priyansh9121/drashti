import { ART, lay, type Look, type PartName, type Pose } from './brood';
import { inked } from '../others/cast';
import type { Box, ShowFrame } from '../frame';
import {
  between,
  chance,
  clear,
  LABEL_FOOT,
  labelled,
  mix,
  picture,
  resting,
  settle,
  smooth,
  unit,
} from '../kit';

/*
 * Where "Ten little chicks" plays (alpha.31, anew in alpha.32): the barn, the ten eggs in the straw before they hatch, and
 * the hen. While she sleeps, eggs put out two legs and tiptoe off, and sit as if nothing were when she opens an eye.
 * Places are told in the points of the barn's picture, 1920 by 1080, as they lie on a 16:9 screen.
 */

export interface Spot {
  x: number;
  y: number;
}
export interface Scene {
  /** An upright screen: the hen sits in the middle, not at the right. */
  tall: boolean;
  /** Canvas pixels to a point, for all that lives. */
  q: number;
  /** The barn: canvas pixels to a point of it, and where its upper left corner is. */
  barn: { z: number; x: number; y: number };
  /** Where the straw is that the eggs lie in. */
  ground: number;
  /** Where each egg stands, and half its height. */
  eggs: readonly (Spot & { u: number })[];
  /** Where the cousin stands, who is out already. */
  cousin: Spot & { u: number };
  /** Where the hen sits: the point of the picture HEN is there. */
  hen: Spot;
  /** Where the time stands: its room, its top and foot. */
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

/** The hen's place in the picture; from where to where she reaches at its right. */
const HEN = { x: 1640, y: 830, from: 1345 };
/** Where the eggs lie in the picture, and their feet from the ground line. */
const EGGS_X = [345, 445, 578, 680, 803, 913, 1030, 1150, 1262, 1408] as const;
const EGGS_Y = [4, 17, 7, 21, 11, 18, 6, 20, 9, 25] as const;
const GROUND = 835;
/** The straw before the eggs begins here in the picture. */
const BEFORE = 760;
/** Half an egg's height and a chick's half height, in points. */
const [EGG, CHICK] = [84, 118];

/** Where the time stands. */
export const chicksTime = (f: ShowFrame): Box => inked(...sceneOf(f).time);

export function sceneOf(f: ShowFrame): Scene {
  const { w, h } = f;
  const tall = h > w * 1.1;
  const q = tall ? Math.min(w / 1130, h / 1700) : Math.min(h / 1080, (w / 1920) * 1.06);
  // A wide screen loses a little of the roof; what is still missing at its right is the barn mirrored.
  const z = tall ? h / 1600 : mix(h / 1080, Math.max(h / 1080, w / 1920), 0.3);
  const foot = tall ? h : h + (1080 * z - h) * 0.25;
  const barn = { z, x: tall ? w / 2 - 900 * z : Math.min(0, (w - 1920 * z) / 2), y: foot - 1080 * z };
  const ground = barn.y + GROUND * z;
  const y = (at: number): number => ground + (at - GROUND) * q;
  const from = tall ? 0.085 * w : Math.max(345 * q, w - 505 * q - 1560 * q);
  const to = tall ? 0.915 * w : w - 505 * q;
  const size = Math.min(EGG * q, (to - from) / 9 / 1.2);
  const eggs = EGGS_X.map((x, i) => ({
    x: mix(from, to, tall ? i / 9 : (x - 345) / 1063),
    y: ground + (EGGS_Y[i] ?? 0) * q,
    u: size * (i === 9 ? 1.18 : 0.97 + 0.06 * chance(i, 3)),
  }));
  const hen = tall ? { x: w / 2 - 72 * q, y: ground - 62 * q } : { x: w - (1920 - HEN.x) * q, y: y(HEN.y) };
  const named = labelled(f) ? h * (LABEL_FOOT + 0.02) : 0;
  // The numbers have the wall between the window and the hen; upright, all of it over her.
  const end = tall ? w : hen.x - (HEN.x - HEN.from) * q;
  const middle = tall ? w / 2 : Math.min(w / 2, end * 0.66);
  const foot1 = tall ? hen.y - 500 * q : y(618);
  const top1 = Math.max(named, tall ? foot1 - Math.min(0.34 * h, 0.6 * w) : y(72));
  const half = (foot1 - top1) * 0.345;
  const wide = Math.min(middle - 0.03 * w, end - middle - 8 * q);
  const foot2 = tall ? foot1 - 30 * q : y(named > 0 ? 590 : 540);
  const top2 = Math.max(named, tall ? foot2 - 0.3 * h : y(170));
  const u = CHICK * q;
  const beside = half * 0.96 + 1.02 * u;
  return {
    tall,
    q,
    barn,
    ground,
    eggs,
    cousin: tall
      ? { x: 0.14 * w, y: ground + 92 * q, u: 104 * q }
      : { x: from - 195 * q, y: y(908), u: 126 * q },
    hen,
    time: [{ x: middle - wide, y: top2, w: 2 * wide, h: foot2 - top2 }, top2, foot2],
    num: { x: middle, top: top1, foot: foot1, half },
    u,
    // On the edge of the nest behind the eggs; upright, at the hen's sides.
    left: tall ? { x: 0.13 * w, y: ground - 74 * q } : { x: middle - beside, y: y(706) },
    right: tall ? { x: 0.87 * w, y: ground - 74 * q } : { x: middle + beside, y: y(706) },
    stage: { x: tall ? w / 2 : middle + 150 * q, y: y(916) },
  };
}

/** A point of the hen in the picture, where she sits now. */
const ofHen = (s: Scene, x: number, y: number): Spot => ({
  x: s.hen.x + (x - HEN.x) * s.q,
  y: s.hen.y + (y - HEN.y) * s.q,
});

/** The barn: on an upright screen its boards go on over it, on a wide one it goes on at the right, mirrored. */
export function drawBarn(ctx: CanvasRenderingContext2D, f: ShowFrame, { barn }: Scene): void {
  const { z, x, y } = barn;
  if (y > 0) {
    const [from, wide] = [-x / z, f.w / z];
    ctx.drawImage(ART.barn, from, 2, wide, 240, 0, 0, f.w, y + 242 * z);
    ctx.drawImage(ART.barn, from, 240, wide, 840, 0, y + 240 * z, f.w, 840 * z);
  } else
    onward(ctx, f, x + 1920 * z, () => {
      ctx.drawImage(ART.barn, x, y, 1920 * z, 1080 * z);
    });
}
/** What `draw` lays, and once more turned about its right `edge` where the screen is wider. */
function onward(ctx: CanvasRenderingContext2D, f: ShowFrame, edge: number, draw: () => void): void {
  draw();
  if (edge >= f.w - 0.5) return;
  ctx.save();
  // A hair over it, or a line shows between them.
  ctx.translate(2 * edge - 1, 0);
  ctx.scale(-1, 1);
  draw();
  ctx.restore();
}
/** The stalks before the eggs, once more, so that they lie in the straw and not on it. */
export function drawBefore(ctx: CanvasRenderingContext2D, f: ShowFrame, { barn }: Scene): void {
  const { z, x, y } = barn;
  onward(ctx, f, x + 1920 * z, () => {
    ctx.drawImage(ART.before, x, y + BEFORE * z, 1920 * z, ART.before.height * z);
  });
}
/** The wall behind a label, a little darker. */
export function drawUnderLabel(ctx: CanvasRenderingContext2D, f: ShowFrame): void {
  if (!labelled(f)) return;
  ctx.globalAlpha = 0.55;
  ctx.drawImage(dark(), 0.12 * f.w, -0.1 * f.h, 0.76 * f.w, 0.4 * f.h);
  ctx.globalAlpha = 1;
}

/** Dust in the early sun: `MOTES` of it, each on its own slow way; none where the numbers stand. */
const MOTES = 34;
export function drawDust(ctx: CanvasRenderingContext2D, f: ShowFrame, s: Scene): void {
  const mote = picture('chicks mote', 32, 32, (on) => {
    const g = on.createRadialGradient(16, 16, 0, 16, 16, 16);
    g.addColorStop(0, 'rgba(255, 226, 170, 1)');
    g.addColorStop(0.35, 'rgba(255, 206, 140, 0.55)');
    g.addColorStop(1, 'rgba(255, 190, 120, 0)');
    on.fillStyle = g;
    on.fillRect(0, 0, 32, 32);
  });
  for (let n = 0; n < MOTES; n++) {
    const long = mix(11_000, 24_000, chance(n, 31));
    const turn = f.t / long + chance(n, 32);
    const p = turn % 1;
    const by = (salt: number): number => chance(n + 57 * Math.floor(turn), salt);
    // Down along the light, with the air.
    const x = f.w * (by(33) + 0.09 * p) + 14 * s.q * Math.sin(f.t / 2300 + n);
    const y = s.ground * mix(0.02, 0.86, by(34)) + s.q * (90 * p + 10 * Math.sin(f.t / 1700 + 2 * n));
    const r = s.q * mix(2.2, 6, by(35) ** 3);
    ctx.globalAlpha = 0.6 * Math.sin(p * Math.PI) * mix(0.35, 1, by(36));
    ctx.drawImage(mote, x - r, y - r, 2 * r, 2 * r);
  }
  ctx.globalAlpha = 1;
}

/** A soft dark of the barn's own brown. */
const dark = (): HTMLCanvasElement =>
  picture('chicks dark', 96, 96, (on) => {
    const g = on.createRadialGradient(48, 48, 0, 48, 48, 48);
    for (let i = 0; i <= 6; i++) g.addColorStop(i / 6, clear('#1a0c03', (1 - smooth(i / 6)) * 0.95));
    on.fillStyle = g;
    on.fillRect(0, 0, 96, 96);
  });
/** The shade of what stands at `x`, `y`, so wide to each side: close under it, and away from the sun to the right. */
export function shadow(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, a: number): void {
  if (a <= 0.01) return;
  const was = ctx.globalAlpha;
  ctx.globalAlpha = was * unit(a);
  ctx.drawImage(dark(), x - 1.2 * r, y - 0.36 * r, 2.5 * r, 0.74 * r);
  ctx.globalAlpha = was * unit(a) * 0.7;
  ctx.drawImage(dark(), x - 0.7 * r, y - 0.5 * r, 3.8 * r, 0.95 * r);
  ctx.globalAlpha = was;
}

/** The dark at the foot of an egg `u` high to its middle, over it and the straw. */
export function sunk(ctx: CanvasRenderingContext2D, x: number, y: number, u: number): void {
  ctx.globalAlpha = 0.5;
  ctx.drawImage(dark(), x - 0.95 * u, y - 0.26 * u, 1.9 * u, 0.44 * u);
  ctx.globalAlpha = 1;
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

/** One look goes over into the next in this, ms. */
const TURNS = 130;
/** Lays `was` and `is` over each other as the one becomes the other: never a dark moment, never a leap. */
export function turning(
  is: PartName,
  was: PartName,
  since: number,
  draw: (part: PartName, a: number) => void,
  slow = TURNS,
): void {
  const p = is === was ? 1 : unit(since / slow);
  if (p < 1) draw(was, 1 - smooth(unit(2 * p - 1)));
  draw(is, smooth(unit(2 * p)));
}

/** Lays a chick down in its pose, going over from the one before it. */
export function layPose(
  ctx: CanvasRenderingContext2D,
  now: { is: Pose; was: Pose; for: number },
  how: { x: number; y: number; u: number; turn?: number; squash?: number },
): void {
  const part = (pose: Pose): PartName => (pose === 'blink' ? 'plain' : pose);
  turning(part(now.is), part(now.was), now.for, (name, a) => {
    lay(ctx, name, { ...how, a });
  });
  if (now.is === 'blink') lay(ctx, 'plainLids', { ...how, a: smooth(unit(now.for / 60)) });
}

/** An egg at a moment: how it stands, how far it is cracked, which way somebody looks out of it. */
export interface Egg extends Spot {
  u: number;
  turn?: number;
  squash?: number;
  crack?: number;
  peeps?: 'left' | 'right' | 'shut' | null;
  /** The feet of the one that lies on its back: how far they wag. */
  feet?: number | null;
  /** On its own two legs, so far out (0 to 1), and how many steps it has gone. */
  legs?: number;
  walk?: number;
  /** How high it is over the straw, in its half heights. */
  over?: number;
}
/** Every third egg is of the other kind. */
export const kind = (i: number, pale: PartName, honey: PartName): PartName => (i % 3 === 1 ? honey : pale);
/** The one that is out with its feet first. */
export const UPSIDE = 6;

export function drawEgg(ctx: CanvasRenderingContext2D, i: number, egg: Egg): void {
  const { x, y, u, turn = 0, squash = 0, crack = 0, peeps = null, feet = null, legs = 0, walk = 0 } = egg;
  const { over = 0 } = egg;
  shadow(ctx, x + 0.15 * over * u, y + over * u - 0.05 * u, 0.74 * u, (1 - 0.35 * legs) / (1 + 1.6 * over));
  if (legs > 0) {
    for (const side of [0, 1]) {
      const p = (walk + side) * Math.PI;
      lay(ctx, 'leg', {
        x: x + (side - 0.5) * 0.5 * u,
        y: y - (0.14 + (walk === 0 ? 0 : 0.16 * Math.max(0, Math.cos(p)))) * u,
        u: 0.95 * legs * u,
        turn: walk === 0 ? 0 : Math.sin(p) * 0.6,
      });
    }
  }
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(turn);
  ctx.scale(1 + squash * 0.8, 1 - squash);
  const own = { x: 0, y: 0, u };
  if (i === UPSIDE && legs === 0) {
    lay(ctx, 'belly', own);
    for (const side of [-1, 1])
      lay(ctx, 'toes', { x: side * 0.36 * u, y: -0.92 * u, u, turn: side * 0.3 + (feet ?? 0) * 1.4 });
  } else if (peeps === null) {
    lay(ctx, kind(i, 'eggPale', 'eggHoney'), own);
    lay(ctx, kind(i, 'crackPale', 'crackHoney'), { ...own, a: crack });
  } else
    lay(
      ctx,
      peeps === 'shut'
        ? kind(i, 'shutPale', 'shutHoney')
        : peeps === 'left'
          ? kind(i, 'leftPale', 'leftHoney')
          : kind(i, 'rightPale', 'rightHoney'),
      own,
    );
  ctx.restore();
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
  const over = hop * 0.7 + legs * 0.6 + scare * 0.55 + steps;
  return {
    x: egg.x - went * (1 - between(q, 18_800, 20_250)),
    y: egg.y + out * 46 * s.q - over * egg.u,
    over,
    u: egg.u * (1 + 0.22 * out),
    peeps:
      legs < 0.5
        ? sits > 0
          ? 'shut'
          : egg.peeps
        : (q > 16_100 && q < 16_600) || (q > 18_400 && q < 18_800)
          ? 'right'
          : 'left',
    feet: egg.feet ?? null,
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
  if (i === UPSIDE) egg.feet = 0.13 * Math.sin(t / 340 + i * 2);
  if (isOff(sneak, i) && sneak) return sneaks(s, i, egg, sneak);
  if (left === null || left > 60_000) {
    // Now and then one stirs in its sleep, or hops.
    const each = 3100 + 700 * chance(i, 5);
    const q = (t + i * 977) % each;
    const lot = chance(Math.floor((t + i * 977) / each) * 13 + i, 9);
    if (lot < 0.34) egg.turn = Math.sin(q / 70) * 0.16 * Math.sin(unit(q / 900) * Math.PI);
    else if (lot < 0.44) {
      egg.over = 0.32 * Math.sin(between(q, 140, 440) * Math.PI);
      egg.squash = q < 140 ? 0.12 * smooth(q / 140) : q < 440 ? -0.08 : spring(q - 440, 0.16);
    }
    egg.y -= (egg.over ?? 0) * egg.u;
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
    egg.over = 0.45 * Math.sin(p * Math.PI);
    egg.squash = p > 0 && p < 1 ? -0.1 : spring(9580 - left - i * 22, 0.2);
    egg.y -= egg.over * egg.u;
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
export function henNow(
  f: ShowFrame,
  sneak: Sneak | null,
): { is: Look; was: Look; for: number; leaps: number } {
  const { left, past } = f;
  if (past !== null) return { ...at<Look>(past, { 520: 'cluck', [FLUFFS]: 'proud' }, 'wide'), leaps: 0 };
  if (left !== null && left <= 10_000) {
    const n = Math.ceil(left / 1000);
    return {
      is: TEN[10 - n] ?? 'wide',
      was: TEN[9 - n] ?? 'sleep',
      for: n * 1000 - left,
      leaps: n === 10 ? 1 : 0.4,
    };
  }
  if (left !== null && left <= 60_000)
    return { ...at<Look>((60_000 - left) % 12_500, NODS, 'wide'), leaps: 0 };
  return sneak
    ? { ...at<Look>(sneak.q, WATCHES, 'sleep'), leaps: 0 }
    : { is: 'sleep', was: 'sleep', for: Infinity, leaps: 0 };
}
/** How far her whole body starts up with a look, in points of the picture. */
const start = (now: { for: number; leaps: number }): number =>
  -14 * now.leaps * Math.sin(unit(now.for / 260) * Math.PI);
/** The back of the hen's head, where a chick can sit. */
export function henTop(f: ShowFrame, s: Scene): Spot {
  const top = ofHen(s, 1528, 440);
  return { x: top.x, y: top.y + start(henNow(f, null)) * s.q };
}
/** When, after zero, she fluffs herself up. */
export const FLUFFS = 1430;
/** Where a chick leans on her then, and to which side: on an upright screen from both. */
export function huddle(s: Scene, i: number): Spot & { lean: number } {
  const { hen, eggs, q } = s;
  const y = s.ground + (i % 2 === 0 ? 8 : 24) * q;
  if (s.tall) {
    // The cousin has its own place there.
    if (i < 0) return { ...s.cousin, lean: 0 };
    const [side, nth] = i < 5 ? [-1, 4 - i] : [1, i - 5];
    const gap = (hen.x - 60 * q - (eggs[0]?.x ?? 0)) / 4.4;
    return { x: s.stage.x + side * (60 * q + nth * gap), y, lean: -0.09 * side };
  }
  return { x: ofHen(s, 1500, 0).x - (8 - i) * 111 * q, y, lean: 0.1 };
}

/** Which piece her head is in each look, and the lids that lie over it. */
const HEADS: Readonly<Record<Look, readonly [PartName, PartName | null]>> = {
  sleep: ['sleep', null],
  half: ['awake', 'henHalf'],
  awake: ['awake', null],
  left: ['left', null],
  cry: ['cry', null],
  wide: ['wide', null],
  cluck: ['cluck', null],
  proud: ['awake', 'henShut'],
};
/** The point her neck bends about, from the point she sits on. */
const NECK = { x: 1475 - HEN.x, y: 590 - HEN.y } as const;

export function drawHen(ctx: CanvasRenderingContext2D, f: ShowFrame, s: Scene, sneak: Sneak | null): void {
  const { q } = s;
  const past = f.past === null ? -1 : resting(f.past);
  const now = henNow(f, sneak);
  const asleep = now.is === 'sleep' || now.is === 'half';
  // Slowly in and out: she breathes with all of her.
  const breath = 0.011 * Math.sin(f.t / 900);
  let turn = 0;
  let laughs = 0;
  if (past >= 520) {
    // At zero joy nearly has her over backwards; up she rocks again, and is twice the hen she was.
    laughs = between(past, 520, 700) * (1 - between(past, FLUFFS - 150, FLUFFS + 100));
    turn =
      0.012 * Math.sin(past / 90) * laughs +
      0.09 * Math.sin(smooth(between(past, 900, FLUFFS + 60)) * Math.PI);
  }
  const fluffs = past - FLUFFS;
  const wide = fluffs < 0 ? 0 : 0.055 * settle(fluffs / 260);
  shadow(ctx, s.hen.x - 25 * q, s.hen.y - 4 * q, 330 * q, 0.75);
  ctx.save();
  ctx.translate(s.hen.x + 90 * q, s.hen.y + start(now) * q);
  ctx.rotate(turn);
  ctx.scale(
    1 + wide - 0.4 * breath,
    1 + wide + breath - spring(fluffs, 0.05, 190) - spring(now.leaps > 0 ? now.for - 260 : -1, 0.012),
  );
  ctx.translate(-90 * q, 0);
  lay(ctx, 'body', { x: 0, y: 0, u: q });
  // Asleep her head sinks and rises with her breath; each new look comes with a little start.
  const nod = asleep ? 0.02 * Math.sin(f.t / 900 - 0.6) : 0.014 * Math.sin(f.t / 640);
  const beats = 0.05 * laughs * Math.sin(past / 80);
  const jerks =
    now.is === 'sleep' || now.is === 'half' ? 0 : 0.045 * Math.exp(-now.for / 90) * Math.sin(now.for / 34);
  ctx.translate(NECK.x * q, NECK.y * q);
  ctx.rotate(nod + beats + jerks);
  ctx.translate(-NECK.x * q, -NECK.y * q);
  const [is, lids] = HEADS[now.is];
  const [was, had] = HEADS[now.was];
  const slow = now.is === 'sleep' ? 700 : TURNS;
  turning(
    is,
    was,
    now.for,
    (name, a) => {
      lay(ctx, name, { x: 0, y: 0, u: q, a });
    },
    slow,
  );
  const p = is === was ? unit(now.for / 90) : smooth(unit((2 * now.for) / slow));
  if (is === was && had && had !== lids) lay(ctx, had, { x: 0, y: 0, u: q, a: 1 - p });
  // Awake, she blinks.
  const blink = is === 'awake' && lids === null && now.for > 600 && f.t % 2900 < 130;
  const over = blink ? 'henShut' : lids;
  if (over) lay(ctx, over, { x: 0, y: 0, u: q, a: blink ? 1 : p });
  ctx.restore();
  if (now.is === 'sleep' && now.for > 1800) {
    // A small feather dances on her breath.
    const lift = 0.5 + 0.5 * Math.sin(f.t / 900 - 1.2);
    const seen = between(now.for, 1800, 2600);
    const { x, y } = ofHen(s, 1338 + 16 * Math.sin(f.t / 1400), 452 - 74 * lift * seen);
    lay(ctx, 'white', { x, y, u: 26 * q, turn: 1.3 + 0.5 * Math.sin(f.t / 1400), a: seen });
  }
}
