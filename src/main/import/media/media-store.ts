import { randomUUID } from 'node:crypto';
import type { MediaMarkers } from '../../../shared/markers';
import type { DisplayCandidate, DisplayResult } from '../../media/pictures/display-copies';
import { constants } from 'node:fs';
import { copyFile, mkdir, mkdtemp, rename, rm, stat } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { formatBytes } from '../../../shared/words/format';
import type { ImportIssue } from '../../../shared/library/import';
import type { ImportSource } from '../../../shared/library/library';
import type { MediaInfo } from '../../convert/plan/plan';
import { atImport, describeMedia, describePicture } from '../../convert/plan/plan';
import type { HevcKinds } from '../../convert/plan/plays-hevc';
import { copyFinder, moveMedia } from '../../convert/plan/relink';
import { recordMediaRepoint } from '../../library/media/media-repoints';
import { COMING } from '../../db/media/coming';
import type { Db } from '../../db/base/database';
import type { MediaKind } from '../files/scan';
import { fileNameOf } from './media-resolver';
import type { MediaProbe } from './probe';
import { probeMedia } from './probe';
import { extOf, mediaKindOf } from '../files/scan';
import { fileProblem, noRoomTo, SaidError } from '../../plain-errors';
import type { VideoCaptionTrack } from '../../../shared/captions/video-captions';
import { VideoCaptionsRepo } from '../../db/media/video-captions';
import { discoverVideoCaptions } from './video-captions';
import { folderReadPath, OutsideImportFolder } from '../files/folder-containment';
import { diskFreeBytes } from '../../logs/disk-free';
import { makeFresh, renameMedia } from '../../library/media/fresh-media';
import { markTaken } from '../../library/media/media-taken';
import { hashOffMain } from '../../library/media/hash-off-main';
import { cloneFile, cloneUnavailable, copyAndHash, FILE_CHANGED, sha256File } from './copy-and-hash';
import { isHashName, readableName } from '../../library/media/readable-name';
import { wholeFile } from '../files/whole-file';
import { throughLockLater } from '../../files/state-file';

export { diskFreeBytes, sha256File };

/*
 * Drashti's media folder. Every file is stored once, under its sha256
 * (<folder>/ab/abcdef....mp4), whatever it was called and however often it
 * is imported. The library keeps the original name and where it came from.
 */

export interface MediaStoreOptions {
  /** The media folder (userData/Media). */
  dir: string;
  /** Free bytes on the disk holding `dir` (tests pass their own). */
  freeBytes?: (dir: string) => number;
  /** Space always left free on that drive, so the show never runs out. Default 2 GiB. */
  reserveBytes?: number;
  /**
   * The bundled FFmpeg reading what a file holds (Session 50: convert/plan/read-info.ts), where it is there. Each
   * video and sound is read so at import: what Drashti's player cannot play is marked so, to be converted by
   * itself (convert/plan/plan.ts's atImport decides).
   */
  readInfo?: (file: string) => Promise<MediaInfo & { timedOut?: true }>;
  /**
   * Whether this computer plays HEVC video (Session 51: Chromium's answer, convert/plan/plays-hevc.ts; null while not known).
   * Where it cannot, HEVC is converted by itself as any file Drashti cannot play; where it can, it plays as it is.
   */
  playsHevc?: boolean | null;
  /**
   * HEVC's other kinds this computer plays (Session 60, x36: Main 10, and 4:2:2, 4:4:4 or 12-bit), as Chromium said
   * with that answer; null or left out while not known (then every kind is as playsHevc says).
   */
  hevcKinds?: HevcKinds | null;
  /** Main prepares a still display rendition before this new item can be announced ready. */
  prepareDisplay?: (candidate: DisplayCandidate, signal?: AbortSignal) => Promise<DisplayResult>;
  /** Told how long a piece of a file took to read and copy: resolves once the next may be (copy-and-hash.ts). */
  pace?: (tookMs: number) => Promise<void>;
}

export type MediaImportResult =
  | {
      outcome: 'imported' | 'skipped';
      /** An existing file was recovered. The caller announces it only after this write actually commits. */
      recovered?: true;
      captionIssues?: ImportIssue[];
      mediaId: string;
      sha256: string;
      bytes: number;
      name: string;
      /** The file's own name, where the library has the same file under another: what a row made for it now says. */
      addedAs?: string;
      /** What the file really is, and whether it plays. */
      probe: MediaProbe;
      /** Converted by itself (Session 50): it cannot play as it is, and FFmpeg can make a copy that does. */
      convert?: boolean;
      /** A linked video taller than this gets a smaller copy in the background. */
      maxHeight?: number;
      /**
       * A missing item merged into the one with its bytes took the points its import gave it (Session 55, Q20):
       * what is up playing that one moves to them.
       */
      pointsTaken?: true;
    }
  | { outcome: 'failed'; issue: ImportIssue };

/** Where a media item came from: pictures drawn from a document are Drashti's own ('drashti'). */
type MediaSource = { kind: Exclude<ImportSource['kind'], 'pictures'> } & {
  path: string;
  ref?: string | null;
};

/** A file whose bytes are in the media folder, before it has a library row. */
export interface StagedMedia {
  captionTracks?: VideoCaptionTrack[];
  captionIssues?: ImportIssue[];
  /** It is cut short, or holds nothing to play. */
  notWhole?: ImportIssue;
  kind: MediaKind;
  name: string;
  /** Path inside the media folder. */
  rel: string;
  sha256: string;
  bytes: number;
  /** What it really is, and whether Drashti can play it. */
  probe: MediaProbe;
  /** Read by the bundled FFmpeg (Session 50): `probe` says what it read. */
  read?: boolean;
  /**
   * What the bundled FFmpeg made of it (alpha.20, migration 86): read ('ffmpeg'), or found nothing it could read in it
   * or took too long ('nothing'). Left out where there was no FFmpeg to ask: the idle sweep reads it later.
   */
  readBy?: 'ffmpeg' | 'nothing';
  /** To be converted by itself once it is in the library (Session 50). */
  convert?: boolean;
  /** A linked video's height limit, when its original is taller. */
  maxHeight?: number;
  /**
   * How long it is, as FFmpeg read it (Session 55, Part 7, P3): kept with it at import, so a stage layout's time left
   * and the last 10 seconds know it before it has played. Left out where FFmpeg did not say.
   */
  durationMs?: number;
}

const GiB = 1024 ** 3;

/** Large direct imports release the previous batch before file IO; small imports keep their existing batching. */
export const LARGE_MEDIA_BYTES = 64 * 1024 * 1024;

