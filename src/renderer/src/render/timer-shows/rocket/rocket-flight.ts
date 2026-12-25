import type { ShowFrame } from '../frame';
import { between, chance, light, mix, picture, settle, smooth, unit } from '../kit';
import { ARMS, HULL, NOZZLE, rocketAt } from './launch-site';
import {
  fadeSides,
  fireIn,
  PUFF,
  puffs,
  PUFFS,
  rough,
  scratch,
  shadeInto,
  spark,
  tint,
} from '../others/matter';

/*
 * The rocket's fire, its vapour and its way up (alpha.31). Each is worked out from the time alone: where it is `ms` after
 * zero, and so where everything it left behind was let go, and how old that is now.
 */

export type Ctx = CanvasRenderingContext2D;

/** Where the rocket stands: its middle, the ground under its feet, and how long it is. */
export interface Site {
  x: number;
  base: number;
  long: number;
}

/** When its engines light, before zero. */
export const LIT = 3000;

/** How high it is, in its own lengths, `ms` after zero; and when it was that high. */
const PULL = 0.36;
const climb = (ms: number): number => PULL * (Math.max(0, ms) / 1000) ** 2.25;
const when = (high: number): number => 1000 * (high / PULL) ** (1 / 2.25);
/** How far to the left its way has gone at a height. */
const aside = (high: number): number => 0.26 * Math.max(0, high - 0.12) ** 1.75;

/** Where the rocket is: moved by `x`, `y` in its own lengths, and how far it leans. */
export function flightAt(past: number | null): { x: number; y: number; lean: number } {
  const high = climb(past ?? 0);
  return { x: -aside(high), y: -high, lean: -Math.atan((aside(high + 0.01) - aside(high)) / 0.01) };
}

/** How strong its fire is, `clock` ms from zero: it lights, holds the rocket down, and lets it go. */
export function powerAt(clock: number): number {
  if (clock < -LIT) return 0;
  const step = (at: number): number => smooth(between(clock, at, at + 380));
  return (
    0.36 * step(-LIT) + 0.14 * step(-2000) + 0.16 * step(-1000) + 0.34 * smooth(between(clock, -60, 520))
  );
}

/** The flame, from the nozzle (its foot) to where it frays out: its shape alone, or in its colours. */
const plume = (bright: boolean): HTMLCanvasElement =>
  picture(`rocket flame ${String(bright)}`, 72, 200, (ctx, w, h) => {
    shadeInto(ctx, (x, y, out) => {
      const v = 1 - (y + 0.5) / h;
      const u = Math.abs(((x + 0.5) / w) * 2 - 1);
      const half = (0.42 + 1.5 * v * Math.exp(-v * 3.6)) * (1 - v) ** 0.7;
      const torn = (rough(x / 9 + 3, y / 26, 3) - 0.5) * 0.7 * v;
      const deep = 1 - u / Math.max(0.02, half) + torn;
      const hot = unit(deep * 1.7 - v * 0.7);
      tint(out, 255, mix(112, 250, hot), mix(24, 214, hot ** 1.6));
      out[3] = 255 * smooth(unit(deep * (bright ? 1.5 : 2.4))) * smooth(unit((1 - v) * 2.4));
    });
  });

/** Makes the pictures its engines need, in time: none is made in the moment they light. */
export function ready(long: number): void {
  plume(true);
  plume(false);
  rocketAt(long, true);
}

/** The fire under the nozzle, `far` rocket lengths long: drawn with the rocket's own place and lean set. */
export function flame(ctx: Ctx, long: number, t: number, power: number, far: number): void {
  if (power <= 0.01) return;
  const breath = 1 + 0.035 * Math.sin(t / 37) + 0.03 * Math.sin(t / 61 + 1);
  const wide = long * (0.15 + 0.15 * unit(far * 1.2));
  const high = far * long * breath;
  ctx.save();
  ctx.translate(0, (NOZZLE - 0.008) * long);
  ctx.scale(1, -1);
  ctx.globalAlpha = unit(power * 2.6);
  ctx.drawImage(plume(true), -wide / 2, -high, wide, high);
  // What rushes down in it.
  const fire = fireIn(plume(false), t * 1.4, ['#ffd98a', '#ffa648', '#f07a26']);
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = unit(power * 1.4) * 0.6;
  if (fire) ctx.drawImage(fire, -wide / 2, -high, wide, high);
  ctx.globalAlpha = unit(power) * 0.6;
  const core = wide * 0.5;
  ctx.drawImage(light('#ffe2a4'), -core, -high * 0.5, 2 * core, high * 0.62);
  ctx.restore();
}

/** Smoke and vapour are drawn this many times smaller, and laid on once, large. */
const SMALL = 5;
/**
 * All that is white and soft: the cold vapour that curls off the full rocket, the smoke its engines throw to both sides,
 * and the pillar it climbs on. `busy` 0 to 1 is how much the cold vapour has to do.
 */
