import { art } from './art';
import { type Box, type DrawShow, END_MS, type ShowFrame } from './frame';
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
  metalFor,
  mix,
  picture,
  resting,
  settle,
  smooth,
  sparkle,
  tone,
  unit,
} from './kit';
import { rough, scratch, softEdges, spark } from './matter';
import { satin } from './satin';
import glowFile from './pictures/circle/glow.webp';
import goldFile from './pictures/circle/gold.webp';
import horizonFile from './pictures/circle/horizon.webp';
import silkFile from './pictures/circle/silk.webp';
import silk2File from './pictures/circle/silk2.webp';

/*
 * Circle of light (alpha.31): the last of the night, and a disc of dark polished glass in a fine gold edge that holds the
 * time. A ring of golden light runs round it from the top and closes as the time goes; where it has been, threads of
 * light stand out from it like silk, longer and warmer the further it has come, and with it the dawn grows along the
 * hills and in the glass, and the stars go. The glass is blue: a black round before golden light is a covered sun. In
 * the last ten seconds a point of light is lit on the ring with each second. At zero the ring is whole, a spark runs
 * once round it, and warm gold rises through the glass like the sun: the time stands dark on it.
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
/** The time on the risen gold. */
const DARK: Metal = ['#381c05', '#2a1503', '#331905', '#200f03', '#0d0602'];
/** The risen gold, from its middle to its rim. */
export const GOLD = [
  [0, '#fff4d0'],
  [0.5, '#ffdd90'],
  [0.85, '#fdbc57'],
  [1, '#f3a03a'],
] as const;
const HOT = '#ffb649';

interface Scene {
  f: ShowFrame;
  /** The disc: its middle and its radius. */
  x: number;
  y: number;
  r: number;
  /** How far round the ring has come, 0 to 1. */
  gone: number;
  /** How strong its light is, 0 to 1. */
  much: number;
  /** The end's own time, which comes to rest. */
  past: number | null;
  /** How much there is of the glass, its ring and its threads, 0 to 1: a message has the dawn alone behind it. */
  stays: number;
}

