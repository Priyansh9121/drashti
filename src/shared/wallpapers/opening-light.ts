/*
 * The lamp-light reveal (alpha.28, the owner's pick of 11 Dec 2026 ~18:3x, after "the startup, has black, then photo,
 * then starts ... a fade is not unique, i dont want black at all"): a warm diya-gold glow blooms from the centre, the
 * photo comes up through it with the slow zoom, and as the two seconds end the lamp's light washes out over it and the
 * window settles in. Never black: the operator window opens on the reveal's warm field, its page draws that field
 * before anything else, and the opening holds on it (a still ember of the glow at its centre) while the window starts
 * underneath. Reduced motion or Interface motion Off: the field, the glow and the photo, crossfaded, nothing moving.
 */

/** The reveal's colours by the appearance's base: its warm field (the window's first frame), the glow's core and rim. */
export const OPENING_LIGHT = {
  light: { field: '#f6ead3', core: '#ffd98c', rim: '#e3a343' },
  dark: { field: '#4b2e17', core: '#ffcf7a', rim: '#d6973e' },
} as const;

export type OpeningBase = keyof typeof OPENING_LIGHT;

/** The reveal's colours for an appearance's base (light or dark; anything else, light). */
export const openingLightFor = (base: string | undefined): (typeof OPENING_LIGHT)[OpeningBase] =>
  base === 'dark' ? OPENING_LIGHT.dark : OPENING_LIGHT.light;

/**
 * The reveal's timeline (ms from the opening's start; its two seconds) and its glow's sizes (scales of the glow's own
 * box, a circle 60% of the window's width, OpeningPlayer.tsx): the glow blooms from an ember to the whole window, the
 * photo comes up through it as it recedes, and from the settle (OPENING_TIMES.fadeOut) the lamp's light washes out over
 * the whole and past the window's edges as it goes into the window.
 */
export const OPENING_REVEAL = {
  /** The glow's box, as a share of the window's width (a square, centred). */
  glowWidth: 0.6,
  /** Its ember, as it holds before it moves: small and soft at the centre. */
  ember: { scale: 0.4, opacity: 0.75 },
  /** Bloomed to the whole window by here. */
  bloom: { at: 650, scale: 2.6 },
  /** The photo comes up through the glow: from here, over this long. */
  through: { start: 250, length: 750 },
  /** The glow has receded to this, leaving the photo, by here. */
  receded: { at: 1150, opacity: 0.1, scale: 3 },
  /** Still faint as the settle begins (OPENING_TIMES.fadeOut), a little wider. */
  settle: { scale: 3.6 },
  /** As it settles, the lamp's light washes out over the whole: at its brightest here, this bright, this wide. */
  wash: { at: 1780, opacity: 0.55, scale: 4.2 },
  /** And gone past the window's edges at the end. */
  gone: { scale: 5 },
} as const;

/**
 * Main's word to the operator window's page that the opening plays at this start, with the colour its window opened on
 * (additionalArguments, so the preload has it before the page draws anything: preload/opening-start.ts).
 */
export const OPENING_START_ARG = '--drashti-opening-start';
const HEX_COLOUR = /^#[0-9a-f]{6}$/u;

/** The argument for a colour (#rrggbb). */
export const openingStartArg = (field: string): string => `${OPENING_START_ARG}=${field}`;

/** The colour the page's first frame takes (#rrggbb), when Main said the opening plays; else null. */
export function openingStartFrom(argv: readonly string[]): string | null {
  const prefix = `${OPENING_START_ARG}=`;
  const arg = argv.find((a) => a.startsWith(prefix));
  const colour = arg?.slice(prefix.length).toLowerCase() ?? '';
  return HEX_COLOUR.test(colour) ? colour : null;
}

/**
 * The photo the opening plays at this start, which the page paints under its warm field from its first frame (the
 * owner, 11 Dec ~23:54, his third alpha.28 app: "startup is very slow and coulnt see the photo"), as Main gives it
 * with the colour.
 */
export const OPENING_PHOTO_ARG = '--drashti-opening-photo';
/**
 * A photo's address as the opening asks for it: Drashti's own media scheme (shared/video-and-sound/media.ts), its path and query
 * plain, so it can stand in a CSS url("…") as it is.
 */
const PHOTO_URL = /^drashti-media:\/\/[A-Za-z0-9._~/-]+(\?[A-Za-z0-9._~=&-]*)?$/u;

/** The argument for a photo's address. */
export const openingPhotoArg = (url: string): string => `${OPENING_PHOTO_ARG}=${url}`;

/** The photo's address the page's first frame paints, when Main gave one and it is one of Drashti's own; else null. */
export function openingPhotoFrom(argv: readonly string[]): string | null {
  const prefix = `${OPENING_PHOTO_ARG}=`;
  const url = argv.find((a) => a.startsWith(prefix))?.slice(prefix.length) ?? '';
  return PHOTO_URL.test(url) ? url : null;
}