/**
 * Bytes a millisecond read and hashed from which the disk takes several large files at once (200 MB/s): one that turns,
 * asked for several at once, only goes to and fro between them.
 */
const QUICK_DISK = 200_000;
/** So much of a large file says it. */
const TELLING_BYTES = 48 * 1024 * 1024;

/** A file of 0 bytes: a copy that took the name and never the file. */
const emptyFile = (path: string): { ok: false; issue: ImportIssue } => ({
  ok: false,
  issue: {
    severity: 'error',
    code: 'empty-file',
    message: 'This file is empty: its copy never finished. Copy it again, then import it again.',
    fix: { kind: 'import-again', sourcePath: path },
  },
});

/** In the media folder: the part-files of conversions going on (src/main/convert), not library content. */
export const CONVERTING_DIR = '.converting';

/** In the media folder: how the folder begins that a file is copied in before it has its own name, not library content. */
export const IMPORTING = '.importing-';

/** In the media folder: where an earlier Drashti's phones sent their files (Session 54), not library content. */
export const UPLOADS_DIR = '.phone-uploads';

/** Two sets of points alike: the same start, end, and markers' names and times, in order (their ids aside). */
export function sameMarkers(a: MediaMarkers, b: MediaMarkers): boolean {
  return (
    a.startMs === b.startMs &&
    a.endMs === b.endMs &&
    a.markers.length === b.markers.length &&
    a.markers.every((m, i) => {
      const other = b.markers[i];
      return m.name === other?.name && m.atMs === other.atMs;
    })
  );
}

/** The media.playable column: 1, 0, or NULL when not sure. */
const playableValue = (probe: MediaProbe): number | null =>
  probe.playable === null ? null : probe.playable ? 1 : 0;

/** A converted copy standing for a media item (Session 51), as an import reports it. */
interface StandingCopy {
  id: string;
  name: string;
  probe: MediaProbe;
}

/** The exact final owned bytes this store published, before any row first claimed them. */
interface OwnedPublication {
  readonly path: string;
  readonly sha256: string;
  readonly bytes: number;
  mayRepair: boolean;
}

export class MediaStore {
  private readonly freeBytes: (dir: string) => number;
  private readonly reserve: number;
  private copies: ((mediaId: string) => string) | null = null;
  /** A row already there changed in what a presentation shows of it, since takeShownChanged() (F1, alpha.27). */
  private shownChanged = false;
  /** Includes unpublished stages in this run, so a duplicate does not needlessly write another large temporary file. */
  private readonly stagedLargeSizes = new Set<number>();
  /** Only this store's successful final owned publications, tied to the exact staged object across commit retries. */
  private readonly publishedStages = new WeakMap<StagedMedia, OwnedPublication>();
  private readonly publicationsByPath = new Map<string, OwnedPublication>();

  constructor(
    private readonly db: Db,
    private readonly options: MediaStoreOptions,
  ) {
    this.freeBytes = options.freeBytes ?? diskFreeBytes;
    this.reserve = options.reserveBytes ?? 2 * GiB;
  }

  get dir(): string {
    return this.options.dir;
  }

  /**
   * Whether a row already in the library changed in what a presentation shows of it (its file brought back or found,
   * whether it plays, its format) since this was last asked (F1, alpha.27). An import's write then names no
   * presentation: any presentation using that file may show it otherwise now, and none may show it stale.
   */
  takeShownChanged(): boolean {
    const changed = this.shownChanged;
    this.shownChanged = false;
    return changed;
  }

  /** Whether a row plays and its format, as a presentation shows them (F1). */
  private playsAs(id: string): string {
    return JSON.stringify(this.db.prepare('SELECT playable, format FROM media WHERE id = ?').get(id) ?? null);
  }

  /** Whether the disk reads large files quickly enough for several at once; null while none has told. */
  private quickDisk: boolean | null = null;

  /** Whether a file of `bytes` may be read and copied beside others of `going` bytes together. */
  takesBeside(bytes: number, going: number): boolean {
    if (Math.max(bytes, going) >= LARGE_MEDIA_BYTES && this.quickDisk !== true) return false;
    return going + bytes + this.reserve <= this.freeBytes(this.dir);
  }

  /** A stage no row will ever name: the file it put into the media folder goes again. */
  async letGo(
    stage: { ok: true; staged: StagedMedia } | { ok: false; issue: ImportIssue } | null,
  ): Promise<void> {
    if (!stage?.ok) return;
    const { sha256, rel } = stage.staged;
    if (this.publishedStages.get(stage.staged)?.mayRepair !== true || this.bySha(sha256)) return;
    await rm(join(this.dir, rel), { force: true }).catch(() => undefined);
  }

  /** Large files being read whole now. */
  private reading = 0;

  /**
   * A large file's digest; it tells how quick the disk is. Beside another it goes on a thread of its own, so that both
   * go on at once; one alone costs no thread.
   */
  private async hashLarge(path: string, signal?: AbortSignal): Promise<{ sha256: string; bytes: number }> {
    const told = (read: number, ms: number) => {
      if (this.quickDisk === null && read >= TELLING_BYTES) this.quickDisk = read / ms >= QUICK_DISK;
    };
    this.reading++;
    try {
      return await (this.reading > 1 ? hashOffMain(path, signal, told) : sha256File(path, signal, told));
    } finally {
      this.reading--;
    }
  }

  /** Where a stored file lives, relative to the media folder. */
  static storedPath(sha256: string, ext: string): string {
    return `${sha256.slice(0, 2)}/${sha256}${ext ? `.${ext}` : ''}`;
  }

  private bySha(sha256: string): { id: string; name: string; path: string } | undefined {
    return this.db.prepare('SELECT id, name, path FROM media WHERE sha256 = ?').get(sha256) as
      { id: string; name: string; path: string } | undefined;
  }

  private notePublication(path: string, hashed: { sha256: string; bytes: number }): OwnedPublication {
    const prior = this.publicationsByPath.get(path);
    if (prior) prior.mayRepair = false;
    const publication = { path, ...hashed, mayRepair: true };
    this.publicationsByPath.set(path, publication);
    return publication;
  }

  private async stageResult(
    staged: StagedMedia,
    publication: OwnedPublication | null,
  ): Promise<{ ok: true; staged: StagedMedia }> {
    const notWhole = await this.notWhole(staged);
    if (notWhole) staged.notWhole = notWhole;
    if (publication) this.publishedStages.set(staged, publication);
    return { ok: true, staged };
  }

