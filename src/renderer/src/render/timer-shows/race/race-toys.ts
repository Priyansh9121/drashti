import { art } from '../art';
import type { Box, ShowFrame } from '../frame';
import {
  between,
  type Cell,
  cells,
  chance,
  clear,
  fontOf,
  lastSecond,
  type Metal,
  METALS,
  metalFor,
  mix,
  numberAlone,
  picture,
  put,
  tone,
  unit,
} from '../kit';
import hareSheet from '../rendered-pictures/race/hare.webp';
import hill from '../rendered-pictures/race/hill.webp';
import things from '../rendered-pictures/race/things.webp';
import tortoiseSheet from '../rendered-pictures/race/tortoise.webp';
import { HARE, type Place, THINGS, TORTOISE } from './race-places';

/*
 * The toys of “Tortoise and hare” (alpha.31), rendered from our own models: the hare as one sheet of poses, snapped from
 * one to the next as a cartoon does; the tortoise in parts, moved here, so that he walks smoothly at any pace; the hill
 * they race on, and the numbers that stand on it.
 */

const ART = art('race', { hareSheet, tortoiseSheet, things, hill });

export type Pose = keyof typeof HARE;
/** The sheets' pixels for one unit of the models: the hare is about 1.7 tall, his ears not counted. */
const HARE_UNIT = 185;
const TORTOISE_UNIT = 170;

/** How a toy stands: where its foot is, how large one unit is, and what a cartoon does to it. */
export interface Stand {
  x: number;
  y: number;
  k: number;
  turn?: number;
  wide?: number;
  tall?: number;
}
function stamp(
  ctx: CanvasRenderingContext2D,
  sheet: ImageBitmap,
  [x, y, w, h, footX, footY]: Place,
  one: number,
  s: Stand,
): void {
  const k = s.k / one;
  ctx.save();
  ctx.translate(s.x, s.y);
  if (s.turn) ctx.rotate(s.turn);
  ctx.scale(k * (s.wide ?? 1), k * (s.tall ?? 1));
  ctx.drawImage(sheet, x, y, w, h, -footX, -footY, w, h);
  ctx.restore();
}
/** The hare; `wide` below zero turns him to the left. */
export const hare = (ctx: CanvasRenderingContext2D, pose: Pose, s: Stand): void => {
  stamp(ctx, ART.hareSheet, HARE[pose], HARE_UNIT, s);
};
/** How many of their sheet's pixels one unit of the course's things has. */
const THING_UNIT = { gate: 178, cup: 165, hay: 116, bush: 121, cloud: 111 };
export const thing = (ctx: CanvasRenderingContext2D, name: keyof typeof THINGS, s: Stand): void => {
  stamp(ctx, ART.things, THINGS[name], THING_UNIT[name], s);
};

/** The soft dark where something stands; fainter and wider the higher it is. */
export function shade(ctx: CanvasRenderingContext2D, x: number, y: number, wide: number, high = 0): void {
  ctx.fillStyle = `rgba(74, 38, 8, ${String(0.34 / (1 + high * 2))})`;
  ctx.beginPath();
  ctx.ellipse(x, y, wide * (1 + high * 0.2), wide * 0.2, 0, 0, 2 * Math.PI);
  ctx.fill();
}

