import { z } from 'zod';
import { MEDIA_ID_PATTERN, MEDIA_SCHEME } from '../video-and-sound/media';
import { cutText } from '../words/text';

/*
 * The opening (Session 55; alpha.33, the owner's words of 29 Dec 2026: "no opening animations other than a photo"): one
 * photo, standing still for one second as Drashti starts, in the operator window only, while the window starts under
 * it; then the window is simply there. The photo is the opening pack's photo 1, or one chosen in File › Opening… (Pro
 * Mode); with none, Drashti's default photo; should even its file be missing, there is no opening. No words, no light,
 * and nothing in it moves or fades.
 *
 * The pack's own sound, if its top holds one (sound.mp3, sound.m4a or sound.wav), plays gently with the mandir's
 * photo: at a low volume, faded in and out, and stopped as the second ends (a longer file is faded out and stopped).
 * Drashti keeps its own copy of it, as of the photo; it is never played with Drashti's default photo, and Drashti ships
 * none (nothing real goes into the app). Like the photo, it is the operator window's alone: never the hall's screens,
 * a node, the stream or a phone. Its loudness is set on the audio thread (Web Audio), so the window's own start never
 * makes it uneven.
 */

/** How long the photo stands, in ms (one second since alpha.32, the owner's word of 29 Dec 2026). */
export const OPENING_MS = 1000;
/**
 * The longest it stands for the operator window under it to have opened (its controls drawn with their first data):
 * then the window comes as it is.
 */
export const OPENING_START_HOLD_MS = 15_000;
/**
 * The longest it waits for an operator window covered from its start to be on screen (alpha.28, a-openshown): a Mac with
 * one display, a show screen restored over the whole window before that window was ever on screen. A Mac never counts
 * such a window as shown, and the opening's sound made in it stayed silent (CI's Mac, P10). Uncover the controls, or
 * that screen turned off, brings the window on screen; past this limit it plays as before, unseen.
 */
export const OPENING_UNSEEN_HOLD_MS = 60_000;
/** The opening's own copy of its photo is at most this big (it fills the operator window). */
export const OPENING_COPY_WIDTH = 1920;
export const OPENING_COPY_HEIGHT = 1200;
/** A copy's most bytes (a JPEG of that size is far under it). */
export const OPENING_COPY_MAX_BYTES = 4 * 1024 * 1024;

/**
 * The owner's own four films (alpha.32, made in Blender), in the photo's place where somebody has put their files on this
 * computer (main/opening/opening-photo.ts); Drashti ships none of them since alpha.33, and nowhere else are they heard
 * of. Chosen in File › Opening….
 */
export const OPENING_FILMS = ['doors', 'hole', 'two', 'space'] as const;
export type OpeningFilm = (typeof OPENING_FILMS)[number];
/** A film's parts: itself, its first picture (dark) and the one that stands for it where nothing moves (lit). */
export const OPENING_FILM_PARTS = ['film', 'dark', 'lit'] as const;
export type OpeningFilmPart = (typeof OPENING_FILM_PARTS)[number];
/** The colour a film starts from; when it goes into the window, and over how long (ms). */
export const OPENING_FILM = { field: '#020204', goes: 3900, over: 600 } as const;
/** The light the doors let out: how long before their film goes it begins, and how long it lasts (ms). */
export const OPENING_DOORS_LIGHT = { before: 500, lasts: 1100 } as const;

/** How long what a plan plays takes, its window ready. */
export const openingLengthOf = (plan: Pick<OpeningPlan, 'film'>): number =>
  plan.film ? OPENING_FILM.goes + OPENING_FILM.over : OPENING_MS;

/** The kinds of sound a pack may hold, by its name's ending. */
export const OPENING_SOUND_KINDS = ['mp3', 'm4a', 'wav'] as const;
export type OpeningSoundKind = (typeof OPENING_SOUND_KINDS)[number];

/** The pack's sound, as Drashti keeps it: its copy is opening/<sha256>.<kind> in the media folder. */
export interface OpeningSound {
  sha256: string;
  kind: OpeningSoundKind;
  /** Its name in the pack (sound.m4a), for File › Opening…. */
  name: string;
}