  /**
   * A file its own bytes say was cut short, or a video or sound with nothing in it to play: a copy to a stick that
   * stopped part-way. It comes in, as some of it may play, and the report says so before a show finds out.
   */
  private async notWhole(staged: StagedMedia): Promise<ImportIssue | null> {
    const unheard = staged.readBy === 'nothing' && staged.probe.playable === null;
    if (!unheard && (await wholeFile(join(this.dir, staged.rel)).catch(() => 'unknown')) !== 'cut')
      return null;
    return {
      severity: 'warning',
      code: 'not-whole',
      message: `${unheard ? 'Drashti found nothing it can play in this file' : 'This file is not whole'}: its copy may have stopped part-way, or it is damaged. Copy it again, then import it again.`,
      fix: null,
    };
  }

  /**
   * The converted copy standing for a media item (Session 51), or null: the same file imported again lands on
   * it, as everything that used the original was moved there when it was converted, and is not converted again.
   */
  private copyOf(mediaId: string): StandingCopy | null {
    this.copies ??= copyFinder(this.db);
    const id = this.copies(mediaId);
    if (id === mediaId) return null;
    const row = this.db.prepare('SELECT name, kind, playable, format FROM media WHERE id = ?').get(id) as
      { name: string; kind: MediaKind; playable: number | null; format: string | null } | undefined;
    if (!row) return null;
    return {
      id,
      name: row.name,
      probe: {
        playable: row.playable === null ? null : row.playable === 1,
        format: row.format ?? 'file converted by Drashti',
        kind: row.kind,
      },
    };
  }

  /**
   * What FFmpeg reads in a video or sound (Session 50), where it is there: whether Drashti's player plays it,
   * what it is in words, and whether it is converted by itself. Where FFmpeg reads nothing in it (or fails,
   * or takes too long), the file's own header says, as before.
   */
  private async readWithFfmpeg(
    kind: MediaKind,
    file: string,
    probe: MediaProbe,
    maxVideoHeight?: number,
  ): Promise<Pick<StagedMedia, 'probe' | 'read' | 'readBy' | 'convert' | 'maxHeight' | 'durationMs'>> {
    if (kind === 'image' || !this.options.readInfo) return { probe };
    const info = await this.options.readInfo(file).catch(() => null);
    if (!info || info.timedOut) return { probe, readBy: 'nothing' };
    const verdict = atImport(kind, info, this.options.playsHevc ?? null, this.options.hevcKinds ?? null);
    if (verdict === 'unread') return { probe, readBy: 'nothing' };
    const video = info.video;
    const moving = kind === 'video' && video !== null && !video.still;
    const maxHeight =
      moving && maxVideoHeight !== undefined && video.height > maxVideoHeight ? maxVideoHeight : undefined;
    return {
      probe: {
        playable: verdict === 'plays' ? true : verdict === 'convert' ? false : null,
        format: describeMedia(kind, info, extOf(file)),
        kind: moving ? 'video' : 'audio',
      },
      read: true,
      readBy: 'ffmpeg',
      ...(verdict === 'convert' ? { convert: true } : {}),
      ...(maxHeight === undefined ? {} : { maxHeight }),
      // Its length, kept with it (Session 55, P3).
      ...(info.durationMs !== null && info.durationMs > 0 ? { durationMs: info.durationMs } : {}),
    };
  }

  /** Whether FFmpeg read it at this import (alpha.20, migration 86), so the idle sweep never reads it again. */
  private keepReadBy(id: string, staged: StagedMedia): void {
    if (staged.readBy === undefined || staged.kind === 'image') return;
    this.db.prepare('UPDATE media SET read_by = ? WHERE id = ?').run(staged.readBy, id);
  }

  /** A video's or sound's length FFmpeg read at import (Session 55, P3), kept where the library knows none yet. */
  private keepLength(id: string, staged: StagedMedia): void {
    if (staged.durationMs === undefined || staged.kind === 'image') return;
    this.db
      .prepare('UPDATE media SET duration_ms = ? WHERE id = ? AND duration_ms IS NULL')
      .run(staged.durationMs, id);
  }

  /**
   * What a picture is, read before it is copied (Session 55, Part 5): one whose first bytes a screen shows as it is
   * is taken as it is; any other is read with the bundled FFmpeg, where it is there, and converted by itself at
   * import when FFmpeg reads a picture in it (HEIC, TIFF, a Targa, a Photoshop file, JPEG 2000), or turned down
   * with the reason when nothing reads one (a damaged file, or another kind of file with a picture's name). With no
   * FFmpeg, or when it fails or takes too long, the stored copy's own header says, as before (`read` null).
   */
  private async judgePicture(
    path: string,
    name: string,
    folderRoot?: string,
  ): Promise<
    | { ok: true; read: Pick<StagedMedia, 'probe' | 'read' | 'convert'> | null }
    | { ok: false; issue: ImportIssue }
  > {
    const probe = await probeMedia(await folderReadPath({ path, folderRoot }));
    if (probe.kind === 'image' && probe.playable === true) return { ok: true, read: { probe } };
    const notAPicture = {
      ok: false as const,
      issue: {
        severity: 'error' as const,
        code: 'not-a-picture',
        message: `${name} is not a picture Drashti can read: what is inside it is not a picture (it may be damaged, or another kind of file with a picture’s name). Copy it again, or save it as a JPEG or PNG, then import that.`,
        fix: null,
      },
    };
    // A video or a sound with a picture's name.
    if (probe.kind === 'video' || probe.kind === 'audio') return notAPicture;
    if (!this.options.readInfo) return { ok: true, read: null };
    const info = await this.options.readInfo(await folderReadPath({ path, folderRoot })).catch(() => null);
    if (!info || info.timedOut) return { ok: true, read: null };
    if (!info.video) return notAPicture;
    return {
      ok: true,
      read: {
        probe: {
          playable: false,
          format: probe.kind === 'image' ? probe.format : describePicture(info),
          kind: 'image',
        },
        read: true,
        convert: true,
      },
    };
  }

  /**
   * Whether a .ts file is a video at all (Session 50: .ts names an MPEG transport stream, and a TypeScript
   * file too): by its first bytes, or by FFmpeg finding a picture or sound in it.
   */
  private async isVideo(path: string, folderRoot?: string): Promise<boolean> {
    if ((await probeMedia(await folderReadPath({ path, folderRoot }))).kind !== 'unknown') return true;
    const info = await this.options.readInfo?.(await folderReadPath({ path, folderRoot })).catch(() => null);
    return !!info && !info.timedOut && (info.video !== null || info.audio !== null);
  }

