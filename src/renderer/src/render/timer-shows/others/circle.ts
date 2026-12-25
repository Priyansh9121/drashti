import { contrastRatio, over } from '../../../../../shared/words/contrast';
import { art } from '../art';
import { type Box, type DrawShow, END_MS, type ShowFrame } from '../frame';
import {
  acrossOf,
  between,
  cells,
  chance,
  clear,
  glow,
  labelled,
  lastSecond,
  type Metal,
  mix,
  picture,
  resting,
  settle,
  smooth,
  sparkle,
  tone,
  unit,
} from '../kit';
import { rough, scratch, softEdges, spark } from './matter';
import { satin } from '../parts/satin';
import glowFile from '../rendered-pictures/circle/glow.webp';
import goldFile from '../rendered-pictures/circle/gold.webp';
import horizonFile from '../rendered-pictures/circle/horizon.webp';
import silkFile from '../rendered-pictures/circle/silk.webp';
import silk2File from '../rendered-pictures/circle/silk2.webp';

/*
 * Circle of light (alpha.31): the last of the night over a line of hills, and a disc of blue glass in a fine gold edge
 * that holds the time. A ring of golden light runs round it from the top and closes as the time goes. With the last
 * minute the day breaks in the glass, and the sun rises in it, slowly and evenly, until it fills it at 0:10. Rays are the
 * sun's alone: they stand on the ring where the sun has come to it, and only as strong as it is high; rays round a dark
 * disc would be a covered sun. In the last ten seconds a point of light is lit on the ring with each. At zero the ring is
 * whole, a spark runs once round it, and the sun is at its fullest; under a message it goes up into a light sky.
 */

const ART = art('circle', {
  glow: glowFile,
  silk: silkFile,
  silk2: silk2File,
  gold: goldFile,
  horizon: horizonFile,
});

const TURN = 2 * Math.PI;
/** The ring begins at the top, and goes round as a clock's hand does. */
const TOP = -TURN / 4;
/** The ring's radius, in the disc's. */
const RING = 1.035;
/** Half the pictures of the threads, across and down, in the disc's radii. */
const REACH = { x: 2.62, y: 1.72 };
/** Champagne, warm where the horizon lights it from under. */
const CHAMPAGNE: Metal = ['#fffdf4', '#f7e5bd', '#fff5da', '#dcb167', '#8d5f22'];
/** The time on the morning and on the sun. */
const DARK: Metal = ['#381c05', '#2a1503', '#331905', '#200f03', '#0d0602'];
/** The risen gold, from its middle to its rim. */
export const GOLD = [
  [0, '#fff4d0'],
  [0.5, '#ffdd90'],
  [0.85, '#fdbc57'],
  [1, '#f3a03a'],
] as const;
/** The morning in the glass, from its top to its foot: light enough for the dark time everywhere. */
export const MORNING_GLASS = [
  [0, '#80bbff'],
  [0.4, '#a6d0fb'],
  [0.74, '#dfeaf2'],
  [1, '#ffeecb'],
] as const;
/** The night's glass, the same way: its blue above, and none of it in the foot, for gold laid over blue turns grey. */
export const NIGHT_GLASS = [
  [0, '#1b3b80'],
  [0.36, '#102857'],
  [0.64, '#0c172b'],
  [1, '#160d07'],
] as const;
const HOT = '#ffb649';

/** The brightest the rays can be. */
export const RAYS = '#ffe296';

/** The day breaks while the time says 1:00; the sun's edge stands at the foot of the glass at 0:59, and fills it at 0:10. */
const [BREAKS, BROKEN, RISES, RISEN] = [59_900, 59_000, 59_000, 10_000];
/** How far the day has broken in the glass and how far the sun has come up in it, 0 to 1 each. No end: it is up. */
export function riseAt(left: number | null): { day: number; up: number } {
  if (left === null) return { day: 1, up: 1 };
  return { day: smooth(1 - between(left, BROKEN, BREAKS)), up: 1 - between(left, RISEN, RISES) };
}
/** How strong the rays are so far round the ring (0 to 1 from the top): where the sun has come to it, and as it is high. */
export function raysAt(at: number, up: number): number {
  if (up <= 0) return 0;
  // The sun is as large as the glass, its middle so many radii under the glass's.
  const low = 2 * (1 - up);
  const away = Math.sqrt(1 + low * low + 2 * low * Math.cos(TURN * at)) - 1;
  return up * smooth(unit(1 - away / 0.3));
}
/** The front of the day in the glass, round like a horizon: its middle under the glass's and its radius, in radii. */
const FRONT = 1.7;
const frontOf = (day: number): number => mix(0.68, 2.72, day);

interface Scene {
  f: ShowFrame;
  /** The disc: its middle and its radius. */
  x: number;
  y: number;
  r: number;
  /** How far round the ring has come, 0 to 1. */
  gone: number;
  /** How strong the light of the horizon is, 0 to 1. */
  much: number;
  /** How far the day has broken in the glass, and how far the sun is up in it. */
  day: number;
  up: number;
  /** The end's own time, which comes to rest. */
  past: number | null;
  /** How much there is of the ring and its rays, 0 to 1: a message has the morning alone behind it. */
  stays: number;
}

