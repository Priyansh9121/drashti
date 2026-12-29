import { randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ImportOptions } from '../../../shared/library/import';
import { openDatabase } from '../../db/base/database';
import { ImportRepo } from '../../db/media/imports';
import { MediaRepo } from '../../db/media/media';
import { PlaylistRepo } from '../../db/playlists/playlists';
import { DbSlideSource, PresentationRepo } from '../../db/library/presentations';
import { ShowEngine } from '../../engine/show/show-engine';
import { makeSource, RecordingTransport } from '../../engine/show/testing';
import { MediaStore } from '../media/media-store';
import { BUNDLE_SEP, runImport } from './pipeline';
import { cocoaRtf, pp6Playlist, pp6Presentation, pp6Template } from '../testing/pp6-fixtures';
import { makeZip } from '../testing/zip-writer';

const hymn = (extra: Partial<Parameters<typeof pp6Presentation>[0]> = {}) =>
  pp6Presentation({
    uuid: 'HYMN-1',
    groups: [
      {
        name: 'Verse 1',
        uuid: 'G-V',
        slides: [
          {
            background: { path: '/Volumes/OldMac/Media/Blue Loop.mov', kind: 'video', loop: true },
            text: [{ rtf: cocoaRtf([['Placeholder hymn, first line', 72, [255, 255, 255]]]) }],
            audio: '/Volumes/Gone/Placeholder Tune.mp3',
          },
          { text: [{ rtf: cocoaRtf([['Placeholder hymn, second line', 72, [255, 255, 255]]]) }] },
        ],
      },
      {
        name: 'Chorus',
        uuid: 'G-C',
        slides: [{ image: { path: '/Users/op/Pictures/Logo.png', rect: [1600, 40, 280, 160] } }],
      },
    ],
    ...extra,
  });

function setup() {
  const dir = mkdtempSync(join(tmpdir(), 'drashti-pp6-'));
  const source = join(dir, 'source');
  const mediaDir = join(dir, 'Media');
  const temp = join(dir, 'temp');
  mkdirSync(source);
  mkdirSync(mediaDir);
  mkdirSync(temp);
  const db = openDatabase(join(dir, 'drashti.sqlite'));
  const media = new MediaStore(db, { dir: mediaDir, freeBytes: () => 1024 ** 4, reserveBytes: 0 });
  const write = (rel: string, content: string | Buffer) => {
    const full = join(source, rel);
    mkdirSync(join(full, '..'), { recursive: true });
    writeFileSync(full, content);
    return full;
  };
  const run = async (
    paths: string[],
    options: ImportOptions = {},
    onMarked?: (mediaIds: string[]) => void,
  ) => {
    const summary = await runImport({
      db,
      media,
      runId: randomUUID(),
      paths,
      options,
      tempDir: temp,
      progressEveryMs: 0,
      ...(onMarked ? { onMarked } : {}),
    });
    return { summary, report: new ImportRepo(db).report(summary.id) };
  };
  return {
    db,
    dir,
    source,
    temp,
    write,
    run,
    presentations: new PresentationRepo(db),
    playlists: new PlaylistRepo(db),
  };
}

describe('importing ProPresenter 6 kirtans', () => {
  /* Placeholder words only. */
  const white: [number, number, number] = [255, 255, 255];
  const kirtan = (extra: Partial<Parameters<typeof pp6Presentation>[0]> = {}) =>
    pp6Presentation({
      uuid: 'KIRTAN-1',
      ccliAuthor: 'Placeholder Kavi',
      groups: [
        {
          name: 'Verse',
          slides: [
            {
              // One box, one look for every line: the script of each line tells its language.
              text: [
                {
                  rtf: cocoaRtf([
                    ['નમૂનાની પંક્તિ', 72, white],
                    ['Namūnānī pankti', 72, white],
                    ['Placeholder meaning', 72, white],
                  ]),
                },
              ],
            },
            {
              text: [
                {
                  rtf: cocoaRtf([
                    ['બીજી પંક્તિ', 72, white],
                    ['Bījī pankti', 72, white],
                  ]),
                },
              ],
            },
          ],
        },
      ],
      ...extra,
    });

  it('makes a box whose lines are in different scripts into tracks, with the kavi from the author field', async () => {
    const t = setup();
    t.write('Placeholder Kirtan.pro6', kirtan());
    const { report } = await t.run([t.source]);
    const item = report?.items.find((i) => i.format === 'pp6');
    expect(item?.issues.find((i) => i.code === 'kirtan')?.message).toBe(
      'A kirtan: its lines are English (1 of 2 slides), Gujarati (every slide) and Transliteration (every slide), each line’s language going by its script. Kavi “Placeholder Kavi”, from the author field.',
    );
    const doc = t.presentations.get(item?.target?.id ?? '');
    expect(doc?.kirtan).toMatchObject({ kavi: 'Placeholder Kavi', tracks: ['en', 'gu', 'translit'] });
    const first = doc?.groups[0]?.slides[0]?.slide.elements[0];
    expect(first?.kind === 'text' ? first.runs?.map((r) => [r.lang, r.text.trim()]) : null).toEqual([
      ['gu', 'નમૂનાની પંક્તિ'],
      ['translit', 'Namūnānī pankti'],
      ['en', 'Placeholder meaning'],
    ]);
    expect(t.presentations.list()[0]?.kirtanTracks).toEqual(['en', 'gu', 'translit']);
  });

  it('keeps the details the operator gave a kirtan when it is imported again', async () => {
    const t = setup();
    const file = t.write('Placeholder Kirtan.pro6', kirtan());
    const first = await t.run([file]);
    const id = first.report?.items[0]?.target?.id ?? '';
    const rows = t.presentations.content(id);
    if (!rows) throw new Error('missing');
    t.presentations.setContent({
      ...rows,
      kirtan: {
        row: {
          category: 'Dhun',
          kavi: 'Placeholder Kavi',
          raag: 'Placeholder Raag',
          occasions: '["Diwali"]',
          audio_media_id: null,
        },
      },
    });
    t.write('Placeholder Kirtan.pro6', kirtan({ ccliAuthor: 'Another Placeholder' }));
    await t.run([file], { onConflict: 'replace' });
    expect(t.presentations.get(id)?.kirtan).toMatchObject({
      category: 'Dhun',
      kavi: 'Placeholder Kavi',
      raag: 'Placeholder Raag',
      occasions: ['Diwali'],
    });
  });

  it('leaves a presentation in one language, with no author, as it is', async () => {
    const t = setup();
    t.write('Placeholder Hymn.pro6', hymn());
    const { report } = await t.run([t.source]);
    const item = report?.items.find((i) => i.format === 'pp6');
    expect(item?.issues.some((i) => i.code === 'kirtan')).toBe(false);
    expect(t.presentations.get(item?.target?.id ?? '')?.kirtan).toBeNull();
  });
});

