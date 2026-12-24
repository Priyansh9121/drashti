/*
 * What the drawn switches share (alpha.31). A drawing is one function of where the switch stands: `p` is 0 for off, 1 for
 * on, and in between while it moves. So it can be turned round half-way at any moment, and its picture at rest is always
 * the same one. The light falls from above on the left in every one, off is dim with its knob at the left, on is lit with
 * its knob at the right: never by colour alone.
 */

export interface Face {
  g: CanvasRenderingContext2D;
  /** The size in the window's own px; the canvas is already scaled to the screen's. */
  w: number;
  h: number;
  /** Where the switch begins in the canvas: the large one stands in a little room of its own. */
  ox: number;
  oy: number;
  /** Screen px per window px, for the pictures made px by px. */
  dpr: number;
  p: number;
  /** Which way it goes, softened: 1 to on, -1 to off, near 0 as it is turned round. */
  way: number;
  /** The large one of the Appearance window; the small one is a simpler drawing, not this one made smaller. */
  large: boolean;
  /** It stands in a dark window. */
  dark: boolean;
}

export interface Drawing {
  paint: (face: Face) => void;
  /** How long the whole way takes, in ms: at most 600 small and 900 large. */
  ms: { small: number; large: number };
  /** The colour of the room the large one stands in, off and on. */
  room: readonly [Rgb, Rgb];
  /** What it throws on that room, painted before the switch itself. */
  around?: (face: Face) => void;
}

export type Rgb = readonly [number, number, number];

export const clamp = (x: number, a = 0, b = 1): number => (x < a ? a : x > b ? b : x);
/** How much of the way from `from` to `to` is done. */
export const part = (p: number, from: number, to: number): number => clamp((p - from) / (to - from));
/** Away and to rest alike, from either end. */
export const glide = (p: number): number => p * p * (3 - 2 * p);
export const out = (p: number): number => 1 - (1 - p) ** 3;
/** Nothing at both ends, 1 in the middle. */
export const bump = (p: number): number => 4 * p * (1 - p);
export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
export const blend = (a: Rgb, b: Rgb, t: number): Rgb => [
  mix(a[0], b[0], t),
  mix(a[1], b[1], t),
  mix(a[2], b[2], t),
];
export const css = (c: Rgb, alpha = 1): string =>
  `rgb(${c[0].toFixed(0)} ${c[1].toFixed(0)} ${c[2].toFixed(0)} / ${alpha.toFixed(3)})`;
export const hex = (value: string): Rgb => [
  parseInt(value.slice(1, 3), 16),
  parseInt(value.slice(3, 5), 16),
  parseInt(value.slice(5, 7), 16),
];

type Stop = readonly [at: number, colour: string];
export function down(g: CanvasRenderingContext2D, top: number, bottom: number, stops: readonly Stop[]) {
  const paint = g.createLinearGradient(0, top, 0, bottom);
  for (const [at, colour] of stops) paint.addColorStop(at, colour);
  return paint;
}
export function round(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  from: number,
  to: number,
  stops: readonly Stop[],
  /** Where its light stands, beside its middle. */
  lit: readonly [number, number] = [0, 0],
) {
  const paint = g.createRadialGradient(x + lit[0], y + lit[1], from, x, y, to);
  for (const [at, colour] of stops) paint.addColorStop(at, colour);
  return paint;
}

export function pill(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  g.beginPath();
  g.roundRect(x, y, w, h, Math.min(w, h) / 2);
}
export function disc(g: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  g.beginPath();
  g.arc(x, y, Math.max(0, r), 0, Math.PI * 2);
}

/** The rim's width, and the well inside it. */
const rimOf = (f: Face): number => (f.large ? 5 : 1.5);
/** The knob: how large, and its middle now, from the left end to the right one. */
export function knob(f: Face, at: number, gap = f.large ? 2 : 1): { x: number; y: number; r: number } {
  const r = f.h / 2 - rimOf(f) - gap;
  const edge = rimOf(f) + gap + r;
  return { x: mix(edge, f.w - edge, at), y: f.h / 2, r };
}

/** A rim's three paints. */
export type Rim = readonly [above: string, middle: string, below: string];
/** A rim on its way from one light to another. */
export const rimLit = (cold: Rim, warm: Rim, lit: number): Rim => {
  const [a, b, c] = [0, 1, 2].map((i) => css(blend(hex(cold[i] ?? ''), hex(warm[i] ?? ''), lit)));
  return [a ?? '', b ?? '', c ?? ''];
};

/**
 * The frame every drawing sits in: a rim lit along its top and dark along its foot, and a well sunk into it with the rim's
 * shadow over its upper edge. `rim` is its three paints, top, middle and foot.
 */
