import { extname, isAbsolute, join } from 'node:path';
import { blurOfId, copyOfId, displayOfId, MEDIA_ID_PATTERN } from '../../shared/video-and-sound/media';
import { realPlace } from '../media/contained';
import type { EngineState } from '../../shared/engine/state';
import type { MediaWant } from '../../shared/nodes/nodes';
import { MEDIA_EXT_PATTERN } from '../../shared/nodes/nodes';
import { mediaInState } from '../../shared/nodes/node-media';
import { deckPictures } from '../../shared/decks/deck-show';
import type { DeckSlide } from '../../shared/decks/deck';
import type { Db } from '../db/base/database';
import { mergedMedia, resolveMediaRepoint } from '../library/media/media-repoints';

/*
 * What each node should have copies of, in order (Session 13):
 *   1. what is on the screens now, and what Next would bring;
 *   2. the live playlist's items;
 *   3. playlists made, changed or opened on Main in the last 7 days (the
 *      week's sabhas; opened counts since Session 14);
 *   4. what the main process adds (`extra`: Session 55 took props, the logo and the idle rotation out, whose
 *      pictures were here; Part 6's wallpapers come here);
 *   5. with "Get everything ready", every picture and video in the library.
 * Pictures and videos only: sound is never needed on a node. Files that are
 * missing, or that Drashti cannot play, are left out. Everything but the
 * first part changes only with the library, so it is kept until then; so are
 * each picture's copies, which were asked for again at every Next, 2,000
 * pictures in a second of the main process (alpha.33).
 * A picture's sharpened copy (Session 26f), once it is ready, comes right
 * after the picture: one more file, copied as the rest are. A deck's slide
 * (Session 54, C2) brings its steps' clips, last frames and holds, and its
 * own videos and their posters, after the slide's own picture.
 */

/** Pictures' sharpened copies, as files a node copies (Session 26f). */
export interface CopyFiles {
  /** Read once for each list: while it says the same, and the library does, so does each picture's answer. */
  sizes?(): string;
  /** A picture's copy, if it has one ready. */
  want(mediaId: string): MediaWant | null;
  /** Display copies precede originals so an output can fetch its first chosen source first. */
  display?(mediaId: string): MediaWant | null;
  /** A picture's blurred copy (Session 55, Part 5, D), if it has one ready and is drawn with it. */
  blurred?(mediaId: string): MediaWant | null;
  /** A copy a node asked for, by its id (shared/video-and-sound/media.ts copyMediaId, or blurMediaId). */
  source(copyId: string): { path: string; sha256: string; bytes: number; ext: string } | null;
}

export const RECENT_DAYS = 7;
/** A list read ahead holds the main process this long at a time (as playlists/point-ahead.ts does). */
const PORTION_MS = 3;
/** So often a list read ahead begins again for a changed library; then it goes on to its end: its node reads it once more. */
const MOST_BEGUN = 3;
/** Files read in one question: about a millisecond of it. */
const FILES_AT_ONCE = 500;

export class WantedMedia {
  /** Files by media id (null: not a picture or video that can be copied). */
  private readonly files = new Map<string, MediaWant | null>();
  private base: { live: string | null; ids: string[] } | null = null;
  private everythingIds: string[] | null = null;
  /** What each presentation shows, and each picture or video with its copies, as read since the library changed. */
  private readonly shows = new Map<string, readonly string[]>();
  private readonly whole = new Map<string, readonly MediaWant[]>();
  private sizes = '';
  /** Counts the library's changes: a list read ahead across one begins again. */
  private changes = 0;

  constructor(
    private readonly db: Db,
    private readonly extra: () => string[] = () => [],
    private readonly now: () => number = Date.now,
    private readonly copies: CopyFiles | null = null,
  ) {}

  /** The library changed (presentations, playlists, media, settings): read it again when next asked. */
  invalidate(): void {
    this.changes += 1;
    this.files.clear();
    this.shows.clear();
    this.whole.clear();
    this.base = null;
    this.everythingIds = null;
  }

  private file(id: string): MediaWant | null {
    if (!this.files.has(id)) this.readFiles([id]);
    return this.files.get(id) ?? null;
  }

  /** Files by id, kept: read together, as a library's thousands are asked for in one list (alpha.33). */
  private readFiles(ids: readonly string[]): void {
    this.readRows(ids);
    // Merged as it played into the row that had its bytes already (alpha.33): what is up names it by its old id still.
    const merged = mergedMedia(
      this.db,
      ids.filter((id) => !this.files.get(id)),
    );
    if (merged.size === 0) return;
    this.readRows([...merged.values()]);
    for (const [id, now] of merged) {
      const file = this.files.get(now);
      if (file) this.files.set(id, { ...file, id });
    }
  }

