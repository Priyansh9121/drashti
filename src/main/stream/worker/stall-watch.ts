import { availableParallelism, freemem, homedir, loadavg, totalmem, userInfo } from 'node:os';
import { cutText } from '../../../shared/words/text';
import { redact } from '../redact';
import type { Progress } from './progress';

/*
 * The stream's stall watch (alpha.27, after the 1 Dec RTMP/RTMPS timeout: reports n-stream, n-stream2). Only cause A
 * of that timeout was proven (an FFmpeg that could not start, fixed, and said in the log as "could not start"). B and
 * C were not. So when a place's connection is not on air 15 s after its FFmpeg started, or stops sending while on
 * air, or the encoder stops giving clusters, one line in the stream's own log says what each part was doing, and
 * what it looks like:
 *
 *   looks=B    the encoder gave no keyframe: it is off, or none of its clusters started a picture for 5 s or more,
 *              while the connection waits for one (stage=keyframe) or the place stopped getting anything; or it
 *              gave no cluster at all for 5 s while the connection's FFmpeg, which reads a moment past its
 *              keyframe before it dials, had nothing more to read (stage=dial or open).
 *   looks=C    the computer was too busy: this worker's own one-second tick came 1 s or more late, the system's
 *              load was twice its cores or more, or the encoder's FFmpeg said its once-a-second progress 3 s or
 *              more apart.
 *   looks=net  the computer kept time and the encoder kept giving clusters (and keyframes, while live), but the
 *              connection's FFmpeg did not open the place (stage=dial: TCP, TLS and RTMP's handshake, after reading
 *              its keyframe), or opened it and sent nothing more (stage=open, or a stall while live).
 *   looks=?    none of these.
 *
 * The numbers on the line decide; "looks" is only a first reading. Stages, in order: keyframe (waiting for the
 * encoder's next keyframe), dial, open, live; and between tries: closing (its FFmpeg ended, no retry planned yet)
 * and retry (a planned retry is late). A try that ends without going on air after 8 s or more, or after being on
 * air, gets one line too, with how it ended (exit1, sigkill, enoent...).
 *
 * What it says is numbers and its own words only: never an address, a key, a place's name (places are numbered),
 * a path or a user name. As a safety net every line also goes through safeLine (any address or user@ goes, every
 * known key, the home folder and the user's name), then the pipeline's log, which hides the keys again, and the main
 * process's log (scrub). It writes no file: its lines go the way of the stream's log (worker, main process,
 * drashti.log), whose parts, days and total size bound them (src/main/logs/log.ts). And it says at most LINES_PER_WINDOW
 * lines in WINDOW_MS, each at most LINE_MAX characters; the next line after a pause says how many were held back.
 * It keeps a fixed amount: one record per place's latest try, the encoder's, and the last LAG_SAMPLES ticks.
 *
 * It starts no timer (the pipeline tells it each of its own one-second ticks), returns nothing and decides nothing:
 * the stream behaves the same with it or without it (pipeline-stall-watch.test.ts).
 */

/** A place's try not on air this long after its FFmpeg was started is a stall. */
export const STALL_AFTER_MS = 15_000;
/**
 * A stall still there is said again this long after (two lines of one try, or of the encoder, are never closer), at
 * most REPORTS times for one stall. A stall is over only once the try has sent more, or the encoder has given
 * clusters, steadily (no gap of QUIET_MS) for REPEAT_MS: a stutter, or an encoder started again and again, stays one
 * stall, and never spends the window's lines on its own.
 */
export const REPEAT_MS = 15_000;
export const REPORTS = 3;
/** On air, but nothing more sent this long; or the encoder gives no cluster this long. */
export const QUIET_MS = 5000;
/** A planned retry this late, or an ended FFmpeg with no retry planned this long, is said once. */
export const LATE_MS = 5000;
/** A try that ends without going on air after this long gets a line. */
export const SLOW_TRY_MS = 8000;
/** The worker's tick this late, or FFmpeg's once-a-second progress this far apart, is a busy computer. */
export const BUSY_LAG_MS = 1000;
export const BUSY_GAP_MS = 3000;
/**
 * No more than this many lines in this long; each line at most this long. The longest line the watch can make (every
 * number at its widest, a held-back count before it) is under 700 characters, so the cut is only a net: it never
 * takes the computer's part, at the end, from a line the watch made.
 */
