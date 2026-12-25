import {
  animationFrame,
  animationLength,
  heldFrame,
  REST,
  type AnimationFrame,
  type LowerThirdAnimation,
} from '../designs/lower-third-animations';
import type { LowerThirdTier } from '../designs/lower-third-choreographies';
import type { Movement } from '../../controls/looks';
import { resolveLowerThirdTier, type LowerThirdTierResolution } from './lower-third-tier';
import { lowerThirdFadeEase } from '../lower-third-frame';
import { readableLowerThirdWords } from '../templates/lower-third-readable-words';

/** Output-only policy. Canonical classification of saved records belongs to the catalogue owner. */
export interface LowerThirdLiveOptions {
  tier: LowerThirdTier;
  movement: Movement;
  reduced?: boolean;
  /** The canonical resolver's native fallback must not acquire Standard's new timing or a live loop. */
  drawing?: LowerThirdTierResolution['drawing'];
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

/** Compatibility export; the catalogue owner's resolver is the sole saved-input policy. */
export const lowerThirdLiveTier = (input: unknown): LowerThirdTier => resolveLowerThirdTier(input).tier;

export function lowerThirdLiveLength(
  animation: LowerThirdAnimation,
  phase: 'in' | 'out',
  units: number,
  options: LowerThirdLiveOptions,
): number {
  if (options.reduced) return 0;
  if (options.drawing === 'alpha28') return animationLength(animation, phase, units, options.movement);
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
  if (options.drawing === 'alpha28' && !options.reduced) {
    const idle = phase === 'still' ? heldFrame(animation, Math.max(0, t), units, options.movement) : null;
    return {
      frame:
        phase === 'still'
          ? (idle ?? landed(animation, units))
          : animationFrame(animation, phase, t, units, options.movement),
      ornament: null,
      needsFrame:
        phase === 'still' ? idle !== null : t < animationLength(animation, phase, units, options.movement),
    };
  }
  const still = options.tier === 'standard' || options.reduced;
  if (!still && options.movement === 'bold' && phase !== 'still') {
    const length = lowerThirdLiveLength(animation, phase, units, options);
    const frame = animationFrame(animation, phase, t, units, 'bold');
    const maxWords =
      options.tier === 'max' ||
      animation.reviewed?.tier === 'max' ||
      animation.choreography?.light !== undefined;
    return {
      frame:
        maxWords || animation.reviewed
          ? readableLowerThirdWords(animation, phase, t, units, length, frame, maxWords)
          : frame,
      ornament: null,
      needsFrame: t < length,
    };
  }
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
            ? lowerThirdFadeEase(t / length)
            : 1 - lowerThirdFadeEase(t / length);
    const frame = { ...withoutAnimatedOrnaments(settled), box: { ...REST, opacity: alpha } };
    if (phase !== 'still' || still)
      return { frame, ornament: null, needsFrame: !options.reduced && phase !== 'still' && t < length };
    return { frame, ornament: liveOrnament(t, true), needsFrame: true };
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

/** The Pro and Max live ornament at its strongest (Bold; Calm is half): the most its ray is ever shown. */
export const LIVE_ORNAMENT_PEAK = 0.2;

function liveOrnament(t: number, calm: boolean): NonNullable<LowerThirdLiveFrame['ornament']> {
  const period = calm ? 16000 : 8000;
  const progress = (Math.max(0, t) % period) / period;
  return {
    progress,
    opacity: (calm ? LIVE_ORNAMENT_PEAK / 2 : LIVE_ORNAMENT_PEAK) * Math.sin(Math.PI * progress) ** 2,
  };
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
/**
 * The outgoing band's faces when the incoming item draws its own takeover and says how the outgoing words go
 * (fromWords): its plate stays under its words while they show, as the general takeover's does (from.plate is never
 * below from.words), so the outgoing words always read on their own ground (sweep A178).
 */
export function lowerThirdTakeoverFromFaces(
  general: LowerThirdTakeoverFaces,
  fromWords: number,
): LowerThirdTakeoverFaces {
  return { ...general, plate: Math.max(general.plate, fromWords), words: fromWords };
}
export function lowerThirdTakeoverLength(options: LowerThirdLiveOptions): number {
  return options.reduced || options.tier === 'standard' || options.drawing === 'alpha28'
    ? 0
    : options.movement === 'calm'
      ? 250
      : 600;
}

export interface LowerThirdLocalBox {
  x: number;
  y: number;
  width: number;
  height: number;
}
/** Untransformed canvas coordinates keep the morph correct under a scaled, rotated or mirrored output. */
export function lowerThirdTakeoverGeometry(
  from: LowerThirdLocalBox,
  to: LowerThirdLocalBox,
  fromGlide = 0,
  toGlide = 0,
) {
  if (
    ![from.x, from.y, from.width, from.height, to.x, to.y, to.width, to.height, fromGlide, toGlide].every(
      Number.isFinite,
    ) ||
    from.width <= 0 ||
    from.height <= 0 ||
    to.width <= 0 ||
    to.height <= 0
  )
    return null;
  return {
    x: from.x - to.x,
    y: from.y - to.y + fromGlide - toGlide,
    scaleX: from.width / to.width,
    scaleY: from.height / to.height,
  };
}

/** One replacement, sought from engine time: plate, ornament, then stationary words. No empty out/in interval. */
export function lowerThirdTakeoverFrame(t: number, options: LowerThirdLiveOptions): LowerThirdTakeoverFrame {
  const length = lowerThirdTakeoverLength(options);
  const p = length === 0 ? 1 : clamp(t / length);
  const to =
    options.movement === 'calm'
      ? { plate: smooth(p), ornament: smooth(p), words: smooth(p) }
      : { plate: segment(p, 0, 0.5), ornament: segment(p, 0.2, 0.72), words: segment(p, 0.45, 1) };
  // Calm: the new band comes in over the old one, which stays fully drawn until the new one is in, then goes at once.
  // A cross-fade of the two thinned the band half-way (to 1 - s(1 - s) where they overlap), a flash over a bright
  // picture (flash-29-calm, the lead's ruling of 16 Dec 2026: a photosensitivity limit outranks the look).
  const fromPlate = options.movement === 'calm' ? (p >= 1 ? 0 : 1) : Math.max(1 - to.plate, 1 - to.words);
  return {
    from: { plate: fromPlate, ornament: 1 - to.ornament, words: 1 - to.words },
    to,
    done: p >= 1,
  };
}
