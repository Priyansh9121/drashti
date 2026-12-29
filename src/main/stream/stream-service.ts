import { StreamCompletion30 } from './recording/stream-completion';
import {
  type BrowserWindow,
  dialog,
  MessageChannelMain,
  type MessagePortMain,
  type WebContents,
  type WebFrameMain,
} from 'electron';
import { randomUUID } from 'node:crypto';
import { rename, writeFile } from 'node:fs/promises';
import { basename } from 'node:path';
import type { EventChannel, EventContract } from '../../shared/bridge/ipc';
import { IPC } from '../../shared/bridge/ipc';
import type {
  CameraState,
  ProgramContext,
  ProgramInputs,
  RecordingKind,
  SoundState,
  StreamLayout,
  StreamProfile,
  StreamProfileInput,
  StreamProfiles,
  StreamProfilesResult,
  StreamResult,
  StreamStatus,
} from '../../shared/stream/stream';
import { placeName, STREAM_PRESETS } from '../../shared/stream/stream';
import {
  deviceChoiceSchema,
  keyInAddress,
  streamKeySchema,
  streamLayoutSchema,
  streamProfileInputSchema,
  streamUrlSchema,
} from '../../shared/stream/stream-schema';
import { z } from 'zod';
import type { ScreenRepo } from '../db/show/screens';
import type { SettingsRepo } from '../db/base/settings';
import type { StreamProfileRepo } from '../db/show/stream-profiles';
import { KEYS_KEPT_SETTING, NO_SECURE_STORAGE, type StreamKeyStore } from './key-store';
import { safeAddress } from './redact';
import type { StreamWorker } from './stream-worker';
import { MAC_AUTHORITIES, streamAuthorities } from './tls';
import { renameThroughLock } from '../files/state-file';
import { pageAlive } from '../windows/send';
import { DRAIN_MS, type ToStreamWorker, type WorkerStatus } from './worker/protocol';
import { NO_SOUND_MS, type NoSound, NoSoundWatch } from './sound/no-sound';
import { bytesPerHourAt, freeBytesOf, recordingWarning } from './recording/recording-drive';
import { type SoundQuit, SoundRecording } from './sound/sound-recording';
import { heardFrom, PictureWatch } from './recording/picture-watch';
import { RestartCap } from './restart-cap';
import { QUIT_STREAM_MS, type StreamQuitEnd } from './quit-hold';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { stoppedWhen } from '../../shared/library/recovery';
import { fileStamp } from '../../shared/words/format';
import { parsePlain } from '../../shared/words/plain-parse';
import type { ClockStyle } from '../../shared/words/format';
import { SPEECH_RATE } from '../../shared/captions/speech';

/*
 * The stream (PLAN.md 4.2), as the main process keeps it: the profiles and
 * their keys, the layout, the Program window (open only while something
 * needs it: the operator's preview, going live or recording), and what the
 * stream's page reports about its camera and sound input.
 */

export type MediaAccess = 'not-determined' | 'granted' | 'denied' | 'restricted' | 'unknown';
type MediaKind = 'camera' | 'microphone';

export interface StreamServiceDeps {
  /** How Main writes the time (Sessions 31–36, I18N-8), for the stream page's clocks. */
  clockStyle?(): ClockStyle;
  /**
   * Whether the stream's page skips its warm-up (Session 58, WU-1): `{ noGpu: true }` where Chromium draws without a
   * graphics chip, as Main decides for the outputs (outputs/warm-up/warm-up-choice.ts); `{ warmedHere: true }` once a hall
   * screen here has drawn its warm-up whole at this start, the opening over (Session 60, X21: stream/stream-warm.ts);
   * nothing otherwise, or left out. `picture`: whether the page draws a picture now (its warm-up begins only then).
   */
  warmUpFact?(page: BrowserWindow, picture: boolean): { noGpu?: true; warmedHere?: true };
  profiles: StreamProfileRepo;
  keys: StreamKeyStore;
  settings: SettingsRepo;
  /** A setting kept when the library is free, never waited for on air (index.ts laterSetting). Left out: at once. */
  write?: (key: string, value: unknown) => void;
  screens: ScreenRepo;
  createStreamSound(): BrowserWindow;
  createProgram(size: { width: number; height: number }): BrowserWindow;
  sendToOperator<C extends EventChannel>(channel: C, payload: EventContract[C]): void;
  platform: NodeJS.Platform;
  /** The system's own camera and microphone permission for Drashti (macOS, Windows). */
  mediaAccess(kind: MediaKind): MediaAccess;
  /** Ask the system for it (macOS shows its question once). */
  askMediaAccess(kind: MediaKind): Promise<boolean>;
  /** ON AIR and REC for the window's own title ('' when neither). */
  titleMarks?(marks: string): void;
  /** How the stream stands, whenever the operator window is told (events out: Session 28). */
  statusChanged?(status: StreamStatus): void;
  /** The screen groups changed (the stream group was made): Screens shows it. */
  screensChanged(): void;
  /**
   * The Program's page became ready, was resized, or closed (Session 48): the window for Zoom captures it
   * afresh (programFrame()).
   */
  programChanged?(): void;
  /**
   * The stream's sound page went (it stopped, stopped for good at its cap, or closed): Main works out again which pages
   * a waiting cue needs (a22-review-x86 S1), so a cue never waits on a page that is gone. A new page joins by itself.
   */
  soundChanged?(): void;
  /**
   * The stream's sound page's renderer stopped when nothing here meant it to (robust27 R27-4): it crashed, ran out
   * of memory or was ended by the system. Main notes it in the crash journal and asks for an automatic crash report,
   * as for a utility process that stops (index.ts). It is told the page's role, Electron's reason and the exit code
   * alone: never an address, a label, a device or the renderer's own words. Never while Drashti quits or the service
   * closes.
   */
  unexpectedPageExit?(role: 'sound', reason: string, exitCode: number): void;
  /** The bundled FFmpeg, or null when it is missing. */
  ffmpegPath(): string | null;
  spawnWorker(): StreamWorker;
  completionWatchUrl?(profileId: string): string | null;
  /** Where the stream's state is kept between runs (to go live again after a crash). */
  stateFile: string;
  /** A sentence for the operator (the status bar's notice). */
  notice(text: string): void;
  now(): number;
  /** Tests: Chromium's fake camera and microphone stand in, and the system is not asked. */
  fakeDevices: boolean;
  /**
   * Tests (never a packaged Drashti): every place must be on this computer (127.0.0.1). Any other is refused,
   * loudly: no test ever streams to the internet.
   */
  onlyThisComputer?: boolean;
  /** Tests (DRASHTI_TEST_NO_SOUND_MS): how long quiet counts as No sound; 20 s otherwise. */
  noSoundMs?: number;
  /** Tests (DRASHTI_TEST_RECORD_PART_BYTES): how much a recording's part holds; 3.5 GB otherwise. */
  recordPartBytes?: number;
  /** Tests (DRASHTI_TEST_ENCODER_SEARCH_MS): the worker's search for its encoder takes at least this long. */
  encoderSearchMs?: number;
  /** Whether a folder is on a FAT drive, or null when that cannot be told (./recording-drive.ts). */
  recordingDrive?(folder: string): Promise<boolean | null>;
  log(level: 'info' | 'warn', message: string): void;
}

const PROFILE_SETTING = 'stream.profileId';
const LAYOUT_SETTING = 'stream.layout';
const FOLDER_SETTING = 'stream.recordingFolder';
/** What the Stream panel and No sound say while the stream's sound page is stopped at its cap (a22-review-x86 S2). */
const SOUND_STOPPED = 'The stream’s sound has stopped. Press Try again.';
/** On air or recording, where the profile in use goes (every place) and its preset stay as they are. */
const WHERE_IT_GOES_KEPT = 'End the stream and stop recording before changing where it goes or its preset.';

/** Save key refused inside its database transaction, which takes back what it saved (UP-MUST-1); its answer. */
class NotSaved extends Error {
  constructor(readonly result: { ok: false; message: string }) {
    super('Not saved');
  }
}
/** Recording stops before the disk has less than this free (as backups and imports do). */
export const KEEP_FREE_BYTES = 2 * 1024 ** 3;
/** After an unexpected stop, Drashti goes live again by itself only if it starts again this soon. */
export const RESUME_WITHIN_MS = 5 * 60 * 1000;
/** Where what is going on is kept a second time (keepToo), and how often with nothing changed: its time matters. */
const keptBeside = (stateFile: string) => stateFile.replace(/\.json$/u, '.kept.json');
const KEPT_EVERY_MS = 60_000;
/**
 * A stop yet to come by this computer's clock (alpha.31): the clock was put back since, after a power cut on a computer
 * whose battery is flat, say. This much is a clock put right; more, and nobody knows how long ago it stopped.
 */
const CLOCK_BACK_MS = 2 * 60 * 1000;
export const FFMPEG_VERSION = '9.0.2';
/** How often a camera or sound input the system does not let Drashti use is looked at again, as the hall's inputs are. */
export const BLOCKED_LOOK_MS = 10_000;
const FFMPEG_MISSING =
  'Drashti’s copy of FFmpeg is missing, so it cannot stream or record. Install Drashti again (or, from the repository, run node scripts/fetch-ffmpeg.mjs).';

const savedStreamSchema = z.object({
  live: z.boolean(),
  recording: z.boolean(),
  /** The file a sound recording was going into (alpha.31). */
  sound: z.string().nullable().default(null),
  profileId: z.string(),
  at: z.number(),
});
type SavedStream = z.infer<typeof savedStreamSchema>;

const NO_INPUTS: ProgramInputs = {
  cameras: [],
  microphones: [],
  camera: 'none',
  sound: 'none',
  message: null,
};

const inputsSchema = z.object({
  cameras: z.array(deviceChoiceSchema).max(50),
  microphones: z.array(deviceChoiceSchema).max(50),
  camera: z.enum(['none', 'starting', 'on', 'missing', 'blocked', 'failed']),
  sound: z.enum(['none', 'starting', 'on', 'missing', 'blocked', 'failed']),
  message: z.string().max(500).nullable(),
});

type SoundListener = (samples: Int16Array, startAt: number) => void;

/** Video out's hold on the Program (x30), beside the window for Zoom's. */
const VIDEO_OUT_HOLDER = 'video out';

/**
 * A place of a profile that keeps a key: the key's id, the place's address, the profile, and the place (null for
 * the profile's own).
 */
interface KeyPlace {
  keyId: string;
  url: string;
  profile: StreamProfile;
  placeId: string | null;
}

