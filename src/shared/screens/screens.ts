import type { ClockStyle } from '../words/format';
import type { Lang } from '../slides/model';
import type { ScreenGeometry } from './screen-geometry';
import type { HallPicture } from '../stage/stage-layouts';
import { MEDIA_ID_PATTERN } from '../video-and-sound/media';

/** How a screen's canvas is scaled into its output window. */
export type ScalingMode = 'fit' | 'fill' | 'stretch';
export const SCALING_MODES = ['fit', 'fill', 'stretch'] as const satisfies readonly ScalingMode[];

export type ScreenRole = 'audience' | 'stage' | 'stream' | 'keyfill' | 'other';
/** The roles a group can be given in Screens (the stream's group is made by the stream). */
export const GROUP_ROLES = ['audience', 'stage', 'keyfill'] as const satisfies readonly ScreenRole[];

/** In a key and fill group, which a screen is: the picture, or its key for a video switcher. */
export type ScreenFeed = 'fill' | 'key';

/**
 * Enough about an OS display to find it again after a restart. Display ids
 * are not guaranteed stable, so matching also uses the label, pixel size
 * and position.
 */
export interface DisplayKey {
  id: number;
  label: string;
  pixelWidth: number;
  pixelHeight: number;
  x: number;
  y: number;
  internal: boolean;
  /**
   * The display's own identity (Session 55, main/outputs/setup/display-ids.ts): its maker, model and serial number as
   * its EDID gives them, the same through unplugging, another port and a restart, and different for two displays
   * of one model. Null when it gives no serial number that tells it apart, or before it has been read; left out
   * in a key saved before Session 55.
   */
  hardwareId?: string | null;
}

/** A display as the OS reports it right now. Drashti never changes display modes. */
export interface DisplayInfo {
  id: number;
  label: string;
  /** Position and size in device-independent pixels (what windows use). */
  bounds: { x: number; y: number; width: number; height: number };
  /** The part not taken by the menu bar, Dock or taskbar. */
  workArea: { x: number; y: number; width: number; height: number };
  scaleFactor: number;
  /** Physical resolution. */
  pixelWidth: number;
  pixelHeight: number;
  refreshHz: number;
  rotation: number;
  internal: boolean;
  primary: boolean;
  key: DisplayKey;
}

export interface ScreenConfig {
  id: string;
  groupId: string;
  name: string;
  displayKey: DisplayKey | null;
  canvasWidth: number;
  canvasHeight: number;
  scaling: ScalingMode;
  enabled: boolean;
  /** In a key and fill group: the fill or the key (null in other groups). */
  feed: ScreenFeed | null;
  /** The node whose display it is on (Session 13), or null for this computer's own displays. */
  nodeId: string | null;
  /**
   * Its picture's geometry (x27, shared/screens/screen-geometry.ts): a zoom and a move, its corners pinned, its part of one wide
   * picture and the ramps over its overlaps. Null or left out: nothing set, drawn as before.
   */
  geometry?: ScreenGeometry | null;
}

/** A screen group. What its screens show (layers, languages, slide style) is set in the Looks (shared/controls/looks.ts). */
export interface ScreenGroupConfig {
  id: string;
  name: string;
  role: ScreenRole;
  screens: ScreenConfig[];
  /**
   * The languages its screens show of a kirtan's slides, in order (null: every language), as Screens sets them
   * (Session 55, Part 12: no longer in Looks). In the screens' snapshot; left out where a group is read alone.
   */
  languages?: Lang[] | null;
}

export type ScreenState =
  /** An output window is open on its display. */
  | 'showing'
  /** Assigned to a display that is not connected; the window opens when it is. */
  | 'missing-display'
  /** No display assigned. */
  | 'unassigned'
  /** Turned off by the operator. */
  | 'disabled'
  /**
   * Its switch, Audience or Stage, is off (Session 50): its window is closed and its display is the computer's
   * until the switch is on again, when it opens there again. On purpose, never a failure; not saved.
   */
  | 'switched-off'
  /** On a node that is not connected now (its screens show the last picture, if it is on). */
  | 'node-offline'
  /**
   * Its window kept crashing and the watchdog gave up on it (Session 23): black, tried again by
   * itself after 2 minutes and then every 10, or at once with Try again in Screens.
   */
  | 'stopped';

export interface ScreenStatus {
  screenId: string;
  state: ScreenState;
  displayId: number | null;
  /**
   * Showing, but its page stopped answering and the heartbeat restarted it this many times in a row, 4 or more
   * (a23-heartbeat): Screens and the status line say so. Left out otherwise.
   */
  restarts?: number;
  /**
   * Held for the owner (QA23-HEARTBEAT-1, A): Stopped because its page stopped answering after 4 restarts or more in a row,
   * and kept as it is (often black: a page that has not drawn since its last restart). Left out otherwise.
   */
  notAnswering?: true;
  /** Showing, with a large background losing frames on its page (s60-video4k3, as checked). Left out otherwise. */
  slowVideo?: SlowVideoReport;
}

