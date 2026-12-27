import type { VideoCue, VideoCrossfade, VideoStart } from '../video-and-sound/video-cue';
import type { CalendarDay, CalendarLang } from '../calendar/calendar';
import type { Quote } from '../wallpapers/idle';
import type { LiveLook } from '../controls/looks';
import { NO_LOOK } from '../controls/looks';
import type { RenderSlide, Transition } from '../slides/model';
import type { ChangeAhead } from '../decks/phase2-transition-registry';
import type { TimerState } from '../messages-and-timers/timers';
import type { PlaybackClip, PlaybackSeek } from '../video-and-sound/media';
import type { PlaybackMarker } from '../markers';
import type { LiveZoom, PictureLook } from '../slides/picture-look';
import type { LowerThird } from '../lower-thirds/lower-thirds';
import { NO_STAGE, type StageState } from '../stage/stage-layouts';
import type { SoundState } from '../video-and-sound/sound';
import type { ChosenWallpaper } from '../wallpapers/wallpapers';
import type { MessageLook } from '../messages-and-timers/message-look';
import type { StageCall } from '../stage/stage-message';
import type { CaptionsShown } from '../captions/captions';
import type { VideoCaptionsShown } from '../captions/video-captions';
import type { ShapeOverride } from '../video-and-sound/video-shape';
import type { PipLayout } from '../pip/pip-layouts';

/**
 * Show engine state. The main process owns it; every renderer (and, later,
 * every remote Drashti Node) holds a copy that it keeps in sync from
 * snapshots and patches. It must stay plain, JSON-serializable data.
 *
 * Bump ENGINE_STATE_VERSION whenever the shape changes incompatibly. 9 (Session 27): each Look group's
 * Movement, new transition kinds, a message's shownAt; an older phone, browser page or node says
 * 'incompatible' rather than drawing a kind it does not know. 10 (Sessions 31–36): a slide's darkening
 * behind the words, which an older one would leave out. 11 (Session 44): the lower third's layer. 12
 * (Session 48): another app's window as the background; and, before any release read 12 (Session 50), a video
 * input as the background, a timer shown alone in the slide's place, and the picture-in-picture box; and (Session
 * 51, still before any release read 12) a video input as a playlist item and a slide's background cue: Next's
 * 'input' kind, the next slide's `input`, a slide's `inputMissing` and a coming-up item's 'input' kind. 13
 * (Session 52, after alpha.11 had published 12): a slide's and a prop's videos play between their files' start and
 * end points, which only the engine's state can tell every screen and node (the slide layer's and a prop's
 * `clips`); and a slide's and the next slide's background file that is missing (`fileMissing`); and (Session 53,
 * still before any release read 13) a slide's sound file that is missing (`soundMissing`), and a video from Media in
 * the picture-in-picture box playing between its points too (the box's `clips`). 13 only adds to 12, so a state saved
 * by alpha.11 (its recovery file, a node's last picture) is read as it is: `readsEngineVersion`. 14 (Session 54,
 * after alpha.12 had published 13) only adds to 13, so a state alpha.12 saved is read as it is too. 15 (Session 55,
 * after alpha.13 had published 14): the stage screens' own `stage` (the one layout chosen for every stage screen,
 * Stage off showing the audience picture, the chosen video input), and no stage layout in the live Look's groups any
 * more; an older node or page would draw the Look's layout instead, so it says 'incompatible'. A state alpha.13 saved
 * is read as it is (its `stage` left out: the Standard stage screen until Main says otherwise, Stage on). 16 (Session
 * 55, Part 12): Props, Masks, the Logo and the idle rotation taken out (no `props` or `masks` layer, no `logo`, no
 * `idle`), and the Wallpaper's switch in the Logo's place (`wallpaper`, Part 13); an older node or page would look
 * for what is gone, so it says 'incompatible'. A state 15, 14, 13 or 12 saved is read whole, its props, mask, logo
 * and idle rotation left out (none of them shows after the update) and the wallpaper off. 17 (Session 55, Part 15): a
 * message's own look and its time up (`look`, `until`) and the messages leaving (`messagesOff`), the stage message's
 * size, flash and last few (`stageCall`, `stageRecent`), and a timer for the audience (`layers.timer`, `timerOff`, each
 * timer's `look`). 18 (Session 55, Part 6): the chosen wallpaper (`chosenWallpaper`), which every audience screen, node
 * and phone draws whenever nothing is up and under the Wallpaper. 20 (Session 55, Part 5; the lead's numbers, each
 * Part's own, put together as they merged): a picture's look turns, flips and crops it, and a photo that does not fill
 * its screen has a blurred copy of itself behind it (`pictures`' `turn`, `flipX`, `flipY`, `crop`, `size`, `fill` and
 * `blurred`). An older node or page would draw every message as the band along the bottom, no timer, black for the
 * wallpaper and the picture as it was taken, so it says 'incompatible'. A state 18, 17 or 16 saved is read whole (each
 * only adds to 16). 22 (Session 55, Part 16, the Lower Thirds studio): a lower third's style, second colour and moving
 * background (its look's `style`, `accent`, `motion`), its own out (`outAnimation`), the seconds it stays up
 * (`seconds`, Part 8's R) and the studio's fonts; an older node or page would draw it as a plain box going out the way
 * it came, so it says 'incompatible'. A state 20 saved is read whole (22 only adds to it). 23 (Session 55, Part 17a,
 * the slide editor's Words): a slide's words underlined, struck through and glowing, and lines of a list with their
 * bullets and numbers (a run's `underline`, `strike`, `glow`, `list` and `level`, a box's `glow`); an older node or
 * page would leave them out, so it says 'incompatible'. Part 17a also adds geometric arrows and icons, each element's
 * flips and group identity, and a picture's crop on its slide. The resolved master, gradient or picture backdrop,
 * design size and element motion also travel in each rendered slide; all players use shownAt for the motion.
 * Designed and animated slides keep their full canvas in every layout. A state 22 saved is read whole (23 only adds to it).
 * 26 (Session 55, Part 10, the owner's number; 24 and 25 are other alpha.15 parts', each only adding): live captions
 * (`captions`), the last lines heard from the stream's sound input, which the stream and the stage draw, and the
 * audience screens only if chosen; never sent to a phone or a node (shared/engine/captions-filter.ts), never kept by
 * the recovery file. An older page would leave them out, so it says 'incompatible'. A state 25, 24 or 23 saved is read
 * whole (26 only adds to them).
 */
