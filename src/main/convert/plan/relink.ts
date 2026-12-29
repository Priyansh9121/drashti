import type { Db } from '../../db/base/database';
import { VideoCaptionsRepo } from '../../db/media/video-captions';

/*
 * After a conversion, everything that used the original uses the converted
 * file: slides' background and sound cues, pictures and videos placed on
 * slides, playlist items, props, theme backgrounds, kirtan recordings and
 * wallpapers' pictures.
 * What was moved is kept, so Undo puts back exactly those rows that still
 * point at the converted file. And what is added after (Session 51) lands on
 * the converted file too (copyFinder).
 */

export interface Moved {
  cues: string[];
  items: string[];
  kirtans: string[];
  elements: string[];
  props: string[];
  themes: string[];
  /** Audio playlists' tracks (Session 14; left out by conversions made before). */
  tracks?: string[];
  /** Deck slides whose own videos and sounds moved (Session 54, C2; left out by conversions made before). */
  decks?: string[];
  /**
   * Wallpapers' pictures, each as "wallpaper id:place" (QA24-WALLBLACK-1; left out by conversions made before, which
   * left a wallpaper on its original: a photo Drashti cannot draw as it is, black on the screens).
   */
  wallpapers?: string[];
  /** Saved stage backgrounds (left out by conversions made before this field existed). */
  stageLayouts?: string[];
}

/**
 * What stands for a media item (Session 51): its converted copy while the conversion stands (not undone) and the
 * copy is in the library, else itself. What is added after a conversion (a playlist's item, a slide's picture,
 * video or cue, a kirtan's recording, an audio playlist's track, the same file imported again) lands on the copy,
 * as everything that used the original was moved there; since Session 9 it landed on the original. One statement,
 * for many ids at a time.
 */
export function copyFinder(db: Db): (mediaId: string) => string {
  const copy = db.prepare(
    `SELECT mc.converted_id AS id FROM media_conversions mc JOIN media c ON c.id = mc.converted_id
      WHERE mc.original_id = ? AND mc.undone_at IS NULL AND c.deleted_at IS NULL
      ORDER BY mc.created_at DESC, mc.rowid DESC LIMIT 1`,
  );
  const next = (id: string) => (copy.get(id) as { id: string } | undefined)?.id;
  return (mediaId) => {
    const first = next(mediaId);
    if (!first) return mediaId;
    // A linked video can get a smaller copy after an earlier codec conversion.
    const seen = new Set([mediaId, first]);
    let current = first;
    let id = next(current);
    while (id && !seen.has(id)) {
      seen.add(id);
      current = id;
      id = next(current);
    }
    return current;
  };
}

/** A copy of a JSON value with every `mediaId` equal to `from` set to `to`. */
function swapIds(value: unknown, from: string, to: string): { value: unknown; changed: boolean } {
  if (Array.isArray(value)) {
    let changed = false;
    const out = value.map((v) => {
      const r = swapIds(v, from, to);
      changed ||= r.changed;
      return r.value;
    });
    return { value: out, changed };
  }
  if (value !== null && typeof value === 'object') {
    let changed = false;
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (k === 'mediaId' && v === from) {
        out[k] = to;
        changed = true;
      } else {
        const r = swapIds(v, from, to);
        changed ||= r.changed;
        out[k] = r.value;
      }
    }
    return { value: out, changed };
  }
  return { value, changed: false };
}

/** Rows of a JSON column that mention `from` as a mediaId, with it swapped for `to`; written, and their ids returned. */
function swapJson(
  db: Db,
  table: 'props' | 'themes' | 'stage_layouts',
  from: string,
  to: string,
  only?: readonly string[],
): string[] {
  const rows = db.prepare(`SELECT id, definition FROM ${table} WHERE instr(definition, ?) > 0`).all(from) as {
    id: string;
    definition: string;
  }[];
  const write = db.prepare(`UPDATE ${table} SET definition = ? WHERE id = ?`);
  const done: string[] = [];
  for (const row of rows) {
    if (only && !only.includes(row.id)) continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(row.definition);
    } catch {
      continue;
    }
    const swapped = swapIds(parsed, from, to);
    if (!swapped.changed) continue;
    write.run(JSON.stringify(swapped.value), row.id);
    done.push(row.id);
  }
  return done;
}