  private readRows(ids: readonly string[]): void {
    const rows = this.db
      .prepare(
        `SELECT id, path, sha256, bytes FROM media
          WHERE id IN (SELECT value FROM json_each(?)) AND kind IN ('image', 'video') AND missing = 0
            AND sha256 IS NOT NULL AND (playable IS NULL OR playable = 1)`,
      )
      .all(JSON.stringify(ids)) as { id: string; path: string; sha256: string; bytes: number | null }[];
    for (const id of ids) this.files.set(id, null);
    for (const row of rows) {
      const ext = extname(row.path).slice(1).toLowerCase();
      if (/^[0-9a-f]{64}$/u.test(row.sha256) && MEDIA_EXT_PATTERN.test(ext))
        this.files.set(row.id, { id: row.id, sha256: row.sha256, bytes: row.bytes ?? 0, ext });
    }
  }

  /** A file a node asked for: where it is on Main (inside the media folder), its hash, size and extension. */
  source(
    mediaId: string,
    mediaDir: string,
  ): { path: string; sha256: string; bytes: number; ext: string } | null {
    if (!MEDIA_ID_PATTERN.test(mediaId)) return null;
    // By real paths: a link in the media folder that leads out of it is refused (Sessions 31–36, SEC-10).
    if (copyOfId(mediaId) || blurOfId(mediaId) || displayOfId(mediaId)) {
      const copy = this.copies?.source(mediaId) ?? null;
      const place = copy ? realPlace(mediaDir, copy.path) : null;
      return copy && place?.inside ? { ...copy, path: place.path } : null;
    }
    const want = this.file(mediaId);
    const row = want
      ? (this.db.prepare('SELECT path FROM media WHERE id = ?').get(resolveMediaRepoint(this.db, mediaId)) as
          { path: string } | undefined)
      : undefined;
    if (!want || !row || row.path === '' || isAbsolute(row.path)) return null;
    const place = realPlace(mediaDir, join(mediaDir, row.path));
    return place?.inside ? { path: place.path, sha256: want.sha256, bytes: want.bytes, ext: want.ext } : null;
  }

  /** Whether this library's slides keep what a deck gave them (the `deck` column of C2's import, Session 54). */
  private decks: boolean | null = null;

  /**
   * A deck's slides' steps' clips, last frames and holds, and its videos' posters (Session 54, C2), slide by slide: a
   * node copies them ahead with the rest of the presentation, so a click plays at once there too.
   */
  private deckMedia(presentationId: string): string[] {
    this.decks ??=
      this.db.prepare("SELECT 1 AS found FROM pragma_table_info('slides') WHERE name = 'deck'").get() !==
      undefined;
    if (!this.decks) return [];
    const rows = this.db
      .prepare(
        `SELECT s.deck AS deck FROM slide_groups g JOIN slides s ON s.group_id = g.id
          WHERE g.presentation_id = ? AND s.deck IS NOT NULL ORDER BY g.position, s.position`,
      )
      .all(presentationId) as { deck: string | null }[];
    return rows.flatMap((r) => {
      try {
        return deckPictures(JSON.parse(r.deck ?? 'null') as DeckSlide).filter((id) => typeof id === 'string');
      } catch {
        // Not JSON: nothing to copy.
        return [];
      }
    });
  }

  private presentation(presentationId: string): readonly string[] {
    const known = this.shows.get(presentationId);
    if (known) return known;
    const read = this.readPresentation(presentationId);
    this.shows.set(presentationId, read);
    return read;
  }

  private readPresentation(presentationId: string): string[] {
    const rows = this.db
      .prepare(
        `SELECT json_extract(e.props, '$.mediaId') AS id, g.position AS gp, s.position AS sp, e.position AS ep
           FROM slide_groups g JOIN slides s ON s.group_id = g.id JOIN elements e ON e.slide_id = s.id
          WHERE g.presentation_id = ? AND e.kind IN ('image', 'video')
         UNION ALL
         SELECT c.media_id AS id, g.position, s.position, -1 - c.position
           FROM slide_groups g JOIN slides s ON s.group_id = g.id JOIN slide_cues c ON c.slide_id = s.id
          WHERE g.presentation_id = ? AND c.kind IN ('background', 'media') AND c.media_id IS NOT NULL
         UNION ALL
         SELECT j.value AS id, g.position, s.position, 1000000 + j.id
           FROM slide_groups g JOIN slides s ON s.group_id = g.id, json_tree(s.deck) j
          WHERE g.presentation_id = ? AND s.deck IS NOT NULL AND j.type = 'text'
            AND j.key IN ('clipId', 'lastId', 'holdId', 'mediaId', 'posterId')
         UNION ALL
         SELECT j.value AS id, g.position, s.position, 2000000 + j.id
           FROM slide_groups g JOIN slides s ON s.group_id = g.id,
             json_tree(CASE WHEN json_valid(s.editor_design) THEN s.editor_design ELSE NULL END) j
          WHERE g.presentation_id = ? AND j.key = 'mediaId' AND j.type = 'text'
         UNION ALL
         SELECT j.value AS id, -1, -1, j.id FROM presentations p,
           json_tree(CASE WHEN json_valid(p.editor_master) THEN p.editor_master ELSE NULL END) j
          WHERE p.id = ? AND j.key = 'mediaId' AND j.type = 'text'
         ORDER BY 2, 3, 4`,
      )
      .all(presentationId, presentationId, presentationId, presentationId, presentationId) as {
      id: string | null;
    }[];
    // A deck's slides (Session 54, C2): what the SQL found in their deck, and what the screens draw of it.
    return [
      ...rows.flatMap((r) => (typeof r.id === 'string' ? [r.id] : [])),
      ...this.deckMedia(presentationId),
    ];
  }

