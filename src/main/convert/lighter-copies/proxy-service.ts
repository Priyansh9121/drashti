import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import type { VideoProxy, VideoProxyResult } from '../../../shared/video-and-sound/video-copies';
import { log } from '../../logs/log';
import type { DetailsRow } from '../../media/playing/media-details';
import { errorLine } from '../../plain-errors';
import type { ConvertService } from '../plan/convert-service';
import { DECODE_PROFILE_NAMES, type DecodeProfile } from './decode-hardware';
import { hasAlpha, type MediaInfo } from '../plan/plan';
import {
  codecGate,
  codecGateOn,
  codecWants,
  frameRateOf,
  oversized,
  proxyArgs,
  proxyPlan,
  slowComputer,
  type ProxyComputer,
} from './proxy-plan';

const keptSchema = z
  .array(
    z.object({
      mediaId: z.string().min(1).max(128),
      sha: z.string().regex(/^[a-f0-9]{64}$/u),
      required: z.boolean(),
      readyId: z.string().max(128).nullable(),
      copySha: z
        .string()
        .regex(/^[a-f0-9]{64}$/u)
        .nullable(),
      width: z.number().int().positive().nullable(),
      height: z.number().int().positive().nullable(),
      stopped: z.boolean(),
      // N34 (alpha.27): what its header said, for each run's rule; left out in a list kept before. Read leniently: a
      // value this alpha cannot read (a codec profile a later alpha added) is not known, and the list survives it.
      oversized: z.boolean().optional().catch(undefined),
      gate: z.enum(DECODE_PROFILE_NAMES).nullable().optional().catch(undefined),
    }),
  )
  .max(10_000);
/** What a stopped copy says: one stopped while it was made, and (N34 S2) one stopped once ready, kept for Retry. */
const STOPPED = 'The lighter copy was stopped. Press Retry while idle to prepare it.';
const STOPPED_READY = 'The lighter copy was stopped. Press Retry to use it again.';
interface ProxyEntry {
  sha: string;
  snapshot: VideoProxy;
  /** N34: beyond the 1080p bound (today's rule wants its copy on a slow computer); undefined until its header is read. */
  oversized: boolean | undefined;
  /** N34: its codec gate (proxy-plan.ts codecGate); undefined until its header is read with N34. */
  gate: DecodeProfile | null | undefined;
  copySha: string | null;
  job: string | null;
  file: string | null;
  info: MediaInfo | null;
  controller: AbortController | null;
}
export interface ProxyDeps {
  mediaDir: string;
  row(mediaId: string): DetailsRow | null;
  sourceIds(): string[];
  computer(): ProxyComputer;
  idle(): boolean;
  conversions: Pick<ConvertService, 'saveCopy' | 'cancelFile'>;
  /** A validated copy is hashed off Main and registered as unlisted immutable media, only while idle. */
  register(file: string, info: MediaInfo, signal: AbortSignal): Promise<string>;
  kept: { load(): unknown; save(value: unknown): void };
}

/**
 * The longest the idle scan's own changes wait to be written while idle (review3/video4k's N3 on N34): together, not
 * once or twice per video, which wrote about N² × 250 B for N videos in a first scan. They are written at the first step
 * once the computer is busy, and on close. A copy's own changes are written at once.
 */
const SCAN_SAVE_MS = 30_000;
/**
 * How long the idle scan rests after a pass of the video list found no video it had not seen (review3/video4k's N3 on
 * N34): that list, up to 10,000 rows, was read every second while idle, long after the scan was done. A video added
 * meanwhile is read within this, at once when it is first shown or opened (get()), or as soon as Main says one landed
 * (noticed(): an import finished, a conversion's copy was published; the lead's scannow, alpha.27).
 */
const SCAN_AGAIN_MS = 60_000;

