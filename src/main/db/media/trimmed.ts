import { randomUUID } from 'node:crypto';
import type { MediaMarkers, PlaybackMarker } from '../../../shared/markers';
import { mediaMarkersSchema, NO_MARKERS } from '../../../shared/markers';
import type { RowTrimView, TrimMediaKind } from '../../../shared/video-and-sound/trim';
import type { EdgePoints } from '../../sound/sound-pass';
import type { Db } from '../base/database';
import { VideoCaptionsRepo } from './video-captions';
import type { MediaRepo } from './media';
import type { PlaylistRepo } from '../playlists/playlists';

interface TrimSource {
  kind: TrimMediaKind;
  itemId: string;
  mediaId: string;
  sourceId: string;
  sourcePath: string;
  sourceName: string;
  sourceFormat: string | null;
  sourceLengthMs: number | null;
  /** The row's own points (a video's trim since alpha.33), in the original's time. */
  ownStartMs: number | null;
  ownEndMs: number | null;
  cutStartMs: number | null;
  cutEndMs: number | null;
  sourceMarkers: string | null;
}

function pointInCopy(point: number | null, start: number, end: number): number | null {
  return point !== null && point > start && point < end ? point - start : null;
}

function pointsInSource(copy: MediaMarkers, start: number, end: number) {
  return {
    startMs:
      copy.startMs !== null && copy.startMs > 0 && start + copy.startMs < end ? start + copy.startMs : null,
    endMs: copy.endMs !== null && copy.endMs > 0 && start + copy.endMs < end ? start + copy.endMs : null,
  };
}

export interface TrimMarkerEdits {
  removed: string[];
  changed: PlaybackMarker[];
}

interface AudioReset {
  original_id: string;
  start_ms: number | null;
  end_ms: number | null;
  sound_start_ms: number | null;
  sound_end_ms: number | null;
}

/** Session-only trusted state changed by a row cut; global media markers are never restored by this snapshot. */
export interface AudioTrimRowState {
  itemId: string;
  mediaId: string;
  sourceId: string;
  sourcePath: string;
  path: string;
  sha256: string | null;
  label: string | null;
  markersJson: string | null;
  sourceStartMs: number | null;
  sourceEndMs: number | null;
  reset: AudioReset | null;
}

interface TrimmedFile {
  name: string;
  path: string;
  sha256: string;
  bytes: number;
  durationMs: number;
  width: number | null;
  height: number | null;
  format: string;
}

/** Keep the copy and its source together, then replace only the row that asked for it. */
export class TrimmedVideos {
  constructor(
    private readonly db: Db,
    private readonly media: Pick<MediaRepo, 'markersOf' | 'setMarkers'>,
    private readonly playlists: Pick<PlaylistRepo, 'retarget'>,
  ) {}

  row(itemId: string): TrimSource | null {
    return (
      this.db
        .prepare<[string], TrimSource>(
          `SELECT m.kind AS kind, i.id AS itemId, i.media_id AS mediaId, original.id AS sourceId,
                  original.path AS sourcePath, original.name AS sourceName, original.format AS sourceFormat,
                  original.duration_ms AS sourceLengthMs, i.trim_start_ms AS ownStartMs, i.trim_end_ms AS ownEndMs,
                  t.start_ms AS cutStartMs, t.end_ms AS cutEndMs, t.source_markers AS sourceMarkers
             FROM playlist_items i
             JOIN playlists p ON p.id = i.playlist_id AND p.deleted_at IS NULL
             JOIN media m ON m.id = i.media_id AND m.kind IN ('video', 'audio') AND m.deleted_at IS NULL
             LEFT JOIN trimmed_videos t ON t.media_id = m.id
             JOIN media original ON original.id = coalesce(t.original_id, m.id)
            WHERE i.id = ? AND i.kind = 'media' AND i.deleted_at IS NULL
              AND original.kind = m.kind AND original.deleted_at IS NULL AND original.missing = 0 AND original.path <> ''`,
        )
        .get(itemId) ?? null
    );
  }

