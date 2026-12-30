import { videoOverlapMs } from '../../../shared/video-and-sound/video-crossfade';
import { placeOf } from '../../app/uncaught';
import { type SavedVideoCue, restoredVideoCue } from '../../recovery/video-cue';
import {
  type FrameGrid,
  goOnStreamFrame,
  type CuedVideo,
  type VideoCue,
  CROSSFADE_GO_LEAD_MS,
  CROSSFADE_HOLD_MS,
  crossfadeCutNotice,
  VIDEO_GO_LEAD_MS,
  videoCueReady,
  videoFadeProgress,
} from '../../../shared/video-and-sound/video-cue';

import type { VideoEditPreparation } from '../videos/video-edit-ready';
import type { Tone } from '../../../shared/playlists/playback-settings';
import type { ShapeOverride } from '../../../shared/video-and-sound/video-shape';
import { followingItems } from './playlist-source';
import { STOPPED_REFUSAL } from '../../../shared/access/access';
import { randomUUID } from 'node:crypto';
import type { CommandResult, EngineCommand, EngineCommandType } from '../../../shared/engine/commands';
import { momentsMovedBy, PageTime } from '../../../shared/engine/moments';
import { diffState } from '../../../shared/engine/patch';
import { lowerThirdGoesAt } from '../../../shared/lower-thirds/lower-thirds';
import type { EngineSnapshotMessage } from '../../../shared/engine/protocol';
import {
  type AudienceTimerLayer,
  type AudioChoice,
  type AudioLayer,
  type BackgroundChoice,
  type BackgroundLayer,
  type CuedNext,
  ENGINE_STATE_VERSION,
  type EngineState,
  initialEngineState,
  isLayerEmpty,
  type InputBackground,
  type Layers,
  type LiveCursor,
  type LowerThirdLayer,
  type MessageItem,
  type MusicRun,
  type PipLayer,
  type PipPlace,
  type PlaylistCursor,
  type RepeatRun,
  type SlideLayer,
  UPCOMING_ITEMS,
  backgroundItemId,
  audioItemId,
  type UpcomingItem,
  type UpNext,
  type VideoClips,
  type VideoSeeks,
} from '../../../shared/engine/state';
import type { EngineTransport } from '../../../shared/engine/transport';
import type { CalendarDay } from '../../../shared/calendar/calendar';
import type { Quote } from '../../../shared/wallpapers/idle';
import { backgroundCueOf, soundCueOf } from '../../../shared/library/library';
import type { LiveLook, Movement } from '../../../shared/controls/looks';
import { CUT, type RenderSlide, type SlideElement, type Transition } from '../../../shared/slides/model';
import { isRepeatId, repeatPlaylistOf, repeatPresentationId } from '../../../shared/playlists/repeat';
import { isPassageId } from '../../../shared/library/shastra';
import { mediaInState } from '../../../shared/nodes/node-media';
import {
  type ChosenWallpaper,
  DEFAULT_WHEN_ENDS,
  type WhenEnds,
} from '../../../shared/wallpapers/wallpapers';
import type { CaptionsShown } from '../../../shared/captions/captions';
import type { VideoCaptionsShown } from '../../../shared/captions/video-captions';
import {
  backgroundShowing,
  framed,
  type LiveZoom,
  liveZoomAt,
  PLAIN,
  type PictureLook,
  slideShowing,
} from '../../../shared/slides/picture-look';
import {
  elapsedAt,
  type TimerDefinition,
  type TimerRun,
  type TimerState,
  zeroAt,
} from '../../../shared/messages-and-timers/timers';
import {
  BUILT_IN_TIMER_LOOK,
  timerAloneSlide,
  type TimerLook,
  timerShowId,
} from '../../../shared/messages-and-timers/timer-slides';
import { INPUT_FADE_MS, type VideoInput } from '../../../shared/video-and-sound/video-inputs';
import { ownOrderItem } from '../../../shared/playlists/order';
import {
  NO_STAGE,
  type StageInput,
  type StageLayout,
  type StageState,
} from '../../../shared/stage/stage-layouts';
import { type SoundLevels, type SoundState, soundFilesOf } from '../../../shared/video-and-sound/sound';
import type { EngineAction } from './actions';
import type { PipLayout } from '../../../shared/pip/pip-layouts';
import { hidePip, leavingMedia, placePip, restoredPip, setPipLayout, showPip, swapPip } from '../pip/pip';
import type { MediaMarkers, PlaybackMarker } from '../../../shared/markers';
import {
  type PlaybackClip,
  type PlaybackSeek,
  playbackAtMs,
  playbackSpanMs,
  playbackLeftMs,
} from '../../../shared/video-and-sound/media';
import { type Place, placeBeside, placeNow, withGone } from './live-place';
import { NO_PLAYLISTS, type PlayItem, type PlaylistSource } from './playlist-source';
import {
  keepMoves,
  keepRepeat,
  learnedFiles,
  operatorSound,
  playedToEnd,
  pointsAside,
  ranOn,
  resolvePlaying,
  videoFilesFor,
} from '../videos/playing';
import {
  oopsLeft,
  overAt,
  PLAY_PRESSES,
  type PlayStep,
  pressedOn,
  soundBefore,
  waitingAgain,
} from './oops-playing';
import { type Playing, type PlayingRef, playingNow, playingOf } from '../../../shared/engine/playing';
import {
  type CannotPlayTook,
  cannotPlayOff,
  coversBack,
  noPictureOff,
  oneAtATime,
  putsUp,
} from './one-at-a-time';
import { type Covers, coversOf, seenIn } from '../../../shared/engine/covers';
import {
  clipLeftMs,
  type DeckEntry,
  deckShow,
  settledStep,
  stepBack,
  stepForward,
  stepsLeft,
} from '../decks/deck-steps';
import { deckClips, lastChange, lastStep, stepOf } from '../../../shared/decks/deck-show';
import { type ChangeAhead, isChangeAhead } from '../../../shared/decks/phase2-transition-registry';
import { asPressed, drawnLength } from '../../../shared/slides/transition-registry';
import { type DeckSlide, nativeDeckMotion } from '../../../shared/decks/deck';
import {
  type AcrossStart,
  acrossLayer,
  isAcrossCue,
  keptPlaying,
  playsOn,
  startsAt,
  startsWith,
} from '../videos/across-slides';
import { reduce, sameData, theOneUp } from './reducer';
import { STAGE_RECENT, type StageCall } from '../../../shared/stage/stage-message';
import { dueActions, nextDue } from '../timers/timed';
import { type SkipJump, skipFrom } from './skip';
import type { PlayedSlide, PlayOrder, SlideSource } from './slide-source';

type Resolved =
  /** `aside`: no change to the slides, so Back and Put it back still do what they would. */
  { ok: true; actions: EngineAction[]; aside?: true } | Extract<CommandResult, { ok: false }>;
type MediaItem = Extract<PlayItem, { kind: 'media' }>;
type VideoUp = Extract<BackgroundLayer, { kind: 'media' }>;
type InputItem = Extract<PlayItem, { kind: 'input' }>;

const NO_CHANGE: Resolved = { ok: true, actions: [] };

/**
 * The file a slide's background cue (backgroundCueOf) names, by the library's name for it, when that file is missing
 * (Session 52: not found at import, or deleted from the library); null when it is there, when the cue names a video
 * input or none, and when it is the background up (`up`): deleted while it is up, it stays up until it is changed,
 * and a slide naming it carries it on, as the same file always does.
 */
function missingFile(played: PlayedSlide, up: BackgroundLayer | null): string | null {
  const cue = backgroundCueOf(played.cues);
  if (cue?.missing !== true || cue.background.kind !== 'media') return null;
  return up?.kind === 'media' && up.mediaId === cue.background.mediaId ? null : cue.name;
}

/**
 * The file a slide's sound cue (soundCueOf) names, by the library's name for it, when that file is missing (Session
 * 53), as missingFile has its background's: null when it is there, when the slide has no sound, and when it is the
 * sound playing (`up`): deleted while it plays, it plays on until it is changed, and a slide naming it carries it on.
 */
function missingSound(played: PlayedSlide, up: AudioLayer | null): string | null {
  const cue = soundCueOf(played.cues);
  if (cue?.missing !== true) return null;
  // Playing over the music (Session 55, Part 7) is playing too.
  return up?.mediaId === cue.mediaId || up?.over?.mediaId === cue.mediaId ? null : cue.name;
}

/** The operator's new sound keeps a slide's or a deck's own sound playing over the one before (Part 7). */
function keepingOver(next: AudioLayer, was: AudioLayer | null): AudioLayer {
  const over = operatorSound(was)?.over;
  return over && operatorSound(next) && next.over === undefined ? { ...next, over } : next;
}

/**
 * The music playing now under what is put back (`was`): a slide's own sound over it comes and goes with its slide, as it
 * does with no music (alpha.31); the one on all along goes on. Back keeps a deck's soundtrack besides (keptPlaying).
 */
function withItsOver(music: AudioLayer, was: AudioLayer | null): AudioLayer {
  const { over: now, ...alone } = music;
  // Alone then, the music started since: it is that sound itself.
  const over = operatorSound(was)?.over ?? (was?.cue || was?.across ? was : undefined);
  if (now?.mediaId === over?.mediaId && now?.startedAt === over?.startedAt) return music;
  return over ? { ...alone, over } : alone;
}

/**
 * Whether the engine's word on how the files play changed in the operator's levels and mutes alone (X33): a level
 * dragged, or a mute, with the rest (Audio's switch, the files' gains, the silent ones) as it was.
 */
function levelsAlone(was: SoundState | undefined, now: SoundState | undefined): boolean {
  if (!was || !now) return false;
  const { levels: _was, ...rest } = was;
  const { levels: _now, ...restNow } = now;
  return sameData(rest, restNow);
}

/** Metadata alone may update a copy of the show without invalidating a press made from that copy. */
function pressMetadataOnly(prev: EngineState, next: EngineState): boolean {
  // A first length report can create the entire videoFiles map or one of its entries.
  const marks = (files: EngineState['videoFiles']) =>
    Object.fromEntries(
      Object.entries(files ?? {})
        .map(([id, { durationMs: _length, ...rest }]) => [id, rest] as const)
        .filter(([, rest]) => Object.keys(rest).length > 0),
    );
  return diffState(prev, next, () => true).every(
    ({ path }) =>
      ['captions', 'pictures', 'opaquePictures'].includes(path[0] ?? '') ||
      (path[0] === 'sound' && ['gains', 'silent', 'levels'].includes(path[1] ?? '')) ||
      (path[0] === 'videoFiles' && sameData(marks(prev.videoFiles), marks(next.videoFiles))) ||
      // Cue (alpha.22): the pages' readiness of the same private cue; Go checks that readiness itself.
      (path[0] === 'videoCue' &&
        !!prev.videoCue &&
        prev.videoCue.id === next.videoCue?.id &&
        ['ready', 'required', 'error'].includes(path[1] ?? '')) ||
      (path[0] === 'layers' &&
        (path[1] === 'background' || path[1] === 'audio') &&
        path.at(-1) === 'durationMs'),
  );
}

/** The presses that go by the slide, the playlist and the covers: they do the same whatever else goes by itself (a33). */
const SHOW_PRESSES: ReadonlySet<string> = new Set<EngineCommandType>([
  'next',
  'previous',
  'back',
  'nextItem',
  'previousItem',
  'goLive',
  'playItem',
  'setBlackout',
  'toggleBlackout',
  'clearAll',
]);

/** What goes by itself at its time, and is none of a SHOW_PRESSES': a message, a timer, a lower third, Oops' light. */
const GOES_BY_ITSELF: ReadonlySet<string> = new Set([
  'layers.messages',
  'layers.timer',
  'layers.lowerThird',
  'messagesOff',
  'standardBandOff',
  'timerOff',
  'lowerThirdOff',
  // How the files play: a lower third's film gone with it.
  'sound',
  'canOops',
]);

const goesByItself = (path: readonly string[]): boolean =>
  GOES_BY_ITSELF.has(path[0] ?? '') || GOES_BY_ITSELF.has(path.slice(0, 2).join('.'));

/** A cue a page could not load the first frame of: Main's words to the operator (LIVE's cue card, a refused Go). */
const FIRST_FRAME_FAILED = 'The cued video could not load its first frame: Cancel and cue it again.';

/**
 * How long a Go waits for a page re-priming its cue (alpha.30, U4's stream half back with it). The stream's page says a
 * cue ready at once while it draws none of it (its warm-up, the Camera layout with nothing full frame:
 * render/video/start/warming-cue.ts), and takes that back once it draws it (withdrawVideoCue): its own first frame is still to
 * come. That page stays counted ready, so the cue stays ready and Go is never refused for it (O43, alpha.29: a refused
 * Go at the Sabha is worse than a stream joining late); a Go pressed meanwhile waits for that first frame and goes then,
 * every page from the one moment; so does a playlist's own Go at its time (U4). Past this, it goes all the same, as in
 * alpha.28 and alpha.29, and the stream joins the video late by what is left of its priming (GO_WENT_PRIMING).
 */
export const GO_WAITS_FOR_PRIMING_MS = 2000;

/**
 * The operator's notice of a held Go that went before a page re-priming its cue was primed (alpha.30): the stream's page,
 * or a hall screen once it takes back an early ready too (s61-a30-f2-early-ready).
 */
export const GO_WENT_PRIMING =
  'Go waited 2 seconds for the stream or a screen to load the cued video: it is on the screens now, and the one still loading joins it a moment late.';

/**
 * An automatic cue (a playlist's next row, its crossfade) whose first frame failed on a page is over that failure once
 * every page it waits for has said ready since (N1, BH-CUEMAIN; the owner: "fix the real bugs"). A page's decoder lost to
 * a GPU-process restart says it failed, then its retry says it came (BackgroundMedia's F17): before, that one failure
 * held the hall at the outgoing video's end until the operator acted. A page that never comes keeps it in error. A
 * manual cue keeps its error until Cancel and Cue again (video-cue.test.ts), and a reason of its own (an automatic edit
 * still preparing) is never this one.
 */
function firstFramesBack(cue: VideoCue): VideoCue {
  if (!cue.automatic || cue.error !== FIRST_FRAME_FAILED || !cue.required.every((p) => cue.ready.includes(p)))
    return cue;
  const { error: _over, ...back } = cue;
  return back;
}

/** Commands that come back to a playlist item rather than move on to it: its timer cues do not run again. */
const BACKWARDS: ReadonlySet<string> = new Set(['back', 'previous', 'previousItem', 'oops']);

/** How many of the operator's changes Oops can take back (Session 55: the owner asked for at least the last 10). */
export const OOPS_STEPS = 20;

/** What was on the screens before one of the operator's changes: Oops puts it back (Session 55). */
interface OopsStep {
  /** This step changes only secondary translated words, never a source layer. */
  translationHidden?: boolean;
  live: LiveCursor;
  layers: Layers;
  /** A Repeat Slides playlist going round then: it goes round again. */
  repeat: RepeatRun | null;
  /** Black-out and the Wallpaper just before and just after the change (alpha.24 bug hunt S2-2, coversBack). */
  covers: { before: Covers; after: Covers };
  /** When the change took the video that was up off (tookOff). */
  at?: number;
  /** This step changes only what plays: music, a Pause, a Play (alpha.31, oops-playing.ts). */
  played?: PlayStep;
}

/** When a change took the video that was up off, for goesOn; nothing when it left it up. */
function tookOff(prev: Layers, next: Layers, at: number): { at?: number } {
  const [was, is] = [prev.background, next.background];
  if (was?.kind !== 'media' || was.media !== 'video') return {};
  return is?.kind === 'media' && is.mediaId === was.mediaId && is.startedAt === was.startedAt ? {} : { at };
}

/**
 * Audio playlists play independently of the slides (Session 14): starting,
 * pausing or moving through one is not a change Back or Put it back undo,
 * and neither is a track ending and the next starting. Some of these are
 * steps for Oops, each of what plays alone (oops-playing.ts).
 */
const MUSIC_COMMANDS: ReadonlySet<string> = new Set([
  // A jump to a marker moves what plays, not the slides; so do Back 15 s and Forward 15 s
  // (Session 50).
  'jumpToMarker',
  'skip',
  // The time bar's move, Pause and Play (Session 54), whatever they move.
  'moveTo',
  'pausePlaying',
  'resumePlaying',
  // The time bar's ⋯ (alpha.20): A-B repeat, its Stop, a frame back or on.
  'repeatAb',
  'stopAb',
  'stepFrame',
  'playMusic',
  'pauseMusic',
  'resumeMusic',
  'musicNext',
  'musicPrevious',
  'setMusicLoop',
]);

/** A track whose length no window has reported this long after it started (it cannot play) is passed. */
export const MUSIC_UNKNOWN_LENGTH_MS = 20_000;

type MusicLayer = AudioLayer & { music: MusicRun };

/**
 * How a timer shown alone comes on when Drashti's slide transition is a cut (Session 50): a fade of half a
 * second, so it never just appears.
 */
export const TIMER_FADE: Transition = { kind: 'dissolve', durationMs: 500 };

/** The message a timer cue shows: one per timer (showing it again replaces it). */
export const timerMessageId = (timerId: string): string => `timer:${timerId}`;

/**
 * Where the engine finds each screen group's settings (Session 55, Part 12: Looks are gone from the window): its
 * languages, set in Screens, and the layers and slide style its role gives it (main/looks/look-service.ts).
 */
export interface LookSource {
  /** Every group's settings as they are now. */
  start(): LiveLook;
}

export interface EngineOptions {
  /** How far the computer's clock was set since this was last asked (clock-step.ts): 0 when it was not. */
  clockStep?: () => number;
  /** Trusted identities of the local pages that must load the cued first frame. */
  videoCueParticipants?: () => string[];
  /** The stream page's frame grid (S5, a21-s5), told while a cue waits: a manual Go is placed on its frames. */
  videoGoFrames?: () => FrameGrid | null;
  /** A notice for the operator (alpha.30: a Go held for a page re-priming that went late, or was refused then). */
  tellOperator?: (text: string) => void;
  /**
   * A playlist's next row cut in because its automatic crossfade's cue was still not ready CROSSFADE_HOLD_MS after the
   * outgoing video's end (K24c, alpha.30): the words for the operator, and, for the log, the pages it still waited for
   * and a page's failure, when one said its first frame failed.
   */
  crossfadeCut?: (said: { text: string; waiting: string[]; error: string | null }) => void;

  /** Logical library identity of an immutable prepared video. */
  sourceMediaId?: (mediaId: string) => string;
  /** Check new showings once; historic/recovered showings keep their immutable files. */
  prepareVideoEdits?: (previous: EngineState, next: EngineState, historic: boolean) => VideoEditPreparation;
  /** Drashti's own default transition, for presentations without one (a setting; a cut when left out). */
  defaultTransition?: () => Transition;
  /** Run `run` after `delayMs`; returns a way to cancel it (setTimeout when left out; tests run it by hand). */
  schedule?: (delayMs: number, run: () => void) => () => void;
  /** Told of a fault beside a press, which went on (meanwhile): thrown when left out. */
  onFault?: (step: string, error: unknown) => void;
  /** Each screen group's settings (none when left out: every group has the defaults). */
  looks?: LookSource;
  /**
   * Why a command is refused now, or null to run it: Simple Mode refuses Pro Mode's commands, from the window, a
   * phone or the API alike; and, by what plays (`state`, Session 54), the time bar's Pause of a single sound.
   */
  refuse?: (command: EngineCommand, state: EngineState) => string | null;
  /** A media file's length in ms, when the library knows it (learned from playing it). */
  mediaLength?: (mediaId: string) => number | null;
  /** A video's or sound's start and end points and markers (Session 14), when it has any. */
  mediaMarkers?: (mediaId: string, itemId?: string) => MediaMarkers | null;
  /** A Repeat Slides playlist's name (Session 26d), or null when it is not one. */
  repeatName?: (playlistId: string) => string | null;
  /** A picture's look (Session 26e), or null: shown as it is. */
  pictureLook?: (mediaId: string) => PictureLook | null;
  /**
   * Whether a picture's file is known to draw no see-through pixel (X11, main/media/pictures/see-through.ts), as far as read
   * yet: the screens back a deck's moving slide whose own full-slide picture is one (EngineState.opaquePictures).
   */
  pictureOpaque?: (mediaId: string) => boolean;
  /**
   * A media item's kind while it is in Media to play (not missing or deleted), or null: the picture-in-picture
   * box (Session 50) takes a picture or a video as the library has it, never as a page says.
   */
  mediaKind?: (mediaId: string) => 'image' | 'video' | 'audio' | null;
  /** Where a new picture-in-picture box goes, as the library remembers (DEFAULT_PIP_PLACE when left out). */
  pipPlace?: () => PipPlace;
  /** A Picture in Picture layout by its id, a built-in or the operator's own (alpha.28, P10: pip.ts PipLookups). */
  pipLayout?: (layoutId: string) => PipLayout | null;
  /** The layout chosen in the library for the next box (Slides big when left out). */
  pipLayoutChosen?: () => string;
  /**
   * A video input in this computer's list (Session 50: src/main/video-inputs/), by its id, or null: the only
   * place showInput and the picture-in-picture box (and restart recovery, Put it back and Back) find an input's
   * name, device and fit.
   */
  videoInput?: (inputId: string) => VideoInput | null;
  /**
   * This computer's video input of a name (Session 51: shared/video-and-sound/video-inputs.ts inputNamed), or null: the input a
   * slide's background cue names, found as the slide goes up.
   */
  inputNamed?: (name: string) => VideoInput | null;
  /** How a timer shown alone looks (Session 50): the library's default theme's words; Drashti's own when left out. */
  timerLook?: () => TimerLook;
  /**
   * How a file sounds (Session 55, Part 7, main/sound/): the gain it plays with for even loudness (1: as it is), and
   * whether it has no sound of its own; null while the library does not know (not measured yet, or not a file).
   */
  soundOf?: (mediaId: string) => { gain: number; silent: boolean } | null;
  /** Whether the music steps aside under a video with sound (Part 7, K: Audio's switch; on when left out). */
  stepsAside?: () => boolean;
  /**
   * The operator's Audio and Video levels and mutes (X33, main/sound/levels.ts): every page that plays sound plays by
   * them. Left out: both at 100 %, sound on.
   */
  levels?: () => SoundLevels;
  /** Parsed captions for a library video, with the admin’s band size and place. */
  videoCaptionsOf?: (mediaId: string) => VideoCaptionsShown | null;
  /**
   * Sound and picture… (alpha.20, main/index.ts from the library): a file's tone (none: as it is) and how much later
   * its sound comes than its picture (ms); null for none.
   */
  playbackOf?: (mediaId: string) => { tone: Tone | null; soundDelayMs: number } | null;
  /**
   * Sound and picture…'s Shape (alpha.20, x55; main/index.ts from the library): a video's own shape on the screens, or
   * null as its file says (shared/video-and-sound/video-shape.ts).
   */
  videoShape?: (mediaId: string) => ShapeOverride | null;
}

/** Where the show was: at a slide of an order. */
export interface SavedPlace {
  presentationId: string;
  slideIndex: number;
  /** Its id, and, deleted while the show was at it, the place it left (alpha.31); left out by files saved before. */
  slideId?: string;
  goneAt?: number;
  arrangementId: string | null;
}

/** What restart recovery puts back (see recovery/live-state.ts). */
export interface RestoreRequest {
  /** How far the clock had been set in all when it was saved (alpha.31, recovery/live-state.ts): said on from there. */
  clockSet?: number;
  videoCue?: SavedVideoCue | null;
  /**
   * The slide, and when it went up (Session 51; left out by files saved before): it keeps that time, so its videos
   * and their sound carry on, and it draws settled, with no entrance again.
   */
  slide:
    | (Omit<SavedPlace, 'arrangementId'> & {
        arrangementId?: string | null;
        shownAt?: number;
        /** Where the time bar had moved or paused its videos (Session 54): they carry on from there. */
        seeks?: VideoSeeks;
        /**
         * A deck's slide's step, when it was shown and how far into its clip (Session 54, C2): it comes back on that step,
         * where it would be by now. Left out by files saved before, and for any other slide.
         */
        step?: number;
        stepAt?: number;
        stepFromMs?: number;
      })
    | null;
  /** Where the show was with no slide on the screens (cleared): nothing goes up, and Next carries on from it. */
  place?: SavedPlace | null;
  /** The playlist item that was playing, so Next carries on from it. */
  playlist?: PlaylistCursor | null;
  background: BackgroundLayer | null;
  blackout: boolean;
  /** The Wallpaper was up (Session 55, Part 13): it comes back up. */
  wallpaper?: boolean;
  /** The sound, with when it started: it carries on from where it would be now. */
  audio?: AudioLayer | null;
  messages?: readonly MessageItem[];
  /** The lower third up (Session 44): it comes back still, as it was. */
  lowerThird?: LowerThirdLayer | null;
  /** The picture-in-picture box up (Session 50): it comes back still, as it was (see pip.ts restoredPip). */
  pip?: PipLayer | null;
  stageMessage?: string | null;
  /** Timer runs: a running timer carries on from its start time, a paused one keeps its count. */
  timers?: readonly { id: string; startedAt: number | null; elapsedMs: number }[];
  /** The slide was moving on by itself: it carries on with the time it had left. */
  autoAdvance?: { leftMs: number; durationMs: number } | null;
  /** A Repeat Slides playlist was going round (Session 26d): it carries on, from the slide that was up. */
  repeat?: { playlistId: string } | null;
  /** A timer shown alone (Session 50): it comes back over the slide, still, while that timer is in the library. */
  timer?: { timerId: string } | null;
  /** The stage message's size and flash (Session 55), and the last few: they come back with it. */
  stageCall?: StageCall | null;
  stageRecent?: readonly string[];
  /** A timer for the audience (Session 55): it comes back still while its timer is in the library and has not gone. */
  audienceTimer?: AudienceTimerLayer | null;
}

/** What restart recovery put back. */
export interface Restored {
  slide: boolean;
  background: boolean;
  blackout: boolean;
  /** The Wallpaper came back up (Session 55, Part 13). */
  wallpaper: boolean;
  audio: boolean;
  messages: number;
  lowerThird: boolean;
  /** The picture-in-picture box (Session 50). */
  pip: boolean;
  stageMessage: boolean;
  timers: number;
  /** The video input put back as the background (Session 50), by name (not counted in `background`), or null. */
  input: string | null;
  /** A video input that was the background but is no longer in this computer's list, by name: only said. */
  inputGone: string | null;
  /**
   * A video input that was in the picture-in-picture box but is no longer in this computer's list (Session 51), by
   * name: the box is not put back, only said. Left out when none was.
   */
  pipInputGone?: string;
  /** A timer shown alone came back over the slide (Session 50); left out when none did. */
  timer?: boolean;
  /** A timer for the audience came back (Session 55); left out when none did. */
  audienceTimer?: boolean;
}

/**
 * The show engine. It owns the live state, turns commands into actions,
 * and sends every change as a versioned patch through the transport.
 */
/** What a Next changed, so Back can undo it exactly while nothing else has changed. */
interface Step {
  live: LiveCursor;
  layers: Layers;
  /** The position and layers the Next left: still these, or Back cannot undo it. */
  toLive: LiveCursor;
  toLayers: Layers;
  /** When the Next took the video that was up off (tookOff). */
  at?: number;
}

/** What is live in the lists it plays from, each as last seen with it there. */
interface Seen {
  slide: Place<Pick<PlayedSlide, 'id' | 'autoAdvanceMs'>> | null;
  /** What it was in before each of the last ten times every slide there was replaced, for the Undo of that. */
  before?: (Place<Pick<PlayedSlide, 'id' | 'autoAdvanceMs'>> & { arrangementId: string | null })[];
  row: Place | null;
}

/** Whether its last slide is followed by its first: it goes round, and has another than the one up, unless that is gone. */
const comesRound = (order: PlayOrder, goneAt: number | undefined): boolean =>
  order.loop === true && order.slides.length > (goneAt === undefined ? 1 : 0);

/** How many Nexts Back can undo, one after another. */
const MAX_STEPS = 50;

/** Where a slide is in an order: its place nearest `near` (it can come up more than once); -1 when it is not there. */
function nearestSlide(slides: readonly PlayedSlide[], slideId: string, near: number): number {
  let best = -1;
  slides.forEach((s, i) => {
    if (s.id === slideId && (best < 0 || Math.abs(i - near) < Math.abs(best - near))) best = i;
  });
  return best;
}

/** The zero the slide up goes on at (Session 50): that showing of it, when, and whether it is a time of day. */
interface SlideZero {
  slideId: string;
  shownAt: number;
  at: number;
  ofDay: boolean;
}

interface PlaybackPoints {
  clip?: PlaybackClip;
  marks?: PlaybackMarker[];
}
type PointsLayer = PlayingRef['layer'] | 'over';
interface HeldPoints {
  startedAt: number;
  points: PlaybackPoints;
}

function withPoints<T extends PlaybackPoints>(layer: T, points: PlaybackPoints | undefined): T {
  // Going round from A to B (alpha.20): the library's points wait aside for Stop (playing.ts pointsAside).
  if (points && 'ab' in layer) return pointsAside(layer, points);
  if (!points || (sameData(layer.clip, points.clip) && sameData(layer.marks, points.marks))) return layer;
  const { clip: _clip, marks: _marks, ...rest } = layer;
  return { ...rest, ...points } as T;
}

