import {
  playbackTranslationSlide,
  refreshTranslationReview,
} from '../../../shared/library/prepared-translation-view';
import type { Statement } from 'better-sqlite3';
import { randomUUID } from 'node:crypto';
import type { MediaFit } from '../../../shared/engine/state';
import type {
  ArrangementInfo,
  GroupInfo,
  ImportSource,
  PresentationDoc,
  PresentationListing,
  SlideCue,
  SlideInfo,
} from '../../../shared/library/library';
import type { KirtanDetails } from '../../../shared/library/kirtans';
import { occasionsFrom } from '../../../shared/library/kirtans';
import { type Lang, LANGS, type SlideElement, type Transition } from '../../../shared/slides/model';
import { darkenFromJson, slideDesignFromJson, slideElementSchema } from '../../../shared/slides/model-schema';
import type { DeckSlide } from '../../../shared/decks/deck';
import { deckFromJson, deckToJson } from '../../../shared/decks/deck-schema';
import { cueInputName, masterFromJson } from '../../../shared/decks/slide-edit';
import { cropRenderedPage } from '../../../shared/pdf/pdf-page-crop';
import { composeSlide } from '../../../shared/slides/slide-design';
import { pageOnScreens } from '../../../shared/pdf/page-picture';
import { langsOf } from '../../../shared/words/tracks';
import type { PlayOrder, SlideSource } from '../../engine/show/slide-source';
import { itemPlayOrder, ownOrderItem, playOrder } from '../../../shared/playlists/order';
import type { ItemOrder } from '../../../shared/playlists/playlists';
import { type Db, withoutWaiting } from '../base/database';
import type { ContentRows } from './content';
import { readContent, transitionFromJson, transitionToJson, writeContent } from './content';
import {
  documentCanvas,
  sourcePaperForCrop,
  slideCanvas,
  documentPageFromJson,
  pageSizeFromJson,
  type DocumentPageRef,
  type PageSize,
} from '../../../shared/pdf/document-page';
import { SearchIndex } from './search';

interface SourceColumns {
  source_kind: ImportSource['kind'] | null;
  source_path: string | null;
  source_ref: string | null;
  source_imported_at: string | null;
}

function toSource(row: SourceColumns): ImportSource | null {
  if (!row.source_kind) return null;
  return {
    kind: row.source_kind,
    path: row.source_path,
    ref: row.source_ref,
    importedAt: row.source_imported_at,
  };
}

function toLangs(csv: string | null): Lang[] {
  if (!csv) return [];
  const set = new Set(csv.split(','));
  return LANGS.filter((l) => set.has(l));
}

interface ElementRow {
  id: string;
  slide_id: string;
  kind: string;
  x: number;
  y: number;
  width: number;
  height: number;
  /** Degrees clockwise (its own column, never in props). */
  rotation?: number;
  props: string;
}

export interface CueRow {
  slide_id: string;
  kind: string;
  label: string;
  props: string;
  media_id: string | null;
  media_name: string | null;
  media_kind: string | null;
  media_missing: number | null;
  media_playable?: number | null;
  media_format?: string | null;
}

const FITS: readonly string[] = ['fit', 'fill', 'stretch'] satisfies MediaFit[];

function propsOf(row: CueRow): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(row.props);
    if (parsed && typeof parsed === 'object') return parsed as Record<string, unknown>;
  } catch {
    // Keep the defaults.
  }
  return {};
}

/**
 * A stored cue as the engine runs it; null for kinds Drashti does not run
 * yet, and for cues whose media item is gone. A background with no file that names a video input (Session 51) is
 * that input, by its name.
 */
export function cueFromRow(row: CueRow): SlideCue | null {
  if (!row.media_id) {
    const input = cueInputName({ kind: row.kind, mediaId: null, props: row.props });
    if (input === null) return null;
    return {
      kind: 'background',
      label: row.label,
      name: input,
      missing: false,
      unplayable: null,
      background: { kind: 'input', name: input },
    };
  }
  const media = row.media_kind;
  const props = propsOf(row);
  const unplayable =
    row.media_playable === 0 ? (row.media_format ?? 'a kind of file Drashti cannot play') : null;
  if (row.kind === 'audio') {
    // A video file's sound plays too.
    if (media !== 'audio' && media !== 'video') return null;
    const volume =
      typeof props['volume'] === 'number' && Number.isFinite(props['volume']) ? props['volume'] : 1;
    // Set to play across slides (Session 54: a deck's sound, its deck come in as pictures), as many as a deck can say.
    const across = props['acrossSlides'];
    const slides =
      typeof across === 'number' && Number.isInteger(across) && across > 1 && across <= 10_000
        ? across
        : null;
    return {
      kind: 'audio',
      label: row.label,
      name: row.media_name ?? '',
      missing: row.media_missing === 1,
      unplayable,
      mediaId: row.media_id,
      volume: Math.min(1, Math.max(0, volume)),
      loop: props['loop'] === true,
      ...(slides !== null ? { acrossSlides: slides } : {}),
    };
  }
  if (row.kind !== 'background' || (media !== 'image' && media !== 'video')) return null;
  const fit =
    typeof props['fit'] === 'string' && FITS.includes(props['fit']) ? (props['fit'] as MediaFit) : 'fit';
  return {
    kind: 'background',
    label: row.label,
    name: row.media_name ?? '',
    missing: row.media_missing === 1,
    unplayable,
    background: {
      kind: 'media',
      mediaId: row.media_id,
      media,
      fit,
      loop: media === 'video' && props['loop'] === true,
    },
  };
}