  /**
   * Whether a row that already has these bytes plays, recorded now: when it was not known (imported before),
   * or (Session 50) when FFmpeg read the file and says otherwise. FFmpeg's "only where the computer decodes
   * HEVC" says nothing new of a file known to play or not.
   */
  private markPlayable(id: string, staged: StagedMedia): void {
    const was = this.playsAs(id);
    const value = playableValue(staged.probe);
    if (staged.read && value !== null)
      this.db
        .prepare(
          'UPDATE media SET playable = ?, format = ? WHERE id = ? AND (playable IS NULL OR playable <> ?)',
        )
        .run(value, staged.probe.format, id, value);
    else
      this.db
        .prepare('UPDATE media SET playable = ?, format = ? WHERE id = ? AND playable IS NULL')
        .run(value, staged.probe.format, id);
    if (this.playsAs(id) !== was) this.shownChanged = true;
  }

  /**
   * A definitely-new large source: clone first where supported; otherwise hash the exact bytes being copied in one
   * read. Known or unknown library lengths, another stage of this length and tight free space all keep hash-first
   * deduplication. The scanner's size selects this path only; the source and full digest are always checked again.
   */
  private async stageNewLarge(
    path: string,
    scannedBytes: number | undefined,
    signal?: AbortSignal,
    folderRoot?: string,
    held?: string | null,
  ): Promise<
    | { ok: true; sha256: string; bytes: number; publication: OwnedPublication | null }
    | { ok: false; issue: ImportIssue }
    | null
  > {
    if (scannedBytes === undefined || scannedBytes < LARGE_MEDIA_BYTES) return null;
    const source = held ?? (await folderReadPath({ path, folderRoot }));
    const before = await stat(source);
    if (!before.isFile() || before.size < LARGE_MEDIA_BYTES) return null;
    if (this.stagedLargeSizes.has(before.size)) return null;
    // Reserve synchronously before the next await, including stages whose library writes have not committed yet.
    this.stagedLargeSizes.add(before.size);
    const possibleDuplicate = this.db
      .prepare(
        'SELECT 1 FROM media WHERE sha256 IS NOT NULL AND (bytes IS NULL OR bytes <= 0 OR bytes = ?) LIMIT 1',
      )
      .get(before.size);
    if (possibleDuplicate !== undefined || before.size + this.reserve > this.freeBytes(this.dir)) return null;
    const name = basename(path);
    let temporary: string | null = null;
    let stored = false;
    try {
      signal?.throwIfAborted();
      // An exclusively created private directory makes cleanup belong to this call, even if opening a file fails.
      temporary = await mkdtemp(join(this.dir, IMPORTING));
      const partial = join(temporary, 'media');
      const cloned = await cloneFile(source, partial, signal);
      if (cloned && (await stat(partial)).size !== before.size) throw new SaidError(FILE_CHANGED);
      const hashed = cloned
        ? await this.hashLarge(partial, signal)
        : await copyAndHash(source, partial, { signal, maxBytes: before.size, pace: this.options.pace });
      const after = await stat(source);
      const stillInside = held ?? (await folderReadPath({ path, folderRoot }));
      if (
        stillInside !== source ||
        hashed.bytes !== before.size ||
        before.size !== after.size ||
        before.mtimeMs !== after.mtimeMs ||
        before.ctimeMs !== after.ctimeMs ||
        before.ino !== after.ino ||
        before.dev !== after.dev
      )
        throw new SaidError(FILE_CHANGED);
      signal?.throwIfAborted();
      const rel = MediaStore.storedPath(hashed.sha256, extOf(path));
      const target = join(this.dir, rel);
      const already = await stat(target).then(
        (info) => info.isFile() && info.size === hashed.bytes,
        () => false,
      );
      if (!already) {
        const free = this.freeBytes(this.dir);
        if (free < this.reserve)
          return {
            ok: false,
            issue: {
              severity: 'error',
              code: 'no-space',
              message: noRoomTo(`copy ${name} (${formatBytes(hashed.bytes)})`, this.reserve),
              fix: { kind: 'free-space', neededBytes: this.reserve - free },
            },
          };
        await mkdir(join(this.dir, hashed.sha256.slice(0, 2)), { recursive: true });
        // Windows: something may be reading the new file for a moment (a virus scanner).
        await throughLockLater(() => rename(partial, target));
      }
      stored = true;
      return {
        ok: true,
        ...hashed,
        publication: already ? null : this.notePublication(rel, hashed),
      };
    } catch (error) {
      if (error instanceof OutsideImportFolder) throw error;
      return {
        ok: false,
        issue: {
          severity: 'error',
          code: 'copy-failed',
          message: `Could not copy ${name} into the media folder. ${fileProblem(error, 'own')}`,
          fix: { kind: 'import-again', sourcePath: path },
        },
      };
    } finally {
      // Stopped as something went up, it is read again in its turn: once, not a second time for a twin it never had.
      if (!stored) this.stagedLargeSizes.delete(before.size);
      if (temporary) await rm(temporary, { recursive: true, force: true }).catch(() => undefined);
    }
  }