export class ShowEngine {
  private disposed = false;
  private state: EngineState = initialEngineState();
  /** Points on the current playback clocks when an automatic import changed their library entries. */
  private readonly heldPoints: Record<PointsLayer, Map<string, HeldPoints>> = {
    background: new Map(),
    audio: new Map(),
    over: new Map(),
    slide: new Map(),
    pip: new Map(),
  };
  private revision = 0;
  /**
   * The last change a press depends on. Copies still follow every revision, but captions, levels, pictures’ copies and
   * video measurement/length metadata alone do not make a press from an older copy stale.
   */
  private showRevision = 0;
  /** The same for the SHOW_PRESSES: what went by itself costs none of them (a33). */
  private slideRevision = 0;
  /** The revision each layer, and the live cursor, last changed at: what a phone's press acts on (movedOn). */
  private readonly changedAt = new Map<string, number>();
  /** This run of the engine: its revisions start from 0 (snapshots say which run they are from). */
  readonly session = randomUUID();
  private readonly listeners = new Set<(state: EngineState) => void>();
  /**
   * What Clear all took down (from), while the layers are still what it left (to), the Repeat Slides
   * that was going round then (Put it back sets it going again), and the covers then (alpha.24 bug hunt
   * S2-2: one on then and still on stays on).
   */
  private cleared: {
    from: Layers;
    to: Layers;
    repeat: RepeatRun | null;
    covers: Covers;
    at?: number;
  } | null = null;
  /** The Nexts Back can undo, latest last. */
  private steps: Step[] = [];
  /** What Oops puts back (Session 55), latest last: before each of the operator's last OOPS_STEPS changes. */
  private oopsSteps: OopsStep[] = [];
  /** The auto-advance waiting to run, and how to cancel it. */
  private scheduled: { startedAt: number; durationMs: number } | null = null;
  private cancelScheduled: (() => void) | null = null;
  /** An audio playlist's track waiting to end (its key), and how to cancel the wait. */
  private musicWait: { key: string; cancel: () => void } | null = null;
  /** The places a fault came from, said already (meanwhile). */
  private readonly faults = new Set<string>();
  /** The slide up going on when a countdown on it reaches zero (Session 50), and how to cancel the wait. */
  private zeroWait: (SlideZero & { cancel: () => void }) | null = null;
  /** How far the computer's clock has been set in all since this run began (alpha.31): said with every message. */
  private clockSet = 0;
  private readonly pageTime = new PageTime();
  /** Waiting for something up to go by itself (Session 55: a message's time up, a timer for the audience at zero). */
  private timedWait: { key: string; cancel: () => void } | null = null;
  /** Waiting for a lower third that hides itself to go (Session 55, Part 16, R): its key, and how to cancel. */
  private lowerThirdWait: { key: string; cancel: () => void } | null = null;
  /** The background video waited for to end (Session 55, Part 6): its key, and how to cancel the wait. */
  private startWait: { key: string; cancel: () => void } | null = null;
  private cueWait: { key: string; cancel: () => void } | null = null;
  /** The pages that took back an early ready of a cue (withdrawVideoCue): still counted ready, re-priming it. */
  private priming: { cueId: string; pages: Set<string> } | null = null;
  /** A Go held for them (GO_WAITS_FOR_PRIMING_MS): its cue, pressed or the playlist's own, and how to cancel its bound. */
  private heldGo: {
    readonly cueId: string;
    pressed: boolean;
    boundAt: number;
    readonly cancel: () => void;
  } | null = null;
  private fadeWait: { key: string; cancel: () => void } | null = null;
  private cueStamp = 0;
  private canceledAutoFrom: string | null = null;
  private endWait: { key: string; cancel: () => void } | null = null;
  /**
   * The background video ended with its automatic crossfade's cue not ready (K24c): its end's key, when the hall began
   * holding its last frame for the cue, and how to cancel the wait for the hold's end.
   */
  private crossfadeHold: { key: string; since: number; cancel: () => void } | null = null;
  /**
   * For each place the show was at (Oops and Back come back to them): its slide's order and its row's playlist, as last
   * seen with them in it (alpha.31, live-place.ts).
   */
  private readonly seen = new WeakMap<LiveCursor, Seen>();
  /** How long a slide up stays by itself (null: until a press) that an import has written anew since (alpha.31). */
  private readonly staysFor = new WeakMap<SlideLayer['slide'], number | null>();
  /** The time of the change being made, read once (null between changes). */
  private at: number | null = null;
  /** The change being made only adds what is known about it (a file's length): not a change to the show. */
  private bookkeeping: boolean | 'dragged' = false;
  private restoringVideoEdits = false;
  /**
   * The chosen video input put up by LIVE's one press (Session 55, toggleInput), as it went up, and the background it
   * replaced: pressed again while that showing is still up, that background comes back.
   */
  private inputWas: { inputId: string; startedAt: number; was: BackgroundLayer | null } | null = null;
  /**
   * The stage message's colours chosen on this computer (alpha.22, setStageColours), for a message sent without its
   * own. Kept here only, never in the state: what the screens draw is the colours in the message's call, as before.
   */
  private stageColours: { boxColor?: string; textColor?: string } = {};

  constructor(
    private readonly source: SlideSource,
    private readonly transport: EngineTransport,
    private readonly clock: () => number = Date.now,
    private readonly playlists: PlaylistSource = NO_PLAYLISTS,
    private readonly options: EngineOptions = {},
  ) {}

  /** Now; during a change, the one time everything it does shares (a slide and its count start together). */
  private now(): number {
    return this.at ?? this.clock();
  }

  /** Make one change at one time. */
  private atOnce<T>(change: () => T): T {
    if (this.at !== null) return change();
    this.lookAtClock();
    this.at = this.clock();
    try {
      this.trackOver();
      return change();
    } finally {
      this.at = null;
    }
  }

  /**
   * The computer's clock set to another time since this last looked (alpha.31, clock-step.ts): everything up goes on as
   * it was, and what can still come back with it. Looked at before every change, and every CLOCK_LOOK_MS (index.ts).
   */
  lookAtClock(): void {
    const by = this.options.clockStep?.() ?? 0;
    if (by === 0) return;
    this.meanwhile(
      'the computer’s clock set',
      () => {
        this.clockSetBy(by);
      },
      undefined,
    );
  }

  private clockSetBy(by: number): void {
    this.clockSet += by;
    const moved = momentsMovedBy(by);
    const reached = by > 0 && this.timeOfDayPassed(this.clock() - by, this.clock());
    // The zero waited for is as far off as it was; one at a time of day is not, and is looked for afresh.
    if (this.zeroWait?.ofDay) {
      this.zeroWait.cancel();
      this.zeroWait = null;
    } else if (this.zeroWait) {
      this.zeroWait.at += by;
      this.zeroWait.shownAt += by;
    }
    this.cleared = moved(this.cleared);
    this.steps = moved(this.steps);
    this.oopsSteps = moved(this.oopsSteps);
    this.inputWas = moved(this.inputWas);
    if (this.crossfadeHold) this.crossfadeHold.since += by;
    if (this.heldGo) this.heldGo.boundAt += by;
    // A slide's and the box's showing are known by when they went up, which moves.
    for (const layer of ['slide', 'pip'] as const)
      for (const held of this.heldPoints[layer].values()) held.startedAt += by;
    const prev = this.state;
    const next = moved(prev);
    this.state = next;
    // Sent with nothing moved too: a page takes the new time only with this word (render/timer/clock.ts, hearClock).
    this.send(diffState(prev, next));
    if (this.disposed) return;
    this.settled(next);
    if (reached) this.atOnce(() => this.onAtZero());
  }

  /**
   * The time said to every page with nothing changed, and at no new revision (isClockWord): the computer woke up, and
   * its clock went on; and by itself where a late word could mislead them (CLOCK_WORD_MS).
   */
  sayClock(): void {
    if (this.disposed) return;
    this.lookAtClock();
    this.send([], 0);
  }

  get current(): EngineState {
    return this.state;
  }

  /**
   * The show as Drashti's own pages have it (alpha.31, PageTime): what a page says of a showing names it by this one's
   * moments, which stay when the computer's clock is set, as LIVE's words about it do.
   */
  get drawn(): EngineState {
    return this.pageTime.of(this.state, this.clockSet);
  }

  /**
   * For a start after a crash, what the place alone does not say: the slide the show is at, also once it is cleared or
   * deleted; or, a sound's row live over the slide up and that slide deleted, the place it left.
   */
  slideAt(): { slideId?: string; goneAt?: number } {
    const { live, layers } = this.state;
    const was = this.seen.get(live)?.slide;
    const id = was?.in[was.at]?.id;
    if (!was || id === undefined) return {};
    if (live.presentationId !== null) return { slideId: id };
    const { slide } = layers;
    if (slide?.slide.id !== id) return {};
    // A library that fails costs the place alone, never the save.
    const now = this.meanwhile(
      'reading the place of the slide up',
      () => {
        const list = this.source.order(slide.presentationId, null);
        // Every slide there another since: the one at its number, or the last, as where the slide itself is live.
        return list && (placeNow(was, list.slides) ?? { goneAt: Math.min(was.at, list.slides.length - 1) });
      },
      null,
    );
    return now && 'goneAt' in now ? now : {};
  }

  /** How far the computer's clock has been set in all, looked at now: the one count of it, said with every message. */
  clockSetNow(): number {
    if (this.at === null) this.lookAtClock();
    return this.clockSet;
  }

  /** The engine's time as `drawn` has it: the show's, whatever the clock was set by. */
  drawnNow(): number {
    return this.now() - this.clockSet;
  }

  /**
   * Oops, Put it back or Back can still bring back something from earlier in this run (Session 57): until none can,
   * the unused Trim cuts wait (library/media/media-removal.ts, sweepQuiet).
   */
  get remembersEarlier(): boolean {
    return this.cleared !== null || this.oopsSteps.length > 0 || this.steps.length > 0;
  }

  get rev(): number {
    return this.revision;
  }

  /** A first-frame result from a trusted page; stale showing identities do nothing. */
  reportVideoCue(cueId: string, participant: string, ready: boolean): CommandResult {
    const cue = this.state.videoCue;
    if (this.disposed || cue?.id !== cueId || !cue.required.includes(participant) || this.state.stopped)
      return this.unchanged();
    const end = cue.automatic ? this.videoEndFor(this.state) : null;
    if (end?.then === 'next' && this.now() > end.at + CROSSFADE_HOLD_MS) {
      this.videoEnded(end.key);
      if (this.state.videoCue?.id !== cueId) return this.unchanged();
    }
    // Its own word, its first frame or a failure, ends its priming (alpha.30): a Go held for it goes, or is refused.
    if (this.priming?.cueId === cueId) this.priming.pages.delete(participant);
    try {
      return this.reportedVideoCue(cue, participant, ready);
    } finally {
      this.settleHeldGo();
    }
  }

  private reportedVideoCue(cue: VideoCue, participant: string, ready: boolean): CommandResult {
    // Bookkeeping, never the operator's change: a press read a moment before it still counts (x81's freshness check).
    this.bookkeeping = true;
    try {
      return this.atOnce(() =>
        this.apply([
          {
            type: 'videoCue/set',
            cue: ready
              ? firstFramesBack({ ...cue, ready: [...new Set([...cue.ready, participant])] })
              : {
                  ...cue,
                  // A reason of its own (an automatic edit still preparing) stays: only this failure can be over.
                  error: cue.error ?? FIRST_FRAME_FAILED,
                  ready: cue.ready.filter((p) => p !== participant),
                },
          },
        ]),
      );
    } finally {
      this.bookkeeping = false;
    }
  }

  /**
   * A ready said before the page drew the cue, taken back (U4, review-2's window on 332cf1fc74): the stream's page says
   * a cue ready at once while it draws its warm-up, and once warm before Go its own first frame is still to come, so a Go
   * on that early ready cut the stream in late by its priming time. In alpha.29 it was not ready any more, and a Go
   * pressed then was refused ("still preparing": O43, the stream's half withdrawn). Now (alpha.30) it stays counted
   * ready, the cue ready and its Go never refused for it: the page is re-priming, and the operator's Go waits for its own
   * first frame, up to GO_WAITS_FOR_PRIMING_MS (the goVideoCue command), as is a playlist's own at its time (holdGo).
   */
  withdrawVideoCue(cueId: string, participant: string): CommandResult {
    const cue = this.state.videoCue;
    if (cue?.id !== cueId || !cue.ready.includes(participant) || this.state.stopped) return this.unchanged();
    const priming = this.priming?.cueId === cueId ? this.priming : { cueId, pages: new Set<string>() };
    priming.pages.add(participant);
    this.priming = priming;
    return this.unchanged();
  }

  /** The pages counted ready for this cue that are still re-priming it (withdrawVideoCue). */
  private primingFor(cue: VideoCue): string[] {
    if (this.priming?.cueId !== cue.id) return [];
    const required = this.options.videoCueParticipants?.() ?? cue.required;
    return [...this.priming.pages].filter((p) => required.includes(p) && cue.ready.includes(p));
  }

  /**
   * The operator's Go, held for a page re-priming its cue (alpha.30): it goes once none is and the cue is ready
   * (`ranOut`: at the bound, or before another of the operator's commands, so they keep their order), every page from
   * the one moment. A page loaded again meanwhile is waited for too, within the same bound; a failure is not. Gone with
   * its cue (Cancel, another cue, Stop). Refused when it goes (a page failed or not ready, the row changed), the operator
   * is told.
   */
  private settleHeldGo(ranOut = false): void {
    const held = this.heldGo;
    if (!held) return;
    const cue = this.state.videoCue;
    // An automatic Go must never enter a page's private priming. Its early Go-wait timer is not
    // the outgoing video's end: keep waiting for a frame, or let K24c cut at that end's outer bound.
    // A pressed Go retains its separate two-second bound (lead ruling, 17 Dec 22:33).
    if (
      cue?.id === held.cueId &&
      !this.state.stopped &&
      cue.automatic &&
      !held.pressed &&
      this.primingFor(cue).length > 0
    )
      return;
    if (cue?.id === held.cueId && !this.state.stopped && !ranOut) {
      const required = [...new Set(this.options.videoCueParticipants?.() ?? cue.required)];
      if (this.primingFor(cue).length > 0 || (!cue.error && !videoCueReady({ ...cue, required }))) return;
    }
    held.cancel();
    this.heldGo = null;
    if (cue?.id !== held.cueId || this.state.stopped) return;
    const late = this.primingFor(cue).length > 0;
    this.atOnce(() => {
      const go = this.goVideoCue(cue.id, cue.automatic !== undefined, held.pressed);
      if (!go.ok) {
        // The operator's, refused only now: they are told. A playlist's own shows its failure on LIVE's cue, as before.
        if (held.pressed) this.options.tellOperator?.(go.message);
        return;
      }
      this.apply(go.actions, held.pressed ? 'goVideoCue' : null);
      if (late) this.options.tellOperator?.(GO_WENT_PRIMING);
    });
  }

  /** A page reloaded: its previous decoded frame no longer exists. */
  videoCuePageJoined(participant: string): void {
    const cue = this.state.videoCue;
    if (this.disposed || !cue) return;
    const required = [...new Set(this.options.videoCueParticipants?.() ?? cue.required)];
    const ready = cue.ready.filter((p) => p !== participant && required.includes(p));
    if (sameData(required, cue.required) && sameData(ready, cue.ready)) return;
    this.bookkeeping = true;
    try {
      // A page that failed and is gone is no longer waited for (a22-review-x86 S1): the pages left may have said ready.
      this.apply([{ type: 'videoCue/set', cue: firstFramesBack({ ...cue, required, ready }) }]);
    } finally {
      this.bookkeeping = false;
    }
    // A page re-priming that is gone or loaded again is re-priming no more (primingFor): a Go held for it goes.
    this.settleHeldGo();
  }

  private sameVideoMedia(first: string, second: string): boolean {
    return (
      first === second ||
      (!!this.options.sourceMediaId &&
        this.options.sourceMediaId(first) === this.options.sourceMediaId(second))
    );
  }

  private prepareVideoCue(
    mediaId: string,
    playlist: PlaylistCursor | null,
    automatic?: VideoCue['automatic'],
  ): Resolved {
    if (this.state.videoCrossfade || this.state.videoStart)
      return {
        ok: false,
        error: 'not-playable',
        message: 'A video is starting or crossfading: wait until it finishes, then cue the video.',
      };
    if (this.options.mediaKind && this.options.mediaKind(mediaId) !== 'video')
      return {
        ok: false,
        error: 'not-playable',
        message: 'That video is not ready: find it in Media and try again once it is ready.',
      };
    const item = playlist ? this.checkItem(playlist)?.item : null;
    if (
      playlist &&
      (item?.kind !== 'media' || item.media !== 'video' || !this.sameVideoMedia(item.mediaId, mediaId))
    )
      return {
        ok: false,
        error: 'not-playable',
        message: 'That video row changed: open the playlist and cue it again.',
      };
    const id = randomUUID();
    const layer = this.backgroundLayer(
      {
        kind: 'media',
        mediaId,
        media: 'video',
        fit: 'fit',
        loop: item?.kind === 'media' && item.whenEnds === 'loop',
      },
      undefined,
      true,
      playlist?.itemId,
    );
    if (layer.kind !== 'media') return NO_CHANGE;
    const startedAt = Math.max(this.now(), this.cueStamp + 1, layer.startedAt + 1);
    this.cueStamp = startedAt;
    let background: CuedVideo = {
      ...structuredClone(layer),
      media: 'video',
      startedAt,
      cueId: id,
      seek: { at: this.now(), toMs: layer.clip?.startMs ?? 0, paused: true },
    };
    // The same new-showing resolver as ordinary playback, with only this private video in it.
    // Nothing from its temporary scene replaces LIVE; S2/S4 can compose at this one boundary.
    const edited = this.options.prepareVideoEdits?.(
      this.state,
      {
        ...this.state,
        videoCue: null,
        videoCrossfade: null,
        videoStart: null,
        layers: { ...this.state.layers, background, slide: null, pip: null, audio: null },
      },
      false,
    );
    if (edited?.message && !automatic) return { ok: false, error: 'preparing', message: edited.message };
    if (edited?.state) {
      const file = edited.state.layers.background;
      if (file?.kind !== 'media' || file.media !== 'video')
        return {
          ok: false,
          error: 'preparing',
          message: 'The edited video is not ready: open Edit video… and try Save again.',
        };
      background = {
        ...file,
        media: 'video',
        cueId: id,
        startedAt,
        seek: { at: this.now(), toMs: file.seek?.toMs ?? file.clip?.startMs ?? 0, paused: true },
      };
    }
    return {
      ok: true,
      actions: [
        {
          type: 'videoCue/set',
          cue: {
            id,
            label: item?.kind === 'media' ? item.label : 'Video',
            background,
            playlist,
            required: [...new Set(this.options.videoCueParticipants?.() ?? [])],
            ready: [],
            ...(edited?.message ? { error: edited.message } : {}),
            ...(automatic ? { automatic } : {}),
          },
        },
      ],
    };
  }

  private goVideoCue(id: string, automatic = false, early = false): Resolved {
    const cue = this.state.videoCue;
    if (cue?.id !== id)
      return { ok: false, error: 'not-playable', message: 'No video is cued: cue a video first.' };
    const required = [...new Set(this.options.videoCueParticipants?.() ?? cue.required)];
    if (!videoCueReady({ ...cue, required }))
      return {
        ok: false,
        error: 'not-playable',
        message: cue.error ?? 'The video is still preparing: wait for Cue ready before Go.',
      };
    if (cue.playlist) {
      const item = this.checkItem(cue.playlist)?.item;
      if (item?.kind !== 'media' || !this.sameVideoMedia(item.mediaId, cue.background.mediaId))
        return {
          ok: false,
          error: 'not-playable',
          message: 'That video row changed: Cancel and cue it again.',
        };
    }
    // A manual Go is placed on the stream's own frames when its page has told them (a21-s5): every page still starts
    // at this one moment, and the stream's first frame after it already moves. An automatic one keeps its moment.
    const earliest = this.now() + VIDEO_GO_LEAD_MS;
    // A press on a ready automatic crossfade (QA23-FADE-9, the owner: "Blend 1 s after the press (Rec.)") blends a
    // second after the press, so each page's incoming sound starts early, unheard behind its lead, as an automatic
    // crossfade's does; never later than the playlist's own moment. A cut (no crossfade) keeps its one Go lead.
    const pressed =
      early && (cue.automatic?.durationMs ?? 0) > 0
        ? Math.min(this.now() + CROSSFADE_GO_LEAD_MS, cue.automatic?.at ?? Infinity)
        : 0;
    const at = automatic
      ? Math.max(earliest, early ? pressed : (cue.automatic?.at ?? 0))
      : goOnStreamFrame(earliest, this.options.videoGoFrames?.() ?? null);
    const background = { ...cue.background, seek: { at, toMs: cue.background.clip?.startMs ?? 0 } };
    const from = this.state.layers.background;
    const fade =
      from?.kind === 'media' && from.media === 'video'
        ? {
            id: cue.id,
            from: { ...from, media: 'video' as const },
            at,
            durationMs: automatic ? (cue.automatic?.durationMs ?? 0) : 0,
          }
        : null;
    return {
      ok: true,
      actions: [
        {
          type: 'videoStart/set',
          start: {
            id: cue.id,
            at,
            mediaIds: [...new Set([...mediaInState(this.state).now, ...soundFilesOf(this.state)])],
            soundIds: soundFilesOf(this.state),
          },
        },
        { type: 'videoCue/set', cue: null },
        { type: 'videoCrossfade/set', fade },
        ...(cue.playlist ? [{ type: 'live/item' as const, playlist: cue.playlist }] : []),
        { type: 'layer/clear', layer: 'slide', at },
        { type: 'background/set', background },
      ],
    };
  }

  /**
   * The operator's Go (alpha.30): on a cue a page is re-priming (withdrawVideoCue), held for its first frame (holdGo); a
   * second press meanwhile changes nothing. Refused at once as before when the cue is not ready.
   */
  private pressGo(cueId: string): Resolved {
    const cue = this.state.videoCue;
    const go = this.goVideoCue(cueId, cue?.automatic !== undefined, true);
    if (!go.ok || !cue || this.primingFor(cue).length === 0) return go;
    this.holdGo(cue.id, true);
    return NO_CHANGE;
  }

  /**
   * A Go held for a page re-priming its cue, up to GO_WAITS_FOR_PRIMING_MS, then given (settleHeldGo): the operator's,
   * or a playlist's own at its time (its moment kept when that page is primed by then: U4, as in alpha.29's Main).
   */
  private holdGo(cueId: string, pressed: boolean): void {
    const held = this.heldGo;
    if (held?.cueId === cueId) {
      if (!pressed || held.pressed) return;
      // Keep an earlier bound only while its absolute deadline is still ahead. A delayed automatic
      // callback must not become the manual bound after promotion; repeated presses never extend it.
      if (this.now() < held.boundAt) {
        held.pressed = true;
        return;
      }
    }
    this.heldGo?.cancel();
    const next = {
      cueId,
      pressed,
      boundAt: this.now() + GO_WAITS_FOR_PRIMING_MS,
      cancel: (): void => undefined,
    };
    this.heldGo = next;
    next.cancel = this.wait(GO_WAITS_FOR_PRIMING_MS, () => {
      if (this.heldGo !== next) return;
      this.settleHeldGo(true);
    });
  }

  /** Prepare only the next playable video in the playlist's already saved playing order. */
  private automaticVideoCue(): Resolved | null {
    const state = this.state;
    const bg = state.layers.background;
    const cursor = state.live.playlist;
    if (
      !cursor ||
      state.videoStart ||
      state.videoCrossfade ||
      state.blackout ||
      state.wallpaper ||
      state.stopped ||
      state.layers.slide ||
      state.layers.pip ||
      state.live.presentationId !== null ||
      bg?.kind !== 'media' ||
      bg.media !== 'video' ||
      bg.loop ||
      bg.ab ||
      bg.seek?.paused ||
      !bg.durationMs ||
      this.whenEndsOf(state, bg.mediaId) !== 'next'
    )
      return null;
    const ms = this.playlists.crossfadeMs?.(cursor.playlistId) ?? 0;
    if (!(ms > 0)) return null;
    const items = this.playlists.items(cursor.playlistId) ?? [];
    const index = items.findIndex((i) => i.id === cursor.itemId);
    if (index < 0) return null;
    const following = followingItems(
      items,
      index,
      1,
      this.playlists.repeatAll?.(cursor.playlistId) ?? false,
    ).find((i) => i.kind !== 'skip');
    if (following?.kind !== 'media' || following.media !== 'video') return null;
    const from = `${bg.mediaId}@${bg.startedAt}`;
    if (this.canceledAutoFrom === from) return null;
    const existing = state.videoCue;
    if (existing && !existing.automatic) return null;
    const pinned =
      existing?.automatic?.from === from &&
      this.sameVideoMedia(existing.background.mediaId, following.mediaId) &&
      existing.playlist?.itemId === following.id
        ? existing
        : null;
    const length = pinned?.background.durationMs ?? this.options.mediaLength?.(following.mediaId);
    if (!length || length <= 0) return null;
    const points = pinned ? pinned.background.clip : this.clipOf(following.mediaId, following.id).clip;
    const span = playbackSpanMs(points, length);
    const outgoing = playbackSpanMs(bg.clip, bg.durationMs);
    // Use the prepared copy's output time; speed/trim must never be counted a second time.
    const durationMs = videoOverlapMs(ms, span.end - span.start, outgoing.end - outgoing.start);
    if (durationMs <= 0) return null;
    const at = this.now() + playbackLeftMs(bg, bg.durationMs, this.now()) - durationMs;
    if (pinned) {
      const automatic = { from, at, durationMs };
      return sameData(pinned.automatic, automatic)
        ? NO_CHANGE
        : { ok: true, actions: [{ type: 'videoCue/set', cue: { ...pinned, automatic } }] };
    }
    return this.prepareVideoCue(
      following.mediaId,
      { playlistId: cursor.playlistId, itemId: following.id },
      { from, at, durationMs },
    );
  }

  private scheduleVideoCue(): void {
    const start = this.state.videoStart;
    const startKey = start ? `${start.id}@${start.at}` : null;
    if (startKey !== this.startWait?.key) {
      this.startWait?.cancel();
      this.startWait = null;
      if (start && startKey)
        this.startWait = {
          key: startKey,
          cancel: this.wait(Math.max(0, start.at - this.now()), () => {
            this.startWait = null;
            this.atOnce(() => {
              const current = this.state.videoStart;
              if (current?.id === start.id) {
                if (this.now() >= current.at) this.apply([{ type: 'videoStart/set', start: null }]);
                else this.scheduleVideoCue();
              }
            });
          }),
        };
    }
    const fade = this.state.videoCrossfade;
    const fadeKey = fade && fade.pausedAt === undefined ? `${fade.id}@${fade.at}` : null;
    if (fadeKey !== this.fadeWait?.key) {
      this.fadeWait?.cancel();
      this.fadeWait = null;
      if (fade && fadeKey)
        this.fadeWait = {
          key: fadeKey,
          cancel: this.wait(Math.max(0, fade.at + fade.durationMs - this.now()), () => {
            this.fadeWait = null;
            const current = this.state.videoCrossfade;
            if (current?.id !== fade.id) return;
            if (videoFadeProgress(current, this.clock()) >= 1)
              this.atOnce(() => this.apply([{ type: 'videoCrossfade/set', fade: null }]));
            else this.scheduleVideoCue();
          }),
        };
    }
    const prepared = this.automaticVideoCue();
    if (prepared?.ok && prepared.actions.length) {
      this.apply(prepared.actions);
      return;
    }
    const bg = this.state.layers.background;
    if (prepared === null && this.state.videoCue?.automatic && !(bg?.kind === 'media' && bg.seek?.paused)) {
      this.apply([{ type: 'videoCue/set', cue: null }]);
      return;
    }
    const cue = this.state.videoCue;
    const want =
      cue?.automatic &&
      !cue.error &&
      videoCueReady(cue) &&
      this.state.layers.background?.kind === 'media' &&
      !this.state.layers.background.seek?.paused
        ? cue
        : null;
    const automatic = want?.automatic;
    const key = want && automatic ? `${want.id}@${automatic.at}` : null;
    if (key === this.cueWait?.key) return;
    this.cueWait?.cancel();
    this.cueWait = null;
    if (want && automatic && key)
      this.cueWait = {
        key,
        // A crossfade's Go a second ahead (QA23-FADE-9), a plain Next item's one Go lead ahead, as before.
        cancel: this.wait(
          Math.max(
            0,
            automatic.at - (automatic.durationMs > 0 ? CROSSFADE_GO_LEAD_MS : VIDEO_GO_LEAD_MS) - this.now(),
          ),
          () => {
            this.cueWait = null;
            this.atOnce(() => {
              const shown = this.goVideoCue(want.id, true);
              if (!shown.ok) return;
              // A page re-priming it (alpha.30): held for its first frame, a bounded while (holdGo), this wait kept
              // as done meanwhile so it is not armed again.
              const now = this.state.videoCue;
              if (now?.id !== want.id || this.primingFor(now).length === 0) {
                this.apply(shown.actions);
                return;
              }
              this.holdGo(want.id, false);
              this.cueWait = { key, cancel: () => undefined };
            });
          },
        ),
      };
  }