/** A sound's most bytes: a few seconds is plenty, and only its first one plays. */
export const OPENING_SOUND_MAX_BYTES = 10 * 1024 * 1024;
/** The loudest it plays (a gain, 0 to 1): gently, well under the file's own loudness. */
export const OPENING_SOUND_VOLUME = 0.25;
/** It fades in over this long from silence, and out over this long to silence (ms). */
const SOUND_IN = 300;
const SOUND_OUT = 450;

/** What is kept with the library's settings ("opening"): the photo (from Media, by id) and the pack's sound. */
export interface OpeningSetting {
  on: boolean;
  /** The opening's photo; null: Drashti's default photo. */
  photo: string | null;
  sound: OpeningSound | null;
  /** One of the films plays in the photo's place where its files are; the photo is kept for where they are not. */
  film?: OpeningFilm;
}

/** Nothing kept: on, with nothing chosen (the default photo, no sound). */
export const OPENING_DEFAULT: OpeningSetting = { on: true, photo: null, sound: null };

const SHA256 = /^[0-9a-f]{64}$/u;
/** A name as kept: NFC, its spaces made single, trimmed, and at most this long. */
const NAME_MAX = 120;

const mediaIdSchema = z.string().regex(MEDIA_ID_PATTERN);
const soundSchema = z.object({
  sha256: z.string().regex(SHA256),
  kind: z.enum(OPENING_SOUND_KINDS),
  name: z
    .string()
    .transform((n) => cutText(n.normalize('NFC').replace(/\s+/gu, ' ').trim(), NAME_MAX))
    .pipe(z.string().min(1)),
});
const settingSchema = z.object({
  on: z.boolean().optional().catch(undefined),
  photo: z.unknown().optional(),
  /** alpha.15's photos, in order (up to eight): its first is the photo now. */
  photos: z.array(z.unknown()).optional().catch(undefined),
  sound: z.unknown().optional(),
  film: z.enum(OPENING_FILMS).optional().catch(undefined),
});

/**
 * What is kept, read forgivingly: what it cannot read is left out, never the rest. alpha.15 kept several photos and
 * lines: its first photo is the photo, and its words are no more.
 */
export function readOpening(raw: unknown): OpeningSetting {
  const kept = settingSchema.safeParse(raw);
  if (!kept.success) return OPENING_DEFAULT;
  const photoOf = (p: unknown) => {
    const read = mediaIdSchema.safeParse(p);
    return read.success ? read.data : null;
  };
  // Kept by alpha.16 (null too: taken out); else alpha.15's first photo it can read.
  const photo =
    raw !== null && typeof raw === 'object' && 'photo' in raw
      ? photoOf(kept.data.photo)
      : ((kept.data.photos ?? []).map(photoOf).find((p) => p !== null) ?? null);
  const sound = soundSchema.safeParse(kept.data.sound);
  const { on = true, film } = kept.data;
  return { on, photo, sound: sound.success ? sound.data : null, ...(film ? { film } : {}) };
}

/** The photo's copy for the opening (made at the operator window's size, main/opening/opening-files.ts). */
export const openingPhotoUrl = (mediaId: string): string => `${MEDIA_SCHEME}://opening/${mediaId}`;
/** The pack's sound's copy, by its sha256 (so a new sound is never an old one remembered). */
export const openingSoundUrl = (sha256: string): string => `${MEDIA_SCHEME}://opening-sound/${sha256}`;

/** A change from the window, checked whole: the photo, a media id, or null for Drashti's default photo; or a film. */
export const openingChoiceSchema = z.union([
  z.object({ photo: mediaIdSchema.nullable() }),
  z.object({ film: z.enum(OPENING_FILMS) }),
]);

export type OpeningChoice = z.infer<typeof openingChoiceSchema>;