/** Turn a stored element into a render element; null when it is invalid or not drawable yet. */
export function elementFromRow(row: ElementRow): SlideElement | null {
  let props: unknown;
  try {
    props = JSON.parse(row.props);
  } catch {
    return null;
  }
  if (typeof props !== 'object' || props === null) return null;
  const candidate: Record<string, unknown> = {
    ...props,
    id: row.id,
    kind: row.kind,
    frame: { x: row.x, y: row.y, width: row.width, height: row.height },
    ...(row.rotation ? { rotation: row.rotation } : {}),
  };
  let parsed = slideElementSchema.safeParse(candidate);
  // Optional translation metadata must never remove otherwise valid original words.
  // The editor's write boundary still refuses malformed attachments in full.
  if (
    !parsed.success &&
    row.kind === 'text' &&
    ('translations' in candidate || 'translationDisplay' in candidate)
  ) {
    const original = { ...candidate };
    delete original['translations'];
    delete original['translationDisplay'];
    parsed = slideElementSchema.safeParse(original);
  }
  return parsed.success
    ? parsed.data.kind === 'text'
      ? refreshTranslationReview(parsed.data)
      : parsed.data
    : null;
}

export interface NewSlide {
  documentPage?: DocumentPageRef;
  pageSize?: PageSize;
  label?: string;
  notes?: string;
  background?: string | null;
  /** Disabled slides are kept but skipped in the show (ProPresenter can disable slides). */
  enabled?: boolean;
  elements: SlideElement[];
  /** What else happens when the slide goes live (see migration 4). */
  cues?: NewSlideCue[];
  /** Its own transition; left out or null for the presentation's. */
  transition?: Transition | null;
  /** Moves on by itself after this long; left out or null to wait for the operator. */
  autoAdvanceMs?: number | null;
  /** Made from a deck with its animations (Session 54, C2; migration 49): its steps and real media. */
  deck?: DeckSlide | null;
}

export interface NewSlideCue {
  kind: 'background' | 'audio' | 'media' | 'clear' | 'message' | 'timer' | 'other';
  label: string;
  mediaId: string | null;
  props?: Record<string, unknown>;
}

export interface NewPresentation {
  libraryId: string;
  name: string;
  width?: number;
  height?: number;
  notes?: string;
  groups: { name: string; color?: string | null; slides: NewSlide[] }[];
  /** Named orders of groups, as indexes into `groups` (repeats allowed); ref: its id in the source file. */
  arrangements?: { name: string; groups: number[]; ref?: string | null }[];
  /** The arrangement it plays in (an index into `arrangements`), or null/left out for every slide. */
  selectedArrangement?: number | null;
  /** The transition for slides without their own; left out or null for the app's default. */
  transition?: Transition | null;
  /** Auto-advance loops from the last slide to the first. */
  loop?: boolean;
  /**
   * Makes it a kirtan, with these details. Its tracks are the languages of
   * its slides' words: nothing else to give.
   */
  kirtan?: Partial<KirtanDetails>;
  source?: ImportSource | null;
  /** sha256 of the source file, to recognise a re-import. */
  sourceHash?: string | null;
}

/** An earlier import of a file, found by the file's own id or its path. */
export interface ImportedMatch {
  id: string;
  name: string;
  sourcePath: string | null;
  sourceHash: string | null;
}

interface ListRow {
  id: string;
  name: string;
  width: number;
  height: number;
  slide_count: number;
  kirtan_tracks: string | null;
  /** A kirtan's details as JSON (migration 15); null for other presentations. */
  kirtan: string | null;
}

/** An element's columns as stored, but for its id, its slide and its place. */
function elementColumns(element: SlideElement) {
  const { id: _id, kind, frame, rotation, ...props } = element;
  return [kind, frame.x, frame.y, frame.width, frame.height, rotation ?? 0, JSON.stringify(props)] as const;
}

export class PresentationRepo {
  private librariesStmt: Statement<[], { id: string; name: string }> | null = null;
  private listStmt: Statement<[string], ListRow> | null = null;

  /** Elements that failed validation on the last get(), for diagnostics. */
  skippedElements: string[] = [];
  private readonly search: SearchIndex;

  constructor(private readonly db: Db) {
    this.search = new SearchIndex(db);
  }

  ensureLibrary(name: string): string {
    const found = this.db.prepare('SELECT id FROM libraries WHERE name = ?').get(name) as
      { id: string } | undefined;
    if (found) return found.id;
    const id = randomUUID();
    this.db.prepare('INSERT INTO libraries (id, name) VALUES (?, ?)').run(id, name);
    return id;
  }

  /**
   * Every presentation, for the library list, library by library. Cheap at
   * any size: slide counts, kirtan languages and kirtan details are kept on
   * the presentation (migrations 5 and 15), and an index gives each
   * library's presentations in order. The details go as stored, as JSON:
   * the operator window reads them (summariesOf), not the main process.
   */
  list(): PresentationListing[] {
    this.librariesStmt ??= this.db.prepare('SELECT id, name FROM libraries ORDER BY position, name');
    this.listStmt ??= this.db.prepare(
      `SELECT id, name, width, height, slide_count, kirtan_tracks, kirtan FROM presentations
        WHERE library_id = ? AND deleted_at IS NULL
        ORDER BY name COLLATE NOCASE`,
    );
    const list = this.listStmt;
    return this.librariesStmt.all().flatMap((library) =>
      list.all(library.id).map((r) => ({
        id: r.id,
        name: r.name,
        libraryName: library.name,
        slideCount: r.slide_count,
        width: r.width,
        height: r.height,
        kirtanTracks: r.kirtan_tracks === null ? null : toLangs(r.kirtan_tracks),
        kirtan: r.kirtan,
      })),
    );
  }

