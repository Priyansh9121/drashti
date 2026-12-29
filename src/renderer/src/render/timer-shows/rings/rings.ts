import { art } from '../art';
import type { Box, DrawShow, ShowFrame } from '../frame';
import { chance, labelled, mix, picture, resting, smooth, unit } from '../kit';
import { layOn, oneChip } from '../one-chip';
import { drawQuiet, drawTime } from '../others/carved';
import ice from '../rendered-pictures/rings/ice.webp';
import saturn from '../rendered-pictures/rings/saturn.webp';
import still from '../rendered-pictures/rings/still.webp';
import { type Drift, Rings, WIDE } from './rings-gl';

/*
 * Saturn's rings from close up (alpha.32): we drift over them with Saturn half risen behind their edge and the time in the
 * dark. While it falls we sink from over the fine bands down among the pieces of ice, as big as houses; at zero we rise
 * again. The sun is behind us, never behind Saturn.
 */
const chip = oneChip('rings', () => new Rings());
const ART = art('rings', { ice, saturn, still }, chip, ['saturn', 'still']);

/** Saturn in its picture: its middle, and its half width, in points. */
const GLOBE = { x: 800, y: 800, r: 754.7 };
const HORIZON = 0.56;
/** How high we fly at first, for the last numbers, and at the end. */
const [FROM, LOW, END] = [3.4, 0.62, 4.6];
/** So many cells pass in a millisecond. */
const SPEED = 0.42 / 1000;
const hush = '#070503';

export function ringsView(f: ShowFrame): Drift {
  const past = resting(f.past ?? 0);
  const last = f.left === null ? 0 : unit(1 - f.left / 10_000);
  const rise = f.past === null ? 0 : smooth(unit(past / 2400));
  // A timer with no end drifts between the two heights.
  const sunk = f.left === null ? 0.5 : smooth(unit(1 - f.share));
  return {
    along: SPEED * (f.t + 3000 * last * last * last) + 0.6 * rise,
    aside: 1.4 * Math.sin(f.t / 21_000),
    high: mix(mix(FROM, LOW, sunk), END, rise),
    horizon: mix(HORIZON, 0.66, rise),
    age: f.t / 1000,
    saturn: mix(1.1, f.text === '' ? 0.76 : 1.08, rise),
  };
}

/** The time stands in the dark over the rings, beside Saturn. */
export const ringsTime = (f: ShowFrame): Box => ({
  x: f.w * 0.27,
  // Under a label's lowest line, where one stands.
  y: f.h * (labelled(f) ? 0.27 : 0.165),
  w: f.w * 0.4,
  h: f.h * 0.25,
});

const sky = (): HTMLCanvasElement =>
  picture('rings sky', 1920, 1080, (c, w, h) => {
    c.fillStyle = '#000';
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < 380; i++) {
      const strong = chance(i, 23) ** 6;
      c.globalAlpha = 0.14 + 0.7 * strong;
      c.fillStyle = chance(i, 24) > 0.5 ? '#fff0dc' : '#d5e4ff';
      c.beginPath();
      c.arc(chance(i, 21) * w, chance(i, 22) * h, 0.5 + 1.1 * strong, 0, Math.PI * 2);
      c.fill();
    }
  });

export const rings: DrawShow = (ctx, f) => {
  const drift = ringsView(f);
  const k = Math.max(f.w / 1920, f.h / 1080);
  ctx.drawImage(sky(), (f.w - 1920 * k) / 2, (f.h - 1080 * k) / 2, 1920 * k, 1080 * k);
  const s = (WIDE * f.h) / GLOBE.r;
  // No star shines through its night side.
  ctx.fillStyle = '#000';
  ctx.beginPath();
  ctx.ellipse(
    drift.saturn * f.w,
    drift.horizon * f.h,
    WIDE * f.h * 0.995,
    WIDE * f.h * 0.9,
    0,
    0,
    Math.PI * 2,
  );
  ctx.fill();
  ctx.drawImage(
    ART.saturn,
    drift.saturn * f.w - GLOBE.x * s,
    drift.horizon * f.h - GLOBE.y * s,
    ART.saturn.width * s,
    ART.saturn.height * s,
  );
  const own = chip.here();
  if (own?.draw(f.w, f.h, drift)) layOn(ctx, own.canvas, f.w, f.h);
  else {
    // The same rings, standing still.
    const w = Math.max(f.w, (f.h * 16) / 9);
    const h = (w * ART.still.height) / ART.still.width;
    ctx.drawImage(ART.still, (f.w - w) / 2, drift.horizon * f.h, w, h);
  }
  if (f.message) drawQuiet(ctx, f, hush, 0.92 * smooth(unit((f.past ?? 0) / 700)));
  const time = ringsTime(f);
  const alone = { ...time, y: time.y - time.h * 0.12, h: time.h * 1.25 };
  drawTime(ctx, f, time, alone, { hush, quiet: 0, from: 0.92, to: 1.06 });
};