// 25 (Part 17b): native normalized vector paths travel with slides to every player.
// 26 adds private live captions; 27 reserves the offline helpers’ version. Each additive predecessor reads whole.
// 28 carries PowerPoint's editable click effects and native transitions to every screen.
// 29 carries a video’s stored caption track to screens and nodes; live speech stays private. (An A-B repeat, alpha.20,
// needs no new number: a screen or node plays its `clip` and `loop` as ever; only Main reads the kept `ab`.)
// 30 (alpha.20, x55, slice 6b): a video's own shape on the screens (`videoShapes`); an older page or node would draw it as
// its file says, so it says 'incompatible'. A state 29 saved is read whole (30 only adds to it).
// 31 (alpha.20, the playback set's slice 8): a stream link as the background (`kind: 'link'`), which an older node or
// page does not know, so it says 'incompatible'. A state 30 or 29 saved is read whole (31 only adds to them).
// Show a Stream Link… was removed after alpha.25 (the owner's item 5): no `kind: 'link'` is made any more and the
// number stays, as the shape only narrowed; a saved state that still holds one is read with it left out
// (src/main/recovery/live-state.ts). So was Show a Window… (12, Session 48; the owner's item 4): no `kind: 'window'`
// background or picture-in-picture source is made any more, the number stays, and a saved one is left out the same way.
// The stage message's colours (alpha.22, `boxColor` and `textColor` in `stageCall`) need no new number: they are
// optional fields an older node or page leaves out, so a node on 31 draws its own amber and black, as before.
// 32 adds a private paused video cue and a playlist’s two crossfading showings.
// 33 (alpha.31): a slide may go up with Curved reveal, Whirlwind, Through the universes or one of "Water, glass and
// light", which alpha.30 cannot draw. Its page on a phone or tablet, left open through the update, went blank at the
// first of them; with a new number it loads itself again (web/new-version.ts). A state 32 saved is read whole (33 adds
// only the next slide's `universes` and `chipChanges`).
// 34 (alpha.32): The mandir’s doors, a seventh of "Water, glass and light", for the same reason; a state 33 saved is read
// whole.
export const ENGINE_STATE_VERSION = 34;

/**
 * Whether a state saved by this engine version is read whole (Session 52): this version's own, 22 (Part 16's), 16 (Session 55's
 * Part 12), 15 (the Session 55 builds before Part 12), 14 (alpha.13's), 13 (alpha.12's) and 12 (alpha.11's), as 17,
 * 15, 14 and 13 each only add fields to the one before (15 leaves the live Look's stage layouts out, which nothing reads
 * any more) and 16 only leaves out what went (Session 55, Part 12: a reader leaves an older state's props, mask, logo
 * and idle rotation out). Any other version's layers are left out, as their shapes may differ.
 */
export function readsEngineVersion(version: unknown): boolean {
  return (
    version === ENGINE_STATE_VERSION ||
    version === 33 ||
    version === 32 ||
    version === 31 ||
    version === 30 ||
    version === 29 ||
    version === 28 ||
    version === 27 ||
    version === 26 ||
    version === 25 ||
    version === 24 ||
    version === 23 ||
    // 23 only adds to 22 (Session 55, Part 17a's words); 22 only adds to 20 (Session 55, Part 16's lower thirds); 17,
    // 18 and 20 each only add to 16 (Session 55: Part 15's messages and timers, Part 6's chosen wallpaper, Part 5's
    // picture looks).
    version === 22 ||
    version === 20 ||
    version === 18 ||
    version === 17 ||
    version === 16 ||
    version === 15 ||
    version === 14 ||
    version === 13 ||
    version === 12
  );
}

export type LayerName = 'audio' | 'background' | 'slide' | 'pip' | 'lowerThird' | 'messages';

/** Bottom to top, the order outputs composite visible layers in. Audio has no picture. */
export const LAYER_NAMES = [
  'audio',
  'background',
  'slide',
  'pip',
  'lowerThird',
  'messages',
] as const satisfies readonly LayerName[];

/** A playlist item being played. */
export interface PlaylistCursor {
  playlistId: string;
  itemId: string;
}

/**
 * Where the operator is: the live presentation and slide, even while the
 * slide layer is cleared, and the playlist item it came from. On a media
 * item there is no presentation, only the item.
 */
export interface LiveCursor {
  presentationId: string | null;
  /** Position in the playing order (an arrangement can show a slide more than once). */
  slideIndex: number | null;
  /**
   * The slide that is live has been taken out of the order (deleted, or its row taken out) and is still on the screens:
   * no row is LIVE, Next puts up the slide at this place now, the one that came after it, and Back the one before.
   */
  goneAt?: number;
  slideCount: number;
  /** The arrangement being played, or null for every slide in order. */
  arrangementId: string | null;
  /** The playlist item being played, or null when playing from the library. */
  playlist: PlaylistCursor | null;
}

