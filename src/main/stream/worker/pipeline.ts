import { onRecordClosed30 } from './record-closed';
import { type ChildProcess, type ChildProcessWithoutNullStreams, spawn } from 'node:child_process';
import { createWriteStream, fdatasync, openSync, unlinkSync, type WriteStream } from 'node:fs';
import { setPriority } from 'node:os';
import { dirname } from 'node:path';
import { placeName, RECORD_PART_BYTES, type StreamPreset } from '../../../shared/stream/stream';
import { diskFreeBytes } from '../../logs/disk-free';
import { ClockSteps } from '../../engine/timers/clock-step';
import { driveFull, isFull } from '../../plain-errors';
import { redact } from '../redact';
import { SilenceFill } from './silence-fill';
import { SoundTimeline } from './sound-timeline';
import {
  audioArgs,
  colourArgs,
  type EncoderChoice,
  encoderCandidates,
  pickEncoder,
  videoArgs,
} from './encoders';
import type { MkvCluster } from './mkv';
import { AUDIO_TRACK, MkvSplitter, MkvWriter, retimeCluster, VIDEO_TRACK } from './mkv';
import { type Progress, ProgressReader } from './progress';
import {
  DRAIN_MS,
  type FromProgram,
  type WorkerLive,
  type WorkerRecording,
  type WorkerStatus,
} from './protocol';
import { ffmpegEnv } from './ffmpeg-env';
import { SoundMeter } from './sound-meter';
import { StallWatch } from './stall-watch';
import { EncoderWatch, monotonic } from './encoder-watch';

/*
 * The stream's pipeline, in the worker process:
 *
 *   the Program's frames and sound ──► FFmpeg encodes once (H.264 + AAC)
 *                                         │ Matroska, cluster by cluster
 *                       ┌─────────────────┴───────────────┐
 *                the recording file               FFmpeg sends it on
 *                (written here; a dropped         (copying, not encoding)
 *                 connection never touches it)    to YouTube over RTMPS;
 *                                                 started again when it stops
 *
 * Frames are counted against the sound: one frame for every 1/30 s of
 * sound, so pictures and sound share one clock for as long as it runs. When
 * no sound comes (the page stalls), a clock here keeps it going with
 * silence. Nothing waits in memory without a limit: a frame the encoder
 * cannot take is dropped, and so is a cluster the connection cannot take
 * (until the next keyframe), and both are counted.
 */

export interface PipelineHooks {
  status(status: WorkerStatus): void;
  log(level: 'info' | 'warn', message: string): void;
  /** Tests: each line the connection's FFmpeg says, as it says it (before anything is hidden). */
  connectionLine?(line: string): void;
  /** Free bytes on the disk holding this folder (a stand-in in tests; the disk's own figure otherwise). */
  freeBytes?(dir: string): number | null;
  /** The same, answered when the disk does: the worker's look each second while it records (lookAtRoom). */
  freeBytesLater?(dir: string): Promise<number | null>;
  /** Tests: every cluster the encoder gives, before it is handed on (to count what a recording must hold). */
  cluster?(cluster: MkvCluster): void;
  /** Tests: ask the disk to keep what is written (fdatasync otherwise), to see how often it is asked. */
  datasync?(fd: number, done: (error: NodeJS.ErrnoException | null) => void): void;
  /** Tests: a stall watch in place of the pipeline's own (null: none), to show the stream is the same without it. */
  stallWatch?: StallWatch | null;
  /**
   * The encoder watchdog (./encoder-watch.ts) on this monotonic clock: the worker turns it on (performance.now). Off
   * when not given, for the other units' stand-in encoders give one cluster and then nothing while they test the rest.
   */
  encoderWatch?: { now: () => number };
  /**
   * endtail27: End's drain is over (each place on air at End has taken what was encoded before it, or was let go at
   * DRAIN_MS, or the drain was cut by a quit, Go live or the encoder starting again), told with End's own number.
   */
  drained?(id: number): void;
  recordClosed?(file: string, elapsedMs: number): void;
}

/**
 * The disk is asked to keep what has been written about this often (fdatasync), off the hot path: at the first write
 * after it, so the gap is this plus the wait for that write plus any delay of a busy computer. Never more than 10 s
 * apart is the promise (Session 31, MED-2): 8 s leaves room for both (9 s left under one; CI's Ubuntu once went 1 ms
 * over, 20 Nov 2026).
 */
const SYNC_EVERY_MS = 8000;
const RECORDING_FULL = driveFull('then record again', 'The recording stopped: its drive');

/** A recording's later part beside its first: "<name> part 2.mkv", "<name> part 3.mkv"... */
export const partFile = (first: string, n: number) => `${first.replace(/\.mkv$/u, '')} part ${String(n)}.mkv`;

const SAMPLE_RATE = 48_000;
const CHANNELS = 2;
/** The encoder's input may hold this much before frames are dropped (about 10 frames at 1080p). */
const ENCODER_BACKLOG = 32 * 1024 * 1024;
/** The connection may fall this far behind (about 10 s at 6 Mbps) before clusters are dropped. */
const PUSH_BACKLOG = 8 * 1024 * 1024;
/** Behind by more than this is "struggling". */
const PUSH_STRUGGLING = 1.5 * 1024 * 1024;
/** The recording's disk may be this far behind before the recording stops (rather than fill memory). */
const RECORD_BACKLOG = 256 * 1024 * 1024;
/** Waits before connecting again: longer each time, up to about 30 s. */
export const RECONNECT_DELAYS_MS = [1000, 2000, 4000, 8000, 15_000, 30_000];
/** A try on air this long counts as working: the next drop starts the waits again (S02 B1: on air, not started). */
const STEADY_MS = 30_000;
/**
 * A place not on air this long after its try started connects again, saying why (S02, n-a27-connecting option B): a
 * wait FFmpeg cannot see (no picture from the Program, no keyframe from the encoder) never goes on without end.
 */
export const PLACE_BOUND_MS = 30_000;
/** How long a connection's FFmpeg's last words are waited for once it has exited (its reason is read from them). */
const WORDS_AFTER_EXIT_MS = 2000;
/**
 * A hardware encoder that stops this many times within EARLY_EXITS_MS, each before it gave a picture, is left for the
 * next that works here, x264 in software at the end (bh-review, 16 Dec: one that failed at every start, its sessions
 * taken by another app, a driver reset or the computer back from sleep, was started again every second for good).
 */
export const EARLY_EXITS = 3;
export const EARLY_EXITS_MS = 60_000;
/**
 * An FFmpeg let go (letGo): how long one that may still finish (its input ended) has before it is asked to end
 * (SIGTERM), and how long it then has before it is killed (SIGKILL). FFmpeg's SIGTERM only sets a flag, which one
 * wedged (an encoder in the GPU, a connection in a write that never returns) never reads: encwatch2 (reviewer27's
 * SHOULD-1) and robust27 R27-1. On Windows kill() ends it at once either way (TerminateProcess).
 */
const FINISH_MS = 3000;
const KILL_AFTER_TERM_MS = 3000;
/**
 * The worker stopping (stop()): every FFmpeg still running is asked to end by STOP_TERM_MS and killed at STOP_KILL_MS
 * (one already asked, at once), so that none is left when worker.ts exits the worker, at STOP_EXIT_MS at the latest.
 */
export const STOP_TERM_MS = 2500;
export const STOP_KILL_MS = 3250;
export const STOP_EXIT_MS = 3500;

/** End's drain (endtail27; the owner's ruling of 10 Dec 2026): see StreamPipeline.drain. */
interface Drain {
  id: number;
  mark: number;
  /** Still taking the encoder's clusters from before End. */
  places: Connection[];
  /** Given all they will be given, their input ended: still sending it, until their FFmpeg exits. */
  finishing: Set<ChildProcess>;
  /** When DRAIN_MS from End is up (Date.now()'s clock), and its timer. */
  endsAt: number;
  bound: NodeJS.Timeout;
}

export function reconnectDelay(attempt: number): number {
  return RECONNECT_DELAYS_MS[Math.min(attempt, RECONNECT_DELAYS_MS.length - 1)] ?? 30_000;
}

/** Lower priority than the show: streaming must never slow a slide change. */
function belowNormal(pid: number | undefined): void {
  if (pid === undefined) return;
  try {
    setPriority(pid, 10);
  } catch {
    // Not allowed here: it runs at normal priority.
  }
}

/** Something written to a stream, without waiting: how far behind it is. */
const backlog = (s: { writableLength: number } | null | undefined) => s?.writableLength ?? 0;

/** Interleaved 32-bit float sound as numbers, without a copy unless its bytes sit at an odd place. */
function floats(pcm: Buffer, frames: number): Float32Array {
  const count = Math.min(Math.floor(pcm.length / 4), frames * CHANNELS);
  if (pcm.byteOffset % 4 === 0) return new Float32Array(pcm.buffer, pcm.byteOffset, count);
  const copy = new Float32Array(count);
  for (let i = 0; i < count; i++) copy[i] = pcm.readFloatLE(i * 4);
  return copy;
}

