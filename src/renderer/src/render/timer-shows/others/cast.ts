import type { Box, ShowFrame } from '../frame';
import {
  between,
  type Cell,
  cells,
  fontOf,
  labelled,
  lastSecond,
  type Metal,
  mix,
  picture,
  put,
  rises,
  settle,
  smooth,
  underLabel,
  unit,
} from '../kit';
import { rough, shadeInto } from './matter';
import { inParts } from '../store';

/*
 * Numbers cast in metal (alpha.31), for the shows that light them: each character's surface is worked out once, round at
 * its edges, with sides that give it weight, and kept with the light that falls on it from below, so a frame can turn
 * that light up and down.
 */

export interface Casting {
  metal: Metal;
  /** How far in from its edge a character is rounded, a share of its height. */
  round: number;
  /** How thick it stands, a share of its height, and its sides' colours, front and back. */
  deep: number;
  sides: readonly [string, string];
  /** The light from below, what its sides give back of it, and its own colour as it comes, white hot. */
  under: string;
  edge: string;
  hot: string;
  /** How much the surface runs, like metal just poured: 0 is flat. */
  poured: number;
  /**
   * So much of the light from below cast in it for good (0 to 1): then one picture is kept of each character, not three,
   * a third of the memory; it cannot be turned up and down, and white hot is the character itself, laid on as light.
   */
  lit?: number;
}

/** Round the pictures, a share of the character's height, so its soft dark has room. */
const ROOM = 0.24;

/** Blurs `a` in place, three passes each way: near enough a bell. */
function soften(a: Float32Array, w: number, h: number, r: number): void {
  const line = new Float32Array(Math.max(w, h));
  const run = (from: number, step: number, n: number): void => {
    let sum = 0;
    for (let i = -r; i <= r; i++) sum += a[from + Math.max(0, Math.min(n - 1, i)) * step] ?? 0;
    for (let i = 0; i < n; i++) {
      line[i] = sum / (2 * r + 1);
      sum += a[from + Math.min(n - 1, i + r + 1) * step] ?? 0;
      sum -= a[from + Math.max(0, i - r) * step] ?? 0;
    }
    for (let i = 0; i < n; i++) a[from + i * step] = line[i] ?? 0;
  };
  for (let pass = 0; pass < 3; pass++) {
    for (let y = 0; y < h; y++) run(y * w, 1, w);
    for (let x = 0; x < w; x++) run(x, w, h);
  }
}

const rgb = (hex: string): number[] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** How tall a character is where its surface is worked out: the surface is smooth, only its edge is sharp. */
const FINE = 180;
/** Its metal face, and under it the light from below on that face: once for every size it is written at. */
const surface = (f: ShowFrame, cell: Cell, ch: string, c: Casting): HTMLCanvasElement => {
  const wide = Math.round((cell.w / cell.h) * FINE + 2 * ROOM * FINE);
  const h = Math.round(FINE * (1 + 2 * ROOM));
  const name = ['cast face', f.font, ch, wide, c.metal.join(), c.under, c.round, c.poured].join('|');
  return picture(name, wide, 2 * h, (ctx, w) => {
    const heights = inParts(`${ctx.canvas.id} heights`, () => {
      const shape = document.createElement('canvas');
      shape.width = w;
      shape.height = h;
      const read = shape.getContext('2d', { willReadFrequently: true });
      if (!read) return null;
      read.font = fontOf(f, FINE);
      put(read, ch, { x: 0, y: (h - FINE) / 2, w, h: FINE });
      const alpha = read.getImageData(0, 0, w, h).data;
      const up = new Float32Array(w * h);
      for (let i = 0; i < up.length; i++) up[i] = (alpha[i * 4 + 3] ?? 0) / 255;
      const r = Math.max(1, Math.round((c.round * FINE) / 1.7));
      soften(up, w, h, r);
      const near = up.map((soft) => (soft > 0.02 ? 1 : 0));
      for (let i = 0; i < up.length; i++) up[i] = Math.sqrt(Math.max(0, 2 * (up[i] ?? 0) - 1)) * r * 2.3;
      // Its edge falls off steeply: without this its steps show as a row of dots.
      soften(up, w, h, 1);
      return { up, near };
    });
    if (!heights) return;
    const { up, near } = heights;
    const metal = [...c.metal].reverse().map(rgb);
    const warm = rgb(c.under);
    shadeInto(ctx, (x, row, out) => {
      const y = row % h;
      const at = y * w + x;
      if (near[at] === 0) return;
      const dx = (up[at + 1] ?? 0) - (up[at - 1] ?? 0);
      const dy = (up[at + w] ?? 0) - (up[at - w] ?? 0);
      const long = Math.sqrt(dx * dx + dy * dy + 4);
      const nx = -dx / long;
      const ny = -dy / long;
      const nz = 2 / long;
      const v = (y - h / 2) / FINE;
      if (row >= h) {
        const lit = Math.max(0, ny * 0.95 + 0.12) ** 1.3 * (0.55 + 0.7 * unit(v + 0.45));
        for (let i = 0; i < 3; i++) out[i] = (warm[i] ?? 0) * (0.6 + lit * 0.7);
        out[3] = 255 * unit(lit * 1.25);
        return;
      }
      const wave = c.poured === 0 ? 0 : c.poured * (rough((x / FINE) * 3.4, (y / FINE) * 4.6, 3) - 0.5);
      // What the metal mirrors where it faces: a bright sky at the top, a dark line, warm ground.
      const p = unit(0.56 - nz * ny - 0.22 * nx - 0.5 * v + wave) * (metal.length - 1.001);
      const from = metal[Math.floor(p)];
      const to = metal[Math.floor(p) + 1];
      const shine = Math.max(0, -0.42 * nx - 0.6 * ny + 0.68 * nz) ** 38 * 190;
      for (let i = 0; i < 3; i++)
        out[i] = mix(from?.[i] ?? 0, to?.[i] ?? 0, p % 1) * (0.62 + 0.38 * nz) + shine;
      out[3] = 255;
    });
  });
};

