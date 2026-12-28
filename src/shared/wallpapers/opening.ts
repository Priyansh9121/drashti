import { z } from 'zod';
import { MEDIA_ID_PATTERN, MEDIA_SCHEME } from '../video-and-sound/media';
import { cutText } from '../words/text';

/*
 * The opening (Session 55, the owner's brief of 3 Nov 2026; alpha.16, his words of 11 Nov 2026: "2 seconds, one photo,
 * no words, with a smooth transition", and "the mandir's own sound from the opening pack"): two seconds as Drashti
 * starts, in the operator window only, while the window finishes starting underneath it. One photo: the opening pack's
 * photo 1, or one chosen in File › Opening… (Pro Mode); with none, Drashti's default photo (the owner's decision of 5
 * Nov 2026); should even its file be missing, Drashti's own lamp lights, alone. The photo comes in from the dark and
 * zooms gently, settling on the whole photo, and the whole goes smoothly into the window at the end; with reduced
 * motion, or the Appearance window's Interface motion Off, the photo stays still and comes and goes with a plain fade.
 * No words, no light passing over it, no sparkles.
 *
 * The pack's own sound, if its top holds one (sound.mp3, sound.m4a or sound.wav), plays gently with the mandir's
 * photo: at a low volume, faded in and out, and stopped as the two seconds end (a longer file is faded out and
 * stopped). Drashti keeps its own copy of it, as of the photo; it is never played with Drashti's default photo, and
 * Drashti ships none (nothing real goes into the app). Like the photo, it is the operator window's alone: never the
 * hall's screens, a node, the stream or a phone.
 *
 * Only opacity and transform move, each as one Web Animation the compositor plays, and the sound's loudness is set on
 * the audio thread (Web Audio), so the window's own start goes on beside them and never makes either uneven; nothing
 * in it swings in light more than once a second, far under the three a second the screens are held to
 * (shared/stream/flash.ts).
 */

/** The whole opening, in ms (one second since alpha.32, the owner's word of 29 Dec 2026; two since alpha.16; five before). */
export const OPENING_MS = 1000;
/**
 * The longest it waits for the hall's screens to draw their first frame before it plays (still, then): it never moves
 * while they are still getting ready, so it never slows them (their warm-up waits for frames that come on time).
 */
export const OPENING_HOLD_MS = 2000;
/**
 * The longest it waits for the operator window underneath to have started (Session 58, C4: Q57-32): opened, its own GPU
 * warm-up over (render/warm-up/WarmUp.tsx, over by its own limits from when the window starts under the opening's black: its
 * 8 s cap, then its last step's 6 s, X24) and its frames on time; then it moves as it would. Longer than the screens'
 * wait, as that warm-up takes seconds on a slow GPU (CI's Mac), and the opening's two seconds must never share the GPU
 * with it (Session 59: at 9 s, outlasting the cap alone, the opening moved for 17 frames while the last step ran).
 */
export const OPENING_START_HOLD_MS = 15_000;
/**
 * The longest it waits, black, for an operator window covered from its start to be on screen (alpha.28, a-openshown):
 * a Mac with one display, a show screen restored over the whole window before that window was ever on screen. A Mac
 * never counts such a window as shown, and the opening's sound made in it stayed silent (CI's Mac, P10). Uncover the
 * controls, or that screen turned off, brings the window on screen; past this limit it plays as before, unseen.
 */
export const OPENING_UNSEEN_HOLD_MS = 60_000;
/** The opening's own copy of its photo is at most this big (it fills the operator window). */
export const OPENING_COPY_WIDTH = 1920;
export const OPENING_COPY_HEIGHT = 1200;
/** A copy's most bytes (a JPEG of that size is far under it). */
export const OPENING_COPY_MAX_BYTES = 4 * 1024 * 1024;

/** When the photo has come in, and when the whole goes into the window (ms from the opening's start). */
export const OPENING_TIMES = {
  /** The photo comes in from the dark over this long. */
  fadeIn: 250,
  /** The whole fades into the window over the last of the second. */
  fadeOut: { start: OPENING_MS - 300, length: 300 },
  end: OPENING_MS,
} as const;

/**
 * The films an opening may be instead of a photo (alpha.32, the owner's words of 26 Dec 2026), our own, with no photo in
 * them and no sound (LICENSES/opening/README.md). `doors`: the doors of a mandir in the dark; a diya is lit, its light
 * climbs their carvings, they open, and Drashti stands in the opening. `hole`: a black hole comes in out of the dark with
 * its band of glowing gas, we fall into it, and Drashti comes out of its dark. `two`: another Earth comes near over a sea of clouds, the light opens, and
 * Drashti comes out of its light. `space`: low over the Moon, the Earth rises, and Drashti opens as we fall towards India. Chosen in File › Opening…, never by itself.
 */