  private *playlist(playlistId: string): Generator<undefined, string[]> {
    const items = this.db
      .prepare(
        `SELECT kind, presentation_id, media_id FROM playlist_items
          WHERE playlist_id = ? AND deleted_at IS NULL ORDER BY position, rowid`,
      )
      .all(playlistId) as { kind: string; presentation_id: string | null; media_id: string | null }[];
    const ids: string[] = [];
    for (const i of items) {
      if (i.kind === 'presentation' && i.presentation_id) ids.push(...this.presentation(i.presentation_id));
      else if (i.kind === 'media' && i.media_id) ids.push(i.media_id);
      yield;
    }
    return ids;
  }

  private recentPlaylists(livePlaylistId: string | null): string[] {
    const since = new Date(this.now() - RECENT_DAYS * 24 * 3600 * 1000).toISOString();
    return (
      this.db
        .prepare(
          `SELECT id FROM playlists
            WHERE is_folder = 0 AND is_template = 0 AND deleted_at IS NULL
              AND (updated_at >= ? OR created_at >= ? OR opened_at >= ?)
            ORDER BY max(created_at, coalesce(updated_at, ''), coalesce(opened_at, '')) DESC`,
        )
        .all(since, since, since) as { id: string }[]
    )
      .map((r) => r.id)
      .filter((id) => id !== livePlaylistId);
  }

  private everything(): string[] {
    this.everythingIds ??= (
      this.db
        .prepare(
          `SELECT id FROM media WHERE kind IN ('image', 'video') AND missing = 0 AND sha256 IS NOT NULL
            ORDER BY created_at DESC`,
        )
        .all() as { id: string }[]
    ).map((r) => r.id);
    return this.everythingIds;
  }

  /** A picture or video, with the copies of it a node takes beside it, in the order it takes them. */
  private withCopies(id: string): readonly MediaWant[] {
    const known = this.whole.get(id);
    if (known) return known;
    const own = this.file(id);
    const all = own
      ? [this.copies?.display?.(id), own, this.copies?.want(id), this.copies?.blurred?.(id)].filter(
          (w) => !!w,
        )
      : [];
    this.whole.set(id, all);
    return all;
  }

  private *read(state: EngineState | null, everything: boolean): Generator<undefined, MediaWant[]> {
    // Another screen, another copy for it.
    const sizes = this.copies?.sizes?.() ?? '';
    if (sizes !== this.sizes) this.whole.clear();
    this.sizes = sizes;
    const live = state?.live.playlist?.playlistId ?? null;
    let ids = this.base?.live === live ? this.base.ids : null;
    if (!ids) {
      const { changes } = this;
      ids = [];
      if (live) ids.push(...(yield* this.playlist(live)));
      for (const id of this.recentPlaylists(live)) ids.push(...(yield* this.playlist(id)));
      ids.push(...this.extra());
      // Read across a change of the library, it is this list's alone.
      if (changes === this.changes) this.base = { live, ids };
    }
    const shown = state ? mediaInState(state) : { now: [], next: [] };
    const order = [...shown.now, ...shown.next, ...ids, ...(everything ? this.everything() : [])];
    const wanted = [...new Set(order)];
    const out: MediaWant[] = [];
    for (const [at, id] of wanted.entries()) {
      // Let go by a change of the library meanwhile, they are read together again.
      if (!this.files.has(id)) this.readFiles(wanted.slice(at, at + FILES_AT_ONCE));
      out.push(...this.withCopies(id));
      yield;
    }
    return out;
  }

  /** What a node should have, in order, each file once. */
  list(state: EngineState | null, everything: boolean): MediaWant[] {
    const read = this.read(state, everything);
    for (;;) {
      const next = read.next();
      if (next.done) return next.value;
    }
  }

  /** The same in small portions, so that no press waits for a long playlist or a large library (alpha.33). */
  async listSoon(state: EngineState | null, everything: boolean): Promise<MediaWant[]> {
    let read = this.read(state, everything);
    let { changes } = this;
    let begun = 1;
    let since = performance.now();
    for (;;) {
      const next = read.next();
      if (next.done) return next.value;
      if (performance.now() - since < PORTION_MS) continue;
      await new Promise(setImmediate);
      // Always from the start, no node was told of a new picture until a long import had ended.
      if (changes !== this.changes && begun < MOST_BEGUN) {
        begun += 1;
        ({ changes } = this);
        read = this.read(state, everything);
      }
      since = performance.now();
    }
  }
}