describe('importing ProPresenter 6 files', () => {
  it('imports a presentation with its media: background as a cue, placed image, missing audio kept for relinking', async () => {
    const t = setup();
    t.write('Placeholder Hymn.pro6', hymn());
    t.write('Logo.png', 'placeholder png'); // next to the file
    t.write('Loops/Blue Loop.mov', 'placeholder video'); // found by name in the imported folder
    const { summary, report } = await t.run([t.source]);
    const item = report?.items.find((i) => i.format === 'pp6');
    expect(item).toMatchObject({
      outcome: 'imported',
      name: 'Placeholder Hymn',
      counts: { presentations: 1, groups: 2, slides: 3, media: 3 },
    });
    expect(
      item?.issues.filter((i) => i.code === 'missing-media').map((i) => [i.message, i.fix?.kind]),
    ).toEqual([
      [
        'Missing media: Placeholder Tune.mp3 was not at its original path, next to the file or in the imported folders.',
        'relink-media',
      ],
    ]);
    // The loose media files were stored once, by the presentation that uses them.
    expect(report?.items.filter((i) => i.format === 'media').map((i) => i.outcome)).toEqual([
      'skipped',
      'skipped',
    ]);
    expect(summary.totals).toMatchObject({ presentations: 1, failed: 0 });

    const doc = t.presentations.get(item?.target?.id ?? '');
    expect(doc?.source).toMatchObject({ kind: 'pp6', ref: 'HYMN-1' });
    // The background is a cue for the background layer, not an element of the slide.
    const cues = t.db
      .prepare(
        `SELECT c.kind, c.label, json_extract(c.props, '$.fit') AS fit, json_extract(c.props, '$.loop') AS loop, m.name, m.missing
           FROM slide_cues c JOIN media m ON m.id = c.media_id ORDER BY c.slide_id, c.position`,
      )
      .all();
    expect(cues).toEqual([
      { kind: 'background', label: 'Background 0', fit: 'fill', loop: 1, name: 'Blue Loop.mov', missing: 0 },
      {
        kind: 'audio',
        label: 'Placeholder audio',
        fit: null,
        loop: 1,
        name: 'Placeholder Tune.mp3',
        missing: 1,
      },
    ]);
    const firstSlide = doc?.groups[0]?.slides[0]?.slide;
    expect(firstSlide?.elements.map((e) => e.kind)).toEqual(['text']);
    const logo = doc?.groups[1]?.slides[0]?.slide.elements[0];
    expect(logo).toMatchObject({ kind: 'image', fit: 'fit' });
    const logoMedia = t.db
      .prepare('SELECT name, missing FROM media WHERE id = ?')
      .get(logo?.kind === 'image' ? logo.mediaId : '');
    expect(logoMedia).toEqual({ name: 'Logo.png', missing: 0 });
  });

  it('knows a presentation by its own id: unchanged is skipped even when moved, changed keeps both', async () => {
    const t = setup();
    const file = t.write('Placeholder Hymn.pro6', hymn());
    const first = await t.run([file]);
    const id = first.report?.items[0]?.target?.id ?? '';
    const moved = t.write('elsewhere/Renamed.pro6', hymn());
    expect((await t.run([moved])).report?.items[0]).toMatchObject({ outcome: 'skipped', target: { id } });

    const changed = hymn({
      groups: [
        { name: 'Verse 1', slides: [{ text: [{ rtf: cocoaRtf([['Rewritten', 72, [255, 255, 255]]]) }] }] },
      ],
    });
    t.write('Placeholder Hymn.pro6', changed);
    const original = t.presentations.get(id)?.groups;
    const kept = (await t.run([file])).report?.items[0];
    expect(kept?.outcome).toBe('kept-both');
    const newId = kept?.target?.id ?? '';
    expect(newId).not.toBe(id);
    expect(t.presentations.get(id)?.groups).toEqual(original);
    expect(t.presentations.get(newId)?.groups.map((g) => g.slides.length)).toEqual([1]);
    expect((await t.run([file])).report?.items[0]).toMatchObject({
      outcome: 'skipped',
      target: { id: newId },
    });

    t.write(
      'Placeholder Hymn.pro6',
      hymn({
        groups: [
          {
            name: 'Placeholder replacement',
            slides: [{ text: [{ rtf: cocoaRtf([['Replacement', 72, [255, 255, 255]]]) }] }],
          },
        ],
      }),
    );
    const replaced = (await t.run([file], { onConflict: 'replace' })).report?.items[0];
    expect(replaced).toMatchObject({ outcome: 'replaced', target: { id: newId } });
    expect(t.presentations.get(newId)?.groups.map((g) => g.name)).toEqual(['Placeholder replacement']);
    expect(t.presentations.get(id)?.groups).toEqual(original);
  });

  it('keeps templates in their own library', async () => {
    const t = setup();
    t.write(
      'Templates/Blue Style.pro6Template',
      pp6Template([{ text: [{ rtf: cocoaRtf([['Title', 90, [255, 255, 255]]]) }] }]),
    );
    t.write('Placeholder Hymn.pro6', hymn());
    await t.run([t.source]);
    expect(t.presentations.list().map((p) => [p.libraryName, p.name])).toEqual([
      ['Default', 'Placeholder Hymn'],
      ['Templates', 'Blue Style'],
    ]);
  });

  it('links playlist items to presentations by file name, and keeps missing ones as placeholders', async () => {
    const t = setup();
    t.write('Placeholder Hymn.pro6', hymn());
    t.write(
      'Default.pro6pl',
      pp6Playlist([
        {
          name: 'Sunday',
          entries: [
            { header: 'Opening' },
            {
              document: '/Users/mandir/Documents/ProPresenter6/Placeholder Hymn.pro6',
              name: 'Placeholder Hymn',
            },
            { document: '/Users/mandir/Documents/ProPresenter6/Not Here.pro6', name: 'Not Here' },
          ],
        },
      ]),
    );
    const { report } = await t.run([t.source]);
    const pl = report?.items.find((i) => i.target?.kind === 'playlist');
    expect(pl).toMatchObject({ outcome: 'imported', name: 'Default', counts: { playlists: 2 } });
    expect(pl?.issues.map((i) => i.code)).toEqual(['missing-presentation']);
    const folder = t.playlists.list();
    expect(folder.map((p) => [p.name, p.isFolder, p.itemCount])).toEqual([
      ['Services', true, 0],
      ['Sunday', false, 3],
    ]);
    const hymnId = t.presentations.list().find((p) => p.name === 'Placeholder Hymn')?.id;
    expect(t.playlists.items(folder[1]?.id ?? '')).toEqual([
      { kind: 'header', label: 'Opening', presentationId: null, mediaId: null },
      { kind: 'presentation', label: 'Placeholder Hymn', presentationId: hymnId, mediaId: null },
      { kind: 'placeholder', label: 'Not Here', presentationId: null, mediaId: null },
    ]);
    // Unchanged: skipped. Changed: updated in place of the old one.
    expect((await t.run([join(t.source, 'Default.pro6pl')])).report?.items[0]?.outcome).toBe('skipped');
    t.write('Default.pro6pl', pp6Playlist([{ name: 'Sunday', entries: [{ header: 'Only a header' }] }]));
    expect((await t.run([join(t.source, 'Default.pro6pl')])).report?.items[0]?.outcome).toBe('replaced');
    expect(t.playlists.list().map((p) => [p.name, p.itemCount])).toEqual([
      ['Services', 0],
      ['Sunday', 1],
    ]);
  });

  it('brings a deleted playlist back in when its file, unchanged, is imported again', async () => {
    const t = setup();
    const file = t.write(
      'Default.pro6pl',
      pp6Playlist([{ name: 'Sunday', entries: [{ header: 'Opening' }] }]),
    );
    await t.run([file]);
    t.playlists.remove(t.playlists.list().flatMap((p) => (p.parentId === null ? [p.id] : [])));
    expect(t.playlists.list()).toEqual([]);
    expect((await t.run([file])).report?.items[0]?.outcome).toBe('imported');
    expect(t.playlists.list().map((p) => [p.name, p.itemCount])).toEqual([
      ['Services', 0],
      ['Sunday', 1],
    ]);
  });

  it('brings one playlist deleted out of an imported folder back when its file, unchanged, is imported again', async () => {
    const t = setup();
    const file = t.write(
      'Default.pro6pl',
      pp6Playlist([
        { name: 'Sunday', entries: [{ header: 'Opening' }] },
        { name: 'Monday', entries: [] },
      ]),
    );
    await t.run([file]);
    const names = () => t.playlists.list().map((p) => p.name);
    expect(names()).toEqual(['Services', 'Sunday', 'Monday']);
    t.playlists.remove(t.playlists.list().flatMap((p) => (p.name === 'Sunday' ? [p.id] : [])));
    expect((await t.run([file])).report?.items[0]).toMatchObject({
      outcome: 'replaced',
      message: 'Whole again, as its file has it.',
    });
    expect(names()).toEqual(['Services', 'Sunday', 'Monday']);
    expect((await t.run([file])).report?.items[0]?.outcome).toBe('skipped');
  });

  it('keeps what a person made in an imported folder when its changed file is imported again, and says so', async () => {
    const t = setup();
    const sunday = (...headers: string[]) =>
      t.write(
        'Default.pro6pl',
        pp6Playlist([{ name: 'Sunday', entries: headers.map((header) => ({ header })) }]),
      );
    const file = sunday('Opening');
    await t.run([file]);
    const [top, list] = t.playlists.list();
    t.playlists.addItems(list?.id ?? '', null, [{ kind: 'header', label: 'Placeholder of mine' }]);
    const own = t.playlists.create('Placeholder own list', top?.id ?? null, false) ?? '';
    t.playlists.addItems(own, null, [{ kind: 'header', label: 'Placeholder in it' }]);
    sunday('Opening', 'New');
    const again = (await t.run([file])).report?.items[0];
    const stays =
      '“Services” stays as it is in Drashti, with anything changed or added there: what its file holds now came in beside it.';
    expect(again).toMatchObject({
      outcome: 'kept-both',
      message: stays,
      issues: [{ severity: 'warning', code: 'playlist-kept', message: stays, fix: null }],
    });
    const labels = (id: string) => t.playlists.items(id).map((i) => i.label);
    const newest = () => {
      const now = t.playlists.list();
      const beside = now.filter((p) => p.name === 'Services (2)');
      expect(beside).toHaveLength(1);
      return labels(now.find((p) => p.parentId === beside[0]?.id)?.id ?? '');
    };
    const mine = () => [
      labels(list?.id ?? ''),
      labels(own),
      t.playlists.list().filter((p) => p.id === top?.id),
    ];
    const kept = [['Opening', 'Placeholder of mine'], ['Placeholder in it'], [top]];
    expect(mine()).toEqual(kept);
    expect(newest()).toEqual(['Opening', 'New']);
    // The kept one is no longer the file's: the new one is, and as nobody changed that, its file does.
    expect((await t.run([file])).report?.items[0]?.outcome).toBe('skipped');
    sunday('Opening', 'Newer');
    expect((await t.run([file])).report?.items[0]).toMatchObject({ outcome: 'replaced', issues: [] });
    expect(newest()).toEqual(['Opening', 'Newer']);
    expect(mine()).toEqual(kept);
  });

  it('Drashti’s own mark on a playlist from a folder is no change of a person’s: its changed file takes its place', async () => {
    const t = setup();
    const sunday = (header: string) =>
      t.write('Default.pro6pl', pp6Playlist([{ name: 'Sunday', entries: [{ header }] }]));
    const file = sunday('Opening');
    await t.run([file]);
    const list = t.playlists.list().find((p) => p.name === 'Sunday');
    t.playlists.markFromFolder(list?.id ?? '');
    sunday('Closing');
    expect((await t.run([file])).report?.items[0]).toMatchObject({ outcome: 'replaced', issues: [] });
    expect(t.playlists.list().map((p) => p.name)).toEqual(['Services', 'Sunday']);
  });

  it('puts a presentation imported later in the place a playlist kept for it, as the notice says', async () => {
    const t = setup();
    const file = t.write(
      'Default.pro6pl',
      pp6Playlist([
        {
          name: 'Sunday',
          entries: [
            { document: '/x/Placeholder Later.pro6', name: 'Later', arrangement: 0 },
            { document: '/x/Not Here.pro6', name: 'Not Here' },
          ],
        },
      ]),
    );
    await t.run([file]);
    const list = t.playlists.list().find((p) => p.name === 'Sunday')?.id ?? '';
    const [mine = ''] = t.playlists.addItems(list, 0, [{ kind: 'header', label: 'Placeholder of mine' }]);
    const verse = { text: [{ rtf: cocoaRtf([['Placeholder verse', 72, [255, 255, 255]]]) }] };
    const later = t.write(
      'Placeholder Later.pro6',
      pp6Presentation({
        uuid: 'LATER',
        groups: [{ name: 'Verse', uuid: 'G-V', slides: [verse] }],
        arrangements: [{ name: 'Usual', groups: ['G-V', 'G-V'] }],
      }),
    );
    await t.run([later]);
    const again = (await t.run([file])).report?.items[0];
    expect(again).toMatchObject({ outcome: 'replaced', message: 'Found now, and in its place: “Later”.' });
    expect(again?.issues.map((i) => [i.code, i.message.slice(0, 10)])).toEqual([
      ['missing-presentation', '“Not Here”'],
    ]);
    const items = t.playlists.itemsOf(list);
    expect(items[0]?.id).toBe(mine);
    expect(items[1]).toMatchObject({
      kind: 'presentation',
      presentationId: t.presentations.list()[0]?.id,
      label: 'Later',
      order: { mode: 'arrangement' },
    });
    expect(items[2]).toMatchObject({ kind: 'placeholder', label: 'Not Here' });
  });

  it('keeps the arrangement a presentation plays in, and the one a playlist item names', async () => {
    const t = setup();
    const verse = { text: [{ rtf: cocoaRtf([['Placeholder verse', 72, [255, 255, 255]]]) }] };
    const chorus = { text: [{ rtf: cocoaRtf([['Placeholder chorus', 72, [255, 255, 255]]]) }] };
    t.write(
      'Placeholder Arranged.pro6',
      pp6Presentation({
        uuid: 'ARRANGED',
        groups: [
          { name: 'Verse', uuid: 'G-V', slides: [verse, verse] },
          { name: 'Chorus', uuid: 'G-C', slides: [chorus] },
        ],
        arrangements: [
          { name: 'Usual', groups: ['G-V', 'G-C', 'G-V', 'G-C'] },
          { name: 'Short', groups: ['G-C', 'G-V'] },
        ],
        selectedArrangement: 1,
      }),
    );
    t.write(
      'Default.pro6pl',
      pp6Playlist([
        {
          name: 'Sunday',
          entries: [
            {
              document: '/Users/mandir/Documents/ProPresenter6/Placeholder Arranged.pro6',
              name: 'Arranged',
              arrangement: 0,
            },
            { document: '/Users/mandir/Documents/ProPresenter6/Placeholder Arranged.pro6', name: 'As set' },
          ],
        },
      ]),
    );
    await t.run([t.source]);
    const id = t.presentations.list().find((p) => p.name === 'Placeholder Arranged')?.id ?? '';
    const doc = t.presentations.get(id);
    const [usual, short] = doc?.arrangements ?? [];
    expect(doc?.arrangements.map((a) => a.name)).toEqual(['Usual', 'Short']);
    expect(doc?.selectedArrangementId).toBe(short?.id);
    // Its own order plays Short; the Usual arrangement repeats the verse and chorus.
    const source = new DbSlideSource(t.presentations);
    expect(source.order(id)?.slides.map((s) => s.slide.elements.length)).toHaveLength(3);
    expect(source.order(id, usual?.id ?? null)?.slides).toHaveLength(6);
    expect(source.order(id, null)?.slides).toHaveLength(3);
    // The first playlist item names the Usual arrangement; the second follows the presentation.
    expect(
      t.db
        .prepare(
          "SELECT label, order_mode, arrangement_id FROM playlist_items WHERE kind = 'presentation' ORDER BY position",
        )
        .all(),
    ).toEqual([
      { label: 'Arranged', order_mode: 'arrangement', arrangement_id: usual?.id },
      { label: 'As set', order_mode: 'presentation', arrangement_id: null },
    ]);
  });

  it('imports a presentation that a playlist names but that was not dropped, when it can find the file', async () => {
    const t = setup();
    const elsewhere = join(t.dir, 'library');
    mkdirSync(elsewhere);
    writeFileSync(join(elsewhere, 'Placeholder Hymn.pro6'), hymn());
    t.write(
      'Default.pro6pl',
      pp6Playlist([
        {
          name: 'Sunday',
          entries: [{ document: join(elsewhere, 'Placeholder Hymn.pro6'), name: 'Placeholder Hymn' }],
        },
      ]),
    );
    const { report } = await t.run([join(t.source, 'Default.pro6pl')]);
    expect(report?.items.map((i) => [i.format, i.outcome, i.name])).toEqual([
      ['pp6', 'imported', 'Placeholder Hymn'],
      ['pp6', 'imported', 'Default'],
    ]);
  });

  it('on a Mac, finds a file whose name spells its accents in Unicode’s other way, as its drive does (alpha.33)', async () => {
    const t = setup();
    const here = (name: string) => name.normalize('NFD');
    const named = (name: string) => name.normalize('NFC');
    const slide = {
      background: { path: `/Volumes/OldMac/${named('Namūnā Loop.mov')}`, kind: 'video' as const, loop: true },
    };
    t.write(here('Songs/Namūnā.pro6'), hymn({ groups: [{ name: 'Verse', uuid: 'G', slides: [slide] }] }));
    t.write(here('Films/Namūnā Loop.mov'), 'placeholder video');
    t.write(
      'Lists/Default.pro6pl',
      pp6Playlist([
        {
          name: 'Sunday',
          entries: [{ document: `/Users/mandir/${named('Namūnā.pro6')}`, name: 'Placeholder' }],
        },
      ]),
    );
    const platform = Object.getOwnPropertyDescriptor(process, 'platform');
    Object.defineProperty(process, 'platform', { ...platform, value: 'darwin' });
    try {
      const { report } = await t.run([t.source]);
      const codes = report?.items.flatMap((i) => i.issues.map((issue) => issue.code));
      expect(codes).not.toContain('missing-media');
    } finally {
      if (platform) Object.defineProperty(process, 'platform', platform);
    }
    const sunday = t.playlists.list().find((p) => p.name === 'Sunday');
    expect(t.playlists.items(sunday?.id ?? '')).toMatchObject([{ kind: 'presentation' }]);
  });

  it('unpacks a bundle, imports what is inside with its media, and cleans up', async () => {
    const t = setup();
    const bundle = t.write(
      'Placeholder Hymn.pro6x',
      makeZip([
        { name: 'Placeholder Hymn.pro6', data: hymn(), deflate: true },
        { name: 'Media/Blue Loop.mov', data: 'bundled video' },
        { name: 'Media/Logo.png', data: 'bundled png' },
      ]),
    );
    const { report } = await t.run([bundle]);
    const item = report?.items.find((i) => i.target?.kind === 'presentation');
    expect(item).toMatchObject({
      outcome: 'imported',
      sourcePath: `${bundle}${BUNDLE_SEP}Placeholder Hymn.pro6`,
      counts: { media: 3 },
    });
    // Only the audio (not in the bundle) is missing.
    expect(item?.issues.filter((i) => i.code === 'missing-media')).toHaveLength(1);
    expect(readdirSync(t.temp)).toEqual([]);
  });

  it('fails a presentation that cannot be written without losing the others in its group', async () => {
    const t = setup();
    t.write('A.pro6', hymn({ uuid: 'A' }));
    t.write('B.pro6', hymn({ uuid: 'B', width: 99_999 })); // the library refuses a canvas that wide
    t.write('C.pro6', hymn({ uuid: 'C' }));
    const { report, summary } = await t.run([t.source]);
    const outcomes = report?.items.filter((i) => i.format === 'pp6').map((i) => [i.name, i.outcome]);
    expect(outcomes).toEqual([
      ['A', 'imported'],
      ['B', 'failed'],
      ['C', 'imported'],
    ]);
    expect(report?.items.find((i) => i.name === 'B')?.message).toMatch(
      /^Could not write this presentation\. Try again; /u,
    );
    expect(summary.totals).toMatchObject({ presentations: 2, failed: 1 });
    expect(t.presentations.list().map((p) => p.name)).toEqual(['A', 'C']);
  });

  it('says plainly what the older app’s support files are, and leaves its props out (Session 55)', async () => {
    const t = setup();
    t.write('Props.pro6', hymn({ uuid: 'P' }));
    t.write('Messages.xml', '<array/>');
    t.write('CCLIData.txt', 'reporting data');
    const { report } = await t.run([t.source]);
    expect(report?.items.map((i) => [i.name, i.outcome, i.message])).toEqual([
      ['CCLIData.txt', 'unsupported', 'CCLI reporting data, not lyrics: not imported.'],
      // Props were imported, one per slide, until Session 55 took props out: the file is left out, saying why.
      ['Props.pro6', 'skipped', 'Drashti no longer has props, so this file of props was left out.'],
      ['Messages.xml', 'unsupported', 'Messages are set up again in Drashti (see the audit report).'],
    ]);
  });
});