/** One place the encoded stream goes (the recording, or the connection): it waits for a keyframe, then takes every cluster. */
export interface Consumer {
  started: boolean;
  /** The first cluster's time, so it starts at 0. */
  offset: number;
  /** It fell behind: clusters are dropped until a picture starts one, then it goes on (see consumerTake). */
  skipping: boolean;
}

export const newConsumer = (): Consumer => ({ started: false, offset: 0, skipping: false });

const pictureStart = (c: MkvCluster) => c.startsPicture;

/**
 * What to give a consumer of the encoder's next cluster: at its first picture, the stream's header
 * and that cluster at time 0; then each cluster, its time counted from there. After it fell behind
 * (skipping), nothing until a picture starts a cluster, then on in the same timeline: a gap where
 * clusters were dropped, never a second header or a time going back. Session 15 found the connection
 * sent the header again and its times from 0 after falling behind, and FFmpeg then held every
 * packet's time where it had been: the stream froze. null: nothing to give yet.
 */
export function consumerTake(
  consumer: Consumer,
  cluster: MkvCluster,
  header: Buffer | null,
): Buffer[] | null {
  if (!consumer.started) {
    if (!pictureStart(cluster) || !header) return null;
    consumer.started = true;
    consumer.skipping = false;
    consumer.offset = cluster.timestamp;
    return [header, retimeCluster(cluster, 0)];
  }
  if (consumer.skipping) {
    if (!pictureStart(cluster)) return null;
    consumer.skipping = false;
  }
  return [retimeCluster(cluster, cluster.timestamp - consumer.offset)];
}

