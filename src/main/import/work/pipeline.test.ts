import { randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, truncateSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ImportOptions, ImportProgress } from '../../../shared/library/import';
import type { Db } from '../../db/base/database';
import { openDatabase } from '../../db/base/database';
import { ImportRepo } from '../../db/media/imports';
import { PresentationRepo } from '../../db/library/presentations';
import { parseFfmpegInfo } from '../../convert/plan/plan';
import { MediaStore, type MediaStoreOptions, UPLOADS_DIR } from '../media/media-store';
import { SIMPLE_IMPORT_LEFT_OUT } from '../../../shared/controls/mode';
import { MAX_TEXT_BYTES, readabilityIssues, runImport } from './pipeline';
import type * as DeckFlowModule from '../deck/deck-flow';
import { type DeckMediaFiles, makeTestDeck } from '../testing/make-deck';
import { makeTestDocx } from '../testing/make-docx';
import { cocoaRtf, pp6Presentation } from '../testing/pp6-fixtures';

/** A deck's flow stood in for by one test (F6's S1); left null, the real one. */
const deckFlow = vi.hoisted(() => ({ fake: null as null | typeof DeckFlowModule.runDeck }));
vi.mock('../deck/deck-flow', async (importOriginal) => {
  const real = await importOriginal<typeof DeckFlowModule>();
  return {
    ...real,
    runDeck: (...args: Parameters<typeof real.runDeck>) => (deckFlow.fake ?? real.runDeck)(...args),
  };
});

/**
 * Every 'wrote' is told once its rows are committed (F6's S1, splitter's review): main reads them at once, on its own
 * connection, and an end that names none no longer reads them all again after. The writes told while a group was open.
 */
const toldOpen: string[] = [];
afterEach(() => {
  expect(toldOpen.splice(0), 'a write told while its group was still open').toEqual([]);
});

const SONG_A = '[Verse 1]\nPlaceholder line one\nPlaceholder line two\n\n[Chorus]\nPlaceholder chorus\n';
const SONG_B = '[Verse]\nOther placeholder\n\nSecond slide\n\nThird slide\n';

function setup(options: Pick<MediaStoreOptions, 'readInfo'> = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'drashti-pipeline-'));
  const source = join(dir, 'source');
  mkdirSync(source);
  const mediaDir = join(dir, 'Media');
  mkdirSync(mediaDir);
  const db = openDatabase(join(dir, 'drashti.sqlite'));
  const media = new MediaStore(db, { dir: mediaDir, freeBytes: () => 1024 ** 4, ...options });
  const write = (rel: string, content: string | Buffer) => {
    const full = join(source, rel);
    mkdirSync(join(full, '..'), { recursive: true });
    writeFileSync(full, content);
    return full;
  };
  const run = async (
    paths: string[],
    options: ImportOptions = {},
    extra: Partial<Parameters<typeof runImport>[0]> = {},
  ) => {
    const progress: ImportProgress[] = [];
    const wrote: { presentationId: string; replaced: boolean }[] = [];
    const summary = await runImport({
      db,
      media,
      runId: randomUUID(),
      paths,
      options,
      progressEveryMs: 0,
      onProgress: (p) => progress.push(p),
      onWrote: (w) => {
        wrote.push(w);
        if (db.inTransaction) toldOpen.push(w.presentationId);
      },
      ...extra,
    });
    return { summary, progress, wrote, report: new ImportRepo(db).report(summary.id) };
  };
  return { db, dir, source, write, run, media, presentations: new PresentationRepo(db) };
}

const names = (db: Db) =>
  (db.prepare('SELECT name FROM presentations ORDER BY name').all() as { name: string }[]).map((r) => r.name);