export type Face = 'head0' | 'head1' | 'head2' | 'head3' | 'head4' | 'head5';
export interface Walk {
  /** How far he is in a pair of steps, 0 to 1. */
  step: number;
  face: Face;
  /** How much longer his neck is than it was made, in units. */
  neck?: number;
  /** On the tips of his toes, 0 to 1. */
  tip?: number;
  /** His head turned up (below 0) or down, in radians. */
  nod?: number;
}
/** Where his legs stand under him and which of a pair of steps they take: the far ones, then the near ones. */
const LEGS = [
  [0.52, -0.01, 0],
  [-0.24, -0.085, 0.5],
  [0.27, 0.085, 0.5],
  [-0.56, 0.01, 0],
] as const;
const NECK = { x: 0.66, y: -0.5 };
/** From the middle of his shell to the tip of his nose, in units, his neck as it was made. */
export const NOSE = 1.41;
/** The tortoise. His shell never bends: his legs, neck and head do it all. */
export function tortoise(ctx: CanvasRenderingContext2D, s: Stand, walk: Walk): void {
  const one = TORTOISE_UNIT;
  const { step, face, neck = 0, tip = 0, nod = 0 } = walk;
  const part = (name: keyof typeof TORTOISE, x: number, y: number, turn = 0, wide = 1, tall = 1) => {
    stamp(ctx, ART.tortoiseSheet, TORTOISE[name], 1, { x: x * one, y: y * one, k: 1, turn, wide, tall });
  };
  ctx.save();
  ctx.translate(s.x, s.y);
  if (s.turn) ctx.rotate(s.turn);
  ctx.scale((s.k / one) * (s.wide ?? 1), (s.k / one) * (s.tall ?? 1));
  const up = -0.03 - 0.03 * Math.abs(Math.sin(2 * Math.PI * step)) - 0.1 * tip;
  const leg = ([x, y, half]: readonly [number, number, number]) => {
    const a = 2 * Math.PI * (step + half);
    const lift = Math.max(0, Math.sin(a)) * (0.09 + 0.06 * tip);
    part('leg', x - 0.07 * Math.cos(a), y - lift, -1.5 * lift * Math.cos(a), 1 - 0.14 * tip, 1 + 0.2 * tip);
  };
  leg(LEGS[0]);
  leg(LEGS[1]);
  const sway = 0.02 * Math.sin(2 * Math.PI * (step * 2 - 0.15));
  if (neck > 0.02) {
    // Longer than any neck: one piece drawn out, thinner the longer it is.
    const [x, y, w, h] = TORTOISE.neck;
    const thin = 0.34 / (1 + neck * 0.28);
    const top = (NECK.y + up - 0.02 - thin / 2) * one;
    ctx.drawImage(ART.tortoiseSheet, x, y, w, h, (NECK.x - 0.1) * one, top, (neck + 0.3) * one, thin * one);
  }
  part('shell', 0, up);
  leg(LEGS[2]);
  leg(LEGS[3]);
  part('scarf', NECK.x + 0.04, NECK.y + up + 0.02, sway * 2);
  part(face, 0.97 + neck, -0.73 + up * 1.2 + sway + 0.06 * unit(neck), nod + sway);
  ctx.restore();
}

/** How the ground lies in this frame. */
export interface Ground {
  /** One unit of the hill's picture, and of the animals'. */
  hill: number;
  toy: number;
  /** Where the numbers stand. */
  crest: number;
  /** The ground's height at `x`, on a lane from the crest (0) over the far (1) to the near one (2). */
  at: (x: number, lane: number) => number;
}
/** Where the hill's silhouette is in its picture, from the top, and how far below it its lanes are, in its units. */
const HILL = { unit: 100, wide: 18, top: 0.35, far: 1.6, near: 2.35, bend: 0.0049 };
export function groundOf(f: ShowFrame): Ground {
  const crest = f.numbers.y + f.numbers.h * 0.9;
  const own = Math.max(f.w / HILL.wide, (f.h - crest) / 3.6);
  return {
    hill: own,
    // As large as the height lets them be; before a low wide hill, or in a narrow frame, no wider than there is room.
    toy: 178 * Math.min(f.h / 1080, Math.max(f.w / 1700, Math.min(f.w / 1200, (f.h - crest) / 534))),
    crest,
    at: (x, lane) => {
      const down = lane <= 1 ? HILL.far * lane : mix(HILL.far, HILL.near, lane - 1);
      return crest + (HILL.bend * (x - f.w / 2) ** 2) / own + down * own;
    },
  };
}
/** Takes a picture to nothing at its sides, never a hard box in a corner or over a slide. */
function openSides(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  ctx.globalCompositeOperation = 'destination-in';
  const sides = ctx.createLinearGradient(0, 0, w, 0);
  for (const [at, a] of [
    [0, 0],
    [0.025, 0.2],
    [0.06, 0.72],
    [0.1, 1],
  ] as const) {
    sides.addColorStop(at, `rgba(0, 0, 0, ${String(a)})`);
    sides.addColorStop(1 - at, `rgba(0, 0, 0, ${String(a)})`);
  }
  ctx.fillStyle = sides;
  ctx.fillRect(0, 0, w, h);
}
/** The same at its foot. */
function openFoot(ctx: CanvasRenderingContext2D, w: number, h: number, f: ShowFrame): void {
  const foot = ctx.createLinearGradient(0, h - 0.05 * f.h, 0, h);
  foot.addColorStop(0, '#000');
  foot.addColorStop(1, 'rgba(0, 0, 0, 0.2)');
  ctx.fillStyle = foot;
  ctx.fillRect(0, 0, w, h);
}
/** The hill with what grows on it, as large as the frame, made once: it never moves. */
export function meadow(ctx: CanvasRenderingContext2D, f: ShowFrame, g: Ground): void {
  const top = Math.floor(g.crest - 1.6 * g.hill);
  const name = `race ${String(f.w)} ${String(f.h)} ${String(Math.round(g.crest))}`;
  const made = picture(name, f.w, f.h - top, (c, w, h) => {
    c.imageSmoothingQuality = 'high';
    const k = g.hill / HILL.unit;
    const wide = ART.hill.width * k;
    const [left, right] = [f.w * 0.055, f.w * 0.965];
    thing(c, 'hay', { x: left, y: g.at(left, 0) - top + 0.1 * g.hill, k: g.toy * 0.55 });
    c.drawImage(ART.hill, (w - wide) / 2, g.crest - top - HILL.top * g.hill, wide, ART.hill.height * k);
    thing(c, 'bush', { x: right, y: g.at(right, 0) - top + 0.32 * g.hill, k: g.toy * 0.6 });
    openSides(c, w, h);
    openFoot(c, w, h, f);
  });
  ctx.drawImage(made, 0, top);
}

