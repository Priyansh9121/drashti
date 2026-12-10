/**
 * The Max lower thirds' lights (alpha.28): light rendered in Blender (tools/lt-blender/) as alpha video clips, laid
 * over a choreography's live panel and words. Here only their timing, and where a light is at each moment, so the live
 * parts follow it; the clips themselves are the renderer's (render/max-light.ts).
 *
 * Each the same as its build_<id>.py; src/renderer/src/render/max-light.test.ts holds the two to each other through
 * the timing.json the script writes beside its clips.
 */

export interface MaxLight {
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
const out3 = (x: number) => 1 - (1 - x) ** 3;
const in3 = (x: number) => x ** 3;

// The strip the light is drawn on: 19.2 units wide (the band's width); its head starts and ends 1.5 past each edge.
const HALF_W = 9.6;
const PAST = 1.5;
const across = (x: number) => clamp01((x + HALF_W) / (2 * HALF_W));

/** M1: a streak of warm light along the band's top edge (build_golden_streak.py). */
const GOLDEN_STREAK: MaxLight = {
  inMs: 800,
  outMs: 500,
  loopMs: 5000,
  fps: 60,
  loopFps: 30,
  headIn: (p) => across(-HALF_W - PAST + 2 * (HALF_W + PAST) * out3(win(p, 0.05, 0.75))),
  headOut: (p) => across(HALF_W + PAST - 2 * (HALF_W + PAST) * in3(win(p, 0, 0.85))),
};

export const MAX_LIGHTS = {
  'golden-streak': GOLDEN_STREAK,
} as const satisfies Record<string, MaxLight>;

export type MaxLightId = keyof typeof MAX_LIGHTS;
export const MAX_LIGHT_IDS = Object.keys(MAX_LIGHTS) as readonly MaxLightId[];
