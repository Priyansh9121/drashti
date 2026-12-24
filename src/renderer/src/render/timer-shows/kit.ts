import { type Box, END_MS, type ShowFrame } from './frame';
import { forPictures, inkOf, mayStop, ours, pixelsIn } from './store';

/*
 * What the animated timers share (alpha.31): where each character stands, the metals, a soft light, chance that is the
 * same on every screen, and the shapes of movement. Nothing here is kept from one frame to the next but pictures made
 * once.
 */

/** 0 to 1, held to its ends. */
export const unit = (v: number): number => (v <= 0 ? 0 : v >= 1 ? 1 : v);
export const mix = (a: number, b: number, p: number): number => a + (b - a) * p;
/** How far `v` is from `a` to `b`, 0 to 1. */
export const between = (v: number, a: number, b: number): number => unit((v - a) / (b - a));
export const smooth = (p: number): number => p * p * (3 - 2 * p);
/** Quick at first, then settling: for what arrives. */
export const settle = (p: number): number => 1 - (1 - unit(p)) ** 3;
/** A little past its place and back: for what lands. */
export const land = (p: number): number => {
  const q = unit(p) - 1;
  return 1 + 2.2 * q ** 3 + 1.2 * q ** 2;
};

/** Chance, the same for the same `n` on every screen: 0 to 1. */
export function chance(n: number, salt = 0): number {
  let h = Math.imul(n | 0, 374761393) + Math.imul(salt | 0, 668265263) + 1274126177;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** One character's place, and what stood there before the time last changed. */
export interface Cell extends Box {
  ch: string;
  was: string;
  /** It is changing, or has just changed. */
  changed: boolean;
}

/** How wide a character's place is, as a share of the digits' height: every digit the same, the colon narrow. */
const WIDE = 0.62;
const NARROW = 0.3;
const wide = (ch: string): number => (/\d/u.test(ch) ? WIDE : NARROW);
/** How wide a time, or one character of it, is, as a share of the digits' height. */
export const acrossOf = (text: string): number => Array.from(text).reduce((sum, ch) => sum + wide(ch), 0);

/** Each character of the time in the middle of `box`, as large as fits, `gap` (a share of the height) between them. */
export function cells(f: ShowFrame, box: Box = f.numbers, gap = 0): Cell[] {
  const chars = Array.from(f.text);
  if (chars.length === 0) return [];
  // From the right, so the seconds stay with the seconds as 10:00 turns to 9:59.
  const before = Array.from(f.was);
  // One character fewer, and what is left of the old time was never the time ("0:00" of 10:00): it changes whole, at once.
  const whole = before.length <= chars.length && Number.isFinite(f.since);
  const across = acrossOf(f.text) + gap * (chars.length - 1);
  const h = Math.min(box.h, box.w / across);
  let x = box.x + (box.w - across * h) / 2;
  const y = box.y + (box.h - h) / 2;
  return chars.map((ch, i) => {
    const was = before[before.length - chars.length + i] ?? '';
    const w = wide(ch) * h;
    const cell = { ch, was, x, y, w, h, changed: whole && was !== ch };
    x += w + gap * h;
    return cell;
  });
}

/** The font for a character `h` tall: digits nearly fill their place. */
export const fontOf = (f: ShowFrame, h: number, weight = 800): string =>
  `${String(weight)} ${String(Math.round(h * 1.12))}px ${f.font}`;

/** A character in the middle of its place, in the ink set. */
export function put(ctx: CanvasRenderingContext2D, ch: string, cell: Box): void {
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  // Digits are 0.714 em tall in the bundled fonts: their middle is that much over two above the line.
  const size = cell.h * 1.12;
  ctx.fillText(ch, cell.x + cell.w / 2, cell.y + cell.h / 2 + size * 0.357);
}

/** Polished metals, from the top edge down: light, body, a glint, body, foot. */
export const METALS = {
  gold: ['#fff3c4', '#f0c45c', '#ffe9a8', '#d9a233', '#8f5f14'],
  silver: ['#ffffff', '#c9d2dc', '#f4f7fa', '#9aa6b3', '#5b6672'],
  copper: ['#ffe0c2', '#e0915a', '#ffd0a6', '#b8622a', '#6b3110'],
} as const;
export type Metal = readonly [string, string, string, string, string];

/** A metal in the operator's own colour, or the show's; the warning's while it is on. */
export function metalFor(f: ShowFrame, own: Metal = METALS.gold): Metal {
  const c = f.warn ?? f.color;
  return c === null ? own : [tone(c, 0.75), c, tone(c, 0.5), tone(c, -0.25), tone(c, -0.6)];
}

/** A metal standing from `y` to `y + h`. */
export function metalFill(ctx: CanvasRenderingContext2D, metal: Metal, y: number, h: number): CanvasGradient {
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  [0, 0.3, 0.48, 0.62, 1].forEach((at, i) => {
    g.addColorStop(at, metal[i] ?? metal[1]);
  });
  return g;
}

const parts = (hex: string): [number, number, number] => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
];
/** A "#rrggbb" towards white (above 0) or black (below it), up to 1. */
export function tone(hex: string, by: number): string {
  const to = by > 0 ? 255 : 0;
  const mixed = parts(hex).map((v) => Math.round(mix(v, to, Math.abs(by))));
  return `#${mixed.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}
/** A "#rrggbb" that lets through: `a` 0 to 1. */
export const clear = (hex: string, a: number): string => `rgba(${parts(hex).join(', ')}, ${String(unit(a))})`;

const lights = new Map<string, HTMLCanvasElement>();
/** A soft round light in a colour, 128 px across, made once: drawn with `drawImage`, never a blur in a frame. */
export function light(hex: string): HTMLCanvasElement {
  const made = lights.get(hex);
  if (made) return ours(lights, made);
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, clear(tone(hex, 0.6), 1));
    g.addColorStop(0.18, clear(hex, 0.75));
    g.addColorStop(0.5, clear(hex, 0.2));
    g.addColorStop(1, clear(hex, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  }
  if (lights.size > 24) lights.clear();
  lights.set(hex, c);
  return ours(lights, c);
}
/** A soft light, `r` from its middle to its edge, as strong as `a`. */
export function glow(
  ctx: CanvasRenderingContext2D,
  hex: string,
  x: number,
  y: number,
  r: number,
  a = 1,
): void {
  const was = ctx.globalAlpha;
  ctx.globalAlpha = was * unit(a);
  ctx.drawImage(light(hex), x - r, y - r, 2 * r, 2 * r);
  ctx.globalAlpha = was;
}

/** The second that stands alone, 10 to 1, in a countdown's last ten; else null. */
export const lastSecond = (f: ShowFrame): number | null =>
  f.left !== null && f.left > 0 && f.left <= 10_000 && f.text !== '' ? Math.ceil(f.left / 1000) : null;

/** How long the time, or the second `n` that stands alone, has been there; Infinity where none went before it. */
export const stoodFor = (f: ShowFrame, n: number | null): number =>
  n === null || !Number.isFinite(f.since) ? f.since : 1000 * n - (f.left ?? 0);

/** The box a second standing alone fills: the numbers' and more, clear of a label above. */
export function greatBox(f: ShowFrame): Box {
  const n = f.numbers;
  const h = Math.max(n.h, Math.min(n.h * 1.42, f.h * 0.68));
  return { x: n.x, y: Math.min(n.y + n.h / 2 - h / 2, f.h * 0.88 - h), w: n.w, h };
}

const ramps = new Map<string, string[]>();
/** A metal by how much light it throws back, 0 (its shadow) to 1 (white hot): for what is lit by its own turning. */
export function sheen(metal: Metal, v: number): string {
  const key = metal.join();
  let ramp = ramps.get(key);
  if (!ramp) {
    const [bright, body, , low, foot] = metal;
    const stops = [tone(foot, -0.6), foot, low, body, bright, tone(bright, 0.7)];
    ramp = Array.from({ length: 41 }, (_, i) => {
      const at = Math.min(i / 8, stops.length - 1.001);
      const [a, b] = [parts(stops[Math.floor(at)] ?? body), parts(stops[Math.floor(at) + 1] ?? body)];
      return `rgb(${a.map((c, k) => Math.round(mix(c, b[k] ?? c, at % 1))).join(', ')})`;
    });
    if (ramps.size > 24) ramps.clear();
    ramps.set(key, ramp);
  }
  return ramp[Math.round(unit(v) * 40)] ?? metal[1];
}

/** Canvas pixels kept at the most, all pictures together: about twenty of a full HD screen, or hundreds of small ones. */
const KEPT = 40e6;
const pictures = new Map<string, HTMLCanvasElement>();
let pixels = 0;
const fewer = (made: unknown): void => {
  pixels -= pixelsIn(made);
};
/**
 * A picture made once and kept by its name (what it was made from, its size too); the ones used last stay. One page draws
 * a timer at several sizes at once (LIVE, the small screens), so they are counted by their pixels, never by their number.
 */
export function picture(
  name: string,
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
): HTMLCanvasElement {
  const known = pictures.get(name);
  if (known) {
    pictures.delete(name);
    pictures.set(name, known);
    return ours(pictures, known, fewer);
  }
  const made = document.createElement('canvas');
  // What is made of it in parts goes by its name (store.ts).
  made.id = name;
  made.width = Math.max(1, Math.round(w));
  made.height = Math.max(1, Math.round(h));
  const ctx = inkOf(made);
  if (ctx) draw(ctx, made.width, made.height);
  pixels += made.width * made.height;
  for (const [old, canvas] of pictures) {
    if (pixels <= KEPT) break;
    pixels -= canvas.width * canvas.height;
    pictures.delete(old);
  }
  pictures.set(name, made);
  ours(pictures, made, fewer);
  mayStop(ctx);
  return made;
}

/** The room round a struck character, as a share of its height. */
const ROOM = 0.12;
/** How a struck character differs from solid gold on the dark: its shade, how wide its rim is, a gloss over its face. */
export interface Strike {
  shade: string;
  rim: number;
  gloss: number;
}
export const PLAIN: Strike = { shade: 'rgba(8, 4, 0, 0.05)', rim: 0.034, gloss: 0 };
/**
 * A character struck in metal, made once: deep, with a polished rim, and a fine line engraved inside its edge. Laid down
 * with `lay`.
 */
export function struck(
  f: ShowFrame,
  cell: Cell,
  face: Metal,
  rim: Metal,
  how: Strike = PLAIN,
): HTMLCanvasElement {
  const h = Math.round(cell.h);
  const room = h * ROOM;
  const at: Box = { x: room, y: room, w: cell.w, h };
  const name = `struck|${f.font}|${cell.ch}|${String(h)}|${face.join()}|${rim.join()}|${Object.values(how).join()}`;
  return picture(name, cell.w + 2 * room, h + 2 * room, (ctx, w, tall) => {
    const top = document.createElement('canvas');
    top.width = w;
    top.height = tall;
    const on = top.getContext('2d');
    if (!on) return;
    for (const c of [ctx, on]) {
      c.font = fontOf(f, h);
      c.textAlign = 'center';
      c.textBaseline = 'alphabetic';
      c.lineJoin = 'round';
    }
    const line = at.y + h / 2 + h * 1.12 * 0.357;
    const edge = (c: CanvasRenderingContext2D, wide: number, ink: string | CanvasGradient, by = 0) => {
      c.lineWidth = wide * h;
      c.strokeStyle = ink;
      c.strokeText(cell.ch, at.x + at.w / 2 + by * h, line + by * h);
    };
    // Its shade on what is behind it, then its depth, down and to the right: the light is at the upper left.
    for (let wide = 0.18; wide > 0.05; wide -= 0.01) edge(ctx, wide, how.shade, 0.012);
    const deep = Math.max(2, Math.round(h * 0.04));
    for (let i = deep; i > 0; i--) {
      const ink = tone(rim[4], -0.75 + 0.45 * (1 - i / deep));
      edge(ctx, how.rim, ink, (i / h) * 0.8);
    }
    const lit = ctx.createLinearGradient(at.x, at.y, at.x + at.w * 0.7, at.y + h);
    [rim[0], rim[1], rim[0], rim[3], rim[4], rim[1]].forEach((ink, i) => {
      lit.addColorStop(i / 5, ink);
    });
    edge(ctx, how.rim, lit);
    // The face by itself, so the engraved line stays inside it.
    const body = metalFill(on, face, at.y + h * 0.1, h * 0.8);
    on.fillStyle = body;
    on.fillText(cell.ch, at.x + at.w / 2, line);
    on.globalCompositeOperation = 'source-atop';
    if (h > 60) {
      edge(on, 0.058, clear(face[0], 0.9), 0.004);
      edge(on, 0.058, clear(tone(face[4], -0.2), 0.75));
      edge(on, 0.047, body);
      edge(on, 0.01, clear(tone(face[4], -0.3), 0.45));
    }
    if (how.gloss > 0) {
      // A lamp's reflection over its upper part, with a clean lower edge, as lacquer shows it.
      const lamp = on.createLinearGradient(0, at.y, 0, at.y + h * 0.62);
      lamp.addColorStop(0, `rgba(255, 214, 150, ${String(how.gloss)})`);
      lamp.addColorStop(1, `rgba(255, 190, 110, ${String(how.gloss * 0.2)})`);
      on.fillStyle = lamp;
      on.beginPath();
      on.ellipse(at.x + at.w * 0.3, at.y + h * 0.08, at.w * 1.15, h * 0.46, -0.32, 0, 2 * Math.PI);
      on.fill();
    }
    ctx.drawImage(top, 0, 0);
  });
}
/** Lays a struck character in its place, `size` times as large about its middle; as it was made where it can be. */
export function lay(ctx: CanvasRenderingContext2D, made: HTMLCanvasElement, cell: Box, size = 1): void {
  if (size === 1) {
    const room = Math.round(cell.h) * ROOM;
    ctx.drawImage(made, Math.round(cell.x - room), Math.round(cell.y - room));
    return;
  }
  const w = (cell.w + 2 * ROOM * cell.h) * size;
  const h = cell.h * (1 + 2 * ROOM) * size;
  ctx.drawImage(made, cell.x + (cell.w - w) / 2, cell.y + (cell.h - h) / 2, w, h);
}

/*
 * Fuse and golden sparks: pictures made once and kept, a lamp out of focus, one number alone.
 */

/** A canvas to make a picture on, in whole pixels. */
export function sheet(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D | null] {
  const c = document.createElement('canvas');
  c.width = Math.max(2, Math.ceil(w));
  c.height = Math.max(2, Math.ceil(h));
  return [c, inkOf(c)];
}
/** Up to this many canvas pixels a store keeps more than `most`: six full HD screens, or one timer at many small sizes. */
const SMALL_ONES = 12e6;
/**
 * Keeps what is dear to make; past `most` the one longest unused goes. One page draws a timer at several sizes at once
 * (LIVE, the small screens, its look's picture): counted by their number alone, the sizes took each other's away, and all
 * was made anew in each frame.
 */
export function kept<T>(all: Map<string, T>, key: string, most: number, make: () => T): T {
  const have = all.get(key);
  const made = have ?? make();
  // Newest last.
  all.delete(key);
  all.set(key, ours(all, made));
  if (have !== undefined) return made;
  let pixels = all.size > most ? pixelsIn([...all.values()], 4) : 0;
  for (const [old, one] of all) {
    if (all.size <= most || (pixels <= SMALL_ONES && all.size <= 8 * most)) break;
    pixels -= pixelsIn(one);
    all.delete(old);
  }
  mayStop();
  return made;
}
/** A lamp out of focus: a disc, a little brighter within its rim. */
export function lamp(ctx: CanvasRenderingContext2D, ink: string, x: number, y: number, r: number): void {
  ctx.fillStyle = ink;
  for (const far of [r, r * 0.85]) {
    ctx.beginPath();
    ctx.arc(x, y, far, 0, 2 * Math.PI);
    ctx.fill();
  }
}
/** One number alone in the middle of the numbers' place, `h` tall, `up` above it. */
export function numberAlone(f: ShowFrame, n: number, h: number, up = 0): Cell[] {
  const box = f.numbers;
  return cells({ ...f, text: String(n), was: '' }, { ...box, y: box.y + (box.h - h) / 2 - up, h });
}
/** How wide the font's digits are now: a digit drawn before its font came is not kept for after. */
export function digitWidth(ctx: CanvasRenderingContext2D, f: ShowFrame): number {
  ctx.font = fontOf(f, 100);
  return Math.round(ctx.measureText('0').width * 10);
}

const dusk = (): HTMLCanvasElement =>
  picture('quiet', 128, 128, (c) => {
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(3, 6, 18, 0.88)');
    g.addColorStop(0.6, 'rgba(3, 6, 18, 0.72)');
    g.addColorStop(1, 'rgba(3, 6, 18, 0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 128);
  });
/** Dark and soft round the middle, for a message to be read over an end that shines; as strong as `a`. */
export function quiet(ctx: CanvasRenderingContext2D, f: ShowFrame, a: number): void {
  const middle = f.numbers.y + f.numbers.h / 2;
  ctx.globalAlpha = unit(a);
  ctx.drawImage(dusk(), f.w * 0.04, middle - f.h * 0.27, f.w * 0.92, f.h * 0.54);
  ctx.globalAlpha = 1;
}

const sheets = new Map<string, CanvasRenderingContext2D>();
/** Where only the pictures of a frame are wanted, its parts are laid nowhere. */
const none = new Map<string, CanvasRenderingContext2D>();
const benches = () => (forPictures() ? none : sheets);
const asNew = (ctx: CanvasRenderingContext2D): void => {
  ctx.lineCap = ctx.lineJoin = 'round';
};
function sheetOf(name: string, w: number, h: number): CanvasRenderingContext2D | null {
  const key = `${name} ${String(w)} ${String(h)}`;
  const all = benches();
  let ctx = all.get(key) ?? null;
  if (!ctx) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    ctx = c.getContext('2d');
    if (!ctx) return null;
    asNew(ctx);
    if (all.size > 12) all.clear();
    all.set(key, ctx);
  }
  return ours(all, ctx);
}
function emptied(ctx: CanvasRenderingContext2D): CanvasRenderingContext2D {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  return ctx;
}
/** A sheet to lay a part of a frame together on: always handed over empty. */
export function bench(name: string, wide: number, high: number): CanvasRenderingContext2D | null {
  const [w, h] = forPictures() ? [1, 1] : [wide, high];
  const ctx = sheetOf(name, w, h);
  return ctx && emptied(ctx);
}
/** What the sheets that stay from frame to frame were laid from. */
const laidFrom = new WeakMap<CanvasRenderingContext2D, string>();
/**
 * A sheet that stays as it is until `from`, all it is laid from, is another: for what changes too slowly to be laid
 * anew in every frame, and too often to keep a picture of each, as the colours of an hour.
 */
export function staying(
  name: string,
  wide: number,
  high: number,
  from: string,
  lay: (on: CanvasRenderingContext2D) => void,
): HTMLCanvasElement | null {
  const [w, h] = forPictures() ? [1, 1] : [wide, high];
  const ctx = sheetOf(name, w, h);
  if (!ctx) return null;
  if (laidFrom.get(ctx) !== from) {
    laidFrom.delete(ctx);
    lay(emptied(ctx));
    laidFrom.set(ctx, from);
  }
  return ctx.canvas;
}

/** Their sheets as new: a drawing that stopped half-way may have left one clipped. */
export const newBenches = (): void => {
  for (const ctx of benches().values()) {
    // The same size anew takes every setting from a canvas, and keeps its memory.
    const { width } = ctx.canvas;
    ctx.canvas.width = width;
    laidFrom.delete(ctx);
    asNew(ctx);
  }
};

/** Gold as it is seen in a warm light: deeper than METALS.gold, for what is cast or poured. */
export const RICH_GOLD: Metal = ['#fff0ae', '#fbbd2c', '#ffdf80', '#dd8d10', '#7d4306'];

/** Four thin rays from one point, a flash of light on an edge: drawn small, and never for long. */
export const sparkle = (): HTMLCanvasElement =>
  picture('sparkle', 128, 128, (ctx) => {
    for (const [wide, long] of [
      [64, 5],
      [5, 64],
      [16, 16],
    ] as const) {
      ctx.setTransform(wide / 64, 0, 0, long / 64, 64, 64);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 64);
      g.addColorStop(0, 'rgba(255, 255, 255, 1)');
      g.addColorStop(0.3, 'rgba(255, 246, 220, 0.55)');
      g.addColorStop(1, 'rgba(255, 240, 200, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(-64, -64, 128, 128);
    }
  });

/** Rays of light all round, uneven, gone at their ends: turned slowly behind the numbers. */
export const rays = (metal: Metal): HTMLCanvasElement =>
  picture(`rays ${metal[1]}`, 512, 512, (ctx) => {
    const turn = ctx.createConicGradient(0, 256, 256);
    for (let k = 0; k <= 34; k++)
      turn.addColorStop(k / 34, clear(metal[1], k % 2 === 0 ? 0 : mix(0.15, 1, chance(k, 91) ** 1.5)));
    ctx.fillStyle = turn;
    ctx.fillRect(0, 0, 512, 512);
    ctx.globalCompositeOperation = 'destination-in';
    const out = ctx.createRadialGradient(256, 256, 20, 256, 256, 256);
    [0.2, 0.75, 0.4, 0.13, 0].forEach((a, i) => {
      out.addColorStop(i / 4, `rgba(0, 0, 0, ${String(a)})`);
    });
    ctx.fillStyle = out;
    ctx.fillRect(0, 0, 512, 512);
  });

/** Lotus, mandir: a store of its own for what is dear, as `kept` keeps it. */
export function remembered<T>(most: number): (key: string, make: () => T) => T {
  const all = new Map<string, T>();
  return (key, make) => kept(all, key, most, make);
}

/** Whether the timer's label stands at the top: the numbers then stand lower than the middle. */
export const labelled = (f: ShowFrame): boolean => f.numbers.y + f.numbers.h / 2 > f.h * 0.525;
/** Where a label of two lines ends with its shade, as a share of the height. */
export const LABEL_FOOT = 0.26;
/**
 * How far the top of the digits is above the middle of their place, as a share of its height: a font's may be a good deal
 * taller than most (Libre Baskerville, Oswald).
 */
export function rises(ctx: CanvasRenderingContext2D, f: ShowFrame): number {
  ctx.font = fontOf(f, 100);
  return ctx.measureText('0123456789').actualBoundingBoxAscent / 100 - 1.12 * 0.357;
}
/** The middle and the height of a number that stands alone. */
export interface Alone {
  y: number;
  h: number;
}
/**
 * The same, clear of a label: its foot stays where it is, and it is as much smaller as brings its top, with the `rim`
 * round it and at its largest (`most` times its size), down to the label's foot. As it is where there is room.
 */
export function underLabel(
  ctx: CanvasRenderingContext2D,
  f: ShowFrame,
  own: Alone,
  rim = 0,
  most = 1,
): Alone {
  if (!labelled(f)) return own;
  const up = (rises(ctx, f) + rim) * most;
  const top = f.h * LABEL_FOOT;
  if (own.y - up * own.h >= top) return own;
  const down = 1.12 * 0.357;
  const h = Math.max(0, own.y + down * own.h - top) / (up + down);
  return { y: top + up * h, h };
}
/** Draws a number that is larger as it comes from behind a label's foot, never over the words. */
export function fromUnderLabel(ctx: CanvasRenderingContext2D, f: ShowFrame, draw: () => void): void {
  if (!labelled(f)) {
    draw();
    return;
  }
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, f.h * LABEL_FOOT, f.w, f.h);
  ctx.clip();
  draw();
  ctx.restore();
}
/** As `quiet`, behind the label, where one stands. */
export function quietLabel(ctx: CanvasRenderingContext2D, f: ShowFrame, a: number): void {
  if (a <= 0 || !labelled(f)) return;
  ctx.globalAlpha = unit(a);
  ctx.drawImage(dusk(), f.w * 0.23, -f.h * 0.02, f.w * 0.54, f.h * 0.25);
  ctx.globalAlpha = 1;
}
/** The time an end moves by (ms from zero): it slows in its last 1.4 s, so that nothing stops short at `END_MS`. */
export function resting(past: number): number {
  const late = Math.max(0, Math.min(past, END_MS) - (END_MS - 1400));
  return Math.min(past, END_MS) - late ** 2 / 2800;
}