  /** A press may have missed metadata, but never a show change, a future revision or another engine run. */
  acceptsPress(rev: number, session: string = this.session, press?: string): boolean {
    const since = press !== undefined && SHOW_PRESSES.has(press) ? this.slideRevision : this.showRevision;
    return session === this.session && rev >= since && rev <= this.revision;
  }

  /**
   * Whether what a phone's press acts on is no longer what the phone saw: Clear's own layer, or the slide. Anything else
   * that went up or came off meanwhile (a timer, a message, a lower third) never costs a press. Next keeps its stricter
   * rule (acceptsPress): it also acts on a cue.
   */
  private movedOn(
    { rev, session }: { rev?: number | undefined; session?: string | undefined },
    acted: readonly string[],
  ): boolean {
    if (session !== undefined && session !== this.session) return true;
    if (rev === undefined) return false;
    return rev > this.revision || acted.some((part) => (this.changedAt.get(part) ?? 0) > rev);
  }

  snapshot(): EngineSnapshotMessage {
    if (this.at === null) this.lookAtClock();
    return {
      kind: 'snapshot',
      version: ENGINE_STATE_VERSION,
      rev: this.revision,
      state: this.state,
      sentAt: this.now(),
      session: this.session,
      ...(this.clockSet === 0 ? {} : { clockSet: this.clockSet }),
    };
  }

  dispatch(command: EngineCommand): CommandResult {
    // Drashti stopped (Session 54, access by Gmail): nothing changes the show any more.
    if (this.state.stopped) return { ok: false, error: 'forbidden', message: STOPPED_REFUSAL };
    const refused = this.options.refuse?.(command, this.state) ?? null;
    if (refused !== null) return { ok: false, error: 'forbidden', message: refused };
    // A Next sent with the revision it saw, the show having moved since (Sessions 31–36, TST-11), or seen in another
    // run of the engine (Session 53: a page's copy from before Drashti restarted, whatever the number): nothing.
    if (
      command.type === 'next' &&
      ((command.rev !== undefined && !this.acceptsPress(command.rev, command.session, command.type)) ||
        (command.session !== undefined && command.session !== this.session))
    )
      return this.unchanged();
    // A phone's other presses (alpha.31): one that comes late over a broken Wi-Fi never undoes what the operator did
    // meanwhile, and says so.
    if (
      command.type !== 'next' &&
      'rev' in command &&
      this.movedOn(command, command.type === 'clearLayer' ? [command.layer] : ['live', 'slide'])
    )
      return command.type === 'clearLayer' && isLayerEmpty(this.state.layers, command.layer)
        ? // Taken off already, by the operator in the same moment: as asked.
          this.unchanged()
        : {
            ok: false,
            error: 'moved-on',
            message: 'The show had moved on before this came through. Press it again if you still want it.',
          };
    // The operator's Go held for a page re-priming goes before any other of their commands, so they keep their order
    // (a slide after Go stays up); Cancel drops it, and another press of Go changes nothing (alpha.30).
    if (this.heldGo && command.type !== 'goVideoCue' && command.type !== 'cancelVideoCue')
      this.settleHeldGo(true);
    try {
      return this.dispatched(command);
    } finally {
      this.settleHeldGo();
    }
  }

  private dispatched(command: EngineCommand): CommandResult {
    return this.atOnce(() => {
      const resolved = this.resolve(command);
      if (!resolved.ok) return resolved;
      if (!MUSIC_COMMANDS.has(command.type) && !resolved.aside) {
        const done = this.apply(resolved.actions, command.type);
        if (command.type !== 'back' && command.type !== 'putBack' && command.type !== 'oops') return done;
        // The slide they bring back exactly names a file found since as missing no more (Session 52): afterwards, as
        // bookkeeping, so Back after Back still undoes each Next exactly (the layers it left are those objects).
        const said = this.refreshFiles();
        return said.ok && said.changed ? said : done;
      }
      // An audio playlist: not a change to the slides, so Back and Put it back still do what they would.
      this.bookkeeping = 'dragged' in command && command.dragged ? 'dragged' : true;
      try {
        return this.apply(resolved.actions, command.type);
      } finally {
        this.bookkeeping = false;
      }
    });
  }