  /** The categories kirtans in the library have (not removed ones), A to Z. */
  kirtanCategories(): string[] {
    return (
      this.db
        .prepare(
          `SELECT DISTINCT k.category FROM kirtans k JOIN presentations p ON p.id = k.presentation_id
            WHERE p.deleted_at IS NULL AND k.category IS NOT NULL ORDER BY k.category COLLATE NOCASE`,
        )
        .all() as { category: string }[]
    ).map((r) => r.category);
  }

  get(id: string): PresentationDoc | null {
    const p = this.db
      .prepare(
        // Optional editor columns are absent in an older schema read during an upgrade.
        'SELECT * FROM presentations WHERE id = ? AND deleted_at IS NULL',
      )
      .get(id) as
      | (SourceColumns & {
          id: string;
          name: string;
          width: number;
          height: number;
          editor_master?: string | null;
          selected_arrangement_id: string | null;
          transition: string | null;
          loop: number;
        })
      | undefined;
    if (!p) return null;
    const arrangements: ArrangementInfo[] = [];
    for (const row of this.db
      .prepare(
        `SELECT a.id, a.name, ag.group_id FROM arrangements a
           LEFT JOIN arrangement_groups ag ON ag.arrangement_id = a.id
          WHERE a.presentation_id = ?
          ORDER BY a.position, a.rowid, ag.position`,
      )
      .all(id) as { id: string; name: string; group_id: string | null }[]) {
      let a = arrangements.at(-1);
      if (a?.id !== row.id) {
        a = { id: row.id, name: row.name, groupIds: [] };
        arrangements.push(a);
      }
      if (row.group_id) a.groupIds.push(row.group_id);
    }
    const groups = this.db
      .prepare('SELECT id, name, color FROM slide_groups WHERE presentation_id = ? ORDER BY position, rowid')
      .all(id) as { id: string; name: string; color: string | null }[];
    const slides = this.db
      .prepare(
        `SELECT s.*
           FROM slides s JOIN slide_groups g ON g.id = s.group_id
          WHERE g.presentation_id = ? AND s.enabled = 1
          ORDER BY g.position, g.rowid, s.position, s.rowid`,
      )
      .all(id) as {
      id: string;
      group_id: string;
      label: string;
      notes: string;
      background: string | null;
      darken: string | null;
      transition: string | null;
      auto_advance_ms: number | null;
      macro_id: string | null;
      deck: string | null;
      editor_design?: string | null;
      document_page?: string | null;
      page_size?: string | null;
    }[];
    const elements = this.db
      .prepare(
        `SELECT e.id, e.slide_id, e.kind, e.x, e.y, e.width, e.height, e.rotation, e.props
           FROM elements e JOIN slides s ON s.id = e.slide_id JOIN slide_groups g ON g.id = s.group_id
          WHERE g.presentation_id = ?
          ORDER BY e.slide_id, e.position, e.rowid`,
      )
      .all(id) as ElementRow[];

    this.skippedElements = [];
    const bySlide = new Map<string, SlideElement[]>();
    for (const row of elements) {
      const element = elementFromRow(row);
      if (!element) {
        if (row.kind === 'text' || row.kind === 'shape') this.skippedElements.push(row.id);
        continue;
      }
      const list = bySlide.get(row.slide_id) ?? [];
      list.push(element);
      bySlide.set(row.slide_id, list);
    }

    const cueRows = this.db
      .prepare(
        `SELECT c.slide_id, c.kind, c.label, c.props, c.media_id,
                m.name AS media_name, m.kind AS media_kind,
                -- Deleted media (Session 26a) is a missing file until it is undone.
                CASE WHEN m.deleted_at IS NOT NULL THEN 1 ELSE m.missing END AS media_missing,
                m.playable AS media_playable, m.format AS media_format
           FROM slide_cues c JOIN slides s ON s.id = c.slide_id JOIN slide_groups g ON g.id = s.group_id
           LEFT JOIN media m ON m.id = c.media_id
          WHERE g.presentation_id = ?
          ORDER BY c.slide_id, c.position`,
      )
      .all(id) as CueRow[];
    const cuesBySlide = new Map<string, SlideCue[]>();
    for (const row of cueRows) {
      const cue = cueFromRow(row);
      if (!cue) continue;
      const list = cuesBySlide.get(row.slide_id) ?? [];
      list.push(cue);
      cuesBySlide.set(row.slide_id, list);
    }

    const groupInfos = new Map<string, GroupInfo>(
      groups.map((g) => [g.id, { id: g.id, name: g.name, color: g.color, slides: [] }]),
    );
    const master = masterFromJson(p.editor_master);
    const masterCues = master
      ? master.cues.flatMap((c) => {
          const media = c.mediaId
            ? (this.db
                .prepare(
                  'SELECT name, kind, CASE WHEN deleted_at IS NOT NULL THEN 1 ELSE missing END AS missing, playable, format FROM media WHERE id = ?',
                )
                .get(c.mediaId) as
                | {
                    name: string;
                    kind: string;
                    missing: number;
                    playable: number | null;
                    format: string | null;
                  }
                | undefined)
            : undefined;
          const cue = cueFromRow({
            slide_id: master.id,
            kind: c.kind,
            label: c.label,
            props: c.props,
            media_id: c.mediaId,
            media_name: media?.name ?? null,
            media_kind: media?.kind ?? null,
            media_missing: media?.missing ?? null,
            media_playable: media?.playable,
            media_format: media?.format,
          });
          return cue ? [cue] : [];
        })
      : [];
    slides.forEach((s, index) => {
      const documentPage = documentPageFromJson(s.document_page);
      const pageSize = pageSizeFromJson(s.page_size);
      const darken = darkenFromJson(s.darken);
      // A deck's slide (Session 54, C2): left out for every other slide, as darkening is.
      const deck = deckFromJson(s.deck);
      const page = cropRenderedPage(
        composeSlide(
          {
            id: s.id,
            ...(pageSize ?? documentCanvas(documentPage, p)),
            background: s.background,
            // Left out for none, so a slide without it is the same data as before (Sessions 31–36).
            ...(darken ? { darken } : {}),
            elements: bySlide.get(s.id) ?? [],
            ...(deck ? { deck } : {}),
          },
          slideDesignFromJson(s.editor_design),
          master,
          (cuesBySlide.get(s.id) ?? []).some((c) => c.kind === 'background'),
          slideCanvas(master ?? undefined, p),
          index,
        ),
        documentPage?.crop,
        sourcePaperForCrop(documentPage, pageSize),
      );
      const slide = pageOnScreens(page, { width: p.width, height: p.height });
      const info: SlideInfo = {
        id: s.id,
        index,
        label: s.label,
        notes: s.notes,
        slide,
        cues: [
          ...(!deck && master && !slideDesignFromJson(s.editor_design)?.skipMaster ? masterCues : []),
          ...(cuesBySlide.get(s.id) ?? []),
        ],
        transition: transitionFromJson(s.transition),
        autoAdvanceMs: s.auto_advance_ms,
        macroId: s.macro_id,
      };
      groupInfos.get(s.group_id)?.slides.push(info);
    });

    const kirtanRow = this.db
      .prepare(
        'SELECT category, kavi, raag, occasions, audio_media_id FROM kirtans WHERE presentation_id = ?',
      )
      .get(id) as
      | {
          category: string | null;
          kavi: string | null;
          raag: string | null;
          occasions: string;
          audio_media_id: string | null;
        }
      | undefined;
    const groupList = [...groupInfos.values()];
    let kirtan: PresentationDoc['kirtan'] = null;
    if (kirtanRow) {
      kirtan = {
        category: kirtanRow.category,
        kavi: kirtanRow.kavi,
        raag: kirtanRow.raag,
        occasions: occasionsFrom(kirtanRow.occasions),
        audioMediaId: kirtanRow.audio_media_id,
        tracks: langsOf(groupList.flatMap((g) => g.slides.flatMap((s) => s.slide.elements))),
      };
      // Each screen shows a kirtan's slides in its own languages.
      for (const g of groupList) for (const s of g.slides) s.slide.kirtan = true;
    }

    return {
      id: p.id,
      name: p.name,
      width: p.width,
      height: p.height,
      groups: groupList,
      arrangements,
      selectedArrangementId: p.selected_arrangement_id,
      transition: transitionFromJson(p.transition),
      loop: p.loop === 1,
      kirtan,
      source: toSource(p),
    };
  }

