import { art } from '../art';
import type { Box, DrawShow, ShowFrame } from '../frame';
import {
  between,
  chance,
  labelled,
  lastSecond,
  mix,
  quietLabel,
  resting,
  smooth,
  underLabel,
  unit,
} from '../kit';
import { layOn, oneChip } from '../one-chip';
import { drawQuiet, drawTime } from '../others/carved';
import hall from '../rendered-pictures/garland/hall.webp';
import shade from '../rendered-pictures/garland/shade.webp';
import still from '../rendered-pictures/garland/still.webp';
import things from '../rendered-pictures/garland/things.webp';
import zero from '../rendered-pictures/garland/zero.webp';
import { Garland, type HallSeen } from './garland-gl';
import { DARK, GLINT, GLOW } from './garland-shaders';
import {
  along,
  free,
  given,
  LOTUS_FLIES,
  LOTUSES,
  lotusShare,
  MANY,
  planOf,
  shadeOf,
  type Sway,
  swayed,
} from './garland-string';
import { Things } from './garland-things';
import {
  BEHIND,
  CLOSING,
  FLOWERS,
  KNOTS,
  LEAVES,
  LYING,
  PAINTED,
  PETALS,
  SHAFTS,
  STAGE,
  THREAD,
  WAITING,
} from './places';

/*
 * Garland (alpha.31, made again in alpha.32 from our own render of it): in a stone hall at sunrise fresh flowers are
 * threaded as the time runs, from both columns toward the middle: half of the time, half of the garland. In the last ten
 * seconds the ten lotuses that wait on a brass tray under it rise and close it one by one; at zero it swings once, the sun
 * comes into the hall and petals fall.
 */
const MOST = 360;
const chip = oneChip('garland', () => new Garland(MOST));
const ART = art('garland', { hall, zero, things, shade, still }, chip, ['still']);
const all = new Things(MOST);

/** The render, and the height of the first picture in its lower middle. */
const [WIDE, HIGH, SEEN] = [2560, 1440, 1080];
/** Both columns are seen on a screen of any shape: so much of the render's width at the least. */
const ACROSS = 1810;
/** What lies behind words that come. */
const hush = '#0c0705';

/** How large a point of the render is on the screen; its foot is the screen's. */
export const scaleOf = (w: number, h: number): number => Math.min(h / SEEN, w / ACROSS);

/** The hall fills the screen, whatever its shape: it is as large as the rest, or larger. */
const hallScale = (w: number, h: number): number => Math.max(scaleOf(w, h), w / WIDE, h / HIGH);
export function hallFrom(w: number, h: number): HallSeen['from'] {
  const large = hallScale(w, h);
  const across = Math.min(1, w / (WIDE * large));
  return [(1 - across) / 2, 0, across, Math.min(1, h / (HIGH * large))];
}

/** A place on the screen: its middle over the render's own, `y` its middle down, all in the render's points. */
const placed = (f: ShowFrame, y: number, wide: number, high: number): Box => {
  const s = scaleOf(f.w, f.h);
  return { x: f.w / 2 - (wide * s) / 2, y: f.h - (HIGH - y + high / 2) * s, w: wide * s, h: high * s };
};
/** How much more is over the first picture's top, 0 to 1: there the time stands higher, and is larger. */
const above = (f: ShowFrame): number => unit((f.h / scaleOf(f.w, f.h) - SEEN) / 900);

/** The time stands in the arch, within the curve. */
export function garlandTime(f: ShowFrame, ctx: CanvasRenderingContext2D): Box {
  const more = above(f);
  const box = placed(f, mix(labelled(f) ? 755 : 690, -60, more), mix(780, 1160, more), mix(270, 480, more));
  const { y, h } = underLabel(ctx, f, { y: box.y + box.h / 2, h: box.h }, 0.02);
  // Lower down there is less room between the flowers.
  const w = labelled(f) ? box.w * mix(0.82, 1, more) : box.w;
  return { x: (f.w - w) / 2, y: y - h / 2, w, h };
}
/** Each of the last numbers stands there too, large. */
export const garlandNumber = (f: ShowFrame): Box => {
  const more = above(f);
  return placed(
    f,
    mix(labelled(f) ? 775 : 712, -60, more),
    mix(700, 1000, more),
    mix(labelled(f) ? 330 : 370, 720, more),
  );
};