/** The sky from the top down to the hill: dark behind the numbers, warm only where the grass begins. */
const EVENING = [
  [0, '#0b1a40'],
  [0.35, '#13295a'],
  [0.62, '#213668'],
  [0.84, '#29345c'],
  [0.93, '#493f58'],
  [1, '#a46c54'],
] as const;
/** Early evening: a low sun behind the finish at `sun`, the first stars, all open towards the corners. */
export function evening(ctx: CanvasRenderingContext2D, f: ShowFrame, g: Ground, sun: number): void {
  const name = `race sky ${[f.w, f.h, g.crest, sun].map(Math.round).join(' ')}`;
  const made = picture(name, f.w, f.h, (c, w, h) => {
    const air = c.createLinearGradient(0, 0, 0, g.crest);
    for (const [at, ink] of EVENING) air.addColorStop(at, ink);
    c.fillStyle = air;
    c.fillRect(0, 0, w, h);
    const y = g.at(sun, 0) - 0.12 * g.toy;
    const r = 0.46 * g.toy;
    // Its light lies along the horizon, and is strong only round it.
    for (const [far, flat, strong] of [
      [0.4 * w, 0.17, 0.55],
      [3.4 * r, 1, 0.5],
    ] as const) {
      c.save();
      c.translate(sun, y);
      c.scale(far, far * flat);
      const warm = c.createRadialGradient(0, 0, 0.05, 0, 0, 1);
      for (const [at, a] of [
        [0, 1],
        [0.25, 0.5],
        [0.55, 0.15],
        [1, 0],
      ] as const)
        warm.addColorStop(at, clear('#ff9d4d', a * strong));
      c.fillStyle = warm;
      c.fillRect(-1, -1, 2, 2);
      c.restore();
    }
    const disc = c.createLinearGradient(0, y - r, 0, y + r);
    disc.addColorStop(0, '#ffdc92');
    disc.addColorStop(1, '#ff9a4a');
    c.fillStyle = disc;
    c.beginPath();
    c.arc(sun, y, r, 0, 2 * Math.PI);
    c.fill();
    for (let i = 0; i < 34; i++) {
      const size = f.h * mix(0.0009, 0.0021, chance(i, 41));
      c.fillStyle = `rgba(255, 244, 222, ${String(mix(0.25, 0.85, chance(i, 42)))})`;
      c.beginPath();
      c.arc(w * mix(0.05, 0.95, chance(i, 43)), g.crest * 0.62 * chance(i, 44) ** 1.3, size, 0, 2 * Math.PI);
      c.fill();
    }
    openSides(c, w, h);
    openFoot(c, w, h, f);
    const above = c.createLinearGradient(0, 0, 0, h * 0.26);
    above.addColorStop(0, 'rgba(0, 0, 0, 0.15)');
    above.addColorStop(1, '#000');
    c.fillStyle = above;
    c.fillRect(0, 0, w, h);
  });
  ctx.drawImage(made, 0, 0);
  // Two clouds with the evening on them, hardly moving, clear of a label.
  const cloud = picture('race cloud', 420, 180, (c, w, h) => {
    thing(c, 'cloud', { x: w / 2, y: h * 0.86, k: 148 });
    c.globalCompositeOperation = 'source-atop';
    const late = c.createLinearGradient(0, 0, 0, h);
    late.addColorStop(0, 'rgba(52, 72, 126, 0.72)');
    late.addColorStop(0.55, 'rgba(86, 84, 122, 0.55)');
    late.addColorStop(1, 'rgba(240, 150, 92, 0.6)');
    c.fillStyle = late;
    c.fillRect(0, 0, w, h);
  });
  const drift = Math.sin(f.t / 9000) * 0.008 * f.w;
  for (const [x, y, size] of [
    [0.125, 0.47, 1],
    [0.865, 0.56, 0.74],
  ] as const) {
    const wide = Math.min(f.w * 0.17, f.h * 0.3) * size;
    ctx.drawImage(
      cloud,
      f.w * x - wide / 2 + drift * (x < 0.5 ? 1 : -1),
      g.crest - f.h * y,
      wide,
      wide * 0.43,
    );
  }
}

