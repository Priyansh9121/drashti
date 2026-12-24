import { type Casting, castTime } from './cast';
import { cloth, type Flower, lay, pool, shade } from './garland-cloth';
import type { Box, DrawShow, ShowFrame } from './frame';
import {
  between,
  chance,
  glow,
  labelled,
  lastSecond,
  metalFor,
  mix,
  quiet,
  resting,
  RICH_GOLD,
  settle,
  smooth,
  sparkle,
  tone,
  unit,
} from './kit';
import { spark } from './matter';

/*
 * Garland (alpha.31): fresh flowers are threaded as the time runs, from both ends toward the middle: half of the time,
 * half of the garland. Each comes down turning in the light and joins the string, which gives a little under it. In the
 * last ten seconds ten great lotuses, white and gold, close it one by one; at zero it swings once, and petals come down
 * through a warm light. The numbers are gold leaf, on deep silk with a woven border.
 */

type Ctx = CanvasRenderingContext2D;

/** The small flowers, half of them from each end; the lotuses close what is left of it in the middle. */
const MANY = 96;
const LOTUSES = 10;
/** So much of its length is the small flowers', on each side. */
const EACH = 0.335;
/** They are all on it when the last ten seconds begin. */
const DONE_MS = 10_400;
/** What follows what on the string. */
const ROW: readonly Flower[] = [
  'orange',
  'orange',
  'jasmine',
  'yellow',
  'yellow',
  'rose',
  'yellow',
  'jasmine',
  'orange',
  'orange',
  'rose',
  'orange',
];
const LARGE: Readonly<Partial<Record<Flower, number>>> = { jasmine: 1.08, rose: 1.12, orange: 1.02 };

/** Where the time stands: over the curve. */
export function garlandTime(f: ShowFrame): Box {
  const h = Math.min(f.numbers.h, f.h * (labelled(f) ? 0.42 : 0.58));
  return { ...f.numbers, y: f.h * (labelled(f) ? 0.45 : 0.355) - h / 2, h };
}

interface Place {
  x: number;
  y: number;
  /** The way the string runs there, and across it. */
  slope: number;
}
interface Rope {
  /** A small flower's size. */
  size: number;
  ends: readonly (readonly [number, number])[];
  at: (share: number) => Place;
}
/** The string at rest: a chain's own curve, by its length from the left end (0) to the right (1). */
function ropeOf({ w, h }: ShowFrame): Rope {
  const size = Math.min(0.092 * h, 0.066 * w);
  const [half, low] = [0.45 * w, 0.765 * h];
  const sag = Math.min(0.44 * h, 0.8 * w);
  const bend = 1.5;
  const down = (u: number): number => low - (sag * (Math.cosh(bend * u) - 1)) / (Math.cosh(bend) - 1);
  const steps = 80;
  const long = [0];
  const x = (i: number): number => w / 2 + ((2 * i) / steps - 1) * half;
  const y = (i: number): number => down((2 * i) / steps - 1);
  for (let i = 1; i <= steps; i++)
    long.push((long[i - 1] ?? 0) + Math.hypot(x(i) - x(i - 1), y(i) - y(i - 1)));
  const all = long[steps] ?? 1;
  return {
    size,
    ends: [
      [x(0), y(0)],
      [x(steps), y(steps)],
    ],
    at: (share) => {
      const to = share * all;
      let i = 1;
      while (i < steps && (long[i] ?? 0) < to) i++;
      const p = (to - (long[i - 1] ?? 0)) / Math.max(1e-6, (long[i] ?? 0) - (long[i - 1] ?? 0));
      return {
        x: mix(x(i - 1), x(i), p),
        y: mix(y(i - 1), y(i), p),
        slope: Math.atan2(y(i) - y(i - 1), x(i) - x(i - 1)),
      };
    },
  };
}

/** What has just joined it, and how it gives there: `share` along it, `since` (ms), how heavy. */
interface Weight {
  share: number;
  since: number;
  heavy: number;
}