function sceneOf(f: ShowFrame): Scene {
  const under = labelled(f);
  // Whole for a timer with no end, and once it is over.
  const gone = f.left === null || f.past !== null ? 1 : unit(1 - f.share);
  const { day, up } = riseAt(f.left);
  return {
    f,
    x: f.numbers.x + f.numbers.w / 2,
    // The ring clear of a label's calm too (to 0.23 under one line of it): gold in it is grey. Its foot on the horizon.
    y: f.h * (under ? 0.585 : 0.486),
    r: Math.min(f.w * 0.4, f.h * (under ? 0.344 : 0.403)),
    gone,
    much: 0.24 + 0.36 * gone + 0.4 * up,
    day,
    up,
    past: f.past === null ? null : resting(f.past),
    stays: f.past !== null && f.message ? 1 - smooth(unit(f.past / 420)) : 1,
  };
}

/** The largest a text can stand in the disc: its first and last digits are round, and reach into no corner. */
function tall(s: Scene, text: string, alone: boolean): number {
  const wide = acrossOf(text) / 2 - 0.03;
  return Math.min((0.92 * s.r) / Math.hypot(wide, 0.3), alone ? 1.5 * s.r : s.f.numbers.h);
}
const rowOf = (s: Scene, h: number): Box => ({ x: s.x - 5 * h, y: s.y - h / 2, w: 10 * h, h });
/** Where its time stands: in the disc. */
export function circleTime(f: ShowFrame): Box {
  const s = sceneOf(f);
  return rowOf(s, tall(s, f.text, false));
}

/** Where a point is, so far round (0 to 1 from the top) and `far` radii from the middle. */
const on = (s: Scene, round: number, far = RING): [number, number] => [
  s.x + Math.cos(TOP + TURN * round) * s.r * far,
  s.y + Math.sin(TOP + TURN * round) * s.r * far,
];

/** The sky from the top down to the horizon, a picture of the whole screen: the night, or the morning. */
function skyIn(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  foot: number,
  inks: readonly string[],
): void {
  const g = ctx.createLinearGradient(0, 0, 0, foot);
  inks.forEach((ink, i) => {
    g.addColorStop(i / (inks.length - 1), ink);
  });
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}
const sky = (w: number, h: number, foot: number, inks: readonly string[]): HTMLCanvasElement =>
  picture(`circle sky ${[w, h, Math.round(foot)].join()} ${inks[0] ?? ''}`, w, h, (ctx) => {
    skyIn(ctx, w, h, foot, inks);
  });
/** Towards the horizon neither is blue any more: gold laid over blue turns grey. */
const NIGHT = ['#03050e', '#050a1b', '#091229', '#0c1630', '#0f1526', '#141210'];
const MORNING = ['#081638', '#0f2046', '#2a3048', '#7d5f38', '#dc9c46', '#ffc86c'];
/** The light morning that words stand in. */
const LIGHT = ['#2560b4', '#3a7acb', '#5f9ddf', '#a9cbe8', '#f6deaa', '#ffc868'];

/** That morning, once its sun is over the picture: its light from above, and deeper blue towards the sides. */
const lightSky = (w: number, h: number, foot: number): HTMLCanvasElement =>
  picture(`circle light sky ${[w, h, Math.round(foot)].join()}`, w, h, (ctx) => {
    skyIn(ctx, w, h, foot, LIGHT);
    for (const x of [0, w]) glow(ctx, '#123f8e', x, 0.08 * h, 0.85 * h, 0.7);
    ctx.globalCompositeOperation = 'screen';
    glow(ctx, '#ffeecb', w / 2, -0.1 * h, 0.8 * h, 0.85);
    // The rays come down from it.
    ctx.globalAlpha = 0.4;
    const r = 0.42 * h;
    ctx.drawImage(ART.silk, w / 2 - REACH.x * r, -0.34 * h - REACH.y * r, 2 * REACH.x * r, 2 * REACH.y * r);
  });

/** Two ridges of hills, black against the glow; and as the morning finds them. */
const hills = (w: number, h: number, foot: number, lit: boolean): HTMLCanvasElement =>
  picture(`circle hills ${[w, h, Math.round(foot)].join()} ${String(lit)}`, w, h * 1.03 - foot, (ctx) => {
    const deep = h - foot;
    [
      { up: 0.62, tall: 0.5, fine: 5, ink: lit ? ['#e0a35c', '#6f5a4a'] : ['#2a1b0d', '#0d0a0a'] },
      { up: 0.98, tall: 0.62, fine: 3.2, ink: lit ? ['#6b5136', '#241d1c'] : ['#0b0907', '#030305'] },
    ].forEach(({ up, tall: high, fine, ink }, k) => {
      const g = ctx.createLinearGradient(0, 0.2 * deep, 0, deep);
      g.addColorStop(0, ink[0] ?? '#000000');
      g.addColorStop(1, ink[1] ?? '#000000');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(0, 2 * h);
      for (let i = 0; i <= 160; i++) {
        const x = i / 160;
        ctx.lineTo(x * w, deep * (up - high * (rough(x * fine + 13 * k + 3, 4.5 + k, 5) - 0.3) + 0.05));
      }
      ctx.lineTo(w, 2 * h);
      ctx.fill();
    });
    // Out of the dark on both sides, and into it below.
    ctx.globalCompositeOperation = 'destination-in';
    for (const [x, y, from, to] of [
      [w, 0, 0.24, 0.24],
      [0, 1.03 * h - foot, 0, 0.2],
    ] as const) {
      const g = ctx.createLinearGradient(0, 0, x, y);
      for (const p of [0, 0.25, 0.5, 0.75, 1]) {
        if (from) g.addColorStop(p * from, clear('#000000', smooth(p)));
        g.addColorStop(1 - p * to, clear('#000000', smooth(p)));
      }
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }
  });

