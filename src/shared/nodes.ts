import type { ControllerArea, ControllerReply, ControllerRequest } from './controller-actions';
import type { EngineMessage } from './engine/protocol';
import type { PointedClip } from './point-ahead';
import type { UpdateView } from './updates';
import type { DisplayInfo, DisplayKey, ScalingMode, ScreenFeed, ScreenRole } from './screens';
import type { ClockStyle } from './format';
import type { HallPicture } from './stage-layouts';
import type { ScreenGeometry } from './screen-geometry';

/*
 * Output nodes (PLAN.md 4.1, Session 13). The same Drashti app, started as a
 * Node, follows one Main over the local network and drives its own displays:
 * it receives the show (the engine's state feed) and the media, draws with
 * the same output renderer, and reports its health. It never changes the
 * show, the library or the settings, and never makes sound.
 *
 * Main and its nodes talk over TLS on a port of their own (8741), separate
 * from the phones' plain HTTP. Main makes its own certificate once; a node
 * pins it when it pairs and from then on follows only that Main. Pairing is
 * a code Main shows, typed on the node: the code drives a password-
 * authenticated key exchange bound to the certificate's fingerprint
 * (src/main/nodes/pake.ts), so even someone between the two while they pair
 * gets one guess and cannot have their own certificate pinned.
 */

/** What this computer is: the one that runs the show, or a node that follows one. */
export type DrashtiRole = 'main' | 'node';

export const DEFAULT_NODE_PORT = 8741;
/** The node link's own protocol, sent in every hello (Main and a node must run the same Drashti anyway). */
export const NODE_PROTOCOL = 1;
export const NODE_NAME_MAX = 60;
/** A node's pairing code works once, for this long (as a phone's). */
export const NODE_PAIRING_TTL_MS = 2 * 60 * 1000;

/** Paths on the node link. */
export const NODE_PATHS = {
  pairStart: '/node/v1/pair/start',
  pairFinish: '/node/v1/pair/finish',
  feed: '/node/v1/feed',
  /** + a media id: the file, by range. */
  media: '/node/v1/media/',
  /** A node's report (x49, Help › Report a Problem…), handed to Main to send on. */
  report: '/node/v1/report',
} as const;

// ---- what a node shows ---------------------------------------------------------------------

/** A screen on one of a node's displays: Main's settings for it. The node keeps the last it was given. */
export interface NodeScreen {
  screenId: string;
  name: string;
  groupId: string;
  groupName: string;
  role: ScreenRole;
  feed: ScreenFeed | null;
  canvasWidth: number;
  canvasHeight: number;
  scaling: ScalingMode;
  enabled: boolean;
  displayKey: DisplayKey;
  /**
   * A stage screen's: Main's hall picture (Session 51), which a layout's audience picture box draws on a node with
   * no audience screen of its own (shared/stage-layouts.ts, hallPictureOfScreens); null with no audience group.
   * Left out on other screens.
   */
  hall?: HallPicture | null;
  /**
   * Its picture's geometry as it draws it (x27, shared/screen-geometry.ts): a key and fill pair's key its fill's. Left
   * out, or null: nothing set (and in a node's screens saved before x27).
   */
  geometry?: ScreenGeometry | null;
  /** Its picture is being adjusted in Main's Screens (x27): a grid over it. */
  grid?: true;
}

/** A media file a node should have a copy of, in the order to copy them. */
export interface MediaWant {
  id: string;
  sha256: string;
  bytes: number;
  /** The file's extension on Main (lower case, without the dot): the copy keeps it, so it is served as what it is. */
  ext: string;
}

/** A media file's extension as Drashti keeps it (letters and digits, up to 8; '' for none). */
export const MEDIA_EXT_PATTERN = /^[a-z0-9]{0,8}$/u;

// ---- what a node reports -------------------------------------------------------------------

export interface NodeMediaStatus {
  /** Files Main wants it to have, and how many of them it has (each checked by its hash). */
  wanted: number;
  ready: number;
  bytesWanted: number;
  bytesReady: number;
  /** The file being copied now: its id, size and how much has arrived. */
  copying: { id: string; bytes: number; done: number } | null;
  /** Files on the screens or up next that are not here yet (fetched at once). */
  missingNow: number;
  /** Why copying has stopped, in words (no room on the disk...), or null. */
  problem: string | null;
}

