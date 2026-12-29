import { createHash } from 'node:crypto';
import type { SlideElement } from '../../../shared/slides/model';
import type { Db } from '../base/database';
import { PresentationRepo } from '../library/presentations';

/*
 * For tests only: a library of every kind of row that is looked up by another's id, made of placeholder words written
 * here. At 1 it has 2,000 presentations of 30 slides each (60,000), with arrangements, kirtans, pictures' slides and
 * backgrounds; 5,000 files of media; 200 playlists of 100 rows (20,000), some in folders and some smart; 20 music
 * playlists of 50; a book of 500 items for the passages; 300 imports of 30 files. At less, that share of the
 * presentations, the playlists, the media and the imports. Every id but those of the presentations' own is the same
 * each time.
 */

export interface LargeLibrary {
  presentations: string[];
  media: string[];
  playlists: string[];
}

const words = (id: string, y: number, text: string, lang: 'en' | 'translit'): SlideElement => ({
  id,
  kind: 'text',
  frame: { x: 100, y, width: 1720, height: 300 },
  text,
  lang,
  style: {
    fontFamily: null,
    fontSize: 64,
    fontWeight: 400,
    color: '#ffffff',
    align: 'center',
    verticalAlign: 'bottom',
    lineHeight: 1.2,
    shadow: true,
  },
});
const sha = (n: number) => createHash('sha256').update(String(n)).digest('hex');
const at = (list: readonly string[], n: number) => list[n % list.length] ?? '';
const padded = (n: number, to = 5) => String(n).padStart(to, '0');

/** Which of three a file is: every fifth a video, the one after it a sound, the rest pictures. */
const kindOf = (n: number) => (n % 5 === 0 ? 'video' : n % 5 === 1 ? 'audio' : 'image');

function fillMedia(db: Db, count: number): string[] {
  const ids = Array.from({ length: count }, (_, n) => `media-${padded(n)}`);
  const media = db.prepare(
    `INSERT INTO media (id, kind, name, path, sha256, bytes, duration_ms, source_kind, source_path, playable, look, missing)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'media', ?, ?, ?, ?)`,
  );
  ids.forEach((id, n) => {
    const kind = kindOf(n);
    media.run(
      id,
      kind,
      `Placeholder ${kind} ${String((n * 7919) % count)}`,
      `${sha(n).slice(0, 2)}/${sha(n)}.${kind === 'video' ? 'mp4' : kind === 'audio' ? 'mp3' : 'jpg'}`,
      sha(n),
      1000 + n,
      kind === 'image' ? null : 60_000 + n,
      `/Placeholder/Files/${String(n)}.x`,
      n % 50 === 7 ? 0 : 1,
      kind === 'image' && n % 11 === 0 ? '{"sharpness":40}' : null,
      n % 97 === 96 ? 1 : 0,
    );
  });
  const converted = db.prepare(
    "INSERT INTO media_conversions (id, original_id, converted_id, created_at) VALUES (?, ?, ?, '2026-10-01T00:00:00.000Z')",
  );
  for (let n = 40; n < count; n += 100) converted.run(`conversion-${String(n)}`, at(ids, n - 5), at(ids, n));
  return ids;
}

