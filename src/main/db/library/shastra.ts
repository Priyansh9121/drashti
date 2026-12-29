import { randomUUID } from 'node:crypto';
import type { Lang } from '../../../shared/slides/model';
import { LANGS } from '../../../shared/slides/model';
import { toDevanagari, toGujaratiScript } from '../../../shared/words/scripts';
import { foldText, ftsQuery, matchesAll, SEARCH_LIMIT, searchWords } from '../../../shared/library/search';
import type {
  LoadedItem,
  LoadedSection,
  LoadedText,
  PassageKey,
  RefSection,
  RefText,
  ShastraHit,
  ShastraItemRow,
  ShastraSectionNode,
  ShastraTextInfo,
  ShastraTree,
} from '../../../shared/library/shastra';
import { passageId, referenceLine, refKey } from '../../../shared/library/shastra';
import type { TranslitStyle } from '../../../shared/words/translit';
import { capitalize, transliterate } from '../../../shared/words/translit';
import type { Statement } from 'better-sqlite3';
import {
  type BuildNames,
  dropBuild,
  type Rebuild,
  type RebuildOptions,
  startRebuild,
  stopRebuild,
} from './background-rebuild';
import type { Db } from '../base/database';
import { cutText } from '../../../shared/words/text';

/*
 * Shastra texts in the library (migration 25). Loading a text whose
 * abbreviation is already there updates it in place: sections keep their ids
 * by their path, items by their section and number, and what is no longer
 * in the file goes. Missing transliteration, and Sanskrit in the script the
 * file did not give, are made here and marked as made (shared/words/scripts.ts,
 * shared/words/translit.ts), as for kirtans.
 */

const NOW = "strftime('%Y-%m-%dT%H:%M:%fZ', 'now')";

/** How the search index is folded: bump to fold every loaded text again at the next start. 1: Session 13's spellings; 2: Session 14's. */
export const SHASTRA_SEARCH_VERSION = 2;
const SEARCH_VERSION_KEY = 'shastra.search.version';

/** An item as its search entry needs it: its row (the entry's rowid), its number and section, and its book's name. */
interface ItemRow {
  rowid: number;
  id: string;
  number: number;
  section_id: string | null;
  name: string;
}
const ITEM_ROWS = `SELECT i.rowid AS rowid, i.id, i.number, i.section_id, x.name FROM shastra_items i
  JOIN shastra_texts x ON x.id = i.text_id`;
/** A section's labels, from the book down. */
const LABELS_OF = `WITH RECURSIVE up(id, parent_id, label, depth) AS (
    SELECT id, parent_id, label, 0 FROM shastra_sections WHERE id = ?
    UNION ALL SELECT s.id, s.parent_id, s.label, up.depth + 1 FROM shastra_sections s JOIN up ON s.id = up.parent_id)
  SELECT label FROM up ORDER BY depth DESC`;

/**
 * The books' index as a rebuild builds it beside the live one (R02's follow-up): migration 25's fts5 table under
 * another name, and a note of every item written meanwhile, by any connection (the import worker loads books from its
 * own), made by triggers in the same transaction as the write. Only load() and remove() write the books: load()
 * writes every item of the book it loads (an upsert, or a delete for one no longer in the file), and remove() deletes
 * the book, whose items go by cascade. So a changed name, label or word always comes with its items' rows, and the
 * triggers on shastra_items note them all (shastra-rebuild.test.ts holds the table to the migrated schema).
 */
const BUILD = `
CREATE VIRTUAL TABLE shastra_fts_next USING fts5(reference, body, tokenize = 'ascii', prefix = '2 3');
CREATE TABLE shastra_next_dirty (item INTEGER PRIMARY KEY);
CREATE TRIGGER shastra_items_follow_insert AFTER INSERT ON shastra_items BEGIN
  INSERT OR IGNORE INTO shastra_next_dirty (item) VALUES (new.rowid);
END;
CREATE TRIGGER shastra_items_follow_update AFTER UPDATE ON shastra_items BEGIN
  INSERT OR IGNORE INTO shastra_next_dirty (item) VALUES (new.rowid);
END;
CREATE TRIGGER shastra_items_follow_delete AFTER DELETE ON shastra_items BEGIN
  INSERT OR IGNORE INTO shastra_next_dirty (item) VALUES (old.rowid);
END;
`;
const BUILD_NAMES: BuildNames = [
  ['TRIGGER', 'shastra_items_follow_insert'],
  ['TRIGGER', 'shastra_items_follow_update'],
  ['TRIGGER', 'shastra_items_follow_delete'],
  ['TABLE', 'shastra_next_dirty'],
  ['TABLE', 'shastra_fts_next'],
];
/** The new index goes in: the old one goes, and the new one takes its name (fts5 moves its own tables with it). */
const SWAP = `
DROP TRIGGER shastra_items_follow_insert;
DROP TRIGGER shastra_items_follow_update;
DROP TRIGGER shastra_items_follow_delete;
DROP TABLE shastra_next_dirty;
DROP TABLE shastra_fts;
ALTER TABLE shastra_fts_next RENAME TO shastra_fts;
`;
const REBUILD = 'shastra';