export interface NodeOutputStatus {
  screenId: string;
  /** Stopped: the node's watchdog gave up on its window (Sessions 31–36), until it draws again. */
  state: 'showing' | 'stopped' | 'missing-display' | 'disabled';
  displayId: number | null;
  /** Frames that came late (over one and a half frame times) in the last minute. */
  droppedFrames: number;
  /** The engine revision it last painted, and when (engine clock). */
  paintedRev: number;
  /** Fonts its words name that its computer does not have (Sessions 31–36, I18N-1); left out for none. */
  missingFonts?: string[];
  /** Showing, but restarted this many times in a row by the node's heartbeat (a23-heartbeat); left out otherwise. */
  restarts?: number;
  /** Held for the owner (QA23-HEARTBEAT-1, A): stopped, its page kept as it is, not answering; left out otherwise. */
  notAnswering?: true;
}

export interface NodeClock {
  /** What to add to the node's clock to get Main's engine clock (ms). */
  offsetMs: number;
  /** The round trip the estimate came from (ms): the estimate is good to about half of it. */
  rttMs: number;
  /** When it was measured (ms since the epoch, Main's clock). */
  at: number;
}

export interface NodeHealth {
  version: string;
  /** The node's computer name, as its OS gives it. */
  host: string;
  displays: DisplayInfo[];
  outputs: NodeOutputStatus[];
  media: NodeMediaStatus;
  clock: NodeClock | null;
  /** The engine revision it has applied. */
  rev: number;
  /** It draws without a graphics chip (x27: Chromium composites in software there), for Adjust the picture…. */
  noGpu?: true;
}

/**
 * A showing a node's screen could not play (Q60-44, the owner's answer A of 20 Nov 2026): its element failed there, its
 * first frame never came (shared/no-picture.ts FIRST_FRAME_MS), or its picture cannot be drawn there (code NO_PICTURE).
 */
export interface NodeVideoCueReport {
  cueId: string;
  screenId: string;
  /**
   * `withdrawn`: a ready that screen's page said before it drew the cue, taken back (U4): not ready, no failure.
   * `copying`: this computer is still copying the cue's file, so its screen cannot have the first frame until the whole
   * file is here; Main does not wait for it (bh-cuemain N2, Q60-44 A: the video plays on everywhere else). Its `loading`
   * once the file is here has it waited for again.
   */
  state: 'ready' | 'loading' | 'failed' | 'withdrawn' | 'copying';
}

export interface NodeCannotPlayReport {
  screenId: string;
  mediaId: string;
  startedAt: number;
  /** MediaError's 1 to 4, NO_FIRST_FRAME, NO_PICTURE (shared/no-picture.ts), or 0 for none given. */
  code: number;
  /** Chromium's words on it, for the log (up to 1,000 characters), or ''. */
  words: string;
}

// ---- the feed ------------------------------------------------------------------------------

/** What a node sends Main on the feed. The first message must be `hello`, within a few seconds. */
export type FromNode =
  | { type: 'hello'; token: string; version: string; protocol: number; engine: number }
  /** Clock sync: the node's time when it asked. */
  | { type: 'clock'; t0: number }
  /** Its copy fell behind (a revision went missing): the whole state again. */
  | { type: 'resync' }
  | { type: 'health'; health: NodeHealth }
  | { type: 'controller-action'; request: ControllerRequest }
  /** A small picture of what a screen shows (while the dashboard is open): a JPEG, base64. */
  | { type: 'thumb'; screenId: string; jpeg: string }
  /** A showing one of its screens could not play (Q60-44): it keeps what it showed; Main tells the operator. */
  | { type: 'cannot-play'; report: NodeCannotPlayReport }
  | { type: 'video-cue'; report: NodeVideoCueReport };

export type NodeByeReason = 'unauthorized' | 'revoked' | 'version' | 'too-slow' | 'closing' | 'replaced';

/** Main's audience preview for a paired computer explicitly allowed a shared show view. No credentials or settings. */
export interface NodeControllerContext {
  areas?: ControllerArea[];
  groupId: string | null;
  groupName: string;
  canvasWidth: number;
  canvasHeight: number;
  scaling: ScalingMode;
}