export class StreamService {
  private program: BrowserWindow | null = null;
  private programReady = false;
  private streamSound: BrowserWindow | null = null;
  private soundReady = false;
  private readonly soundRestarts = new RestartCap();
  private soundStopped = false;
  /** No picture from the stream's page while wanted: it is given its port again (./picture-watch.ts). */
  private readonly pictureWatch = new PictureWatch();
  /**
   * The windows watching the preview, each with its one 'destroyed' subscription (robust27 R27-3): taken off when it
   * stops watching and when the service closes, so a window that turns the preview off and on (the operator's, all
   * session) holds one, never one more for each turn.
   */
  private readonly watchers = new Map<number, { contents: WebContents; gone: () => void }>();
  /** What else keeps the Program open, by name (Session 48: the window for Zoom), without the preview's port. */
  private readonly holders = new Set<string>();
  /** Video out is on (x30): the page gives each frame to video out's port as well (src/main/video-out/). */
  private videoOutOn = false;
  /** Captions and Record sound share one raw-input tap. Neither changes the stream's mix. */
  private readonly soundListeners = new Set<SoundListener>();
  private recordingPort: MessagePortMain | null = null;
  private inputs: ProgramInputs = NO_INPUTS;
  private layout: StreamLayout;
  private systemBlocked: { camera: boolean; microphone: boolean } = { camera: false, microphone: false };
  private blockedLook: ReturnType<typeof setTimeout> | undefined;
  private readonly mediaRequests = new Map<MediaKind, Promise<boolean>>();
  /** Live and recording: kept by the encoder's side (stream/pipeline.ts) from step 2. */
  private live: StreamStatus['live'] = {
    state: 'off',
    since: null,
    health: 'off',
    bitrateKbps: null,
    fps: null,
    droppedFrames: 0,
    reconnects: 0,
    retryAt: null,
    message: null,
    destinations: [],
  };
  private recording: StreamStatus['recording'] = {
    kind: 'video',
    state: 'off',
    since: null,
    file: null,
    folder: null,
    bytes: 0,
    freeBytes: null,
    secondsLeft: null,
    message: null,
    warning: null,
  };
  private recordingKind: RecordingKind = 'video';
  private readonly soundRecording: SoundRecording;
  private stopRecordingInput: (() => void) | null = null;
  private encoder: string | null = null;
  /** The encoder found to work here (the worker tries it first next time). */
  private encoderName: string | null = null;
  private worker: StreamWorker | null = null;
  private readonly completions = new StreamCompletion30(() => this.deps.now());
  private endedStream: { elapsedMs: number; location: string; url: string | null } | null = null;
  completionTarget(id: string): { file: string } | { url: string } | null {
    return this.completions.target(id);
  }
  private workerStatus: WorkerStatus | null = null;
  private liveWanted = false;
  private recordWanted = false;
  /** The latest Record sent to the worker (recordMessage): only a status about it can stop what the operator asked. */
  private recordAsk = 0;
  /**
   * endtail27: End while a place was on air. The places take what was encoded before End ('ending'), and the worker
   * and the stream's page are kept, until the worker answers End's number (drained) or DRAIN_MS and a second pass.
   */
  private ending: { id: number; bound: NodeJS.Timeout } | null = null;
  private ends = 0;
  /** Those waiting for End's drain to be over (drained()). */
  private drainWaits: (() => void)[] = [];
  /** After an unexpected stop: what was going on, to go live again or offer to. */
  private resume: StreamStatus['resume'] = null;
  private heartbeat: NodeJS.Timeout | null = null;
  /** Drashti is quitting: the stream's page is never opened again (a new window would stop the quit). */
  private closing = false;
  /** The profile last saved with the state, for a save made when the library can no longer be read. */
  private savedProfileId: string | null = null;
  /** The sound recording's file as last kept on disk. */
  private savedSound: string | null = null;
  /** What was kept a second time (keepToo), without its time, and that time; and the writes of it, in order. */
  private keptWhat = '';
  private keptAt = 0;
  private keeping = Promise.resolve();
  private profilesVersion = 0;
  /** Inside together's transaction (one inside it is part of it). */
  private keysTogether = false;
  /** A transaction inside it threw: none of the outer one is kept. */
  private keysSpoiled = false;
  /** No sound (Session 31): judged from the worker's quiet count and the microphone's state. */
  private readonly noSoundWatch: NoSoundWatch;
  private noSound: NoSound | null = null;
  /** Whose No sound it is (Session 58, X2): the stream's, or the sound recording's alone (its own words). */
  private noSoundIn: 'stream' | 'sound' = 'stream';
  /**
   * The stream's page started again after a crash at most 5 times a minute (Session 31, ROB-7); then it
   * is left stopped (`pageStopped`) until someone presses Try again.
   */
  private readonly pageRestarts = new RestartCap();
  private pageStopped = false;

  constructor(private readonly deps: StreamServiceDeps) {
    this.noSoundWatch = new NoSoundWatch(deps.noSoundMs ?? NO_SOUND_MS);
    this.soundRecording = new SoundRecording({
      now: () => deps.now(),
      freeBytes: freeBytesOf,
      keepFree: KEEP_FREE_BYTES,
      ...(deps.recordPartBytes ? { partBytes: deps.recordPartBytes } : {}),
      waiting: () => this.soundInputHeldBack(),
      // No sound for Record sound (Session 58, X2), judged every second as a video recording's is.
      tick: () => {
        if (this.judgeSound()) this.changed();
      },
      stopping: () => {
        this.stopRecordingInput?.();
        this.stopRecordingInput = null;
      },
      changed: () => {
        if (!this.soundRecording.inUse()) this.deps.log('info', 'Sound recording stopped');
        if (this.soundFile() !== this.savedSound) this.saveState();
        this.changed();
      },
      notice: (message) => deps.notice(message),
      finished: (file, elapsedMs) => {
        this.completions.sound(file, elapsedMs);
      },
    });
    const saved = streamLayoutSchema.safeParse(deps.settings.get(LAYOUT_SETTING));
    this.layout = saved.success ? saved.data : 'camera';
    const folder = z.string().safeParse(deps.settings.get(FOLDER_SETTING));
    this.recording.folder = folder.success ? folder.data : null;
    // The profile in use, made now if there is none: asking for the status then never writes (it is
    // asked for as the operator window opens, when an import may be writing).
    this.activeProfile();
  }

  // ---- profiles and keys ---------------------------------------------------------------

  /** The profile in use (made the first time it is asked for). */
  activeProfile(): StreamProfile {
    const id = z.string().safeParse(this.deps.settings.get(PROFILE_SETTING));
    const found = id.success ? this.deps.profiles.get(id.data) : null;
    if (found) return found;
    const first = this.deps.profiles.ensureOne();
    this.deps.settings.set(PROFILE_SETTING, first.id);
    return first;
  }

  /**
   * The stream's group in Screens (its languages), made the first time the
   * operator turns to the stream: the Stream panel or its settings, going
   * live or recording. Never by the setup wizard on its own.
   */
  ensureStreamGroup(): void {
    if (this.deps.screens.streamGroup() !== null) return;
    this.deps.screens.ensureStreamGroup();
    this.deps.screensChanged();
    // The stream's page draws in its group's settings in the live Look: it learns the group now.
    this.contextChanged();
  }

  profilesView(): StreamProfiles {
    const active = this.activeProfile();
    // Never asks the system's secure storage (on a Mac, the keychain: Q58-37); saving a key and going live do.
    return { profiles: this.deps.profiles.list(), activeId: active.id, keyStorage: this.deps.keys.known() };
  }

  /** On air or recording: the profile in use and its inputs stay as they are. */
  inUse(): boolean {
    return this.videoInUse() || this.soundRecording.inUse();
  }

  /** The file a sound recording is going into now. */
  private soundFile(): string | null {
    return this.soundRecording.inUse() ? this.soundRecording.view(null).file : null;
  }

  private videoInUse(): boolean {
    return this.liveWanted || this.recordWanted || this.ending !== null;
  }

  /** Resolves once End's drain is over (endtail27): at once when nothing is ending. YouTube's end waits for it. */
  drained(): Promise<void> {
    if (!this.ending) return Promise.resolve();
    return new Promise((resolve) => {
      this.drainWaits.push(resolve);
    });
  }

  /** End's drain is over, or cut (a quit, Go live, the worker gone): no longer 'ending', and those waiting are told. */
  private endingOver(): void {
    const ending = this.ending;
    if (!ending) return;
    this.ending = null;
    clearTimeout(ending.bound);
    if (this.live.state === 'ending') this.live = { ...this.live, state: 'off' };
    for (const resolve of this.drainWaits.splice(0)) resolve();
  }

  /** The worker answered End's number, or End's bound passed: the stream is off, and the worker goes if nothing wants it. */
  private drainedNow(id: number): void {
    if (this.ending?.id !== id) return;
    this.endingOver();
    if (this.endedStream) {
      const ended = this.endedStream;
      this.completions.stream(ended.elapsedMs, ended.location, ended.url);
      this.endedStream = null;
    }
    this.settleWorker();
    this.changed();
  }

  /** On air (or getting there) and recording, as the operator asked: for the quit question. */
  wanted(): { live: boolean; recording: boolean } {
    return { live: this.liveWanted, recording: this.recordWanted || this.soundRecording.inUse() };
  }

  saveProfile(rawId: unknown, rawInput: unknown): StreamProfilesResult {
    const input = parsePlain(
      streamProfileInputSchema,
      rawInput,
      'That stream profile cannot be kept: check its settings, then save again.',
    );
    if (!input.success) return { ok: false, message: input.message };
    const id = rawId === null ? null : z.string().max(100).safeParse(rawId);
    if (id === null) {
      // Made and in use together (pairsafe27 NIT-1): the choice refused, no new profile is left behind.
      this.deps.profiles.together(() => {
        const made = this.deps.profiles.create(input.data);
        this.deps.settings.set(PROFILE_SETTING, made);
      });
    } else {
      if (!id.success || !this.deps.profiles.get(id.data))
        return { ok: false, message: 'That profile no longer exists.' };
      const before = this.deps.profiles.get(id.data);
      if (
        this.inUse() &&
        id.data === this.activeProfile().id &&
        before &&
        this.liveSettingsChanged(before, input.data)
      )
        return { ok: false, message: WHERE_IT_GOES_KEPT };
      this.deps.profiles.update(id.data, input.data);
      // A place taken out takes its key with it.
      const after = this.deps.profiles.get(id.data);
      for (const d of before?.more ?? [])
        if (!after?.more.some((x) => x.id === d.id)) this.deps.keys.remove(d.id);
    }
    this.contextChanged();
    this.profilesVersion++;
    this.changed();
    return { ok: true, profiles: this.profilesView() };
  }