/**
 * A deck's slides whose own videos and sounds name `from` (Session 54, C2: shared/decks/deck.ts's DeckMedia), with it
 * swapped for `to`; written, and their ids returned. The steps' clips and pictures are Drashti's own, never converted.
 */
function swapDecks(db: Db, from: string, to: string, only?: readonly string[]): string[] {
  const rows = db
    .prepare('SELECT id, deck FROM slides WHERE deck IS NOT NULL AND instr(deck, ?) > 0')
    .all(from) as {
    id: string;
    deck: string;
  }[];
  const write = db.prepare('UPDATE slides SET deck = ? WHERE id = ?');
  const done: string[] = [];
  for (const row of rows) {
    if (only && !only.includes(row.id)) continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(row.deck);
    } catch {
      continue;
    }
    if (typeof parsed !== 'object' || parsed === null || !('media' in parsed)) continue;
    const media = swapIds(parsed.media, from, to);
    if (!media.changed) continue;
    write.run(JSON.stringify({ ...parsed, media: media.value }), row.id);
    done.push(row.id);
  }
  return done;
}

/**
 * Which of these media items moveMedia might find something of to move: one look at the library for them all. At every
 * start each file converted before is asked for, and one at a time each read every slide there is (alpha.33). A deck's,
 * a prop's or a theme's words that only look like one count too: moveMedia itself decides.
 */
export function mayBeUsed(db: Db, ids: readonly string[]): Set<string> {
  return new Set(
    db
      .prepare(
        `WITH asked(id) AS MATERIALIZED (SELECT value FROM json_each(?))
         SELECT id FROM asked WHERE EXISTS (SELECT 1 FROM slide_cues WHERE media_id = asked.id)
           OR EXISTS (SELECT 1 FROM playlist_items WHERE media_id = asked.id)
           OR EXISTS (SELECT 1 FROM audio_playlist_tracks WHERE media_id = asked.id)
           OR EXISTS (SELECT 1 FROM kirtans WHERE audio_media_id = asked.id)
           OR EXISTS (SELECT 1 FROM wallpaper_pictures WHERE media_id = asked.id)
           OR EXISTS (SELECT 1 FROM video_caption_tracks WHERE media_id = asked.id)
         UNION SELECT json_extract(props, '$.mediaId') FROM elements
          WHERE kind IN ('image', 'video') AND json_extract(props, '$.mediaId') IN (SELECT id FROM asked)
         UNION SELECT asked.id FROM (
             SELECT deck AS words FROM slides WHERE deck IS NOT NULL
             UNION ALL SELECT definition FROM props
             UNION ALL SELECT definition FROM themes
             UNION ALL SELECT definition FROM stage_layouts) CROSS JOIN asked
          WHERE instr(words, asked.id) > 0`,
      )
      .pluck()
      .all(JSON.stringify(ids)) as string[],
  );
}

/** Point everything that uses `from` at `to` (one transaction); returns what moved. */
export function moveMedia(db: Db, from: string, to: string): Moved {
  return db.transaction((): Moved => {
    new VideoCaptionsRepo(db).copy(from, to);
    const ids = (sql: string) => (db.prepare(sql).all(from) as { id: string }[]).map((r) => r.id);
    const cues = ids('SELECT id FROM slide_cues WHERE media_id = ?');
    const items = ids('SELECT id FROM playlist_items WHERE media_id = ?');
    const tracks = ids('SELECT id FROM audio_playlist_tracks WHERE media_id = ?');
    const kirtans = (
      db.prepare('SELECT presentation_id AS id FROM kirtans WHERE audio_media_id = ?').all(from) as {
        id: string;
      }[]
    ).map((r) => r.id);
    const elements = ids(
      "SELECT id FROM elements WHERE kind IN ('image', 'video') AND json_extract(props, '$.mediaId') = ?",
    );
    const wallpapers = ids(
      "SELECT wallpaper_id || ':' || position AS id FROM wallpaper_pictures WHERE media_id = ? ORDER BY wallpaper_id, position",
    );
    db.prepare('UPDATE slide_cues SET media_id = ? WHERE media_id = ?').run(to, from);
    db.prepare('UPDATE playlist_items SET media_id = ? WHERE media_id = ?').run(to, from);
    db.prepare('UPDATE audio_playlist_tracks SET media_id = ? WHERE media_id = ?').run(to, from);
    db.prepare('UPDATE kirtans SET audio_media_id = ? WHERE audio_media_id = ?').run(to, from);
    db.prepare('UPDATE wallpaper_pictures SET media_id = ? WHERE media_id = ?').run(to, from);
    const element = db.prepare("UPDATE elements SET props = json_set(props, '$.mediaId', ?) WHERE id = ?");
    for (const id of elements) element.run(to, id);
    const props = swapJson(db, 'props', from, to);
    const themes = swapJson(db, 'themes', from, to);
    const decks = swapDecks(db, from, to);
    const stageLayouts = swapJson(db, 'stage_layouts', from, to);
    return { cues, items, kirtans, elements, props, themes, tracks, decks, wallpapers, stageLayouts };
  })();
}