/** What Main sends a node on the feed. */
export type ToNode =
  | {
      type: 'welcome';
      /** Main, and how it writes the time (Sessions 31–36, I18N-8: the node's clocks show Main's). */
      main: { id: string; name: string; version: string; addresses: string[]; clock?: ClockStyle };
      node: { id: string; name: string };
      /** This run of Main's engine: a new one after a restart, whatever the revision numbers. */
      session: string;
    }
  | { type: 'engine'; message: EngineMessage }
  /** Main's explicit shared-view permission. Null removes it; no node action is enabled. */
  | { type: 'controller'; context: NodeControllerContext | null }
  | { type: 'controller-answer'; answer: ControllerReply }
  | { type: 'clock'; t0: number; server: number }
  /** The screens the node shows on its displays (all of them, replacing the last). */
  | { type: 'screens'; screens: NodeScreen[] }
  /** The media to have copies of, in order. */
  | { type: 'media'; wanted: MediaWant[] }
  /** Send a small picture of each screen this often (the dashboard is open), or stop (null). */
  | { type: 'thumbs'; everyMs: number | null }
  /** Show a display's number and name on it for a few seconds (null: on every display). */
  | { type: 'identify'; displayId: number | null; label: string }
  /** Reload an output window (its picture comes back from the show at once). */
  | { type: 'reload'; screenId: string }
  /** Try again an output the node's watchdog gave up on (Sessions 31–36): its crash count starts afresh. */
  | { type: 'tryAgain'; screenId: string }
  /**
   * Whether Main is let in (Session 54, access by Gmail): sent as the node connects, at each change and every 15 s. A
   * node shows only while it hears a Main let in: told not, or hearing nothing of it for 2 minutes, its screens go black.
   */
  | { type: 'access'; letIn: boolean }
  /**
   * The deck slide's first clip the operator points at on Main (C3, Session 58: Q57-26), and from where, for the
   * node's outputs to load ahead as Main's do; null: none.
   */
  | { type: 'pointed'; clip: PointedClip | null }
  | { type: 'bye'; reason: NodeByeReason; mainVersion?: string };

/** What each kind of goodbye means, as the node's window says it. */
export const NODE_BYE_TEXT: Record<NodeByeReason, string> = {
  unauthorized: 'Main does not know this node any more. Pair it again.',
  revoked: 'This node was removed on Main. Pair it again to use it.',
  version: 'Main runs another version of Drashti.',
  'too-slow': 'The connection was too slow to keep up. Connecting again…',
  closing: 'Main is closing.',
  replaced: 'This node connected again from elsewhere.',
};

/** Main and a node on different versions refuse each other; this says why, on both sides. */
export function versionMismatch(mainVersion: string, nodeVersion: string): string {
  return `Main runs Drashti ${mainVersion} and this node runs ${nodeVersion}. Install the same version on both.`;
}

// ---- pairing (HTTPS on the node link) -------------------------------------------------------

/** The node's first step: its share of the key exchange, its name and version. */
export interface PairStart {
  /** The node's public value, hexadecimal. */
  x: string;
  name: string;
  version: string;
  protocol: number;
}

export type PairStartAnswer =
  | { ok: true; session: string; y: string; main: { id: string; name: string; version: string } }
  | { ok: false; message: string; mainVersion?: string };

/** The node's proof that it knows the code and saw Main's own certificate. */
export interface PairFinish {
  session: string;
  confirm: string;
}

export type PairFinishAnswer =
  | {
      ok: true;
      /** Main's proof in return; the node checks it before keeping anything. */
      confirm: string;
      token: string;
      node: { id: string; name: string };
    }
  | { ok: false; message: string };

// ---- the node's own window -----------------------------------------------------------------

/** How a node's link to Main stands. */
export type LinkState = 'connecting' | 'online' | 'offline' | 'refused' | 'unpaired';

export interface NodeDisplayView {
  id: number;
  label: string;
  pixelWidth: number;
  pixelHeight: number;
  refreshHz: number;
  /** The screen Main gave this display, and whether its output is showing. */
  screen: { name: string; groupName: string; showing: boolean } | null;
}

/** What a node's window shows. */
export interface NodeView {
  version: string;
  host: string;
  paired: {
    main: { name: string; addresses: string[]; port: number; fingerprint: string };
    node: { name: string };
    pairedAt: string;
  } | null;
  link: { state: LinkState; why: string | null; since: number };
  displays: NodeDisplayView[];
  media: NodeMediaStatus;
  clock: NodeClock | null;
  /** A shared show view, only when explicitly enabled on Main. A drop keeps the view, marked disconnected. */
  controller?: (NodeControllerContext & { connected: boolean; clockOffsetMs: number }) | null;
  /** Showing the last picture kept from before: Main has not been reached since this node started. */
  fromSaved: boolean;
  /**
   * The screens are black (Session 54, access by Gmail): Main said it is not let in, or no Main let in has been heard
   * (since this node started, or for 2 minutes). Null (or left out) while they show Main's show.
   */
  stopped?: 'main-stopped' | 'not-heard' | null;
  /** Main refused this node for its version: Main's version (to update to), or null. */
  mainVersion: string | null;
  /** Updating this node to Main's version (Session 14). */
  update: UpdateView;
  /** A line to show for a while (Session 17: "Diagnostics saved on the Desktop: …"), or null. */
  /** What the start found (a file that could not be read, and what was done): until Drashti quits (Session 23). */
  startNotes: string[];
  notice: string | null;
}

export type NodeViewResult = { ok: true; view: NodeView } | { ok: false; message: string };

// ---- Main's view of its nodes ---------------------------------------------------------------

