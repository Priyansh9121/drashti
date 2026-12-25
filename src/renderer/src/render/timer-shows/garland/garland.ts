import { belowLabel, type Casting, castTime } from '../others/cast';
import type { Box, DrawShow, ShowFrame } from '../frame';
import { cloth, type Flower, lay, pool, shade, type Sheet } from './garland-cloth';
import {
  clearAlone,
  clearOf,
  COMES_MS,
  EACH,
  lies,
  LOTUSES,
  lotusShare,
  MANY,
  type Plan,
  planOf,
  type Rope,
  ropeOf,
  sheetsFor,
} from './garland-string';
import {
  between,
  chance,
  labelled,
  lastSecond,
  metalFor,
  METALS,
  mix,
  quiet,
  rays,
  resting,
  RICH_GOLD,
  settle,
  smooth,
  sparkle,
  tone,
  underLabel,
  unit,
} from '../kit';
import { spark } from '../others/matter';

/*
 * Garland (alpha.31): fresh flowers are threaded as the time runs, from both ends toward the middle: half of the time,
 * half of the garland. Each comes down turning in the light and joins the string, which gives a little under it. In the
 * last ten seconds ten great lotuses, white and gold, close it one by one; at zero it swings once, and petals come down
 * through a warm light. The numbers are gold leaf, on deep silk with a woven border.
 */

/** What every part of it is drawn with. */
interface Hall {
  ctx: CanvasRenderingContext2D;
  f: ShowFrame;
  plan: Plan;
  rope: Rope;
  sheets: Readonly<Record<Flower, Sheet>>;
  dark: HTMLCanvasElement;
}

/** Where the time stands: over the curve. */
export function garlandTime(f: ShowFrame, ctx: CanvasRenderingContext2D): Box {
  const { x, w, h: most } = f.numbers;
  const own = Math.min(most, f.h * (labelled(f) ? 0.42 : 0.58));
  const { y, h } = underLabel(ctx, f, { y: f.h * (labelled(f) ? 0.445 : 0.325), h: own });
  return clearOf(f, { x, w, y: y - h / 2, h });
}

export const garland: DrawShow = (ctx, f) => {
  const { w, h, t } = f;
  const past = f.past === null ? null : resting(f.past);
  const last = lastSecond(f);
  // It sways all the time, and swings once at zero.
  const swings = past === null ? 0 : 0.1 * smooth(unit(past / 160)) * Math.exp(-((past / 1150) ** 2));
  const swing =
    0.011 * Math.sin(t / 2100) + 0.006 * Math.sin(t / 3400) + swings * Math.sin((past ?? 0) / 330 + 0.2);
  const plan = planOf(f);
  const rope = ropeOf(f, plan, swing);
  const hall: Hall = { ctx, f, plan, rope, sheets: sheetsFor(rope.size), dark: pool('#02040c') };

  ctx.drawImage(cloth(w, h, rope.ends), 0, 0);
  const warm =
    past === null ? (last === null ? 0 : 0.025 * (10 - last)) : 0.25 + 0.75 * smooth(between(past, 0, 900));
  lights(hall, warm);
  string(hall);
  rosettes(hall);
  for (let i = 0; i < MANY; i++) if (plan.landed(i) >= 0) threaded(hall, i);
  for (let i = 0; i < MANY; i++) {
    const p = 1 + plan.landed(i) / plan.flies;
    if (p > 0 && p < 1) flying(hall, i, p);
  }
  for (let k = 0; k < LOTUSES; k++) if (plan.closed(k) > -COMES_MS) great(hall, k, plan.closed(k));
  dew(hall);
  motes(hall, warm);
  drifting(hall);
  if (past !== null) falling(hall, past);

  if (f.message) quiet(ctx, f, 0.75 * smooth(between(past ?? 0, 0, 700)));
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
    lit: 0.15,
  };
  const usual = garlandTime(f, ctx);
  // Over the lotuses, not on them.
  const reach = belowLabel(ctx, f, h * (labelled(f) ? 0.275 : 0.11), h * 0.61);
  castTime(ctx, f, cast, 0, {
    usual,
    large: last === null && past === null ? [usual, ...reach] : clearAlone(f, ...reach),
    back: 1500,
  });
};