export const LINES_PER_WINDOW = 40;
export const WINDOW_MS = 60 * 60 * 1000;
export const LINE_MAX = 800;
/** The ticks (and the encoder's progress gaps) kept, for their largest. */
export const LAG_SAMPLES = 30;

const TICK_MS = 1000;
/** No number on a line is wider than this. */
const MOST = 99_999_999;

export type Level = 'info' | 'warn';

/** A place at the pipeline's tick, as the watch is told it. */
export interface WatchedPlace {
  /** The pipeline's own object for the place: only compared, never read. */
  key: object;
  /** 1, 2, 3: the profile's own first. */
  place: number;
  /** Its FFmpeg now (null between tries): only compared. */
  child: object | null;
  /** When its next try is planned (ms since the epoch), while it waits for one. */
  retryAt: number | null;
  /** Bytes waiting to go into its FFmpeg. */
  queued: number;
}

export interface WatchedEncoder {
  running: boolean;
  /** Bytes waiting to go into it. */
  queued: number;
  dropped: number;
}

/** The computer, for C: the system's load (null where it is not known: Windows), its cores, its free memory. */
export interface HostSample {
  load1: number | null;
  cores: number;
  freeMemoryPct: number;
}

export interface StallWatchOptions {
  say(level: Level, line: string): void;
  /** The keys in use, hidden from every line (they are never put in one). */
  keys?: () => readonly string[];
  now?: () => number;
  host?: () => HostSample;
  /** The home folder and user's name to hide (tests: made-up ones). */
  who?: { home: string; user: string | null };
}

interface Try {
  child: object;
  place: number;
  attempt: number;
  startAt: number;
  spawnedAt: number | null;
  keyframeAt: number | null;
  firstProgressAt: number | null;
  lastProgressAt: number | null;
  progressCount: number;
  progressGapMax: number;
  lastSize: number;
  lastGrowthAt: number | null;
  /** Since when it has sent more with no gap of QUIET_MS (null: not yet). */
  steadySince: number | null;
  speed: number | null;
  liveAt: number | null;
  endedAt: number | null;
  end: string | null;
  reports: number;
  lastReportAt: number | null;
  closingSaid: boolean;
}

interface EncoderRecord {
  running: boolean;
  queued: number;
  dropped: number;
  starts: number;
  startAt: number | null;
  lastClusterAt: number | null;
  /** Since when its clusters have come with no gap of QUIET_MS (null: none yet from this encoder). */
  steadySince: number | null;
  lastKeyframeAt: number | null;
  lastKeyframeTicks: number | null;
  keyframeGap: number | null;
  keyframeGapTicks: number | null;
  lastProgressAt: number | null;
  /** The last LAG_SAMPLES gaps between its progress blocks. */
  gaps: number[];
  frame: number | null;
  frameAdvancedAt: number | null;
  speed: number | null;
  fps: number | null;
  end: string | null;
  reports: number;
  lastReportAt: number | null;
}

type Stage = 'keyframe' | 'dial' | 'open' | 'live' | 'closing' | 'retry';
type Looks = 'B' | 'C' | 'net' | '?';

const clamp = (n: number) => (Number.isFinite(n) ? Math.max(-MOST, Math.min(MOST, Math.round(n))) : 0);
const ms = (v: number | null) => (v === null ? '-' : `${clamp(v)}ms`);
const kb = (bytes: number) => `${clamp(bytes / 1024)}KB`;
const one = (v: number | null) =>
  v === null || !Number.isFinite(v) ? '-' : Math.max(-MOST, Math.min(MOST, v)).toFixed(1);
const ago = (now: number, at: number | null) => (at === null ? '-' : ms(now - at));

/**
 * How an FFmpeg ended, as the watch says it: an exit code (exit1), a signal (sigkill) or an error code (enoent). Anything
 * else is "?": nothing from outside reaches a line as it was given.
 */