/** A node and the displays it last reported, as Screens lists them under it (Session 13). */
export interface NodeDisplays {
  id: string;
  name: string;
  online: boolean;
  displays: DisplayInfo[];
  /** It draws without a graphics chip, as it last said (x27), for Adjust the picture…. */
  noGpu?: true;
}

export interface ScreensSnapshot {
  displays: DisplayInfo[];
  groups: ScreenGroupConfig[];
  status: ScreenStatus[];
  /** Paired nodes, with their displays. */
  nodes: NodeDisplays[];
  /** What each of this computer's connected displays does now (Session 55), in the order of `displays`. */
  uses: DisplayUse[];
}

/**
 * A display's job (Session 55): the audience picture, the stage, or nothing. A display plugged in is given one
 * by itself (main/outputs/setup/auto-screens.ts); Screens and Set Up Screens… change it, one click each.
 */
export type DisplayJob = 'audience' | 'stage' | 'none';
export const DISPLAY_JOBS = ['audience', 'stage', 'none'] as const satisfies readonly DisplayJob[];

/** A display's job, as Screens, Set Up Screens… and a phone offer it. */
export const DISPLAY_JOB_WORDS: Readonly<Record<DisplayJob, string>> = {
  audience: 'Audience',
  stage: 'Stage',
  none: 'Not used',
};

/**
 * What one of this computer's connected displays does (Session 55): the screen given it, on or off, and its
 * group's role; none when no screen has it. A key and fill pair's screen sends the audience picture.
 */
export interface DisplayUse {
  displayId: number;
  screenId: string | null;
  groupId: string | null;
  role: ScreenRole | null;
}

/**
 * What the screens did by themselves (Session 55), said in the operator window in one line: displays plugged in
 * given their jobs (with Change…, which opens Screens at them), or once how to extend when the computer mirrors;
 * and Stage turned on with no screen set to Stage (alpha.22), with Set up Stage screen… (Screens).
 */
export interface ScreensSaid {
  /** A new one each time it says something. */
  id: number;
  kind: 'set' | 'mirroring' | 'no-stage';
  text: string;
  /**
   * The displays it is about, in order (Change… opens Screens at the first); none for mirroring; for no-stage the
   * displays Screens could give the Stage job, the controls' last.
   */
  displayIds: number[];
}

/**
 * The line's words in sight, in the status bar (alpha.24, lead 2's screensaid; the release lead's rules: in the window's
 * flow under the top bar it had moved the whole window down as it came): a few words, whole (never "…"), so that it and
 * the access line ("No access list") both fit at CI's 1024 × 645. The whole line (`text`) is its tooltip and what a
 * screen reader reads.
 */
export function saidShort(said: Pick<ScreensSaid, 'kind' | 'displayIds'>): string {
  if (said.kind === 'no-stage') return 'No Stage screen';
  if (said.kind === 'mirroring') return 'Screen mirrored';
  const given = said.displayIds.length;
  return given > 1 ? `${String(given)} new screens set up` : 'New screen set up';
}

/** The job a display's use stands for: a stage group's is the stage, any other group's the audience picture. */
export function jobOf(use: Pick<DisplayUse, 'role'> | undefined): DisplayJob {
  if (use?.role === undefined || use.role === null) return 'none';
  return use.role === 'stage' ? 'stage' : 'audience';
}

export type ScreensResult =
  | { ok: true; snapshot: ScreensSnapshot }
  /**
   * `confirm` means nothing was changed yet: the operator must agree first,
   * then repeat the request with the matching option (for example coverOperator).
   */
  | { ok: false; message: string; confirm?: 'covers-operator' };

/** Options for requests that can cover the operator window. */
export interface CoverOptions {
  /** The operator agreed that an output may cover the display the controls are on. */
  coverOperator?: boolean;
}

/** Changes the operator can make to a screen. */
export interface ScreenPatch {
  name?: string;
  canvasWidth?: number;
  canvasHeight?: number;
  scaling?: ScalingMode;
  enabled?: boolean;
  /** In a key and fill group: the fill or the key. */
  feed?: ScreenFeed;
  /** Its picture's geometry (x27); null: nothing set. */
  geometry?: ScreenGeometry | null;
}