  /** While on air, the camera, sound and delay may change; where it goes (every place) and how may not. */
  private liveSettingsChanged(before: StreamProfile, after: StreamProfileInput): boolean {
    const places = (more: readonly { url: string }[]) => more.map((d) => d.url).join(' ');
    return (
      before.url !== after.url ||
      before.preset !== after.preset ||
      (after.more !== undefined && places(before.more) !== places(after.more))
    );
  }

  /**
   * The camera and sound input of the profile in use, as Screens' YouTube card and the setup wizard set
   * them (also on air: they may change then, as in the profile's settings).
   */
  setInputs(rawCamera: unknown, rawSound: unknown): StreamResult {
    const camera = deviceChoiceSchema.nullable().safeParse(rawCamera);
    const sound = deviceChoiceSchema.nullable().safeParse(rawSound);
    if (!camera.success || !sound.success)
      return { ok: false, message: 'Choose a camera and a sound input.' };
    const { id, hasKey: _hasKey, more: _more, ...input } = this.activeProfile();
    this.deps.profiles.update(id, { ...input, camera: camera.data, sound: sound.data });
    this.contextChanged();
    this.profilesVersion++;
    this.changed();
    return { ok: true, status: this.status() };
  }

  removeProfile(rawId: unknown): StreamProfilesResult {
    const id = z.string().max(100).safeParse(rawId);
    if (!id.success || !this.deps.profiles.get(id.data))
      return { ok: false, message: 'That profile no longer exists.' };
    if (this.inUse() && id.data === this.activeProfile().id)
      return { ok: false, message: 'This profile is in use: end the stream and stop recording first.' };
    if (this.deps.profiles.list().length <= 1) return { ok: false, message: 'Keep at least one profile.' };
    // Its own key and each other place's.
    const keys = this.deps.profiles.keyIds(id.data);
    this.deps.profiles.remove(id.data);
    for (const key of keys) this.deps.keys.remove(key);
    this.contextChanged();
    this.profilesVersion++;
    this.changed();
    return { ok: true, profiles: this.profilesView() };
  }

  useProfile(rawId: unknown): StreamProfilesResult {
    const id = z.string().max(100).safeParse(rawId);
    if (!id.success || !this.deps.profiles.get(id.data))
      return { ok: false, message: 'That profile no longer exists.' };
    if (this.inUse() && id.data !== this.activeProfile().id)
      return { ok: false, message: 'End the stream and stop recording before changing profile.' };
    this.deps.settings.set(PROFILE_SETTING, id.data);
    this.contextChanged();
    this.profilesVersion++;
    this.changed();
    return { ok: true, profiles: this.profilesView() };
  }

  /**
   * Which key a profile's place keeps (its own: the profile's id; another place: that place's), or null; with its
   * address, and the profile and place it is (`placeId` null for the profile's own).
   */
  private keyId(rawId: unknown, rawPlace: unknown): KeyPlace | null {
    const id = z.string().max(100).safeParse(rawId);
    const profile = id.success ? this.deps.profiles.get(id.data) : null;
    if (!profile) return null;
    if (rawPlace === undefined || rawPlace === null || rawPlace === '')
      return { keyId: profile.id, url: profile.url, profile, placeId: null };
    const place = profile.more.find((d) => d.id === rawPlace);
    return place ? { keyId: place.id, url: place.url, profile, placeId: place.id } : null;
  }

  /**
   * A place's address saved again without the key it ended with (the lead's N08), as Save profile saves it, so never
   * where the stream goes while it is on air; every other setting as saved.
   */
  private saveAddress({ profile, placeId }: KeyPlace, address: string): StreamProfilesResult {
    return this.saveProfile(profile.id, {
      name: profile.name,
      url: placeId === null ? address : profile.url,
      preset: profile.preset,
      camera: profile.camera,
      sound: profile.sound,
      soundDelayMs: profile.soundDelayMs,
      mixOwnSound: profile.mixOwnSound,
      more: profile.more.map((d) => ({ id: d.id, url: d.id === placeId ? address : d.url })),
    });
  }

  setKey(rawId: unknown, rawKey: unknown, rawPlace?: unknown): StreamProfilesResult {
    const place = this.keyId(rawId, rawPlace);
    if (!place) return { ok: false, message: 'That profile no longer exists.' };
    const key = streamKeySchema.safeParse(rawKey);
    if (!key.success) {
      const name = placeName(place.url);
      const from = name === 'YouTube' ? ' from YouTube Studio' : name === 'Facebook' ? ' from Facebook' : '';
      return { ok: false, message: `Paste the stream key${from}: letters, digits and dashes.` };
    }
    // The key its saved address ends with (Stream settings' Move, security SEC-2): that address is saved
    // without it with the key, so going live never sends it twice when the form is left unsaved (the
    // lead's N08). Both are kept, or neither, never the key alone and never the address alone:
    // - the address refused (on air or recording, where the profile in use goes stays as it is, review3's
    //   S1; or a setting kept from before a rule came in) or failing: nothing is saved (hardening's and
    //   review3's NIT on S1);
    // - the key store refusing or failing (no secure storage, its encryption, a full disk: Codex
    //   upgrade27c's UP-MUST-1): the address stays as it was, with the key, in the same database
    //   transaction; secure storage is asked first, outside it (on a Mac it may ask for the password);
    // - the transaction's COMMIT failing, or Drashti stopping before it: the key counts only once the
    //   library kept it (together, ytsafe27).
    const moved = keyInAddress(place.url);
    if (moved?.key === key.data) {
      const storage = this.deps.keys.status();
      if (!storage.available) return { ok: false, message: storage.message ?? NO_SECURE_STORAGE };
      try {
        this.together(() => {
          const saved = this.saveAddress(place, moved.address);
          if (!saved.ok) throw new NotSaved(saved);
          const kept = this.deps.keys.set(place.keyId, key.data);
          if (!kept.ok) throw new NotSaved(kept);
        });
      } catch (error) {
        if (error instanceof NotSaved) return error.result;
        throw error;
      }
    } else {
      const kept = this.deps.keys.set(place.keyId, key.data);
      if (!kept.ok) return kept;
    }
    this.deps.log('info', 'A stream key was saved');
    this.changed();
    this.profilesVersion++;
    this.changed();
    return { ok: true, profiles: this.profilesView() };
  }

  /**
   * `work` as one database transaction, for a caller that saves a profile with its key (YouTube's Stream to this one,
   * pairsafe27 PS2; Save key of a moved key, UP-MUST-1): all of it kept, or none of it when it throws, and then the
   * windows told of what was taken back learn it again. Its key writes count only once the library kept it
   * (ytsafe27): the transaction marks the library with a token of its own, and the key store keeps them for that
   * mark, so a COMMIT that fails, or Drashti stopping before it, leaves the keys as they were. Inside another, it is
   * part of that one (its keys counted, or settled, only with that one); one inside that throws, even when caught
   * there, takes back the whole, since its keys would otherwise count with the outer one's mark.
   */
  together<T>(work: () => T): T {
    if (this.keysTogether) {
      try {
        return this.deps.profiles.together(work);
      } catch (error) {
        this.keysSpoiled = true;
        throw error;
      }
    }
    // Keys kept for an earlier transaction are settled first (a refusal stops this one before its mark): this one's
    // mark takes that one's place.
    this.deps.keys.settle();
    const token = randomUUID();
    this.keysTogether = true;
    try {
      const done = this.deps.profiles.together(() => {
        this.deps.settings.set(KEYS_KEPT_SETTING, token);
        const result = this.deps.keys.within(token, work);
        if (this.keysSpoiled)
          throw new Error('Stream keys: a transaction inside this one was taken back, so none of it is kept');
        return result;
      });
      this.settleKeys();
      return done;
    } catch (error) {
      this.settleKeys();
      this.profilesVersion++;
      this.changed();
      throw error;
    } finally {
      this.keysTogether = false;
      this.keysSpoiled = false;
    }
  }

  /** The transaction's keys kept for good, or let go: keys are read by the library's mark, so a failure here waits. */
  private settleKeys(): void {
    try {
      this.deps.keys.settle();
    } catch {
      this.deps.log('warn', 'Stream keys: the key file is tidied at the next save');
    }
  }

  removeKey(rawId: unknown, rawPlace?: unknown): StreamProfilesResult {
    const place = this.keyId(rawId, rawPlace);
    if (!place) return { ok: false, message: 'That profile no longer exists.' };
    this.deps.keys.remove(place.keyId);
    this.changed();
    this.profilesVersion++;
    this.changed();
    return { ok: true, profiles: this.profilesView() };
  }

  // ---- the Program ---------------------------------------------------------------------

  setLayout(raw: unknown): StreamResult {
    const layout = streamLayoutSchema.safeParse(raw);
    if (!layout.success) return { ok: false, message: 'The stream shows the camera or the slides.' };
    this.layout = layout.data;
    if (this.deps.write) this.deps.write(LAYOUT_SETTING, layout.data);
    else this.deps.settings.set(LAYOUT_SETTING, layout.data);
    this.contextChanged();
    return { ok: true, status: this.status() };
  }

  /** What the stream's page draws and opens. */
  context(): ProgramContext {
    const profile = this.activeProfile();
    const preset = STREAM_PRESETS[profile.preset];
    const picture = this.pictureWanted();
    const page = this.program && !this.program.isDestroyed() ? this.program : null;
    return {
      layout: this.layout,
      // The stream group: its languages are in the live Look (every language until it is made: ensureStreamGroup).
      groupId: this.deps.screens.streamGroup()?.id ?? null,
      width: preset.width,
      height: preset.height,
      camera:
        !this.pictureWanted() || this.systemBlocked.camera || this.mediaRequests.has('camera')
          ? null
          : profile.camera,
      sound: this.systemBlocked.microphone || this.mediaRequests.has('microphone') ? null : profile.sound,
      soundDelayMs: profile.soundDelayMs,
      mixOwnSound: this.pictureWanted() && profile.mixOwnSound,
      picture,
      capturing: this.videoInUse(),
      ...(this.videoInUse() || this.soundListeners.size > 0 ? { soundInUse: true as const } : {}),
      preview: this.watchers.size > 0,
      ...(this.videoOutOn ? { videoOut: true as const } : {}),
      ...(this.deps.clockStyle ? { clockStyle: this.deps.clockStyle() } : {}),
      // No warm-up where Chromium draws without a graphics chip (Session 58, WU-1): its picture is black meanwhile.
      ...(page ? (this.deps.warmUpFact?.(page, picture) ?? {}) : {}),
    };
  }