/** A node as Main's windows list it (never its token). */
export interface NodeInfo {
  id: string;
  name: string;
  pairedAt: string;
  /** Connected now, with the feed open. */
  online: boolean;
  /** Since when it has been online or offline (ISO), or null when not seen since Main started. */
  since: string | null;
  lastSeenAt: string | null;
  /** The address it connects from (a number on the local network). */
  address: string | null;
  /** Its last report, kept while it is offline (null before its first). */
  health: NodeHealth | null;
  /** Round trip of the last clock answer Main saw it ask for (ms), as latency. */
  latencyMs: number | null;
  /** Refused for running another version (its version), or null. */
  versionRefused: string | null;
  /** Copy every picture and video in the library, not only the week's ("Get everything ready"). */
  everything: boolean;
  /** Main enabled a shared live and next view on this paired computer (off by default). */
  controller?: boolean;
  controllerAreas?: ControllerArea[];
  /** Since when (ISO) it has not caught up with the show (its last report older than Main's changes), or null. */
  behindSince: string | null;
}

/** Past this, a node's clock estimate could be more than two frames out (half the round trip). */
export const STEP_ROUND_TRIP_MS = 34;
/** A node that has not caught up with a change for this long is behind. */
export const BEHIND_AFTER_MS = 6000;

export type NodeWarningKind = 'offline' | 'media' | 'step' | 'version';

export interface NodeWarning {
  nodeId: string;
  kind: NodeWarningKind;
  text: string;
}

/**
 * What needs the operator's eye (the status bar and the dashboard): a node
 * offline, one behind on media (something on its screens not copied yet, or
 * copying stopped), one out of step (its clock not measured, or measured too
 * loosely, or not caught up with the show), or one refused for its version.
 */
export function nodeWarnings(nodes: readonly NodeInfo[], now: number): NodeWarning[] {
  const time = (iso: string | null) =>
    iso ? new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
  return nodes.flatMap((n): NodeWarning[] => {
    const name = `“${n.name}”`;
    if (n.versionRefused)
      return [{ nodeId: n.id, kind: 'version', text: `${name} runs another version of Drashti` }];
    if (!n.online)
      return [
        { nodeId: n.id, kind: 'offline', text: `${name} offline${n.since ? ` since ${time(n.since)}` : ''}` },
      ];
    const out: NodeWarning[] = [];
    const media = n.health?.media;
    if (media && (media.missingNow > 0 || media.problem))
      out.push({
        nodeId: n.id,
        kind: 'media',
        text: media.problem
          ? `${name}: ${media.problem}`
          : `${name} is still copying ${media.missingNow === 1 ? 'a file' : `${media.missingNow} files`} on its screens`,
      });
    const clock = n.health?.clock;
    const behind = n.behindSince !== null && now - Date.parse(n.behindSince) > BEHIND_AFTER_MS;
    if (n.health && (!clock || clock.rttMs > STEP_ROUND_TRIP_MS || behind))
      out.push({ nodeId: n.id, kind: 'step', text: `${name} is out of step with the show` });
    return out;
  });
}

/** A pairing code Main offers for a node, as its window shows it. */
export interface NodePairingOffer {
  code: string;
  expiresAt: number;
  /** Where the node reaches Main: numbers, then the computer's local name. */
  addresses: string[];
  port: number;
}

export interface NodesStatus {
  /** The node link is listening (it listens while a node is paired or being paired). */
  state: 'off' | 'starting' | 'listening' | 'failed';
  port: number;
  message: string | null;
  /** This Main's name for its nodes, and its certificate's fingerprint (shown so it can be compared). */
  mainName: string;
  fingerprint: string | null;
  nodes: NodeInfo[];
  pairing: NodePairingOffer | null;
  /** Main itself: its version, and how its own outputs draw. */
  main: { version: string; outputs: NodeOutputStatus[] };
  /**
   * Main's identity for its nodes could not be read (Session 23): what to tell the operator. Until
   * a new identity is made (nodes.newIdentity), nothing follows and no node can pair.
   */
  identityProblem: string | null;
}

export type NodesResult = { ok: true; status: NodesStatus } | { ok: false; message: string };

/** A small picture of what one screen shows, for the dashboard (a JPEG data URL). */
export interface ScreenThumb {
  screenId: string;
  /** null for Main's own displays. */
  nodeId: string | null;
  url: string;
  at: number;
}

/** The fingerprint of a certificate, as people compare it: the first 16 hex digits in groups of four. */
export function shortFingerprint(hex: string): string {
  return (
    hex
      .replace(/[^0-9a-f]/giu, '')
      .slice(0, 16)
      .toUpperCase()
      .match(/.{1,4}/gu)
      ?.join(' ') ?? ''
  );
}
