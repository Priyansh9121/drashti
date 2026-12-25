import { z } from 'zod';
import { CALENDAR_LANGS } from '../calendar/calendar';
import { lowerThirdSchema } from '../lower-thirds/lower-thirds';
import { MESSAGE_SECONDS } from '../messages-and-timers/message-look';
import { messageLookSchema } from '../messages-and-timers/message-checks';
import { STAGE_MESSAGE_SIZES, stageColorSchema } from '../stage/stage-message';
import { hexColorSchema, idSchema } from '../slides/model-schema';
import { playingSchema } from './playing';
import {
  type AudioChoice,
  type BackgroundChoice,
  LAYER_NAMES,
  type MessageItem,
  PIP_CORNERS,
  PIP_MOTIONS,
  PIP_SIZES,
  type PipPlace,
} from './state';

/*
 * Commands are what the operator UI (and later remotes and the local API) may
 * ask the show engine to do. Everything arriving over IPC is validated with
 * these schemas; unknown keys are dropped.
 */

const id = idSchema;
const hexColor = hexColorSchema;

const background: z.ZodType<BackgroundChoice> = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('color'), color: hexColor }),
  z.object({
    kind: z.literal('media'),
    mediaId: id,
    media: z.enum(['image', 'video']),
    fit: z.enum(['fit', 'fill', 'stretch']),
    loop: z.boolean(),
  }),
]);
export const audioChoiceSchema: z.ZodType<AudioChoice> = z.object({
  id,
  title: z.string().max(300),
  mediaId: id.nullable(),
  volume: z.number().min(0).max(1),
  loop: z.boolean(),
});
const messagePart = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('text'), text: z.string().max(500) }),
  z.object({ kind: z.literal('timer'), timerId: id }),
  z.object({ kind: z.literal('samvat'), lang: z.enum(CALENDAR_LANGS) }),
]);
export const messageSchema: z.ZodType<MessageItem> = z.object({
  id,
  text: z.string().min(1).max(500),
  parts: z.array(messagePart).max(40).optional(),
  // Its own look, and how long it stays up by itself (Session 55, Part 15); the engine stamps `until`.
  look: messageLookSchema.optional(),
  seconds: z.number().int().min(MESSAGE_SECONDS.min).max(MESSAGE_SECONDS.max).optional(),
});

const playlistCursor = z.object({ playlistId: id, itemId: id });

/** Where the picture-in-picture box sits and how it looks (Session 50). */
export const pipPlaceSchema: z.ZodType<PipPlace> = z.object({
  corner: z.enum(PIP_CORNERS).nullable(),
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  size: z.enum(PIP_SIZES),
  border: z.boolean(),
  rounded: z.boolean(),
  motion: z.enum(PIP_MOTIONS),
});

/**
 * What the operator asks the box to hold (Session 50): the main process looks up a video input by its id in this
 * computer's list, never a page's own. (A window, by Show a Window…'s id, was removed after alpha.25: refused as
 * not a command.)
 */
const pipSourceChoice = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('slides') }),
  z.object({ kind: z.literal('media'), mediaId: id }),
  z.object({ kind: z.literal('input'), inputId: id }),
]);

/** A Picture in Picture layout's id (alpha.28, P10: shared/pip/pip-layouts.ts), never the layout itself. */
const pipLayoutId = z.string().min(1).max(128);

/** An audio playlist as the main process reads it from the library (its tracks in play order). */
export const musicStartSchema = z.object({
  playlistId: id,
  name: z.string().max(200),
  tracks: z
    .array(z.object({ mediaId: id, title: z.string().max(300) }))
    .min(1)
    .max(1000),
  loop: z.boolean(),
  shuffle: z.boolean(),
});

/**
 * What a phone had seen when it was pressed: the revision, and the run of the engine it is from. Once what it acts on (the
 * slide, or a Clear's own layer) is another, the press is not done (ShowEngine.movedOn; a Clear slide a moment behind
 * still is): over a Wi-Fi that broke it can come many seconds late, after the operator has gone on (alpha.31). Left out
 * (the operator's own, Companion, an older phone), it always acts.
 */
const pressSeen = {
  rev: z.number().int().nonnegative().optional(),
  session: z.string().min(1).max(128).optional(),
};

