import type { ShowFrame } from '../frame';
import { acrossOf, fontOf, remembered } from '../kit';
import { wholeOf } from '../store';

/*
 * The forms of characters as numbers (alpha.31), for the shows whose light is worked out for every point: how far in
 * from its edge a point lies (Crystal cuts that deep), and how high a liquid stands over it that was poured into the
 * character and holds together (Mercury). Worked out once for each character of a font.
 *
 * Lengths are in heights of a digit's place. What the liquid is told by is the square of its height: over a stroke it
 * is a half circle's, over a round drop a ball's, it runs through 0 at the edge without a kink, and the squares of two
 * bodies that meet are added up to one with a neck between them.
 */

/** Points to a digit's height, and round it for what runs over its edge. */
export const FINE = 144;
export const ROOM_AT = 22;
export const FORM_H = FINE + 2 * ROOM_AT;

export interface Form {
  /** Points across; FORM_H down. */
  w: number;
  /** Four numbers a point: how the height's square grows to the right and down, that square, and how far in it lies. */
  at: Float32Array;
  /** Drops as large as the stroke is wide, spread evenly along the character: x, y and how large, of BEADS. */
  beads: Float32Array;
}
/** For a program on the graphics chip: a form's four numbers at a point, without a kink between those it was made for. */
export const FORM_AT = `
vec4 formAt(sampler2D form, vec2 p) {
  vec2 at = p * ${FINE.toFixed(1)} + ${(ROOM_AT - 0.5).toFixed(1)}, i = floor(at), f = at - i, a = 1. - f;
  vec2 w0 = a * a * a / 6., w3 = f * f * f / 6., w1 = (4. - 6. * f * f + 3. * f * f * f) / 6., w2 = 1. - w0 - w1 - w3;
  vec2 low = w0 + w1, high = w2 + w3, size = vec2(textureSize(form, 0));
  vec2 from = (i - .5 + w1 / low) / size, to = (i + 1.5 + w3 / high) / size;
  return low.y * (low.x * texture(form, from) + high.x * texture(form, vec2(to.x, from.y)))
    + high.y * (low.x * texture(form, vec2(from.x, to.y)) + high.x * texture(form, to));
}`;
/** As many drops a character runs in as it goes from one digit to the next. */
export const BEADS = 18;

const FAR = 1e9;
/** The squares of the distances to the nearest point of a row or column, in place (Felzenszwalb and Huttenlocher). */
function nearest(a: Float32Array, from: number, step: number, n: number, keep: Float32Array): void {
  const f = keep.subarray(0, n);
  const at = keep.subarray(n, 2 * n);
  const edge = keep.subarray(2 * n, 3 * n + 1);
  for (let i = 0; i < n; i++) f[i] = a[from + i * step] ?? 0;
  let k = 0;
  at[0] = 0;
  edge[0] = -FAR;
  edge[1] = FAR;
  const meets = (i: number, j: number): number =>
    ((f[i] ?? 0) + i * i - (f[j] ?? 0) - j * j) / (2 * i - 2 * j);
  for (let i = 1; i < n; i++) {
    let s = meets(i, at[k] ?? 0);
    while (s <= (edge[k] ?? 0)) s = meets(i, at[--k] ?? 0);
    at[++k] = i;
    edge[k] = s;
    edge[k + 1] = FAR;
  }
  k = 0;
  for (let i = 0; i < n; i++) {
    while ((edge[k + 1] ?? 0) < i) k++;
    const j = at[k] ?? 0;
    a[from + i * step] = (i - j) ** 2 + (f[j] ?? 0);
  }
}
/** How far each point is from the character's edge, below 0 outside it, in points. */
function depths(cover: Float32Array, w: number, h: number): Float32Array {
  const keep = new Float32Array(3 * Math.max(w, h) + 1);
  const to = (far: (c: number) => number): Float32Array => {
    const a = cover.map(far);
    for (let x = 0; x < w; x++) nearest(a, x, w, h, keep);
    for (let y = 0; y < h; y++) nearest(a, y * w, 1, w, keep);
    return a;
  };
  // A point half covered is on the edge.
  const outside = to((c) => (c <= 0 ? FAR : Math.max(0, 0.5 - c) ** 2));
  const inside = to((c) => (c >= 1 ? FAR : Math.max(0, c - 0.5) ** 2));
  return outside.map((d, i) => Math.sqrt(inside[i] ?? 0) - Math.sqrt(d));
}

