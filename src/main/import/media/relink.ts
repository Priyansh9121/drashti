import type { ImportProgress, ImportRunSummary } from '../../../shared/library/import';
import { emptyTotals, NO_COUNTS } from '../../../shared/library/import';
import { moveMedia } from '../../convert/plan/relink';
import { recordMediaRepoint } from '../../library/media/media-repoints';
import type { Db } from '../../db/base/database';
import { addToTotals, ImportRepo, type NewImportItem } from '../../db/media/imports';
import type { MediaStore } from './media-store';
import { playIssues } from './probe';
import { resolveMedia } from './media-resolver';
import { scanPaths } from '../files/scan';

/*
 * Relinking missing media from a folder the operator picks (the last of
 * the three places PLAN.md 4.4 looks). Runs in the import worker, because
 * it hashes and copies media, and keeps a report like any import.
 */

/**
 * Point everything that used one media item at another (when a relinked
 * file turns out to be stored already): slides' pictures, videos and cues,
 * playlists' items, audio playlists' tracks, kirtans' recordings, props and
 * themes, as a conversion moves them (Session 51 review: only slides moved
 * before, and playlist items and audio tracks went with the missing row,
 * deleted after this).
 */
export function repointMedia(db: Db, fromId: string, toId: string): void {
  db.transaction(() => {
    recordMediaRepoint(db, fromId, toId);
    moveMedia(db, fromId, toId);
  })();
}

export interface RelinkContext {
  db: Db;
  media: MediaStore;
  runId: string;
  folder: string;
  /** Only these missing items (default: all of them). */
  mediaIds?: readonly string[];
  skipDir?: (dir: string) => boolean;
  onProgress?: (progress: ImportProgress) => void;
  isCancelled?: () => boolean;
  /** Stops the file being read when the run is cancelled. */
  signal?: AbortSignal;
  /**
   * Files given points (Session 55, Q20): a missing item merged into the one with its bytes brings the points its
   * import gave it, so what is up playing that one moves to them.
   */
  onMarked?: (mediaIds: string[]) => void;
  /** Only after the Find write has committed. */
  onRecovered?: (mediaIds: string[]) => void;
}

export async function runRelink(ctx: RelinkContext): Promise<ImportRunSummary> {
  const imports = new ImportRepo(ctx.db);
  const totals = emptyTotals();
  let position = 0;
  const record = (item: NewImportItem) => {
    imports.addItem(ctx.runId, position++, item);
    addToTotals(totals, item);
  };
  imports.startRun(ctx.runId, [ctx.folder], {});
  ctx.onProgress?.({ runId: ctx.runId, phase: 'scanning', done: 0, total: 0, current: null });
  const scan = await scanPaths([ctx.folder], { skip: ctx.skipDir, signal: ctx.signal });
  const wanted = ctx.mediaIds ? new Set(ctx.mediaIds) : null;
  // Asked for by id (a wallpaper's Find…, Ready's, a notice's): those deleted a moment ago too (QA24-WALLBLACK-3).
  const missing = ctx.media.missing(ctx.mediaIds).filter((m) => !wanted || wanted.has(m.id));
  let done = 0;
  let cancelled = false;
  for (const m of missing) {
    if (ctx.isCancelled?.()) {
      cancelled = true;
      break;
    }
    ctx.onProgress?.({ runId: ctx.runId, phase: 'importing', done, total: missing.length, current: m.name });
    const reference = m.originalPath ?? m.name;
    const found = resolveMedia(reference, {
      nearby: [ctx.folder],
      byName: scan.mediaByName,
      // Keep the filesystem's own filename equivalence (macOS Unicode spellings, for example).
      allowOriginal: m.keptDeleted !== true,
    });
    if (!found) {
      record({
        sourcePath: reference,
        format: 'media',
        outcome: 'failed',
        name: m.name,
        target: { kind: 'media', id: m.id },
        counts: NO_COUNTS,
        message: 'Not in that folder.',
        issues: [
          {
            severity: 'warning',
            code: 'missing-media',
            message: `${m.name} is still missing.`,
            fix: { kind: 'relink-media', mediaId: m.id },
          },
        ],
      });
    } else {
      const result = await ctx.media.fillMissing(
        m.id,
        found.path,
        (from, to) => {
          repointMedia(ctx.db, from, to);
        },
        ctx.signal,
      );
      if (result.outcome === 'failed' && ctx.signal?.aborted) {
        cancelled = true;
        break;
      }
      if (result.outcome === 'failed') {
        record({
          sourcePath: found.path,
          format: 'media',
          outcome: 'failed',
          name: m.name,
          target: { kind: 'media', id: m.id },
          counts: NO_COUNTS,
          message: result.issue.message,
          issues: [result.issue],
        });
      } else {
        // fillMissing has returned from its transaction; never send an uncommitted repair.
        if (result.recovered && !ctx.db.inTransaction) ctx.onRecovered?.([result.mediaId]);
        if (result.pointsTaken) ctx.onMarked?.([result.mediaId]);
        record({
          sourcePath: found.path,
          format: 'media',
          outcome: 'imported',
          name: m.name,
          target: { kind: 'media', id: result.mediaId },
          counts: { ...NO_COUNTS, media: 1 },
          message: `Relinked to ${found.path}.${result.pointsTaken ? ' Already in the library: the start and end points or markers this file was imported with are its own now.' : ''}`,
          // What cannot play: converted by itself (Session 50), or offered for Convert.
          issues: playIssues(m.name, result),
        });
      }
    }
    done++;
  }
  const message = cancelled
    ? `Cancelled after ${done} of ${missing.length} missing files.`
    : missing.length === 0
      ? 'No media is missing.'
      : null;
  imports.finishRun(ctx.runId, cancelled ? 'cancelled' : 'done', totals, message);
  ctx.onProgress?.({ runId: ctx.runId, phase: 'finished', done, total: missing.length, current: null });
  const summary = imports.summary(ctx.runId);
  if (!summary) throw new Error('The relink run disappeared from the library.');
  return summary;
}