function sceneOf(f: ShowFrame): Scene {
  const under = labelled(f);
  // Whole for a timer with no end, and once it is over.
  const gone = f.left === null || f.past !== null ? 1 : unit(1 - f.share);
  const minute = f.left === null ? 0.6 : 1 - between(f.left, 0, 60_000);
  return {
    f,
    x: f.numbers.x + f.numbers.w / 2,
    // The ring clear of a label's calm too (to 0.23 under one line of it): gold in it is grey. Its foot on the horizon.
    y: f.h * (under ? 0.585 : 0.486),
    r: Math.min(f.w * 0.4, f.h * (under ? 0.344 : 0.403)),
    gone,
    much: unit(0.24 + 0.36 * gone + 0.4 * minute ** 1.5),
    past: f.past === null ? null : resting(f.past),
    stays: f.past !== null && f.message ? 1 - smooth(unit(f.past / 900)) : 1,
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
const sky = (w: number, h: number, foot: number, inks: readonly string[]): HTMLCanvasElement =>
  picture(`circle sky ${[w, h, Math.round(foot)].join()} ${inks[0] ?? ''}`, w, h, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 0, foot);
    inks.forEach((ink, i) => {
      g.addColorStop(i / (inks.length - 1), ink);
    });
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
/** Towards the horizon neither is blue any more: gold laid over blue turns grey. */
const NIGHT = ['#03050e', '#050a1b', '#091229', '#0c1630', '#0f1526', '#141210'];
const MORNING = ['#081638', '#0f2046', '#2a3048', '#7d5f38', '#dc9c46', '#ffc86c'];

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
 * The threads: a soft light, and two silks that flow out through each other without an end, standing where the ring has
 * been. Drawn first, on black, so that what is not lit yet can be covered again; the sky is laid over it as light.
 */
function threads(ctx: CanvasRenderingContext2D, s: Scene, much: number, breath: number): void {
  const { f, r } = s;
  const lay = (pic: CanvasImageSource, size: number, turn: number, a: number): void => {
    if (a * s.stays <= 0.004) return;
    ctx.globalAlpha = unit(a) * s.stays;
    ctx.setTransform(1, 0, 0, 1, s.x, s.y);
    // On a tall picture the long ones go up and down.
    ctx.rotate(turn + (f.h > f.w ? Math.PI / 2 : 0));
    const [w, h] = [REACH.x * r * size, REACH.y * r * size];
    ctx.drawImage(pic, -w, -h, 2 * w, 2 * h);
  };
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, f.w, f.h);
  // Light on light, and gold stays gold: added up it would turn lemon.
  ctx.globalCompositeOperation = 'screen';
  // They grow out of the ring: they begin well inside it.
  const long = mix(0.8, 1.02, much);
  const sway = 0.008 * Math.sin(f.t / 7300);
  lay(ART.glow, long, sway, (0.1 + 0.6 * much) * (1 + 0.05 * Math.sin(f.t / 2900) + breath));
  for (const [i, pic] of [ART.silk, ART.silk2].entries()) {
    const p = (f.t / 18_000 + 0.25 + i / 2) % 1;
    lay(
      pic,
      long * (0.985 + 0.05 * p),
      sway * (i ? -1 : 1),
      (0.25 + 0.75 * much) * (0.9 + breath) * Math.sin(Math.PI * p) ** 2,
    );
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  // Champagne at first, and gold in the end.
  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = `rgb(255, ${String(Math.round(mix(240, 224, much)))}, ${String(Math.round(mix(208, 146, much)))})`;
  ctx.fillRect(0, 0, f.w, f.h);
  ctx.globalCompositeOperation = 'source-over';
  if (s.gone >= 1) return;
  // A breath of them waits all round from the first.
  ctx.fillStyle = round(ctx, s.x, s.y, (at) => clear('#000000', 0.8 * (1 - lit(at, s.gone))));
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

/** The disc: dark polished glass, a sheen across its upper half, in a fine gold edge with ten small seats for the points. */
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
    // The evening's blue above, and none of it in the foot: gold laid over blue turns grey.
    const body = ctx.createLinearGradient(0, m - r, 0, m + r);
    body.addColorStop(0, '#1b3b80');
    body.addColorStop(0.36, '#102857');
    body.addColorStop(0.64, '#0c172b');
    body.addColorStop(1, '#160d07');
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

/** The disc once the gold has risen in it. */
const risen = (r: number): HTMLCanvasElement =>
  picture(`circle risen ${String(Math.round(r))}`, 2.2 * r, 2.2 * r, (ctx, w) => {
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
  const { r, gone, much } = s;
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
    ctx.globalAlpha = unit(0.5 + 0.5 * much + breath) * s.stays;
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

function numerals(
  ctx: CanvasRenderingContext2D,
  s: Scene,
  text: string,
  h: number,
  look: { a: number; size?: number; dark?: boolean; only?: (i: number) => boolean },
): void {
  if (look.a <= 0) return;
  const metal = look.dark ? darkFor(s.f) : metalFor(s.f, CHAMPAGNE);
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
/** The metal of the time on the gold: dark, and in the operator's own colour if there is one. */
export function darkFor(f: Pick<ShowFrame, 'color' | 'warn'>): Metal {
  const c = f.warn ?? f.color;
  return c === null ? DARK : [tone(c, -0.87), tone(c, -0.9), tone(c, -0.88), tone(c, -0.92), tone(c, -0.96)];
}

/** The dawn in the glass: it comes up from its foot as the ring closes, and stays under the foot of the time. */
function dawn(ctx: CanvasRenderingContext2D, s: Scene, much: number): void {
  const { r } = s;
  ctx.save();
  ctx.beginPath();
  ctx.arc(s.x, s.y, r * 0.97, 0, TURN);
  ctx.clip();
  glow(ctx, '#ff8a24', s.x, s.y + mix(1.5, 1.2, much) * r, 1.05 * r, 0.95 * much);
  ctx.restore();
}

/** Zero: the gold rises in the glass, its edge round like the sun's, and the time is dark where it has come. */
function end(ctx: CanvasRenderingContext2D, s: Scene, past: number): void {
  const { f, r } = s;
  // The whole time comes as the last second goes: with a dark moment between them the middle would flash.
  numerals(ctx, s, '1', tall(s, '1', true), { a: 1 - smooth(between(past, 30, 150)), size: 1 + past / 5000 });
  const time = (dark: boolean): void => {
    if (f.text !== '')
      numerals(ctx, s, f.text, tall(s, f.text, false), { a: smooth(between(past, 0, 120)), dark });
  };
  const gold = risen(r);
  const lay = (): void => {
    ctx.drawImage(gold, Math.round(s.x - gold.width / 2), Math.round(s.y - gold.height / 2));
  };
  if (f.message) return;
  const p = smooth(between(past, 180, 900));
  if (p < 1) time(false);
  if (p <= 0) return;
  const [low, far] = [s.y + 1.7 * r, r * mix(0.7, 2.75, p)];
  if (p < 1) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(s.x, low, far, 0, TURN);
    ctx.clip();
  }
  lay();
  time(true);
  if (p >= 1) return;
  ctx.restore();
  // Its edge, inside the glass alone: brightest as it crosses the time, which turns dark there, or the middle would flash.
  ctx.save();
  ctx.beginPath();
  ctx.arc(s.x, s.y, r * 0.98, 0, TURN);
  ctx.clip();
  ctx.globalCompositeOperation = 'screen';
  const wide = 0.3 * r;
  const g = ctx.createRadialGradient(s.x, low, far - wide, s.x, low, far + wide);
  g.addColorStop(0, 'rgba(255, 190, 90, 0)');
  g.addColorStop(0.5, `rgba(255, 240, 204, ${String(smooth(between(p, 0.35, 0.62)) * (1 - p ** 6))})`);
  // Short above it: over the blue its light would be mauve.
  g.addColorStop(0.62, 'rgba(255, 240, 204, 0)');
  g.addColorStop(1, 'rgba(255, 240, 204, 0)');
  ctx.strokeStyle = g;
  ctx.lineWidth = 2 * wide;
  ctx.beginPath();
  ctx.arc(s.x, low, far, 0, TURN);
  ctx.stroke();
  ctx.restore();
}

function numbers(ctx: CanvasRenderingContext2D, s: Scene): void {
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
    });
  const h = tall(s, text, n !== null);
  if (!whole) numerals(ctx, s, text, h, { a: 1, only: same });
  const p = unit(f.since / 320);
  numerals(ctx, s, text, h, {
    a: smooth(between(f.since, 0, 70)),
    size: p < 1 ? mix(n === null ? 1.03 : 1.07, 1, settle(p)) : 1,
    only: (i) => !same(i),
  });
}

/** Circle of light: a ring of light that closes as the night ends, and the gold of the sun in it. */
export const circle: DrawShow = (ctx, f) => {
  const s = sceneOf(f);
  const { w, h } = f;
  const { r, past, gone, much } = s;
  const last = f.left !== null && f.left <= 10_000 && past === null;
  const breath = last && Number.isFinite(f.since) ? 0.1 * unit(f.since / 70) * Math.exp(-f.since / 380) : 0;
  const day = past === null ? 0 : smooth(between(past, 250, END_MS - 500));
  const foot = h * 0.945;
  // Words laid over the middle want a dawn behind them, not a noon.
  const calm = f.message && past !== null ? smooth(unit(past / 450)) : 0;

  threads(ctx, s, much * (1 - 0.3 * day), breath);
  // The night, the morning and the glow of the dawn, laid over them as light.
  ctx.globalCompositeOperation = 'screen';
  ctx.globalAlpha = 1 - 0.6 * day;
  ctx.drawImage(sky(w, h, foot, NIGHT), 0, 0);
  ctx.globalAlpha = mix(0.14 * much ** 2, 0.8 - 0.3 * calm, day);
  ctx.drawImage(sky(w, h, foot, MORNING), 0, 0);
  const high = Math.max(h * 0.4, w * 0.2) * mix(0.75, 1.1, much);
  ctx.globalAlpha = unit(0.3 + 0.7 * much);
  ctx.drawImage(ART.horizon, 0, foot + 0.13 * high - high, w, high);
  ctx.globalAlpha = 1;
  const warm = ctx.createLinearGradient(0, foot - 0.2 * h, 0, foot);
  warm.addColorStop(0, clear('#c46a1a', 0));
  warm.addColorStop(1, clear('#c46a1a', 0.5 * much));
  ctx.fillStyle = warm;
  ctx.fillRect(0, foot - 0.2 * h, w, 0.2 * h + 1);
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
  ctx.globalCompositeOperation = 'screen';
  stars(ctx, s, f.left === null ? 0.35 : mix(0.75 * gone, 1, day));
  ctx.globalCompositeOperation = 'source-over';
  for (const [bright, a] of [
    [false, 1],
    [true, 0.85 * day],
  ] as const) {
    if (a <= 0) continue;
    ctx.globalAlpha = a;
    ctx.drawImage(hills(w, h, foot, bright), 0, Math.round(foot - 0.03 * h));
  }
  ctx.globalAlpha = 1;
  // Words stand where the time was: what held it opens and goes, or it would be a dark round before the light.
  if (s.stays <= 0) return;
  const disc = glass(r);
  ctx.globalAlpha = s.stays;
  ctx.drawImage(disc, Math.round(s.x - disc.width / 2), Math.round(s.y - disc.height / 2));
  ctx.globalAlpha = 1;
  dawn(ctx, s, much * s.stays);
  if (past === null) numbers(ctx, s);
  else end(ctx, s, past);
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
