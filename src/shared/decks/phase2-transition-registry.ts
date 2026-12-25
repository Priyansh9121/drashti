import { BIG_MOMENTS_30, leastTime, phase2Maximum30, type BigMoment30 } from '../wallpapers/big-moments';
import { HALL_DEPTHS, HALL_MOVES, type HallMove, isHallMove } from '../slides/hall-moves';
import { TRANSITION_REWORKS as REWORKS } from '../slides/transition-reworks';
/** Forty stable slots; the eighteen reviewed structures replace their variants in place. New ones go at the end. */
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
  HALL_DEPTHS[0],
  REWORKS[9],
  { kind: 'blinds', name: 'Blinds', family: 'Reveal', tier: 'pro', durationMs: 800 },
  { kind: 'dots-open', name: 'Dots open', family: 'Reveal', tier: 'pro', durationMs: 900 },
  { kind: 'diamond', name: 'Diamond', family: 'Reveal', tier: 'pro', durationMs: 800 },
  REWORKS[10],
  { kind: 'corner-wipe', name: 'Corner wipe', family: 'Reveal', tier: 'standard', durationMs: 700 },
  REWORKS[11],
  { kind: 'soft-flare', name: 'Soft flare', family: 'Light', tier: 'pro', durationMs: 900 },
  REWORKS[12],
  HALL_DEPTHS[1],
  REWORKS[13],
  { kind: 'fold', name: 'Fold', family: 'Depth', tier: 'pro', durationMs: 750 },
  { kind: 'card-flip', name: 'Card flip', family: 'Depth', tier: 'pro', durationMs: 800 },
  REWORKS[14],
  REWORKS[15],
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
    durationMs: 1300,
    shader: 'particles',
  },
  { kind: 'gl-swirl', name: 'Swirl', family: 'WebGL', tier: 'max', durationMs: 1000, shader: 'swirl' },
  { kind: 'gl-pixel', name: 'Pixels settle', family: 'WebGL', tier: 'max', durationMs: 900, shader: 'pixel' },
  ...BIG_MOMENTS_30,
  // alpha.31, after every kind there was, so none of their places in the catalogue changes. Never a default. It plays
  // where a volunteer chose it, on a Calm screen too (calmSafe, as the Big moments).
  {
    kind: 'curved-reveal',
    name: 'Curved reveal',
    family: 'Reveal',
    tier: 'pro',
    calmSafe: true,
    durationMs: 900,
  },
  ...HALL_MOVES,
] as const;

export type Phase2TransitionKind = (typeof PHASE2_TRANSITIONS)[number]['kind'];
export type TransitionShader = Extract<(typeof PHASE2_TRANSITIONS)[number], { shader: string }>['shader'];
export type TransitionTextureEffect = TransitionShader | BigMoment30 | HallMove;
export const PHASE2_TRANSITION_KINDS = PHASE2_TRANSITIONS.map((item) => item.kind);
export const PHASE2_TRANSITION_NAMES = Object.fromEntries(
  PHASE2_TRANSITIONS.map((item) => [item.kind, item.name]),
) as Record<Phase2TransitionKind, string>;

export function isPhase2Transition(kind: string): kind is Phase2TransitionKind {
  return (PHASE2_TRANSITION_KINDS as readonly string[]).includes(kind);
}
/**
 * The changes that programs of a graphics chip draw: a computer's chip makes each at its first time, so the hall's
 * screens have them made before (render/warm-up/changes-ahead.ts).
 */
export type ChipChange = Extract<Phase2TransitionKind, `gl-${string}` | HallMove | 'whirlwind'>;
export const isChipChange = (kind: string): kind is ChipChange =>
  isPhase2Transition(kind) && (kind.startsWith('gl-') || isHallMove(kind) || kind === 'whirlwind');
export const CHIP_CHANGES: readonly ChipChange[] = PHASE2_TRANSITION_KINDS.filter(isChipChange);
/** Those, and Through the universes, whose worlds take longer still: all that is made ready before it is wanted. */
export type ChangeAhead = ChipChange | 'universes';
export const isChangeAhead = (kind: string): kind is ChangeAhead =>
  kind === 'universes' || isChipChange(kind);

/** How long one of these is drawn, whatever it was saved with. */
export const phase2Length = (kind: Phase2TransitionKind, durationMs: number): number =>
  Math.min(phase2Maximum30(kind), Math.max(leastTime(kind, 300), durationMs));

export const PHASE2_SPEEDS = { quick: 0.6, steady: 1, slow: 1.6 } as const;
export function phase2TransitionPace(kind: Phase2TransitionKind, speed: keyof typeof PHASE2_SPEEDS): number {
  const item = PHASE2_TRANSITIONS.find((candidate) => candidate.kind === kind);
  return phase2Length(kind, Math.round((item?.durationMs ?? 600) * PHASE2_SPEEDS[speed]));
}

/** The three paces every alpha.29 transition offers (DIRECTION §5), quickest first. */
export const PHASE2_PACES = [
  'quick',
  'steady',
  'slow',
] as const satisfies readonly (keyof typeof PHASE2_SPEEDS)[];
export type Phase2Pace = (typeof PHASE2_PACES)[number];

/** By then a transition's words are readable, at every pace (the owner's rule). */
export const PHASE2_WORDS_READABLE_MS = 600;

/**
 * The pace a transition's length is: one of its kind's three presets, or null for a length of its own, Cut and the
 * 27 kept from alpha.28 (they keep a length only). A pace is a preset over the length, not a field of its own: the
 * length it gives is what is saved, so a deck, a presentation or a Repeat playlist keeps its pace wherever its
 * transition is kept, and reads it back from that length.
 */
export function phase2PaceOf(
  transition: { kind: string; durationMs: number } | null | undefined,
): Phase2Pace | null {
  if (!transition || !isPhase2Transition(transition.kind)) return null;
  const { kind, durationMs } = transition;
  return PHASE2_PACES.find((pace) => phase2TransitionPace(kind, pace) === durationMs) ?? null;
}

/** A transition at a pace: the same kind (and everything else), at that pace's length; unchanged without paces. */
export function withPhase2Pace<T extends { kind: string; durationMs: number }>(
  transition: T,
  pace: Phase2Pace,
): T {
  return isPhase2Transition(transition.kind)
    ? { ...transition, durationMs: phase2TransitionPace(transition.kind, pace) }
    : transition;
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
