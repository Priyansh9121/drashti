import type { Db } from '../base/database';
import { nowInLibrary } from '../../library/media/media-repoints';
import type {
  SaveVideoEdit,
  VideoEditResult,
  VideoEditSnapshot,
  VideoEditRecipe,
} from '../../../shared/video-and-sound/video-edit';
import {
  PLAIN_VIDEO_EDIT,
  preparedVideoRecipe,
  saveVideoEditSchema,
  videoEditRecipeSchema,
  videoEditNeedsCopy,
} from '../../../shared/video-and-sound/video-edit';
import { insideTrim } from '../../../shared/video-and-sound/video-edit-time';
import type { PlaybackClip } from '../../../shared/video-and-sound/media';

interface EditRow {
  id: string;
  video_edit: string | null;
  video_edit_revision: number;
  video_edit_ready_revision: number;
  video_edit_copy_id: string | null;
  video_edit_error: string | null;
}

/** Two recipes a file is prepared from in the same way: the library's thumbnail is no part of it. */
const madeAlike = (a: VideoEditRecipe, b: VideoEditRecipe) =>
  JSON.stringify({ ...a, thumbnailMs: null }) === JSON.stringify({ ...b, thumbnailMs: null });

/** The source's media row and bytes are never replaced by a prepared rendition. */
export class VideoEditsRepo {
  private readonly originalFileId: (id: string) => string;

  constructor(
    private readonly db: Db,
    original: (id: string) => string = (id) => id,
  ) {
    // What is up names a file merged as it was copied by the id it had (alpha.33): the same video still.
    const now = nowInLibrary(db);
    this.originalFileId = (id) => original(now(id));
  }

  /** Resolve a prepared immutable file back to its source when its editor is opened from a playlist. */
  sourceId(mediaId: string): string {
    mediaId = this.originalFileId(mediaId);
    const row = this.db.prepare('SELECT source_id FROM video_edit_copies WHERE copy_id = ?').get(mediaId) as
      { source_id: string } | undefined;
    return row?.source_id ?? mediaId;
  }

  read(mediaId: string): VideoEditSnapshot | null {
    const row = this.db
      .prepare(
        `SELECT id,video_edit,video_edit_revision,video_edit_ready_revision,video_edit_copy_id,video_edit_error
      FROM media WHERE id=? AND kind='video' AND missing=0 AND deleted_at IS NULL AND coalesce(playable,1)=1`,
      )
      .get(this.sourceId(mediaId)) as EditRow | undefined;
    if (!row) return null;
    const recipe =
      row.video_edit === null
        ? structuredClone(PLAIN_VIDEO_EDIT)
        : videoEditRecipeSchema.parse(JSON.parse(row.video_edit));
    const ready = row.video_edit_ready_revision === row.video_edit_revision;
    return {
      mediaId: row.id,
      revision: row.video_edit_revision,
      recipe,
      state: row.video_edit_error !== null ? 'failed' : ready ? 'ready' : 'preparing',
      readyMediaId: ready ? (row.video_edit_copy_id ?? row.id) : null,
      message: row.video_edit_error,
    };
  }

  save(request: SaveVideoEdit): VideoEditResult {
    const parsed = saveVideoEditSchema.safeParse(request);
    if (!parsed.success)
      return {
        ok: false,
        message:
          'Those video edits could not be kept. Check the time and picture fields, then try Save again.',
      };
    return this.db.transaction((): VideoEditResult => {
      const current = this.read(parsed.data.mediaId);
      if (!current)
        return {
          ok: false,
          message:
            'That video is not ready in Media. Check that its file is available, then open Edit video… again.',
        };
      if (current.revision !== parsed.data.revision)
        return {
          ok: false,
          message: 'This video changed in another editor. Close and reopen Edit video… before saving again.',
        };
      const revision = current.revision + 1;
      const recipe = parsed.data.recipe;
      const jpeg = parsed.data.thumbnailJpeg;
      if (recipe.thumbnailMs !== null && recipe.thumbnailMs !== current.recipe.thumbnailMs && !jpeg)
        return {
          ok: false,
          message:
            'The chosen thumbnail frame is missing. Choose that frame in the preview again, then Save.',
        };
      // Its file is made already when only the thumbnail changed (or the trim, kept beside the recipe).
      const copyId =
        current.state === 'ready' && !parsed.data.again && madeAlike(current.recipe, recipe)
          ? current.readyMediaId
          : null;
      const needsCopy = copyId === null && videoEditNeedsCopy(recipe);
      this.db
        .prepare(
          `UPDATE media SET video_edit=?,video_edit_revision=?,video_edit_ready_revision=?,video_edit_copy_id=?,video_edit_error=NULL,
        video_edit_thumbnail=CASE WHEN ? THEN ? ELSE video_edit_thumbnail END WHERE id=? AND video_edit_revision=?`,
        )
        .run(
          JSON.stringify(recipe),
          revision,
          needsCopy ? -1 : revision,
          copyId === current.mediaId ? null : copyId,
          recipe.thumbnailMs === null || jpeg ? 1 : 0,
          recipe.thumbnailMs === null || !jpeg ? null : Buffer.from(jpeg),
          current.mediaId,
          current.revision,
        );
      return {
        ok: true,
        edit: {
          mediaId: current.mediaId,
          revision,
          recipe,
          state: needsCopy ? 'preparing' : 'ready',
          readyMediaId: needsCopy ? null : (copyId ?? current.mediaId),
          message: null,
        },
      };
    })();
  }