export const garland: DrawShow = (ctx, f) => {
  const { w, h, t, left } = f;
  const past = f.past === null ? 0 : resting(f.past);
  const last = lastSecond(f);
  const rope = ropeOf(f);
  const { size } = rope;
  ctx.drawImage(cloth(w, h, rope.ends), 0, 0);
  // A light that goes over the silk, slowly.
  ctx.globalCompositeOperation = 'screen';
  ctx.globalAlpha = 0.5;
  const [sx, sy] = [w * (0.5 + 0.4 * Math.sin(t / 9000 + 1)), h * (0.42 + 0.08 * Math.sin(t / 7000))];
  ctx.drawImage(pool('#22357f'), sx - 0.42 * w, sy - 0.6 * h, 0.84 * w, 1.2 * h);
  const warm =
    f.past === null ? (last === null ? 0 : 0.025 * (10 - last)) : 0.25 + 0.75 * smooth(between(past, 0, 900));
  if (warm > 0) {
    glow(ctx, '#ffb765', w / 2, -0.12 * h, 1.15 * h, 0.55 * warm);
    glow(ctx, '#ffe0ac', w / 2, -0.06 * h, 0.5 * h, 0.4 * warm);
  }
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;

  // When each is on it, by the time left; a clock and a count up have it whole.
  const whole = left === null ? 0 : f.share > 0 ? left / f.share : 0;
  const gap = Math.max(0, whole - DONE_MS) / MANY;
  const flies = Math.min(11_000, Math.max(1500, gap * 1.7));
  const landed = (i: number): number => (left === null ? Infinity : DONE_MS + (MANY - 1 - i) * gap - left);
  const lotusSince = (k: number): number => (left === null ? Infinity : (LOTUSES - k) * 1000 - left - 640);

  const swing =
    (f.past === null ? 0.011 : mix(0.011, 0.1, Math.exp(-((past / 1150) ** 2)) * smooth(unit(past / 160)))) *
      (f.past === null ? Math.sin(t / 2100) : Math.sin(past / 330 + 0.2)) +
    0.006 * Math.sin(t / 3400);
  const weights: Weight[] = [];
  for (let i = 0; i < MANY; i++) {
    const since = landed(i);
    if (since >= 0 && since < 2200) weights.push({ share: shareOf(i), since, heavy: 0.16 });
  }
  for (let k = 0; k < LOTUSES; k++) {
    const since = lotusSince(k);
    if (since >= 0 && since < 2200) weights.push({ share: lotusShare(k), since, heavy: 0.42 });
  }
  const top = rope.ends[0]?.[1] ?? 0;
  /** A place on it as it hangs now: it sways, breathes, and gives under what has just come. */
  const now = (share: number): Place => {
    const at = rope.at(share);
    let give = 0;
    for (const one of weights)
      give +=
        one.heavy *
        Math.exp(-one.since / 460) *
        Math.sin(one.since / 105 + 0.5) *
        Math.exp(-(((share - one.share) / 0.075) ** 2));
    const free = Math.sin(Math.PI * share);
    return {
      slope: at.slope,
      x: at.x + swing * (at.y - top) + 0.02 * size * Math.sin(t / 1500 + share * 9) * free,
      y: at.y + size * (give + 0.05 * Math.sin(t / 1900 + share * 6) * free) - Math.abs(swing) * 0.12 * size,
    };
  };

  string(ctx, now, size);
  rosettes(ctx, rope, size);
  for (let i = 0; i < MANY; i++) if (landed(i) >= 0) threaded(ctx, i, now, size, landed(i));
  for (let i = 0; i < MANY; i++) {
    const p = 1 + landed(i) / flies;
    if (p > 0 && p < 1) flying(ctx, f, i, p, flies, now, size);
  }
  for (let k = 0; k < LOTUSES; k++) great(ctx, f, k, lotusSince(k), now, size);
  dew(ctx, now, size, t, (share) => {
    const i = Math.round(((Math.min(share, 1 - share) / EACH) * MANY) / 2) * 2;
    return i < MANY ? landed(i) > 0 : lotusSince(LOTUSES - 1) > 0;
  });
  motes(ctx, f, warm);
  drifting(ctx, f, size);
  if (f.past !== null) falling(ctx, f, past, size);

  if (f.message) quiet(ctx, f, 0.75 * smooth(between(past, 0, 700)));
  const metal = metalFor(f, RICH_GOLD);
  const cast: Casting = {
    metal,
    round: 0.024,
    deep: 0.035,
    sides: [tone(metal[4], 0.18), tone(metal[4], -0.6)],
    under: '#ffbe62',
    edge: '#8a4c12',
    hot: '#fff6d8',
    // Leaf laid on by hand: it lies in small creases.
    poured: 0.52,
  };
  const usual = garlandTime(f);
  castTime(ctx, f, cast, 0.08 + 0.3 * warm, {
    usual,
    large: [usual, h * (labelled(f) ? 0.275 : 0.11), h * 0.635],
    back: 1500,
  });
};