export interface SlideLayer {
  presentationId: string;
  slideIndex: number;
  slide: RenderSlide;
  /**
   * When this slide went live (ms since the epoch, main-process clock):
   * videos placed on it play from here, in step on every window.
   */
  shownAt: number;
  /** The slide's notes, for the stage screen. */
  notes: string;
  /**
   * How it came on: a fade (a dissolve), a fade through black, a slide in or
   * a slow zoom from the slide before, from shownAt for its duration (outputs
   * that join later show it finished). Left out for a cut.
   */
  transition?: Transition;
  /**
   * A timer shown alone (Session 50: the Timers panel's Show on the screens): the slide is Drashti's Timer only
   * layout, made for that timer, in the slide's place; no presentation in the library holds it (presentationId is
   * `timer:<timerId>`). A phone names it "Timer: <name>".
   */
  timer?: TimerShow;
  /**
   * Its background cue named a video input this computer has none of (Session 51), by that name: the background
   * stayed as it was (never black because of it), and LIVE says so while the slide is up. Left out otherwise.
   */
  inputMissing?: string;
  /**
   * Its background cue's file is missing (Session 52: not found at import, or deleted from the library), by the
   * library's name for it: as for an input, the background stayed as it was (never black because of it), and LIVE
   * says so while the slide is up. Left out otherwise.
   */
  fileMissing?: string;
  /**
   * Its sound cue's file is missing (Session 53: not found at import, or deleted from the library), by the library's
   * name for it: as for its background's, nothing went on the audio layer for it, so what was playing carried on (a
   * sound, an audio playlist's music), and LIVE says so while the slide is up. Left out otherwise.
   */
  soundMissing?: string;
  /** Its videos' start and end points (Session 52): see VideoClips. Left out when none has any. */
  clips?: VideoClips;
  /** Where the time bar moved or paused its videos (Session 54): see VideoSeeks. Left out when it has not. */
  seeks?: VideoSeeks;
  /**
   * A deck's slide shown as it was (Session 54, C2, shared/decks/deck.ts): the step showing, 0 as it comes in, then one per
   * click. Every screen plays that step's clip from `stepAt`, then holds its last frame or loops its hold. Left out
   * for any other slide.
   */
  step?: number;
  /** When the step was shown, by the engine's clock (step 0's is the slide's `shownAt`). */
  stepAt?: number;
  /**
   * How far into its clip the step was shown from (ms): left out, from its start. Step 0 come to by a jump, or under
   * Drashti's own transition instead of the deck's, starts past the deck's own transition (its `transitionMs`); a step
   * come back to (Back, Previous) starts at its clip's end, its last frame shown at once with no motion.
   */
  stepFromMs?: number;
}

/**
 * The start and end points of the files a slide's videos play (Session 52), and a video from Media in the
 * picture-in-picture box (Session 53), by media id, as the library has them: each plays between them, looping round
 * between them, as a background video does (its `clip`), on every screen, node, key and fill and the stream. Only
 * the engine stamps them, as the slide or box goes up and as the library's points change;
 * a page's command never sets them.
 */
export type VideoClips = Record<string, PlaybackClip>;

/** The points a video of this file plays between, from its layer's `clips` (Session 52); undefined: the whole file. */
export function videoClip(clips: VideoClips | undefined, mediaId: string): PlaybackClip | undefined {
  return clips && Object.hasOwn(clips, mediaId) ? clips[mediaId] : undefined;
}

/**
 * Where the time bar (Session 54) moved a slide's or the picture-in-picture box's videos, by media id, playing on
 * from there or paused there: a jump, as a background video's `seek` is, which every screen, node, key and fill, the
 * stream and the audio player play on from (or wait at) alike. Only the engine stamps them, as the time bar's moves,
 * Pause and Play come in; a slide or box going up has none.
 */
export type VideoSeeks = Record<string, PlaybackSeek>;

/** Where the time bar moved the videos of this file (Session 54), from its layer's `seeks`; undefined: it has not. */
export function videoSeek(seeks: VideoSeeks | null | undefined, mediaId: string): PlaybackSeek | undefined {
  return seeks && Object.hasOwn(seeks, mediaId) ? seeks[mediaId] : undefined;
}

/**
 * What the time bar (Session 54) shows of a video on the slide up or in the box, by media id: its
 * file's length once known (learned as a screen plays it) and the markers that playback uses. The background's
 * and the sound's are on their layers (`durationMs`, `marks`).
 */
export interface VideoFile {
  durationMs?: number;
  marks?: PlaybackMarker[];
  /** The box's own markers when the same file is playing on the slide with different markers. */
  boxMarks?: PlaybackMarker[];
}

/** The timer a slide layer shows alone (Session 50). */
export interface TimerShow {
  timerId: string;
  /** The timer's name, for LIVE, a stage screen and a phone. */
  name: string;
}

/**
 * A Repeat Slides playlist going round by itself (Session 26d, shared/playlists/repeat.ts): its slides are those of
 * `repeat:<playlistId>`, each up for its seconds (autoAdvance counts them), the last back to the first.
 * Anything else going up, Clear all, the slide cleared, Stop or Esc ends it, and the slide stays up;
 * black-out and the Wallpaper cover it while it carries on underneath.
 */
export interface RepeatRun {
  playlistId: string;
  /** Its name, for LIVE, a stage screen and a phone ("Repeating · Lobby pictures"). */
  name: string;
}

/** A sound for the audio layer, as a slide's audio cue or the operator asks for it. */
export interface AudioChoice {
  id: string;
  title: string;
  mediaId: string | null;
  /** 0 to 1. */
  volume: number;
  /** Plays again from the start at the end, until cleared; otherwise plays once. */
  loop: boolean;
}

/** A track of an audio playlist (Session 14). */
export interface MusicTrack {
  mediaId: string;
  title: string;
}

/**
 * The audio layer playing an audio playlist (Session 14): its tracks in the
 * order they play (shuffled when it says so, the same on every window and
 * after a restart), and which one this is. The engine moves on to the next
 * track as one ends (from the track's start time and length, so every
 * window and the audio player agree), and at the end goes round again or
 * stops.
 */
export interface MusicRun {
  playlistId: string;
  name: string;
  tracks: MusicTrack[];
  index: number;
  loop: boolean;
  shuffle: boolean;
}

/**
 * What the audio layer plays. It stays on later slides until something
 * replaces or clears it; the same file on a later slide carries on.
 */
