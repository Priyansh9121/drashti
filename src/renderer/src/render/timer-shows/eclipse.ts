import { art } from './art';
import { type Box, type DrawShow, END_MS, type ShowFrame } from './frame';
import {
  between,
  cells,
  chance,
  clear,
  fontOf,
  glow,
  labelled,
  lastSecond,
  type Metal,
  metalFor,
  mix,
  picture,
  put,
  resting,
  settle,
  smooth,
  sparkle,
  tone,
  unit,
} from './kit';
import { rough, spark } from './matter';
import glowFile from './pictures/eclipse/glow.webp';
import horizonFile from './pictures/eclipse/horizon.webp';
import moonFile from './pictures/eclipse/moon.webp';
import silkFile from './pictures/eclipse/silk.webp';
import silk2File from './pictures/eclipse/silk2.webp';
import sunFile from './pictures/eclipse/sun.webp';

/*
 * Eclipse (alpha.31): a great sun goes behind the moon as the time runs, as a total eclipse of the sun looks. The time
 * stands in the dark disc. The sun is a crescent at its upper left, thinner and thinner; as its light goes the corona
 * comes out of the dark in threads of silk, the stars come out one by one, and a sunset glows all round the horizon. In
 * the last ten seconds only beads of light are left, where the sun still shines through the valleys at the moon's edge,
 * and one goes out with each second. At zero the last of them flares, the diamond ring; the ring holds; then the sun
 * comes out on the other side, and it is day again over the hall.
 */

const ART = art('eclipse', {
  glow: glowFile,
  silk: silkFile,
  silk2: silk2File,
  sun: sunFile,
  moon: moonFile,
  horizon: horizonFile,
});

const TURN = 2 * Math.PI;
/** Half the corona's pictures, across and down, in the moon's radii. */
const REACH = { x: 2.62, y: 1.72 };
/** The sun is seen a little smaller than the moon, or no eclipse were whole. */
const SUN = 0.97;
/** Where on the edge the sun goes in, up and to the left; it comes out on the other side. */
const IN = -2.64;
const OUT = 0.68;
/** Champagne, warm where the horizon lights it from under. */
const CHAMPAGNE: Metal = ['#fffdf4', '#f7e5bd', '#fff5da', '#dcb167', '#8d5f22'];
const HOT = '#ffb649';

interface Scene {
  f: ShowFrame;
  /** The moon: its middle and its radius. */
  x: number;
  y: number;
  r: number;
  /** How far the sun has gone behind it, 0 to 1. */
  gone: number;
  /** How much of the corona is out, 0 to 1. */
  dark: number;
  /** The end's own time, which comes to rest. */
  past: number | null;
}

function sceneOf(f: ShowFrame): Scene {
  const under = labelled(f);
  const { left, share } = f;
  // Down to the last ten seconds, whatever its length; a timer with no end stands in the middle of the eclipse.
  const long = left === null || share <= 0 ? 0 : left / share - 10_000;
  const gone = left === null || long <= 0 ? 1 : unit(1 - (left - 10_000) / long);
  const minute = left === null ? 1 : 1 - between(left, 0, 60_000);
  return {
    f,
    x: f.numbers.x + f.numbers.w / 2,
    // Clear of a label at the top, and its foot on the horizon.
    y: f.h * (under ? 0.565 : 0.478),
    r: Math.min(f.w * 0.4, f.h * (under ? 0.355 : 0.418)),
    gone,
    dark: unit(0.1 + 0.42 * gone ** 1.4 + 0.48 * minute ** 1.5),
    past: f.past === null ? null : resting(f.past),
  };
}

/** The largest a text can stand in the moon: its first and last digits are round, and reach into no corner. */
function tall(s: Scene, text: string, alone: boolean): number {
  const wide = Array.from(text).reduce((sum, ch) => sum + (/\d/u.test(ch) ? 0.62 : 0.3), 0) / 2 - 0.03;
  return Math.min((0.92 * s.r) / Math.hypot(wide, 0.3), alone ? 1.5 * s.r : s.f.numbers.h);
}
const rowOf = (s: Scene, h: number): Box => ({ x: s.x - 5 * h, y: s.y - h / 2, w: 10 * h, h });
/** Where its time stands: in the moon. */
export function eclipseTime(f: ShowFrame): Box {
  const s = sceneOf(f);
  return rowOf(s, tall(s, f.text, false));
}