/** Where the `i`th small flower is on it: from both ends by turns. */
const shareOf = (i: number): number => {
  const s = ((Math.floor(i / 2) + 0.5) / (MANY / 2)) * EACH;
  return i % 2 === 0 ? s : 1 - s;
};
/** Where a lotus is: from what is open outside to the middle; the last hangs under it. */
const lotusShare = (k: number): number =>
  k === LOTUSES - 1 ? 0.5 : 0.5 + ((k % 2 === 0 ? -1 : 1) * (4 - Math.floor(k / 2)) * (1 - 2 * EACH)) / 9.4;

/** The gold string itself. */
function string(ctx: Ctx, now: (share: number) => Place, size: number): void {
  ctx.lineCap = ctx.lineJoin = 'round';
  for (const [ink, wide, by] of [
    ['rgba(1, 2, 10, 0.5)', 0.12, 0.07],
    [RICH_GOLD[4], 0.085, 0],
    [RICH_GOLD[1], 0.05, -0.01],
    [RICH_GOLD[0], 0.016, -0.022],
  ] as const) {
    ctx.strokeStyle = ink;
    ctx.lineWidth = Math.max(0.6, wide * size);
    ctx.beginPath();
    for (let i = 0; i <= 48; i++) {
      const { x, y } = now(i / 48);
      if (i === 0) ctx.moveTo(x, y + by * size);
      else ctx.lineTo(x, y + by * size);
    }
    ctx.stroke();
  }
}

/** A flower at each end, from the first moment: what the string is tied to. */
function rosettes(ctx: Ctx, rope: Rope, size: number): void {
  const [x0 = 0, y0 = 0] = rope.ends[0] ?? [];
  const [x1 = 0, y1 = 0] = rope.ends[1] ?? [];
  for (const [x, y, flip] of [
    [x0, y0, false],
    [x1, y1, true],
  ] as const) {
    for (const turn of [-2.5, 2.5, -1.2, 1.2])
      lay(ctx, 'leaf', {
        x: x + 0.6 * size * Math.sin(turn),
        y: y - 0.6 * size * Math.cos(turn),
        size: 1.5 * size,
        turn,
        side: 0,
        flip,
        sharp: 1.6 * size,
      });
    shade(ctx, x, y + 0.12 * size, 0.95 * size, 0.7);
    lay(ctx, 'yellow', {
      x,
      y,
      size: 1.5 * size,
      turn: flip ? 0.3 : -0.3,
      side: 0.06,
      flip,
      sharp: 1.6 * size,
    });
  }
}

/** How the `i`th flower lies: its place beside the string, its size, turn and side. */
function lies(i: number, now: (share: number) => Place, size: number) {
  const r = Math.floor(i / 2);
  const at = now(shareOf(i));
  // Three beside each other, so that the garland is round and full.
  const across = ((r % 3) - 1) * 0.36 * size + 0.12 * size * (chance(i, 501) - 0.5);
  const name = ROW[r % ROW.length] ?? 'orange';
  return {
    name,
    x: at.x - Math.sin(at.slope) * across,
    y: at.y + Math.cos(at.slope) * across,
    size: size * (LARGE[name] ?? 1) * (0.94 + 0.14 * chance(i, 502)),
    turn: at.slope * 0.5 + 0.9 * (chance(i, 503) - 0.5),
    side: 0.34 * chance(i, 504),
    flip: chance(i, 505) < 0.5,
  };
}

function threaded(ctx: Ctx, i: number, now: (share: number) => Place, size: number, since: number): void {
  const one = lies(i, now, size);
  if (Math.floor(i / 2) % 6 === 5)
    for (const by of [-1, 1])
      lay(ctx, 'leaf', {
        x: one.x + by * 0.1 * size,
        y: one.y + by * 0.62 * size,
        size: 1.05 * size * settle(since / 700),
        turn: one.turn + (by < 0 ? 0.4 : Math.PI - 0.4),
        side: i % 2,
        sharp: 1.6 * size,
      });
  shade(ctx, one.x + 0.03 * size, one.y + 0.13 * size, 0.66 * one.size, 0.62);
  lay(ctx, one.name, { ...one, sharp: 1.6 * size });
}

