import { storedCrossfadeMs, keepCrossfadeMs } from '../../../shared/video-and-sound/video-crossfade';
import { randomUUID } from 'node:crypto';
import { posix, win32 } from 'node:path';
import {
  mediaLengthBetweenPoints,
  orderedPlaylistItems,
  type PlaylistPlayback,
  type PlaylistPlayOptions,
} from '../../../shared/playlists/playlist-playback';
import type { Statement } from 'better-sqlite3';
import { z } from 'zod';
import { ownOrderId } from '../../../shared/playlists/order';
import { cutText } from '../../../shared/words/text';
import type { ImportSource } from '../../../shared/library/library';
import type {
  ItemOrder,
  NewItem,
  PlaylistItemInfo,
  PlaylistKind,
  PlaylistNode,
} from '../../../shared/playlists/playlists';
import {
  POSITION_MAX,
  SHASTRA_SLOT,
  timerCuesSchema,
  type TimerCue,
} from '../../../shared/playlists/playlists';
import type { RepeatSettings } from '../../../shared/playlists/repeat';
import { DEFAULT_REPEAT, REPEAT_REFUSES, repeatSettingsOf } from '../../../shared/playlists/repeat';
import type { PassageKey } from '../../../shared/library/shastra';
import { RECENT_MAX, type RecentPlaylist } from '../../../shared/calendar/today';
import { parsePassageId, passageId, passageKeySchema } from '../../../shared/library/shastra';
import type { VideoInput } from '../../../shared/video-and-sound/video-inputs';
import { DEFAULT_WHEN_ENDS, type WhenEnds, whenEndsSchema } from '../../../shared/wallpapers/wallpapers';
import { lastRead } from '../library/last-read';
import { ShastraRepo } from '../library/shastra';
import type { PlayItem } from '../../engine/show/playlist-source';
import { copyFinder } from '../../convert/plan/relink';
import { nowInLibrary } from '../../library/media/media-repoints';
import type { Db } from '../base/database';
import {
  filesFitFolders,
  FROM_FOLDER_SETTINGS,
  markedFromFolder,
  type PartFile,
} from '../../playlists/folder-origin';

const NOW = "strftime('%Y-%m-%dT%H:%M:%fZ', 'now')";

interface ItemRow {
  id: string;
  kind: 'presentation' | 'media' | 'header' | 'placeholder' | 'shastra' | 'input';
  /** A passage's key, as JSON (shared/library/shastra.ts PassageKey). */
  passage: string | null;
  /** A video input's own name (Session 51, migration 47), for an input item. */
  input_name: string | null;
  /** Timer cues, as JSON (shared/playlists/playlists.ts TimerCue). */
  timers: string | null;
  label: string;
  color: string | null;
  hint: string | null;
  category: string | null;
  presentation_id: string | null;
  media_id: string | null;
  order_mode: 'presentation' | 'arrangement' | 'all';
  arrangement_id: string | null;
  /** Its own order of the presentation's slides (Session 55, Part 4b, migration 55), as JSON; null for none. */
  own_order: string | null;
  presentation_name: string | null;
  presentation_deleted: string | null;
  arrangement_name: string | null;
  /** The media file's own name in the library (C18): what Rename… shows, where the row's label may be its own. */
  media_name: string | null;
  media_kind: 'image' | 'video' | 'audio' | null;
  media_missing: number | null;
  media_playable: number | null;
  media_format: string | null;
  presentation_slides: number | null;
  presentation_source: string | null;
  media_duration: number | null;
  media_markers: string | null;
  media_source: string | null;
  presentation_path: string | null;
  /** In a smart playlist, 1 when its file is gone from the folder (Session 26c). */
  smart_gone: number;
  /** Added from a phone (Session 54, migration 48): the device's name. */
  media_device: string | null;
  presentation_device: string | null;
  /** A video row's When it ends (Session 55, Part 6, migration 50): null, the default (the chosen wallpaper). */
  when_ends: string | null;
  /** A video row's own start and end (alpha.33, migration 96), or null. */
  trim_start_ms: number | null;
  trim_end_ms: number | null;
}

/** A stored When it ends (Part 6): left out for the default and for anything that does not read. */
function whenEndsOf(stored: string | null): { whenEnds?: WhenEnds } {
  const parsed = whenEndsSchema.safeParse(stored);
  return parsed.success && parsed.data !== DEFAULT_WHEN_ENDS ? { whenEnds: parsed.data } : {};
}

/** Stored timer cues; none when they do not read. */
function cuesOf(json: string | null): TimerCue[] {
  if (json === null) return [];
  try {
    const parsed = timerCuesSchema.safeParse(JSON.parse(json));
    return parsed.success ? parsed.data : [];
  } catch {
    return [];
  }
}