export const engineCommandSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('cueVideo'), mediaId: id, playlist: playlistCursor.optional() }),
  z.object({ type: z.literal('goVideoCue'), cueId: z.string().min(1).max(128) }),
  z.object({ type: z.literal('cancelVideoCue') }),
  z.object({
    type: z.literal('goLive'),
    presentationId: id,
    /** Position in the playing order. */
    slideIndex: z.number().int().min(0).max(100_000),
    /** The slide meant there: put up wherever it is by now, when another helper has changed the order since. */
    slideId: id.optional(),
    /** The order: an arrangement, null for every slide in order, left out for the presentation's own choice. */
    arrangementId: id.nullable().optional(),
    /** The playlist item it is played from, so Next carries on into the next item. */
    playlist: playlistCursor.nullable().optional(),
    ...pressSeen,
  }),
  /** Start a playlist item: a presentation at its first slide, or a picture, video or sound. */
  z.object({ type: z.literal('playItem'), playlistId: id, itemId: id, ...pressSeen }),
  /**
   * Repeat Slides (Session 26d): start a Repeat Slides playlist going round, from its first slide or the
   * one given; stop it, leaving the slide on the screens.
   */
  z.object({
    type: z.literal('startRepeat'),
    playlistId: id,
    slideIndex: z.number().int().min(0).max(100_000).optional(),
  }),
  z.object({ type: z.literal('stopRepeat') }),
  /**
   * The picture on the screens zoomed (1 to 4) and moved (fractions of its frame) from LIVE, for this
   * showing only (Session 26e; Pro Mode's); reset glides back to its kept look.
   */
  z.object({
    type: z.literal('zoomLive'),
    zoom: z.number().min(1).max(4),
    x: z.number().min(-1.5).max(1.5),
    y: z.number().min(-1.5).max(1.5),
    /**
     * A phone's says which showing of the picture it zoomed (Session 54, D1/D2 review): when another is up by the time
     * it arrives, it does nothing, as a Next sent with an old revision; LIVE's own, and a script's without it, act.
     */
    showing: z.string().min(1).max(128).optional(),
  }),
  z.object({ type: z.literal('resetLiveZoom'), showing: z.string().min(1).max(128).optional() }),
  /**
   * Next. A phone's or the API's carries the revision it saw (Sessions 31–36, TST-11): when the show has moved
   * since, it does nothing (changed: false), so two people pressing Next at once move one slide. The operator's
   * own Next, and one without it (Companion, an older phone), always acts. A phone's says the run of the engine
   * that revision is from too (Session 53): in another run (Drashti restarted since, its revisions from 0 again)
   * it does nothing, even at the same number.
   */
  z.object({
    type: z.literal('next'),
    ...pressSeen,
    /**
     * A phone's (alpha.23, QA23-PHONE-1: "Only PPT and PDF"), which the main process adds, the PowerPoint or PDF live:
     * Next, Previous and Back stay inside this presentation, its clicks and slides only (never what was cued, a video
     * cue or the playlist's next item), nothing changing at either end (unless the presentation loops, alpha.27: Next
     * after its last slide is its first) or once another is live. Left out: as ever.
     */
    within: id.optional(),
  }),
  z.object({ type: z.literal('previous'), within: id.optional(), ...pressSeen }),
  /**
   * Back: undoes the last Next exactly (the slide, background and sound as
   * they were) while nothing else has changed since; otherwise Previous.
   * With `within` (a phone's, QA23-PHONE-1), always Previous inside it.
   */
  z.object({ type: z.literal('back'), within: id.optional(), ...pressSeen }),
  /** The first slide of the next (or previous) playlist item that can play. */
  z.object({ type: z.literal('nextItem') }),
  z.object({ type: z.literal('previousItem') }),
  z.object({ type: z.literal('clearLayer'), layer: z.enum(LAYER_NAMES), ...pressSeen }),
  z.object({ type: z.literal('clearAll') }),
  /** Put back what Clear all took down, while nothing else has gone up since. */
  z.object({ type: z.literal('putBack') }),
  /**
   * Put it back no longer offered (alpha.27, the owner's review of 8 Dec, item 7: it lingered): the operator window
   * sends it 10 s after Clear all (operator/keys/put-back-offer.ts, its time held while the pointer or keyboard is on Put it
   * back), and Clear all is back in its place. Only the offer ends: nothing is put back or taken down.
   */
  z.object({ type: z.literal('dropPutBack') }),
  /**
   * Oops (Session 55, the owner's idea B): what was on the screens before the last change put back, one step at a time
   * (the last OOPS_STEPS at least), a video carrying on where it would be by now, as Put it back's does.
   */
  z.object({ type: z.literal('oops') }),
  z.object({ type: z.literal('setBlackout'), on: z.boolean() }),
  z.object({ type: z.literal('setTranslationHidden'), hidden: z.boolean() }),
  z.object({ type: z.literal('toggleBlackout') }),
  /**
   * The Wallpaper (Session 55, Part 13, in the Logo's place): the chosen wallpaper instead of the picture on the
   * audience screens, or the picture back; toggleWallpaper is its button and F12.
   */
  z.object({ type: z.literal('setWallpaper'), on: z.boolean() }),
  z.object({ type: z.literal('toggleWallpaper') }),
  /**
   * The live background. `slideOff`: the slide comes off in the same change, as a picture's or a video's playlist row
   * puts it up (alpha.24 bug hunt S3-1: the quick bar's picture and video pins; one Oops takes it back).
   */
  z.object({ type: z.literal('setBackground'), background, slideOff: z.literal(true).optional() }),
  /** A video input from this computer's list up as the live background (Session 50), the slide staying over it. */
  z.object({ type: z.literal('showInput'), inputId: id }),
  /**
   * LIVE's one press (Session 55): the chosen video input up as the audience's background, or, while it is up,
   * off again, the background from before it coming back. The stage never follows it.
   */
  z.object({ type: z.literal('toggleInput'), inputId: id }),
  z.object({ type: z.literal('playAudio'), audio: audioChoiceSchema }),
  z.object({ type: z.literal('showMessage'), message: messageSchema }),
  z.object({ type: z.literal('hideMessage'), messageId: id }),
  /**
   * A lower third up (Session 44), as the library has it, in place of any up now; the same one again changes
   * its words and look without playing its in again. hideLowerThird plays its out.
   */
  z.object({ type: z.literal('showLowerThird'), lowerThird: lowerThirdSchema }),
  z.object({ type: z.literal('hideLowerThird') }),
  /** Timers: only these three change what the windows count from. */
  z.object({ type: z.literal('startTimer'), timerId: id }),
  z.object({ type: z.literal('pauseTimer'), timerId: id }),
  z.object({ type: z.literal('resetTimer'), timerId: id }),
  /**
   * A message on stage screens only, for the performers; since Session 55 (Part 15) with its own size and a flash as
   * it comes up (left out: the standard size, no flash), and since 24 Nov 2026 its box's and words' colours (#rrggbb;
   * left out: amber and black, as before). clearStageMessage is its Hide.
   */
  z.object({
    type: z.literal('setStageMessage'),
    text: z.string().trim().min(1).max(300),
    size: z.enum(STAGE_MESSAGE_SIZES).optional(),
    flash: z.boolean().optional(),
    boxColor: stageColorSchema.optional(),
    textColor: stageColorSchema.optional(),
  }),
  z.object({ type: z.literal('clearStageMessage') }),
  /**
   * The stage message's colours chosen on this computer (alpha.22): the operator window's, sent as they change and as
   * it starts (left out: amber and black). A stage message sent without colours (a phone's, OSC's) takes them. Never
   * a phone's or the API's command (network-api.ts REMOTE_COMMANDS).
   */
  z.object({
    type: z.literal('setStageColours'),
    boxColor: stageColorSchema.optional(),
    textColor: stageColorSchema.optional(),
  }),
  /** Put a presentation first in line for Next (the arti at its time); clearCue takes it away. */
  z.object({ type: z.literal('cueNext'), presentationId: id, label: z.string().trim().min(1).max(120) }),
  z.object({ type: z.literal('clearCue') }),
  z.object({ type: z.literal('playCue') }),
  /**
   * Audio playlists (Session 14), on the audio layer: start one at a track
   * (the main process reads its tracks from the library), pause and play on,
   * the next or previous track, and whether it goes round again.
   */
  z.object({
    type: z.literal('playMusic'),
    music: musicStartSchema,
    index: z.number().int().min(0).max(999),
  }),
  z.object({ type: z.literal('pauseMusic') }),
  z.object({ type: z.literal('resumeMusic') }),
  z.object({ type: z.literal('musicNext') }),
  z.object({ type: z.literal('musicPrevious') }),
  z.object({ type: z.literal('setMusicLoop'), loop: z.boolean() }),
  /** Jump the background video or the sound to one of its file's markers (Session 14), in step everywhere. */
  z.object({
    type: z.literal('jumpToMarker'),
    layer: z.enum(['background', 'audio']),
    markerId: z.string().min(1).max(64),
  }),
  /**
   * Back 15 s or Forward 15 s on the background video or the sound (Session 50), in step everywhere, never past the
   * file's start or end points (Last 10 s went in alpha.21: the owner's "remove last 10s whole concept").
   */
  z.object({
    type: z.literal('skip'),
    layer: z.enum(['background', 'audio']),
    jump: z.enum(['back', 'forward']),
  }),
  /**
   * The time bar (Session 54, shared/engine/playing.ts): what plays moved to a point in its file (ms), never past its
   * start or end points; paused where it is; or played on (from its start point again, once played to its end). Each
   * lands in step everywhere, as a jump to a marker does. Simple Mode refuses the move: it shows the bar only.
   */
  z.object({
    type: z.literal('moveTo'),
    playing: playingSchema,
    toMs: z
      .number()
      .int()
      .min(0)
      .max(24 * 3600 * 1000),
  }),
  // `dragged`: the time bar's own, while a hand drags it (scrub.ts): a move, and so no step for Oops (alpha.31).
  z.object({
    type: z.literal('pausePlaying'),
    playing: playingSchema,
    dragged: z.literal(true).optional(),
  }),
  z.object({
    type: z.literal('resumePlaying'),
    playing: playingSchema,
    dragged: z.literal(true).optional(),
  }),
  /**
   * A-B repeat (alpha.20: the owner's Q60-34, his "Yes, all A" to Q60-39 P4 A; the time bar's ⋯ in Pro Mode): the
   * background video or the sound (an audio playlist's track too) goes round from A to B (ms into its file, kept between
   * its own start and end points; B before A swapped; under half a second refused), every screen and the sound in step,
   * its own points and loop kept aside until Stop, which plays on from where it is. Not a change Back or Put it back undo.
   */
  z.object({
    type: z.literal('repeatAb'),
    playing: playingSchema,
    fromMs: z
      .number()
      .int()
      .min(0)
      .max(24 * 3600 * 1000),
    toMs: z
      .number()
      .int()
      .min(0)
      .max(24 * 3600 * 1000),
  }),
  z.object({ type: z.literal('stopAb'), playing: playingSchema }),
  /**
   * One frame back or on (alpha.20, P6 (i) A), while paused: a video by one frame of its own length (ms, from its frame
   * rate: 1/120 s to 1/10 s), aimed at that frame's middle so every screen shows exactly it.
   */
  z.object({
    type: z.literal('stepFrame'),
    playing: playingSchema,
    by: z.union([z.literal(-1), z.literal(1)]),
    frameMs: z
      .number()
      .min(1000 / 120)
      .max(100),
  }),
  /** A timer up alone, in the Timer only layout, in the slide's place (Session 50: Show on the screens). */
  z.object({ type: z.literal('showTimer'), timerId: id }),
  /**
   * A timer for the audience (Session 55, Part 15): up in its own look, in place of any other up (one at a time), or
   * taken off (it fades out). Timers, the Stage screen panel and a phone show and hide it.
   */
  z.object({ type: z.literal('showAudienceTimer'), timerId: id }),
  z.object({ type: z.literal('hideAudienceTimer') }),
  /** Picture in picture (Session 50): a box up (or its picture changed), taken off, swapped, or moved. */
  z.object({
    type: z.literal('showPip'),
    source: pipSourceChoice,
    place: pipPlaceSchema.optional(),
    // Its layout (alpha.28, P10) by its id, looked up by the main process; left out: the one chosen in the library.
    layoutId: pipLayoutId.optional(),
  }),
  z.object({ type: z.literal('hidePip') }),
  z.object({ type: z.literal('swapPip') }),
  z.object({ type: z.literal('placePip'), place: pipPlaceSchema }),
  // The box up into another layout (alpha.28, P10), by its id: a built-in or one of the operator's own.
  z.object({ type: z.literal('setPipLayout'), layoutId: pipLayoutId }),
]);