/** A plain-language reason the connection stopped, from FFmpeg's last words (already without the key). */
export function connectionMessage(lastLines: readonly string[], name = 'YouTube'): string {
  const text = lastLines.join(' ').toLowerCase();
  // First: FFmpeg also says "input/output error" after a certificate it could not check (OpenSSL on a
  // Mac, GnuTLS on Windows).
  if (
    /certificate verify failed|unable to get local issuer|self[- ]signed certificate|certificate has expired|certificate is not yet valid|peer certificate failed verification|unable to verify peer certificate/u.test(
      text,
    )
  )
    return 'The stream server’s certificate could not be checked, so nothing was sent. Check that this computer’s date and time are right.';
  if (/(resolve|name or service|getaddrinfo|nodename)/u.test(text))
    return `This computer cannot find ${name}’s address: the internet may be down.`;
  // FFmpeg on Windows has no strerror_r, so it says these three by number (S04, n-a27-connecting §8.4): its own
  // timeouts and a refusal it names are MinGW's errno (-138, -107); Winsock's own codes come through as they are (a
  // connect Windows gave up -10060, a connect refused -10061, a reset -10054 and an abort -10053).
  if (/(timed out|timeout|error number -(?:138|10060) occurred)/u.test(text))
    return `The connection to ${name} timed out.`;
  if (/(refused|error number -(?:107|10061) occurred)/u.test(text))
    return `${capital(name)} refused the connection.`;
  if (
    /(broken pipe|reset by peer|end of file|i\/o error|input\/output error|error number -(?:10054|10053) occurred)/u.test(
      text,
    )
  )
    return `The connection to ${name} dropped.`;
  if (/(tls|ssl|certificate|handshake)/u.test(text)) return `The secure connection to ${name} failed.`;
  // A 401 or 403 only as a number of its own: FFmpeg starts each line with its context's address in hex
  // ([tcp @ 000001f2a4015d80]), which can hold either (S05).
  if (/(unauthorized|forbidden|\b40[13]\b)/u.test(text))
    return `${capital(name)} did not accept the stream key.`;
  return `The connection to ${name} stopped.`;
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * FFmpeg's arguments for sending the encoded stream (Matroska on its input) to
 * an address. A secure address (rtmps://) is checked against this authorities
 * file when there is one (macOS: the system's; see ../tls.ts).
 */
export function connectionArgs(url: string, key: string, caFile: string | null): string[] {
  const secure = /^rtmps:\/\//iu.test(url) && caFile !== null;
  return [
    '-hide_banner',
    '-loglevel',
    'warning',
    '-nostats',
    '-progress',
    'pipe:2',
    '-stats_period',
    '1',
    '-f',
    'matroska',
    '-i',
    'pipe:0',
    '-map',
    '0',
    '-c',
    'copy',
    '-f',
    'flv',
    '-flvflags',
    'no_duration_filesize',
    // A connection that goes quiet for 10 s is treated as dropped.
    '-rw_timeout',
    '10000000',
    // Security PROC-1: the address is the library's; FFmpeg opens nothing but a stream to it (never a file).
    '-protocol_whitelist',
    'rtmp,rtmps,tcp,tls',
    ...(secure ? ['-ca_file', caFile] : []),
    // The key apart from the address (Session 28, decision 17): FFmpeg names the address in what it says,
    // so the key never shows there. It is still on FFmpeg's command line, which other programs on this
    // computer can read while it is live (the admin guide says so).
    '-rtmp_playpath',
    key,
    url.replace(/\/+$/u, ''),
  ];
}

const offLive = (): WorkerLive => ({
  state: 'off',
  since: null,
  health: 'off',
  bitrateKbps: null,
  speed: null,
  backlogBytes: 0,
  reconnects: 0,
  retryAt: null,
  message: null,
});

/** One place the stream goes and its own connection (Session 28: up to three, from one encode). */
class Connection {
  /** Its FFmpeg; a spawn that fails can leave it without stdio, so each use checks. */
  pusher: ChildProcess | null = null;
  consumer: Consumer | null = null;
  progress: Progress | null = null;
  /** Since when the place has waited for its try to be on air (a try an encoder started again takes over its clock). */
  boundFrom = 0;
  /** When its try went on air (null: not on air). */
  onAirAt: number | null = null;
  lines: string[] = [];
  attempts = 0;
  retryTimer: NodeJS.Timeout | null = null;
  live: WorkerLive = offLive();
  /**
   * S17 (the lead's ruling A): the place went from on air to reconnecting only because the Program changed size, a
   * planned restart of the encoder. Set each way it comes to reconnect: by that restart, or not (any other restart, a
   * drop, a try that cannot start, the bound), so it is read only while the place reconnects (withPlanned).
   */
  planned = false;

  constructor(
    readonly id: string,
    readonly url: string,
    readonly key: string,
    readonly name: string,
  ) {}
}

export class StreamPipeline {
  private ffmpeg = '';
  /** The certificate authorities a secure connection is checked against (null: FFmpeg's own). */
  private caFile: string | null = null;
  private preset: StreamPreset | null = null;
  private encoder: EncoderChoice | null = null;
  private encoderName: string | null = null;
  private platform: NodeJS.Platform = process.platform;
  /** When the current encoder choice stopped before giving a picture (Date.now), within EARLY_EXITS_MS. */
  private earlyExits: number[] = [];
  /** Encoders that stopped one after another, none giving a picture; the wait before the next (startAgain). */
  private failedStarts = 0;
  private startHeld = false;
  private startTimer: NodeJS.Timeout | undefined;
  /** The encoders left for kept stopping (switchEncoder): never chosen again by this worker. */
  private readonly leftEncoders: string[] = [];
  private encodeProcess: ChildProcessWithoutNullStreams | null = null;
  private readonly clock = new ClockSteps();
  /** FFmpegs let go that have not gone yet (letGo): whether each was asked to end, how to ask it, and its timers. */
  private readonly letGone = new Map<
    ChildProcess,
    { asked: boolean; ask: () => void; timers: NodeJS.Timeout[] }
  >();
  /** Recording files ended that have not closed yet (endRecordFile): stop()'s barrier waits for them. */
  private readonly endingFiles = new Set<WriteStream>();
  /** Set by stop(): every FFmpeg gone and every recording file closed (allGone). */
  private stopped: Promise<void> | null = null;
  private lastGone: (() => void) | null = null;
  private writer: MkvWriter | null = null;
  private header: Buffer | null = null;
  private format: { width: number; height: number; format: 'I420' | 'NV12' | 'BGRA' | 'RGBA' } | null = null;
  private lastFrame: Buffer | null = null;
  /** lastFrame came before the Program's new size or layout: never given to an encoder told the new one. */
  private oldFrame = false;
  private samples = 0;
  private frames = 0;
  /** By a clock nobody can set (monotonic): set on by a few seconds, that much silence was written at once (alpha.31). */
  private lastAudioAt = 0;
  private silenceTimer: NodeJS.Timeout | null = null;
  private statusTimer: NodeJS.Timeout | null = null;
  private stopping = false;
  private encodeProgress: Progress | null = null;
  private dropped = 0;
  private error: string | null = null;
  private keys: string[] = [];

  // ---- going live: each place's own connection, the profile's own first (none: not live)
  private connections: Connection[] = [];
  /** The time of the newest cluster the encoder in use has given (ms on its timeline; endtail27's End mark is read on it). */
  private lastOut = -Infinity;
  /**
   * endtail27: End's drain. The places on air at End, still taking what the encoder had been given before End: every
   * cluster that starts at or before the End mark is sent whole (the sound given until End, so its pictures too), and
   * at the first that starts after it each is let go as at End (the lead's ruling 2: at most one cluster past End). At
   * most DRAIN_MS; End's number is told when it is over (hooks.drained). The mark is in ms on the encoder's own
   * timeline: its output clusters' times as the splitter reads them (lastOut's), before consumerTake counts them
   * from a place's own start (Consumer.offset). An encoder started again starts a new timeline: the drain ends.
   *
   * The owner's ruling of 10 Dec 2026 ("End stream waits up to 30 s for the recording to finish"): a place given all
   * that, or on air at End with the encoder already past the mark, is not let go FINISH_MS later as before. Its input
   * ends and it is let finish sending what it was given, on its own (`finishing`): its FFmpeg exits once it has. The
   * drain is over once every place is done, or at DRAIN_MS from End, or cut (Stop waiting, Go live, the encoder
   * starting again, a quit); then each place still sending is asked to end. On CI (trial6 and trial7, S5, under the full
   * suite's load) the drain was over about 9.4 s after End and the stream's last 11 to 13 s never reached the receiver.
   */
  private drain: Drain | null = null;

  // ---- recording
  private recordFile: WriteStream | null = null;
  /** The part's own file descriptor, for fdatasync (null between parts). */
  private recordFd: number | null = null;
  private recordConsumer: Consumer | null = null;
  /** The recording's first file, the number of the part being written, and the most a part may hold. */
  private firstFile = '';
  /** The latest Record's number (record), given back in every status: WorkerRecording.ask. */
  private recordAsk: number | null = null;
  private part = 1;
  private partBytes = RECORD_PART_BYTES;
  /** Bytes written to every part so far (the rate counts across parts). */
  private recordedBytes = 0;
  private lastSync = 0;
  private syncing = false;
  private syncFailed = false;
  /**
   * The encoder stopped while recording: the recording goes on in a new file
   * once the encoder is back and has a picture (its new stream has a header
   * of its own), and not before. When Drashti itself goes down, the encoder
   * is often the first to go, and a file made in that moment would be left
   * behind as an empty extra part.
   */
  private rollWaiting = false;
  /**
   * The stream's page has sent a picture or sound since this encoder started. A held recording goes on
   * only then: an encoder started again goes on by itself, on the last picture and silence, so its own
   * first picture is no sign Drashti is still there. With every keyframe starting a cluster (alpha.15),
   * that picture came within 1.5 s of the encoder going down on CI's Windows (5 Nov 2026).
   */
  private programSinceStart = false;
  /** A fresh source picture, rather than only sound or a repeated held picture. */
  private pictureSinceStart = false;
  /** The recording whose drive has been asked for its room and has not answered yet: the next one's may be another. */
  private askingRoom: string | null = null;
  private keepFree = 2 * 1024 ** 3;
  private recording: WorkerRecording = {
    state: 'off',
    file: null,
    since: null,
    bytes: 0,
    rate: null,
    freeBytes: null,
    message: null,
  };
  private bytesSeen: { at: number; bytes: number }[] = [];
  /** How loud what the encoder is given is, and how long it has been quiet (No sound, Session 31). */
  private readonly meter = new SoundMeter(SAMPLE_RATE, CHANNELS);
  /** What each part was doing when a place does not get on air, or stops (./stall-watch.ts): it says, never decides. */
  private readonly watch: StallWatch | null;
  /** The encoder watchdog (./encoder-watch.ts): an encoder that gives nothing while given pictures starts again. */
  private readonly encoderWatch: EncoderWatch | null;

  constructor(private readonly hooks: PipelineHooks) {
    this.watch = hooks.stallWatch === undefined ? this.ownWatch() : hooks.stallWatch;
    const now = hooks.encoderWatch?.now;
    this.encoderWatch = now
      ? new EncoderWatch({
          now,
          say: (line) => {
            this.log('warn', line);
          },
        })
      : null;
  }

  /** The pipeline's own stall watch; none if it cannot be made, for the stream never waits on it. */
  private ownWatch(): StallWatch | null {
    try {
      return new StallWatch({
        say: (level, line) => {
          this.log(level, line);
        },
        keys: () => this.keys,
      });
    } catch {
      return null;
    }
  }

  /** Tell the stall watch: whatever it does, never in the stream's way. */
  private watching(tell: (watch: StallWatch) => void): void {
    if (!this.watch) return;
    try {
      tell(this.watch);
    } catch {
      // It only says; the stream goes on without it.
    }
  }

  private log(level: 'info' | 'warn', message: string): void {
    this.hooks.log(level, redact(message, this.keys));
  }

  status(): WorkerStatus {
    return {
      encoder: this.encoder ? { ...this.encoder } : null,
      encoding: this.encodeProcess !== null,
      fps: this.encodeProgress?.fps ?? null,
      droppedFrames: this.dropped + (this.encodeProgress?.dropFrames ?? 0),
      live: this.redacted(this.withPlanned(this.overallLive())),
      destinations: this.connections.map((c) => ({ id: c.id, name: c.name, ...this.redacted(c.live) })),
      recording: { ...this.recording, ...(this.recordAsk !== null ? { ask: this.recordAsk } : {}) },
      error: this.error,
      quietMs: this.meter.quietMs(),
    };
  }

  private report(): void {
    this.hooks.status(this.status());
  }

  /** Get ready: the encoder is found now, and starts with the first frame. */
  async start(options: {
    ffmpeg: string;
    platform: NodeJS.Platform;
    preset: StreamPreset;
    encoder: string | null;
    caFile: string | null;
    searchAtLeastMs?: number;
  }): Promise<void> {
    this.ffmpeg = options.ffmpeg;
    this.caFile = options.caFile;
    this.preset = options.preset;
    this.platform = options.platform;
    this.encoderName = options.encoder;
    this.statusTimer ??= setInterval(() => {
      this.tick();
    }, 1000);
    const known = options.encoder
      ? (encoderCandidates(options.platform).find((c) => c.name === options.encoder) ?? null)
      : null;
    if (!known && options.searchAtLeastMs)
      await new Promise((resolve) => setTimeout(resolve, options.searchAtLeastMs));
    this.encoder = known ?? (await pickEncoder(options.ffmpeg, options.platform, options.preset));
    if (!this.encoder) {
      this.error = 'No H.264 encoder works on this computer, so it cannot stream or record.';
      this.log('warn', this.error);
    } else this.log('info', `Encoder: ${this.encoder.label}`);
    this.report();
    this.maybeStartEncoder();
  }

  // ---- frames and sound in ------------------------------------------------------------

  /** A message from the stream's page. */
  fromProgram(message: FromProgram): void {
    if (this.stopping) return;
    if (message.kind === 'format') {
      const next = { width: message.width, height: message.height, format: message.format };
      const changed = this.format !== null && JSON.stringify(this.format) !== JSON.stringify(next);
      // Before the encoder starts again: it is told how its pictures are laid out only as it starts.
      this.format = next;
      if (changed) this.oldFrame = true;
      if (changed && this.encodeProcess) {
        // A new size (another preset): the encoder starts again.
        this.log('info', 'The Program changed size: the encoder starts again');
        this.restartEncoder(true);
      }
      this.maybeStartEncoder();
      return;
    }
    if (message.kind === 'video') {
      // A frame that is not the size announced (a capture being replaced) is not handed on.
      const f = this.format;
      const expected = f ? f.width * f.height * (f.format === 'I420' || f.format === 'NV12' ? 1.5 : 4) : -1;
      if (message.data.byteLength !== expected) return;
      this.lastFrame = Buffer.from(message.data);
      this.oldFrame = false;
      this.programSinceStart = true;
      this.maybeStartEncoder();
      // A fresh picture, also when it started the encoder just now (it is that encoder's first picture: a still slide
      // sends no other); set after the start, which counts afresh from its own first picture.
      this.pictureSinceStart = true;
      return;
    }
    this.programSinceStart = true;
    this.lastAudioAt = monotonic();
    // Sound the capture's queue dropped (its frames' own times say so) keeps its place as silence (P1).
    const lost = this.timeline.before(message.timestamp, message.frames);
    if (lost > 0) this.writeSilence(lost);
    this.writeAudio(Buffer.from(message.data), message.frames);
  }

  private maybeStartEncoder(): void {
    if (
      this.encodeProcess ||
      !this.encoder ||
      !this.preset ||
      !this.format ||
      !this.lastFrame ||
      this.startHeld ||
      this.stopping
    )
      return;
    if (this.connections.length === 0 && this.recording.state === 'off') return;
    this.startEncoder();
  }

  private startEncoder(): void {
    const preset = this.preset;
    const format = this.format;
    const encoder = this.encoder;
    if (!preset || !format || !encoder) return;
    this.writer = new MkvWriter(
      { ...format, fps: preset.fps },
      { sampleRate: SAMPLE_RATE, channels: CHANNELS },
    );
    this.samples = 0;
    this.frames = 0;
    this.timeline.reset();
    this.lastOut = -Infinity;
    this.header = null;
    this.programSinceStart = false;
    this.pictureSinceStart = false;
    const args = [
      '-hide_banner',
      '-loglevel',
      'warning',
      '-nostats',
      '-progress',
      'pipe:2',
      '-stats_period',
      '1',
      '-f',
      'matroska',
      '-i',
      'pipe:0',
      '-map',
      '0:v:0',
      '-map',
      '0:a:0',
      ...colourArgs(format.format),
      ...videoArgs(encoder.name, preset),
      ...audioArgs(preset),
      // Default time-sized clusters can bury a keyframe behind earlier video.
      // Fresh connections must be able to start at every encoded keyframe.
      '-cluster_time_limit',
      '0',
      '-f',
      'matroska',
      'pipe:1',
    ];
    const child = spawn(this.ffmpeg, args, { stdio: 'pipe', windowsHide: true, env: ffmpegEnv() });
    belowNormal(child.pid);
    this.encodeProcess = child;
    this.encoderWatch?.started();
    this.log(
      'info',
      `Encoding started (${encoder.label}, ${preset.width}x${preset.height}, ${preset.videoKbps} kbps)`,
    );
    this.watching((w) => {
      w.encoderStarted();
    });
    /** Whether this encoder gave a picture (a cluster): one that stops after that is started again, never left. */
    let gave = false;
    // This encoder's own reader: what an encoder that has been replaced still writes reaches nobody.
    const splitter = new MkvSplitter(
      (header) => {
        if (this.encodeProcess === child) this.header = header;
      },
      (cluster) => {
        if (this.encodeProcess !== child) return;
        if (!gave) {
          gave = true;
          this.earlyExits = [];
          this.failedStarts = 0;
        }
        this.toConsumers(cluster);
      },
    );
    child.stdout.on('data', (chunk: Buffer) => {
      if (this.encodeProcess !== child) return;
      try {
        splitter.push(chunk);
      } catch (error) {
        this.log('warn', `The encoder's output could not be read: ${String(error)}`);
        this.restartEncoder();
      }
    });
    const lines: string[] = [];
    const reader = new ProgressReader(
      (p) => {
        this.encodeProgress = p;
        if (this.encodeProcess !== child) return;
        this.encoderWatch?.progress(p.frame);
        this.watching((w) => {
          w.encoderProgress(p);
        });
      },
      (line) => {
        lines.push(line);
        if (lines.length > 20) lines.shift();
        this.log('warn', `[encoder] ${line}`);
      },
    );
    child.stderr.on('data', (chunk: Buffer) => {
      reader.push(chunk);
    });
    child.stdin.on('error', () => undefined);
    /** This encoder went (it stopped, or never started): true when it was the current one, not stopped on purpose. */
    const gone = (): boolean => {
      if (this.encodeProcess !== child) return false;
      this.encodeProcess = null;
      child.stdin.end();
      return !this.stopping;
    };
    /** Stream says so at once; the recording waits for the next encoder, which starts in a second. */
    const startAgain = () => {
      if (!gave && this.keepsStopping(encoder)) {
        this.switchEncoder(encoder);
        return;
      }
      this.error = 'The encoder stopped. Trying to start it again.';
      this.holdRecording();
      this.reconnectForNewEncoder();
      this.report();
      // A fresh picture starts the next at once, but the one after it too failing, 30 pictures a second would start 30.
      this.startHeld = !gave && ++this.failedStarts > 1;
      clearTimeout(this.startTimer);
      this.startTimer = setTimeout(() => {
        this.startHeld = false;
        this.maybeStartEncoder();
      }, 1000);
    };
    child.on('error', (error) => {
      if (!gone()) return;
      this.watching((w) => {
        w.encoderEnded((error as NodeJS.ErrnoException).code ?? null);
      });
      this.log('warn', `The encoder could not start: ${error.message}`);
      startAgain();
    });
    child.on('exit', (code) => {
      if (!gone()) return;
      this.watching((w) => {
        w.encoderEnded(code);
      });
      this.log('warn', `The encoder stopped (code ${String(code)}); starting it again`);
      startAgain();
    });
    child.stdin.write(this.writer.header());
    // Sound keeps the clock; without any for a moment, silence takes its place.
    this.lastAudioAt = monotonic();
    this.silenceTimer ??= setInterval(() => {
      this.fillSilence();
    }, 50);
  }

  /** This stop, before a picture: whether `encoder` (hardware) has now stopped EARLY_EXITS times in EARLY_EXITS_MS. */
  private keepsStopping(encoder: EncoderChoice): boolean {
    if (!encoder.hardware) return false;
    const now = Date.now();
    this.earlyExits = [...this.earlyExits.filter((at) => now - at < EARLY_EXITS_MS), now];
    return this.earlyExits.length >= EARLY_EXITS;
  }

  /**
   * `failed` kept stopping before giving a picture (keepsStopping): never started again here, and the next encoder that
   * works takes its place, found as at the start (a test encode each), x264 at the end. Until then the stream and the
   * recording wait as for any stop. The status then names the new one: the panel's "Encoder:" line, and the name the
   * service gives every later start (stream-service fromWorker), so End then Go live, or a new worker, uses it too.
   */
  private switchEncoder(failed: EncoderChoice): void {
    this.earlyExits = [];
    this.leftEncoders.push(failed.name);
    this.encoder = null;
    this.error = `${failed.label} keeps stopping. Drashti is switching to another encoder.`;
    this.log(
      'warn',
      `${failed.label} stopped ${String(EARLY_EXITS)} times before giving a picture: finding another`,
    );
    this.holdRecording();
    this.reconnectForNewEncoder();
    this.report();
    const preset = this.preset;
    if (!preset) return;
    // A search that cannot run (FFmpeg not started at all) finds none, as one whose every test encode fails.
    void pickEncoder(this.ffmpeg, this.platform, preset, undefined, this.leftEncoders)
      .catch(() => null)
      .then((next) => {
        if (this.stopping || this.encoder) return;
        this.encoder = next;
        if (next) {
          this.encoderName = next.name;
          this.error = `${failed.label} kept stopping. Drashti switched to ${next.label}.`;
          this.log('info', `Encoder: ${next.label}`);
        } else {
          this.error = 'No H.264 encoder works on this computer, so it cannot stream or record.';
          this.log('warn', this.error);
        }
        this.report();
        this.maybeStartEncoder();
      });
  }

  /** `planned`: the Program changed size (S17), the one restart that is no failure. */
  private restartEncoder(planned = false): void {
    const child = this.encodeProcess;
    this.encodeProcess = null;
    // What it still writes reaches nobody: it is asked to end at once.
    if (child) this.letGo(child, 0);
    this.holdRecording();
    this.reconnectForNewEncoder(planned);
    this.maybeStartEncoder();
  }

  /**
   * An FFmpeg let go (encwatch2; robust27 R27-1): its input ends now, it is asked to end (SIGTERM) `finishMs` later if it
   * has not gone, and killed (SIGKILL) KILL_AFTER_TERM_MS after that. It is kept until it has gone, its timers ending
   * with it, so that stop() can make it go before the worker exits.
   */
  private letGo(child: ChildProcess, finishMs: number): void {
    if (this.letGone.has(child) || child.exitCode !== null || child.signalCode !== null) return;
    const timers: NodeJS.Timeout[] = [];
    const later = (ms: number, run: () => void) => {
      const timer = setTimeout(run, ms);
      timer.unref();
      timers.push(timer);
    };
    const kept = {
      asked: false,
      ask: () => {
        if (kept.asked || !this.letGone.has(child)) return;
        kept.asked = true;
        child.kill();
        later(KILL_AFTER_TERM_MS, () => {
          if (this.letGone.has(child)) child.kill('SIGKILL');
        });
      },
      timers,
    };
    this.letGone.set(child, kept);
    const gone = () => {
      for (const timer of timers) clearTimeout(timer);
      if (this.letGone.delete(child) && this.letGone.size === 0) this.lastGone?.();
    };
    child.once('exit', gone);
    child.once('close', gone);
    child.stdin?.end();
    if (finishMs <= 0) kept.ask();
    else later(finishMs, kept.ask);
  }

  /**
   * The encoder started again: its pictures start a new timeline (and may have new settings), which
   * a connection already sending cannot take in the middle of its stream. So the connection starts
   * again too, at once, and YouTube sees a short reconnection.
   */
  private reconnectForNewEncoder(planned = false): void {
    // What End's drain was waiting for was the old encoder's: it gives nothing more (endtail27).
    this.drainOver();
    for (const c of this.connections) {
      const child = c.pusher;
      if (!child) continue;
      c.pusher = null;
      c.consumer = null;
      this.letGo(child, FINISH_MS);
      if (this.stopping) continue;
      if (c.live.state === 'live') {
        // On air, it says so until its new try is on air, which has the place's bound from now (S02 B2). Not on air,
        // the place's clock goes on: an encoder started again and again never keeps a place waiting without end (P8).
        this.offAir(c);
        c.boundFrom = Date.now();
        c.planned = planned;
        c.live = {
          ...c.live,
          state: 'reconnecting',
          health: 'reconnecting',
          bitrateKbps: null,
          speed: null,
          message: `The encoder started again, so the connection to ${c.name} is starting again.`,
        };
      } else if (!planned) c.planned = false;
      this.log(
        'info',
        this.connections.length > 1
          ? `The encoder started again, and so does the connection to ${c.name}`
          : 'The encoder started again, and so does the connection',
      );
      this.connect(c);
    }
  }

  private writeAudio(pcm: Buffer, frames: number): void {
    const child = this.encodeProcess;
    const writer = this.writer;
    const preset = this.preset;
    if (!child || !writer || !preset) return;
    // Given pictures, also when its input is full and they are held back (./encoder-watch.ts).
    this.encoderWatch?.fed();
    if (backlog(child.stdin) > ENCODER_BACKLOG * 2) return;
    for (const part of writer.block(AUDIO_TRACK, this.samples / SAMPLE_RATE, pcm)) child.stdin.write(part);
    this.samples += frames;
    this.meter.add(floats(pcm, frames), frames);
    // One frame for every 1/fps s of sound.
    const due = Math.floor((this.samples * preset.fps) / SAMPLE_RATE);
    while (this.frames < due) {
      const frame = this.oldFrame ? null : this.lastFrame;
      if (frame && backlog(child.stdin) < ENCODER_BACKLOG) {
        for (const part of writer.block(VIDEO_TRACK, this.frames / preset.fps, frame))
          child.stdin.write(part);
      } else if (frame) this.dropped++;
      this.frames++;
    }
  }

  /** When a quiet stretch is due as silence (./silence-fill.ts). */
  private readonly silence = new SilenceFill();
  /** Where the sound has got to in the capture's own time (./sound-timeline.ts). */
  private readonly timeline = new SoundTimeline(SAMPLE_RATE);

  /** No sound for a moment (the page stalled, or has none): silence keeps time. */
  private fillSilence(): void {
    if (!this.encodeProcess) return;
    const now = monotonic();
    const quiet = this.silence.due(now, this.lastAudioAt);
    if (quiet === 0) return;
    this.lastAudioAt = now;
    if (quiet === null) return;
    const frames = Math.round((quiet * SAMPLE_RATE) / 1000);
    // It stands for the capture's time that follows: the sound that waited meanwhile is not filled twice.
    this.timeline.filled(frames);
    this.writeSilence(frames);
  }

  /** `frames` of silence, in blocks of 0.1 s at most. */
  private writeSilence(frames: number): void {
    for (let left = frames; left > 0; left -= 4800) {
      const n = Math.min(4800, left);
      this.writeAudio(Buffer.alloc(n * CHANNELS * 4), n);
    }
  }

  // ---- out ------------------------------------------------------------------------------

  private toConsumers(cluster: MkvCluster): void {
    this.lastOut = Math.max(this.lastOut, cluster.timestamp);
    this.encoderWatch?.cluster();
    this.hooks.cluster?.(cluster);
    this.watching((w) => {
      w.encoderCluster(cluster.startsPicture, cluster.timestamp);
    });
    // Starting a process alone is not recovery: wait for encoded pictures after fresh Program input.
    if (this.error && this.pictureSinceStart && this.header && pictureStart(cluster)) {
      this.error = null;
      this.report();
    }
    // A recording held while the encoder was down goes on, in a new file, from the new encoder's first picture
    // once the stream's page has sent something since it started (programSinceStart).
    if (this.rollWaiting && this.programSinceStart && this.header && pictureStart(cluster)) {
      this.rollWaiting = false;
      this.rollRecording();
    } else if (
      this.recordFile &&
      this.recordConsumer?.started &&
      this.header &&
      pictureStart(cluster) &&
      this.recording.bytes >= this.partBytes
    ) {
      // A part full: the next goes on from this picture, with its own header (Session 31, MED-2).
      this.log('info', `The recording goes on in part ${String(this.part + 1)}`);
      this.rollRecording();
    }
    if (this.recordConsumer && this.recordFile) {
      const out = consumerTake(this.recordConsumer, cluster, this.header);
      if (out) this.writeRecording(out);
    }
    // Each place on its own: one falling behind never holds another (or the recording) up.
    for (const c of this.connections) {
      const consumer = c.consumer;
      const stdin = c.pusher?.stdin;
      if (!consumer || !stdin) continue;
      if (backlog(stdin) > PUSH_BACKLOG) {
        // Too far behind: drop until the next keyframe, the times going on, and count what is lost
        // (a cluster is ~0.1 s).
        consumer.skipping = true;
        this.dropped += Math.max(1, Math.round((this.preset?.fps ?? 30) / 10));
        continue;
      }
      const starting = !consumer.started;
      const resuming = consumer.skipping;
      const out = consumerTake(consumer, cluster, this.header);
      if (out) {
        const to = this.connections.length > 1 ? ` to ${c.name}` : '';
        if (starting) this.log('info', `Sending${to}, from a keyframe`);
        else if (resuming) this.log('info', `Sending${to} again, from a keyframe, after falling behind`);
        for (const part of out) stdin.write(part);
        const pusher = c.pusher;
        if (starting && pusher)
          this.watching((w) => {
            w.tryKeyframe(c, pusher);
          });
      }
    }
    // End's drain (endtail27): each place takes what was encoded before End, a cluster that starts at or before the
    // End mark whole; at the first that starts after it, it is let go. Both times are the encoder's (not the place's
    // own, from its offset). One too far behind to take more is let go at once: what it has not taken could not reach
    // it in time.
    const drain = this.drain;
    if (drain)
      for (const c of [...drain.places]) {
        const consumer = c.consumer;
        const stdin = c.pusher?.stdin;
        if (!consumer || !stdin || cluster.timestamp > drain.mark || backlog(stdin) > PUSH_BACKLOG) {
          this.drained(c);
          continue;
        }
        const out = consumerTake(consumer, cluster, this.header);
        if (out) for (const part of out) stdin.write(part);
      }
  }

  // ---- recording -----------------------------------------------------------------------

  record(file: string, keepFreeBytes: number, partBytes = RECORD_PART_BYTES, ask?: number): void {
    this.stopRecording();
    this.recordAsk = ask ?? null;
    this.keepFree = keepFreeBytes;
    this.partBytes = partBytes;
    this.firstFile = file;
    this.part = 1;
    this.recordedBytes = 0;
    this.lastSync = Date.now();
    this.syncFailed = false;
    const free = this.freeBytes(file);
    if (free !== null && free < keepFreeBytes) {
      this.recording = { ...this.recording, state: 'off', message: this.lowSpace(free) };
      this.report();
      return;
    }
    this.openRecording(file);
    this.maybeStartEncoder();
    this.report();
  }

  private openRecording(file: string): void {
    // Opened here, at once and only if no file has the name (never over one), so its descriptor is
    // known for fdatasync from the first byte.
    let fd: number;
    try {
      fd = openSync(file, 'wx');
    } catch (error) {
      this.log(
        'warn',
        `The recording could not be written: ${error instanceof Error ? error.message : String(error)}`,
      );
      this.stopRecording(this.recordingWriteFailure(error));
      return;
    }
    this.openOn(file, fd);
  }

  private openOn(file: string, fd: number): void {
    // Given a descriptor, Node leaves its path out: whoever hears it close needs it (onRecordClosed30).
    const out = Object.assign(createWriteStream(file, { fd }), { path: file });
    const first = this.firstFile;
    out.on('error', (error) => {
      this.log('warn', `The recording could not be written: ${error.message}`);
      // A recording before this one, its last bytes still on their way: this one goes on.
      if (this.firstFile === first) this.stopRecording(this.recordingWriteFailure(error));
    });
    this.recordFile = out;
    this.recordFd = fd;
    this.recordConsumer = newConsumer();
    // A later part carries the recording on: its start, and how fast it grows, stay as they were.
    const goingOn = this.recording.state === 'recording';
    this.followClock();
    this.recording = {
      state: 'recording',
      file,
      since: goingOn ? this.recording.since : Date.now(),
      bytes: 0,
      rate: goingOn ? this.recording.rate : null,
      freeBytes: this.freeBytes(file),
      message: null,
    };
    if (!goingOn) this.bytesSeen = [];
    this.log('info', this.part > 1 ? `Recording: part ${String(this.part)}` : 'Recording started');
  }

  /** The encoder is down: the recording's file is finished, and the next one waits for the encoder (rollWaiting). */
  private holdRecording(): void {
    if (!this.recordFile) return;
    this.endRecordFile(this.recordFile);
    this.recordFile = null;
    this.recordFd = null;
    this.recordConsumer = null;
    this.rollWaiting = true;
  }

  /**
   * The encoder started again, or the part is full: the recording carries on in a new part beside the
   * first, numbered on from the last, the first free number (a file already there is never written over).
   */
  private rollRecording(): void {
    if (!this.firstFile) return;
    for (let n = this.part + 1; n <= this.part + 1000; n++) {
      const file = partFile(this.firstFile, n);
      let fd: number;
      try {
        fd = openSync(file, 'wx');
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'EEXIST') continue;
        this.log(
          'warn',
          `The recording could not be written: ${error instanceof Error ? error.message : String(error)}`,
        );
        this.failRecording(this.recordingWriteFailure(error));
        return;
      }
      this.endRecordFile(this.recordFile);
      this.part = n;
      this.openOn(file, fd);
      return;
    }
    this.failRecording('The recording stopped: the file could not be written.');
  }

  private recordingWriteFailure(error: unknown): string {
    return isFull(error) ? RECORDING_FULL : 'The recording stopped: the file could not be written.';
  }

  /** The next part could not be made: the recording ends here, saying why (the stream goes on). */
  private failRecording(message: string): void {
    this.rollWaiting = false;
    this.endRecordFile(this.recordFile);
    this.recordFile = null;
    this.recordFd = null;
    this.recordConsumer = null;
    this.recording = { ...this.recording, state: 'off', rate: null, message };
    this.log('info', `Recording stopped: ${message}`);
    this.quietIfIdle();
    this.report();
  }

  /**
   * A recording file is finished: what is queued for it is written, then it closes. It is kept until it has closed, so
   * that the worker, stopping, never exits with a part's last writes still queued (reviewer27's SHOULD-1 on encwatch2).
   */
  private endRecordFile(out: WriteStream | null, failed = false): void {
    if (!out) return;
    if (!out.closed && !this.endingFiles.has(out)) {
      this.endingFiles.add(out);
      if (!failed && this.recording.since !== null)
        onRecordClosed30(out, Math.max(0, Date.now() - this.recording.since), (file, elapsedMs) =>
          this.hooks.recordClosed?.(file, elapsedMs),
        );
      out.once('close', () => {
        this.endingFiles.delete(out);
        if (out.bytesWritten === 0) this.removeEmpty(String(out.path));
      });
    }
    out.end();
  }

  /** Stopped before its first picture: the file made for it holds nothing, and plays nowhere. */
  private removeEmpty(file: string): void {
    try {
      unlinkSync(file);
    } catch {
      // It stays, empty.
    }
  }

  private writeRecording(parts: Buffer[]): void {
    const out = this.recordFile;
    if (!out) return;
    if (backlog(out) > RECORD_BACKLOG) {
      this.stopRecording('The recording stopped: the drive could not keep up.');
      return;
    }
    for (const part of parts) {
      out.write(part);
      this.recording.bytes += part.length;
      this.recordedBytes += part.length;
    }
  }

  /**
   * About every 10 s the disk is asked to keep what has been written (fdatasync), so a power cut loses
   * seconds, not minutes: one at a time, never waited for (Session 31, MED-2). A clock set back counts as time gone by.
   */
  private keepOnDisk(now: number): void {
    const out = this.recordFile;
    const fd = this.recordFd;
    if (
      !out ||
      fd === null ||
      this.syncing ||
      out.writableEnded ||
      Math.abs(now - this.lastSync) < SYNC_EVERY_MS
    )
      return;
    this.syncing = true;
    this.lastSync = now;
    (this.hooks.datasync ?? fdatasync)(fd, (error) => {
      this.syncing = false;
      if (!error || this.syncFailed || this.recordFd !== fd) return;
      this.syncFailed = true;
      this.log('warn', `The recording could not be kept on the disk as it goes: ${error.message}`);
      this.stopRecording(
        isFull(error)
          ? RECORDING_FULL
          : 'The recording stopped: the drive could not keep what was written. Check that it is still connected.',
      );
    });
  }

  stopRecording(message?: string): void {
    const held = this.rollWaiting;
    this.rollWaiting = false;
    if (!this.recordFile && !held) {
      if (message) this.recording.message = message;
      return;
    }
    this.endRecordFile(this.recordFile, message !== undefined);
    this.recordFile = null;
    this.recordFd = null;
    this.recordConsumer = null;
    this.recording = { ...this.recording, state: 'off', rate: null, message: message ?? null };
    this.log('info', message ? `Recording stopped: ${message}` : 'Recording stopped');
    this.quietIfIdle();
    this.report();
  }

  private freeBytes(file: string): number | null {
    if (this.hooks.freeBytes) return this.hooks.freeBytes(dirname(file));
    try {
      return diskFreeBytes(dirname(file));
    } catch {
      return null;
    }
  }

  /** The room left, each second: never waited for, since a drive that has gone or spins up answers late or never. */
  private lookAtRoom(file: string): void {
    if (!this.hooks.freeBytesLater) {
      this.room(this.freeBytes(file));
      return;
    }
    if (this.askingRoom === file) return;
    this.askingRoom = file;
    void this.hooks.freeBytesLater(dirname(file)).then((free) => {
      if (this.askingRoom === file) this.askingRoom = null;
      if (this.recordFile && this.recording.file === file) this.room(free);
    });
  }

  private room(free: number | null): void {
    this.recording = { ...this.recording, freeBytes: free };
    if (free !== null && free < this.keepFree) this.stopRecording(this.lowSpace(free));
  }

  private lowSpace(free: number): string {
    const gb = (Math.floor((Math.max(0, free) * 10) / 1024 ** 3) / 10).toFixed(1);
    return `The recording stopped: only ${gb} GB is free on that drive, and Drashti keeps 2 GB free. The stream goes on.`;
  }

  // ---- going live -----------------------------------------------------------------------

  goLive(url: string, key: string, more: readonly { id: string; url: string; key: string }[] = []): void {
    // Asked again (the worker started again): each place starts afresh, keeping when it first went on air.
    const before = new Map(this.connections.map((c) => [c.id, c.live.since]));
    this.drainOver();
    for (const c of this.connections) this.drop(c);
    // One place is YouTube's, as ever; with several, each is called by its address (Session 28).
    const several = more.length > 0;
    this.connections = [
      new Connection('', url, key, several ? placeName(url) : 'YouTube'),
      ...more.map((m) => new Connection(m.id, m.url, m.key, placeName(m.url))),
    ];
    // Those before too: a connection let go may still speak, naming the key it was given.
    this.keys = [...new Set([...this.keys, ...this.connections.map((c) => c.key)])];
    for (const c of this.connections) {
      c.live = {
        ...offLive(),
        state: 'connecting',
        since: before.get(c.id) ?? null,
        health: 'reconnecting',
        message: `Connecting to ${c.name}…`,
      };
      c.boundFrom = Date.now();
      this.connect(c);
    }
    this.maybeStartEncoder();
    this.report();
  }

  private connect(c: Connection): void {
    if (!this.connections.includes(c) || this.stopping) return;
    c.retryTimer = null;
    // This try's own last words (review3 N1): a try let go may still speak after the next has started, and what it
    // says is logged but is not the next try's reason. Its exit reads them through c.lines, this array until the
    // next try begins.
    const lines: string[] = [];
    c.lines = lines;
    c.progress = null;
    let child: ChildProcess;
    try {
      child = spawn(this.ffmpeg, connectionArgs(c.url, c.key, this.caFile), {
        stdio: 'pipe',
        windowsHide: true,
        env: ffmpegEnv(),
      });
    } catch (error) {
      // Node throws from spawn itself for some failures to start (EPERM, EINVAL, an argument it refuses) instead of
      // telling 'error': the same reconnect as a child that could not start (stream report section 7, proposal 5).
      c.pusher = null;
      c.consumer = null;
      // offAir keeps the attempts: a spawn that throws was never on air, onAirAt is null.
      const to = this.connections.length > 1 ? ` to ${c.name}` : '';
      this.log(
        'warn',
        `The connection${to} could not start: ${error instanceof Error ? error.message : String(error)}`,
      );
      this.scheduleReconnect(c);
      return;
    }
    // Node can omit piped stdio when spawning fails before the pipes are created.
    const spawned: ChildProcess = child;
    belowNormal(child.pid);
    c.pusher = child;
    c.consumer = newConsumer();
    const place = this.connections.indexOf(c) + 1;
    const attempt = c.attempts + 1;
    this.watching((w) => {
      w.tryStarted(c, child, place, attempt);
    });
    child.once('spawn', () => {
      if (c.pusher === child)
        this.watching((w) => {
          w.trySpawned(c, child);
        });
    });
    const to = this.connections.length > 1 ? ` to ${c.name}` : '';
    this.log('info', `Connecting${to} (try ${c.attempts + 1})`);
    spawned.stdout?.resume();
    const reader = new ProgressReader(
      (p) => {
        // A connection that has been replaced (or ended) no longer speaks for the stream.
        if (c.pusher !== child) return;
        c.progress = p;
        this.watching((w) => {
          w.tryProgress(c, child, p);
        });
        if ((p.totalSize ?? 0) > 0 && c.live.state !== 'live') {
          this.followClock();
          c.onAirAt = Date.now();
          c.live = {
            ...c.live,
            state: 'live',
            since: c.live.since ?? Date.now(),
            health: 'good',
            retryAt: null,
            message: null,
          };
          this.log('info', this.connections.length > 1 ? `On air on ${c.name}` : 'On air');
          this.report();
        }
      },
      (line) => {
        this.hooks.connectionLine?.(line);
        const safe = redact(line, this.keys);
        lines.push(safe);
        if (lines.length > 20) lines.shift();
        this.log('warn', `[connection${to}] ${safe}`);
      },
    );
    spawned.stderr?.on('data', (chunk: Buffer) => {
      reader.push(chunk);
    });
    spawned.stdin?.on('error', () => undefined);
    // A failed spawn can report error and close without exit, including absent stdio.
    // Both terminal paths share the same current-child guard and bounded reader drain.
    const gone = () => {
      if (c.pusher !== child) return;
      c.pusher = null;
      c.consumer = null;
      // A place in End's drain whose connection ends: its drain ends too, and it is never tried again (endtail27).
      this.drained(c);
      // Why it stopped is read from what FFmpeg said last, so the reconnect waits until all it said has been read
      // ('close'): at its exit alone, a busy computer may not have read its last words yet, and the reason would be
      // lost (a22-exitreaders, after x58). Nothing should hold its output open once it has exited, but the stream
      // never waits on one that does: at most WORDS_AFTER_EXIT_MS, with what has been read by then.
      let settled = false;
      const reconnect = () => {
        if (settled) return;
        settled = true;
        clearTimeout(afterExit);
        if (!this.connections.includes(c) || this.stopping) return;
        this.scheduleReconnect(c);
      };
      const afterExit = setTimeout(() => {
        // After whatever the computer has read meanwhile (I/O comes before setImmediate's turn).
        setImmediate(reconnect);
      }, WORDS_AFTER_EXIT_MS);
      child.once('close', reconnect);
    };
    // Told to the stall watch first, while the child is still the place's own (the handlers below let it go).
    child.on('error', (error: NodeJS.ErrnoException) => {
      if (c.pusher === child)
        this.watching((w) => {
          w.tryEnded(c, child, error.code ?? null);
        });
    });
    child.on('exit', (code, signal) => {
      if (c.pusher === child)
        this.watching((w) => {
          w.tryEnded(c, child, code ?? signal);
        });
    });
    child.on('error', (error) => {
      if (c.pusher !== child) return;
      this.log('warn', `The connection${to} could not start: ${error.message}`);
      gone();
    });
    child.on('exit', gone);
  }

  private scheduleReconnect(c: Connection, said?: string): void {
    this.offAir(c);
    c.planned = false;
    const wait = reconnectDelay(c.attempts);
    c.attempts++;
    const reason = said ?? connectionMessage(c.lines, c.name);
    const at = Date.now() + wait;
    c.live = {
      ...c.live,
      state: 'reconnecting',
      health: 'reconnecting',
      reconnects: c.live.reconnects + 1,
      retryAt: at,
      message: `${reason} Trying again in ${Math.round(wait / 1000)} s (try ${c.attempts}).`,
      bitrateKbps: null,
      speed: null,
    };
    this.log('warn', `${reason} Trying again in ${Math.round(wait / 1000)} s`);
    this.report();
    c.retryTimer = setTimeout(() => {
      c.live = { ...c.live, retryAt: null, message: `Connecting to ${c.name} again…` };
      c.boundFrom = Date.now();
      this.connect(c);
      this.report();
    }, wait);
  }

  /**
   * A place not on air PLACE_BOUND_MS after its try started (S02): that try is let go, as one an encoder started again
   * is (reconnectForNewEncoder), and the place connects again through the usual reconnect, its waits and its count,
   * saying why. Before its keyframe, no picture reached it (the Program sent none, or the encoder gave none); after,
   * it did not open, unless its FFmpeg has said why. FFmpeg itself lets a quiet place go first (-rw_timeout, 10 s).
   */
  private bound(c: Connection): void {
    const child = c.pusher;
    if (!child) return;
    const pictured = c.consumer?.started ?? false;
    // Told to the stall watch while the child is still the place's own, as its exit would be.
    this.watching((w) => {
      w.tryEnded(c, child, null);
    });
    c.pusher = null;
    c.consumer = null;
    this.letGo(child, FINISH_MS);
    const said = connectionMessage(c.lines, c.name);
    this.scheduleReconnect(
      c,
      !pictured
        ? `No picture reached the connection to ${c.name}.`
        : said === connectionMessage([], c.name)
          ? `The connection to ${c.name} did not open.`
          : said,
    );
  }

  /** Its try is no longer on air: on air longer than STEADY_MS, it counted as working; the waits start again (S02 B1). */
  private offAir(c: Connection): void {
    if (c.onAirAt !== null && Date.now() - c.onAirAt > STEADY_MS) c.attempts = 0;
    c.onAirAt = null;
  }

  /** A place's connection ends (no reconnecting): its pusher finishes and goes. */
  private drop(c: Connection): void {
    if (c.retryTimer) clearTimeout(c.retryTimer);
    c.retryTimer = null;
    const child = c.pusher;
    c.pusher = null;
    c.consumer = null;
    if (child) this.letGo(child, FINISH_MS);
  }

  /**
   * End (endtail27): each place on air takes what the encoder had been given before End (the End mark: the sound given
   * until now, and so its pictures), then is let go as before; one the encoder has already given all that to, or not
   * on air, is let go at once. `id` is End's own number, told when the drain is over (hooks.drained).
   */
  endLive(id = 0): void {
    this.drainOver();
    const all = this.connections;
    this.connections = [];
    const mark = Math.round((this.samples * 1000) / SAMPLE_RATE);
    const behind = this.encodeProcess !== null && !this.stopping && this.lastOut < mark;
    const bound = setTimeout(() => {
      // Past its bound: what was not sent is lost (the lead's ruling: today's words, no new ones).
      this.log('info', 'The stream ended');
      this.drainOver();
    }, DRAIN_MS);
    bound.unref();
    const drain: Drain = { id, mark, places: [], finishing: new Set(), endsAt: Date.now() + DRAIN_MS, bound };
    this.drain = drain;
    for (const c of all) {
      // On air at End: it takes what was encoded before End (the encoder behind), or finishes sending what it has. A
      // quit (stop()) lets every place go as before: stop() asks each FFmpeg to end by STOP_TERM_MS.
      if (!this.stopping && c.live.state === 'live' && c.consumer?.started && c.pusher) {
        if (behind) {
          if (c.retryTimer) clearTimeout(c.retryTimer);
          c.retryTimer = null;
          drain.places.push(c);
        } else this.letFinish(c, drain);
      } else this.drop(c);
    }
    if (all.length > 0) this.log('info', 'The stream ended');
    this.drainMaybeOver(drain);
    if (all.length > 0) {
      this.quietIfIdle();
      this.report();
    }
  }

  /**
   * A place's part of End's drain is over (the encoder past the mark, too far behind to take more, or its connection
   * gone): it finishes sending what it has (letFinish); the drain is over once none is left.
   */
  private drained(c: Connection): void {
    const drain = this.drain;
    const at = drain?.places.indexOf(c) ?? -1;
    if (!drain || at < 0) return;
    drain.places.splice(at, 1);
    this.letFinish(c, drain);
    this.drainMaybeOver(drain);
  }

  /**
   * The owner's ruling of 10 Dec 2026: a place given everything it will be given in End's drain. Its input ends, and
   * its FFmpeg sends what it has and exits by itself; it is asked to end only at the drain's bound, or when the drain
   * is cut (drainOver), never FINISH_MS later as a place let go is.
   */
  private letFinish(c: Connection, drain: Drain): void {
    if (c.retryTimer) clearTimeout(c.retryTimer);
    c.retryTimer = null;
    const child = c.pusher;
    c.pusher = null;
    c.consumer = null;
    if (!child) return;
    if (child.exitCode !== null || child.signalCode !== null) return;
    drain.finishing.add(child);
    const done = () => {
      if (drain.finishing.delete(child)) this.drainMaybeOver(drain);
    };
    child.once('exit', done);
    child.once('close', done);
    this.letGo(child, Math.max(0, drain.endsAt - Date.now()));
  }

  /** End's drain is over once no place is still taking clusters or sending what it has. */
  private drainMaybeOver(drain: Drain): void {
    if (this.drain === drain && drain.places.length === 0 && drain.finishing.size === 0) this.drainOver();
  }

  /**
   * End's drain is over (or cut: its bound, Stop waiting, a quit, Go live, the encoder starting again): each place
   * still taking clusters is let go, each still sending is asked to end now (by a quit, `quit`: when stop() asks every
   * FFmpeg, as before), and End's number is told.
   */
  private drainOver(quit = false): void {
    const drain = this.drain;
    if (!drain) return;
    this.drain = null;
    clearTimeout(drain.bound);
    for (const c of drain.places.splice(0)) this.drop(c);
    if (!quit) for (const child of drain.finishing) this.letGone.get(child)?.ask();
    drain.finishing.clear();
    this.hooks.drained?.(drain.id);
  }

  /**
   * Stop waiting (the owner's ruling of 10 Dec 2026), from the Stream panel while End lets the places finish: the
   * drain is cut now, what the places have not sent is lost.
   */
  stopWaiting(): void {
    if (!this.drain) return;
    this.log('info', 'End: the operator stopped waiting for the places to finish sending');
    this.drainOver();
  }

  /** Neither on air nor recording: the sound's quiet count starts afresh next time (No sound). */
  private quietIfIdle(): void {
    if (this.connections.length === 0 && this.recording.state === 'off') this.meter.reset();
  }

  /**
   * S17 (the lead's ruling A): the stream is reconnecting only because the Program changed size, at every place that
   * is reconnecting. Only error reports read it (no incident); the words, the badge and Events out are as they were.
   */
  private withPlanned(live: WorkerLive): WorkerLive {
    const reconnecting = this.connections.filter((c) => c.live.state === 'reconnecting');
    return live.state === 'reconnecting' && reconnecting.every((c) => c.planned)
      ? { ...live, planned: true }
      : live;
  }

  /** A live status without the keys in its words. */
  private redacted(live: WorkerLive): WorkerLive {
    return { ...live, message: live.message ? redact(live.message, this.keys) : null };
  }

  /**
   * All the places together: with one, just its own; with several (Session 28), on air while any is (the
   * operator sees n of m), its health struggling while one is not, and the words of those that are not.
   */
  private overallLive(): WorkerLive {
    const all = this.connections;
    if (all.length <= 1) return all[0]?.live ?? offLive();
    const lives = all.map((c) => c.live);
    const on = lives.filter((l) => l.state === 'live');
    const down = all.filter((c) => c.live.state !== 'live');
    const state: WorkerLive['state'] =
      on.length > 0
        ? 'live'
        : lives.some((l) => l.state === 'reconnecting')
          ? 'reconnecting'
          : lives.some((l) => l.state === 'connecting')
            ? 'connecting'
            : 'off';
    const since = lives.reduce<number | null>(
      (first, l) => (l.since !== null && (first === null || l.since < first) ? l.since : first),
      null,
    );
    const health: WorkerLive['health'] =
      state === 'live'
        ? down.length > 0 || on.some((l) => l.health === 'struggling')
          ? 'struggling'
          : 'good'
        : state === 'off'
          ? 'off'
          : 'reconnecting';
    const retries = lives.map((l) => l.retryAt).filter((t): t is number => t !== null);
    const speeds = on.map((l) => l.speed).filter((v): v is number => v !== null);
    const message =
      down.length > 0
        ? down.map((c) => c.live.message ?? `${capital(c.name)} is not on air.`).join(' ')
        : (on.find((l) => l.message !== null)?.message ?? null);
    return {
      state,
      since,
      health,
      bitrateKbps: on.length > 0 ? on.reduce((n, l) => n + (l.bitrateKbps ?? 0), 0) : null,
      speed: speeds.length > 0 ? Math.min(...speeds) : null,
      backlogBytes: Math.max(0, ...lives.map((l) => l.backlogBytes)),
      reconnects: lives.reduce((n, l) => n + l.reconnects, 0),
      retryAt: retries.length > 0 ? Math.min(...retries) : null,
      message,
    };
  }

  // ---- every second ------------------------------------------------------------------------

  /** The computer's clock set to another time (alpha.31): the time on air and of the recording go on as they were. */
  private followClock(): void {
    const by = this.clock.take();
    if (by === 0) return;
    const moved = (at: number | null) => (at === null ? null : at + by);
    this.recording = { ...this.recording, since: moved(this.recording.since) };
    for (const c of this.connections) {
      c.live = { ...c.live, since: moved(c.live.since) };
      c.onAirAt = moved(c.onAirAt);
    }
  }

  private tick(): void {
    this.followClock();
    this.watching((w) => {
      w.tick(
        this.connections.map((c, i) => ({
          key: c,
          place: i + 1,
          child: c.pusher,
          retryAt: c.retryTimer ? c.live.retryAt : null,
          queued: backlog(c.pusher?.stdin),
        })),
        {
          running: this.encodeProcess !== null,
          queued: backlog(this.encodeProcess?.stdin),
          dropped: this.dropped + (this.encodeProgress?.dropFrames ?? 0),
        },
      );
    });
    // An encoder that gives nothing while given pictures starts again (./encoder-watch.ts): never while neither the
    // stream nor the recording is on (quietIfIdle), nor while the worker stops.
    const wanted =
      this.encodeProcess !== null &&
      !this.stopping &&
      (this.connections.length > 0 || this.recording.state !== 'off');
    if (this.encoderWatch?.tick(wanted)) this.restartEncoder();
    // A place not on air PLACE_BOUND_MS after its try started connects again (S02), and at once when the computer's
    // clock was set back since: it would wait as long as that.
    for (const c of [...this.connections])
      if (c.pusher && c.live.state !== 'live' && Math.abs(Date.now() - c.boundFrom) >= PLACE_BOUND_MS)
        this.bound(c);
    // Each connection's health, from FFmpeg's progress and what is waiting to go out.
    for (const c of this.connections) {
      if (c.live.state !== 'live' || !c.pusher) continue;
      const waiting = backlog(c.pusher.stdin);
      const speed = c.progress?.speed ?? null;
      const struggling = waiting > PUSH_STRUGGLING || (speed !== null && speed < 0.9);
      c.live = {
        ...c.live,
        health: struggling ? 'struggling' : 'good',
        bitrateKbps: c.progress?.bitrateKbps ?? null,
        speed,
        backlogBytes: waiting,
        message: struggling
          ? this.connections.length > 1
            ? `The connection to ${c.name} is too slow for this preset: try the weak-internet preset.`
            : 'The connection is too slow for this preset: try the weak-internet preset.'
          : null,
      };
    }
    // The recording: how fast it grows (across parts), the disk's free space, and the time left.
    const { file } = this.recording;
    if (this.recordFile && file) {
      const now = Date.now();
      this.keepOnDisk(now);
      this.bytesSeen.push({ at: now, bytes: this.recordedBytes });
      while (Math.abs(now - (this.bytesSeen[0]?.at ?? now)) > 10_000) this.bytesSeen.shift();
      const first = this.bytesSeen[0];
      const rate =
        first && now > first.at ? ((this.recordedBytes - first.bytes) * 1000) / (now - first.at) : null;
      this.recording = { ...this.recording, rate };
      this.lookAtRoom(file);
    }
    this.report();
  }

  /** The computer woke from sleep (the main process's powerMonitor 'resume'): the encoder watchdog waits afresh. */
  resumed(): void {
    this.encoderWatch?.resumed();
  }

  /**
   * Stop everything (the worker then exits, once allGone() settles). Every FFmpeg is let go: the encoder and the
   * connections may finish until STOP_TERM_MS, then are asked to end, and are killed at STOP_KILL_MS; one already asked
   * to end (what it writes reaches nobody) is killed at once (robust27 R27-1).
   */
  stop(): void {
    if (this.stopped) return;
    this.stopping = true;
    // A quit cuts End's drain at once (endtail27): its places are let go with the rest.
    this.drainOver(true);
    this.endLive();
    this.stopRecording();
    if (this.silenceTimer) clearInterval(this.silenceTimer);
    if (this.statusTimer) clearInterval(this.statusTimer);
    const child = this.encodeProcess;
    this.encodeProcess = null;
    if (child) this.letGo(child, STOP_TERM_MS);
    for (const [kept, { asked }] of this.letGone) if (asked) kept.kill('SIGKILL');
    setTimeout(() => {
      for (const { ask } of this.letGone.values()) ask();
    }, STOP_TERM_MS).unref();
    setTimeout(() => {
      for (const kept of this.letGone.keys()) kept.kill('SIGKILL');
    }, STOP_KILL_MS).unref();
    const children = new Promise<void>((resolve) => {
      this.lastGone = resolve;
      if (this.letGone.size === 0) resolve();
    });
    // Every recording file ended (this one, by stopRecording above, and parts ended before) closes first.
    const files = [...this.endingFiles].map(
      (out) =>
        new Promise<void>((resolve) => {
          out.once('close', () => {
            resolve();
          });
        }),
    );
    this.stopped = Promise.all([children, ...files]).then(() => undefined);
  }

  /**
   * After stop(): settles once every FFmpeg the pipeline started has gone (exited, or killed and exited) and every
   * recording file it ended has closed. worker.ts exits the worker then, or at STOP_EXIT_MS whatever happens.
   */
  allGone(): Promise<void> {
    return this.stopped ?? Promise.resolve();
  }

  /** The encoder in use (for the main process to remember). */
  get encoderInUse(): string | null {
    return this.encoder?.name ?? this.encoderName;
  }
}