export const garland: DrawShow = (ctx, f) => {
  const { w, h, t } = f;
  const past = f.past === null ? null : resting(f.past);
  const plan = planOf(f);
  const own = chip.here();
  const scale = scaleOf(w, h);
  if (own) {
    // It sways all the time, and swings once at zero.
    const swings =
      past === null
        ? 0
        : 0.085 * smooth(unit(past / 260)) * Math.exp(-((past / 1150) ** 2)) * Math.sin(past / 330);
    const swing = 0.007 * Math.sin(t / 2100) + 0.004 * Math.sin(t / 3400) + swings;
    tell({ t, swing, plan }, f, past);
  }
  const last = lastSecond(f);
  // A little warmer with each of the last numbers.
  const soon = last === null || f.left === null ? 0 : 0.016 * (10 - f.left / 1000);
  const warm = f.past === null || past === null ? soon : mix(0.16, 1, smooth(between(past, 0, 1500)));
  const dawn = f.left === null || f.past !== null ? 1 : 1 - f.share;
  const [time, alone] = [garlandTime(f, ctx), garlandNumber(f)];
  // The dusk behind the time goes over to its numbers', and back after zero.
  const large =
    last === 10
      ? smooth(unit(f.since / 300))
      : last !== null
        ? 1
        : past === null
          ? 0
          : 1 - smooth(unit(past / 500));
  const middle = mix(time.y + time.h / 2, alone.y + alone.h / 2, large);
  const far = hallScale(w, h);
  const seen: HallSeen = {
    scale,
    from: hallFrom(w, h),
    warm,
    dawn,
    t,
    time: [
      WIDE / 2,
      HIGH - (h - middle) / far,
      (0.6 * mix(time.w, alone.w, large)) / far,
      (0.78 * mix(time.h, alone.h, large)) / far,
    ],
  };
  if (own?.draw(w, h, seen, all)) layOn(ctx, own.canvas, w, h);
  else {
    // At rest it hangs there whole.
    const size = Math.max(w / ART.still.width, h / ART.still.height);
    const [sw, sh] = [ART.still.width * size, ART.still.height * size];
    ctx.drawImage(ART.still, (w - sw) / 2, h - sh, sw, sh);
  }
  quietLabel(ctx, f, 0.8);
  if (f.message) {
    // Twice, for the words may stand on the lotuses.
    const calm = 0.85 * smooth(unit((f.past ?? 0) / 700));
    drawQuiet(ctx, f, hush, calm);
    drawQuiet(ctx, f, hush, calm);
  }
  drawTime(ctx, f, time, alone, { hush, quiet: 0, from: 1.12, to: 0.72 });
};

const NONE: readonly number[] = [];

/** Everything before the hall, the farthest first. */
function tell(sway: Sway, f: ShowFrame, past: number | null): void {
  const { plan, t } = sway;
  all.clear();
  motes(t, f.w / scaleOf(f.w, f.h) / 2);
  stage(f);
  loose(t);
  // Shade under the lotuses that still lie there.
  let gone = 0;
  for (let k = 0; k < LOTUSES; k++) {
    const up = smooth(unit((1 + plan.closed(k) / LOTUS_FLIES) / 0.45));
    const box = WAITING[k] ?? NONE;
    gone += up;
    if (up < 1) all.soft(DARK, box[4] ?? 0, (box[5] ?? 0) + 34, 125 + 40 * up, 62, 0.62 * (1 - up));
  }
  for (const k of LYING) if (1 + plan.closed(k) / LOTUS_FLIES < RISEN) lotus(k, sway, gone);
  for (let n = 0; n < BEHIND; n++) hang(PAINTED[n] ?? 0, sway);
  thread(sway);
  for (let n = BEHIND; n < PAINTED.length; n++) hang(PAINTED[n] ?? 0, sway);
  for (const box of KNOTS) all.picture(box, box[4] ?? 0, box[5] ?? 0, 1, 0, 1);
  for (let k = 0; k < LOTUSES; k++) if (1 + plan.closed(k) / LOTUS_FLIES >= RISEN) lotus(k, sway, gone);
  for (let k = 0; k < LOTUSES; k++) dust(k, sway);
  dew(sway);
  if (past !== null && f.left !== null) falling(past);
}