function markIndexCurrent(db: Db): void {
  db.prepare(
    'INSERT INTO app_meta (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value',
  ).run(SEARCH_VERSION_KEY, String(SHASTRA_SEARCH_VERSION));
}

export interface LoadResult {
  textId: string;
  outcome: 'added' | 'updated' | 'unchanged';
  name: string;
  items: number;
  sections: number;
  /** Words Drashti made, by what they are. */
  made: { translit: number; script: number };
}

/** A passage's words, as its slides need them. */
export interface PassageContent {
  text: { id: string; name: string; abbreviation: string; themeId: string | null; loadedAt: string };
  sectionLabels: string[];
  items: { id: string; number: number; title: string; texts: Partial<Record<Lang, string>> }[];
}

interface TextRow {
  id: string;
  name: string;
  abbreviation: string;
  description: string;
  theme_id: string | null;
  languages: string;
  item_count: number;
  section_count: number;
  source_path: string | null;
  source_hash: string | null;
  loaded_at: string;
}

const TEXT_COLUMNS =
  'id, name, abbreviation, description, theme_id, languages, item_count, section_count, source_path, source_hash, loaded_at';

function info(row: TextRow): ShastraTextInfo {
  let languages: Partial<Record<Lang, number>> = {};
  try {
    const parsed = JSON.parse(row.languages) as Record<string, unknown>;
    languages = Object.fromEntries(
      Object.entries(parsed).filter(
        (e): e is [Lang, number] => (LANGS as readonly string[]).includes(e[0]) && typeof e[1] === 'number',
      ),
    );
  } catch {
    // None known.
  }
  return {
    id: row.id,
    name: row.name,
    abbreviation: row.abbreviation,
    description: row.description,
    themeId: row.theme_id,
    itemCount: row.item_count,
    sectionCount: row.section_count,
    languages,
    sourcePath: row.source_path,
    loadedAt: row.loaded_at,
  };
}

/** An item's words with what Drashti makes when the file leaves it out. */
export function withMadeWords(
  texts: Partial<Record<Lang, string>>,
  style: TranslitStyle,
): { texts: Partial<Record<Lang, string>>; made: Lang[] } {
  const out = { ...texts };
  const made: Lang[] = [];
  if (out.sa !== undefined && out['sa-gu'] === undefined) {
    out['sa-gu'] = toGujaratiScript(out.sa);
    made.push('sa-gu');
  } else if (out['sa-gu'] !== undefined && out.sa === undefined) {
    out.sa = toDevanagari(out['sa-gu']);
    made.push('sa');
  }
  if (out.translit === undefined) {
    const sanskrit = out.sa ?? out['sa-gu'];
    const source = sanskrit ?? out.gu ?? out.hi;
    if (source !== undefined) {
      out.translit = source
        .split('\n')
        .map((line) => capitalize(transliterate(line, style, { sanskrit: sanskrit !== undefined })))
        .join('\n');
      made.push('translit');
    }
  }
  return { texts: out, made };
}

export class ShastraRepo {
  constructor(private readonly db: Db) {}

  // ---- loading -----------------------------------------------------------------

