import { LOWER_THIRD_STYLE_KEYS_30 } from './lower-third-identity-30';
import { TEMPLATE_STYLE_KEYS_29 } from './lower-third-template-registration-29';
import { z } from 'zod';
import { DEFAULT_ANIMATION, isLowerThirdAnimation } from './lower-third-animations';
import { LOWER_THIRD_FONTS, type LowerThirdFont } from './lower-third-fonts';
import {
  LOWER_THIRD_MOTIONS,
  LOWER_THIRD_STYLES,
  type LowerThirdMotion,
  type LowerThirdStyle,
} from './lower-third-styles';
import { MEDIA_ID_PATTERN } from './media';
import { idSchema } from './model-schema';

/*
 * Lower Thirds (Session 44; the owner: lower thirds in Macros' place): up to three lines across the bottom of
 * the picture (a name, a title and a place, say), on the hall's screens, the stream or both, in a look of its
 * own, coming in and going out with an animation from the library (lower-third-animations.ts). One button
 * shows it and hides it; Clear all takes it off as it takes off the slide, Put it back brings it back, and
 * Black-out covers it. Kept in the library (migration 45); one on the screens is in the engine's state as it
 * was shown (engine/state.ts), so every screen, node and phone draws it without the library.
 */

/** Where it shows: the hall's screens, the stream (and a key and fill pair, which feeds a video switcher), or both. */
export type LowerThirdWhere = 'hall' | 'stream' | 'both';
export const LOWER_THIRD_WHERE: readonly LowerThirdWhere[] = ['hall', 'stream', 'both'];
export const WHERE_NAMES: Record<LowerThirdWhere, string> = {
  hall: 'The hall’s screens',
  stream: 'The stream',
  both: 'Both',
};

export type LowerThirdAlign = 'left' | 'centre' | 'right';
export const LOWER_THIRD_ALIGNS: readonly LowerThirdAlign[] = ['left', 'centre', 'right'];

/**
 * The fonts (lower-third-fonts.ts): Drashti's own three, and the Lower Thirds studio's (Session 55, Part 16). The words
 * take Drashti's own too, for the letters a font lacks (render/fonts.ts).
 */
export { LOWER_THIRD_FONTS };
export type { LowerThirdFont };
export const LOWER_THIRD_WEIGHTS = [400, 500, 700] as const;
export type LowerThirdWeight = (typeof LOWER_THIRD_WEIGHTS)[number];

/** How it looks. */
export interface LowerThirdLook {
  /** Alpha.30 authored palette by default; false uses the editable word, band and accent colours. */
  designColours?: boolean;
  /** Alpha.30 authored typography by default; editing font or weight opts into these controls. */
  designTypography?: boolean;
  /** The words' colour, "#rrggbb". */
  text: string;
  /** The band behind the words, "#rrggbb", and how solid it is (0, none, to 1). */
  band: string;
  bandOpacity: number;
  font: LowerThirdFont;
  weight: LowerThirdWeight;
  /** The first line's size, as a share of the picture's height (percent); the others are 70% of it. */
  size: number;
  align: LowerThirdAlign;
  /** From the bottom of the picture to the band, as a share of its height (percent). */
  bottom: number;
  /** The style the words sit in (Session 55, Part 16, lower-third-styles.ts); left out: a box, as before. */
  style?: LowerThirdStyle;
  /** The style's second colour, "#rrggbb": two colours' second part, an accent bar, an outline. */
  accent?: string;
  /** A moving background behind the words; left out: none. */
  motion?: LowerThirdMotion;
}

/**
 * A logo (alpha.28): a picture from the library, drawn whole in a square at the start of the panel. Kept beside the
 * look, never in it (db/lower-thirds.ts), so a Drashti before alpha.28 still reads the look.
 */
export interface LowerThirdLogo {
  /** The library's media id of the picture. */
  media: string;
  /** How it fills its square: whole (the only way so far). */
  fit?: 'contain';
}

export const LOWER_THIRD_SIZE = { min: 2, max: 12 } as const;
/** How long one that hides itself stays up (seconds, whole). */
export const LOWER_THIRD_SECONDS = { min: 5, max: 60 } as const;
export const LOWER_THIRD_BOTTOM = { min: 0, max: 40 } as const;
/** The most lines, and the most letters in one. */
export const LOWER_THIRD_LINES = 3;
export const LOWER_THIRD_LINE_MAX = 120;

export const DEFAULT_LOWER_THIRD_LOOK: LowerThirdLook = {
  text: '#ffffff',
  band: '#101828',
  bandOpacity: 0.85,
  font: 'Noto Sans',
  weight: 700,
  size: 5,
  align: 'left',
  bottom: 8,
};

/** A lower third as the library keeps it. */
export interface LowerThird {
  id: string;
  /** One to three lines; at least one has words. */
  lines: string[];
  look: LowerThirdLook;
  where: LowerThirdWhere;
  /** Its animation, in and out (an id in lower-third-animations.ts). */
  animation: string;
  /** How it goes out (Session 55, Part 16): another animation played backwards; left out: its in played backwards. */
  outAnimation?: string;
  /** It hides itself this many seconds after it went up (Part 8's R, in the studio); left out: until hidden. */
  seconds?: number;
  /** A logo at the start of its panel (alpha.28); left out: none. */
  logo?: LowerThirdLogo;
}

export type LowerThirdInput = Omit<LowerThird, 'id'>;