/** Dust as the toys' world has it: soft balls of cotton, light above and sand below. */
const puff = (): HTMLCanvasElement =>
  picture('race puff', 96, 96, (c) => {
    const g = c.createRadialGradient(38, 32, 4, 48, 48, 47);
    g.addColorStop(0, clear('#fff8e8', 0.96));
    g.addColorStop(0.35, clear('#fbe6bf', 0.96));
    g.addColorStop(0.7, clear('#e6bf83', 0.9));
    g.addColorStop(1, clear('#d9ac6a', 0));
    c.fillStyle = g;
    c.fillRect(0, 0, 96, 96);
  });
/** One ball of dust, `age` 0 to 1: it swells, rises and thins away. */
export function dust(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, age: number): void {
  if (age <= 0 || age >= 1) return;
  const size = r * (0.45 + 0.75 * Math.sqrt(age));
  ctx.globalAlpha = age < 0.4 ? 0.95 : 0.95 * (1 - (age - 0.4) / 0.6);
  ctx.drawImage(puff(), x - size, y - size - r * 0.7 * age, 2 * size, 2 * size);
  ctx.globalAlpha = 1;
}

/** A letter of his snoring, `size` high, readable before the dark and the numbers alike. */
export function snore(
  ctx: CanvasRenderingContext2D,
  f: ShowFrame,
  x: number,
  y: number,
  size: number,
  a: number,
): void {
  const made = picture(`race z ${f.font}`, 128, 128, (c) => {
    c.font = `800 150px ${f.font}`;
    c.textAlign = 'center';
    c.lineJoin = 'round';
    c.lineWidth = 26;
    c.strokeStyle = '#5b2c14';
    c.strokeText('z', 64, 104);
    c.fillStyle = '#fff1d0';
    c.fillText('z', 64, 104);
  });
  ctx.globalAlpha = unit(a);
  ctx.drawImage(made, x - size / 2, y - size / 2, size, size);
  ctx.globalAlpha = 1;
}
/** What the eye keeps of legs that go too fast for it: strokes in the colours of his shoes, all round. */
export function whirl(ctx: CanvasRenderingContext2D, x: number, y: number, k: number, ms: number): void {
  ctx.lineCap = 'round';
  for (let i = 0; i < 5; i++) {
    const a = ms / 38 + i * 1.257;
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(43, 98, 230, 0.5)' : 'rgba(255, 246, 228, 0.6)';
    ctx.lineWidth = k * 0.05;
    ctx.beginPath();
    ctx.ellipse(x, y, k * (0.5 + 0.05 * (i % 3)), k * (0.42 + 0.04 * (i % 3)), 0, a, a + 0.8);
    ctx.stroke();
  }
}
/** The bubble at a sleeper's nose. */
export function bubble(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  if (r <= 1) return;
  const made = picture('race bubble', 128, 128, (c) => {
    const g = c.createRadialGradient(56, 52, 8, 64, 64, 62);
    g.addColorStop(0, 'rgba(255, 250, 235, 0.12)');
    g.addColorStop(0.72, 'rgba(255, 240, 210, 0.3)');
    g.addColorStop(0.94, 'rgba(255, 252, 240, 0.85)');
    g.addColorStop(1, 'rgba(255, 252, 240, 0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 128);
    c.fillStyle = 'rgba(255, 255, 255, 0.95)';
    c.beginPath();
    c.ellipse(42, 36, 13, 8, -0.7, 0, 2 * Math.PI);
    c.fill();
  });
  ctx.drawImage(made, x - r, y - r, 2 * r, 2 * r);
}

/** What the numbers are cast of: warm cream and gold, or the operator's own colour. */
const CREAM: Metal = ['#fffdf2', '#ffd766', '#fff0b8', '#ffb52e', '#a4500c'];
/** The room round a number in its picture, as a share of its height. */
const ROOM = 0.1;
/** A fat toy number, made once: a thick edge, a round face, a gloss on its shoulder. */
function toy(f: ShowFrame, ch: string, h: number, metal: Metal): HTMLCanvasElement {
  const high = Math.round(h);
  const w = Math.round((ch === ':' ? 0.3 : 0.62) * high);
  const room = ROOM * high;
  const at: Box = { x: room, y: room, w, h: high };
  const name = `race ${f.font} ${ch} ${String(high)} ${metal.join()}`;
  return picture(name, w + 2 * room, high + 2 * room, (ctx, all, tall) => {
    ctx.font = fontOf(f, high);
    ctx.textAlign = 'center';
    ctx.lineJoin = 'round';
    const line = at.y + high / 2 + high * 1.12 * 0.357;
    const edge = (wide: number, ink: string | CanvasGradient, by = 0) => {
      ctx.lineWidth = wide * high;
      ctx.strokeStyle = ink;
      ctx.strokeText(ch, at.x + w / 2 + by * high, line + by * high);
    };
    // Its depth, down and to the right, darker the farther back: the light is at the upper left.
    const deep = Math.max(2, Math.round(high * 0.045));
    for (let i = deep; i >= 0; i--)
      edge(0.062, tone(metal[4], -0.55 + 0.45 * (1 - i / deep)), (i / high) * 0.9);
    const rim = ctx.createLinearGradient(0, at.y, all * 0.5, at.y + high);
    rim.addColorStop(0, tone(metal[1], 0.35));
    rim.addColorStop(0.5, metal[3]);
    rim.addColorStop(1, metal[4]);
    edge(0.05, rim);
    const face = ctx.createLinearGradient(0, at.y + high * 0.1, 0, at.y + high * 0.9);
    face.addColorStop(0, metal[0]);
    face.addColorStop(0.5, metal[2]);
    face.addColorStop(1, metal[1]);
    ctx.fillStyle = face;
    put(ctx, ch, at);
    // A gloss on its upper left shoulder.
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.4)';
    ctx.beginPath();
    ctx.ellipse(all * 0.36, tall * 0.2, w * 0.42, high * 0.12, -0.5, 0, 2 * Math.PI);
    ctx.fill();
  });
}