  /** A kirtan's details as stored; null when it is not a kirtan (or is gone). */
  kirtanDetails(id: string): KirtanDetails | null {
    const k = this.db
      .prepare(
        'SELECT category, kavi, raag, occasions, audio_media_id FROM kirtans WHERE presentation_id = ?',
      )
      .get(id) as
      | {
          category: string | null;
          kavi: string | null;
          raag: string | null;
          occasions: string;
          audio_media_id: string | null;
        }
      | undefined;
    return k
      ? {
          category: k.category,
          kavi: k.kavi,
          raag: k.raag,
          occasions: occasionsFrom(k.occasions),
          audioMediaId: k.audio_media_id,
        }
      : null;
  }

  /** A presentation's content as stored, ids and all (see content.ts); null if it is gone. */
  content(id: string): ContentRows | null {
    return readContent(this.db, id);
  }

  /** Put content back (edited words, a theme, Undo), search index included, in one transaction. */
  setContent(rows: ContentRows): void {
    this.db.transaction(() => {
      writeContent(this.db, rows);
      this.search.update(rows.presentationId);
    })();
  }

  /** Choose the order a presentation plays in: one of its arrangements, or null for every slide. */
  setSelectedArrangement(presentationId: string, arrangementId: string | null): boolean {
    if (arrangementId !== null) {
      const own = this.db
        .prepare('SELECT 1 FROM arrangements WHERE id = ? AND presentation_id = ?')
        .get(arrangementId, presentationId);
      if (!own) return false;
    }
    return (
      this.db
        .prepare('UPDATE presentations SET selected_arrangement_id = ? WHERE id = ? AND deleted_at IS NULL')
        .run(arrangementId, presentationId).changes === 1
    );
  }