  /** The Program window's page while it is open (tests hold its clock with the outputs', Session 27). */
  programContents(): WebContents | null {
    return this.program && !this.program.isDestroyed() ? this.program.webContents : null;
  }

  isProgram(contents: WebContents | null): boolean {
    return (
      contents !== null &&
      this.program !== null &&
      !this.program.isDestroyed() &&
      contents.id === this.program.webContents.id
    );
  }

  /** The stream's sound has its own renderer and media thread, independent of picture decoding. */
  soundContents(): WebContents | null {
    return pageAlive(this.streamSound) ? this.streamSound.webContents : null;
  }

  isStreamSound(contents: WebContents | null): boolean {
    return (
      contents !== null && pageAlive(this.streamSound) && contents.id === this.streamSound.webContents.id
    );
  }

  /** The Program's page and its size, once it is open and ready (Session 48: the window for Zoom shows it). */
  programFrame(): { frame: WebFrameMain; width: number; height: number } | null {
    const program = this.program;
    if (!pageAlive(program) || !this.programReady) return null;
    const [width = 0, height = 0] = program.getContentSize();
    return { frame: program.webContents.mainFrame, width, height };
  }

  /**
   * Keep the Program open (or let it go) for something other than the preview (Session 48: the window for
   * Zoom), as the preview does: whether or not the stream is on air or recording.
   */
  hold(who: string, on: boolean): void {
    if (on) this.holders.add(who);
    else this.holders.delete(who);
    this.updateProgram();
    this.contextChanged();
  }

  /**
   * Video out on or off (x30): on, the Program is kept open and drawing (as for the window for Zoom) and its page is
   * told to give its frames to video out's port (`pairVideoOut`); off, it is told to stop, and let go.
   */
  setVideoOut(on: boolean): void {
    if (this.videoOutOn === on) return;
    this.videoOutOn = on;
    this.hold(VIDEO_OUT_HOLDER, on);
  }

  /** Give the stream's page video out's port for its frames: false while the page is not open and ready. */
  pairVideoOut(port: MessagePortMain): boolean {
    const program = this.program;
    if (!this.videoOutOn || !pageAlive(program) || !this.programReady) return false;
    program.webContents.postMessage(IPC.stream.port, { role: 'video-out' }, [port]);
    this.deps.log('info', "The stream's page was given video out's port");
    return true;
  }

  private pictureWanted(): boolean {
    return this.watchers.size > 0 || this.holders.size > 0 || this.videoInUse();
  }

  private programWanted(): boolean {
    return this.pictureWanted() || this.soundListeners.size > 0;
  }

  /** The Program window is open while the preview is watched, something holds it, or the stream is live or recording. */
  private updateProgram(): void {
    this.updateSound();
    // Stopped after crashing too often: only Try again starts it (tryAgainPage).
    if (this.closing || this.pageStopped) return;
    const wanted = this.programWanted();
    if (wanted && (!this.program || this.program.isDestroyed())) {
      void this.openProgram();
    } else if (!wanted && this.program && !this.program.isDestroyed()) {
      this.deps.log('info', "The stream's page closes: nothing needs it");
      this.program.destroy();
      this.program = null;
      this.programReady = false;
      this.inputs = { ...this.inputs, cameras: [], camera: 'none' };
      this.changed();
      this.deps.programChanged?.();
    }
  }

  private async openProgram(): Promise<void> {
    await this.checkSystemAccess();
    // Drashti may have begun to quit while the system asked (a new window would stop the quit).
    if (this.closing || !this.programWanted()) return;
    if (this.program && !this.program.isDestroyed()) return;
    const { width, height } = this.context();
    const win = this.deps.createProgram({ width, height });
    this.deps.log('info', `The stream's page opens (${String(width)}x${String(height)})`);
    this.program = win;
    this.programReady = false;
    win.webContents.on('did-finish-load', () => {
      this.deps.log('info', "The stream's page loaded");
      this.programReady = true;
      this.pairPreviews();
      this.pairPictureEncoder();
      this.pairSoundMeter();
      this.changed();
      this.deps.programChanged?.();
    });
    win.webContents.on('render-process-gone', (_e, details) => {
      this.programReady = false;
      if (!win.isDestroyed()) win.destroy();
      if (this.program === win) this.program = null;
      this.deps.programChanged?.();
      if (!this.pageRestarts.allow(this.deps.now())) {
        this.pageStopped = true;
        this.deps.log(
          'warn',
          `The stream’s page stopped (${details.reason}) for the sixth time in a minute: it stays stopped until Try again`,
        );
        this.changed();
        return;
      }
      this.deps.log('warn', `The stream's page stopped (${details.reason}); starting it again`);
      setTimeout(() => {
        this.updateProgram();
      }, 500);
    });
    win.on('closed', () => {
      if (this.program === win) {
        this.program = null;
        this.programReady = false;
      }
    });
    this.changed();
  }

  private updateSound(): void {
    if (this.closing || this.soundStopped) return;
    if (this.programWanted()) {
      if (!pageAlive(this.streamSound)) void this.openSound();
    } else if (this.streamSound) {
      const win = this.streamSound;
      this.streamSound = null;
      this.soundReady = false;
      win.destroy();
      this.recordingPort?.close();
      this.recordingPort = null;
      this.inputs = { ...this.inputs, microphones: [], sound: 'none' };
      this.changed();
      this.deps.soundChanged?.();
    }
  }

  private async openSound(): Promise<void> {
    await this.checkSystemAccess();
    if (this.closing || this.soundStopped || !this.programWanted() || pageAlive(this.streamSound)) return;
    const win = this.deps.createStreamSound();
    this.streamSound = win;
    this.soundReady = false;
    this.deps.log('info', 'The stream’s sound page opens');
    win.webContents.on('did-finish-load', () => {
      if (this.streamSound !== win) return;
      this.soundReady = true;
      this.pairEncoderSound();
      this.pairRecordingInput();
      this.pairSoundMeter();
      this.contextChanged();
    });
    win.webContents.on('render-process-gone', (_event, details) => {
      if (this.streamSound !== win) return;
      // A page closed on purpose was let go of first (above). Quitting or closing, its stop is meant (R27-4).
      if (!this.closing) this.deps.unexpectedPageExit?.('sound', details.reason, details.exitCode);
      this.soundReady = false;
      this.recordingPort?.close();
      this.recordingPort = null;
      this.inputs = { ...this.inputs, sound: 'starting' };
      this.streamSound = null;
      if (!win.isDestroyed()) win.destroy();
      if (!this.soundRestarts.allow(this.deps.now())) {
        this.soundStopped = true;
        this.inputs = { ...this.inputs, sound: 'failed' };
        this.deps.log(
          'warn',
          `The stream’s sound page stopped (${details.reason}) for the sixth time in a minute: it stays stopped until Try again`,
        );
      } else {
        this.deps.log('warn', `The stream’s sound page stopped (${details.reason}); starting it again`);
        setTimeout(() => {
          this.updateSound();
        }, 500);
      }
      this.changed();
      this.deps.soundChanged?.();
    });
    win.on('closed', () => {
      if (this.streamSound !== win) return;
      this.streamSound = null;
      this.soundReady = false;
      this.deps.soundChanged?.();
    });
    this.changed();
  }

  /** The meter uses a direct port; picture copies never queue the PCM or captions. */
  private pairSoundMeter(): void {
    if (!pageAlive(this.program) || !this.programReady || !pageAlive(this.streamSound) || !this.soundReady)
      return;
    const { port1, port2 } = new MessageChannelMain();
    this.streamSound.webContents.postMessage(IPC.stream.port, { role: 'sound-meter' }, [port1]);
    this.program.webContents.postMessage(IPC.stream.port, { role: 'sound-meter' }, [port2]);
  }

  /** Ask the system for the camera and microphone the profile uses (once; macOS shows its question). */
  private async checkSystemAccess(): Promise<boolean> {
    if (this.deps.fakeDevices) return false;
    const profile = this.activeProfile();
    const check = async (kind: MediaKind, wanted: boolean) => {
      if (!wanted) return { blocked: false, asked: false };
      const access = this.deps.mediaAccess(kind);
      if (access === 'not-determined' && this.deps.platform === 'darwin') {
        let request = this.mediaRequests.get(kind);
        if (!request) {
          request = this.deps
            .askMediaAccess(kind)
            .catch(() => false)
            .finally(() => {
              this.mediaRequests.delete(kind);
            });
          this.mediaRequests.set(kind, request);
        }
        return { blocked: !(await request), asked: true };
      }
      return { blocked: access === 'denied' || access === 'restricted', asked: false };
    };
    const camera = await check('camera', this.pictureWanted() && profile.camera !== null);
    const microphone = await check('microphone', !this.closing && profile.sound !== null);
    const previous = this.systemBlocked;
    this.systemBlocked = { camera: camera.blocked, microphone: microphone.blocked };
    this.lookAtBlockedAgain();
    return (
      camera.asked ||
      microphone.asked ||
      camera.blocked !== previous.camera ||
      microphone.blocked !== previous.microphone
    );
  }

  /** Turned on in the system's settings meanwhile: opened by itself. Only looked at, so the system never asks here. */
  private lookAtBlockedAgain(): void {
    clearTimeout(this.blockedLook);
    const { camera, microphone } = this.systemBlocked;
    if (this.closing || (!camera && !microphone)) return;
    const allowed = (kind: MediaKind) => this.deps.mediaAccess(kind) === 'granted';
    this.blockedLook = setTimeout(() => {
      if (!this.programWanted()) return;
      if ((camera && allowed('camera')) || (microphone && allowed('microphone'))) this.contextChanged();
      else this.lookAtBlockedAgain();
    }, BLOCKED_LOOK_MS);
  }

  /** Give each window watching the preview a port to the stream's page. */
  private pairPreviews(): void {
    const program = this.program;
    if (!pageAlive(program) || !this.programReady) return;
    for (const { contents } of this.watchers.values()) {
      if (contents.isDestroyed()) continue;
      const { port1, port2 } = new MessageChannelMain();
      program.webContents.postMessage(IPC.stream.port, { role: 'preview' }, [port1]);
      contents.postMessage(IPC.stream.port, { role: 'preview' }, [port2]);
    }
  }

  watchPreview(contents: WebContents, on: boolean): void {
    if (on) {
      if (!this.watchers.has(contents.id)) {
        const gone = () => {
          this.watchers.delete(contents.id);
          this.contextChanged();
          this.updateProgram();
        };
        this.watchers.set(contents.id, { contents, gone });
        contents.once('destroyed', gone);
      }
    } else {
      // Its 'destroyed' subscription goes with it (robust27 R27-3): watching again subscribes afresh.
      const watcher = this.watchers.get(contents.id);
      this.watchers.delete(contents.id);
      if (watcher) contents.removeListener('destroyed', watcher.gone);
    }
    this.updateProgram();
    this.contextChanged();
    if (on) this.pairPreviews();
  }

