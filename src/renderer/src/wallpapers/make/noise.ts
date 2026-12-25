/*
 * What the made backgrounds are drawn with (wallpapers/make/paint.ts): numbers that come out alike for a seed on every
 * computer, soft noise, and fields worked out coarsely and drawn smooth. No canvas and no clock in here, so a picture is
 * the same in a test, in its small tile and at the hall's size.
 */

import { rest } from './rest';

/** Numbers from 0 to 1, the same row of them for the same seed. */
export function randomFrom(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Which way round a picture stands: by turns, so that the next seed's is plainly another one. */
export const turned = (seed: number): boolean => (seed & 1) === 1;

/** One number from 0 to 1 for a place on a grid. */
export function chance(x: number, y: number, seed: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  h = Math.imul(h ^ (h >>> 16), 1597334677);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

export const clamp = (v: number, lo = 0, hi = 1): number => (v < lo ? lo : v > hi ? hi : v);
/** The distance (Math.hypot is ten times as slow, and is asked for every pixel). */
export const far = (x: number, y: number): number => Math.sqrt(x * x + y * y);
export const mix = (a: number, b: number, k: number): number => a + (b - a) * k;
/** 0 below `lo`, 1 above `hi`, eased between (either way round). */
export function ease(lo: number, hi: number, v: number): number {
  const k = clamp((v - lo) / (hi - lo));
  return k * k * (3 - 2 * k);
}

export type Noise = (x: number, y: number) => number;

/** Smooth noise, about -1 to 1, one bump to a unit. */
export function softNoise(seed: number): Noise {
  const next = randomFrom(seed ^ 0x51ed27);
  const order = new Uint8Array(512);
  for (let i = 0; i < 256; i++) order[i] = i;
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    const was = order[i] ?? 0;
    order[i] = order[j] ?? 0;
    order[j] = was;
  }
  order.copyWithin(256, 0, 256);
  const gx = new Float64Array(256);
  const gy = new Float64Array(256);
  for (let i = 0; i < 256; i++) {
    const turn = (i / 256) * Math.PI * 2;
    gx[i] = Math.cos(turn) * 1.5;
    gy[i] = Math.sin(turn) * 1.5;
  }
  return (x, y) => {
    const fx = Math.floor(x);
    const fy = Math.floor(y);
    const dx = x - fx;
    const dy = y - fy;
    const ix = fx & 255;
    const iy = fy & 255;
    const a = (order[ix] ?? 0) + iy;
    const b = (order[ix + 1] ?? 0) + iy;
    const aa = order[a] ?? 0;
    const ba = order[b] ?? 0;
    const ab = order[a + 1] ?? 0;
    const bb = order[b + 1] ?? 0;
    const u = dx * dx * dx * (dx * (dx * 6 - 15) + 10);
    const v = dy * dy * dy * (dy * (dy * 6 - 15) + 10);
    const top = (gx[aa] ?? 0) * dx + (gy[aa] ?? 0) * dy;
    const top2 = (gx[ba] ?? 0) * (dx - 1) + (gy[ba] ?? 0) * dy;
    const low = (gx[ab] ?? 0) * dx + (gy[ab] ?? 0) * (dy - 1);
    const low2 = (gx[bb] ?? 0) * (dx - 1) + (gy[bb] ?? 0) * (dy - 1);
    const p = top + (top2 - top) * u;
    return p + (low + (low2 - low) * u - p) * v;
  };
}

/** Noise in `octaves` sizes, each half as large and `fall` as strong as the last; about -1 to 1. */
export function layered(noise: Noise, octaves: number, fall = 0.5): Noise {
  let whole = 0;
  for (let i = 0, a = 1; i < octaves; i++, a *= fall) whole += a;
  return (x, y) => {
    let sum = 0;
    let a = 1 / whole;
    for (let i = 0; i < octaves; i++) {
      sum += noise(x, y) * a;
      // Turned a little each time, so the grid it stands on is never seen.
      const nx = x * 1.616 - y * 1.212 + 17.3;
      y = x * 1.212 + y * 1.616 + 9.1;
      x = nx;
      a *= fall;
    }
    return sum;
  };
}

/**
 * Values worked out at every `cell` pixels and drawn smooth between them (a quadratic spline: no facets, no steps).
 * `row` fills a whole row of the picture.
 */
export class Field {
  readonly columns: number;
  readonly rows: number;
  readonly values: Float32Array;
  private readonly line: Float32Array;

  constructor(
    readonly width: number,
    readonly height: number,
    readonly cell: number,
    at?: (x: number, y: number) => number,
  ) {
    this.columns = Math.ceil(width / cell) + 3;
    this.rows = Math.ceil(height / cell) + 3;
    this.values = new Float32Array(this.columns * this.rows);
    this.line = new Float32Array(this.columns);
    if (!at) return;
    for (let j = 0, i = 0; j < this.rows; j++) {
      rest();
      for (let c = 0; c < this.columns; c++, i++) this.values[i] = at(this.across(c), this.down(j));
    }
  }

  /** The picture's place a column and a row of values stand at. */
  across(column: number): number {
    return (column - 0.5) * this.cell;
  }
  down(row: number): number {
    return (row - 0.5) * this.cell;
  }

  /** One row of the picture, at any height in it (the edges held beyond it). */
  row(y: number, out: Float32Array): void {
    const { columns, values, line, cell } = this;
    const at = clamp(y / cell, 0, this.rows - 3.001);
    const j = Math.floor(at);
    const f = at - j;
    const a = 0.5 * (1 - f) * (1 - f);
    const c = 0.5 * f * f;
    const b = 1 - a - c;
    const top = j * columns;
    for (let i = 0; i < columns; i++)
      line[i] =
        (values[top + i] ?? 0) * a +
        (values[top + columns + i] ?? 0) * b +
        (values[top + columns * 2 + i] ?? 0) * c;
    const step = 1 / cell;
    let column = 0;
    let part = 0;
    for (let x = 0; x < out.length; x++) {
      const p = 0.5 * (1 - part) * (1 - part);
      const q = 0.5 * part * part;
      out[x] = (line[column] ?? 0) * p + (line[column + 1] ?? 0) * (1 - p - q) + (line[column + 2] ?? 0) * q;
      part += step;
      if (part >= 1) {
        part -= 1;
        if (column < columns - 3) column++;
      }
    }
  }
}

/** A row's value between two of its pixels, held at its ends. */
export function between(row: Float32Array, x: number): number {
  const last = row.length - 1;
  if (x <= 0) return row[0] ?? 0;
  if (x >= last) return row[last] ?? 0;
  const i = x | 0;
  return (row[i] ?? 0) + ((row[i + 1] ?? 0) - (row[i] ?? 0)) * (x - i);
}

/** Fine even grain in a square that repeats (its side a power of two): about -1 to 1, `size` pixels to a grain. */
export function grainOf(seed: number, size: number): { side: number; values: Float32Array } {
  const side = 512;
  const next = randomFrom(seed ^ 0x2f6e2b1);
  const raw = new Float32Array(side * side);
  for (let i = 0; i < raw.length; i++) raw[i] = next() + next() + next() - 1.5;
  const reach = Math.max(0, Math.min(3, (size - 1) / 2 + 0.35));
  const soft = (from: Float32Array, dx: number, dy: number) => {
    const to = new Float32Array(from.length);
    const near = Math.ceil(reach);
    let whole = 0;
    const share: number[] = [];
    for (let i = -near; i <= near; i++) {
      const s = Math.max(0, 1 - Math.abs(i) / (reach + 0.5));
      share.push(s);
      whole += s * s;
    }
    const even = 1 / Math.sqrt(whole);
    for (let y = 0; y < side; y++) {
      rest();
      for (let x = 0; x < side; x++) {
        let sum = 0;
        for (let i = -near; i <= near; i++)
          sum +=
            (from[((y + i * dy + side) & (side - 1)) * side + ((x + i * dx + side) & (side - 1))] ?? 0) *
            (share[i + near] ?? 0);
        to[y * side + x] = sum * even;
      }
    }
    return to;
  };
  return { side, values: reach < 0.51 ? raw : soft(soft(raw, 1, 0), 0, 1) };
}