/** The square of the height a liquid stands at, in points: twice as much is held as leaks out through the edge. */
function* pool(cover: Float32Array, w: number, h: number): Generator<undefined, Float32Array> {
  let small = new Float32Array(0);
  let [sw, sh] = [0, 0];
  // From coarse to fine, so that what is in the middle is there at once.
  for (const by of [4, 2, 1]) {
    const [cw, ch] = [Math.ceil(w / by), Math.ceil(h / by)];
    const u = new Float32Array(cw * ch);
    const holds = new Float32Array(cw * ch);
    for (let y = 1; y < ch - 1; y++)
      for (let x = 1; x < cw - 1; x++) {
        let sum = 0;
        for (let j = 0; j < by; j++)
          for (let i = 0; i < by; i++) sum += cover[(y * by + j) * w + x * by + i] ?? 0;
        const c = sum / (by * by);
        holds[y * cw + x] = 1 / (4 + 6 * by * by * (1 - c) ** 2);
        if (sw > 0) u[y * cw + x] = small[Math.min(sh - 1, y >> 1) * sw + Math.min(sw - 1, x >> 1)] ?? 0;
      }
    for (let turn = 0; turn < 44; turn++) {
      if (by === 1 && turn % 11 === 0) yield;
      for (let y = 1; y < ch - 1; y++)
        for (let at = y * cw + 1; at < y * cw + cw - 1; at++) {
          const all = (u[at - 1] ?? 0) + (u[at + 1] ?? 0) + (u[at - cw] ?? 0) + (u[at + cw] ?? 0);
          u[at] = (u[at] ?? 0) + 1.72 * ((all + 2 * by * by) * (holds[at] ?? 0) - (u[at] ?? 0));
        }
    }
    [small, sw, sh] = [u, cw, ch];
  }
  return small;
}

/** The same without its fine grain: `r` points round each, three plain means each way (near enough a bell). */
function softer(from: Float32Array, w: number, h: number, r: number): Float32Array {
  let a = from;
  for (let pass = 0; pass < 6; pass++) {
    const [step, far] = pass % 2 ? [w, h] : [1, w];
    const b = new Float32Array(a.length);
    for (let i = 0; i < a.length; i++) {
      const at = pass % 2 ? Math.floor(i / w) : i % w;
      let sum = 0;
      for (let k = -r; k <= r; k++) sum += a[i + Math.min(far - 1 - at, Math.max(-at, k)) * step] ?? 0;
      b[i] = sum / (2 * r + 1);
    }
    a = b;
  }
  return a;
}

/** Drops along the middle of the strokes, each as far from the others as can be. */
function beadsOf(deep: Float32Array, w: number, h: number): Float32Array {
  const middle: [x: number, y: number, r: number][] = [];
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const at = y * w + x;
      const d = deep[at] ?? 0;
      if (d < 0.02 * FINE) continue;
      const round = Math.max(deep[at - 1] ?? 0, deep[at + 1] ?? 0, deep[at - w] ?? 0, deep[at + w] ?? 0);
      if (d >= round) middle.push([x, y, d]);
    }
  const beads = new Float32Array(3 * BEADS);
  const far = middle.map(() => FAR);
  let next = 0;
  for (let i = 0; i < BEADS; i++) {
    const [x, y, r] = middle[next] ?? [w / 2, h / 2, 0];
    beads.set([(x + 0.5 - ROOM_AT) / FINE, (y + 0.5 - ROOM_AT) / FINE, r / FINE], 3 * i);
    let most = -1;
    middle.forEach(([mx, my], j) => {
      const d = Math.min(far[j] ?? 0, Math.hypot(mx - x, my - y));
      far[j] = d;
      if (d > most) [most, next] = [d, j];
    });
  }
  return beads;
}