describe('runImport', () => {
  it('asks the background queue to cap a tall linked video without marking it unplayable', async () => {
    const t = setup({
      readInfo: (file) =>
        Promise.resolve({
          container: 'mov,mp4,m4a,3gp,3g2,mj2',
          durationMs: 1000,
          video: {
            codec: 'h264',
            pixFmt: 'yuv420p',
            width: 1920,
            height: readFileSync(file, 'utf8') === 'Placeholder tall bytes' ? 2160 : 1080,
            still: false,
          },
          audio: null,
        }),
    });
    const tall = t.write('Placeholder tall.mp4', 'Placeholder tall bytes');
    const small = t.write('Placeholder small.mp4', 'Placeholder small bytes');
    const ordinary = await t.run([tall]);
    expect(ordinary.report?.items[0]?.issues).toEqual([]);

    const linked = { simple: true as const, maxVideoHeight: 1080 };
    const { report } = await t.run([tall, small], linked);
    const originalId = ordinary.report?.items[0]?.target?.id;
    expect(report?.items.find((item) => item.sourcePath === tall)).toMatchObject({
      outcome: 'skipped',
      target: { kind: 'media', id: originalId },
      issues: [
        { code: 'converting-media', fix: { kind: 'convert-media', mediaId: originalId, maxHeight: 1080 } },
      ],
    });
    expect(report?.items.find((item) => item.sourcePath === small)).toMatchObject({
      outcome: 'imported',
      issues: [],
    });
    expect(t.db.prepare('SELECT playable FROM media WHERE id = ?').pluck().get(originalId)).toBe(1);
  });

  it('a song that fills the drive is said so, and costs the songs beside it nothing: each in once, as the report says (alpha.33)', async () => {
    const t = setup();
    t.write('A.txt', SONG_A);
    t.write('B.txt', 'Placeholder line of a very long song\n\n'.repeat(1500));
    t.write('C.txt', SONG_B);
    t.db.pragma('cache_size = 10');
    // SQLite's own limit answers as a full drive does.
    const pages = () => Number(t.db.pragma('page_count', { simple: true }));
    t.db.pragma(`max_page_count = ${String(pages() + 60)}`);
    const { report, summary } = await t.run([t.source], {}, { batchBudgetMs: 60_000 });
    expect(names(t.db)).toEqual(['A', 'C']);
    expect(report?.items.map((i) => [i.name, i.outcome])).toEqual([
      ['A', 'imported'],
      ['B', 'failed'],
      ['C', 'imported'],
    ]);
    expect(report?.items[1]?.message).toMatch(/^Could not write this presentation\. .*(?:room|full|space)/u);
    expect(summary.totals.presentations).toBe(2);
  });

  it('gives way between files when the main process waits to write, its group committed (Session 16)', async () => {
    const t = setup();
    for (let i = 1; i <= 4; i++)
      t.write(`Placeholder way ${String(i)}.txt`, `Placeholder line ${String(i)}\n`);
    // The main process's connection, as an edit's would be, but refusing to wait at all.
    const main = openDatabase(join(t.dir, 'drashti.sqlite'));
    main.pragma('busy_timeout = 0');
    const tryWrite = () => {
      try {
        main.prepare("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('given way', '1')").run();
        return 'wrote';
      } catch (error) {
        return (error as { code?: string }).code ?? 'failed';
      }
    };
    const loop: boolean[] = [];
    let boundary = 0;
    const seen: string[] = [];
    const { summary } = await t.run(
      [t.source],
      {},
      {
        // One group for the whole run, unless the import gives way.
        batchBudgetMs: 60_000,
        way: {
          loop: (on) => {
            loop.push(on);
          },
          wanted: () => {
            boundary++;
            // Between the first and second file the group holds the lock: a write is refused.
            if (boundary === 1) seen.push(`group open: ${tryWrite()}`);
            return boundary === 2;
          },
          give: () => {
            seen.push(`given way: ${tryWrite()}`);
            return Promise.resolve();
          },
        },
      },
    );
    expect(summary.totals.imported).toBe(4);
    expect(seen).toEqual(['group open: SQLITE_BUSY', 'given way: wrote']);
    // It went through its files, and said when it was done with them.
    expect(loop).toEqual([true, false]);
    main.close();
  });

  it('imports lyrics and media from a folder and keeps a report of everything', async () => {
    const t = setup();
    t.write('Song A.txt', SONG_A);
    t.write('sub/Song B.txt', SONG_B);
    t.write('media/Loop.mp4', 'placeholder video');
    // Word lyrics are read now (Session 26f); a damaged one says so, an old .doc says what to do.
    t.write(
      'Order of service.docx',
      makeTestDocx(['[Opening]', 'Placeholder welcome', '', 'Placeholder second']),
    );
    t.write('Damaged.docx', 'x');
    t.write('Old order.doc', 'x');
    t.write('Notes.odt', 'x');
    t.write('Other notes.odt', 'x');
    t.write('Old Song.pro6', '<xml/>');
    const { summary, report, progress, wrote } = await t.run([t.source]);

    expect(summary.status).toBe('done');
    expect(summary.totals).toMatchObject({
      files: 9,
      imported: 4,
      unsupported: 4,
      failed: 1,
      presentations: 3,
      groups: 4,
      slides: 7,
      media: 1,
    });
    expect(names(t.db)).toEqual(['Order of service', 'Song A', 'Song B']);
    expect(report?.items.slice(0, 6).map((i) => [i.format, i.outcome, i.name])).toEqual([
      // Presentations first (playlists will name them), then media.
      ['text', 'failed', 'Damaged.docx'],
      ['pp6', 'unsupported', 'Old Song.pro6'],
      ['text', 'imported', 'Order of service'],
      ['text', 'imported', 'Song A'],
      ['text', 'imported', 'Song B'],
      ['media', 'imported', 'Loop.mp4'],
    ]);
    expect(report?.items.slice(6).map((item) => [item.format, item.outcome, item.name])).toEqual([
      ['unknown', 'unsupported', 'Notes.odt'],
      ['unknown', 'unsupported', 'Old order.doc'],
      ['unknown', 'unsupported', 'Other notes.odt'],
    ]);
    expect(report?.items[0]?.message).toBe(
      'This Word file could not be read: it may be damaged. If it opens in Word, save it again there and import that.',
    );
    expect(report?.items[1]?.message).toBe('Not a presentation or playlist (it holds xml).');
    expect(report?.items.find((item) => item.name === 'Old order.doc')?.message).toBe(
      'An old Word document (.doc) is not read: open it in Word and save it as a Word Document (.docx), then import that.',
    );
    expect(report?.items.filter((item) => item.name?.endsWith('.odt')).map((item) => item.message)).toEqual([
      'Drashti doesn’t read .odt files. Save it in a supported format and import it again.',
      'Drashti doesn’t read .odt files. Save it in a supported format and import it again.',
    ]);
    // A Word file's presentation says where it came from, as a text file's does.
    const service = t.presentations.get(report?.items[2]?.target?.id ?? '');
    expect(service?.source).toMatchObject({ kind: 'docx', path: join(t.source, 'Order of service.docx') });
    expect(service?.groups.map((g) => [g.name, g.slides.length])).toEqual([['Opening', 2]]);
    // Nothing in the report names the other product.
    expect(JSON.stringify(report)).not.toMatch(/propresenter/iu);

    const songA = t.presentations.get(report?.items[3]?.target?.id ?? '');
    expect(songA?.source).toMatchObject({ kind: 'text', path: join(t.source, 'Song A.txt'), ref: null });
    expect(songA?.groups.map((g) => [g.name, g.slides.length])).toEqual([
      ['Verse 1', 1],
      ['Chorus', 1],
    ]);
    expect(wrote).toHaveLength(3);
    expect(progress[0]?.phase).toBe('scanning');
    expect(progress.at(-1)).toMatchObject({ phase: 'finished', done: 9, total: 9 });
    expect(new ImportRepo(t.db).listRuns().map((r) => r.id)).toEqual([summary.id]);
  });

  it('in Simple Mode (Session 55, Part 18) brings in only sounds, videos, pictures, PDFs and decks, saying why it leaves the rest out', async () => {
    const t = setup();
    t.write('Song A.txt', SONG_A);
    t.write('media/Loop.mp4', 'placeholder video');
    t.write('Old Song.pro6', '<xml/>');
    t.write('Placeholder text.json', '{"format":"placeholder"}');
    const { summary, report } = await t.run([t.source], { simple: true });
    expect(summary.status).toBe('done');
    const line = (name: string) => report?.items.find((i) => i.name === name);
    // The video comes in as ever; nothing else made a presentation.
    expect(line('Loop.mp4')).toMatchObject({ format: 'media', outcome: 'imported' });
    expect(names(t.db)).toEqual([]);
    for (const name of ['Song A.txt', 'Old Song.pro6', 'Placeholder text.json'])
      expect(line(name), name).toMatchObject({ outcome: 'unsupported', message: SIMPLE_IMPORT_LEFT_OUT });
    expect(SIMPLE_IMPORT_LEFT_OUT).toMatch(/sounds, videos, pictures, PDFs and PowerPoint or Keynote decks/u);
    // In Pro Mode the same lyrics are a presentation.
    const pro = await t.run([join(t.source, 'Song A.txt')]);
    expect(pro.report?.items[0]).toMatchObject({ format: 'text', outcome: 'imported' });
  });

  it('finds media that cannot play, marks it in the library, and says what to do', async () => {
    const t = setup();
    // Headers only: an AVI file and a ProRes QuickTime movie a slide uses as its background.
    t.write(
      'media/Old clip.avi',
      Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('AVI '), Buffer.alloc(32)]),
    );
    // Whole, as a file cut short is said now (alpha.31).
    t.write(
      'media/Logo.png',
      Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
        'base64',
      ),
    );
    const u32 = (n: number) => {
      const b = Buffer.alloc(4);
      b.writeUInt32BE(n);
      return b;
    };
    const box = (type: string, ...parts: Buffer[]) => {
      const body = Buffer.concat(parts);
      return Buffer.concat([u32(body.length + 8), Buffer.from(type, 'latin1'), body]);
    };
    const prores = Buffer.concat([
      box('ftyp', Buffer.from('qt  '), u32(0)),
      box(
        'moov',
        box(
          'trak',
          box(
            'mdia',
            box('hdlr', u32(0), u32(0), Buffer.from('vide'), Buffer.alloc(12)),
            box('minf', box('stbl', box('stsd', u32(0), u32(1), box('apch', Buffer.alloc(16))))),
          ),
        ),
      ),
    ]);
    t.write('media/Blue Loop.mov', prores);
    t.write(
      'Placeholder Hymn.pro6',
      pp6Presentation({
        uuid: 'HYMN-P',
        groups: [
          {
            name: 'Verse',
            slides: [
              {
                background: { path: '/Volumes/Old/Blue Loop.mov', kind: 'video', loop: true },
                text: [{ rtf: cocoaRtf([['Placeholder line', 72, [255, 255, 255]]]) }],
              },
            ],
          },
        ],
      }),
    );
    const { report } = await t.run([t.source]);
    const item = (name: string) => report?.items.find((i) => i.name === name);
    const [avi] = item('Old clip.avi')?.issues ?? [];
    expect(avi).toMatchObject({
      severity: 'warning',
      code: 'unplayable-media',
      message: 'Drashti cannot play Old clip.avi as it is: AVI video. Convert it in Media.',
      fix: { kind: 'convert-media' },
    });
    expect(avi?.fix?.kind === 'convert-media' && avi.fix.advice).toMatch(/H\.264 MP4/);
    expect(item('Old clip.avi')?.issues).toHaveLength(1);
    expect(item('Logo.png')?.issues).toEqual([]);
    expect(item('Placeholder Hymn')?.issues.find((i) => i.code === 'unplayable-media')?.message).toBe(
      'Drashti cannot play Blue Loop.mov as it is: ProRes 422 HQ video (QuickTime). Convert it in Media.',
    );
    // Marked in the library.
    expect(t.db.prepare('SELECT name, playable, format FROM media ORDER BY name').all()).toEqual([
      { name: 'Blue Loop.mov', playable: 0, format: 'ProRes 422 HQ video (QuickTime)' },
      { name: 'Logo.png', playable: 1, format: 'PNG picture' },
      { name: 'Old clip.avi', playable: 0, format: 'AVI video' },
    ]);
  });

  it('says what Drashti converts by itself, on the file’s line and on a presentation using it, and nothing of what plays (Session 50)', async () => {
    // The bundled FFmpeg, stood in for by each stored file's extension: an MKV whose sound is AC-3, and a FLAC.
    const reads: Record<string, string> = {
      mkv: [
        "Input #0, matroska,webm, from '/x.mkv':",
        '  Stream #0:0: Video: h264 (High), yuv420p(tv, progressive), 64x48, 10 fps, 10 tbr, 1k tbn',
        '  Stream #0:1: Audio: ac3, 48000 Hz, stereo, fltp, 192 kb/s',
      ].join('\n'),
      flac: ["Input #0, flac, from '/x.flac':", '  Stream #0:0: Audio: flac, 48000 Hz, mono, s16'].join('\n'),
    };
    const t = setup({
      readInfo: (file) => Promise.resolve(parseFfmpegInfo(reads[extname(file).slice(1)] ?? '')),
    });
    t.write('media/Placeholder katha.mkv', 'placeholder katha');
    t.write('media/Placeholder dhun.flac', 'placeholder dhun');
    t.write(
      'Placeholder Hymn.pro6',
      pp6Presentation({
        uuid: 'HYMN-MKV',
        groups: [
          {
            name: 'Verse',
            slides: [
              {
                background: { path: '/Volumes/Old/Placeholder katha.mkv', kind: 'video', loop: true },
                text: [{ rtf: cocoaRtf([['Placeholder line', 72, [255, 255, 255]]]) }],
              },
            ],
          },
        ],
      }),
    );
    const { report } = await t.run([t.source]);
    const item = (name: string) => report?.items.find((i) => i.name === name);
    const mkvId = (
      t.db.prepare("SELECT id FROM media WHERE name = 'Placeholder katha.mkv'").get() as { id: string }
    ).id;
    const converting = {
      severity: 'info',
      code: 'converting-media',
      message:
        'Drashti cannot play Placeholder katha.mkv as it is: H.264 video with AC-3 sound (Matroska). It converts it by itself, and uses the copy wherever this file is; the original stays as it is.',
      fix: { kind: 'convert-media', mediaId: mkvId },
    };
    expect(item('Placeholder katha.mkv')?.issues).toEqual([
      { ...converting, fix: { ...converting.fix, advice: expect.stringMatching(/H\.264 MP4/u) as unknown } },
    ]);
    expect(item('Placeholder Hymn')?.issues.filter((i) => i.code === 'converting-media')).toMatchObject([
      converting,
    ]);
    expect(item('Placeholder dhun.flac')?.issues).toEqual([]);
    expect(t.db.prepare('SELECT name, playable FROM media ORDER BY name').all()).toEqual([
      { name: 'Placeholder dhun.flac', playable: 1 },
      { name: 'Placeholder katha.mkv', playable: 0 },
    ]);
  });

  it('skips files that are already in the library, unchanged, even from another folder', async () => {
    const t = setup();
    const a = t.write('Song A.txt', SONG_A);
    t.write('clip.png', 'png bytes');
    await t.run([t.source]);
    const again = await t.run([t.source]);
    expect(again.summary.totals).toMatchObject({ skipped: 2, imported: 0 });
    expect(again.report?.items.map((i) => i.message)).toEqual([
      'Already in the library, unchanged since it was imported.',
      'Already in the media library as “clip.png”.',
    ]);
    const copy = t.write('copy/Song A again.txt', SONG_A);
    const moved = await t.run([copy]);
    expect(moved.report?.items[0]?.message).toBe(
      `Already in the library: the same file was imported from ${a}.`,
    );
    expect(names(t.db)).toEqual(['Song A']);
  });

  it('keeps the changed file beside the earlier import by default, keeping the operator’s edits', async () => {
    const t = setup();
    const a = t.write('Placeholder Song.txt', SONG_A);
    const first = await t.run([a]);
    const id = first.report?.items[0]?.target?.id ?? '';
    t.db.prepare("UPDATE presentations SET name = 'Placeholder edited' WHERE id = ?").run(id);

    t.write('Placeholder Song.txt', SONG_B);
    const changed = await t.run([a]);

    expect(changed.summary.totals).toMatchObject({ conflicts: 0, keptBoth: 1, presentations: 1 });
    expect(changed.report?.items[0]).toMatchObject({
      outcome: 'kept-both',
      name: 'Placeholder Song',
    });
    expect(changed.report?.items[0]?.target?.id).not.toBe(id);
    expect(t.presentations.get(id)?.groups.map((g) => g.name)).toEqual(['Verse 1', 'Chorus']);
    expect(names(t.db)).toEqual(['Placeholder Song', 'Placeholder edited']);
    expect((await t.run([a])).report?.items[0]?.outcome).toBe('skipped');
  });

  it('honours explicit conflict decisions for callers that supply them', async () => {
    const t = setup();
    const a = t.write('Song A.txt', SONG_A);
    const first = await t.run([a]);
    const id = first.report?.items[0]?.target?.id ?? '';
    t.db.prepare("UPDATE presentations SET name = 'Renamed by the operator' WHERE id = ?").run(id);

    t.write('Song A.txt', `${SONG_A}\n[Verse 2]\nA new verse\n`);
    const asked = await t.run([a], { onConflict: 'ask' });
    expect(asked.summary.totals).toMatchObject({ conflicts: 1, imported: 0 });
    expect(asked.report?.items[0]).toMatchObject({
      outcome: 'conflict',
      target: { kind: 'presentation', id },
      issues: [{ code: 'changed-since-import', fix: { kind: 'choose', sourcePath: a } }],
    });
    expect(t.presentations.get(id)?.groups).toHaveLength(2);
    expect(asked.wrote).toEqual([]);

    const skipped = await t.run([a], { decisions: { [a]: 'skip' } });
    expect(skipped.report?.items[0]?.outcome).toBe('skipped');

    const replaced = await t.run([a], { decisions: { [a]: 'replace' } });
    expect(replaced.report?.items[0]).toMatchObject({ outcome: 'replaced', target: { id } });
    expect(replaced.wrote).toEqual([{ presentationId: id, replaced: true }]);
    const doc = t.presentations.get(id);
    expect(doc?.name).toBe('Renamed by the operator');
    expect(doc?.groups.map((g) => g.name)).toEqual(['Verse 1', 'Chorus', 'Verse 2']);
    expect(names(t.db)).toEqual(['Renamed by the operator']);

    t.write('Song A.txt', 'Placeholder, third version\n');
    const both = await t.run([a], { onConflict: 'keep-both' });
    expect(both.report?.items[0]).toMatchObject({ outcome: 'kept-both', name: 'Song A' });
    expect(names(t.db)).toEqual(['Renamed by the operator', 'Song A']);
    // The newest import now matches the file: nothing to ask.
    expect((await t.run([a])).report?.items[0]?.outcome).toBe('skipped');
  });

  it('names a new presentation apart from one already called the same', async () => {
    const t = setup();
    await t.run([t.write('one/Song.txt', 'First placeholder\n')]);
    const second = await t.run([t.write('two/Song.txt', 'Second placeholder\n')]);
    expect(second.report?.items[0]).toMatchObject({ outcome: 'imported', name: 'Song (2)' });
  });

  it('reports files that are empty, too big, or missing', async () => {
    const t = setup();
    const empty = t.write('Empty.txt', '\n\n');
    const big = t.write('Huge.txt', '');
    truncateSync(big, MAX_TEXT_BYTES + 1);
    const gone = join(t.source, 'Gone.txt');
    const { summary, report } = await t.run([empty, big, gone]);
    expect(summary.totals).toMatchObject({ failed: 3, imported: 0 });
    expect(report?.items.map((i) => [i.name, i.outcome, i.issues.map((x) => x.code)])).toEqual([
      ['Gone.txt', 'failed', ['not-found']],
      ['Empty', 'failed', ['no-slides']],
      ['Huge.txt', 'failed', ['too-large']],
    ]);
    expect(names(t.db)).toEqual([]);
  });

  it('stops between files when cancelled, keeping what it finished', async () => {
    const t = setup();
    for (let i = 1; i <= 5; i++) t.write(`Song ${i}.txt`, `Placeholder ${i}\n`);
    let seen = 0;
    const { summary } = await t.run([t.source], {}, { isCancelled: () => ++seen > 2 });
    expect(summary.status).toBe('cancelled');
    expect(summary.message).toBe('Cancelled after 2 of 5 files.');
    expect(names(t.db)).toEqual(['Song 1', 'Song 2']);
  });

  it('keeps the files it finished when a run fails partway, and leaves no transaction open', async () => {
    const t = setup();
    for (let i = 1; i <= 3; i++) t.write(`Song ${i}.txt`, `Placeholder ${i}\n`);
    let reports = 0;
    await expect(
      t.run(
        [t.source],
        {},
        {
          onProgress: (p) => {
            if (p.phase === 'importing' && p.current === 'Song 2.txt' && ++reports === 1)
              throw new Error('boom');
          },
        },
      ),
    ).rejects.toThrow('boom');
    expect(t.db.inTransaction).toBe(false);
    expect(names(t.db)).toEqual(['Song 1']);
  });

  it('never imports from folders it is told to skip', async () => {
    const t = setup();
    t.write('own/Song.txt', 'Placeholder\n');
    const { summary } = await t.run([t.source], {}, { skipDir: (d) => d.endsWith('own') });
    expect(summary.totals.files).toBe(0);
  });

  it('loads a book from its JSON file, again without change, and updated in place', async () => {
    const t = setup();
    const text = (verses: number[]) =>
      JSON.stringify({
        format: 'drashti-shastra',
        version: 1,
        name: 'Placeholder Granth',
        abbreviation: 'PG',
        items: verses.map((n) => ({ number: n, text: { sa: `नमूना श्लोकः ${n}`, en: `Placeholder ${n}.` } })),
      });
    const file = t.write('Placeholder Granth.json', text([1, 2]));
    t.write('other.json', JSON.stringify({ format: 'something-else' }));
    t.write('broken.json', '{ not json');
    const first = await t.run([t.source]);
    const row = (name: string) => first.report?.items.find((i) => i.name === name);
    expect(row('Placeholder Granth (PG)')).toMatchObject({
      format: 'shastra',
      outcome: 'imported',
      target: { kind: 'shastra' },
      message: 'Loaded: 2 items. Find a passage in Books by typing its reference, for example “PG 1”.',
    });
    expect(row('Placeholder Granth (PG)')?.issues.map((i) => i.message)).toEqual([
      'Transliteration for 2 items and Sanskrit in its other script for 2 items made by Drashti (marked as made).',
    ]);
    expect(row('other.json')).toMatchObject({
      outcome: 'unsupported',
      message:
        'A JSON file that is not a book or a calendar Drashti knows (see docs/shastra-format.md and docs/calendar-format.md).',
    });
    expect(row('broken.json')?.outcome).toBe('failed');
    // The same file again: nothing changes.
    const again = await t.run([file]);
    expect(again.report?.items[0]).toMatchObject({
      outcome: 'skipped',
      message: 'Already loaded, unchanged since.',
    });
    // A changed file: the same text, updated.
    writeFileSync(file, text([1, 2, 3]));
    const changed = await t.run([file]);
    expect(changed.report?.items[0]).toMatchObject({
      outcome: 'replaced',
      target: { id: row('Placeholder Granth (PG)')?.target?.id },
    });
    expect((t.db.prepare('SELECT COUNT(*) AS n FROM shastra_texts').get() as { n: number }).n).toBe(1);
    expect((t.db.prepare('SELECT COUNT(*) AS n FROM shastra_items').get() as { n: number }).n).toBe(3);
  });

  it('loads a calendar from its JSON file, again without change, and updated by its name', async () => {
    const t = setup();
    const calendar = (dates: string[]) =>
      JSON.stringify({
        format: 'drashti-calendar',
        version: 1,
        name: 'Placeholder calendar',
        days: [
          ...dates.map((date, i) => ({
            date,
            samvat: 1001,
            month: { en: 'Placeholder month' },
            paksha: { en: 'First half' },
            tithi: { en: `Placeholder tithi ${String(i + 1)}` },
            festivals: i === 0 ? [{ en: 'Placeholder festival' }] : [],
          })),
          { date: '2026-13-01', samvat: 1001, month: { en: 'x' }, paksha: { en: 'x' }, tithi: { en: 'x' } },
        ],
      });
    const file = t.write('Placeholder calendar.json', calendar(['2026-10-04', '2026-10-05']));
    const first = await t.run([file]);
    expect(first.report?.items[0]).toMatchObject({
      format: 'calendar',
      outcome: 'imported',
      name: 'Placeholder calendar',
      target: { kind: 'calendar' },
      message:
        "Loaded: 2 days, 2026-10-04 to 2026-10-05, with 1 festival. Today's Samvat date shows in the operator window, and wherever a stage layout or a message shows it.",
    });
    expect(first.report?.items[0]?.issues.map((i) => i.message)).toEqual([
      'Day 3 was left out (at days › 2 › date): that date does not exist.',
    ]);
    expect((await t.run([file])).report?.items[0]).toMatchObject({
      outcome: 'skipped',
      message: 'Already loaded, unchanged since.',
    });
    writeFileSync(file, calendar(['2026-10-04', '2026-10-05', '2026-10-06']));
    expect((await t.run([file])).report?.items[0]).toMatchObject({
      outcome: 'replaced',
      target: { id: first.report?.items[0]?.target?.id },
    });
    expect((t.db.prepare('SELECT COUNT(*) AS n FROM calendar_days').get() as { n: number }).n).toBe(3);
  });
});