/** A flower on its way: down beside the numbers, then in along the string to its place, turning in the light. */
function flying(
  ctx: Ctx,
  f: ShowFrame,
  i: number,
  p: number,
  flies: number,
  now: (share: number) => Place,
  size: number,
): void {
  const one = lies(i, now, size);
  const hand = i % 2 === 0 ? -1 : 1;
  // It is slow as it comes to rest.
  const q = 1 - (1 - p) ** 1.7;
  const from = { x: f.w / 2 + hand * f.w * (0.33 + 0.12 * chance(i, 511)), y: -0.9 * size };
  const over = { x: mix(from.x, one.x, 0.45), y: one.y - 0.24 * f.h };
  const at = (a: number, b: number, c: number): number => (1 - q) ** 2 * a + 2 * q * (1 - q) * b + q * q * c;
  const loose = (1 - q) ** 1.2;
  const x = at(from.x, over.x, one.x) + 0.35 * size * Math.sin(p * 5 + i) * loose;
  const y = at(from.y, over.y, one.y);
  const large = one.size * (1 + 0.55 * loose);
  const turns = 1 + Math.min(2, flies / 4500);
  const side = Math.abs(Math.sin(Math.PI * turns * loose)) * 0.94;
  shade(
    ctx,
    x + 0.4 * size * loose + 0.03 * size,
    y + (0.13 + 1.5 * loose) * size,
    large * (0.66 + 0.4 * loose),
    0.62 - 0.34 * loose,
  );
  lay(ctx, one.name, {
    ...one,
    x,
    y,
    size: large,
    turn: one.turn + loose * hand * 2.2,
    side: mix(one.side, side, smooth(unit(loose * 6))),
    sharp: 1.6 * size,
  });
}

/** One of the ten great lotuses, `since` ms on the string: before that it comes, in its own second. */
function great(
  ctx: Ctx,
  f: ShowFrame,
  k: number,
  since: number,
  now: (share: number) => Place,
  size: number,
): void {
  if (since < -640) return;
  const deep = k === LOTUSES - 1;
  const at = now(lotusShare(k));
  const own = size * (deep ? 2.7 : 2.02);
  const place = { x: at.x, y: at.y + (deep ? 1.12 * size : ((k >> 1) % 2 === 0 ? 0.1 : -0.12) * size) };
  const p = since >= 0 ? 1 : settle(1 + since / 640);
  const loose = 1 - p;
  const hand = k % 2 === 0 ? -1 : 1;
  const x = place.x + loose * (hand * 0.3 * f.w);
  const y = place.y - Math.sin((loose * Math.PI) / 2) * 0.42 * f.h;
  const large = own * (1 + 1.1 * loose);
  ctx.globalAlpha = smooth(unit((since + 640) / 110));
  shade(ctx, x + size * loose, y + (0.16 + 1.7 * loose) * size, large * 0.6, 0.72 - 0.4 * loose);
  lay(ctx, 'lotus', {
    x,
    y,
    size: large,
    turn: at.slope * 0.4 + hand * loose * 1.6 + 0.24 * (chance(k, 521) - 0.5),
    // They look up, half open to us.
    side: mix(0.36 + 0.12 * chance(k, 522), 0.95, loose),
    sharp: 2.7 * size,
  });
  ctx.globalAlpha = 1;
  // Gold dust as it closes.
  if (since < 0 || since > 900) return;
  ctx.globalCompositeOperation = 'lighter';
  const e = settle(since / 900);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * 2 * Math.PI + chance(i + 20 * k, 523);
    const far = own * (0.4 + (0.35 + 0.5 * chance(i + 20 * k, 524)) * e);
    const r = size * (0.05 + 0.07 * chance(i + 20 * k, 525));
    ctx.globalAlpha = (1 - since / 900) ** 1.5;
    ctx.drawImage(
      spark('#ffcf74'),
      x + Math.cos(a) * far - r,
      y + Math.sin(a) * far * 0.8 + 0.25 * size * e * e - r,
      2 * r,
      2 * r,
    );
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}

