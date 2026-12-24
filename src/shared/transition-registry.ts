import { leastTime } from './big-moments30';
import type { Transition } from './model';
import {
  isPhase2Transition,
  PHASE2_TRANSITIONS,
  PHASE2_TRANSITION_KINDS,
  PHASE2_TRANSITION_NAMES,
  type Phase2TransitionKind,
} from './phase2-transition-registry';

/** Stored identifiers are additive: the first ten keep their original names and frame contracts. */
export const LEGACY_TRANSITION_KINDS = [
  'cut',
  'dissolve',
  'fade-black',
  'slide',
  'zoom',
  'wipe',
  'push',
  'zoom-dissolve',
  'lines',
  'words',
] as const;

export const ADDED_TRANSITION_KINDS = [
  'focus-pull',
  'line-cascade',
  'word-rise',
  'refrain-hold',
  'iris',
  'doors',
  'light-sweep',
  'push-in',
  'pull-out',
  'crane-up',
  'parallax-truck',
  'whip-pan',
  'orbit',
  'dolly-zoom',
  'speed-line-wipe',
  'crash-zoom',
  'impact-cut',
] as const;

export const TRANSITION_KINDS = [
  ...LEGACY_TRANSITION_KINDS,
  ...ADDED_TRANSITION_KINDS,
  ...PHASE2_TRANSITION_KINDS,
] as const;
export type TransitionKind = (typeof TRANSITION_KINDS)[number];
export type AddedTransitionKind = (typeof ADDED_TRANSITION_KINDS)[number] | Phase2TransitionKind;

export const TRANSITION_NAMES: Record<TransitionKind, string> = {
  cut: 'Cut',
  dissolve: 'Fade',
  'fade-black': 'Fade through black',
  slide: 'Slide',
  zoom: 'Slow zoom',
  wipe: 'Wipe',
  push: 'Push',
  'zoom-dissolve': 'Zoom',
  lines: 'Line by line',
  words: 'Word by word',
  'focus-pull': 'Focus pull',
  'line-cascade': 'Line cascade',
  'word-rise': 'Word rise',
  'refrain-hold': 'Refrain hold',
  iris: 'Iris',
  doors: 'Doors (Dwaar)',
  'light-sweep': 'Light sweep',
  'push-in': 'Push-in',
  'pull-out': 'Pull-out',
  'crane-up': 'Crane up',
  'parallax-truck': 'Parallax truck',
  'whip-pan': 'Whip pan',
  orbit: 'Orbit (2.5D)',
  'dolly-zoom': 'Dolly zoom (vertigo)',
  'speed-line-wipe': 'Speed-line wipe',
  'crash-zoom': 'Crash zoom',
  'impact-cut': 'Impact cut',
  ...PHASE2_TRANSITION_NAMES,
};

/** Catalogue order and its default pace; a slide may retain a different saved duration. */
const catalogue = [
  ['dissolve', 500],
  ['focus-pull', 700],
  ['line-cascade', 620],
  ['word-rise', 900],
  ['refrain-hold', 670],
  ['iris', 700],
  ['doors', 880],
  ['light-sweep', 900],
  ['push-in', 780],
  ['pull-out', 760],
  ['crane-up', 960],
  ['parallax-truck', 820],
  ['whip-pan', 620],
  ['orbit', 880],
  ['dolly-zoom', 1050],
  ['speed-line-wipe', 630],
  ['crash-zoom', 420],
  ['impact-cut', 300],
] as const satisfies readonly (readonly [TransitionKind, number])[];

export const CATALOGUE_TRANSITIONS = [
  ...catalogue.map(([kind, durationMs], index) => ({
    number: index + 1,
    kind,
    name: TRANSITION_NAMES[kind],
    durationMs,
  })),
  ...PHASE2_TRANSITIONS.map((item, index) => ({
    number: catalogue.length + index + 1,
    kind: item.kind,
    name: item.name,
    durationMs: item.durationMs,
  })),
];

/**
 * Each throws a light of its own over the picture, a photo too, at every press (a white pulse over the whole screen, or
 * Soft flare's glow in the middle), so four quick presses of Next would flash four times in a second. WCAG 2.3.1 allows
 * three (chosen-plays31.test.ts measures them).
 */
export const FLASH_FADES31: readonly TransitionKind[] = ['crash-zoom', 'impact-cut', 'soft-flare'];

/**
 * The WebGL and 3D changes (alpha.29's). LIVE in the operator window makes no such drawing, so it would show a Fade while
 * the hall played them, and LIVE shows what the hall shows (the lead, 23 Dec); the three longest of all are among them.
 */
export const CHIP_FADES31: readonly TransitionKind[] = PHASE2_TRANSITIONS.filter(
  (item) => 'shader' in item || 'scene' in item,
).map((item) => item.kind);

/**
 * Changes that stay a Fade on the hall's screens though they can be chosen (alpha.31). One taken out of these lists
 * plays wherever it is chosen.
 */
export const HELD_FADES31: readonly TransitionKind[] = [...FLASH_FADES31, ...CHIP_FADES31];

const MOVES: readonly TransitionKind[] = [
  'wipe',
  'push',
  'zoom-dissolve',
  ...ADDED_TRANSITION_KINDS,
  ...PHASE2_TRANSITIONS.filter((item) => item.tier !== 'standard' && !('calmSafe' in item)).map(
    (item) => item.kind,
  ),
];

/**
 * The changes that move a slide's words and shapes, never its picture. Until alpha.31 they played on Bold screens only,
 * and every screen is Calm: now each plays where a volunteer chose it (render/catalogue-motion.ts playsAsChosen31). The
 * Standard tier, the Big moments and Curved reveal have rules of their own, and none of these is ever a default.
 */
export const WORD_MOVES31: readonly TransitionKind[] = MOVES.filter((kind) => !HELD_FADES31.includes(kind));

export const isAddedTransition = (kind: TransitionKind): kind is AddedTransitionKind =>
  (ADDED_TRANSITION_KINDS as readonly TransitionKind[]).includes(kind) || isPhase2Transition(kind);

/**
 * How a slide put up at `at` comes on, over the one `before` it. Next pressed again while a change still runs, Through
 * the universes is a plain Fade: a volunteer who presses quickly wants the slide, and dark space between bright slides
 * four times a second would flash. It has its least time from here on. The engine says it, so every screen, node and
 * stream shows the same.
 */
export function asPressed(
  chosen: Transition | undefined,
  at: number,
  before: { shownAt: number; transition?: Transition } | null,
): Transition | undefined {
  if (chosen?.kind !== 'universes') return chosen;
  const since = before?.transition ? at - before.shownAt : -1;
  if (before?.transition && since >= 0 && since < before.transition.durationMs)
    return { kind: 'dissolve', durationMs: 500 };
  const least = leastTime(chosen.kind, 0);
  return chosen.durationMs >= least ? chosen : { ...chosen, durationMs: least };
}