/** What an output window needs to know about itself. */
export interface OutputContext {
  screenId: string;
  screenName: string;
  /** Its group: what it shows comes from the group's settings in the live Look (engine state). */
  groupId: string;
  groupName: string;
  /** What the screen shows: the audience picture, the performers' stage view, or a key and fill pair's half. */
  role: ScreenRole;
  /** In a key and fill group: the fill or the key; null otherwise. */
  feed: ScreenFeed | null;
  canvasWidth: number;
  canvasHeight: number;
  scaling: ScalingMode;
  display: { pixelWidth: number; pixelHeight: number; refreshHz: number; scaleFactor: number } | null;
  /**
   * What to add to this computer's clock to get the engine's (Session 13):
   * 0 on Main, the measured offset on a node.
   */
  clockOffsetMs?: number;
  /** The node's time as it says so (render/timer/clock.ts, setClockOffset: on Windows its windows' may be another). */
  clockAt?: number;
  /** How Main writes the time (Sessions 31–36, I18N-8): a node in another time zone shows Main's. */
  clockStyle?: ClockStyle;
  /**
   * The hall's picture, for a stage layout's audience picture box (Session 50, shared/stage/stage-layouts.ts): the
   * first audience group, and its screen's canvas (on a node, the node's own first); null with none.
   */
  hall?: HallPicture | null;
  /**
   * Chromium draws this computer's screens without a graphics chip (Session 57, main/outputs/warm-up/warm-up-choice.ts):
   * there is nothing for the GPU's warm-up to warm, so the screen draws the show without one. Absent with a chip,
   * and until Chromium has said how it draws: then it warms up as before.
   */
  noGpu?: true;
  /**
   * A hall screen on this computer has drawn its warm-up whole since the GPU process last started (bh-outputs, the
   * lead's ruling of 16 Dec: X21 extended to the outputs, main/outputs/warm-up/outputs-warm.ts): what the page draws with is
   * made, so it draws the show at once, with no warm-up of its own (a projector turned on again, a screen moved, a Stage
   * screen given the Audience job: 3-7 s of black before). Read as its warm-up would begin: one begun goes on. Left out:
   * it warms up as before.
   */
  warmedHere?: true;
  /** Another page's warm-up here goes first (alpha.33): it draws the show, and begins its own once told without this. */
  warmUpWaits?: true;
  /**
   * Its picture's geometry (x27, shared/screens/screen-geometry.ts), on its whole picture: a key and fill pair's key draws its
   * fill's, so the two stay pixel-aligned. Null or left out: nothing set, drawn exactly as before.
   */
  geometry?: ScreenGeometry | null;
  /** Its picture is being adjusted in Screens (x27): a grid over the show, warped with it. Never kept. */
  grid?: true;
  /**
   * The Stage preview's page (alpha.22), no screen: it draws none of this computer's live pictures (alpha.23, lead 2's
   * QA23-STAGE8-1): it names a video input, as a tablet does, and never says how an input
   * stands.
   */
  preview?: true;
}

/** What an output window says about how it draws (every few seconds). */
export interface OutputReport {
  /** Last live command to painted frame, on the shared engine clock. */
  commandMs?: number;
  /** Its page's first painted frame: its revision, and when (this computer's clock), for the start's phase lines. */
  firstPaint?: { rev: number; wallAt: number } | null;
  /** Frames that came more than one and a half frame times late, in the last minute. */
  droppedFrames: number;
  /** The engine revision it last painted. */
  paintedRev: number;
  /** Still warming up its GPU, unseen (Session 27): running, not yet drawing the show. */
  warming?: boolean;
  /** Fonts the words it draws name that this computer does not have (Sessions 31–36, I18N-1). */
  missingFonts?: string[];
  /** How its warm-up ended and how long it took, once it has (Session 58, WU-2: said once in the log). */
  warmUp?: OutputWarmUpEnd | null;
  /** A large background losing frames on its page (s60-video4k3); null or left out: none (checked: slowVideoIn). */
  slowVideo?: SlowVideoReport | null;
  /**
   * The videos on its page (a-heartlog, measuring only): Main logs them once for a page found behind its show
   * (main/outputs/watch/heartbeat.ts, checked by videosIn). Null or left out: not known.
   */
  videos?: ReportedVideo[] | null;
  /**
   * The deck step clips playing on its page (alpha.28, the owner's "Measure, then show"): LIVE says "Starting on the
   * screen …" while the step's own clip has no first frame (main/outputs/warm-up/deck-clip-starting.ts, checked by deckClipsIn).
   * Null or left out: not known.
   */
  deckClips?: ReportedDeckClip[] | null;
}

/** The most deck clips a report names (alpha.28): the step's, and the slide's going out during a transition. */
export const REPORTED_DECK_CLIPS_MAX = 2;

/** A deck step's clip on an output's page as it reports (alpha.28): its file, and its element's readyState (0 to 4). */
export interface ReportedDeckClip {
  mediaId: string;
  readyState: number;
}

/** The most videos a report names (a-heartlog): a page shows a few at once (a background, a deck's, a slide's, the box). */
export const REPORTED_VIDEOS_MAX = 4;