  /** The stream's page says what it sees. */
  reportInputs(contents: WebContents, raw: unknown): void {
    if (!this.isProgram(contents) && !this.isStreamSound(contents)) return;
    const parsed = inputsSchema.safeParse(raw);
    if (!parsed.success) return;
    this.inputs = this.isStreamSound(contents)
      ? { ...this.inputs, microphones: parsed.data.microphones, sound: parsed.data.sound }
      : {
          ...this.inputs,
          cameras: parsed.data.cameras,
          camera: parsed.data.camera,
          message: parsed.data.message,
        };
    this.changed();
  }

  /** Something the page draws or opens changed. */
  contextChanged(): void {
    const program = this.program;
    if ((pageAlive(program) || pageAlive(this.streamSound)) && !this.closing) {
      // A Program first opened for sound alone may only now need permission for the camera.
      void this.checkSystemAccess().then((refresh) => {
        if (!refresh || this.program !== program || this.closing) return;
        this.sendProgramContext();
        this.changed();
      });
    }
    this.sendProgramContext();
    this.changed();
  }

  private sendProgramContext(): void {
    const program = this.program;
    const context = this.context();
    if (pageAlive(this.streamSound) && this.soundReady)
      this.streamSound.webContents.send(IPC.stream.context, context);
    if (pageAlive(program) && this.programReady) {
      const [w, h] = program.getContentSize();
      if (w !== context.width || h !== context.height) {
        program.setContentSize(context.width, context.height);
        this.deps.programChanged?.();
        const [nw, nh] = program.getContentSize();
        if (nw !== context.width || nh !== context.height)
          this.deps.log(
            'warn',
            `The stream’s page is ${String(nw)}x${String(nh)}, not the ${String(context.width)}x${String(context.height)} asked`,
          );
      }
      program.webContents.send(IPC.stream.context, context);
    }
  }

  // ---- status ----------------------------------------------------------------------------

  /** A sentence for the operator about the camera and sound input, when they need attention. */
  private inputsMessage(): string | null {
    const profile = this.activeProfile();
    const mac = this.deps.platform === 'darwin';
    const camera: CameraState = this.systemBlocked.camera ? 'blocked' : this.inputs.camera;
    const sound: SoundState = this.systemBlocked.microphone ? 'blocked' : this.inputs.sound;
    const name = (d: { label: string } | null, fallback: string) => (d ? `“${d.label}”` : fallback);
    if (camera === 'blocked')
      return mac
        ? 'macOS is not letting Drashti use the camera. Open System Settings > Privacy & Security > Camera, turn on Drashti, then open the Stream panel again.'
        : 'Windows is blocking the camera. Open Settings > Privacy & security > Camera, turn on Camera access and “Let desktop apps access your camera”, then open the Stream panel again.';
    if (sound === 'blocked')
      return mac
        ? 'macOS is not letting Drashti use the sound input. Open System Settings > Privacy & Security > Microphone, turn on Drashti, then open the Stream panel again.'
        : 'Windows is blocking the sound input. Open Settings > Privacy & security > Microphone, turn on Microphone access and “Let desktop apps access your microphone”, then open the Stream panel again.';
    if (camera === 'missing')
      return `The camera ${name(profile.camera, '')} is not connected. Connect it, or choose another in Stream settings.`;
    if (camera === 'failed')
      return `The camera ${name(profile.camera, '')} would not start: another app may be using it. Close that app, or choose another camera.`;
    // The sound page stopped at its cap (a22-review-x86 S2): the page, not the microphone, so Try again, never the mixer.
    if (this.soundStopped) return SOUND_STOPPED;
    if (sound === 'missing')
      return `The sound input ${name(profile.sound, '')} is not connected. Connect it, or choose another in Stream settings.`;
    if (sound === 'failed') return `The sound input ${name(profile.sound, '')} would not start.`;
    return null;
  }

  status(): StreamStatus {
    const completion = this.completions.view();
    const profile = this.activeProfile();
    return {
      programOn: this.program !== null && this.programReady,
      layout: this.layout,
      profileId: profile.id,
      chosen: { camera: profile.camera, sound: profile.sound },
      inputs: {
        ...this.inputs,
        camera: this.systemBlocked.camera ? 'blocked' : this.inputs.camera,
        sound: this.systemBlocked.microphone ? 'blocked' : this.inputs.sound,
        message: this.inputsMessage(),
      },
      ...(completion ? { lastCompletion: completion } : {}),
      live: { ...this.live },
      recording:
        this.recordingKind === 'sound'
          ? this.soundRecording.view(this.recording.folder)
          : { ...this.recording, file: this.recording.file ? basename(this.recording.file) : null },
      encoder: this.workerStatus?.encoder?.label ?? this.encoder,
      ffmpeg: { available: this.deps.ffmpegPath() !== null, version: FFMPEG_VERSION },
      resume: this.resume,
      profilesVersion: this.profilesVersion,
      noSound: this.noSound ? { ...this.noSound, message: this.noSoundMessage(this.noSound) } : null,
      pageStopped: this.pageStopped,
      ...(this.soundStopped ? { soundPageStopped: true as const } : {}),
    };
  }

  /**
   * No sound (Session 31): on air or recording, how long the worker has heard nothing, and whether the
   * microphone is gone. Record sound too (Session 58, X2: the alpha.16 review's L1), from its own count of what
   * it hears, as the sound recording's own No sound when the stream is not the quiet one. Said in the log only
   * when it starts and ends, never every second. True when it changed.
   */
  private judgeSound(): boolean {
    const onAir = this.live.state === 'live' || this.live.state === 'reconnecting';
    const video = onAir || this.recording.state === 'recording';
    const sound = this.soundRecording.inUse();
    const active = video || sound;
    const input: SoundState = this.systemBlocked.microphone ? 'blocked' : this.inputs.sound;
    const streamQuietMs = this.worker ? (this.workerStatus?.quietMs ?? 0) : 0;
    const soundQuietMs = sound ? this.soundRecording.quietMs() : 0;
    const quietMs = Math.max(streamQuietMs, soundQuietMs);
    const r = this.noSoundWatch.update({ active, quietMs, input, now: this.deps.now() });
    if (!r.changed) return false;
    const before = this.noSound;
    this.noSound = r.now;
    // Whose No sound it is: the stream's while it is on air or recording video and is the quiet one.
    if (r.now)
      this.noSoundIn = video && (r.now.why === 'input' || streamQuietMs >= quietMs) ? 'stream' : 'sound';
    const where = this.noSoundIn === 'stream' ? 'stream' : 'sound recording';
    if (r.now)
      this.deps.log(
        'warn',
        r.now.why === 'input'
          ? `No sound: the sound input is gone, and nothing has reached the ${where} since`
          : `No sound: nothing above -50 dBFS has reached the ${where} for ${String(Math.round(this.noSoundWatch.limit / 1000))} s`,
      );
    else if (before && active) this.deps.log('info', `The ${where} has sound again`);
    return true;
  }

  /**
   * Record sound's input is held back, not silent (Session 58, X2: L1): macOS is still asking for the microphone,
   * or the stream's page is still opening. Its wait for sound never counts this time.
   */
  private soundInputHeldBack(): boolean {
    return this.mediaRequests.has('microphone') || (pageAlive(this.streamSound) && !this.soundReady);
  }

  /** What the No sound notice says: why, and what to do. */
  private noSoundMessage(n: NoSound): string {
    if (this.soundStopped)
      return `${SOUND_STOPPED} ${this.noSoundIn === 'stream' ? 'Until then the stream has no sound.' : 'Until then the sound recording gets no sound.'}`;
    if (n.why === 'input')
      return `${this.inputsMessage() ?? 'The sound input is not working.'} ${this.noSoundIn === 'stream' ? 'Until then the stream has no sound.' : 'Until then the sound recording gets no sound.'}`;
    const seconds = String(Math.round(this.noSoundWatch.limit / 1000));
    if (this.noSoundIn === 'sound')
      return `The sound recording has had no sound for ${seconds} seconds. Check the microphone, its cable and the sound desk.`;
    const profile = this.activeProfile();
    if (profile.sound === null && !profile.mixOwnSound)
      return `No sound input is chosen for the stream, so it has had no sound for ${seconds} seconds. Choose one in Stream settings.`;
    return `The stream has had no sound for ${seconds} seconds. Check the microphone, its cable and the sound desk.`;
  }

  private marks = '';

  private changed(): void {
    this.judgeSound();
    const status = this.status();
    this.deps.sendToOperator(IPC.stream.changed, status);
    this.deps.statusChanged?.(status);
    const onAir = status.live.state === 'live' || status.live.state === 'reconnecting';
    const marks = [onAir ? 'ON AIR' : '', status.recording.state === 'recording' ? 'REC' : '']
      .filter(Boolean)
      .join(' · ');
    if (marks !== this.marks) {
      this.marks = marks;
      this.deps.titleMarks?.(marks);
    }
  }

  // ---- going live and recording -----------------------------------------------------------

  /** The worker (encoding, sending, recording) runs while the stream is live or recording. */
  private ensureWorker(ffmpeg: string): StreamWorker {
    if (this.worker) return this.worker;
    const worker = this.deps.spawnWorker();
    this.worker = worker;
    // Every worker until it has gone, one still stopping too: a quit waits for them (S14, endForQuit).
    this.alive.add(worker);
    worker.onExit(() => {
      this.alive.delete(worker);
      this.completions.forget(worker);
    });
    this.pictureWatch.newWorker();
    worker.onMessage((m) => {
      if (m.type === 'recordClosed') {
        worker.send({ type: 'recordHeard' });
        if (this.alive.has(worker) && this.completions.closed(m.file, m.elapsedMs, worker)) this.changed();
        return;
      }
      if (this.worker !== worker) return;
      if (m.type === 'log') this.deps.log(m.level, `[stream] ${m.message}`);
      else if (m.type === 'drained') this.drainedNow(m.id);
      else this.fromWorker(m.status);
    });
    worker.onExit(() => {
      if (this.worker !== worker) return;
      this.worker = null;
      this.workerStatus = null;
      // Gone while its places drained: nothing more can be sent, and it is not started again for that alone. As when
      // a drain ends (settleWorker), the stream's page is told it no longer captures, and goes if nothing else wants it
      // (review11: it stayed open, capturing, with no worker).
      if (this.ending) {
        this.endingOver();
        this.contextChanged();
        this.updateProgram();
      }
      if (this.videoInUse()) {
        // It stopped by itself: start it again with what was wanted.
        this.deps.log('warn', 'The stream worker stopped; starting it again');
        this.untilNextWorker();
        setTimeout(() => {
          this.restartWorker();
        }, 1000);
      }
    });
    const preset = STREAM_PRESETS[this.activeProfile().preset];
    const caFile = streamAuthorities(this.deps.platform, existsSync);
    if (this.deps.platform === 'darwin' && caFile === null)
      this.deps.log(
        'warn',
        `${MAC_AUTHORITIES} is missing: a secure stream (rtmps://) cannot have its server’s certificate checked, so it will not go on air`,
      );
    worker.send({
      type: 'start',
      ffmpeg,
      platform: this.deps.platform,
      preset,
      encoder: this.encoderName,
      caFile,
      ...(this.deps.encoderSearchMs ? { searchAtLeastMs: this.deps.encoderSearchMs } : {}),
    });
    this.updateProgram();
    this.pairEncoder();
    return worker;
  }