/** The columns, whose shafts go on above the picture, and the ledge; beside them, where a wide screen shows more, all of it as in a mirror. */
function stage(f: ShowFrame): void {
  const [across, top] = [f.w / scaleOf(f.w, f.h), HIGH - f.h / scaleOf(f.w, f.h)];
  if (across > WIDE)
    for (const over of [0, 2 * WIDE]) {
      ledge(over, -1);
      column(0, over, -1, top);
      column(1, over, -1, top);
      for (const [cx = 0, cy = 0, hw = 0, hh = 0, x = 0, y = 0] of KNOTS)
        all.part(cx, cy, -hw, hh, over - x, y, hw, hh);
    }
  ledge(0, 1);
  column(0, 0, 1, top);
  column(1, 0, 1, top);
}
/** Where a thing is across: `hand` -1 is its place in the mirror. */
function ledge(over: number, hand: number): void {
  const [cx = 0, cy = 0, hw = 0, hh = 0, x = 0, y = 0] = STAGE[2] ?? NONE;
  all.part(cx, cy, hand * hw, hh, over + hand * x, y, hw, hh);
}
function column(n: number, over: number, hand: number, top: number): void {
  const [cx = 0, cy = 0, hw = 0, hh = 0, x = 0, y = 0] = STAGE[n] ?? NONE;
  const [sx = 0, sy = 0, sw = 0, sh = 0, on = 0] = SHAFTS[n] ?? NONE;
  // Piece upon piece, every other one upside down, so that none shows where the next begins.
  for (let i = 0, foot = y - hh; foot > top; i++, foot -= 4 * sh)
    all.part(
      sx,
      sy,
      hand * sw,
      (i % 2 === 0 ? 1 : -1) * (sh - 4),
      over + hand * on,
      foot - 2 * sh,
      2 * sw,
      2 * sh + 0.5,
    );
  all.part(cx, cy, hand * hw, hh, over + hand * x, y, hw, hh);
}

/** The thread, in as many straight pieces as its line has. */
function thread(sway: Sway): void {
  const [left, top, long, high] = THREAD;
  const pieces = 40;
  let [x, y] = [along(0, 0), along(0, 1)];
  for (let n = 1; n <= pieces; n++) {
    const share = n / pieces;
    const [toX, toY] = [along(share, 0) + swayed(share, sway), along(share, 1) + given(share, sway)];
    const turn = Math.atan2(toY - y, toX - x);
    const half = long / pieces / 2;
    const own = Math.hypot(toX - x, toY - y) / 2;
    // The line is not in the middle of its strip: drops hang under it.
    all.part(
      left + (2 * n - 1) * half,
      top + high / 2,
      half + 0.5,
      high / 2,
      (x + toX) / 2 - 5 * Math.sin(turn),
      (y + toY) / 2 + 5 * Math.cos(turn),
      own + 0.5,
      high / 2,
      turn,
    );
    [x, y] = [toX, toY];
  }
}