export function endWord(end: number | string | null): string {
  if (typeof end === 'number')
    return Number.isInteger(end) && Math.abs(end) <= MOST ? `exit${String(end)}` : '?';
  if (end === null) return 'gone';
  return /^(?:E[A-Z0-9]{2,14}|SIG[A-Z0-9]{2,10})$/u.test(end) ? end.toLowerCase() : '?';
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');

/**
 * A line as it may be said: any address (scheme://…) and anything with an @ in it go whole (a host's user, a key in
 * the address's last part), then every key, the home folder and the user's name; at most LINE_MAX characters. The
 * watch's own lines hold none of these; this is the net under them.
 */
export function safeLine(
  line: string,
  keys: readonly string[],
  who: { home: string; user: string | null },
): string {
  let out = line.replace(/[a-z][a-z0-9+.-]*:\/\/\S*/giu, '[address]');
  out = out.replace(/\S*@\S*/gu, '[hidden]');
  out = redact(out, keys);
  if (who.home.length > 1) out = out.split(who.home).join('~');
  const user = who.user?.trim() ?? '';
  if (user.length >= 3)
    out = out.replace(new RegExp(`(?<![\\p{L}\\p{N}_])${escape(user)}(?![\\p{L}\\p{N}_])`, 'giu'), '[user]');
  return cutText(out, LINE_MAX, '…');
}

function hostNow(): HostSample {
  const total = totalmem();
  return {
    load1: process.platform === 'win32' ? null : (loadavg()[0] ?? null),
    cores: availableParallelism(),
    freeMemoryPct: total > 0 ? (freemem() * 100) / total : 0,
  };
}

function whoNow(): { home: string; user: string | null } {
  // Neither may stop the watch being made, and so the pipeline that makes it: Node throws for both on a computer with
  // no home folder (HOME unset) and no user to be had (a service account with none). Then there is nothing to hide.
  let home = '';
  let user: string | null = null;
  try {
    home = homedir();
  } catch {
    // No home folder to be had.
  }
  try {
    user = userInfo().username;
  } catch {
    // No user to be had.
  }
  return { home, user };
}

export class StallWatch {
  private readonly now: () => number;
  private readonly host: () => HostSample;
  private readonly keys: () => readonly string[];
  private readonly who: { home: string; user: string | null };
  /** Each place's latest try, by the pipeline's own object for it. */
  private readonly tries = new WeakMap<object, Try>();
  /** The retry already said to be late, by place. */
  private readonly lateSaid = new WeakMap<object, number>();
  private lastTickAt: number | null = null;
  private readonly lags: number[] = [];
  private readonly written: number[] = [];
  private held = 0;
  private readonly encoder: EncoderRecord = {
    running: false,
    queued: 0,
    dropped: 0,
    starts: 0,
    startAt: null,
    lastClusterAt: null,
    steadySince: null,
    lastKeyframeAt: null,
    lastKeyframeTicks: null,
    keyframeGap: null,
    keyframeGapTicks: null,
    lastProgressAt: null,
    gaps: [],
    frame: null,
    frameAdvancedAt: null,
    speed: null,
    fps: null,
    end: null,
    reports: 0,
    lastReportAt: null,
  };

  constructor(private readonly options: StallWatchOptions) {
    // Read when asked, as the pipeline reads it (never a Date.now kept from before).
    this.now = options.now ?? (() => Date.now());
    this.host = options.host ?? hostNow;
    this.keys = options.keys ?? (() => []);
    this.who = options.who ?? whoNow();
  }

  // ---- the encoder ----------------------------------------------------------------------

  encoderStarted(): void {
    const e = this.encoder;
    e.starts++;
    e.startAt = this.now();
    e.end = null;
    e.lastClusterAt = null;
    e.lastKeyframeAt = null;
    e.lastKeyframeTicks = null;
    e.keyframeGap = null;
    e.keyframeGapTicks = null;
    e.lastProgressAt = null;
    e.gaps.length = 0;
    e.frame = null;
    e.frameAdvancedAt = null;
    e.speed = null;
    e.fps = null;
    e.steadySince = null;
    // Its stall's count and last line go on: an encoder started again and again is one stall (REPEAT_MS).
  }

  encoderEnded(end: number | string | null): void {
    this.encoder.end = endWord(end);
  }

  /** A cluster from the encoder: its time in the stream's ticks (FFmpeg's: 1 ms), and whether it starts a picture. */
  encoderCluster(startsPicture: boolean, ticks: number): void {
    const e = this.encoder;
    const now = this.now();
    if (e.lastClusterAt === null || now - e.lastClusterAt >= QUIET_MS) e.steadySince = now;
    e.lastClusterAt = now;
    // Clusters steadily again for REPEAT_MS: its stall is over, and the next one is said anew (REPEAT_MS).
    if (e.steadySince !== null && now - e.steadySince >= REPEAT_MS) e.reports = 0;
    if (!startsPicture) return;
    if (e.lastKeyframeAt !== null && e.lastKeyframeTicks !== null) {
      e.keyframeGap = now - e.lastKeyframeAt;
      e.keyframeGapTicks = ticks - e.lastKeyframeTicks;
    }
    e.lastKeyframeAt = now;
    e.lastKeyframeTicks = ticks;
  }

  encoderProgress(p: Progress): void {
    const e = this.encoder;
    const now = this.now();
    if (e.lastProgressAt !== null) keep(e.gaps, now - e.lastProgressAt);
    e.lastProgressAt = now;
    if (p.frame !== null && (e.frame === null || p.frame > e.frame)) {
      e.frame = p.frame;
      e.frameAdvancedAt = now;
    }
    e.speed = p.speed;
    e.fps = p.fps;
  }

  // ---- each place's tries ---------------------------------------------------------------

  tryStarted(key: object, child: object, place: number, attempt: number): void {
    this.tries.set(key, {
      child,
      place,
      attempt,
      startAt: this.now(),
      spawnedAt: null,
      keyframeAt: null,
      firstProgressAt: null,
      lastProgressAt: null,
      progressCount: 0,
      progressGapMax: 0,
      lastSize: 0,
      lastGrowthAt: null,
      steadySince: null,
      speed: null,
      liveAt: null,
      endedAt: null,
      end: null,
      reports: 0,
      lastReportAt: null,
      closingSaid: false,
    });
  }

  /** Its FFmpeg started (Node's 'spawn'). */
  trySpawned(key: object, child: object): void {
    const t = this.current(key, child);
    if (t) t.spawnedAt ??= this.now();
  }

  /** Its FFmpeg was handed the stream's header and a keyframe. */
  tryKeyframe(key: object, child: object): void {
    const t = this.current(key, child);
    if (t?.endedAt === null) t.keyframeAt ??= this.now();
  }

  tryProgress(key: object, child: object, p: Progress): void {
    const t = this.current(key, child);
    if (!t) return;
    const now = this.now();
    if (t.lastProgressAt !== null) t.progressGapMax = Math.max(t.progressGapMax, now - t.lastProgressAt);
    t.firstProgressAt ??= now;
    t.lastProgressAt = now;
    t.progressCount++;
    t.speed = p.speed;
    const size = p.totalSize ?? 0;
    if (size > t.lastSize) {
      if (t.lastGrowthAt === null || now - t.lastGrowthAt >= QUIET_MS) t.steadySince = now;
      t.lastSize = size;
      t.lastGrowthAt = now;
      // Sending steadily again for REPEAT_MS: its stall is over, and the next one is said anew (REPEAT_MS).
      if (t.steadySince !== null && now - t.steadySince >= REPEAT_MS) t.reports = 0;
    }
    if (size > 0) t.liveAt ??= now;
  }

  /** Its FFmpeg ended (exit, or could not start) while it was the place's own. */
  tryEnded(key: object, child: object, end: number | string | null): void {
    const t = this.current(key, child);
    if (t?.endedAt !== null) return;
    const now = this.now();
    t.endedAt = now;
    t.end = endWord(end);
    if (t.liveAt !== null)
      this.say(
        'info',
        `Stall watch: place ${String(clamp(t.place))} try ${String(clamp(t.attempt))} ended (${t.end}) ${one((now - t.liveAt) / 1000)} s after going on air; nothing more sent for ${ago(now, t.lastGrowthAt ?? t.liveAt)}; looks=${this.looks('live', t)}${this.tryWords(t, now)}`,
      );
    else if (now - t.startAt >= SLOW_TRY_MS)
      this.say(
        'info',
        `Stall watch: place ${String(clamp(t.place))} try ${String(clamp(t.attempt))} ended (${t.end}) ${one((now - t.startAt) / 1000)} s after its FFmpeg started, never on air; stage=${stageOf(t)} looks=${this.looks(stageOf(t), t)}${this.tryWords(t, now)}`,
      );
  }

  // ---- every second -----------------------------------------------------------------------

  /** The pipeline's one-second tick: how late it came, and any stall to say. */
  tick(places: readonly WatchedPlace[], encoder: WatchedEncoder): void {
    const now = this.now();
    if (this.lastTickAt !== null) keep(this.lags, Math.max(0, now - this.lastTickAt - TICK_MS));
    this.lastTickAt = now;
    const e = this.encoder;
    e.running = encoder.running;
    e.queued = encoder.queued;
    e.dropped = encoder.dropped;
    this.encoderStall(now);
    for (const p of places) this.placeStall(p, now);
  }

  private encoderStall(now: number): void {
    const e = this.encoder;
    if (!e.running || e.startAt === null || now - e.startAt < QUIET_MS) return;
    const quiet = now - (e.lastClusterAt ?? e.startAt);
    if (quiet < QUIET_MS || e.reports >= REPORTS) return;
    if (e.lastReportAt !== null && now - e.lastReportAt < REPEAT_MS) return;
    e.reports++;
    e.lastReportAt = now;
    this.say(
      'warn',
      `Stall watch: the encoder gave no cluster for ${ms(quiet)}; looks=${this.looks('encoder', null)}${this.encoderWords(now)}${this.hostWords()}`,
    );
  }

  private placeStall(p: WatchedPlace, now: number): void {
    const t = this.tries.get(p.key);
    const head = `Stall watch: place ${String(clamp(p.place))}`;
    if (p.child === null) {
      if (p.retryAt !== null) {
        if (now - p.retryAt < LATE_MS || this.lateSaid.get(p.key) === p.retryAt) return;
        this.lateSaid.set(p.key, p.retryAt);
        this.say(
          'warn',
          `${head}: its retry is ${ms(now - p.retryAt)} late; stage=retry looks=${this.looks('retry', null)}${this.encoderWords(now)}${this.hostWords()}`,
        );
        return;
      }
      if (!t) return;
      if (t.endedAt === null || t.closingSaid || now - t.endedAt < LATE_MS) return;
      t.closingSaid = true;
      this.say(
        'warn',
        `${head} try ${String(clamp(t.attempt))}: its FFmpeg ended (${t.end ?? '-'}) ${ms(now - t.endedAt)} ago and no retry is planned yet; stage=closing looks=${this.looks('closing', t)}${this.tryWords(t, now)}`,
      );
      return;
    }
    if (!t) return;
    if (t.child !== p.child || t.endedAt !== null || t.reports >= REPORTS) return;
    if (t.lastReportAt !== null && now - t.lastReportAt < REPEAT_MS) return;
    let what: string;
    if (t.liveAt === null) {
      if (now - t.startAt < STALL_AFTER_MS) return;
      what = `not on air ${one((now - t.startAt) / 1000)} s after its FFmpeg started`;
    } else {
      const quiet = now - (t.lastGrowthAt ?? t.liveAt);
      if (quiet < QUIET_MS) return;
      what = `on air, but nothing more sent for ${ms(quiet)}`;
    }
    t.reports++;
    t.lastReportAt = now;
    const stage = stageOf(t);
    this.say(
      'warn',
      `${head} try ${String(clamp(t.attempt))}: ${what}; stage=${stage} looks=${this.looks(stage, t)}${this.tryWords(t, now, p.queued)}`,
    );
  }

  // ---- what a line says -------------------------------------------------------------------

  private looks(stage: Stage | 'encoder', t: Try | null): Looks {
    const now = this.now();
    const e = this.encoder;
    const host = this.host();
    const busy =
      Math.max(0, ...this.lags) >= BUSY_LAG_MS ||
      (host.load1 !== null && host.cores > 0 && host.load1 >= 2 * host.cores) ||
      Math.max(0, ...e.gaps) >= BUSY_GAP_MS;
    if (busy) return 'C';
    const keyframes = e.running && e.lastKeyframeAt !== null && now - e.lastKeyframeAt < QUIET_MS;
    const flowing = e.running && e.lastClusterAt !== null && now - e.lastClusterAt < QUIET_MS;
    if (stage === 'encoder' || stage === 'keyframe') return keyframes ? '?' : 'B';
    if (stage === 'live') return keyframes ? 'net' : 'B';
    if ((stage === 'dial' || stage === 'open') && t !== null) return flowing ? 'net' : 'B';
    return '?';
  }

  private tryWords(t: Try, now: number, queued?: number): string {
    return (
      ` | try spawned=${t.spawnedAt === null ? 'no' : ms(t.spawnedAt - t.startAt)}` +
      ` keyframe=${t.keyframeAt === null ? '-' : ms(t.keyframeAt - t.startAt)}` +
      ` first-progress=${t.firstProgressAt === null ? '-' : ms(t.firstProgressAt - t.startAt)}` +
      ` progress=${String(clamp(t.progressCount))} gap-max=${ms(t.progressGapMax)}` +
      ` last-progress=${ago(now, t.lastProgressAt)} speed=${one(t.speed)}` +
      (queued === undefined ? '' : ` queued=${kb(queued)}`) +
      this.encoderWords(now) +
      this.hostWords()
    );
  }

  private encoderWords(now: number): string {
    const e = this.encoder;
    return (
      ` | encoder ${e.running ? 'on' : 'off'} starts=${String(clamp(e.starts))}` +
      (e.end === null ? '' : ` ended=${e.end}`) +
      ` cluster=${ago(now, e.lastClusterAt)} keyframe=${ago(now, e.lastKeyframeAt)}` +
      ` keyframe-gap=${ms(e.keyframeGap)} stream-gap=${ms(e.keyframeGapTicks)}` +
      ` progress-gap-max=${ms(e.gaps.length > 0 ? Math.max(...e.gaps) : null)} frame-moved=${ago(now, e.frameAdvancedAt)}` +
      ` speed=${one(e.speed)} fps=${one(e.fps)} queued=${kb(e.queued)} dropped=${String(clamp(e.dropped))}`
    );
  }

  private hostWords(): string {
    const h = this.host();
    return (
      ` | computer late-max=${ms(this.lags.length > 0 ? Math.max(...this.lags) : null)}` +
      ` load=${one(h.load1)} cores=${String(clamp(h.cores))} free-memory=${String(clamp(h.freeMemoryPct))}%`
    );
  }

  /** The try that is this child's, while it is the place's latest. */
  private current(key: object, child: object): Try | null {
    const t = this.tries.get(key);
    return t?.child === child ? t : null;
  }

  /** A line, if the window has room for it (otherwise counted, and the next said line says how many). */
  private say(level: Level, line: string): void {
    const now = this.now();
    while (this.written.length > 0 && (this.written[0] ?? now) <= now - WINDOW_MS) this.written.shift();
    if (this.written.length >= LINES_PER_WINDOW) {
      this.held++;
      return;
    }
    this.written.push(now);
    // First on the line, so a line cut at LINE_MAX never loses it.
    const said =
      this.held > 0
        ? line.replace(/^Stall watch:/u, `Stall watch (${String(this.held)} held back before this):`)
        : line;
    this.held = 0;
    this.options.say(level, safeLine(said, this.keys(), this.who));
  }
}

/** Where a try is: waiting for a keyframe, dialling (its FFmpeg has its keyframe), open, or on air. */
function stageOf(t: Try): Stage {
  if (t.liveAt !== null) return 'live';
  if (t.firstProgressAt !== null) return 'open';
  if (t.keyframeAt !== null) return 'dial';
  return 'keyframe';
}

/** A sample kept among the last LAG_SAMPLES. */
function keep(samples: number[], value: number): void {
  samples.push(value);
  if (samples.length > LAG_SAMPLES) samples.shift();
}