describe('text in one form, NFC (Sessions 31–36, I18N-6)', () => {
  it('stores क़ alike whether a file has it as U+0958 or as U+0915 U+093C', async () => {
    const t = setup();
    const precomposed = '\u0928\u092e\u0942\u0928\u093e \u0958';
    const decomposed = '\u0928\u092e\u0942\u0928\u093e \u0915\u093c';
    await t.run([
      t.write('one/Placeholder one.txt', `[Verse]\n${precomposed}\n`),
      t.write('two/Placeholder two.txt', `[Verse]\n${decomposed}\n`),
    ]);
    const texts = (
      t.db.prepare("SELECT props FROM elements WHERE kind = 'text' ORDER BY props").all() as {
        props: string;
      }[]
    ).map((r) => (JSON.parse(r.props) as { text: string }).text);
    expect(texts).toEqual([decomposed, decomposed]);
  });
});

describe('the import report on words the hall may not read (Sessions 31–36, SLD-1)', () => {
  const text = (words: string, fontSize: number, shrinkToFit = false) => ({
    id: randomUUID(),
    kind: 'text' as const,
    frame: { x: 160, y: 100, width: 1600, height: 300 },
    text: words,
    lang: 'en' as const,
    style: {
      fontFamily: null,
      fontSize,
      fontWeight: 500,
      color: '#ffffff',
      align: 'center' as const,
      verticalAlign: 'middle' as const,
      lineHeight: 1.25,
      shadow: false,
      shrinkToFit,
    },
  });
  const long = 'Placeholder words for a slide that says far too much for its box to hold. '.repeat(8);
  const presentation = (...slides: ReturnType<typeof text>[][]) => ({
    libraryId: 'placeholder',
    name: 'Placeholder',
    groups: [{ name: 'Verse', slides: slides.map((elements) => ({ elements })) }],
  });

  it('counts the slides that run over and those below 36 px, and says where to look', () => {
    const issues = readabilityIssues(
      presentation([text('Placeholder line', 80)], [text(long, 80)], [text(long, 80)], [text('Small', 30)]),
    );
    expect(issues.map((i) => [i.severity, i.code, i.message])).toEqual([
      [
        'warning',
        'words-run-over',
        '2 slides have words that may run past their box: open it in the slide editor, where a mark shows each.',
      ],
      [
        'info',
        'words-small',
        '1 slide has words drawn below 36 px on a 1080-line screen, hard to read from the back of the hall: the slide editor says which.',
      ],
    ]);
    expect(readabilityIssues(presentation([text('Placeholder line', 80)]))).toEqual([]);
  });

  it('counts the slides with Gujarati, Hindi or Sanskrit set italic or letter-spaced, which are drawn upright (Sessions 31–36, I18N-2)', () => {
    const slanted = {
      ...text('નમૂના नमूना', 80),
      runs: [
        { text: 'નમૂના', lang: 'gu' as const, italic: true },
        { text: ' नमूना', lang: 'hi' as const, letterSpacing: 3 },
      ],
    };
    // Transliteration keeps its italic: not counted.
    const translit = {
      ...text('Placeholder', 80),
      runs: [{ text: 'Placeholder', lang: 'translit' as const, italic: true }],
    };
    expect(
      readabilityIssues(presentation([slanted], [slanted], [translit])).find(
        (i) => i.code === 'indic-upright',
      )?.message,
    ).toBe(
      '2 slides have Gujarati, Hindi or Sanskrit words set italic or letter-spaced in the file: Drashti draws them upright, with the font’s own spacing, so their letters stay joined.',
    );
    expect(readabilityIssues(presentation([translit]))).toEqual([]);
  });
});