export interface AudioLayer extends AudioChoice {
  /** A playlist row that supplied this sound; null is a known direct/cue/music choice, absent is legacy unknown. */
  sourceItemId?: string | null;
  /** When it started (ms since the epoch, main-process clock), so the sound stays where it is. */
  startedAt: number;
  /** How long the file is, once known (learned from playing it): a stage screen shows the time left. */
  durationMs?: number;
  /** An audio playlist's track (Session 14): the playlist, and where in it. */
  music?: MusicRun;
  /** Paused this far into the track (ms played since its start point); left out while it plays. Nothing sounds while paused. */
  pausedAtMs?: number;
  /** The file's start and end points (Session 14), from the media library, when it has them. */
  clip?: PlaybackClip;
  /** Jumped to a marker (Session 14): from then it plays on from there. */
  seek?: PlaybackSeek;
  /** The file's named markers to jump to (Session 14), when it has any. */
  marks?: PlaybackMarker[];
  /** Going round from A to B (alpha.20): its own points and loop, kept aside until Stop. */
  ab?: AbRepeat;
  /**
   * A sound set to play across slides (Session 54, main/engine/videos/across-slides.ts): a deck's (PowerPoint's Play Across
   * Slides or "stop after N slides", Keynote's soundtrack), or a slide's sound cue that came in as one. It plays on as
   * the slides and their clicks change and stops after its last slide, or as anything else goes live. Left out for
   * any other sound.
   */
  across?: AcrossSlides;
  /** A deck's fades in from its start point and out before its end point (ms; Session 54), as its deck says. */
  fades?: { inMs: number; outMs: number };
  /**
   * A slide's own sound cue (Session 55, Part 7): another slide's own sound takes its place, as before. Left out for a
   * sound the operator started (from Media, a playlist's row, Audio) and an audio playlist's track.
   */
  cue?: true;
  /**
   * A slide's own sound, or a deck's own soundtrack, playing over the operator's sound (Session 55, Part 7: the owner's
   * answer of 30 Oct): an audio playlist's track, or a sound the operator started, plays on under it, never stopped for
   * it, stepping aside as it does under a video (shared/video-and-sound/sound.ts) until this one ends. It stays as a slide's sound
   * does, over the operator's sound's next track, Pause and Play, until another slide's own sound takes its place,
   * Clear audio or Clear all, or (a deck's, with its `across`) its deck's end. Left out when there is none.
   */
  over?: AudioLayer;
}

/** Where a sound set to play across slides plays (Session 54): its presentation, up to its last slide. */
export interface AcrossSlides {
  presentationId: string;
  /** Its last slide, by place in the order played: the slide it started on, then as many after as its deck says. */
  lastIndex: number;
}

export type MediaFit = 'fit' | 'fill' | 'stretch';

/** An image or video for the background layer, as a slide cue or the operator asks for it. */
export interface MediaBackground {
  kind: 'media';
  mediaId: string;
  media: 'image' | 'video';
  fit: MediaFit;
  /** A video loops, or plays once and holds its last frame. */
  loop: boolean;
}

/** What a command or cue asks the background layer to show. */
export type BackgroundChoice = { kind: 'color'; color: string } | MediaBackground;

/** How a live picture sits on the screen: inside it with black around (fit), or filling it (fill). */
export type LiveFit = 'fit' | 'fill';

/**
 * A video input, live (Session 50): a camera or capture input on this computer (a capture card, a video mixer's
 * program out through its USB output), named by the operator in Media's Video inputs ("Input 1"). It is a live
 * background: it comes on with the same fade a video does, and the slide stays over it. Each screen on this
 * computer, its LIVE picture and the stream's page open it (video only, never sound); output nodes and phones
 * cannot show it. Restart recovery puts it back when that input is there.
 */
export interface InputBackground {
  kind: 'input';
  /** The video input's id in this computer's list (shared/video-and-sound/video-inputs.ts). */
  inputId: string;
  /** Its name as the operator gave it ("Input 1"), for LIVE, a stage screen, a phone and the notices. */
  name: string;
  /** The device's name as this computer gives it (its label), by which each screen finds it. */
  device: string;
  fit: LiveFit;
  /** When it went up (ms since the epoch, main-process clock). */
  startedAt: number;
  /** It came on dissolving from the background before, with its slide: from `at` for `durationMs`. */
  fade?: { at: number; durationMs: number };
}

/**
 * What the background layer shows: a colour, an image or video from the
 * media library or a video input (Session 50). A slide's
 * background cue sets it (PLAN.md 4.3); it stays up on later slides until something replaces or clears it.
 */
export type BackgroundLayer =
  | { kind: 'color'; color: string }
  | InputBackground
  | (MediaBackground & {
      /**
       * When playback started (ms since the epoch, main-process clock). The
       * same file on a later slide keeps it, so the video carries on instead
       * of restarting; a window that joins late starts from this point.
       */
      startedAt: number;
      /** The playlist video row that supplied it, or null for a direct choice. Older saves omit it. */
      sourceItemId?: string | null;
      /** Stable identity of a showing prepared privately; keeps its decoder through Go. */
      cueId?: string;
      /** It came on dissolving from the background before, with its slide: from `at` for `durationMs`. */
      fade?: { at: number; durationMs: number };
      /** A video's length, once known (learned from playing it): a stage screen shows the time left. */
      durationMs?: number;
      /** The file's start and end points (Session 14): a looping video loops between them. */
      clip?: PlaybackClip;
      /** Jumped to a marker (Session 14): from then it plays on from there. */
      seek?: PlaybackSeek;
      /** The file's named markers to jump to (Session 14), when it has any. */
      marks?: PlaybackMarker[];
      /** Going round from A to B (alpha.20): its own points and loop, kept aside until Stop. */
      ab?: AbRepeat;
    });

/**
 * An A-B repeat (alpha.20, the time bar's ⋯): while it is on, the layer plays between A and B (its `clip`) going round
 * (`loop`), and keeps here what it had before (the library's points, which a change while it repeats lands in, and
 * whether it went round), for Stop to put back.
 */