export const NEW_LOWER_THIRD: LowerThirdInput = {
  lines: ['', '', ''],
  look: DEFAULT_LOWER_THIRD_LOOK,
  where: 'both',
  animation: DEFAULT_ANIMATION,
};

const hex = z.string().regex(/^#[0-9a-f]{6}$/iu, 'a colour as #rrggbb');

export const lowerThirdLookSchema = z
  .object({
    designColours: z.boolean().optional(),
    designTypography: z.boolean().optional(),
    text: hex,
    band: hex,
    bandOpacity: z.number().min(0).max(1),
    font: z.enum(LOWER_THIRD_FONTS),
    weight: z.union([z.literal(400), z.literal(500), z.literal(700)]),
    size: z.number().min(LOWER_THIRD_SIZE.min).max(LOWER_THIRD_SIZE.max),
    align: z.enum(['left', 'centre', 'right']),
    bottom: z.number().min(LOWER_THIRD_BOTTOM.min).max(LOWER_THIRD_BOTTOM.max),
    style: z
      .enum([...LOWER_THIRD_STYLES, ...TEMPLATE_STYLE_KEYS_29, ...LOWER_THIRD_STYLE_KEYS_30])
      .optional(),
    accent: hex.optional(),
    motion: z.enum(LOWER_THIRD_MOTIONS).optional(),
  })
  .strict();

/** How long one that hides itself stays up: 5 to 60 whole seconds. */
export const lowerThirdSecondsSchema = z
  .number()
  .int()
  .min(LOWER_THIRD_SECONDS.min)
  .max(LOWER_THIRD_SECONDS.max);

/** A logo: a library picture by its id, nothing else. */
export const lowerThirdLogoSchema = z
  .object({ media: z.string().regex(MEDIA_ID_PATTERN), fit: z.literal('contain').optional() })
  .strict();

const fields = {
  lines: z.array(z.string().max(LOWER_THIRD_LINE_MAX)).min(1).max(LOWER_THIRD_LINES),
  look: lowerThirdLookSchema,
  where: z.enum(['hall', 'stream', 'both']),
  animation: z.string().refine(isLowerThirdAnimation, 'an animation from the library'),
  outAnimation: z.string().refine(isLowerThirdAnimation, 'an animation from the library').optional(),
  seconds: lowerThirdSecondsSchema.optional(),
  logo: lowerThirdLogoSchema.optional(),
};
const hasWords = (v: { lines: readonly string[] }) => v.lines.some((l) => l.trim() !== '');
const NO_WORDS = 'a lower third needs words on one line at least';

export const lowerThirdInputSchema = z.object(fields).strict().refine(hasWords, NO_WORDS);
/** One as the engine is asked to show it (engine/commands.ts). */
export const lowerThirdSchema = z
  .object({ id: idSchema, ...fields })
  .strict()
  .refine(hasWords, NO_WORDS);

export type LowerThirdResult = { ok: true; id: string } | { ok: false; message: string };
/** Shown, hidden, or the studio opened (Session 55, Part 16), or why not. */
export type LowerThirdDone = { ok: true } | { ok: false; message: string };

/** The Lower Thirds studio's window (Session 55, Part 16): its title. */
export const STUDIO_TITLE = 'Drashti Lower Thirds';
/** Which lower third the studio opens on: one by its id, a new one, or as it is (null). */
export type StudioOpen = { id: string } | { make: true } | null;

/** Why the operator window has the studio close (review 10): the practice show begins, or Simple Mode. */
export type StudioCloseReason = 'practice' | 'simple';
/**
 * How it went: closed (at once, or once its page was answered), kept open (its page's keep), or none to answer for:
 * none was open, or it was closed at once another way that says so itself (quitting; Simple Mode by the access).
 */
export type StudioClosing = 'none' | 'closed' | 'kept';
/** The operator window's one line as the studio closes, or stays, for the practice show or Simple Mode. */
export const STUDIO_CLOSED_PRACTICE = 'The Lower Thirds studio closed: practice is on.';
export const STUDIO_KEPT_PRACTICE = 'Practice stopped: the Lower Thirds studio has changes not saved.';
export const STUDIO_CLOSED_SIMPLE = 'The Lower Thirds studio closed: Simple Mode is on.';
export const STUDIO_KEPT_SIMPLE = 'Still in Pro Mode: the Lower Thirds studio has changes not saved.';
export type LowerThirdsResult = { ok: true; ids: string[] } | { ok: false; message: string };

/** Its lines with words, trimmed (blank lines take no room). */
export const shownLines = (lines: readonly string[]): string[] =>
  lines.map((l) => l.trim()).filter((l) => l !== '');

/** What a lower third is called in a list: its first line with words. */
export const lowerThirdName = (lines: readonly string[]): string => shownLines(lines)[0] ?? 'Lower third';

/**
 * When a lower third that hides itself goes (Session 55, Part 16, R), by the engine's clock: its seconds from when it
 * went up; null for one up until hidden.
 */
export const lowerThirdGoesAt = (up: { shownAt: number; seconds?: number } | null): number | null =>
  up?.seconds !== undefined ? up.shownAt + up.seconds * 1000 : null;

/** Whether a lower third shows on a picture of this kind. */
export const showsOn = (where: LowerThirdWhere, place: 'hall' | 'stream'): boolean =>
  where === 'both' || where === place;
