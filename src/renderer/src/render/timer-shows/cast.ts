import type { Box, ShowFrame } from './frame';
import { fontOf, type Metal, mix, put, unit } from './kit';
import { rough, sheet } from './matter';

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
  /** The light from below. */
  under: string;
  /** How much the surface runs, like metal just poured: 0 is flat. */
  poured: number;
}

export interface Cast {
  /** The character with its sides, on its own soft dark. */
  body: HTMLCanvasElement;
  /** The light from below on it, to be laid on with `lighter`. */
  under: HTMLCanvasElement;
  /** Its shape alone, white hot. */
  hot: HTMLCanvasElement;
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

/** The metal's face and the light from below on it, on a small picture `w` by `h` of the character. */
function faces(shape: HTMLCanvasElement, c: Casting, tall: number): [HTMLCanvasElement, HTMLCanvasElement] {
  // As many pixels as the eye can use: the surface is smooth, only its edge is sharp, and that is cut afterwards.
  const q = Math.min(1, 300 / shape.height);
  const w = Math.max(2, Math.round(shape.width * q));
  const h = Math.max(2, Math.round(shape.height * q));
  const small = sheet(w, h);
  const [face, under] = [sheet(w, h), sheet(w, h)];
  const read = small.getContext('2d', { willReadFrequently: true });
  const [on, below] = [face.getContext('2d'), under.getContext('2d')];
  if (!read || !on || !below) return [face, under];
  read.drawImage(shape, 0, 0, w, h);
  const alpha = read.getImageData(0, 0, w, h).data;
  const up = new Float32Array(w * h);
  for (let i = 0; i < up.length; i++) up[i] = (alpha[i * 4 + 3] ?? 0) / 255;
  const r = Math.max(1, Math.round((c.round * tall * q) / 1.7));
  soften(up, w, h, r);
  for (let i = 0; i < up.length; i++) up[i] = Math.sqrt(Math.max(0, 2 * (up[i] ?? 0) - 1)) * r * 2.3;
  // Its edge falls off steeply: without this its steps show as a row of dots.
  soften(up, w, h, 1);
  const metal = [...c.metal].reverse().map(rgb);
  const warm = rgb(c.under);
  const faceOf = on.createImageData(w, h);
  const underOf = below.createImageData(w, h);
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const at = y * w + x;
      const dx = (up[at + 1] ?? 0) - (up[at - 1] ?? 0);
      const dy = (up[at + w] ?? 0) - (up[at - w] ?? 0);
      const wave = c.poured * (rough((x / tall / q) * 3.4, (y / tall / q) * 4.6, 3) - 0.5);
      const long = Math.sqrt(dx * dx + dy * dy + 4);
      const nx = -dx / long;
      const ny = -dy / long;
      const nz = 2 / long;
      const v = (y / h - 0.5) * (h / (tall * q));
      // What the metal mirrors where it faces: a bright sky at the top, a dark line, warm ground.
      const looks = 0.56 - 1.0 * nz * ny - 0.22 * nx - 0.5 * v + wave;
      const p = unit(looks) * (metal.length - 1.001);
      const [a, b] = [metal[Math.floor(p)], metal[Math.floor(p) + 1]];
      const shine = Math.max(0, -0.42 * nx - 0.6 * ny + 0.68 * nz) ** 38 * 190;
      const edge = 0.62 + 0.38 * nz;
      for (let i = 0; i < 3; i++)
        faceOf.data[at * 4 + i] = mix(a?.[i] ?? 0, b?.[i] ?? 0, p % 1) * edge + shine;
      faceOf.data[at * 4 + 3] = 255;
      const lit = Math.max(0, ny * 0.95 + 0.12) ** 1.3 * (0.55 + 0.7 * unit(v + 0.45));
      for (let i = 0; i < 3; i++) underOf.data[at * 4 + i] = (warm[i] ?? 0) * (0.6 + lit * 0.7);
      underOf.data[at * 4 + 3] = 255 * unit(lit * 1.25);
    }
  on.putImageData(faceOf, 0, 0);
  below.putImageData(underOf, 0, 0);
  return [face, under];
}