  /** Insert a whole presentation in one transaction; returns its id. */
  insert(input: NewPresentation): string {
    const id = randomUUID();
    this.db.transaction(() => {
      const s = input.source ?? null;
      this.db
        .prepare(
          `INSERT INTO presentations (id, library_id, name, width, height, notes, transition, loop, source_kind, source_path, source_ref, source_imported_at, source_hash)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          id,
          input.libraryId,
          input.name,
          input.width ?? 1920,
          input.height ?? 1080,
          input.notes ?? '',
          transitionToJson(input.transition),
          input.loop ? 1 : 0,
          s?.kind ?? null,
          s?.path ?? null,
          s?.ref ?? null,
          s?.importedAt ?? null,
          input.sourceHash ?? null,
        );
      this.writeContent(id, input);
    })();
    return id;
  }

  /**
   * Replace a presentation's content (groups, slides, arrangements, kirtan
   * lines) and source in one transaction. It keeps its id, library and name,
   * so playlists and the operator's renaming survive a re-import, and its
   * slides theirs (sameSlides).
   */
  replace(id: string, input: NewPresentation): boolean {
    let found = false;
    this.db.transaction(() => {
      const s = input.source ?? null;
      const changed = this.db
        .prepare(
          `UPDATE presentations SET width = ?, height = ?, notes = ?, transition = ?, loop = ?, source_kind = ?,
             source_path = ?, source_ref = ?, source_imported_at = ?, source_hash = ?,
             updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), content_rev = content_rev + 1
           WHERE id = ? AND deleted_at IS NULL`,
        )
        .run(
          input.width ?? 1920,
          input.height ?? 1080,
          input.notes ?? '',
          transitionToJson(input.transition),
          input.loop ? 1 : 0,
          s?.kind ?? null,
          s?.path ?? null,
          s?.ref ?? null,
          s?.importedAt ?? null,
          input.sourceHash ?? null,
          id,
        );
      if (changed.changes === 0) return;
      found = true;
      const same = this.sameSlides(id, input);
      // Groups cascade to slides, elements and arrangement entries.
      this.db.prepare('DELETE FROM slide_groups WHERE presentation_id = ?').run(id);
      this.db.prepare('DELETE FROM arrangements WHERE presentation_id = ?').run(id);
      this.db.prepare('DELETE FROM kirtans WHERE presentation_id = ?').run(id);
      this.writeContent(id, input, same);
    })();
    return found;
  }

  /**
   * Which of the stored slides each of `input`'s is (alpha.31): its id, or undefined for a new one. A playlist's own
   * order, and the show, name slides by their ids: with new ones, a slide taken out into a row of its own was gone from
   * that row, and back in its deck's. First those with the very same on them, at their place or moved; then each other
   * is the slide that came after the one before it.
   */
  private sameSlides(id: string, input: NewPresentation): (string | undefined)[] {
    const stored = new Map<string, unknown[]>();
    for (const [slideId, ...element] of this.db
      .prepare(
        `SELECT s.id, e.kind, e.x, e.y, e.width, e.height, e.rotation, e.props
           FROM slide_groups g JOIN slides s ON s.group_id = g.id LEFT JOIN elements e ON e.slide_id = s.id
          WHERE g.presentation_id = ?
          ORDER BY g.position, g.rowid, s.position, s.rowid, e.position, e.rowid`,
      )
      .raw()
      .all(id) as [string, ...unknown[]][]) {
      const on = stored.get(slideId) ?? [];
      if (element[0] !== null) on.push(element);
      stored.set(slideId, on);
    }
    const ids = [...stored.keys()];
    const was = [...stored.values()].map((on) => JSON.stringify(on));
    const now = input.groups.flatMap((g) =>
      g.slides.map((sl) => JSON.stringify(sl.elements.map(elementColumns))),
    );
    const same = now.map((on, i) => (on === was[i] ? ids[i] : undefined));
    const left = new Map<string, string[]>();
    was.forEach((on, i) => {
      const slideId = ids[i];
      if (slideId === undefined || same[i] === slideId) return;
      const alike = left.get(on) ?? [];
      alike.push(slideId);
      left.set(on, alike);
    });
    now.forEach((on, i) => {
      same[i] ??= left.get(on)?.shift();
    });
    const taken = new Set(same);
    let next = 0;
    return same.map((slideId) => {
      const it = slideId ?? (taken.has(ids[next]) ? undefined : ids[next]);
      if (it === undefined) return undefined;
      taken.add(it);
      next = ids.indexOf(it) + 1;
      return it;
    });
  }

  private writeContent(id: string, input: NewPresentation, same: readonly (string | undefined)[] = []): void {
    const db = this.db;
    const insertGroup = db.prepare(
      'INSERT INTO slide_groups (id, presentation_id, name, color, position) VALUES (?, ?, ?, ?, ?)',
    );
    const insertSlide = db.prepare(
      `INSERT INTO slides (id, group_id, position, label, notes, background, transition, auto_advance_ms, enabled)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    // A deck's slides (Session 54, C2): only then is the column named, so a library made by an older migration
    // (the tests' own) still takes every other presentation.
    const anyDeck = input.groups.some((g) => g.slides.some((sl) => sl.deck));
    const setDeck = anyDeck ? db.prepare('UPDATE slides SET deck = ? WHERE id = ?') : null;
    const anyDocument = input.groups.some((g) => g.slides.some((sl) => sl.documentPage));
    const setDocument = anyDocument ? db.prepare('UPDATE slides SET document_page = ? WHERE id = ?') : null;
    const anyPageSize = input.groups.some((g) => g.slides.some((sl) => sl.pageSize));
    const setPageSize = anyPageSize ? db.prepare('UPDATE slides SET page_size = ? WHERE id = ?') : null;
    const insertElement = db.prepare(
      'INSERT INTO elements (id, slide_id, position, kind, x, y, width, height, rotation, props) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    );
    const insertCue = db.prepare(
      'INSERT INTO slide_cues (id, slide_id, position, kind, label, media_id, props) VALUES (?, ?, ?, ?, ?, ?, ?)',
    );
    const groupIds: string[] = [];
    let at = 0;
    input.groups.forEach((group, gi) => {
      const groupId = randomUUID();
      groupIds.push(groupId);
      insertGroup.run(groupId, id, group.name, group.color ?? null, gi);
      group.slides.forEach((slide, si) => {
        const slideId = same[at++] ?? randomUUID();
        insertSlide.run(
          slideId,
          groupId,
          si,
          slide.label ?? '',
          slide.notes ?? '',
          slide.background ?? null,
          transitionToJson(slide.transition),
          slide.autoAdvanceMs ?? null,
          slide.enabled === false ? 0 : 1,
        );
        if (setDeck && slide.deck) setDeck.run(deckToJson(slide.deck), slideId);
        if (setDocument && slide.documentPage) setDocument.run(JSON.stringify(slide.documentPage), slideId);
        if (setPageSize && slide.pageSize) setPageSize.run(JSON.stringify(slide.pageSize), slideId);
        slide.elements.forEach((element, ei) => {
          insertElement.run(randomUUID(), slideId, ei, ...elementColumns(element));
        });
        slide.cues?.forEach((cue, ci) => {
          insertCue.run(
            randomUUID(),
            slideId,
            ci,
            cue.kind,
            cue.label,
            cue.mediaId,
            JSON.stringify(cue.props ?? {}),
          );
        });
      });
    });
    if (input.arrangements?.length) {
      const insertArrangement = db.prepare(
        'INSERT INTO arrangements (id, presentation_id, name, position, source_ref) VALUES (?, ?, ?, ?, ?)',
      );
      const insertEntry = db.prepare(
        'INSERT INTO arrangement_groups (arrangement_id, position, group_id) VALUES (?, ?, ?)',
      );
      input.arrangements.forEach((arrangement, ai) => {
        const arrangementId = randomUUID();
        insertArrangement.run(arrangementId, id, arrangement.name, ai, arrangement.ref ?? null);
        let position = 0;
        for (const index of arrangement.groups) {
          const groupId = groupIds[index];
          if (groupId) insertEntry.run(arrangementId, position++, groupId);
        }
        if (input.selectedArrangement === ai) {
          db.prepare('UPDATE presentations SET selected_arrangement_id = ? WHERE id = ?').run(
            arrangementId,
            id,
          );
        }
      });
    }
    if (input.kirtan) {
      const k = input.kirtan;
      db.prepare(
        'INSERT INTO kirtans (presentation_id, category, kavi, raag, occasions, audio_media_id) VALUES (?, ?, ?, ?, ?, ?)',
      ).run(
        id,
        k.category ?? null,
        k.kavi ?? null,
        k.raag ?? null,
        JSON.stringify(k.occasions ?? []),
        k.audioMediaId ?? null,
      );
    }
    // What the library list shows, kept here so the list never has to count (migration 5).
    const slideCount = input.groups.reduce(
      (n, g) => n + g.slides.filter((sl) => sl.enabled !== false).length,
      0,
    );
    const tracks = input.kirtan
      ? langsOf(
          input.groups.flatMap((g) =>
            g.slides.filter((sl) => sl.enabled !== false).flatMap((sl) => sl.elements),
          ),
        ).join(',')
      : null;
    db.prepare('UPDATE presentations SET slide_count = ?, kirtan_tracks = ? WHERE id = ?').run(
      slideCount,
      tracks,
      id,
    );
    // Searchable as soon as it is written (same transaction).
    this.search.update(id);
  }

  /**
   * Earlier imports of a source that are still in the library: by the
   * file's own id when it has one, otherwise by path. Newest first.
   */
  findImported(kind: ImportSource['kind'], ref: string | null, path: string): ImportedMatch[] {
    const rows = (
      ref
        ? this.db
            .prepare(
              'SELECT id, name, source_path, source_hash FROM presentations WHERE source_kind = ? AND source_ref = ? AND deleted_at IS NULL ORDER BY created_at DESC, rowid DESC',
            )
            .all(kind, ref)
        : this.db
            .prepare(
              'SELECT id, name, source_path, source_hash FROM presentations WHERE source_kind = ? AND source_path = ? AND source_ref IS NULL AND deleted_at IS NULL ORDER BY created_at DESC, rowid DESC',
            )
            .all(kind, path)
    ) as { id: string; name: string; source_path: string | null; source_hash: string | null }[];
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      sourcePath: r.source_path,
      sourceHash: r.source_hash,
    }));
  }