/** What the operator window plays. */
export interface OpeningPlan {
  /** The photo's URL. */
  photo: string;
  /** The pack's sound's URL: with the mandir's own photo only, never with the default photo or a film. */
  sound?: string;
  /**
   * The operator window is covered from its start (a Mac: a show screen over it before it was ever on screen): it waits
   * for the window to be on screen (opening:shown), OPENING_UNSEEN_HOLD_MS at most, before its second begins.
   */
  unseen?: boolean;
  /** One of the films, in the photo's place; the photo stands should the film not play. */
  film?: OpeningFilm;
}

/** Drashti's default photo, as the operator window asks for it (main/opening/opening-photo.ts says where it is). */
export const OPENING_DEFAULT_PHOTO_URL = `${MEDIA_SCHEME}://opening-default/photo`;

/**
 * What plays: the mandir's photo (its URL), with the pack's sound when there is one; with no photo (nothing chosen, or
 * the chosen one gone from Media), Drashti's default photo alone and never a sound (the owner, 11 Nov 2026); its file
 * missing (`defaultPhoto` false), nothing.
 */
export function openingPlanOf(
  photo: string | null,
  sound: string | null,
  defaultPhoto: boolean,
): OpeningPlan | null {
  if (photo !== null) return sound ? { photo, sound } : { photo };
  return defaultPhoto ? { photo: OPENING_DEFAULT_PHOTO_URL } : null;
}

/** A film's part, as the operator window asks for it (main/opening/opening-photo.ts says where it is). */
export const openingFilmUrl = (film: OpeningFilm, part: OpeningFilmPart): string =>
  `${MEDIA_SCHEME}://opening-film/${film}/${part}`;

/** How it ended, for the log: by itself, or a key, a click or a tap. */
export type OpeningEnd = 'itself' | 'key' | 'click';

/** A time in the opening's figures (ms), whole and never below 0. */
const figureMs = z
  .number()
  .min(0)
  .max(3_600_000)
  .transform((v) => Math.round(v));

/**
 * The opening's own figures as Drashti starts, as the operator window saw it: how long after the main process's answer
 * its photo was up, how long it then stood, and what let it go (`ready`: the window under it had opened; `limit`: its
 * time limit). Main writes them in the log as it ends, so a start on any computer can be read afterwards (numbers only,
 * never a name). Ended before its photo was up, both times are null.
 */
export const openingFiguresSchema = z.object({
  upMs: figureMs.nullable(),
  stoodMs: figureMs.nullable(),
  releasedBy: z.enum(['ready', 'limit']),
});

export type OpeningFigures = z.infer<typeof openingFiguresSchema>;

/** The figures as the log says them, after "Opening: ended … after N ms". */
export function openingFiguresWords({ upMs, stoodMs, releasedBy }: OpeningFigures): string {
  const photo =
    upMs === null || stoodMs === null
      ? 'its photo was never up'
      : `its photo was up after ${String(upMs)} ms and stood ${String(stoodMs)} ms`;
  return `${photo}; ${releasedBy === 'ready' ? 'the window was ready' : 'the window was not ready by its limit'}`;
}

/**
 * File › Opening…'s view: the switch; the photo, its name, whether its copy is made and whether it left Media; the
 * pack's sound, if one is kept (its copy there); and whether Drashti's default photo is there (what plays with no
 * photo chosen).
 */
export interface OpeningView {
  on: boolean;
  photo: { mediaId: string; name: string; ready: boolean; gone: boolean } | null;
  sound: { name: string; url: string } | null;
  defaultPhoto: boolean;
  /** The film chosen, if one is, and the ones whose files are on this computer (none on any but the owner's). */
  film?: OpeningFilm;
  films: readonly OpeningFilm[];
}

export type OpeningResult = { ok: true; view: OpeningView } | { ok: false; message: string };

/** A smooth turn from 0 to 1 (a raised cosine): no corner to click at either end. */
const smooth = (x: number): number => (1 - Math.cos(Math.PI * Math.min(1, Math.max(0, x)))) / 2;

/**
 * The pack's sound's loudness (a gain, 0 to 1) `t` ms into the opening, for a sound that lasts `length` ms (the
 * opening's second, or the file's own length when it is shorter): in from silence, OPENING_SOUND_VOLUME at most, and out to
 * silence at its end; silent before and after. A sound too short for both fades shares its time between them.
 */
