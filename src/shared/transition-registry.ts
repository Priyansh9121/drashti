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

export type CatalogueTransitionKind = (typeof catalogue)[number][0] | Phase2TransitionKind;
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

export const BOLD_ONLY_KINDS: readonly TransitionKind[] = [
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

export const isCatalogueTransition = (kind: TransitionKind): kind is CatalogueTransitionKind =>
  CATALOGUE_TRANSITIONS.some((entry) => entry.kind === kind);
