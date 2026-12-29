import type { IpcMainInvokeEvent } from 'electron';
import { availableParallelism } from 'node:os';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { IPC } from '../../../shared/bridge/ipc';
import { MEDIA_ID_PATTERN } from '../../../shared/video-and-sound/media';
import type { ClipExportRequest, CombineInto } from '../../../shared/video-and-sound/video-copies';
import type { VideoEditSnapshot } from '../../../shared/video-and-sound/video-edit';
import type { Db } from '../../db/base/database';
import type { MediaRepo } from '../../db/media/media';
import { handle } from '../../ipc/handle';
import type { Switches } from '../../app/switches';
import { AFTER_START_MS, type ConvertService } from '../plan/convert-service';
import { ClipExports, type ExportSourceResult } from '../clips/clip-export-service';
import { copyInto, placeCombined, type CombineIntoDeps } from '../combine/combine-into';
import { CombineVideos, type CombineDeps } from '../combine/combine-service';
import { PIECES_FOLDER } from '../making/pieced-video';
import { DECODE_PROFILE_NAMES, decodeHardware } from '../lighter-copies/decode-hardware';
import { judgeComputer, type ProxyComputer } from '../lighter-copies/proxy-plan';
import { ProxyService } from '../lighter-copies/proxy-service';
import { copyRequests, discardUnlisted, registerProxyFile, unlistedMadeFrom } from './video-copy-files';

export interface VideoCopyIpcDeps {
  db: Db;
  media: MediaRepo;
  mediaDir: string;
  conversions: ConvertService;
  fromOperator(event: IpcMainInvokeEvent): boolean;
  proMode(): boolean;
  idle(): boolean;
  /** An export the operator asked for may go on (alpha.22: nothing playing, off air, not recording); idle when left out. */
  saveIdle?(): boolean;
  gpuStatus(): unknown;
  freeBytes(dir: string): number;
  pickDest(name: string, container: 'mp4' | 'webm'): Promise<string | null>;
  showFile(path: string): void;
  libraryChanged(): void;
  /** S1 provides canonical identity; S2 supplies its actual pure original-quality export planner. */
  sourceId?: (mediaId: string) => string;
  /** Combine videos… takes a video as Edit Video made it (VideoEditsRepo.read). */
  videoEdit?: (mediaId: string) => VideoEditSnapshot | null;
  /** …and only the part of it that plays (CombineDeps.points). */
  points?: CombineDeps['points'];
  editedExport?: (request: ClipExportRequest) => ExportSourceResult;
  /**
   * Combine videos…' Also save a copy to a file: Export…'s save dialog (the operator window, Downloads at `name`): the
   * file chosen, or null when closed (a22-review-combine S2: one dialog for both).
   */
  exportDialog?(name: string): Promise<string | null>;
  /**
   * An import run or a deck's source preparation is going (a22-review-combine2 R-S1): it can take up a file or a row
   * in Media by its bytes in two steps without the lock, so nothing unlisted is removed meanwhile.
   */
  importing(): boolean;
  /**
   * Combine videos… from the open playlist (combine27): the playlists, the followed folders' side, the playlist notice
   * and the log, for putting the new video into that playlist too. Left out: Media only.
   */
  combineInto?: Omit<CombineIntoDeps, 'copy'>;
  /** Tests only (copiesTestComputer): the one computer the lighter copies judge, whatever this one is. */
  testComputer?: ProxyComputer | null;
}

/**
 * Tests only (N34 S2, tests/e2e/video-edit/video-copies.spec.ts): DRASHTI_TEST_DECODE_HARDWARE=none gives the lighter copies one
 * fixed computer to judge, not slow (four cores, a graphics chip) and decoding no codec Chromium is asked about in
 * hardware, whatever the runner's cores, chip or Chromium's answer. So a 4K video over 30 fps gets its codec copy, which
 * can then be stopped, on every runner. Only "none" acts. Never in a packaged Drashti: `packaged` (Main's packaged())
 * is asked here, as for DRASHTI_TEST_GPU_SAID, and a packaged Drashti's switches give no DRASHTI_TEST_* either.
 * Chromium's question, its answer and the HEVC page are untouched.
 */
export function copiesTestComputer(packaged: boolean, sw: Switches): ProxyComputer | null {
  if (packaged || sw('DRASHTI_TEST_DECODE_HARDWARE') !== 'none') return null;
  return {
    logicalCores: 4,
    softwareVideo: false,
    decodes: Object.fromEntries(DECODE_PROFILE_NAMES.map((name) => [name, false])),
  };
}