  referencesFile(path: string, absolutePath: string): boolean {
    const absolute = absolutePath.replaceAll('\\', '/');
    return (
      this.db
        .prepare(
          `SELECT 1 FROM media
           WHERE replace(path, char(92), '/') COLLATE NOCASE IN (?, ?)
              OR replace(source_path, char(92), '/') COLLATE NOCASE IN (?, ?)
           LIMIT 1`,
        )
        .get(path, absolute, path, absolute) !== undefined
    );
  }

  view(itemId: string): RowTrimView | null {
    const row = this.row(itemId);
    if (!row) return null;
    const original = this.media.markersOf(row.sourceId) ?? NO_MARKERS;
    const start = row.cutStartMs;
    const end = row.cutEndMs;
    const markers =
      start !== null && end !== null
        ? this.sourceMarkers(row, original, start, end)
        : this.rowMarkers(itemId, row.mediaId, original);
    return {
      kind: row.kind,
      itemId,
      mediaId: row.mediaId,
      sourceId: row.sourceId,
      sourceName: row.sourceName,
      canReset: row.mediaId !== row.sourceId || markers.startMs !== null || markers.endMs !== null,
      markers,
    };
  }

  private sourceMarkers(row: TrimSource, original: MediaMarkers, start: number, end: number): MediaMarkers {
    const copy = this.media.markersOf(row.mediaId) ?? NO_MARKERS;
    const kept = copy.markers.map((m) => ({ ...m, atMs: m.atMs + start }));
    const outside = rememberedMarkers(row.sourceMarkers, original).markers.filter(
      (m) => (m.atMs < start || m.atMs >= end) && !kept.some((k) => k.id === m.id),
    );
    const points = pointsInSource(copy, start, end);
    return {
      startMs: points.startMs ?? (start === 0 ? null : start),
      endMs: points.endMs ?? end,
      markers: [...kept, ...outside].slice(0, 50).sort((a, b) => a.atMs - b.atMs),
    };
  }

  /** A job may finish after the playlist was edited or the file relinked. */
  current(row: TrimSource): boolean {
    const now = this.row(row.itemId);
    return (
      now?.mediaId === row.mediaId &&
      now.kind === row.kind &&
      now.sourceId === row.sourceId &&
      now.sourcePath === row.sourcePath
    );
  }

  audioUndoState(row: TrimSource): AudioTrimRowState | null {
    if (row.kind !== 'audio' || !this.current(row)) return null;
    const current = this.db
      .prepare<
        [string],
        { path: string; sha256: string | null; label: string | null; markersJson: string | null }
      >(
        `SELECT m.path, m.sha256, i.label, m.markers AS markersJson FROM playlist_items i JOIN media m ON m.id = i.media_id
       WHERE i.id = ? AND m.kind = 'audio' AND m.deleted_at IS NULL AND m.missing = 0`,
      )
      .get(row.itemId);
    if (!current) return null;
    const marks = this.media.markersOf(row.sourceId) ?? NO_MARKERS;
    const reset =
      this.db
        .prepare<[string], AudioReset>(
          'SELECT original_id, start_ms, end_ms, sound_start_ms, sound_end_ms FROM playlist_trim_resets WHERE item_id = ?',
        )
        .get(row.itemId) ?? null;
    return {
      ...current,
      itemId: row.itemId,
      mediaId: row.mediaId,
      sourceId: row.sourceId,
      sourcePath: row.sourcePath,
      sourceStartMs: marks.startMs,
      sourceEndMs: marks.endMs,
      reset,
    };
  }