/** Light in the drops on it, now here, now there. */
function dew(
  ctx: Ctx,
  now: (share: number) => Place,
  size: number,
  t: number,
  there: (share: number) => boolean,
): void {
  ctx.globalCompositeOperation = 'lighter';
  for (let n = 0; n < 22; n++) {
    const share = 0.01 + 0.98 * chance(n, 531);
    if (!there(share)) continue;
    const strong = Math.max(0, Math.sin(t / (900 + 700 * chance(n, 532)) + n * 2.4)) ** 8;
    if (strong < 0.03) continue;
    const at = now(share);
    const r = size * (0.16 + 0.14 * chance(n, 533));
    ctx.globalAlpha = 0.85 * strong;
    ctx.drawImage(
      sparkle(),
      at.x + 0.7 * size * (chance(n, 534) - 0.5) - r,
      at.y + 0.7 * size * (chance(n, 535) - 0.6) - r,
      2 * r,
      2 * r,
    );
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}

/** Dust in the light. */
function motes(ctx: Ctx, f: ShowFrame, warm: number): void {
  const { w, h, t } = f;
  ctx.globalCompositeOperation = 'lighter';
  for (let n = 0; n < 34; n++) {
    const p = (chance(n, 541) + t / (26_000 + 22_000 * chance(n, 542))) % 1;
    const r = h * (0.0022 + 0.0042 * chance(n, 543) ** 2);
    const x = w * chance(n, 544) + 0.03 * w * Math.sin(t / 5200 + n);
    ctx.globalAlpha =
      Math.sin(Math.PI * p) * (0.2 + 0.45 * warm) * (0.6 + 0.4 * Math.sin(t / 1300 + n * 1.7));
    ctx.drawImage(spark('#ffd38c'), x - r, h * (0.08 + 0.84 * p) - r, 2 * r, 2 * r);
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}

/** A petal, `n`th of its kind, on its way down. */
function petal(ctx: Ctx, n: number, x: number, y: number, size: number, turn: number, behind: number): void {
  if (behind > 0) shade(ctx, x + 0.3 * behind * size, y + 0.7 * behind * size, 0.55 * size, 0.35);
  lay(ctx, 'petals', { x, y, size, turn, side: (n % 8) / 7, flip: chance(n, 551) < 0.5, sharp: size });
}
/** Now and then one that came off, beside the numbers: so that a long time too is never without a movement. */
function drifting(ctx: Ctx, f: ShowFrame, size: number): void {
  const { w, h, t } = f;
  const every = 6500;
  for (const late of [0, 1]) {
    const n = Math.floor(t / every) - late;
    const p = (t - n * every) / 9000;
    if (n < 0 || p >= 1) continue;
    const hand = n % 2 === 0 ? -1 : 1;
    const x = w / 2 + hand * w * (0.36 + 0.1 * chance(n, 561)) + 0.03 * w * Math.sin(p * 9 + n);
    petal(ctx, n, x, mix(-0.05 * h, 1.05 * h, p), 0.52 * size, p * 5 * hand + n, 1);
  }
}
/** At zero: petals come down through the light, and some lie on the border's edge in the end. */
function falling(ctx: Ctx, f: ShowFrame, past: number, size: number): void {
  const { w, h } = f;
  for (let n = 0; n < 54; n++) {
    const p = (past - 1000 * chance(n, 571) ** 1.4) / (1350 + 800 * chance(n, 572));
    if (p <= 0) continue;
    const lies = n % 3 === 0;
    if (p >= 1 && !lies) continue;
    const q = unit(p);
    const foot = lies ? h * (0.925 + 0.025 * chance(n, 573)) : 1.08 * h;
    const x = w * (0.02 + 0.96 * chance(n, 574)) + 0.045 * w * Math.sin(q * 6 + n) * (1 - q * q);
    // In the middle they pass behind the words of a message.
    ctx.globalAlpha = f.message ? 0.8 : 1;
    petal(
      ctx,
      n,
      x,
      mix(-0.08 * h, foot, q ** 0.9),
      size * (0.5 + 0.34 * chance(n, 575)),
      n + q * 6 * (chance(n, 576) - 0.5) * 2,
      1 - q,
    );
  }
  ctx.globalAlpha = 1;
}