  /** Nothing goes out and nothing is recorded until the next worker says so: never shown as going on. */
  private untilNextWorker(): void {
    if (this.liveWanted) {
      const away = { state: 'reconnecting', health: 'reconnecting', bitrateKbps: null } as const;
      const destinations = this.live.destinations.map((d) => ({ ...d, ...away }));
      this.live = { ...this.live, ...away, destinations };
    }
    if (this.recordWanted)
      this.recording = { ...this.recording, state: 'starting', since: null, bytes: 0, secondsLeft: null };
    this.changed();
  }

  private restartWorker(): void {
    const ffmpeg = this.deps.ffmpegPath();
    if (!ffmpeg || !this.videoInUse()) return;
    const worker = this.ensureWorker(ffmpeg);
    const profile = this.activeProfile();
    if (this.liveWanted) {
      const places = this.placesOf(profile);
      if (places.ok) worker.send({ type: 'live', url: profile.url, key: places.key, more: places.more });
    }
    if (this.recordWanted) worker.send(this.recordMessage());
  }

  /**
   * Hear the stream's sound input on air or off. One port supplies timed raw PCM before the stream's
   * delay, mix and limiter. Null when no sound input is chosen or the computer blocks it.
   */
  listenSound(chunk: SoundListener): (() => void) | null {
    if (this.activeProfile().sound === null || this.systemBlocked.microphone) return null;
    this.soundListeners.add(chunk);
    if (this.soundListeners.size === 1) {
      this.updateProgram();
      this.pairRecordingInput();
      // Its sound is in use now (soundInUse): the pages are told.
      this.contextChanged();
    }
    return () => {
      if (!this.soundListeners.delete(chunk) || this.soundListeners.size > 0) return;
      this.recordingPort?.close();
      this.recordingPort = null;
      this.updateProgram();
      this.contextChanged();
    };
  }

  private pairRecordingInput(): void {
    const program = this.streamSound;
    if (!this.soundListeners.size || !pageAlive(program) || !this.soundReady) return;
    this.recordingPort?.close();
    const { port1, port2 } = new MessageChannelMain();
    port1.on('message', (event) => {
      if (this.recordingPort !== port1) return;
      const data = event.data as {
        kind?: unknown;
        samples?: unknown;
        startAt?: unknown;
        endAt?: unknown;
      } | null;
      if (data?.kind !== 'pcm') return;
      const samples =
        data.samples instanceof ArrayBuffer
          ? new Int16Array(data.samples)
          : data.samples instanceof Int16Array
            ? data.samples
            : null;
      if (
        !samples?.length ||
        samples.length > SPEECH_RATE ||
        typeof data.startAt !== 'number' ||
        !Number.isFinite(data.startAt) ||
        data.startAt < 0 ||
        typeof data.endAt !== 'number' ||
        !Number.isFinite(data.endAt)
      )
        return;
      // Renderer queuing is real capture age. Never replace it with this port's delivery time, but where the computer's
      // clock was set back as the batch was gathered or on its way (alpha.31): it ends before it began, or is yet to
      // come. Dropped, it was a hole in the recording.
      const now = Date.now();
      const late = data.startAt > data.endAt || data.endAt > now + 250;
      const startAt = late ? now - (samples.length * 1000) / SPEECH_RATE : data.startAt;
      for (const listener of this.soundListeners) listener(samples, startAt);
    });
    port1.start();
    this.recordingPort = port1;
    program.webContents.postMessage(IPC.stream.port, { role: 'recording-input' }, [port2]);
  }

  /** Give the worker a port to the stream's page for its frames and sound. */
  private pairEncoder(): void {
    this.pairEncoderSound();
    this.pairPictureEncoder();
  }

  private pairPictureEncoder(): void {
    const program = this.program;
    const worker = this.worker;
    if (!worker || !pageAlive(program) || !this.programReady) return;
    const { port1, port2 } = new MessageChannelMain();
    worker.sendFrames(port1);
    program.webContents.postMessage(IPC.stream.port, { role: 'encoder' }, [port2]);
    this.deps.log('info', "The stream's page was given the encoder");
    this.pictureWatch.paired(this.deps.now());
    this.contextChanged();
  }

  private pairEncoderSound(): void {
    if (!this.worker || !pageAlive(this.streamSound) || !this.soundReady) return;
    const { port1, port2 } = new MessageChannelMain();
    this.worker.sendFrames(port1);
    this.streamSound.webContents.postMessage(IPC.stream.port, { role: 'encoder-audio' }, [port2]);
  }

  /**
   * Live or recording, the encoder chosen, but no picture: the page's port went astray (or its capture
   * failed). Give it a new one, waiting longer each time, so a capture that keeps failing is not
   * flooded; a picture resets the wait.
   */
  private checkPicture(status: WorkerStatus): void {
    const wanted = this.videoInUse() && this.programReady;
    // The encoder stopped and another starts: the page sends its newest picture to it at once (picture-watch.ts).
    if (this.pictureWatch.encoderRestarting(status) && wanted) {
      this.deps.log('info', "The stream's encoder starts again: its page is given the encoder again");
      this.pairEncoder();
      return;
    }
    const wait = this.pictureWatch.heard(heardFrom(status, wanted, this.deps.now()));
    if (wait === null) return;
    this.deps.log(
      'warn',
      `The stream has had no picture from its page for ${wait / 1000} s: connecting it again`,
    );
    this.pairPictureEncoder();
  }

  /** Stop the worker when neither live nor recording is wanted. */
  private settleWorker(): void {
    if (this.videoInUse() || !this.worker) return;
    this.worker.send({ type: 'stop' });
    const worker = this.worker;
    setTimeout(() => {
      worker.kill();
    }, 5000).unref();
    this.worker = null;
    this.workerStatus = null;
    this.contextChanged();
    this.updateProgram();
  }

  private fromWorker(status: WorkerStatus): void {
    this.workerStatus = status;
    if (status.encoder) {
      this.encoderName = status.encoder.name;
      this.encoder = status.encoder.label;
    }
    const w = status.live;
    if (this.liveWanted) {
      this.live = {
        state: w.state === 'live' ? 'live' : w.state === 'reconnecting' ? 'reconnecting' : 'starting',
        since: w.since,
        health: w.health,
        bitrateKbps: w.bitrateKbps,
        fps: status.fps,
        droppedFrames: status.droppedFrames,
        reconnects: w.reconnects,
        retryAt: w.retryAt,
        message: status.error ?? w.message,
        ...(w.planned ? { planned: true } : {}),
        destinations: status.destinations.map((d) => ({
          id: d.id,
          name: d.name,
          state: d.state === 'live' ? 'live' : d.state === 'reconnecting' ? 'reconnecting' : 'starting',
          since: d.since,
          health: d.health,
          bitrateKbps: d.bitrateKbps,
          reconnects: d.reconnects,
          retryAt: d.retryAt,
          message: d.message,
        })),
      };
    }
    const r = status.recording;
    if (r.message || status.error) this.completions.failed(r.file ?? this.recording.file ?? '');
    const rate = r.rate ?? null;
    const left =
      r.freeBytes !== null && rate !== null && rate > 0
        ? Math.max(0, (r.freeBytes - KEEP_FREE_BYTES) / rate)
        : null;
    // A status the worker sent before it read the latest Record (bh-review, 16 Dec): about the recording before,
    // which a full disk stopped. It neither lets go of the new one nor says so again.
    const before = this.recordWanted && r.ask !== this.recordAsk;
    const ended = this.recordWanted && !before && r.state === 'off' && r.message;
    if (ended) {
      // The worker stopped the recording (the disk is nearly full): the stream goes on.
      this.recordWanted = false;
      this.deps.notice(ended);
    }
    this.recording = {
      ...this.recording,
      state: r.state === 'recording' ? 'recording' : this.recordWanted ? 'starting' : 'off',
      since: r.since,
      file: r.file,
      bytes: r.bytes,
      freeBytes: r.freeBytes,
      secondsLeft: left,
      message: status.error ?? (before ? null : r.message),
    };
    // A report comes each second: Main waits for a lock only when this one ended the recording.
    this.saveState(ended ? undefined : []);
    this.changed();
    if (!this.videoInUse()) this.settleWorker();
    else this.checkPicture(status);
  }

  /**
   * Where going live sends the stream (Session 28): the profile's own address with its key, and each other
   * place with its own; or why it cannot go (a key missing or unreadable; a test's address off this computer).
   */
  private placesOf(
    profile: StreamProfile,
  ):
    | { ok: true; key: string; more: { id: string; url: string; key: string }[] }
    | { ok: false; message: string } {
    // Every address checked again as when it is typed (security PROC-1): a restored library may be someone else's.
    const odd = [profile.url, ...profile.more.map((d) => d.url)].find(
      (u) => !streamUrlSchema.safeParse(u).success,
    );
    if (odd !== undefined)
      return {
        ok: false,
        message: `“${profile.name}” has an address Drashti does not stream to (${safeAddress(odd)}). Check it in Stream settings.`,
      };
    const key = this.deps.keys.get(profile.id);
    if (!key) {
      const storage = this.deps.keys.status();
      if (!storage.available) return { ok: false, message: storage.message ?? NO_SECURE_STORAGE };
      return {
        ok: false,
        message: this.deps.keys.has(profile.id)
          ? `The stream key saved for “${profile.name}” cannot be read any more (this computer’s secure storage changed). Paste it again in Stream settings.`
          : `There is no stream key for “${profile.name}”. Paste it in Stream settings first.`,
      };
    }
    const more: { id: string; url: string; key: string }[] = [];
    for (const d of profile.more) {
      const its = this.deps.keys.get(d.id);
      if (!its)
        return {
          ok: false,
          message: `There is no stream key for ${placeName(d.url)} in “${profile.name}” (${safeAddress(d.url)}). Paste it in Stream settings, or take that place out.`,
        };
      more.push({ id: d.id, url: d.url, key: its });
    }
    if (this.deps.onlyThisComputer) {
      const away = [profile.url, ...profile.more.map((d) => d.url)].filter(
        (u) => !/^rtmps?:\/\/127\.0\.0\.1[:/]/u.test(u),
      );
      if (away.length > 0) {
        this.deps.log(
          'warn',
          `TEST GUARD: going live refused: ${away.map(safeAddress).join(', ')} is not 127.0.0.1`,
        );
        return { ok: false, message: 'A test streams only to this computer (127.0.0.1).' };
      }
    }
    return { ok: true, key, more };
  }

