import { art } from '../art';
import type { Box, DrawShow, ShowFrame } from '../frame';
import {
  chance,
  glow,
  LABEL_FOOT,
  labelled,
  light,
  mix,
  picture,
  quietLabel,
  resting,
  settle,
  smooth,
  tone,
  unit,
} from '../kit';
import { layOn, oneChip } from '../one-chip';
import { drawQuiet, drawTime } from '../others/carved';
import { flame } from '../parts/flames';
import around from '../rendered-pictures/rangoli/around.webp';
import bare from '../rendered-pictures/rangoli/bare.webp';
import lamps from '../rendered-pictures/rangoli/light.webp';
import petal from '../rendered-pictures/rangoli/petals.webp';
import when from '../rendered-pictures/rangoli/when.webp';
import whole from '../rendered-pictures/rangoli/whole.webp';
import { type Ink, INKS } from './rangoli-design';
import { Rangoli, type RangoliSeen } from './rangoli-gl';
import { type Falling, falling, MIDDLE, MOST } from './rangoli-lands';
import { AROUND, EYE, FLAMES_AT, LAMPS } from './rangoli-shaders';

/*
 * Rangoli (alpha.31; our own render since alpha.32): on dark stone, among lamps and marigolds, a great rangoli grows ring by
 * ring about the time, in powder that falls in fine streams, one for every fold of the ring. The whole time is spread over
 * it: at half the time half of it lies there, and the rest waits in chalk. In the last ten seconds the ten lamps round it
 * are lit, one with each; at zero a light runs out over it once, and petals come down and settle on it.
 */
const chip = oneChip('rangoli', () => new Rangoli());
const ART = art('rangoli', { whole, bare, when, light: lamps, around, petal }, chip, [
  'whole',
  'around',
  'petal',
]);

/** The picture, in the points everything here is told in, and its width for its height. */
const [WIDE, HIGH] = [1920, 1080];
const SHAPE = WIDE / HIGH;
const TURN = 2 * Math.PI;
/** The last ten seconds are the lamps': all of the powder lies by then. */
const LAST = 10_000;
/** The middle of the free stone, where the time stands. */
const [TIME_X, TIME_Y] = [960, 598];
/** What lies behind words that come. */
const hush = '#0a0809';

/** The part of the picture that is seen, in shares of it; a screen of another shape sees more of the place about it. */
export function rangoliFrom(w: number, h: number): readonly [x: number, y: number, w: number, h: number] {
  const s = w / h / SHAPE;
  // A wide screen sees all of its height, a narrow one never less than the lamps on both sides.
  const across = s >= 1 ? Math.min(s, 2.04) : Math.max(0.9, 1 - 0.25 * (1 - s));
  const up = across / s;
  const from = (TIME_Y / HIGH) * (1 - up);
  return [0.5 - across / 2, Math.max(from, AROUND[1]), across, up];
}

/** A place of the picture, on the screen. */
const placed = (f: ShowFrame, x: number, y: number, w: number, h: number): Box => {
  const [left, top, across, up] = rangoliFrom(f.w, f.h);
  const [sx, sy] = [f.w / (across * WIDE), f.h / (up * HIGH)];
  return { x: (x - left * WIDE) * sx, y: (y - top * HIGH) * sy, w: w * sx, h: h * sy };
};
/** The time stands on the free stone in the middle. */
export const rangoliTime = (f: ShowFrame): Box => placed(f, TIME_X - 350, TIME_Y - 142, 700, 284);
/** Each of the last numbers stands there too, larger. */
export const rangoliNumber = (f: ShowFrame): Box => placed(f, TIME_X - 320, TIME_Y - 178, 640, 356);

/** A point `r` from the middle of the floor and turned by `a`, `high` above it, as the picture shows it. */
const flat = Math.sqrt(1 - EYE.down ** 2);
const deepAt = (r: number, a: number, high: number): number =>
  EYE.far + r * Math.cos(a) * flat - high * EYE.down;