  /**
   * Whether any of a presentation's slides was made from a deck with its animations (Session 54, C2): a deck
   * imported as pictures has none, and is imported again with them where this computer can now make them.
   */
  /**
   * Which of these presentations a phone may put up (alpha.23, QA23-PHONE-1), in one read for a playlist's rows (the
   * review's S2): shared/phones/phone-decks.ts isPhoneDeck as the library has it: a document's pages (source 'pictures') or
   * holding a deck's slide (one switched on, as get() reads them), never a kirtan; a removed one never. A test keeps the
   * two agreeing (main/network/phones/phone-decks.test.ts).
   */
  phoneDecks(ids: readonly string[]): Set<string> {
    const found = new Set<string>();
    // In parts, well under SQLite's limit on a statement's values.
    for (let at = 0; at < ids.length; at += 500) {
      const part = ids.slice(at, at + 500);
      const rows = this.db
        .prepare(
          `SELECT p.id FROM presentations p
            WHERE p.id IN (${part.map(() => '?').join(', ')}) AND p.deleted_at IS NULL
              AND NOT EXISTS (SELECT 1 FROM kirtans k WHERE k.presentation_id = p.id)
              AND (p.source_kind = 'pictures' OR EXISTS (
                SELECT 1 FROM slides s JOIN slide_groups g ON g.id = s.group_id
                 WHERE g.presentation_id = p.id AND s.enabled = 1 AND s.deck IS NOT NULL))`,
        )
        .all(...part) as { id: string }[];
      for (const row of rows) found.add(row.id);
    }
    return found;
  }