export function registerVideoCopies(deps: VideoCopyIpcDeps) {
  const cores = availableParallelism();
  const register = (
    file: string,
    info: Parameters<typeof registerProxyFile>[0]['info'],
    signal: AbortSignal,
    name?: string,
  ) =>
    registerProxyFile({
      db: deps.db,
      mediaDir: deps.mediaDir,
      file,
      info,
      // A named new video is one the operator asked for (Export clip…'s Also add the clip to Media): the save gate
      // (alpha.22: only what plays, the stream or a recording holds it); a lighter copy waits until nothing is up.
      idle: () => (name === undefined ? deps.idle() : (deps.saveIdle ?? deps.idle)()),
      freeBytes: (dir) => deps.freeBytes(dir),
      signal,
      name,
      mayRemove: () => !deps.importing(),
    });
  const fixed = deps.testComputer ?? null;
  const proxies = new ProxyService({
    mediaDir: deps.mediaDir,
    row: (id) => deps.media.about(id),
    sourceIds: () =>
      (
        deps.db
          .prepare(
            "SELECT id FROM media WHERE kind='video' AND missing=0 AND deleted_at IS NULL ORDER BY rowid LIMIT 10000",
          )
          .all() as { id: string }[]
      ).map((row) => row.id),
    // Today's reading of Chromium's status, and (N34, alpha.27) which codecs it decodes in hardware this run.
    computer: () => judgeComputer(deps.gpuStatus(), cores, decodeHardware.now),
    // Tests only (copiesTestComputer, DRASHTI_TEST_DECODE_HARDWARE=none): one fixed computer, whatever the runner.
    ...(fixed ? { computer: () => fixed } : {}),
    idle: () => deps.idle(),
    conversions: deps.conversions,
    kept: copyRequests(join(deps.mediaDir, 'video-proxies.json')),
    register: (file, info, signal) => register(file, info, signal),
  });
  // A new video in Media listed only once it is whole and checked (Export's Also add the clip to Media, Combine videos…).
  const publishImport = (id: string): Promise<boolean> => {
    try {
      const result = deps.db.prepare('UPDATE media SET listed=1 WHERE id=? AND deleted_at IS NULL').run(id);
      if (result.changes > 0) {
        deps.libraryChanged();
        // It landed: checked for a lighter playing copy now, not at the idle scan's next minute (scannow, alpha.27).
        proxies.noticed();
      }
      return Promise.resolve(result.changes > 0);
    } catch {
      return Promise.resolve(false);
    }
  };
  const clips = new ClipExports({
    conversions: deps.conversions,
    workDir: join(deps.mediaDir, PIECES_FOLDER),
    kept: copyRequests(join(deps.mediaDir, 'video-clip-clips.json')),
    resolve: (request) => {
      if (request.frame === 'edited')
        return (
          deps.editedExport?.(request) ?? {
            ok: false,
            message:
              'The edited clip is not ready. Save the edits and wait for preparation, then Export again.',
          }
        );
      const id = deps.sourceId?.(request.mediaId) ?? request.mediaId;
      const row = deps.media.about(id);
      if (row?.kind !== 'video' || row.deleted || row.missing || !row.sha256 || !row.path)
        return {
          ok: false,
          message: 'This video’s original is unavailable. Restore its file before exporting.',
        };
      return {
        ok: true,
        source: {
          mediaId: id,
          sha256: row.sha256,
          path: join(deps.mediaDir, row.path),
          name: row.name,
          identity: `${row.sha256}:original`,
          durationMs: row.durationMs,
          startMs: request.startMs,
          endMs: request.endMs,
        },
      };
    },
    current: (source) => {
      const row = deps.media.about(source.mediaId);
      return (
        !!row &&
        !row.deleted &&
        !row.missing &&
        row.sha256 === source.sha256 &&
        join(deps.mediaDir, row.path) === source.path &&
        existsSync(source.path)
      );
    },
    pickDest: (name, container) => deps.pickDest(name, container),
    prepareImport: (file, info, name, signal) => register(file, info, signal, name),
    publishImport,
    // Also add the clip to Media failing, stopped or let go of late leaves no unlisted row or file (a22-exportclip),
    // removed only at a quiet moment (a22-review-combine2 R-S1, R-S2); what is left is kept for a later start.
    discardUnlisted: (files, keep, allowed) =>
      discardUnlisted({ db: deps.db, mediaDir: deps.mediaDir, files, keep, allowed }),
    quiet: () => (deps.saveIdle ?? deps.idle)() && !deps.importing(),
    left: copyRequests(join(deps.mediaDir, 'video-clip-left.json')),
    leftFrom: (file) => unlistedMadeFrom(deps.db, file),
  });
  // Combine videos… (alpha.22): the chosen videos joined end to end into one new video in Media, by the same worker.
  const combines = new CombineVideos({
    pickCopy: (name) => deps.exportDialog?.(name) ?? Promise.resolve(null),
    mediaDir: deps.mediaDir,
    workDir: join(deps.mediaDir, PIECES_FOLDER),
    row: (id) => deps.media.about(id),
    edit: (id) => deps.videoEdit?.(id) ?? null,
    ...(deps.points ? { points: deps.points } : {}),
    conversions: deps.conversions,
    // The save gate (alpha.22): only what plays, the stream or a recording holds a combine the operator asked for.
    idle: () => (deps.saveIdle ?? deps.idle)(),
    prepareImport: (file, info, name, signal) => register(file, info, signal, name),
    publishImport,
    // A combine failing late leaves no unlisted row or file in Media (a22-review-combine S4), at a quiet moment.
    discardUnlisted: (made, keep, allowed) =>
      discardUnlisted({ db: deps.db, mediaDir: deps.mediaDir, ...made, keep, allowed }),
    importing: () => deps.importing(),
    ...(deps.combineInto ? { place: placeIn(deps, deps.combineInto) } : {}),
  });
  const allowed = (e: IpcMainInvokeEvent) => deps.fromOperator(e);
  handle(IPC.media.proxyStatus, (e, id, retry) =>
    allowed(e) && typeof id === 'string' && MEDIA_ID_PATTERN.test(id) && typeof retry === 'boolean'
      ? proxies.get(id, retry)
      : { ok: false as const, message: 'Open the video in the operator window to check its lighter copy.' },
  );
  handle(IPC.media.stopProxy, (e, id) =>
    allowed(e) && typeof id === 'string' && MEDIA_ID_PATTERN.test(id) ? proxies.stop(id) : false,
  );
  handle(IPC.media.clipExport, (e, request) =>
    allowed(e) && deps.proMode()
      ? clips.start(request)
      : { ok: false as const, message: 'Open Edit video in Pro Mode to export a clip.' },
  );
  handle(IPC.media.clipExports, (e) => (allowed(e) ? clips.list() : []));
  handle(IPC.media.stopClipExport, (e, id) =>
    allowed(e) && typeof id === 'string' ? clips.stop(id) : false,
  );
  handle(IPC.media.showClipExport, (e, id) => {
    const job = allowed(e) ? clips.list().find((job) => job.id === id && job.state === 'done') : undefined;
    if (job?.path) deps.showFile(job.path);
    return null;
  });
  handle(IPC.media.combineVideos, (e, request) =>
    allowed(e) && deps.proMode()
      ? combines.start(request)
      : { ok: false as const, message: 'Open Media in Pro Mode to combine videos.' },
  );
  handle(IPC.media.combineList, (e) => (allowed(e) ? combines.list() : []));
  handle(IPC.media.stopCombine, (e, id) =>
    allowed(e) && typeof id === 'string' ? combines.stop(id) : false,
  );
  const timer = setTimeout(() => {
    proxies.resume();
    clips.resume();
  }, AFTER_START_MS);
  return {
    proxies,
    clips,
    combines,
    close: () => {
      clearTimeout(timer);
      combines.close();
      clips.close();
      proxies.close();
    },
  };
}

/** combine27: a finished combine's new video put into the playlist it was combined from, its file copied by Export…'s. */
function placeIn(
  deps: Pick<VideoCopyIpcDeps, 'media' | 'mediaDir'>,
  into: Omit<CombineIntoDeps, 'copy'>,
): (where: CombineInto, mediaId: string) => Promise<void> {
  const video = (id: string) => {
    const row = deps.media.about(id);
    return row && !row.deleted && !row.missing && row.path
      ? { path: join(deps.mediaDir, row.path), name: row.name }
      : null;
  };
  return (where, mediaId) =>
    placeCombined({ ...into, copy: (id, dir) => copyInto(video, id, dir) }, where, mediaId);
}