describe('every picture type, every way in (Session 55, Part 5): the report says why one is not taken', () => {
  it('a JPEG XL, an SVG and a camera’s raw picture say what to do; a “picture” nothing reads is turned down; a Targa is converted', async () => {
    // The bundled FFmpeg, stood in for by each file's extension: it reads the Targa, and nothing in the broken PNG.
    const t = setup({
      readInfo: (file) =>
        Promise.resolve(
          parseFfmpegInfo(
            extname(file) === '.tga'
              ? [
                  "Input #0, image2, from '/x.tga':",
                  '  Stream #0:0: Video: targa, bgr24, 64x48, 25 fps, 25 tbr, 25 tbn',
                ].join('\n')
              : '',
          ),
        ),
    });
    t.write('pictures/Placeholder new phone.jxl', 'placeholder jxl');
    t.write('pictures/Placeholder drawing.svg', '<svg xmlns="http://www.w3.org/2000/svg"/>');
    t.write('pictures/Placeholder camera.NEF', 'placeholder raw');
    t.write('pictures/Placeholder broken.png', 'placeholder text, not a picture');
    t.write('pictures/Placeholder banner.tga', Buffer.alloc(80, 7));
    const { report } = await t.run([join(t.source, 'pictures')]);
    const line = (name: string) => report?.items.find((i) => i.name === name);
    expect(line('Placeholder new phone.jxl')).toMatchObject({
      outcome: 'unsupported',
      message: 'Drashti does not read JPEG XL pictures (.jxl): save it as a JPEG or a PNG, then add that.',
    });
    expect(line('Placeholder drawing.svg')).toMatchObject({
      outcome: 'unsupported',
      message: 'Drashti does not read SVG drawings: save it as a PNG, then add that.',
    });
    expect(line('Placeholder camera.NEF')).toMatchObject({
      outcome: 'unsupported',
      message: 'Drashti does not read a camera’s raw pictures (.nef): save it as a JPEG, then add that.',
    });
    expect(line('Placeholder broken.png')).toMatchObject({
      outcome: 'failed',
      message:
        'Placeholder broken.png is not a picture Drashti can read: what is inside it is not a picture (it may be damaged, or another kind of file with a picture’s name). Copy it again, or save it as a JPEG or PNG, then import that.',
    });
    expect(line('Placeholder banner.tga')).toMatchObject({
      outcome: 'imported',
      issues: [
        {
          code: 'converting-media',
          message:
            'Drashti cannot show Placeholder banner.tga as it is: Targa picture. It converts it by itself, and uses the copy wherever this file is; the original stays as it is.',
        },
      ],
    });
  });
});

