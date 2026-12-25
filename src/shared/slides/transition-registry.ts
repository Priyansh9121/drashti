import { leastTime } from '../wallpapers/big-moments';
import { isDeckNativeTransition } from '../decks/deck-transition';
import { isHallMove } from './hall-moves';
import type { Transition } from './model';
import {
  isPhase2Transition,
  phase2Length,
  PHASE2_TRANSITIONS,
  PHASE2_TRANSITION_KINDS,
  PHASE2_TRANSITION_NAMES,
  type Phase2TransitionKind,
} from '../decks/phase2-transition-registry';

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
 * The seven WebGL changes the hall's graphics chip draws (alpha.29's). LIVE in the operator window makes no such
 * drawing: there the next slide comes with a plain Fade, as in a Big moment, while the hall plays the change itself and
 * never waits for LIVE. Until 25 Dec they were held to that Fade in the hall too, so that LIVE showed what it showed.
 */
export const CHIP_MOVES: readonly TransitionKind[] = PHASE2_TRANSITIONS.filter(
  (item) => 'shader' in item,
).map((item) => item.kind);

/**
 * The changes that move a slide's words and shapes, never its picture. Until alpha.31 they played on Bold screens only,
 * and every screen is Calm: now each plays where a volunteer chose it (render/transition/catalogue-motion.ts playsAsChosen31). The
 * Standard tier, the Big moments, "Water, glass and light" and Curved reveal have rules of their own, and none of these
 * is ever a default.
 */
export const WORD_MOVES31: readonly TransitionKind[] = [
  'wipe',
  'push',
  'zoom-dissolve',
  ...ADDED_TRANSITION_KINDS,
  ...PHASE2_TRANSITIONS.filter((item) => item.tier !== 'standard' && !('calmSafe' in item)).map(
    (item) => item.kind,
  ),
];

export const isAddedTransition = (kind: TransitionKind): kind is AddedTransitionKind =>
  (ADDED_TRANSITION_KINDS as readonly TransitionKind[]).includes(kind) || isPhase2Transition(kind);

/** The longest a change runs that plays because it was chosen (the lead, 23 Dec: nothing over about a second). */
export const LONGEST_CHOSEN_MS31 = 1100;
/** How long such a change is drawn, whatever it was saved with. */
const chosenLength31 = (kind: TransitionKind, durationMs: number): number =>
  Math.min(LONGEST_CHOSEN_MS31, isAddedTransition(kind) ? Math.max(300, durationMs) : durationMs);

/**
 * How long a hall draws a change: a Dawn saved with five seconds is over in one and a half. A deck's own is its own.
 * `kirtan`: the slide coming on is a kirtan's, where Word by word is Line cascade, one of WORD_MOVES31.
 */
export function drawnLength(change: Transition, kirtan = false): number {
  const { kind, durationMs } = change;
  if (isDeckNativeTransition(change)) return durationMs;
  if (WORD_MOVES31.includes(kind) || (kind === 'words' && kirtan)) return chosenLength31(kind, durationMs);
  return isPhase2Transition(kind) ? phase2Length(kind, durationMs) : durationMs;
}

/** The changes that are the Fade where Next is pressed again while one still runs (asPressed). */
export const fadesPressedAgain = (kind: TransitionKind): boolean =>
  kind === 'universes' || isHallMove(kind) || CHIP_MOVES.includes(kind);

/**
 * How a slide put up at `at` comes on, over the one `before` it. Next pressed again while a change still runs, Through
 * the universes, one of "Water, glass and light" or another the graphics chip draws is a plain Fade: a volunteer who
 * presses quickly wants the slide, and dark space, glass, cloth or red letters passing four times a second would
 * flicker. Each has its least time from here on. The engine says it, so every screen, node and stream shows the same.
 */
export function asPressed(
  chosen: Transition | undefined,
  at: number,
  before: { shownAt: number; transition?: Transition; slide?: { kirtan?: boolean } } | null,
): Transition | undefined {
  if (!chosen || !fadesPressedAgain(chosen.kind)) return chosen;
  const since = before?.transition ? at - before.shownAt : -1;
  if (before?.transition && since >= 0 && since < drawnLength(before.transition, before.slide?.kirtan))
    return { kind: 'dissolve', durationMs: 500 };
  const least = leastTime(chosen.kind, 0);
  return chosen.durationMs >= least ? chosen : { ...chosen, durationMs: least };
}