/** The time at zero: as large as it fits left of the winners, as near the middle as they let it. */
function beside(f: ShowFrame, until: number): Cell[] {
  const row = cells(f, { ...f.numbers, w: until - f.numbers.x });
  const [first, last] = [row[0], row[row.length - 1]];
  if (!first || !last) return row;
  const wide = last.x + last.w - first.x;
  const by = Math.min(f.w / 2 - wide / 2, until - wide) - first.x;
  return row.map((cell) => ({ ...cell, x: cell.x + by }));
}
/** Whether a label is up: then their box is a little lower than the middle (moment.ts). */
export const labelled = (f: ShowFrame): boolean => f.numbers.y + f.numbers.h / 2 > f.h * 0.525;
/** How high one of the last seconds is drawn: larger than the time, but under a label never into its two lines, not even as it springs up. */
export const aloneAs = (f: ShowFrame): number => {
  const large = f.numbers.h * 1.3;
  const foot = f.numbers.y + f.numbers.h * 0.9 + f.h * 0.012;
  return labelled(f) ? Math.min(large, (foot - f.h * 0.262) / 0.885) : large;
};
/** Where the numbers stand: on the crest, as large as fits; the last seconds larger, each alone; `until` at zero. */
export function numbersOn(f: ShowFrame, g: Ground, until: number): Cell[] {
  const alone = lastSecond(f);
  const row =
    f.past !== null ? beside(f, until) : alone === null ? cells(f) : numberAlone(f, alone, aloneAs(f));
  return row.map((cell) => ({
    ...cell,
    changed: cell.changed || alone !== null || f.past !== null,
    y: g.at(cell.x + cell.w / 2, 0) + 0.012 * f.h - cell.h * 0.9,
  }));
}
/**
 * A number on the hill. As the time changes, the old one is pressed down and the new one springs up out of it, so that
 * there is never a moment without a number; `lean` tips it over its foot (radians).
 */