/** A small flower or a leaf (`n` as in PAINTED): on the thread, or on its way there. */
function hang(n: number, sway: Sway): void {
  const leaf = n >= MANY ? LEAVES[n - MANY] : undefined;
  const i = leaf ? (leaf[6] ?? 0) : n;
  const { plan } = sway;
  const since = plan.landed(i);
  const p = unit(1 + since / plan.flies);
  if (p <= 0) return;
  const own = FLOWERS[i] ?? NONE;
  const box = leaf ?? own;
  const share = (own[6] ?? 0) / 1000;
  const hand = share < 0.5 ? 1 : -1;
  // It rises from us to the bare thread, and slides along it to its place.
  const loose = (1 - unit(p / 0.86)) ** 1.9;
  const inward = 0.075 * hand * (1 - smooth(between(p, 0.5, 1)));
  const on = share + inward;
  const x =
    (box[4] ?? 0) +
    along(on, 0) -
    along(share, 0) +
    swayed(on, sway) +
    46 * Math.sin(p * 5 + i) * loose * hand;
  const y = (box[5] ?? 0) + along(on, 1) - along(share, 1) + given(on, sway);
  const turn = -0.8 * sway.swing * free(on) + hand * (1.1 * loose + 3.2 * inward);
  all.picture(box, x, mix(y, 1570, loose), 1 + 0.5 * loose, turn, shadeOf(since, plan));
}

/** So far on its way a lotus is before all others, no longer among those on the tray. */
const RISEN = 0.42;
/** One of the ten: on the tray, on its way up, or on the thread. */
function lotus(k: number, sway: Sway, gone: number): void {
  const since = sway.plan.closed(k);
  const p = unit(1 + since / LOTUS_FLIES);
  const [first, second] = [WAITING[k] ?? NONE, CLOSING[k] ?? NONE];
  const share = lotusShare(k);
  const lies = 1 - 0.08 * gone;
  if (p <= 0) {
    all.picture(first, first[4] ?? 0, first[5] ?? 0, 1, 0, lies);
    return;
  }
  const q = smooth(p);
  const [x, y] = [(second[4] ?? 0) + swayed(share, sway), (second[5] ?? 0) + given(share, sway)];
  const turn = -0.8 * sway.swing * free(share);
  if (p >= 1) {
    all.picture(second, x, y, 1, turn, since === Infinity ? 1 : 0.2 + 0.8 * smooth(unit(since / 1400)));
    return;
  }
  // First up, then over.
  const [up, over] = [1 - (1 - q) ** 1.5, q ** 1.35];
  const hand = k % 2 === 0 ? -1 : 1;
  all.between(
    first,
    second,
    q,
    smooth(between(p, 0.32, 0.56)),
    mix(first[4] ?? 0, x, over),
    mix(first[5] ?? 0, y, up) - 46 * Math.sin(Math.PI * q),
    1 + 0.17 * Math.sin(Math.PI * q),
    turn + 0.22 * hand * Math.sin(Math.PI * q),
    mix(lies, 0.2, smooth(unit(p / 0.5))),
  );
}

/** Gold dust as a lotus joins the thread. */
function dust(k: number, sway: Sway): void {
  const since = sway.plan.closed(k);
  if (since <= 0 || since >= 1000) return;
  const box = CLOSING[k] ?? NONE;
  const e = 1 - (1 - since / 1000) ** 3;
  const strong = unit(since / 60) * (1 - since / 1000) ** 1.5;
  for (let i = 0; i < 9; i++) {
    const n = 20 * k + i;
    const a = (i / 9) * 2 * Math.PI + chance(n, 523);
    const far = 70 + (30 + 60 * chance(n, 524)) * e;
    const r = 7 + 8 * chance(n, 525);
    const [x, y] = [(box[4] ?? 0) + Math.cos(a) * far, (box[5] ?? 0) + Math.sin(a) * far * 0.8 + 30 * e * e];
    all.soft(GLOW, x, y, r, r, strong, 1, 0.72, 0.34);
  }
}