  /**
   * Load a text, or update the one with its abbreviation; nothing changes for
   * the same file loaded again. Call inside a transaction.
   */
  load(
    text: LoadedText,
    source: { path: string | null; hash: string | null },
    style: TranslitStyle,
  ): LoadResult {
    const key = refKey(text.abbreviation);
    const earlier = this.db.prepare('SELECT id, source_hash FROM shastra_texts WHERE key = ?').get(key) as
      { id: string; source_hash: string | null } | undefined;
    const sectionCount = countSections(text.sections);
    if (earlier && source.hash !== null && earlier.source_hash === source.hash)
      return {
        textId: earlier.id,
        outcome: 'unchanged',
        name: text.name,
        items: text.itemCount,
        sections: sectionCount,
        made: { translit: 0, script: 0 },
      };
    const textId = earlier?.id ?? randomUUID();
    if (earlier) {
      this.db
        .prepare(
          `UPDATE shastra_texts SET name = ?, abbreviation = ?, description = ?, languages = '{}', item_count = ?,
             section_count = ?, source_path = ?, source_hash = ?, loaded_at = ${NOW}, updated_at = ${NOW} WHERE id = ?`,
        )
        .run(
          text.name,
          text.abbreviation,
          text.description,
          text.itemCount,
          sectionCount,
          source.path,
          source.hash,
          textId,
        );
    } else {
      const position = (
        this.db.prepare('SELECT COALESCE(MAX(position) + 1, 0) AS p FROM shastra_texts').get() as {
          p: number;
        }
      ).p;
      this.db
        .prepare(
          `INSERT INTO shastra_texts (id, name, abbreviation, key, description, item_count, section_count, source_path,
             source_hash, position) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          textId,
          text.name,
          text.abbreviation,
          key,
          text.description,
          text.itemCount,
          sectionCount,
          source.path,
          source.hash,
          position,
        );
    }

    // The search index loses this text's items first (it has no foreign keys).
    this.db
      .prepare('DELETE FROM shastra_fts WHERE rowid IN (SELECT rowid FROM shastra_items WHERE text_id = ?)')
      .run(textId);

    const sectionIds = new Map(
      (
        this.db.prepare('SELECT id, path FROM shastra_sections WHERE text_id = ?').all(textId) as {
          id: string;
          path: string;
        }[]
      ).map((r) => [r.path, r.id]),
    );
    const itemIds = new Map(
      (
        this.db
          .prepare('SELECT id, section_path, number FROM shastra_items WHERE text_id = ?')
          .all(textId) as {
          id: string;
          section_path: string;
          number: number;
        }[]
      ).map((r) => [`${r.section_path}#${r.number}`, r.id]),
    );
    const keptSections = new Set<string>();
    const keptItems = new Set<string>();
    const languages: Partial<Record<Lang, number>> = {};
    const made = { translit: 0, script: 0 };
    let position = 0;

    const upsertSection = this.db.prepare(
      `INSERT INTO shastra_sections (id, text_id, parent_id, path, position, label, abbreviation) VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (text_id, path) DO UPDATE SET parent_id = excluded.parent_id, position = excluded.position,
         label = excluded.label, abbreviation = excluded.abbreviation`,
    );
    const upsertItem = this.db.prepare(
      `INSERT INTO shastra_items (id, text_id, section_id, section_path, number, position, title) VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (text_id, section_path, number) DO UPDATE SET section_id = excluded.section_id,
         position = excluded.position, title = excluded.title`,
    );
    const clearWords = this.db.prepare('DELETE FROM shastra_item_texts WHERE item_id = ?');
    const addWords = this.db.prepare(
      'INSERT INTO shastra_item_texts (item_id, lang, text, made) VALUES (?, ?, ?, ?)',
    );
    const rowidOf = this.db.prepare('SELECT rowid FROM shastra_items WHERE id = ?');
    const index = this.db.prepare('INSERT INTO shastra_fts (rowid, reference, body) VALUES (?, ?, ?)');

    const writeItems = (
      items: readonly LoadedItem[],
      sectionId: string | null,
      path: string,
      labels: string[],
    ) => {
      for (const item of items) {
        const id = itemIds.get(`${path}#${item.number}`) ?? randomUUID();
        keptItems.add(id);
        upsertItem.run(id, textId, sectionId, path, item.number, position++, item.title);
        const words = withMadeWords(item.texts, style);
        clearWords.run(id);
        for (const lang of LANGS) {
          const value = words.texts[lang];
          if (value === undefined) continue;
          const isMade = words.made.includes(lang);
          addWords.run(id, lang, value, isMade ? 1 : 0);
          languages[lang] = (languages[lang] ?? 0) + 1;
          if (isMade) {
            if (lang === 'translit') made.translit++;
            else made.script++;
          }
        }
        const { rowid } = rowidOf.get(id) as { rowid: number };
        const reference = referenceLine(text.name, labels, item.number, item.number);
        index.run(rowid, foldText(reference), foldText(Object.values(words.texts).join('\n')));
      }
    };
    const writeSections = (
      sections: readonly LoadedSection[],
      parentId: string | null,
      parentPath: string,
      labels: string[],
    ) => {
      sections.forEach((s, i) => {
        const path = parentPath === '' ? s.key : `${parentPath}/${s.key}`;
        const id = sectionIds.get(path) ?? randomUUID();
        keptSections.add(id);
        upsertSection.run(id, textId, parentId, path, i, s.label, s.abbreviation);
        writeSections(s.sections, id, path, [...labels, s.label]);
        writeItems(s.items, id, path, [...labels, s.label]);
      });
    };
    writeSections(text.sections, null, '', []);
    writeItems(text.items, null, '', []);

    // What is no longer in the file goes (items first: sections cascade to theirs).
    for (const id of itemIds.values())
      if (!keptItems.has(id)) this.db.prepare('DELETE FROM shastra_items WHERE id = ?').run(id);
    for (const id of sectionIds.values())
      if (!keptSections.has(id)) this.db.prepare('DELETE FROM shastra_sections WHERE id = ?').run(id);
    this.db
      .prepare('UPDATE shastra_texts SET languages = ? WHERE id = ?')
      .run(JSON.stringify(languages), textId);
    return {
      textId,
      outcome: earlier ? 'updated' : 'added',
      name: text.name,
      items: text.itemCount,
      sections: sectionCount,
      made,
    };
  }

  /**
   * Fold the search index again when it was folded another way (or never
   * marked): Session 13 folds v and w, and doubled vowels, together, and
   * Session 14 x and ksh, f and ph, ru and ri after a consonant
   * (shared/library/search.ts). At once; returns whether it did.
   */
  reindexIfStale(): boolean {
    if (this.indexCurrent()) return false;
    this.reindex();
    return true;
  }

  /**
   * As Drashti starts (R02's follow-up): when the books' index was folded another way (or never marked), fold it
   * again without holding up the start, in steps on the main thread's idle turns (background-rebuild.ts); books'
   * search keeps the old index until the new one is whole. Returns the rebuild (to stop as Drashti quits), or null
   * when there is none to make: the index is current, or no book is loaded (its version is set at once, as before).
   * A rebuild's tables left by a crash are dropped first, whatever the version.
   */
  reindexSoonIfStale(options: RebuildOptions = {}): Rebuild | null {
    stopRebuild(this.db, REBUILD);
    dropBuild(this.db, BUILD_NAMES);
    if (this.indexCurrent()) return null;
    if (!this.db.prepare('SELECT EXISTS (SELECT 1 FROM shastra_items)').pluck().get()) {
      this.reindex();
      return null;
    }
    let labels = new Map<string, string[]>();
    return startRebuild(
      this.db,
      {
        name: REBUILD,
        build: BUILD,
        made: BUILD_NAMES,
        first: 0,
        page: 'SELECT rowid FROM shastra_items WHERE rowid > ? ORDER BY rowid',
        noted: 'SELECT item FROM shastra_next_dirty',
        forget: 'DELETE FROM shastra_next_dirty WHERE item = ?',
        // Sections' labels are kept for one step only: a book loaded between two steps can change them.
        beginStep: () => {
          labels = new Map();
        },
        into: (rowid) => {
          this.stmt('DELETE FROM shastra_fts_next WHERE rowid = ?').run(rowid);
          const item = this.stmt(`${ITEM_ROWS} WHERE i.rowid = ?`).get(rowid) as ItemRow | undefined;
          if (item) this.foldInto('shastra_fts_next', item, labels);
        },
        swap: () => {
          this.db.exec(SWAP);
          markIndexCurrent(this.db);
        },
      },
      options,
    );
  }

  private indexCurrent(): boolean {
    const row = this.db.prepare('SELECT value FROM app_meta WHERE key = ?').get(SEARCH_VERSION_KEY) as
      { value: string } | undefined;
    return row?.value === String(SHASTRA_SEARCH_VERSION);
  }

  /** Fold every item again, at once (a rebuild under way stops first). */
  private reindex(): void {
    stopRebuild(this.db, REBUILD);
    dropBuild(this.db, BUILD_NAMES);
    this.db.transaction(() => {
      this.db.prepare('DELETE FROM shastra_fts').run();
      const labels = new Map<string, string[]>();
      for (const item of this.db.prepare(ITEM_ROWS).all() as ItemRow[])
        this.foldInto('shastra_fts', item, labels);
      markIndexCurrent(this.db);
    })();
  }

  /** Fold one item into `fts` from what is stored; `labels` keeps its sections' labels for the next. */
  private foldInto(fts: string, item: ItemRow, labels: Map<string, string[]>): void {
    let path: string[] = [];
    if (item.section_id) {
      const known = labels.get(item.section_id);
      path = known ?? (this.stmt(LABELS_OF).all(item.section_id) as { label: string }[]).map((l) => l.label);
      labels.set(item.section_id, path);
    }
    const words = (
      this.stmt('SELECT text FROM shastra_item_texts WHERE item_id = ? ORDER BY lang').all(item.id) as {
        text: string;
      }[]
    ).map((w) => w.text);
    this.stmt(`INSERT INTO ${fts} (rowid, reference, body) VALUES (?, ?, ?)`).run(
      item.rowid,
      foldText(referenceLine(item.name, path, item.number, item.number)),
      foldText(words.join('\n')),
    );
  }

  private readonly statements = new Map<string, Statement>();

  /** Prepared once (SQLite prepares them again after a change to the tables). */
  private stmt(sql: string): Statement {
    let s = this.statements.get(sql);
    if (!s) {
      s = this.db.prepare(sql);
      this.statements.set(sql, s);
    }
    return s;
  }

  // ---- reading -----------------------------------------------------------------

  list(): ShastraTextInfo[] {
    return (
      this.db.prepare(`SELECT ${TEXT_COLUMNS} FROM shastra_texts ORDER BY position, rowid`).all() as TextRow[]
    ).map(info);
  }

  get(id: string): ShastraTextInfo | null {
    const row = this.db.prepare(`SELECT ${TEXT_COLUMNS} FROM shastra_texts WHERE id = ?`).get(id) as
      TextRow | undefined;
    return row ? info(row) : null;
  }

  /** Every text with its sections and items' numbers, as references are resolved against. */
  refTexts(): RefText[] {
    const texts = this.db
      .prepare('SELECT id, name, abbreviation FROM shastra_texts ORDER BY position, rowid')
      .all() as {
      id: string;
      name: string;
      abbreviation: string;
    }[];
    const sections = this.db
      .prepare('SELECT id, text_id, parent_id, label, abbreviation FROM shastra_sections ORDER BY position')
      .all() as {
      id: string;
      text_id: string;
      parent_id: string | null;
      label: string;
      abbreviation: string | null;
    }[];
    const items = this.db
      .prepare('SELECT text_id, section_id, number FROM shastra_items ORDER BY position')
      .all() as { text_id: string; section_id: string | null; number: number }[];
    const nodes = new Map<string, RefSection>(
      sections.map((s) => [
        s.id,
        { id: s.id, label: s.label, abbreviation: s.abbreviation, sections: [], numbers: [] },
      ]),
    );
    const own = new Map<string, number[]>(texts.map((t) => [t.id, []]));
    const top = new Map<string, RefSection[]>(texts.map((t) => [t.id, []]));
    for (const s of sections) {
      const node = nodes.get(s.id);
      if (!node) continue;
      if (s.parent_id) nodes.get(s.parent_id)?.sections.push(node);
      else top.get(s.text_id)?.push(node);
    }
    for (const it of items) {
      if (it.section_id) nodes.get(it.section_id)?.numbers.push(it.number);
      else own.get(it.text_id)?.push(it.number);
    }
    return texts.map((t) => ({ ...t, sections: top.get(t.id) ?? [], numbers: own.get(t.id) ?? [] }));
  }

  /** A text to browse: its sections and items (no words). */
  tree(textId: string): ShastraTree | null {
    const text = this.get(textId);
    if (!text) return null;
    const sections = this.db
      .prepare(
        'SELECT id, parent_id, label, abbreviation FROM shastra_sections WHERE text_id = ? ORDER BY position',
      )
      .all(textId) as { id: string; parent_id: string | null; label: string; abbreviation: string | null }[];
    const key = (this.db.prepare('SELECT key FROM shastra_texts WHERE id = ?').get(textId) as { key: string })
      .key;
    const items = this.db
      .prepare(
        'SELECT id, section_id, section_path, number, title FROM shastra_items WHERE text_id = ? ORDER BY position',
      )
      .all(textId) as {
      id: string;
      section_id: string | null;
      section_path: string;
      number: number;
      title: string;
    }[];
    const nodes = new Map<string, ShastraSectionNode>(
      sections.map((s) => [
        s.id,
        { id: s.id, label: s.label, abbreviation: s.abbreviation, sections: [], items: [] },
      ]),
    );
    const top: ShastraSectionNode[] = [];
    for (const s of sections) {
      const node = nodes.get(s.id);
      if (!node) continue;
      if (s.parent_id) nodes.get(s.parent_id)?.sections.push(node);
      else top.push(node);
    }
    const own: ShastraItemRow[] = [];
    for (const it of items) {
      const sections = it.section_path === '' ? [] : it.section_path.split('/');
      const row = {
        id: it.id,
        number: it.number,
        title: it.title,
        passageId: passageId({ text: key, sections, from: it.number, to: it.number }),
      };
      if (it.section_id) nodes.get(it.section_id)?.items.push(row);
      else own.push(row);
    }
    return { text, sections: top, items: own };
  }

  /** A passage's text, section labels and items with their words; null when the text or items are not there. */
  passage(key: PassageKey): PassageContent | null {
    const text = this.db
      .prepare('SELECT id, name, abbreviation, theme_id, loaded_at FROM shastra_texts WHERE key = ?')
      .get(key.text) as
      | { id: string; name: string; abbreviation: string; theme_id: string | null; loaded_at: string }
      | undefined;
    if (!text) return null;
    const path = key.sections.join('/');
    const labels: string[] = [];
    for (let i = 1; i <= key.sections.length; i++) {
      const row = this.db
        .prepare('SELECT label FROM shastra_sections WHERE text_id = ? AND path = ?')
        .get(text.id, key.sections.slice(0, i).join('/')) as { label: string } | undefined;
      if (!row) return null;
      labels.push(row.label);
    }
    const rows = this.db
      .prepare(
        `SELECT i.id, i.number, i.title, t.lang, t.text FROM shastra_items i
           LEFT JOIN shastra_item_texts t ON t.item_id = i.id
         WHERE i.text_id = ? AND i.section_path = ? AND i.number BETWEEN ? AND ?
         ORDER BY i.position`,
      )
      .all(text.id, path, key.from, key.to) as {
      id: string;
      number: number;
      title: string;
      lang: Lang | null;
      text: string | null;
    }[];
    const items: PassageContent['items'] = [];
    for (const r of rows) {
      let item = items.at(-1);
      if (item?.id !== r.id) {
        item = { id: r.id, number: r.number, title: r.title, texts: {} };
        items.push(item);
      }
      if (r.lang && r.text !== null) item.texts[r.lang] = r.text;
    }
    if (items.length === 0) return null;
    return {
      text: {
        id: text.id,
        name: text.name,
        abbreviation: text.abbreviation,
        themeId: text.theme_id,
        loadedAt: text.loaded_at,
      },
      sectionLabels: labels,
      items,
    };
  }

  /**
   * Which of these passages `passage` has (each as its JSON): one question for a playlist's rows, read again at every
   * change of it, where each passage read all its items' words in every language (alpha.33).
   */
  passagesThere(keys: readonly PassageKey[]): Set<string> {
    if (keys.length === 0) return new Set();
    const asked = keys.map((key) => ({
      text: key.text,
      // Its section, and each one that is in.
      paths: key.sections.map((_, i) => key.sections.slice(0, i + 1).join('/')),
      path: key.sections.join('/'),
      from: key.from,
      to: key.to,
    }));
    const there = this.stmt(
      `SELECT k.key FROM json_each(?) k JOIN shastra_texts x ON x.key = k.value ->> '$.text'
        WHERE EXISTS (SELECT 1 FROM shastra_items i
                WHERE i.text_id = x.id AND i.section_path = k.value ->> '$.path'
                  AND i.number BETWEEN k.value ->> '$.from' AND k.value ->> '$.to')
          AND NOT EXISTS (SELECT 1 FROM json_each(k.value, '$.paths') p
                WHERE NOT EXISTS (SELECT 1 FROM shastra_sections s WHERE s.text_id = x.id AND s.path = p.value))`,
    )
      .pluck()
      .all(JSON.stringify(asked)) as number[];
    return new Set(there.map((i) => JSON.stringify(keys[i])));
  }

  /** What a passage reads as ("Satsang Diksha 14–16"), or null when no loaded text has it. */
  display(key: PassageKey): string | null {
    const content = this.passage(key);
    return content ? referenceLine(content.text.name, content.sectionLabels, key.from, key.to) : null;
  }

  /** The key of a text's section path ("ppr", "p1/p2"), or the text's own items (""). */
  private keyOf(textId: string, sectionId: string | null): { text: string; sections: string[] } | null {
    const t = this.db.prepare('SELECT key FROM shastra_texts WHERE id = ?').get(textId) as
      { key: string } | undefined;
    if (!t) return null;
    if (!sectionId) return { text: t.key, sections: [] };
    const s = this.db.prepare('SELECT path FROM shastra_sections WHERE id = ?').get(sectionId) as
      { path: string } | undefined;
    return s ? { text: t.key, sections: s.path.split('/') } : null;
  }

  /**
   * Passages found by their words in any language, accents ignored (as the
   * library's search): every word typed must start one of the item's words.
   */
  search(input: string, limit = SEARCH_LIMIT): ShastraHit[] {
    const query = ftsQuery(input);
    if (!query) return [];
    const wanted = searchWords(input);
    const rows = this.db
      .prepare(
        `SELECT i.id, i.text_id, i.section_id, i.number, x.name, x.key FROM shastra_fts f
           JOIN shastra_items i ON i.rowid = f.rowid
           JOIN shastra_texts x ON x.id = i.text_id
         WHERE shastra_fts MATCH ? ORDER BY rank LIMIT ?`,
      )
      .all(query, limit) as {
      id: string;
      text_id: string;
      section_id: string | null;
      number: number;
      name: string;
      key: string;
    }[];
    const wordsOf = this.db.prepare(
      'SELECT lang, text FROM shastra_item_texts WHERE item_id = ? ORDER BY made, lang',
    );
    const labelsOf = this.db.prepare(
      `WITH RECURSIVE up(id, parent_id, label, depth) AS (
         SELECT id, parent_id, label, 0 FROM shastra_sections WHERE id = ?
         UNION ALL SELECT s.id, s.parent_id, s.label, up.depth + 1 FROM shastra_sections s JOIN up ON s.id = up.parent_id)
       SELECT label FROM up ORDER BY depth DESC`,
    );
    return rows.flatMap((r) => {
      const key = this.keyOf(r.text_id, r.section_id);
      if (!key) return [];
      const labels = r.section_id
        ? (labelsOf.all(r.section_id) as { label: string }[]).map((l) => l.label)
        : [];
      const texts = wordsOf.all(r.id) as { lang: Lang; text: string }[];
      // The line the words were found in (or, failing that, the first line).
      let found: { lang: Lang | null; line: string } | null = null;
      for (const t of texts)
        for (const line of t.text.split('\n'))
          if (!found && matchesAll(wanted, searchWords(line))) found = { lang: t.lang, line };
      const first = texts[0];
      const pick = found ?? { lang: first?.lang ?? null, line: first?.text.split('\n')[0] ?? '' };
      return [
        {
          passageId: passageId({ ...key, from: r.number, to: r.number }),
          reference: referenceLine(r.name, labels, r.number, r.number),
          snippet: cutText(pick.line, 160, '…'),
          lang: pick.lang,
        },
      ];
    });
  }

  // ---- changing ----------------------------------------------------------------

  setTheme(textId: string, themeId: string | null): boolean {
    return (
      this.db
        .prepare(`UPDATE shastra_texts SET theme_id = ?, updated_at = ${NOW} WHERE id = ?`)
        .run(themeId, textId).changes === 1
    );
  }

  /** Remove a text and everything in it. Playlists that name its passages show them as missing. */
  remove(textId: string): boolean {
    return this.db.transaction(() => {
      this.db
        .prepare('DELETE FROM shastra_fts WHERE rowid IN (SELECT rowid FROM shastra_items WHERE text_id = ?)')
        .run(textId);
      return this.db.prepare('DELETE FROM shastra_texts WHERE id = ?').run(textId).changes === 1;
    })();
  }
}

function countSections(sections: readonly LoadedSection[]): number {
  return sections.reduce((n, s) => n + 1 + countSections(s.sections), 0);
}