  /**
   * Put a file's bytes into the media folder (once per sha256), checking
   * free space first. Never touches the original. No library rows (see
   * addStaged), so it never runs inside a group of database writes.
   */
  async stage(
    path: string,
    maxVideoHeight?: number,
    signal?: AbortSignal,
    folderRoot?: string,
    scannedBytes?: number,
    /** Drashti's own clone of it (instant/coming-media.ts): its bytes are read there, whatever becomes of the file. */
    held?: string | null,
  ): Promise<{ ok: true; staged: StagedMedia } | { ok: false; issue: ImportIssue }> {
    const kind = mediaKindOf(path);
    const name = basename(path);
    const bytesAt = () => (held ? Promise.resolve(held) : folderReadPath({ path, folderRoot }));
    if (!kind) {
      return {
        ok: false,
        issue: {
          severity: 'error',
          code: 'not-media',
          message: `${name} is not a media file Drashti knows.`,
          fix: null,
        },
      };
    }
    if (scannedBytes === 0) return emptyFile(path);
    // A .ts that is no video (a TypeScript file, say) is not taken, nor copied (Session 50).
    if (extOf(path) === 'ts' && !(await this.isVideo(path, folderRoot)))
      return {
        ok: false,
        issue: {
          severity: 'error',
          code: 'not-media',
          message: `${name} is not a video Drashti can read. Copy it again, or save it as an MP4, then import that.`,
          fix: null,
        },
      };
    // A picture is judged before it is copied (Session 55, Part 5): one nothing can read is turned down, copied nowhere.
    let picture: Pick<StagedMedia, 'probe' | 'read' | 'convert'> | null = null;
    if (kind === 'image') {
      const judged = await this.judgePicture(held ?? path, name, held ? undefined : folderRoot);
      if (!judged.ok) return { ok: false, issue: judged.issue };
      picture = judged.read;
    }
    let hashed: { sha256: string; bytes: number };
    let newlyStored = false;
    let publication: OwnedPublication | null = null;
    try {
      const fast =
        scannedBytes !== undefined && scannedBytes >= LARGE_MEDIA_BYTES
          ? await this.stageNewLarge(path, scannedBytes, signal, folderRoot, held)
          : null;
      if (fast?.ok === false) return fast;
      if (fast) {
        hashed = { sha256: fast.sha256, bytes: fast.bytes };
        newlyStored = true;
        publication = fast.publication;
      } else hashed = await sha256File(await bytesAt(), signal);
      if (hashed.bytes >= LARGE_MEDIA_BYTES) this.stagedLargeSizes.add(hashed.bytes);
    } catch (error) {
      if (error instanceof OutsideImportFolder) throw error;
      return {
        ok: false,
        issue: {
          severity: 'error',
          code: 'unreadable',
          message: `Could not read ${name}. ${fileProblem(error, 'read')}`,
          fix: { kind: 'import-again', sourcePath: path },
        },
      };
    }
    if (hashed.bytes === 0) return emptyFile(path);
    const rel = MediaStore.storedPath(hashed.sha256, extOf(path));
    const target = join(this.dir, rel);
    const stored = () =>
      stat(target).then(
        (s) => s.size === hashed.bytes,
        () => false,
      );
    const already = newlyStored || (await stored());
    if (!already) {
      const free = this.freeBytes(this.dir);
      if (hashed.bytes + this.reserve > free) {
        return {
          ok: false,
          issue: {
            severity: 'error',
            code: 'no-space',
            message: noRoomTo(`copy ${name} (${formatBytes(hashed.bytes)})`, this.reserve),
            fix: { kind: 'free-space', neededBytes: hashed.bytes + this.reserve - free },
          },
        };
      }
      let temporary: string | null = null;
      try {
        signal?.throwIfAborted();
        await mkdir(join(this.dir, hashed.sha256.slice(0, 2)), { recursive: true });
        temporary = await mkdtemp(join(this.dir, IMPORTING));
        const partial = join(temporary, 'media');
        let copied: { sha256: string; bytes: number };
        try {
          await copyFile(
            await bytesAt(),
            partial,
            constants.COPYFILE_FICLONE_FORCE | constants.COPYFILE_EXCL,
          );
          if ((await stat(partial)).size !== hashed.bytes) throw new SaidError(FILE_CHANGED);
          copied = await sha256File(partial, signal);
        } catch (error) {
          if (!cloneUnavailable(error)) throw error;
          await rm(partial, { force: true });
          copied = await copyAndHash(await bytesAt(), partial, {
            signal,
            maxBytes: hashed.bytes,
            pace: this.options.pace,
          });
        }
        // The source may change after hashing, even without changing length. Verify the actual unpublished copy
        // before it takes the earlier digest's name. Already stored duplicates do not copy or read again here.
        if (copied.sha256 !== hashed.sha256 || copied.bytes !== hashed.bytes)
          throw new SaidError(FILE_CHANGED);
        // Windows: something may be reading the new file for a moment (a virus scanner).
        await throughLockLater(() => rename(partial, target));
        publication = this.notePublication(rel, hashed);
      } catch (error) {
        if (error instanceof OutsideImportFolder) throw error;
        return {
          ok: false,
          issue: {
            severity: 'error',
            code: 'copy-failed',
            message: `Could not copy ${name} into the media folder. ${fileProblem(error, 'own')}`,
            fix: { kind: 'import-again', sourcePath: path },
          },
        };
      } finally {
        if (temporary) await rm(temporary, { recursive: true, force: true }).catch(() => undefined);
      }
    }
    // A screen copy only of a picture that plays as it is (wave-1 full run: a HEIC FFmpeg did not read was turned down
    // here). One to be converted, or one no reader has named, comes in as before L8.
    if (kind === 'image' && picture?.probe.playable === true && this.options.prepareDisplay) {
      const failed = {
        ok: false as const,
        message: 'The picture could not be prepared. Try importing it again.',
      };
      const drawn = await this.options
        .prepareDisplay({ path: rel, sha256: hashed.sha256 }, signal)
        .catch(() => failed);
      // The slide editor and an import can have the same picture at once: the one that copied it, let go of just now,
      // took its file away again (below).
      const prepared = drawn.ok && !(await stored()) ? failed : drawn;
      if (!prepared.ok) {
        // Copied just now, by this stage: with no row to name it, it would stay on this computer's drive for good.
        if (publication && !this.bySha(hashed.sha256))
          await rm(target, { force: true }).catch(() => undefined);
        return {
          ok: false,
          issue: {
            severity: 'error',
            code: 'picture-display',
            message: `Could not prepare ${name} for the screens. ${prepared.message}`,
            fix: { kind: 'import-again', sourcePath: path },
          },
        };
      }
    }
    if (picture) return this.stageResult({ kind, name, rel, ...hashed, ...picture }, publication);
    const probe = await probeMedia(target);
    return this.stageResult(
      {
        kind,
        name,
        rel,
        ...hashed,
        ...(await this.readWithFfmpeg(kind, target, probe, maxVideoHeight)),
        ...(kind === 'video'
          ? await discoverVideoCaptions(path, folderRoot).then((c) => ({
              captionTracks: c.tracks,
              captionIssues: c.issues,
            }))
          : {}),
      },
      publication,
    );
  }

  /**
   * Import a media file: copy it into the media folder, unless the same
   * bytes are in the library already (then that item is returned, 'skipped').
   */
  async importFile(path: string, source: MediaSource): Promise<MediaImportResult> {
    const stage = await this.stage(path);
    if (!stage.ok) return { outcome: 'failed', issue: stage.issue };
    return this.addStaged(stage.staged, source);
  }

