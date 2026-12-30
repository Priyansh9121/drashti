import { lstatSync, realpathSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { readdir, realpath } from 'node:fs/promises';
import { basename, extname, join, relative, resolve, sep } from 'node:path';
import { z } from 'zod';
import { mediaMarkersSchema, type MediaMarkers } from '../../../shared/markers';
import { idSchema } from '../../../shared/slides/model-schema';
import {
  TRIM_ROW_UP,
  AUDIO_TRIM_ROW_UP,
  type RowTrimRequest,
  type RowTrimResult,
  type RowTrimView,
  type TrimRowStatus,
  type TrimStatuses,
  type TrimMediaKind,
} from '../../../shared/video-and-sound/trim';
import type { AudioTrimRowState, TrimMarkerEdits, TrimmedVideos } from '../../db/media/trimmed';
import { log } from '../../logs/log';
import { isInside } from '../../media/contained';
import { errorLine } from '../../plain-errors';
import type { FitResult } from '../plan/convert-service';
import { TARGET_FORMAT } from '../plan/plan';
import type { MediaInfo } from '../plan/plan';
import type { TrimCopyInput } from './trim-copy';

type TrimSource = NonNullable<ReturnType<TrimmedVideos['row']>>;

export const trimCopySchema = z.object({ path: z.string().min(1), identity: z.string().min(1) });
const trimCopiesSchema = z.array(trimCopySchema);
type TrimCopy = z.infer<typeof trimCopySchema>;
const TRIM_PART = /^\.[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(?:mp4|m4a)$/u;
export const keptTrimSchema = z.object({
  itemId: idSchema,
  mediaId: idSchema,
  name: z.string().min(1),
  request: z
    .object({
      sourceId: idSchema,
      sourcePath: z.string().min(1),
      sourceIdentity: z.string().min(1),
      kind: z.enum(['video', 'audio']).optional(),
      points: mediaMarkersSchema,
      startMs: z.number().int().nonnegative(),
      endMs: z.number().positive(),
    })
    .optional(),
  copy: trimCopySchema.optional(),
});
const keptTrimsSchema = z.array(keptTrimSchema);
type KeptTrim = z.infer<typeof keptTrimSchema>;
type KeptRequest = NonNullable<KeptTrim['request']>;

function fileIdentity(file: string): string | null {
  const stat = lstatSync(file, { bigint: true, throwIfNoEntry: false });
  return stat?.isFile() ? [stat.dev, stat.ino, stat.size, stat.mtimeNs].join(':') : null;
}

function sourceIdentity(file: string, kind: TrimMediaKind): string | null {
  if (kind === 'video') return fileIdentity(file);
  const stat = lstatSync(file, { bigint: true, throwIfNoEntry: false });
  return stat?.isFile() ? [stat.dev, stat.ino, stat.size, stat.mtimeNs, stat.ctimeNs].join(':') : null;
}

/** Match the recorded identity to the hidden filename used before a copy is published. */
async function trimParts(mediaDir: string): Promise<Map<string, string | null>> {
  const parts = new Map<string, string | null>();
  for (const entry of await readdir(mediaDir, { withFileTypes: true })) {
    if (!entry.isFile() || !TRIM_PART.test(entry.name)) continue;
    const identity = fileIdentity(join(mediaDir, entry.name));
    if (identity !== null) parts.set(identity, parts.has(identity) ? null : entry.name);
  }
  return parts;
}

interface PlaylistTrimsDeps {
  repo: TrimmedVideos;
  mediaDir: string;
  readInfo(path: string): Promise<MediaInfo>;
  spaceProblem(
    path: string,
    durationMs: number | null,
    lengthMs: number,
    kind?: TrimMediaKind,
  ): string | null;
  queue(
    input: TrimCopyInput,
    beforePublish: (temporary: string, destination: string) => void,
  ): { id: string; done: Promise<FitResult> };
  cancel(id: string): boolean;
  isLive(itemId: string, mediaId: string): boolean;
  /**
   * A cut may be made, checked and carried on (Q57-7; alpha.22, shared/library/save-waits.ts): nothing playing on LIVE (a still,
   * a picture or the Wallpaper up never holds it), no stream on air or recording, not quitting.
   */
  quiet(): boolean;
  /** Why a cut waits now, in the operator's words (alpha.22), or null. */
  waits?(): string | null;
  /** A file's sha256 and length, read off Main's thread (library/media/hash-off-main.ts); stops when `signal` aborts. */
  hash(file: string, signal: AbortSignal): Promise<{ sha256: string; bytes: number }>;
  /** The cuts accepted and waiting, and the copies made but not taken in: saved in the background (trim-records.ts). */
  kept: {
    load(): unknown;
    save(cuts: KeptTrim[]): void;
  };
  copies: {
    load(): unknown;
    save(copies: TrimCopy[]): void;
  };
  /** What `kept` and `copies` were given is on the disk when this returns (FT-4); throws when it cannot be written. */
  saveNow(): void;
  trash(file: string): Promise<void>;
  pendingChanged(ids: string[]): void;
  /** How each row's cut stands (alpha.22): why it waits, or how far it is. */
  statusChanged?(statuses: TrimStatuses): void;
  /** A row's trimmed video is made and in Media (alpha.22): the operator is told, with Show in Media. */
  saved?(mediaId: string, name: string): void;
  rowChanged(added: string | null): void;
  markersChanged(mediaId: string): void;
  notice(text: string): void;
}

interface PendingTrim {
  undoId?: string;
  kind?: TrimMediaKind;
  queueId: string | null;
  kept: KeptTrim | null;
  copy?: TrimCopy;
  preserveOnClose?: boolean;
  wake: (() => void) | null;
  /** Stops checking the finished file (the show started, or the cut stopped). */
  stopCheck?: () => void;
  /** How it stands once queued (alpha.22): why it waits, or how far it is. */
  status?: TrimRowStatus;
  /** Its file is made and waits to be checked: its words follow what holds it. */
  checking?: boolean;
}

interface AudioUndo {
  id: string;
  root: string;
  before: AudioTrimRowState;
  identity: string;
  previous: string | undefined;
  pending: PendingTrim | null;
  completedMediaId: string | null;
  completedState?: AudioTrimRowState;
}

const UNDO_CHANGED = {
  ok: false as const,
  message: 'That audio Trim changed. Its earlier operation cannot be undone.',
};

const CHANGED = {
  ok: false as const,
  message: 'That playlist row changed. Open Edit video… again to see its video.',
};
const AUDIO_CHANGED = {
  ok: false as const,
  message: 'That playlist row changed. Open Trim again to see the current audio.',
};
const changed = (kind?: TrimMediaKind) => (kind === 'audio' ? AUDIO_CHANGED : CHANGED);
const OLD_CUT_LIVE =
  'This row’s video is up from a cut an earlier Drashti made. Take the video off, then save again.';
const TOO_MANY_MARKERS = {
  ok: false as const,
  message: 'The original can hold up to 50 markers. Remove a marker and save again.',
};
const BEING_MADE = {
  ok: false as const,
  message:
    'This audio is already being trimmed. Wait for Preparing to clear, or open Trim again and press Stop.',
};

function hasTrimStream(info: MediaInfo, kind: TrimMediaKind): boolean {
  return kind === 'audio'
    ? info.audio !== null && (!info.video || info.video.still)
    : info.video !== null && !info.video.still;
}

/** Why a cut accepted before Drashti closed cannot carry on: its row changed, it was never made, or its original. */
type NotResumable = 'row' | 'closed' | 'original';

/** The names, each once, in one list: “A”, “B” and “C”. */
const quotedList = (names: readonly string[]) =>
  new Intl.ListFormat('en').format([...new Set(names.map((name) => `“${name}”`))]);

/**
 * The start notice for the cuts that cannot carry on, with why (TM-3): those Drashti closed before making (a record
 * from before cuts carried on), then those whose original video changed while it was closed.
 */
function notMadeNotice(
  closed: readonly string[],
  changed: readonly string[],
  changedAudio: readonly string[] = [],
): string | null {
  const count = closed.length + changed.length + changedAudio.length;
  if (count === 0) return null;
  const sentences: string[] = [];
  if (closed.length === 1)
    sentences.push(`The cut of ${quotedList(closed)} wasn’t made because Drashti closed.`);
  else if (closed.length > 1)
    sentences.push(`The cuts of ${quotedList(closed)} weren’t made because Drashti closed.`);
  if (changed.length === 1)
    sentences.push(
      `The cut of ${quotedList(changed)} wasn’t made because its original video changed while Drashti was closed.`,
    );
  else if (changed.length > 1)
    sentences.push(
      `The cuts of ${quotedList(changed)} weren’t made because their original videos changed while Drashti was closed.`,
    );
  if (changedAudio.length === 1)
    sentences.push(
      `The cut of ${quotedList(changedAudio)} wasn’t made because its original audio changed while Drashti was closed.`,
    );
  else if (changedAudio.length > 1)
    sentences.push(
      `The cuts of ${quotedList(changedAudio)} weren’t made because their original audio changed while Drashti was closed.`,
    );
  return `${sentences.join(' ')} Open Trim and save ${count === 1 ? 'it' : 'them'} again.`;
}

function cutFailed(name: string, reason: string): string {
  const failed = `Drashti couldn’t make the cut of “${name}”.`;
  if (reason.includes('2 GB free'))
    return `${failed} Free up some space on the drive, then open Trim and save it again.`;
  if (reason.endsWith('Install Drashti again.')) return `${failed} Install Drashti again.`;
  if (reason.startsWith('Stopped: saving it took longer than '))
    return `${failed} It took too long. Choose a shorter part and save it again.`;
  if (
    reason.startsWith('Drashti could not write in its own folder:') ||
    reason.startsWith('Drashti could not save it there:')
  )
    return `${failed} Ask the admin to check Drashti’s media folder, then open Trim and save it again.`;
  return `${failed} Open Trim and save it again.`;
}

/** A start at the beginning and an end at the end are no trim: both empty is the whole video. */
function wholeEnds(points: MediaMarkers, lengthMs: number | null): MediaMarkers {
  const { startMs, endMs } = points;
  return {
    ...points,
    startMs: startMs === 0 ? null : startMs,
    endMs: endMs !== null && lengthMs !== null && endMs >= lengthMs - 10 ? null : endMs,
  };
}

function resetMarkerEdits(before: MediaMarkers, after: MediaMarkers): TrimMarkerEdits | undefined {
  const previous = new Map(before.markers.map((marker) => [marker.id, marker]));
  const changed = after.markers.filter((marker) => {
    const old = previous.get(marker.id);
    previous.delete(marker.id);
    return old?.atMs !== marker.atMs || old.name !== marker.name;
  });
  const removed = [...previous.keys()];
  return changed.length || removed.length ? { changed, removed } : undefined;
}

/**
 * The trims of playlist rows. A video's is points on its row, played at once from the original (alpha.33). A sound's is a
 * file of its own: its row keeps playing the current one until the queued cut has been checked and saved.
 */
export class PlaylistTrims {
  private readonly audioUndos = new Map<string, AudioUndo>();
  private readonly audioUndoLatest = new Map<string, string>();
  private readonly pending = new Map<string, PendingTrim>();
  private readonly copies: Set<TrimCopy>;
  private interrupted: KeptTrim[];
  /** The start notice has named the cuts that cannot carry on. */
  private reported = false;
  /**
   * The cuts accepted before Drashti closed (TR-5): held until the start is known (resumeWhenQuiet), then waiting for
   * a quiet moment, going, and done.
   */
  private resuming: 'held' | 'waiting' | 'going' | 'done' = 'held';
  private closed = false;

  constructor(private readonly deps: PlaylistTrimsDeps) {
    this.interrupted = keptTrimsSchema.safeParse(deps.kept.load()).data ?? [];
    this.copies = new Set(trimCopiesSchema.safeParse(deps.copies.load()).data ?? []);
    this.takeWaitingVideos();
  }

  /**
   * The videos' trims an earlier Drashti left waiting for a new file (alpha.33): their rows play them at once, from the
   * original. One that cannot be read stays for the start notice.
   */
  private takeWaitingVideos(): void {
    const left = this.interrupted.filter((cut) => {
      const waiting = this.resumable(cut);
      if (typeof waiting === 'string' || waiting.row.kind !== 'video') return true;
      const { row, request } = waiting;
      return this.deps.repo.setPoints(row, wholeEnds(request.points, row.sourceLengthMs)) !== 'set';
    });
    if (left.length === this.interrupted.length) return;
    this.interrupted = left;
    this.keepWaiting();
  }

  /**
   * The rows that say Preparing: a cut being made, or one accepted before Drashti closed and waiting to carry on
   * (TM-1), from the start.
   */
  list(): string[] {
    return [...new Set([...this.pending.keys(), ...this.interrupted.map((cut) => cut.itemId)])];
  }

  /**
   * The start is known (index.ts: the operator window has loaded and the stream's own restart is done, then the same
   * 10 s as kept conversions): the cuts accepted before Drashti closed carry on at the first quiet moment.
   */
  resumeWhenQuiet(): void {
    if (this.resuming !== 'held' || this.closed) return;
    this.resuming = 'waiting';
    this.activityChanged();
  }

  /**
   * A cut accepted before Drashti closed can carry on: its row, its original and the original's file are as they were.
   * If not, why: its row changed (nothing to name), it is a record from before cuts carried on (Drashti closed before
   * making it), or its original video changed (another file, or the file itself changed or gone).
   */
  private resumable(
    cut: KeptTrim,
  ): { row: TrimSource; request: KeptRequest; mediaDir: string } | NotResumable {
    const row = this.deps.repo.row(cut.itemId);
    if (row?.mediaId !== cut.mediaId) return 'row';
    const request = cut.request;
    if (!request) return 'closed';
    if ((request.kind ?? 'video') !== row.kind) return 'original';
    if (row.sourceId !== request.sourceId || row.sourcePath !== request.sourcePath) return 'original';
    try {
      const mediaDir = realpathSync.native(this.deps.mediaDir);
      const source = realpathSync.native(join(mediaDir, row.sourcePath));
      return isInside(mediaDir, source) && sourceIdentity(source, row.kind) === request.sourceIdentity
        ? { row, request, mediaDir }
        : 'original';
    } catch {
      return 'original';
    }
  }

  /**
   * Carry on the accepted cuts, one by one, while quiet (Q57-7): the show starting stops it until the next quiet
   * moment. A finished cut is taken in without encoding it again; a waiting one is made again from its request.
   */
  private async resumeInterrupted(): Promise<void> {
    this.resuming = 'going';
    // Read anew after each wait: Drashti may close meanwhile.
    const closed = () => this.closed;
    for (const cut of [...this.interrupted]) {
      if (closed()) return;
      if (!this.interrupted.includes(cut)) continue;
      if (!this.deps.quiet()) {
        this.resuming = 'waiting';
        return;
      }
      const start = this.resumable(cut);
      if (typeof start === 'string') {
        // The start notice names it (or has, and the operator changed its row since): Trim is opened again.
        if (this.reported) this.removeInterrupted(cut);
        continue;
      }
      const { row, request, mediaDir } = start;
      try {
        const savedCopy = cut.copy;
        const copy =
          savedCopy &&
          [...this.copies].find(
            (candidate) => candidate.path === savedCopy.path && candidate.identity === savedCopy.identity,
          );
        const path = copy ? this.copyPath(mediaDir, copy) : null;
        if (copy && path && !this.deps.repo.referencesFile(copy.path, path)) {
          const pending: PendingTrim = { kind: row.kind, queueId: null, kept: cut, copy, wake: null };
          this.pending.set(cut.itemId, pending);
          this.removeInterrupted(cut);
          void this.finish(
            row,
            pending,
            Promise.resolve({ ok: true, copy: path }),
            mediaDir,
            request.startMs,
            request.endMs,
            request.points,
          );
          continue;
        }
        const result = await this.applyRequest(cut.itemId, {
          mediaId: cut.mediaId,
          kind: row.kind,
          points: request.points,
        });
        if (closed()) return;
        this.removeInterrupted(cut);
        if (!result.ok && result.message !== CHANGED.message && result.message !== AUDIO_CHANGED.message)
          this.deps.notice(cutFailed(cut.name, result.message));
      } catch {
        if (closed()) return;
        this.removeInterrupted(cut);
        this.deps.notice(cutFailed(cut.name, ''));
      }
    }
    this.resuming = 'done';
    // Copies that nothing carries on now (their cut let go, or from before cuts carried on) go to the Trash.
    await this.cleanupCopies();
  }

  /** A cut accepted before Drashti closed is done with (carried on, made, or not to be): its row's Preparing goes. */
  private removeInterrupted(cut: KeptTrim): void {
    this.interrupted = this.interrupted.filter((record) => record !== cut);
    this.keepWaiting();
    this.deps.pendingChanged(this.list());
  }

  /**
   * The operator's Stop or Reset of a row, once accepted, lets go of that row's cut accepted before Drashti closed
   * (TM-1: never before, so a refused Reset keeps it). Whether there was one.
   */
  private forgetInterrupted(itemId: string): boolean {
    if (!this.interrupted.some((cut) => cut.itemId === itemId)) return false;
    this.interrupted = this.interrupted.filter((cut) => cut.itemId !== itemId);
    this.keepWaiting();
    this.deps.pendingChanged(this.list());
    return true;
  }

  /**
   * The operator reads this once at startup, after the window can show a notice. It waits for no FFmpeg: it names
   * the cuts that cannot carry on, with why (TM-3: Drashti closed before making one, from before cuts carried on, or
   * its original video changed), by the cheap checks alone, and their rows stop saying Preparing; a cut whose row
   * changed goes unnamed. The rest carry on once the start is known.
   */
  reportInterrupted(): string | null {
    this.reported = true;
    const cannot = this.interrupted.flatMap((cut) => {
      const why = this.resumable(cut);
      return typeof why === 'string' ? [{ cut, why }] : [];
    });
    if (cannot.length === 0) return null;
    this.interrupted = this.interrupted.filter((cut) => !cannot.some((record) => record.cut === cut));
    this.keepWaiting();
    this.deps.pendingChanged(this.list());
    const named = (why: NotResumable) =>
      cannot.filter((record) => record.why === why).map(({ cut }) => cut.name);
    return notMadeNotice(
      named('closed'),
      cannot
        .filter(({ why, cut }) => why === 'original' && cut.request?.kind !== 'audio')
        .map(({ cut }) => cut.name),
      cannot
        .filter(({ why, cut }) => why === 'original' && cut.request?.kind === 'audio')
        .map(({ cut }) => cut.name),
    );
  }

  /**
   * The show, the stream or a recording changed. A finished copy can replace its row only after that row's video has
   * come off; checking it, and carrying on the accepted cuts, stop while a video or sound plays (alpha.22; the stream
   * or a recording too) and go on once quiet.
   */
  activityChanged(): void {
    const quiet = this.deps.quiet();
    for (const pending of this.pending.values()) {
      if (!quiet) pending.stopCheck?.();
      if (pending.checking) this.note(pending, quiet ? null : (this.deps.waits?.() ?? null));
      pending.wake?.();
    }
    if (quiet && this.resuming === 'waiting' && !this.closed)
      void this.resumeInterrupted().catch(() => {
        this.resuming = 'done';
      });
  }

  /**
   * The operator's Trim of a row. While that row says Preparing (a cut being made, or one accepted before Drashti
   * closed waiting to carry on: TM-1) only a Reset is taken; Stop lets the cut go first.
   */
  async apply(itemId: string, request: RowTrimRequest): Promise<RowTrimResult> {
    return this.applyRequest(itemId, request, true);
  }

  private async applyRequest(
    itemId: string,
    { mediaId, kind, points, onOriginal }: RowTrimRequest,
    byOperator = false,
  ): Promise<RowTrimResult> {
    const row = this.deps.repo.row(itemId);
    if (row?.mediaId !== mediaId || this.closed) return changed(row?.kind ?? kind);
    if (kind !== undefined && kind !== row.kind) return changed(row.kind);
    const before = this.deps.repo.view(itemId);
    if (!before) return changed(row.kind);
    if (row.kind === 'video') return this.applyVideo(row, before, points, onOriginal);
    const markersChanged = JSON.stringify(points.markers) !== JSON.stringify(before.markers.markers);
    if (points.startMs === null && points.endMs === null && before.canReset && !markersChanged)
      return this.resetRow(row);
    if (this.pending.has(itemId) || (byOperator && this.interrupted.some((cut) => cut.itemId === itemId)))
      return BEING_MADE;
    if (
      (points.startMs ?? 0) === (before.markers.startMs ?? 0) &&
      points.endMs === before.markers.endMs &&
      !markersChanged
    )
      return { ok: true };

    const pending: PendingTrim = { kind: row.kind, queueId: null, kept: null, wake: null };
    this.pending.set(itemId, pending);
    this.deps.pendingChanged(this.list());
    try {
      const [mediaDir, path] = await Promise.all([
        realpath(this.deps.mediaDir),
        realpath(join(this.deps.mediaDir, row.sourcePath)),
      ]);
      if (!isInside(mediaDir, path))
        return {
          ok: false,
          message: 'Drashti couldn’t open the original audio file. Add it to the playlist again.',
        };
      // Bind audio to the file accepted before probing, including same-path replacements during the probe.
      const acceptedIdentity = sourceIdentity(path, row.kind);
      if (!acceptedIdentity) return AUDIO_CHANGED;
      const info = await this.deps.readInfo(path);
      if (this.pending.get(itemId) !== pending || !this.deps.repo.current(row)) return AUDIO_CHANGED;
      if (!hasTrimStream(info, row.kind))
        return {
          ok: false,
          message: 'Drashti couldn’t read the original audio. Check the audio file and try Trim again.',
        };
      const requestedStart = points.startMs ?? 0;
      const endMs = points.endMs ?? info.durationMs;
      // FFmpeg reports the source length to centiseconds. The preview can read the last few milliseconds.
      if (
        endMs === null ||
        endMs <= requestedStart ||
        (info.durationMs !== null && endMs > info.durationMs + 10)
      )
        return {
          ok: false,
          message: 'Choose a start and end within the original audio, with the end later.',
        };
      if (requestedStart === 0 && info.durationMs !== null && endMs >= info.durationMs && !markersChanged)
        return before.canReset ? this.resetRow(row) : { ok: true };

      const space = this.deps.spaceProblem(path, info.durationMs, endMs - requestedStart, row.kind);
      if (space) return { ok: false, message: space };

      const identity = sourceIdentity(path, row.kind);
      if (!identity || identity !== acceptedIdentity) return AUDIO_CHANGED;
      pending.kept = {
        itemId,
        mediaId,
        name: row.sourceName,
        request: {
          sourceId: row.sourceId,
          sourcePath: row.sourcePath,
          sourceIdentity: identity,
          kind: row.kind,
          points,
          startMs: requestedStart,
          endMs,
        },
      };
      this.keepWaiting();
      const undo = byOperator ? this.captureAudioUndo(row, pending) : null;
      const queued = this.deps.queue(
        {
          kind: row.kind,
          path,
          name: row.sourceName,
          info,
          startMs: requestedStart,
          endMs,
          // How it stands, said on its row (alpha.22): why it waits, then how far it is.
          waiting: (note) => {
            this.note(pending, note);
          },
          progress: (fraction) => {
            this.progress(pending, fraction);
          },
        },
        (temporary, destination) => this.rememberCopy(mediaDir, pending, temporary, destination),
      );
      pending.status ??= { kind: row.kind, note: null, progress: null };
      this.statusChanged();
      pending.queueId = queued.id;
      if (undo) {
        pending.undoId = undo.id;
        this.audioUndos.set(undo.id, undo);
        this.audioUndoLatest.set(row.itemId, undo.id);
        while (this.audioUndos.size > 50) {
          const oldest = this.audioUndos.values().next().value;
          if (!oldest) break;
          this.audioUndos.delete(oldest.id);
          if (this.audioUndoLatest.get(oldest.before.itemId) === oldest.id)
            this.audioUndoLatest.delete(oldest.before.itemId);
        }
      }
      void this.finish(row, pending, queued.done, mediaDir, requestedStart, endMs, points);
      return undo ? { ok: true, undoId: undo.id } : { ok: true };
    } catch (error) {
      log.warn(`A trim could not be made: ${errorLine(error)}`);
      return {
        ok: false,
        message: 'Drashti couldn’t keep the trimmed audio. Check the audio file and try Trim again.',
      };
    } finally {
      if (pending.queueId === null) this.clear(row.itemId, pending);
    }
  }

  /** A video row's trim is its start and end points: its next press plays them, and what is up follows at once. */
  private applyVideo(
    row: TrimSource,
    before: RowTrimView,
    points: MediaMarkers,
    onOriginal = false,
  ): RowTrimResult {
    const length = row.sourceLengthMs;
    const start = points.startMs ?? 0;
    // The preview can read the last few milliseconds a length kept in centiseconds leaves out.
    if (
      (points.endMs !== null && points.endMs <= start) ||
      (length !== null && (start >= length || (points.endMs ?? 0) > length + 50))
    )
      return {
        ok: false,
        message: 'Choose a start and end within the original video, with the end later.',
      };
    const ends = wholeEnds(points, length);
    const moves = onOriginal && row.mediaId !== row.sourceId;
    if (!moves && ends.startMs === before.markers.startMs && ends.endMs === before.markers.endMs)
      return this.saveMarkers(row, ends);
    const edits = resetMarkerEdits(before.markers, points);
    if (ends.startMs === null && ends.endMs === null)
      return before.canReset ? this.resetRow(row, edits) : this.saveMarkers(row, ends);
    if (row.mediaId !== row.sourceId && this.deps.isLive(row.itemId, row.mediaId))
      return { ok: false, message: OLD_CUT_LIVE };
    const set = this.deps.repo.setPoints(row, ends, edits?.removed);
    if (set === 'too-many-markers') return TOO_MANY_MARKERS;
    if (set === 'changed') return CHANGED;
    this.deps.rowChanged(null);
    this.deps.markersChanged(row.sourceId);
    return { ok: true };
  }

  private saveMarkers(row: TrimSource, points: MediaMarkers): RowTrimResult {
    if (!this.deps.repo.keepMarkers(row, points)) return CHANGED;
    this.deps.markersChanged(row.mediaId);
    return { ok: true };
  }

  private captureAudioUndo(row: TrimSource, pending: PendingTrim): AudioUndo {
    const before = this.deps.repo.audioUndoState(row);
    if (!before) throw new Error('The previous audio row is unavailable.');
    const root = realpathSync.native(this.deps.mediaDir);
    const file = realpathSync.native(join(root, before.path));
    const identity = isInside(root, file) ? sourceIdentity(file, 'audio') : null;
    if (!identity) throw new Error('The previous audio file is unavailable.');
    return {
      id: randomUUID(),
      root,
      before,
      identity,
      previous: this.audioUndoLatest.get(row.itemId),
      pending,
      completedMediaId: null,
    };
  }

  private consumeAudioUndo(undo: AudioUndo): void {
    this.audioUndos.delete(undo.id);
    if (this.audioUndoLatest.get(undo.before.itemId) !== undo.id) return;
    if (undo.previous && this.audioUndos.has(undo.previous))
      this.audioUndoLatest.set(undo.before.itemId, undo.previous);
    else this.audioUndoLatest.delete(undo.before.itemId);
  }

  /** A token names one accepted audio operation, never whatever happens to be in a row now. */
  undo(id: string, itemId?: string): RowTrimResult {
    const undo = this.audioUndos.get(id);
    if (this.closed || !undo || this.audioUndoLatest.get(undo.before.itemId) !== id) return UNDO_CHANGED;
    if (itemId !== undefined && itemId !== undo.before.itemId) return UNDO_CHANGED;
    try {
      if (realpathSync.native(this.deps.mediaDir) !== undo.root) return UNDO_CHANGED;
    } catch {
      return UNDO_CHANGED;
    }
    const row = this.deps.repo.row(undo.before.itemId);
    if (
      row?.kind !== 'audio' ||
      row.sourceId !== undo.before.sourceId ||
      row.sourcePath !== undo.before.sourcePath
    )
      return UNDO_CHANGED;
    if (undo.pending) {
      if (this.pending.get(row.itemId) !== undo.pending || row.mediaId !== undo.before.mediaId)
        return UNDO_CHANGED;
      this.cancelPending(row.itemId);
    } else {
      if (row.mediaId !== undo.completedMediaId) return UNDO_CHANGED;
      const current = this.deps.repo.audioUndoState(row);
      if (!current || !undo.completedState || !this.sameAudioBinding(current, undo.completedState))
        return UNDO_CHANGED;
      if (this.deps.isLive(row.itemId, row.mediaId))
        return { ok: false, retryable: true, message: 'Take the audio off before undoing this Trim.' };
      try {
        const root = realpathSync.native(this.deps.mediaDir);
        const file = realpathSync.native(join(root, undo.before.path));
        if (!isInside(root, file) || sourceIdentity(file, 'audio') !== undo.identity) return UNDO_CHANGED;
        if (!this.deps.repo.restoreAudioRow(row, undo.before)) return UNDO_CHANGED;
      } catch {
        return UNDO_CHANGED;
      }
      this.deps.rowChanged(null);
    }
    this.consumeAudioUndo(undo);
    return { ok: true };
  }

  private sameAudioBinding(a: AudioTrimRowState, b: AudioTrimRowState): boolean {
    return (
      a.mediaId === b.mediaId &&
      a.path === b.path &&
      a.sha256 === b.sha256 &&
      a.markersJson === b.markersJson &&
      a.label === b.label &&
      JSON.stringify(a.reset) === JSON.stringify(b.reset)
    );
  }

  reset(itemId: string, mediaId: string): RowTrimResult {
    const row = this.deps.repo.row(itemId);
    if (row?.mediaId !== mediaId) return changed(row?.kind);
    return this.resetRow(row);
  }

  /** Stop: the row's cut being made stops, or its cut waiting to carry on after a restart is let go (TM-1). */
  stop(itemId: string, mediaId: string): RowTrimResult {
    const row = this.deps.repo.row(itemId);
    if (this.closed || row?.mediaId !== mediaId) return changed(row?.kind);
    const waiting = this.forgetInterrupted(itemId);
    const undoId = this.pending.get(itemId)?.undoId;
    if (!this.cancelPending(itemId) && !waiting)
      return {
        ok: false,
        message:
          row.kind === 'audio'
            ? 'This cut is no longer preparing. Open Trim again to see the audio’s points.'
            : 'This cut is no longer preparing. Open Trim again to see the video’s points.',
      };
    const undo = undoId ? this.audioUndos.get(undoId) : undefined;
    if (undo) this.consumeAudioUndo(undo);
    return { ok: true };
  }

  private cancelPending(itemId: string): boolean {
    const pending = this.pending.get(itemId);
    if (!pending) return false;
    if (pending.queueId !== null) this.deps.cancel(pending.queueId);
    this.clear(itemId, pending);
    return true;
  }

  private resetRow(row: TrimSource, edits?: TrimMarkerEdits): RowTrimResult {
    // A video that plays its original follows its points while it is up; another file cannot take its place there.
    if ((row.kind === 'audio' || row.mediaId !== row.sourceId) && this.deps.isLive(row.itemId, row.mediaId))
      return {
        ok: false,
        message: row.kind === 'audio' ? 'Take the audio off before resetting this row.' : OLD_CUT_LIVE,
      };
    const reset = this.deps.repo.reset(row, edits);
    if (reset === 'too-many-markers') return TOO_MANY_MARKERS;
    if (reset === 'changed') return changed(row.kind);
    if (row.kind === 'audio') {
      for (const [id, undo] of this.audioUndos)
        if (undo.before.itemId === row.itemId) this.audioUndos.delete(id);
      this.audioUndoLatest.delete(row.itemId);
    }
    // Accepted: the row plays its original again, so its cut waiting to carry on goes too (TM-1), and any being made.
    this.forgetInterrupted(row.itemId);
    this.cancelPending(row.itemId);
    this.deps.rowChanged(null);
    if (edits || row.kind === 'video') this.deps.markersChanged(row.sourceId);
    return { ok: true };
  }

  close(): void {
    this.closed = true;
    this.audioUndos.clear();
    this.audioUndoLatest.clear();
    // Accepted work stays recorded for the next start, including any complete copy.
    const pendingCuts = [...this.pending.values()];
    this.pending.clear();
    for (const pending of pendingCuts) {
      pending.preserveOnClose = pending.kept?.request !== undefined;
      pending.stopCheck?.();
      pending.wake?.();
      if (pending.queueId !== null) this.deps.cancel(pending.queueId);
    }
  }

  private keepWaiting(): void {
    // What was accepted when Drashti closed stays as it was saved then.
    if (this.closed) return;
    const kept = new Map(this.interrupted.map((cut) => [cut.itemId, cut]));
    for (const pending of this.pending.values())
      if (pending.kept) kept.set(pending.kept.itemId, pending.kept);
    this.deps.kept.save([...kept.values()]);
  }

  private clear(itemId: string, pending: PendingTrim): void {
    if (this.pending.get(itemId) !== pending) return;
    this.pending.delete(itemId);
    pending.stopCheck?.();
    pending.wake?.();
    if (pending.kept) this.keepWaiting();
    this.deps.pendingChanged(this.list());
    if (pending.status) this.statusChanged();
  }

  /** How each row's cut stands now (alpha.22), by the row. */
  statuses(): TrimStatuses {
    const statuses: TrimStatuses = {};
    for (const [itemId, pending] of this.pending)
      if (pending.status) statuses[itemId] = { ...pending.status };
    return statuses;
  }

  private statusChanged(): void {
    if (!this.closed) this.deps.statusChanged?.(this.statuses());
  }

  /** Why the cut waits (null: no longer waiting), told when it changes. */
  private note(pending: PendingTrim, note: string | null): void {
    const status = (pending.status ??= {
      ...(pending.kind === 'audio' ? { kind: pending.kind } : {}),
      note: null,
      progress: null,
    });
    if (status.note === note) return;
    status.note = note;
    this.statusChanged();
  }

  /** How far the cut is, told each time the whole percent its row shows (rounded, shared/video-and-sound/trim.ts) changes. */
  private progress(pending: PendingTrim, fraction: number): void {
    const status = (pending.status ??= {
      ...(pending.kind === 'audio' ? { kind: pending.kind } : {}),
      note: null,
      progress: null,
    });
    const was = status.progress;
    status.note = null;
    status.progress = fraction;
    if (was === null || Math.round(was * 100) !== Math.round(fraction * 100)) this.statusChanged();
  }

  private audioSourceCurrent(cut: KeptTrim, mediaDir: string): boolean {
    const request = cut.request;
    if (request?.kind !== 'audio') return false;
    const row = this.deps.repo.row(cut.itemId);
    if (
      row?.kind !== 'audio' ||
      row.mediaId !== cut.mediaId ||
      row.sourceId !== request.sourceId ||
      row.sourcePath !== request.sourcePath
    )
      return false;
    try {
      const root = realpathSync.native(this.deps.mediaDir);
      if (root !== mediaDir) return false;
      const file = realpathSync.native(join(root, request.sourcePath));
      return isInside(root, file) && sourceIdentity(file, 'audio') === request.sourceIdentity;
    } catch {
      return false;
    }
  }

  /**
   * The cut's records are on the disk before ConvertService publishes it (saveNow, FT-4): a crash just after can never
   * leave it in Media with no record. If they cannot be written, it is not published.
   */
  private rememberCopy(mediaDir: string, pending: PendingTrim, temporary: string, destination: string): void {
    if (!pending.kept || this.pending.get(pending.kept.itemId) !== pending)
      throw new Error('The cut stopped before publication.');
    if (!isInside(mediaDir, temporary) || !isInside(mediaDir, destination))
      throw new Error('The cut is outside the Media folder.');
    if (pending.kept.request?.kind === 'audio' && !this.audioSourceCurrent(pending.kept, mediaDir))
      throw new Error('The original audio changed before the cut was published.');
    const identity = fileIdentity(temporary);
    if (!identity) throw new Error('The temporary cut is missing.');
    const copy = { path: relative(mediaDir, destination).split(sep).join('/'), identity };
    pending.copy = copy;
    this.copies.add(copy);
    this.deps.copies.save([...this.copies]);
    pending.kept.copy = copy;
    this.keepWaiting();
    this.deps.saveNow();
  }

  /**
   * The files in Media that Trim's records hold (FT-8), by their paths in the media folder: each copy made and not yet
   * taken in (being made, finished, or waiting to carry on after a restart) and each such cut's original. The unused
   * cuts sweep never moves one.
   */
  heldFiles(): Set<string> {
    const held = new Set<string>();
    for (const undo of this.audioUndos.values()) held.add(undo.before.path);
    const hold = (cut: KeptTrim | null | undefined) => {
      if (cut?.copy) held.add(cut.copy.path);
      if (cut?.request) held.add(cut.request.sourcePath);
    };
    for (const copy of this.copies) held.add(copy.path);
    for (const pending of this.pending.values()) {
      if (pending.copy) held.add(pending.copy.path);
      hold(pending.kept);
    }
    for (const cut of this.interrupted) hold(cut);
    return held;
  }

  /** A prior cut remains an owned library row for as long as session Undo can restore it. */
  heldMedia(): ReadonlySet<string> {
    return new Set([...this.audioUndos.values()].map((undo) => undo.before.mediaId));
  }

  /** Retry cleanup for copies left without a current accepted Trim. */
  async cleanupCopies(): Promise<void> {
    const active = new Set([...this.pending.values()].map((pending) => pending.copy));
    let parts: Map<string, string | null> | undefined;
    for (const copy of [...this.copies]) {
      if (active.has(copy)) continue;
      await this.discardCopy(copy, async (mediaDir) => {
        parts ??= await trimParts(mediaDir);
        return parts.get(copy.identity) ?? null;
      });
    }
  }

  private copyPath(mediaDir: string, copy: TrimCopy): string | null {
    const candidate = resolve(mediaDir, copy.path);
    if (!isInside(mediaDir, candidate) || fileIdentity(candidate) !== copy.identity) return null;
    const real = realpathSync.native(candidate);
    return isInside(mediaDir, real) && relative(mediaDir, real).split(sep).join('/') === copy.path
      ? real
      : null;
  }

  private async discardCopy(
    copy: TrimCopy,
    findPart?: (mediaDir: string) => Promise<string | null>,
    audioOwnership?: { root: string; identity: string },
  ): Promise<void> {
    try {
      const mediaDir = realpathSync.native(this.deps.mediaDir);
      let relativePath = copy.path;
      let path = this.copyPath(mediaDir, copy);
      if (
        audioOwnership &&
        (mediaDir !== audioOwnership.root ||
          !path ||
          sourceIdentity(path, 'audio') !== audioOwnership.identity)
      )
        path = null;
      if (!path && findPart) {
        const part = await findPart(mediaDir);
        if (part !== null) {
          relativePath = part;
          path = this.copyPath(mediaDir, { path: part, identity: copy.identity });
        }
      }
      if (path && !this.deps.repo.referencesFile(relativePath, path)) await this.deps.trash(path);
      this.copies.delete(copy);
      this.deps.copies.save([...this.copies]);
    } catch {
      // Leave the record for the next start if the file could not be checked or moved.
      this.copies.add(copy);
    }
  }

  /** Wait (woken by activityChanged, Stop and quitting) until `ready` holds. */
  private async waitUntil(pending: PendingTrim, ready: () => boolean): Promise<void> {
    while (!ready()) {
      await new Promise<void>((resolve) => {
        pending.wake = () => {
          if (!ready()) return;
          pending.wake = null;
          resolve();
        };
      });
    }
  }

  /**
   * Probe and hash a finished cut (Q57-7): only while nothing plays (alpha.22: a still or the Wallpaper up may) and the
   * stream is neither on air nor recording, the bytes read off Main's thread. A video or sound starting stops the
   * check, and it goes again at the next quiet moment.
   * Null once the cut is no longer pending.
   */
  private async checkWhenQuiet(
    pending: PendingTrim,
    stillPending: () => boolean,
    file: string,
    kind: TrimMediaKind,
  ): Promise<{ info: MediaInfo; sha256: string | null; bytes: number } | null> {
    for (;;) {
      await this.waitUntil(pending, () => !stillPending() || this.deps.quiet());
      if (!stillPending()) return null;
      const attempt = new AbortController();
      pending.stopCheck = () => {
        attempt.abort();
      };
      try {
        const info = await this.deps.readInfo(file);
        if (!stillPending()) return null;
        attempt.signal.throwIfAborted();
        if (!hasTrimStream(info, kind) || !info.durationMs) return { info, sha256: null, bytes: 0 };
        const { sha256, bytes } = await this.deps.hash(file, attempt.signal);
        if (!stillPending()) return null;
        attempt.signal.throwIfAborted();
        return { info, sha256, bytes };
      } catch (error) {
        if (!attempt.signal.aborted) throw error;
      } finally {
        pending.stopCheck = undefined;
      }
    }
  }

  private async finish(
    row: TrimSource,
    pending: PendingTrim,
    done: Promise<FitResult>,
    mediaDir: string,
    startMs: number,
    endMs: number,
    points: MediaMarkers,
  ): Promise<void> {
    const stillPending = () => this.pending.get(row.itemId) === pending;
    const audioOwnership = row.kind === 'audio' ? { root: mediaDir, identity: '' } : undefined;
    try {
      const result = await done;
      if (!result.ok) {
        if (stillPending() && !result.stopped) this.deps.notice(cutFailed(row.sourceName, result.message));
        return;
      }
      const unclaimed = result.copy && isInside(mediaDir, result.copy) ? result.copy : null;
      // Known before anything lets go of it: a copy that comes after Stop goes to the Trash as this very file.
      if (audioOwnership && unclaimed) audioOwnership.identity = sourceIdentity(unclaimed, 'audio') ?? '';
      if (!stillPending()) return;
      if (!unclaimed) {
        this.deps.notice(cutFailed(row.sourceName, ''));
        return;
      }
      // The recorded published inode and its post-rename metadata own the checked audio bytes through adoption.
      const outputCurrent = () => {
        if (!audioOwnership) return true;
        try {
          return (
            audioOwnership.identity !== '' &&
            pending.copy !== undefined &&
            realpathSync.native(this.deps.mediaDir) === mediaDir &&
            this.copyPath(mediaDir, pending.copy) === unclaimed &&
            sourceIdentity(unclaimed, 'audio') === audioOwnership.identity
          );
        } catch {
          return false;
        }
      };
      if (!outputCurrent()) throw new Error('The prepared audio copy changed.');
      pending.checking = true;
      this.note(pending, this.deps.quiet() ? null : (this.deps.waits?.() ?? null));
      const checked = await this.checkWhenQuiet(pending, stillPending, unclaimed, row.kind);
      pending.checking = false;
      if (!checked) return;
      if (!outputCurrent()) throw new Error('The prepared audio copy changed while it was checked.');
      const { info, sha256, bytes } = checked;
      if (!hasTrimStream(info, row.kind) || !info.durationMs || sha256 === null) {
        this.deps.notice(
          row.kind === 'audio'
            ? `The cut of “${row.sourceName}” has no audio. Choose a longer part and save it again.`
            : `The cut of “${row.sourceName}” has no video frames. Choose a longer part and save it again.`,
        );
        return;
      }
      // The show may have started since the finished file was checked. Recheck after every wake,
      // then publish in the same turn, so the live row keeps what it does when the current video ends.
      if (this.deps.isLive(row.itemId, row.mediaId))
        this.note(pending, row.kind === 'audio' ? AUDIO_TRIM_ROW_UP : TRIM_ROW_UP);
      await this.waitUntil(pending, () => !stillPending() || !this.deps.isLive(row.itemId, row.mediaId));
      if (!stillPending()) return;
      if (!outputCurrent()) throw new Error('The prepared audio copy changed while it waited.');
      if (row.kind === 'audio' && (!pending.kept || !this.audioSourceCurrent(pending.kept, mediaDir))) {
        this.deps.notice('The original audio changed. Open Trim and save the selected part again.');
        return;
      }
      const ext = extname(unclaimed);
      const adopted = this.deps.repo.adopt(
        row,
        {
          name: basename(unclaimed),
          path: relative(mediaDir, unclaimed).split(sep).join('/'),
          sha256,
          bytes,
          durationMs: info.durationMs,
          width: row.kind === 'audio' ? null : (info.video?.width ?? 0),
          height: row.kind === 'audio' ? null : (info.video?.height ?? 0),
          format:
            row.kind === 'audio'
              ? TARGET_FORMAT.m4a
              : ext === '.webm'
                ? TARGET_FORMAT['webm-alpha']
                : TARGET_FORMAT.mp4,
        },
        startMs,
        endMs,
        points,
      );
      if (adopted) {
        const undo = pending.undoId ? this.audioUndos.get(pending.undoId) : undefined;
        if (undo?.pending === pending) {
          const adoptedRow = this.deps.repo.row(row.itemId);
          const state = adoptedRow ? this.deps.repo.audioUndoState(adoptedRow) : null;
          undo.pending = null;
          undo.completedMediaId = adopted;
          if (state) undo.completedState = state;
        }
        this.deps.rowChanged(adopted);
        this.deps.saved?.(adopted, basename(unclaimed));
      } else if (this.deps.repo.row(row.itemId)) {
        this.deps.notice(changed(row.kind).message);
      }
    } catch {
      if (stillPending()) this.deps.notice(cutFailed(row.sourceName, ''));
    } finally {
      const undo = pending.undoId ? this.audioUndos.get(pending.undoId) : undefined;
      if (undo?.pending === pending) this.consumeAudioUndo(undo);
      if (pending.copy && !pending.preserveOnClose)
        await this.discardCopy(pending.copy, undefined, audioOwnership);
      this.clear(row.itemId, pending);
    }
  }
}
