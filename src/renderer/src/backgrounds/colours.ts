import type { BackgroundColours } from '../../../shared/made-backgrounds';
import { clamp, ease, mix } from './noise';

/*
 * The colours of the made backgrounds. Each family is two rows of colours from its darkest to its brightest: its own,
 * and a second light that some of them let in (gold in the blue, say). A background is painted as a height on that row
 * (0 to 1) and how much of the second light is there; only here does it become colours, so all of them keep the family.
 *
 * Words stand on them. In the middle the ground is never brighter than white words can be read on at 7:1 (or, on Ivory,
 * darker than dark words can): the row is pressed together under that line there, never cut off. Only its far end, which
 * the painters keep for fine lines and glints, may shine through.
 */

interface Family {
  own: readonly string[];
  second: readonly string[];
  /** What is written on it. */
  words: 'light' | 'dark';
}

const WARM = ['#180a02', '#5a2807', '#b45c11', '#f4ae47', '#fff0cd'] as const;
const EMBER = ['#2c0c00', '#8a3604', '#cb5d08', '#ffa52c', '#ffe9c0'] as const;

const FAMILIES: Record<BackgroundColours, Family> = {
  blue: { own: ['#030a1e', '#0b2a68', '#1d52ad', '#65a0e6', '#e0eeff'], second: WARM, words: 'light' },
  // Nine, so that the way from night blue to gold goes by slate and not by mauve.
  evening: {
    own: ['#050a1f', '#0c1a40', '#16295a', '#3d424c', '#78502a', '#a86a26', '#e0943a', '#f6c077', '#ffeac4'],
    second: WARM,
    words: 'light',
  },
  saffron: {
    own: ['#2b0d00', '#782c03', '#ad4a08', '#f59c26', '#ffeac0'],
    second: EMBER,
    words: 'light',
  },
  red: { own: ['#2a0601', '#821f07', '#b9390e', '#f07a33', '#ffdfb4'], second: EMBER, words: 'light' },
  gold: {
    own: ['#1c0f03', '#5b390c', '#97631d', '#e4b252', '#fff3d2'],
    second: ['#200c02', '#6f3208', '#b86518', '#f7b25a', '#fff0d0'],
    words: 'light',
  },
  charcoal: { own: ['#0b0a09', '#292623', '#4e4a45', '#a19a91', '#f5f2ec'], second: WARM, words: 'light' },
  ivory: {
    own: ['#6b5230', '#cdba94', '#e9dec9', '#f0e7d6', '#f5eee1', '#f8f3e9', '#fbf7ef', '#fdfbf6', '#ffffff'],
    second: ['#8a5d17', '#dcb263', '#f0d9a6', '#faecce', '#fffbef'],
    words: 'dark',
  },
  meadow: {
    own: ['#0e0f03', '#38340b', '#6b5d18', '#c4a748', '#f8eec4'],
    second: ['#1a0f02', '#63420a', '#b07a18', '#f3bf52', '#fff3d0'],
    words: 'light',
  },
  day: { own: ['#0a2148', '#154a8f', '#2f78c2', '#a3cdf0', '#ffffff'], second: WARM, words: 'light' },
};

export const wordsOn = (colours: BackgroundColours): 'light' | 'dark' => FAMILIES[colours].words;

/** What is written in: white, or the dark ink. */
export const WORDS = { light: '#ffffff', dark: '#15171c' } as const;

const toLight = (v: number): number => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toScreen = (v: number): number => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

/** How bright a colour (0 to 255 each) is to the eye, 0 to 1, as the contrast rule counts it. */
export function brightness(r: number, g: number, b: number): number {
  return 0.2126 * toLight(r / 255) + 0.7152 * toLight(g / 255) + 0.0722 * toLight(b / 255);
}

/** A colour as the eye spaces them (OKLab), so the steps between two of them are even. */
function toEye(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.slice(1), 16);
  const r = toLight((n >> 16) / 255);
  const g = toLight(((n >> 8) & 255) / 255);
  const b = toLight((n & 255) / 255);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