/** The night's stars, which go one by one as the dawn comes; three of them planets, and steady. */
const STARS = 110;
function stars(ctx: CanvasRenderingContext2D, s: Scene, dawn: number): void {
  const { f } = s;
  const out = STARS * (1 - dawn);
  const white = spark('#dfe8ff');
  const warm = spark('#ffdf9e');
  for (let i = 0; i < STARS; i++) {
    const there = unit((out - i) / 3);
    if (there <= 0) continue;
    const planet = i === 4 || i === 13 || i === 27;
    const twinkle = planet ? 0.95 : 0.72 + 0.28 * Math.sin(f.t / (700 + 900 * chance(i, 4)) + i * 2.4);
    const size = f.h * (planet ? 0.0085 : 0.0024 + 0.0042 * chance(i, 3) ** 3);
    const [x, y] = [f.w * (0.03 + 0.94 * chance(i, 1)), f.h * 0.86 * chance(i, 2)];
    ctx.globalAlpha = there * twinkle * (1 - 0.6 * (y / f.h));
    ctx.drawImage(chance(i, 5) > 0.7 ? warm : white, x - size, y - size, 2 * size, 2 * size);
    if (planet) ctx.drawImage(sparkle(), x - 2.6 * size, y - 2.6 * size, 5.2 * size, 5.2 * size);
  }
  ctx.globalAlpha = 1;
}

/** How much light stands at `at` round the ring, soft where the ring begins and where it has come to. */
export function lit(at: number, gone: number): number {
  const e = 0.035;
  let sum = 0;
  for (const p of [at - 1, at, at + 1])
    sum += smooth(unit((p + e) / (2 * e))) * smooth(unit((gone - p + e) / (2 * e)));
  return unit(sum);
}

/**
 * The rays: a soft light, and two silks that flow out through each other without an end. Drawn first, on black, so that
 * where the sun has not come to the ring they can be covered again; the sky is laid over them as light.
 */
function rays(ctx: CanvasRenderingContext2D, s: Scene, much: number, breath: number): void {
  const { f, r, up } = s;
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, f.w, f.h);
  if (up * s.stays <= 0.004) return;
  const lay = (pic: CanvasImageSource, size: number, turn: number, a: number): void => {
    if (a <= 0.004) return;
    ctx.globalAlpha = unit(a) * s.stays;
    ctx.setTransform(1, 0, 0, 1, s.x, s.y);
    // On a tall picture the long ones go up and down.
    ctx.rotate(turn + (f.h > f.w ? Math.PI / 2 : 0));
    const [w, h] = [REACH.x * r * size, REACH.y * r * size];
    ctx.drawImage(pic, -w, -h, 2 * w, 2 * h);
  };
  // Light on light, and gold stays gold: added up it would turn lemon.
  ctx.globalCompositeOperation = 'screen';
  // They grow out of the ring: they begin well inside it.
  const long = mix(0.76, 1.02, up);
  const sway = 0.008 * Math.sin(f.t / 7300);
  lay(ART.glow, long, sway, 0.7 * much * (1 + 0.05 * Math.sin(f.t / 2900) + breath));
  for (const [i, pic] of [ART.silk, ART.silk2].entries()) {
    const p = (f.t / 18_000 + 0.25 + i / 2) % 1;
    lay(
      pic,
      long * (0.985 + 0.05 * p),
      sway * (i ? -1 : 1),
      much * (0.9 + breath) * Math.sin(Math.PI * p) ** 2,
    );
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = RAYS;
  ctx.fillRect(0, 0, f.w, f.h);
  ctx.globalCompositeOperation = 'source-over';
  if (up >= 1) return;
  ctx.fillStyle = round(ctx, s.x, s.y, (at) => clear('#000000', 1 - raysAt(at, up)));
  ctx.fillRect(0, 0, f.w, f.h);
}
/** A colour for each place round the ring. */
function round(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  ink: (at: number) => string,
): CanvasGradient {
  const g = ctx.createConicGradient(TOP, x, y);
  for (let i = 0; i <= 90; i++) g.addColorStop(i / 90, ink(i / 90));
  return g;
}