  restoreAudioRow(row: TrimSource, previous: AudioTrimRowState): boolean {
    return this.db
      .transaction(() => {
        if (
          row.kind !== 'audio' ||
          row.itemId !== previous.itemId ||
          row.sourceId !== previous.sourceId ||
          row.sourcePath !== previous.sourcePath ||
          !this.current(row)
        )
          return false;
        const old = this.db
          .prepare<
            [string],
            { path: string; sha256: string | null; sourceId: string; markersJson: string | null }
          >(
            `SELECT m.path, m.sha256, m.markers AS markersJson, coalesce(t.original_id, m.id) AS sourceId FROM media m
         LEFT JOIN trimmed_videos t ON t.media_id = m.id
         WHERE m.id = ? AND m.kind = 'audio' AND m.deleted_at IS NULL AND m.missing = 0`,
          )
          .get(previous.mediaId);
        if (
          old?.path !== previous.path ||
          old.sha256 !== previous.sha256 ||
          old.markersJson !== previous.markersJson ||
          old.sourceId !== previous.sourceId
        )
          return false;
        const marks = this.media.markersOf(previous.sourceId) ?? NO_MARKERS;
        if (
          previous.reset &&
          (marks.startMs !== previous.sourceStartMs || marks.endMs !== previous.sourceEndMs)
        )
          return false;
        const changed = this.db
          .prepare(
            "UPDATE playlist_items SET media_id = ?, label = ? WHERE id = ? AND kind = 'media' AND media_id = ? AND deleted_at IS NULL",
          )
          .run(previous.mediaId, previous.label, previous.itemId, row.mediaId).changes;
        if (changed !== 1) return false;
        this.db.prepare('DELETE FROM playlist_trim_resets WHERE item_id = ?').run(row.itemId);
        if (previous.reset)
          this.db
            .prepare(
              `INSERT INTO playlist_trim_resets (item_id, original_id, start_ms, end_ms, sound_start_ms, sound_end_ms)
         VALUES (@itemId, @original_id, @start_ms, @end_ms, @sound_start_ms, @sound_end_ms)`,
            )
            .run({ itemId: row.itemId, ...previous.reset });
        return true;
      })
      .immediate();
  }

  /** What a row plays of its original: between its own points, or the original's, or all of it after a Reset. */
  rowMarkers(itemId: string, mediaId: string, marks: MediaMarkers): MediaMarkers {
    const own = this.db
      .prepare<[string, string], Pick<MediaMarkers, 'startMs' | 'endMs'>>(
        `SELECT trim_start_ms AS startMs, trim_end_ms AS endMs FROM playlist_items
          WHERE id = ? AND media_id = ? AND (trim_start_ms IS NOT NULL OR trim_end_ms IS NOT NULL)`,
      )
      .get(itemId, mediaId);
    if (own) return { ...marks, ...own };
    return this.playsFull(itemId, mediaId, marks) ? { ...marks, startMs: null, endMs: null } : marks;
  }

  private playsFull(itemId: string, mediaId: string, marks: MediaMarkers): boolean {
    if (marks.startMs === null && marks.endMs === null) return false;
    return (
      this.db
        .prepare(
          'SELECT 1 FROM playlist_trim_resets WHERE item_id = ? AND original_id = ? AND start_ms IS ? AND end_ms IS ?',
        )
        .get(itemId, mediaId, marks.startMs, marks.endMs) !== undefined
    );
  }

  /** A sound trim suspends a matching reset until its bounds are undone. */
  setSoundEdges(mediaId: string, points: EdgePoints): Pick<MediaMarkers, 'startMs' | 'endMs'> | null {
    return this.db
      .transaction(() => {
        if (
          !this.db
            .prepare("SELECT 1 FROM media WHERE id = ? AND kind = 'video' AND deleted_at IS NULL")
            .get(mediaId)
        )
          return null;
        const was = this.media.markersOf(mediaId) ?? NO_MARKERS;
        const before = { startMs: was.startMs, endMs: was.endMs };
        if (before.startMs === points.startMs && before.endMs === points.endMs) return before;
        this.db
          .prepare(
            `UPDATE playlist_trim_resets SET sound_start_ms = ?, sound_end_ms = ?
          WHERE original_id = ? AND start_ms IS ? AND end_ms IS ?`,
          )
          .run(points.startMs, points.endMs, mediaId, before.startMs, before.endMs);
        return this.media.setMarkers(mediaId, { ...was, ...points }) ? before : null;
      })
      .immediate();
  }

