import type { ClockStyle } from './format';

/*
 * Built-in streaming (PLAN.md 4.2). The Program is what the stream shows: an
 * offscreen page drawn with the same renderer as the outputs, in one of two
 * layouts. The bundled FFmpeg encodes it and sends it to YouTube Live over
 * RTMPS, and can record it to a file at the same time.
 *
 * A stream key never comes back to a window once it is typed: profiles say
 * only whether they have one.
 */

/**
 * What the stream shows. Camera: the camera full frame, with the live
 * slide's words as a lower third, and pictures and videos full frame when
 * they go live. Slides: the slides full screen, as the hall sees them.
 */
export type StreamLayout = 'camera' | 'slides';
export const STREAM_LAYOUTS = ['camera', 'slides'] as const satisfies readonly StreamLayout[];

export type StreamPresetId = 'good' | 'weak' | 'several';
export const STREAM_PRESET_IDS = ['good', 'weak', 'several'] as const satisfies readonly StreamPresetId[];

export interface StreamPreset {
  id: StreamPresetId;
  label: string;
  /** What it suits, for the operator. */
  note: string;
  width: number;
  height: number;
  fps: number;
  videoKbps: number;
  audioKbps: number;
  /** A keyframe this often (YouTube asks for 2 s, and no more than 4). */
  keyframeSeconds: number;
  /** Audio: AAC at this rate, in stereo. */
  sampleRate: number;
}

/**
 * The presets, checked against YouTube's live encoder settings (October
 * 2026): H.264 at a constant bitrate, a keyframe every 2 seconds, AAC at 128
 * kbps. YouTube lists 5 Mbps as the least for 1080p30 (14 recommended) and
 * 3 Mbps for 720p30 (8 recommended), so the weak preset uses 3, not less.
 * Several platforms (Session 28, decision 18): 1080p30 at 5 Mbps to each,
 * YouTube's least for 1080p and within Facebook's range, so the upload two
 * or three need stays within reach.
 */
export const STREAM_PRESETS: Readonly<Record<StreamPresetId, StreamPreset>> = {
  good: {
    id: 'good',
    label: 'Good internet',
    note: '1080p, 30 frames a second, 6 Mbps: needs an upload of at least 8 Mbps.',
    width: 1920,
    height: 1080,
    fps: 30,
    videoKbps: 6000,
    audioKbps: 128,
    keyframeSeconds: 2,
    sampleRate: 48_000,
  },
  weak: {
    id: 'weak',
    label: 'Weak internet',
    note: '720p, 30 frames a second, 3 Mbps: for an upload of 4 to 8 Mbps.',
    width: 1280,
    height: 720,
    fps: 30,
    videoKbps: 3000,
    audioKbps: 128,
    keyframeSeconds: 2,
    sampleRate: 48_000,
  },
  several: {
    id: 'several',
    label: 'Several platforms',
    note: '1080p, 30 frames a second, 5 Mbps to each platform: about 7 Mbps of upload for each.',
    width: 1920,
    height: 1080,
    fps: 30,
    videoKbps: 5000,
    audioKbps: 128,
    keyframeSeconds: 2,
    sampleRate: 48_000,
  },
};

/** At most three places at once (Session 28, decision 18): a profile's own address and two more. */
export const MAX_PLACES = 3;

/**
 * The upload a profile needs (Mbps): its preset's video and sound to each place, with a third more to
 * spare. Drashti measures nothing on the internet: the operator compares it with their own speed test.
 */
export const uploadNeededMbps = (preset: StreamPreset, places: number): number =>
  Math.ceil(((preset.videoKbps + preset.audioKbps) * places * 1.3) / 1000);

/** How the operator knows a place by its address: YouTube, Facebook, or the stream server. */
export function placeName(url: string): string {
  const host = /^rtmps?:\/\/([^/:]+)/iu.exec(url)?.[1]?.toLowerCase() ?? '';
  if (host === 'youtube.com' || host.endsWith('.youtube.com')) return 'YouTube';
  if (host === 'facebook.com' || host.endsWith('.facebook.com')) return 'Facebook';
  return 'the stream server';
}

/** YouTube Live's RTMPS ingest; the key is added after a slash. */
export const YOUTUBE_RTMPS_URL = 'rtmps://a.rtmps.youtube.com/live2';

/** A camera or sound input as the stream's page sees it (its id is only good in that page). */
export interface DeviceChoice {
  id: string;
  label: string;
}

/** A stream profile as windows see it: never the key, only whether there is one. */
export interface StreamProfile {
  id: string;
  name: string;
  /** Where to send it: YouTube's RTMPS address (the key goes after it). */
  url: string;
  preset: StreamPresetId;
  camera: DeviceChoice | null;
  sound: DeviceChoice | null;
  /** Holds the sound back this long, to line it up with the camera's picture. */
  soundDelayMs: number;
  /** Drashti's own sound (videos and audio cues) goes into the stream too. */
  mixOwnSound: boolean;
  hasKey: boolean;
  /** The other places it goes to at the same time (Session 28): at most two, in order. */
  more: StreamDestination[];
}