export const OPENING_FILMS = ['doors', 'hole', 'two', 'space'] as const;
export type OpeningFilm = (typeof OPENING_FILMS)[number];
/** What stands behind the card where people sign in (alpha.32): the living Earth, or the same doors. */
export const SIGN_IN_GROUNDS = ['earth', 'doors'] as const;
export type SignInGround = (typeof SIGN_IN_GROUNDS)[number];
export const signInGroundSchema = z.object({ ground: z.enum(SIGN_IN_GROUNDS) });
/** A film's parts: itself, its first picture (dark) and the one that stands for it where nothing moves (lit). */
export const OPENING_FILM_PARTS = ['film', 'dark', 'lit'] as const;
export type OpeningFilmPart = (typeof OPENING_FILM_PARTS)[number];
/** The colour a film starts from. */
export const OPENING_FILM_FIELD = '#020204';
/** When a film hands over to the window, once its doors are open or all is dark or light, and its end. */
const FILM_TIMES = { fadeIn: 450, fadeOut: { start: 3900, length: 600 }, end: 4500 } as const;

/** The times of what a plan plays: a film's own, else the two seconds'. */
export const openingTimesOf = (plan: Pick<OpeningPlan, 'film'>) => (plan.film ? FILM_TIMES : OPENING_TIMES);

/**
 * The gentle zoom: this much closer at its nearest, as the glow blooms over the photo, from and back to the whole photo
 * (a slow Ken Burns of a few percent: 1.08 before the lamp-light reveal, gentler beside its bloom; since the owner's
 * "coulnt see the photo", 11 Dec ~23:54, it starts from the whole photo the window painted first, never jumping).
 */
export const OPENING_ZOOM = 1.05;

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

/** A sound's most bytes: a few seconds is plenty, and only its first two play. */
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
  /** One of Drashti's films plays in the photo's place; the photo is kept for when it does not. */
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

/** A change from the window, checked whole: the photo, a media id, or null for Drashti's default photo; or a film; or the sign-in page's ground. */
export const openingChoiceSchema = z.union([
  z.object({ photo: mediaIdSchema.nullable() }),
  z.object({ film: z.enum(OPENING_FILMS) }),
  signInGroundSchema,
]);

export type OpeningChoice = z.infer<typeof openingChoiceSchema>;

/** What the operator window plays. */
export interface OpeningPlan {
  /** The photo's URL; null: the lamp (Drashti's default photo's file missing). */
  photo: string | null;
  /** The pack's sound's URL: with the mandir's own photo only, never with the default photo or the lamp. */
  sound?: string;
  /** The hall's screens are still getting ready: it waits for them (OPENING_HOLD_MS at most) before it moves. */
  hold?: boolean;
  /**
   * The operator window is covered from its start (a Mac: a show screen over it before it was ever on screen): it waits
   * for the window to be on screen (opening:shown), OPENING_UNSEEN_HOLD_MS at most, before it prepares and moves.
   */
  unseen?: boolean;
  /** Drashti's default photo, nothing being chosen: shown whole, and never with a sound. */
  defaultPhoto?: boolean;
  /**
   * The default photo's push-in (alpha.28, the owner's pick of 10 Dec 2026): a two-second clip made from that photo
   * alone, its first frame the photo exactly, which plays in the photo's place with motion on (OpeningPlayer.tsx). Only
   * with the default photo, and only when its file is there.
   */
  motion?: string;
  /** One of Drashti's films: `photo` is its first picture, `motion` itself, and `still` what stands for it with motion off. */
  film?: OpeningFilm;
  still?: string;
}

/** Drashti's default photo, as the operator window asks for it (main/opening/opening-photo.ts says where it is). */
export const OPENING_DEFAULT_PHOTO_URL = `${MEDIA_SCHEME}://opening-default/photo`;
/** The default photo's push-in clip (alpha.28), beside the photo (main/opening/opening-photo.ts). */
export const OPENING_DEFAULT_MOTION_URL = `${MEDIA_SCHEME}://opening-default/motion`;

/**
 * What plays: the mandir's photo (its URL), with the pack's sound when there is one; with no photo (nothing chosen, or
 * the chosen one gone from Media), Drashti's default photo alone and never a sound (the owner, 11 Nov 2026); its file
 * missing (`defaultPhoto` false), the lamp alone. The default photo's push-in clip (alpha.28) goes with the default
 * photo alone, when its file is there (`motion`).
 */