  hasDeckSlides(id: string): boolean {
    return (
      this.db
        .prepare(
          `SELECT 1 FROM slides s JOIN slide_groups g ON g.id = s.group_id
            WHERE g.presentation_id = ? AND s.deck IS NOT NULL LIMIT 1`,
        )
        .get(id) !== undefined
    );
  }

  /**
   * Slides still marked as preparing (Session 56) made plain pictures: their deck's import ended without their clips
   * (cut short, or the slides changed meanwhile), or Drashti stopped before it was done (every one, at a start). Their
   * presentations' content moves on. How many slides.
   */
  clearPreparing(presentationId?: string): number {
    const marked = `s.deck IS NOT NULL AND json_valid(s.deck) AND json_extract(s.deck, '$.preparing') = 1`;
    // An index of those alone, nearly always empty: without it every start read every deck there is before the window
    // came (alpha.31: 317 MB in a library made for it, 9,900 decks of 30 KB). It is no migration, so an older Drashti
    // still opens the library.
    if (presentationId === undefined)
      try {
        withoutWaiting(this.db, () =>
          this.db.exec(
            `CREATE INDEX IF NOT EXISTS slides_preparing ON slides(group_id) WHERE ${marked.replaceAll('s.deck', 'deck')}`,
          ),
        );
      } catch {
        // No room for it, or another program holds the library: every slide is looked at, as before.
      }
    let cleared = 0;
    this.db.transaction(() => {
      const ids = (
        presentationId === undefined
          ? this.db
              .prepare(
                `SELECT DISTINCT g.presentation_id FROM slides s JOIN slide_groups g ON g.id = s.group_id
                  WHERE ${marked}`,
              )
              .pluck()
              .all()
          : [presentationId]
      ) as string[];
      for (const id of ids) {
        const changed = this.db
          .prepare(
            `UPDATE slides SET deck = NULL WHERE id IN (SELECT s.id FROM slides s JOIN slide_groups g ON g.id = s.group_id
               WHERE g.presentation_id = ? AND ${marked})`,
          )
          .run(id).changes;
        if (changed === 0) continue;
        cleared += changed;
        this.db
          .prepare(
            `UPDATE presentations SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), content_rev = content_rev + 1
              WHERE id = ?`,
          )
          .run(id);
      }
    })();
    return cleared;
  }

  /**
   * A presentation imported from a file with exactly these bytes (from anywhere): the first one not passed over by
   * where it came from (phonecopy: a phone's copy, for a file from anywhere else).
   */
  findByHash(
    kind: ImportSource['kind'],
    hash: string,
    passOver: (sourcePath: string | null) => boolean = () => false,
  ): ImportedMatch | null {
    const rows = this.db
      .prepare(
        'SELECT id, name, source_path, source_hash FROM presentations WHERE source_kind = ? AND source_hash = ? AND deleted_at IS NULL',
      )
      .iterate(kind, hash) as IterableIterator<{
      id: string;
      name: string;
      source_path: string | null;
      source_hash: string | null;
    }>;
    for (const r of rows) {
      if (passOver(r.source_path)) continue;
      return { id: r.id, name: r.name, sourcePath: r.source_path, sourceHash: r.source_hash };
    }
    return null;
  }

  /**
   * The newest presentation still in the library that was imported from this
   * file: by its exact path, or else by its file name from any folder (a
   * playlist names files by their path on the machine it was made on).
   */
  findBySourceFile(kind: ImportSource['kind'], path: string): string | null {
    const exact = this.db
      .prepare(
        'SELECT id FROM presentations WHERE source_kind = ? AND source_path = ? AND deleted_at IS NULL ORDER BY created_at DESC, rowid DESC LIMIT 1',
      )
      .get(kind, path) as { id: string } | undefined;
    if (exact) return exact.id;
    const name = path.split(/[\\/]/u).pop() ?? '';
    if (name === '') return null;
    const escaped = name.replace(/[\\%_]/gu, (c) => `\\${c}`);
    const byName = this.db
      .prepare(
        `SELECT id FROM presentations WHERE source_kind = ? AND deleted_at IS NULL
           AND (source_path LIKE ? ESCAPE '\\' OR source_path LIKE ? ESCAPE '\\' OR source_path = ?)
         ORDER BY created_at DESC, rowid DESC LIMIT 1`,
      )
      // The LIKE escape character is a backslash, so a literal backslash is doubled in the pattern.
      .get(kind, `%/${escaped}`, `%\\\\${escaped}`, name) as { id: string } | undefined;
    return byName?.id ?? null;
  }

  /** `name`, or `name (2)`, `name (3)`... whichever is free in the library. */
  uniqueName(libraryId: string, name: string): string {
    const taken = new Set(
      (
        this.db
          .prepare(
            'SELECT name FROM presentations WHERE library_id = ? AND deleted_at IS NULL AND (name = ? OR name LIKE ?)',
          )
          .all(libraryId, name, `${name} (%)`) as { name: string }[]
      ).map((r) => r.name),
    );
    if (!taken.has(name)) return name;
    for (let n = 2; ; n++) {
      const candidate = `${name} (${n})`;
      if (!taken.has(candidate)) return candidate;
    }
  }