export function steam(ctx: Ctx, f: ShowFrame, s: Site, clock: number, busy: number, power: number): void {
  const { t, past } = f;
  const on = scratch('steam', f.w / SMALL, f.h / SMALL);
  if (!on) return;
  const cool = puffs('#ffffff', '#9aa8ca', -1, true);
  const warm = puffs('#fff0c4', '#f3a044', 1, true);
  const L = s.long;
  const calm = past === null ? 1 : 1 - smooth(between(past, 1900, 3200));
  const puff = (n: number, x: number, y: number, r: number, a: number, lit: number, turn: number): void => {
    if (a <= 0.01) return;
    const which = Math.floor(chance(n, 13) * PUFFS) * PUFF;
    const scale = r / (PUFF / 2) / SMALL;
    const [c, q] = [Math.cos(turn) * scale, Math.sin(turn) * scale];
    on.setTransform(c, q, -q, c, x / SMALL, y / SMALL);
    on.globalAlpha = unit(a);
    on.drawImage(cool, which, 0, PUFF, PUFF, -PUFF / 2, -PUFF / 2, PUFF, PUFF);
    if (lit <= 0.03) return;
    on.globalAlpha = unit(a * lit);
    on.drawImage(warm, which, 0, PUFF, PUFF, -PUFF / 2, -PUFF / 2, PUFF, PUFF);
  };

  // Cold vapour: out of the hull at two places on each side, over, and down.
  const cold = past === null ? 1 : 1 - unit(past / 260);
  const many = 40;
  for (let i = 0; i < many && cold > 0; i++) {
    const run = t / 3000 + i / many;
    const n = Math.floor(run) * many + i;
    const p = run % 1;
    const side = i % 2 ? 1 : -1;
    const from = i % 4 < 2 ? 0.42 : 0.665;
    const out = HULL * 0.86 + (0.03 + 0.15 * chance(n, 91)) * settle(p) + 0.03 * Math.sin(p * 5 + n);
    const y = from - 0.022 * Math.sin(Math.min(1, p * 3) * Math.PI) + 0.2 * p * p;
    const a = (0.5 + 0.3 * busy) * smooth(unit(p * 7)) * (1 - p) ** 1.4;
    puff(n, s.x + side * out * L, s.base + (y - 1) * L, L * (0.02 + 0.085 * p), a * cold, power * 0.7, n + p);
  }
  // It lies about the pad and creeps outward.
  for (let i = 0; i < 26; i++) {
    const run = t / 6200 + i / 26;
    const n = Math.floor(run) * 26 + i + 500;
    const p = run % 1;
    const side = i % 2 ? 1 : -1;
    const x = side * (0.05 + (0.25 + 0.55 * chance(n, 92)) * p) + 0.02 * Math.sin(t / 1900 + n);
    const a = (0.3 + 0.3 * busy) * smooth(unit(p * 4)) * (1 - p) ** 1.1 * mix(1, 0.45, power);
    puff(
      n,
      s.x + x * L,
      s.base + (0.012 - 0.03 * p) * L,
      L * (0.05 + 0.085 * p),
      a,
      power * 0.6,
      n + p * 0.7,
    );
  }
  // Each arm lets go with a sigh.
  for (const [k, at] of ARMS.entries()) {
    const age = clock + 9000 - 2000 * k;
    if (age <= 0 || age > 1500) continue;
    const p = age / 1500;
    for (let i = 0; i < 9; i++) {
      const n = 900 + k * 20 + i;
      const x = HULL + 0.01 + (0.02 + 0.13 * chance(n, 93)) * settle(p);
      const y = at - 1 + (chance(n, 94) - 0.5) * 0.09 * settle(p) + 0.05 * p * p;
      puff(n, s.x + x * L, s.base + y * L, L * (0.015 + 0.05 * settle(p)), 0.75 * (1 - p) ** 1.4, 0, n + p);
    }
  }
  // What the engines throw out along the ground, more and higher the stronger they burn.
  const EVERY = 36;
  const LIFE = 3000;
  for (let k = 0; k * EVERY <= LIT + 1400; k++) {
    const born = k * EVERY - LIT;
    const age = clock - born;
    if (age <= 0) break;
    if (age > LIFE) continue;
    const force = powerAt(born) ** 1.5 * (1 - 0.7 * smooth(between(born, 800, 1400)));
    const n = 2000 + k;
    const side = k % 2 ? 1 : -1;
    const go = settle(age / 2600);
    const x = side * (0.03 + (0.25 + 0.95 * chance(n, 95)) * (0.3 + 0.85 * force) * go);
    const y = 0.04 - (0.02 + 0.42 * chance(n, 96) ** 1.5 * force) * smooth(unit(age / 2000));
    const r = (0.035 + 0.17 * go) * (0.5 + 0.9 * force);
    const a = unit(age / 110) * (1 - smooth(age / LIFE)) * 0.95 * calm;
    const near = past === null ? 1 : Math.exp(-climb(past) * 0.8);
    const lit = unit(power * 2.2) * near * Math.exp(-((x / 0.62) ** 2)) * unit(1.25 - age / 2600);
    puff(n, s.x + x * L, s.base + y * L, r * L, a, lit, n + side * age * 0.0004);
  }
  // The pillar it climbs on, let go all along its way.
  if (past !== null) {
    const now = climb(past);
    for (let k = 0; k < 60; k++) {
      const high = 0.045 * k;
      if (high > now - 0.02) break;
      const age = past - when(high);
      const n = 3000 + k;
      const x = -aside(high) + (chance(n, 97) - 0.5) * 0.12 * settle(age / 1500);
      const r = 0.05 + 0.1 * settle(age / 1900);
      const a = 0.9 * smooth(between(age, 90, 420)) * (1 - age / 3200) * calm;
      puff(
        n,
        s.x + x * L,
        s.base - (high + 0.02 - 0.03 * settle(age / 2000)) * L,
        r * L,
        a,
        Math.exp(-age / 600),
        n + age * 0.0005,
      );
    }
  }
  // All of it together: dark at its foot, and the engine's gold in the middle of it.
  on.setTransform(1, 0, 0, 1, 0, 0);
  on.globalAlpha = 1;
  on.globalCompositeOperation = 'source-atop';
  const [x, y, r] = [s.x / SMALL, s.base / SMALL, L / SMALL];
  const foot = on.createLinearGradient(0, y - 0.12 * r, 0, y + 0.13 * r);
  foot.addColorStop(0, 'rgba(24, 32, 70, 0)');
  foot.addColorStop(1, 'rgba(24, 32, 70, 0.72)');
  on.fillStyle = foot;
  on.fillRect(0, 0, on.canvas.width, on.canvas.height);
  if (power > 0.01) {
    const gold = on.createRadialGradient(x, y, 0, x, y, r * (0.35 + 0.6 * power));
    gold.addColorStop(0, `rgba(255, 238, 186, ${String(0.9 * unit(power * 1.6))})`);
    gold.addColorStop(0.22, `rgba(255, 190, 96, ${String(0.5 * unit(power * 1.5))})`);
    gold.addColorStop(0.6, `rgba(255, 128, 40, ${String(0.24 * power)})`);
    gold.addColorStop(1, 'rgba(255, 110, 24, 0)');
    on.fillStyle = gold;
    on.fillRect(0, 0, on.canvas.width, on.canvas.height);
  }
  fadeSides(on, on.canvas.width, on.canvas.height, on.canvas.width * 0.05);
  ctx.drawImage(on.canvas, 0, 0, on.canvas.width * SMALL, on.canvas.height * SMALL);
}