const pictureX = (r: number, a: number, high = 0): number =>
  WIDE / 2 + (WIDE * EYE.near * r * Math.sin(a)) / deepAt(r, a, high);
const pictureY = (r: number, a: number, high = 0): number =>
  EYE.middle * HIGH - (WIDE * EYE.near * (r * Math.cos(a) * EYE.down + high * flat)) / deepAt(r, a, high);

/** How a lamp is turned, and where it stands: from beside the far middle to the right, all round. */
const turned = (i: number): number => ((i + 0.5) / LAMPS) * TURN;

const seen: RangoliSeen = {
  lies: 0,
  soft: 0,
  seconds: 0,
  lamps: new Float32Array(LAMPS),
  ring: 0,
  shine: 0,
  stays: 0,
};
/** How long the lamp `i` has burned, ms; below zero while it does not. */
const burned = (f: ShowFrame, i: number): number =>
  f.left === null
    ? f.counted === null
      ? Infinity
      : -1
    : f.past !== null
      ? LAST + f.past - 1000 * i
      : LAST - f.left - 1000 * i;

/** What is seen at a moment: always the same object, filled anew. */
export function rangoliView(f: ShowFrame): RangoliSeen {
  const total = f.left !== null && f.share > 0 ? f.left / f.share : 0;
  // A count up strews it in ten minutes; a clock, which has no end, lies there whole.
  const all = f.left !== null ? total - LAST : 600_000;
  const gone = f.left !== null ? total - f.left : (f.counted ?? Infinity);
  seen.lies = f.past !== null || all <= 0 ? 1 : unit(gone / all);
  seen.soft = Math.min(0.03, 420 / Math.max(all, 1));
  seen.seconds = (f.t % 3_600_000) / 1000;
  for (let i = 0; i < LAMPS; i++) {
    const age = burned(f, i);
    seen.lamps[i] =
      age <= 0
        ? 0
        : smooth(unit(age / 520)) *
          (1 + 0.35 * Math.exp(-(((Math.min(age, 9999) - 480) / 330) ** 2))) *
          (1 + 0.05 * Math.sin(f.t / 240 + i * 4) * Math.sin(f.t / 431 + i));
  }
  const past = resting(f.past ?? 0);
  const run = f.past === null ? 0 : unit((past - 40) / 1500);
  seen.ring = mix(0.4, 1.5, 1 - (1 - run) ** 1.6);
  seen.shine = smooth(unit(run * 5)) * (1 - smooth(unit((run - 0.45) / 0.55)));
  seen.stays = 0.28 * smooth(unit(run * 5));
  return seen;
}

/** A fine stream of powder, as sand runs in a glass: faint where it leaves the hand, a little looser where it comes down. */
const stream = (ink: Ink): HTMLCanvasElement =>
  picture(`stream ${ink}`, 32, 256, (ctx, w, h) => {
    for (let i = 0; i < 2400; i++) {
      const down = chance(i, 71) ** 0.75;
      // Most of it close to the middle.
      const aside = chance(i, 72) + chance(i, 73) + chance(i, 77) - 1.5;
      ctx.fillStyle = tone(INKS[ink], (chance(i, 74) - 0.65) * 0.6);
      ctx.globalAlpha = smooth(unit(down * 1.15)) * (0.06 + 0.26 * chance(i, 75));
      ctx.fillRect(w / 2 + aside * mix(3.2, 8.5, down ** 2) - 0.6, h * down, 1.2, 2 + 5 * chance(i, 76));
    }
  });