/** The disc in the night: dark polished glass, a sheen across its upper half, in a fine gold edge. */
const glass = (r: number): HTMLCanvasElement =>
  picture(`circle glass ${String(Math.round(r))}`, 2.2 * r, 2.2 * r, (ctx, w) => {
    const m = w / 2;
    const disc = (far: number): void => {
      ctx.beginPath();
      ctx.arc(m, m, r * far, 0, TURN);
    };
    ctx.save();
    disc(0.99);
    ctx.clip();
    const body = ctx.createLinearGradient(0, m - r, 0, m + r);
    for (const [at, ink] of NIGHT_GLASS) body.addColorStop(at, ink);
    ctx.fillStyle = body;
    ctx.fillRect(0, 0, w, w);
    // Thick towards its rim, and dark there: the ring's gold on blue would be mauve.
    const rim = ctx.createRadialGradient(m, m + 0.06 * r, 0.52 * r, m, m, r);
    rim.addColorStop(0, 'rgba(12, 9, 6, 0)');
    rim.addColorStop(0.55, 'rgba(12, 9, 6, 0.42)');
    rim.addColorStop(1, 'rgba(12, 9, 6, 0.94)');
    ctx.fillStyle = rim;
    ctx.fillRect(0, 0, w, w);
    const sheen = ctx.createLinearGradient(m - 0.5 * r, m - r, m + 0.1 * r, m + 0.1 * r);
    sheen.addColorStop(0, 'rgba(170, 200, 255, 0.13)');
    sheen.addColorStop(1, 'rgba(206, 220, 255, 0.015)');
    ctx.fillStyle = sheen;
    ctx.beginPath();
    ctx.ellipse(m - 0.12 * r, m - 0.92 * r, 1.42 * r, 0.8 * r, -0.13, 0, TURN);
    ctx.fill();
    // The horizon, seen again in its foot.
    const under = ctx.createRadialGradient(m, m + 1.5 * r, 0.5 * r, m, m + 1.5 * r, 1.1 * r);
    under.addColorStop(0, 'rgba(255, 158, 62, 0.34)');
    under.addColorStop(1, 'rgba(255, 158, 62, 0)');
    ctx.fillStyle = under;
    ctx.fillRect(0, 0, w, w);
    ctx.restore();
    // Its edge: gold that turns to the light and away from it, a dark line inside, a thread of light on the bevel.
    const gold = ctx.createConicGradient(-2.4, m, m);
    [
      '#fff3cd',
      '#e5b04a',
      '#8a5517',
      '#d99a34',
      '#ffe6a6',
      '#b87a24',
      '#6f4210',
      '#d9a040',
      '#fff3cd',
    ].forEach((ink, i, all) => {
      gold.addColorStop(i / (all.length - 1), ink);
    });
    for (const [far, wide, ink] of [
      [0.985, 0.03, '#030306'],
      [0.99, 0.02, gold],
      [0.955, 0.0035, 'rgba(255, 224, 170, 0.28)'],
    ] as const) {
      ctx.strokeStyle = ink;
      ctx.lineWidth = Math.max(1, r * wide);
      disc(far);
      ctx.stroke();
    }
  });
/** The disc in the morning: the clear sky, with a light over its upper half. */
const morning = (r: number): HTMLCanvasElement =>
  picture(`circle morning ${String(Math.round(r))}`, 2.2 * r, 2.2 * r, (ctx, w) => {
    const m = w / 2;
    ctx.beginPath();
    ctx.arc(m, m, r * 0.982, 0, TURN);
    ctx.clip();
    const g = ctx.createLinearGradient(0, m - r, 0, m + r);
    for (const [at, ink] of MORNING_GLASS) g.addColorStop(at, ink);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, w);
    const sheen = ctx.createLinearGradient(m - 0.5 * r, m - r, m + 0.1 * r, m + 0.1 * r);
    sheen.addColorStop(0, 'rgba(255, 255, 255, 0.34)');
    sheen.addColorStop(1, 'rgba(255, 255, 255, 0.04)');
    ctx.fillStyle = sheen;
    ctx.beginPath();
    ctx.ellipse(m - 0.12 * r, m - 0.92 * r, 1.42 * r, 0.8 * r, -0.13, 0, TURN);
    ctx.fill();
    // Its rim, past the time's reach: glass is thicker there.
    const rim = ctx.createRadialGradient(m, m, 0.93 * r, m, m, 0.985 * r);
    rim.addColorStop(0, 'rgba(66, 108, 160, 0)');
    rim.addColorStop(1, 'rgba(66, 108, 160, 0.5)');
    ctx.fillStyle = rim;
    ctx.fillRect(0, 0, w, w);
  });

/** The sun, as large as the glass. */
const sun = (r: number): HTMLCanvasElement =>
  picture(`circle sun ${String(Math.round(r))}`, 2.2 * r, 2.2 * r, (ctx, w) => {
    const m = w / 2;
    ctx.beginPath();
    ctx.arc(m, m, r * 0.982, 0, TURN);
    ctx.clip();
    const g = ctx.createRadialGradient(m - 0.18 * r, m - 0.25 * r, 0, m, m, r);
    for (const [at, ink] of GOLD) g.addColorStop(at, ink);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, w);
    ctx.globalAlpha = 0.3;
    ctx.drawImage(ART.gold, m - r, m - r, 2 * r, 2 * r);
  });

/** The light round the sun in the morning's air, `AIR` of its radii wide. */
const AIR = 1.7;
const air = (): HTMLCanvasElement =>
  picture('circle air', 256, 256, (ctx) => {
    const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
    for (const [far, ink] of [
      [0.94, 'rgba(255, 250, 234, 1)'],
      [1.03, 'rgba(255, 247, 222, 0.86)'],
      [1.16, 'rgba(255, 241, 206, 0.44)'],
      [1.36, 'rgba(255, 236, 194, 0.15)'],
      [AIR, 'rgba(255, 232, 184, 0)'],
    ] as const)
      g.addColorStop(far / AIR, ink);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
  });