export function number(
  ctx: CanvasRenderingContext2D,
  f: ShowFrame,
  g: Ground,
  cell: Cell,
  lean: number,
): void {
  const since = cell.changed ? f.since : Infinity;
  // The last second gives way at once: zero is read from its first frame.
  const old = since < 60 && /\d/u.test(cell.was) && lastSecond(f) === null && f.past === null;
  const made = toy(f, old ? cell.was : cell.ch, cell.h, metalFor(f, CREAM));
  const x = Math.round(cell.x - ROOM * Math.round(cell.h));
  const y = Math.round(cell.y - ROOM * Math.round(cell.h));
  const spring = old
    ? 1 - 0.4 * (since / 60)
    : since > 420
      ? 1
      : 1 - (f.past === null ? 0.42 : 0.24) * Math.exp(-since / 75) * Math.cos(since / 62);
  if (spring === 1 && lean === 0) {
    ctx.drawImage(made, x, y);
    return;
  }
  const middle = cell.x + cell.w / 2 + Math.sign(lean) * cell.w * 0.4;
  const foot = g.at(cell.x + cell.w / 2, 0) + 0.012 * f.h;
  ctx.save();
  ctx.translate(middle, foot);
  ctx.rotate(lean);
  // Tipped over, it is pressed together as much as its far corner would rise.
  ctx.scale(1 + (1 - spring) * 0.35, spring * (1 - 0.8 * Math.abs(Math.sin(lean))));
  ctx.drawImage(made, x - middle, y - foot);
  ctx.restore();
}

/** What is thrown at the end, in the colours of the race. */
const PAPERS = ['#ffcf4a', '#ff8a1f', '#fff1d0', '#2f66ea', '#f2b130', '#ffe08a'];
export interface Throw {
  /** Where it is thrown from, how fast (pixels a second), and where the ground is under it. */
  from: readonly [number, number];
  go: readonly [number, number];
  floor: number;
  size: number;
}
/** Paper number `n` of the confetti, `ms` after it was thrown: slowed by the air, fluttering down, and lying at last. */
export function paper(ctx: CanvasRenderingContext2D, n: number, ms: number, t: Throw): void {
  if (ms <= 0) return;
  const s = ms / 1000;
  const slowed = (1 - Math.exp(-2.6 * s)) / 2.6;
  const falls = t.from[1] + t.go[1] * slowed + 30 * t.size * (s - slowed);
  const lies = falls >= t.floor;
  ctx.fillStyle = PAPERS[Math.floor(chance(n, 27) * PAPERS.length)] ?? METALS.gold[1];
  ctx.save();
  ctx.translate(
    t.from[0] + t.go[0] * slowed + Math.sin(s * 5 + n) * t.size * 0.8 * unit(s),
    Math.min(falls, t.floor),
  );
  ctx.rotate(lies ? n : n + s * (3 + (n % 5)));
  ctx.scale(1, lies ? 0.45 : 0.25 + 0.75 * Math.abs(Math.cos(s * 7 + n * 1.7)));
  ctx.fillRect(-t.size / 2, -t.size * 0.32, t.size, t.size * 0.64);
  ctx.restore();
}

type Point = readonly [number, number];
function band(ctx: CanvasRenderingContext2D, points: readonly Point[], wide: number): void {
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.beginPath();
  points.forEach(([x, y], i) => {
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  for (const [ink, w] of [
    ['#a03c06', wide * 1.35],
    ['#ff7a14', wide],
    ['#ffc65c', wide * 0.3],
  ] as const) {
    ctx.strokeStyle = ink;
    ctx.lineWidth = w;
    ctx.stroke();
  }
}
/** The ribbon across the finish at `x`, `y`: whole, or, `torn` ms after, its two ends flying apart and hanging down. */
export function ribbon(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  k: number,
  torn: number | null,
): void {
  const far: Point = [x - 0.97 * k, y - 1.08 * k];
  const near: Point = [x + 0.97 * k, y - 0.02 * k];
  const wide = 0.085 * k;
  if (torn === null) {
    const sag: Point = [x, mix(far[1], near[1], 0.5) + 0.06 * k];
    band(ctx, [far, sag, near], wide);
    return;
  }
  const p = between(torn, 0, 700);
  for (const [[px, py], long, way] of [
    [far, 0.62, 1],
    [near, 0.46, -1],
  ] as const)
    band(
      ctx,
      Array.from({ length: 9 }, (_, i): Point => {
        const q = i / 8;
        const wave = Math.sin(q * 7 - torn / 70) * 0.13 * k * q * (1 - p);
        return [
          px + q * long * k * (1 - p) * way + wave + Math.sin(q * 5) * 0.03 * k,
          py + q * long * k * p - Math.sin(q * 3) * 0.3 * k * (1 - p),
        ];
      }),
      wide,
    );
}
