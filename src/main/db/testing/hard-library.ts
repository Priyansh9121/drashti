import { randomUUID } from 'node:crypto';
import type { TextElement } from '../../../shared/slides/model';
import { AudioPlaylistRepo } from '../media/audio-playlists';
import type { Db } from '../base/database';
import { MessageRepo } from '../show/messages';
import { PresentationRepo } from '../library/presentations';
import { TimerRepo } from '../show/timers';

/*
 * For tests only: a library larger than any mandir's, made of placeholder words written here. At 1 it has 3,000
 * presentations of 20 slides each (60,000), 2,000 songs in 40 music playlists, 500 playlists of 300 rows, 200 timers and
 * 500 message templates; at less, that share of each (a playlist keeps its 300 rows).
 */

export interface HardSizes {
  presentations: number;
  songs: number;
  playlists: number;
  timers: number;
  messages: number;
}
export const SLIDES_EACH = 20;
export const ROWS_EACH = 300;
export const hardSizes = (share: number): HardSizes => ({
  presentations: Math.round(3000 * share),
  songs: Math.round(2000 * share),
  playlists: Math.round(500 * share),
  timers: Math.round(200 * share),
  messages: Math.round(500 * share),
});

const box = (id: string, y: number, text: string, lang: 'en' | 'translit'): TextElement => ({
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

const five = (n: number) => String(n).padStart(5, '0');

export function fillHardLibrary(db: Db, share: number): HardSizes {
  const sizes = hardSizes(share);
  const presentations = new PresentationRepo(db);
  const libraries = ['Kirtans', 'Talks', 'Templates'].map((name) => presentations.ensureLibrary(name));
  const ids: string[] = [];
  const songs: string[] = [];
  db.transaction(() => {
    for (let n = 0; n < sizes.presentations; n++) {
      const kirtan = n % 3 === 0;
      ids.push(
        presentations.insert({
          libraryId: libraries[n % 3] ?? '',
          name: `Placeholder ${kirtan ? 'Kirtan' : 'Talk'} ${five(n)}`,
          groups: Array.from({ length: 4 }, (_, g) => ({
            name: g === 0 ? 'Verse' : `Chorus ${String(g)}`,
            slides: Array.from({ length: SLIDES_EACH / 4 }, (_, s) => ({
              label: `${String(g + 1)}.${String(s + 1)}`,
              elements: [
                box(
                  `a${String(g)}-${String(s)}`,
                  300,
                  `Placeholder line ${String(n)}.${String(g)}.${String(s)}`,
                  'en',
                ),
                box(
                  `b${String(g)}-${String(s)}`,
                  700,
                  `Namūnā pankti ${String(n)}.${String(g)}.${String(s)}`,
                  'translit',
                ),
              ],
            })),
          })),
          ...(kirtan
            ? { kirtan: { category: 'Placeholder', kavi: `Placeholder Kavi ${String(n % 7)}` } }
            : {}),
        }),
      );
    }
    const song = db.prepare(
      "INSERT INTO media (id, kind, name, path, bytes, duration_ms, source_kind, source_path) VALUES (?, 'audio', ?, ?, 64, ?, 'media', ?)",
    );
    for (let n = 0; n < sizes.songs; n++) {
      const id = randomUUID();
      song.run(
        id,
        `Placeholder song ${five(n)}`,
        `songs/${five(n)}.mp3`,
        180_000 + n,
        `/Placeholder/Songs/${five(n)}.mp3`,
      );
      songs.push(id);
    }
    const playlist = db.prepare(
      'INSERT INTO playlists (id, parent_id, name, is_folder, position) VALUES (?, NULL, ?, 0, ?)',
    );
    const row = db.prepare(
      'INSERT INTO playlist_items (id, playlist_id, position, kind, presentation_id, media_id, label) VALUES (?, ?, ?, ?, ?, ?, ?)',
    );
    for (let p = 0; p < sizes.playlists; p++) {
      const id = `hard-playlist-${String(p)}`;
      playlist.run(id, `Placeholder playlist ${five(p)}`, p);
      for (let i = 0; i < ROWS_EACH; i++) {
        const kind = i % 25 === 0 ? 'header' : i % 5 === 0 ? 'media' : 'presentation';
        const n = p * 7 + i;
        row.run(
          `${id}-${String(i)}`,
          id,
          i,
          kind,
          kind === 'presentation' ? (ids[n % ids.length] ?? null) : null,
          kind === 'media' ? (songs[n % songs.length] ?? null) : null,
          kind === 'header' ? `Placeholder part ${String(i / 25 + 1)}` : `Placeholder row ${String(i)}`,
        );
      }
    }
  })();
  const music = new AudioPlaylistRepo(db);
  for (let at = 0; at < songs.length; at += 50)
    music.addTracks(music.create(`Placeholder music ${String(at / 50)}`), songs.slice(at, at + 50), null);
  const timers = new TimerRepo(db);
  for (let n = 0; n < sizes.timers; n++)
    timers.create({
      name: `Placeholder timer ${five(n)}`,
      kind: n % 2 === 0 ? 'countdown' : 'countup',
      durationMs: 60_000 * (n + 1),
      targetTime: null,
      allowsOverrun: false,
    });
  const messages = new MessageRepo(db);
  for (let n = 0; n < sizes.messages; n++)
    messages.create({ name: `Placeholder message ${five(n)}`, template: 'Placeholder words', fields: {} });
  return sizes;
}