/** A point of light: a white heart in gold. */
const point = (): HTMLCanvasElement =>
  picture('circle point', 128, 128, (ctx) => {
    glow(ctx, HOT, 64, 64, 64, 0.9);
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 26);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.45, '#fff8e4');
    g.addColorStop(1, 'rgba(255, 222, 150, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  });
/** A thread of light drawn out from the edge, to nothing at both its ends and at its sides. */
const thread = (): HTMLCanvasElement =>
  picture('circle thread', 256, 16, (ctx) => {
    for (let k = 0; k < 4; k++) {
      const g = ctx.createLinearGradient(0, 0, 256, 0);
      g.addColorStop(0, 'rgba(255, 226, 166, 0)');
      g.addColorStop(0.3, 'rgba(255, 244, 214, 0.4)');
      g.addColorStop(1, 'rgba(255, 190, 90, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(128, 8, 128, 7.5 * (1 - k / 4) ** 1.5, 0, 0, TURN);
      ctx.fill();
    }
  });

/** The ring as far as it has come: its light on the glass and in the air, and its bright core. */
function ring(ctx: CanvasRenderingContext2D, s: Scene, breath: number): void {
  const { r, gone, up } = s;
  const R = r * RING;
  const arc = (from: number, to: number): void => {
    ctx.beginPath();
    ctx.arc(s.x, s.y, R, TOP + TURN * from, TOP + TURN * to);
    ctx.stroke();
  };
  ctx.globalAlpha = s.stays;
  // Where it has still to go: a hair of gold, and a seat for each of the ten points.
  ctx.strokeStyle = 'rgba(226, 172, 84, 0.38)';
  ctx.lineWidth = Math.max(1, r * 0.004);
  arc(0, 1);
  ctx.fillStyle = 'rgba(240, 190, 104, 0.8)';
  for (let i = 0; i < 10; i++) {
    const [x, y] = on(s, i / 10);
    ctx.beginPath();
    ctx.arc(x, y, Math.max(1, r * 0.0085), 0, TURN);
    ctx.fill();
  }
  // Its light on the glass and in the air: soft, so it is drawn small.
  const small = scratch('circle light', 256, 256);
  if (small) {
    const g = small.createRadialGradient(128, 128, 0, 128, 128, 128);
    for (const [far, a] of [
      [0.5, 0],
      [0.8, 0.07],
      [0.95, 0.28],
      [1.01, 0.72],
      [RING, 0.8],
      [1.06, 0.72],
      [1.11, 0.3],
      [1.18, 0.1],
      [1.3, 0],
    ] as const)
      g.addColorStop(far / 1.3, clear('#ff9f35', a));
    small.fillStyle = g;
    small.fillRect(0, 0, 256, 256);
    if (gone < 1) {
      small.globalCompositeOperation = 'destination-in';
      small.fillStyle = round(small, 128, 128, (at) => clear('#000000', lit(at, gone)));
      small.fillRect(0, 0, 256, 256);
      small.globalCompositeOperation = 'source-over';
    }
    ctx.globalCompositeOperation = 'screen';
    // A thin line until the sun is there: light all round a dark disc is a covered sun too.
    ctx.globalAlpha = unit(mix(0.3, 1, up) + breath) * s.stays;
    ctx.drawImage(small.canvas, s.x - 1.3 * r, s.y - 1.3 * r, 2.6 * r, 2.6 * r);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }
  const fresh = s.past === null ? 1 : 1 - smooth(unit(s.past / 900));
  const g = ctx.createConicGradient(TOP, s.x, s.y);
  const near = Math.max(0, gone - 0.14);
  g.addColorStop(0, '#ffdf9a');
  g.addColorStop(near, '#ffdf9a');
  g.addColorStop(
    gone,
    `rgb(255, ${String(Math.round(mix(223, 250, fresh)))}, ${String(Math.round(mix(154, 232, fresh)))})`,
  );
  for (const [wide, a] of [
    [0.034, 0.3],
    [0.022, 0.55],
    [0.012, 1],
  ] as const) {
    ctx.globalAlpha = a * s.stays;
    ctx.strokeStyle = g;
    ctx.lineWidth = Math.max(1.5, r * wide);
    arc(0, gone);
  }
  ctx.globalAlpha = 1;
}

/** A light at a place on the ring, a sparkle across it, and behind it the tail it draws. */
function runner(
  ctx: CanvasRenderingContext2D,
  s: Scene,
  at: number,
  size: number,
  tail: number,
  a: number,
): void {
  if (a <= 0.01) return;
  const [x, y] = on(s, at);
  ctx.globalCompositeOperation = 'lighter';
  if (tail > 0) {
    const g = ctx.createConicGradient(TOP + TURN * (at - tail), s.x, s.y);
    g.addColorStop(0, 'rgba(255, 214, 140, 0)');
    g.addColorStop(tail, `rgba(255, 246, 220, ${String(0.9 * a)})`);
    g.addColorStop(Math.min(1, tail + 0.001), 'rgba(255, 214, 140, 0)');
    ctx.strokeStyle = g;
    for (const wide of [0.05, 0.02]) {
      ctx.lineWidth = s.r * wide;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r * RING, TOP + TURN * (at - tail), TOP + TURN * at);
      ctx.stroke();
    }
  }
  const far = s.r * size;
  ctx.globalAlpha = a;
  ctx.drawImage(point(), x - far, y - far, 2 * far, 2 * far);
  ctx.drawImage(sparkle(), x - 1.7 * far, y - 1.7 * far, 3.4 * far, 3.4 * far);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}

/** The last ten seconds: with each a point is lit on the ring, and a thread of light goes out from it. */
function points(ctx: CanvasRenderingContext2D, s: Scene): void {
  const { f, r } = s;
  if (f.left === null || f.left > 10_000) return;
  const now = 10_000 - f.left;
  const rest = s.stays * (s.past === null ? 1 : mix(1, 0.72, smooth(unit(s.past / 1200))));
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 10; i++) {
    const since = now - 1000 * i;
    if (since < 0) break;
    const [x, y] = on(s, i / 10);
    const swell = smooth(unit(since / 90)) * (1 + 0.8 * Math.exp(-since / 260));
    const far = r * 0.135 * swell * rest * (1 + 0.05 * Math.sin(f.t / 190 + i * 2.1));
    ctx.drawImage(point(), x - far, y - far, 2 * far, 2 * far);
    if (since >= 850) continue;
    const q = since / 850;
    ctx.globalAlpha = (1 - q) ** 1.8 * smooth(unit(q * 8));
    ctx.setTransform(1, 0, 0, 1, x, y);
    ctx.rotate(TOP + (TURN * i) / 10);
    const long = r * mix(0.3, 1.3, settle(q));
    ctx.drawImage(thread(), r * 0.4 * settle(q) - long * 0.15, -r * 0.03, long, r * 0.06);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
  }
  ctx.globalCompositeOperation = 'source-over';
}

