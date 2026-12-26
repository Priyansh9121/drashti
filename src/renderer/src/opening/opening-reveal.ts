import { OPENING_TIMES } from '../../../shared/wallpapers/opening';
import { OPENING_REVEAL, openingLightFor } from '../../../shared/wallpapers/opening-light';

/*
 * The lamp-light reveal's glow (alpha.28, the owner's pick of 11 Dec 2026; shared/wallpapers/opening-light.ts): its look, as it
 * holds, and its one track over the two seconds. Only transform and opacity move (the compositor's alone), on one
 * radial gradient drawn once at its own size (will-change keeps it from being drawn again as it grows): no filter, no
 * blur. Still (reduced motion, Interface motion Off): no bloom, the glow there whole and crossfaded to the photo.
 */

/** Its colours, by the page's appearance base (data-base on <html>). */
export const revealLight = (base: string | undefined) => openingLightFor(base);

/** The glow's gradient: the lamp's warm core, its gold rim, and nothing at its edge (a circle, closest side). */
export function glowGradient(base: string | undefined): string {
  const { core, rim } = revealLight(base);
  return `radial-gradient(circle closest-side, ${core}f2 0%, ${rim}8c 32%, ${rim}00 72%)`;
}

const scale = (s: number) => `scale(${String(s)})`;

/** The glow as it holds before it moves: its ember, or, still, there whole. */
export function glowAtRest(still: boolean): { transform: string; opacity: string } {
  const r = OPENING_REVEAL;
  return still
    ? { transform: scale(r.bloom.scale), opacity: '1' }
    : { transform: scale(r.ember.scale), opacity: String(r.ember.opacity) };
}

/** The window's easing tokens it takes (app.css: --ease-out, --ease-in-out, --ease-in). */
export interface RevealEasings {
  out: string;
  inOut: string;
  in: string;
}

/**
 * Its one track over the two seconds: blooms from its ember to the whole window, recedes as the photo comes up through
 * it, holds faint, then washes out over the whole and past the edges as the opening settles into the window. Still: it
 * only crossfades away as the photo comes in (OPENING_TIMES.fadeIn), nothing moving.
 */
export function glowFrames(still: boolean, ease: RevealEasings): { frames: Keyframe[]; duration: number } {
  const r = OPENING_REVEAL;
  const t = OPENING_TIMES;
  if (still) return { frames: [{ opacity: 1 }, { opacity: 0 }], duration: t.fadeIn };
  const at = (ms: number) => ms / t.end;
  return {
    duration: t.end,
    frames: [
      {
        offset: 0,
        transform: scale(r.ember.scale),
        opacity: r.ember.opacity,
        easing: ease.out,
      },
      { offset: at(r.bloom.at), transform: scale(r.bloom.scale), opacity: 1, easing: ease.inOut },
      {
        offset: at(r.receded.at),
        transform: scale(r.receded.scale),
        opacity: r.receded.opacity,
      },
      {
        offset: at(t.fadeOut.start),
        transform: scale(r.settle.scale),
        opacity: r.receded.opacity,
        easing: ease.in,
      },
      { offset: at(r.wash.at), transform: scale(r.wash.scale), opacity: r.wash.opacity, easing: ease.out },
      { offset: 1, transform: scale(r.gone.scale), opacity: 0 },
    ],
  };
}

/** A film's glow: it starts this long before the film goes into the window, and lasts till its end. */
export const FILM_GLOW = { before: 500, length: 1100 } as const;

/** The light a film's doors let out: it grows from between them over the whole window, and clears with the film. */
export const filmGlowFrames = (ease: RevealEasings): Keyframe[] => [
  { offset: 0, transform: scale(0.35), opacity: 0, easing: ease.in },
  { offset: FILM_GLOW.before / FILM_GLOW.length, transform: scale(1.3), opacity: 0.85 },
  { offset: 0.72, transform: scale(3), opacity: 1, easing: ease.out },
  { offset: 1, transform: scale(5), opacity: 0 },
];
