import { TRANSITION_REWORKS as REWORKS } from './transition-reworks-29';
/** Forty stable slots; the eighteen reviewed structures replace their variants in place. */
export const PHASE2_TRANSITIONS = [
  REWORKS[0],
  REWORKS[1],
  { kind: 'light-first', name: 'Light first, then words', family: 'Fade', tier: 'standard', durationMs: 900 },
  REWORKS[2],
  REWORKS[3],
  REWORKS[4],
  REWORKS[5],
  { kind: 'cover-below', name: 'Cover from below', family: 'Move', tier: 'standard', durationMs: 600 },
  REWORKS[6],
  REWORKS[7],
  { kind: 'stack', name: 'Stack', family: 'Move', tier: 'pro', durationMs: 700 },
  { kind: 'swing-in', name: 'Swing in', family: 'Move', tier: 'pro', durationMs: 750 },
  { kind: 'clock-wipe', name: 'Clock wipe', family: 'Reveal', tier: 'pro', durationMs: 900 },
  REWORKS[8],
  REWORKS[9],
  REWORKS[10],
  { kind: 'blinds', name: 'Blinds', family: 'Reveal', tier: 'pro', durationMs: 800 },
  { kind: 'dots-open', name: 'Dots open', family: 'Reveal', tier: 'pro', durationMs: 900 },
  { kind: 'diamond', name: 'Diamond', family: 'Reveal', tier: 'pro', durationMs: 800 },
  REWORKS[11],
  { kind: 'corner-wipe', name: 'Corner wipe', family: 'Reveal', tier: 'standard', durationMs: 700 },
  REWORKS[12],
  { kind: 'soft-flare', name: 'Soft flare', family: 'Light', tier: 'pro', durationMs: 900 },
  REWORKS[13],
  REWORKS[14],
  REWORKS[15],
  { kind: 'fold', name: 'Fold', family: 'Depth', tier: 'pro', durationMs: 750 },
  { kind: 'card-flip', name: 'Card flip', family: 'Depth', tier: 'pro', durationMs: 800 },
  REWORKS[16],
  REWORKS[17],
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
/** The latest explicit owner relay keeps the new soft-cut slot at its reviewed160ms, below the ordinary floor. */
export const phase2MinimumDuration = (kind: Phase2TransitionKind): number =>
  kind === 'soft-cut' ? 160 : 300;
export function phase2TransitionPace(kind: Phase2TransitionKind, speed: keyof typeof PHASE2_SPEEDS): number {
  const item = PHASE2_TRANSITIONS.find((candidate) => candidate.kind === kind);
  return Math.min(
    1500,
    Math.max(phase2MinimumDuration(kind), Math.round((item?.durationMs ?? 600) * PHASE2_SPEEDS[speed])),
  );
}

/** A new approved selection starts at its reviewed pace; reselecting/loading a saved kind keeps its length. */
export function phase2DurationOnSelection(
  kind: string,
  previous: { kind: string; durationMs: number } | null,
  otherwise: number,
): number {
  if (previous?.kind === kind) return previous.durationMs;
  return PHASE2_TRANSITIONS.find((item) => item.kind === kind)?.durationMs ?? otherwise;
}