/** Light in the drops on the flowers, now here, now there. */
function dew(sway: Sway): void {
  for (let n = 0; n < 18; n++) {
    const strong = Math.max(0, Math.sin(sway.t / (1100 + 800 * chance(n, 532)) + n * 2.4)) ** 10;
    const i = Math.floor(chance(n, 531) * MANY);
    // Only on what hangs there already.
    const there = unit(sway.plan.landed(i) / 1500);
    if (strong * there < 0.02) continue;
    const box = FLOWERS[i] ?? NONE;
    const share = (box[6] ?? 0) / 1000;
    const x = (box[4] ?? 0) + swayed(share, sway) + 60 * (chance(n, 534) - 0.5);
    const y = (box[5] ?? 0) + given(share, sway) + 50 * (chance(n, 535) - 0.6);
    const r = 15 + 12 * chance(n, 533);
    all.soft(GLINT, x, y, r, r, 0.8 * strong * there, 1, 0.9, 0.72);
  }
}

/** Dust in the hall's light; `half` of what is seen across. */
function motes(t: number, half: number): void {
  for (let n = 0; n < 34; n++) {
    const p = (chance(n, 541) + t / (30_000 + 26_000 * chance(n, 542))) % 1;
    const r = 3 + 7 * chance(n, 543) ** 2;
    const x = WIDE / 2 + half * (2 * chance(n, 544) - 1) + 40 * Math.sin(t / 5200 + n);
    // None behind the time.
    if (Math.abs(x - WIDE / 2) < 420) continue;
    const strong = Math.sin(Math.PI * p) * (0.3 + 0.16 * Math.sin(t / 1300 + n * 1.7));
    all.soft(GLOW, x, 1230 - 900 * p, r, r, strong, 1, 0.76, 0.46);
  }
}

/** A loose petal that turns in the air as it falls: `size` of its picture, `p` its way. */
function petal(n: number, x: number, y: number, size: number, turns: number, strong: number, lies = 0): void {
  const box = PETALS[n % PETALS.length] ?? NONE;
  const turned = mix(0.45 + 0.55 * Math.abs(Math.sin(turns * 1.7 + n)), 1, lies);
  all.picture(box, x, y, size, turns + n, 0, strong, turned);
}
/** Now and then one falls behind the garland, beside the numbers: so that a long time too is never without a movement. */
function loose(t: number): void {
  const every = 6500;
  for (let late = 0; late < 2; late++) {
    const n = Math.floor(t / every) - late;
    const p = (t - n * every) / 9500;
    if (n < 0 || p >= 1) continue;
    const hand = n % 2 === 0 ? -1 : 1;
    const x = WIDE / 2 + hand * (500 + 110 * chance(n, 561)) + 34 * Math.sin(p * 9 + n);
    petal(n, x, mix(300, 1500, p), 0.95, p * 5 * hand, unit(p / 0.05));
  }
}
/** At zero they are shaken from the garland, and fall beside it: some lie on the ledge in the end. */
function falling(past: number): void {
  for (let n = 0; n < 66; n++) {
    const p = unit((past - 60 - 850 * chance(n, 571) ** 1.3) / (1150 + 430 * chance(n, 572)));
    if (p <= 0) continue;
    const stays = n % 3 === 0;
    if (p >= 1 && !stays) continue;
    const share = 0.03 + 0.94 * chance(n, 574);
    // One in four comes from above, outside the numbers.
    const high = n % 4 === 1;
    const from = high ? 300 : along(share, 1) + 40 * (chance(n, 577) - 0.3);
    const x = high
      ? WIDE / 2 + (n % 8 === 1 ? -1 : 1) * (520 + 420 * chance(n, 574))
      : along(share, 0) + 90 * (chance(n, 578) - 0.5);
    const foot = stays ? 1322 + 100 * chance(n, 573) : 1500;
    petal(
      n,
      x + 52 * Math.sin(p * 6 + n) * (1 - p * p),
      mix(from, foot, p ** 1.25),
      0.6 + 0.34 * chance(n, 575),
      p * 9 * (chance(n, 576) - 0.5),
      unit(p / 0.09),
      stays ? smooth(between(p, 0.85, 1)) : 0,
    );
  }
}