export function framed(f: Face, rim: Rim, within: () => void): void {
  const { g, w, h } = f;
  const by = rimOf(f);
  pill(g, 0, 0, w, h);
  g.fillStyle = down(g, 0, h, [
    [0, rim[0]],
    [0.5, rim[1]],
    [1, rim[2]],
  ]);
  g.fill();
  if (f.large) {
    // The rim is a rounded band: its outer edge has a light above, its inner one below.
    g.lineWidth = 1;
    pill(g, 0.5, 0.5, w - 1, h - 1);
    g.strokeStyle = down(g, 0, h, [
      [0, 'rgb(255 255 255 / 0.55)'],
      [0.3, 'rgb(255 255 255 / 0.12)'],
      [1, 'rgb(0 0 0 / 0.35)'],
    ]);
    g.stroke();
    pill(g, by - 0.5, by - 0.5, w - 2 * by + 1, h - 2 * by + 1);
    g.strokeStyle = down(g, by, h - by, [
      [0, 'rgb(0 0 0 / 0.5)'],
      [0.7, 'rgb(255 255 255 / 0.08)'],
      [1, 'rgb(255 255 255 / 0.4)'],
    ]);
    g.stroke();
  }
  g.save();
  pill(g, by, by, w - 2 * by, h - 2 * by);
  g.clip();
  within();
  // The shadow the rim casts into the well.
  const deep = f.large ? 9 : 3.5;
  g.lineWidth = deep;
  g.shadowColor = 'rgb(0 0 0 / 0.75)';
  g.shadowBlur = deep * f.dpr;
  g.shadowOffsetY = (f.large ? 3 : 1) * f.dpr;
  pill(g, by - deep / 2, by - deep / 2, w - 2 * by + deep, h - 2 * by + deep);
  g.strokeStyle = 'rgb(0 0 0)';
  g.stroke();
  g.restore();
}

/** A shadow under what stands in the well. */
export function shade(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  ry: number,
  alpha: number,
) {
  g.save();
  g.translate(x, y);
  g.scale(rx, ry);
  g.fillStyle = round(g, 0, 0, 0, 1, [
    [0, `rgb(0 0 0 / ${alpha.toFixed(3)})`],
    [0.5, `rgb(0 0 0 / ${(alpha * 0.55).toFixed(3)})`],
    [1, 'rgb(0 0 0 / 0)'],
  ]);
  g.fillRect(-1, -1, 2, 2);
  g.restore();
}

/** A light added to what is there. */
export function glow(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  colour: Rgb,
  alpha: number,
) {
  if (alpha <= 0 || r <= 0) return;
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.fillStyle = round(g, x, y, 0, r, [
    [0, css(colour, alpha)],
    [0.35, css(colour, alpha * 0.45)],
    [1, css(colour, 0)],
  ]);
  g.fillRect(x - r, y - r, 2 * r, 2 * r);
  g.restore();
}

/**
 * A picture made px by px over a part of the switch: `at` is told the place in the window's px and fills `rgba` (each 0 to
 * 255); it is laid over what is there, inside whatever is cut.
 */
export function pixels(
  f: Face,
  box: Box,
  at: (x: number, y: number, rgba: [number, number, number, number]) => void,
): void {
  const { dpr, ox, oy } = f;
  const { x0, y0, w, h } = onScreen(f, box);
  if (w <= 0 || h <= 0) return;
  const image = f.g.createImageData(w, h);
  const { data } = image;
  const rgba: [number, number, number, number] = [0, 0, 0, 0];
  for (let j = 0, i = 0; j < h; j++)
    for (let k = 0; k < w; k++, i += 4) {
      rgba[3] = 0;
      at((x0 + k + 0.5) / dpr - ox, (y0 + j + 0.5) / dpr - oy, rgba);
      data[i] = rgba[0];
      data[i + 1] = rgba[1];
      data[i + 2] = rgba[2];
      data[i + 3] = rgba[3];
    }
  const sheet = f.g.canvas.ownerDocument.createElement('canvas');
  sheet.width = w;
  sheet.height = h;
  sheet.getContext('2d')?.putImageData(image, 0, 0);
  f.g.drawImage(sheet, x0 / dpr - ox, y0 / dpr - oy, w / dpr, h / dpr);
}

/** What is painted already under a box, to be seen through glass: the colour at a place in the window's px. */
export function beneath(f: Face, box: Box): (x: number, y: number) => Rgb {
  const { dpr, ox, oy } = f;
  const { x0, y0, w, h } = onScreen(f, box);
  const { data } = f.g.getImageData(x0, y0, Math.max(1, w), Math.max(1, h));
  return (x, y) => {
    const [px, py] = [
      clamp((x + ox) * dpr - x0 - 0.5, 0, w - 1.001),
      clamp((y + oy) * dpr - y0 - 0.5, 0, h - 1.001),
    ];
    const [i, j] = [Math.floor(px), Math.floor(py)];
    const [u, v] = [px - i, py - j];
    const n = (j * w + i) * 4;
    const below = n + w * 4;
    const one = (k: number) =>
      mix(
        mix(data[n + k] ?? 0, data[n + 4 + k] ?? 0, u),
        mix(data[below + k] ?? 0, data[below + 4 + k] ?? 0, u),
        v,
      );
    return [one(0), one(1), one(2)];
  };
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** A box as the screen's own px of the canvas, no more of it than there is. */
function onScreen(f: Face, box: Box): { x0: number; y0: number; w: number; h: number } {
  const { dpr, ox, oy } = f;
  const x0 = Math.max(0, Math.floor((box.x + ox) * dpr));
  const y0 = Math.max(0, Math.floor((box.y + oy) * dpr));
  return {
    x0,
    y0,
    w: Math.min(f.g.canvas.width, Math.ceil((box.x + box.w + ox) * dpr)) - x0,
    h: Math.min(f.g.canvas.height, Math.ceil((box.y + box.h + oy) * dpr)) - y0,
  };
}

/** A number of its own for every place, always the same one. */
export function speck(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
/** Soft unevenness, 0 to 1. */
export function cloud(x: number, y: number): number {
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const [u, v] = [glide(x - i), glide(y - j)];
  return mix(mix(speck(i, j), speck(i + 1, j), u), mix(speck(i, j + 1), speck(i + 1, j + 1), u), v);
}