/** Undo: the rows that moved, and still point at `to`, point at `from` again. */
export function moveBack(db: Db, moved: Moved, from: string, to: string): void {
  db.transaction(() => {
    const back = (sql: string, ids: readonly string[]) => {
      const stmt = db.prepare(sql);
      for (const id of ids) stmt.run(from, id, to);
    };
    back('UPDATE slide_cues SET media_id = ? WHERE id = ? AND media_id = ?', moved.cues);
    back('UPDATE playlist_items SET media_id = ? WHERE id = ? AND media_id = ?', moved.items);
    back('UPDATE audio_playlist_tracks SET media_id = ? WHERE id = ? AND media_id = ?', moved.tracks ?? []);
    back(
      'UPDATE kirtans SET audio_media_id = ? WHERE presentation_id = ? AND audio_media_id = ?',
      moved.kirtans,
    );
    back(
      "UPDATE elements SET props = json_set(props, '$.mediaId', ?) WHERE id = ? AND json_extract(props, '$.mediaId') = ?",
      moved.elements,
    );
    swapJson(db, 'props', to, from, moved.props);
    swapJson(db, 'themes', to, from, moved.themes);
    swapJson(db, 'stage_layouts', to, from, moved.stageLayouts ?? []);
    swapDecks(db, to, from, moved.decks ?? []);
    const picture = db.prepare(
      'UPDATE wallpaper_pictures SET media_id = ? WHERE wallpaper_id = ? AND position = ? AND media_id = ?',
    );
    for (const key of moved.wallpapers ?? []) {
      const [, wallpaper, place] = /^(.+):(\d+)$/u.exec(key) ?? [];
      if (wallpaper !== undefined && place !== undefined) picture.run(from, wallpaper, Number(place), to);
    }
  })();
}

/** The presentations whose slides moved (their slides are read again before they go live). */
export function presentationsMoved(db: Db, moved: Moved): string[] {
  const out = new Set<string>();
  const of = db.prepare(
    `SELECT g.presentation_id AS id FROM slides s JOIN slide_groups g ON g.id = s.group_id WHERE s.id = ?`,
  );
  const cueSlide = db.prepare('SELECT slide_id AS id FROM slide_cues WHERE id = ?');
  const elementSlide = db.prepare('SELECT slide_id AS id FROM elements WHERE id = ?');
  for (const id of moved.cues) {
    const slide = (cueSlide.get(id) as { id: string } | undefined)?.id;
    const p = slide ? (of.get(slide) as { id: string } | undefined)?.id : undefined;
    if (p) out.add(p);
  }
  for (const id of moved.elements) {
    const slide = (elementSlide.get(id) as { id: string } | undefined)?.id;
    const p = slide ? (of.get(slide) as { id: string } | undefined)?.id : undefined;
    if (p) out.add(p);
  }
  for (const id of moved.kirtans) out.add(id);
  for (const id of moved.decks ?? []) {
    const p = of.get(id) as { id: string } | undefined;
    if (p) out.add(p.id);
  }
  return [...out];
}