function fillPresentations(db: Db, count: number, media: readonly string[]): string[] {
  const repo = new PresentationRepo(db);
  const libraries = ['Kirtans', 'Talks', 'Templates'].map((name) => repo.ensureLibrary(name));
  return Array.from({ length: count }, (_, n) => {
    const kirtan = n % 3 === 0;
    const pictures = n % 10 === 1;
    return repo.insert({
      libraryId: at(libraries, n),
      name: `Placeholder ${kirtan ? 'Kirtan' : 'Talk'} ${padded((n * 7919) % count)}`,
      groups: Array.from({ length: 6 }, (_, g) => ({
        name: g === 0 ? 'Verse' : `Chorus ${String(g)}`,
        slides: Array.from({ length: 5 }, (_, s) => ({
          label: `${String(g + 1)}.${String(s + 1)}`,
          elements: pictures
            ? [
                {
                  id: 'picture',
                  kind: 'image' as const,
                  frame: { x: 0, y: 0, width: 1920, height: 1080 },
                  mediaId: at(media, (n * 30 + g * 5 + s) * 5 + 2),
                  fit: 'fit' as const,
                },
              ]
            : [
                words('a', 300, `Placeholder line ${String(n)}.${String(g)}.${String(s)}`, 'en'),
                words('b', 700, `Namūnā pankti ${String(n)}.${String(g)}.${String(s)}`, 'translit'),
              ],
          cues:
            s === 0 && n % 4 === 0
              ? [{ kind: 'background' as const, label: '', mediaId: at(media, n * 5 + 2) }]
              : [],
        })),
      })),
      arrangements: [
        { name: 'Whole', groups: [0, 1, 0, 2], ref: `whole-${String(n)}` },
        { name: 'Short', groups: [0, 1], ref: `short-${String(n)}` },
      ],
      selectedArrangement: n % 5 === 0 ? 0 : null,
      ...(kirtan
        ? {
            kirtan: {
              category: `Placeholder ${String(n % 9)}`,
              kavi: `Placeholder Kavi ${String(n % 7)}`,
              audioMediaId: n % 6 === 0 ? at(media, n * 5 + 1) : null,
            },
          }
        : {}),
      source: {
        kind: n % 2 === 0 ? 'pp7' : 'pp6',
        path: `/Placeholder/Library/${String(n)}.pro`,
        ref: `ref-${String(n)}`,
        importedAt: '2026-01-01T00:00:00.000Z',
      },
      sourceHash: sha(100_000 + n),
    });
  });
}

const ROWS = 100;
const SECTIONS = 10;
const ITEMS = 50;

/** A row's passage: every fourth of an item the book does not have, or of a part it does not have. */
const passage = (p: number, i: number) => {
  const from = ((p + i) % ITEMS) + 1 + (p % 4 === 3 ? ITEMS : 0);
  const part = p % 8 === 1 ? 'nowhere' : `part-${String(p % SECTIONS)}`;
  return JSON.stringify({ text: 'placeholder', sections: [part], from, to: from + (i % 3) });
};

/** A book of ten parts of fifty items, each in three languages. */
function fillBook(db: Db) {
  db.prepare(
    "INSERT INTO shastra_texts (id, name, abbreviation, key, item_count, section_count, loaded_at) VALUES ('book', 'Placeholder book', 'PB', 'placeholder', ?, ?, '2026-01-01T00:00:00.000Z')",
  ).run(SECTIONS * ITEMS, SECTIONS);
  const section = db.prepare(
    "INSERT INTO shastra_sections (id, text_id, path, position, label) VALUES (?, 'book', ?, ?, ?)",
  );
  const item = db.prepare(
    "INSERT INTO shastra_items (id, text_id, section_id, section_path, number, position, title) VALUES (?, 'book', ?, ?, ?, ?, '')",
  );
  const text = db.prepare('INSERT INTO shastra_item_texts (item_id, lang, text) VALUES (?, ?, ?)');
  for (let s = 0; s < SECTIONS; s++) {
    const path = `part-${String(s)}`;
    section.run(path, path, s, `Part ${String(s)}`);
    for (let n = 1; n <= ITEMS; n++) {
      const id = `${path}-${String(n)}`;
      item.run(id, path, path, n, s * ITEMS + n);
      for (const lang of ['en', 'gu', 'translit'])
        text.run(id, lang, `Placeholder words ${id} ${lang} `.repeat(8).trim());
    }
  }
}

