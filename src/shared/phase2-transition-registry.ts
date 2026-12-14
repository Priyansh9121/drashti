/** The forty individually reviewed phase-2 identities; no executable review-page dependency. */
export const PHASE2_TRANSITIONS = [
  { kind: 'dip-white', name: 'Dip to white', family: 'Fade', tier: 'standard', durationMs: 800 },
  { kind: 'dip-colour', name: 'Dip to the Look’s colour', family: 'Fade', tier: 'standard', durationMs: 800 },
  { kind: 'light-first', name: 'Light first, then words', family: 'Fade', tier: 'standard', durationMs: 900 },
  { kind: 'soft-cut', name: 'Soft cut', family: 'Cut', tier: 'standard', durationMs: 300 },
  { kind: 'overlap-fade', name: 'Overlap fade', family: 'Fade', tier: 'standard', durationMs: 700 },
  { kind: 'slide-up', name: 'Slide up', family: 'Move', tier: 'standard', durationMs: 600 },
  { kind: 'slide-down', name: 'Slide down', family: 'Move', tier: 'standard', durationMs: 600 },
  { kind: 'cover-below', name: 'Cover from below', family: 'Move', tier: 'standard', durationMs: 600 },
  { kind: 'uncover-left', name: 'Uncover to the left', family: 'Move', tier: 'standard', durationMs: 600 },
  { kind: 'slide-settle', name: 'Slide and settle', family: 'Move', tier: 'pro', durationMs: 700 },
  { kind: 'stack', name: 'Stack', family: 'Move', tier: 'pro', durationMs: 700 },
  { kind: 'swing-in', name: 'Swing in', family: 'Move', tier: 'pro', durationMs: 750 },
  { kind: 'clock-wipe', name: 'Clock wipe', family: 'Reveal', tier: 'pro', durationMs: 900 },
  { kind: 'diagonal-wipe', name: 'Diagonal wipe', family: 'Reveal', tier: 'standard', durationMs: 700 },
  {
    kind: 'barn-doors-v',
    name: 'Barn doors, up and down',
    family: 'Reveal',
    tier: 'standard',
    durationMs: 750,
  },
  { kind: 'circle-corner', name: 'Circle out from a corner', family: 'Reveal', tier: 'pro', durationMs: 800 },
  { kind: 'blinds', name: 'Blinds', family: 'Reveal', tier: 'pro', durationMs: 800 },
  { kind: 'dots-open', name: 'Dots open', family: 'Reveal', tier: 'pro', durationMs: 900 },
  { kind: 'diamond', name: 'Diamond', family: 'Reveal', tier: 'pro', durationMs: 800 },
  { kind: 'wipe-up', name: 'Wipe up', family: 'Reveal', tier: 'standard', durationMs: 650 },
  { kind: 'corner-wipe', name: 'Corner wipe', family: 'Reveal', tier: 'standard', durationMs: 700 },
  { kind: 'glint-pass', name: 'Glint pass', family: 'Light', tier: 'pro', durationMs: 850 },
  { kind: 'soft-flare', name: 'Soft flare', family: 'Light', tier: 'pro', durationMs: 900 },
  { kind: 'lamp-bloom', name: 'Warm bloom', family: 'Light', tier: 'pro', durationMs: 900 },
  { kind: 'zoom-through', name: 'Zoom through', family: 'Depth', tier: 'pro', durationMs: 650 },
  { kind: 'step-back', name: 'Step back', family: 'Depth', tier: 'standard', durationMs: 750 },
  { kind: 'fold', name: 'Fold', family: 'Depth', tier: 'pro', durationMs: 750 },
  { kind: 'card-flip', name: 'Card flip', family: 'Depth', tier: 'pro', durationMs: 800 },
  {
    kind: 'lines-settle',
    name: 'Lines settle',
    family: 'Text-led',
    tier: 'standard',
    durationMs: 800,
    unit: 'line',
  },
  {
    kind: 'words-drift',
    name: 'Words drift in',
    family: 'Text-led',
    tier: 'standard',
    durationMs: 1000,
    unit: 'word',
  },
  {
    kind: 'letters-rise',
    name: 'Letters rise',
    family: 'Text-led',
    tier: 'pro',
    durationMs: 1100,
    unit: 'grapheme',
  },
  {
    kind: 'typewriter',
    name: 'Typewriter',
    family: 'Text-led',
    tier: 'standard',
    durationMs: 1200,
    unit: 'grapheme',
  },
  {
    kind: 'verse-by-verse',
    name: 'Verse by verse',
    family: 'Text-led',
    tier: 'pro',
    durationMs: 1100,
    unit: 'line',
  },
  { kind: 'gl-ripple', name: 'Ripple', family: 'WebGL', tier: 'max', durationMs: 1000, shader: 'ripple' },
  {
    kind: 'gl-noise',
    name: 'Noise dissolve',
    family: 'WebGL',
    tier: 'max',
    durationMs: 900,
    shader: 'noise',
  },
  { kind: 'gl-curtain', name: 'Curtain', family: 'WebGL', tier: 'max', durationMs: 1000, shader: 'curtain' },
  { kind: 'gl-page', name: 'Page turn', family: 'WebGL', tier: 'max', durationMs: 1100, shader: 'page' },
  {
    kind: 'gl-particles',
    name: 'Particles to words',
    family: 'WebGL',
    tier: 'max',
    durationMs: 1200,
    shader: 'particles',
  },
  { kind: 'gl-swirl', name: 'Swirl', family: 'WebGL', tier: 'max', durationMs: 1000, shader: 'swirl' },
  { kind: 'gl-pixel', name: 'Pixels settle', family: 'WebGL', tier: 'max', durationMs: 900, shader: 'pixel' },
] as const;

export type Phase2TransitionKind = (typeof PHASE2_TRANSITIONS)[number]['kind'];
export type TransitionShader = Extract<(typeof PHASE2_TRANSITIONS)[number], { shader: string }>['shader'];
export const PHASE2_TRANSITION_KINDS = PHASE2_TRANSITIONS.map((item) => item.kind);
export const PHASE2_TRANSITION_NAMES = Object.fromEntries(
  PHASE2_TRANSITIONS.map((item) => [item.kind, item.name]),
) as Record<Phase2TransitionKind, string>;

export function isPhase2Transition(kind: string): kind is Phase2TransitionKind {
  return (PHASE2_TRANSITION_KINDS as readonly string[]).includes(kind);
}

export const PHASE2_SPEEDS = { quick: 0.6, steady: 1, slow: 1.6 } as const;
export function phase2TransitionPace(kind: Phase2TransitionKind, speed: keyof typeof PHASE2_SPEEDS): number {
  const item = PHASE2_TRANSITIONS.find((candidate) => candidate.kind === kind);
  return Math.min(1500, Math.max(300, Math.round((item?.durationMs ?? 600) * PHASE2_SPEEDS[speed])));
}
