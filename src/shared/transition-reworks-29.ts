/** Reviewed R3 structures and direct owner/lead word-entry refinement; IDs stay in the same phase-2 slots. */
export const TRANSITION_REWORK_SOURCE_SHA256 =
  'f2e4a883129a6f6d813624648898a54e7608aaef24422e0cc4a3c0f68fd38540';
export const TRANSITION_REWORKS = [
  { kind: 'dip-white', name: 'Prism ignition', family: 'Light', tier: 'pro', durationMs: 1000 },
  { kind: 'dip-colour', name: 'Granular shelf', family: 'Reveal', tier: 'pro', durationMs: 1000 },
  { kind: 'soft-cut', name: 'Negative-space bridge', family: 'Reveal', tier: 'pro', durationMs: 160 },
  { kind: 'overlap-fade', name: 'Lattice memory', family: 'Light', tier: 'pro', durationMs: 1100 },
  { kind: 'slide-up', name: 'Rolling edge', family: 'Reveal', tier: 'pro', durationMs: 1100, unit: 'line' },
  { kind: 'slide-down', name: 'Woven crossings', family: 'Reveal', tier: 'pro', durationMs: 1000 },
  { kind: 'uncover-left', name: 'Side zipper', family: 'Reveal', tier: 'pro', durationMs: 1000 },
  { kind: 'slide-settle', name: 'Buoyant bridge', family: 'Move', tier: 'pro', durationMs: 1000 },
  { kind: 'diagonal-wipe', name: 'Ribbon front', family: 'Reveal', tier: 'pro', durationMs: 1000 },
  {
    kind: 'barn-doors-v',
    name: 'Depth shutters',
    family: 'Depth',
    tier: 'max',
    durationMs: 1200,
    scene: 'depth-shutters',
  },
  { kind: 'circle-corner', name: 'Offset lens', family: 'Reveal', tier: 'pro', durationMs: 1100 },
  { kind: 'wipe-up', name: 'Tension net', family: 'Reveal', tier: 'pro', durationMs: 1000 },
  { kind: 'glint-pass', name: 'Facet constellation', family: 'Light', tier: 'pro', durationMs: 1000 },
  { kind: 'lamp-bloom', name: 'Orbit light', family: 'Light', tier: 'pro', durationMs: 1100 },
  {
    kind: 'zoom-through',
    name: 'Nested frame passage',
    family: 'Depth',
    tier: 'max',
    durationMs: 1200,
    scene: 'nested-frame-passage',
  },
  { kind: 'step-back', name: 'Stepped edges', family: 'Depth', tier: 'pro', durationMs: 1000 },
  {
    kind: 'lines-settle',
    name: 'Line sockets',
    family: 'Text-led',
    tier: 'pro',
    durationMs: 1100,
    unit: 'line',
  },
  {
    kind: 'words-drift',
    name: 'Release tabs',
    family: 'Text-led',
    tier: 'pro',
    durationMs: 1000,
    unit: 'word',
  },
] as const;
export type TransitionReworkKind = (typeof TRANSITION_REWORKS)[number]['kind'];
export type TransitionReworkScene = Extract<(typeof TRANSITION_REWORKS)[number], { scene: string }>['scene'];
export const isTransitionRework = (kind: string): kind is TransitionReworkKind =>
  TRANSITION_REWORKS.some((item) => item.kind === kind);