/** The light its fire leaves along its way, and gold that drifts out of it and stays, as stars. */
export function trail(ctx: Ctx, f: ShowFrame, s: Site): void {
  const { past, t } = f;
  if (past === null) return;
  const now = climb(past);
  const L = s.long;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let k = 0; k < 90; k++) {
    const high = 0.03 * k;
    if (high > now) break;
    const age = past - when(high);
    const r = L * (0.05 + 0.03 * unit(age / 900));
    ctx.globalAlpha = 0.5 * Math.exp(-age / 520) * unit(1 - age / 2600);
    ctx.drawImage(light('#ff9a34'), s.x - aside(high) * L - r, s.base - high * L - r, 2 * r, 2 * r);
  }
  // A breath of gold stays along its way.
  const stay = smooth(between(past, 700, 2600)) * 0.17;
  for (let k = 0; k < 26 && stay > 0; k++) {
    const high = 0.1 * k;
    if (high > now) break;
    const r = L * 0.13;
    ctx.globalAlpha = stay * (0.8 + 0.2 * Math.sin(t / 1300 + k));
    ctx.drawImage(light('#e8952e'), s.x - aside(high) * L - r, s.base - high * L - r, 2 * r, 2 * r);
  }
  const still = f.message ? 0.6 : 1;
  for (let i = 0; i < 230; i++) {
    const high = 0.06 + 2.3 * ((i + chance(i, 101)) / 230);
    const age = past - when(high);
    if (high > now || age <= 0) continue;
    const p = settle(age / 1700);
    const wide = 0.03 + 0.24 * chance(i, 102) ** 2.6;
    const x = s.x + (-aside(high) + (chance(i, 103) - 0.5) * 2 * wide * p) * L;
    const y = s.base + (-high + 0.07 * p * chance(i, 104)) * L;
    const twinkle = 0.62 + 0.38 * Math.sin(t / (300 + 260 * chance(i, 105)) + i);
    const r = L * (0.0045 + 0.014 * chance(i, 106) ** 4) * mix(1.7, 1, p);
    ctx.globalAlpha = unit(age / 90) * twinkle * mix(1, 0.85, p) * still;
    ctx.drawImage(spark('#ffc65a'), x - r * 1.6, y - r * 1.6, 3.2 * r, 3.2 * r);
    if (r < L * 0.0075) continue;
    // The larger ones have four rays.
    ctx.fillStyle = '#ffe9b4';
    ctx.beginPath();
    for (let q = 0; q < 8; q++) {
      const [a, far] = [(q * Math.PI) / 4, q % 2 ? r * 0.22 : r * 1.9 * twinkle];
      ctx.lineTo(x + Math.cos(a) * far, y + Math.sin(a) * far);
    }
    ctx.fill();
  }
  ctx.restore();
}