describe('the import’s hold on the write lock (Session 58, h-stall2)', () => {
  it('tells whoever holds the lock for it once per group, in turn, ending let go; given the processor, it still groups files as before', async () => {
    const t = setup();
    t.write('a.txt', SONG_A);
    t.write('b.txt', SONG_B);
    t.write('c.txt', '[Verse]\nA third placeholder\n\nIts second slide\n');
    const main = openDatabase(join(t.dir, 'drashti.sqlite'));
    main.pragma('busy_timeout = 0');
    const between: string[] = [];
    const held: boolean[] = [];
    const { summary } = await t.run(
      [t.source],
      {},
      {
        // One group for the whole run while the worker is given the processor (clocks that never move: never starved).
        batchBudgetMs: 60_000,
        batchClocks: { now: () => 0, cpu: () => 0 },
        holdingLock: (on) => {
          held.push(on);
        },
        way: {
          loop: () => undefined,
          wanted: () => {
            try {
              main.prepare("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('placeholder', '1')").run();
              between.push('wrote');
            } catch (error) {
              between.push((error as { code?: string }).code ?? 'failed');
            }
            return false;
          },
          give: () => Promise.resolve(),
        },
      },
    );
    expect(summary.totals.imported).toBe(3);
    // Grouped across the files as before (each commit costs on Windows): the lock kept from one file into the next.
    expect(between).toEqual(['SQLITE_BUSY', 'SQLITE_BUSY', 'SQLITE_BUSY']);
    // Each hold said and let go, in turn, ending let go.
    expect(held.length).toBeGreaterThanOrEqual(2);
    expect(held.every((on, i) => on === (i % 2 === 0))).toBe(true);
    main.close();
  });

  it('a worker given little of the processor never keeps the lock from one file into the next: each file is committed as it is written', async () => {
    const t = setup();
    t.write('a.txt', SONG_A);
    t.write('b.txt', SONG_B);
    t.write('c.txt', '[Verse]\nA third placeholder\n\nIts second slide\n');
    const main = openDatabase(join(t.dir, 'drashti.sqlite'));
    main.pragma('busy_timeout = 0');
    const between: string[] = [];
    // A busy computer: a second by the clock goes by at each look, and none of the processor.
    let clock = 0;
    const { summary } = await t.run(
      [t.source],
      {},
      {
        batchBudgetMs: 60_000,
        batchClocks: { now: () => (clock += 1000), cpu: () => 0 },
        holdingLock: () => undefined,
        way: {
          loop: () => undefined,
          wanted: () => {
            try {
              main.prepare("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('placeholder', '1')").run();
              between.push('wrote');
            } catch (error) {
              between.push((error as { code?: string }).code ?? 'failed');
            }
            return false;
          },
          give: () => Promise.resolve(),
        },
      },
    );
    expect(summary.totals.imported).toBe(3);
    expect(between).toEqual(['wrote', 'wrote', 'wrote']);
    main.close();
  });
});

