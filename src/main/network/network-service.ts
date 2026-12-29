import { playbackTranslationSlide } from '../../shared/library/prepared-translation-view';
import { PAIRED_SEATS_NOTICE } from './phones/paired-seats';
import type { OscAction } from '../osc/mapping';
import { nativeDeckMotion, stepCount } from '../../shared/decks/deck';
import { deckSlideAt } from '../../shared/decks/deck-show';
import {
  nextScheduledChange,
  PNG_MARGIN_MS,
  slidePictureReadyAt,
  waitForSlidePicture,
} from './pictures/slide-picture';
import { timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { cleanNameSchema } from '../../shared/words/rename-name';
import { type CommandResult, type EngineCommand, parseEngineCommand } from '../../shared/engine/commands';
import type { EngineMessage, EngineSnapshotMessage } from '../../shared/engine/protocol';
import type { EngineState } from '../../shared/engine/state';
import type { EngineTransport } from '../../shared/engine/transport';
import { IPC, type InvokeChannel } from '../../shared/bridge/ipc';
import type { PresentationDoc } from '../../shared/library/library';
import type { CapturedPicture } from '../../shared/pdf/pdf-copy';
import type { Lang, RenderSlide } from '../../shared/slides/model';
import { fillMessage, type MessageTemplate, messageItemId } from '../../shared/messages-and-timers/messages';
import { STOPPED_REFUSAL } from '../../shared/access/access';
import { SIMPLE_MODE_REFUSAL, simpleModeRefuses } from '../../shared/controls/mode';
import { idSchema } from '../../shared/slides/model-schema';
import {
  DEFAULT_NETWORK_PORT,
  DEVICE_KIND_LABEL,
  DEVICE_KINDS,
  DEVICE_NAME_MAX,
  type DeviceInfo,
  type DeviceKind,
  MAX_NETWORK_PORT,
  MIN_NETWORK_PORT,
  type NetworkChange,
  type NetworkResult,
  type NetworkStatus,
  PAIRING_CODE_TTL_MS,
  SECURE_COULD_NOT,
  SECURE_WAIT_MS,
  type SecureAddressView,
  securePortFor,
} from '../../shared/phones/network';
import {
  type DeviceAnswer,
  type DeviceAuth,
  type DeviceOp,
  type DeviceRequest,
  deviceMay,
  isDeviceOp,
  type PairAnswer,
  REMOTE_COMMANDS,
  REMOTE_LIBRARY_MAX,
  REMOTE_LIBRARY_PAGE,
  type RemoteLibraryPage,
  type RemotePresentation,
} from '../../shared/phones/network-api';
import { musicPlaySchema } from '../../shared/video-and-sound/music';
import { PHONE_LIBRARY_IDS_MAX } from '../../shared/phones/network-desktop';
import { PLAYLIST_IDS_MAX, type PlaylistItemInfo, type PlaylistNode } from '../../shared/playlists/playlists';
import type { SharedPlaylist } from '../../shared/phones/phone-files';
import type { ScreenSwitches } from '../../shared/screens/screen-switches';
import type { SimpleFeature } from '../../shared/controls/simple-features';
import type { SearchResult } from '../../shared/library/search';
import type { PassageResult } from '../../shared/library/shastra';
import { referenceInputSchema } from '../../shared/library/shastra';
import { type HallGroup, hallPicture } from '../../shared/stage/stage-layouts';
import type { DeviceRepo, DeviceRow } from '../db/show/devices';
import { isPhoneHotspot, localInterfaceAddresses } from './server/addresses';
import { RateLimiter, steadyNow, timeLeft } from './server/limits';
import type { NetworkWorker } from './network-worker';
import type { PreviewSource } from './pictures/previews';
import type { SecureListen, SecureStartResult, ServerOptions } from './server/server';
import { type PhoneTlsFiles, type PhoneTlsPrepared, shortFingerprint } from './phones/phone-tls';
import { authorityName, TRUST_PAGE } from './server/trust-page';
import { hashToken, newPairingCode, newToken } from './server/tokens';
import { START_AGAIN_MS, START_AGAIN_WORDS } from './start-again';
import type { FromNetworkWorker } from './worker/protocol';
import { COULD_NOT } from './server/messages';
import { audioAnswer, type AudioActs } from './sound/audio-answers';
import { mirrorAnswer, type MirrorReads } from './phones/mirror-answers';
import { type DesktopActs, DesktopAnswers } from './phones/desktop-answers';
import {
  phoneCommandInSimpleMode,
  phoneMayInSimpleMode,
  type SimplePhoneScope,
} from '../modes/simple-mode-phones';
import { type PhoneActs, PhoneAnswers } from './phones/phone-answers';
import { flowAnswer, flowPageAnswer, type FlowReads } from './phones/flow-answers';
import { cutText } from '../../shared/words/text';
import { nfcDeep } from '../../shared/words/nfc';
import { isPhoneDeck } from '../../shared/phones/phone-decks';
import { PHONE_REFUSAL, phoneCommandRefusal, phoneOpRefusal } from '../../shared/phones/phone-rule';
import { isRepeatId } from '../../shared/playlists/repeat';
import { isPassageId } from '../../shared/library/shastra';
import {
  CHAT_INVITE_TTL_MS,
  CHAT_JOIN_RATE,
  CHAT_JOINS_PER_ADDRESS,
  CHAT_PAGE,
  CHAT_REFUSAL,
  type ChatEvent,
  type ChatInvite,
  type ChatOperatorView,
  type ChatResult,
} from '../../shared/phones/chat';
import type { ChatService } from '../chat/chat-service';
import type { ChatDevice } from '../chat/chat-store';

/*
 * The local network, as the main process runs it (README "The local
 * network"). It keeps the settings (on or off, the port), the paired
 * devices and the pairing code; starts and stops the network worker, which
 * serves the devices; hands the worker each engine message; and answers
 * what devices ask for, with the same checks the windows' requests get:
 * the device and its kind, the same schemas, and Simple Mode's refusals.
 * Everything a device does is logged with the device's name, never its
 * token or the pairing code.
 */

export interface NetworkReads {
  playlists(): PlaylistNode[];
  items(playlistId: string): PlaylistItemInfo[];
  presentation(presentationId: string): PresentationDoc | null;
  /** The library's presentations by name, `limit` of them from `offset`, and how many there are (Session 18). */
  library(offset: number, limit: number): { presentations: RemotePresentation[]; total: number };
  /** The library searched as the operator window searches it. */
  search(query: string): SearchResult;
  messages(): MessageTemplate[];
  /** A media item's file and kind for a preview (pictures and videos only). */
  mediaSource(mediaId: string): PreviewSource | null;
  /** A sound's file while a playlist shared with phones has it (Session 54, D3), for a phone to play; else null. */
  sharedSound(mediaId: string): string | null;
  /**
   * The stage display's group (the first stage group, or null when there is
   * none) and its languages (null: all of them).
   */
  stage(): { groupId: string | null; languages: Lang[] | null };
  /**
   * The screen groups, with each screen's canvas, where it is and whether it is
   * on, as the hall's picture is read from them (Session 51: a stage display's
   * layout's audience picture box, as this computer's stage screens draw it).
   */
  hallGroups(): readonly HallGroup[];
  /** The hall's group (the first audience group, or null when there is none): a remote shows the slide as it does. */
  hall(): { groupId: string | null };
  /** Main's Audience and Stage (Session 50): a Remote says which are off, and cannot turn them. */
  switches(): ScreenSwitches;
  /** The loaded Shastra texts. */
  shastraTexts(): { name: string; abbreviation: string; itemCount: number }[];
  /** What a Shastra reference names (a passage that plays like a presentation), or why it names nothing. */
  passage(reference: string): PassageResult;
  /** How this computer writes the time (its locale and time zone), so a stage display's clock reads as the stage screens' does. */
  clockStyle(): { locale: string; timeZone: string };
}

export interface NetworkDeps {
  devices: DeviceRepo;
  /** How bookkeeping reaches the library: when it is free, never waiting (Session 15). Left out: at once. */
  write?: (key: string, run: () => void) => void;
  settings: { get(name: string): unknown; set(name: string, value: unknown): void };
  /** The port this computer's nodes use (node-service.ts): never the phones'. Null, or left out: none do. */
  nodePort?(): number | null;
  spawn(): NetworkWorker;
  /** How the server is set up for this port (where the pages are, FFmpeg, the address to listen on). */
  serverOptions(port: number): ServerOptions;
  /**
   * The secure address's certificate (alpha.28, phone-tls.ts): `kept` never asks the system's secure storage (the
   * network starts with it); `prepare` may (only when the operator pairs a Remote or Stage device). Left out: no secure
   * address (a test of something else).
   */
  phoneTls?: { kept(): PhoneTlsFiles | null; prepare(): PhoneTlsPrepared | Promise<PhoneTlsPrepared> };
  /** This computer's name on the local network as shown (name.local), or null. */
  localName(): string | null;
  /**
   * This computer's addresses on its local networks as shown, and in its pairing links: its own
   * (localInterfaceAddresses) unless given. A test's placeholders (Session 55): the guides' pictures never show a real
   * computer's address.
   */
  interfaceAddresses?(prefer: readonly string[]): string[];
  /** Which of them this computer goes out by (goesOutBy, addresses.ts). Left out: the computer's own order holds. */
  goesOutBy?(): Promise<string | null | undefined>;
  engine: {
    dispatch(command: EngineCommand): CommandResult;
    snapshot(): EngineSnapshotMessage;
    state(): EngineState;
  };
  reads: NetworkReads;
  /**
   * The stream is on air or recording (Session 50's rule: background work stays off then): a phone's Save captures
   * nothing, and answers with a picture from the slide (C6's review, MEDIUM 3).
   */
  onAir?(): boolean;
  /**
   * Captures a settled native slide once in the private renderer, while `current` holds and until `signal` stops it
   * (the end of the capture's time: slide-picture.ts): its pixels, which the network's process makes a PNG (png.ts).
   */
  nativeSlidePicture?(
    slide: RenderSlide,
    looks: EngineState['pictures'],
    current: () => boolean,
    signal: AbortSignal,
  ): Promise<CapturedPicture | null>;
  /** What a phone reads to mirror the operator window (Session 54, D5: mirror-answers.ts). */
  mirror: MirrorReads;
  /**
   * Play the audio playlist (music-service.ts): the one a phone chose (Session 54, D5), or on from a pause, or the
   * one played last; from the track asked, or with none asked (a phone's Play, alpha.20) on from the track it was
   * stopped on part-way.
   */
  playMusic(
    who: string,
    playlistId: string | null,
    index: number | undefined,
  ): { ok: true } | { ok: false; message: string };
  /** Audio under LIVE, backed by the same music service as the operator window. */
  audio?: AudioActs;
  /**
   * The computer's own things a phone sets up (Session 54, the phone as a full Drashti: desktop-answers.ts), as the
   * window's own requests do them. Left out (a test of something else): a phone cannot.
   */
  desktop?: DesktopActs;
  /**
   * The phone's own (Session 55, Part 9: phone-answers.ts): the wallpapers, the quick bar, a picture's look, Rename… and
   * When it ends, as the window's own requests do them. Left out (a test of something else): a phone cannot.
   */
  phone?: PhoneActs;
  /**
   * The chat with paired phones (alpha.23, main/chat/): its rules and its day, and the phones from the Chat QR (paired
   * for the day, kept with the chat, never in the library). Left out (a test of something else): no chat.
   */
  chat?: ChatService;
  /** The operator's Chat section should read the chat again (the Chat QR, who is connected, whether phones reach it). */
  chatChanged?(): void;
  /**
   * The chat's clock (its day, the Chat QR's 10 minutes, its limits): the schedules' clock, which only a test moves
   * (index.ts scheduleNow, DRASHTI_TEST_ARTI_CLOCK, never in a packaged Drashti). Left out: now.
   */
  chatNow?(): number;
  /** The playlists an earlier Drashti shared with its phones (Session 54, phone-files.ts). */
  files?: {
    shared(): SharedPlaylist[];
    sharedItems(playlistId: string): PlaylistItemInfo[] | null;
  };
  /**
   * Whether Simple Mode refuses this window channel now (the same table the windows' requests go through): with the
   * window request's own arguments when a phone's request has them (WINDOW_ARGS, Session 55, Part 9: a channel Simple
   * Mode bounds is weighed within its bounds), else with none (a bounded channel is then refused whole).
   */
  refused(channel: InvokeChannel, args?: readonly unknown[]): boolean;
  /** What this window channel's request waits for before it changes the library (ipc/handle.ts); left out: nothing. */
  giveWay?(channel: InvokeChannel): Promise<() => void> | null;
  /** Simple Mode's refusal in words true for this computer's access (Session 55); left out: SIMPLE_MODE_REFUSAL. */
  refusal?(): string;
  /**
   * Simple Mode as a phone's request is weighed (Session 55, the owner's answer of 30 Oct 2026: a paired phone does
   * only what Simple Mode's window does, main/modes/simple-mode-phones.ts): while it is on, its one playlist, what it holds
   * and the words a phone is told; null in Pro Mode. Left out (a test of something else): never on.
   */
  simple?: () => SimplePhoneScope | null;
  /**
   * The playlists a phone puts a PowerPoint or a PDF up from (alpha.23, QA23-PHONE-1), in Pro Mode: an open playlist,
   * and whether a presentation is listed in one (in exactly the row named, when one is). Left out (a test of something
   * else): a phone puts nothing up. `decks`: which of these library presentations are a phone's PowerPoint or PDF, read
   * at once (db/library/presentations.ts phoneDecks, the review's S2: a playlist's rows in one query); left out, each is read
   * whole (shared/phones/phone-decks.ts isPhoneDeck).
   */
  phoneLists?: Pick<SimplePhoneScope, 'activePlaylist' | 'plays'> & {
    decks?(presentationIds: readonly string[]): ReadonlySet<string>;
  };
  /** The status changed: the operator window is told. */
  changed(status: NetworkStatus): void;
  log(level: 'info' | 'warn', message: string): void;
  notice?(text: string): void;
  now(): number;
  /** The time by a clock nobody can set (limits.ts steadyNow when left out): a code ends by it too. */
  steady?: () => number;
  /**
   * Whether Drashti is let in (Session 54, access by Gmail): while it is not, every device's request, every pairing
   * and every file is refused, here and in the worker. Left out (a test): let in.
   */
  letIn?: () => boolean;
  /**
   * Sabha flow (alpha.23, flow-answers.ts): the operator's current flow and its Now, and its pages, as the window's
   * flow:get and flow:page answer them. Left out (a test of something else): no flow.
   */
  flow?: FlowReads;
  /**
   * The tools Edit › Simple Mode Features… brought into Simple Mode (alpha.22): the hall tells a phone. Since the
   * owner's Q3 ("Always", QA23-PHONE-1) a Simple Mode phone shows the Sabha flow whatever this has (until then only
   * while it was one, QA23-FLOWP-1). Left out: none.
   */
  simpleFeatures?: () => readonly SimpleFeature[];
}

/**
 * The window's request that does what each op does: a device gets what the
 * operator window would get, Simple Mode included. Null for what only the
 * network does (who am I, previews), which Simple Mode does
 * not touch.
 */
export const OP_CHANNEL: Record<DeviceOp, InvokeChannel | null> = {
  me: null,
  status: IPC.engine.snapshot,
  state: IPC.engine.snapshot,
  stage: IPC.screens.get,
  hall: IPC.screens.get,
  // Playing music is not a change to the library: Simple Mode lets a Remote do it, as it does the window.
  'music.play': IPC.music.play,
  'music.audio': IPC.music.view,
  'music.new': IPC.music.create,
  'music.rename': IPC.music.rename,
  'music.remove': IPC.music.remove,
  'music.restore': IPC.music.restore,
  'music.options': IPC.music.setOptions,
  'music.addTracks': IPC.music.addTracks,
  'music.moveTrack': IPC.music.moveTrack,
  'music.removeTrack': IPC.music.removeTrack,
  'music.restoreTrack': IPC.music.restoreTrack,
  'music.stepsAside': IPC.sound.setStepsAside,
  'shastra.texts': IPC.shastra.list,
  // Putting up a passage runs the show, as Next does: Simple Mode lets a Remote do it.
  shastra: IPC.engine.command,
  playlists: IPC.playlists.tree,
  items: IPC.playlists.items,
  presentation: IPC.library.getPresentation,
  // The presenter's remote (Session 18) reads the library as the window does: Simple Mode keeps reading.
  presentations: IPC.library.listPresentations,
  search: IPC.library.search,
  messages: IPC.messages.list,
  timers: IPC.engine.snapshot,
  command: IPC.engine.command,
  'message.show': IPC.engine.command,
  'message.hide': IPC.engine.command,
  preview: null,
  // Full quality (Session 54, D1): looking, as a preview is.
  'media.picture': null,
  'media.original': null,
  // The video on the screens (alpha.28, a28-phone-4k): looking at what is live.
  'media.live': null,
  // The mirror (Session 54, D5): the window's own reads, and what goes up as the window puts it up.
  keys: IPC.app.singleKeys,
  media: IPC.library.listMedia,
  'media.show': IPC.engine.command,
  lowerThirds: IPC.lowerThirds.list,
  'lowerThird.show': IPC.engine.command,
  music: IPC.music.view,
  'repeat.start': IPC.engine.command,
  // Session 54: a shared playlist is read as a playlist is (Simple Mode reads too). No phone may add a file (alpha.23).
  shared: IPC.playlists.items,
  'shared.items': IPC.playlists.items,
  uploads: null,
  upload: null,
  'upload.status': null,
  'upload.piece': null,
  'upload.cancel': null,
  // The phone as a full Drashti (Session 54): each the window's own request, so Simple Mode refuses on a phone just
  // what it refuses in the window (the screens' changes; Keep and Go back, Identify and the switches stay open, and
  // the switch service itself turns them only on in Simple Mode).
  screens: IPC.screens.get,
  'screens.addGroup': IPC.screens.createGroup,
  'screens.renameGroup': IPC.screens.renameGroup,
  'screens.groupRole': IPC.screens.setGroupRole,
  'screens.deleteGroup': IPC.screens.deleteGroup,
  'screens.useDisplay': IPC.screens.assignDisplay,
  'screens.change': IPC.screens.updateScreen,
  'screens.displayJob': IPC.screens.setJob,
  'screens.remove': IPC.screens.removeScreen,
  'screens.keep': IPC.screens.keep,
  'screens.goBack': IPC.screens.goBack,
  'screens.identify': IPC.screens.identify,
  switch: IPC.screenSwitches.turn,
  // Media's video inputs (Session 54), Pro Mode's as in the window.
  inputs: IPC.videoInputs.list,
  'input.add': IPC.videoInputs.add,
  'input.change': IPC.videoInputs.update,
  'input.remove': IPC.videoInputs.remove,
  // The library's changes (Session 54), each the window's own request, so Simple Mode refuses them on a phone as it
  // does in the window.
  'library.new': IPC.library.newFromWords,
  'library.remove': IPC.library.removePresentations,
  'library.restore': IPC.library.restorePresentations,
  'playlist.new': IPC.playlists.create,
  'playlist.rename': IPC.playlists.rename,
  'playlist.remove': IPC.playlists.remove,
  'playlist.restore': IPC.playlists.restore,
  'playlist.add': IPC.playlists.addItems,
  'playlist.move': IPC.playlists.moveItems,
  'playlist.removeItems': IPC.playlists.removeItems,
  'playlist.restoreItems': IPC.playlists.restoreItems,
  // MIDI (Session 54): reading it is open; changing it is the window's MIDI…, which Simple Mode refuses.
  midi: null,
  'midi.device': IPC.midi.set,
  'midi.forget': IPC.midi.set,
  'midi.learn': IPC.midi.set,
  // The stage layout every stage screen shows (Session 55): read as the window lists them; chosen as its Layout does
  // (Simple Mode refuses that, as in the window).
  'stage.layouts': IPC.stageLayouts.list,
  'stage.layout': IPC.stageLayouts.choose,
  // The phone's own (Session 55, Part 9): each the window's own request, so Simple Mode's lock is asked of each as of
  // the window's (a bounded one with the phone's arguments, WINDOW_ARGS).
  wallpapers: IPC.wallpapers.view,
  'wallpaper.choose': IPC.wallpapers.choose,
  'wallpaper.rename': IPC.wallpapers.rename,
  'wallpaper.remove': IPC.wallpapers.remove,
  'wallpaper.restore': IPC.wallpapers.restore,
  quickBar: IPC.quickBar.view,
  'quickBar.set': IPC.quickBar.set,
  'media.look': IPC.media.look,
  'media.setLook': IPC.media.setLook,
  'media.rename': IPC.media.rename,
  'presentation.rename': IPC.library.renamePresentation,
  'playlist.whenEnds': IPC.playlists.setWhenEnds,
  // The chat (alpha.23): the network's own: a phone chats in Simple Mode too (the owner's "in
  // phone simple mode, we want chat"), whatever Simple Mode locks in the window.
  chat: null,
  'chat.name': null,
  'chat.send': null,
  'chat.delete': null,
  // Sabha flow (alpha.23): the window's own reads, so Simple Mode's lock says to a phone what it says to the window.
  flow: IPC.flow.get,
  'flow.page': IPC.flow.page,
};

const idsWithin = (ids: unknown, max: number): unknown =>
  Array.isArray(ids) && ids.length > max ? undefined : ids;

/**
 * A phone's request as the window's own would carry its arguments (Session 55, Part 9), for the channels Simple Mode
 * bounds (simple-mode.ts SIMPLE_MODE_BOUNDED): playlist and row changes, file renames and wallpapers. A bounded
 * request left out here is refused without the operator window's arguments.
 */
export const WINDOW_ARGS: Partial<Record<DeviceOp, (args: Record<string, unknown>) => readonly unknown[]>> = {
  'music.new': (a) => [a['name']],
  'music.rename': (a) => [a['playlistId'], a['name']],
  'music.remove': (a) => [a['playlistId']],
  'music.restore': (a) => [a['playlistId']],
  'music.options': (a) => [a['playlistId'], { loop: a['loop'], shuffle: a['shuffle'] }],
  'music.addTracks': (a) => [a['playlistId'], a['mediaIds'], a['at'] ?? null],
  'music.moveTrack': (a) => [a['trackId'], a['to']],
  'music.removeTrack': (a) => [a['trackId']],
  'music.restoreTrack': (a) => [a['trackId'], a['at']],
  'music.stepsAside': (a) => [a['on']],
  'playlist.new': (a) => [a['name'], a['parentId'] ?? null, a['isFolder'] ?? false],
  'playlist.rename': (a) => [a['playlistId'], a['name']],
  'playlist.remove': (a) => [idsWithin(a['ids'], PHONE_LIBRARY_IDS_MAX)],
  'playlist.restore': (a) => [idsWithin(a['ids'], PLAYLIST_IDS_MAX)],
  'playlist.move': (a) => [a['playlistId'], a['ids'], a['to']],
  'playlist.whenEnds': (a) => [a['itemId'], a['whenEnds']],
  'playlist.removeItems': (a) => [idsWithin(a['ids'], PHONE_LIBRARY_IDS_MAX)],
  'playlist.restoreItems': (a) => [idsWithin(a['ids'], PHONE_LIBRARY_IDS_MAX)],
  'media.rename': (a) => [a['mediaId'], a['name']],
  'presentation.rename': (a) => [a['presentationId'], a['name']],
  'wallpaper.choose': (a) => [a['wallpaperId']],
  'wallpaper.rename': (a) => [a['wallpaperId'], a['name']],
  'wallpaper.remove': (a) => [a['wallpaperId']],
  'wallpaper.restore': (a) => [a['wallpaperId']],
};

const ON_SETTING = 'network.on';
const PORT_SETTING = 'network.port';
/** Where the secure address opened, for this port of Drashti's: the phones paired there find it there again (alpha.31). */
const SECURE_PORT_SETTING = 'network.securePort';
/** A pairing code is dropped after this many wrong tries, whoever made them. */
const WRONG_TRIES = 10;
/** How often last-seen times are written to the library (never on each request). */
const SEEN_WRITE_MS = 10 * 60 * 1000;
/** A pairing the network's worker gave up on is undone only this soon after it was made (pairsafe27 858-B). */
const PAIRED_UNDO_MS = 60_000;

/** A pairing code on offer (startPairing): what it pairs, and how long it still works (ms). */
interface PairingOffer {
  code: string;
  kind: DeviceKind;
  name: string;
  left: () => number;
  wrong: number;
}

/** What a pairing the worker asked for made: its device, the code it used up (null if none), and when (steady). */
interface PairingMade {
  deviceId: string;
  offer: PairingOffer | null;
  at: number;
}

const portSchema = z.number().int().min(MIN_NETWORK_PORT).max(MAX_NETWORK_PORT);
const nodesPort = (port: number) =>
  `Port ${port} is the one this computer’s nodes use. Choose another port for Drashti.`;
/** A device's name as the operator gives it: cleaned as Rename… cleans a name (C15, FT-1). */
const nameSchema = cleanNameSchema(DEVICE_NAME_MAX);
/** After the secure address answers, how long a waiting code holds back so Phones' new lines show first (alpha.28). */
export const OFFER_SETTLE_MS = 150;
/** How long a code waits for the system's secure storage: time to type a password, and some of its 2 minutes left. */
export const KEY_WAIT_MS = 60_000;

/**
 * How often Phones looks at this computer's addresses while it listens (alpha.28; the owner, 11 Dec 2026: "phone
 * connection isnt easy. says unreachable. we on same wifi", after his Mac moved to his iPhone's hotspot). A move
 * redraws Phones and its codes, and the secure address follows; reading the addresses costs well under a millisecond.
 */
export const ADDRESS_LOOK_MS = 2_000;
/** The codes stay at an address once it was first at this many looks in a row (stay): a minute. */
export const STAY_LOOKS = 30;
/** How long Phones says this computer moved to another network, unless a phone pairs first. */
export const MOVED_SAID_MS = 10 * 60_000;
/** A worker that stopped by itself starts again this long after (as before alpha.28's quit fix: a second). */
export const RESTART_MS = 1_000;

const kindSchema = z.enum(DEVICE_KINDS);
const showSchema = z
  .object({
    templateId: idSchema,
    values: z.record(z.string().max(60), z.string().max(200)).optional(),
  })
  .strict();
const hideSchema = z.object({ templateId: idSchema }).strict();

const ok = (body: Record<string, unknown> = {}): DeviceAnswer => ({
  status: 200,
  body: { ok: true, ...body },
});
/** A whole number from a query string (or a number), within bounds; `fallback` when there is none. */
export function wholeNumber(raw: unknown, fallback: number, min: number, max: number): number {
  const n =
    typeof raw === 'string' && /^\d{1,9}$/u.test(raw) ? Number(raw) : typeof raw === 'number' ? raw : NaN;
  return Number.isInteger(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

const deny = (status: number, message: string): DeviceAnswer => ({ status, body: { ok: false, message } });

const sameCode = (a: string, b: string): boolean =>
  a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

export class NetworkService implements EngineTransport {
  private worker: NetworkWorker | null = null;
  private serverState: NetworkStatus['state'] = 'off';
  private message: string | null = null;
  private boundPort: number | null = null;
  /** The secure address (alpha.28): its state, why not (in words), its port while on, and its certificate. */
  private secureState: SecureAddressView['state'] = 'waiting';
  private secureMessage: string | null = null;
  private secureBound: number | null = null;
  private secureFiles: PhoneTlsFiles | null = null;
  /** Pairings waiting for the secure address to open (startPairingReady), and the timer that ends their wait. */
  private secureWaiters: (() => void)[] = [];
  private secureWaitTimer: ReturnType<typeof setTimeout> | null = null;
  /** The secure address has answered; the code waits OFFER_SETTLE_MS more, so Phones' new lines show first. */
  private offerHeld = false;
  /** The system's secure storage was asked for the certificate's key and has not answered: the code waits for it too. */
  private keyAsked: object | null = null;
  /** While listening (alpha.28): this computer's addresses as last looked at, and the look's timer. */
  private addressKey: string | null = null;
  private addressTimer: ReturnType<typeof setInterval> | null = null;
  /** The address it goes out by, as the system last said it (askWayOut); never an iPhone's hotspot. */
  private outBy: string | null = null;
  /** The addresses the codes stay at while they are here, whichever the way out is then (stay). */
  private stays: string[] = [];
  /** The first address at the last look, and at how many looks in a row it has been. */
  private standing: { address: string | undefined; looks: number } = { address: undefined, looks: 0 };
  /** Its last first address on a network (never none): a different one is a move to another network. */
  private lastFirst: string | null = null;
  /** It moved to another network, while Phones says so (MOVED_SAID_MS, or until a phone pairs). */
  private moved = false;
  private movedTimer: ReturnType<typeof setTimeout> | null = null;
  private connected = new Set<string>();
  private readonly lastSeen = new Map<string, string>();
  private seenSaves = 0;
  private unsaved = new Map<string, string>();
  private pairing: PairingOffer | null = null;
  /**
   * What each pairing the worker asked for made, by its question (pairsafe27 858-B): the device, and the code it used
   * up. Undone if the worker gives that question up.
   */
  private readonly pairedFor = new Map<number, PairingMade>();
  private pairingTimer: NodeJS.Timeout | null = null;
  /** The Chat QR (alpha.23): a code each phone that scans it pairs by, while it is shown. */
  private chatInvite: { code: string; left: () => number; joins: Map<string, number> } | null = null;
  private chatInviteTimer: NodeJS.Timeout | null = null;
  /** The day's earlier Chat QR codes (review S4): answered "ended", never a wrong try against a live code. */
  private endedChatCodes: string[] = [];
  /** Phones joining by the Chat QR together (review M2). */
  private readonly chatJoins: RateLimiter;
  private stopping: Promise<void> | null = null;
  /** The next start by itself (RESTART_MS after a worker stopped, or START_AGAIN_MS): its timer; a quit calls it off. */
  private restartTimer: ReturnType<typeof setTimeout> | null = null;
  /** How often the port was tried again since the operator, or Drashti's start, asked for it. */
  private triedAgain = 0;
  /**
   * Drashti's quit has gone ahead (before-quit), or the network closed for it: a worker that stops now is no problem
   * and is never started again (the owner, 11 Dec 23:53). A quit called off (cancelQuitting) ends the first, never the
   * second.
   */
  private quitGoing = false;
  private closed = false;
  /** The worker stopped while the quit went ahead: started again if the quit is called off. */
  private stoppedInQuit = false;
  private seenWriter: NodeJS.Timeout | null = null;
  private seenNotice: NodeJS.Timeout | null = null;
  /** The computer's own things a phone sets up (Session 54), or null where it cannot. */
  private readonly desktop: DesktopAnswers | null;
  /** The phone's own (Session 55, Part 9), or null where it cannot. */
  private readonly phone: PhoneAnswers | null;
  private readonly audioChanges: RateLimiter;
  private readonly slideSaves: RateLimiter;
  /**
   * One answer for all who read the same presentation (last-read.ts), written out once: as an object it was put
   * together and copied to the server's process anew for each phone, on Main's thread (alpha.33).
   */
  private readonly presentationAnswers = new WeakMap<PresentationDoc, DeviceAnswer>();
  private readonly writtenOut = new WeakMap<DeviceAnswer, DeviceAnswer>();
  private savingSlide = false;
  private readonly steady: () => number;

  constructor(private readonly deps: NetworkDeps) {
    this.steady = deps.steady ?? steadyNow;
    this.audioChanges = new RateLimiter(5, 30, () => deps.now());
    this.slideSaves = new RateLimiter(5, 30, () => deps.now());
    this.chatJoins = new RateLimiter(CHAT_JOIN_RATE.perSecond, CHAT_JOIN_RATE.burst, () => this.chatNow());
    this.desktop = deps.desktop
      ? new DesktopAnswers(deps.desktop, {
          // At the computer's yes, long after the ask: still let in, the phone still paired, Simple Mode not refusing.
          mayStill: (deviceId, op) => {
            const channel = OP_CHANNEL[op];
            const simple = this.deps.simple?.() ?? null;
            return (
              this.letIn() &&
              this.deps.devices.get(deviceId) !== null &&
              !(channel !== null && this.deps.refused(channel)) &&
              (simple === null || phoneMayInSimpleMode(op, {}, simple))
            );
          },
          changed: () => {
            this.hint('setup');
          },
          log: (message) => {
            this.deps.log('info', message);
          },
          now: () => this.deps.now(),
        })
      : null;
    this.phone = deps.phone
      ? new PhoneAnswers(deps.phone, {
          log: (message) => {
            this.deps.log('info', message);
          },
          now: () => this.deps.now(),
        })
      : null;
  }

  // ---- settings ----------------------------------------------------------------------------

  get on(): boolean {
    return this.deps.settings.get(ON_SETTING) === true;
  }

  get port(): number {
    const parsed = portSchema.safeParse(this.deps.settings.get(PORT_SETTING));
    return parsed.success ? parsed.data : DEFAULT_NETWORK_PORT;
  }

  /** The secure address's port: the one phones were paired at, unless this computer's nodes use it (they come first). */
  private get securePort(): number {
    const kept = portSchema.safeParse(this.deps.settings.get(SECURE_PORT_SETTING));
    const nodes = this.deps.nodePort?.() ?? null;
    return kept.success && kept.data !== nodes && kept.data !== this.port
      ? kept.data
      : securePortFor(this.port, nodes);
  }

  /** The ports that are the phones', listening now or not: a first node's link keeps off them. */
  get ports(): number[] {
    const paired = this.deps.settings.get(SECURE_PORT_SETTING) ?? this.deps.phoneTls?.kept() ?? null;
    return paired === null ? [this.port] : [this.port, this.securePort];
  }

  /** At start: listen again if the operator left it on. */
  resume(): void {
    if (this.on) this.startServer();
  }

  status(): NetworkStatus {
    const port = this.boundPort ?? this.port;
    const localName = this.deps.localName();
    const ipv4 = this.ipv4Now();
    const addresses = ipv4.map((a) => `http://${a}:${port}`);
    const devices: DeviceInfo[] = this.deps.devices.list().map((d) => ({
      id: d.id,
      name: d.name,
      kind: d.kind,
      pairedAt: d.pairedAt,
      lastSeenAt: this.lastSeen.get(d.id) ?? d.lastSeenAt,
      connected: this.connected.has(d.id),
    }));
    const secure = this.secureView(port);
    // A Remote or Stage device pairs at the secure address while it is on (alpha.28): the code never goes over plain
    // HTTP. The Chat QR (the hall's phones, which cannot trust a certificate) stays on the plain address.
    const pairAt = secure?.address ?? addresses[0] ?? `http://localhost:${port}`;
    // While the secure address opens (the first such pairing, for a moment), the code waits: it then shows once, at
    // that address, with the panel's secure lines already there, so nothing moves under it.
    const opening =
      this.serverState === 'listening' &&
      (this.secureState === 'starting' || this.offerHeld || this.keyAsked !== null);
    const pairing =
      this.pairing && this.pairing.left() > 0 && !opening
        ? {
            code: this.pairing.code,
            kind: this.pairing.kind,
            name: this.pairing.name,
            url: `${pairAt}/pair#c=${this.pairing.code}`,
            // By the computer's clock, which the window counts it down by.
            expiresAt: this.deps.now() + this.pairing.left(),
          }
        : null;
    const invite = this.chatInvite && this.chatInvite.left() > 0 ? this.chatInvite : null;
    const chatInvite: ChatInvite | null = invite
      ? {
          code: invite.code,
          // The chat's own page: a phone already paired keeps its pairing and joins with it (else pairs by the code).
          url: `${addresses[0] ?? `http://localhost:${port}`}${CHAT_PAGE}#c=${invite.code}`,
          expiresAt: this.chatNow() + invite.left(),
        }
      : null;
    return {
      on: this.on,
      state: this.serverState,
      port,
      message: this.message,
      addresses,
      localName: localName ? `http://${localName}:${port}` : null,
      connected: devices.filter((d) => d.connected).length,
      devices,
      pairing,
      ...(this.deps.chat ? { chatInvite } : {}),
      ...(secure ? { secure } : {}),
      here: {
        address: ipv4[0] ?? null,
        moved: this.moved && ipv4.length > 0,
        hotspot: ipv4[0] !== undefined && isPhoneHotspot(ipv4[0]),
      },
    };
  }

  /** This computer's IPv4 addresses on its networks now, as Phones shows them: the first is the codes' address. */
  private ipv4Now(): string[] {
    const prefer = this.outBy === null ? this.stays : [...this.stays, this.outBy];
    const addresses = this.deps.interfaceAddresses?.(prefer) ?? localInterfaceAddresses(prefer);
    return addresses.filter((a) => !a.includes(':'));
  }

  /**
   * While Phones listens (alpha.28, the owner's 11 Dec "says unreachable"): this computer's addresses, looked at every
   * ADDRESS_LOOK_MS. A change redraws Phones, so every code on show (Remote and Stage, the Chat QR, the trust guide)
   * is drawn again at the new address. A move to another network is said in Phones, and the secure address's
   * certificate is made for the new address while a code is on offer: the system's secure storage is asked only while
   * the operator pairs, never by itself (else at the next pairing, as before). The network worker reads the addresses
   * itself for its Host check (server.ts, allowedNames).
   */
  private watchAddresses(): void {
    this.stopWatchingAddresses();
    const now = this.ipv4Now();
    this.addressKey = now.join(' ');
    this.lastFirst = now[0] ?? this.lastFirst;
    this.addressTimer = setInterval(() => {
      this.askWayOut();
    }, ADDRESS_LOOK_MS);
  }

  /** Which address this computer goes out by, asked again; then its addresses are looked at. */
  private askWayOut(): void {
    if (!this.deps.goesOutBy) {
      this.lookAtAddresses();
      return;
    }
    void this.deps.goesOutBy().then((address) => {
      // Not said in time: as it was. An iPhone, on the cable or joined, is there for the internet: the hall's phones
      // are seldom on its hotspot, so it never comes before another network for being the way out.
      if (address !== undefined) this.outBy = address !== null && isPhoneHotspot(address) ? null : address;
      this.lookAtAddresses();
      this.stay();
    });
  }

  /**
   * The codes stay at an address for as long as it is here, once it stood first for a minute and is the way out, or
   * phones are connected (alpha.31): a 4G stick or an Android phone plugged in for the internet becomes the way out,
   * and the hall's phones cannot reach it. Not before the minute: a cable is all there is for some seconds as the
   * computer wakes or changes its Wi-Fi. One first only for want of a way out (a mixer's card) gives way. While Phones
   * says this computer moved, the address before may be back (the Wi-Fi dropped): it is then the codes' again.
   */
  private stay(): void {
    const [first] = this.ipv4Now();
    const looks = first === this.standing.address ? this.standing.looks + 1 : 1;
    this.standing = { address: first, looks };
    if (first === undefined || looks < STAY_LOOKS) return;
    if (first === this.outBy || this.connected.size > 0)
      this.stays = [...(this.moved ? this.stays.slice(0, 1) : []), first];
  }

  private stopWatchingAddresses(): void {
    if (this.addressTimer) clearInterval(this.addressTimer);
    this.addressTimer = null;
    this.addressKey = null;
    this.saidHere();
  }

  /** Phones no longer says this computer moved (a phone paired since, Phones stopped, or MOVED_SAID_MS passed). */
  private saidHere(): void {
    if (this.movedTimer) clearTimeout(this.movedTimer);
    this.movedTimer = null;
    this.moved = false;
  }

  private lookAtAddresses(): void {
    if (this.serverState !== 'listening') return;
    const now = this.ipv4Now();
    const key = now.join(' ');
    if (key === this.addressKey) return;
    // The same ones, another of them the way out: it is on no other network.
    const same = this.addressKey?.split(' ').sort().join(' ') === [...now].sort().join(' ');
    this.addressKey = key;
    const first = now[0];
    if (first === undefined) this.deps.log('info', 'Network: this computer is on no network now');
    else if (first !== this.lastFirst) {
      this.deps.log(
        'info',
        `Network: this computer ${same ? 'goes out by another of its addresses' : 'moved to another network'}, now at ${first}${this.lastFirst ? ` (was ${this.lastFirst})` : ''}: Phones and its codes follow`,
      );
      if (this.lastFirst !== null && !same) {
        this.saidHere();
        this.moved = true;
        this.movedTimer = setTimeout(() => {
          this.movedTimer = null;
          this.moved = false;
          this.changed();
        }, MOVED_SAID_MS);
      }
      this.lastFirst = first;
      if (this.pairing && this.pairing.left() > 0) this.readySecure();
    }
    this.serverChanged();
  }

  /** The secure address as the Phones panel shows it (alpha.28), or null where Drashti offers none. */
  private secureView(port: number): SecureAddressView | null {
    if (!this.deps.phoneTls) return null;
    const securePort = this.secureBound ?? this.securePort;
    const first = this.ipv4Now()[0];
    const on = this.serverState === 'listening' && this.secureState === 'on' && this.secureFiles !== null;
    const files = on ? this.secureFiles : null;
    return {
      state:
        this.serverState === 'listening' || this.secureState === 'unavailable' ? this.secureState : 'waiting',
      port: securePort,
      address: on ? `https://${first ?? 'localhost'}:${securePort}` : null,
      trustUrl: on ? `http://${first ?? 'localhost'}:${port}${TRUST_PAGE}` : null,
      authority: files ? authorityName(files.authority) : null,
      fingerprint: files ? shortFingerprint(files.fingerprint) : null,
      message: this.secureMessage,
    };
  }

  /** The worker stopped: so did the secure address (a storage that is not there stays said). */
  private secureClosed(): void {
    this.secureBound = null;
    this.keyAsked = null;
    if (this.secureState !== 'unavailable') {
      this.secureState = 'waiting';
      this.secureMessage = null;
    }
    this.secureAnswered();
  }

  /** The secure address answered, closed, or did not answer in time: the pairings waiting on it go on. */
  private secureAnswered(): void {
    if (this.secureWaitTimer) clearTimeout(this.secureWaitTimer);
    this.secureWaitTimer = null;
    this.offerHeld = false;
    const waiting = this.secureWaiters;
    this.secureWaiters = [];
    for (const go of waiting) go();
  }

  /** What the network worker listens with at the secure address. */
  private secureListen(files: PhoneTlsFiles): SecureListen {
    return {
      port: this.securePort,
      cert: files.cert,
      key: files.key,
      authority: files.authority,
      fingerprint: files.fingerprint,
    };
  }

  /** What came of the worker's secure listener (alpha.28). */
  private secureStarted(result: SecureStartResult | null | undefined): void {
    if (!result) {
      // Listening with no word of the secure address it was given: not open, said so; the code is not held back.
      if (this.serverState === 'listening' && this.secureState === 'starting') {
        this.secureState = 'failed';
        this.secureMessage = SECURE_COULD_NOT;
      }
      this.secureAnswered();
      return;
    }
    if (result.ok) {
      this.secureState = 'on';
      this.secureBound = result.port;
      this.secureMessage = null;
      this.deps.log('info', `Network: secure address on port ${result.port}`);
      if (this.deps.settings.get(SECURE_PORT_SETTING) !== result.port) {
        const write = this.deps.write ?? ((_key: string, run: () => void) => run());
        write(SECURE_PORT_SETTING, () => this.deps.settings.set(SECURE_PORT_SETTING, result.port));
      }
    } else {
      this.secureState = 'failed';
      this.secureBound = null;
      this.secureMessage = result.message;
      this.deps.log('warn', `Network: secure address not open (${result.message})`);
    }
    this.settleOffer();
  }

  /**
   * The secure address answered (or did not, in time) while a code waited: Phones shows its new lines first (the
   * https address, the notice) and the code a moment later, in a frame of its own, so the code comes into a panel
   * that no longer moves, as at every later pairing. Shown together, the browser's scroll anchoring could move the
   * code from where Phones had brought it.
   */
  private settleOffer(): void {
    if (this.secureWaiters.length === 0 && this.pairing === null) {
      this.secureAnswered();
      return;
    }
    this.offerHeld = true;
    if (this.secureWaitTimer) clearTimeout(this.secureWaitTimer);
    this.secureWaitTimer = setTimeout(() => {
      this.secureWaitTimer = null;
      this.secureAnswered();
      this.changed();
    }, OFFER_SETTLE_MS);
  }

  /**
   * Before a Remote or Stage pairing (alpha.28): a certificate for this computer's addresses now, made or renewed from
   * Drashti's authority when it is not, which asks the system's secure storage (an explicit act of the operator's,
   * never at start). The show goes on while it is asked (alpha.33): it may take seconds, or ask for a password.
   */
  private readySecure(): void {
    const tls = this.deps.phoneTls;
    const worker = this.worker;
    if (!tls || !worker || this.serverState !== 'listening') return;
    const prepared = tls.prepare();
    if (!(prepared instanceof Promise)) {
      this.keyAsked = null;
      this.secureReady(worker, prepared);
      return;
    }
    const asked = {};
    this.keyAsked = asked;
    const answered = (result: PhoneTlsPrepared) => {
      clearTimeout(timer);
      if (this.keyAsked !== asked) return;
      this.keyAsked = null;
      this.secureReady(worker, result);
      if (this.secureState !== 'starting') this.secureAnswered();
      this.changed();
    };
    const timer = setTimeout(() => answered({ ok: false, message: SECURE_COULD_NOT }), KEY_WAIT_MS);
    void prepared.then(answered);
  }

  /** The certificate, told to the worker when it is new, or the secure address is not open yet. */
  private secureReady(worker: NetworkWorker, prepared: PhoneTlsPrepared): void {
    if (!prepared.ok) {
      this.secureState = 'unavailable';
      this.secureMessage = prepared.message;
      this.deps.log('warn', 'Network: no secure address (no certificate)');
      return;
    }
    if (prepared.made === 'new-authority')
      this.deps.log('info', 'Network: a new authority for the secure address (phones trust it once)');
    else if (prepared.made === 'renewed')
      this.deps.log('info', 'Network: secure address certificate renewed');
    const fresh =
      prepared.made !== 'kept' || this.secureFiles?.cert !== prepared.files.cert || this.secureState !== 'on';
    this.secureFiles = prepared.files;
    if (!fresh) return;
    this.secureMessage = null;
    worker.send({ type: 'secure', secure: this.secureListen(prepared.files) });
    if (this.secureState === 'on') return;
    this.secureState = 'starting';
    // A worker that never answers: the code shows on the plain address after a few seconds, and Phones says why.
    if (this.secureWaitTimer) clearTimeout(this.secureWaitTimer);
    this.secureWaitTimer = setTimeout(() => {
      this.secureWaitTimer = null;
      if (this.secureState !== 'starting') return;
      this.secureState = 'failed';
      this.secureMessage = SECURE_COULD_NOT;
      this.deps.log('warn', 'Network: the secure address did not answer');
      this.settleOffer();
      this.changed();
    }, SECURE_WAIT_MS);
  }

  private changed(): void {
    this.deps.changed(this.status());
  }

  /**
   * The server started, stopped or was refused, or its port or this computer's address changed: the operator's Chat
   * section hears of it as of a message (alpha.31). It says whether phones reach the chat and shows the Chat QR, and
   * kept both as they were until the next message. Not as Drashti quits: it reads the library, closed by then.
   */
  private serverChanged(): void {
    this.changed();
    if (!this.quitGoing && !this.closed) this.deps.chatChanged?.();
  }

  setOn(raw: unknown): NetworkResult {
    if (typeof raw !== 'boolean') return { ok: false, message: 'On or off?' };
    if (raw === this.on && (raw ? this.worker !== null : this.worker === null))
      return { ok: true, status: this.status() };
    this.deps.settings.set(ON_SETTING, raw);
    this.deps.log('info', raw ? 'Network: turned on' : 'Network: turned off');
    this.triedAgain = 0;
    // Turned on again, the way out decides afresh.
    this.stays = [];
    this.standing = { address: undefined, looks: 0 };
    if (raw) this.startServer();
    else void this.stopServer();
    this.changed();
    return { ok: true, status: this.status() };
  }

  private letIn(): boolean {
    return this.deps.letIn?.() ?? true;
  }

  /** Drashti let in or stopped (Session 54): the worker hears at once. */
  accessChanged(): void {
    this.worker?.send({ type: 'access', letIn: this.letIn() });
  }

  setPort(raw: unknown): NetworkResult {
    const parsed = portSchema.safeParse(raw);
    if (!parsed.success)
      return { ok: false, message: `Choose a port from ${MIN_NETWORK_PORT} to ${MAX_NETWORK_PORT}.` };
    if (parsed.data === this.port) return { ok: true, status: this.status() };
    if (parsed.data === this.deps.nodePort?.()) return { ok: false, message: nodesPort(parsed.data) };
    this.deps.settings.set(PORT_SETTING, parsed.data);
    this.deps.settings.set(SECURE_PORT_SETTING, null);
    this.deps.log('info', `Network: port set to ${parsed.data}`);
    this.triedAgain = 0;
    // Refused at the port before, it has no worker: it starts at this one all the same.
    void this.stopServer().then(() => {
      if (this.on && !this.closed) this.startServer();
    });
    this.serverChanged();
    return { ok: true, status: this.status() };
  }

  // ---- the worker -------------------------------------------------------------------------

  /** `again`: by itself, its port not to be had before: until it is, Phones goes on saying why. */
  private startServer(again = false): void {
    if (this.worker) return;
    this.callOffRestart();
    if (this.port === this.deps.nodePort?.()) {
      this.serverState = 'failed';
      this.message = nodesPort(this.port);
      this.deps.log('warn', `Network: could not start (${this.message})`);
      this.serverChanged();
      return;
    }
    if (!again) {
      this.serverState = 'starting';
      this.message = null;
    }
    const worker = this.deps.spawn();
    this.worker = worker;
    // A new worker numbers its questions from 1 again (858-B).
    this.pairedFor.clear();
    worker.onMessage((m) => {
      if (this.worker === worker) this.fromWorker(worker, m);
    });
    worker.onExit(() => {
      if (this.worker !== worker) return;
      this.worker = null;
      this.boundPort = null;
      this.secureClosed();
      this.stopWatchingAddresses();
      this.connected = new Set();
      if (this.quitGoing || this.closed) {
        // Drashti is quitting: no problem, and never started again (the owner, 11 Dec 23:53).
        this.serverState = 'off';
        this.stoppedInQuit = this.on;
        this.deps.log('info', 'Network: the worker stopped as Drashti quits');
      } else {
        this.serverState = this.on ? 'failed' : 'off';
        if (this.on) {
          this.message = 'Drashti’s network stopped unexpectedly; starting it again.';
          this.deps.log('warn', 'Network: the worker stopped; starting it again');
          this.restartSoon();
        }
      }
      this.serverChanged();
    });
    // The paired devices and the show first: a device that reconnects the moment the server listens
    // (after a restart) is known, never refused as unpaired, and gets the show at once.
    this.pushDevices();
    worker.send({ type: 'access', letIn: this.letIn() });
    worker.send({ type: 'engine', message: this.deps.engine.snapshot() });
    const options = this.deps.serverOptions(this.port);
    // The secure address with the certificate kept (alpha.28): never the system's secure storage at start.
    const kept = this.deps.phoneTls?.kept() ?? null;
    this.secureFiles = kept;
    this.secureBound = null;
    if (this.secureState !== 'unavailable') {
      this.secureState = kept ? 'starting' : 'waiting';
      this.secureMessage = null;
    }
    worker.send({ type: 'start', options: kept ? { ...options, secure: this.secureListen(kept) } : options });
    // Said long before the worker listens.
    this.askWayOut();
    this.seenWriter ??= setInterval(() => {
      this.saveSeen();
    }, SEEN_WRITE_MS);
    this.serverChanged();
  }

  /** It starts again by itself `ms` later, unless Drashti is quitting by then. */
  private restartSoon(ms = RESTART_MS, again = false): void {
    this.callOffRestart();
    this.restartTimer = setTimeout(() => {
      this.restartTimer = null;
      if (this.on && !this.worker && !this.quitGoing && !this.closed) this.startServer(again);
    }, ms);
  }

  private callOffRestart(): void {
    if (this.restartTimer) clearTimeout(this.restartTimer);
    this.restartTimer = null;
  }

  /** Tell every device the network is off, stop listening and stop the worker. */
  private stopServer(): Promise<void> {
    this.callOffRestart();
    const worker = this.worker;
    if (!worker) {
      // Why it does not listen is said no more: it is off, or about to start at another port.
      this.serverState = 'off';
      this.message = null;
      return this.stopping ?? Promise.resolve();
    }
    this.worker = null;
    this.saveSeen();
    this.stopping = new Promise<void>((resolve) => {
      const done = () => {
        clearTimeout(timer);
        worker.kill();
        resolve();
      };
      const timer = setTimeout(done, 2000);
      worker.onMessage((m) => {
        if (m.type === 'stopped') done();
      });
      worker.send({ type: 'stop', reason: 'network-off' });
    }).finally(() => {
      this.stopping = null;
    });
    this.serverState = 'off';
    this.message = null;
    this.boundPort = null;
    this.secureClosed();
    this.stopWatchingAddresses();
    this.connected = new Set();
    this.serverChanged();
    return this.stopping;
  }

  private fromWorker(worker: NetworkWorker, m: FromNetworkWorker): void {
    switch (m.type) {
      case 'started':
        if (m.result.ok) {
          this.serverState = 'listening';
          this.boundPort = m.result.port;
          this.message = null;
          this.triedAgain = 0;
          this.watchAddresses();
          this.secureStarted(m.result.secure);
          // Again, in case either changed while it started.
          this.pushDevices();
          worker.send({ type: 'engine', message: this.deps.engine.snapshot() });
          this.deps.log('info', `Network: listening on port ${m.result.port}`);
        } else {
          const wait = START_AGAIN_MS[this.triedAgain++];
          this.serverState = 'failed';
          this.message = m.result.message + (wait === undefined ? '' : START_AGAIN_WORDS);
          this.deps.log('warn', `Network: could not start (${m.result.message})`);
          this.worker = null;
          this.secureClosed();
          worker.kill();
          if (wait !== undefined) this.restartSoon(wait, true);
        }
        this.serverChanged();
        return;
      case 'ask':
        void this.ask(worker, m.id, m.question);
        return;
      case 'gave-up':
        this.undoPairing(m.id);
        return;
      case 'connected': {
        const at = new Date(this.deps.now()).toISOString();
        for (const id of m.deviceIds) if (!this.connected.has(id)) this.noteSeen(id, at);
        for (const id of this.connected)
          if (!m.deviceIds.includes(id)) this.deps.log('info', `Network: ${this.label(id)} disconnected`);
        for (const id of m.deviceIds)
          if (!this.connected.has(id)) this.deps.log('info', `Network: ${this.label(id)} connected`);
        // The operator's Chat section hears only of the chat's people coming and going (review S2).
        const chat = this.deps.chat;
        const came = (id: string) => this.connected.has(id) !== m.deviceIds.includes(id);
        const chatMoved =
          chat !== undefined &&
          [...this.connected, ...m.deviceIds].some((id) => came(id) && chat.isMember(id));
        this.connected = new Set(m.deviceIds);
        this.changed();
        if (chatMoved) this.deps.chatChanged?.();
        return;
      }
      case 'seen':
        this.noteSeen(m.deviceId, new Date(this.deps.now()).toISOString());
        return;
      case 'resync':
        worker.send({ type: 'engine', message: this.deps.engine.snapshot() });
        return;
      case 'secure-started':
        this.secureStarted(m.result);
        this.changed();
        return;
      case 'busy':
        this.deps.notice?.(PAIRED_SEATS_NOTICE);
        return;
      case 'log':
        this.deps.log(m.level, `Network: ${m.message}`);
        return;
      case 'stopped':
        return;
    }
  }

  private async ask(
    worker: NetworkWorker,
    id: number,
    question: Extract<FromNetworkWorker, { type: 'ask' }>['question'],
  ): Promise<void> {
    let answer: unknown;
    try {
      if (question.kind === 'request') {
        const request = question.request;
        if (
          request.op === 'presentation' &&
          (request.args as Record<string, unknown> | null)?.['format'] === 'png'
        )
          answer = await this.presentationPicture(request);
        // A page of the Sabha flow (alpha.23): its PNG, read from the flow's store.
        else if (request.op === 'flow.page') answer = await this.flowPage(request);
        else {
          // A phone's change waits its turn for the library as the window's does; every rule is asked at its turn.
          const channel = OP_CHANNEL[request.op];
          const turn = (channel && this.deps.giveWay?.(channel)) ?? null;
          const done = turn ? await turn : null;
          try {
            const said = this.answer(request);
            answer = request.op === 'presentation' && said.status === 200 ? this.writeOut(said) : said;
          } finally {
            done?.();
          }
        }
      } else if (question.kind === 'pair') answer = this.pairAsked(id, question.code, question.address);
      // No file while Drashti is not let in (Session 54): a preview, a picture, an original, a shared sound.
      else if (!this.letIn()) answer = null;
      else if (question.kind === 'sound') answer = this.deps.reads.sharedSound(question.mediaId);
      else answer = this.deps.reads.mediaSource(question.mediaId);
    } catch (error) {
      this.deps.log('warn', `Network: a request failed (${(error as Error).message})`);
      answer =
        question.kind === 'media' || question.kind === 'sound'
          ? null
          : question.kind === 'pair'
            ? { ok: false, status: 500, message: COULD_NOT }
            : deny(500, COULD_NOT);
    }
    await Promise.resolve();
    worker.send({ type: 'answer', id, answer });
  }

  private writeOut(answer: DeviceAnswer): DeviceAnswer {
    const written = this.writtenOut.get(answer) ?? {
      status: answer.status,
      body: new TextEncoder().encode(JSON.stringify(answer.body)),
    };
    this.writtenOut.set(answer, written);
    return written;
  }

  private pushDevices(): void {
    const devices: DeviceAuth[] = this.deps.devices.list().map((d) => ({
      id: d.id,
      name: d.name,
      kind: d.kind,
      tokenHash: d.tokenHash,
    }));
    // The chat's phones (alpha.23), paired for the day: known by their tokens' hashes as any device is.
    for (const d of this.deps.chat?.devices() ?? [])
      devices.push({ id: d.id, name: d.name, kind: 'chat', tokenHash: d.tokenHash });
    this.worker?.send({ type: 'devices', devices });
  }

  private label(id: string): string {
    const d = this.deps.devices.get(id);
    if (!d && this.deps.chat?.device(id)) return 'a chat phone';
    return d ? `${DEVICE_KIND_LABEL[d.kind]} “${d.name}”` : 'a removed device';
  }

  /** A paired device: in the library, or one of the chat's phones (alpha.23) as a row of its own. */
  private deviceRow(id: string): DeviceRow | null {
    const d = this.deps.devices.get(id);
    if (d) return d;
    const phone: ChatDevice | null = this.deps.chat?.device(id) ?? null;
    return phone
      ? {
          id: phone.id,
          name: phone.name,
          kind: 'chat',
          tokenHash: phone.tokenHash,
          pairedAt: phone.pairedAt,
          lastSeenAt: null,
        }
      : null;
  }

  private noteSeen(id: string, at: string): void {
    this.lastSeen.set(id, at);
    this.unsaved.set(id, at);
    // The operator window hears of it now and then, not on every tap.
    this.seenNotice ??= setTimeout(() => {
      this.seenNotice = null;
      this.changed();
    }, 5000);
  }

  private saveSeen(): void {
    if (this.unsaved.size === 0) return;
    const seen = this.unsaved;
    this.unsaved = new Map();
    const write = this.deps.write ?? ((_key: string, run: () => void) => run());
    // Each batch on its own (a later one never replaces one still waiting).
    write(`devices-seen:${String(++this.seenSaves)}`, () => {
      try {
        this.deps.devices.touch(seen);
      } catch (error) {
        this.deps.log(
          'warn',
          `Network: could not keep when devices were last seen (${(error as Error).message})`,
        );
      }
    });
  }

  // ---- engine messages and hints ------------------------------------------------------------

  broadcast(message: EngineMessage): void {
    if (this.worker && this.serverState === 'listening') this.worker.send({ type: 'engine', message });
  }

  /**
   * Lists the remotes show have changed (playlists, presentations, templates...); with 'presentations', `ids` names
   * those that changed when Drashti can (QA24-PHONE-C: a phone reads again only those of its rows), and only when a
   * phone may read every one of them (alpha.27, the lead's ruling on F1): one it may not read now is never named, and
   * the hint then names none (review3's S2, the ruling's fallback), so a phone lets go of every copy it has. Named
   * without that one, the phone would keep its copy as it was, and its row, back in a playlist, would show it.
   */
  hint(what: NetworkChange, ids?: readonly string[]): void {
    if (this.worker && this.serverState === 'listening')
      this.worker.send({
        type: 'hint',
        what,
        ...(ids?.every((id) => this.phoneMayRead(id)) ? { ids: [...ids] } : {}),
      });
  }

  /**
   * Whether a phone's own read of this presentation would be answered, by the phone rule its request is weighed by
   * (Simple Mode reads none; NET-8's reads where it is in): a hint, which goes to phones only (server.ts), never names
   * one a phone may not read.
   */
  private phoneMayRead(presentationId: string): boolean {
    return 'args' in this.phoneRule('presentation', { presentationId });
  }

  // ---- pairing and devices ------------------------------------------------------------------

  startPairing(rawKind: unknown, rawName: unknown): NetworkResult {
    const kind = kindSchema.safeParse(rawKind);
    if (!kind.success) return { ok: false, message: 'Choose what the device is for.' };
    const given =
      rawName === undefined || rawName === null || rawName === '' ? null : nameSchema.safeParse(rawName);
    if (given && !given.success)
      return { ok: false, message: `A name needs 1 to ${DEVICE_NAME_MAX} characters.` };
    const names = new Set(this.deps.devices.list().map((d) => d.name));
    let name = given?.data ?? '';
    for (let n = 1; name === ''; n++) {
      const candidate = `${DEVICE_KIND_LABEL[kind.data]} ${n}`;
      if (!names.has(candidate)) name = candidate;
    }
    // Never the live Chat QR's code (pair() asks the Chat QR first).
    let code = newPairingCode();
    while (code === this.chatInvite?.code) code = newPairingCode();
    this.pairing = {
      code,
      kind: kind.data,
      name,
      left: timeLeft(PAIRING_CODE_TTL_MS, () => this.deps.now(), this.steady),
      wrong: 0,
    };
    if (this.pairingTimer) clearTimeout(this.pairingTimer);
    this.pairingTimer = setTimeout(() => {
      this.pairingTimer = null;
      this.changed();
    }, PAIRING_CODE_TTL_MS + 50);
    this.deps.log('info', `Network: offering to pair a ${DEVICE_KIND_LABEL[kind.data]} device`);
    this.readySecure();
    this.changed();
    return { ok: true, status: this.status() };
  }

  /**
   * startPairing for the operator's window (alpha.28): when the secure address is still opening (the first Remote or
   * Stage pairing, once), the answer waits for it (milliseconds; SECURE_WAIT_MS at most), so it holds the code at
   * the address the phone is given.
   */
  async startPairingReady(rawKind: unknown, rawName: unknown): Promise<NetworkResult> {
    const offered = this.startPairing(rawKind, rawName);
    if (!offered.ok || (this.secureState !== 'starting' && this.keyAsked === null)) return offered;
    await new Promise<void>((go) => this.secureWaiters.push(go));
    return { ok: true, status: this.status() };
  }

  cancelPairing(): NetworkResult {
    this.pairing = null;
    this.changed();
    return { ok: true, status: this.status() };
  }

  /** pair() for the worker's question `id`, keeping what it made in case the worker gives the question up (858-B). */
  private pairAsked(id: number, code: string, address: string): PairAnswer {
    const offer = this.pairing;
    const paired = this.pair(code, address);
    // The code it used up, if it used one (a chat phone pairs by the Chat QR, which stays).
    if (paired.ok)
      this.pairedFor.set(id, {
        deviceId: paired.device.id,
        offer: this.pairing === null ? offer : null,
        at: this.steady(),
      });
    return paired;
  }

  /**
   * The worker gave up waiting for the answer to its pairing question `id` and told the device "Drashti is busy: try
   * again." (pairsafe27 858-B, the :858 hang): what Main made of it late is undone. The device whose token nobody
   * holds goes, and its code is offered again unless the operator has offered another since, so the device's try
   * again pairs it.
   */
  private undoPairing(id: number): void {
    const made = this.pairedFor.get(id);
    this.pairedFor.delete(id);
    if (!made || this.steady() - made.at > PAIRED_UNDO_MS) return;
    if (made.offer && this.pairing === null) this.pairing = made.offer;
    this.revokeDevice(made.deviceId);
    this.deps.log('info', 'Network: a pairing answered too late was undone');
    this.changed();
  }

  /** The device typed (or its QR code carried) this code: a new device, and its token, once. */
  pair(code: string, address: string): PairAnswer {
    if (!this.letIn()) return { ok: false, status: 503, message: STOPPED_REFUSAL };
    const offer = this.pairing && this.pairing.left() > 0 ? this.pairing : null;
    if (this.chatInvite && this.chatInvite.left() <= 0) this.endChatCode();
    const invite = this.chatInvite;
    const wrong = {
      ok: false as const,
      status: 403,
      message: 'That code is wrong or has expired. Ask the operator for a new one.',
    };
    // The Chat QR (alpha.23): each phone that scans it is paired by itself, as a chat phone for the day.
    if (invite && this.deps.chat && sameCode(code, invite.code)) return this.joinChat(address, invite.joins);
    // An earlier Chat QR's code (a photo of it, yesterday's link): it says so, and is no wrong try (review S4).
    if (!(offer && sameCode(code, offer.code)) && this.endedChatCodes.some((c) => sameCode(code, c)))
      return { ok: false, status: 410, message: CHAT_REFUSAL.ended };
    if (!offer || !sameCode(code, offer.code)) {
      // A wrong code counts against the offered pairing code only (security NET-5, alpha.27). The Chat QR is shown to
      // the whole hall and a lucky guess buys only a chat seat, so wrong tries never end it: a loop of them could
      // otherwise take it from everyone. The network's own limit on wrong codes (limits.ts: 30 a minute from everyone,
      // the right code refused too past it) still bounds guessing either code.
      if (offer) {
        offer.wrong++;
        if (offer.wrong >= WRONG_TRIES) {
          this.pairing = null;
          this.deps.log('warn', 'Network: a pairing code was dropped after too many wrong tries');
          this.changed();
        }
      }
      return wrong;
    }
    this.pairing = null;
    const token = newToken();
    const device: DeviceRow = this.deps.devices.add({
      name: offer.name,
      kind: offer.kind,
      tokenHash: hashToken(token),
    });
    this.deps.log(
      'info',
      `Network: paired ${DEVICE_KIND_LABEL[device.kind]} “${device.name}” from ${address}`,
    );
    this.noteSeen(device.id, new Date(this.deps.now()).toISOString());
    this.pushDevices();
    // A phone found this computer at its new address: Phones no longer says it moved.
    this.saidHere();
    this.changed();
    return {
      ok: true,
      token,
      device: { id: device.id, name: device.name, kind: device.kind, tokenHash: device.tokenHash },
    };
  }

  renameDevice(rawId: unknown, rawName: unknown): NetworkResult {
    const id = idSchema.safeParse(rawId);
    const name = nameSchema.safeParse(rawName);
    if (!name.success) return { ok: false, message: `A name needs 1 to ${DEVICE_NAME_MAX} characters.` };
    if (!id.success || !this.deps.devices.rename(id.data, name.data))
      return { ok: false, message: 'That device is no longer paired.' };
    this.pushDevices();
    this.changed();
    return { ok: true, status: this.status() };
  }

  /** Remove a device: its token stops working, and its connection is cut at once. */
  revokeDevice(rawId: unknown): NetworkResult {
    const id = idSchema.safeParse(rawId);
    if (!id.success) return { ok: false, message: 'That device is no longer paired.' };
    // A chat phone (alpha.23): unpaired by the chat, which tells the network's process (chatDevicesChanged).
    if (this.deps.chat?.device(id.data)) {
      this.deps.chat.forget(id.data);
      this.lastSeen.delete(id.data);
      this.unsaved.delete(id.data);
      this.changed();
      return { ok: true, status: this.status() };
    }
    const label = this.label(id.data);
    const device = this.deps.devices.get(id.data);
    if (!device || !this.deps.devices.remove(id.data))
      return { ok: false, message: 'That device is no longer paired.' };
    this.lastSeen.delete(id.data);
    this.unsaved.delete(id.data);
    this.deps.log('info', `Network: removed ${label}`);
    this.pushDevices();
    // Out of the chat too (alpha.23).
    this.deps.chat?.forget(id.data);
    this.changed();
    return { ok: true, status: this.status() };
  }

  // ---- what devices ask for ------------------------------------------------------------------

  /**
   * Every request's checks: Drashti let in, the device still paired, its kind, Simple Mode's lock (in the window's
   * words), and in Simple Mode what a phone may ask for there (Session 55: only what its window does, in the phone's
   * words), each before anything runs.
   * A library operation spends a rate-limit token here. Call this only once per library request.
   */
  private checked(
    request: DeviceRequest,
  ): { device: DeviceRow; args: Record<string, unknown>; who: string } | DeviceAnswer {
    if (!this.letIn()) return deny(503, STOPPED_REFUSAL);
    const device = this.deviceRow(request.deviceId);
    if (!device) return deny(401, 'This device was removed in Drashti. Pair it again.');
    if (!isDeviceOp(request.op) || !deviceMay(device.kind, request.op))
      return deny(403, `A ${DEVICE_KIND_LABEL[device.kind]} device cannot do this.`);
    let args = (request.args ?? {}) as Record<string, unknown>;
    // A phone (alpha.23, QA23-PHONE-1): what it may ask for in this mode, and a command's deck checks, first.
    if (device.kind === 'remote') {
      const phone = this.phoneRule(request.op, args);
      if ('refused' in phone) return deny(phone.status ?? 403, phone.refused);
      args = phone.args;
    }
    if (this.desktop && !this.desktop.admitLibraryChange(request.op, device.id))
      return deny(429, 'Too many changes at once: wait a moment, then try again.');
    const channel = OP_CHANNEL[request.op];
    // A bounded window request with the phone's arguments as the window's would carry them (Part 9), else none.
    if (channel && this.deps.refused(channel, WINDOW_ARGS[request.op]?.(args)))
      return deny(403, this.deps.refusal?.() ?? SIMPLE_MODE_REFUSAL);
    const simple = this.deps.simple?.() ?? null;
    if (simple && !phoneMayInSimpleMode(request.op, args, simple)) return deny(403, simple.refusal());
    return { device, args, who: `${DEVICE_KIND_LABEL[device.kind]} “${device.name}”` };
  }

  /**
   * A phone's request as the phone rule weighs it (alpha.23, QA23-PHONE-1, shared/phones/phone-rule.ts): why not, in its
   * group's words; or the arguments it runs with. Simple Mode (any Simple Mode, deps.simple) lets it read what is live
   * only; Pro Mode lets it read its playlists and put up a PowerPoint or a PDF from one, a row of it or a slide of it,
   * step inside the one live (Next, Previous and Back say which: the engine's `within`, whatever a phone sent) and
   * clear its slide (the owner's Q7).
   */
  private phoneRule(
    op: DeviceOp,
    args: Record<string, unknown>,
  ): { refused: string; status?: 404 } | { args: Record<string, unknown> } {
    const refused = phoneOpRefusal(op, (this.deps.simple?.() ?? null) !== null);
    if (refused !== null) return { refused };
    // A presentation's slides as JSON only: never a picture of a deck's click (Save picture, Q8).
    if (op === 'presentation' && args['format'] !== undefined) return { refused: PHONE_REFUSAL.media };
    // Reads follow the rule its commands follow (security NET-8, alpha.27): a playlist's rows only of an active
    // playlist; a presentation only when an active playlist lists it, or while it is live (the hall sees it, and the
    // phone's Show tab follows what is live). Anything else is answered as not there, before it is read.
    if (op === 'items' || op === 'presentation') {
      const lists = this.deps.phoneLists;
      const id = args[op === 'items' ? 'playlistId' : 'presentationId'];
      const listed =
        typeof id === 'string' &&
        (op === 'items'
          ? lists?.activePlaylist(id) === true
          : this.deps.engine.state().live.presentationId === id || lists?.plays(id) === true);
      if (!listed)
        return {
          refused: op === 'items' ? 'There is no such playlist.' : 'There is no such presentation.',
          status: 404,
        };
    }
    if (op !== 'command') return { args };
    const parsed = parseEngineCommand(args);
    // Not a command: command() says why, as before.
    if (!parsed.ok) return { args };
    const command = parsed.command;
    const never = phoneCommandRefusal(command.type);
    if (never !== null) return { refused: never };
    const lists = this.deps.phoneLists;
    const notDeck = { refused: PHONE_REFUSAL.notDeck };
    // A timer shown alone in the slide's place, the deck staying live (the review's MUST-2): a phone's deck command
    // would cover it or take it off. Timers are the computer's.
    if (this.deps.engine.state().layers.slide?.timer) return { refused: PHONE_REFUSAL.computer };
    switch (command.type) {
      case 'playItem': {
        const row = lists?.activePlaylist(command.playlistId)
          ? this.deps.reads.items(command.playlistId).find((item) => item.id === command.itemId)
          : undefined;
        return row?.kind === 'presentation' && this.isDeck(row.presentationId) ? { args } : notDeck;
      }
      case 'goLive': {
        const from = command.playlist ?? undefined;
        return lists &&
          this.isDeck(command.presentationId) &&
          (from === undefined || lists.activePlaylist(from.playlistId)) &&
          lists.plays(command.presentationId, from)
          ? { args }
          : notDeck;
      }
      case 'next':
      case 'previous':
      case 'back':
      case 'clearLayer': {
        // Clear slide (the owner's Q7): the slide layer alone, never the background, the sound or the rest.
        if (command.type === 'clearLayer' && command.layer !== 'slide')
          return { refused: PHONE_REFUSAL.computer };
        const live = this.deps.engine.state().live.presentationId;
        if (live === null || !this.isDeck(live)) return { refused: PHONE_REFUSAL.noDeck };
        return command.type === 'clearLayer' ? { args } : { args: { ...args, within: live } };
      }
      default:
        return notDeck;
    }
  }

  /** A PowerPoint or a PDF a phone may put up (shared/phones/phone-decks.ts): never a passage or Repeat Slides, by id too. */
  private isDeck(presentationId: string): boolean {
    if (isPassageId(presentationId) || isRepeatId(presentationId)) return false;
    const lists = this.deps.phoneLists;
    return lists?.decks
      ? lists.decks([presentationId]).has(presentationId)
      : isPhoneDeck(this.deps.reads.presentation(presentationId));
  }

  /** A playlist's rows as a phone lists them (QA23-PHONE-1): each presentation's marked, in one read where it can be. */
  private phoneRows(items: PlaylistItemInfo[]): PlaylistItemInfo[] {
    const ids = items.flatMap((item) => (item.kind === 'presentation' ? [item.presentationId] : []));
    const decks = this.deps.phoneLists?.decks?.(ids);
    return items.map((item) =>
      item.kind === 'presentation'
        ? {
            ...item,
            phonePlays:
              item.presentationName !== null &&
              (decks ? decks.has(item.presentationId) : this.isDeck(item.presentationId)),
          }
        : item,
    );
  }

  /** A page of the Sabha flow (alpha.23) for a phone: checked as every request is, then read from the flow's store. */
  async flowPage(request: DeviceRequest): Promise<DeviceAnswer> {
    const checked = this.checked(request);
    if ('status' in checked) return checked;
    if (request.op !== 'flow.page') return deny(400, 'Ask for a page of the Sabha flow by its number.');
    // In Simple Mode too, whatever Simple Mode Features has (QA23-PHONE-1, the owner's Q3 "Always"; until then only
    // while Sabha flow was chosen there, as in Simple Mode's window, which is unchanged).
    return flowPageAnswer(this.deps.flow, checked.args);
  }

  async presentationPicture(request: DeviceRequest): Promise<DeviceAnswer> {
    const checked = this.checked(request);
    if ('status' in checked) return checked;
    const { device, args } = checked;
    const id = idSchema.safeParse(args['presentationId']);
    const slideId = idSchema.safeParse(args['slideId']);
    const rawClick = args['click'];
    const click = typeof rawClick === 'string' && /^\d{1,4}$/u.test(rawClick) ? Number(rawClick) : -1;
    if (
      request.op !== 'presentation' ||
      args['format'] !== 'png' ||
      !id.success ||
      !slideId.success ||
      click < 0
    )
      return deny(400, 'Choose a slide and a click to save.');
    if (!this.slideSaves.take(device.id))
      return deny(429, 'Too many pictures at once. Wait a moment, then try again.');
    const doc = this.deps.reads.presentation(id.data);
    const stored = doc?.groups
      .flatMap((group) => group.slides)
      .find((slide) => slide.id === slideId.data || slide.slide.id === slideId.data)?.slide;
    const read = () => this.deps.engine.state();
    const up = read().layers.slide;
    const original = up?.presentationId === id.data && stored?.id === up.slide.id ? up.slide : stored;
    if (!original || !nativeDeckMotion(original.deck) || click >= stepCount(original.deck))
      return deny(404, 'That slide or click is no longer available. Open the deck again.');
    const afterStream = 'Try again after streaming or recording stops to save this click.';
    const afterMotion = 'Try again when the screens are still to save this click.';
    const inAMoment = 'Try saving this click again in a moment.';
    const fallback = (retry: string) => {
      const picture = deckSlideAt(original, 0).elements.find(
        (element) => element.kind === 'image' && !element.hidden,
      );
      return picture?.kind === 'image'
        ? ok({ mediaId: picture.mediaId, message: `This is a picture from the slide. ${retry}` })
        : deny(409, `This slide couldn’t be saved now. ${retry}`);
    };
    const onAir = () => this.deps.onAir?.() === true;
    if (onAir()) return fallback(afterStream);
    if (!this.deps.nativeSlidePicture || this.savingSlide) return fallback(inAMoment);
    const now = () => this.deps.now();
    // Keep the whole quiet window clear of scheduled changes, including the network's PNG encode.
    let endsAt = -Infinity;
    const captureEndsAt = () => endsAt - PNG_MARGIN_MS;
    const screensStill = () => {
      const at = now();
      const screens = read();
      return slidePictureReadyAt(screens, at) <= at && nextScheduledChange(screens, at) > endsAt;
    };
    const current = () =>
      now() < captureEndsAt() && !('status' in this.checked(request)) && !onAir() && screensStill();
    this.savingSlide = true;
    const stop = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const ends = await waitForSlidePicture(read, now);
      if (ends !== null) endsAt = ends;
      if (ends === null || !current()) {
        const guard = this.checked(request);
        return 'status' in guard ? guard : fallback(onAir() ? afterStream : afterMotion);
      }
      timer = setTimeout(
        () => {
          stop.abort();
        },
        Math.max(0, captureEndsAt() - now()),
      );
      const { deck: _deck, ...slide } = deckSlideAt(original, click);
      const all = read().pictures;
      const looks: EngineState['pictures'] = {};
      for (const element of slide.elements) {
        if (element.kind !== 'image') continue;
        const look = all[element.mediaId];
        if (look) looks[element.mediaId] = look;
      }
      const picture = await this.deps.nativeSlidePicture(slide, looks, current, stop.signal);
      const guard = this.checked(request);
      if ('status' in guard) return guard;
      // Its pixels as captured: the network's process makes the PNG (C6's review, MEDIUM 1).
      if (picture && current()) return ok({ picture });
      return fallback(onAir() ? afterStream : screensStill() ? inAMoment : afterMotion);
    } finally {
      clearTimeout(timer);
      this.savingSlide = false;
    }
  }

  /**
   * An explicitly allowed OSC sender uses these same show actions, independent of Phones being on; so may another
   * caller of Main's own (x28: a paired controller), named in the log as `who`.
   */
  runShowAction(action: OscAction, who = 'OSC sender'): DeviceAnswer {
    if (!this.letIn()) return deny(503, STOPPED_REFUSAL);
    const args = action.args as Record<string, unknown>;
    if (this.deps.refused(IPC.engine.command, [args]))
      return deny(403, this.deps.refusal?.() ?? SIMPLE_MODE_REFUSAL);
    const simple = this.deps.simple?.() ?? null;
    if (simple && !phoneMayInSimpleMode(action.op, args, simple)) return deny(403, simple.refusal());
    switch (action.op) {
      case 'command':
        return this.command(args, who);
      case 'message.show':
        return this.showMessage(args, who);
      case 'message.hide': {
        const parsed = hideSchema.safeParse(args);
        return parsed.success
          ? this.run(
              { type: 'hideMessage', messageId: messageItemId(parsed.data.templateId) },
              who,
              'took a message off',
            )
          : deny(400, 'Which message?');
      }
      default:
        return deny(403, 'OSC cannot do that.');
    }
  }

  answer(request: DeviceRequest): DeviceAnswer {
    const checked = this.checked(request);
    if ('status' in checked) return checked;
    const { device, args, who } = checked;
    switch (request.op) {
      case 'status':
        return ok({ status: summary(this.deps.engine.state()) });
      case 'stage': {
        const stage = this.deps.reads.stage();
        return ok({
          languages: stage.languages,
          groupId: stage.groupId,
          clock: this.deps.reads.clockStyle(),
          // A layout's audience picture box (Session 51): the hall as this computer's stage screens draw it, said
          // off while this computer's Audience is off (the switch a Remote is told of).
          hall: hallPicture(this.deps.reads.hallGroups(), this.deps.reads.switches().audience),
        });
      }
      case 'hall': {
        // The desktop's open playlist and the Simple Mode explanation.
        const simple = this.deps.simple?.() ?? null;
        return ok({
          groupId: this.deps.reads.hall().groupId,
          clock: this.deps.reads.clockStyle(),
          switches: this.deps.reads.switches(),
          // The stage screens' group (Session 54): a Remote runs the timers of its layout in the live Look.
          stageGroupId: this.deps.reads.stage().groupId,
          simple: simple
            ? {
                playlistId: simple.playlistId,
                words: simple.refusal(),
                features: [...(this.deps.simpleFeatures?.() ?? [])],
              }
            : null,
        });
      }
      case 'shastra.texts':
        return ok({ texts: this.deps.reads.shastraTexts() });
      case 'shastra': {
        const reference = referenceInputSchema.safeParse(args['reference']);
        if (!reference.success) return deny(400, 'Send a reference, for example {"reference": "SD 14"}.');
        const found = this.deps.reads.passage(reference.data);
        if (!found.ok) return deny(404, found.message);
        const shown = this.run(
          { type: 'goLive', presentationId: found.passage.passageId, slideIndex: 0 },
          who,
          `put up ${found.passage.reference}`,
        );
        return shown.status === 200
          ? ok({ ...(shown.body as object), reference: found.passage.reference })
          : shown;
      }
      case 'music.play': {
        const playlistId = args['playlistId'] ?? null;
        const play = musicPlaySchema.safeParse({ playlistId, index: args['index'] });
        if (!play.success) return deny(400, 'Which audio playlist?');
        // A phone's own Play says playOn (alpha.20): no track asked, so a playlist stopped part-way plays on from its
        // track, as the window's Play does. Without it, the API as api.md says: from the track named, or the first.
        const playOn = args['playOn'] === true;
        const played = this.deps.playMusic(
          who,
          play.data.playlistId,
          play.data.index ?? (playOn ? undefined : 0),
        );
        return played.ok ? ok({ playing: true }) : deny(409, played.message);
      }
      case 'music.audio':
      case 'music.new':
      case 'music.rename':
      case 'music.remove':
      case 'music.restore':
      case 'music.options':
      case 'music.addTracks':
      case 'music.moveTrack':
      case 'music.removeTrack':
      case 'music.restoreTrack':
      case 'music.stepsAside':
        if (!this.deps.audio) return deny(404, 'Drashti cannot change Audio from a phone here.');
        if (request.op !== 'music.audio' && !this.audioChanges.take(device.id))
          return deny(429, 'Too many changes at once: wait a moment, then try again.');
        return audioAnswer(request.op, args, this.deps.audio);
      case 'playlists':
        return ok({ playlists: this.deps.reads.playlists() });
      case 'items': {
        const id = idSchema.safeParse(args['playlistId']);
        if (!id.success) return deny(404, 'There is no such playlist.');
        const items = this.deps.reads.items(id.data);
        // A phone's (QA23-PHONE-1): its PowerPoint and PDF rows marked, the only ones it may put up.
        return ok({ items: device.kind === 'remote' ? this.phoneRows(items) : items });
      }
      case 'presentation': {
        const id = idSchema.safeParse(args['presentationId']);
        const doc = id.success ? this.deps.reads.presentation(id.data) : null;
        if (!doc) return deny(404, 'There is no such presentation.');
        const made = this.presentationAnswers.get(doc);
        if (made) return made;
        const answer = ok({
          presentation: {
            ...doc,
            groups: doc.groups.map((group) => ({
              ...group,
              slides: group.slides.map((item) => ({
                ...item,
                slide: playbackTranslationSlide(item.slide),
              })),
            })),
          },
        });
        this.presentationAnswers.set(doc, answer);
        return answer;
      }
      case 'presentations': {
        const offset = wholeNumber(args['offset'], 0, 0, 1_000_000);
        const limit = wholeNumber(args['limit'], REMOTE_LIBRARY_PAGE, 1, REMOTE_LIBRARY_MAX);
        const page: RemoteLibraryPage = { ...this.deps.reads.library(offset, limit), offset };
        return ok({ ...page });
      }
      case 'search': {
        const query = typeof args['query'] === 'string' ? cutText(args['query'].trim(), 200) : '';
        return ok({ ...this.deps.reads.search(query) });
      }
      case 'messages':
        return ok({ messages: this.deps.reads.messages() });
      case 'timers':
        return ok({ timers: this.deps.engine.state().timers });
      case 'command':
        return this.command(args, who);
      case 'message.show':
        return this.showMessage(args, who);
      case 'message.hide': {
        const parsed = hideSchema.safeParse(args);
        if (!parsed.success) return deny(400, 'Which message?');
        return this.run(
          { type: 'hideMessage', messageId: messageItemId(parsed.data.templateId) },
          who,
          'took a message off',
        );
      }
      case 'keys':
      case 'media':
      case 'media.show':
      case 'lowerThirds':
      case 'lowerThird.show':
      case 'music':
      case 'repeat.start':
        return mirrorAnswer(request.op, args, this.deps.mirror, (command, did) =>
          this.run(command, who, did),
        );
      case 'screens':
      case 'screens.addGroup':
      case 'screens.renameGroup':
      case 'screens.groupRole':
      case 'screens.deleteGroup':
      case 'screens.useDisplay':
      case 'screens.change':
      case 'screens.displayJob':
      case 'screens.remove':
      case 'screens.keep':
      case 'screens.goBack':
      case 'screens.identify':
      case 'switch':
      case 'inputs':
      case 'input.add':
      case 'input.change':
      case 'input.remove':
      case 'library.new':
      case 'library.remove':
      case 'library.restore':
      case 'playlist.new':
      case 'playlist.rename':
      case 'playlist.remove':
      case 'playlist.restore':
      case 'playlist.add':
      case 'playlist.move':
      case 'playlist.removeItems':
      case 'playlist.restoreItems':
      case 'midi':
      case 'midi.device':
      case 'midi.forget':
      case 'midi.learn':
      case 'stage.layouts':
      case 'stage.layout':
        return this.desktop
          ? this.desktop.answer(request.op, args, device, who)
          : deny(404, 'Drashti cannot set that up from a phone here.');
      case 'wallpapers':
      case 'wallpaper.choose':
      case 'wallpaper.rename':
      case 'wallpaper.remove':
      case 'wallpaper.restore':
      case 'quickBar':
      case 'quickBar.set':
      case 'media.look':
      case 'media.setLook':
      case 'media.rename':
      case 'presentation.rename':
      case 'playlist.whenEnds':
        return this.phone
          ? this.phone.answer(request.op, args, device, who)
          : deny(404, 'Drashti cannot do that from a phone here.');
      // The chat (alpha.23): its rules are the chat's own (main/chat/chat-service.ts); nothing of it is logged here.
      case 'chat':
      case 'chat.name':
      case 'chat.send':
      case 'chat.delete':
        return this.chatAnswer(device, request.op, args);
      // Session 54: the playlists shared with phones, read-only.
      case 'shared':
        return ok({ playlists: this.deps.files?.shared() ?? [] });
      case 'shared.items': {
        const id = idSchema.safeParse(args['playlistId']);
        const items = id.success ? (this.deps.files?.sharedItems(id.data) ?? null) : null;
        return items ? ok({ items }) : deny(404, 'That playlist is not shared with phones.');
      }
      // Sabha flow (alpha.23): read only, as the window's flow:get answers it; a page is answered apart (flowPage).
      case 'flow':
        // In Simple Mode too (the owner's Q3), as flowPage.
        return flowAnswer(this.deps.flow);
      case 'flow.page':
        return deny(400, 'A page of the Sabha flow comes as a picture of its own: ask for it by its number.');
      case 'me':
      case 'state':
      case 'preview':
      case 'uploads':
      case 'upload':
      case 'upload.status':
      case 'upload.piece':
      case 'upload.cancel':
      case 'media.picture':
      case 'media.original':
      case 'media.live':
        return deny(400, 'The network server answers that itself.');
    }
  }

  private run(command: EngineCommand, who: string, did: string): DeviceAnswer {
    // In Simple Mode, a command its window does not send: refused before the engine hears it, as the engine refuses.
    const refused = this.simpleRefusal(command);
    if (refused !== null) return { status: 403, body: { ok: false, error: 'forbidden', message: refused } };
    const result = this.deps.engine.dispatch(command);
    if (!result.ok)
      return {
        status: result.error === 'invalid-command' ? 400 : result.error === 'forbidden' ? 403 : 409,
        body: result,
      };
    this.deps.log('info', `Network: ${who} ${did}`);
    return ok({ changed: result.changed, rev: result.rev });
  }

  /**
   * Why Simple Mode refuses a phone this engine command (null: it may send it; Session 55, the owner's answer of 30 Oct
   * 2026): in the window's own words when the engine refuses the window it too (shared/controls/mode.ts simpleModeRefuses),
   * else in the phone's.
   */
  private simpleRefusal(command: EngineCommand): string | null {
    const simple = this.deps.simple?.() ?? null;
    if (simple === null) return null;
    const state = this.deps.engine.state();
    if (phoneCommandInSimpleMode(command, simple, state)) return null;
    return simpleModeRefuses(command, state)
      ? (this.deps.refusal?.() ?? SIMPLE_MODE_REFUSAL)
      : simple.refusal();
  }

  private command(args: Record<string, unknown>, who: string): DeviceAnswer {
    const parsed = parseEngineCommand(args);
    if (!parsed.ok) return deny(400, parsed.message);
    const type = parsed.command.type;
    if (!(REMOTE_COMMANDS as readonly string[]).includes(type))
      return deny(403, 'A Remote device cannot do that.');
    // The box's layout (alpha.28, P10) is setPipLayout's to choose, which no Remote sends: nor by showPip (alpha.28
    // security review). Without one, the box comes up in the layout the computer has chosen.
    if (parsed.command.type === 'showPip' && parsed.command.layoutId !== undefined)
      return deny(403, 'A Remote device cannot do that.');
    return this.run(parsed.command, who, type);
  }

  private showMessage(args: Record<string, unknown>, who: string): DeviceAnswer {
    const parsed = showSchema.safeParse(args);
    if (!parsed.success) return deny(400, 'Which message, with what in its fields?');
    const template = this.deps.reads.messages().find((t) => t.id === parsed.data.templateId);
    if (!template) return deny(404, 'There is no such message template.');
    const timers = this.deps.engine.state().timers;
    const filled = fillMessage(
      template,
      // In one form, NFC (Sessions 31–36, I18N-6).
      nfcDeep(parsed.data.values ?? {}),
      (id) => timers.find((t) => t.id === id)?.name ?? 'timer',
    );
    if (!filled.message) return deny(400, `Fill in ${filled.missing.map((n) => `{${n}}`).join(', ')} first.`);
    return this.run({ type: 'showMessage', message: filled.message }, who, 'showed a message');
  }

  /**
   * Drashti's quit goes ahead (before-quit, the owner's 11 Dec 23:53): the worker is stopped by the quit itself
   * (close, at will-quit). Until then one that stops is no problem and never started again, nor one waiting to be.
   */
  quitting(): void {
    this.quitGoing = true;
    // One waiting to start again counts as stopped in the quit: started if the quit is called off.
    if (this.restartTimer) this.stoppedInQuit = true;
    this.callOffRestart();
  }

  /** The quit was called off (a window kept open): a worker that stopped meanwhile starts again; one running is left. */
  cancelQuitting(): void {
    this.quitGoing = false;
    if (!this.closed) this.serverChanged();
    if (this.closed || !this.stoppedInQuit) return;
    this.stoppedInQuit = false;
    if (this.on && !this.worker) this.startServer();
  }

  /** At quit: let the devices know, and keep when they were last seen. */
  close(): Promise<void> {
    this.closed = true;
    this.callOffRestart();
    if (this.seenWriter) clearInterval(this.seenWriter);
    if (this.pairingTimer) clearTimeout(this.pairingTimer);
    if (this.chatInviteTimer) clearTimeout(this.chatInviteTimer);
    if (this.seenNotice) clearTimeout(this.seenNotice);
    this.saveSeen();
    return this.stopServer();
  }

  // ---- the chat (alpha.23, QA23-CHAT-1) ----------------------------------------------------------------------------

  /** The chat's clock: the day, the Chat QR's 10 minutes and the joins' limits, all on one (round 5, T-S1). */
  private chatNow(): number {
    return this.deps.chatNow?.() ?? this.deps.now();
  }

  private chatAnswer(
    device: DeviceRow,
    op: 'chat' | 'chat.name' | 'chat.send' | 'chat.delete',
    args: unknown,
  ): DeviceAnswer {
    const chat = this.deps.chat;
    if (!chat) return deny(404, 'Drashti has no chat here.');
    const who = { id: device.id, kind: device.kind };
    if (op === 'chat.delete') {
      const deleted = chat.deleteOwn(who, args);
      return deleted.ok ? ok({}) : deny(deleted.status, deleted.message);
    }
    const answer =
      op === 'chat'
        ? chat.read(who, args)
        : op === 'chat.name'
          ? chat.setName(who, args)
          : chat.send(who, args);
    if (!answer.ok) return deny(answer.status, answer.message);
    return 'message' in answer ? ok({ message: answer.message }) : ok({ chat: answer.chat });
  }

  /**
   * A phone scanned the Chat QR: a new chat phone, paired for the day, and its token, once. At most a couple from one
   * address by one Chat QR, and a few phones at once, then one a second (review M2): one phone can never pair a crowd.
   */
  private joinChat(address: string, joins: Map<string, number>): PairAnswer {
    const chat = this.deps.chat;
    if (!chat) return { ok: false, status: 404, message: 'Drashti has no chat here.' };
    const from = joins.get(address) ?? 0;
    if (from >= CHAT_JOINS_PER_ADDRESS) return { ok: false, status: 429, message: CHAT_REFUSAL.joinTooMany };
    if (!this.chatJoins.take('all')) return { ok: false, status: 429, message: CHAT_REFUSAL.joinTooFast };
    joins.set(address, from + 1);
    const token = newToken();
    const phone = chat.addDevice(hashToken(token));
    if (!phone) return { ok: false, status: 409, message: CHAT_REFUSAL.full };
    this.deps.log('info', `Network: paired a chat phone from ${address}`);
    this.pushDevices();
    this.saidHere();
    this.changed();
    return {
      ok: true,
      token,
      device: { id: phone.id, name: phone.name, kind: 'chat', tokenHash: phone.tokenHash },
    };
  }

  /** Show the Chat QR: a new code, for CHAT_INVITE_TTL_MS; each phone that scans it is paired by itself. */
  startChatInvite(): NetworkResult {
    if (!this.deps.chat) return { ok: false, message: 'Drashti has no chat here.' };
    let code = newPairingCode();
    while (code === this.pairing?.code || this.endedChatCodes.includes(code)) code = newPairingCode();
    if (this.chatInvite) this.endChatCode();
    this.chatInvite = {
      code,
      left: timeLeft(CHAT_INVITE_TTL_MS, () => this.chatNow(), this.steady),
      joins: new Map(),
    };
    if (this.chatInviteTimer) clearTimeout(this.chatInviteTimer);
    this.chatInviteTimer = setTimeout(() => {
      this.chatInviteTimer = null;
      this.changed();
      this.deps.chatChanged?.();
    }, CHAT_INVITE_TTL_MS + 50);
    this.chatInviteTimer.unref();
    this.deps.log('info', 'Network: showing the Chat QR');
    this.changed();
    this.deps.chatChanged?.();
    return { ok: true, status: this.status() };
  }

  /** The Chat QR's code ended (stopped, or its time up; never by wrong codes): kept to say so (the day's last few). */
  private endChatCode(): void {
    if (this.chatInvite) this.endedChatCodes = [...this.endedChatCodes, this.chatInvite.code].slice(-20);
    this.chatInvite = null;
  }

  endChatInvite(): NetworkResult {
    this.endChatCode();
    if (this.chatInviteTimer) clearTimeout(this.chatInviteTimer);
    this.chatInviteTimer = null;
    this.changed();
    this.deps.chatChanged?.();
    return { ok: true, status: this.status() };
  }

  /** A chat event for the phones in the chat (the network's process sends it to those that follow it). */
  chatEvent(event: ChatEvent): void {
    if (this.worker && this.serverState === 'listening') this.worker.send({ type: 'chat', event });
  }

  /** The chat's phones changed (one removed, a new day): the network's process hears at once, and cuts any gone. */
  chatDevicesChanged(): void {
    this.pushDevices();
  }

  /** What the operator's Chat section reads. */
  chatView(): ChatOperatorView {
    const status = this.status();
    const chat = this.deps.chat;
    const state = chat?.state() ?? { day: '', messages: [], people: [] };
    const kindOf = (id: string) => {
      const d = this.deps.devices.get(id);
      return d ? d.kind : null;
    };
    return {
      ...state,
      members: chat?.members(kindOf, this.connected) ?? [],
      invite: status.chatInvite ?? null,
      reachable: status.state === 'listening',
    };
  }

  /**
   * The operator's Remove in the Chat section: out of the chat at once. A chat phone is unpaired; a Remote is unpaired
   * as Phones and tablets' Remove does, so only where that may (Pro Mode).
   */
  removeChatPerson(rawId: unknown): ChatResult {
    const chat = this.deps.chat;
    const id = idSchema.safeParse(rawId);
    if (!chat || !id.success) return { ok: false, message: CHAT_REFUSAL.gone };
    if (chat.device(id.data)) {
      chat.forget(id.data);
      this.changed();
      return { ok: true, view: this.chatView() };
    }
    if (this.deps.devices.get(id.data)) {
      if (this.deps.refused(IPC.network.revokeDevice))
        return { ok: false, message: this.deps.refusal?.() ?? SIMPLE_MODE_REFUSAL };
      const removed = this.revokeDevice(id.data);
      return removed.ok ? { ok: true, view: this.chatView() } : { ok: false, message: CHAT_REFUSAL.gone };
    }
    return chat.forget(id.data)
      ? { ok: true, view: this.chatView() }
      : { ok: false, message: CHAT_REFUSAL.gone };
  }

  /**
   * The operator's Remove all chat phones (O4 NET-10 C, Pro Mode's): every chat phone of today unpaired and cut off at
   * once. A Remote, the day's messages and the Chat QR stay: a phone scans it again to rejoin.
   */
  removeChatPhones(): ChatResult {
    const chat = this.deps.chat;
    if (!chat) return { ok: false, message: 'Drashti has no chat here.' };
    chat.forgetPhones();
    return { ok: true, view: this.chatView() };
  }

  /** The performance check: a paired device and its token, without the pairing dance. */
  pairForCheck(kind: DeviceKind, name: string): { id: string; token: string } {
    const token = newToken();
    const device = this.deps.devices.add({ name, kind, tokenHash: hashToken(token) });
    this.pushDevices();
    return { id: device.id, token };
  }
}

/** What the API's status says: where the show is, in short. */
export function summary(state: EngineState): Record<string, unknown> {
  const slide = state.layers.slide;
  return {
    live: {
      presentationId: state.live.presentationId,
      slideIndex: state.live.slideIndex,
      ...(state.live.goneAt === undefined ? {} : { goneAt: state.live.goneAt }),
      slideCount: state.live.slideCount,
      playlist: state.live.playlist,
      onScreen: slide !== null,
    },
    blackout: state.blackout,
    // The Wallpaper up (Session 55, Part 13, in the Logo's place).
    wallpaper: state.wallpaper,
    canPutBack: state.canPutBack,
    next: state.next
      ? state.next.kind === 'slide'
        ? { kind: 'slide', presentationId: state.next.presentationId, slideIndex: state.next.slideIndex }
        : // A picture, video or sound item, or a video input's (Session 51): which, by its kind.
          { kind: state.next.kind, itemId: state.next.itemId, label: state.next.label }
      : null,
    messages: state.layers.messages.map((m) => ({ id: m.id, text: m.text })),
    timers: state.timers.map((t) => ({
      id: t.id,
      name: t.name,
      kind: t.kind,
      running: t.startedAt !== null,
    })),
    stageMessage: state.stageMessage !== null,
    // Repeat Slides going round (Session 26d), or null.
    repeating: state.repeat ? { playlistId: state.repeat.playlistId, name: state.repeat.name } : null,
  };
}