  /**
   * The library row for staged bytes: the item that already has them
   * ('skipped'), or a new one ('imported'). Only database work, so it can run
   * inside a group of writes.
   */
  addStaged(
    staged: StagedMedia,
    source: MediaSource,
    /** The row it has had since it was given (instant/coming-media.ts). */
    coming?: string,
    /** When its import was asked for: one deleted since then stays deleted. */
    askedAt?: string,
  ): Extract<MediaImportResult, { mediaId: string }> {
    const own =
      coming !== undefined &&
      this.db
        .prepare(
          `SELECT 1 FROM media WHERE id = ? AND ((${COMING}) OR (missing = 1 AND path = '' AND sha256 IS NULL))`,
        )
        .get(coming) !== undefined
        ? coming
        : null;
    const row =
      own === null
        ? undefined
        : (this.db.prepare('SELECT name, source_path AS path FROM media WHERE id = ?').get(own) as
            { name: string; path: string | null } | undefined);
    // Its name since it was given: read from Drashti's own clone, the file is called by the row's id.
    if (row && !isHashName(staged.name)) staged.name = row.name;
    const result = this.addStagedMedia(
      staged,
      row?.path ? { ...source, path: row.path } : source,
      own,
      askedAt,
    );
    // In the library already, under another row: everything given the new one uses that, what is up included (its
    // address goes on by the merge's own record).
    if (own !== null && result.mediaId !== own) {
      // Points set while it was copied stay, where the one it joins has none.
      const points = this.db.prepare('SELECT markers FROM media WHERE id = ?').pluck();
      const [set, had] = [points.get(own) as string | null, points.get(result.mediaId) as string | null];
      if (set && !had) this.takeMarkers(result.mediaId, JSON.parse(set) as MediaMarkers);
      // One deleted before is back as this new one: with what was set on it meanwhile, and deleted if it was.
      if (result.outcome === 'imported')
        this.db
          .prepare(
            `UPDATE media SET (look, playback, even_loudness, deleted_at) =
               (SELECT look, playback, even_loudness, CASE WHEN deleted_at IS NOT NULL
                  THEN strftime('%Y-%m-%dT%H:%M:%fZ', 'now') END FROM media WHERE id = ?) WHERE id = ?`,
          )
          .run(own, result.mediaId);
      recordMediaRepoint(this.db, own, result.mediaId);
      moveMedia(this.db, own, result.mediaId);
      this.db.prepare('DELETE FROM media WHERE id = ?').run(own);
      this.shownChanged = true;
    }
    const issues = [...(staged.notWhole ? [staged.notWhole] : []), ...(staged.captionIssues ?? [])];
    if (staged.captionTracks?.length) {
      if (!new VideoCaptionsRepo(this.db).put(result.mediaId, staged.captionTracks))
        issues.push({
          severity: 'warning',
          code: 'video-captions',
          message:
            'Caption files could not be kept with this video. The video can still play. Add a caption file from its Captions menu.',
          fix: null,
        });
    }
    return issues.length ? { ...result, captionIssues: issues } : result;
  }