  keepMarkers(row: TrimSource, markers: MediaMarkers): boolean {
    if (row.cutStartMs === null || row.cutEndMs === null) {
      const previous = this.media.markersOf(row.mediaId) ?? NO_MARKERS;
      return this.media.setMarkers(
        row.mediaId,
        ownPoints(row) || this.playsFull(row.itemId, row.mediaId, previous)
          ? { ...previous, markers: markers.markers }
          : markers,
      );
    }
    const start = row.cutStartMs;
    const end = row.cutEndMs;
    return this.db
      .transaction(() => {
        if (!this.current(row)) return false;
        const existing = this.media.markersOf(row.mediaId) ?? NO_MARKERS;
        if (!this.media.setMarkers(row.mediaId, { ...existing, markers: markersInCut(markers, start, end) }))
          return false;
        this.db
          .prepare('UPDATE trimmed_videos SET source_markers = ? WHERE media_id = ?')
          .run(JSON.stringify(markers), row.mediaId);
        return true;
      })
      .immediate();
  }

  /**
   * A video row's own start and end: it plays its original between them from now on, a cut an earlier Drashti made left
   * behind. Named markers are the original's, for every place.
   */
  setPoints(
    row: TrimSource,
    { startMs, endMs, markers }: MediaMarkers,
    removed: readonly string[] = [],
  ): 'set' | 'changed' | 'too-many-markers' {
    return this.db
      .transaction(() => {
        if (row.kind !== 'video' || !this.current(row)) return 'changed' as const;
        const original = this.media.markersOf(row.sourceId) ?? NO_MARKERS;
        // What only an earlier Drashti's cut had, its captions, comes over to the original.
        if (row.mediaId !== row.sourceId)
          new VideoCaptionsRepo(this.db).copy(row.mediaId, row.sourceId, {
            startMs: -(row.cutStartMs ?? 0),
            endMs: null,
          });
        const kept = editMarkers(original.markers, { changed: markers, removed: [...removed] });
        if (kept.length > 50) return 'too-many-markers' as const;
        if (
          row.mediaId !== row.sourceId &&
          !this.playlists.retarget(row.itemId, { kind: 'media', mediaId: row.sourceId })
        )
          return 'changed' as const;
        if (!sameMarkers(kept, original.markers))
          this.media.setMarkers(row.sourceId, { ...original, markers: kept });
        this.db.prepare('DELETE FROM playlist_trim_resets WHERE item_id = ?').run(row.itemId);
        this.keepPoints(row.itemId, startMs, endMs);
        return 'set' as const;
      })
      .immediate();
  }

  private keepPoints(itemId: string, startMs: number | null, endMs: number | null): void {
    this.db
      .prepare('UPDATE playlist_items SET trim_start_ms = ?, trim_end_ms = ? WHERE id = ?')
      .run(startMs, endMs, itemId);
  }