/** Automatic copies are speculative until the idle header read establishes that this source is oversized. */
export class ProxyService {
  private readonly entries = new Map<string, ProxyEntry>();
  private readonly work: string;
  private timer: ReturnType<typeof setInterval> | null = null;
  private working = false;
  private closed = false;
  /**
   * The idle scan changed the list since it was last written (SCAN_SAVE_MS); when it was last written, on the monotonic
   * clock (streamdiag's NIT 2): a wall clock set back, by the network's time or by hand, held the next write as long.
   */
  private unsaved = false;
  private savedAt = -Infinity;
  /** When a pass of the video list last found nothing new (SCAN_AGAIN_MS), on the monotonic clock. */
  private scannedAt = -Infinity;
  constructor(private readonly deps: ProxyDeps) {
    this.work = join(deps.mediaDir, 'video-proxy-work');
    // Only unpublished intermediates live here; registered immutable files live in the hash-named media folders.
    rmSync(this.work, { recursive: true, force: true });
    mkdirSync(this.work, { recursive: true });
    const kept = keptSchema.safeParse(deps.kept.load());
    if (kept.success)
      for (const saved of kept.data) {
        const row = deps.row(saved.mediaId);
        if (row?.sha256 !== saved.sha || row.deleted || row.missing) continue;
        const entry = this.newEntry(saved.mediaId, saved.sha);
        Object.assign(entry.snapshot, {
          required: saved.required,
          readyMediaId: saved.readyId,
          width: saved.width,
          height: saved.height,
          state: saved.stopped
            ? 'stopped'
            : saved.readyId
              ? saved.required
                ? 'ready'
                : 'not-needed'
              : 'waiting',
        });
        entry.copySha = saved.copySha;
        // X7: a ready copy whose row is gone is made again, as get() makes it at the video's first showing. Going back
        // to alpha.25 means its database from before the upgrade, which never held a copy alpha.27 made, and alpha.25
        // keeps no gate: without this, the idle scan would leave the entry out until the video was shown.
        if (entry.snapshot.state === 'ready' && !this.copyThere(entry)) {
          entry.snapshot.state = 'waiting';
          entry.snapshot.readyMediaId = null;
          entry.copySha = null;
        }
        // A stopped entry says so after a restart too (N34 S2: one stopped once ready still holds its copy).
        if (saved.stopped)
          Object.assign(entry.snapshot, { note: null, message: saved.copySha ? STOPPED_READY : STOPPED });
        // Kept before N34: a required copy was an oversized video's, a not-needed one's was not; the rest unread.
        entry.oversized = saved.oversized ?? (saved.required ? true : saved.readyId ? false : undefined);
        entry.gate = saved.gate;
        this.entries.set(saved.mediaId, entry);
      }
  }
  resume(): void {
    if (this.timer || this.closed) return;
    this.timer = setInterval(() => {
      void this.step();
    }, 1000);
    this.timer.unref();
    void this.step();
  }
  /**
   * A video landed (the lead's scannow, alpha.27; plays-anything:138): the idle scan reads the video list at its next
   * step, not after its minute's rest, so a slow computer checks the video (and prepares its lighter copy) before it is
   * shown, where before it went up as it was until the minute came round, then said "preparing". A step goes now if
   * the scan has begun; none before it has (Drashti's first seconds: the first step reads the whole list anyway), and
   * none beside one going (one video at a time: the next step, a second later, reads the list).
   */
  noticed(): void {
    this.scannedAt = -Infinity;
    if (this.timer) void this.step();
  }
  private slow(): boolean {
    return slowComputer(this.deps.computer());
  }
  /** Whether a rule can want a copy this run: today's (a slow computer), or N34's (a codec decoded in software). */
  private active(): boolean {
    const computer = this.deps.computer();
    return slowComputer(computer) || codecGateOn(computer);
  }
  /**
   * What this run's rule makes of an entry (N34, alpha.27): 'use' it as it is; 'again', a video the other rule left
   * without a copy that this one wants (it is checked again); or 'out', left as a computer that is not slow left every
   * entry before N34: the original plays, and a copy made is kept for a run that wants it.
   */
  private scope(entry: ProxyEntry): 'use' | 'again' | 'out' {
    const computer = this.deps.computer();
    const slow = slowComputer(computer);
    if (this.keptAsLeft(entry)) return 'use';
    const wanted = slow
      ? entry.oversized
      : entry.gate === undefined
        ? undefined
        : codecWants(entry.gate, computer);
    const state = entry.snapshot.state;
    if (wanted === undefined) return slow || state === 'checking' || state === 'waiting' ? 'use' : 'out';
    if (wanted) return state === 'not-needed' ? 'again' : 'use';
    return state === 'not-needed' ? 'use' : 'out';
  }
  /**
   * The lead's ruling on review3/video4k's N2 (N34): until this run is told which codecs it decodes in hardware (its
   * first seconds), and for good when that could not be told, an entry kept with a codec verdict stays as an earlier
   * run left it on a computer that is not slow: a codec copy made then still plays, not the original decoded in
   * software.
   */
  private keptAsLeft(entry: ProxyEntry): boolean {
    const computer = this.deps.computer();
    return !slowComputer(computer) && !computer.decodes && !!entry.gate;
  }
  private again(entry: ProxyEntry): void {
    Object.assign(entry.snapshot, {
      state: 'checking',
      required: false,
      readyMediaId: entry.snapshot.mediaId,
      note: 'Checks this video while idle.',
      message: null,
    });
    // Written with the scan's answers (streamdiag's NIT 4 on proxysaves), not once per video: if it is lost, scope()
    // makes the entry 'again' on the next run.
    this.unsaved = true;
  }
  private newEntry(mediaId: string, sha: string): ProxyEntry {
    return {
      sha,
      oversized: undefined,
      gate: undefined,
      copySha: null,
      job: null,
      file: null,
      info: null,
      controller: null,
      snapshot: {
        mediaId,
        state: 'checking',
        required: false,
        readyMediaId: mediaId,
        progress: null,
        width: null,
        height: null,
        note: 'Checks this video while idle.',
        message: null,
      },
    };
  }
  private keep(): boolean {
    if (this.closed) return true;
    this.savedAt = performance.now();
    try {
      this.deps.kept.save(
        [...this.entries.values()].map((entry) => ({
          mediaId: entry.snapshot.mediaId,
          sha: entry.sha,
          required: entry.snapshot.required,
          readyId:
            entry.snapshot.state === 'ready' ||
            entry.snapshot.state === 'not-needed' ||
            // N34 S2: a copy stopped once ready stays the original's (sourceOf, the idle scan) for Retry.
            (entry.snapshot.state === 'stopped' && entry.copySha !== null)
              ? entry.snapshot.readyMediaId
              : null,
          copySha: entry.copySha,
          width: entry.snapshot.width,
          height: entry.snapshot.height,
          stopped: entry.snapshot.state === 'stopped',
          oversized: entry.oversized,
          gate: entry.gate,
        })),
      );
      this.unsaved = false;
      return true;
    } catch {
      return false;
    }
  }
  /** N34 S2: a stopped entry's copy is still in Media, the very copy that was made (its sha). */
  private copyThere(entry: ProxyEntry): boolean {
    const copy =
      entry.copySha && entry.snapshot.readyMediaId ? this.deps.row(entry.snapshot.readyMediaId) : null;
    return this.available(copy) && copy.sha256 === entry.copySha;
  }
  private available(row: DetailsRow | null): row is DetailsRow {
    return (
      !!row &&
      !row.deleted &&
      !row.missing &&
      row.kind === 'video' &&
      !!row.sha256 &&
      existsSync(join(this.deps.mediaDir, row.path))
    );
  }
  get(mediaId: string, retry = false): VideoProxyResult {
    const row = this.deps.row(mediaId);
    if (!this.available(row) || row.playable === false)
      return {
        ok: false,
        message: 'This video’s file is unavailable or still converting. Check Media before trying again.',
      };
    let entry = this.entries.get(mediaId);
    // No rule wants a copy (nothing is checked, made or kept), but an entry kept with a codec verdict is read as an
    // earlier run left it while this run is not told (the lead's ruling on N2): the same file's, not one changed since.
    if (!this.active() && !(entry?.sha === row.sha256 && this.keptAsLeft(entry)))
      return {
        ok: true,
        proxy: { ...this.newEntry(mediaId, row.sha256 ?? '').snapshot, state: 'not-needed', note: null },
      };
    if (entry && entry.sha !== row.sha256) {
      this.stop(mediaId);
      this.entries.delete(mediaId);
      entry = undefined;
    }
    if (!entry) {
      if (this.entries.size >= 10_000)
        return {
          ok: false,
          message:
            'Many videos have been checked. Ask the administrator to review unused media, then restart Drashti before preparing another lighter copy.',
        };
      entry = this.newEntry(mediaId, row.sha256 ?? '');
      this.entries.set(mediaId, entry);
      if (!this.keep()) {
        entry.snapshot.state = 'failed';
        entry.snapshot.message =
          'Drashti could not keep this copy request. Check the drive’s free space, then Retry.';
      }
    }
    if (entry.snapshot.state === 'ready') {
      const copy = entry.snapshot.readyMediaId ? this.deps.row(entry.snapshot.readyMediaId) : null;
      if (!this.available(copy) || copy.sha256 !== entry.copySha) {
        entry.snapshot.state = 'waiting';
        entry.snapshot.readyMediaId = null;
        entry.copySha = null;
      }
    }
    // N34: this run's rule decides what of the entry holds.
    const scope = this.scope(entry);
    if (scope === 'out')
      return {
        ok: true,
        proxy: { ...this.newEntry(mediaId, row.sha256 ?? '').snapshot, state: 'not-needed', note: null },
      };
    if (scope === 'again') this.again(entry);
    if (retry && (entry.snapshot.state === 'failed' || entry.snapshot.state === 'stopped')) {
      // N34 S2: a copy stopped once ready is used again as it is, never made again, while it is still there.
      if (entry.snapshot.state === 'stopped' && this.copyThere(entry)) entry.snapshot.state = 'ready';
      else {
        entry.snapshot.state = 'waiting';
        if (entry.copySha !== null) {
          entry.snapshot.readyMediaId = null;
          entry.copySha = null;
        }
      }
      entry.snapshot.message = null;
      this.keep();
    }
    void this.step();
    // N34 S2, mount's MUST-1: a copy stopped while this computer was not slow is used while it is slow (a later run, or
    // this one when its GPU goes to software): today's rule needs it, so no showing waits for a Retry. Only shown as
    // ready, never kept so (the lead's ruling on streamdiag's NIT 2): the user's Stop holds again once it is not slow.
    if (entry.snapshot.state === 'stopped' && this.slow() && this.copyThere(entry))
      return { ok: true, proxy: { ...entry.snapshot, state: 'ready', message: null } };
    // N34 S2: a ready copy this computer can do without (it is not slow) may be stopped from the panel.
    const stoppable = entry.snapshot.state === 'ready' && !this.slow();
    return { ok: true, proxy: { ...entry.snapshot, ...(stoppable ? { stoppable } : {}) } };
  }
  /** A showing captures this ID once. Unknown-size sources keep their existing route until an idle check. */
  readyFor(mediaId: string): { mediaId: string | null; message: string | null } {
    if (this.sourceOf(mediaId) !== mediaId) return { mediaId, message: null };
    const result = this.get(mediaId);
    if (!result.ok) return { mediaId, message: null };
    const proxy = result.proxy;
    if (!proxy.required || proxy.state === 'ready' || proxy.state === 'not-needed')
      return { mediaId: proxy.readyMediaId ?? mediaId, message: null };
    // N34 (alpha.27): a copy wanted only for its codec never holds a showing; the original plays until it is ready.
    if (!this.slow()) return { mediaId, message: null };
    return {
      mediaId: null,
      message:
        proxy.message ??
        'This video’s lighter playing copy is preparing. Wait until it is ready before showing it.',
    };
  }
  activityChanged(): void {
    if (!this.deps.idle()) for (const entry of this.entries.values()) entry.controller?.abort();
  }
  stop(mediaId: string): boolean {
    const entry = this.entries.get(mediaId);
    if (!entry || entry.snapshot.state === 'not-needed') return false;
    // N34 S2 (alpha.27): a way back to the original once a copy is ready, where this computer can do without it:
    // showings play the original until Retry. A slow computer needs its copy (today's rule), and a copy this run's rule
    // leaves out is not in use.
    const ready = entry.snapshot.state === 'ready';
    if (ready && (this.slow() || this.scope(entry) !== 'use')) return false;
    entry.snapshot.state = 'stopped';
    entry.snapshot.note = null;
    entry.snapshot.message = entry.copySha !== null ? STOPPED_READY : STOPPED;
    entry.controller?.abort();
    if (entry.job) this.deps.conversions.cancelFile(entry.job);
    this.keep();
    return true;
  }
  private current(entry: ProxyEntry): boolean {
    if (this.closed || entry.snapshot.state === 'stopped') return false;
    const row = this.deps.row(entry.snapshot.mediaId);
    return this.available(row) && row.sha256 === entry.sha;
  }
  private async step(): Promise<void> {
    if (this.closed) return;
    // streamdiag's NIT 1: what the scan read is written at the first busy step too, not held through a whole show.
    if (
      this.unsaved &&
      !this.working &&
      (!this.deps.idle() || performance.now() - this.savedAt >= SCAN_SAVE_MS)
    )
      this.keep();
    if (this.working || !this.deps.idle() || !this.active()) return;
    this.working = true;
    let found: ProxyEntry | undefined;
    try {
      for (const e of this.entries.values()) {
        const scope = this.scope(e);
        if (scope === 'out') continue;
        if (scope === 'again') this.again(e);
        if (e.snapshot.state === 'checking' || e.snapshot.state === 'waiting') {
          found = e;
          break;
        }
      }
      if (!found && this.entries.size < 10_000 && performance.now() - this.scannedAt >= SCAN_AGAIN_MS) {
        const derived = new Set(
          [...this.entries.values()].flatMap((e) =>
            e.snapshot.required && e.snapshot.readyMediaId ? [e.snapshot.readyMediaId] : [],
          ),
        );
        for (const id of this.deps.sourceIds()) {
          if (this.entries.has(id) || derived.has(id)) continue;
          const row = this.deps.row(id);
          if (!this.available(row) || row.playable === false) continue;
          found = this.newEntry(id, row.sha256 ?? '');
          this.entries.set(id, found);
          this.unsaved = true;
          break;
        }
        if (!found) this.scannedAt = performance.now();
      }
      if (!found) return;
      const entry = found;
      const source = this.deps.row(entry.snapshot.mediaId);
      if (!this.available(source) || source.sha256 !== entry.sha) {
        entry.snapshot.state = 'failed';
        entry.snapshot.message = 'The original video changed. Open it in Media and Retry.';
        return;
      }
      const snapshot = entry.snapshot;
      const info: MediaInfo = { durationMs: source.durationMs, video: null, audio: null };
      const encoded: { info: MediaInfo | null; id: string | null } = { info: null, id: null };
      snapshot.note = null;
      let fps: number | null = null;
      const queued = this.deps.conversions.saveCopy(
        join(this.deps.mediaDir, source.path),
        join(this.work, `${entry.sha}.mp4`),
        info,
        {
          waitForShow: true,
          strictPriority: true,
          background: true,
          kind: 'proxy',
          lengthMs: source.durationMs ?? 0,
          inspect: (read, said) => {
            Object.assign(info, read);
            // N34: the facts each run's rule reads (kept), the frame rate from FFmpeg's own words.
            fps = frameRateOf(said.words);
            entry.oversized = oversized(read);
            entry.gate = codecGate(read, fps);
            const plan = proxyPlan(read, this.deps.computer(), fps);
            if (!plan) {
              snapshot.required = false;
              return false;
            }
            snapshot.required = true;
            snapshot.readyMediaId = null;
            snapshot.width = plan.width;
            snapshot.height = plan.height;
            this.keep();
            return undefined;
          },
          args: (tmp) =>
            proxyArgs(join(this.deps.mediaDir, source.path), tmp, info, this.deps.computer(), fps),
          validate: (read) => {
            if (
              !read.video ||
              !read.durationMs ||
              Math.max(read.video.width, read.video.height) > 1920 ||
              Math.min(read.video.width, read.video.height) > 1080 ||
              (info.durationMs !== null && Math.abs(read.durationMs - info.durationMs) > 250)
            )
              return 'The lighter copy did not have the expected size or length. Check the video and Retry.';
            if (hasAlpha(info) && !hasAlpha(read))
              return 'The lighter copy lost its transparency. Check the video and Retry.';
            encoded.info = read;
            return undefined;
          },
          preparePublish: async (temporary, signal) => {
            if (!encoded.info) throw new Error('The copy has not been validated.');
            encoded.id = await this.deps.register(temporary, encoded.info, signal);
          },
          beforePublish: () => {
            if (!this.current(entry)) throw new Error('Source changed.');
          },
          waiting: (note) => {
            snapshot.note = note;
            snapshot.state = note ? 'waiting' : snapshot.required ? 'preparing' : 'checking';
          },
          progress: (fraction) => {
            snapshot.progress = fraction;
            if (!snapshot.note) snapshot.state = snapshot.required ? 'preparing' : 'checking';
          },
        },
      );
      entry.job = queued.id;
      const result = await queued.done;
      entry.job = null;
      if (!this.current(entry)) {
        if (result.ok && result.copy) rmSync(result.copy, { force: true });
        return;
      }
      if (!result.ok) {
        snapshot.state = result.stopped ? 'stopped' : 'failed';
        snapshot.note = null;
        snapshot.message = result.message;
        this.keep();
        return;
      }
      if (!result.copy) {
        snapshot.state = 'not-needed';
        snapshot.readyMediaId = snapshot.mediaId;
        snapshot.note = null;
        this.unsaved = true;
        return;
      }
      try {
        if (!encoded.id || !encoded.info) throw new Error('The copy was not registered.');
        const copy = this.deps.row(encoded.id);
        if (!this.available(copy)) throw new Error('The copy is unavailable.');
        snapshot.state = 'ready';
        snapshot.readyMediaId = encoded.id;
        snapshot.progress = 1;
        snapshot.note = null;
        snapshot.message = null;
        snapshot.width = encoded.info.video?.width ?? null;
        snapshot.height = encoded.info.video?.height ?? null;
        entry.copySha = copy.sha256;
        if (!this.keep()) {
          snapshot.state = 'failed';
          snapshot.readyMediaId = null;
          entry.copySha = null;
          snapshot.message =
            'The lighter copy’s identity could not be saved. Check free space, then Retry lighter copy.';
        }
      } finally {
        rmSync(result.copy, { force: true });
      }
    } catch (error) {
      log.warn(`A lighter copy could not be kept: ${errorLine(error)}`);
      if (found) {
        found.job = null;
        found.snapshot.state = 'failed';
        found.snapshot.note = null;
        found.snapshot.message =
          'Drashti could not keep this lighter copy. Check its file and free space, then Retry.';
        this.keep();
      }
    } finally {
      this.working = false;
    }
  }
  /** Follow an immutable proxy back to the full-quality source or prepared rendition it represents. */
  sourceOf(mediaId: string): string {
    return (
      [...this.entries.values()].find((e) => e.snapshot.required && e.snapshot.readyMediaId === mediaId)
        ?.snapshot.mediaId ?? mediaId
    );
  }
  close(): void {
    this.keep();
    this.closed = true;
    if (this.timer) clearInterval(this.timer);
    for (const entry of this.entries.values()) {
      entry.controller?.abort();
      if (entry.job) this.deps.conversions.cancelFile(entry.job);
    }
  }
}
