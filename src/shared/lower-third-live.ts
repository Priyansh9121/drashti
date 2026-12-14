import {
  animationFrame,
  animationLength,
  heldFrame,
  REST,
  type AnimationFrame,
  type LowerThirdAnimation,
} from './lower-third-animations';
import type { LowerThirdTier } from './lower-third-choreographies';
import type { Movement } from './looks';

/** Output-only policy. Canonical classification of saved records belongs to the catalogue owner. */
export interface LowerThirdLiveOptions {
  tier: LowerThirdTier;
  movement: Movement;
  reduced?: boolean;
}
export interface LowerThirdLiveFrame {
  frame: AnimationFrame;
  /** Reuses the abstract light-sweep face; never moves a word or its hitbox. */
  ornament: { progress: number; opacity: number } | null;
  needsFrame: boolean;
}
const clamp = (p: number) => Math.min(1, Math.max(0, p));
const smooth = (p: number) => {
  const t = clamp(p);
  return t * t * (3 - 2 * t);
};
const segment = (p: number, start: number, end: number) => smooth((p - start) / (end - start));

export function lowerThirdLiveLength(
  animation: LowerThirdAnimation,
  phase: 'in' | 'out',
  units: number,
  options: LowerThirdLiveOptions,
): number {
  if (options.reduced) return 0;
  if (options.tier === 'standard' || options.movement === 'calm') return phase === 'in' ? 250 : 180;
  return animationLength(animation, phase, units, 'bold');
}

/** A fully landed saved design; words, logo and backplates stay in their exact original places. */
function landed(animation: LowerThirdAnimation, units: number): AnimationFrame {
  return animationFrame(animation, 'in', animationLength(animation, 'in', units, 'bold'), units, 'bold');
}

function withoutAnimatedOrnaments(frame: AnimationFrame): AnimationFrame {
  return {
    ...frame,
    ...(frame.reviewed && {
      reviewed: {
        ...frame.reviewed,
        parts: { ...frame.reviewed.parts, gl: undefined, lottie: undefined, caret: undefined },
      },
    }),
  };
}

/** The original phase poses remain independently available for saved compatibility and source auditing. */
export function lowerThirdLiveFrame(
  animation: LowerThirdAnimation,
  phase: 'in' | 'out' | 'still',
  t: number,
  units: number,
  options: LowerThirdLiveOptions,
): LowerThirdLiveFrame {
  const still = options.tier === 'standard' || options.reduced;
  const settled = landed(animation, units);
  if (still || options.movement === 'calm') {
    const length = phase === 'still' ? 0 : lowerThirdLiveLength(animation, phase, units, options);
    const alpha =
      phase === 'still'
        ? 1
        : options.reduced
          ? phase === 'out'
            ? 0
            : 1
          : phase === 'in'
            ? smooth(t / length)
            : 1 - smooth(t / length);
    const frame = { ...withoutAnimatedOrnaments(settled), box: { ...REST, opacity: alpha } };
    if (phase !== 'still' || still)
      return { frame, ornament: null, needsFrame: !options.reduced && phase !== 'still' && t < length };
    return { frame, ornament: liveOrnament(t, true), needsFrame: true };
  }
  if (phase !== 'still') {
    const length = lowerThirdLiveLength(animation, phase, units, options);
    return {
      frame: animationFrame(animation, phase, t, units, 'bold'),
      ornament: null,
      needsFrame: t < length,
    };
  }
  const idle = heldFrame(animation, Math.max(0, t), units, 'bold');
  // An original idle contributes only decoration. Words, logo, plate and line grounds are landed, even if an
  // older source idle moved them. The uninterrupted light face supplies a loop to designs without an old idle.
  const frame: AnimationFrame = {
    ...settled,
    box: REST,
    accent: idle?.accent ?? settled.accent,
    flare: idle?.flare ?? settled.flare,
    ...(settled.reviewed && {
      reviewed: {
        ...settled.reviewed,
        parts: {
          ...settled.reviewed.parts,
          accent: idle?.reviewed?.parts.accent ?? settled.reviewed.parts.accent,
          flare: idle?.reviewed?.parts.flare ?? settled.reviewed.parts.flare,
          gl: idle?.reviewed?.parts.gl ?? settled.reviewed.parts.gl,
          lottie: idle?.reviewed?.parts.lottie ?? settled.reviewed.parts.lottie,
          caret: undefined,
        },
      },
    }),
  };
  return { frame, ornament: liveOrnament(t, false), needsFrame: true };
}

function liveOrnament(t: number, calm: boolean): NonNullable<LowerThirdLiveFrame['ornament']> {
  const period = calm ? 16000 : 8000;
  const progress = (Math.max(0, t) % period) / period;
  return { progress, opacity: (calm ? 0.1 : 0.2) * Math.sin(Math.PI * progress) ** 2 };
}

export interface LowerThirdTakeoverFaces {
  plate: number;
  ornament: number;
  words: number;
}
export interface LowerThirdTakeoverFrame {
  from: LowerThirdTakeoverFaces;
  to: LowerThirdTakeoverFaces;
  done: boolean;
}
export function lowerThirdTakeoverLength(options: LowerThirdLiveOptions): number {
  return options.reduced || options.tier === 'standard' ? 0 : options.movement === 'calm' ? 250 : 600;
}

/** One replacement, sought from engine time: plate, ornament, then stationary words. No empty out/in interval. */
export function lowerThirdTakeoverFrame(t: number, options: LowerThirdLiveOptions): LowerThirdTakeoverFrame {
  const length = lowerThirdTakeoverLength(options);
  const p = length === 0 ? 1 : clamp(t / length);
  const to =
    options.movement === 'calm'
      ? { plate: smooth(p), ornament: smooth(p), words: smooth(p) }
      : { plate: segment(p, 0, 0.5), ornament: segment(p, 0.2, 0.72), words: segment(p, 0.45, 1) };
  return { from: { plate: 1 - to.plate, ornament: 1 - to.ornament, words: 1 - to.words }, to, done: p >= 1 };
}