  adopt(
    row: TrimSource,
    file: TrimmedFile,
    startMs: number,
    endMs: number,
    markers: MediaMarkers,
  ): string | null {
    return this.db
      .transaction(() => {
        if (!this.current(row)) return null;
        const id = randomUUID();
        const oldCopy = this.media.markersOf(row.mediaId) ?? NO_MARKERS;
        const previous =
          row.cutStartMs !== null && row.cutEndMs !== null
            ? pointsInSource(oldCopy, row.cutStartMs, row.cutEndMs)
            : NO_MARKERS;
        // A black-and-silence point carries over only where the operator left its handle as Trim showed it; a
        // handle moved in Trim stands as saved (review MEDIUM-1 of 2cb6fec1).
        const left = (point: number | null, asked: number | null) =>
          point !== null && asked !== null && Math.round(point) === asked ? point : null;
        const playableEnd = Math.min(endMs, startMs + file.durationMs);
        const points: MediaMarkers = {
          startMs: pointInCopy(left(previous.startMs, markers.startMs), startMs, playableEnd),
          endMs: pointInCopy(left(previous.endMs, markers.endMs), startMs, playableEnd),
          markers: markersInCut(markers, startMs, endMs),
        };
        this.db
          .prepare(
            `INSERT INTO media (id, kind, name, path, sha256, bytes, duration_ms, width, height, playable,
                              format, source_kind, markers, even_loudness)
           VALUES (@id, @kind, @name, @path, @sha256, @bytes, @durationMs, @width, @height, 1,
                   @format, 'drashti', @markers, (SELECT even_loudness FROM media WHERE id = @was))`,
          )
          .run({ ...file, kind: row.kind, id, was: row.mediaId, markers: JSON.stringify(points) });
        this.db
          .prepare(
            'INSERT INTO trimmed_videos (media_id, original_id, start_ms, end_ms, source_markers) VALUES (?, ?, ?, ?, ?)',
          )
          .run(id, row.sourceId, startMs, endMs, JSON.stringify(markers));
        if (row.kind === 'video') {
          const captions = new VideoCaptionsRepo(this.db);
          const captionSource = captions.view(row.mediaId).tracks.length ? row.mediaId : row.sourceId;
          const offset = captionSource === row.mediaId ? (row.cutStartMs ?? 0) : 0;
          captions.copy(captionSource, id, { startMs: startMs - offset, endMs: playableEnd - offset });
        }
        if (!this.playlists.retarget(row.itemId, { kind: 'media', mediaId: id })) {
          throw new Error('The playlist video could not be replaced');
        }
        this.db.prepare('DELETE FROM playlist_trim_resets WHERE item_id = ?').run(row.itemId);
        return id;
      })
      .immediate();
  }

  reset(row: TrimSource, edits?: TrimMarkerEdits): 'reset' | 'changed' | 'too-many-markers' {
    return this.db
      .transaction(() => {
        if (!this.current(row)) return 'changed' as const;
        const original = this.media.markersOf(row.sourceId) ?? NO_MARKERS;
        const { startMs, endMs } = original;
        const markers = edits ? editMarkers(original.markers, edits) : null;
        if (markers && markers.length > 50) return 'too-many-markers' as const;
        if (row.mediaId === row.sourceId) {
          if (
            !ownPoints(row) &&
            ((startMs === null && endMs === null) || this.playsFull(row.itemId, row.mediaId, original))
          )
            return 'changed' as const;
        } else if (!this.playlists.retarget(row.itemId, { kind: 'media', mediaId: row.sourceId }))
          return 'changed' as const;
        if (markers && !this.media.setMarkers(row.sourceId, { ...original, markers }))
          throw new Error('The original video is missing.');
        this.keepPoints(row.itemId, null, null);
        this.db.prepare('DELETE FROM playlist_trim_resets WHERE item_id = ?').run(row.itemId);
        if (startMs !== null || endMs !== null)
          this.db
            .prepare(
              'INSERT INTO playlist_trim_resets (item_id, original_id, start_ms, end_ms) VALUES (?, ?, ?, ?)',
            )
            .run(row.itemId, row.sourceId, startMs, endMs);
        return 'reset' as const;
      })
      .immediate();
  }
}

const ownPoints = (row: TrimSource) => row.ownStartMs !== null || row.ownEndMs !== null;

const sameMarkers = (a: readonly PlaybackMarker[], b: readonly PlaybackMarker[]) =>
  JSON.stringify(a) === JSON.stringify(b);

function editMarkers(markers: PlaybackMarker[], { removed, changed }: TrimMarkerEdits): PlaybackMarker[] {
  const edited = new Map(markers.map((marker) => [marker.id, marker]));
  for (const id of removed) edited.delete(id);
  for (const marker of changed) edited.set(marker.id, marker);
  return [...edited.values()].sort((a, b) => a.atMs - b.atMs);
}

function markersInCut(points: MediaMarkers, startMs: number, endMs: number) {
  return points.markers
    .filter((m) => m.atMs >= startMs && m.atMs < endMs)
    .map((m) => ({ ...m, atMs: m.atMs - startMs }));
}

function rememberedMarkers(json: string | null, original: MediaMarkers): MediaMarkers {
  if (!json) return original;
  const parsed = mediaMarkersSchema.safeParse(JSON.parse(json));
  return parsed.success ? parsed.data : original;
}