export function openingPlanOf(
  photo: string | null,
  sound: string | null,
  defaultPhoto: boolean,
  motion = false,
): OpeningPlan {
  if (photo !== null) return sound ? { photo, sound } : { photo };
  if (!defaultPhoto) return { photo: null };
  return motion
    ? { photo: OPENING_DEFAULT_PHOTO_URL, defaultPhoto: true, motion: OPENING_DEFAULT_MOTION_URL }
    : { photo: OPENING_DEFAULT_PHOTO_URL, defaultPhoto: true };
}

/** A film's part, as the operator window asks for it (main/opening/opening-photo.ts says where it is). */
export const openingFilmUrl = (film: OpeningFilm, part: OpeningFilmPart): string =>
  `${MEDIA_SCHEME}://opening-film/${film}/${part}`;

/** What plays with a film chosen, its files there. */
export const openingFilmPlan = (film: OpeningFilm): OpeningPlan => ({
  photo: openingFilmUrl(film, 'dark'),
  motion: openingFilmUrl(film, 'film'),
  still: openingFilmUrl(film, 'lit'),
  film,
});

/** How it ended, for the log: by itself, or a key, a click or a tap. */
export type OpeningEnd = 'itself' | 'key' | 'click';

/** A time in the opening's figures (ms), whole and never below 0; null when it never got so far. */
const figureMs = z
  .number()
  .min(0)
  .max(3_600_000)
  .transform((v) => Math.round(v));

/**
 * The opening's own figures as Drashti starts (Session 58, C4: the Mac's full two seconds, Q57-32), as the operator
 * window drew it (renderer/opening/opening-figures.ts): how long it held its black from the main process's answer and
 * what let it go (`ready`: everything it waits for; `limit`: its time limit, something not ready); then, from when it
 * might move, how soon the window first drew it moving and how far into its two seconds that frame was; how long it
 * ran from that frame to its end; and its longest frame meanwhile. Main writes them in the log as it ends, so a start
 * on any computer can be read afterwards (numbers only, never a name). A figure it never got to (a key ended it
 * first) is null.
 */
export const openingFiguresSchema = z.object({
  heldMs: figureMs,
  releasedBy: z.enum(['ready', 'limit']),
  movedAfterMs: figureMs.nullable(),
  firstAtMs: figureMs.nullable(),
  ranMs: figureMs.nullable(),
  longestFrameMs: figureMs.nullable(),
});

export type OpeningFigures = z.infer<typeof openingFiguresSchema>;

/** The figures as the log says them, after "Opening: ended … after N ms" (what it never got to, left out). */
export function openingFiguresWords(f: OpeningFigures, length: number = OPENING_MS): string {
  const words = [`held ${String(f.heldMs)} ms (${f.releasedBy === 'ready' ? 'all ready' : 'its limit'})`];
  words.push(
    f.movedAfterMs === null
      ? 'never moved'
      : `first moved ${String(f.movedAfterMs)} ms after, at ${String(f.firstAtMs ?? 0)} ms of its ${String(length)}`,
  );
  if (f.ranMs !== null) words.push(`ran ${String(f.ranMs)} ms`);
  if (f.longestFrameMs !== null) words.push(`longest frame ${String(f.longestFrameMs)} ms`);
  return words.join('; ');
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
  /** The default photo's push-in clip is there (alpha.28): File › Opening…'s preview plays it too. */
  defaultMotion?: boolean;
  /** The film chosen, if one is, and the ones whose files are there. */
  film?: OpeningFilm;
  films: readonly OpeningFilm[];
  /** What stands behind the card where people sign in. */
  ground: SignInGround;
}

export type OpeningResult = { ok: true; view: OpeningView } | { ok: false; message: string };

/** A smooth turn from 0 to 1 (a raised cosine): no corner to click at either end. */
const smooth = (x: number): number => (1 - Math.cos(Math.PI * Math.min(1, Math.max(0, x)))) / 2;

/**
 * The pack's sound's loudness (a gain, 0 to 1) `t` ms into the opening, for a sound that lasts `length` ms (the two
 * seconds, or the file's own length when it is shorter): in from silence, OPENING_SOUND_VOLUME at most, and out to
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
    )} MB, and only its first two seconds play. Nothing was changed.`;
  const format = sound.bytes === 0 ? 'empty file' : sound.format;
  if (sound.bytes === 0 || sound.kind !== 'audio' || sound.playable !== true)
    return `Drashti cannot play the opening pack’s ${sound.name} as it is: ${format}. Its sound must be an MP3, an M4A (AAC) or a WAV. Nothing was changed.`;
  return null;
}
