/**
 * The Max lower thirds' lights (alpha.28): light rendered in Blender (tools/lt-blender/) as alpha video clips, laid
 * over a choreography's live panel and words. Here only their timing, and where a light is at each moment, so the live
 * parts follow it; the clips themselves are the renderer's (render/lower-third/max/max-light.ts).
 *
 * Each the same as its build_<id>.py; src/renderer/src/render/max-light.test.ts holds the two to each other through
 * the timing.json the script writes beside its clips.
 */

export interface MaxLight {
  /**
   * Its clips' picture: a strip (1920 x 360) laid over its band, 2.4 times its height; or an emblem (480 x 480) set on
   * top of its band's start, clear of the words.
   */
  shape: 'strip' | 'emblem';
  /** Its in and out, at `fps`; its idle loop, at `loopFps`. */
  inMs: number;
  outMs: number;
  loopMs: number;
  fps: number;
  loopFps: number;
  /** How far across the band (0 to 1) its light is at p of its in, and of its out. */
  headIn(p: number): number;
  headOut(p: number): number;
}

const clamp01 = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x);
const win = (p: number, a: number, b: number) => clamp01((p - a) / (b - a));
const EASES = {
  out3: (x: number) => 1 - (1 - x) ** 3,
  in3: (x: number) => x ** 3,
  sine: (x: number) => 0.5 - 0.5 * Math.cos(Math.PI * x),
};

// The strip the light is drawn on: 19.2 units wide (the band's width); its head starts and ends 1.5 past each edge.
const HALF_W = 9.6;
const PAST = 1.5;
const across = (x: number) => clamp01((x + HALF_W) / (2 * HALF_W));

/** A light's head crossing the strip during a..b of the time, left to right (or back): lt_common.sweep_x. */
const sweep =
  (a: number, b: number, ease: keyof typeof EASES, back = false) =>
  (p: number): number => {
    const w = EASES[ease](win(p, a, b));
    return across(back ? HALF_W + PAST - 2 * (HALF_W + PAST) * w : -HALF_W - PAST + 2 * (HALF_W + PAST) * w);
  };

/** M1: a streak of warm light along the band's top edge (build_golden_streak.py). */
const GOLDEN_STREAK: MaxLight = {
  shape: 'strip',
  inMs: 800,
  outMs: 500,
  loopMs: 5000,
  fps: 60,
  loopFps: 30,
  headIn: sweep(0.05, 0.75, 'out3'),
  headOut: sweep(0, 0.85, 'in3', true),
};

/** M2: a glossy ribbon's curling edge unfurls the band; a highlight glides along it while up (build_glass_ribbon.py). */
const GLASS_RIBBON: MaxLight = {
  shape: 'strip',
  inMs: 900,
  outMs: 550,
  loopMs: 6000,
  fps: 60,
  loopFps: 30,
  headIn: sweep(0.05, 0.7, 'out3'),
  headOut: sweep(0, 0.85, 'in3', true),
};

/** M3: warm embers swirl in and gather into the band's lower edge; a few rise while up (build_ember_gather.py). */
const EMBER_GATHER: MaxLight = {
  shape: 'strip',
  inMs: 1000,
  outMs: 600,
  loopMs: 5000,
  fps: 60,
  loopFps: 30,
  headIn: sweep(0.15, 0.8, 'sine'),
  headOut: sweep(0, 0.8, 'in3', true),
};

/** M6: soft shafts of light sweep across the band; they drift slowly while up (build_light_rays.py). */
const LIGHT_RAYS: MaxLight = {
  shape: 'strip',
  inMs: 900,
  outMs: 550,
  loopMs: 6000,
  fps: 60,
  loopFps: 30,
  headIn: sweep(0.05, 0.75, 'out3'),
  headOut: sweep(0, 0.85, 'in3', true),
};

/** M4 (devotional): a stylised diya whose flame kindles, the panel extending from it. Its film is gone: only this movement is played. */
const DIYA_FLAME: MaxLight = {
  shape: 'emblem',
  inMs: 1000,
  outMs: 700,
  loopMs: 4000,
  fps: 60,
  loopFps: 30,
  headIn: sweep(0.3, 0.9, 'out3'),
  headOut: sweep(0, 0.6, 'in3', true),
};

/** M5 (devotional): a gold lotus whose petals open, the panel extending from it. Its film is gone: only this movement is played. */
const GOLDEN_LOTUS: MaxLight = {
  shape: 'emblem',
  inMs: 1000,
  outMs: 700,
  loopMs: 5000,
  fps: 60,
  loopFps: 30,
  headIn: sweep(0.35, 0.9, 'out3'),
  headOut: sweep(0, 0.6, 'in3', true),
};

export const MAX_LIGHTS = {
  'golden-streak': GOLDEN_STREAK,
  'glass-ribbon': GLASS_RIBBON,
  'ember-gather': EMBER_GATHER,
  'light-rays': LIGHT_RAYS,
  'diya-flame': DIYA_FLAME,
  'golden-lotus': GOLDEN_LOTUS,
} as const satisfies Record<string, MaxLight>;

export type MaxLightId = keyof typeof MAX_LIGHTS;
export const MAX_LIGHT_IDS = Object.keys(MAX_LIGHTS) as readonly MaxLightId[];