  /** Called after every change, once the change has been sent to the windows. */
  onChange(listener: (state: EngineState) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /**
   * Put back what was live before an unexpected stop: the slide (without
   * running its cues again, so a background cleared since stays cleared),
   * the playlist item it was played from, the background as it was (a video
   * carries on from where it would be now), and black-out. A slide or item
   * that no longer exists is left out.
   */
  restore(request: RestoreRequest): Restored {
    for (const layer of Object.values(this.heldPoints)) layer.clear();
    this.lookAtClock();
    this.clockSet += request.clockSet ?? 0;
    return this.atOnce(() => this.restoreAt(request));
  }

  private restoreAt(request: RestoreRequest): Restored {
    const actions: EngineAction[] = [];
    let slide = false;
    let was: Seen['slide'] = null;
    const playlist = request.playlist ? this.checkItem(request.playlist) : null;
    const at: RestoreRequest['slide'] = request.slide ?? request.place ?? null;
    // Under a timer shown alone the slide was not on the screens: that timer deleted by now, it does not go up.
    const wanted = request.timer?.timerId;
    const alone = wanted === undefined ? undefined : this.state.timers.find((t) => t.id === wanted);
    const up = wanted === undefined || alone !== undefined ? request.slide : null;
    if (at) {
      const { presentationId, arrangementId, shownAt, seeks, step, stepAt, stepFromMs } = at;
      const savedIndex = at.slideIndex;
      const order = this.source.order(presentationId, arrangementId);
      // By its id (alpha.31), by its number only in a file saved before. No longer in the order (deleted, imported again
      // or left out while it was up), none goes up: the one at its number is one nobody chose.
      const { slideId, goneAt } = at;
      const placeOf = (id: string) => nearestSlide(order?.slides ?? [], id, savedIndex);
      let slideIndex = slideId !== undefined ? placeOf(slideId) : goneAt === undefined ? savedIndex : -1;
      // A verse's piece ("#2.3"), and its verse in fewer pieces now (the stream off since, another Look): its first.
      if (slideIndex < 0 && slideId !== undefined && isPassageId(presentationId))
        slideIndex = placeOf(slideId.replace(/\.\d+$/u, '.1'));
      const found = order?.slides[slideIndex];
      const from = playlist?.item.kind === 'presentation' && playlist.item.presentationId === presentationId;
      // Not at its place any more (deleted, imported again, one of a chorus's places taken out): the show is at the place
      // it left all the same, so Next and Back go on from there, as with no stop.
      const count = order?.slides.length ?? 0;
      const place = Math.min(goneAt ?? savedIndex, count);
      const gone = !found || (goneAt !== undefined && order.slides[goneAt]?.id !== slideId);
      // Cleared before the stop: at its place too, and nothing goes up.
      const left =
        order && (gone || !up)
          ? {
              ...(gone
                ? { slideIndex: Math.max(0, Math.min(place, count - 1)), goneAt: place }
                : { slideIndex }),
              slideCount: count,
              arrangementId: order.arrangementId,
            }
          : null;
      if (order && found && up) {
        // From when it went up (Session 51), as a message is (Session 27): its videos and their sound carry
        // on where they would be, and what draws from that time (a lower third's in) is long over. Since Session 3 it
        // went up again at the restart. Never from a time to come (a clock set back since).
        const at = shownAt === undefined ? {} : { at: Math.min(shownAt, this.now()) };
        // Its background cue's file still missing (Session 52) is said again, as when it went up: its cues do not run
        // again, so the background is the one put back below, as it was (never that file itself, named over it). So
        // are a video input it names that this computer has none of (Session 53: since Session 51 said only as it went
        // up), and its sound cue's file still missing (Session 53), the sound put back below as it was.
        const named = backgroundCueOf(found.cues)?.background;
        const inputMissing =
          named?.kind === 'input' && (this.options.inputNamed?.(named.name) ?? null) === null
            ? named.name
            : null;
        actions.push(
          this.showAction(presentationId, slideIndex, order, found, from ? playlist.cursor : null, {
            ...at,
            inputMissing,
            fileMissing: missingFile(found, request.background),
            soundMissing: missingSound(found, request.audio ?? null),
            // Its videos where the time bar left them (Session 54), carrying on from there.
            ...(seeks ? { seeks } : {}),
            // A deck's slide on the step it was at (Session 54, C2), its clip where it would be by now.
            ...(found.slide.deck && step !== undefined
              ? {
                  deck: {
                    step: Math.min(Math.max(0, step), lastStep(found.slide.deck)),
                    stepAt: Math.min(stepAt ?? shownAt ?? this.now(), this.now()),
                    stepFromMs: stepFromMs ?? 0,
                  },
                }
              : {}),
          }),
        );
        slide = true;
        // A sound's row live over it: Next goes on from the sound (alpha.31; before, along the slides under it).
        if (playlist && !from) actions.push({ type: 'live/item', playlist: playlist.cursor });
        else if (left) actions.push({ type: 'live/move', ...left });
      } else if (left && (from || !playlist) && !(up && repeatPlaylistOf(presentationId))) {
        const live = { presentationId, ...left, playlist: from ? playlist.cursor : null };
        actions.push({ type: 'show/put', live, layers: this.state.layers });
      } else if (playlist) actions.push({ type: 'live/item', playlist: playlist.cursor });
      if (left) was = { in: [found ?? { id: slideId ?? '' }], at: 0 };
      // A sound's row live over it: where it is in what it plays in, for a second stop (slideAt).
      if (order && slide && playlist && !from) was = { in: order.slides, at: slideIndex };
    } else if (
      playlist?.item.kind === 'media' ||
      playlist?.item.kind === 'input' ||
      playlist?.item.kind === 'skip'
    ) {
      // A picture, video or sound item, or a video input's (Session 51); or one that reads as nothing to play now,
      // its file or its input not here since the restart: Next carries on from its place, never from the start.
      actions.push({ type: 'live/item', playlist: playlist.cursor });
    }
    // A timer shown alone (Session 50) comes back over it as it was, still: no transition plays again.
    if (alone) actions.push({ type: 'slide/put', layer: this.timerLayer(alone, null) });
    // A video input (Session 50) comes back while it is still in this computer's list, as the list has it now;
    // one no longer there is only said. Whether its camera is plugged in only the screens can tell: the first
    // to draw it says (src/main/video-inputs/), and one that is not there comes off again, named.
    const wasInput = request.background?.kind === 'input' ? request.background : null;
    const input = wasInput ? this.asListed(wasInput) : null;
    let background = wasInput ? input : request.background;
    // A video keeps its start time and its last jump, so it carries on where it would be now, between its start
    // and end points (Session 51: since Session 14 it came back as if never jumped, over the whole file).
    if (background?.kind === 'media') {
      const { clip: _clip, marks: _marks, ...played } = background;
      const itemId = backgroundItemId(played, playlist?.cursor.itemId);
      background = {
        ...played,
        ...(played.media === 'video' ? { sourceItemId: itemId ?? null } : {}),
        ...this.libraryOf(played.mediaId, played.durationMs, itemId),
      };
    }
    if (background) actions.push({ type: 'background/set', background });
    if (request.blackout) actions.push({ type: 'blackout/set', on: true });
    if (request.wallpaper) actions.push({ type: 'wallpaper/set', on: true });
    // The sound keeps its start time and its last jump, so it carries on where it would be now, as a video does.
    if (request.audio) {
      const { clip: _clip, marks: _marks, over, ...played } = request.audio;
      // A slide's or a deck's own sound over the music (Session 55, Part 7) comes back over it, the same way.
      const above = over
        ? (({ clip: _c, marks: _m, ...rest }) => ({
            ...rest,
            ...this.libraryOf(rest.mediaId, rest.durationMs, audioItemId(rest)),
          }))(over)
        : null;
      const audio = {
        ...played,
        ...this.libraryOf(played.mediaId, played.durationMs, audioItemId(played)),
        ...(above ? { over: above } : {}),
      };
      actions.push({ type: 'audio/set', audio });
    }
    if (request.videoCue) {
      const cue = restoredVideoCue(request.videoCue, this.options.videoCueParticipants?.() ?? [], this.now());
      if (this.options.mediaKind && this.options.mediaKind(cue.background.mediaId) !== 'video')
        cue.error = 'The cued file is not ready: find it in Media and cue it again.';
      actions.push({ type: 'videoCue/set', cue });
    }
    // A message up for a set time comes back for the rest of it (Session 55); one whose time is up by now does not.
    const back = (request.messages ?? []).filter((m) => m.until === undefined || m.until > this.now());
    for (const message of back) actions.push({ type: 'message/show', message });
    if (request.lowerThird) actions.push({ type: 'lowerThird/show', layer: request.lowerThird });
    // The picture-in-picture box (Session 50): a video input only while it is in the list (one no
    // longer there is only said, Session 51; whether its camera is there the screens tell, as for the background's).
    // A video from Media in it carries on between its file's points as the library has them now (Session 53).
    const box = restoredPip(request.pip ?? null, this.options);
    if (box.layer) actions.push({ type: 'pip/set', layer: this.pipClips(box.layer) });
    if (request.stageMessage)
      actions.push({
        type: 'stage/message',
        text: request.stageMessage,
        // With its size and flash (Session 55); its flash long over.
        ...(request.stageCall ? { call: request.stageCall } : {}),
      });
    // The last few stage messages, a tap away again (Session 55): the one up joins them as it comes back.
    const recent = (request.stageRecent ?? [])
      .filter((t) => t !== request.stageMessage)
      .slice(0, STAGE_RECENT);
    // Timers that still exist: running ones count on from their start, paused ones keep their count.
    let timers = 0;
    for (const t of request.timers ?? []) {
      if (!this.state.timers.some((x) => x.id === t.id)) continue;
      actions.push({
        type: 'timer/run',
        timerId: t.id,
        run: { startedAt: t.startedAt, elapsedMs: t.elapsedMs },
      });
      timers++;
    }
    // A timer for the audience (Session 55) comes back still, while its timer is in the library; one that went by
    // itself at zero meanwhile is taken off again at once (scheduleTimed).
    const shownTimer = request.audienceTimer ?? null;
    const timerBack =
      shownTimer !== null && this.state.timers.some((t) => t.id === shownTimer.timerId) ? shownTimer : null;
    if (timerBack) actions.push({ type: 'timer/show', layer: timerBack });
    // Repeat Slides carries on going round, when its slide came back.
    const repeating = request.repeat ? this.repeatRun(request.repeat.playlistId) : null;
    if (slide && repeating && request.slide?.presentationId === repeatPresentationId(repeating.playlistId))
      actions.push({ type: 'repeat/set', repeat: repeating });
    this.restoringVideoEdits = true;
    try {
      this.apply(actions);
    } finally {
      this.restoringVideoEdits = false;
    }
    // Gone, and at the place it left, or under a sound's row: the next change of its slides is told from there.
    const { live } = this.state;
    if (was && (slide || live.goneAt !== undefined)) {
      const slides = this.orderOf(live)?.slides ?? null;
      this.seen.set(live, this.seeing(live, { slide: was, row: null }, slides));
    }
    // A video or a video input under black-out or the Wallpaper (a file saved before Session 56 could hold both) did not
    // come back: the cover did (one-at-a-time.ts), so the notice never names it.
    const kept = this.state.layers.background !== null;
    if (recent.length > 0) {
      const stageRecent = [...(this.state.stageRecent ?? []), ...recent].slice(0, STAGE_RECENT);
      if (!sameData(this.state.stageRecent ?? [], stageRecent))
        this.apply([{ type: 'stage/recent', recent: stageRecent }]);
    }
    // A slide that was moving on by itself carries on with the time it had left.
    const advance = request.autoAdvance;
    if (slide && advance && advance.leftMs >= 0 && advance.durationMs > 0) {
      const left = Math.min(advance.leftMs, advance.durationMs);
      this.apply([
        {
          type: 'advance/set',
          autoAdvance: {
            startedAt: this.now() - (advance.durationMs - left),
            durationMs: advance.durationMs,
          },
        },
      ]);
    }
    return {
      slide,
      background: background !== null && background.kind !== 'input' && kept,
      blackout: request.blackout && this.state.blackout,
      wallpaper: request.wallpaper === true && this.state.wallpaper,
      // Not an audio playlist that would have ended meanwhile (caughtUp took it off): the notice says no sound.
      audio: Boolean(request.audio) && this.state.layers.audio !== null,
      messages: request.messages?.length ?? 0,
      lowerThird: Boolean(request.lowerThird),
      pip: box.layer !== null,
      stageMessage: Boolean(request.stageMessage),
      timers,
      input: kept ? (input?.name ?? null) : null,
      inputGone: wasInput && !input ? wasInput.name : null,
      ...(box.inputGone === null ? {} : { pipInputGone: box.inputGone }),
      ...(alone ? { timer: true } : {}),
      ...(timerBack ? { audienceTimer: true } : {}),
    };
  }

  /**
   * A video input changed in this computer's list while it is up (Session 50: renamed, another device, fit or
   * fill): the screens follow at once, the input carrying on. Not a change to the show: what Back and Put it
   * back would undo stays.
   */
  refreshInput(input: VideoInput): CommandResult {
    const actions: EngineAction[] = [];
    const bg = this.state.layers.background;
    if (bg?.kind === 'input' && bg.inputId === input.id) {
      const next: InputBackground = { ...bg, name: input.name, device: input.device, fit: input.fit };
      actions.push({ type: 'background/set', background: next });
    }
    // The same input in the picture-in-picture box (Session 50, section 8's review): it follows too.
    const box = this.state.layers.pip;
    if (box?.source.kind === 'input' && box.source.inputId === input.id)
      actions.push({
        type: 'pip/set',
        layer: { ...box, source: { ...box.source, name: input.name, device: input.device } },
      });
    if (actions.length === 0) return this.unchanged();
    this.bookkeeping = true;
    try {
      return this.apply(actions);
    } finally {
      this.bookkeeping = false;
    }
  }

  /**
   * The library's media changed (Session 52: a file found by Find missing media… or imported again, a deletion
   * undone, a conversion's copy bringing a deleted file back): the slide up names its background file (or its sound
   * file, Session 53) as missing no more once its cue no longer reads missing, as LIVE's line for a video input goes
   * once Media has it. The background (and the sound) stays as it was until the slide goes up again. Not a change to
   * the show: what Back and Put it back would undo stays. Run after Back and Put it back too, for the slide they bring
   * back exactly.
   */
  /**
   * The library's word on how files sound changed (Session 55, Part 7: a file measured, its Even loudness switched,
   * Audio's Music steps aside switched): what plays now follows at once. Not a change to the show: what Back and Put it
   * back would undo stays.
   */
  /** A choice changes the existing video’s captions immediately, without seeking or replaying it. */
  refreshVideoCaptions(): CommandResult {
    this.bookkeeping = true;
    try {
      return this.apply([]);
    } finally {
      this.bookkeeping = false;
    }
  }

  private videoCaptionsFor(state: EngineState): Record<string, VideoCaptionsShown> | undefined {
    if (!this.options.videoCaptionsOf) return undefined;
    const tracks: Record<string, VideoCaptionsShown> = {};
    if (!state.blackout && !state.wallpaper && !state.stopped) {
      // One band: background first, then a slide video, then the box. Never send every library track.
      for (const playing of playingNow(state)) {
        if (playing.ref.layer === 'audio' || playing.sound || playing.clock.seek?.waiting) continue;
        const chosen = this.options.videoCaptionsOf(playing.mediaId);
        if (chosen) {
          tracks[playing.mediaId] = chosen;
          break;
        }
      }
    }
    const old = state.videoCaptions;
    if (
      old &&
      Object.keys(old).length === Object.keys(tracks).length &&
      Object.entries(tracks).every(([id, next]) => {
        const prev = old[id];
        return (
          prev?.track === next.track &&
          prev.size === next.size &&
          prev.place === next.place &&
          // Sound and picture… (alpha.20): a caption delay changed is a change.
          prev.delayMs === next.delayMs
        );
      })
    )
      return old;
    return tracks;
  }

  refreshSound(): CommandResult {
    const sound = this.soundFor(this.state);
    if (!sound || sameData(this.state.sound, sound)) return this.unchanged();
    this.bookkeeping = true;
    try {
      return this.apply([{ type: 'sound/set', sound }]);
    } finally {
      this.bookkeeping = false;
    }
  }

  /**
   * How the files sounding now play (Session 55, Part 7, shared/video-and-sound/sound.ts), from the library: each one's even gain (one
   * playing as it is left out) and those with no sound of their own; and whether the music steps aside. Undefined for
   * an engine with no library to ask (then the state never says, and every page plays each file as it is).
   */
  private soundFor(state: EngineState): SoundState | undefined {
    const { soundOf, stepsAside, levels, playbackOf } = this.options;
    if (!soundOf && !stepsAside && !levels && !playbackOf) return undefined;
    const gains: Record<string, number> = {};
    const silent: string[] = [];
    for (const mediaId of soundFilesOf(state)) {
      const known = soundOf?.(mediaId) ?? null;
      if (!known) continue;
      if (known.gain !== 1) gains[mediaId] = known.gain;
      if (known.silent) silent.push(mediaId);
    }
    // The operator's Audio and Video levels and mutes (X33), as Main has them now.
    return {
      stepsAside: stepsAside?.() ?? true,
      gains,
      silent,
      ...(levels ? { levels: levels() } : {}),
      ...this.ownPlaybackFor(state),
    };
  }

  /**
   * Sound and picture… (alpha.20): the tone and the sound's delay of each file sounding now that has them, by media id,
   * stamped as the even gains are, so the hall's audio player and the stream's own sound play them alike.
   */
  private ownPlaybackFor(state: EngineState): Pick<SoundState, 'tones' | 'delays'> {
    const { playbackOf } = this.options;
    if (!playbackOf) return {};
    const tones: Record<string, Tone> = {};
    const delays: Record<string, number> = {};
    for (const mediaId of soundFilesOf(state)) {
      const own = playbackOf(mediaId);
      if (own?.tone) tones[mediaId] = own.tone;
      if (own?.soundDelayMs) delays[mediaId] = own.soundDelayMs;
    }
    return {
      ...(Object.keys(tones).length > 0 ? { tones } : {}),
      ...(Object.keys(delays).length > 0 ? { delays } : {}),
    };
  }

  refreshFiles(): CommandResult {
    const shown = this.state.layers.slide;
    const now = this.stillMissing(shown, this.state.layers);
    if (now === shown || now === null) return this.unchanged();
    this.bookkeeping = true;
    try {
      return this.apply([{ type: 'slide/put', layer: now }]);
    } finally {
      this.bookkeeping = false;
    }
  }

  /**
   * A slide layer as its cues read now (Session 52): one naming its background file as missing names it no more once
   * that cue no longer reads missing (found, or brought back, since), its background left as it is; and the same for
   * its sound file (Session 53), the sound left as it is. A slide no longer in the library keeps what it said.
   */
  private stillMissing(
    slide: SlideLayer | null,
    up: Pick<Layers, 'background' | 'audio'>,
  ): SlideLayer | null {
    if (!slide || (slide.fileMissing === undefined && slide.soundMissing === undefined)) return slide;
    // The slide itself, by its id, among every slide of its presentation (an arrangement can leave it out).
    const played = this.source.order(slide.presentationId, null)?.slides.find((s) => s.id === slide.slide.id);
    if (!played) return slide;
    const fileFound = slide.fileMissing !== undefined && missingFile(played, up.background) === null;
    const soundFound = slide.soundMissing !== undefined && missingSound(played, up.audio) === null;
    if (!fileFound && !soundFound) return slide;
    const { fileMissing, soundMissing, ...rest } = slide;
    return {
      ...rest,
      ...(fileFound || fileMissing === undefined ? {} : { fileMissing }),
      ...(soundFound || soundMissing === undefined ? {} : { soundMissing }),
    };
  }

  /**
   * The live presentation's order changed (its own arrangement, or the
   * playlist item's). The live position follows the new order, with the same
   * slide on screen: Next then carries on in the new order. Leave out the
   * presentation to check whatever is live.
   *
   * Session 55, Part 4b: by the slide on the screens, so a playlist's own order of slides (read anew, never as it
   * was) moves the live place with it; and when the live item no longer holds that slide (its row dragged out of its
   * deck into an item of its own, or that item taken back by Undo), the live place goes with it into the item of the
   * playlist that holds it now.
   */
  reorderLive(presentationId?: string): CommandResult {
    const live = this.state.live;
    if (live.presentationId === null || live.slideIndex === null) return this.unchanged();
    if (presentationId !== undefined && live.presentationId !== presentationId) return this.unchanged();
    const shown = this.state.layers.slide;
    const shownId = shown?.presentationId === live.presentationId && !shown.timer ? shown.slide.id : null;
    const fromItem = live.playlist ? this.checkItem(live.playlist) : null;
    const inItem =
      fromItem?.item.kind === 'presentation' && fromItem.item.presentationId === live.presentationId;
    const after = this.source.order(live.presentationId, this.itemArrangement(live));
    if (live.playlist && shownId !== null && (!inItem || !after?.slides.some((s) => s.id === shownId))) {
      const moved = this.followShown(live.playlist, shownId);
      if (moved) return this.apply([moved]);
    }
    if (!after) return this.unchanged();
    const place = this.follow(live, after);
    const moved = this.apply([{ type: 'live/move', ...place, slideIndex: place.slideIndex ?? 0 }]);
    this.seeLive(place);
    return moved;
  }

  /** What `live` is in as it is now, with what is gone from it (`was`) still where it was. */
  private seeing(
    live: LiveCursor,
    was: Seen | undefined,
    slides: PlayOrder['slides'] | null,
    items = live.playlist && this.playlists.items(live.playlist.playlistId),
  ): Seen {
    const { slideIndex, goneAt, playlist } = live;
    let slide = was?.slide ?? null;
    if (slides && goneAt === undefined) slide = { in: slides, at: slideIndex ?? 0 };
    else if (slides && slide && goneAt !== undefined) slide = withGone(slide, slides, goneAt);
    let row = was?.row ?? null;
    if (items && playlist) {
      const at = items.findIndex((i) => i.id === playlist.itemId);
      const now = at < 0 && row ? placeNow(row, items) : null;
      if (at >= 0) row = { in: items, at };
      else if (row && now && 'goneAt' in now) row = withGone(row, items, now.goneAt);
    }
    return { slide, row };
  }

  private orderOf({ presentationId, arrangementId }: LiveCursor): PlayOrder | null {
    return presentationId === null ? null : this.source.order(presentationId, arrangementId);
  }

  /**
   * `live` with the library as it is now: at its slide's place in `order`, or, that taken out, where Next goes on from
   * (goneAt), and with what is round it there. No order: only its playlist's rows may be others.
   */
  private follow(live: LiveCursor, order: PlayOrder | null, items?: readonly PlayItem[] | null): LiveCursor {
    const was = this.seen.get(live);
    let slide = was?.slide ?? null;
    let before = was?.before ?? [];
    let now = live;
    if (order) {
      const { slides, arrangementId } = order;
      const find = (at: Seen['slide'], from = live.arrangementId) =>
        at && placeNow(at, slides, arrangementId !== from);
      let place = find(slide);
      if (slide && !place) {
        // All of it new (imported again in its place). What it was in is kept, for the Undo that puts that back; not
        // its slides whole, and one with nothing of what is here now is passed over at once: every step of Oops and
        // Back asks, and Next waits meanwhile.
        const here = new Set(slides.map((s) => s.id));
        const back = before.findLastIndex((p) => p.in.some((s) => here.has(s.id)) && find(p));
        if (back < 0) {
          const kept = slide.in.map(({ id, autoAdvanceMs }) => ({ id, autoAdvanceMs }));
          before = [...before.slice(-9), { ...slide, in: kept, arrangementId: live.arrangementId }];
        } else {
          slide = before[back] ?? null;
          place = find(slide, before[back]?.arrangementId);
          before = before.slice(0, back);
        }
      }
      // Then the slide at its number, or one gone before that gone still.
      place ??=
        live.goneAt === undefined
          ? { at: live.slideIndex ?? 0 }
          : { goneAt: Math.min(live.goneAt, slides.length) };
      now = {
        presentationId: live.presentationId,
        playlist: live.playlist,
        slideIndex: Math.max(0, Math.min('at' in place ? place.at : place.goneAt, slides.length - 1)),
        ...('goneAt' in place ? place : {}),
        slideCount: slides.length,
        arrangementId,
      };
      if (sameData(now, live)) now = live;
    }
    const seen = this.seeing(now, was && { ...was, slide }, order?.slides ?? null, items);
    this.seen.set(now, before.length > 0 ? { ...seen, before } : seen);
    return now;
  }

  /**
   * What Oops and Back can bring back follows every change as it comes, as what is live does: looked for only once it
   * comes back, after several, nobody could tell on which side of it one put in beside it was. Read again are only those
   * whose slides may be others now: of the presentation `changed`, or made of other things (a playlist's own order,
   * Repeat Slides, a passage); one whose arrangement was deleted waits for its Undo.
   */
  private followSteps(changed?: string): void {
    const lists = new Map<string | undefined, readonly PlayItem[] | null>();
    const now = new Map([[this.state.live, this.state.live]]);
    const follow = (live: LiveCursor): LiveCursor => {
      const done = now.get(live);
      if (done) return done;
      const { presentationId, arrangementId, playlist } = live;
      const list = playlist?.playlistId;
      if (!lists.has(list)) lists.set(list, list === undefined ? null : this.playlists.items(list));
      const others =
        presentationId !== null &&
        (presentationId === changed ||
          ownOrderItem(arrangementId) !== null ||
          isRepeatId(presentationId) ||
          isPassageId(presentationId));
      const order = others ? this.orderOf(live) : null;
      const followed = this.follow(
        live,
        order?.arrangementId === arrangementId ? order : null,
        lists.get(list),
      );
      now.set(live, followed);
      return followed;
    };
    for (const step of this.oopsSteps) step.live = follow(step.live);
    for (const step of this.steps) {
      step.live = follow(step.live);
      step.toLive = follow(step.toLive);
    }
  }

  /** What is live now is what was followed to `place`. */
  private seeLive(place: LiveCursor): void {
    const seen = this.seen.get(place);
    if (seen) this.seen.set(this.state.live, seen);
  }

  /**
   * What Oops, Put it back and Back bring back, as the library has it now (alpha.31): its place in an order changed
   * since, and its slide with the words mended since. A slide deleted since comes back as it was.
   */
  private asNow(live: LiveCursor, layers: Layers): { live: LiveCursor; layers: Layers } {
    live = this.follow(live, this.orderOf(live));
    const slide = layers.slide && this.slideNow(layers.slide, live);
    return { live, layers: slide === layers.slide ? layers : { ...layers, slide } };
  }

  /** A slide up, or put back, with its content as the library has it now; one gone from it, or a timer, as it is. */
  private slideNow(shown: SlideLayer, live: LiveCursor): SlideLayer {
    const playing = live.presentationId === shown.presentationId;
    const slides = this.source.order(shown.presentationId, playing ? live.arrangementId : null)?.slides ?? [];
    const slideIndex = (playing ? live.slideIndex : null) ?? shown.slideIndex;
    const played =
      slides[nearestSlide(slides, shown.slide.id, slideIndex)] ??
      this.source.order(shown.presentationId, null)?.slides.find((s) => s.id === shown.slide.id);
    const now = { ...shown, slideIndex, ...(played ? { slide: played.slide, notes: played.notes } : {}) };
    return sameData(now, shown) ? shown : now;
  }

  /**
   * The item of the live playlist that holds the slide on the screens now, when the live item does not (Session 55,
   * Part 4b): only where a playlist's own order of slides is involved (the live order, or that item's), so taking an
   * ordinary item out of a playlist never moves the live place into another. The one nearest the live item; null when
   * there is none.
   */
  private followShown(cursor: PlaylistCursor, shownId: string): EngineAction | null {
    const live = this.state.live;
    const items = this.playlists.items(cursor.playlistId);
    if (!items || live.presentationId === null || live.slideIndex === null) return null;
    const from = Math.max(
      0,
      items.findIndex((i) => i.id === cursor.itemId),
    );
    const ownBefore = ownOrderItem(live.arrangementId) !== null;
    let best: { distance: number; action: EngineAction } | null = null;
    for (const [index, item] of items.entries()) {
      if (item.kind !== 'presentation' || item.id === cursor.itemId) continue;
      if (item.presentationId !== live.presentationId) continue;
      if (!ownBefore && ownOrderItem(item.arrangementId) === null) continue;
      const order = this.source.order(item.presentationId, item.arrangementId);
      if (!order?.slides.some((s) => s.id === shownId)) continue;
      const distance = Math.abs(index - from);
      if (best && best.distance <= distance) continue;
      best = {
        distance,
        action: {
          type: 'live/move',
          slideIndex: nearestSlide(order.slides, shownId, live.slideIndex),
          slideCount: order.slides.length,
          arrangementId: order.arrangementId,
          playlist: { playlistId: cursor.playlistId, itemId: item.id },
        },
      };
    }
    return best?.action ?? null;
  }

  /**
   * The screen groups' settings changed (Screens: a group's languages, a group made, removed or given another role):
   * read again, so the screens follow at once. At startup this reads them the first time.
   */
  refreshLook(): CommandResult {
    const looks = this.options.looks;
    if (!looks) return this.unchanged();
    return this.apply([{ type: 'look/set', look: looks.start() }]);
  }

  /**
   * The stage screens (Session 55): the layout chosen for every one, Stage off and the chosen video input, each as the
   * main process says it changed, the rest kept. Never a change to the audience's show: no layer changes, and what
   * Back and Put it back would undo stays. Stage on and no input are left out, as a state saved before keeps them.
   */
  setStage(change: {
    layout?: StageLayout | null;
    off?: boolean;
    /** The chosen video input, or null: none. */
    input?: StageInput | null;
  }): CommandResult {
    const was = this.state.stage ?? NO_STAGE;
    const layout = change.layout === undefined ? was.layout : change.layout;
    const off = change.off ?? was.off === true;
    const input = change.input === undefined ? was.input : change.input;
    const stage: StageState = { layout, ...(off ? { off: true } : {}), ...(input ? { input } : {}) };
    this.bookkeeping = true;
    try {
      return this.apply([{ type: 'stage/set', stage }]);
    } finally {
      this.bookkeeping = false;
    }
  }

  /**
   * The timers as the library defines them (at startup, and after the operator edits one). A timer shown alone
   * (Session 50) takes its timer's new name, and goes off, its out from now, when its timer is removed.
   */
  setTimers(timers: readonly TimerDefinition[]): CommandResult {
    return this.atOnce(() => {
      const actions: EngineAction[] = [{ type: 'timers/define', timers }];
      const shown = this.state.layers.slide;
      const alone = shown?.timer;
      if (shown && alone) {
        const t = timers.find((x) => x.id === alone.timerId);
        if (!t) actions.push({ type: 'layer/clear', layer: 'slide', at: this.now() });
        else if (t.name !== alone.name)
          actions.push({ type: 'slide/put', layer: { ...shown, timer: { ...alone, name: t.name } } });
      }
      // A timer for the audience whose timer is removed goes, fading out from now (Session 55).
      const up = this.state.layers.timer;
      if (up && !timers.some((x) => x.id === up.timerId))
        actions.push({ type: 'timer/hide', at: this.now() });
      return this.apply(actions);
    });
  }

  /** The quote of the day (a stage layout's Quote box): at midnight, and when the quotes change. */
  setQuote(quote: Quote | null): CommandResult {
    if (sameData(this.state.quote, quote)) return this.unchanged();
    return this.apply([{ type: 'quote/set', quote }]);
  }

  /**
   * Live captions (Session 55, Part 10, main/speech/captions-feed.ts): the last lines heard from the stream's sound
   * input, or none. Never a change to the show: what Back, Put it back and Oops would undo stays, and a phone's Next
   * sent before them still goes. The same again changes nothing.
   */
  setCaptions(captions: CaptionsShown | null): CommandResult {
    if (sameData(this.state.captions ?? null, captions)) return this.unchanged();
    this.bookkeeping = true;
    try {
      return this.apply([{ type: 'captions/set', captions }]);
    } finally {
      this.bookkeeping = false;
    }
  }

  /**
   * The chosen wallpaper (Session 55, Part 6), as the library has it (main/wallpapers/wallpaper-service.ts), or none:
   * every audience screen, node and phone shows it whenever nothing is up there, and under the Wallpaper. Changed
   * pictures or timing go round from now; a new name alone keeps its place; the same again changes nothing. Never a
   * change to the show: what Back, Put it back and Oops would undo stays.
   */
  setChosenWallpaper(wallpaper: Omit<ChosenWallpaper, 'since'> | null): CommandResult {
    const was = this.state.chosenWallpaper ?? null;
    const sameRound =
      was !== null &&
      wallpaper !== null &&
      was.id === wallpaper.id &&
      was.secondsEach === wallpaper.secondsEach &&
      was.fadeMs === wallpaper.fadeMs &&
      sameData(was.pictures, wallpaper.pictures);
    if (wallpaper === null ? was === null : sameRound && was.name === wallpaper.name) return this.unchanged();
    const chosen: ChosenWallpaper | null = wallpaper && {
      id: wallpaper.id,
      name: wallpaper.name,
      pictures: [...wallpaper.pictures],
      secondsEach: wallpaper.secondsEach,
      fadeMs: wallpaper.fadeMs,
      since: sameRound ? was.since : this.now(),
    };
    this.bookkeeping = true;
    try {
      return this.apply([{ type: 'chosenWallpaper/set', wallpaper: chosen }]);
    } finally {
      this.bookkeeping = false;
    }
  }

  /** Today's calendar entry: from the loaded calendars, at midnight and when they change. */
  setCalendar(calendar: CalendarDay | null): CommandResult {
    if (sameData(this.state.calendar, calendar)) return this.unchanged();
    return this.apply([{ type: 'calendar/set', calendar }]);
  }

  /**
   * What a playlist item's timer cues do as it goes up (shared/playlists/playlists.ts
   * TimerCue): start a timer from the beginning, reset it, or show it on the
   * audience screens as a message with its name and time.
   */
  private timerCueActions(cursor: PlaylistCursor, state: EngineState): EngineAction[] {
    const item = this.playlists.items(cursor.playlistId)?.find((i) => i.id === cursor.itemId);
    const cues = item && item.kind !== 'skip' ? (item.timers ?? []) : [];
    const now = this.now();
    return cues.flatMap((cue): EngineAction[] => {
      const t = state.timers.find((x) => x.id === cue.timerId);
      if (!t) return [];
      if (cue.action === 'start')
        return [{ type: 'timer/run', timerId: t.id, run: { startedAt: now, elapsedMs: 0 } }];
      if (cue.action === 'reset')
        return [{ type: 'timer/run', timerId: t.id, run: { startedAt: null, elapsedMs: 0 } }];
      return [
        {
          type: 'message/show',
          message: {
            id: timerMessageId(t.id),
            text: `${t.name} [${t.name}]`,
            parts: [
              { kind: 'text', text: `${t.name} ` },
              { kind: 'timer', timerId: t.id },
            ],
          },
          at: now,
        },
      ];
    });
  }

  /**
   * How a timer shown alone comes on (Session 50), and goes off when it is taken off on its own: Drashti's slide
   * transition, as each screen's Look draws it; a fade after a cut, and instead of a slow zoom (which would grow
   * the time while it is up).
   */
  private timerTransition(): Transition {
    const t = this.options.defaultTransition?.() ?? CUT;
    if (t.kind === 'cut' || t.durationMs <= 0) return TIMER_FADE;
    return { kind: t.kind === 'zoom' ? 'dissolve' : t.kind, durationMs: t.durationMs };
  }

  /** A timer shown alone as the slide layer has it: Drashti's Timer only layout, made for that timer. */
  private timerLayer(t: TimerDefinition, transition: Transition | null): SlideLayer {
    return {
      presentationId: timerShowId(t.id),
      slideIndex: 0,
      slide: timerAloneSlide(t.id, this.options.timerLook?.() ?? BUILT_IN_TIMER_LOOK),
      shownAt: this.now(),
      notes: '',
      ...(transition ? { transition } : {}),
      timer: { timerId: t.id, name: t.name },
    };
  }

  /**
   * Show on the screens (Session 50): a timer up alone in the slide's place, over whatever background is up,
   * coming on with the slide transition. The live position stays where it was, so Next goes on from there,
   * and no presentation is made for it. Shown already, it stays as it is.
   */
  private showTimer(timerId: string): Resolved {
    const t = this.state.timers.find((x) => x.id === timerId);
    if (!t) return { ok: false, error: 'unknown-timer', message: 'That timer no longer exists' };
    if (this.state.layers.slide?.timer?.timerId === timerId) return NO_CHANGE;
    const transition = this.comesOn(this.timerTransition(), this.now()) ?? null;
    return { ok: true, actions: [{ type: 'slide/put', layer: this.timerLayer(t, transition) }] };
  }

  /** Start, pause or reset a timer: the only changes the windows need to count by themselves. */
  private runTimer(timerId: string, how: 'start' | 'pause' | 'reset'): Resolved {
    const t = this.state.timers.find((x) => x.id === timerId);
    if (!t) return { ok: false, error: 'unknown-timer', message: 'That timer no longer exists' };
    const now = this.now();
    const run: TimerRun =
      how === 'start'
        ? { startedAt: t.startedAt ?? now, elapsedMs: t.elapsedMs }
        : how === 'pause'
          ? { startedAt: null, elapsedMs: elapsedAt(t, now) }
          : { startedAt: null, elapsedMs: 0 };
    return { ok: true, actions: [{ type: 'timer/run', timerId, run }] };
  }

  /**
   * A presentation's slides changed (its words were edited, a theme was
   * applied). If it is live, the slide on the screens shows its new content
   * at once, at its place in the new order; a slide that is gone stays up
   * until the operator moves on.
   */
  refreshLive(presentationId: string): CommandResult {
    return this.atOnce(() => this.refreshLiveAt(presentationId));
  }

  /**
   * A presentation's slides written anew by an import (alpha.31): nobody pressed anything, so what is up stays exactly
   * as it is, its words, its place among its own clicks and how long it stays, until the next press (or an edit in
   * Drashti's own editor). Up next names the new slides at once, and Next, Back and Oops go on from where it is in
   * their order.
   */
  refreshAfterImport(presentationId: string): CommandResult {
    return this.atOnce(() => {
      const { live, layers } = this.state;
      const was = live.presentationId === presentationId ? this.seen.get(live)?.slide : null;
      if (was && layers.slide?.presentationId === presentationId && !this.staysFor.has(layers.slide.slide))
        this.staysFor.set(layers.slide.slide, was.in[was.at]?.autoAdvanceMs ?? null);
      const moved = this.moveLive(presentationId);
      if (moved) this.seeLive(moved.place);
      return this.refreshNext(presentationId);
    });
  }

  /** The live place moved to where its slide is in its presentation's order as it is now; null when it is not live. */
  private moveLive(
    presentationId: string,
  ): { order: PlayOrder; place: LiveCursor; slideIndex: number } | null {
    const live = this.state.live;
    const order =
      live.presentationId === presentationId && live.slideIndex !== null
        ? this.source.order(presentationId, live.arrangementId)
        : null;
    if (!order) return null;
    const place = this.follow(live, order);
    const slideIndex = place.slideIndex ?? 0;
    this.apply([{ type: 'live/move', ...place, slideIndex }]);
    return { order, place, slideIndex };
  }

  private refreshLiveAt(presentationId: string): CommandResult {
    const live = this.state.live;
    const shown = this.state.layers.slide;
    if (shown?.presentationId === presentationId) this.staysFor.delete(shown.slide);
    // Its place first, the slide up with it: a video on it plays on, and a deck's stays at its click (alpha.31).
    const moved = this.moveLive(presentationId);
    if (!moved) {
      // Up while something else is live (a sound's row played over it): its new words all the same (alpha.31).
      if (shown?.presentationId === presentationId && live.presentationId !== presentationId)
        this.apply([{ type: 'slide/put', layer: this.slideClips(this.slideNow(shown, live)) }]);
      return this.refreshNext(presentationId);
    }
    const { order, place, slideIndex } = moved;
    const played = place.goneAt === undefined ? order.slides[slideIndex] : undefined;
    if (played && shown?.presentationId === presentationId && shown.slide.id === played.id)
      // What the slide up said of its cues (Session 52: an input not on this computer, a file missing; Session 53, its
      // sound's file missing) stays, even when the edit moves it (a slide added before it): its cues do not run again.
      this.apply([
        this.showAction(presentationId, slideIndex, order, played, live.playlist, {
          inputMissing: shown.inputMissing ?? null,
          fileMissing: shown.fileMissing ?? null,
          soundMissing: shown.soundMissing ?? null,
        }),
      ]);
    // Its row gone from the order it plays in, but not from its presentation (a chorus's place taken out): its new words.
    else if (shown?.presentationId === presentationId)
      this.apply([{ type: 'slide/put', layer: this.slideClips(this.slideNow(shown, this.state.live)) }]);
    this.seeLive(place);
    return this.refreshNext(presentationId);
  }

  /**
   * A playlist or presentation changed: what comes next may be different now. A presentation whose slides are others
   * now is named (`changed`; refreshLive does): nothing else has what Oops and Back can bring back read again.
   */
  refreshNext(changed?: string): CommandResult {
    const seen = this.seen.get(this.state.live);
    if (seen) seen.row = this.seeing(this.state.live, seen, null).row;
    this.followSteps(changed);
    return this.apply([
      { type: 'next/set', next: this.upNext(this.state.live) },
      { type: 'upcoming/set', upcoming: this.upcoming(this.state.live) },
    ]);
  }

  /**
   * A video's picture cannot be drawn on this computer (Session 60, x36: the owner's bug of 19 Nov 2026 and his "Yes,
   * A"): a window found it as the file loaded, Chromium playing it as sound only, so the hall saw black (or the picture
   * before) while its sound played. The background playing it comes off with its sound; a video of it on the slide up
   * waits where it is, paused; the picture-in-picture box playing it comes off (Q60-46: one-at-a-time.ts noPictureOff).
   * Not a change of the operator's: Back, Oops and Put it back are as they were. Whether any of it was up.
   */
  private dropOutgoingVideo(mediaId: string, startedAt?: number): boolean {
    const pair = this.state.videoCrossfade;
    const bg = this.state.layers.background;
    if (
      pair?.from.mediaId !== mediaId ||
      (startedAt !== undefined && pair.from.startedAt !== startedAt) ||
      (bg?.kind === 'media' &&
        bg.mediaId === mediaId &&
        (startedAt === undefined || bg.startedAt === startedAt))
    )
      return false;
    this.bookkeeping = true;
    try {
      const start = this.state.videoStart;
      this.apply([
        { type: 'videoCrossfade/set', fade: null },
        ...(start
          ? [
              {
                type: 'videoStart/set' as const,
                start: {
                  ...start,
                  mediaIds: start.mediaIds.filter((id) => id !== mediaId),
                  soundIds: start.soundIds.filter((id) => id !== mediaId),
                },
              },
            ]
          : []),
      ]);
    } finally {
      this.bookkeeping = false;
    }
    return true;
  }

  noPicture(mediaId: string, startedAt?: number): boolean {
    if (this.dropOutgoingVideo(mediaId, startedAt)) return true;
    let took = false;
    this.atOnce(() => {
      const actions = noPictureOff(this.state, mediaId, this.now());
      if (actions.length === 0) return;
      took = true;
      this.bookkeeping = true;
      try {
        this.apply(actions);
      } finally {
        this.bookkeeping = false;
      }
    });
    return took;
  }

  /**
   * A video could not play on a page that draws the show (Q60-31, the owner's own bug; x46's item 4): its element
   * failed there, or its first frame never came (Q60-44). The background playing it comes off with its sound; a video
   * of it on the slide up waits where it is, paused with its sound, the slide staying; the picture-in-picture box
   * playing it comes off (one-at-a-time.ts cannotPlayOff). Not a change of the operator's: Back, Oops and Put it back
   * are as they were. What it took, or null when none of it was up.
   */
  cannotPlay(mediaId: string, startedAt?: number): CannotPlayTook | null {
    if (this.dropOutgoingVideo(mediaId, startedAt)) return { background: true, slide: false, box: false };
    let took: CannotPlayTook | null = null;
    this.atOnce(() => {
      const off = cannotPlayOff(this.state, mediaId, this.now());
      if (off.actions.length === 0) return;
      took = off.took;
      this.bookkeeping = true;
      try {
        this.apply(off.actions);
      } finally {
        this.bookkeeping = false;
      }
    });
    return took;
  }

  /**
   * A media file's length, learned as a window played it: the background or
   * sound playing it says how long it is (a stage screen shows the time left).
   */
  learnLength(mediaId: string, durationMs: number): CommandResult {
    const actions: EngineAction[] = [];
    const bg = this.state.layers.background;
    if (bg?.kind === 'media' && bg.mediaId === mediaId && bg.durationMs !== durationMs)
      actions.push({ type: 'background/set', background: { ...bg, durationMs } });
    const audio = this.state.layers.audio;
    const over = audio?.over;
    if (audio?.mediaId === mediaId && audio.durationMs !== durationMs)
      actions.push({ type: 'audio/set', audio: { ...audio, durationMs } });
    // The sound over the music (Session 55, Part 7): the music steps aside until it ends.
    else if (audio && over?.mediaId === mediaId && over.durationMs !== durationMs)
      actions.push({ type: 'audio/set', audio: { ...audio, over: { ...over, durationMs } } });
    // A video on the slide up or in the box (Session 54): the time bar's length.
    const files = learnedFiles(this.state, mediaId, durationMs);
    if (files) actions.push({ type: 'videoFiles/set', files });
    if (actions.length === 0) return this.unchanged();
    // Not a change to the show: what Back and Put it back can undo stays (pointing at the layers as they are now).
    this.bookkeeping = true;
    try {
      return this.apply(actions);
    } finally {
      this.bookkeeping = false;
    }
  }

  /**
   * Layers as they were (Put it back, Back), with the lengths of their files
   * the library knows by now, and the points the slide's videos play between as it has them now
   * (Session 52), and the picture-in-picture box's video (Session 53). An audio playlist playing now goes on as it
   * is (it is independent of the slides); one that was playing then comes back where it would be now.
   */
  private withLengths(layers: Layers): Layers {
    const playing = this.state.layers.audio;
    if (playing?.music && layers.audio !== playing)
      layers = { ...layers, audio: withItsOver(playing, layers.audio) };
    // At its next track by now already here: Back after Back knows the layers it left by these very ones.
    const caught = this.caughtUp(layers.audio);
    if (caught !== layers.audio) layers = { ...layers, audio: caught };
    layers = this.withJumps(layers);
    // The slide's videos' points (Session 52), and the box's (Session 53): ones saved since they went off are not lost.
    const slide = layers.slide && this.slideClips(layers.slide);
    const pip = layers.pip && this.pipClips(layers.pip);
    if (slide !== layers.slide || pip !== layers.pip) layers = { ...layers, slide, pip };
    // A video input as Media has it now (Session 50): renamed or set to fill since, it comes back so. One no
    // longer in this computer's list does not come back (no screen opens an input the list does not have).
    const was = layers.background;
    if (was?.kind === 'input') {
      const listed = this.asListed(was);
      if (!sameData(listed, was)) layers = { ...layers, background: listed };
    }
    // The same for a video input in the picture-in-picture box (S8-1, Session 51): nothing keeps it listed once the
    // box is off.
    const box = layers.pip;
    if (box?.source.kind === 'input') {
      const input = this.options.videoInput?.(box.source.inputId) ?? null;
      const listed = input
        ? { ...box, source: { ...box.source, name: input.name, device: input.device } }
        : null;
      if (!sameData(listed, box)) layers = { ...layers, pip: listed };
    }
    const bg =
      layers.background?.kind === 'media'
        ? withPoints(
            layers.background,
            this.heldFor(layers.background.mediaId, 'background', layers.background.startedAt),
          )
        : layers.background;
    const audio = layers.audio
      ? withPoints(layers.audio, this.heldFor(layers.audio.mediaId, 'audio', layers.audio.startedAt))
      : null;
    const bgLength = bg?.kind === 'media' && bg.durationMs === undefined ? this.lengthOf(bg.mediaId) : {};
    const audioLength = audio && audio.durationMs === undefined ? this.lengthOf(audio.mediaId) : {};
    if (
      bg === layers.background &&
      audio === layers.audio &&
      Object.keys(bgLength).length === 0 &&
      Object.keys(audioLength).length === 0
    )
      return layers;
    return {
      ...layers,
      background: bg?.kind === 'media' ? { ...bg, ...bgLength } : bg,
      audio: audio ? { ...audio, ...audioLength } : null,
    };
  }

  /**
   * Layers as they were (Back), each file that plays on now as it did then (the same file, from the same
   * start) keeping where it has jumped to since: a marker, Back 15 s or Forward 15 s (Session 50),
   * so undoing a Next moves the slides, not what plays.
   */
  private withJumps(layers: Layers): Layers {
    // The box's videos where the time bar left them (Session 54).
    layers = keepMoves(layers, this.state.layers);
    const keep = <T extends { mediaId: string | null; startedAt: number; seek?: PlaybackSeek }>(
      was: T,
      is: T | null,
    ): T => {
      if (!is || is.mediaId !== was.mediaId || is.startedAt !== was.startedAt || sameData(is.seek, was.seek))
        return was;
      const { seek: _then, ...rest } = was;
      return (is.seek ? { ...rest, seek: is.seek } : rest) as T;
    };
    const bg = layers.background;
    const bgNow = this.state.layers.background;
    // An A-B repeat as it is now too (alpha.20, playing.ts keepRepeat), as its jumps are.
    const background =
      bg?.kind === 'media'
        ? keepRepeat(keep(bg, bgNow?.kind === 'media' ? bgNow : null), bgNow?.kind === 'media' ? bgNow : null)
        : bg;
    const audio = layers.audio
      ? keepRepeat(keep(layers.audio, this.state.layers.audio), this.state.layers.audio)
      : null;
    return background === bg && audio === layers.audio ? layers : { ...layers, background, audio };
  }

  /** The playlist's next items after the one playing, headers included (for a stage screen). */
  private upcoming(live: LiveCursor): UpcomingItem[] {
    const at = this.rowFrom(live, 1);
    if (!at) return [];
    const out: UpcomingItem[] = [];
    for (const item of this.followingPlaylistItems(at, 1)) {
      if (item.id === live.playlist?.itemId) continue;
      if (out.length >= UPCOMING_ITEMS) break;
      if (item.kind === 'presentation')
        out.push({ id: item.id, label: item.label ?? '', kind: 'presentation' });
      else if (item.kind === 'media') out.push({ id: item.id, label: item.label, kind: 'media' });
      else if (item.kind === 'input') out.push({ id: item.id, label: item.label, kind: 'input' });
      else if (item.header) out.push({ id: item.id, label: item.label ?? '', kind: 'header' });
    }
    return out;
  }

  private unchanged(): CommandResult {
    return { ok: true, changed: false, rev: this.revision };
  }

  /** The live Look's groups' Movements: a swap of the box runs as long as on the slowest's screens (pip.ts). */
  private pipMovements(): Movement[] {
    return Object.values(this.state.look.groups).map((g) => g.movement);
  }

  /**
   * The order the live presentation plays in by its playlist item (undefined: the presentation's own); that item taken
   * out by another helper, the order it played in still, so Next never puts up what it leaves out (alpha.31).
   */
  private itemArrangement(live: LiveCursor): string | null | undefined {
    const found = live.playlist ? this.checkItem(live.playlist) : null;
    if (live.playlist && !found) return live.arrangementId;
    return found?.item.kind === 'presentation' && found.item.presentationId === live.presentationId
      ? found.item.arrangementId
      : undefined;
  }

  /** A playlist item that exists, with its neighbours. */
  private checkItem(
    cursor: PlaylistCursor,
  ): { cursor: PlaylistCursor; item: PlayItem; items: readonly PlayItem[]; index: number } | null {
    const items = this.playlists.items(cursor.playlistId);
    const index = items?.findIndex((i) => i.id === cursor.itemId) ?? -1;
    const item = items?.[index];
    return items && item
      ? { cursor: { playlistId: cursor.playlistId, itemId: item.id }, item, items, index }
      : null;
  }

  /**
   * Where Next (1) or Back (-1) goes on from in the playlist: the live row, or, that taken out of it by another helper
   * (alpha.31: Next and Back did nothing from then on), where it was.
   */
  private rowFrom(
    live: LiveCursor,
    delta: 1 | -1,
  ): { cursor: PlaylistCursor; items: readonly PlayItem[]; index: number } | null {
    if (!live.playlist) return null;
    const found = this.checkItem(live.playlist);
    if (found) return found;
    const items = this.playlists.items(live.playlist.playlistId);
    const was = this.seen.get(live)?.row;
    const now = items && was ? placeNow(was, items) : null;
    return items && now && 'goneAt' in now
      ? { cursor: live.playlist, items, index: placeBeside(0, now.goneAt, delta) - delta }
      : null;
  }

  private showAction(
    presentationId: string,
    slideIndex: number,
    order: PlayOrder,
    played: PlayedSlide,
    playlist: PlaylistCursor | null,
    how: {
      at?: number;
      transition?: Transition;
      inputMissing?: string | null;
      fileMissing?: string | null;
      soundMissing?: string | null;
      seeks?: VideoSeeks;
      /** A deck's slide (Session 54, C2): its step, from when, and how far into its clip. */
      deck?: { step: number; stepAt: number; stepFromMs: number };
    } = {},
  ): EngineAction {
    const carryAt = theOneUp(this.state, presentationId, slideIndex, played.slide.id)?.shownAt;
    return {
      type: 'slide/show',
      presentationId,
      slideIndex,
      slideCount: order.slides.length,
      arrangementId: order.arrangementId,
      playlist,
      slide: played.slide,
      notes: played.notes,
      at: how.at ?? this.now(),
      ...(how.transition ? { transition: how.transition } : {}),
      ...(how.inputMissing !== undefined ? { inputMissing: how.inputMissing } : {}),
      ...(how.fileMissing !== undefined ? { fileMissing: how.fileMissing } : {}),
      ...(how.soundMissing !== undefined ? { soundMissing: how.soundMissing } : {}),
      ...(how.seeks ? { seeks: how.seeks } : {}),
      ...(how.deck ? { deck: how.deck } : {}),
      // Its videos play between their files' points as the library has them (Session 52), however it goes up; a deck's
      // own videos and sounds between its trims (Session 54, C2).
      ...this.slideClipsOf(played.slide, carryAt),
    };
  }

  /**
   * Whether a deck's slide at `slideIndex` comes in order (Session 54, C2): the slide up is the one before it in the
   * same order, a deck's, at its last step, so the deck's own transition in its coming-in clip starts from what the
   * screens show. Never in Repeat Slides, whose own transition brings every slide. And (C review) only when that slide
   * is the very one its clip was made after (`after`, its last still): the order played leaves out an unticked slide,
   * and a slide deleted or moved leaves a clip that begins on another's frame, which would show on every screen, node,
   * the stream and key and fill through its transition. One that does not say comes in past its own transition.
   */
  private inOrder(presentationId: string, slideIndex: number, deck: DeckSlide): boolean {
    const before = this.state.layers.slide;
    if (
      repeatPlaylistOf(presentationId) !== null ||
      before === null ||
      before.timer !== undefined ||
      before.presentationId !== presentationId ||
      before.slideIndex !== slideIndex - 1 ||
      stepOf(before) !== lastStep(before.slide.deck)
    )
      return false;
    if (nativeDeckMotion(deck)) return true;
    const previous = before.slide.deck;
    return (
      deck.after !== undefined &&
      (previous?.steps.at(-1)?.lastId === deck.after || previous?.sourceStillId === deck.after)
    );
  }

  /**
   * How a slide comes on: its own transition, else its presentation's, else
   * Drashti's default. Anything of no length is a cut, and a cut is left
   * out; but a slow zoom of no length still zooms. A slow zoom on a slide
   * that moves on by itself zooms until the next one has come on.
   */
  private transitionFor(order: PlayOrder, played: PlayedSlide): Transition | undefined {
    const t = played.transition ?? order.transition ?? this.options.defaultTransition?.() ?? CUT;
    if (t.kind === 'cut' || (t.durationMs <= 0 && t.kind !== 'zoom')) return undefined;
    const { spanMs: _span, ...plain } = t;
    const up = played.autoAdvanceMs ?? null;
    return t.kind === 'zoom' && up !== null && up > 0 ? { ...plain, spanMs: up + t.durationMs } : plain;
  }

  /** The changes that a graphics chip draws, of this slide first and then of the others: each once. */
  private chipChangesOf(order: PlayOrder, first: PlayedSlide): ChangeAhead[] {
    // Drashti's default is read from the settings: once for all the slides, not once for each.
    const all = { ...order, transition: order.transition ?? this.options.defaultTransition?.() ?? CUT };
    const kinds = [first, ...order.slides].flatMap((played) => {
      const { drashti, stepTransitions } = played.slide.deck ?? {};
      const own = [drashti, ...Object.values(stepTransitions ?? {})].map((deck) => deck?.transition.kind);
      return [...own, this.transitionFor(all, played)?.kind];
    });
    return [...new Set(kinds)].filter((kind) => kind !== undefined && isChangeAhead(kind));
  }

  /** How a slide or a timer asked for now comes on, over what is up (shared/slides/transition-registry.ts asPressed). */
  private comesOn(chosen: Transition | undefined, at: number): Transition | undefined {
    const up = this.state.layers.slide;
    return asPressed(chosen, at, up && lastChange(up));
  }

  private showSlide(
    presentationId: string,
    slideIndex: number,
    arrangementId: string | null | undefined,
    playlist: PlaylistCursor | null,
    /** How a deck's slide is come to (Session 54, C2): by Next from the slide before, by a jump, or back into it. */
    entry: DeckEntry = 'jump',
  ): Resolved {
    const order = this.source.order(presentationId, arrangementId);
    if (!order)
      return { ok: false, error: 'unknown-presentation', message: `No presentation ${presentationId}` };
    const played = order.slides[slideIndex];
    if (!played) {
      return {
        ok: false,
        error: 'slide-out-of-range',
        message: `Slide ${slideIndex + 1} of ${order.slides.length} does not exist`,
      };
    }
    // A deck's slide whose animations are still being made (Session 56): Next waits for it, saying so; anything else
    // that puts it up (a click on it, a jump) shows its picture.
    if (this.byNext && played.slide.deck?.preparing)
      return {
        ok: false,
        error: 'preparing',
        message: `Slide ${String(slideIndex + 1)} is still being prepared: its animations are being made. Press Next again once it is ready.`,
      };
    const at = this.now();
    // A deck's slide (Session 54, C2): the step it comes in at, and its transition, the deck's own in its clip or
    // Drashti's (deck-steps.ts deckShow).
    const deck = played.slide.deck
      ? deckShow(
          played.slide.deck,
          entry,
          this.inOrder(presentationId, slideIndex, played.slide.deck),
          this.transitionFor(order, played),
          at,
        )
      : null;
    // Its background takes the time it is drawn for: pressed again while a change runs, both are the Fade.
    const transition = this.comesOn(deck ? deck.transition : this.transitionFor(order, played), at);
    // The slide's background and sound go on their layers; a slide without them leaves those layers as they are.
    // A new background comes on with the slide (dissolving with it); the same file carries on. A video input
    // (Session 51) is this computer's input of the name the cue keeps, coming on with its own fixed fade (the same
    // input carries on); with none of that name, the background stays as it was (never black because of it) and
    // the slide says which input it named, for LIVE to say so. A file that is missing (Session 52: not found at
    // import, or deleted from the library) does the same, the slide naming the file; before, it went up all the
    // same, and every screen went black. One Drashti cannot play still goes up, as before.
    const fade =
      transition && transition.durationMs > 0
        ? { at, durationMs: drawnLength(transition, played.slide.kirtan) }
        : undefined;
    const layers: EngineAction[] = [];
    let inputMissing: string | null = null;
    let fileMissing: string | null = null;
    // Its one background cue, the last when it has more (Session 52: what Next and its thumbnail read too); the last
    // always went up over the others. A file deleted while it is the background up carries on (missingFile).
    const bg = backgroundCueOf(played.cues)?.background;
    if (bg?.kind === 'input') {
      const input = this.options.inputNamed?.(bg.name) ?? null;
      if (input) layers.push({ type: 'background/set', background: this.inputLayer(input) });
      else inputMissing = bg.name;
    } else if (bg) {
      fileMissing = missingFile(played, this.state.layers.background);
      if (fileMissing === null)
        layers.push({ type: 'background/set', background: this.backgroundLayer(bg, fade) });
    }
    // Its one sound cue, the last when it has more (Session 53), as the last always played. Its file missing goes as
    // the background's does: nothing goes on the audio layer for it, so what is playing carries on (a sound, an audio
    // playlist's music), and the slide names the file; before, it went on all the same, silent, stopping what played.
    // A file deleted while it is the sound playing carries on (missingSound).
    const sound = soundCueOf(played.cues);
    const soundMissing = missingSound(played, this.state.layers.audio);
    // A sound set to play across slides (Session 54, across-slides.ts), its deck's own or its sound cue saying so: on
    // the audio layer with the slide, never started again by Next or Back. A sound cue of its own comes after it.
    const across = startsWith(played, entry, deck?.fromMs ?? 0, soundMissing === null);
    const music = across ? this.acrossAction(across, presentationId, slideIndex, deck?.startsAt ?? at) : null;
    if (music) layers.push(music);
    if (sound && soundMissing === null && !isAcrossCue(sound)) {
      const { mediaId, volume, loop } = sound;
      layers.push(
        this.ownSoundAction({ id: mediaId, title: sound.label || sound.name, mediaId, volume, loop }),
      );
    }
    const actions: EngineAction[] = [
      this.showAction(presentationId, slideIndex, order, played, playlist, {
        at,
        ...(transition ? { transition } : {}),
        inputMissing,
        fileMissing,
        soundMissing,
        ...(deck
          ? {
              deck: { step: deck.step, stepAt: deck.startsAt ?? at, stepFromMs: deck.fromMs },
              ...(deck.seeks ? { seeks: deck.seeks } : {}),
            }
          : {}),
      }),
      ...layers,
    ];
    // A slide's macro cue (from before Session 44) stays in the library, and never runs: macros are gone.
    return { ok: true, actions };
  }

  /**
   * A picture or video item goes on the background layer and takes the
   * slide off (it is what the audience should see); a sound goes on the
   * audio layer and leaves the picture as it is.
   */
  private showMedia(cursor: PlaylistCursor, item: MediaItem, moveLive = true): Resolved {
    const cue: EngineAction = { type: 'live/item', playlist: cursor };
    const now = this.now();
    if (item.media === 'audio') {
      const { mediaId, label } = item;
      // The same sound played to its end starts again from its start point (Session 55); playing, it carries on.
      const up = this.state.layers.audio;
      const again =
        !!up?.mediaId &&
        this.sameMedia(up.mediaId, mediaId) &&
        up.music === undefined &&
        playedToEnd(up, now);
      return {
        ok: true,
        actions: [
          // `moveLive` false (Part 7): the playlist's place stays with the slides up.
          ...(moveLive ? [cue] : []),
          {
            type: 'audio/set',
            audio: keepingOver(
              this.audioLayer({ id: mediaId, title: label, mediaId, volume: 1, loop: false }, again, item.id),
              up,
            ),
          },
        ],
      };
    }
    // The same video played to its end starts again from its start point (Session 55): one still playing carries on,
    // and a paused one stays paused, as before.
    const up = this.state.layers.background;
    const again =
      up?.kind === 'media' &&
      this.sameMedia(up.mediaId, item.mediaId) &&
      (playedToEnd(up, now) || this.otherPart(up, item));
    const background = this.backgroundLayer(
      {
        kind: 'media',
        mediaId: item.mediaId,
        media: item.media,
        fit: 'fit',
        // A video whose row says Loop goes round (Session 55, Part 6); any other plays once.
        loop: item.media === 'video' && item.whenEnds === 'loop',
      },
      undefined,
      again,
      cursor.itemId,
    );
    return {
      ok: true,
      actions: [
        cue,
        { type: 'layer/clear', layer: 'slide', at: this.now() },
        { type: 'background/set', background },
      ],
    };
  }

  /** Another row's trim of the video up (alpha.33): that row plays its own part, from its start. */
  private otherPart(up: VideoUp, item: MediaItem): boolean {
    const row = backgroundItemId(up);
    // In the times of the video itself: a made file that is up may hold only a part of the other row's.
    const clip = (itemId?: string) => this.clipOf(item.mediaId, itemId).clip;
    return row !== item.id && !sameData(clip(row), clip(item.id));
  }

  /**
   * A video input item (Session 51) goes up as a picture or video item does: the input as the background, with
   * its own fixed fade (the same input carries on), and the slide taken off. Null when this computer's list no
   * longer has it (removed since the playlist was read): nothing to play.
   */
  private showInputItem(cursor: PlaylistCursor, item: InputItem): Resolved | null {
    const input = this.options.videoInput?.(item.inputId) ?? null;
    if (!input) return null;
    return {
      ok: true,
      actions: [
        { type: 'live/item', playlist: cursor },
        { type: 'layer/clear', layer: 'slide', at: this.now() },
        { type: 'background/set', background: this.inputLayer(input) },
      ],
    };
  }

  /** Start a playlist item at its first or last slide. Null when it has nothing to play. */
  private startItem(playlistId: string, item: PlayItem, from: 'first' | 'last'): Resolved | null {
    const cursor = { playlistId, itemId: item.id };
    if (item.kind === 'media') return this.showMedia(cursor, item);
    if (item.kind === 'input') return this.showInputItem(cursor, item);
    if (item.kind === 'skip') return null;
    const order = this.source.order(item.presentationId, item.arrangementId);
    if (!order || order.slides.length === 0) return null;
    const index = from === 'first' ? 0 : order.slides.length - 1;
    // Back into its last slide: a deck's at its last step (Session 54, C2).
    return this.showSlide(
      item.presentationId,
      index,
      order.arrangementId,
      cursor,
      from === 'last' ? 'back' : 'jump',
    );
  }

  /** The same bounded walk for a press, an automatic Next and every preview of it. */
  private followingPlaylistItems(
    at: { cursor: PlaylistCursor; items: readonly PlayItem[]; index: number },
    delta: 1 | -1,
  ): PlayItem[] {
    return followingItems(
      at.items,
      at.index,
      delta,
      this.playlists.repeatAll?.(at.cursor.playlistId) === true,
    );
  }

  /** The next (or previous) item that can play, stepping over headers, placeholders and anything gone. */
  private stepItem(delta: 1 | -1, from: 'first' | 'last'): Resolved {
    const { playlist } = this.state.live;
    if (playlist && this.playlists.items(playlist.playlistId) === null)
      return {
        ok: false,
        error: 'unknown-item',
        message: 'The playlist that was playing is no longer there. Choose what goes up next.',
      };
    const at = this.rowFrom(this.state.live, delta);
    if (!at) return NO_CHANGE;
    for (const item of this.followingPlaylistItems(at, delta)) {
      const started = this.startItem(at.cursor.playlistId, item, from);
      if (started) return started;
    }
    return NO_CHANGE;
  }

  /** The picture a live zoom zooms (Session 26e): a slide's own picture, else the background picture. */
  private zoomTarget(state: EngineState): { mediaId: string; showing: string } | null {
    const slide = state.layers.slide;
    const picture = slide?.slide.elements.find((e) => e.kind === 'image');
    if (slide && picture?.kind === 'image')
      return { mediaId: picture.mediaId, showing: slideShowing(slide.shownAt) };
    const bg = state.layers.background;
    if (bg?.kind === 'media' && bg.media === 'image')
      return { mediaId: bg.mediaId, showing: backgroundShowing(bg.startedAt) };
    return null;
  }

  /**
   * The looks of the pictures on the screens and coming next (Session 26e), and of a picture-in-picture box's
   * picture while its out plays (Session 50).
   */
  private picturesFor(state: EngineState): Record<string, PictureLook> {
    const look = this.options.pictureLook;
    if (!look) return {};
    const out: Record<string, PictureLook> = {};
    for (const id of this.picturesIn(state)) {
      const found = look(id);
      if (found) out[id] = found;
    }
    return out;
  }

  /** The media on the screens and coming next, and the box's picture going out (Session 26e). */
  private picturesIn(state: EngineState): string[] {
    const { now, next } = mediaInState(state);
    const leaving = leavingMedia(state.pipOff);
    return [...now, ...next, ...(leaving === null ? [] : [leaving])];
  }

  /**
   * Of those, the pictures whose files can draw no see-through pixel, as far as read yet (X11, main/media/pictures/see-through.ts),
   * each once and in order: the screens back a deck's moving slide whose own full-slide picture is one.
   */
  private opaqueFor(state: EngineState): string[] {
    const opaque = this.options.pictureOpaque;
    if (!opaque) return [];
    return [...new Set(this.picturesIn(state))].filter((id) => opaque(id)).sort();
  }

  /** The pictures' looks and which can draw no see-through pixel, as the screens get them. */
  private picturesSet(state: EngineState): EngineAction {
    return { type: 'pictures/set', pictures: this.picturesFor(state), opaque: this.opaqueFor(state) };
  }

  /**
   * A picture's look changed in the library (the Picture editor, Keep this zoom), or its file was read (X11): the
   * screens follow at once.
   */
  refreshPictures(): CommandResult {
    // Bookkeeping, as a file's length: a photo's copy ready a moment after it came up never costs a press (a33).
    this.bookkeeping = true;
    try {
      return this.apply([this.picturesSet(this.state)]);
    } finally {
      this.bookkeeping = false;
    }
  }

  /** A video's Shape changed in Sound and picture… (alpha.20, x55): the screens draw it so at once. */
  refreshVideoShapes(): CommandResult {
    return this.apply(this.videoShapesSet(this.state));
  }

  /**
   * Sound and picture…'s Shape (alpha.20, x55): the shapes of the videos on the screens and coming next, and of the
   * box's going out, by media id, as their pictures carry their looks (picturesIn), so every screen, node and the stream
   * draw them alike; a video as its file says is left out. Nothing for an engine with no library to ask.
   */
  private videoShapesSet(state: EngineState): EngineAction[] {
    const shapeOf = this.options.videoShape;
    if (!shapeOf) return [];
    const shapes: Record<string, ShapeOverride> = {};
    for (const id of this.picturesIn(state)) {
      const shape = shapeOf(id);
      if (shape) shapes[id] = shape;
    }
    return [{ type: 'videoShapes/set', shapes }];
  }

  /** The live zoom ends (kept as the picture's look, say): the screens show its kept look. */
  clearLiveZoom(): CommandResult {
    return this.apply([{ type: 'zoom/set', liveZoom: null }]);
  }

  /** A Repeat Slides playlist going round, as the state names it. */
  private repeatRun(playlistId: string): RepeatRun {
    return { playlistId, name: this.options.repeatName?.(playlistId) ?? 'Repeat Slides' };
  }

  /** A Repeat Slides playlist goes round, from its slide `slideIndex` (Session 26d). */
  private startRepeat(playlistId: string, slideIndex: number): Resolved {
    const presentationId = repeatPresentationId(playlistId);
    const order = this.source.order(presentationId);
    if (!order)
      return { ok: false, error: 'unknown-item', message: 'That Repeat Slides playlist no longer exists.' };
    if (order.slides.length === 0)
      return {
        ok: false,
        error: 'not-playable',
        message: 'That Repeat Slides playlist has no pictures or slides yet.',
      };
    const shown = this.showSlide(presentationId, Math.min(slideIndex, order.slides.length - 1), null, null);
    if (!shown.ok) return shown;
    return {
      ok: true,
      actions: [...shown.actions, { type: 'repeat/set', repeat: this.repeatRun(playlistId) }],
    };
  }

  private playItem(playlistId: string, itemId: string): Resolved {
    const found = this.checkItem({ playlistId, itemId });
    if (!found) return { ok: false, error: 'unknown-item', message: 'That playlist item no longer exists' };
    const { item } = found;
    // A sound's row clicked while slides are up (Session 55, Part 7: a PDF's page, a deck's slide, any presentation's):
    // the sound plays with them, and the slides stay where they are, so Next goes on with them (before, the playlist's
    // place moved to the sound's row, and Next went past the rest of the PDF or the deck).
    if (
      item.kind === 'media' &&
      item.media === 'audio' &&
      this.state.live.presentationId !== null &&
      this.state.layers.slide !== null
    )
      return this.showMedia(found.cursor, item, false);
    const started = this.startItem(playlistId, item, 'first');
    if (started) return started;
    const message =
      item.kind === 'skip'
        ? item.why
        : item.kind === 'presentation'
          ? 'That presentation has no slides'
          : item.kind === 'input'
            ? 'That video input is not on this computer.'
            : 'That item cannot play';
    return { ok: false, error: 'not-playable', message };
  }

  /** Keep the points already stamped on live playback when an automatic import saves new ones. */
  holdPoints(mediaIds: readonly string[]): void {
    const affected = new Set(mediaIds);
    const hold = (
      mediaId: string | null,
      layer: PointsLayer,
      startedAt: number,
      clip: PlaybackClip | undefined,
      marks: readonly PlaybackMarker[],
    ) => {
      if (!mediaId || !affected.has(mediaId)) return;
      const points = { ...(clip ? { clip } : {}), ...(marks.length ? { marks: [...marks] } : {}) };
      this.heldPoints[layer].set(mediaId, { startedAt, points });
    };
    for (const { mediaId, ref, clock, marks } of playingNow(this.state))
      hold(mediaId, ref.layer, clock.startedAt, clock.clip, marks);
    const over = this.state.layers.audio?.over;
    if (over) hold(over.mediaId, 'over', over.startedAt, over.clip, over.marks ?? []);
  }

  private heldFor(
    mediaId: string | null,
    layer: PointsLayer,
    startedAt: number | undefined,
  ): PlaybackPoints | undefined {
    const held = mediaId ? this.heldPoints[layer].get(mediaId) : undefined;
    return held && held.startedAt === startedAt ? held.points : undefined;
  }

  /** A fresh play reads the library. A carried play can keep its stamped points. */
  private pointsFor(
    mediaId: string | null,
    layer: PointsLayer,
    carryAt?: number,
    itemId?: string,
  ): PlaybackPoints {
    if (mediaId && carryAt === undefined) this.heldPoints[layer].delete(mediaId);
    return this.heldFor(mediaId, layer, carryAt) ?? this.clipOf(mediaId, itemId);
  }

  /** Starting again after the time bar reaches the end is a fresh play of that file. */
  private refreshRestart({ mediaId, ref, clock }: Playing): EngineState | null {
    if (!this.heldFor(mediaId, ref.layer, clock.startedAt)) return null;
    this.heldPoints[ref.layer].delete(mediaId);
    const layers = this.state.layers;
    if (ref.layer === 'background' && layers.background?.kind === 'media') {
      const bg = layers.background;
      const points = this.clipOf(mediaId, backgroundItemId(bg, this.state.live.playlist?.itemId));
      return { ...this.state, layers: { ...layers, background: withPoints(bg, points) } };
    }
    if (ref.layer === 'audio' && layers.audio) {
      const audio = withPoints(layers.audio, this.clipOf(mediaId, audioItemId(layers.audio)));
      return { ...this.state, layers: { ...layers, audio } };
    }
    if (ref.layer === 'slide' && layers.slide)
      return { ...this.state, layers: { ...layers, slide: this.slideClips(layers.slide) } };
    return null;
  }

  /** A file's start and end points as the library has them (left out when it has none). */
  private clipOf(mediaId: string | null, itemId?: string): PlaybackPoints {
    const m = mediaId ? (this.options.mediaMarkers?.(mediaId, itemId) ?? null) : null;
    if (!m) return {};
    return {
      ...(m.startMs !== null || m.endMs !== null
        ? { clip: { startMs: m.startMs ?? 0, endMs: m.endMs } }
        : {}),
      ...(m.markers.length > 0 ? { marks: m.markers } : {}),
    };
  }

  /**
   * The start and end points of the files the videos among these elements play (Session 52), by media id, as the
   * library has them: a slide's videos play between them, as a background video does.
   * Left out when none has any (a picture never plays, so it has none).
   */
  private clipsOf(elements: readonly SlideElement[], shownAt?: number): { clips?: VideoClips } {
    const clips = new Map<string, PlaybackClip>();
    for (const el of elements) {
      if (el.kind !== 'video' || clips.has(el.mediaId)) continue;
      const { clip } = this.pointsFor(el.mediaId, 'slide', shownAt);
      if (clip) clips.set(el.mediaId, clip);
    }
    return clips.size > 0 ? { clips: Object.fromEntries(clips) } : {};
  }

  /**
   * A slide's videos' points (Session 52), and a deck's own videos' and sounds' trims (Session 54, C2): the engine
   * stamps the deck's, not the library's, for them.
   */
  private slideClipsOf(slide: RenderSlide, shownAt?: number): { clips?: VideoClips } {
    const own = deckClips(slide.deck);
    if (shownAt === undefined && this.heldPoints.slide.size)
      for (const media of slide.deck?.media ?? []) this.heldPoints.slide.delete(media.mediaId);
    if (Object.keys(own).length === 0) return this.clipsOf(slide.elements, shownAt);
    return { clips: { ...this.clipsOf(slide.elements, shownAt).clips, ...own } };
  }

  /**
   * The slide up with its videos' points as the library has them now (Session 52): the same layer while they are, as
   * Back knows the layers a Next left by the object itself (made anew, with its keys in another order, a second Back
   * in a row was Previous).
   */
  private slideClips(layer: SlideLayer): SlideLayer {
    const { clips: was, ...rest } = layer;
    const now = this.slideClipsOf(layer.slide, layer.shownAt);
    return sameData(was, now.clips) ? layer : { ...rest, ...now };
  }

  /**
   * The picture-in-picture box with its video's points as the library has them now (Session 53), never a page's: a
   * video from Media in it plays between them, as a slide's does; a picture, a video input and the slides
   * have none (the slides' own videos are the slide layer's). The same box while they are the same, as for a slide.
   */
  private pipClips(box: PipLayer, carry = true): PipLayer {
    const { clips: was, ...rest } = box;
    const video = box.source.kind === 'media' && box.source.media === 'video' ? box.source.mediaId : null;
    const clip =
      video === null ? undefined : this.pointsFor(video, 'pip', carry ? box.shownAt : undefined).clip;
    const now = video !== null && clip ? { [video]: clip } : undefined;
    return sameData(was, now) ? box : { ...rest, ...(now ? { clips: now } : {}) };
  }

  /**
   * A file's markers changed in the library: what is playing it now plays
   * between its new points (carrying on), with its new markers: a video on the slide up too (Session 52), and in
   * the picture-in-picture box (Session 53).
   */
  refreshMarkers(mediaId: string): CommandResult {
    for (const layer of Object.values(this.heldPoints)) layer.delete(mediaId);
    const actions: EngineAction[] = [];
    const bg = this.state.layers.background;
    if (bg?.kind === 'media' && bg.mediaId === mediaId)
      actions.push({
        type: 'background/set',
        background: this.inPlace(
          bg,
          withPoints(bg, this.clipOf(mediaId, backgroundItemId(bg, this.state.live.playlist?.itemId))),
        ),
      });
    // A cued video waits on its old first frame. One cued by itself for a crossfade is cued again at the next look.
    const cue = this.state.videoCue;
    if (
      cue &&
      this.sameMedia(cue.background.mediaId, mediaId) &&
      !sameData(this.clipOf(cue.background.mediaId, cue.playlist?.itemId).clip, cue.background.clip)
    )
      actions.push({ type: 'videoCue/set', cue: null });
    const audio = this.state.layers.audio;
    if (audio && (audio.mediaId === mediaId || audio.over?.mediaId === mediaId)) {
      const next =
        audio.mediaId === mediaId ? withPoints(audio, this.clipOf(mediaId, audioItemId(audio))) : audio;
      const over =
        audio.over?.mediaId === mediaId
          ? withPoints(audio.over, this.clipOf(mediaId, audioItemId(audio.over)))
          : audio.over;
      actions.push({ type: 'audio/set', audio: over === audio.over ? next : { ...next, over } });
    }
    const slide = this.state.layers.slide;
    if (slide && playingOf(this.state, { layer: 'slide', mediaId }))
      actions.push({ type: 'slide/put', layer: this.slideClips(slide) });
    // The box keeps its time, its place and a swap running (Session 53), so its video carries on.
    const box = this.state.layers.pip;
    if (box?.source.kind === 'media' && box.source.mediaId === mediaId)
      actions.push({ type: 'pip/set', layer: this.pipClips(box) });
    if (actions.length === 0) return this.unchanged();
    this.bookkeeping = true;
    try {
      return this.apply(actions);
    } finally {
      this.bookkeeping = false;
    }
  }

  /**
   * New start and end points on the video up (alpha.33): it stays where it is. Its place was counted from its start
   * point, so a start moved while it played threw it forward by as much. Where it is left out of the new part, this
   * showing plays on as it began: the hall never jumps, nor goes on to the next, for a trim saved beside it. One that
   * had played to its end stays on that picture, ended: its row pressed again, or Play, plays the new part. Paused there
   * for a later end, its row pressed did nothing.
   */
  private inPlace(was: VideoUp, is: VideoUp): VideoUp {
    if (is === was || was.media !== 'video' || was.ab || sameData(was.clip, is.clip)) return is;
    const length = was.durationMs ?? this.lengthOf(was.mediaId).durationMs;
    if (length === undefined) return is;
    const now = this.now();
    const toMs = playbackAtMs(was, length, now);
    const part = playbackSpanMs(is.clip, length);
    const ended = !was.loop && toMs >= playbackSpanMs(was.clip, length).end;
    if (ended || toMs < part.start || toMs >= part.end) {
      const points = {
        ...(was.clip ? { clip: was.clip } : {}),
        ...(is.marks ? { marks: is.marks } : {}),
      };
      this.heldPoints.background.set(was.mediaId, { startedAt: was.startedAt, points });
      return withPoints(was, points);
    }
    return { ...is, seek: { ...was.seek, at: now, toMs } };
  }

  /**
   * When a playing sound ends (ms since the epoch), from its start (or the
   * marker it jumped to) to its end point or the end of the file; null while
   * its length is not known.
   */
  private endsAt(a: AudioLayer): number | null {
    // Going round from A to B (alpha.20): no end.
    if (a.durationMs === undefined || a.loop) return null;
    const start = Math.min(a.durationMs, a.clip?.startMs ?? 0);
    const end = Math.max(start, Math.min(a.durationMs, a.clip?.endMs ?? a.durationMs));
    if (a.seek) return a.seek.at + Math.max(0, end - Math.min(end, Math.max(start, a.seek.toMs)));
    return a.startedAt + (end - start);
  }

  /** How long a playing sound has played since its start point (ms), jumps included. */
  private playedOf(a: AudioLayer, now: number): number {
    if (a.seek) return Math.max(0, a.seek.toMs - (a.clip?.startMs ?? 0)) + Math.max(0, now - a.seek.at);
    return Math.max(0, now - a.startedAt);
  }

  /**
   * What the library says of a video or a sound put back after an unexpected stop (Session 51): its start and
   * end points and markers as they are now (restart recovery keeps none of them: the library is where they
   * live, as refreshMarkers has it), and its length when it was not known.
   */
  private libraryOf(
    mediaId: string | null,
    durationMs: number | undefined,
    itemId?: string,
  ): { durationMs?: number; clip?: PlaybackClip; marks?: PlaybackMarker[] } {
    return { ...(durationMs === undefined ? this.lengthOf(mediaId) : {}), ...this.clipOf(mediaId, itemId) };
  }

  /** A file's length when the library knows it (left out otherwise). */
  private lengthOf(mediaId: string | null): { durationMs?: number } {
    const ms = mediaId ? (this.options.mediaLength?.(mediaId) ?? null) : null;
    return ms !== null && ms > 0 ? { durationMs: ms } : {};
  }

  /** An audio playlist's track on the audio layer, from `startedAt`. */
  private musicLayer(music: MusicRun, startedAt: number): AudioLayer {
    const track = music.tracks[music.index] ?? music.tracks[0];
    return {
      id: `music:${music.playlistId}`,
      title: track?.title ?? '',
      mediaId: track?.mediaId ?? null,
      volume: 1,
      loop: false,
      startedAt,
      music,
      sourceItemId: null,
      ...this.lengthOf(track?.mediaId ?? null),
      ...this.pointsFor(track?.mediaId ?? null, 'audio'),
    };
  }

  /**
   * The track `by` away, from `startedAt`: round again at the end when the
   * playlist loops, and otherwise the end (the layer clears); before the
   * first track, the first (or, looping, the last).
   */
  private musicStep(a: MusicLayer, by: 1 | -1, startedAt: number): EngineAction {
    const m = a.music;
    let index = m.index + by;
    if (index >= m.tracks.length) {
      // The playlist's end: a slide's or a deck's own sound over it plays on alone (Session 55, Part 7).
      if (!m.loop)
        return a.over ? { type: 'audio/set', audio: a.over } : { type: 'layer/clear', layer: 'audio' };
      index = 0;
    }
    if (index < 0) index = m.loop ? m.tracks.length - 1 : 0;
    const audio = this.musicLayer({ ...m, index }, startedAt);
    return { type: 'audio/set', audio: a.over ? { ...audio, over: a.over } : audio };
  }

  private musicNow(): MusicLayer | null {
    const a = this.state.layers.audio;
    return a?.music ? (a as MusicLayer) : null;
  }

  /**
   * A jump the operator asks for on the background (Back or Forward 15 s, a marker) ends a crossfade, as the time
   * bar's Move does (mount's C1, the lead's option 1, 2 Dec 2026): a crossfade's pictures are no longer jumped to catch
   * up inside it (the lead's ruling (a), S5), so left in the fade the picture would be eased at 8% toward a place up
   * to 15 s away while its sound jumped there. Ended, every page puts picture and sound there together.
   */
  private endFadeForJump(): EngineAction[] {
    return this.state.videoCrossfade ? [{ type: 'videoCrossfade/set', fade: null }] : [];
  }

  /**
   * Back 15 s or Forward 15 s (Session 50) on the background video or the sound playing: a jump,
   * made as a jump to a marker is (the layer's seek), so every screen, the audio player, the nodes and the
   * stream play on from there in step. At the end, the end does what it always does: a looping file goes
   * round, one played once holds its end, an audio playlist's track goes on to the next. A paused track waits
   * at its new point: at a track's end, the next waits at its start; the last waits at its end.
   */
  private skip(layer: 'background' | 'audio', jump: SkipJump): Resolved {
    const now = this.now();
    const noLength: Resolved = {
      ok: false,
      error: 'no-length',
      message: 'Its length is not known yet: try again in a moment, once it has started playing.',
    };
    if (layer === 'background') {
      const bg = this.state.layers.background;
      if (bg?.kind !== 'media' || bg.media !== 'video')
        return { ok: false, error: 'nothing-playing', message: 'No video is playing as the background.' };
      const to = skipFrom(bg, jump, now);
      if (!to) return noLength;
      if (to.toMs === to.atMs) return NO_CHANGE;
      // Paused by the time bar (Session 54), it waits at its new point.
      const held = bg.seek?.paused ? { paused: true } : {};
      return {
        ok: true,
        actions: [
          { type: 'background/set', background: { ...bg, seek: { at: now, toMs: to.toMs, ...held } } },
          ...this.endFadeForJump(),
        ],
      };
    }
    const a = this.state.layers.audio;
    if (!a?.mediaId) return { ok: false, error: 'nothing-playing', message: 'No sound is playing.' };
    const to = skipFrom(a, jump, now);
    if (!to) return noLength;
    // An audio playlist's track at its end: on to the next track, as at any end.
    const next = a.music && to.atEnd ? this.musicStep(a as MusicLayer, 1, now) : null;
    if (a.pausedAtMs !== undefined) {
      if (next?.type === 'audio/set')
        return { ok: true, actions: [{ type: 'audio/set', audio: { ...next.audio, pausedAtMs: 0 } }] };
      // The last track waits at its end: Back 15 s can still bring it back, and Play ends the music.
      const pausedAtMs = to.toMs - to.startMs;
      if (pausedAtMs === a.pausedAtMs) return NO_CHANGE;
      return { ok: true, actions: [{ type: 'audio/set', audio: { ...a, pausedAtMs } }] };
    }
    if (next) return { ok: true, actions: [next] };
    if (to.toMs === to.atMs) return NO_CHANGE;
    const held = a.seek?.paused ? { paused: true } : {};
    return {
      ok: true,
      actions: [{ type: 'audio/set', audio: { ...a, seek: { at: now, toMs: to.toMs, ...held } } }],
    };
  }

  /** The audio layer for a choice: as with backgrounds, the file already playing carries on. */
  private audioLayer(choice: AudioChoice, again = false, itemId?: string): AudioLayer {
    const current = this.state.layers.audio;
    // `again`: the same file starts again from its start point (Session 55: a finished sound's row clicked).
    const same =
      !again &&
      choice.mediaId !== null &&
      !!current?.mediaId &&
      this.sameMedia(current.mediaId, choice.mediaId);
    const mediaId = same ? current.mediaId : choice.mediaId;
    return {
      ...choice,
      mediaId,
      sourceItemId: itemId ?? null,
      startedAt: same ? current.startedAt : this.now(),
      ...this.lengthOf(mediaId),
      ...this.pointsFor(mediaId, 'audio', same ? current.startedAt : undefined, itemId),
      // The same file carrying on keeps a jump it made.
      ...(same && current.seek ? { seek: current.seek } : {}),
    };
  }

  /**
   * The background layer for a choice. The file already on the layer keeps
   * its start time, so it carries on playing instead of restarting.
   */
  private sameMedia(first: string, second: string): boolean {
    return (
      first === second ||
      (!!this.options.sourceMediaId &&
        this.options.sourceMediaId(first) === this.options.sourceMediaId(second))
    );
  }

  private backgroundLayer(
    choice: BackgroundChoice,
    fade?: { at: number; durationMs: number },
    /** The same file starts again from its start point (Session 55: a finished video's row clicked). */
    again = false,
    itemId?: string,
  ): BackgroundLayer {
    if (choice.kind === 'color') return choice;
    const current = this.state.layers.background;
    const same = !again && current?.kind === 'media' && this.sameMedia(current.mediaId, choice.mediaId);
    const mediaId = same ? current.mediaId : choice.mediaId;
    const length = this.lengthOf(mediaId);
    const clip = this.pointsFor(mediaId, 'background', same ? current.startedAt : undefined, itemId);
    const media = {
      ...choice,
      mediaId,
      ...(choice.media === 'video' ? { sourceItemId: itemId ?? null } : {}),
    };
    if (same)
      return {
        ...media,
        startedAt: current.startedAt,
        ...(current.fade ? { fade: current.fade } : {}),
        ...length,
        ...clip,
        // The same file carrying on keeps a jump it made.
        ...(current.seek ? { seek: current.seek } : {}),
        // This is still the prepared playback, including a Go whose shared start moment is ahead.
        ...(current.cueId ? { cueId: current.cueId } : {}),
      };
    return { ...media, startedAt: fade?.at ?? this.now(), ...(fade ? { fade } : {}), ...length, ...clip };
  }

  /**
   * A video input as the background layer (Session 50). A new one dissolves in from the background before, over
   * INPUT_FADE_MS (as a video does with its slide; never a cut, never through black); the one already up carries
   * on, with its time and fade, as Media has it now.
   */
  private inputLayer(input: VideoInput): InputBackground {
    const current = this.state.layers.background;
    const listed = { inputId: input.id, name: input.name, device: input.device, fit: input.fit };
    if (current?.kind === 'input' && current.inputId === input.id) return { ...current, ...listed };
    const at = this.now();
    return { kind: 'input', ...listed, startedAt: at, fade: { at, durationMs: INPUT_FADE_MS } };
  }

  /**
   * LIVE's one press for the chosen video input (Session 55): up as the audience's background, dissolving in from
   * what was there, the slide staying over it; pressed while it is up, off again. Put up by this press, the background
   * it replaced comes back, dissolving in where it can (a picture, a video, another input), while that showing is
   * still up; put up some other way, or with nothing before, the background is empty. The stage screens never follow
   * it: only their own switch shows them the audience picture.
   */
  private toggleInput(inputId: string): Resolved {
    const bg = this.state.layers.background;
    if (bg?.kind === 'input' && bg.inputId === inputId) {
      const kept = this.inputWas;
      this.inputWas = null;
      const was = kept?.inputId === inputId && kept.startedAt === bg.startedAt ? kept.was : null;
      // As Oops puts it back (alpha.31): a video over by now goes on from where it was, never on to the next row at once.
      const back =
        was &&
        this.goesOn(this.withLengths({ ...this.state.layers, background: was }), bg.startedAt).background;
      if (!back) return { ok: true, actions: [{ type: 'layer/clear', layer: 'background' }] };
      const fade = { at: this.now(), durationMs: INPUT_FADE_MS };
      return {
        ok: true,
        actions: [{ type: 'background/set', background: back.kind === 'color' ? back : { ...back, fade } }],
      };
    }
    const input = this.options.videoInput?.(inputId) ?? null;
    if (!input)
      return { ok: false, error: 'unknown-input', message: 'That video input is not on this computer.' };
    const layer = this.inputLayer(input);
    this.inputWas = { inputId, startedAt: layer.startedAt, was: bg };
    return { ok: true, actions: [{ type: 'background/set', background: layer }] };
  }

  /** An input background as this computer's list has it now (its time kept), or null when it is not there. */
  private asListed(layer: InputBackground): InputBackground | null {
    const input = this.options.videoInput?.(layer.inputId) ?? null;
    return input ? { ...layer, name: input.name, device: input.device, fit: input.fit } : null;
  }

  /**
   * Next / previous: one slide along the live presentation. At either end,
   * a presentation played from a playlist goes on to the next item's first
   * slide (or back to the previous item's last), stepping over headers and
   * placeholders; otherwise nothing changes, so Next never repeats a slide.
   * After the slide layer is cleared the cursor stays put, so Next shows the
   * following slide.
   */
  /** What was cued (the arti at its time), from its first slide; in its playlist when the playlist has it. */
  private playCue(): Resolved | null {
    const cue = this.state.cue;
    if (!cue) return null;
    const item = cue.playlist ? this.checkItem(cue.playlist) : null;
    const arrangement = item?.item.kind === 'presentation' ? item.item.arrangementId : undefined;
    const order = this.source.order(cue.presentationId, arrangement);
    if (!order || order.slides.length === 0) return null;
    const shown = this.showSlide(cue.presentationId, 0, order.arrangementId, item?.cursor ?? null);
    return shown.ok ? { ok: true, actions: [...shown.actions, { type: 'cue/set', cue: null }] } : shown;
  }

  /**
   * A crossfade whose Go is sent but whose blend has not begun (nextskip27): the engine's own Go a second ahead of a
   * playlist's crossfade (QA23-FADE-9), or a press's, up to a second ahead (QFP-5), paused or not. Its item is already
   * live, but nothing has moved on the screens or been heard yet, so a Next or Next item then is the operator's for
   * that item: it lands there, never on the item after. From the crossfade's moment on, both step on from it as before.
   * Only while the live row is still the row the background fading in came from: a presentation put live or played from
   * a row, or a sound row played over it, is theirs to step on from (reviewer27's MUST-1 and MUST-2).
   */
  private crossfadeComing(): boolean {
    const fade = this.state.videoCrossfade;
    const { live, layers } = this.state;
    const bg = layers.background;
    return (
      !!fade &&
      fade.durationMs > 0 &&
      (fade.pausedAt ?? this.now()) < fade.at &&
      live.playlist !== null &&
      bg?.kind === 'media' &&
      bg.sourceItemId === live.playlist.itemId
    );
  }

  /** Next is being pressed (Session 56): a deck's slide still being prepared waits (showSlide). */
  private byNext = false;

  private step(delta: 1 | -1, within?: string): Resolved {
    this.byNext = delta > 0;
    try {
      return within === undefined ? this.stepping(delta) : this.steppingWithin(delta, within);
    } finally {
      this.byNext = false;
    }
  }

  /**
   * A phone's Next, Previous and Back (alpha.23, QA23-PHONE-1: the owner's "Only PPT and PDF"): inside `within`, the
   * PowerPoint or PDF the main process found live, only: its clicks (deckStep) and its slides (showSlide), in the
   * playlist row it plays from; never what was cued, a video cue or the playlist's next or previous item. At either end
   * nothing changes, unless the presentation loops (alpha.27): then Next after its last slide is its first, inside it;
   * and once another presentation (or none) is live, nothing changes.
   */
  private steppingWithin(delta: 1 | -1, within: string): Resolved {
    const { presentationId, slideIndex, goneAt, arrangementId, playlist } = this.state.live;
    if (presentationId !== within || slideIndex === null) return NO_CHANGE;
    const clicked = this.deckStep(delta);
    if (clicked) return clicked;
    const order = this.source.order(presentationId, arrangementId);
    if (!order) return NO_CHANGE;
    const count = order.slides.length;
    const beside = placeBeside(slideIndex, goneAt, delta);
    let target = beside;
    // If the presentation got shorter underneath us, Previous goes to its last slide.
    if (delta < 0 && target >= count) target = count - 1;
    // A presentation that loops (alpha.27): a phone's Next goes round too, inside it, as Next by hand does (stepping);
    // Back at its first stays (reviewer27's SHOULD-1).
    if (comesRound(order, goneAt) && delta > 0 && target === count) target = 0;
    if (target < 0 || target >= count) return NO_CHANGE;
    const entry: DeckEntry = delta < 0 ? 'back' : target === beside ? 'order' : 'jump';
    return this.showSlide(presentationId, target, order.arrangementId, playlist, entry);
  }

  private stepping(delta: 1 | -1): Resolved {
    // Next plays what was cued.
    const cued = delta > 0 ? this.playCue() : null;
    if (cued) return cued;
    // A deck's slide up goes through its clicks first (Session 54, C2): its next step, or the step before.
    const clicked = this.deckStep(delta);
    if (clicked) return clicked;
    const { presentationId, slideIndex, goneAt, arrangementId, playlist } = this.state.live;
    if (presentationId !== null && slideIndex !== null) {
      // Along the order being played: a repeated chorus comes up again.
      const order = this.source.order(presentationId, arrangementId);
      if (!order && !playlist)
        return {
          ok: false,
          error: 'unknown-presentation',
          message: 'What was up is no longer in the library. Choose what goes up next.',
        };
      if (order) {
        const count = order.slides.length;
        const beside = placeBeside(slideIndex, goneAt, delta);
        let target = beside;
        // If the presentation got shorter underneath us, Previous goes to its last slide.
        if (delta < 0 && target >= count) target = count - 1;
        // Repeat Slides goes round by hand too: after the last, the first, and before the first, the last.
        if (repeatPlaylistOf(presentationId) !== null && count > 0) target = (target + count) % count;
        // A presentation that loops (alpha.27, PowerPoint's "Loop continuously until Esc"): after its last slide its
        // first, by Next as by its slides' own time, never on to the next item; Back at its first stays.
        else if (comesRound(order, goneAt) && delta > 0 && target === count) target = 0;
        // A deck's slide comes in order from the one before it, or back in at its last step (Session 54, C2).
        const entry: DeckEntry = delta < 0 ? 'back' : target === beside ? 'order' : 'jump';
        if (target >= 0 && target < count)
          return this.showSlide(presentationId, target, order.arrangementId, playlist, entry);
      }
    }
    if (playlist) return this.stepItem(delta, delta > 0 ? 'first' : 'last');
    if (presentationId === null) return { ok: false, error: 'nothing-live', message: 'Nothing is live yet' };
    return NO_CHANGE;
  }

  /**
   * Next or Back on a deck's slide up (Session 54, C2, deck-steps.ts): its next step, or the step before at its last
   * frame, in the slide's place (the live position stays). Null when it has none that way, or the slide up is not the
   * live position's (cleared, or a timer shown alone in its place): Next and Back go on to the slides.
   */
  private deckStep(delta: 1 | -1): Resolved | null {
    const layer = this.state.layers.slide;
    const { presentationId, slideIndex } = this.state.live;
    if (
      !layer?.slide.deck ||
      layer.timer ||
      layer.presentationId !== presentationId ||
      layer.slideIndex !== slideIndex
    )
      return null;
    const moved = delta > 0 ? stepForward(layer, this.now()) : stepBack(layer, this.now());
    if (!moved) return null;
    // A click that starts a sound set to play across slides (Session 54, across-slides.ts): on the audio layer.
    const across = delta > 0 ? startsAt(layer.slide.deck, stepOf(moved)) : null;
    const music = across
      ? this.acrossAction(across, layer.presentationId, layer.slideIndex, this.now())
      : null;
    return { ok: true, actions: [{ type: 'slide/put', layer: moved }, ...(music ? [music] : [])] };
  }

  /** The audio layer's change for a sound set to play across slides from here (across-slides.ts), or null for none. */
  private acrossAction(
    start: AcrossStart,
    presentationId: string,
    slideIndex: number,
    at: number,
  ): EngineAction | null {
    // Over the operator's sound (Session 55, Part 7: the owner's answer of 30 Oct), the music playing on under it.
    const up = this.state.layers.audio;
    const under = operatorSound(up);
    const playing = under ? (under.over ?? null) : up;
    const carryAt = playing?.mediaId === start.mediaId ? playing.startedAt : undefined;
    const points = this.pointsFor(start.mediaId, under ? 'over' : 'audio', carryAt);
    const audio = acrossLayer(start, { presentationId, slideIndex }, at, playing, {
      ...this.lengthOf(start.mediaId),
      ...points,
    });
    if (!audio) return null;
    const unowned = { ...audio, sourceItemId: null };
    return { type: 'audio/set', audio: under ? { ...under, over: unowned } : unowned };
  }

  /**
   * A slide's own sound cue going up (Session 55, Part 7: the owner's answer of 30 Oct): over the operator's sound (an
   * audio playlist's track, or a sound the operator started) it plays over it, the music playing on, stepping aside as
   * under a video; the same file already over it carries on. With no sound of the operator's, it is the sound, as before.
   */
  private ownSoundAction(choice: AudioChoice): EngineAction {
    const under = operatorSound(this.state.layers.audio);
    if (!under) return { type: 'audio/set', audio: { ...this.audioLayer(choice), cue: true } };
    // Its file is the one playing: it carries on, as a slide's sound always carried on a file already playing.
    if (choice.mediaId === under.mediaId) return { type: 'audio/set', audio: under };
    const was = under.over;
    const same = choice.mediaId !== null && was?.mediaId === choice.mediaId;
    const over: AudioLayer = {
      ...choice,
      sourceItemId: null,
      startedAt: same ? was.startedAt : this.now(),
      ...this.lengthOf(choice.mediaId),
      ...this.pointsFor(choice.mediaId, 'over', same ? was.startedAt : undefined),
      ...(same && was.seek ? { seek: was.seek } : {}),
      cue: true,
    };
    return { type: 'audio/set', audio: { ...under, over } };
  }

  /**
   * The layers Back puts back (Session 54, C2): a deck's slide staying up shows the step before at its last frame at
   * once, its videos and sounds going on as they are now but for what the click undone started (deck-steps.ts
   * stepBack); a deck's slide put back while its step still moved shows its last frame. A sound playing across slides
   * plays on as it is (across-slides.ts): Back never stops it, so Next never starts it again.
   */
  private backLayers(was: Layers, live: LiveCursor): Layers {
    const layers = keptPlaying(this.withLengths(was), this.state.layers.audio, live);
    const back = layers.slide;
    if (!back?.slide.deck) return layers;
    const now = this.state.layers.slide;
    const same =
      now !== null &&
      now.presentationId === back.presentationId &&
      now.slideIndex === back.slideIndex &&
      now.shownAt === back.shownAt;
    // Next onto a sound's row left it at its click: Back takes the sound off alone (alpha.31; it lost a click too).
    const stayed = same && stepOf(now) === stepOf(back);
    const slide = (stayed ? now : same ? stepBack(now, this.now()) : null) ?? settledStep(back, this.now());
    return slide === back ? layers : { ...layers, slide };
  }

  /**
   * What Oops, Put it back and Back put up, a video they took back that played when it was taken off (`off`) and would
   * be over by now going on from where it was then (alpha.31): it ended in the same moment, so the press did nothing,
   * or put the next row up. Any other carries on where it would be by now, as it did.
   */
  private goesOn(layers: Layers, off: number | undefined): Layers {
    const bg = layers.background;
    if (off === undefined || bg?.kind !== 'media') return layers;
    const background = ranOn(bg, off, this.now());
    return background === bg ? layers : { ...layers, background };
  }

  /**
   * Oops of what plays (alpha.31, oops-playing.ts): the sound before the music; a Pause plays on from where it waits;
   * a Play waits again, during a crossfade both of its videos where they are.
   */
  private playedBefore(step: PlayStep): Resolved {
    if (step.press === 'music') {
      const audio = soundBefore(this.state, step, this.now());
      return {
        ok: true,
        actions: [audio ? { type: 'audio/set', audio } : { type: 'layer/clear', layer: 'audio' }],
        aside: true,
      };
    }
    const playing = pressedOn(this.state, step)?.was.ref;
    const crossfading = playing?.layer === 'background' && this.state.videoCrossfade;
    if (step.press === 'play' && !crossfading) {
      const back = waitingAgain(this.state, step);
      return { ok: true, actions: back ? [back] : [], aside: true };
    }
    if (!playing) return NO_CHANGE;
    const done = this.resolve({ type: step.press === 'play' ? 'pausePlaying' : 'resumePlaying', playing });
    return done.ok ? { ...done, aside: true } : done;
  }

  /** What Next will show from here: what was cued, else the next slide or item. */
  private upNext(
    live: LiveCursor,
    cue: CuedNext | null = this.state.cue,
    up: BackgroundLayer | null = this.state.layers.background,
    sound: AudioLayer | null = this.state.layers.audio,
    layer: SlideLayer | null = this.state.layers.slide,
  ): UpNext | null {
    if (cue) {
      const item = cue.playlist ? this.checkItem(cue.playlist) : null;
      const arrangement = item?.item.kind === 'presentation' ? item.item.arrangementId : undefined;
      const order = this.source.order(cue.presentationId, arrangement);
      const first = order?.slides[0];
      if (order && first)
        return this.slideUpNext(cue.presentationId, order, 0, first, item?.cursor.itemId ?? null, up, sound);
    }
    // A deck's slide up with clicks to come (Session 54, C2): Next shows its next step.
    if (
      layer?.slide.deck &&
      !layer.timer &&
      layer.presentationId === live.presentationId &&
      layer.slideIndex === live.slideIndex &&
      stepsLeft(layer)
    ) {
      const order = this.source.order(live.presentationId, live.arrangementId);
      const played = order?.slides[live.slideIndex];
      return {
        kind: 'slide',
        presentationId: layer.presentationId,
        slideIndex: layer.slideIndex,
        slide: layer.slide,
        background: null,
        step: stepOf(layer) + 1,
        ...(order && played ? this.saysChanges(order, played) : {}),
        itemId: null,
        notes: layer.notes,
      };
    }
    if (live.presentationId !== null && live.slideIndex !== null) {
      const order = this.source.order(live.presentationId, live.arrangementId);
      // Repeat Slides, and a presentation that loops (alpha.27), come round to their first slide after their last.
      const beside = placeBeside(live.slideIndex, live.goneAt, 1);
      const index = order && comesRound(order, live.goneAt) ? beside % order.slides.length : beside;
      const following = order?.slides[index];
      if (order && following)
        return this.slideUpNext(live.presentationId, order, index, following, null, up, sound);
    }
    const at = this.rowFrom(live, 1);
    if (!at) return null;
    for (const item of this.followingPlaylistItems(at, 1)) {
      if (item.kind === 'media')
        return {
          kind: 'media',
          itemId: item.id,
          mediaId: item.mediaId,
          media: item.media,
          label: item.label,
        };
      // A video input item (Session 51), as Media has it now; one gone from the list since is stepped over.
      if (item.kind === 'input') {
        const input = this.options.videoInput?.(item.inputId) ?? null;
        if (input)
          return { kind: 'input', itemId: item.id, inputId: input.id, name: input.name, label: item.label };
      }
      if (item.kind === 'presentation') {
        const order = this.source.order(item.presentationId, item.arrangementId);
        const first = order?.slides[0];
        if (order && first) return this.slideUpNext(item.presentationId, order, 0, first, item.id, up, sound);
      }
    }
    return null;
  }

  private saysChanges(order: PlayOrder, first: PlayedSlide): { chipChanges?: ChangeAhead[] } {
    const chipChanges = this.chipChangesOf(order, first);
    return chipChanges.length > 0 ? { chipChanges } : {};
  }

  private slideUpNext(
    presentationId: string,
    order: PlayOrder,
    slideIndex: number,
    played: PlayedSlide,
    itemId: string | null,
    /** The background up, as the change being made leaves it: a file deleted while it is up is never named missing. */
    up: BackgroundLayer | null,
    /** The sound playing, as the change leaves it (Session 54): the same for a sound file deleted while it plays. */
    sound: AudioLayer | null,
  ): UpNext {
    // The cue it plays: its last background cue (Session 52), as the slide going up does.
    const cue = backgroundCueOf(played.cues);
    const bg = cue?.background;
    const missing = missingFile(played, up);
    const unheard = missingSound(played, sound);
    return {
      kind: 'slide',
      presentationId,
      slideIndex,
      slide: played.slide,
      background: cue?.unplayable === null && !cue.missing && bg?.kind === 'media' ? bg : null,
      // A video input behind it (Session 51), by the name its cue keeps.
      ...(bg?.kind === 'input' ? { input: bg.name } : {}),
      // Its file missing (Session 52), by its name: the background stays as it is when it goes up.
      ...(missing !== null ? { fileMissing: missing } : {}),
      // Its sound's file missing (Session 54), as its background's: the sound stays as it is when it goes up.
      ...(unheard !== null ? { soundMissing: unheard } : {}),
      // A deck's slide comes in at its first step (Session 54, C2).
      ...(played.slide.deck ? { step: 0 } : {}),
      ...(this.transitionFor(order, played)?.kind === 'universes' ? { universes: true as const } : {}),
      ...this.saysChanges(order, played),
      itemId,
      notes: played.notes,
    };
  }

  private resolve(command: EngineCommand): Resolved {
    if (command.type === 'playItem' || command.type === 'setBackground' || command.type === 'moveTo')
      this.canceledAutoFrom = null;
    switch (command.type) {
      case 'cueVideo':
        return this.prepareVideoCue(command.mediaId, command.playlist ?? null);
      case 'goVideoCue':
        return this.pressGo(command.cueId);
      case 'cancelVideoCue':
        // Pressed again with its cue gone already (alpha.31): cancelled still, or the row went on by itself after all.
        this.canceledAutoFrom = this.state.videoCue?.automatic?.from ?? this.canceledAutoFrom;
        return { ok: true, actions: [{ type: 'videoCue/set', cue: null }] };
      case 'goLive': {
        // One of a Repeat Slides playlist's slides put up: it goes round from there (Session 26d).
        const repeating = repeatPlaylistOf(command.presentationId);
        // By its id where the row says it (alpha.31): a phone's list, or the window's, is a moment behind another
        // helper's change, and its number alone then put up the slide beside it. Gone, none goes up that nobody pressed.
        const { slideId } = command;
        const slides =
          slideId === undefined
            ? null
            : this.source.order(command.presentationId, command.arrangementId)?.slides;
        const slideIndex =
          slides && slideId !== undefined
            ? nearestSlide(slides, slideId, command.slideIndex)
            : command.slideIndex;
        if (slideIndex < 0)
          return {
            ok: false,
            error: 'unknown-slide',
            message: 'That slide has just been taken out or replaced. Choose one from the list as it is now.',
          };
        if (repeating !== null) return this.startRepeat(repeating, slideIndex);
        // Played from a playlist item: only when the item is that presentation, so Next knows where to go.
        const found = command.playlist ? this.checkItem(command.playlist) : null;
        const playlist =
          found?.item.kind === 'presentation' && found.item.presentationId === command.presentationId
            ? found.cursor
            : null;
        return this.showSlide(command.presentationId, slideIndex, command.arrangementId, playlist);
      }
      case 'playItem':
        return this.playItem(command.playlistId, command.itemId);
      case 'startRepeat':
        return this.startRepeat(command.playlistId, command.slideIndex ?? 0);
      case 'zoomLive':
      case 'resetLiveZoom': {
        // The picture on the screens: the slide's own picture, else the background picture.
        const target = this.zoomTarget(this.state);
        if (!target)
          return { ok: false, error: 'no-picture', message: 'No picture is on the screens to zoom.' };
        // Sent for a showing no longer up (a phone's, as the operator moved on): never this picture's (D1/D2 review).
        if (command.showing !== undefined && command.showing !== target.showing)
          return {
            ok: false,
            error: 'no-picture',
            message: 'The picture on the screens has changed since: zoom it again.',
          };
        const kept = this.options.pictureLook?.(target.mediaId) ?? PLAIN;
        const z = this.state.liveZoom;
        const now = this.now();
        const from =
          z?.mediaId === target.mediaId && z.showing === target.showing
            ? liveZoomAt(z, now)
            : { zoom: kept.zoom, x: kept.x, y: kept.y };
        const to =
          command.type === 'resetLiveZoom'
            ? { zoom: kept.zoom, x: kept.x, y: kept.y }
            : framed({ ...kept, zoom: command.zoom, x: command.x, y: command.y });
        const liveZoom: LiveZoom = { ...target, zoom: to.zoom, x: to.x, y: to.y, from, at: now };
        return { ok: true, actions: [{ type: 'zoom/set', liveZoom }] };
      }
      case 'stopRepeat':
        // The slide on the screens stays up; it no longer moves on.
        return this.state.repeat
          ? { ok: true, actions: [{ type: 'repeat/set', repeat: null }] }
          : { ok: false, error: 'not-repeating', message: 'Nothing is repeating.' };
      case 'next':
        // A phone's, inside its deck (QA23-PHONE-1), never goes to a video cue. One not ready, or that cannot load, never
        // holds Next up (alpha.31): its row goes up as a click on it puts it up.
        if (command.within === undefined && this.state.videoCue?.automatic) {
          const crossfade = this.goVideoCue(this.state.videoCue.id, true, true);
          if (crossfade.ok) return crossfade;
        }
        // A crossfade sent but not begun is that Next already (nextskip27, the owner: "Yes, fix in alpha.27"), unless a
        // presentation is cued: Next plays it (reviewer27's MUST-2).
        if (command.within === undefined && this.state.cue === null && this.crossfadeComing())
          return NO_CHANGE;
        return this.step(1, command.within);
      case 'previous':
        return this.step(-1, command.within);
      case 'back': {
        // A phone's, inside its deck (QA23-PHONE-1): one step back there, never what was up before the last Next.
        if (command.within !== undefined) return this.step(-1, command.within);
        // Undo the last Next exactly, while what it left is still on the screens.
        const last = this.steps.at(-1);
        if (last?.toLive === this.state.live && last.toLayers === this.state.layers) {
          this.steps.pop();
          const { live, layers } = this.asNow(last.live, last.layers);
          const put = this.goesOn(this.backLayers(layers, live), last.at);
          // What the Next before it left is up again, whatever is another in it by now (the words mended, the music at its
          // next track): Back after Back undoes that one too.
          const below = this.steps.at(-1);
          if (below?.toLive === last.live && below.toLayers === last.layers) {
            below.toLive = live;
            below.toLayers = put;
          }
          return { ok: true, actions: [{ type: 'show/put', live, layers: put }] };
        }
        this.steps = [];
        return this.step(-1);
      }
      case 'nextItem':
      case 'previousItem': {
        const { playlist } = this.state.live;
        if (!playlist)
          return { ok: false, error: 'nothing-live', message: 'Nothing is playing from a playlist' };
        // And Next item's (nextskip27's follow-up): it never plays a cue, so one cued never lets it step on past the
        // item fading in.
        if (command.type === 'nextItem' && this.crossfadeComing()) return NO_CHANGE;
        return this.stepItem(command.type === 'nextItem' ? 1 : -1, 'first');
      }
      case 'clearLayer':
        return { ok: true, actions: [{ type: 'layer/clear', layer: command.layer, at: this.now() }] };
      case 'clearAll':
        return { ok: true, actions: [{ type: 'layers/clearAll' }] };
      case 'oops': {
        // What was on the screens before the operator's last change (Session 55), a video carrying on where it would
        // be by now; the step before it is next.
        this.oopsSteps = oopsLeft(this.state, this.oopsSteps, this.now());
        const step = this.oopsSteps.pop();
        if (!step)
          return {
            ok: false,
            error: 'nothing-to-put-back',
            message: 'There is nothing for Oops to put back.',
          };
        if (step.played) {
          const back = this.playedBefore(step.played);
          // Black-out or the Wallpaper a Play had taken off is on again; one put on since stays, unless a video plays on.
          const covers = coversBack(step.covers.before, step.covers.after, coversOf(this.state), false);
          return back.ok ? { ...back, actions: [...back.actions, ...covers] } : back;
        }
        if (step.translationHidden !== undefined)
          return { ok: true, actions: [{ type: 'translationHidden/set', hidden: step.translationHidden }] };
        const { live, layers } = this.asNow(step.live, step.layers);
        return {
          ok: true,
          actions: [
            { type: 'show/put', live, layers: this.goesOn(this.withLengths(layers), step.at) },
            { type: 'repeat/set', repeat: step.repeat },
            // Black-out or the Wallpaper as it was (alpha.24 bug hunt S2-2): a wrong row's click under one took it off.
            ...coversBack(step.covers.before, step.covers.after, coversOf(this.state), seenIn(step.layers)),
          ],
        };
      }
      // Only the offer ends (keepUndo forgets what Clear all took down): nothing on the screens changes.
      case 'dropPutBack':
        return NO_CHANGE;
      case 'putBack': {
        const cleared = this.cleared;
        if (cleared?.to !== this.state.layers)
          return {
            ok: false,
            error: 'nothing-to-put-back',
            message: 'There is nothing to put back: something else has gone up since Clear all.',
          };
        const { live, layers } = this.asNow(this.state.live, cleared.from);
        return {
          ok: true,
          actions: [
            { type: 'show/put', live, layers: this.goesOn(this.withLengths(layers), cleared.at) },
            // Repeat Slides that was going round goes round again.
            ...(cleared.repeat ? [{ type: 'repeat/set' as const, repeat: cleared.repeat }] : []),
            // A cover on at Clear all and still on stays on, the layers back under it (alpha.24 bug hunt S2-2, as Oops).
            ...coversBack(cleared.covers, cleared.covers, coversOf(this.state), seenIn(cleared.from)),
          ],
        };
      }
      case 'setTranslationHidden':
        return { ok: true, actions: [{ type: 'translationHidden/set', hidden: command.hidden }] };
      case 'setBlackout':
        return { ok: true, actions: [{ type: 'blackout/set', on: command.on }] };
      case 'toggleBlackout':
        return { ok: true, actions: [{ type: 'blackout/set', on: !this.state.blackout }] };
      case 'setWallpaper':
        return { ok: true, actions: [{ type: 'wallpaper/set', on: command.on }] };
      case 'toggleWallpaper':
        return { ok: true, actions: [{ type: 'wallpaper/set', on: !this.state.wallpaper }] };
      case 'setBackground':
        return {
          ok: true,
          actions: [
            // In the slide's place, in one change (alpha.24 bug hunt S3-1), as showMedia puts a picture's row up.
            ...(command.slideOff === true
              ? [{ type: 'layer/clear' as const, layer: 'slide' as const, at: this.now() }]
              : []),
            { type: 'background/set', background: this.backgroundLayer(command.background) },
          ],
        };
      case 'playAudio':
        return {
          ok: true,
          actions: [
            {
              type: 'audio/set',
              audio: keepingOver(this.audioLayer(command.audio), this.state.layers.audio),
            },
          ],
        };
      case 'showMessage': {
        // Up for a set time (Session 55): it goes by itself then (an update keeps the time it had).
        const now = this.now();
        const { seconds } = command.message;
        const message =
          seconds === undefined ? command.message : { ...command.message, until: now + seconds * 1000 };
        return { ok: true, actions: [{ type: 'message/show', message, at: now }] };
      }
      case 'hideMessage':
        // One with a look of its own plays its out from now (Session 55).
        return {
          ok: true,
          actions: [{ type: 'message/hide', messageId: command.messageId, at: this.now() }],
        };
      case 'showLowerThird':
        return {
          ok: true,
          actions: [{ type: 'lowerThird/show', layer: { ...command.lowerThird, shownAt: this.now() } }],
        };
      case 'hideLowerThird':
        return this.state.layers.lowerThird
          ? { ok: true, actions: [{ type: 'lowerThird/hide', at: this.now() }] }
          : NO_CHANGE;
      case 'startTimer':
        return this.runTimer(command.timerId, 'start');
      case 'pauseTimer':
        return this.runTimer(command.timerId, 'pause');
      case 'resetTimer':
        return this.runTimer(command.timerId, 'reset');
      case 'setStageMessage': {
        // Its own size and flash (Session 55): the standard size, no flash, when not said (an older phone, the API).
        // Its colours (24 Nov 2026) when given; sent with none (a phone, OSC), this computer's chosen ones (alpha.22),
        // none when those are amber and black, as before.
        const own = command.boxColor !== undefined || command.textColor !== undefined;
        const { boxColor, textColor } = own ? command : this.stageColours;
        return {
          ok: true,
          actions: [
            {
              type: 'stage/message',
              text: command.text,
              call: {
                size: command.size ?? 'standard',
                flash: command.flash ?? false,
                shownAt: this.now(),
                ...(boxColor ? { boxColor: boxColor.toLowerCase() } : {}),
                ...(textColor ? { textColor: textColor.toLowerCase() } : {}),
              },
            },
          ],
        };
      }
      case 'clearStageMessage':
        return { ok: true, actions: [{ type: 'stage/message', text: null }] };
      case 'setStageColours':
        // Kept apart from the state (alpha.22): no change to the show, the screens or the recovery file.
        this.stageColours = {
          ...(command.boxColor ? { boxColor: command.boxColor.toLowerCase() } : {}),
          ...(command.textColor ? { textColor: command.textColor.toLowerCase() } : {}),
        };
        return NO_CHANGE;
      case 'cueNext': {
        const order = this.source.order(command.presentationId);
        if (!order || order.slides.length === 0)
          return {
            ok: false,
            error: 'unknown-presentation',
            message: `No presentation ${command.presentationId}`,
          };
        // In the live playlist, when it has that presentation: the show then goes on through the playlist.
        const at = this.state.live.playlist;
        const items = at ? (this.playlists.items(at.playlistId) ?? []) : [];
        const item = items.find(
          (i) => i.kind === 'presentation' && i.presentationId === command.presentationId,
        );
        const cue: CuedNext = {
          presentationId: command.presentationId,
          label: command.label,
          playlist: at && item ? { playlistId: at.playlistId, itemId: item.id } : null,
        };
        return { ok: true, actions: [{ type: 'cue/set', cue }] };
      }
      case 'clearCue':
        return { ok: true, actions: [{ type: 'cue/set', cue: null }] };
      case 'playCue':
        return this.playCue() ?? { ok: false, error: 'nothing-cued', message: 'Nothing is cued' };
      case 'playMusic': {
        const index = Math.min(command.index, command.music.tracks.length - 1);
        const audio = this.musicLayer({ ...command.music, index }, this.now());
        return {
          ok: true,
          actions: [{ type: 'audio/set', audio: keepingOver(audio, this.state.layers.audio) }],
        };
      }
      case 'pauseMusic': {
        const a = this.musicNow();
        if (!a) return { ok: false, error: 'no-music', message: 'No audio playlist is playing' };
        if (a.pausedAtMs !== undefined) return NO_CHANGE;
        const into = this.playedOf(a, this.now());
        const pausedAtMs = a.durationMs !== undefined ? Math.min(into, a.durationMs) : into;
        const { seek: _jump, ...rest } = a;
        return { ok: true, actions: [{ type: 'audio/set', audio: { ...rest, pausedAtMs } }] };
      }
      case 'resumeMusic': {
        const a = this.musicNow();
        if (!a) return { ok: false, error: 'no-music', message: 'No audio playlist is playing' };
        if (a.pausedAtMs === undefined) return NO_CHANGE;
        const { pausedAtMs, ...playing } = a;
        return {
          ok: true,
          actions: [{ type: 'audio/set', audio: { ...playing, startedAt: this.now() - pausedAtMs } }],
        };
      }
      case 'musicNext':
      case 'musicPrevious': {
        const a = this.musicNow();
        if (!a) return { ok: false, error: 'no-music', message: 'No audio playlist is playing' };
        return { ok: true, actions: [this.musicStep(a, command.type === 'musicNext' ? 1 : -1, this.now())] };
      }
      case 'jumpToMarker': {
        const marker = playingOf(this.state, { layer: command.layer })?.marks.find(
          (m) => m.id === command.markerId,
        );
        if (!marker)
          return { ok: false, error: 'unknown-marker', message: 'That marker is not on what is playing' };
        const seek = { at: this.now(), toMs: marker.atMs };
        if (command.layer === 'audio' && this.state.layers.audio) {
          const { pausedAtMs: _paused, ...audio } = this.state.layers.audio;
          return { ok: true, actions: [{ type: 'audio/set', audio: { ...audio, seek } }] };
        }
        const bg = this.state.layers.background;
        if (bg?.kind !== 'media')
          return { ok: false, error: 'unknown-marker', message: 'Nothing is playing there' };
        return {
          ok: true,
          actions: [{ type: 'background/set', background: { ...bg, seek } }, ...this.endFadeForJump()],
        };
      }
      case 'skip':
        return this.skip(command.layer, command.jump);
      // The time bar (Session 54, playing.ts): what plays moved, paused or played on, in step everywhere. An audio
      // playlist's track pauses and plays on as Music's own Pause and Play do.
      // The time bar's ⋯ (alpha.20, playing.ts): A-B repeat and its Stop, and a frame back or on while paused.
      case 'repeatAb':
      case 'stopAb':
      case 'stepFrame':
        return this.timeBarMore(command);
      case 'moveTo':
      case 'pausePlaying':
      case 'resumePlaying': {
        const pair = this.state.videoCrossfade;
        if (pair && command.playing.layer === 'background') {
          const moved = resolvePlaying(this.state, command, this.now(), {
            nextTrack: () => ({ type: 'layer/clear', layer: 'audio' }),
            refreshRestart: (p) => this.refreshRestart(p),
          });
          if (!moved.ok) return moved;
          if (command.type === 'moveTo')
            return { ok: true, actions: [...moved.actions, { type: 'videoCrossfade/set', fade: null }] };
          const pause = command.type === 'pausePlaying';
          if (pause === (pair.pausedAt !== undefined)) return NO_CHANGE;
          const now = this.now();
          const { pausedAt: _held, ...rest } = pair;
          const from = {
            ...pair.from,
            seek: {
              at: now,
              toMs: playbackAtMs(pair.from, pair.from.durationMs ?? 0, now),
              ...(pause ? { paused: true as const } : {}),
            },
          };
          const fade = {
            ...rest,
            from,
            at: pause ? pair.at : pair.at + now - (pair.pausedAt ?? now),
            ...(pause ? { pausedAt: now } : {}),
          };
          return { ok: true, actions: [...moved.actions, { type: 'videoCrossfade/set', fade }] };
        }
        const track = this.musicNow();
        if (track && command.playing.layer === 'audio' && command.type !== 'moveTo')
          return this.resolve({ type: command.type === 'pausePlaying' ? 'pauseMusic' : 'resumeMusic' });
        return resolvePlaying(this.state, command, this.now(), {
          nextTrack: (at) => (track ? this.musicStep(track, 1, at) : { type: 'layer/clear', layer: 'audio' }),
          refreshRestart: (playing) => this.refreshRestart(playing),
        });
      }
      case 'setMusicLoop': {
        const a = this.musicNow();
        if (!a) return { ok: false, error: 'no-music', message: 'No audio playlist is playing' };
        if (a.music.loop === command.loop) return NO_CHANGE;
        return {
          ok: true,
          actions: [{ type: 'audio/set', audio: { ...a, music: { ...a.music, loop: command.loop } } }],
        };
      }
      case 'showTimer':
        return this.showTimer(command.timerId);
      case 'showAudienceTimer': {
        // A timer for the audience (Session 55), in place of any other; the same one up stays as it is.
        const t = this.state.timers.find((x) => x.id === command.timerId);
        if (!t) return { ok: false, error: 'unknown-timer', message: 'That timer no longer exists' };
        if (this.state.layers.timer?.timerId === t.id) return NO_CHANGE;
        return { ok: true, actions: [{ type: 'timer/show', layer: { timerId: t.id, shownAt: this.now() } }] };
      }
      case 'hideAudienceTimer':
        return this.state.layers.timer
          ? { ok: true, actions: [{ type: 'timer/hide', at: this.now() }] }
          : NO_CHANGE;
      // Picture in picture (Session 50, pip.ts): what the box holds is looked up here, never taken from a page; a
      // video from Media in it plays between its file's points as the library has them (Session 53).
      case 'showPip': {
        const current = this.state.layers.pip;
        const shown = showPip(
          current,
          command.source,
          command.place,
          this.now(),
          this.options,
          command.layoutId,
        );
        if (!shown.ok) return shown;
        const actions = shown.actions.map((a) =>
          a.type === 'pip/set'
            ? { ...a, layer: this.pipClips(a.layer, sameData(a.layer.source, current?.source)) }
            : a,
        );
        return { ok: true, actions };
      }
      case 'hidePip':
        return hidePip(this.state.layers.pip, this.now());
      case 'swapPip':
        // None taken while one still runs on the slowest group's screens (Session 51).
        return swapPip(this.state.layers.pip, this.now(), this.pipMovements());
      case 'placePip':
        // While a swap still runs there, it plays on, the box in its new place at once (Session 52).
        return placePip(this.state.layers.pip, command.place, this.now(), this.pipMovements());
      case 'setPipLayout':
        // Its layout looked up here by its id, a built-in or the operator's own (alpha.28, P10).
        return setPipLayout(this.state.layers.pip, command.layoutId, this.now(), this.options);
      case 'showInput': {
        // Only an input of this computer's list, looked up here: a page never names a device (Session 50).
        const input = this.options.videoInput?.(command.inputId) ?? null;
        if (!input)
          return { ok: false, error: 'unknown-input', message: 'That video input is not on this computer.' };
        return { ok: true, actions: [{ type: 'background/set', background: this.inputLayer(input) }] };
      }
      case 'toggleInput':
        return this.toggleInput(command.inputId);
    }
  }

  /**
   * Keep what Put it back and Back can undo. Clear all remembers what it took
   * down; each Next remembers what was there before it. Anything else that
   * changes the layers or the position forgets them (black-out, the Wallpaper,
   * timers and the stage message do not).
   */
  private keepUndo(
    prev: EngineState,
    next: EngineState,
    cause: EngineCommandType | null,
    putUp: boolean,
  ): EngineState {
    if (this.bookkeeping) {
      // What Back and Put it back would undo to stays, now as the layers are.
      if (this.cleared?.to === prev.layers) this.cleared = { ...this.cleared, to: next.layers };
      const last = this.steps.at(-1);
      if (last?.toLayers === prev.layers) last.toLayers = next.layers;
      const press = cause === null || this.bookkeeping === 'dragged' ? undefined : PLAY_PRESSES.get(cause);
      if (press && next.layers !== prev.layers) {
        const played = { press, layers: prev.layers, toLayers: next.layers, at: this.now() };
        this.keepOops(prev, next, { played });
        // Taken back no more, its light goes out by itself.
        const over = overAt(played);
        if (over !== null)
          this.wait(over - played.at, () => {
            // Nor at quit: the library is closed by then (a33).
            if (!this.disposed) this.atOnce(() => this.apply([]));
          });
      }
      return this.offersOops(next);
    }
    if (cause === 'clearAll') {
      if (next.layers !== prev.layers)
        this.cleared = {
          from: prev.layers,
          to: next.layers,
          repeat: prev.repeat,
          covers: coversOf(prev),
          ...tookOff(prev.layers, next.layers, this.now()),
        };
    } else if (cause === 'dropPutBack') {
      // Put it back's offer over (alpha.27, item 7): Clear all is back; Oops keeps what it had.
      this.cleared = null;
    } else if (this.cleared && next.layers !== this.cleared.to) {
      this.cleared = null;
    }
    const moved = next.layers !== prev.layers || next.live !== prev.live;
    // Oops (Session 55): what was up before each of the operator's own changes (a command's: never a slide moving on
    // by itself, a file's length learned or an audio playlist's next track), never before an Oops.
    const translationChanged =
      cause === 'setTranslationHidden' &&
      (prev.translationHidden ?? false) !== (next.translationHidden ?? false);
    // The row or slide up already, pressed under Black-out or the Wallpaper, only took that off (alpha.31).
    const uncovered = putUp && !sameData(coversOf(prev), coversOf(next));
    if ((moved || translationChanged || uncovered) && cause !== null && cause !== 'oops')
      this.keepOops(prev, next, {
        ...(translationChanged ? { translationHidden: prev.translationHidden ?? false } : {}),
        ...tookOff(prev.layers, next.layers, this.now()),
      });
    if ((cause === 'next' || cause === 'nextItem') && moved) {
      this.steps.push({
        live: prev.live,
        layers: prev.layers,
        toLive: next.live,
        toLayers: next.layers,
        ...tookOff(prev.layers, next.layers, this.now()),
      });
      if (this.steps.length > MAX_STEPS) this.steps.shift();
    } else if (cause !== 'back' && moved) {
      this.steps = [];
    }
    const canPutBack = this.cleared !== null;
    if (next.canPutBack !== canPutBack) next = { ...next, canPutBack };
    return this.offersOops(next);
  }

  /** A step for Oops, the latest last: what was up before the operator's change. */
  private keepOops(
    prev: EngineState,
    next: EngineState,
    more: Pick<OopsStep, 'translationHidden' | 'at' | 'played'>,
  ): void {
    const { live, layers, repeat } = prev;
    const covers = { before: coversOf(prev), after: coversOf(next) };
    this.oopsSteps.push({ live, layers, repeat, covers, ...more });
    // What plays has OOPS_STEPS of its own (alpha.31): Pause and Play, however often, never push a slide's change out.
    const [oldest, ...others] = this.oopsSteps.filter((s) => !s.played === !more.played);
    if (oldest && others.length >= OOPS_STEPS) this.oopsSteps.splice(this.oopsSteps.indexOf(oldest), 1);
  }

  /** Whether Oops has anything to put back: what plays only while it still does. */
  private offersOops(next: EngineState): EngineState {
    const canOops = oopsLeft(next, this.oopsSteps, this.now()).length > 0;
    return (next.canOops ?? false) === canOops ? next : { ...next, canOops };
  }

  /**
   * Make a change. `operator`: the operator's own (a command's), never one the engine makes by itself: only the
   * operator's own takes a cover off (Session 56, one-at-a-time.ts).
   */
  private apply(
    actions: readonly EngineAction[],
    cause: EngineCommandType | null = null,
    operator = cause !== null,
  ): CommandResult {
    return this.atOnce(() => this.applyAt(actions, cause, operator));
  }

  private applyAt(
    actions: readonly EngineAction[],
    cause: EngineCommandType | null,
    operator: boolean,
  ): CommandResult {
    const prev = this.state;
    // Stopped (Session 54): nothing made in here (a slide moving on by itself, a refresh) changes it either.
    if (prev.stopped) return this.unchanged();
    let next = actions.reduce(reduce, prev);
    // LIVE shows one thing at a time (Session 56, one-at-a-time.ts): a video the operator puts up takes the Wallpaper and
    // Black-out off, and so does a slide or a picture (the lead's open question: never the time bar's moves, which are
    // bookkeeping); a cover going on, or a video the engine would bring up by itself under one, stops what plays.
    // Before all that follows from the layers (what comes next, the time bars, the sound, Oops). Oops and Put it back set
    // the covers themselves, as they were (alpha.24 bug hunt S2-2, coversBack): what they put back is no put up of its own.
    const restores = cause === 'oops' || cause === 'putBack';
    const putUp = operator && !this.bookkeeping && !restores && putsUp(actions, next);
    next = oneAtATime(prev, next, { operator, putUp }, this.now()).reduce(reduce, next);
    const edited = this.options.prepareVideoEdits?.(
      prev,
      next,
      this.restoringVideoEdits || (cause !== null && BACKWARDS.has(cause)),
    );
    if (edited?.message) return { ok: false, error: 'preparing', message: edited.message };
    if (edited?.state) next = edited.state;
    // Repeat Slides goes round only while its slides are up: anything else going up, Clear all or the
    // slide cleared ends it (Stop and Esc leave its slide up).
    if (next.repeat && next.layers.slide?.presentationId !== repeatPresentationId(next.repeat.playlistId))
      next = reduce(next, { type: 'repeat/set', repeat: null });
    // A sound playing across slides (Session 54, across-slides.ts) stops once a slide past its last goes up, or
    // anything else goes live (or a restart put it back with its deck not live).
    const across = next.layers.audio?.across;
    if (
      across &&
      (next.live !== prev.live || next.layers.audio !== prev.layers.audio) &&
      !playsOn(across, next.live)
    )
      next = reduce(next, { type: 'layer/clear', layer: 'audio' });
    // The same for a deck's own soundtrack over the music (Session 55, Part 7): it stops, the music playing on.
    const under = next.layers.audio;
    const overAcross = under?.over?.across;
    if (
      under &&
      overAcross &&
      (next.live !== prev.live || under !== prev.layers.audio) &&
      !playsOn(overAcross, next.live)
    ) {
      const { over: _ended, ...alone } = under;
      next = reduce(next, { type: 'audio/set', audio: alone });
    }
    // A live zoom lasts for that showing only (Session 26e): another slide or background ends it.
    const zoomed = next.liveZoom;
    if (zoomed) {
      const target = this.zoomTarget(next);
      if (target?.mediaId !== zoomed.mediaId || target.showing !== zoomed.showing)
        next = reduce(next, { type: 'zoom/set', liveZoom: null });
    }
    // A cover put back by Oops or Put it back is no cover going on: what was cued under it stays held for Go
    // (QA24-OOPS-COVERS, the oopsfix review's SHOULD-1). A video starting or crossfading goes by the checks below.
    const coverWentOn =
      ((next.blackout && !prev.blackout) || (next.wallpaper && !prev.wallpaper)) && !restores;
    // Clear messages, the sound or the slide takes nothing from a video starting, crossfading or cued (alpha.31).
    const cleared =
      cause === 'clearAll' ||
      (cause === 'clearLayer' && actions.some((a) => a.type === 'layer/clear' && a.layer === 'background'));
    if (cleared || coverWentOn || next.stopped) {
      if (next.videoCue) next = reduce(next, { type: 'videoCue/set', cue: null });
      if (next.videoCrossfade) next = reduce(next, { type: 'videoCrossfade/set', fade: null });
      if (next.videoStart) next = reduce(next, { type: 'videoStart/set', start: null });
    }
    if (
      next.videoStart &&
      (next.layers.background?.kind !== 'media' || next.layers.background.cueId !== next.videoStart.id)
    )
      next = reduce(next, { type: 'videoStart/set', start: null });
    if (
      next.videoCrossfade &&
      (next.layers.background?.kind !== 'media' || next.layers.background.cueId !== next.videoCrossfade.id)
    )
      next = reduce(next, { type: 'videoCrossfade/set', fade: null });
    if (
      next.videoCue?.automatic &&
      next.layers.background?.kind === 'media' &&
      `${next.layers.background.mediaId}@${next.layers.background.startedAt}` !== next.videoCue.automatic.from
    )
      next = reduce(next, { type: 'videoCue/set', cue: null });
    // What was cued goes once it is live (however it got there).
    if (next.live !== prev.live && next.live.presentationId === next.cue?.presentationId)
      next = reduce(next, { type: 'cue/set', cue: null });
    if (!this.seen.has(next.live)) {
      const slides = this.orderOf(next.live)?.slides ?? null;
      this.seen.set(next.live, this.seeing(next.live, this.seen.get(prev.live), slides));
    }
    // A new position (or a cue) has a new slide after it, and other items coming up. What Next says of a file missing
    // follows the background and the sound up too (Session 54 review): one carrying a deleted file on goes (cleared,
    // or music in the sound's place), and the next slide's missing file is said; and a deck's slide at another step
    // (Session 54, C2) has its next step, or another version of it, imported again, its own clicks (alpha.31).
    const moved = next.live !== prev.live || next.cue !== prev.cue;
    if (
      moved ||
      next.layers.background !== prev.layers.background ||
      next.layers.audio !== prev.layers.audio ||
      next.layers.slide?.step !== prev.layers.slide?.step ||
      next.layers.slide?.slide !== prev.layers.slide?.slide
    ) {
      const upNext = this.upNext(
        next.live,
        next.cue,
        next.layers.background,
        next.layers.audio,
        next.layers.slide,
      );
      if (!sameData(next.next, upNext)) next = reduce(next, { type: 'next/set', next: upNext });
    }
    if (moved) next = reduce(next, { type: 'upcoming/set', upcoming: this.upcoming(next.live) });
    // A playlist item going up runs its timer cues, in the same change (not when Back, Previous or
    // recovery come back to it).
    const item = next.live.playlist;
    if (item && item.itemId !== prev.live.playlist?.itemId && cause !== null && !BACKWARDS.has(cause))
      next = this.timerCueActions(item, next).reduce(reduce, next);
    // An audio playlist's track that has ended by now (put back, recovered, or just ended) moves on.
    const audio = this.caughtUp(next.layers.audio);
    if (audio !== next.layers.audio)
      next = reduce(next, audio ? { type: 'audio/set', audio } : { type: 'layer/clear', layer: 'audio' });
    // What the time bar shows of the slide's and the box's videos (Session 54).
    const files = videoFilesFor(next, {
      lengthOf: (id) => this.options.mediaLength?.(id) ?? null,
      marksOf: (id, layer) => {
        const held = this.heldFor(id, layer, next.layers[layer]?.shownAt);
        return held ? held.marks : this.options.mediaMarkers?.(id)?.markers;
      },
    });
    if (!sameData(next.videoFiles ?? null, files)) next = reduce(next, { type: 'videoFiles/set', files });
    // How the files sounding now play (Session 55, Part 7): each one's even gain, and the music stepping aside.
    const videoCaptions = this.videoCaptionsFor(next);
    if (videoCaptions !== undefined && videoCaptions !== next.videoCaptions)
      next = { ...next, videoCaptions };
    const sound = this.soundFor(next);
    if (sound) next = reduce(next, { type: 'sound/set', sound });
    // A lower third that hides itself (Session 55, Part 16, R) and is past its time by now (Put it back, a restart, the
    // wait for it come due): it goes, its out from the moment it was due, the same on every screen.
    const goes = lowerThirdGoesAt(next.layers.lowerThird);
    if (goes !== null && goes <= this.now()) next = reduce(next, { type: 'lowerThird/hide', at: goes });
    // The pictures on the screens and coming next carry their looks (Session 26e).
    if (
      next.layers !== prev.layers ||
      next.next !== prev.next ||
      next.pipOff !== prev.pipOff ||
      // The chosen wallpaper's pictures (Session 55, Part 6).
      next.chosenWallpaper !== prev.chosenWallpaper
    )
      next = reduce(next, this.picturesSet(next));
    // Sound and picture…'s Shape (alpha.20, x55): the videos up and coming next carry their shapes too.
    if (next.layers !== prev.layers || next.next !== prev.next || next.pipOff !== prev.pipOff)
      next = this.videoShapesSet(next).reduce(reduce, next);
    next = this.keepUndo(prev, next, cause, putUp);
    next = this.withAutoAdvance(prev, next);
    if (next === prev) return this.unchanged();
    const ops = diffState(prev, next);
    this.state = next;
    // Live captions, or the operator's levels and mutes (X33), alone: never a change to the show.
    const captionsOnly = ops.every(
      (op) => op.path[0] === 'captions' || (op.path[0] === 'sound' && levelsAlone(prev.sound, next.sound)),
    );
    // Bookkeeping also preserves undo history for real changes (a failed video removed, the next music track).
    // Exempt only metadata; any real change produced during this same apply still invalidates an older press.
    const metadataOnly = this.bookkeeping && cause === null && pressMetadataOnly(prev, next);
    if (!captionsOnly && !metadataOnly) {
      this.showRevision = this.revision + 1;
      // With bookkeeping's own change in the same moment, the strict rule holds for these too.
      if (cause !== null || this.bookkeeping || !ops.every(({ path }) => goesByItself(path)))
        this.slideRevision = this.showRevision;
      for (const { path } of ops) this.changedAt.set(path.at(-1) ?? '', this.showRevision);
    }
    this.send(ops);
    // Live captions alone (Session 55, Part 10): the screens have them (the patch); nothing in the main process reads
    // them, so its listeners (the recovery file, the menus, the phones' counts…) and timers are spared the work, every
    // second or so while someone speaks: the show comes first. The same for the operator's levels and mutes alone
    // (X33): only the pages that play sound read them, several times a second while a level is dragged.
    if (captionsOnly) return { ok: true, changed: true, rev: this.revision };
    this.settled(next);
    return { ok: true, changed: true, rev: this.revision };
  }

  /** Every page's copy follows the state, at its next revision. */
  private send(ops: ReturnType<typeof diffState>, revisions = 1): void {
    const baseRev = this.revision;
    this.revision += revisions;
    this.transport.broadcast({
      kind: 'patch',
      version: ENGINE_STATE_VERSION,
      baseRev,
      rev: this.revision,
      ops,
      sentAt: this.now(),
      ...(this.clockSet === 0 ? {} : { clockSet: this.clockSet }),
    });
  }

  /** What follows a change of the show: the main process hears of it, and what goes by itself is waited for again. */
  private settled(next: EngineState): void {
    for (const listener of this.listeners)
      this.meanwhile(
        'what follows a change of the show',
        () => {
          listener(next);
        },
        undefined,
      );
    this.scheduleAdvance();
    this.scheduleMusic();
    this.scheduleZero();
    this.scheduleVideoEnd();
    this.scheduleVideoCue();
    this.scheduleTimed();
    this.scheduleLowerThird();
  }

  /**
   * The time bar's ⋯ (alpha.20): A-B repeat, its Stop and a frame step, resolved as the bar's own moves are
   * (playing.ts). None is a change Back or Put it back undo.
   */
  private timeBarMore(command: Extract<EngineCommand, { type: 'repeatAb' | 'stopAb' | 'stepFrame' }>) {
    const track = this.musicNow();
    const resolved = resolvePlaying(this.state, command, this.now(), {
      nextTrack: (at) => (track ? this.musicStep(track, 1, at) : { type: 'layer/clear', layer: 'audio' }),
      refreshRestart: (playing) => this.refreshRestart(playing),
    });
    // A-B repeat puts the background at A at once: a jump the operator asks for, so it ends a crossfade as Back or
    // Forward 15 s, a marker and Move do (ui3-help-rail's A/V review, S1). Its Stop plays on from where it is, and a
    // frame step moves only a paused picture.
    if (
      resolved.ok &&
      resolved.actions.length > 0 &&
      command.type === 'repeatAb' &&
      command.playing.layer === 'background'
    )
      return { ok: true as const, actions: [...resolved.actions, ...this.endFadeForJump()] };
    return resolved;
  }

  /** What identifies an audio playlist's track as it plays: a new key, a new wait. */
  private musicKey(a: MusicLayer | null): string | null {
    // Paused, or going round from A to B (alpha.20): it never ends by itself, so nothing waits for its end.
    if (!a || a.pausedAtMs !== undefined || a.loop) return null;
    return `${a.music.playlistId}/${String(a.music.index)}@${String(a.startedAt)}/${String(this.endsAt(a) ?? '?')}`;
  }

  /** Wait for the track playing to end (its start and length; a file that never says how long is passed). */
  private scheduleMusic(): void {
    const a = this.musicNow();
    const key = this.musicKey(a);
    if (key === (this.musicWait?.key ?? null)) return;
    this.musicWait?.cancel();
    this.musicWait = null;
    if (!a || key === null) return;
    const ends = this.endsAt(a) ?? a.startedAt + MUSIC_UNKNOWN_LENGTH_MS;
    const schedule =
      this.options.schedule ??
      ((ms: number, run: () => void) => {
        const t = setTimeout(run, ms);
        return () => {
          clearTimeout(t);
        };
      });
    const cancel = schedule(Math.max(0, ends - this.now()), () => {
      if (this.musicWait?.key === key) this.musicWait = null;
      this.musicEnded(key);
      // A timer can come a moment early (its clock and this one differ by a millisecond or so): then
      // nothing has ended yet and nothing changed, so wait again for what is left.
      if (this.now() < ends) this.scheduleMusic();
    });
    this.musicWait = { key, cancel };
  }

  /**
   * What goes on beside a press (alpha.31): what time has done by itself since the last change, how long the slide stays,
   * and what hears of the change. A fault in it never takes the press away, nor keeps the rest from its work: Main says
   * it, once for each place it comes from, and the show goes on `asItStands`. With nobody to tell (the tests) it is
   * thrown, as any fault is.
   */
  private meanwhile<T>(step: string, work: () => T, asItStands: T): T {
    try {
      return work();
    } catch (error) {
      if (!this.options.onFault) throw error;
      const place = placeOf(error);
      if (!this.faults.has(place)) {
        this.faults.add(place);
        this.options.onFault(step, error);
      }
      return asItStands;
    }
  }

  /**
   * The audio playlist's track where it would be by now: every track that
   * would have ended since is passed, each next one starting where the last
   * ended (after Put it back, Back or recovery, and as a track ends). Null
   * when the playlist ended meanwhile.
   */
  private caughtUp(audio: AudioLayer | null): AudioLayer | null {
    if (!audio?.music || audio.pausedAtMs !== undefined) return audio;
    return this.meanwhile(
      'the music’s next track',
      () => {
        const now = this.now();
        let a = audio as MusicLayer;
        for (let i = 0; i < 1000; i++) {
          const ends = this.endsAt(a);
          if (ends === null || ends > now) break;
          const step = this.musicStep(a, 1, ends);
          if (step.type !== 'audio/set') return null;
          // The playlist's end under a slide's or a deck's own sound: that is up alone now, and has no next track.
          if (!step.audio.music) return step.audio;
          a = step.audio as MusicLayer;
        }
        return a;
      },
      audio,
    );
  }

  /**
   * A track ended (or, with no length known, will not play): on to the next.
   * Not a change to the show: Back and Put it back keep what they undo.
   */
  private musicEnded(key: string): void {
    this.atOnce(() => {
      const a = this.musicNow();
      if (!a || this.musicKey(a) !== key) return;
      this.bookkeeping = true;
      try {
        // A known length: catching up (in applyAt) moves on; a file that never said: passed now.
        this.apply(a.durationMs === undefined ? [this.musicStep(a, 1, this.now())] : []);
      } finally {
        this.bookkeeping = false;
      }
    });
  }

  /** A track over by now ends first, by itself: it is no part of the change that comes in the same moment (alpha.31). */
  private trackOver(): void {
    if (this.bookkeeping) return;
    this.meanwhile(
      'the music’s next track',
      () => {
        const a = this.musicNow();
        const key = this.musicKey(a);
        if (a && key !== null && (this.endsAt(a) ?? Infinity) <= this.now()) this.musicEnded(key);
      },
      undefined,
    );
  }

  /**
   * Auto-advance (PLAN.md 5.2, Session 7): the slide on the screens counts
   * down when it says so and there is somewhere to go (a slide after it,
   * or the first again when the presentation loops). A different slide
   * coming on (whatever the operator did) starts its own count; the slide
   * going off stops it; the same slide with new content (an edit) keeps
   * its start. Black-out and the Wallpaper change no slide, so they leave it.
   */
  private withAutoAdvance(prev: EngineState, next: EngineState): EngineState {
    const want = this.meanwhile(
      'how long the slide stays',
      () => this.countFor(prev, next),
      next.autoAdvance,
    );
    return sameData(next.autoAdvance, want) ? next : { ...next, autoAdvance: want };
  }

  private countFor(prev: EngineState, next: EngineState): EngineState['autoAdvance'] {
    const slide = next.layers.slide;
    if (!slide) return null;
    // A slide on the screens from a presentation that is not the one playing (it cannot move on).
    if (next.live.presentationId !== slide.presentationId) return null;
    // Repeat Slides moves on only while it is going round: stopped, its slide stays up as it is.
    const repeating = repeatPlaylistOf(slide.presentationId);
    if (repeating !== null && next.repeat?.playlistId !== repeating) return null;
    const order = this.source.order(slide.presentationId, next.live.arrangementId);
    const { goneAt } = next.live;
    const was = this.seen.get(next.live)?.slide;
    const played = goneAt === undefined ? order?.slides[slide.slideIndex] : was?.in[was.at];
    const before = prev.layers.slide;
    const same =
      before?.presentationId === slide.presentationId &&
      before.slide.id === slide.slide.id &&
      before.shownAt === slide.shownAt &&
      // Each of a deck's steps counts from when it was shown (Session 54, C2).
      before.stepAt === slide.stepAt &&
      before.step === slide.step;
    // Come back to by a press: it counts as any slide does, no more as an import left it.
    if (!same || prev.live.presentationId !== slide.presentationId) this.staysFor.delete(slide.slide);
    const stays = this.staysFor.get(slide.slide);
    const ms = stays === undefined ? (played?.autoAdvanceMs ?? null) : stays;
    if (!order || !played || ms === null || ms <= 0) return null;
    // A deck's slide with clicks to come goes through them first (Session 54, C2).
    const goesOn =
      stepsLeft(slide) ||
      placeBeside(slide.slideIndex, goneAt, 1) < order.slides.length ||
      comesRound(order, goneAt);
    if (!goesOn) return null;
    const running = next.autoAdvance;
    // An import starts no count for the slide up: it stood still, and stands still.
    if (same && !running && stays !== undefined) return null;
    // Repeat Slides' settings changed take effect from the next slide: this one keeps its count.
    if (same && running && repeating !== null) return running;
    const startedAt = same && running ? running.startedAt : this.now();
    // A deck's step stays up until its clip is over at least (Session 54, C2), so its motion is never cut short.
    return { startedAt, durationMs: Math.max(ms, clipLeftMs(slide, startedAt)) };
  }

  /** Wait for the count to run out (again when it changed). */
  private scheduleAdvance(): void {
    const count = this.state.autoAdvance;
    if (sameData(count, this.scheduled)) return;
    this.cancelScheduled?.();
    this.cancelScheduled = null;
    this.scheduled = count;
    if (!count) return;
    const delay = Math.max(0, count.startedAt + count.durationMs - this.now());
    const schedule =
      this.options.schedule ??
      ((ms: number, run: () => void) => {
        const t = setTimeout(run, ms);
        return () => {
          clearTimeout(t);
        };
      });
    this.cancelScheduled = schedule(delay, () => {
      this.cancelScheduled = null;
      this.scheduled = null;
      this.advance(count);
    });
  }

  /** The count ran out: on to the next slide in play order, or the first when looping. */
  private advance(count: { startedAt: number; durationMs: number }): void {
    this.atOnce(() => {
      if (!sameData(this.state.autoAdvance, count)) return;
      // A deck's slide goes through its clicks first (Session 54, C2).
      const clicked = this.deckStep(1);
      if (clicked?.ok) {
        this.apply(clicked.actions);
        return;
      }
      const { presentationId, slideIndex, goneAt, arrangementId, playlist } = this.state.live;
      if (presentationId === null || slideIndex === null) return;
      const order = this.source.order(presentationId, arrangementId);
      const beside = placeBeside(slideIndex, goneAt, 1);
      const target = order && beside < order.slides.length ? beside : order?.loop ? 0 : null;
      if (!order || target === null) {
        this.apply([{ type: 'advance/set', autoAdvance: null }]);
        return;
      }
      const shown = this.showSlide(
        presentationId,
        target,
        order.arrangementId,
        playlist,
        target === beside ? 'order' : 'jump',
      );
      if (shown.ok) this.apply(shown.actions);
    });
  }

  /** Run `run` after `ms` (the schedule option's way when given); returns how to cancel it. */
  private wait(ms: number, run: () => void): () => void {
    if (this.options.schedule) return this.options.schedule(ms, run);
    const t = setTimeout(run, ms);
    return () => {
      clearTimeout(t);
    };
  }

  /** The zeros, by the clock at `now`, of the slide up's countdowns that bring the next one on (Session 50). */
  private zerosAt(now: number): { at: number; timer: TimerState }[] {
    const { live, timers, layers } = this.state;
    const { slide } = layers;
    if (!slide || slide.timer || live.presentationId !== slide.presentationId) return [];
    return slide.slide.elements.flatMap((el) => {
      const timer =
        el.kind === 'timer' && el.atZero === 'next' ? timers.find((x) => x.id === el.timerId) : undefined;
      const at = timer ? zeroAt(timer, now) : null;
      return timer && at !== null ? [{ at, timer }] : [];
    });
  }

  /**
   * When the slide up goes on at zero (Session 50): the soonest after `after` of its countdowns that say so and are
   * running, that had not reached zero when it went up, while it is the live presentation's slide. Null when none.
   */
  private zeroFor(after: number): SlideZero | null {
    const { slide } = this.state.layers;
    if (!slide) return null;
    const { shownAt } = slide;
    const first = this.zerosAt(this.now())
      .filter((z) => z.at > Math.max(shownAt, after))
      .sort((a, b) => a.at - b.at)[0];
    if (!first) return null;
    return {
      slideId: slide.slide.id,
      shownAt,
      at: first.at,
      ofDay: first.timer.kind === 'countdown_to_time',
    };
  }

  /** Wait for the slide up to reach zero (again when that changed), when it goes on then. */
  private scheduleZero(): void {
    // A zero already gone by unwaited for (the slide edited to go on at zero after it came) holds, and is never in the
    // way of the slide's other countdown (alpha.31); the one waited for may be a moment late.
    const was = this.zeroWait;
    const want = this.zeroFor(Math.min(this.now(), (was?.at ?? Infinity) - 1));
    if (want?.at === was?.at && want?.shownAt === was?.shownAt && want?.slideId === was?.slideId) return;
    was?.cancel();
    this.zeroWait = null;
    if (!want) return;
    const wait: SlideZero & { cancel: () => void } = { ...want, cancel: () => undefined };
    this.zeroWait = wait;
    wait.cancel = this.wait(Math.max(0, want.at - this.now()), () => {
      this.atZero(wait);
    });
  }

  /** The zero waited for has come (the clock looked at first: set meanwhile, it moved that zero, or took it away). */
  private atZero(wait: SlideZero): void {
    this.atOnce(() => {
      if (this.zeroWait !== wait) return;
      this.zeroWait = null;
      // A timer can come a moment early (its clock and this one differ by a millisecond or so): wait again.
      if (this.now() < wait.at) this.scheduleZero();
      else this.onAtZero();
    });
  }

  /**
   * A countdown on the slide up reached zero: the next slide comes on with its transition, as Next would bring
   * it (on into the next playlist item at the end of a presentation). Nowhere to go: it holds at 0:00.
   */
  private onAtZero(): void {
    const moved = this.step(1);
    if (moved.ok) this.apply(moved.actions);
  }

  /**
   * The clock was set on from `was` to `now`, past a time of day the slide up was still to go on at (alpha.31, the
   * lead's decision): that time is reached, its countdown stands at 0:00, and the slide goes on at once, and once. A
   * slide that came up only after that time holds, as it does anyway.
   */
  private timeOfDayPassed(was: number, now: number): boolean {
    const after = Math.max(
      this.state.layers.slide?.shownAt ?? 0,
      Math.min(was, (this.zeroWait?.at ?? Infinity) - 1),
    );
    return this.zerosAt(was).some(
      ({ at, timer }) =>
        timer.kind === 'countdown_to_time' && at > after && (zeroAt(timer, now) ?? Infinity) <= now,
    );
  }

  /**
   * A playlist changed (Session 55, Part 6): the live row's When it ends is read again. A video up goes round, or
   * stops going round, as its row now says, carrying on from where it is (paused, it stays paused there); and what
   * happens at its end follows.
   */
  refreshEnds(): CommandResult {
    return this.atOnce(() => {
      const bg = this.state.layers.background;
      const cursor = this.state.live.playlist;
      if (bg?.kind === 'media' && bg.media === 'video' && cursor && this.state.live.presentationId === null) {
        const item = this.playlists.items(cursor.playlistId)?.find((i) => i.id === cursor.itemId);
        const loop = item?.kind === 'media' && item.whenEnds === 'loop';
        if (item?.kind === 'media' && this.sameVideoMedia(item.mediaId, bg.mediaId) && loop !== bg.loop) {
          const now = this.now();
          const seek =
            bg.durationMs !== undefined && bg.durationMs > 0
              ? {
                  seek: {
                    at: now,
                    toMs: playbackAtMs(bg, bg.durationMs, now),
                    ...(bg.seek?.paused === true ? { paused: true } : {}),
                  },
                }
              : {};
          this.bookkeeping = true;
          try {
            return this.apply([{ type: 'background/set', background: { ...bg, loop, ...seek } }]);
          } finally {
            this.bookkeeping = false;
          }
        }
      }
      this.scheduleVideoEnd();
      this.scheduleVideoCue();
      return this.unchanged();
    });
  }

  /**
   * What a playlist row says the video up does when it ends (Session 55, Part 6): the live row's, when it is this
   * video's; any other video (from Media, say) does the default.
   */
  private whenEndsOf(state: EngineState, mediaId: string): WhenEnds {
    const cursor = state.live.playlist;
    if (!cursor || state.live.presentationId !== null) return DEFAULT_WHEN_ENDS;
    const item = this.playlists.items(cursor.playlistId)?.find((i) => i.id === cursor.itemId);
    return item?.kind === 'media' && this.sameVideoMedia(item.mediaId, mediaId)
      ? (item.whenEnds ?? DEFAULT_WHEN_ENDS)
      : DEFAULT_WHEN_ENDS;
  }

  /**
   * When the background video ends and what then (Session 55, Part 6), while nothing else is up over it (no slide, no
   * box): the chosen wallpaper (the default, when one is chosen) or the next row. Null when nothing is to happen: no
   * video, Loop (it goes round) or Freeze (its last picture stays, as with no wallpaper chosen), paused, or its length
   * not known yet.
   */
  private videoEndFor(state: EngineState): { at: number; key: string; then: 'wallpaper' | 'next' } | null {
    const bg = state.layers.background;
    if (bg?.kind !== 'media' || bg.media !== 'video' || bg.loop || bg.seek?.paused === true) return null;
    if (bg.durationMs === undefined || bg.durationMs <= 0) return null;
    if (state.layers.slide !== null || state.layers.pip !== null || state.stopped) return null;
    if (this.canceledAutoFrom === `${bg.mediaId}@${bg.startedAt}`) return null;
    const then = this.whenEndsOf(state, bg.mediaId);
    if (then === 'loop' || then === 'freeze') return null;
    if (then === 'wallpaper' && !state.chosenWallpaper) return null;
    const key = JSON.stringify([
      bg.mediaId,
      bg.startedAt,
      bg.seek ?? null,
      bg.clip ?? null,
      bg.durationMs,
      then,
      state.chosenWallpaper ? 1 : 0,
      state.live.playlist?.itemId ?? null,
    ]);
    const span = playbackSpanMs(bg.clip, bg.durationMs);
    const from = bg.seek ? Math.min(span.end, Math.max(span.start, bg.seek.toMs)) : span.start;
    return { at: (bg.seek?.at ?? bg.startedAt) + span.end - from, key, then };
  }

  /** Wait for the background video to end (again when that changed), when something is to happen then. */
  private scheduleVideoEnd(): void {
    const found = this.videoEndFor(this.state);
    // A hold for the crossfade (K24c) of a showing no longer waited to end is over: it crossfaded, or something else.
    if (this.crossfadeHold && this.crossfadeHold.key !== found?.key) {
      this.crossfadeHold.cancel();
      this.crossfadeHold = null;
    }
    if ((found?.key ?? null) === (this.endWait?.key ?? null)) return;
    this.endWait?.cancel();
    this.endWait = null;
    if (!found) return;
    const cancel = this.wait(Math.max(0, found.at - this.now()), () => {
      if (this.endWait?.key === found.key) this.endWait = null;
      this.videoEnded(found.key);
    });
    this.endWait = { key: found.key, cancel };
  }

  /**
   * The background video has ended (Session 55, Part 6): the next row goes up, as Next would bring it, when its row
   * says Next item and there is one; else, with a wallpaper chosen, the video goes, so nothing is up and the wallpaper
   * shows (no change of the operator's: Back, Put it back and Oops are as they were). With none chosen it holds.
   *
   * With the playlist's automatic crossfade into the next row still to go, its cue not ready, the hall holds the last
   * frame for it, at most CROSSFADE_HOLD_MS from the end (K24c, alpha.30): a ready said in that time crossfades at once
   * (scheduleVideoCue). Past it, a cue ready on the pages there now still crossfades; else the next row cuts in, as
   * with no crossfade, and the operator is told. Before, a page that never said ready, or whose first frame failed and
   * never came back, held the hall until the operator cancelled the cue and pressed Next.
   */
  private videoEnded(key: string): void {
    this.atOnce(() => {
      const found = this.videoEndFor(this.state);
      if (found?.key !== key) return;
      // A timer can come a moment early (its clock and this one differ by a millisecond or so): wait again.
      if (this.now() < found.at) {
        this.scheduleVideoEnd();
        return;
      }
      const cue = this.state.videoCue;
      let notReady: VideoCue | null = null;
      if (found.then === 'next' && cue?.automatic) {
        if (this.holdForCrossfade(found.key, found.at)) return;
        const shown = this.primingFor(cue).length > 0 ? null : this.goVideoCue(cue.id, true);
        if (shown?.ok) {
          this.apply(shown.actions);
          return;
        }
        notReady = cue;
      }
      if (found.then === 'next') {
        const moved = this.step(1);
        if (moved.ok && moved.actions.length > 0) {
          this.apply(moved.actions);
          if (notReady) this.tellCrossfadeCut(notReady);
          return;
        }
      }
      if (!this.state.chosenWallpaper) return;
      this.bookkeeping = true;
      try {
        this.apply([{ type: 'layer/clear', layer: 'background' }]);
      } finally {
        this.bookkeeping = false;
      }
    });
  }

  /**
   * The hall holds the ended video's last frame for its crossfade (K24c): true while it is held, the wait for the hold's
   * end armed again (a timer a moment early comes back here); false once CROSSFADE_HOLD_MS has passed since the end
   * first found its cue not ready.
   */
  private holdForCrossfade(key: string, endedAt: number): boolean {
    if (this.crossfadeHold?.key !== key) {
      this.crossfadeHold?.cancel();
      this.crossfadeHold = { key, since: endedAt, cancel: () => undefined };
    }
    const hold = this.crossfadeHold;
    hold.cancel();
    const left = hold.since + CROSSFADE_HOLD_MS - this.now();
    if (left <= 0) {
      hold.cancel = () => undefined;
      return false;
    }
    hold.cancel = this.wait(left, () => {
      this.videoEnded(key);
    });
    return true;
  }

  /** The next row cut in, its crossfade's cue not ready in time (K24c): the operator is told, and Main logs it. */
  private tellCrossfadeCut(cue: VideoCue): void {
    const required = [...new Set(this.options.videoCueParticipants?.() ?? cue.required)];
    this.options.crossfadeCut?.({
      text: crossfadeCutNotice(cue.label),
      waiting: required.filter((page) => !cue.ready.includes(page) || this.primingFor(cue).includes(page)),
      error: cue.error ?? null,
    });
  }

  /**
   * Wait for the soonest thing up that goes by itself (Session 55, timed.ts): a message's time up, a timer for the
   * audience at its zero. Waited for again whenever what is up, or when it goes, changes.
   */
  private scheduleTimed(): void {
    const due = nextDue(this.state, this.now());
    if ((due?.key ?? null) === (this.timedWait?.key ?? null)) return;
    this.timedWait?.cancel();
    this.timedWait = null;
    if (!due) return;
    const cancel = this.wait(Math.max(0, due.at - this.now()), () => {
      if (this.timedWait?.key === due.key) this.timedWait = null;
      this.atOnce(() => {
        const actions = dueActions(this.state, this.now());
        // A moment early (another clock's millisecond): wait again.
        if (actions.length === 0) this.scheduleTimed();
        else this.apply(actions);
      });
    });
    this.timedWait = { key: due.key, cancel };
  }

  /**
   * Wait for the lower third up to go by itself (Session 55, Part 16, R): at its seconds from when it went up. Waited
   * for again whenever another goes up or its time changes; none when it is hidden, replaced or cleared first.
   */
  private scheduleLowerThird(): void {
    const up = this.state.layers.lowerThird;
    const goes = lowerThirdGoesAt(up);
    const key = up && goes !== null ? `${up.id}@${String(up.shownAt)}>${String(goes)}` : null;
    if (key === (this.lowerThirdWait?.key ?? null)) return;
    this.lowerThirdWait?.cancel();
    this.lowerThirdWait = null;
    if (key === null || goes === null) return;
    const cancel = this.wait(Math.max(0, goes - this.now()), () => {
      if (this.lowerThirdWait?.key === key) this.lowerThirdWait = null;
      this.atOnce(() => {
        // A moment early (another clock's millisecond): wait again; else it goes (applyAt), from its time.
        if (this.now() < goes) this.scheduleLowerThird();
        else this.apply([]);
      });
    });
    this.lowerThirdWait = { key, cancel };
  }

  /**
   * Access by Gmail (Session 54): Drashti has stopped. Every screen, node, phone and the stream's picture fades to
   * black from now, by the engine's clock, and nothing changes the show after: no command, nothing moving on by
   * itself. For good: only Quit ends it.
   */
  stop(): CommandResult {
    if (this.state.stopped) return this.unchanged();
    const done = this.apply([{ type: 'access/stop', at: this.now() }]);
    this.dispose();
    return done;
  }

  /** Stop waiting (the engine is going away: tests, and quitting). */
  dispose(): void {
    this.disposed = true;
    this.startWait?.cancel();
    this.startWait = null;
    this.cueWait?.cancel();
    this.cueWait = null;
    // A Go held for a page re-priming (alpha.30) never goes once disposed: nothing moves on by itself at quit.
    this.heldGo?.cancel();
    this.heldGo = null;
    this.priming = null;
    this.fadeWait?.cancel();
    this.fadeWait = null;
    this.zeroWait?.cancel();
    this.zeroWait = null;
    this.endWait?.cancel();
    this.endWait = null;
    this.crossfadeHold?.cancel();
    this.crossfadeHold = null;
    this.timedWait?.cancel();
    this.timedWait = null;
    this.cancelScheduled?.();
    this.cancelScheduled = null;
    this.scheduled = null;
    this.musicWait?.cancel();
    this.musicWait = null;
    this.lowerThirdWait?.cancel();
    this.lowerThirdWait = null;
  }
}