/** The time's metal on the night's glass: in a colour of its own, as much lighter as it takes to be read there. */
export function lightFor(f: Pick<ShowFrame, 'color' | 'warn'>): Metal {
  const c = f.warn ?? f.color;
  if (c === null) return CHAMPAGNE;
  let own = c;
  for (let by = 0.05; contrastRatio(own, NIGHT_GLASS[1][1]) < 8 && by < 1; by += 0.05)
    own = over('#ffedc4', by, c);
  return [tone(own, 0.75), own, tone(own, 0.5), tone(own, -0.12), tone(own, -0.6)];
}
function numerals(
  ctx: CanvasRenderingContext2D,
  s: Scene,
  text: string,
  h: number,
  look: { a: number; size?: number; dark?: boolean; only?: (i: number) => boolean },
): void {
  if (look.a <= 0) return;
  const metal = look.dark ? darkFor(s.f) : lightFor(s.f);
  const size = look.size ?? 1;
  ctx.globalAlpha = unit(look.a);
  cells({ ...s.f, text }, rowOf(s, h)).forEach((cell, i) => {
    if (look.only && !look.only(i)) return;
    const pic = look.dark
      ? satin(ctx, s.f, metal, cell.ch, h, '#ffd58a')
      : satin(ctx, s.f, metal, cell.ch, h);
    const [w, high] = [pic.width * size, pic.height * size];
    const [x, y] = [cell.x + cell.w / 2 - w / 2, cell.y + cell.h / 2 - high / 2];
    // Standing, on whole pixels: laid down as it is.
    if (size === 1) ctx.drawImage(pic, Math.round(x), Math.round(y));
    else ctx.drawImage(pic, x, y, w, high);
  });
  ctx.globalAlpha = 1;
}
/** And on the morning and the sun: its colour is dark brown there, half its own, for a dark amber alone is olive. */
export function darkFor(f: Pick<ShowFrame, 'color' | 'warn'>): Metal {
  const c = f.warn ?? f.color;
  if (c === null) return DARK;
  const dark = (by: number, brown: string): string => over(tone(c, by), 0.5, brown);
  return [
    dark(-0.87, DARK[0]),
    dark(-0.9, DARK[1]),
    dark(-0.88, DARK[2]),
    dark(-0.92, DARK[3]),
    dark(-0.96, DARK[4]),
  ];
}

