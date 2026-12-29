/*
 * The opening's first frame (alpha.28, the owner's look of 11 Dec 2026: "i dont want black at all"): never black. The
 * operator window opens on a warm field, its page draws that field and the opening's photo on it before anything else,
 * and the field stands around a photo of another shape than the window's.
 */

/** The warm field by the appearance's base. */
export const OPENING_FIELD = { light: '#f6ead3', dark: '#4b2e17' } as const;

/** The field for an appearance's base (light or dark; anything else, light). */
export const openingFieldFor = (base: string | undefined): string =>
  OPENING_FIELD[base === 'dark' ? 'dark' : 'light'];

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