/** Where a point on the moon's edge is, `far` radii from its middle. */
const edge = (s: Scene, angle: number, far = 1): [number, number] => [
  s.x + Math.cos(angle) * s.r * far,
  s.y + Math.sin(angle) * s.r * far,
];

/** The sky from the top down to the horizon, a picture of the whole screen: the night, or the morning. */
const sky = (w: number, h: number, foot: number, inks: readonly string[]): HTMLCanvasElement =>
  picture(`eclipse sky ${[w, h, Math.round(foot)].join()} ${inks[0] ?? ''}`, w, h, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 0, foot);
    inks.forEach((ink, i) => {
      g.addColorStop(i / (inks.length - 1), ink);
    });
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
/** Towards the horizon neither is blue any more: sunlight laid over blue turns mauve. */
const NIGHT = ['#03050e', '#050a1b', '#091229', '#0c1630', '#0f1526', '#141210'];
const MORNING = ['#0b2050', '#143673', '#2a5596', '#6486ae', '#c9bfa4', '#ffcf86'];

/** Two ridges of hills, black against the glow; and as the morning finds them. */
const hills = (w: number, h: number, foot: number, lit: boolean): HTMLCanvasElement =>
  picture(`eclipse hills ${[w, h, Math.round(foot)].join()} ${String(lit)}`, w, h * 1.03 - foot, (ctx) => {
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
  });

/** A ball cut out of its picture, at the size it is seen. */
const ball = (which: 'sun' | 'moon', r: number): HTMLCanvasElement =>
  picture(`eclipse ${which} ${String(Math.round(r))}`, 2 * r + 2, 2 * r + 2, (ctx, w) => {
    ctx.beginPath();
    ctx.arc(w / 2, w / 2, w / 2 - 1, 0, TURN);
    ctx.clip();
    ctx.drawImage(ART[which], 0, 0, w, w);
  });

/** One star after another as it grows dark, each in its own place; three of them planets, and steady. */
const STARS = 110;
function stars(ctx: CanvasRenderingContext2D, s: Scene, day: number): void {
  const { f } = s;
  const out = (0.06 + 0.94 * mix(s.gone, s.dark, 0.5)) * STARS;
  const white = spark('#dfe8ff');
  const warm = spark('#ffdf9e');
  for (let i = 0; i < STARS; i++) {
    const come = unit((out - i) / 1.6) * (1 - day);
    if (come <= 0) continue;
    const planet = i === 4 || i === 13 || i === 27;
    const twinkle = planet ? 0.95 : 0.72 + 0.28 * Math.sin(f.t / (700 + 900 * chance(i, 4)) + i * 2.4);
    const size = f.h * (planet ? 0.0085 : 0.0024 + 0.0042 * chance(i, 3) ** 3) * (1 + 1.2 * (1 - come));
    const [x, y] = [f.w * (0.03 + 0.94 * chance(i, 1)), f.h * 0.86 * chance(i, 2)];
    ctx.globalAlpha = come * twinkle * (1 - 0.6 * (y / f.h));
    ctx.drawImage(chance(i, 5) > 0.7 ? warm : white, x - size, y - size, 2 * size, 2 * size);
    if (planet) ctx.drawImage(sparkle(), x - 2.6 * size, y - 2.6 * size, 5.2 * size, 5.2 * size);
  }
  ctx.globalAlpha = 1;
}