/** Another place a profile sends the same stream to (Session 28): its address, and whether it has its own key. */
export interface StreamDestination {
  id: string;
  url: string;
  hasKey: boolean;
}

/**
 * What the operator sets on a profile (the keys go separately). `more`: the other places, by their ids
 * (a new one without); left out, they stay as they are.
 */
export type StreamProfileInput = Omit<StreamProfile, 'id' | 'hasKey' | 'more'> & {
  more?: { id?: string; url: string }[];
};

export const SOUND_DELAY_MAX_MS = 1000;

/** The camera, as the stream's page found it. */
export type CameraState =
  /** No camera chosen: the Camera layout shows black under the words. */
  | 'none'
  | 'starting'
  | 'on'
  /** The chosen camera is not connected. */
  | 'missing'
  /** The system refuses Drashti the camera (privacy settings). */
  | 'blocked'
  /** It is connected but cannot start (another app may be using it). */
  | 'failed';

export type SoundState = 'none' | 'starting' | 'on' | 'missing' | 'blocked' | 'failed';

/** What the stream's page reports about its inputs. */
export interface ProgramInputs {
  cameras: DeviceChoice[];
  microphones: DeviceChoice[];
  camera: CameraState;
  sound: SoundState;
  /** A sentence for the operator when the camera or sound cannot be used. */
  message: string | null;
}

/** Tests only (alpha.23, the stream-clock seam): a generated clip the stream's page plays on its own audio clock. */
export interface StreamTestSound {
  rate: number;
  samples: Int16Array;
}

/** What the stream's page needs to know about itself. */
export interface ProgramContext {
  layout: StreamLayout;
  /**
   * The stream's screen group: its languages for a kirtan's words are its
   * settings in the live Look (engine state); null before it is made (every language).
   */
  groupId: string | null;
  /** The size the Program is drawn at (the preset's). */
  width: number;
  height: number;
  camera: DeviceChoice | null;
  sound: DeviceChoice | null;
  soundDelayMs: number;
  mixOwnSound: boolean;
  /** Draw the Program when someone needs its picture. A raw sound tap alone needs no camera or picture. */
  picture: boolean;
  /** Frames are wanted by the encoder (live or recording). */
  capturing: boolean;
  /**
   * The stream's sound is in use: live, recording, or a sound tap listening (live captions, sound recording). Only then
   * (or while a cue waits) its sound page keeps its output awake with an inaudible constant (a22-cue, the lead's limit:
   * an idle Drashti holds no sound output open). Left out: not in use.
   */
  soundInUse?: boolean;
  /** The operator is watching the preview (a port for it comes separately). */
  preview: boolean;
  /** Video out is on (x30): its port comes separately, and the page gives it each frame. Left out: off. */
  videoOut?: true;
  /** How Main writes the time (Sessions 31–36, I18N-8), for its clocks. */
  clockStyle?: ClockStyle;
  /**
   * Chromium draws without a graphics chip (Session 58, WU-1, as an output's context says it since Session 57): the
   * page draws the show without warming up, as there is nothing to warm. Left out: it warms up as before.
   */
  noGpu?: true;
  /**
   * A hall screen on this computer has drawn its warm-up whole at this start, the opening over (Session 60, X21; the
   * owner's answer A to Q60-1: main/stream/stream-warm.ts): what the page draws with is made, so it draws the show at
   * once, with no warm-up of its own (drawn mid-show, that warm-up held the hall's frames). Read as its warm-up would
   * begin: one begun goes on. Left out: it warms up as before.
   */
  warmedHere?: true;
}

/** How well the stream is reaching YouTube. */
export type StreamHealth = 'good' | 'struggling' | 'reconnecting' | 'off';

export type LiveState = 'off' | 'starting' | 'live' | 'reconnecting' | 'ending';
export type RecordingState = 'off' | 'starting' | 'recording';
export type RecordingKind = 'sound' | 'video';

/** Recordings roll over in parts that fit on FAT32. */
export const RECORD_PART_BYTES = 3.5 * 1024 ** 3;

/**
 * The stream's encoder keeps time with silence once its sound has been quiet this long (the page stalled, or has none).
 * The sound page's capture holds this much sound for its worker (program/encoder-audio.ts), so a shorter stall loses none.
 */
export const STREAM_SOUND_QUIET_MS = 300;

/**
 * How often the stream's sound graph renders (program/sound.ts's AudioContext latencyHint), and so how often its sound
 * reaches the encoder: Chromium hands the encoder's worker each render's whole 10 ms chunks at once, and the encoder
 * keeps time by that sound (stream/worker/pipeline.ts, one picture per 1/fps s of it). 'playback' renders 20 ms rounded
 * up to a power of two of frames, 1024 at 48 kHz: on CI's Mac the sound came in two or three chunks every 21.3 ms,
 * leaving 12 ms of the 1000/30 ms the encoder may wait (video-cue-audio-queue.spec.ts) for any other delay, and stalls of
 * 13.8-18.9 ms broke it. 'balanced' renders WebRTC's 10 ms, one chunk at a time. Nothing hears this graph's own
 * output (its device hears only an inaudible constant), so its latency costs nothing.
 */