/** Which of a cast's three pictures: the character with its sides, the light from below on it, its shape white hot. */
const BODY = 0;
const UNDER = 1;
const HOT = 2;
/** A character cast in metal, its three pictures side by side, or the first alone, made once for its size. */
export function castOf(f: ShowFrame, ch: string, cell: Cell, c: Casting, most: 1 | 3 = 3): HTMLCanvasElement {
  const size = Math.round(cell.h);
  const room = Math.round(ROOM * size);
  const [w, h] = [Math.round(cell.w) + 2 * room, size + 2 * room];
  const name = ['cast', most, f.font, ch, size, c.metal.join(), c.sides.join(), c.edge, c.round, c.lit].join(
    '|',
  );
  return picture(name, most * w, h, (ctx) => {
    const middle = { x: room, y: room, w: w - 2 * room, h: size };
    const written = (ink: string, on: CanvasRenderingContext2D, down = 0): void => {
      on.font = fontOf(f, size);
      on.fillStyle = ink;
      put(on, ch, { ...middle, y: middle.y + down });
    };
    const faces = surface(f, cell, ch, c);
    const layer = (lay: (on: CanvasRenderingContext2D) => void): HTMLCanvasElement => {
      const made = document.createElement('canvas');
      made.width = w;
      made.height = h;
      const on = made.getContext('2d');
      if (on) lay(on);
      return made;
    };
    /** The surface, cut out by the character at its full size. */
    const cut = (which: number): HTMLCanvasElement =>
      layer((on) => {
        written('#fff', on);
        on.globalCompositeOperation = 'source-in';
        const tall = faces.height / 2;
        on.drawImage(faces, 0, which * tall, faces.width, tall, 0, 0, w, h);
      });
    const thick = Math.max(1, Math.round(c.deep * size));
    /** The light from below, on its sides and its face. */
    const fromBelow = (on: CanvasRenderingContext2D): void => {
      for (let d = thick; d > 0; d--)
        written(`color-mix(in srgb, ${c.edge} ${String(30 + (d / thick) * 70)}%, black)`, on, d);
      on.globalCompositeOperation = 'destination-out';
      written('#fff', on);
      on.globalCompositeOperation = 'source-over';
      on.drawImage(cut(UNDER), 0, 0);
    };
    ctx.save();
    ctx.shadowColor = 'rgba(9, 4, 3, 0.95)';
    ctx.shadowBlur = 0.16 * size;
    for (let i = 0; i < 2; i++) written('#0a0504', ctx, thick / 2);
    ctx.shadowColor = 'transparent';
    for (let d = thick; d > 0; d--)
      written(`color-mix(in srgb, ${c.sides[1]} ${String((d / thick) * 100)}%, ${c.sides[0]})`, ctx, d);
    ctx.drawImage(cut(BODY), 0, 0);
    if (most === 1) {
      if (c.lit) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = c.lit;
        ctx.drawImage(layer(fromBelow), 0, 0);
      }
      ctx.restore();
      return;
    }
    ctx.translate(w * UNDER, 0);
    fromBelow(ctx);
    ctx.translate(w, 0);
    written(c.hot, ctx);
    ctx.restore();
  });
}