export function openingSoundGain(t: number, length: number = OPENING_MS): number {
  const end = Math.max(0, Math.min(OPENING_MS, length));
  if (t <= 0 || t >= end) return 0;
  const share = Math.min(1, end / (SOUND_IN + SOUND_OUT));
  const inMs = SOUND_IN * share;
  const outMs = SOUND_OUT * share;
  return OPENING_SOUND_VOLUME * Math.min(smooth(t / inMs), smooth((end - t) / outMs));
}

/** That loudness at `points` even steps from the start to its end, as Web Audio's setValueCurveAtTime takes it. */
export function openingSoundCurve(length: number = OPENING_MS, points = 101): number[] {
  const end = Math.max(0, Math.min(OPENING_MS, length));
  const n = Math.max(2, points);
  return Array.from({ length: n }, (_, i) => openingSoundGain((i * end) / (n - 1), end));
}

/** The opening pack (the owner's, on the setup day): its folder of photos, of which photo 1 is the opening's. */
export const PACK_PHOTOS = 'photos';
/** A pack's photo 1 may be any of these, in any case. */
export const PACK_EXTENSIONS = ['jpg', 'jpeg', 'png'] as const;
/** Its sound, at its top: sound.mp3, sound.m4a or sound.wav. */
export const PACK_SOUND = 'sound';

const PACK_PHOTO = new RegExp(`^1\\.(${PACK_EXTENSIONS.join('|')})$`, 'iu');
const PACK_SOUND_NAME = new RegExp(`^${PACK_SOUND}\\.(${OPENING_SOUND_KINDS.join('|')})$`, 'iu');

/** The pack's photo 1 among the names in its photos folder (the first by name, should there be two), or null. */
export function packPhotoOf(names: readonly string[]): string | null {
  return [...names].sort().find((n) => PACK_PHOTO.test(n)) ?? null;
}

/** The pack's sound among the names at its top: its name and kind, null for none, or the names when it has several. */
export function packSoundOf(
  names: readonly string[],
): { name: string; kind: OpeningSoundKind } | { several: string[] } | null {
  const found = [...names].sort().filter((n) => PACK_SOUND_NAME.test(n));
  if (found.length > 1) return { several: found };
  const [name] = found;
  const kind =
    name === undefined ? undefined : OPENING_SOUND_KINDS.find((k) => name.toLowerCase().endsWith(`.${k}`));
  return name !== undefined && kind !== undefined ? { name, kind } : null;
}

const list = (items: readonly string[]) =>
  items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items.at(-1) ?? ''}`;

/** What a pack is missing (its photo 1), in words; null when it has it. */
export function packMissing(found: { photo: boolean }): string | null {
  return found.photo ? null : `The opening pack has no photo 1 (${PACK_PHOTOS}/1.jpg). Nothing was changed.`;
}

/** A pack with more than one sound, in words. */
export const packSoundsMessage = (names: readonly string[]): string =>
  `The opening pack has more than one sound (${list(names)}): keep one of them. Nothing was changed.`;

/**
 * Why the pack's sound cannot be the opening's, in words (import/media/probe.ts read what it is from its bytes), or null:
 * a sound Drashti plays, at most OPENING_SOUND_MAX_BYTES.
 */
export function packSoundProblem(sound: {
  name: string;
  bytes: number;
  kind: 'image' | 'video' | 'audio' | 'unknown';
  playable: boolean | null;
  format: string;
}): string | null {
  if (sound.bytes > OPENING_SOUND_MAX_BYTES)
    return `The opening pack’s ${sound.name} is too big: the opening’s sound can be at most ${String(
      OPENING_SOUND_MAX_BYTES / 1024 / 1024,
    )} MB, and only its first second plays. Nothing was changed.`;
  const format = sound.bytes === 0 ? 'empty file' : sound.format;
  if (sound.bytes === 0 || sound.kind !== 'audio' || sound.playable !== true)
    return `Drashti cannot play the opening pack’s ${sound.name} as it is: ${format}. Its sound must be an MP3, an M4A (AAC) or a WAV. Nothing was changed.`;
  return null;
}