/** A character's form, a few milliseconds of the work at a time: a page that makes it ahead goes on between them. */
function* made(f: ShowFrame, ch: string): Generator<undefined, Form> {
  const w = Math.round(acrossOf(ch) * FINE) + 2 * ROOM_AT;
  const h = FORM_H;
  // Written by the processor: read back from the chip, it would wait for all the chip has to do.
  const on = Object.assign(document.createElement('canvas'), { width: w, height: h });
  const ctx = on.getContext('2d', { willReadFrequently: true });
  const cover = new Float32Array(w * h);
  if (ctx) {
    ctx.font = fontOf(f, FINE);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#fff';
    ctx.fillText(ch, w / 2, h / 2 + FINE * 1.12 * 0.357);
    const { data } = ctx.getImageData(0, 0, w, h);
    for (let i = 0; i < cover.length; i++) cover[i] = (data[4 * i + 3] ?? 0) / 255;
  }
  yield;
  const deep = depths(cover, w, h);
  yield;
  // As a liquid takes it: its corners drawn round.
  const round = softer(cover, w, h, Math.round(0.024 * FINE)).map((v) =>
    Math.min(1, Math.max(0, (v - 0.5) * 9 + 0.5)),
  );
  const far = depths(round, w, h);
  yield;
  // Outside it goes on falling as it fell at the edge of a stroke of the usual width.
  const falls = (yield* pool(round, w, h)).map((v, i) => {
    const d = far[i] ?? 0;
    return (d > 0 ? v : v + 0.16 * FINE * d) / FINE ** 2;
  });
  yield;
  // Smooth from point to point, or its edge is seen to be made of them.
  const [u, cut] = [softer(falls, w, h, 1), softer(deep, w, h, 1)];
  yield;
  const at = new Float32Array(4 * w * h);
  const slope = (i: number, by: number): number => (((u[i + by] ?? 0) - (u[i - by] ?? 0)) / 2) * FINE;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = Math.min(h - 2, Math.max(1, y)) * w + Math.min(w - 2, Math.max(1, x));
      at.set([slope(i, 1), slope(i, w), u[i] ?? 0, (cut[i] ?? 0) / FINE], 4 * (y * w + x));
    }
  return { w, at, beads: beadsOf(deep, w, h) };
}

const forms = remembered<Form>(48);
/** A character's form in the look's font. */
export function formOf(f: ShowFrame, ch: string): Form {
  const name = `form ${f.font} ${ch}`;
  return forms(name, () => wholeOf(name, () => made(f, ch)));
}

const pairs = remembered<Float32Array>(120);
/** The drops of one character as they stand in another: which of its own each one runs to, by the shortest ways. */
export function runsTo(f: ShowFrame, from: string, to: string): Float32Array {
  return pairs(`${f.font} ${from} ${to}`, () => {
    const a = formOf(f, from).beads;
    const b = formOf(f, to).beads;
    const goes = Array.from({ length: BEADS }, (_, i) => i);
    const way = (i: number, j: number): number =>
      ((a[3 * i] ?? 0) - (b[3 * j] ?? 0)) ** 2 + ((a[3 * i + 1] ?? 0) - (b[3 * j + 1] ?? 0)) ** 2;
    for (let round = 0; round < 6; round++)
      for (let i = 0; i < BEADS; i++)
        for (let j = i + 1; j < BEADS; j++) {
          const [gi = 0, gj = 0] = [goes[i], goes[j]];
          if (way(i, gj) + way(j, gi) < way(i, gi) + way(j, gj)) [goes[i], goes[j]] = [gj, gi];
        }
    return Float32Array.from(goes.flatMap((j) => [b[3 * j] ?? 0, b[3 * j + 1] ?? 0, b[3 * j + 2] ?? 0]));
  });
}