describe('an import’s write, and media other presentations show (F1, alpha.27)', () => {
  it('says the media changed with a write that brought back a picture deleted from the library, and only then', async () => {
    const t = setup();
    t.write(
      'Placeholder Lamp.png',
      Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64)]),
    );
    // Presentations whose slide has that picture behind it (found next to the file).
    const using = (name: string, uuid: string) =>
      t.write(
        `${name}.pro6`,
        pp6Presentation({
          uuid,
          groups: [
            {
              name: 'Verse',
              slides: [
                {
                  background: { path: '/Volumes/Old/Placeholder Lamp.png', kind: 'image' },
                  text: [{ rtf: cocoaRtf([['Placeholder line', 72, [255, 255, 255]]]) }],
                },
              ],
            },
          ],
        }),
      );
    const told = (run: Awaited<ReturnType<typeof t.run>>) => run.wrote.map((w) => 'mediaChanged' in w);

    const hymn = await t.run([using('Placeholder Hymn', 'HYMN-P')]);
    expect(told(hymn), 'a new picture: no other presentation shows it').toEqual([false]);
    const pictures = t.db.prepare("SELECT id FROM media WHERE name = 'Placeholder Lamp.png'").all();
    expect(pictures).toHaveLength(1);

    // Deleted from Media (the hymn now shows it as missing), then imported again with another presentation.
    t.db.prepare("UPDATE media SET deleted_at = '2026-01-01T00:00:00.000Z'").run();
    const psalm = await t.run([using('Placeholder Psalm', 'PSALM-P')]);
    expect(psalm.wrote).toEqual([
      { presentationId: psalm.report?.items[0]?.target?.id, replaced: false, mediaChanged: true },
    ]);
    expect(t.db.prepare('SELECT deleted_at FROM media').get()).toEqual({ deleted_at: null });

    // The same picture with a third: nothing of it changed.
    const song = await t.run([using('Placeholder Song', 'SONG-P')]);
    expect(told(song)).toEqual([false]);
  });
});