  private addStagedMedia(
    staged: StagedMedia,
    source: MediaSource,
    own: string | null,
    askedAt?: string,
  ): Extract<MediaImportResult, { mediaId: string }> {
    const existing = this.bySha(staged.sha256);
    const height = staged.maxHeight === undefined ? {} : { maxHeight: staged.maxHeight };
    const convert = { ...(staged.convert ? { convert: true } : {}), ...height };
    if (existing) {
      // Imported before playability was known (or, Session 50, read by FFmpeg now): record it.
      this.markPlayable(existing.id, staged);
      this.keepLength(existing.id, staged);
      this.keepReadBy(existing.id, staged);
      // Converted already (Session 51): its copy, which plays, is what this import adds.
      const copy = this.copyOf(existing.id);
      // Handed back by its bytes: whoever took it may name it only later (a deck's editor on Save, an edit's record),
      // so it is never removed as a leftover for the rest of this run (a22-review-combine2 L-S1).
      markTaken(existing.id, copy?.id);
      // Imported as media this time (a deck's page dropped in on its own): it shows in the Media list
      // from now on (migration 37, Session 26a).
      const newlyListed =
        source.kind !== 'drashti' &&
        this.db
          .prepare('UPDATE media SET listed = 1 WHERE id = ? AND listed = 0')
          .run(copy?.id ?? existing.id).changes > 0;
      const given = readableName(this.db, staged.name, staged.kind, existing.name);
      if (copy)
        return {
          outcome: 'skipped',
          mediaId: copy.id,
          sha256: staged.sha256,
          bytes: staged.bytes,
          name: copy.name,
          ...(given === existing.name || given === copy.name ? {} : { addedAs: given }),
          probe: copy.probe,
          ...height,
        };
      // The same file given twice, and deleted before the second import came to it, is not brought back by that.
      const notSince = own === null && source.kind === 'media' ? (askedAt ?? null) : null;
      // Deleted from the library (Session 26a), its file perhaps gone for good: brought back to life,
      // everywhere that still pointed at it, but as a new item (alpha.33): this file's name, and nothing of what was
      // set on the one deleted. One a deck brings back in itself keeps the name the operator knew it by.
      const revived =
        this.db
          .prepare(
            `UPDATE media SET deleted_at = NULL, path = ?, missing = 0
              WHERE id = ? AND deleted_at IS NOT NULL AND (? IS NULL OR deleted_at <= ?)`,
          )
          .run(staged.rel, existing.id, notSince, notSince).changes > 0;
      if (revived)
        makeFresh(
          this.db,
          existing.id,
          source.kind === 'drashti'
            ? undefined
            : { name: given, kind: source.kind, path: source.path, ref: source.ref ?? null },
        );
      // In the library still: its name there is the operator's and stays, and only the row made now says this file's
      // (addedAs). It takes this file's name where it had none a person gave or saw: a hash, or a deck's picture that
      // Media had not listed.
      const renamed =
        !revived &&
        source.kind !== 'drashti' &&
        given !== existing.name &&
        (newlyListed || isHashName(existing.name));
      if (renamed) renameMedia(this.db, existing.id, existing.name, given);
      const name = renamed || (revived && source.kind !== 'drashti') ? given : existing.name;
      // Publishing another extension's unused file is not a repair of the path this row actually owns.
      const publication = this.publishedStages.get(staged);
      const repaired =
        publication?.mayRepair === true &&
        publication.path === existing.path &&
        publication.path === staged.rel &&
        publication.sha256 === staged.sha256 &&
        publication.bytes === staged.bytes;
      if (revived || repaired || renamed) this.shownChanged = true;
      return {
        outcome: revived ? 'imported' : 'skipped',
        ...(revived || repaired ? { recovered: true as const } : {}),
        mediaId: existing.id,
        sha256: staged.sha256,
        bytes: staged.bytes,
        name,
        ...(given === name || source.kind === 'drashti' ? {} : { addedAs: given }),
        probe: staged.probe,
        ...convert,
      };
    }
    const id = own ?? randomUUID();
    let name = readableName(this.db, staged.name, staged.kind);
    if (own !== null) {
      // Its name since it was given, which the operator may have changed.
      name = this.db.prepare('SELECT name FROM media WHERE id = ?').pluck().get(own) as string;
      const was = this.playsAs(own);
      this.db
        .prepare(
          `UPDATE media SET path = ?, sha256 = ?, bytes = ?, playable = ?, format = ?, missing = 0,
                  updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?`,
        )
        .run(staged.rel, staged.sha256, staged.bytes, playableValue(staged.probe), staged.probe.format, own);
      if (this.playsAs(own) !== was) this.shownChanged = true;
    } else
      this.db
        .prepare(
          `INSERT INTO media (id, kind, name, path, sha256, bytes, playable, format, source_kind, source_path, source_ref, source_imported_at, listed)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          id,
          staged.kind,
          name,
          staged.rel,
          staged.sha256,
          staged.bytes,
          playableValue(staged.probe),
          staged.probe.format,
          source.kind,
          source.path,
          source.ref ?? null,
          new Date().toISOString(),
          // A page Drashti drew from a deck is the deck's, not the Media list's (migration 37).
          source.kind === 'drashti' ? 0 : 1,
        );
    // This publication created a row. Reusing it later, including via another staged duplicate, is no repair.
    const publication = this.publicationsByPath.get(staged.rel);
    if (publication) publication.mayRepair = false;
    this.keepLength(id, staged);
    this.keepReadBy(id, staged);
    return {
      outcome: 'imported',
      mediaId: id,
      sha256: staged.sha256,
      bytes: staged.bytes,
      name,
      probe: staged.probe,
      ...convert,
    };
  }

  /**
   * Start and end points and markers from an imported file (Session 14). Since Session 55 (the owner's answer to
   * Session 54's question 20) a file the library has already takes the import's new points in place of its own:
   * 'new' when it had none, 'replaced' when it had others, 'same' when they are its own already (their markers'
   * names and times, whatever their ids), and null for anything but a video or a sound.
   */
  takeMarkers(mediaId: string, markers: MediaMarkers): 'new' | 'replaced' | 'same' | null {
    const row = this.db
      .prepare("SELECT markers FROM media WHERE id = ? AND kind IN ('video', 'audio')")
      .get(mediaId) as { markers: string | null } | undefined;
    if (!row) return null;
    const had = row.markers === null ? null : (JSON.parse(row.markers) as MediaMarkers);
    if (had && sameMarkers(had, markers)) return 'same';
    this.db.prepare('UPDATE media SET markers = ? WHERE id = ?').run(JSON.stringify(markers), mediaId);
    return had ? 'replaced' : 'new';
  }

  /**
   * A media item whose file was not found: kept (path '') so slides can
   * point at it and the operator can relink it later. One per original path.
   */
  addMissing(originalPath: string, kind: MediaKind, source: MediaSource): string {
    const found = this.db
      .prepare('SELECT id FROM media WHERE missing = 1 AND source_path = ? AND source_kind = ?')
      .get(originalPath, source.kind) as { id: string } | undefined;
    if (found) return found.id;
    const id = randomUUID();
    const name = fileNameOf(originalPath) || originalPath;
    this.db
      .prepare(
        `INSERT INTO media (id, kind, name, path, missing, source_kind, source_path, source_ref, source_imported_at)
         VALUES (?, ?, ?, '', 1, ?, ?, ?, ?)`,
      )
      .run(id, kind, name, source.kind, originalPath, source.ref ?? null, new Date().toISOString());
    return id;
  }

  /**
   * Media items still waiting for their file. With `asked` (a Find… for those items: a wallpaper's, Ready's, a
   * notice's), the ones among them deleted from the library are looked for too, at once (QA24-WALLBLACK-3): deleted a
   * moment ago, a wallpaper says its picture is missing, but until the next start (its file kept for Undo) Find… said
   * "No media is missing.". A Find… of the whole library leaves what was deleted alone.
   */
  missing(
    asked?: readonly string[],
  ): { id: string; name: string; kind: MediaKind; originalPath: string | null; keptDeleted?: true }[] {
    const rows = (
      asked
        ? this.db
            .prepare(
              `SELECT id, name, kind, source_path, (deleted_at IS NOT NULL AND missing = 0 AND path <> '') AS kept_deleted FROM media
                WHERE missing = 1 OR (deleted_at IS NOT NULL AND id IN (SELECT value FROM json_each(?)))
                ORDER BY name COLLATE NOCASE`,
            )
            .all(JSON.stringify(asked))
        : this.db
            .prepare(
              "SELECT id, name, kind, source_path, (deleted_at IS NOT NULL AND missing = 0 AND path <> '') AS kept_deleted FROM media WHERE missing = 1 ORDER BY name COLLATE NOCASE",
            )
            .all()
    ) as { id: string; name: string; kind: MediaKind; source_path: string | null; kept_deleted: number }[];
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      kind: r.kind,
      originalPath: r.source_path,
      ...(r.kept_deleted === 1 ? { keptDeleted: true as const } : {}),
    }));
  }

  private deleteStamp(mediaId: string): string | null {
    return (
      (
        this.db.prepare('SELECT deleted_at FROM media WHERE id = ?').get(mediaId) as
          { deleted_at: string | null } | undefined
      )?.deleted_at ?? null
    );
  }

  /** Called inside the same transaction as revival: restore only what that Delete removed, as Undo does. */
  private restoreDeletedUses(mediaId: string, stamp: string | null): void {
    if (stamp === null) return;
    this.db
      .prepare('UPDATE playlist_items SET deleted_at = NULL WHERE media_id = ? AND deleted_at = ?')
      .run(mediaId, stamp);
    this.db
      .prepare('UPDATE audio_playlist_tracks SET deleted_at = NULL WHERE media_id = ? AND deleted_at = ?')
      .run(mediaId, stamp);
  }

  /** A deleted item whose file is still kept, found again (QA24-WALLBLACK-3): back as itself if `path` is its bytes. */
  private async foundDeleted(
    row: {
      path: string;
      name: string;
      kind: MediaKind;
      sha256: string | null;
      playable: number | null;
      format: string | null;
    },
    path: string,
    mediaId: string,
    signal?: AbortSignal,
  ): Promise<MediaImportResult | null> {
    let hashed: { sha256: string; bytes: number };
    try {
      hashed = await sha256File(path, signal);
    } catch (error) {
      return {
        outcome: 'failed',
        issue: {
          severity: 'error',
          code: 'unreadable',
          message: `Could not read ${basename(path)}. ${fileProblem(error, 'read')}`,
          fix: { kind: 'relink-media', mediaId },
        },
      };
    }
    if (hashed.sha256 !== row.sha256)
      return {
        outcome: 'failed',
        issue: {
          severity: 'warning',
          code: 'not-the-one-deleted',
          message: `${basename(path)} in that folder is a different file from the one deleted from Media.`,
          fix: { kind: 'relink-media', mediaId },
        },
      };
    const kept = await stat(join(this.dir, row.path)).catch(() => null);
    if (!kept?.isFile() || kept.size !== hashed.bytes) return null;
    const revived = this.db.transaction(() => {
      const stamp = this.deleteStamp(mediaId);
      const changed = this.db
        .prepare(
          "UPDATE media SET deleted_at = NULL, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ? AND deleted_at IS NOT NULL AND missing = 0 AND path = ?",
        )
        .run(mediaId, row.path).changes;
      if (changed !== 1) return false;
      this.restoreDeletedUses(mediaId, stamp);
      return true;
    })();
    if (!revived) return null;
    this.shownChanged = true;
    return {
      outcome: 'imported',
      recovered: true,
      mediaId,
      sha256: hashed.sha256,
      bytes: hashed.bytes,
      name: row.name,
      probe: {
        playable: row.playable === null ? null : row.playable === 1,
        format: row.format ?? 'file of a kind Drashti does not recognise',
        kind: row.kind,
      },
    };
  }

  /**
   * Fill in a missing media item from a file found later; the item keeps its
   * id. When those bytes are already stored under another item, the missing
   * one is merged into it: `repoint` moves any references, and the other
   * item's id is returned.
   */
  async fillMissing(
    mediaId: string,
    path: string,
    repoint: (fromId: string, toId: string) => void = () => undefined,
    signal?: AbortSignal,
  ): Promise<MediaImportResult> {
    const row = this.db
      .prepare(
        `SELECT id, path, name, kind, sha256, playable, format, missing = 0 AND path <> '' AS kept FROM media
          WHERE id = ? AND (missing = 1 OR deleted_at IS NOT NULL)`,
      )
      .get(mediaId) as
      | {
          id: string;
          path: string;
          name: string;
          kind: MediaKind;
          sha256: string | null;
          playable: number | null;
          format: string | null;
          kept: number;
        }
      | undefined;
    if (!row) {
      return {
        outcome: 'failed',
        issue: {
          severity: 'error',
          code: 'not-missing',
          message: 'That media item is not missing.',
          fix: null,
        },
      };
    }
    // Deleted from the library a moment ago, its file still kept for Undo (QA24-WALLBLACK-3): only its own bytes are
    // it. Found, it is in the library again as itself, its kept file the same; another file of its name is not taken
    // for it (nothing is copied in for it).
    if (row.kept === 1 && row.sha256 !== null) {
      const revived = await this.foundDeleted(row, path, mediaId, signal);
      if (revived !== null) return revived;
    }
    const stage = await this.stage(path, undefined, signal);
    if (!stage.ok) return { outcome: 'failed', issue: stage.issue };
    const stored = stage.staged;
    // Its own bytes (QA24-WALLBLACK-1): a row deleted from the library keeps its sha256 once its file has gone at a
    // start, so the file found is this item's own, filled in below; merged into itself, it was deleted instead (with
    // what pointed at it, a wallpaper's picture among them).
    const found = this.bySha(stored.sha256);
    const existing = found?.id === mediaId ? undefined : found;
    const convert = stored.convert ? { convert: true } : {};
    if (existing) {
      // Converted already (Session 51): merged into its copy, which everything uses.
      const copy = this.copyOf(existing.id);
      const into = copy?.id ?? existing.id;
      // The points its import gave it (kept while it was missing) are the newer: the item it is merged into takes
      // them (Session 55: the owner's answer to Session 54's question 20), where they were lost with it.
      const points = (
        this.db.prepare('SELECT markers FROM media WHERE id = ?').get(mediaId) as
          { markers: string | null } | undefined
      )?.markers;
      const took = this.db.transaction((): ReturnType<MediaStore['takeMarkers']> => {
        // The duplicate may itself have been deleted or lost. Record the file staged by this first Find,
        // so its surviving references can use it immediately and the next startup does not purge it again.
        const stamp = this.deleteStamp(existing.id);
        const revived = this.db
          .prepare(
            "UPDATE media SET path = ?, bytes = ?, missing = 0, deleted_at = NULL, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ? AND (missing = 1 OR deleted_at IS NOT NULL)",
          )
          .run(stored.rel, stored.bytes, existing.id).changes;
        if (revived === 1) this.restoreDeletedUses(existing.id, stamp);
        repoint(mediaId, into);
        this.db.prepare('DELETE FROM media WHERE id = ?').run(mediaId);
        this.markPlayable(existing.id, stored);
        this.keepReadBy(existing.id, stored);
        return points ? this.takeMarkers(into, JSON.parse(points) as MediaMarkers) : null;
      })();
      // What used the missing item uses the one found now.
      this.shownChanged = true;
      return {
        outcome: 'skipped',
        recovered: true,
        mediaId: into,
        sha256: stored.sha256,
        bytes: stored.bytes,
        name: copy?.name ?? existing.name,
        probe: copy?.probe ?? stored.probe,
        ...(copy ? {} : convert),
        ...(took === 'new' || took === 'replaced' ? { pointsTaken: true as const } : {}),
      };
    }
    const changed = this.db.transaction(() => {
      const stamp = this.deleteStamp(mediaId);
      const changed = this.db
        .prepare(
          // Found again, it is in the library again, as when the same file is imported again (deleted_at cleared).
          "UPDATE media SET path = ?, sha256 = ?, bytes = ?, missing = 0, deleted_at = NULL, playable = ?, format = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?",
        )
        .run(
          stored.rel,
          stored.sha256,
          stored.bytes,
          playableValue(stored.probe),
          stored.probe.format,
          mediaId,
        ).changes;
      if (changed === 1) this.restoreDeletedUses(mediaId, stamp);
      return changed;
    })();
    if (changed !== 1)
      return {
        outcome: 'failed',
        issue: {
          severity: 'warning',
          code: 'not-missing',
          message: 'That media item is not missing.',
          fix: null,
        },
      };
    this.shownChanged = true;
    this.keepLength(mediaId, stored);
    this.keepReadBy(mediaId, stored);
    return {
      outcome: 'imported',
      recovered: true,
      mediaId,
      sha256: stored.sha256,
      bytes: stored.bytes,
      name: stored.name,
      probe: stored.probe,
      ...convert,
    };
  }
}