export interface AbRepeat {
  clip?: PlaybackClip;
  loop: boolean;
}

/** The playback row for this background. A save from before origins were stored uses the old fallback. */
export function backgroundItemId(
  layer: Extract<BackgroundLayer, { kind: 'media' }>,
  fallback?: string,
): string | undefined {
  return layer.sourceItemId === undefined ? fallback : (layer.sourceItemId ?? undefined);
}

/**
 * A playlist row's video is the live background (Session 57, TR-6): that row supplied it, or that row is LIVE and the
 * same video was chosen again straight from Media. Its held cut then waits, and Reset waits.
 */
export function rowVideoLive(
  state: Pick<EngineState, 'live' | 'layers'>,
  itemId: string,
  mediaId: string,
): boolean {
  const bg = state.layers.background;
  if (bg?.kind !== 'media' || bg.media !== 'video' || bg.mediaId !== mediaId) return false;
  const liveRow = state.live.playlist?.itemId;
  return liveRow === itemId || backgroundItemId(bg, liveRow) === itemId;
}

/** Actual audio provenance only: a later slide being LIVE does not change the retained sound's row. */
export function audioItemId(audio: Pick<AudioLayer, 'sourceItemId'>): string | undefined {
  return audio.sourceItemId ?? undefined;
}

/** A known owner holds its row across repoints. Trusted session associations may add legacy unknown holds only. */
export function rowAudioLive(
  state: Pick<EngineState, 'layers'>,
  itemId: string,
  mediaId: string,
  holdsAlias?: (playingMediaId: string, currentMediaId: string) => boolean,
): boolean {
  const audio = state.layers.audio;
  return [audio, audio?.over].some((sound) => {
    if (!sound) return false;
    if (sound.sourceItemId === itemId) return true;
    if (sound.sourceItemId !== undefined || sound.mediaId === null) return false;
    return sound.mediaId === mediaId || holdsAlias?.(sound.mediaId, mediaId) === true;
  });
}

/**
 * Part of a message: words, a timer shown live (each window works out its
 * time), or today's Samvat date and tithi from the loaded calendars (nothing
 * when they do not give today).
 */
export type MessagePart =
  | { kind: 'text'; text: string }
  | { kind: 'timer'; timerId: string }
  | { kind: 'samvat'; lang: CalendarLang };

export interface MessageItem {
  id: string;
  /** The message as plain text (a timer as its name in brackets). */
  text: string;
  /** When given, what is drawn: its words and live timers. */
  parts?: MessagePart[];
  /**
   * When it went up, by the engine's clock (Session 27): the banner's entrance is timed from it, and an
   * update keeps it, so changing the words never plays the entrance again. Left out where nothing came in
   * (a window's request carries none; a restored message comes back still).
   */
  shownAt?: number;
  /**
   * Its own look (Session 55, Part 15, shared/messages-and-timers/message-look.ts): where it sits, how it comes and goes, its font, size,
   * colour, weight and what is behind it. Left out: the band along the bottom every message had before, shared with
   * the others like it.
   */
  look?: MessageLook;
  /** How long it stays up by itself, in seconds, as asked (Session 55); left out, until it is taken off. */
  seconds?: number;
  /** When it goes by itself, by the engine's clock (stamped from `seconds` as it goes up; an update keeps it). */
  until?: number;
}

/**
 * A lower third on the screens (Session 44, shared/lower-thirds/lower-thirds.ts): the library's, as it was when shown, so
 * every screen, node and phone draws it without the library; and when it went up, by the engine's clock, so
 * its in plays from then, the same frame everywhere. One at a time: another shown takes its place.
 */
export interface LowerThirdLayer extends LowerThird {
  shownAt: number;
}

/** Runtime-only predecessor for one seeked replacement. Older snapshots may omit it; saved records are unchanged. */
export interface LowerThirdTakeover {
  from: LowerThirdLayer;
  at: number;
  toId: string;
}

/**
 * Longer than any lower third's handover could run (the longest, an item's own in Bold, is 600 ms; tested): the Takes
 * before the current one are kept only while begun within this (EngineState.lowerThirdTakeovers).
 */
export const LOWER_THIRD_TAKEOVER_CHAIN_MS = 4000;
/** At most this many Takes are kept, the current one with those before it. */
export const LOWER_THIRD_TAKEOVER_CHAIN_MAX = 8;

/**
 * What the picture-in-picture box holds (Session 50): a video input, a video or picture from Media, or the slides
 * (the slide as designed, made small, while the main picture shows the background).
 */
export type PipSource =
  | { kind: 'slides' }
  | { kind: 'media'; mediaId: string; media: 'image' | 'video' }
  | { kind: 'input'; inputId: string; name: string; device: string };

export type PipCorner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';
export const PIP_CORNERS = [
  'top-left',
  'top-right',
  'bottom-left',
  'bottom-right',
] as const satisfies readonly PipCorner[];

/** Small, Medium or Large: a quarter, a third or two fifths of the screen's width, always 16:9. */
export type PipSize = 'small' | 'medium' | 'large';
export const PIP_SIZES = ['small', 'medium', 'large'] as const satisfies readonly PipSize[];

/** How the box comes on and goes off: a fade, a scale, or a slide in from its corner. */
export type PipMotion = 'fade' | 'scale' | 'slide';
export const PIP_MOTIONS = ['fade', 'scale', 'slide'] as const satisfies readonly PipMotion[];

/** Where the box sits and how it looks, as the library remembers it for next time. */
export interface PipPlace {
  /** The corner it sits in, or null once dragged elsewhere (then x and y say where). */
  corner: PipCorner | null;
  /** Its top-left corner, as fractions of the screen's width and height (0 to 1). */
  x: number;
  y: number;
  size: PipSize;
  border: boolean;
  rounded: boolean;
  motion: PipMotion;
}

/**
 * The picture-in-picture box on the audience screens (Session 50). Black-out and the Wallpaper cover it, Clear all
 * takes it off, a Look can leave it out of a group, and a phone names it. No sound comes from it.
 */