describe('what an import leaves for its end to say of media others show (F6, alpha.27)', () => {
  /** A PNG's own first bytes: a picture that plays, read as a PNG. */
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    Buffer.alloc(64),
  ]);
  const deleted = (t: ReturnType<typeof setup>) =>
    t.db.prepare("UPDATE media SET deleted_at = '2026-01-01T00:00:00.000Z'").run();

  it('leaves nothing for a new photo: its end may name no presentation', async () => {
    const t = setup();
    const photo = await t.run([t.write('Placeholder Lamp.png', png)]);
    expect(photo.summary.totals.imported).toBe(1);
    expect(photo.wrote).toEqual([]);
    expect(t.media.takeShownChanged(), 'the worker’s finished message says false').toBe(false);
  });

  it('leaves it to the end when a deleted file comes back, or what a file is read as becomes known, after the last write', async () => {
    const t = setup();
    const lamp = t.write('Placeholder Lamp.png', png);
    await t.run([lamp]);
    t.media.takeShownChanged();
    deleted(t);
    const back = await t.run([lamp]);
    expect(back.wrote, 'no presentation written: no write said it').toEqual([]);
    expect(t.db.prepare('SELECT deleted_at FROM media').get()).toEqual({ deleted_at: null });
    expect(t.media.takeShownChanged(), 'brought back: its end must name none (any)').toBe(true);
    // Imported before its kind was read (as an older library's items are): read now.
    t.db.prepare('UPDATE media SET playable = NULL, format = NULL').run();
    const read = await t.run([lamp]);
    expect(read.wrote).toEqual([]);
    expect(t.db.prepare('SELECT playable, format FROM media').get()).toEqual({
      playable: 1,
      format: 'PNG picture',
    });
    expect(t.media.takeShownChanged(), 'read anew: its end must name none (any)').toBe(true);
  });

  it('says it once, with a write after it or at the end, whichever comes last', async () => {
    const t = setup();
    const lamp = t.write('Placeholder Lamp.png', png);
    await t.run([lamp]);
    t.media.takeShownChanged();
    deleted(t);
    const both = await t.run([lamp, t.write('Placeholder Song.txt', SONG_A)]);
    expect(both.wrote).toHaveLength(1);
    const saidByWrite = both.wrote.filter((w) => 'mediaChanged' in w).length;
    const leftForEnd = t.media.takeShownChanged() ? 1 : 0;
    expect(saidByWrite + leftForEnd).toBe(1);
  });
});