/** The corona: a soft light, and two silks of threads that flow out through each other without an end. */
function corona(ctx: CanvasRenderingContext2D, s: Scene, much: number, breath: number): void {
  const { f, r } = s;
  const lay = (pic: CanvasImageSource, size: number, turn: number, a: number): void => {
    if (a <= 0.004) return;
    ctx.globalAlpha = unit(a);
    ctx.setTransform(1, 0, 0, 1, s.x, s.y);
    // On a tall picture its long streamers go up and down.
    ctx.rotate(turn + (f.h > f.w ? Math.PI / 2 : 0));
    const [w, h] = [REACH.x * r * size, REACH.y * r * size];
    ctx.drawImage(pic, -w, -h, 2 * w, 2 * h);
  };
  // Out from behind the moon as it grows: its threads begin well inside the edge.
  const out = mix(0.8, 1, much);
  const sway = 0.008 * Math.sin(f.t / 7300);
  lay(ART.glow, out, sway, (0.14 + 0.62 * much) * (1 + 0.05 * Math.sin(f.t / 2900) + breath));
  for (const [i, pic] of [ART.silk, ART.silk2].entries()) {
    const p = (f.t / 18_000 + 0.25 + i / 2) % 1;
    lay(
      pic,
      out * (0.985 + 0.05 * p),
      sway * (i ? -1 : 1),
      much * (0.9 + breath) * Math.sin(Math.PI * p) ** 2,
    );
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
}

/** The sun, `off` radii from the moon's middle towards `angle`; the air round it shines as much as it is seen. */
function sun(ctx: CanvasRenderingContext2D, s: Scene, angle: number, off: number): void {
  const seen = off + SUN - 1;
  if (seen <= 0) return;
  const [x, y] = edge(s, angle, off);
  const strong = unit(seen / 0.4) ** 0.45;
  // Laid over the blue, not added to it.
  glow(ctx, '#e8963a', x, y, s.r * mix(1.5, 2.8, strong), 0.42 * strong);
  ctx.globalCompositeOperation = 'screen';
  glow(ctx, '#ffd9a0', x, y, s.r * mix(1.15, 1.75, strong), 0.7 * strong);
  ctx.globalCompositeOperation = 'source-over';
  const pic = ball('sun', s.r * SUN);
  ctx.drawImage(pic, x - pic.width / 2, y - pic.height / 2);
  // It dazzles where it is seen widest.
  ctx.globalCompositeOperation = 'screen';
  const [a, b] = edge(s, angle, 1 + seen * 0.5);
  glow(ctx, '#ffe9cc', a, b, s.r * mix(0.5, 1.25, strong), 0.5);
  ctx.globalCompositeOperation = 'source-over';
}

/** A bead of sunlight at the moon's edge: a white heart in gold. */
const bead = (): HTMLCanvasElement =>
  picture('eclipse bead', 128, 128, (ctx) => {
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
  picture('eclipse thread', 256, 16, (ctx) => {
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

/** Where the beads are, from the one that goes last: radians along the edge from where the sun goes in, and their size. */
const BEADS = [
  [0, 1.25],
  [0.16, 0.8],
  [-0.13, 0.95],
  [0.3, 1],
  [-0.29, 0.7],
  [0.47, 0.75],
  [-0.44, 0.9],
  [0.62, 0.85],
  [-0.63, 0.65],
  [0.8, 0.6],
] as const;

/** The last ten seconds: as many beads as there are seconds, and the one whose second is over goes out along a thread. */
function beads(ctx: CanvasRenderingContext2D, s: Scene): void {
  const { f, r } = s;
  if (f.left === null || f.left > 10_600 || (s.past ?? 0) > 400) return;
  // The last of them stays until the diamond has taken its place.
  const n = Math.max(1, Math.ceil(f.left / 1000));
  const ends = 1 - smooth(between(s.past ?? 0, 150, 400));
  const since = n * 1000 - f.left;
  ctx.globalCompositeOperation = 'lighter';
  BEADS.forEach(([along, size], i) => {
    const goes = i === n && s.past === null;
    if (i >= n && !goes) return;
    const come = smooth(between(10_500 - f.left - 25 * i, 0, 420));
    // It swells for a moment, and is gone.
    const p = goes ? unit(since / 520) : 0;
    const swell = goes ? (1 + 0.7 * Math.sin(Math.PI * unit(p * 1.8))) * (1 - smooth(p)) : 1;
    // The last of all grows towards its great moment.
    const last = i === 0 ? 1 + 0.9 * (1 - between(f.left ?? 0, 0, 3000)) ** 2 : 1;
    const shimmer = 1 + 0.07 * Math.sin(f.t / 170 + i * 2.1);
    const [x, y] = edge(s, IN + along, 1.004);
    const far = r * 0.17 * size * swell * last * shimmer;
    ctx.globalAlpha = come * ends;
    ctx.drawImage(bead(), x - far, y - far, 2 * far, 2 * far);
    if (goes) {
      const q = unit(since / 850);
      ctx.globalAlpha = 0.9 * (1 - q) ** 1.5 * smooth(unit(q * 8));
      ctx.setTransform(1, 0, 0, 1, x, y);
      ctx.rotate(IN + along);
      const long = r * mix(0.35, 1.5, settle(q));
      ctx.drawImage(thread(), r * 0.5 * settle(q) - long * 0.15, -r * 0.022, long, r * 0.044);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    }
  });
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}

/** The moon's edge in its thin line of light, brightest about `angle`, and the soft light just outside it. */
function rim(ctx: CanvasRenderingContext2D, s: Scene, angle: number, a: number, all: number): void {
  if (a <= 0.01) return;
  ctx.globalCompositeOperation = 'screen';
  const soft = ctx.createRadialGradient(s.x, s.y, s.r * 0.996, s.x, s.y, s.r * 1.075);
  for (const [at, strong] of [
    [0, 0],
    [0.06, 0.5],
    [0.3, 0.19],
    [0.6, 0.05],
    [1, 0],
  ] as const)
    soft.addColorStop(at, clear('#ffd491', strong * a * all));
  ctx.fillStyle = soft;
  ctx.fillRect(s.x - s.r * 1.08, s.y - s.r * 1.08, s.r * 2.16, s.r * 2.16);
  const g = ctx.createConicGradient(angle, s.x, s.y);
  for (const [at, strong] of [
    [0, 1],
    [0.12, 0.8],
    [0.3, all],
    [0.7, all],
    [0.88, 0.8],
    [1, 1],
  ] as const)
    g.addColorStop(at, clear(at > 0.2 && at < 0.8 ? '#ffd08a' : '#fff0c8', strong * a));
  ctx.strokeStyle = g;
  ctx.lineWidth = Math.max(1, s.r * 0.007);
  ctx.beginPath();
  ctx.arc(s.x, s.y, s.r * 1.002, 0, TURN);
  ctx.stroke();
  ctx.globalCompositeOperation = 'source-over';
}

/** The diamond: a star of sunlight on the ring, its long thin rays and a bar of light across, as a lens shows it. */
const diamond = (): HTMLCanvasElement =>
  picture('eclipse diamond', 768, 768, (ctx) => {
    ctx.translate(384, 384);
    ctx.globalCompositeOperation = 'lighter';
    glow(ctx, '#ff9f33', 0, 0, 384, 0.55);
    glow(ctx, '#ffd98c', 0, 0, 190, 0.9);
    for (let i = 0; i < 26; i++) {
      const long = mix(120, 372, chance(i, 71) ** 1.6);
      const thin = mix(1.2, 3.4, chance(i, 72));
      ctx.save();
      ctx.rotate((i / 26) * TURN + 0.16 * chance(i, 73));
      const g = ctx.createLinearGradient(0, 0, long, 0);
      g.addColorStop(0, 'rgba(255, 250, 236, 0.9)');
      g.addColorStop(0.35, 'rgba(255, 226, 166, 0.3)');
      g.addColorStop(1, 'rgba(255, 190, 90, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(0, -thin * 2);
      ctx.lineTo(long, 0);
      ctx.lineTo(0, thin * 2);
      ctx.fill();
      ctx.restore();
    }
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 84);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.4, 'rgba(255, 252, 242, 0.96)');
    g.addColorStop(1, 'rgba(255, 226, 160, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(-90, -90, 180, 180);
  });
function flare(ctx: CanvasRenderingContext2D, s: Scene, angle: number, size: number, a: number): void {
  if (a <= 0.01) return;
  const [x, y] = edge(s, angle, 1.01);
  const far = s.r * size;
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = unit(a);
  ctx.drawImage(diamond(), x - far, y - far, 2 * far, 2 * far);
  ctx.drawImage(bead(), x - far * 2.2, y - far * 0.035, far * 4.4, far * 0.07);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}

/** A character in satin metal: lit from the upper left, where the sun goes in, and warm at its foot from the horizon. */
const numeral = (f: ShowFrame, metal: Metal, ch: string, h: number): HTMLCanvasElement => {
  const size = Math.round(h);
  const name = `eclipse ${ch} ${String(size)} ${metal.join()} ${f.font}`;
  return picture(name, size * 0.96, size * 1.3, (ctx, w, high) => {
    const at = { x: 0, y: (high - size) / 2, w, h: size };
    const line = at.y + size / 2 + size * 1.12 * 0.357;
    const write = (by: number): void => {
      put(ctx, ch, { ...at, x: by, y: at.y + by });
    };
    ctx.font = fontOf(f, size);
    ctx.lineJoin = 'round';
    const deep = Math.max(1, Math.round(size * 0.014));
    for (let i = deep; i > 0; i--) {
      ctx.fillStyle = tone(metal[4], -0.78 + 0.25 * (1 - i / deep));
      write(i);
    }
    const body = ctx.createLinearGradient(w * 0.2, at.y + size * 0.08, w * 0.62, at.y + size * 0.95);
    [metal[0], metal[2], metal[1], metal[3]].forEach((ink, i) => {
      body.addColorStop([0, 0.34, 0.7, 1][i] ?? 1, ink);
    });
    ctx.fillStyle = body;
    write(0);
    // Its edges, inside the character alone: round towards the light, and turned away from it on the other side.
    const top = document.createElement('canvas');
    top.width = w;
    top.height = high;
    const on = top.getContext('2d');
    if (!on) return;
    on.font = ctx.font;
    on.lineJoin = 'round';
    on.fillStyle = '#000000';
    put(on, ch, at);
    on.globalCompositeOperation = 'source-in';
    on.fillStyle = body;
    on.fillRect(0, 0, w, high);
    on.globalCompositeOperation = 'source-atop';
    const steps = Math.min(6, Math.max(1, Math.round(size * 0.012)));
    for (const [ink, side] of [
      [clear(metal[4], 0.72 / steps), -1],
      [clear(tone(metal[0], 0.7), 1.2 / steps), 1],
    ] as const)
      for (let k = 1; k <= steps; k++) {
        const e = (size * 0.0125 * k) / steps;
        on.strokeStyle = ink;
        on.lineWidth = e * 2;
        on.strokeText(ch, w / 2 + side * e, line + side * e);
      }
    ctx.drawImage(top, 0, 0);
  });
};
function numerals(
  ctx: CanvasRenderingContext2D,
  s: Scene,
  text: string,
  h: number,
  look: { a: number; size?: number; only?: (i: number) => boolean },
): void {
  if (look.a <= 0) return;
  const metal = metalFor(s.f, CHAMPAGNE);
  const size = look.size ?? 1;
  ctx.globalAlpha = unit(look.a);
  cells({ ...s.f, text }, rowOf(s, h)).forEach((cell, i) => {
    if (look.only && !look.only(i)) return;
    const pic = numeral(s.f, metal, cell.ch, h);
    const [w, high] = [pic.width * size, pic.height * size];
    const [x, y] = [cell.x + cell.w / 2 - w / 2, cell.y + cell.h / 2 - high / 2];
    // Standing, on whole pixels: laid down as it is.
    if (size === 1) ctx.drawImage(pic, Math.round(x), Math.round(y));
    else ctx.drawImage(pic, x, y, w, high);
  });
  ctx.globalAlpha = 1;
}
function numbers(ctx: CanvasRenderingContext2D, s: Scene): void {
  const { f } = s;
  if (f.past !== null) {
    // The last second goes first, then the time comes back, calm in the ring.
    const goes = f.message ? 160 : 220;
    numerals(ctx, s, '1', tall(s, '1', true), {
      a: 1 - smooth(unit(f.past / goes)),
      size: 1 + f.past / 5000,
    });
    if (f.text === '') return;
    numerals(ctx, s, f.text, tall(s, f.text, false), { a: smooth(between(f.past, 180, 520)) });
    return;
  }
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

/** Eclipse: the sun behind the moon, the diamond ring, and the day again. */
export const eclipse: DrawShow = (ctx, f) => {
  const s = sceneOf(f);
  const { w, h } = f;
  const { r, past, gone } = s;
  const last = f.left !== null && f.left <= 10_000 && past === null;
  const breath = last && Number.isFinite(f.since) ? 0.1 * unit(f.since / 70) * Math.exp(-f.since / 380) : 0;
  // Zero: the diamond flares and sinks; then the sun is back on the other side, and it is morning.
  const flash = past === null ? 0 : smooth(unit(past / 260)) * (1 - smooth(between(past, 420, 1700)));
  const day = past === null ? 0 : smooth(between(past, 1200, END_MS - 400));
  const foot = h * 0.945;
  // Words laid over the middle want an evening behind them, not a noon.
  const calm = f.message && past !== null ? smooth(unit(past / 450)) : 0;

  ctx.drawImage(sky(w, h, foot, NIGHT), 0, 0);
  const light = Math.max(0.34 * (1 - s.dark) ** 1.5, 0.92 * day * (1 - 0.55 * calm));
  if (light > 0.004) {
    ctx.globalAlpha = light;
    ctx.drawImage(sky(w, h, foot, MORNING), 0, 0);
  }
  // Light on light, and gold stays gold: added up it would turn lemon.
  ctx.globalCompositeOperation = 'screen';
  const high = Math.max(h * 0.4, w * 0.2);
  ctx.globalAlpha = unit(0.3 + 0.7 * s.dark - 0.45 * day);
  ctx.drawImage(ART.horizon, 0, foot + 0.13 * high - high, w, high);
  ctx.globalAlpha = 1;
  stars(ctx, s, day);
  // Held back while the beads are there; whole as the ring is.
  const held =
    f.left === null
      ? 1
      : mix(0.84, 1, past === null ? smooth(between(f.left, 9800, 10_600)) : smooth(unit(past / 500)));
  corona(ctx, s, s.dark * held * (1 - 0.55 * day) * (1 - 0.45 * calm), breath + 0.35 * flash);
  ctx.globalCompositeOperation = 'source-over';

  // A crescent, to a thread at the last ten seconds; the thread breaks into beads.
  const left = past === null && f.left !== null ? f.left : 0;
  if (left > 0)
    sun(ctx, s, IN - 0.31 * (1 - gone), mix(0.5, 0.05, gone) * smooth(between(left, 9_850, 10_350)));
  if (day > 0) sun(ctx, s, OUT, 0.24 * day);
  const moon = ball('moon', r);
  ctx.drawImage(moon, Math.round(s.x - moon.width / 2), Math.round(s.y - moon.height / 2));
  rim(
    ctx,
    s,
    day > 0.02 ? OUT : IN,
    0.12 + 0.88 * s.dark,
    f.left === null || past !== null ? 0.75 : 0.5 * s.dark ** 3,
  );
  beads(ctx, s);
  for (const [lit, a] of [
    [false, 1],
    [true, 0.85 * day],
  ] as const) {
    if (a <= 0.004) continue;
    ctx.globalAlpha = a;
    ctx.drawImage(hills(w, h, foot, lit), 0, Math.round(foot - 0.03 * h));
  }
  ctx.globalAlpha = 1;
  if (past !== null) {
    flare(ctx, s, IN, 1.6 * flash ** 0.7, 12 * flash);
    const out = smooth(between(past, 1050, 1500)) * mix(1, 0.62, smooth(between(past, 1500, END_MS - 400)));
    flare(ctx, s, OUT, 1.15 * out, 2 * out);
  }
  numbers(ctx, s);
};