describe('a ProPresenter 6 video’s start and end points (Session 14)', () => {
  it('come with the media item in its time scale, marked to look over', async () => {
    const t = setup();
    t.write('Media/Marked Loop.mov', 'placeholder video');
    t.write(
      'Placeholder Marked.pro6',
      pp6Presentation({
        uuid: 'P6-MARKED',
        groups: [
          {
            name: 'Verse',
            slides: [
              {
                background: {
                  path: join(t.source, 'Media/Marked Loop.mov'),
                  kind: 'video',
                  loop: true,
                  points: { timeScale: 600, in: 1200, out: 3900, end: 6000 },
                },
                text: [],
              },
            ],
          },
        ],
      }),
    );
    const { report } = await t.run([join(t.source, 'Placeholder Marked.pro6')]);
    const item = report?.items.find((i) => i.format === 'pp6' && i.target?.kind === 'presentation');
    expect(item?.issues.find((i) => i.code === 'markers-read')?.message).toContain('not yet checked');
    const row = t.db.prepare("SELECT id FROM media WHERE name = 'Marked Loop.mov'").get() as { id: string };
    expect(new MediaRepo(t.db).markersOf(row.id)).toMatchObject({ startMs: 2000, endMs: 6500, markers: [] });
  });

  // Session 54 (Session 53's question 10): a background, a slide, a prop or the box playing a file an import gave
  // points to moved to them only when it went up again; the main process now hears which, to move it at once.
  it('say which files an import gave points, once their group is committed; one with others takes the new ones (Session 55, Q20)', async () => {
    const t = setup();
    const loop = t.write('Media/Marked Loop.mov', 'placeholder video');
    const marked = (uuid: string, points: { in: number; out: number }) =>
      pp6Presentation({
        uuid,
        groups: [
          {
            name: 'Verse',
            slides: [
              {
                background: {
                  path: loop,
                  kind: 'video',
                  loop: true,
                  points: { timeScale: 600, ...points, end: 6000 },
                },
                text: [],
              },
            ],
          },
        ],
      });
    const told: string[][] = [];
    const tell = (mediaIds: string[]) => told.push(mediaIds);
    // The video in the library first, with no points: as one put up from Media before the presentation came in.
    await t.run([loop], {}, tell);
    const row = t.db.prepare("SELECT id FROM media WHERE name = 'Marked Loop.mov'").get() as { id: string };
    expect(new MediaRepo(t.db).markersOf(row.id)).toBeNull();
    expect(told).toEqual([]);
    // A presentation playing it between points: they are the file's now, and its id is told.
    t.write('Placeholder Marked.pro6', marked('P6-MARKED-1', { in: 1200, out: 3900 }));
    await t.run([join(t.source, 'Placeholder Marked.pro6')], {}, tell);
    expect(new MediaRepo(t.db).markersOf(row.id)).toMatchObject({ startMs: 2000, endMs: 6500 });
    expect(told).toEqual([[row.id]]);
    // Another with other points (the owner's answer to Session 54's question 20): the file takes the new ones, its id
    // is told (so what is up playing it moves to them), and the report says so.
    t.write('Placeholder Marked Again.pro6', marked('P6-MARKED-2', { in: 600, out: 1800 }));
    const again = await t.run([join(t.source, 'Placeholder Marked Again.pro6')], {}, tell);
    expect(new MediaRepo(t.db).markersOf(row.id)).toMatchObject({ startMs: 1000, endMs: 3000 });
    expect(told).toEqual([[row.id], [row.id]]);
    const item = again.report?.items.find((i) => i.format === 'pp6' && i.target?.kind === 'presentation');
    expect(item?.issues.find((i) => i.code === 'markers-replaced')).toEqual({
      severity: 'info',
      code: 'markers-replaced',
      message:
        'Marked Loop.mov was in the library already, with other start and end points or markers: it has this import’s now, and what is up playing it moved to them at once.',
      fix: null,
    });
    // The same points once more: nothing is replaced, nothing told.
    t.write('Placeholder Marked Third.pro6', marked('P6-MARKED-3', { in: 600, out: 1800 }));
    const third = await t.run([join(t.source, 'Placeholder Marked Third.pro6')], {}, tell);
    expect(told).toEqual([[row.id], [row.id]]);
    const thirdItem = third.report?.items.find(
      (i) => i.format === 'pp6' && i.target?.kind === 'presentation',
    );
    expect(thirdItem?.issues.some((i) => i.code === 'markers-replaced')).toBe(false);
    // An automatic re-import changes the library, while the screens keep their playing video as it was.
    const repo = new MediaRepo(t.db);
    const transport = new RecordingTransport();
    let now = 1_000_000;
    const engine = new ShowEngine(makeSource(), transport, () => ++now, undefined, {
      mediaKind: (id) => (id === row.id ? 'video' : null),
      mediaMarkers: (id) => repo.markersOf(id),
    });
    const play = {
      type: 'setBackground',
      background: { kind: 'media', mediaId: row.id, media: 'video', fit: 'fit', loop: true },
    } as const;
    engine.dispatch(play);
    const playing = engine.current.layers.background;
    expect(playing).toMatchObject({ mediaId: row.id, clip: { startMs: 1000, endMs: 3000 } });
    const messages = transport.messages.length;
    t.write('Placeholder Marked Third.pro6', marked('P6-MARKED-3', { in: 2400, out: 4200 }));
    const automatic = { onConflict: 'replace', automatic: true } as const;
    const autoMarked: string[][] = [];
    const followed = await t.run([join(t.source, 'Placeholder Marked Third.pro6')], automatic, (ids) => {
      autoMarked.push(ids);
      engine.holdPoints(ids);
    });
    expect(autoMarked).toEqual([[row.id]]);
    expect(repo.markersOf(row.id)).toMatchObject({ startMs: 4000, endMs: 7000 });
    expect(engine.current.layers.background).toEqual(playing);
    expect(transport.messages).toHaveLength(messages);
    engine.dispatch(play);
    expect(engine.current.layers.background).toEqual(playing);
    // Its notice says when they take effect; the notice's ending then says "new points and markers", once (C17's
    // review, words; import-notices.ts).
    const automaticItem = followed.report?.items.find((i) => i.format === 'pp6');
    expect(automaticItem?.issues.find((i) => i.code === 'markers-replaced')?.message).toBe(
      'Marked Loop.mov was in the library already, with other start and end points or markers: it has this import’s now, from the next time it plays.',
    );
    engine.dispatch({ type: 'clearAll' });
    engine.dispatch(play);
    expect(engine.current.layers.background).toMatchObject({ clip: { startMs: 4000, endMs: 7000 } });
  });

  it('within one import the first points a file is given are kept, as before (Session 55, Q20)', async () => {
    const t = setup();
    const loop = t.write('Media/Marked Loop.mov', 'placeholder video');
    const marked = (uuid: string, points: { in: number; out: number }) =>
      pp6Presentation({
        uuid,
        groups: [
          {
            name: 'Verse',
            slides: [
              {
                background: {
                  path: loop,
                  kind: 'video',
                  loop: true,
                  points: { timeScale: 600, ...points, end: 6000 },
                },
                text: [],
              },
            ],
          },
        ],
      });
    t.write('one/A Marked.pro6', marked('P6-A', { in: 1200, out: 3900 }));
    t.write('one/B Marked.pro6', marked('P6-B', { in: 600, out: 1800 }));
    const { report } = await t.run([join(t.source, 'one')]);
    const row = t.db.prepare("SELECT id FROM media WHERE name = 'Marked Loop.mov'").get() as { id: string };
    expect(new MediaRepo(t.db).markersOf(row.id)).toMatchObject({ startMs: 2000, endMs: 6500 });
    expect(report?.items.flatMap((i) => i.issues).some((i) => i.code === 'markers-replaced')).toBe(false);
  });

  // Session 54 review: told once, as its group is committed, never again for the playlist naming the same file.
  it('say a file given points once, in an import of a playlist with its presentation and the file as an item too', async () => {
    const t = setup();
    const loop = t.write('Media/Marked Loop.mov', 'placeholder video');
    t.write(
      'Placeholder Marked.pro6',
      pp6Presentation({
        uuid: 'P6-PLAYLIST-MARKED',
        groups: [
          {
            name: 'Verse',
            slides: [
              {
                background: {
                  path: loop,
                  kind: 'video',
                  loop: true,
                  points: { timeScale: 600, in: 1200, out: 3900, end: 6000 },
                },
                text: [],
              },
            ],
          },
        ],
      }),
    );
    t.write(
      'Default.pro6pl',
      pp6Playlist([
        {
          name: 'Sunday',
          entries: [
            {
              document: '/Users/mandir/Documents/ProPresenter6/Placeholder Marked.pro6',
              name: 'Placeholder Marked',
            },
            { media: loop, name: 'Marked Loop' },
          ],
        },
      ]),
    );
    const told: string[][] = [];
    await t.run([t.source], {}, (mediaIds) => told.push(mediaIds));
    const row = t.db.prepare("SELECT id FROM media WHERE name = 'Marked Loop.mov'").get() as { id: string };
    expect(new MediaRepo(t.db).markersOf(row.id)).toMatchObject({ startMs: 2000, endMs: 6500 });
    expect(told).toEqual([[row.id]]);
    // The playlist's item is that same file.
    const sunday = t.playlists.list().find((p) => p.name === 'Sunday');
    expect(t.playlists.items(sunday?.id ?? '')).toContainEqual(
      expect.objectContaining({ kind: 'media', mediaId: row.id }),
    );
  });

  // Session 54 review: points read for a file not found at import were thrown away, so once found (Find missing
  // media…) it played whole.
  it('are kept for a file not found at import, and still there once it is found', async () => {
    const t = setup();
    // On another computer's drive: not found here, nor beside the presentation.
    const away = '/Volumes/Placeholder drive/Placeholder Away Loop.mov';
    t.write(
      'Placeholder Away.pro6',
      pp6Presentation({
        uuid: 'P6-AWAY',
        groups: [
          {
            name: 'Verse',
            slides: [
              {
                background: {
                  path: away,
                  kind: 'video',
                  loop: true,
                  points: { timeScale: 600, in: 1200, out: 3900, end: 6000 },
                },
                text: [],
              },
            ],
          },
        ],
      }),
    );
    await t.run([join(t.source, 'Placeholder Away.pro6')]);
    const row = t.db
      .prepare("SELECT id, missing FROM media WHERE name = 'Placeholder Away Loop.mov'")
      .get() as {
      id: string;
      missing: number;
    };
    expect(row.missing).toBe(1);
    expect(new MediaRepo(t.db).markersOf(row.id)).toMatchObject({ startMs: 2000, endMs: 6500, markers: [] });
    // Found (Find missing media… fills the item in from the file): the points are still its own.
    const found = t.write('Found/Placeholder Away Loop.mov', 'placeholder video, found');
    const store = new MediaStore(t.db, {
      dir: join(t.dir, 'Media'),
      freeBytes: () => 1024 ** 4,
      reserveBytes: 0,
    });
    expect(await store.fillMissing(row.id, found)).toMatchObject({ outcome: 'imported', mediaId: row.id });
    expect(new MediaRepo(t.db).markersOf(row.id)).toMatchObject({ startMs: 2000, endMs: 6500, markers: [] });
  });
});