const kept = new Map<string, Cast>();
/** A character cast in metal for its place, made once. */
export function castOf(f: ShowFrame, ch: string, cell: Box, c: Casting): Cast {
  const size = Math.round(cell.h);
  const probe = sheet(1, 1).getContext('2d');
  if (probe) probe.font = fontOf(f, size);
  // How wide it is written tells the look's font from the one that stands in until that has come.
  const wide = probe?.measureText(`${ch}8`).width ?? 0;
  const key = [ch, size, wide.toFixed(1), c.metal.join(), c.under, c.round].join('|');
  const have = kept.get(key);
  if (have) return have;
  const room = Math.round(ROOM * size);
  const [w, h] = [Math.round(cell.w) + 2 * room, size + 2 * room];
  const middle = { x: room, y: room, w: w - 2 * room, h: size };
  const layer = (): [HTMLCanvasElement, CanvasRenderingContext2D | null] => {
    const made = sheet(w, h);
    const ctx = made.getContext('2d');
    if (ctx) ctx.font = fontOf(f, size);
    return [made, ctx];
  };
  const [hot, onHot] = layer();
  const [body, onBody] = layer();
  const [under, onUnder] = layer();
  const cast = { body, under, hot };
  if (!onHot || !onBody || !onUnder) return cast;
  onHot.fillStyle = '#fff4d6';
  put(onHot, ch, middle);
  const cut = faces(hot, c, size).map((face) => {
    const [whole, on] = layer();
    on?.drawImage(face, 0, 0, w, h);
    if (on) on.globalCompositeOperation = 'destination-in';
    on?.drawImage(hot, 0, 0);
    return whole;
  });
  const thick = Math.max(1, Math.round(c.deep * size));
  onBody.shadowColor = 'rgba(9, 4, 3, 0.95)';
  onBody.shadowBlur = 0.16 * size;
  onBody.fillStyle = '#0a0504';
  for (let i = 0; i < 2; i++) put(onBody, ch, { ...middle, y: middle.y + thick / 2 });
  onBody.shadowColor = 'transparent';
  for (let d = thick; d > 0; d--) {
    onBody.fillStyle = `color-mix(in srgb, ${c.sides[1]} ${String((d / thick) * 100)}%, ${c.sides[0]})`;
    put(onBody, ch, { ...middle, y: middle.y + d });
    onUnder.fillStyle = `color-mix(in srgb, ${c.under} ${String(30 + (d / thick) * 70)}%, black)`;
    put(onUnder, ch, { ...middle, y: middle.y + d });
  }
  if (cut[0]) onBody.drawImage(cut[0], 0, 0);
  onUnder.globalCompositeOperation = 'destination-out';
  onUnder.drawImage(hot, 0, 0);
  onUnder.globalCompositeOperation = 'source-over';
  if (cut[1]) onUnder.drawImage(cut[1], 0, 0);
  if (kept.size > 26) kept.clear();
  kept.set(key, cast);
  return cast;
}

/** Draws one of a cast's pictures over its place, `scale` times as large about its middle, `up` px higher. */
export function lay(
  ctx: CanvasRenderingContext2D,
  picture: HTMLCanvasElement,
  cell: Box,
  scale = 1,
  up = 0,
): void {
  const [w, h] = [picture.width * scale, picture.height * scale];
  const x = cell.x + cell.w / 2 - w / 2;
  const y = cell.y + cell.h / 2 - h / 2 - up;
  // Standing still it lies on whole pixels, sharp.
  if (scale === 1 && up === 0) ctx.drawImage(picture, Math.round(x), Math.round(y));
  else ctx.drawImage(picture, x, y, w, h);
}

/** The box for `cells` whose digits, drawn, reach from `top` to `foot`: they are eight tenths of their place. */
export const castBox = (n: Box, top: number, foot: number): Box => ({
  x: n.x,
  w: n.w,
  y: top - (foot - top) * 0.125,
  h: (foot - top) * 1.25,
});
