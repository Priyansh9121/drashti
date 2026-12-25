import type { BackgroundColours, BackgroundKind } from '../../../../shared/wallpapers/made-backgrounds';
import { cloth } from './cloth';
import { STEPS, tablesOf } from './colours';
import { drawn } from './drawn';
import { light } from './light';
import { clamp, ease, randomFrom } from './noise';
import { pictures } from './pictures';
import { rest } from './rest';

/*
 * The backgrounds Drashti paints (alpha.31): a pure function of which one, its colours and its number, so the small tile,
 * the sample and the hall's 4K picture are the same painting, and a test can look at it. It is worked out here, pixel by
 * pixel, not by the graphics chip: that one draws the hall's screens, and a heavy job of ours would make them wait
 * (and a computer without a good one gets the same picture). A worker does it (paint-worker.ts), so no window waits.
 *
 * Each kind says for every pixel how high on its colours' row it is, and how much of the second light is there
 * (colours.ts). Lengths are in units of 1/1080 of the picture's height, so it is the same at every size.
 */

/** A picture to paint from: how light and how warm it is, place by place (0 to 1). */
export interface Source {
  width: number;
  height: number;
  light: Float32Array;
  warm: Float32Array;
}

export interface Ask {
  kind: BackgroundKind;
  colours: BackgroundColours;
  seed: number;
  width: number;
  height: number;
  /** For those made from a picture: the library's; left out, one of our own. */
  source?: Source;
}

export interface Stage {
  readonly width: number;
  readonly height: number;
  /** Pixels to a unit. */
  readonly k: number;
  readonly seed: number;
  /**
   * The next chance. What the eye knows a picture by (which corner, which way) is asked for before anything there is
   * more of in a larger picture, or its tile would show another one than the hall gets.
   */
  readonly next: () => number;
  /** 1 where marks are lighter than their ground, -1 where they are darker (Ivory). */
  readonly ink: 1 | -1;
  readonly source: Source | null;
  /** How much of the work before the first row is done, 0 to 1. */
  readonly tell: (part: number) => void;
}

/** One row of the picture: its heights on the colours' row, and its second light. */
export type Row = (y: number, own: Float32Array, second: Float32Array) => void;
export type Painter = (stage: Stage) => Row;

const PAINTERS: Record<BackgroundKind, Painter> = { ...cloth, ...light, ...drawn, ...pictures };

/**
 * Where words stand: 1 over the middle 60 % each way, falling to 0 towards the edge along a soft round-cornered shape.
 * What shines (a sun, the white of a cloud) gives way only close to the words, or it would be a dull sun.
 */
const PLACES = 1024;
const falling = (power: number, from: number, to: number) => ({
  /** How far out a row or a column is: 0 in the middle, 1 at the edge, to that power. */
  out: (count: number) =>
    Float32Array.from({ length: count }, (_, i) => (((i + 0.5) / count) * 2 - 1) ** power),
  words: Float32Array.from({ length: PLACES * 2 + 1 }, (_, i) => ease(to, from, (i / PLACES) ** (1 / power))),
});
const GROUND = falling(4, 0.72, 0.99);
const LIGHTS = falling(8, 0.66, 0.82);
const SHINES = Float32Array.from({ length: STEPS }, (_, i) => ease(0.68, 0.86, i / (STEPS - 1)));

/** A last touch of even noise under one step of colour, so a slow dark sweep shows no bands on a projector. */
const SPECK = 128;
function specks(seed: number): Float32Array {
  const next = randomFrom(seed);
  return Float32Array.from({ length: SPECK * SPECK }, () => next() + next() - 0.5);
}

export function paint(
  ask: Ask,
  tell: (part: number) => void = () => undefined,
): Uint8ClampedArray<ArrayBuffer> {
  const { width, height, colours, seed, kind } = ask;
  const tables = tablesOf(colours);
  const row = PAINTERS[kind]({
    width,
    height,
    // A portrait or a square screen by its width, or its flowers would fill it.
    k: Math.min(height / 1080, width / 1440),
    seed,
    next: randomFrom(seed),
    ink: tables.words === 'light' ? 1 : -1,
    source: ask.source ?? null,
    tell: (part) => tell(part * 0.5),
  });
  const out = new Uint8ClampedArray(width * height * 4);
  const own = new Float32Array(width);
  const second = new Float32Array(width);
  const [across, across2] = [GROUND.out(width), LIGHTS.out(width)];
  const [downs, downs2] = [GROUND.out(height), LIGHTS.out(height)];
  // A picture of the library may be bright all over: nothing in it is a light.
  const lights = ask.source ? 0 : 1;
  const speck = specks(seed);
  const top = STEPS - 1;
  const dusk = tables.words === 'light' ? 0.32 : 0;
  const { own: a, ownMiddle: am, second: b, secondMiddle: bm } = tables;
  for (let y = 0, o = 0; y < height; y++) {
    if ((y & 63) === 0) tell(0.5 + (y / height) * 0.5);
    rest();
    second.fill(0);
    row(y, own, second);
    const down = downs[y] ?? 0;
    const down2 = downs2[y] ?? 0;
    const speckRow = (y & (SPECK - 1)) * SPECK;
    for (let x = 0; x < width; x++, o += 4) {
      const step = (clamp(own[x] ?? 0) * top + 0.5) | 0;
      const i = step * 3;
      let words = GROUND.words[(((across[x] ?? 0) + down) * PLACES) | 0] ?? 0;
      const shines = (SHINES[step] ?? 0) * lights;
      if (shines > 0 && words > 0)
        words += ((LIGHTS.words[(((across2[x] ?? 0) + down2) * PLACES) | 0] ?? 0) - words) * shines;
      const free = 1 - words;
      let r = (a[i] ?? 0) * free + (am[i] ?? 0) * words;
      let g = (a[i + 1] ?? 0) * free + (am[i + 1] ?? 0) * words;
      let bl = (a[i + 2] ?? 0) * free + (am[i + 2] ?? 0) * words;
      const w = second[x] ?? 0;
      if (w > 0) {
        const share = w > 1 ? 1 : w;
        // A little darker half-way: blue and gold would else meet in a dull grey.
        const rest = (1 - share) * (1 - dusk * share);
        const more = share * (1 - dusk * (1 - share));
        r = r * rest + ((b[i] ?? 0) * free + (bm[i] ?? 0) * words) * more;
        g = g * rest + ((b[i + 1] ?? 0) * free + (bm[i + 1] ?? 0) * words) * more;
        bl = bl * rest + ((b[i + 2] ?? 0) * free + (bm[i + 2] ?? 0) * words) * more;
      }
      const s = speck[speckRow + (x & (SPECK - 1))] ?? 0;
      out[o] = r + s;
      out[o + 1] = g + s;
      out[o + 2] = bl + s;
      out[o + 3] = 255;
    }
  }
  tell(1);
  return out;
}