  /**
   * The kinds of slide change stored in a presentation: its own, its slides' and its decks' steps'. One slide at each
   * step, for its reader to let others go between two: a PowerPoint's may hold 100 KB, and 300 of those take a second.
   */
  *changeKinds(id: string): Generator<string | null> {
    const own = this.db.prepare("SELECT transition ->> '$.kind' FROM presentations WHERE id = ?").pluck();
    yield (own.get(id) ?? null) as string | null;
    const slides = this.db
      .prepare(
        'SELECT s.id FROM slide_groups g JOIN slides s ON s.group_id = g.id WHERE g.presentation_id = ?',
      )
      .pluck()
      .all(id);
    // Both of a deck's in one: its JSON is gone through once.
    const kinds = this.db.prepare(
      `SELECT transition ->> '$.kind' AS own, json_extract(deck, '$.drashti.transition.kind', '$.stepTransitions') AS deck
         FROM slides WHERE id = ?`,
    );
    for (const slide of slides) {
      // None where it was deleted since the last step.
      const its = kinds.get(slide) as { own: string | null; deck: string | null } | undefined;
      yield its?.own ?? null;
      if (!its?.deck) continue;
      const [whole, steps] = JSON.parse(its.deck) as [
        string | null,
        Record<string, { transition?: { kind?: string } } | undefined> | null,
      ];
      yield whole;
      for (const step of Object.values(steps ?? {})) yield step?.transition?.kind ?? null;
    }
  }

  /** Remove presentations; Undo (restore) can bring them back until they are purged. Returns those removed. */
  remove(ids: readonly string[]): string[] {
    const stmt = this.db.prepare(
      "UPDATE presentations SET deleted_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ? AND deleted_at IS NULL",
    );
    const removed: string[] = [];
    this.db.transaction(() => {
      for (const id of ids)
        if (stmt.run(id).changes > 0) {
          removed.push(id);
          this.search.drop(id);
        }
    })();
    return removed;
  }

  /** Bring removed presentations back. Returns those restored. */
  restore(ids: readonly string[]): string[] {
    const stmt = this.db.prepare(
      'UPDATE presentations SET deleted_at = NULL WHERE id = ? AND deleted_at IS NOT NULL',
    );
    const restored: string[] = [];
    this.db.transaction(() => {
      for (const id of ids)
        if (stmt.run(id).changes > 0) {
          restored.push(id);
          this.search.update(id);
        }
    })();
    return restored;
  }

  /** Delete for good what was removed before `before` (an ISO time). Returns how many. */
  purgeRemoved(before: string): number {
    if (
      !this.db
        .prepare('SELECT 1 FROM presentations WHERE deleted_at IS NOT NULL AND deleted_at < ? LIMIT 1')
        .get(before)
    )
      return 0;
    // Each one deleted is looked for among every playlist's rows: without an index of theirs, 500 deleted held the start
    // up for seconds, before the window came (alpha.33). No migration, as slides_preparing (clearPreparing).
    try {
      this.db.exec(
        'CREATE INDEX IF NOT EXISTS playlist_items_by_presentation ON playlist_items(presentation_id) WHERE presentation_id IS NOT NULL',
      );
    } catch {
      // No room for it: slower, as before.
    }
    return this.db
      .prepare('DELETE FROM presentations WHERE deleted_at IS NOT NULL AND deleted_at < ?')
      .run(before).changes;
  }
}

/**
 * A playlist item's own order of slides (Session 55, Part 4b), by the item's id, with its presentation; null when it
 * has none.
 */
export type OwnOrderLookup = (
  itemId: string,
) => { presentationId: string; order: Extract<ItemOrder, { mode: 'slides' }> } | null;

/**
 * The engine's view of the library: slides in order, cached per presentation. The order "item:<id>" (Session 55,
 * Part 4b) is a playlist item's own order of the presentation's slides, read from its playlist each time (`ownOrder`):
 * an item that has none, or is another presentation's, plays the presentation's own order.
 */
export class DbSlideSource implements SlideSource {
  private readonly cache = new Map<string, PresentationDoc | null>();

  constructor(
    private readonly repo: PresentationRepo,
    private readonly ownOrder: OwnOrderLookup = () => null,
  ) {}

  /** Forget cached slides after a presentation changes (or all of them). */
  invalidate(presentationId?: string): void {
    if (presentationId) this.cache.delete(presentationId);
    else this.cache.clear();
  }

  private doc(presentationId: string): PresentationDoc | null {
    if (!this.cache.has(presentationId)) this.cache.set(presentationId, this.repo.get(presentationId));
    return this.cache.get(presentationId) ?? null;
  }

  order(presentationId: string, arrangementId?: string | null): PlayOrder | null {
    const doc = this.doc(presentationId);
    if (!doc) return null;
    const itemId = ownOrderItem(arrangementId);
    const own = itemId === null ? null : this.ownOrder(itemId);
    const played =
      itemId !== null && own?.presentationId === presentationId
        ? itemPlayOrder(doc, own.order, itemId)
        : playOrder(
            doc,
            itemId !== null || arrangementId === undefined ? doc.selectedArrangementId : arrangementId,
          );
    return {
      arrangementId: played.arrangementId,
      slides: played.slides.map((o) => ({
        id: o.slide.id,
        slide: playbackTranslationSlide(o.slide.slide),
        cues: o.slide.cues,
        notes: o.slide.notes,
        transition: o.slide.transition,
        autoAdvanceMs: o.slide.autoAdvanceMs,
        macroId: o.slide.macroId,
      })),
      transition: doc.transition,
      loop: doc.loop,
    };
  }
}