/** A light that goes over the silk, slowly; and the warm one from above that comes at the end, with its beams. */
function lights({ ctx, f: { w, h, t } }: Hall, warm: number): void {
  const [wide, deep] = [0.75 * w, 1.15 * h];
  if (warm > 0) {
    // Blue silk in warm light is bronze, not mauve: its own blue goes before the light is there.
    ctx.globalCompositeOperation = 'multiply';
    ctx.globalAlpha = 0.86 * unit(2.2 * warm);
    ctx.drawImage(pool('#8a4c10'), w / 2 - 1.35 * wide, -1.45 * deep, 2.7 * wide, 2.9 * deep);
  }
  ctx.globalCompositeOperation = 'screen';
  ctx.globalAlpha = 0.5 * (1 - warm);
  const [x, y] = [w * (0.5 + 0.4 * Math.sin(t / 9000 + 1)), h * (0.42 + 0.08 * Math.sin(t / 7000))];
  ctx.drawImage(pool('#22357f'), x - 0.42 * w, y - 0.6 * h, 0.84 * w, 1.2 * h);
  if (warm > 0) {
    ctx.globalAlpha = 0.72 * warm;
    ctx.drawImage(pool('#c4620e'), w / 2 - wide, -deep, 2 * wide, 2 * deep);
    ctx.globalAlpha = 0.42 * warm;
    ctx.drawImage(pool('#ffb848'), w / 2 - 0.4 * wide, -0.5 * deep, 0.8 * wide, deep);
    ctx.globalAlpha = 0.55 * warm ** 2;
    ctx.translate(w / 2, -0.08 * h);
    ctx.rotate(0.05 * Math.sin(t / 6000));
    ctx.drawImage(rays(METALS.gold), -0.8 * w, -0.8 * w, 1.6 * w, 1.6 * w);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
}

/** The gold string itself. */
function string({ ctx, rope: { now, size } }: Hall): void {
  ctx.lineCap = ctx.lineJoin = 'round';
  const line = Array.from({ length: 49 }, (_, i) => now(i / 48));
  for (const [ink, wide, by] of [
    ['rgba(1, 2, 10, 0.5)', 0.12, 0.07],
    [RICH_GOLD[4], 0.085, 0],
    [RICH_GOLD[1], 0.05, -0.01],
    [RICH_GOLD[0], 0.016, -0.022],
  ] as const) {
    ctx.strokeStyle = ink;
    ctx.lineWidth = Math.max(0.6, wide * size);
    ctx.beginPath();
    for (const { x, y } of line) ctx.lineTo(x, y + by * size);
    ctx.stroke();
  }
}

/** A flower with its leaves at each end, from the first moment: what the string is tied to. */
function rosettes({ ctx, rope: { ends, size }, sheets, dark }: Hall): void {
  for (const [i, [x, y]] of ends.entries()) {
    for (const turn of [-2.5, 2.5, -1.2, 1.2])
      lay(ctx, sheets.leaf, {
        x: x + 0.6 * size * Math.sin(turn),
        y: y - 0.6 * size * Math.cos(turn),
        size: 1.5 * size,
        turn,
        side: 0,
        flip: i === 1,
      });
    shade(ctx, dark, x, y + 0.12 * size, 0.95 * size, 0.7);
    lay(ctx, sheets.yellow, { x, y, size: 1.5 * size, turn: i * 0.6 - 0.3, side: 0.06, flip: i === 1 });
  }
}

/** One that is on the string; behind every sixth a pair of leaves. */
function threaded({ ctx, rope, sheets, dark, plan }: Hall, i: number): void {
  const { size } = rope;
  const one = lies(i, rope);
  if (Math.floor(i / 2) % 6 === 5)
    for (const by of [-1, 1])
      lay(ctx, sheets.leaf, {
        x: one.x + by * 0.1 * size,
        y: one.y + by * 0.62 * size,
        size: 1.05 * size * settle(plan.landed(i) / 700),
        turn: one.turn + (by < 0 ? 0.4 : Math.PI - 0.4),
        side: i % 2,
      });
  shade(ctx, dark, one.x + 0.03 * size, one.y + 0.13 * size, 0.8 * one.size, 0.75);
  lay(ctx, sheets[one.name], one);
}

/** One on its way: down beside the numbers, then in along the string to its place, turning in the light. */
function flying({ ctx, f, rope, sheets, dark, plan }: Hall, i: number, p: number): void {
  const { size } = rope;
  const one = lies(i, rope);
  const hand = i % 2 === 0 ? -1 : 1;
  // It is slow as it comes to rest.
  const q = 1 - (1 - p) ** 1.7;
  const loose = (1 - q) ** 1.2;
  const fromX = f.w / 2 + hand * f.w * (0.33 + 0.12 * chance(i, 511));
  const curve = (a: number, b: number, c: number): number =>
    (1 - q) ** 2 * a + 2 * q * (1 - q) * b + q * q * c;
  const x = curve(fromX, mix(fromX, one.x, 0.45), one.x) + 0.35 * size * Math.sin(p * 5 + i) * loose;
  const y = curve(-0.9 * size, one.y - 0.24 * f.h, one.y);
  const large = one.size * (1 + 0.55 * loose);
  const turns = 1 + Math.min(2, plan.flies / 4500);
  // The nearer it is to us, the farther its shade falls, and the softer.
  shade(
    ctx,
    dark,
    x + (0.03 + 0.4 * loose) * size,
    y + (0.13 + 1.5 * loose) * size,
    large * (0.8 + 0.4 * loose),
    0.75 - 0.45 * loose,
  );
  lay(ctx, sheets[one.name], {
    x,
    y,
    size: large,
    turn: one.turn + loose * hand * 2.2,
    side: mix(one.side, 0.94 * Math.abs(Math.sin(Math.PI * turns * loose)), smooth(unit(loose * 6))),
    flip: one.flip,
  });
}

/** One of the ten great lotuses, `since` ms on the string: before that it comes, in its own second. */
function great({ ctx, f, rope, sheets, dark }: Hall, k: number, since: number): void {
  const { size } = rope;
  const deep = k === LOTUSES - 1;
  const at = rope.now(lotusShare(k));
  const own = size * (deep ? 2.7 : 1.86);
  const loose = since >= 0 ? 0 : 1 - settle(1 + since / COMES_MS);
  const hand = k % 2 === 0 ? -1 : 1;
  const x = at.x + loose * hand * 0.3 * f.w;
  const by = deep ? 1.0 : Math.floor(k / 2) % 2 === 0 ? 0.26 : -0.2;
  const y = at.y + by * size - Math.sin((loose * Math.PI) / 2) * 0.42 * f.h;
  const large = own * (1 + 1.1 * loose);
  ctx.globalAlpha = smooth(unit((since + COMES_MS) / 110));
  shade(ctx, dark, x + size * loose, y + (0.16 + 1.7 * loose) * size, large * 0.66, 0.85 - 0.5 * loose);
  lay(ctx, sheets.lotus, {
    x,
    y,
    size: large,
    turn: at.slope * 0.4 + hand * loose * 1.6 + 0.24 * (chance(k, 521) - 0.5),
    // It comes with its heart to us, and closes looking up. At rest it is one of its pictures, never two half seen.
    side: (deep ? 5 / 9 : (k % 3 === 1 ? 7 : 6) / 9) * (1 - loose),
  });
  ctx.globalAlpha = 1;
  if (since < 0 || since > 900) return;
  // Gold dust as it closes.
  ctx.globalCompositeOperation = 'lighter';
  const e = settle(since / 900);
  const dust = spark('#ffcf74');
  ctx.globalAlpha = (1 - since / 900) ** 1.5;
  for (let i = 20 * k; i < 20 * k + 12; i++) {
    const a = (i / 12) * 2 * Math.PI + chance(i, 523);
    const far = own * (0.4 + (0.35 + 0.5 * chance(i, 524)) * e);
    const r = size * (0.05 + 0.07 * chance(i, 525));
    ctx.drawImage(
      dust,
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
function dew({ ctx, f: { t }, rope: { now, size }, plan }: Hall): void {
  ctx.globalCompositeOperation = 'lighter';
  const star = sparkle();
  for (let n = 0; n < 22; n++) {
    const share = 0.01 + 0.98 * chance(n, 531);
    const from = Math.min(share, 1 - share);
    // Only on what hangs there already.
    if (from < EACH ? plan.landed(Math.ceil((from / EACH) * MANY)) < 0 : plan.closed(LOTUSES - 1) < 0)
      continue;
    const strong = Math.max(0, Math.sin(t / (900 + 700 * chance(n, 532)) + n * 2.4)) ** 8;
    if (strong < 0.03) continue;
    const { x, y } = now(share);
    const r = size * (0.16 + 0.14 * chance(n, 533));
    ctx.globalAlpha = 0.85 * strong;
    ctx.drawImage(
      star,
      x + 0.7 * size * (chance(n, 534) - 0.5) - r,
      y + 0.7 * size * (chance(n, 535) - 0.6) - r,
      2 * r,
      2 * r,
    );
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}

/** Dust in the light. */
function motes({ ctx, f: { w, h, t } }: Hall, warm: number): void {
  ctx.globalCompositeOperation = 'lighter';
  const mote = spark('#ffd38c');
  for (let n = 0; n < 34; n++) {
    const p = (chance(n, 541) + t / (26_000 + 22_000 * chance(n, 542))) % 1;
    const r = h * (0.0022 + 0.0042 * chance(n, 543) ** 2);
    const x = w * chance(n, 544) + 0.03 * w * Math.sin(t / 5200 + n);
    ctx.globalAlpha =
      Math.sin(Math.PI * p) * (0.2 + 0.45 * warm) * (0.6 + 0.4 * Math.sin(t / 1300 + n * 1.7));
    ctx.drawImage(mote, x - r, h * (0.08 + 0.84 * p) - r, 2 * r, 2 * r);
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}

/** A loose petal, `above` the silk: 1 as far as it can be, 0 lying on it. */
function petal(
  { ctx, sheets, dark }: Hall,
  n: number,
  at: { x: number; y: number; size: number; turn: number; above: number },
): void {
  const { x, y, size, turn, above } = at;
  shade(ctx, dark, x + 0.3 * above * size, y + (0.08 + 0.7 * above) * size, 0.55 * size, 0.6 - 0.25 * above);
  lay(ctx, sheets.petals, { x, y, size, turn, side: (n % 8) / 7, flip: chance(n, 551) < 0.5 });
}
/** Now and then one that came off, beside the numbers: so that a long time too is never without a movement. */
function drifting(hall: Hall): void {
  const { w, h, t } = hall.f;
  const every = 6500;
  for (const late of [0, 1]) {
    const n = Math.floor(t / every) - late;
    const p = (t - n * every) / 9000;
    if (n < 0 || p >= 1) continue;
    const hand = n % 2 === 0 ? -1 : 1;
    const x = w / 2 + hand * w * (0.36 + 0.1 * chance(n, 561)) + 0.03 * w * Math.sin(p * 9 + n);
    const y = mix(-0.05 * h, 1.05 * h, p);
    petal(hall, n, { x, y, size: 0.52 * hall.rope.size, turn: p * 5 * hand + (n % 100), above: 1 });
  }
}
/** At zero: petals come down through the light, and some lie on the border's edge in the end. */
function falling(hall: Hall, past: number): void {
  const { w, h } = hall.f;
  for (let n = 0; n < 84; n++) {
    const p = (past - 1150 * chance(n, 571) ** 1.3) / (1250 + 800 * chance(n, 572));
    if (p <= 0) continue;
    const stays = n % 4 === 0;
    if (p >= 1 && !stays) continue;
    const q = unit(p);
    const x = w * (0.02 + 0.96 * chance(n, 574)) + 0.045 * w * Math.sin(q * 6 + n) * (1 - q * q);
    petal(hall, n, {
      x,
      y: mix(-0.08 * h, stays ? h * (0.925 + 0.025 * chance(n, 573)) : 1.08 * h, q ** 0.9),
      size: hall.rope.size * (0.5 + 0.38 * chance(n, 575)),
      turn: n + q * 12 * (chance(n, 576) - 0.5),
      above: 1 - q,
    });
  }
}