export interface PipLayer {
  source: PipSource;
  place: PipPlace;
  /** The box's picture and the main picture changed places (Swap). */
  swapped: boolean;
  /** When it came on, by the engine's clock: its in plays from then, and a video in it plays from then. */
  shownAt: number;
  /**
   * The last Swap or move, by the engine's clock, and how it was before: it animates from there. Its `layout` (alpha.28,
   * P10): the layout it was in, left out for Slides big (none).
   */
  changed?: { at: number; place: PipPlace; swapped: boolean; layout?: PipLayout };
  /**
   * Its layout (alpha.28, P10, shared/pip/pip-layouts.ts): where the slides and the box's own picture sit, whole, so every
   * screen draws it without the library; its id is the engine's layoutId. Left out: Slides big, the box as it always
   * was, at its `place`.
   */
  layout?: PipLayout;
  /**
   * Its video's start and end points (Session 53): a video from Media in it plays between them, going round between
   * them, as a slide's does (see VideoClips). Left out for anything else, and for a file without any.
   */
  clips?: VideoClips;
  /** Where the time bar moved or paused its video (Session 54): see VideoSeeks. Left out when it has not. */
  seeks?: VideoSeeks;
}

/**
 * A timer for the audience up (Session 55, Part 15, shared/messages-and-timers/audience-timer.ts): which of the library's timers, drawn
 * in its look (the state's `timers` carry each one's), and when it went up, by the engine's clock (it fades in from
 * then, the same on every screen). One at a time.
 */
export interface AudienceTimerLayer {
  timerId: string;
  shownAt: number;
}

export interface Layers {
  audio: AudioLayer | null;
  background: BackgroundLayer | null;
  slide: SlideLayer | null;
  /** The picture-in-picture box (Session 50), or null. */
  pip: PipLayer | null;
  lowerThird: LowerThirdLayer | null;
  messages: MessageItem[];
  /**
   * Always null: the announcements ticker was taken out after alpha.25. Kept on the wire so an alpha.25 node or page
   * that reads it finds nothing up there (no state version change); anything in it from an older Main is never drawn.
   */
  ticker: null;
  /**
   * A timer for the audience (Session 55, Part 15): over the layers below the messages, or over the wallpaper. Left
   * out (a state saved before 17) or null: none. Clear all takes it off, Put it back and Oops bring it back.
   */
  timer?: AudienceTimerLayer | null;
}

/**
 * What Next will show: the next slide (in this presentation, or the first of
 * the next playlist item) or the next media item. The operator window shows
 * it beside the live picture, and every output loads its images and videos
 * ahead of time.
 */
export type UpNext =
  | {
      kind: 'slide';
      presentationId: string;
      slideIndex: number;
      slide: RenderSlide;
      /** The background its cue puts up, if it has one that can play. */
      background: MediaBackground | null;
      /**
       * The video input its background cue names (Session 51), by its name: this computer's input of that name
       * goes up behind it (or, with none, the background stays as it was). Left out when it names none.
       */
      input?: string;
      /**
       * The file its background cue names is missing (Session 52), by its name: the background stays as it is when
       * it goes up. Left out otherwise.
       */
      fileMissing?: string;
      /**
       * The file its sound cue names is missing (Session 54), by its name, as for its background's: the sound stays
       * as it is when it goes up. Left out otherwise.
       */
      soundMissing?: string;
      /**
       * A deck's slide (Session 54, C2): the step Next shows, the slide up's next click or a slide's coming in (0).
       * The stage's next and a phone show that step's last frame. Left out for any other slide.
       */
      step?: number;
      /**
       * It comes on with Through the universes itself (alpha.31): the hall's screens make its worlds ready at once, as
       * its pictures (render/transition/big-moments/big-moment-ahead.ts). Left out with any other change.
       */
      universes?: true;
      /**
       * The changes of its presentation that a graphics chip draws (alpha.31), its own first: the hall's screens have
       * those made before they are wanted (render/transition/big-moments/big-moment-ahead.ts). Left out with none.
       */
      chipChanges?: readonly ChangeAhead[];
      /** The playlist item it starts, when it is in the next item. */
      itemId: string | null;
      /** Its notes, for a presenter's remote (Session 18). */
      notes: string;
    }
  | { kind: 'media'; itemId: string; mediaId: string; media: 'image' | 'video' | 'audio'; label: string }
  /** The next playlist item is one of this computer's video inputs (Session 51), named as Media has it now. */
  | { kind: 'input'; itemId: string; inputId: string; name: string; label: string };

/** One of the playlist's next items, for a stage screen ("coming up"); a video input since Session 51. */
export interface UpcomingItem {
  id: string;
  label: string;
  kind: 'presentation' | 'media' | 'header' | 'input';
}

/** How many of the playlist's next items the state carries. */
export const UPCOMING_ITEMS = 8;

/**
 * Something put first in line for Next (Session 12: the arti, at its
 * scheduled time): Next plays it, and the previews show it as what comes
 * next. It goes once played, or when the operator says Not now.
 */
export interface CuedNext {
  presentationId: string;
  /** What it is, for the prompt and the previews ("Evening arti"). */
  label: string;
  /** The live playlist's item with that presentation (the show then goes on through the playlist), or null. */
  playlist: PlaylistCursor | null;
}