/** A character cast in metal, in its place: seen `a`, lit from below by `under`, `white` hot, `size` times as large. */
function drawCast(
  ctx: CanvasRenderingContext2D,
  f: ShowFrame,
  cell: Cell,
  c: Casting,
  how: { ch?: string; a: number; under: number; white?: number; size?: number; up?: number; hangs?: boolean },
): void {
  const { ch = cell.ch, a, under, white = 0, size = 1, up = 0, hangs = false } = how;
  if (a <= 0 || ch.trim() === '') return;
  const one = c.lit !== undefined;
  const made = castOf(f, ch, cell, c, one ? 1 : 3);
  const [w, h] = [made.width / (one ? 1 : 3), made.height];
  let x = cell.x + (cell.w - w * size) / 2;
  let y = cell.y + (cell.h - h * size) / 2 - up;
  // Its top stays where it is, and it grows down.
  if (hangs) y += (cell.h * 0.8 * (size - 1)) / 2;
  // Standing still it lies on whole pixels, sharp.
  if (size === 1 && up === 0) [x, y] = [Math.round(x), Math.round(y)];
  const lay = (which: number, seen: number): void => {
    if (seen <= 0.01) return;
    ctx.globalAlpha = unit(seen);
    ctx.drawImage(made, which * w, 0, w, h, x, y, w * size, h * size);
  };
  lay(BODY, a);
  ctx.globalCompositeOperation = 'lighter';
  // Gold laid on gold in full would turn lemon.
  lay(one ? BODY : UNDER, a * (one ? 0.2 * white : under));
  ctx.globalCompositeOperation = 'source-over';
  if (!one) lay(HOT, a * white);
  ctx.globalAlpha = 1;
}

/** The box for `cells` whose digits, drawn, reach from `top` to `foot`: they are eight tenths of their place. */
export const inked = (n: Box, top: number, foot: number): Box => ({
  x: n.x,
  w: n.w,
  y: top - (foot - top) * 0.125,
  h: (foot - top) * 1.25,
});

/**
 * From where to where the large one reaches, clear of a label also in a font with tall digits: as much lower and smaller
 * as they need. It comes three tenths larger, and grows down from its top by what most fonts have over their middle.
 */
export function belowLabel(
  ctx: CanvasRenderingContext2D,
  f: ShowFrame,
  top: number,
  foot: number,
): [number, number] {
  if (!labelled(f)) return [top, foot];
  const rim = 0.3 * Math.max(0, rises(ctx, f) - 0.4);
  const { y, h } = underLabel(ctx, f, { y: (top + foot) / 2, h: (foot - top) * 1.25 }, rim);
  return [y - 0.4 * h, y + 0.4 * h];
}

/**
 * The time, cast: each new character comes up from below white hot and cools; each of the last ten seconds lands alone
 * and large; at zero what is under it has the picture to itself, then the time stands there again. The new one is there
 * in 80 ms and the old one gone in 90: they lie over each other for two or three frames, with no dark moment between.
 */
export function castTime(
  ctx: CanvasRenderingContext2D,
  f: ShowFrame,
  c: Casting,
  under: number,
  at: { usual: Box; large: readonly [Box, number, number]; back: number },
): void {
  const [usual, large] = [at.usual, inked(...at.large)];
  const come = smooth(between(f.since, 5, 80));
  const gone = 1 - smooth(between(f.since, 12, 90));
  const white = (1 - unit(f.since / 440)) ** 1.5;
  const last = lastSecond(f);
  const alone = (text: string, how: Parameters<typeof drawCast>[4]): void => {
    for (const cell of cells({ ...f, text }, large))
      drawCast(ctx, f, cell, c, { ...how, hangs: labelled(f) });
  };
  if (last !== null) {
    if (last < 10) alone(String(last + 1), { a: gone, under, size: 1 + f.since / 700 });
    else
      for (const cell of cells({ ...f, text: f.was }, usual)) drawCast(ctx, f, cell, c, { a: gone, under });
    alone(String(last), { a: come, under, white: white * 0.75, size: 1 + 0.3 * (1 - settle(f.since / 260)) });
    return;
  }
  // Quicker away where a message comes in its place.
  const goes = f.message ? 150 : at.back === 0 ? 110 : 260;
  if (f.past !== null && f.past < goes) {
    const p = smooth(f.past / goes);
    alone('1', { a: 1 - p, under, white: 0.8 * p, size: 1 + f.past / 420 });
  }
  const back = f.past === null || at.back === 0 ? 1 : smooth(between(f.past, at.back, at.back + 380));
  for (const cell of cells(f, usual)) {
    // Where the time is there from the first moment after zero, all of it comes, in the place of the large one.
    const all = f.past !== null && at.back === 0;
    if ((!cell.changed && !all) || back < 1) {
      drawCast(ctx, f, cell, c, { a: back, under });
      continue;
    }
    if (!all)
      drawCast(ctx, f, cell, c, { ch: cell.was, a: gone, under, up: cell.h * 0.12 * settle(f.since / 200) });
    const up = -cell.h * 0.14 * (1 - settle(f.since / 280));
    drawCast(ctx, f, cell, c, { a: come, under, white: white * 0.85, up: Math.abs(up) < 0.4 ? 0 : up });
  }
}