export const STREAM_SOUND_LATENCY = 'balanced';

export interface StreamCompletion {
  id: string;
  kind: 'stream' | 'video' | 'sound';
  elapsedMs: number;
  file?: string;
  location: string;
  canOpen: boolean;
}
export interface StreamStatus {
  /** A confirmed successful end, once; never a timer or a guessed file. */
  lastCompletion?: StreamCompletion;
  /** The stream's page is drawing the Program. */
  programOn: boolean;
  layout: StreamLayout;
  profileId: string | null;
  /**
   * The camera and sound input of the profile in use (Session 26: Screens' YouTube card shows them without
   * reading the profiles, which on a Mac reads the keychain).
   */
  chosen: { camera: DeviceChoice | null; sound: DeviceChoice | null };
  inputs: ProgramInputs;
  live: {
    state: LiveState;
    /** When it went on air (ms since the epoch), for the time on air. */
    since: number | null;
    health: StreamHealth;
    /** What is being sent, from FFmpeg's progress. */
    bitrateKbps: number | null;
    fps: number | null;
    droppedFrames: number;
    reconnects: number;
    /** When the next try to reconnect is (ms since the epoch). */
    retryAt: number | null;
    /** A sentence for the operator: what is happening or went wrong (never the key). */
    message: string | null;
    /** Each place on its own, the profile's own first (Session 28; one place, one entry; none when off). */
    destinations: PlaceStatus[];
    /**
     * Reconnecting only because the Program changed size (S17): a planned restart of the encoder, which error reports
     * do not count as an incident. Absent otherwise.
     */
    planned?: boolean;
  };
  recording: {
    kind: RecordingKind;
    state: RecordingState;
    since: number | null;
    /** The file being written (its name only). */
    file: string | null;
    folder: string | null;
    bytes: number;
    /** Free space on the recording's disk, and about how long it can go on. */
    freeBytes: number | null;
    secondsLeft: number | null;
    message: string | null;
    /**
     * Said as the recording started (Session 31): its folder is on a FAT32 drive (it goes on in parts of
     * 3.5 GB), or the disk has room for less than an hour. null otherwise, and when not recording.
     */
    warning: string | null;
  };
  /** The encoder in use: e.g. "VideoToolbox (hardware)". */
  encoder: string | null;
  /** The bundled FFmpeg was found. */
  ffmpeg: { available: boolean; version: string | null };
  /**
   * Drashti stopped unexpectedly while on air or recording, more than 5
   * minutes before it started again: what was going on, offered to the
   * operator (sooner than that it goes again by itself).
   */
  resume: { live: boolean; recording: boolean; profileName: string; stoppedAt: number } | null;
  /** Goes up whenever a profile or a key changes: windows read the profiles again. */
  profilesVersion: number;
  /**
   * No sound (Session 31): on air or recording, nothing above -50 dBFS has reached the stream for 20 s, or
   * its microphone has been gone (unplugged) for 3 s with nothing heard since. Shown beside ON AIR and REC
   * and in a notice, in Pro and Simple Mode; null while sound is heard, and when neither on air nor recording.
   */
  noSound: { since: number; why: 'quiet' | 'input'; message: string } | null;
  /**
   * The stream's page crashed a sixth time within a minute and is left stopped (Session 31): a notice says
   * so, with Try again (stream.tryAgain), in Pro and Simple Mode. The stream keeps its last picture.
   */
  pageStopped: boolean;
  /** The separate stream sound page reached its crash cap; the same Try again restarts it. */
  soundPageStopped?: true;
}

/** One place the stream goes, as the operator sees it (Session 28): the profile's own has the id ''. */
export interface PlaceStatus {
  id: string;
  /** YouTube, Facebook, or the stream server. */
  name: string;
  state: LiveState;
  since: number | null;
  health: StreamHealth;
  bitrateKbps: number | null;
  reconnects: number;
  retryAt: number | null;
  message: string | null;
}

/** The Program's preview for the operator: a small JPEG, a few times a second. */
export const PREVIEW_WIDTH = 480;
export const PREVIEW_FPS = 5;

/** The stream's page, for windows that check where a message came from. */
export const STREAM_PAGE = 'stream';

/** The profiles, and the one in use. */
export interface StreamProfiles {
  profiles: StreamProfile[];
  activeId: string | null;
  /**
   * Saving stream keys works here (the system's secure storage). Asked only with the profiles, when
   * the stream is turned to: on a Mac it reads the keychain, which can ask the user first.
   */
  keyStorage: { available: boolean; message: string | null };
}

export type StreamProfilesResult = { ok: true; profiles: StreamProfiles } | { ok: false; message: string };

export type StreamResult = { ok: true; status: StreamStatus } | { ok: false; message: string };