  /**
   * The trims of edits an earlier Drashti saved become the video's start and end points: `points` keeps one
   * (edit-points.ts). A ready file plays on as it was; of those not made by then, the ones of which nothing else is left
   * need no file. How many were not made.
   */
  trimsWaiting(points: (mediaId: string, trim: VideoEditRecipe['trim']) => void): number {
    return this.db.transaction(() => {
      const rows = this.db
        .prepare(
          "SELECT id FROM media WHERE kind='video' AND deleted_at IS NULL AND missing=0 AND video_edit IS NOT NULL",
        )
        .all() as { id: string }[];
      let changed = 0;
      for (const { id } of rows) {
        const edit = this.read(id);
        if (!edit || (edit.recipe.trim.startMs === null && edit.recipe.trim.endMs === null)) continue;
        points(id, edit.recipe.trim);
        if (edit.state === 'ready') continue;
        const recipe = preparedVideoRecipe(edit.recipe);
        const plain = !videoEditNeedsCopy(recipe);
        this.db
          .prepare(
            `UPDATE media SET video_edit=?${plain ? ',video_edit_ready_revision=video_edit_revision,video_edit_copy_id=NULL,video_edit_error=NULL' : ''} WHERE id=?`,
          )
          .run(JSON.stringify(recipe), id);
        changed += 1;
      }
      return changed;
    })();
  }

  /**
   * A video whose file holds a trim, given another one: that file is made again. With fades, for the video's new trim;
   * one of an earlier Drashti, without a trim, as soon as the video or one of its rows plays more than it holds.
   */
  refit(mediaId: string, trim: VideoEditRecipe['trim']): VideoEditSnapshot | null {
    const edit = this.read(mediaId);
    if (!edit) return null;
    const recipe = preparedVideoRecipe({ ...edit.recipe, trim });
    if (JSON.stringify(recipe.trim) === JSON.stringify(edit.recipe.trim)) return null;
    if (recipe.trim !== trim) {
      const clip = { startMs: trim.startMs ?? 0, endMs: trim.endMs };
      const held = [clip, ...this.rowParts(edit.mediaId)].every((part) => insideTrim(part, edit.recipe.trim));
      if (held) return null;
    } else if (
      Object.values(recipe.fades).some(
        (ms) => ms > ((trim.endMs ?? Infinity) - (trim.startMs ?? 0)) / recipe.speed,
      )
    )
      return null;
    const saved = this.save({ mediaId: edit.mediaId, revision: edit.revision, recipe });
    return saved.ok ? saved.edit : null;
  }

  /** The parts of a video its playlist rows play, those with a trim of their own. */
  private rowParts(mediaId: string): PlaybackClip[] {
    return this.db
      .prepare(
        `SELECT coalesce(trim_start_ms,0) AS startMs, trim_end_ms AS endMs FROM playlist_items
          WHERE media_id=? AND (trim_start_ms IS NOT NULL OR trim_end_ms IS NOT NULL)`,
      )
      .all(mediaId) as PlaybackClip[];
  }

  /** The deliberate library thumbnail lives in the backed-up database; the default still and video bytes stay intact. */
  thumbnailOf(mediaId: string): Uint8Array | null {
    const row = this.db
      .prepare('SELECT video_edit_thumbnail FROM media WHERE id=? AND deleted_at IS NULL')
      .get(this.sourceId(mediaId)) as { video_edit_thumbnail: Buffer | null } | undefined;
    return row?.video_edit_thumbnail ?? null;
  }

  renditionOf(copyId: string): { sourceId: string; revision: number; recipe: VideoEditRecipe } | null {
    copyId = this.originalFileId(copyId);
    const row = this.db
      .prepare('SELECT source_id,revision,recipe FROM video_edit_copies WHERE copy_id=?')
      .get(copyId) as { source_id: string; revision: number; recipe: string } | undefined;
    return row
      ? {
          sourceId: row.source_id,
          revision: row.revision,
          recipe: videoEditRecipeSchema.parse(JSON.parse(row.recipe)),
        }
      : null;
  }

  complete(mediaId: string, revision: number, copyId: string): boolean {
    return this.db.transaction(() => {
      const source = this.read(mediaId);
      if (source?.revision !== revision || source.state === 'ready') return false;
      const copy = this.db
        .prepare("SELECT id FROM media WHERE id=? AND kind='video' AND missing=0 AND deleted_at IS NULL")
        .get(copyId);
      if (!copy || copyId === source.mediaId) return false;
      this.db
        .prepare('INSERT INTO video_edit_copies (source_id,revision,copy_id,recipe) VALUES (?,?,?,?)')
        .run(source.mediaId, revision, copyId, JSON.stringify(source.recipe));
      return (
        this.db
          .prepare(
            'UPDATE media SET video_edit_ready_revision=?,video_edit_copy_id=?,video_edit_error=NULL WHERE id=? AND video_edit_revision=?',
          )
          .run(revision, copyId, source.mediaId, revision).changes === 1
      );
    })();
  }

  failed(mediaId: string, revision: number, message: string): void {
    this.db
      .prepare(
        'UPDATE media SET video_edit_error=? WHERE id=? AND video_edit_revision=? AND video_edit_ready_revision<>?',
      )
      .run(message, mediaId, revision, revision);
  }

  waiting(): { mediaId: string; revision: number; recipe: VideoEditRecipe }[] {
    const rows = this.db
      .prepare(
        "SELECT id FROM media WHERE kind='video' AND deleted_at IS NULL AND missing=0 AND video_edit_revision<>video_edit_ready_revision AND video_edit_error IS NULL",
      )
      .all() as { id: string }[];
    return rows.flatMap(({ id }) => {
      const edit = this.read(id);
      return edit ? [{ mediaId: id, revision: edit.revision, recipe: edit.recipe }] : [];
    });
  }
}