  goLive(): StreamResult {
    if (this.liveWanted) return { ok: false, message: 'The stream is already on air.' };
    const ffmpeg = this.deps.ffmpegPath();
    if (!ffmpeg) return { ok: false, message: FFMPEG_MISSING };
    const profile = this.activeProfile();
    const places = this.placesOf(profile);
    if (!places.ok) return places;
    this.ensureStreamGroup();
    // Going live again while End's places drain: the worker cuts the drain, and this is a new stream.
    this.endingOver();
    this.liveWanted = true;
    this.resume = null;
    this.live = {
      ...this.live,
      state: 'starting',
      since: null,
      message: 'Starting…',
      reconnects: 0,
      droppedFrames: 0,
    };
    const worker = this.ensureWorker(ffmpeg);
    worker.send({ type: 'live', url: profile.url, key: places.key, more: places.more });
    this.deps.log(
      'info',
      `Going live with the profile “${profile.name}” (${STREAM_PRESETS[profile.preset].label})${places.more.length > 0 ? ` to ${String(places.more.length + 1)} places` : ''}`,
    );
    this.startHeartbeat();
    this.saveState();
    this.contextChanged();
    return { ok: true, status: this.status() };
  }

  end(): StreamResult {
    if (!this.liveWanted) return { ok: false, message: 'The stream is not on air.' };
    this.liveWanted = false;
    // A place on air takes what was encoded before End (endtail27): 'ending' until the worker answers End's number.
    const id = ++this.ends;
    const onAir = this.live.state === 'live' && this.worker !== null;
    this.worker?.send({ type: 'endLive', id });
    if (onAir && this.live.since !== null) {
      const profile = this.activeProfile();
      let url: string | null = null;
      try {
        url = this.deps.completionWatchUrl?.(profile.id) ?? null;
      } catch {
        // Optional completion metadata cannot prevent End from reaching the worker.
      }
      this.endedStream = {
        elapsedMs: Math.max(0, this.deps.now() - this.live.since),
        location: this.live.destinations.map((place) => place.name).join(', ') || profile.name,
        url,
      };
    }
    if (onAir) {
      const bound = setTimeout(() => {
        this.drainedNow(id);
      }, DRAIN_MS + 1000);
      bound.unref();
      this.ending = { id, bound };
    }
    this.live = {
      state: onAir ? 'ending' : 'off',
      since: null,
      health: 'off',
      bitrateKbps: null,
      fps: null,
      droppedFrames: 0,
      reconnects: 0,
      retryAt: null,
      message: null,
      destinations: [],
    };
    this.deps.log('info', 'The stream was ended');
    this.saveState();
    this.settleWorker();
    this.changed();
    return { ok: true, status: this.status() };
  }

  /**
   * Stop waiting (the owner's ruling of 10 Dec 2026): while End lets the places finish sending the stream's last
   * seconds ('ending', up to DRAIN_MS), the operator ends it now. The worker cuts its drain (what the places have not
   * sent is lost), and the stream is off at once, as when the worker says it has drained: the worker and the stream's
   * page go if nothing else wants them, and YouTube's end of the broadcast goes ahead. With nothing ending (its drain
   * over just before), there is nothing to stop waiting for: nothing changes.
   */
  stopWaiting(): StreamResult {
    const ending = this.ending;
    if (!ending) return { ok: true, status: this.status() };
    this.worker?.send({ type: 'stopWaiting' });
    this.deps.log('info', 'End: stopped waiting for the stream’s last seconds');
    this.drainedNow(ending.id);
    return { ok: true, status: this.status() };
  }

  /** Names given to a worker: one still coming up has not made its file yet. */
  private readonly namesGiven = new Set<string>();

  /** A new recording file's name: Drashti and the local date and time. */
  private nextFile(): string {
    const first = join(this.recording.folder ?? '', `Drashti ${fileStamp(new Date(this.deps.now()))}`);
    let file = `${first}.mkv`;
    for (let n = 2; existsSync(file) || this.namesGiven.has(file); n++) file = `${first} (${String(n)}).mkv`;
    this.namesGiven.add(file);
    return file;
  }

  startRecording(): StreamResult {
    if (this.recordWanted || this.soundRecording.inUse())
      return { ok: false, message: 'It is already recording.' };
    if (this.closing) return { ok: false, message: 'Drashti is quitting.' };
    const ffmpeg = this.deps.ffmpegPath();
    if (!ffmpeg) return { ok: false, message: FFMPEG_MISSING };
    const folder = this.recording.folder;
    if (!folder || !existsSync(folder))
      return { ok: false, message: 'Choose a folder for recordings first.' };
    this.ensureStreamGroup();
    this.recordingKind = 'video';
    this.recordWanted = true;
    this.resume = null;
    this.recording = {
      ...this.recording,
      state: 'starting',
      message: null,
      warning: null,
      bytes: 0,
      since: null,
    };
    const worker = this.ensureWorker(ffmpeg);
    worker.send(this.recordMessage());
    this.startHeartbeat();
    this.saveState();
    this.contextChanged();
    void this.lookAtRecordingDrive(folder);
    return { ok: true, status: this.status() };
  }

  startSoundRecording(): StreamResult {
    if (this.recordWanted || this.soundRecording.inUse())
      return { ok: false, message: 'It is already recording.' };
    if (this.closing) return { ok: false, message: 'Drashti is quitting.' };
    const folder = this.recording.folder;
    if (!folder || !existsSync(folder))
      return { ok: false, message: 'Choose a folder for recordings first.' };
    if (this.soundStopped)
      return {
        ok: false,
        message: 'The stream’s sound has stopped. Press Try again before recording sound.',
      };
    if (this.pageStopped)
      return { ok: false, message: 'The stream’s page is stopped. Press Try again before recording sound.' };
    const stopInput = this.listenSound((samples, startAt) => this.soundRecording.chunk(samples, startAt));
    if (!stopInput)
      return { ok: false, message: 'Choose an available sound input in Stream settings before recording.' };
    this.stopRecordingInput = stopInput;
    this.recordingKind = 'sound';
    this.soundRecording.start(folder);
    this.startHeartbeat();
    this.deps.log('info', 'Sound recording started');
    return { ok: true, status: this.status() };
  }

  /** The worker's next recording: a new file, the space kept free, and how much a part holds. */
  private recordMessage(): ToStreamWorker {
    this.recordAsk += 1;
    return {
      type: 'record',
      ask: this.recordAsk,
      file: this.nextFile(),
      keepFreeBytes: KEEP_FREE_BYTES,
      ...(this.deps.recordPartBytes ? { partBytes: this.deps.recordPartBytes } : {}),
    };
  }

  /**
   * As a recording starts: is its folder on a FAT32 drive, or its disk nearly full? Said once, plainly,
   * in the status bar and the Stream panel (Session 31, MED-2); nothing when it cannot be told.
   */
  private async lookAtRecordingDrive(folder: string): Promise<void> {
    const preset = STREAM_PRESETS[this.activeProfile().preset];
    const [fat, freeBytes] = await Promise.all([
      this.deps.recordingDrive ? this.deps.recordingDrive(folder) : Promise.resolve(null),
      freeBytesOf(folder),
    ]);
    if (!this.recordWanted || this.recording.folder !== folder) return;
    const warning = recordingWarning({
      fat,
      freeBytes,
      bytesPerHour: bytesPerHourAt(preset),
      keepFree: KEEP_FREE_BYTES,
    });
    if (!warning) return;
    this.recording = { ...this.recording, warning };
    this.deps.log('warn', `Recording: ${warning}`);
    this.deps.notice(warning);
    this.changed();
  }

  stopRecording(): StreamResult | Promise<StreamResult> {
    const soundSaved = this.soundRecording.stop();
    if (soundSaved) return soundSaved.then(() => ({ ok: true, status: this.status() }));
    if (!this.recordWanted) return { ok: false, message: 'Nothing is being recorded.' };
    if (this.worker && this.recording.file && this.recording.state === 'recording')
      this.completions.pending(this.recording.file, this.worker);
    this.recordWanted = false;
    this.worker?.send({ type: 'stopRecording' });
    this.recording = { ...this.recording, state: 'off', secondsLeft: null, message: null, warning: null };
    this.saveState();
    this.settleWorker();
    this.changed();
    return { ok: true, status: this.status() };
  }

  // ---- after an unexpected stop ----------------------------------------------------------

  private startHeartbeat(): void {
    this.heartbeat ??= setInterval(() => {
      // Refused, the next one is 5 s away: Main never waits for it during the show.
      if (this.inUse()) this.saveState([]);
      else if (this.heartbeat) {
        clearInterval(this.heartbeat);
        this.heartbeat = null;
      }
    }, 5000);
  }

  /**
   * What is going on, kept on disk (no key): after a crash, Drashti knows to go live again. A change (End, Stop, Go
   * live, Record, a recording that ended by itself) waits through a moment's Windows lock (state-file.ts, `lockWaits`):
   * lost, a crash would put the ended stream on air again.
   */
  private saveState(lockWaits?: readonly number[]): void {
    this.savedSound = this.soundFile();
    try {
      let profileId: string;
      try {
        profileId = this.activeProfile().id;
      } catch (error) {
        // The library could not be read (Session 23: at quit it had closed first): the stream's own
        // state matters more than its profile, so keep the profile last saved.
        if (this.savedProfileId === null) throw error;
        profileId = this.savedProfileId;
      }
      this.savedProfileId = profileId;
      const state: SavedStream = {
        live: this.liveWanted,
        recording: this.recordWanted,
        sound: this.savedSound,
        profileId,
        at: this.deps.now(),
      };
      const tmp = `${this.deps.stateFile}.tmp`;
      writeFileSync(tmp, JSON.stringify(state));
      renameThroughLock(tmp, this.deps.stateFile, lockWaits);
      this.keepToo(state);
    } catch (error) {
      this.deps.log('warn', `The stream's state could not be kept: ${String(error)}`);
    }
  }