export interface EngineState {
  /** Pro Mode may hide checked translations independently of original words. */
  translationHidden?: boolean;
  version: typeof ENGINE_STATE_VERSION;
  live: LiveCursor;
  layers: Layers;
  /**
   * Output-wide black-out. It covers the layers without clearing them, so turning it off brings back the slide and the
   * picture as they were. But LIVE shows one thing at a time (Session 56, main/engine/show/one-at-a-time.ts): no video plays
   * under it. Going on, it takes the background's video or video input off, and a video on the slide or in the
   * picture-in-picture box waits there, paused; a video the operator puts up takes it off.
   */
  blackout: boolean;
  /**
   * The Wallpaper (Session 55, Part 13, in the Logo's place): the chosen wallpaper on the audience screens instead of
   * the picture (render/wallpaper/NothingUp.tsx: `chosenWallpaper`, black with none chosen). Like black-out it covers the layers
   * without clearing them, so taking it off brings back the slide and the picture as they were, and like black-out
   * (Session 56) it stops a video going on and a video put up takes it off; black-out covers it in turn. Stage screens
   * ignore it.
   */
  wallpaper: boolean;
  /** What Clear all took down can be put back: nothing else has gone up since. */
  canPutBack: boolean;
  /**
   * Oops can take a change back (Session 55: the slide, the background, the sound and the rest as they were before
   * each of the operator's last changes, one at a time). Left out (none) by a state saved before it.
   */
  canOops?: boolean;
  /** What Next will show, or null when nothing follows. */
  next: UpNext | null;
  /** Put first in line for Next (the arti at its time), or null. */
  cue: CuedNext | null;
  /** Private video preparation; never a request to play after restart. */
  videoCue?: VideoCue | null;
  /** The outgoing video while the background is the incoming showing. */
  videoCrossfade?: VideoCrossfade | null;
  /** Files that remain in use until a prepared video’s Go moment. */
  videoStart?: VideoStart | null;
  /** Today's entry in the loaded calendars (Samvat date, tithi, festivals), or null when none gives today. */
  calendar: CalendarDay | null;
  /** The quote of the day (one per date, for a stage layout's Quote box), or null when there are no quotes. */
  quote: Quote | null;
  /** The playlist's next items after the one playing (headers too), up to UPCOMING_ITEMS. */
  upcoming: UpcomingItem[];
  /** A message for the performers on stage screens; the audience never sees it. */
  stageMessage: string | null;
  /**
   * How the stage message up was shown (Session 55, Part 15, shared/stage/stage-message.ts): its size, its flash and when.
   * Left out (a state saved before 17) or null: the standard size, no flash.
   */
  stageCall?: StageCall | null;
  /** The last few stage messages shown (Session 55), the newest first, each a tap away; left out: none yet. */
  stageRecent?: string[];
  /**
   * The messages with a look of their own just taken off (Session 55), and when by the engine's clock: each one's out
   * plays from then, the same on every screen. Left out or empty: none leaving. Clear all takes them off at once.
   */
  messagesOff?: { message: MessageItem; at: number }[];
  /**
   * When the standard messages' band last went, by the engine's clock (alpha.27): its last message with the standard
   * look taken off. A lower third on air moves back down from then, the same on every screen. Left out: not since the
   * start (or only by Clear all, which takes everything off at once).
   */
  standardBandOff?: number;
  /** The timer for the audience just hidden (Session 55), and when: it fades out from then. Null once another is up. */
  timerOff?: { layer: AudienceTimerLayer; at: number } | null;
  /** Every timer, with when it was started: windows work out the time themselves. */
  timers: TimerState[];
  /**
   * The slide on the screens moves on by itself: counting from startedAt
   * (main-process clock) for durationMs. Windows show the time left.
   */
  autoAdvance: { startedAt: number; durationMs: number } | null;
  /** A Repeat Slides playlist going round (Session 26d), or null. */
  repeat: RepeatRun | null;
  /**
   * The looks of the pictures on the screens and coming next (Session 26e, shared/slides/picture-look.ts), by media
   * id: every screen, node, phone and the stream draw them alike. A picture without one is left out.
   */
  pictures: Record<string, PictureLook>;
  /**
   * The pictures on the screens and coming next whose files can draw no see-through pixel (X11; main/media/
   * see-through.ts: a JPEG, a still PNG with no transparency), by media id, once read; left out with none. Without a
   * graphics chip a deck's own move backs a moving slide whose own full-slide picture is one of them, so the compositor
   * draws nothing under it (render/slide/slide-backing.ts).
   */
  opaquePictures?: readonly string[];
  /** The picture on the screens zoomed and moved from LIVE, for this showing only (Session 26e), or null. */
  liveZoom: LiveZoom | null;
  /**
   * Each screen group's settings, as its screens draw them (shared/controls/looks.ts): its languages, set in Screens, and the
   * layers and slide style its role gives it (Session 55, Part 12: Looks are gone from the window).
   */
  look: LiveLook;
  /**
   * The slide just taken off the screens on its own (the slide layer cleared, never Clear all), and when by
   * the engine's clock (Session 27): a lower third leaves with a short fade from then, the same on every
   * screen. Null once another slide goes up, after Clear all, and when nothing was taken off.
   */
  slideOff: { layer: SlideLayer; at: number } | null;
  /**
   * The lower third just hidden (Session 44), and when by the engine's clock: its out plays from then, the same on
   * every screen. Null once one is shown again, after Clear all (which takes it off at once) and Put it back.
   */
  lowerThirdOff: { layer: LowerThirdLayer; at: number } | null;
  /** The immediate predecessor of the current Take, bounded to one saved layer rather than a history tree. */
  lowerThirdTakeover?: LowerThirdTakeover | null;
  /**
   * The Takes into the lower third up, or into the one just hidden, most recent first: kept only while one before the
   * current Take could still be handing over (LOWER_THIRD_TAKEOVER_CHAIN_MS, at most LOWER_THIRD_TAKEOVER_CHAIN_MAX);
   * the first is lowerThirdTakeover. Each screen reads them with its own takeover length
   * (render/lower-third/lower-third-takeover-chain.ts): a Take while a handover runs carries that handover on from where its
   * outgoing one is, and a hide while one runs takes both out together. Kept through a hide (lowerThirdTakeover is
   * not), so the leaving pair is known; null or left out otherwise. A page still running older code is sent neither.
   */
  lowerThirdTakeovers?: LowerThirdTakeover[] | null;
  /**
   * The picture-in-picture box just taken off (Session 50), and when by the engine's clock: its out plays from then,
   * the same on every screen. Null once a box is up again, after Clear all (which takes it off at once) and Put it
   * back.
   */
  pipOff: { layer: PipLayer; at: number } | null;
  /**
   * The files of the videos on the slide up and in the picture-in-picture box (Session 54), by
   * media id: what the time bar shows of each (see VideoFile). Left out before any was up, and null once none is.
   */
  videoFiles?: Record<string, VideoFile> | null;
  /**
   * Drashti stopped (access by Gmail, Sessions 54 and 55: revoked, rejected or unknown, its length of access ended, or
   * 15 days with no answer from the list), and when by the engine's clock: every screen, node, phone and the stream's
   * picture fades to black from then and shows nothing after, and the show changes no more. Left out (an older state)
   * or null: not stopped.
   */
  stopped?: { at: number } | null;
  /**
   * The stage screens (Session 55, shared/stage/stage-layouts.ts): the one layout chosen for all of them, Stage off (they
   * then show exactly the audience picture) and the chosen video input. Only the main process sets it; nothing on
   * the audience screens reads it. Left out (a state saved before 15): the Standard stage screen, Stage on.
   */
  stage?: StageState;
  /**
   * How Drashti's own sound plays now (Session 55, Part 7, shared/video-and-sound/sound.ts): whether the music steps aside under a video
   * with sound, the gain each file sounding now plays with (even loudness), and the videos up with no sound of their
   * own. Only the main process sets it, from the library; the audio player and the stream's page play by it. Left out
   * (an older state, or an engine with no library): the music steps aside, and every file plays as it is. An optional
   * field an older page leaves alone, so the state's version stays.
   */
  sound?: SoundState;
  /**
   * The chosen wallpaper (Session 55, Part 6, shared/wallpapers/wallpapers.ts): what every audience screen, node and phone shows
   * whenever nothing is up there, and under the Wallpaper (`wallpaper`); its pictures go round from `since`. Only the
   * main process sets it, from the library. Left out (a state saved before 18) or null: none chosen, black.
   */
  chosenWallpaper?: ChosenWallpaper | null;
  /**
   * Live captions (Session 55, Part 10, shared/captions/captions.ts): the last one or two lines heard from the stream's sound
   * input, which the stream and the stage draw, and the audience screens only when `audience` is set. Only the main
   * process sets it (as bookkeeping: never a change to the show); a phone or a node is never sent it, and the recovery
   * file never keeps it. Left out (a state saved before 26) or null: no captions.
   */
  captions?: CaptionsShown | null;
  /** The chosen library track for the first captioned video up, shared with output nodes. Off under covers. */
  videoCaptions?: Record<string, VideoCaptionsShown>;
  /**
   * Sound and picture…'s Shape (alpha.20, x55; shared/video-and-sound/video-shape.ts): the shapes of the videos on the screens and
   * coming next (and the box's going out) that are not drawn as their files say, by media id, as the pictures carry
   * their looks: every screen, node and the stream draw such a video in a box of that shape. Left out until one has.
   */
  videoShapes?: Record<string, ShapeOverride>;
}