function fromEye(L: number, A: number, B: number): [number, number, number] {
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  const out = (v: number) => clamp(toScreen(clamp(v))) * 255;
  return [
    out(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    out(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    out(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ];
}

export const STEPS = 2048;

/** A family's row as a table: three numbers (0 to 255) for each of STEPS heights. */
function table(row: Family['own']): Float32Array {
  const eye = row.map(toEye);
  const last = row.length - 1;
  const out = new Float32Array(STEPS * 3);
  const get = (i: number, c: number) => eye[clamp(i, 0, last)]?.[c] ?? 0;
  for (let i = 0; i < STEPS; i++) {
    const at = (i / (STEPS - 1)) * last;
    const j = Math.min(last - 1, Math.floor(at));
    const f = at - j;
    // A curve through them, so no band shows where one pair of colours gives way to the next.
    const lane = (c: number) => {
      const p = get(j, c);
      const q = get(j + 1, c);
      const a = (q - get(j - 1, c)) / (j === 0 ? 1 : 2);
      const b = (get(j + 2, c) - p) / (j === last - 1 ? 1 : 2);
      const f2 = f * f;
      const f3 = f2 * f;
      return p * (2 * f3 - 3 * f2 + 1) + a * (f3 - 2 * f2 + f) + q * (3 * f2 - 2 * f3) + b * (f3 - f2);
    };
    out.set(fromEye(lane(0), lane(1), lane(2)), i * 3);
  }
  return out;
}

/** White words at 7:1 need a ground no brighter than this (a little under it, for what a JPEG adds). */
const BRIGHTEST = 1.05 / 7 - 0.05 - 0.006;
/** Dark words at 7:1 need one no darker than this. */
const DARKEST = 7 * (brightness(0x15, 0x17, 0x1c) + 0.05) - 0.05 + 0.01;

const brightnessAt = (t: Float32Array, i: number): number =>
  brightness(t[i * 3] ?? 0, t[i * 3 + 1] ?? 0, t[i * 3 + 2] ?? 0);

/**
 * The same table with every height pressed to the side of the line words need; `glints`: but for the very brightest,
 * which are few in what is drawn here and may be the whole of a picture of the library's.
 */
function underWords(free: Float32Array, words: Family['words'], glints: boolean): Float32Array {
  const out = new Float32Array(free.length);
  let edge = 0;
  if (words === 'light') {
    edge = STEPS - 1;
    while (edge > 0 && brightnessAt(free, edge) > BRIGHTEST) edge--;
  } else while (edge < STEPS - 1 && brightnessAt(free, edge) < DARKEST) edge++;
  // Straight until near the line, then ever closer to it: what is painted there keeps its shape.
  const knee = words === 'light' ? edge * 0.72 : mix(edge, STEPS - 1, 0.28);
  for (let i = 0; i < STEPS; i++) {
    const past = words === 'light' ? i - knee : knee - i;
    const room = Math.abs(edge - knee);
    const j =
      past <= 0 || room === 0
        ? i
        : words === 'light'
          ? knee + room * (1 - Math.exp(-past / room))
          : knee - room * (1 - Math.exp(-past / room));
    const at = i / (STEPS - 1);
    const shines = glints && words === 'light' ? ease(0.7, 0.92, at) * 0.8 : 0;
    const k = clamp(Math.round(mix(j, i, shines)), 0, STEPS - 1) * 3;
    out[i * 3] = free[k] ?? 0;
    out[i * 3 + 1] = free[k + 1] ?? 0;
    out[i * 3 + 2] = free[k + 2] ?? 0;
  }
  return out;
}

export interface Tables {
  words: 'light' | 'dark';
  own: Float32Array;
  second: Float32Array;
  /** The same two where words stand. */
  ownMiddle: Float32Array;
  secondMiddle: Float32Array;
}

const made = new Map<string, Tables>();

export function tablesOf(colours: BackgroundColours, glints: boolean): Tables {
  const key = `${colours} ${String(glints)}`;
  const have = made.get(key);
  if (have) return have;
  const { own, second, words } = FAMILIES[colours];
  const a = table(own);
  const b = table(second);
  const tables = {
    words,
    own: a,
    second: b,
    ownMiddle: underWords(a, words, glints),
    secondMiddle: underWords(b, words, glints),
  };
  made.set(key, tables);
  return tables;
}

/** A few colours of a family, dark to bright, for its button. */
export function swatch(colours: BackgroundColours): string[] {
  const { own, second } = FAMILIES[colours];
  const mid = (own.length - 1) / 2;
  return [own[mid / 2], own[mid], second[3]].filter((c) => c !== undefined);
}