  /**
   * The same a second time, on the disk itself before it takes its place, and off Main's thread (alpha.33; live-state.ts
   * does so too): saveState does not wait for the disk, so the power going leaves its file empty or full of zeros, and
   * the stream did not go on and nothing was said. Every change, and once a minute for its time.
   */
  private keepToo(state: SavedStream): void {
    const { at, ...going } = state;
    const what = JSON.stringify(going);
    if (what === this.keptWhat && Math.abs(at - this.keptAt) < KEPT_EVERY_MS) return;
    this.keptWhat = what;
    this.keptAt = at;
    const kept = keptBeside(this.deps.stateFile);
    this.keeping = this.keeping.then(async () => {
      try {
        await writeFile(`${kept}.tmp`, JSON.stringify(state), { flush: true });
        await rename(`${kept}.tmp`, kept);
      } catch {
        // The next look, 5 s away, keeps it.
        this.keptWhat = '';
      }
    });
  }

  /** What the last run kept: its file, or, where that was torn, the one kept beside it. */
  private lastKept(): SavedStream | null {
    for (const file of [this.deps.stateFile, keptBeside(this.deps.stateFile)])
      try {
        return savedStreamSchema.parse(JSON.parse(readFileSync(file, 'utf8')));
      } catch {
        // None, or torn.
      }
    return null;
  }

  /**
   * At the start: if Drashti stopped while on air or recording (no End, no
   * Stop), go live and record again by itself when that was under 5 minutes
   * ago, with the same profile; after that, only offer to. A new recording
   * file starts either way; the old one stays as it is and plays. Never after
   * a quit on purpose (`cleanQuit`, from restart recovery: Session 23), even if
   * the file still says live. A sound recording never starts again by itself: it
   * is said once that it ended, and where it is (alpha.31).
   */
  resumeAfterStop(options: { cleanQuit: boolean }): string | null {
    const saved = this.lastKept();
    if (!saved) return null;
    if (!saved.live && !saved.recording && saved.sound === null) return null;
    if (options.cleanQuit) {
      this.deps.log(
        'info',
        'The stream was in use when Drashti last quit on purpose: it does not start again',
      );
      this.rewriteState({ ...saved, live: false, recording: false, sound: null });
      return null;
    }
    if (saved.sound !== null) this.rewriteState({ ...saved, sound: null });
    const said = [
      saved.live || saved.recording ? this.resumeStream(saved) : null,
      saved.sound === null ? null : this.soundEnded(saved.sound, saved.at),
    ];
    return said.filter((words) => words !== null).join(' ') || null;
  }

  /** What the last run kept, put right before this one goes on: one that cannot be written is only said again. */
  private rewriteState(saved: SavedStream): void {
    try {
      writeFileSync(this.deps.stateFile, JSON.stringify(saved));
      this.keepToo(saved);
    } catch {
      // Said, or read as a clean quit, next time too.
    }
  }

  /** What is said of a sound recording Drashti stopped in the middle of. */
  private soundEnded(file: string, at: number): string {
    const when = stoppedWhen(at);
    const { folder } = this.recording;
    const kept =
      folder !== null && existsSync(join(folder, file))
        ? ` What it recorded until then is kept in “${file}”.`
        : '';
    return `The sound recording ended when Drashti stopped unexpectedly${when ? `, ${when}` : ''}.${kept} Press Record sound to record again.`;
  }

  private resumeStream(saved: SavedStream): string | null {
    const profile = this.deps.profiles.get(saved.profileId);
    if (!profile) return null;
    if (this.activeProfile().id !== profile.id) this.deps.settings.set(PROFILE_SETTING, profile.id);
    const ago = this.deps.now() - saved.at;
    const what = saved.live && saved.recording ? 'on air and recording' : saved.live ? 'on air' : 'recording';
    if (ago > RESUME_WITHIN_MS || ago < -CLOCK_BACK_MS) {
      this.resume = {
        live: saved.live,
        recording: saved.recording,
        profileName: profile.name,
        stoppedAt: saved.at,
      };
      // Offered once: if Drashti stops again before the operator answers, it is not offered again.
      this.rewriteState({ ...saved, live: false, recording: false, sound: null });
      this.changed();
      const when = ago > 0 ? ', more than 5 minutes ago' : '';
      return `Drashti stopped unexpectedly while ${what}${when}. Open the Stream panel to go live again.`;
    }
    const live = saved.live ? this.goLive() : null;
    const rec = saved.recording ? this.startRecording() : null;
    const failed = [live, rec].find((r): r is { ok: false; message: string } => r !== null && !r.ok);
    this.deps.log(
      'info',
      `After an unexpected stop ${Math.round(ago / 1000)} s ago, the stream (${what}) starts again by itself`,
    );
    if (failed) {
      this.deps.log('warn', `The stream could not start again by itself: ${failed.message}`);
      return `Drashti stopped unexpectedly while ${what}, and could not start again by itself: ${failed.message}`;
    }
    return `Drashti stopped unexpectedly while ${what}. It went ${saved.live ? 'live' : 'back to recording'} again by itself with the profile “${profile.name}”${saved.recording ? ', in a new recording file (the earlier one is kept and plays)' : ''}.`;
  }

  /** The operator answered the offer to go live again (or let it go). */
  /** Try again: the stream's page, stopped after crashing too often, starts afresh (open in Simple Mode). */
  tryAgainPage(): StreamResult {
    if (!this.pageStopped && !this.soundStopped) return { ok: true, status: this.status() };
    this.pageStopped = false;
    this.pageRestarts.reset();
    // Its sound page starts afresh, as after an ordinary crash: no longer "would not start" (a22-review-x86 S2).
    if (this.soundStopped) this.inputs = { ...this.inputs, sound: 'starting' };
    this.soundStopped = false;
    this.soundRestarts.reset();
    this.deps.log('info', "The stream's page is tried again");
    this.updateProgram();
    this.changed();
    return { ok: true, status: this.status() };
  }

  dismissResume(): void {
    this.resume = null;
    this.changed();
  }

  /** Choose the folder recordings go into. */
  async pickFolder(parent: BrowserWindow | null): Promise<StreamResult> {
    const options: Electron.OpenDialogOptions = {
      title: 'Where should recordings go?',
      buttonLabel: 'Record here',
      properties: ['openDirectory', 'createDirectory'],
      ...(this.recording.folder ? { defaultPath: this.recording.folder } : {}),
    };
    const picked = parent
      ? await dialog.showOpenDialog(parent, options)
      : await dialog.showOpenDialog(options);
    const folder = picked.filePaths[0];
    if (picked.canceled || !folder) return { ok: true, status: this.status() };
    if (this.recording.state !== 'off' || this.soundRecording.inUse())
      return { ok: false, message: 'Stop recording before choosing another folder.' };
    this.setRecordingFolder(folder);
    return { ok: true, status: this.status() };
  }

  /** Where recordings go (the operator chose it). */
  setRecordingFolder(folder: string): void {
    this.recording.folder = folder;
    this.deps.settings.set(FOLDER_SETTING, folder);
    this.changed();
  }

  /**
   * Drashti is going to quit (its quit was confirmed): from now on nothing opens the stream's page
   * again, or the new window would stop the quit and leave Drashti running unseen, on air (Session 23).
   * A sound recording is finished first, waited for 5 s at most (Session 58, X2: ./sound-recording.ts).
   */
  quitting(): Promise<SoundQuit> | null {
    this.closing = true;
    return this.soundRecording.quitting();
  }

  /**
   * The quit did not go ahead (bughunt S3-2: a source that would not stop in time): as before it, Record and Record
   * sound work, and the stream's page opens (or closes) as what needs it says, which it could not do meanwhile.
   */
  cancelQuitting(): void {
    if (!this.closing) return;
    this.closing = false;
    this.soundRecording.cancelQuitting();
    this.updateProgram();
  }

  /** The computer woke from sleep: the stream worker's encoder watchdog waits afresh (alpha.27 encwatch). */
  resumed(): void {
    this.worker?.send({ type: 'resume' });
  }

  /** Every stream worker until it has gone, one still stopping after the stream ended too (S14). */
  private readonly alive = new Set<StreamWorker>();
  /** The quit's wait for them (S14): the same while it runs, and nothing once it is over. */
  private quitWait: Promise<StreamQuitEnd> | null = null;
  private quitWaitOver = false;

  /**
   * Drashti is quitting (will-quit: stream/quit-hold.ts, S14). The stream ends as close() ends it, and the quit waits
   * for every worker to be gone ('gone': each has let its FFmpegs go and closed its recording's file, worker.ts), at
   * most `limitMs` ('late'). Null when there is nothing to wait for: no worker, or once the wait is over, so a quit's
   * later pass is never held again. Asked again while it waits: the same wait.
   */
  endForQuit(limitMs = QUIT_STREAM_MS): Promise<StreamQuitEnd> | null {
    if (this.quitWaitOver) return null;
    if (this.quitWait) return this.quitWait;
    const waiting = [...this.alive];
    if (waiting.length === 0) return null;
    this.close();
    this.quitWait = new Promise<StreamQuitEnd>((resolve) => {
      let left = waiting.length;
      const bound = setTimeout(() => {
        resolve('late');
      }, limitMs);
      for (const worker of waiting)
        worker.onExit(() => {
          left -= 1;
          if (left > 0) return;
          clearTimeout(bound);
          resolve('gone');
        });
    }).then((end) => {
      // Over before anyone waiting hears it (their then comes after this one).
      this.quitWaitOver = true;
      return end;
    });
    return this.quitWait;
  }

  /** Close everything (Drashti is quitting on purpose: the stream ends, and is not resumed). */
  close(): void {
    this.closing = true;
    clearTimeout(this.blockedLook);
    // A quit cuts End's drain (endtail27): the worker is stopped below at once, and the stream is off.
    this.endingOver();
    void this.soundRecording.stop();
    this.recordingPort?.close();
    this.recordingPort = null;
    if (this.liveWanted || this.recordWanted) {
      this.liveWanted = false;
      this.recordWanted = false;
      this.saveState();
    }
    this.worker?.send({ type: 'stop' });
    this.worker = null;
    if (this.heartbeat) clearInterval(this.heartbeat);
    if (this.program && !this.program.isDestroyed()) this.program.destroy();
    this.program = null;
    if (pageAlive(this.streamSound)) this.streamSound.destroy();
    this.streamSound = null;
    // No window watching the preview keeps a subscription to a closed service (robust27 R27-3).
    for (const { contents, gone } of this.watchers.values()) contents.removeListener('destroyed', gone);
  }
}