describe('a deck’s pictures shown first, then the file failing: its marks told gone once committed (F6’s S1)', () => {
  afterEach(() => {
    deckFlow.fake = null;
  });
  /** The test deck's media bytes: its one slide uses none of them. */
  const noMedia = Object.fromEntries(
    ['pic1', 'pic2', 'clip1', 'clip2', 'tone', 'chime', 'speaker', 'poster1', 'poster2'].map((k) => [
      k,
      Buffer.from('placeholder'),
    ]),
  ) as unknown as DeckMediaFiles;

  /**
   * A deck whose one slide is shown at once as its picture, marked as preparing (Session 56), and then the file fails.
   * Its path.
   */
  const shownThenFailed = (t: ReturnType<typeof setup>): string => {
    const deck = t.write(
      'Placeholder Deck.pptx',
      makeTestDeck(
        [
          {
            key: 'one',
            bg: '203040',
            transition: { kind: 'fade', dur: 500 },
            notes: '',
            shapes: [],
            effects: [],
          },
        ],
        noMedia,
      ),
    );
    // Its slide shown at once as its picture, marked as preparing (Session 56); then its animations cancelled with no
    // PDF saved, and nothing here to make its pictures: the file fails, its report line written first.
    deckFlow.fake = async (_request, options) => {
      await options.early?.(
        {
          name: 'Placeholder Deck',
          ref: null,
          width: 1920,
          height: 1080,
          notes: '',
          groups: [
            {
              name: 'Slides',
              color: null,
              slides: [
                {
                  label: '',
                  notes: '',
                  background: null,
                  enabled: true,
                  elements: [],
                  cues: [],
                  deck: { preparing: true, steps: [], media: [] },
                },
              ],
            },
          ],
          arrangements: [],
          selectedArrangement: null,
          media: [],
          issues: [],
        },
        [0],
      );
      return {
        kind: 'pictures',
        pdf: null,
        converter: null,
        deck: null,
        deckFile: null,
        issues: [],
        cancelled: true,
      };
    };
    return deck;
  };

  it('commits what the file wrote before clearing its Preparing marks and telling it, so main reads them gone', async () => {
    const t = setup();
    const deck = shownThenFailed(t);
    // Main's own connection, reading each write as it is told of it.
    const main = openDatabase(join(t.dir, 'drashti.sqlite'));
    const marks: (number | null)[][] = [];
    // S31 (motion's F6 S1 point 3): the clear is written in the file's group, while the lock is said held (Windows).
    let held = false;
    const clearedHeld: boolean[] = [];
    const clear = t.presentations.clearPreparing.bind(t.presentations);
    const spy = vi.spyOn(PresentationRepo.prototype, 'clearPreparing').mockImplementation((id?: string) => {
      clearedHeld.push(held && t.db.inTransaction);
      return clear(id);
    });
    try {
      await t.run(
        [deck],
        {},
        {
          holdingLock: (on) => {
            held = on;
          },
          baker: 'stand-in',
          converters: false,
          ffmpeg: 'placeholder-ffmpeg',
          drawPdf: () => Promise.resolve({ ok: false, message: 'Placeholder: not drawn here.' }),
          onWrote: (w) => {
            if (t.db.inTransaction) toldOpen.push(w.presentationId);
            marks.push(
              (
                main
                  .prepare(
                    `SELECT json_extract(s.deck, '$.preparing') AS preparing FROM slides s
                    JOIN slide_groups g ON g.id = s.group_id WHERE g.presentation_id = ?`,
                  )
                  .all(w.presentationId) as { preparing: number | null }[]
              ).map((r) => r.preparing),
            );
          },
        },
      );
    } finally {
      spy.mockRestore();
      main.close();
    }
    expect(marks, 'shown preparing, then told its marks are gone: main reads them gone').toEqual([
      [1],
      [null],
    ]);
    expect(clearedHeld, 'its marks cleared in a group, the lock said held').toEqual([true]);
    expect(held, 'the lock let go at the end').toBe(false);
  });

  it('says a clear of its Preparing marks that fails in the log, by the presentation’s id, never a path (S31’s NIT-1)', async () => {
    const t = setup();
    const deck = shownThenFailed(t);
    const logged: string[] = [];
    const spy = vi.spyOn(PresentationRepo.prototype, 'clearPreparing').mockImplementation(() => {
      throw new Error('Placeholder: the disk is full');
    });
    const { wrote } = await t
      .run(
        [deck],
        {},
        {
          baker: 'stand-in',
          converters: false,
          ffmpeg: 'placeholder-ffmpeg',
          drawPdf: () => Promise.resolve({ ok: false, message: 'Placeholder: not drawn here.' }),
          log: (line) => {
            logged.push(line);
          },
        },
      )
      .finally(() => {
        spy.mockRestore();
      });
    expect(wrote, 'shown, and never told its marks are gone').toHaveLength(1);
    const id = wrote[0]?.presentationId ?? '';
    const marks = logged.filter((line) => line.includes('Preparing marks'));
    expect(marks).toEqual([
      `Import: the Preparing marks of presentation ${id} were not cleared: Placeholder: the disk is full`,
    ]);
    expect(marks.join('\n'), 'no path in it').not.toContain(t.dir);
    expect(marks.join('\n'), 'no file name in it').not.toContain('Placeholder Deck');
  });
});

describe('a file a phone sent, and the same bytes from a folder here (phonecopy)', () => {
  /** A file as a phone sent it: in the media folder's own folder for them (Media/.phone-uploads). */
  const fromPhone = (t: ReturnType<typeof setup>, name: string, content: string) => {
    const uploads = join(t.dir, 'Media', UPLOADS_DIR);
    mkdirSync(uploads, { recursive: true });
    const file = join(uploads, name);
    writeFileSync(file, content);
    return file;
  };

  it('imports the operator’s own file as its own, never as the phone’s copy of the same bytes', async () => {
    const t = setup();
    const sent = await t.run([fromPhone(t, 'upload-1.txt', SONG_A)]);
    const sentId = sent.report?.items[0]?.target?.id ?? '';
    const own = await t.run([t.write('Song A.txt', SONG_A)]);
    expect(own.report?.items[0]?.outcome).toBe('imported');
    expect(own.report?.items[0]?.target?.id).not.toBe(sentId);
    expect(own.summary.totals).toMatchObject({ imported: 1, skipped: 0 });
  });

  it('still finds another phone’s copy of the same bytes for a file a phone sent', async () => {
    const t = setup();
    const first = fromPhone(t, 'upload-1.txt', SONG_A);
    await t.run([first]);
    const again = await t.run([fromPhone(t, 'upload-2.txt', SONG_A)]);
    expect(again.report?.items[0]?.message).toBe(
      `Already in the library: the same file was imported from ${first}.`,
    );
  });

  it('still finds the operator’s own earlier import of the same bytes from another folder, passing over the phone’s', async () => {
    const t = setup();
    await t.run([fromPhone(t, 'upload-1.txt', SONG_A)]);
    const a = t.write('Song A.txt', SONG_A);
    await t.run([a]);
    const moved = await t.run([t.write('copy/Song A again.txt', SONG_A)]);
    expect(moved.report?.items[0]?.message).toBe(
      `Already in the library: the same file was imported from ${a}.`,
    );
  });
});