const GRAINS = 7;
const lands: Falling = { ink: 'white', many: 0, at: new Float32Array(2 * MOST), strong: 0 };
/** The streams that come down where the powder grows: from low above the stone, never over the time or a label. */
function pour(ctx: CanvasRenderingContext2D, f: ShowFrame, view: Box, time: Box): void {
  const { h, t } = f;
  const one = view.h / HIGH;
  const [falls, dust] = [stream(lands.ink), light(INKS[lands.ink])];
  const grain = Math.max(1, 1.5 * one);
  const [foot, half] = [time.y + time.h, time.w / 2];
  for (let i = 0; i < lands.many; i++) {
    const [r, a] = [lands.at[2 * i] ?? 1, lands.at[2 * i + 1] ?? 0];
    const x = view.x + pictureX(r, a) * one;
    const y = view.y + pictureY(r, a) * one;
    const near = EYE.far / deepAt(r, a, 0);
    let tall = 112 * one * near;
    if (Math.abs(x - f.w / 2) < half + 20 * one && y > foot) tall = Math.min(tall, y - foot);
    if (labelled(f)) tall = Math.min(tall, Math.max(0, y - LABEL_FOOT * h));
    const wide = 30 * one * near * (0.92 + 0.08 * Math.sin(t / 170 + i));
    // Dust stands about the place where it lands.
    ctx.globalAlpha = 0.34 * lands.strong;
    ctx.drawImage(dust, x - 30 * one * near, y - 17 * one * near, 60 * one * near, 26 * one * near);
    ctx.globalAlpha = 0.9 * lands.strong;
    ctx.drawImage(falls, x - wide / 2, y - tall, wide, tall);
    ctx.fillStyle = INKS[lands.ink];
    ctx.globalAlpha = 0.7 * lands.strong;
    for (let k = i * 17; k < i * 17 + GRAINS; k++) {
      const down = (t / 300 + chance(k, 51)) % 1;
      const aside = (chance(k, 52) + chance(k, 53) - 1) * 11 * one * near * (0.4 + down ** 3);
      ctx.fillRect(x + aside, y - tall * 0.92 * (1 - down ** 1.7), grain, grain * 1.8);
    }
  }
  ctx.globalAlpha = 1;
}

/** The flames of the ten lamps, those behind first; they rise a little at zero. */
function burn(ctx: CanvasRenderingContext2D, f: ShowFrame, view: Box): void {
  const one = view.h / HIGH;
  const rise =
    f.past === null ? 0 : smooth(unit(f.past / 500)) * (1 - 0.7 * smooth(unit((f.past - 700) / 1500)));
  for (let k = 0; k < LAMPS; k++) {
    // 0, 9, 1, 8 …: from the far side to the near one.
    const i = k % 2 === 0 ? k / 2 : LAMPS - (k + 1) / 2;
    const age = burned(f, i);
    if (age <= 0) continue;
    const a = turned(i);
    const [x, y] = [view.x + pictureX(FLAMES_AT, a, 0.04) * one, view.y + pictureY(FLAMES_AT, a, 0.04) * one];
    const grow = unit(age / 460);
    const near = (EYE.far / deepAt(FLAMES_AT, a, 0)) * one;
    const tall = 82 * near * (settle(grow) + 0.22 * Math.sin(grow * Math.PI)) * (1 + 0.22 * rise);
    ctx.globalCompositeOperation = 'lighter';
    glow(ctx, '#ff8a22', x, y - tall * 0.45, 95 * near, 0.34 * settle(grow) * (1 + 0.4 * rise));
    ctx.globalCompositeOperation = 'source-over';
    flame(ctx, i, x, y, tall, f.t, 1.4);
    // Its heart is nearly white.
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.36;
    flame(ctx, i, x, y - tall * 0.04, tall * 0.86, f.t, 1.25);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }
}

const shadow = (): HTMLCanvasElement =>
  picture('rangoli shadow', 64, 64, (ctx) => {
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(0, 0, 0, 0.9)');
    g.addColorStop(0.45, 'rgba(0, 0, 0, 0.55)');
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  });