/** A video on an output's page as it reports (a-heartlog): numbers only, never a path or words. */
export interface ReportedVideo {
  /** Its element's readyState, 0 to 4: 2 or more, its first frame is there. */
  readyState: number;
  paused: boolean;
  /** Where it is, in seconds (to a tenth). */
  at: number;
  /** Frames it has decoded (Chromium's count; 0 where the page cannot tell). */
  decoded: number;
}

/**
 * A background of 3840 × 2160 pixels or more losing frames on a screen's page (s60-video4k3, render/video/slow-video.ts):
 * which file (its media id), its picture's size, its frame rate and the share of its frames shown. Numbers and an id
 * only, never words or a path: the operator window reads the file's kind itself and words its notice
 * (operator/notices/slow-video-notice.ts).
 */
export interface SlowVideoReport {
  mediaId: string;
  width: number;
  height: number;
  fps: number;
  shown: number;
}

const SLOW_VIDEO_KEYS: readonly string[] = ['mediaId', 'width', 'height', 'fps', 'shown'];

/**
 * A page's slow-video report as checked (a page is never trusted): exactly its five keys, a media id of the library's
 * own form, whole picture sizes of 1 to 16384, a frame rate of 1 to 240 and a share of 0 to 1; anything else is none.
 */
export function slowVideoIn(raw: unknown): SlowVideoReport | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const keys = Object.keys(raw);
  if (keys.length !== SLOW_VIDEO_KEYS.length || keys.some((key) => !SLOW_VIDEO_KEYS.includes(key)))
    return null;
  const { mediaId, width, height, fps, shown } = raw as Record<string, unknown>;
  const size = (n: unknown): n is number =>
    typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 16384;
  const within = (n: unknown, least: number, most: number): n is number =>
    typeof n === 'number' && Number.isFinite(n) && n >= least && n <= most;
  if (typeof mediaId !== 'string' || !MEDIA_ID_PATTERN.test(mediaId)) return null;
  if (!size(width) || !size(height) || !within(fps, 1, 240) || !within(shown, 0, 1)) return null;
  return { mediaId, width, height, fps, shown };
}

/**
 * How an output's warm-up ended (render/warm-up/WarmUp.tsx): drew everything, stopped at its longest, its window hidden, a
 * scene that failed as it drew, or cut short (`why`: it was told it draws without a graphics chip, or it became a stage
 * screen); how long it took (ms), and when it ended (the page's clock, ms since the epoch: one page's end, said once).
 * `atOnce`: at its longest with scenes still to draw, it drew the rest at once, then its frames once each (its cap
 * never ends it unpainted: sc-warm); with 'cap' only. `whole`: every pass of it was drawn, on time or not; with 'drawn'
 * and 'cap' only.
 */
export interface OutputWarmUpEnd {
  how: 'drawn' | 'cap' | 'unseen' | 'error' | 'cut';
  ms: number;
  at: number;
  why?: 'no-gpu' | 'stage' | 'other';
  atOnce?: true;
  whole?: true;
}

/** A report's missing fonts as checked: names only, a few, each short (a page is never trusted). */
export function missingFontsIn(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((n): n is string => typeof n === 'string' && n.trim() !== '' && n.length <= 200)
    .slice(0, 20);
}

/** Each screen's state as Screens says it, and a phone setting the screens up (Session 54). */
export const SCREEN_STATE_WORDS: Readonly<Record<ScreenState, string>> = {
  showing: 'Showing',
  'missing-display': 'Display not connected',
  unassigned: 'No display',
  disabled: 'Off',
  // Audience or Stage is off (Session 50): on purpose, never a failure.
  'switched-off': 'Switched off',
  'node-offline': 'Node offline',
  stopped: 'Stopped',
};

/** What a group shows, as Screens' Shows offers it. */
export const GROUP_ROLE_WORDS: Readonly<Record<(typeof GROUP_ROLES)[number], string>> = {
  audience: 'The audience picture',
  stage: 'The stage view (performers)',
  keyfill: 'Key and fill (for a video switcher)',
};

/** How a screen's canvas is scaled into it, as Screens' Scaling offers it. */
export const SCALING_WORDS: Readonly<Record<ScalingMode, string>> = {
  fit: 'Fit (letterbox)',
  fill: 'Fill (crop)',
  stretch: 'Stretch',
};

/** Common canvas sizes offered in the UI; any size is allowed. */
export const CANVAS_PRESETS: readonly { label: string; width: number; height: number }[] = [
  { label: '1920 × 1080 (HD)', width: 1920, height: 1080 },
  { label: '1280 × 720', width: 1280, height: 720 },
  { label: '3840 × 2160 (4K)', width: 3840, height: 2160 },
  { label: '1024 × 768 (4:3)', width: 1024, height: 768 },
];