/** The night's glass, and the dawn over the hills seen in its foot. */
function night(ctx: CanvasRenderingContext2D, s: Scene): void {
  const { r, much } = s;
  const disc = glass(r);
  ctx.drawImage(disc, Math.round(s.x - disc.width / 2), Math.round(s.y - disc.height / 2));
  if (s.day >= 1) return;
  ctx.save();
  ctx.beginPath();
  ctx.arc(s.x, s.y, r * 0.97, 0, TURN);
  ctx.clip();
  glow(ctx, '#ff8a24', s.x, s.y + mix(1.5, 1.2, much) * r, 1.05 * r, 0.95 * much);
  ctx.restore();
}
/** The morning in the glass, and the sun as far as it is up in it. */
function dayIn(ctx: CanvasRenderingContext2D, s: Scene): void {
  const { r, up } = s;
  const lay = (pic: HTMLCanvasElement, y: number): void => {
    ctx.drawImage(pic, Math.round(s.x - pic.width / 2), y - pic.height / 2);
  };
  if (up < 1) lay(morning(r), Math.round(s.y));
  if (up <= 0) return;
  if (up >= 1) {
    const whole = sun(r);
    ctx.drawImage(whole, Math.round(s.x - whole.width / 2), Math.round(s.y - whole.height / 2));
    return;
  }
  const y = s.y + 2 * r * (1 - up);
  ctx.save();
  ctx.beginPath();
  ctx.arc(s.x, s.y, r * 0.982, 0, TURN);
  ctx.clip();
  // The last of the sky pales and turns to gold: a clear rest of it over the sun would be a sickle.
  const turned = smooth(between(up, 0.72, 0.88));
  ctx.globalAlpha = smooth(between(up, 0.62, 0.78));
  ctx.fillStyle = `rgb(255, ${String(Math.round(mix(243, 208, turned)))}, ${String(Math.round(mix(218, 120, turned)))})`;
  ctx.fillRect(s.x - r, s.y - r, 2 * r, 2 * r);
  ctx.globalAlpha = 1 - turned;
  ctx.drawImage(air(), s.x - AIR * r, y - AIR * r, 2 * AIR * r, 2 * AIR * r);
  ctx.globalAlpha = 1;
  lay(sun(r), y);
  ctx.restore();
}
/**
 * What the glass holds, with the time on it: cream in the night, dark in the day. While the day breaks its front goes up
 * through the glass once, and each part of a figure has the metal for its own side of it: it is never under 7 to 1.
 */
function held(ctx: CanvasRenderingContext2D, s: Scene, time: (dark: boolean) => void): void {
  const { day, r } = s;
  night(ctx, s);
  if (day < 1) time(false);
  if (day <= 0) return;
  if (day >= 1) {
    dayIn(ctx, s);
    time(true);
    return;
  }
  const [low, far] = [s.y + FRONT * r, frontOf(day) * r];
  ctx.save();
  ctx.beginPath();
  ctx.arc(s.x, low, far, 0, TURN);
  ctx.clip();
  dayIn(ctx, s);
  // Brightest at its edge, and on the day's side alone: over the night's blue its light would be mauve.
  ctx.beginPath();
  ctx.arc(s.x, s.y, r * 0.982, 0, TURN);
  ctx.clip();
  const g = ctx.createRadialGradient(s.x, low, far - 0.45 * r, s.x, low, far);
  g.addColorStop(0, 'rgba(255, 248, 226, 0)');
  g.addColorStop(1, 'rgba(255, 248, 226, 0.92)');
  ctx.fillStyle = g;
  ctx.fillRect(s.x - r, s.y - r, 2 * r, 2 * r);
  time(true);
  ctx.restore();
}

/** Zero: the whole time comes as the last second goes, for with a moment between them the middle would flash. */
function end(ctx: CanvasRenderingContext2D, s: Scene, past: number): void {
  const { f } = s;
  numerals(ctx, s, '1', tall(s, '1', true), {
    a: 1 - smooth(between(past, 30, 150)),
    size: 1 + past / 5000,
    dark: true,
  });
  if (f.text !== '')
    numerals(ctx, s, f.text, tall(s, f.text, false), { a: smooth(between(past, 0, 120)), dark: true });
}
/** Under a message the sun goes up out of the ring, which opens first; and its light stays, from over the picture. */
const liftAt = (s: Scene, past: number): number =>
  smooth(between(past, 120, 1700)) * (s.y + (AIR + 0.1) * s.r);
function away(ctx: CanvasRenderingContext2D, s: Scene, past: number, foot: number, light: number): void {
  const { r } = s;
  const { w, h } = s.f;
  const y = s.y - liftAt(s, past);
  ctx.globalAlpha = light;
  ctx.drawImage(lightSky(w, h, foot), 0, 0);
  ctx.globalCompositeOperation = 'screen';
  ctx.globalAlpha = smooth(unit(past / 400));
  if (y > -AIR * r) ctx.drawImage(air(), s.x - AIR * r, y - AIR * r, 2 * AIR * r, 2 * AIR * r);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  const disc = sun(r);
  if (y > -r) ctx.drawImage(disc, s.x - disc.width / 2, y - disc.height / 2);
  // Wider than the night was: the day fills the picture.
  softEdges(ctx, w, h, [0.12, 0.05, 1 - foot / h]);
}

function numbers(ctx: CanvasRenderingContext2D, s: Scene, dark: boolean): void {
  const { f } = s;
  const n = lastSecond(f);
  const text = n === null ? f.text : String(n);
  const was = n === null || n === 10 ? f.was : String(n + 1);
  const whole = n !== null || text.length !== was.length;
  const same = (i: number): boolean => !whole && text[i] === was[i];
  // One hands over to the other: no longer than five frames.
  if (f.since < 85)
    numerals(ctx, s, was, tall(s, was, n !== null && n < 10), {
      a: 1 - smooth(between(f.since, 25, 85)),
      only: (i) => !same(i),
      dark,
    });
  const h = tall(s, text, n !== null);
  if (!whole) numerals(ctx, s, text, h, { a: 1, only: same, dark });
  const p = unit(f.since / 320);
  numerals(ctx, s, text, h, {
    a: smooth(between(f.since, 0, 70)),
    size: p < 1 ? mix(n === null ? 1.03 : 1.07, 1, settle(p)) : 1,
    only: (i) => !same(i),
    dark,
  });
}