export const PETALS = 46;
/** Eight petals, side by side. */
const PETAL = { size: 128, many: 8 } as const;
/** Where the petal `i` is, `go` 0 to 1 of its fall, in the picture's points: on its way and as it lies, and how high it is. */
export function petalAt(i: number, go: number): readonly [x: number, y: number, high: number, near: number] {
  const a = TURN * ((i * 0.618) % 1);
  const r = mix(MIDDLE + 0.05, 1.16, chance(i, 83) ** 0.8);
  const [x, y] = [pictureX(r, a), pictureY(r, a)];
  const left = 1 - go;
  // Those that lie before the time come low and from the side, so that none falls across it.
  const before = y > TIME_Y && Math.abs(x - TIME_X) < 520;
  const high = before ? 330 * left ** 1.25 : 1080 * left ** 1.25 * (0.75 + 0.35 * chance(i, 84));
  const aside = before ? Math.sign(x - TIME_X || 1) * 1250 * left : 0;
  const sway = Math.sin(go * (7 + 4 * chance(i, 85)) + i) * left;
  return [x + aside + sway * 60, y, high, EYE.far / deepAt(r, a, 0)];
}
/** They come down in their own time and lie where they fall: never on the time, or before a label. */
function petals(ctx: CanvasRenderingContext2D, f: ShowFrame, view: Box, past: number): void {
  const one = view.h / HIGH;
  for (let i = 0; i < PETALS; i++) {
    const go = unit((past - 150 - 1000 * chance(i, 81)) / (1150 + 400 * chance(i, 82)));
    if (go <= 0) continue;
    const [px, py, up, near] = petalAt(i, go);
    const [x, y, high] = [view.x + px * one, view.y + py * one, up * one];
    if (labelled(f) && y - high < (LABEL_FOOT + 0.02) * f.h) continue;
    const size = one * near * (46 + 22 * chance(i, 86));
    // Its shade meets it as it lands.
    const off = size * 0.07 + high * 0.12;
    ctx.globalAlpha = 0.65 * unit(1.3 - high / (380 * one)) * unit(go * 5);
    ctx.drawImage(shadow(), x + off - size * 0.52, y + off * 0.6 - size * 0.25, size * 1.05, size * 0.56);
    ctx.globalAlpha = unit(go * 6);
    ctx.save();
    ctx.translate(x, y - high);
    // It turns over while it falls, and lies as flat as the floor.
    const over = mix(0.45 + 0.55 * Math.abs(Math.cos(go * 9 + i)), 1, go ** 2);
    ctx.scale(1, mix(1, 0.6, smooth(go)) * over);
    ctx.rotate(chance(i, 87) * TURN + 1.5 * Math.sin(go * 8 + i) * (1 - go));
    const from = (i % PETAL.many) * PETAL.size;
    ctx.drawImage(ART.petal, from, 0, PETAL.size, PETAL.size, -size / 2, -size / 2, size, size);
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}

export const rangoli: DrawShow = (ctx, f) => {
  const now = rangoliView(f);
  const view = placed(f, 0, 0, WIDE, HIGH);
  const own = chip.here();
  if (own?.draw(f.w, f.h, rangoliFrom(f.w, f.h), now)) layOn(ctx, own.canvas, f.w, f.h);
  else {
    // At rest all of it is strewn.
    const at = placed(f, AROUND[0] * WIDE, AROUND[1] * HIGH, AROUND[2] * WIDE, AROUND[3] * HIGH);
    ctx.drawImage(ART.around, at.x, at.y, at.w, at.h);
    ctx.drawImage(ART.whole, view.x, view.y, view.w, view.h);
  }
  const time = rangoliTime(f);
  if (own && falling(now.lies, lands)) pour(ctx, f, view, time);
  burn(ctx, f, view);
  if (f.past !== null) petals(ctx, f, view, resting(f.past));
  // A tall screen is dark there by itself.
  quietLabel(ctx, f, 0.8 / rangoliFrom(f.w, f.h)[3]);
  if (f.message) drawQuiet(ctx, f, hush, 0.92 * smooth(unit((f.past ?? 0) / 700)));
  drawTime(ctx, f, time, rangoliNumber(f), { hush, quiet: 0, from: 1.12, to: 0.72 });
};
