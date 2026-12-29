import type { StreamHealth, StreamPreset } from '../../../shared/stream/stream';

/*
 * The main process and the stream worker (a utility process) talk in these
 * messages. Frames and sound never pass through the main process: they come
 * straight from the stream's page on a port handed to the worker.
 *
 * The stream key reaches the worker only in `live`, and never leaves it:
 * every message back, and every log line, has it taken out first.
 */

export type ToStreamWorker =
  /**
   * Get ready to encode: which FFmpeg, the preset, the encoder if one is known to work, and the
   * certificate authorities a secure address is checked against (../tls.ts).
   */
  | {
      type: 'start';
      ffmpeg: string;
      platform: NodeJS.Platform;
      preset: StreamPreset;
      encoder: string | null;
      caFile: string | null;
      /** Tests (DRASHTI_TEST_ENCODER_SEARCH_MS): a search for the encoder takes at least this long, as on CI's Mac. */
      searchAtLeastMs?: number;
    }
  /**
   * Send to this address with this key, and to each of `more` with its own (Session 28: several platforms
   * at once, from one encode), again and again until `endLive`.
   */
  | { type: 'live'; url: string; key: string; more?: { id: string; url: string; key: string }[] }
  /** End (endtail27): the places on air take what was encoded before End, then go; `id` comes back in `drained`. */
  | { type: 'endLive'; id?: number }
  /** End's drain cut now (the operator's Stop waiting, the owner's ruling of 10 Dec 2026): its places are let go. */
  | { type: 'stopWaiting' }
  /**
   * Record into this file (a new one each time). Keep this much of the disk free. A part holds at most
   * `partBytes` (3.5 GB unless a test says less), then the recording goes on in the next (Session 31).
   */
  | {
      type: 'record';
      file: string;
      keepFreeBytes: number;
      partBytes?: number;
      /** This Record's number, given back in the recording's status (WorkerRecording.ask). */
      ask?: number;
    }
  | { type: 'stopRecording'; message?: string }
  /** The computer woke from sleep: the encoder watchdog's wait starts afresh (alpha.27 encwatch). */
  | { type: 'resume' }
  /** Main has heard a `recordClosed`: the worker, stopping, exits only then. */
  | { type: 'recordHeard' }
  /** Stop everything and exit. */
  | { type: 'stop' };

export interface WorkerLive {
  state: 'off' | 'connecting' | 'live' | 'reconnecting';
  /** When it first went on air this time (ms since the epoch). */
  since: number | null;
  health: StreamHealth;
  bitrateKbps: number | null;
  speed: number | null;
  /** Bytes waiting to go out: grows when the connection is too slow. */
  backlogBytes: number;
  reconnects: number;
  retryAt: number | null;
  message: string | null;
  /**
   * The stream as a whole only (S17): reconnecting only because the Program changed size, a planned restart of the
   * encoder. Error reports do not count it as an incident.
   */
  planned?: boolean;
}

/** One place the stream goes, as the worker has it: the profile's own (id '') first, then the others. */
export interface WorkerDestination extends WorkerLive {
  id: string;
  /** How the operator knows it: YouTube, Facebook, or the stream server. */
  name: string;
}

export interface WorkerRecording {
  state: 'off' | 'recording';
  file: string | null;
  since: number | null;
  bytes: number;
  /** Bytes a second it grows by, lately. */
  rate: number | null;
  freeBytes: number | null;
  message: string | null;
  /**
   * The Record this is about (its `ask`; none before one with a number). A status sent before the worker read the
   * latest Record is about the one before: the service lets go of what the operator asked only for the latest.
   */
  ask?: number;
}

export interface WorkerStatus {
  encoder: { name: string; label: string; hardware: boolean } | null;
  encoding: boolean;
  fps: number | null;
  /** Frames that did not make it: the encoder or the connection could not keep up. */
  droppedFrames: number;
  /** All the places together (just the one's, with one). */
  live: WorkerLive;
  /** Each place, in order (Session 28). */
  destinations: WorkerDestination[];
  recording: WorkerRecording;
  /** Something went wrong with the encoder itself (none of the outputs can work). */
  error: string | null;
  /**
   * How long the sound given to the encoder has stayed below -50 dBFS, a second at a time (No sound,
   * Session 31: ./sound-meter.ts); 0 while it is heard, and when neither on air nor recording.
   */
  quietMs: number;
}

export type FromStreamWorker =
  | { type: 'status'; status: WorkerStatus }
  | { type: 'recordClosed'; file: string; elapsedMs: number }
  /** End's drain is over (endtail27): every place on air at End has taken what was encoded before it, or was let go. */
  | { type: 'drained'; id: number }
  /** Already without the key. */
  | { type: 'log'; level: 'info' | 'warn'; message: string };

/**
 * endtail27 (the lead's ruling of 3 Dec 2026, 23:19): End's drain lasts at most this long. Past it, a place still
 * taking what was encoded before End is let go, and what it has not sent is lost. The main process waits this and a
 * second for the worker's answer. Twice the worst backlog measured at End on CI's two-core Windows, rounded up to the
 * second, and at least 10 s: 15,622 ms the worst of three (run 47205481095; 12,735 and 10,271 the others), so 32 s
 * (the lead's ruling of 4 Dec 2026, 09:06). A drain that reaches the End mark is over at once, never waits it out.
 * 30 s since the owner's ruling of 10 Dec 2026 ("End stream on a slow computer waits up to 30 s for the recording to
 * finish draining"), which this bound now holds whole: the places taking what was encoded before End, and then sending
 * it, until their FFmpeg exits. Still near twice that worst backlog.
 */
export const DRAIN_MS = 30_000;

/** What the stream's page sends on the encoder's port. */
export type FromProgram =
  | { kind: 'format'; width: number; height: number; format: 'I420' | 'NV12' | 'BGRA' | 'RGBA' }
  | { kind: 'video'; data: ArrayBuffer }
  /**
   * Interleaved 32-bit float, 48 kHz stereo; `timestamp`: when the capture took it (µs on the capture's own clock), so
   * sound its queue dropped keeps its place in the stream as silence (./sound-timeline.ts).
   */
  | { kind: 'audio'; data: ArrayBuffer; frames: number; timestamp?: number };