/** Circle of light: a ring of light that closes as the night ends, and the sun that comes up in it. */
export const circle: DrawShow = (ctx, f) => {
  const s = sceneOf(f);
  const { w, h } = f;
  const { r, past, gone, much, up } = s;
  const last = f.left !== null && f.left <= 10_000 && past === null;
  const breath = last && Number.isFinite(f.since) ? 0.1 * unit(f.since / 70) * Math.exp(-f.since / 380) : 0;
  // How far the day has come outside: half of it with the sun, the rest after zero, where the rays rest a little too.
  const after = f.left === null ? 1 : past === null ? 0 : smooth(between(past, 250, END_MS - 500));
  const dawn = mix(0.55 * smooth(up), 0.8, after);
  const foot = h * 0.945;
  // A light sky for words: no ring, no rays, nothing dark.
  const light = f.message && past !== null ? smooth(unit(past / 1300)) : 0;

  // Under a message they go up with their sun.
  const theirs = light > 0 && past !== null ? { ...s, y: s.y - liftAt(s, past), stays: 1 - light } : s;
  rays(
    ctx,
    theirs,
    1 - 0.3 * after,
    breath + (past === null ? 0 : 0.14 * unit(past / 160) * Math.exp(-past / 700)),
  );
  // The night, the morning and the glow of the dawn, laid over them as light.
  ctx.globalCompositeOperation = 'screen';
  ctx.globalAlpha = 1 - 0.75 * dawn;
  ctx.drawImage(sky(w, h, foot, NIGHT), 0, 0);
  ctx.globalAlpha = Math.max(0.14 * much ** 2, dawn);
  ctx.drawImage(sky(w, h, foot, MORNING), 0, 0);
  const tallest = Math.max(h * 0.4, w * 0.2) * mix(0.75, 1.1, much);
  ctx.globalAlpha = unit(0.3 + 0.7 * much);
  ctx.drawImage(ART.horizon, 0, foot + 0.13 * tallest - tallest, w, tallest);
  ctx.globalAlpha = 1;
  const warm = ctx.createLinearGradient(0, foot - 0.2 * h, 0, foot);
  warm.addColorStop(0, clear('#c46a1a', 0));
  warm.addColorStop(1, clear('#c46a1a', 0.5 * much));
  ctx.fillStyle = warm;
  ctx.fillRect(0, foot - 0.2 * h, w, 0.2 * h + 1);
  // The day comes in the air round the glass too, as long as there are no rays in it.
  if (s.day > 0 && up < 1) glow(ctx, '#2b62b4', s.x, s.y - 0.5 * r, 2.3 * r, 0.62 * s.day * (1 - smooth(up)));
  // Towards its sides the light is of embers: pale gold that fades is khaki.
  const embers = ctx.createLinearGradient(0, 0, w, 0);
  for (const [at, ink] of [
    [0, '#d8691a'],
    [0.26, '#ffffff'],
    [0.74, '#ffffff'],
    [1, '#d8691a'],
  ] as const)
    embers.addColorStop(at, ink);
  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = embers;
  ctx.fillRect(0, 0, w, h);
  // The sky is as wide as its light: it has no edge, and the disc stands free in it.
  softEdges(ctx, w, h, [Math.min(0.26, (0.46 * h) / w), Math.min(0.2, (0.3 * w) / h), 1 - foot / h]);
  if (f.message && past !== null) away(ctx, s, past, foot, light);
  ctx.globalCompositeOperation = 'screen';
  // They go with the night, and the last of them as the sun comes up.
  stars(ctx, s, 1 - (1 - 0.6 * gone) * (1 - unit(3 * up)));
  ctx.globalCompositeOperation = 'source-over';
  for (const [bright, a] of [
    [false, 1],
    [true, 0.85 * Math.max(after, light)],
  ] as const) {
    if (a <= 0) continue;
    ctx.globalAlpha = a;
    ctx.drawImage(hills(w, h, foot, bright), 0, Math.round(foot - 0.03 * h));
  }
  ctx.globalAlpha = 1;
  if (past === null)
    held(ctx, s, (dark) => {
      numbers(ctx, s, dark);
    });
  else {
    if (!f.message) {
      night(ctx, s);
      dayIn(ctx, s);
    }
    end(ctx, s, past);
  }
  if (s.stays <= 0) return;
  const open = { ...s, r: r * mix(1.12, 1, s.stays) };
  ring(ctx, open, breath);
  points(ctx, open);
  if (f.left === null) runner(ctx, s, (f.t / 14_000) % 1, 0.1, 0.16, 0.85);
  else if (past === null) {
    // Its foremost light; and now and then one that runs after it.
    const q = (f.t / 8000) % 1;
    runner(ctx, s, gone * q, 0.055, 0, 0.7 * Math.sin(Math.PI * q) * unit(gone * 6));
    runner(ctx, s, gone, 0.13 * (1 + 0.06 * Math.sin(f.t / 420)), 0, last ? unit(f.left / 10_000) : 1);
  } else if (!f.message) {
    const q = unit(past / 1500);
    runner(
      ctx,
      s,
      mix(q, smooth(q), 0.6),
      0.2,
      0.2 * unit(q * 5) * unit((1 - q) * 5),
      smooth(unit(past / 90)) * (1 - smooth(between(q, 0.86, 1))),
    );
  }
};