/** A stored passage key; null when it does not read. */
function keyOf(json: string | null): PassageKey | null {
  if (json === null) return null;
  try {
    const parsed = passageKeySchema.safeParse(JSON.parse(json));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** How an item's own order of slides is stored (migration 55): `known` only for the item holding the deck's slides. */
const storedOwnOrder = z
  .object({ slideIds: z.array(z.string()).min(1), known: z.array(z.string()).optional() })
  .strip();

/** A stored own order of slides; null for none, or one that does not read (the item then plays as before). */
function ownOrderOf(json: string | null): Extract<ItemOrder, { mode: 'slides' }> | null {
  if (json === null) return null;
  try {
    const parsed = storedOwnOrder.safeParse(JSON.parse(json));
    if (!parsed.success) return null;
    const { slideIds, known } = parsed.data;
    return known === undefined ? { mode: 'slides', slideIds } : { mode: 'slides', slideIds, known };
  } catch {
    return null;
  }
}

/** An own order of slides as stored; null for every other order. */
const storedOrder = (order: ItemOrder): string | null =>
  order.mode !== 'slides'
    ? null
    : JSON.stringify(
        order.known === undefined
          ? { slideIds: order.slideIds }
          : { slideIds: order.slideIds, known: order.known },
      );

/** The name only, for Find: either platform’s source path, without exposing its folders. */
function sourceName(file: string | null): { fileName?: string } {
  return file ? { fileName: win32.basename(posix.basename(file)) } : {};
}

function itemInfo(
  r: ItemRow,
  passageThere: (key: PassageKey) => boolean,
  input: (name: string) => VideoInput | null,
): PlaylistItemInfo {
  switch (r.kind) {
    case 'input': {
      const name = r.input_name ?? r.label;
      return {
        id: r.id,
        kind: 'input',
        label: r.label,
        name,
        missing: input(name) === null,
        timers: cuesOf(r.timers),
      };
    }
    case 'shastra': {
      const key = keyOf(r.passage);
      return {
        id: r.id,
        kind: 'shastra',
        label: r.label,
        passageId: key ? passageId(key) : '',
        missing: !key || !passageThere(key),
        timers: cuesOf(r.timers),
      };
    }
    case 'presentation': {
      // Its own order of slides (Session 55, Part 4b) first: the column is empty for every other order.
      const order: ItemOrder =
        ownOrderOf(r.own_order) ??
        (r.order_mode === 'all'
          ? { mode: 'all' }
          : r.order_mode === 'arrangement' && r.arrangement_id
            ? { mode: 'arrangement', arrangementId: r.arrangement_id }
            : { mode: 'presentation' });
      return {
        id: r.id,
        kind: 'presentation',
        label: r.label,
        presentationId: r.presentation_id ?? '',
        ...sourceName(r.presentation_path),
        presentationName: r.presentation_deleted === null ? r.presentation_name : null,
        order,
        arrangementName: order.mode === 'arrangement' ? r.arrangement_name : null,
        timers: cuesOf(r.timers),
        // Its own order of slides (Part 4b): as many as it names (one deleted since still counts until it is read).
        slideCount: order.mode === 'slides' ? order.slideIds.length : (r.presentation_slides ?? 0),
        deck: r.presentation_source === 'pictures',
        ...(r.smart_gone === 1 ? { gone: true } : {}),
        ...(r.presentation_device === null ? {} : { fromDevice: r.presentation_device }),
      };
    }
    case 'media':
      return {
        id: r.id,
        kind: 'media',
        label: r.label,
        mediaId: r.media_id ?? '',
        ...sourceName(r.media_source),
        playingMs: mediaLengthBetweenPoints(r.media_duration, r.media_markers, {
          startMs: r.trim_start_ms,
          endMs: r.trim_end_ms,
        }),
        ...(r.media_name === null ? {} : { mediaName: r.media_name }),
        media: r.media_kind ?? 'video',
        missing: r.media_missing === 1,
        unplayable: r.media_playable === 0 ? (r.media_format ?? 'a kind of file Drashti cannot play') : null,
        timers: cuesOf(r.timers),
        durationMs: r.media_duration !== null && r.media_duration > 0 ? r.media_duration : null,
        ...(r.smart_gone === 1 ? { gone: true } : {}),
        ...(r.media_device === null ? {} : { fromDevice: r.media_device }),
        ...whenEndsOf(r.when_ends),
      };
    case 'header':
      return { id: r.id, kind: 'header', label: r.label, color: r.color };
    case 'placeholder':
      return { id: r.id, kind: 'placeholder', label: r.label, hint: r.hint, category: r.category };
  }
}

interface PlaybackRow {
  shuffle: number;
  repeat_all: number;
  play_order: string | null;
  settings: string | null;
}

/** A playlist's playback as stored, over its rows as they are now. */
function playbackOf(row: PlaybackRow | undefined, current: string[]): PlaylistPlayback {
  let saved: string[] = [];
  try {
    const value: unknown = JSON.parse(row?.play_order ?? '[]');
    if (Array.isArray(value) && value.every((id): id is string => typeof id === 'string')) saved = value;
  } catch {
    /* Keep the visible order when a saved record does not read. */
  }
  const playOrder =
    row?.shuffle === 1
      ? orderedPlaylistItems(
          current.map((id) => ({ id })),
          saved,
        ).map((i) => i.id)
      : current;
  const crossfadeMs = storedCrossfadeMs(row?.settings ?? null);
  return {
    shuffle: row?.shuffle === 1,
    repeatAll: row?.repeat_all === 1,
    playOrder,
    ...(crossfadeMs > 0 ? { crossfadeMs } : {}),
  };
}

/** An item copied into a template, or from one into a new playlist. */
type CopyItem = (
  | { kind: 'header'; label: string; color: string | null }
  | {
      kind: 'presentation';
      presentationId: string;
      label: string;
      orderMode: string;
      arrangementId: string | null;
      /** Its own order of slides, as stored (Session 55, Part 4b); null for none. */
      ownOrder: string | null;
    }
  | {
      kind: 'media';
      mediaId: string;
      label: string;
      whenEnds?: string | null;
      trimStartMs?: number | null;
      trimEndMs?: number | null;
    }
  | { kind: 'placeholder'; label: string; hint: string | null; category: string | null }
  | { kind: 'shastra'; passage: string; label: string }
  | { kind: 'input'; name: string; label: string }
) & {
  /** Its timer cues, as stored (a template keeps them; a playlist from it gets them). */
  timers?: string | null;
};

/*
 * Playlists and folders of playlists: imported ones (replaced as a whole
 * when their file is imported again) and the operator's own. Removing keeps
 * the rows with deleted_at set, so Undo brings them back exactly.
 */

export type NewPlaylistItem =
  /** arrangementRef: the source file's id of the arrangement the item plays its presentation in. */
  | { kind: 'presentation'; presentationId: string; label: string; arrangementRef?: string | null }
  | { kind: 'media'; mediaId: string; label: string }
  | { kind: 'header'; label: string; color: string | null }
  | { kind: 'placeholder'; label: string; hint: string | null };

export interface NewPlaylist {
  name: string;
  isFolder: boolean;
  /** The playlist's own id in the source file. */
  ref: string | null;
  items: NewPlaylistItem[];
  children: NewPlaylist[];
}

export interface PlaylistCounts {
  playlists: number;
  items: number;
}

export interface PlaylistSummary {
  id: string;
  name: string;
  isFolder: boolean;
  parentId: string | null;
  itemCount: number;
}

/** This computer's video input of a name (shared/video-and-sound/video-inputs.ts inputNamed), or null. */
export type InputLookup = (name: string) => VideoInput | null;

/** A playlist or folder and all in it, none of them deleted, as `sub`. */
const TREE = `WITH RECURSIVE sub(id) AS (
  SELECT id FROM playlists WHERE id = ? AND deleted_at IS NULL
  UNION ALL SELECT p.id FROM playlists p JOIN sub ON p.parent_id = sub.id WHERE p.deleted_at IS NULL)`;

export class PlaylistRepo {
  private readonly shastra: ShastraRepo;
  /**
   * kindOf's look-up, prepared at its first use and kept (Session 57): Simple Mode's bounds ask it for every id a
   * paired phone's Undo sends, up to 1,000 at once.
   */
  private kindStmt: Statement<[string], { is_folder: number; is_template: number }> | null = null;
  private arrangementStmt: Statement<[string, string], { id: string }> | null = null;
  /** The plain playlists whose files have been looked at in this run (fromFolderIds). */
  private readonly lookedAt = new Set<string>();
  /** The last `tree` of each kind, until anything is written: after a change Main and the window each ask for it. */
  private readonly keptTree: (id: string) => PlaylistNode[];
  private readonly keptTemplates: (id: string) => PlaylistNode[];

  /**
   * `input`: this computer's video input of a name (Session 51), for the items naming one; none when left out
   * (an import's own repo), so every such item reads as not on this computer.
   */
  constructor(
    private readonly db: Db,
    private readonly input: InputLookup = () => null,
  ) {
    this.shastra = new ShastraRepo(db);
    this.keptTree = lastRead(db, () => this.readTree(false));
    this.keptTemplates = lastRead(db, () => this.readTree(true));
  }

  /** The library's top-level playlists imported from this file (never a deleted one), with the hash they came with. */
  findImported(
    kind: ImportSource['kind'],
    path: string,
  ): { id: string; name: string; hash: string | null }[] {
    return (
      this.db
        .prepare(
          'SELECT id, name, source_hash FROM playlists WHERE source_kind = ? AND source_path = ? AND parent_id IS NULL AND deleted_at IS NULL ORDER BY position',
        )
        .all(kind, path) as { id: string; name: string; source_hash: string | null }[]
    ).map((r) => ({ id: r.id, name: r.name, hash: r.source_hash }));
  }

  /**
   * The playlists imported from this file make room for what its changed file holds: they are deleted (for 30 days, as
   * by hand), but never one that was changed in Drashti since: a row, a name, how it plays, or a playlist made in it.
   * That one stays as it is, no longer the file's. The names of those. The mark Drashti itself puts on one from a folder
   * (markFromFolder) is no change.
   */
  makeRoom(kind: ImportSource['kind'], path: string): string[] {
    const changed = this.db.prepare(
      `${TREE} SELECT 1 FROM playlists WHERE id IN (SELECT id FROM sub)
         AND (source_path IS NOT ? OR updated_at <> created_at OR shuffle = 1 OR repeat_all = 1 OR COALESCE(settings, ?) <> ?) LIMIT 1`,
    );
    const letGo = this.db.prepare(
      `${TREE} UPDATE playlists SET source_kind = NULL, source_path = NULL, source_hash = NULL
         WHERE id IN (SELECT id FROM sub)`,
    );
    const kept: string[] = [];
    for (const { id, name } of this.findImported(kind, path))
      if (changed.get(id, path, FROM_FOLDER_SETTINGS, FROM_FOLDER_SETTINGS)) {
        letGo.run(id);
        kept.push(name);
      } else this.remove([id]);
    return kept;
  }

  /** How many playlists and folders the file brought are in the library still: these, and all in them. */
  stillHere(ids: readonly string[], path: string): number {
    const count = this.db
      .prepare(`${TREE} SELECT COUNT(*) FROM playlists WHERE id IN (SELECT id FROM sub) AND source_path = ?`)
      .pluck();
    return ids.reduce((sum, id) => sum + (count.get(id, path) as number), 0);
  }

  /** The places the import kept, with this hint, for what it did not find: in these playlists and all in them. */
  keptPlaces(ids: readonly string[], hint: string): { id: string; label: string }[] {
    const places = this.db.prepare(
      `${TREE} SELECT id, label FROM playlist_items
        WHERE playlist_id IN (SELECT id FROM sub) AND kind = 'placeholder' AND hint = ? AND deleted_at IS NULL`,
    );
    return ids.flatMap((id) => places.all(id, hint) as { id: string; label: string }[]);
  }

  /**
   * A presentation found at last, in the place kept for it: under the name its file gives it, in the arrangement it
   * names there. The file's own doing, so no change made to the playlist (makeRoom).
   */
  fillKeptPlace(itemId: string, presentationId: string, arrangementRef: string | null): void {
    this.db.transaction(() => {
      const list = this.db
        .prepare(
          'SELECT id, updated_at FROM playlists WHERE id = (SELECT playlist_id FROM playlist_items WHERE id = ?)',
        )
        .get(itemId) as { id: string; updated_at: string } | undefined;
      const arrangement =
        arrangementRef === null ? undefined : this.arrangementOf(presentationId, arrangementRef);
      this.db
        .prepare(
          `UPDATE playlist_items SET kind = 'presentation', presentation_id = ?, hint = NULL, arrangement_id = ?, order_mode = ?
            WHERE id = ? AND kind = 'placeholder' AND deleted_at IS NULL`,
        )
        .run(
          presentationId,
          arrangement ?? null,
          arrangement === undefined ? 'presentation' : 'arrangement',
          itemId,
        );
      if (list)
        this.db.prepare('UPDATE playlists SET updated_at = ? WHERE id = ?').run(list.updated_at, list.id);
    })();
  }

  /** The arrangement a playlist item names, found by its id in the source file. */
  private arrangementOf(presentationId: string, ref: string): string | undefined {
    this.arrangementStmt ??= this.db.prepare(
      'SELECT id FROM arrangements WHERE presentation_id = ? AND source_ref = ? ORDER BY position LIMIT 1',
    );
    return this.arrangementStmt.get(presentationId, ref)?.id;
  }

  /** Insert a tree of playlists at the top level, after the ones already there. */
  insertTree(
    playlists: readonly NewPlaylist[],
    source: ImportSource,
    hash: string | null,
  ): PlaylistCounts & { ids: string[] } {
    const counts = { playlists: 0, items: 0, ids: [] as string[] };
    const insertPlaylist = this.db.prepare(
      `INSERT INTO playlists (id, parent_id, name, is_folder, position, source_kind, source_path, source_ref, source_imported_at, source_hash)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    const insertItem = this.db.prepare(
      `INSERT INTO playlist_items (id, playlist_id, position, kind, presentation_id, media_id, label, color, hint, arrangement_id, order_mode)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    const asMade = this.db.prepare('UPDATE playlists SET updated_at = created_at WHERE id = ?');
    const top = (
      this.db
        .prepare('SELECT COALESCE(MAX(position), -1) + 1 AS next FROM playlists WHERE parent_id IS NULL')
        .get() as {
        next: number;
      }
    ).next;
    const write = (list: NewPlaylist, parentId: string | null, position: number) => {
      const id = randomUUID();
      insertPlaylist.run(
        id,
        parentId,
        list.name,
        list.isFolder ? 1 : 0,
        position,
        source.kind,
        source.path,
        list.ref,
        source.importedAt,
        parentId === null ? hash : null,
      );
      counts.playlists++;
      if (parentId === null) counts.ids.push(id);
      list.items.forEach((item, i) => {
        const arrangement =
          item.kind === 'presentation' && item.arrangementRef
            ? this.arrangementOf(item.presentationId, item.arrangementRef)
            : undefined;
        insertItem.run(
          randomUUID(),
          id,
          i,
          item.kind,
          item.kind === 'presentation' ? item.presentationId : null,
          item.kind === 'media' ? item.mediaId : null,
          item.label,
          item.kind === 'header' ? item.color : null,
          item.kind === 'placeholder' ? item.hint : null,
          arrangement ?? null,
          arrangement ? 'arrangement' : 'presentation',
        );
        counts.items++;
      });
      // Its own rows are no change made to it (makeRoom).
      asMade.run(id);
      list.children.forEach((child, i) => {
        write(child, id, i);
      });
    };
    playlists.forEach((list, i) => {
      write(list, null, top + i);
    });
    return counts;
  }

  /** Every playlist and folder, parents before children. */
  list(): PlaylistSummary[] {
    return (
      this.db
        .prepare(
          `SELECT p.id, p.name, p.is_folder, p.parent_id,
                  (SELECT COUNT(*) FROM playlist_items i WHERE i.playlist_id = p.id AND i.deleted_at IS NULL) AS item_count
             FROM playlists p WHERE p.deleted_at IS NULL ORDER BY p.parent_id IS NOT NULL, p.position, p.rowid`,
        )
        .all() as {
        id: string;
        name: string;
        is_folder: number;
        parent_id: string | null;
        item_count: number;
      }[]
    ).map((r) => ({
      id: r.id,
      name: r.name,
      isFolder: r.is_folder === 1,
      parentId: r.parent_id,
      itemCount: r.item_count,
    }));
  }

  /** The items of a playlist, in order. */
  items(
    playlistId: string,
  ): { kind: string; label: string; presentationId: string | null; mediaId: string | null }[] {
    return (
      this.db
        .prepare(
          'SELECT kind, label, presentation_id, media_id FROM playlist_items WHERE playlist_id = ? AND deleted_at IS NULL ORDER BY position, rowid',
        )
        .all(playlistId) as {
        kind: string;
        label: string;
        presentation_id: string | null;
        media_id: string | null;
      }[]
    ).map((r) => ({ kind: r.kind, label: r.label, presentationId: r.presentation_id, mediaId: r.media_id }));
  }

  // ---- the operator's editing -----------------------------------------------------

  /**
   * The names of the playlists and folders deleted and not yet gone for good (Undo can still bring them back, for 30
   * days): a playlist Drashti makes by itself is never named as one of them (alpha.15), so it is never taken for the
   * deleted one come back.
   */
  removedNames(): string[] {
    return (
      this.db
        .prepare('SELECT name FROM playlists WHERE deleted_at IS NOT NULL AND is_template = 0')
        .all() as { name: string }[]
    ).map((r) => r.name);
  }

  /**
   * Every playlist and folder not removed, each parent before its children,
   * in order; or (templates) the sabha templates, kept apart from them.
   */
  tree(templates = false): PlaylistNode[] {
    return templates ? this.keptTemplates('') : this.keptTree('');
  }

  private readTree(templates: boolean): PlaylistNode[] {
    // Made from a folder (Session 44): shown a folder at a time. Templates never are.
    const fromFolder = templates ? new Set<string>() : this.fromFolderIds();
    // Its placeholders the import could not find (a hint says why): never a slot waiting to be filled, a placeholder
    // with no hint (Session 55: a playlist from a template counted its slots as missing).
    const rows = this.db
      .prepare(
        `SELECT p.id, p.name, p.is_folder, p.parent_id, p.source_kind, p.kind, p.settings, p.shuffle, p.repeat_all, p.play_order,
                (SELECT COUNT(*) FROM playlist_items i WHERE i.playlist_id = p.id AND i.deleted_at IS NULL) AS item_count,
                (SELECT COUNT(*) FROM playlist_items i
                  WHERE i.playlist_id = p.id AND i.deleted_at IS NULL AND i.kind = 'placeholder'
                    AND i.hint IS NOT NULL) AS placeholders
           FROM playlists p WHERE p.deleted_at IS NULL AND p.is_template = ? ORDER BY p.position, p.rowid`,
      )
      .all(templates ? 1 : 0) as {
      id: string;
      name: string;
      is_folder: number;
      parent_id: string | null;
      source_kind: string | null;
      kind: PlaylistKind;
      settings: string | null;
      shuffle: number;
      repeat_all: number;
      play_order: string | null;
      item_count: number;
      placeholders: number;
    }[];
    const played = (r: (typeof rows)[number]) =>
      !templates &&
      r.is_folder === 0 &&
      (r.shuffle === 1 || r.repeat_all === 1 || storedCrossfadeMs(r.settings) > 0);
    const orders = this.orders(rows.filter(played).map((r) => r.id));
    const children = new Map<string | null, typeof rows>();
    for (const r of rows) {
      const inside = children.get(r.parent_id) ?? [];
      children.set(r.parent_id, inside);
      inside.push(r);
    }
    const out: PlaylistNode[] = [];
    const walk = (parentId: string | null) => {
      for (const r of children.get(parentId) ?? []) {
        out.push({
          id: r.id,
          name: r.name,
          isFolder: r.is_folder === 1,
          kind: r.kind,
          ...(played(r) ? { playback: playbackOf(r, orders.get(r.id) ?? []) } : {}),
          ...(r.kind === 'repeat' ? { repeat: repeatSettingsOf(r.settings) } : {}),
          parentId: r.parent_id,
          itemCount: r.item_count,
          placeholders: r.placeholders,
          imported: r.source_kind !== null,
          template: templates,
          ...(fromFolder.has(r.id) ? { fromFolder: true as const } : {}),
        });
        if (r.is_folder === 1) walk(r.id);
      }
    };
    walk(null);
    return out;
  }

  /** The presentations in a playlist, each once. */
  presentationsIn(playlistId: string): string[] {
    return this.db
      .prepare(
        'SELECT DISTINCT presentation_id FROM playlist_items WHERE playlist_id = ? AND deleted_at IS NULL AND presentation_id IS NOT NULL',
      )
      .pluck()
      .all(playlistId) as string[];
  }

  /** The sounds in each of these playlists, each once, in its order: one read for them all (alpha.33). */
  soundsIn(playlistIds: readonly string[]): Map<string, string[]> {
    const rows = this.db
      .prepare(
        `SELECT i.playlist_id, i.media_id FROM playlist_items i JOIN media m ON m.id = i.media_id
          WHERE i.playlist_id IN (SELECT value FROM json_each(?)) AND i.deleted_at IS NULL AND i.kind = 'media'
            AND m.kind = 'audio'
          ORDER BY i.playlist_id, i.position, i.rowid`,
      )
      .all(JSON.stringify(playlistIds)) as { playlist_id: string; media_id: string }[];
    const out = new Map(playlistIds.map((id) => [id, new Set<string>()]));
    for (const r of rows) out.get(r.playlist_id)?.add(r.media_id);
    return new Map([...out].map(([id, sounds]) => [id, [...sounds]]));
  }

  /** A playlist's items that are not removed, in order, with what they point at. */
  itemsOf(playlistId: string): PlaylistItemInfo[] {
    const rows = this.db
      .prepare(
        `SELECT i.id, i.kind, i.label, i.color, i.hint, i.category, i.presentation_id, i.media_id, i.order_mode, i.arrangement_id,
                  i.own_order, i.passage, i.timers, i.input_name, i.when_ends, i.trim_start_ms, i.trim_end_ms,
                  p.name AS presentation_name, p.deleted_at AS presentation_deleted, a.name AS arrangement_name,
                  m.name AS media_name, m.kind AS media_kind, m.missing AS media_missing, m.playable AS media_playable, m.format AS media_format,
                  p.slide_count AS presentation_slides, p.source_kind AS presentation_source, m.duration_ms AS media_duration, m.markers AS media_markers, m.source_path AS media_source, p.source_path AS presentation_path,
                  m.from_device AS media_device, p.from_device AS presentation_device,
                  EXISTS (SELECT 1 FROM smart_files sf WHERE sf.item_id = i.id AND sf.state = 'missing') AS smart_gone
             FROM playlist_items i
             LEFT JOIN presentations p ON p.id = i.presentation_id
             LEFT JOIN arrangements a ON a.id = i.arrangement_id
             LEFT JOIN media m ON m.id = i.media_id
            WHERE i.playlist_id = ? AND i.deleted_at IS NULL
            ORDER BY i.position, i.rowid`,
      )
      .all(playlistId) as ItemRow[];
    const passages = this.shastra.passagesThere(
      rows.flatMap((r) => (r.kind === 'shastra' ? (keyOf(r.passage) ?? []) : [])),
    );
    return rows.map((r) =>
      itemInfo(
        r,
        (key) => passages.has(JSON.stringify(key)),
        (name) => this.input(name),
      ),
    );
  }

  /** An imported M3U’s own label, kept on its row rather than renaming the library file. */
  setItemLabel(itemId: string, label: string): void {
    this.db
      .prepare('UPDATE playlist_items SET label = ? WHERE id = ? AND deleted_at IS NULL')
      .run(cutText(label, 200), itemId);
  }

  /** Saved playback choices. Reconcile only when the rows changed; a draw is never made while reading. */
  playOptions(playlistId: string): PlaylistPlayback {
    const row = this.db
      .prepare('SELECT shuffle, repeat_all, play_order, settings FROM playlists WHERE id = ?')
      .get(playlistId) as PlaybackRow | undefined;
    return playbackOf(row, this.order(playlistId));
  }

  /** Reconcile during the edit that adds or removes rows, never during a show read. */
  private keepPlayOrder(playlistId: string): void {
    const options = this.playOptions(playlistId);
    if (options.shuffle)
      this.db
        .prepare('UPDATE playlists SET play_order = ? WHERE id = ?')
        .run(JSON.stringify(options.playOrder), playlistId);
  }

  /** Draw the order only on the off-to-on change; changing Repeat all never redraws it. */
  setPlayOptions(playlistId: string, options: PlaylistPlayOptions): boolean {
    if (!this.activePlaylist(playlistId) || this.kindOf(playlistId) !== 'playlist') return false;
    return this.db.transaction(() => {
      const before = this.playOptions(playlistId);
      if (options.crossfadeMs !== undefined) {
        const row = this.db.prepare('SELECT settings FROM playlists WHERE id = ?').get(playlistId) as {
          settings: string | null;
        };
        this.db
          .prepare('UPDATE playlists SET settings = ? WHERE id = ?')
          .run(keepCrossfadeMs(row.settings, options.crossfadeMs), playlistId);
      }
      const order = before.playOrder.slice();
      if (options.shuffle && !before.shuffle) {
        for (let i = order.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [order[i], order[j]] = [order[j] ?? '', order[i] ?? ''];
        }
      }
      return (
        this.db
          .prepare('UPDATE playlists SET shuffle = ?, repeat_all = ?, play_order = ? WHERE id = ?')
          .run(options.shuffle ? 1 : 0, options.repeatAll ? 1 : 0, JSON.stringify(order), playlistId)
          .changes === 1
      );
    })();
  }

  /** A playlist's items as the show engine plays them, or null if the playlist does not exist (or was removed). */
  playItems(playlistId: string): PlayItem[] | null {
    // A template is never run: only playlists made from it are.
    if (!this.activePlaylist(playlistId)) return null;
    return orderedPlaylistItems(this.itemsOf(playlistId), this.playOptions(playlistId).playOrder).map(
      (item): PlayItem => {
        switch (item.kind) {
          case 'presentation':
            if (item.presentationName === null)
              return { id: item.id, kind: 'skip', why: `“${item.label}” is no longer in the library` };
            return {
              id: item.id,
              kind: 'presentation',
              presentationId: item.presentationId,
              label: item.label,
              timers: item.timers,
              // Its own order of slides (Session 55, Part 4b) as "item:<id>", which the engine's slide source reads.
              arrangementId:
                item.order.mode === 'presentation'
                  ? undefined
                  : item.order.mode === 'all'
                    ? null
                    : item.order.mode === 'slides'
                      ? ownOrderId(item.id)
                      : item.order.arrangementId,
            };
          case 'media':
            if (item.missing)
              return { id: item.id, kind: 'skip', why: `The file for “${item.label}” is missing` };
            if (item.unplayable !== null)
              return {
                id: item.id,
                kind: 'skip',
                why: `Drashti cannot play “${item.label}” (${item.unplayable})`,
              };
            return {
              id: item.id,
              kind: 'media',
              mediaId: item.mediaId,
              media: item.media,
              label: item.label,
              timers: item.timers,
              // What a video does when it ends (Session 55, Part 6): left out, the default.
              ...(item.media === 'video' && item.whenEnds ? { whenEnds: item.whenEnds } : {}),
            };
          case 'header':
            return {
              id: item.id,
              kind: 'skip',
              why: 'A header has nothing to show',
              label: item.label,
              header: true,
            };
          case 'placeholder':
            return {
              id: item.id,
              kind: 'skip',
              why:
                item.hint === null
                  ? `“${item.label}” is not filled in yet`
                  : `“${item.label}” was not found at import`,
            };
          case 'input': {
            // This computer's input of its name (Session 51), found again as the show reads the playlist.
            const found = this.input(item.name);
            if (!found)
              return {
                id: item.id,
                kind: 'skip',
                why: `The video input “${item.name}” is not on this computer`,
              };
            return { id: item.id, kind: 'input', inputId: found.id, label: item.label, timers: item.timers };
          }
          case 'shastra':
            // A passage plays like a presentation (shared/library/shastra.ts), while its text is loaded.
            return item.missing
              ? { id: item.id, kind: 'skip', why: `“${item.label}”: its book is not loaded` }
              : {
                  id: item.id,
                  kind: 'presentation',
                  presentationId: item.passageId,
                  label: item.label,
                  arrangementId: null,
                  timers: item.timers,
                };
        }
      },
    );
  }

  /**
   * The playlists shared with phones (Session 54), in the order they were shared, with their items' count. Only those
   * an earlier Drashti shared: its menu for it went in alpha.31, and no phone has read them since alpha.23.
   */
  sharedPlaylists(): { id: string; name: string; itemCount: number; fromFolder: boolean }[] {
    const fromFolder = this.fromFolderIds();
    return (
      this.db
        .prepare(
          `SELECT p.id, p.name,
                  (SELECT COUNT(*) FROM playlist_items i WHERE i.playlist_id = p.id AND i.deleted_at IS NULL) AS item_count
             FROM playlists p
            WHERE p.shared_at IS NOT NULL AND p.deleted_at IS NULL AND p.is_folder = 0 AND p.is_template = 0
            ORDER BY p.shared_at, p.rowid`,
        )
        .all() as { id: string; name: string; item_count: number }[]
    ).map((r) => ({ id: r.id, name: r.name, itemCount: r.item_count, fromFolder: fromFolder.has(r.id) }));
  }

  /** Whether a playlist is shared with phones now (Session 54). */
  isShared(id: string): boolean {
    return (
      this.db
        .prepare(
          'SELECT 1 FROM playlists WHERE id = ? AND shared_at IS NOT NULL AND deleted_at IS NULL AND is_template = 0 AND is_folder = 0',
        )
        .get(id) !== undefined
    );
  }

  /**
   * Whether a playlist shared with phones has this media item now (Session 54, D3), as the phones list them: a
   * Remote may then play a sound of it on the device, and never a sound no shared playlist has.
   */
  isSharedMedia(mediaId: string): boolean {
    return (
      this.db
        .prepare(
          `SELECT 1 FROM playlist_items
            WHERE playlist_id IN (SELECT id FROM playlists
                                   WHERE shared_at IS NOT NULL AND deleted_at IS NULL AND is_folder = 0 AND is_template = 0)
              AND media_id = ? AND kind = 'media' AND deleted_at IS NULL
            LIMIT 1`,
        )
        .get(nowInLibrary(this.db)(mediaId)) !== undefined
    );
  }

  /** Whether a playlist is a sabha template. */
  isTemplate(id: string): boolean {
    const row = this.db.prepare('SELECT is_template FROM playlists WHERE id = ?').get(id) as
      { is_template: number } | undefined;
    return row?.is_template === 1;
  }

  /**
   * What an id names among the playlists (Session 56, Simple Mode's bounds): a playlist (a smart, Repeat Slides or
   * folder playlist too), a folder of playlists, or a template; a deleted one too (for its Undo). Null: none.
   */
  kindOf(id: string): 'playlist' | 'folder' | 'template' | null {
    this.kindStmt ??= this.db.prepare('SELECT is_folder, is_template FROM playlists WHERE id = ?');
    const row = this.kindStmt.get(id);
    if (!row) return null;
    if (row.is_template === 1) return 'template';
    return row.is_folder === 1 ? 'folder' : 'playlist';
  }

  /** Whether a playlist (never a template; neither deleted) has a row of this picture, video or sound now (Session 56). */
  listsMedia(mediaId: string): boolean {
    return this.lists("kind = 'media' AND media_id = ?", nowInLibrary(this.db)(mediaId));
  }

  /** Whether a playlist (never a template; neither deleted) has a row of this presentation now (Session 56). */
  listsPresentation(presentationId: string): boolean {
    return this.lists("kind = 'presentation' AND presentation_id = ?", presentationId);
  }

  private lists(row: string, id: string): boolean {
    return (
      this.db
        .prepare(
          `SELECT 1 FROM playlist_items
            WHERE ${row} AND deleted_at IS NULL
              AND playlist_id IN (SELECT id FROM playlists WHERE deleted_at IS NULL AND is_folder = 0 AND is_template = 0)
            LIMIT 1`,
        )
        .get(id) !== undefined
    );
  }

  /** An existing non-template playlist that can be opened and played. */
  activePlaylist(id: string): boolean {
    return this.isOpenPlaylist(id, false) && !this.isTemplate(id);
  }

  /** Whether the given row is still in the playlist. */
  activeItem(playlistId: string, itemId: string): boolean {
    return (
      this.db
        .prepare('SELECT 1 FROM playlist_items WHERE playlist_id = ? AND id = ? AND deleted_at IS NULL')
        .get(playlistId, itemId) !== undefined
    );
  }

  /** A presentation or passage in an active playlist, in the exact row when played from a cursor. */
  playsPresentation(presentationId: string, from?: { playlistId: string; itemId: string }): boolean {
    if (from === undefined) {
      const key = parsePassageId(presentationId);
      return key
        ? this.lists("kind = 'shastra' AND passage = ?", JSON.stringify(key))
        : this.listsPresentation(presentationId);
    }
    const item = this.db
      .prepare(
        'SELECT kind, presentation_id, passage FROM playlist_items WHERE playlist_id = ? AND id = ? AND deleted_at IS NULL',
      )
      .get(from.playlistId, from.itemId) as
      { kind: string; presentation_id: string | null; passage: string | null } | undefined;
    if (item?.kind === 'presentation') return item.presentation_id === presentationId;
    const key = item?.kind === 'shastra' ? keyOf(item.passage) : null;
    return key !== null && passageId(key) === presentationId;
  }

  private isOpenPlaylist(id: string, folder: boolean): boolean {
    const row = this.db
      .prepare('SELECT is_folder FROM playlists WHERE id = ? AND deleted_at IS NULL')
      .get(id) as { is_folder: number } | undefined;
    return row?.is_folder === (folder ? 1 : 0);
  }

  /**
   * A new playlist or folder, last in its folder (or at the top level); or
   * a template (always at the top level, apart from the playlists). Null if
   * that folder is gone.
   */
  create(name: string, parentId: string | null, isFolder: boolean, template = false): string | null {
    if (parentId !== null && (template || !this.isOpenPlaylist(parentId, true))) return null;
    const id = randomUUID();
    this.db.transaction(() => {
      const next = (
        this.db
          .prepare(
            'SELECT COALESCE(MAX(position), -1) + 1 AS next FROM playlists WHERE parent_id IS ? AND deleted_at IS NULL',
          )
          .get(parentId) as { next: number }
      ).next;
      this.db
        .prepare(
          'INSERT INTO playlists (id, parent_id, name, is_folder, position, is_template) VALUES (?, ?, ?, ?, ?, ?)',
        )
        .run(id, parentId, name, isFolder && !template ? 1 : 0, next, template ? 1 : 0);
    })();
    return id;
  }

  /**
   * A library folder’s one playlist (QA25-FOLDERLIST-1/2). Its identity lives on the folder, so a rename or
   * restart cannot make another. Items already present, including a converted original’s copy, stay single.
   * Null for an invalid destination or batch; creation, association and additions commit together.
   */
  addToFolder(folderId: string, given: readonly NewItem[]): { playlistId: string; ids: string[] } | null {
    if (given.length === 0) return null;
    const invalid = new Error('The folder items could not be added.');
    try {
      return this.db.transaction(() => {
        const folder = this.db
          .prepare(
            `SELECT name, json_extract(settings, '$.libraryPlaylistId') AS playlistId FROM playlists
            WHERE id = ? AND is_folder = 1 AND is_template = 0 AND deleted_at IS NULL`,
          )
          .get(folderId) as { name: string; playlistId: string | null } | undefined;
        if (!folder) return null;
        const child = this.db
          .prepare(
            `SELECT id FROM playlists WHERE parent_id = ? AND is_folder = 0 AND is_template = 0
             AND kind = 'normal' AND deleted_at IS NULL AND ${folder.playlistId ? 'id = ?' : 'name = ?'}
           ORDER BY position, rowid LIMIT 1`,
          )
          .get(folderId, folder.playlistId ?? folder.name) as { id: string } | undefined;
        const playlistId = child?.id ?? this.create(folder.name, folderId, false);
        if (!playlistId) return null;
        const copy = this.landsOn();
        const key = (item: NewItem): string => {
          switch (item.kind) {
            case 'presentation':
              return `presentation:${item.presentationId}`;
            case 'media':
              return `media:${copy(item.mediaId)}`;
            case 'header':
              return `header:${item.label}`;
            case 'shastra':
              return `shastra:${item.passageId}`;
            case 'input':
              return `input:${item.name}`;
          }
        };
        const seen = new Set(
          this.itemsOf(playlistId).flatMap((item) => (item.kind === 'placeholder' ? [] : [key(item)])),
        );
        const fresh = given.filter((item) => {
          const identity = key(item);
          if (seen.has(identity)) return false;
          seen.add(identity);
          return true;
        });
        const ids = fresh.length > 0 ? this.addItems(playlistId, null, fresh) : [];
        if (ids.length !== fresh.length) throw invalid;
        this.db
          .prepare(
            "UPDATE playlists SET settings = json_set(COALESCE(settings, '{}'), '$.libraryPlaylistId', ?) WHERE id = ?",
          )
          .run(playlistId, folderId);
        return { playlistId, ids };
      })();
    } catch (error) {
      if (error === invalid) return null;
      throw error;
    }
  }

  /**
   * A new playlist at the top of the list, not in a folder (Session 26c: a Dropbox folder's playlist, opened
   * as it is made). Its id.
   */
  createAtTop(name: string): string {
    const id = randomUUID();
    this.db
      .prepare(
        `INSERT INTO playlists (id, parent_id, name, is_folder, position, is_template)
         VALUES (?, NULL, ?, 0, (SELECT COALESCE(MIN(position), 0) - 1 FROM playlists WHERE parent_id IS NULL), 0)`,
      )
      .run(id, name);
    return id;
  }

  /**
   * A new playlist at the top of the list with its first things in it (alpha.33: Simple Mode's, made with the first
   * thing added), in one write: a stop half way leaves no empty one. Null, and nothing made, when none of them is there.
   */
  startWith(name: string, items: readonly NewItem[]): { playlistId: string; ids: string[] } | null {
    const nothing = new Error('Nothing to start the playlist with.');
    try {
      return this.db.transaction(() => {
        const playlistId = this.createAtTop(name);
        const ids = this.addItems(playlistId, null, items);
        if (ids.length === 0) throw nothing;
        return { playlistId, ids };
      })();
    } catch (error) {
      if (error === nothing) return null;
      throw error;
    }
  }

  /**
   * The empty playlists an older Drashti made by itself at each look at Simple Mode, and nobody used, go for good
   * (alpha.33): at the top of the list (a person's are made at its end), `itsOwn` by name, never holding a row, renamed,
   * shared or changed. How many.
   */
  removeUnused(itsOwn: (name: string, made: Date) => boolean): number {
    const rows = this.db
      .prepare(
        `SELECT id, name, created_at FROM playlists p
          WHERE parent_id IS NULL AND position < 0 AND is_folder = 0 AND is_template = 0 AND kind = 'normal'
            AND settings IS NULL AND source_kind IS NULL AND shared_at IS NULL AND deleted_at IS NULL
            AND updated_at = created_at AND NOT EXISTS (SELECT 1 FROM playlist_items WHERE playlist_id = p.id)`,
      )
      .all() as { id: string; name: string; created_at: string }[];
    const gone = rows.filter((r) => itsOwn(r.name, new Date(r.created_at)));
    const drop = this.db.prepare('DELETE FROM playlists WHERE id = ?');
    this.db.transaction(() => {
      for (const { id } of gone) drop.run(id);
    })();
    return gone.length;
  }

  /** Every playlist's and folder's id, never a template's or a deleted one's: what the log says is there. */
  idsNow(): { id: string; isFolder: boolean }[] {
    return (
      this.db
        .prepare(
          'SELECT id, is_folder FROM playlists WHERE deleted_at IS NULL AND is_template = 0 ORDER BY position, rowid',
        )
        .all() as { id: string; is_folder: number }[]
    ).map((r) => ({ id: r.id, isFolder: r.is_folder === 1 }));
  }

  /** Mark a plain playlist as made from a folder (Session 44: a Dropbox folder link's), so it is shown a folder at a time. */
  markFromFolder(id: string): void {
    this.db
      .prepare("UPDATE playlists SET settings = ? WHERE id = ? AND kind = 'normal'")
      .run(FROM_FOLDER_SETTINGS, id);
  }

  /**
   * The playlists made from a folder (Session 44, playlists/folder-origin.ts): smart ones, plain ones marked so,
   * and plain ones an earlier version made from a folder link, whose files lie in the folders their headers name
   * (marked as they are found). Those are looked at once in a run (alpha.31): only an earlier version left any, and read
   * again at every change of a playlist, every row of every playlist held the main process up.
   */
  fromFolderIds(): Set<string> {
    const out = new Set<string>();
    const playlists = this.db
      .prepare(
        "SELECT id, kind, settings FROM playlists WHERE deleted_at IS NULL AND is_folder = 0 AND is_template = 0 AND kind IN ('smart', 'normal')",
      )
      .all() as { id: string; kind: PlaylistKind; settings: string | null }[];
    for (const p of playlists) if (p.kind === 'smart' || markedFromFolder(p.settings)) out.add(p.id);
    // The rest that have headers: does each part's file lie where its header says?
    const plain = playlists.map((p) => p.id).filter((id) => !out.has(id) && !this.lookedAt.has(id));
    if (plain.length === 0) return out;
    const rows = this.db
      .prepare(
        `SELECT i.playlist_id, i.kind, i.label, COALESCE(m.source_path, pr.source_path) AS file
           FROM playlist_items i
           LEFT JOIN media m ON m.id = i.media_id
           LEFT JOIN presentations pr ON pr.id = i.presentation_id
          WHERE i.deleted_at IS NULL AND i.playlist_id IN (
            SELECT h.playlist_id FROM playlist_items h
             WHERE h.playlist_id IN (SELECT value FROM json_each(?)) AND h.kind = 'header' AND h.deleted_at IS NULL)
          ORDER BY i.playlist_id, i.position`,
      )
      .all(JSON.stringify(plain)) as {
      playlist_id: string;
      kind: string;
      label: string;
      file: string | null;
    }[];
    for (const id of plain) this.lookedAt.add(id);
    const files = new Map<string, PartFile[]>();
    let part = '';
    let current = '';
    for (const r of rows) {
      if (r.playlist_id !== current) {
        current = r.playlist_id;
        part = '';
      }
      if (r.kind === 'header') part = r.label;
      else if (r.file !== null) {
        const found = files.get(r.playlist_id) ?? [];
        files.set(r.playlist_id, found);
        found.push({ part, file: r.file });
      }
    }
    // Seen once as made from a folder, it is marked so: something added later from elsewhere (a kirtan, a
    // file from the desktop) never undoes it.
    for (const [id, found] of files)
      if (filesFitFolders(found)) {
        this.markFromFolder(id);
        out.add(id);
      }
    return out;
  }

  /**
   * A smart playlist following `folder` (Session 26c), at the top of the list, not in a folder. Its id.
   */
  createSmart(name: string, folder: string): string {
    const id = this.createAtTop(name);
    this.db
      .prepare("UPDATE playlists SET kind = 'smart', settings = ? WHERE id = ?")
      .run(JSON.stringify({ folder }), id);
    return id;
  }

  /**
   * A new Repeat Slides playlist (Session 26d), last in its folder (or at the top level), going round with
   * the settings to begin with. Null if that folder is gone.
   */
  createRepeat(name: string, parentId: string | null): string | null {
    const id = this.create(name, parentId, false);
    if (id)
      this.db
        .prepare("UPDATE playlists SET kind = 'repeat', settings = ? WHERE id = ?")
        .run(JSON.stringify(DEFAULT_REPEAT), id);
    return id;
  }

  /** A Repeat Slides playlist's name and settings, or null when it is not one (or is deleted). */
  repeatPlaylist(id: string): { name: string; settings: RepeatSettings } | null {
    const row = this.db
      .prepare("SELECT name, settings FROM playlists WHERE id = ? AND kind = 'repeat' AND deleted_at IS NULL")
      .get(id) as { name: string; settings: string | null } | undefined;
    return row ? { name: row.name, settings: repeatSettingsOf(row.settings) } : null;
  }

  /** Change a Repeat Slides playlist's settings (checked by the caller). */
  setRepeatSettings(id: string, settings: RepeatSettings): boolean {
    return (
      this.db
        .prepare("UPDATE playlists SET settings = ? WHERE id = ? AND kind = 'repeat' AND deleted_at IS NULL")
        .run(JSON.stringify(settings), id).changes === 1
    );
  }

  /**
   * Why these items cannot be added to the playlist, or null: a Repeat Slides playlist takes no videos or
   * sounds (Session 26d).
   */
  refusal(playlistId: string, items: readonly NewItem[]): string | null {
    const media = items.flatMap((i) => (i.kind === 'media' ? [i.mediaId] : []));
    const inputs = items.some((i) => i.kind === 'input');
    if ((media.length === 0 && !inputs) || this.repeatPlaylist(playlistId) === null) return null;
    // A video input (Session 51) is live video: it cannot go round either.
    if (inputs) return REPEAT_REFUSES;
    const kind = this.db.prepare('SELECT kind FROM media WHERE id = ?');
    const moving = media.some((id) => (kind.get(id) as { kind: string } | undefined)?.kind !== 'image');
    return moving ? REPEAT_REFUSES : null;
  }

  /**
   * Point an item at what its file became, in place (Session 26c: a smart playlist's changed file). A media
   * item takes the new media's name (or its own, NewItem), and leaves the trim of the old one behind; nothing changes
   * for a different kind of item.
   */
  retarget(itemId: string, to: NewItem): boolean {
    if (to.kind === 'media')
      return (
        this.db
          .prepare(
            `UPDATE playlist_items SET media_id = @to, label = COALESCE(@name, (SELECT name FROM media WHERE id = @to)),
                    trim_start_ms = CASE WHEN media_id = @to THEN trim_start_ms END,
                    trim_end_ms = CASE WHEN media_id = @to THEN trim_end_ms END
              WHERE id = @item AND kind = 'media' AND EXISTS (SELECT 1 FROM media WHERE id = @to)`,
          )
          .run({ to: to.mediaId, name: to.name ?? null, item: itemId }).changes === 1
      );
    if (to.kind === 'presentation')
      return (
        this.db
          .prepare(
            `UPDATE playlist_items SET presentation_id = @to,
                    own_order = CASE WHEN presentation_id = @to THEN own_order ELSE NULL END
              WHERE id = @item AND kind = 'presentation' AND EXISTS (SELECT 1 FROM presentations WHERE id = @to)`,
          )
          .run({ to: to.presentationId, item: itemId }).changes === 1
      );
    return false;
  }

  /** Copy items into a playlist at its end (headers, presentations, media and slots), in one go. */
  private copyItems(to: string, items: readonly CopyItem[]): void {
    const insert = this.db.prepare(
      `INSERT INTO playlist_items (id, playlist_id, position, kind, presentation_id, media_id, label, color, hint, category, order_mode, arrangement_id, own_order, passage, timers, input_name, when_ends, trim_start_ms, trim_end_ms)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    // An item on a converted original (added before Session 51) is copied onto its copy.
    const copy = copyFinder(this.db);
    const start = this.order(to).length;
    items.forEach((item, i) => {
      insert.run(
        randomUUID(),
        to,
        start + i,
        item.kind,
        item.kind === 'presentation' ? item.presentationId : null,
        item.kind === 'media' ? copy(item.mediaId) : null,
        item.label,
        item.kind === 'header' ? item.color : null,
        item.kind === 'placeholder' ? item.hint : null,
        item.kind === 'placeholder' ? item.category : null,
        item.kind === 'presentation' ? item.orderMode : 'presentation',
        item.kind === 'presentation' ? item.arrangementId : null,
        item.kind === 'presentation' ? item.ownOrder : null,
        item.kind === 'shastra' ? item.passage : null,
        item.kind === 'header' || item.kind === 'placeholder' ? null : (item.timers ?? null),
        item.kind === 'input' ? item.name : null,
        item.kind === 'media' ? (item.whenEnds ?? null) : null,
        item.kind === 'media' ? (item.trimStartMs ?? null) : null,
        item.kind === 'media' ? (item.trimEndMs ?? null) : null,
      );
    });
  }

  /** A playlist's items as stored, for copying. */
  private storedItems(playlistId: string) {
    return this.db
      .prepare(
        `SELECT i.id, i.kind, i.label, i.color, i.hint, i.category, i.presentation_id, i.media_id, i.order_mode, i.arrangement_id,
                i.own_order, i.passage, i.timers, i.input_name, i.when_ends, i.trim_start_ms, i.trim_end_ms, k.category AS kirtan_category, p.deleted_at AS presentation_deleted
           FROM playlist_items i
           LEFT JOIN presentations p ON p.id = i.presentation_id
           LEFT JOIN kirtans k ON k.presentation_id = i.presentation_id
          WHERE i.playlist_id = ? AND i.deleted_at IS NULL ORDER BY i.position, i.rowid`,
      )
      .all(playlistId) as {
      id: string;
      kind: 'presentation' | 'media' | 'header' | 'placeholder' | 'shastra' | 'input';
      label: string;
      color: string | null;
      hint: string | null;
      category: string | null;
      presentation_id: string | null;
      media_id: string | null;
      order_mode: string;
      arrangement_id: string | null;
      own_order: string | null;
      passage: string | null;
      timers: string | null;
      input_name: string | null;
      when_ends: string | null;
      trim_start_ms: number | null;
      trim_end_ms: number | null;
      kirtan_category: string | null;
      presentation_deleted: string | null;
    }[];
  }

  /**
   * A new template from a playlist: its headers, media and presentations as
   * they are, except the items named as slots, which become slots named
   * after the kirtan's category (else the item), with that category for the
   * search. Placeholders stay slots. Null if the playlist is gone.
   */
  saveAsTemplate(playlistId: string, name: string, slots: readonly string[]): string | null {
    if (!this.isOpenPlaylist(playlistId, false)) return null;
    return this.db.transaction(() => {
      const id = this.create(name, null, false, true);
      if (!id) return null;
      const slot = new Set(slots);
      this.copyItems(
        id,
        this.storedItems(playlistId).flatMap((r): CopyItem[] => {
          if (r.kind === 'header') return [{ kind: 'header', label: r.label, color: r.color }];
          if (r.kind === 'media' && r.media_id)
            return [
              {
                kind: 'media',
                mediaId: r.media_id,
                label: r.label,
                timers: r.timers,
                whenEnds: r.when_ends,
                trimStartMs: r.trim_start_ms,
                trimEndMs: r.trim_end_ms,
              },
            ];
          // A video input (Session 51) stays as it is, named as it was.
          if (r.kind === 'input' && r.input_name !== null)
            return [{ kind: 'input', name: r.input_name, label: r.label, timers: r.timers }];
          // A passage stays as it is, or becomes a slot that asks for one.
          if (r.kind === 'shastra' && r.passage !== null)
            return slot.has(r.id)
              ? [{ kind: 'placeholder', label: r.label, hint: null, category: SHASTRA_SLOT }]
              : [{ kind: 'shastra', passage: r.passage, label: r.label, timers: r.timers }];
          if (r.kind === 'placeholder' || (r.kind === 'presentation' && slot.has(r.id)))
            return [
              {
                kind: 'placeholder',
                label: r.kind === 'placeholder' ? r.label : (r.kirtan_category ?? r.label),
                hint: null,
                category: r.kind === 'placeholder' ? r.category : r.kirtan_category,
              },
            ];
          if (r.kind === 'presentation' && r.presentation_id && r.presentation_deleted === null)
            return [
              {
                kind: 'presentation',
                presentationId: r.presentation_id,
                label: r.label,
                orderMode: r.order_mode,
                arrangementId: r.arrangement_id,
                ownOrder: r.own_order,
                timers: r.timers,
              },
            ];
          return [];
        }),
      );
      return id;
    })();
  }

  /**
   * A new playlist from a template, in this folder (or at the top level):
   * every item of the template, with its slots ready to fill. Null if the
   * template or the folder is gone.
   */
  newFromTemplate(templateId: string, name: string, parentId: string | null): string | null {
    if (!this.isTemplate(templateId) || !this.isOpenPlaylist(templateId, false)) return null;
    return this.db.transaction(() => {
      const id = this.create(name, parentId, false);
      if (!id) return null;
      this.copyItems(
        id,
        this.storedItems(templateId).flatMap((r): CopyItem[] => {
          if (r.kind === 'header') return [{ kind: 'header', label: r.label, color: r.color }];
          if (r.kind === 'media' && r.media_id)
            return [
              {
                kind: 'media',
                mediaId: r.media_id,
                label: r.label,
                timers: r.timers,
                whenEnds: r.when_ends,
                trimStartMs: r.trim_start_ms,
                trimEndMs: r.trim_end_ms,
              },
            ];
          if (r.kind === 'placeholder')
            return [{ kind: 'placeholder', label: r.label, hint: null, category: r.category }];
          if (r.kind === 'shastra' && r.passage !== null)
            return [{ kind: 'shastra', passage: r.passage, label: r.label, timers: r.timers }];
          if (r.kind === 'input' && r.input_name !== null)
            return [{ kind: 'input', name: r.input_name, label: r.label, timers: r.timers }];
          if (r.presentation_id && r.presentation_deleted === null)
            return [
              {
                kind: 'presentation',
                presentationId: r.presentation_id,
                label: r.label,
                orderMode: r.order_mode,
                arrangementId: r.arrangement_id,
                ownOrder: r.own_order,
                timers: r.timers,
              },
            ];
          return [];
        }),
      );
      return id;
    })();
  }

  /**
   * A copy of a playlist (Session 55, Part 4: Duplicate, the owner's idea P): "<name> copy", right after it in its
   * folder, with every row in its order as it is (headers, presentations with their own order, media, passages, video
   * inputs, slots and what an import could not find, with their timer cues), and its kind and settings (a Repeat Slides
   * playlist goes round the same; one made from a folder is shown a folder at a time; a smart playlist's copy is an
   * ordinary playlist of its files as they are now, following no folder). Not shared with phones. Null when it is gone,
   * or is a folder or a template.
   */
  duplicate(playlistId: string): string | null {
    const row = this.db
      .prepare(
        'SELECT name, parent_id, position, kind, settings, is_folder, is_template FROM playlists WHERE id = ? AND deleted_at IS NULL',
      )
      .get(playlistId) as
      | {
          name: string;
          parent_id: string | null;
          position: number;
          kind: PlaylistKind;
          settings: string | null;
          is_folder: number;
          is_template: number;
        }
      | undefined;
    if (!row || row.is_folder === 1 || row.is_template === 1) return null;
    return this.db.transaction(() => {
      const id = randomUUID();
      // Right after it: the ones after it move down a place.
      this.db
        .prepare('UPDATE playlists SET position = position + 1 WHERE parent_id IS ? AND position > ?')
        .run(row.parent_id, row.position);
      const smart = row.kind === 'smart';
      this.db
        .prepare(
          'INSERT INTO playlists (id, parent_id, name, is_folder, position, is_template, kind, settings) VALUES (?, ?, ?, 0, ?, 0, ?, ?)',
        )
        .run(
          id,
          row.parent_id,
          cutText(`${row.name} copy`, 200),
          row.position + 1,
          smart ? 'normal' : row.kind,
          smart ? FROM_FOLDER_SETTINGS : row.settings,
        );
      this.copyItems(
        id,
        this.storedItems(playlistId).flatMap((r): CopyItem[] => {
          if (r.kind === 'header') return [{ kind: 'header', label: r.label, color: r.color }];
          if (r.kind === 'media' && r.media_id)
            return [
              {
                kind: 'media',
                mediaId: r.media_id,
                label: r.label,
                timers: r.timers,
                whenEnds: r.when_ends,
                trimStartMs: r.trim_start_ms,
                trimEndMs: r.trim_end_ms,
              },
            ];
          if (r.kind === 'placeholder')
            return [{ kind: 'placeholder', label: r.label, hint: r.hint, category: r.category }];
          if (r.kind === 'shastra' && r.passage !== null)
            return [{ kind: 'shastra', passage: r.passage, label: r.label, timers: r.timers }];
          if (r.kind === 'input' && r.input_name !== null)
            return [{ kind: 'input', name: r.input_name, label: r.label, timers: r.timers }];
          if (r.kind === 'presentation' && r.presentation_id)
            return [
              {
                kind: 'presentation',
                presentationId: r.presentation_id,
                label: r.label,
                orderMode: r.order_mode,
                arrangementId: r.arrangement_id,
                ownOrder: r.own_order,
                timers: r.timers,
              },
            ];
          return [];
        }),
      );
      // Its own draw, over its own rows; the crossfade is in the settings already.
      const { shuffle, repeatAll } = this.playOptions(playlistId);
      if (shuffle || repeatAll) this.setPlayOptions(id, { shuffle, repeatAll });
      return id;
    })();
  }

  /** A slot (a place to fill each time) in a playlist or template, at a position or the end. */
  addSlot(playlistId: string, at: number | null, label: string, category: string | null): string | null {
    if (!this.isOpenPlaylist(playlistId, false)) return null;
    return this.db.transaction(() => {
      const id = randomUUID();
      this.db
        .prepare(
          "INSERT INTO playlist_items (id, playlist_id, position, kind, label, category) VALUES (?, ?, ?, 'placeholder', ?, ?)",
        )
        .run(id, playlistId, POSITION_MAX, label, category);
      const current = this.order(playlistId).filter((x) => x !== id);
      const where = at === null ? current.length : Math.max(0, Math.min(at, current.length));
      this.renumber(playlistId, [...current.slice(0, where), id, ...current.slice(where)]);
      return id;
    })();
  }

  /**
   * The operator opened a playlist on Main (Session 14): it counts as this
   * week's for nodes from now. Returns true when it did not count before
   * (nothing about it was newer than `recentSince`), so what nodes copy changes.
   */
  markOpened(id: string, recentSince: string): boolean {
    const row = this.db
      .prepare(
        `SELECT max(created_at, coalesce(updated_at, ''), coalesce(opened_at, '')) AS latest
           FROM playlists WHERE id = ? AND is_folder = 0 AND deleted_at IS NULL`,
      )
      .get(id) as { latest: string | null } | undefined;
    if (!row) return false;
    this.db.prepare(`UPDATE playlists SET opened_at = ${NOW} WHERE id = ?`).run(id);
    return (row.latest ?? '') < recentSince;
  }

  /**
   * Today's Recent (alpha.28 UI pass, P8; the owner's yes to the pass's one read-only call): the playlists last made,
   * changed (a row too: the items' triggers move updated_at on) or opened on Main, newest first, RECENT_MAX at most.
   * Never a folder, a template or a deleted playlist. A read only.
   */
  recent(): RecentPlaylist[] {
    return this.db
      .prepare(
        `SELECT id, max(coalesce(created_at, ''), coalesce(updated_at, ''), coalesce(opened_at, '')) AS at
           FROM playlists WHERE is_folder = 0 AND is_template = 0 AND deleted_at IS NULL
          ORDER BY at DESC, rowid DESC LIMIT ?`,
      )
      .all(RECENT_MAX) as RecentPlaylist[];
  }

  rename(id: string, name: string): boolean {
    return this.db.transaction(() => {
      // The folder’s automatically chosen playlist keeps its identity and follows the folder’s name.
      this.db
        .prepare(
          `UPDATE playlists SET name = ?, updated_at = ${NOW}
          WHERE parent_id = ? AND deleted_at IS NULL AND id = (
            SELECT json_extract(settings, '$.libraryPlaylistId') FROM playlists
             WHERE id = ? AND is_folder = 1 AND deleted_at IS NULL)`,
        )
        .run(name, id, id);
      return (
        this.db
          .prepare(`UPDATE playlists SET name = ?, updated_at = ${NOW} WHERE id = ? AND deleted_at IS NULL`)
          .run(name, id).changes === 1
      );
    })();
  }

  /** Remove playlists or folders (a folder with everything in it). Returns every id removed, for Undo. */
  remove(ids: readonly string[]): string[] {
    const removed: string[] = [];
    this.db.transaction(() => {
      const subtree = this.db.prepare(
        `WITH RECURSIVE sub(id) AS (
           SELECT id FROM playlists WHERE id = ? AND deleted_at IS NULL
           UNION ALL SELECT p.id FROM playlists p JOIN sub ON p.parent_id = sub.id WHERE p.deleted_at IS NULL
         ) SELECT id FROM sub`,
      );
      const mark = this.db.prepare(
        `UPDATE playlists SET deleted_at = ${NOW} WHERE id = ? AND deleted_at IS NULL`,
      );
      for (const id of ids) {
        for (const row of subtree.all(id) as { id: string }[])
          if (mark.run(row.id).changes === 1) removed.push(row.id);
      }
    })();
    return removed;
  }

  /**
   * Bring back removed playlists and folders (Undo). A folder one was in, deleted since by another helper, comes back
   * around it: in a deleted folder it was in no list, and went for good with it (alpha.33).
   */
  restore(ids: readonly string[]): string[] {
    const stmt = this.db.prepare(
      'UPDATE playlists SET deleted_at = NULL WHERE id = ? AND deleted_at IS NOT NULL',
    );
    const folders = this.db.prepare(
      `WITH RECURSIVE up(id) AS (
         SELECT parent_id FROM playlists WHERE id = ?
         UNION SELECT p.parent_id FROM playlists p JOIN up ON p.id = up.id
       ) UPDATE playlists SET deleted_at = NULL WHERE id IN (SELECT id FROM up) AND deleted_at IS NOT NULL`,
    );
    return this.db.transaction(() => {
      const restored = ids.filter((id) => stmt.run(id).changes === 1);
      for (const id of restored) folders.run(id);
      return restored;
    })();
  }

  /** The same (`order`) of several playlists in one read: the tree's, asked again at every change (alpha.33). */
  private orders(playlistIds: readonly string[]): Map<string, string[]> {
    const out = new Map(playlistIds.map((id): [string, string[]] => [id, []]));
    if (out.size === 0) return out;
    const rows = this.db
      .prepare(
        `SELECT playlist_id, id FROM playlist_items
          WHERE playlist_id IN (SELECT value FROM json_each(?)) AND deleted_at IS NULL
          ORDER BY playlist_id, position, rowid`,
      )
      .all(JSON.stringify(playlistIds)) as { playlist_id: string; id: string }[];
    for (const r of rows) out.get(r.playlist_id)?.push(r.id);
    return out;
  }

  /** The ids of a playlist's items that are not removed, in order. */
  private order(playlistId: string): string[] {
    return (
      this.db
        .prepare(
          'SELECT id FROM playlist_items WHERE playlist_id = ? AND deleted_at IS NULL ORDER BY position, rowid',
        )
        .all(playlistId) as { id: string }[]
    ).map((r) => r.id);
  }

  /**
   * A playlist's rows, in the order `ids` gives. The rows taken out are numbered too, each after the row it stood behind
   * (the first ones first): left with their old numbers, Undo put them back among rows numbered since (alpha.33).
   */
  private renumber(playlistId: string, ids: readonly string[]): void {
    const rows = this.db
      .prepare(
        'SELECT id, position, deleted_at IS NOT NULL AS gone FROM playlist_items WHERE playlist_id = ? ORDER BY position, rowid',
      )
      .all(playlistId) as { id: string; position: number; gone: number }[];
    const first: string[] = [];
    const withGone = new Map(ids.map((id) => [id, [id]]));
    let behind = first;
    for (const r of rows)
      if (r.gone === 0) behind = withGone.get(r.id) ?? behind;
      else behind.push(r.id);
    const was = new Map(rows.map((r) => [r.id, r.position]));
    const stmt = this.db.prepare('UPDATE playlist_items SET position = ? WHERE id = ?');
    [...first, ...[...withGone.values()].flat()].forEach((id, i) => {
      if (was.get(id) !== i) stmt.run(i, id);
    });
    this.keepPlayOrder(playlistId);
  }

  /**
   * The file one given lands on: its converted copy (copyFinder), and for one merged into another as it was copied
   * (alpha.33), which a window's list may still name, that one.
   */
  private landsOn(): (mediaId: string) => string {
    const [now, copy] = [nowInLibrary(this.db), copyFinder(this.db)];
    return (mediaId) => copy(now(mediaId));
  }

  /**
   * Add presentations, media or headers to a playlist at a position (the end
   * when it is null). Returns the new items' ids; none if the playlist is
   * gone or something added does not exist.
   */
  addItems(playlistId: string, at: number | null, given: readonly NewItem[]): string[] {
    // A converted original lands on its copy (Session 51), as every item that had it was moved there.
    const copy = this.landsOn();
    const items = given.map((item): NewItem =>
      item.kind === 'media' ? { ...item, mediaId: copy(item.mediaId) } : item,
    );
    if (!this.isOpenPlaylist(playlistId, false) || this.refusal(playlistId, items) !== null) return [];
    const presentationName = this.db.prepare(
      'SELECT name FROM presentations WHERE id = ? AND deleted_at IS NULL',
    );
    // Never media deleted from the library (Session 26a).
    const mediaName = this.db.prepare('SELECT name FROM media WHERE id = ? AND deleted_at IS NULL');
    const insert = this.db.prepare(
      'INSERT INTO playlist_items (id, playlist_id, position, kind, presentation_id, media_id, label, passage, input_name) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    );
    // Every item must exist before anything is written: a video input on this computer (Session 51), named as
    // Media names it.
    const labels: string[] = [];
    const passages: (string | null)[] = [];
    for (const item of items) {
      const key = item.kind === 'shastra' ? parsePassageId(item.passageId) : null;
      const display = key ? this.shastra.display(key) : null;
      const row =
        item.kind === 'presentation'
          ? (presentationName.get(item.presentationId) as { name: string } | undefined)
          : item.kind === 'media'
            ? (mediaName.get(item.mediaId) as { name: string } | undefined)
            : item.kind === 'shastra'
              ? display === null
                ? undefined
                : { name: display }
              : item.kind === 'input'
                ? (this.input(item.name) ?? undefined)
                : { name: item.label };
      if (!row) return [];
      labels.push(item.kind === 'media' ? (item.name ?? row.name) : row.name);
      passages.push(key ? JSON.stringify(key) : null);
    }
    return this.db.transaction(() => {
      const ids: string[] = items.map((item, i) => {
        const id = randomUUID();
        insert.run(
          id,
          playlistId,
          POSITION_MAX,
          item.kind,
          item.kind === 'presentation' ? item.presentationId : null,
          item.kind === 'media' ? item.mediaId : null,
          labels[i] ?? '',
          passages[i] ?? null,
          item.kind === 'input' ? (labels[i] ?? item.name) : null,
        );
        return id;
      });
      const added = new Set(ids);
      const current = this.order(playlistId).filter((id) => !added.has(id));
      // Looked at while it was empty, it says now whether it came from a folder (fromFolderIds).
      if (current.length === 0) this.lookedAt.delete(playlistId);
      const where = at === null ? current.length : Math.max(0, Math.min(at, current.length));
      this.renumber(playlistId, [...current.slice(0, where), ...ids, ...current.slice(where)]);
      return ids;
    })();
  }

  /**
   * Move items within their playlist, so the first lands at `to` among the others; or (Undo of a move) each to its own
   * place in the whole list, in one write: Next never meets an order half put back (alpha.33).
   */
  moveItems(playlistId: string, ids: readonly string[], to: number | readonly number[]): boolean {
    return this.db.transaction(() => {
      const current = this.order(playlistId);
      const chosen = new Set(ids);
      const moving = current.filter((id) => chosen.has(id));
      if (moving.length !== ids.length) return false;
      const rest = current.filter((id) => !chosen.has(id));
      if (typeof to === 'number') {
        const where = Math.max(0, Math.min(to, rest.length));
        this.renumber(playlistId, [...rest.slice(0, where), ...moving, ...rest.slice(where)]);
        return true;
      }
      const order: string[] = [];
      for (const { id, at } of ids.map((id, i) => ({ id, at: to[i] ?? 0 })).sort((a, b) => a.at - b.at))
        order.push(...rest.splice(0, at - order.length), id);
      this.renumber(playlistId, [...order, ...rest]);
      return true;
    })();
  }

  /** Remove items (Undo brings them back where they were). Returns the ids removed. */
  removeItems(ids: readonly string[]): string[] {
    const stmt = this.db.prepare(
      `UPDATE playlist_items SET deleted_at = ${NOW} WHERE id = ? AND deleted_at IS NULL`,
    );
    return this.db.transaction(() => {
      const changed = ids.filter((id) => stmt.run(id).changes === 1);
      for (const playlistId of this.playlistsOf(changed)) this.keepPlayOrder(playlistId);
      return changed;
    })();
  }

  restoreItems(ids: readonly string[]): string[] {
    const stmt = this.db.prepare(
      'UPDATE playlist_items SET deleted_at = NULL WHERE id = ? AND deleted_at IS NOT NULL',
    );
    return this.db.transaction(() => {
      const changed = ids.filter((id) => stmt.run(id).changes === 1);
      for (const playlistId of this.playlistsOf(changed)) this.keepPlayOrder(playlistId);
      return changed;
    })();
  }

  /** The playlists these items are in (removed items too): one question for a whole selection (alpha.33). */
  private playlistsOf(itemIds: readonly string[]): string[] {
    return this.db
      .prepare('SELECT DISTINCT playlist_id FROM playlist_items WHERE id IN (SELECT value FROM json_each(?))')
      .pluck()
      .all(JSON.stringify(itemIds)) as string[];
  }

  /** The playlist an item is in (removed items too), or null. */
  playlistOf(itemId: string): string | null {
    const row = this.db.prepare('SELECT playlist_id FROM playlist_items WHERE id = ?').get(itemId) as
      { playlist_id: string } | undefined;
    return row?.playlist_id ?? null;
  }

  /** Put a presentation (or a Shastra passage) where the import left a placeholder, or in a slot. */
  fillPlaceholder(itemId: string, presentationId: string): boolean {
    const key = parsePassageId(presentationId);
    if (key) {
      const display = this.shastra.display(key);
      if (display === null) return false;
      return (
        this.db
          .prepare(
            `UPDATE playlist_items SET kind = 'shastra', passage = ?, label = ?, hint = NULL, category = NULL
              WHERE id = ? AND kind = 'placeholder' AND deleted_at IS NULL`,
          )
          .run(JSON.stringify(key), display, itemId).changes === 1
      );
    }
    const row = this.db
      .prepare('SELECT name FROM presentations WHERE id = ? AND deleted_at IS NULL')
      .get(presentationId) as { name: string } | undefined;
    if (!row) return false;
    return (
      this.db
        .prepare(
          `UPDATE playlist_items SET kind = 'presentation', presentation_id = ?, label = ?, hint = NULL, category = NULL,
                  order_mode = 'presentation', arrangement_id = NULL, own_order = NULL
            WHERE id = ? AND kind = 'placeholder' AND deleted_at IS NULL`,
        )
        .run(presentationId, row.name, itemId).changes === 1
    );
  }

  /** What an item does to timers when it goes up (none to take them away). Not headers or slots; a video input too. */
  setTimers(itemId: string, cues: readonly TimerCue[]): boolean {
    return (
      this.db
        .prepare(
          `UPDATE playlist_items SET timers = ? WHERE id = ? AND kind IN ('presentation', 'media', 'shastra', 'input') AND deleted_at IS NULL`,
        )
        .run(cues.length > 0 ? JSON.stringify(cues) : null, itemId).changes === 1
    );
  }

  /**
   * What a video's row does when it ends (Session 55, Part 6): the default (the chosen wallpaper) kept as nothing.
   * False for a row that is not a video's, removed, or not there.
   */
  setWhenEnds(itemId: string, whenEnds: WhenEnds): boolean {
    return (
      this.db
        .prepare(
          `UPDATE playlist_items SET when_ends = ?
            WHERE id = ? AND kind = 'media' AND deleted_at IS NULL
              AND media_id IN (SELECT id FROM media WHERE kind = 'video')`,
        )
        .run(whenEnds === DEFAULT_WHEN_ENDS ? null : whenEnds, itemId).changes === 1
    );
  }

  /** A slot's name, and the category its search starts at (or a Shastra passage, or none). */
  editSlot(itemId: string, label: string, category: string | null): boolean {
    return (
      this.db
        .prepare(
          `UPDATE playlist_items SET label = ?, category = ? WHERE id = ? AND kind = 'placeholder' AND hint IS NULL AND deleted_at IS NULL`,
        )
        .run(label, category, itemId).changes === 1
    );
  }

  /**
   * The order a presentation item plays in: the presentation's own, every slide, one of its arrangements, or this
   * playlist's own order of its slides (Session 55, Part 4b; the library's presentation never changes). An own order
   * keeps order_mode at the presentation's own, so nothing else reads it as an arrangement.
   */
  setItemOrder(itemId: string, order: ItemOrder): boolean {
    const item = this.db
      .prepare(
        "SELECT presentation_id FROM playlist_items WHERE id = ? AND kind = 'presentation' AND deleted_at IS NULL",
      )
      .get(itemId) as { presentation_id: string } | undefined;
    if (!item) return false;
    if (order.mode === 'arrangement') {
      const own = this.db
        .prepare('SELECT 1 FROM arrangements WHERE id = ? AND presentation_id = ?')
        .get(order.arrangementId, item.presentation_id);
      if (!own) return false;
    }
    this.db
      .prepare('UPDATE playlist_items SET order_mode = ?, arrangement_id = ?, own_order = ? WHERE id = ?')
      .run(
        order.mode === 'slides' ? 'presentation' : order.mode,
        order.mode === 'arrangement' ? order.arrangementId : null,
        storedOrder(order),
        itemId,
      );
    return true;
  }

  /**
   * A slide's row dragged out of its deck or presentation (Session 55, Part 4b): an item of its own at `at` in the
   * playlist (as addItems places one), the same presentation playing `alone` (that slide), named as the item it came
   * from; the item keeps `rest`. One write. The new item's id; null when either order is not an own order of slides,
   * or the item (or its presentation) is gone. Its timer cues stay with the item it came from.
   */
  splitItem(itemId: string, rest: ItemOrder, alone: ItemOrder, at: number): string | null {
    if (rest.mode !== 'slides' || alone.mode !== 'slides') return null;
    const item = this.db
      .prepare(
        "SELECT playlist_id, presentation_id, label FROM playlist_items WHERE id = ? AND kind = 'presentation' AND deleted_at IS NULL",
      )
      .get(itemId) as { playlist_id: string; presentation_id: string; label: string } | undefined;
    if (!item) return null;
    return this.db.transaction(() => {
      const [made] = this.addItems(item.playlist_id, at, [
        { kind: 'presentation', presentationId: item.presentation_id },
      ]);
      if (made === undefined) return null;
      this.db.prepare('UPDATE playlist_items SET label = ? WHERE id = ?').run(item.label, made);
      this.setItemOrder(made, alone);
      this.setItemOrder(itemId, rest);
      return made;
    })();
  }

  /**
   * Undo of splitItem (Session 55, Part 4b): the item it came from plays `order` again (what it played before), and
   * the item made is taken out. One write. False when either is gone, or they are not in the same playlist.
   */
  undoSplit(itemId: string, order: ItemOrder, madeId: string): boolean {
    const both = this.db
      .prepare(
        "SELECT COUNT(DISTINCT playlist_id) AS lists, COUNT(*) AS items FROM playlist_items WHERE id IN (?, ?) AND kind = 'presentation' AND deleted_at IS NULL",
      )
      .get(itemId, madeId) as { lists: number; items: number };
    if (itemId === madeId || both.items !== 2 || both.lists !== 1) return false;
    return this.db.transaction(() => {
      // An arrangement it played since removed from the presentation: the presentation's own order.
      if (!this.setItemOrder(itemId, order)) this.setItemOrder(itemId, { mode: 'presentation' });
      this.removeItems([madeId]);
      return true;
    })();
  }

  /**
   * An item's own order of slides (Session 55, Part 4b), with its presentation: what the engine's "item:<id>" plays.
   * Null when it plays another order. One taken out is read still: it may be live, and its slides play on (alpha.31).
   */
  ownOrder(itemId: string): { presentationId: string; order: Extract<ItemOrder, { mode: 'slides' }> } | null {
    const row = this.db
      .prepare("SELECT presentation_id, own_order FROM playlist_items WHERE id = ? AND kind = 'presentation'")
      .get(itemId) as { presentation_id: string | null; own_order: string | null } | undefined;
    const order = ownOrderOf(row?.own_order ?? null);
    return row?.presentation_id && order ? { presentationId: row.presentation_id, order } : null;
  }

  /** Rename a header. */
  renameHeader(itemId: string, label: string): boolean {
    return (
      this.db
        .prepare(
          "UPDATE playlist_items SET label = ? WHERE id = ? AND kind = 'header' AND deleted_at IS NULL",
        )
        .run(label, itemId).changes === 1
    );
  }

  /** Delete for good what was removed before `before` (an ISO time). */
  purgeRemoved(before: string): number {
    return this.db.transaction(
      () =>
        this.db.prepare('DELETE FROM playlists WHERE deleted_at IS NOT NULL AND deleted_at < ?').run(before)
          .changes +
        this.db
          .prepare('DELETE FROM playlist_items WHERE deleted_at IS NOT NULL AND deleted_at < ?')
          .run(before).changes,
    )();
  }
}