export type EngineCommand = z.infer<typeof engineCommandSchema>;
export type EngineCommandType = EngineCommand['type'];

export type EngineErrorCode =
  | 'invalid-command'
  | 'forbidden'
  | 'unknown-presentation'
  | 'slide-out-of-range'
  /** The slide asked for by its id is no longer in its presentation (alpha.31). */
  | 'unknown-slide'
  | 'nothing-live'
  | 'unknown-item'
  | 'not-playable'
  | 'unknown-timer'
  | 'nothing-to-put-back'
  | 'nothing-cued'
  | 'no-music'
  | 'unknown-marker'
  | 'not-repeating'
  | 'no-picture'
  | 'unknown-input'
  | 'no-pip'
  // Back 15 s, Forward 15 s (Session 50): no video or sound there, or its length not known yet.
  | 'nothing-playing'
  | 'no-length'
  /** Next on a deck's slide still being prepared (Session 56): it waits, saying so. */
  | 'preparing'
  /** A phone's press that came once the show had moved on (alpha.31). */
  | 'moved-on';

export type CommandResult =
  { ok: true; changed: boolean; rev: number } | { ok: false; error: EngineErrorCode; message: string };

export function parseEngineCommand(
  input: unknown,
): { ok: true; command: EngineCommand } | { ok: false; message: string } {
  const result = engineCommandSchema.safeParse(input);
  if (result.success) return { ok: true, command: result.data };
  return { ok: false, message: z.prettifyError(result.error) };
}