export function emptyLayers(): Layers {
  return {
    audio: null,
    background: null,
    slide: null,
    pip: null,
    lowerThird: null,
    messages: [],
    ticker: null,
  };
}

export function initialEngineState(): EngineState {
  return {
    version: ENGINE_STATE_VERSION,
    live: { presentationId: null, slideIndex: null, slideCount: 0, arrangementId: null, playlist: null },
    layers: emptyLayers(),
    blackout: false,
    wallpaper: false,
    canPutBack: false,
    next: null,
    cue: null,
    calendar: null,
    quote: null,
    upcoming: [],
    stageMessage: null,
    timers: [],
    autoAdvance: null,
    repeat: null,
    pictures: {},
    liveZoom: null,
    look: NO_LOOK,
    slideOff: null,
    lowerThirdOff: null,
    lowerThirdTakeover: null,
    pipOff: null,
    stage: NO_STAGE,
  };
}

/**
 * Nothing up at all (Session 56): every layer empty and no timer for the audience, as after Clear all. Then an import
 * may draw a PDF's pages several at once.
 */
export function nothingUp(layers: Layers): boolean {
  return LAYER_NAMES.every((layer) => isLayerEmpty(layers, layer)) && !layers.timer;
}

/** Nothing up but, at most, an audio playlist's music, with no slide's own sound over it: the hall sees nothing. */
export function nothingUpButMusic(layers: Layers): boolean {
  return nothingUp(layers.audio?.music && !layers.audio.over ? { ...layers, audio: null } : layers);
}

/**
 * Whether what the screens show with nothing up stays behind the picture-in-picture box (QA24-WALLBLACK-2, the owner's
 * A): with no box, or one not swapped; a swapped box's own picture fills the main picture instead. The one rule of the
 * screens (render/Scene.tsx's nothing-up), the PiP preview (operator/pip/pip-preview.ts) and LIVE's line for a missing
 * wallpaper (shared/wallpapers/wallpaper-missing.ts, by nothingUpButTheBox), so they never disagree.
 */
export function nothingUpBehindBox(box: Pick<PipLayer, 'swapped'> | null): boolean {
  return !box?.swapped;
}

/**
 * Nothing up but, at most, a picture-in-picture box that keeps what shows with nothing up behind it
 * (nothingUpBehindBox), or a box of the slides, which draws nothing with no slide up: the screens show what they show
 * with nothing up (nothingUp, the box apart).
 */
export function nothingUpButTheBox(layers: Layers): boolean {
  const box = layers.pip;
  return (
    nothingUp({ ...layers, pip: null }) &&
    (box === null || box.source.kind === 'slides' || nothingUpBehindBox(box))
  );
}

/** True when the layer shows nothing. */
export function isLayerEmpty(layers: Layers, layer: LayerName): boolean {
  const value = layers[layer];
  return Array.isArray(value) ? value.length === 0 : value === null;
}