function fillPlaylists(db: Db, count: number, presentations: readonly string[], media: readonly string[]) {
  const list = db.prepare(
    'INSERT INTO playlists (id, parent_id, name, is_folder, position, kind, settings) VALUES (?, ?, ?, ?, ?, ?, ?)',
  );
  for (let n = 0; n < 20; n++)
    list.run(`folder-${padded(n, 2)}`, null, `Placeholder folder ${String(n)}`, 1, 1000 + n, 'normal', null);
  const row = db.prepare(
    `INSERT INTO playlist_items (id, playlist_id, position, kind, presentation_id, media_id, arrangement_id, order_mode, label, passage, hint)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const followed = db.prepare(
    'INSERT INTO smart_files (playlist_id, relative, size, mtime_ms, item_id, state) VALUES (?, ?, 1, 1, ?, ?)',
  );
  const arrangement = db.prepare('SELECT id FROM arrangements WHERE presentation_id = ? ORDER BY position');
  const kind = (i: number) =>
    i % 25 === 0
      ? 'header'
      : i % 25 === 24
        ? 'placeholder'
        : i % 5 === 0
          ? 'media'
          : i % 25 === 3
            ? 'shastra'
            : 'presentation';
  return Array.from({ length: count }, (_, p) => {
    const id = `list-${padded(p, 3)}`;
    const smart = p % 20 === 3;
    list.run(
      id,
      p % 3 === 0 ? `folder-${padded(p % 20, 2)}` : null,
      `Placeholder playlist ${String(p)}`,
      0,
      p,
      smart ? 'smart' : 'normal',
      smart ? `{"folder":"/Placeholder/Followed/${String(p)}"}` : null,
    );
    for (let i = 0; i < ROWS; i++) {
      const what = smart ? 'media' : kind(i);
      const presentation = at(presentations, (p * 37 + i) * 13);
      const arranged = what === 'presentation' && i % 10 === 1;
      row.run(
        `${id}-${padded(i, 3)}`,
        id,
        i,
        what,
        what === 'presentation' ? presentation : null,
        what === 'media' ? at(media, (p * 37 + i) * 3) : null,
        arranged ? (arrangement.get(presentation) as { id: string }).id : null,
        arranged ? 'arrangement' : 'presentation',
        `Placeholder row ${String(i)}`,
        what === 'shastra' ? passage(p, i) : null,
        what === 'placeholder' && i % 2 === 1 ? 'Placeholder hint' : null,
      );
      if (smart)
        followed.run(id, `${String(i)}.jpg`, `${id}-${padded(i, 3)}`, i % 30 === 0 ? 'missing' : 'ok');
    }
    return id;
  });
}

export function fillLargeLibrary(db: Db, share: number): LargeLibrary {
  const sized = (whole: number) => Math.max(1, Math.round(whole * share));
  return db.transaction(() => {
    const media = fillMedia(db, sized(5000));
    const presentations = fillPresentations(db, sized(2000), media);
    fillBook(db);
    const playlists = fillPlaylists(db, sized(200), presentations, media);
    const music = db.prepare('INSERT INTO audio_playlists (id, name, position) VALUES (?, ?, ?)');
    const track = db.prepare(
      'INSERT INTO audio_playlist_tracks (id, playlist_id, media_id, position) VALUES (?, ?, ?, ?)',
    );
    for (let p = 0; p < 20; p++) {
      music.run(`music-${String(p)}`, `Placeholder music ${String(p)}`, p);
      for (let i = 0; i < 50; i++)
        track.run(
          `music-${String(p)}-${String(i)}`,
          `music-${String(p)}`,
          at(media, (p * 50 + i) * 5 + 1),
          i,
        );
    }
    const run = db.prepare(
      "INSERT INTO import_runs (id, status, paths, started_at) VALUES (?, 'done', '[]', ?)",
    );
    const file = db.prepare(
      "INSERT INTO import_items (id, run_id, position, source_path, format, outcome) VALUES (?, ?, ?, ?, 'media', 'imported')",
    );
    for (let r = 0; r < sized(300); r++) {
      run.run(`run-${String(r)}`, new Date(Date.UTC(2026, 0, 1) + r * 3_600_000).toISOString());
      for (let i = 0; i < 30; i++)
        file.run(`run-${String(r)}-${String(i)}`, `run-${String(r)}`, i, `/Placeholder/${String(i)}`);
    }
    return { presentations, media, playlists };
  })();
}
