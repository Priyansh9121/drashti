import { randomUUID } from 'node:crypto';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, describe, expect, it } from 'vitest';
import type { ImportItemReport, ImportProgress } from '../../../shared/library/import';
import { readInfo } from '../../convert/plan/read-info';
import { type Db, openDatabase } from '../../db/base/database';
import { ImportRepo } from '../../db/media/imports';
import { ffmpegHere, testFfmpeg } from '../../testing/processes/ffmpeg-here';
import { MediaStore } from '../media/media-store';
import { checkDeck } from '../decks/deck-converters';
import { runImport } from '../work/pipeline';
import { makeOldWordDoc, makeProtectedDocx, makeTestDocx } from '../testing/make-docx';
import { makeZip } from '../testing/zip-writer';

/*
 * The USB stick from somebody's cousin (alpha.31): files cut short, damaged, badly named, made to fill the disk, or gone
 * while they are read. Each ends as the right thing or as words a volunteer can act on, never the system's own, and
 * leaves nothing behind in the temporary folder or the media folder. The window's side of it, the hall's picture
 * watched meanwhile, is tests/e2e/hard/hard-files.strict.ts.
 */

const dir = mkdtempSync(join(tmpdir(), 'drashti-hostile-'));
afterAll(() => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
const libraries: Db[] = [];
// Closed as its test ends: Windows removes no folder with an open file in it.
afterEach(() => {
  for (const db of libraries.splice(0)) db.close();
});
const ffmpeg = testFfmpeg();

const SONG = '[Verse 1]\nPlaceholder line\n';
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

/** The system's and the readers' own words, which mean nothing to the person reading them. */
const JARGON =
  /\bE(?:NOENT|IO|ACCES|PERM|LOOP|EXIST|ISDIR|NOTDIR|NAMETOOLONG|INVAL|NOSPC|BADF|NXIO)\b|ERR_|Error:|undefined|null byte|out of range|call stack|at character|central directory|\/temp\/|drashti-bundle/u;
/** What to do about it, in one of the ways Drashti says it. */
const ADVICE = /again|copy |choose |save |import the|make sure|unpack|left closed|was skipped|was left out/iu;

let worlds = 0;
function world(options: { ffmpeg?: boolean } = {}) {
  const at = join(dir, String(++worlds));
  const [stick, mediaDir, temp] = ['stick', 'Media', 'temp'].map((name) => join(at, name)) as [
    string,
    string,
    string,
  ];
  for (const folder of [stick, mediaDir, temp]) mkdirSync(folder, { recursive: true });
  const db = openDatabase(join(at, 'drashti.sqlite'));
  libraries.push(db);
  const media = new MediaStore(db, {
    dir: mediaDir,
    freeBytes: () => 1024 ** 4,
    ...(options.ffmpeg ? { readInfo: (file: string) => readInfo(ffmpeg, file) } : {}),
  });
  const logged: string[] = [];
  return {
    stick,
    count: (table: 'arrangements') =>
      (db.prepare(`SELECT count(*) AS n FROM ${table}`).get() as { n: number }).n,
    /** Every slide's elements as they are kept. */
    words: () => JSON.stringify(db.prepare('SELECT props FROM elements').all()),
    /** The lines for Drashti's log. */
    logged,
    put(name: string, bytes: string | Buffer): string {
      const path = join(stick, name);
      writeFileSync(path, bytes);
      return path;
    },
    /** Bring these in; the report's items. `importing` runs as the first file begins. */
    async bring(paths: string[], importing?: () => void, more: { signal?: AbortSignal } = {}) {
      const runId = randomUUID();
      let told = false;
      const run = await runImport({
        db,
        media,
        runId,
        paths,
        options: {},
        tempDir: temp,
        progressEveryMs: 0,
        converters: false,
        log: (line) => logged.push(line),
        // Drawn by the main process, in a window: not here.
        drawPdf: () => Promise.resolve({ ok: false, message: 'Try again.' }),
        quickLookPictures: () => Promise.resolve({ ok: false, message: 'Try again.' }),
        ...more,
        isCancelled: () => more.signal?.aborted ?? false,
        onProgress: (p: ImportProgress) => {
          if (p.phase !== 'importing' || told) return;
          told = true;
          importing?.();
        },
      });
      const items = new ImportRepo(db).report(runId)?.items ?? [];
      expect(readdirSync(temp), 'left behind in the temporary folder').toEqual([]);
      expect(
        readdirSync(mediaDir).filter((name) => name.startsWith('.importing')),
        'left behind in the media folder',
      ).toEqual([]);
      return { run, items };
    },
  };
}

/** Everything the report says of a file, each line plain and saying what to do. */
function expectPlain(items: ImportItemReport[]): void {
  for (const item of items) {
    const lines = [item.message, ...item.issues.map((i) => i.message)].filter((l) => l !== null);
    for (const line of lines) expect(line, `${item.sourcePath}: the system's own words`).not.toMatch(JARGON);
    if (item.outcome === 'failed')
      expect(lines.join(' '), `${item.sourcePath}: nothing to do`).toMatch(ADVICE);
  }
}
const said = (items: ImportItemReport[]) => items.map((i) => `${i.outcome}: ${i.message ?? ''}`);

describe('a stick pulled out, or files gone while they are read', () => {
  it.each([
    ['song.txt', SONG],
    ['song.docx', makeTestDocx(['Placeholder line'])],
    ['picture.png', PNG],
    ['clip.mp4', PNG],
    ['song.pro6', 'x'],
    ['song.pro', 'x'],
    ['songs.probundle', 'x'],
    ['book.json', '{}'],
    ['talk.key', 'x'],
    ['talk.pptx', 'x'],
    ['kirtan.drashti-kirtans', 'x'],
  ])('%s: says so, with what to do', async (name, bytes) => {
    const w = world();
    const path = w.put(name, bytes);
    const { items } = await w.bring([path], () => {
      unlinkSync(path);
    });
    expect(items).toHaveLength(1);
    expect(items[0]?.outcome).toBe('failed');
    expectPlain(items);
  });

  it.each(['pptx', 'ppt', 'key'] as const)(
    'a .%s gone as its slides are read is not called damaged',
    async (kind) => {
      const check = await checkDeck(kind, join(dir, `gone.${kind}`));
      expect(check).toEqual({
        ok: false,
        message: 'It is no longer there (was a drive taken out?): check the drive, then try again.',
      });
    },
  );

  it.skipIf(process.platform === 'win32' || process.getuid?.() === 0)(
    'a folder or a file Drashti may not open is said, never passed over in silence',
    async () => {
      const w = world();
      const locked = join(w.stick, 'locked');
      mkdirSync(locked);
      const file = w.put('song.txt', SONG);
      chmodSync(locked, 0);
      chmodSync(file, 0);
      try {
        for (const paths of [[locked], [w.stick], [file]]) {
          const { items } = await w.bring(paths);
          expect(said(items).join('\n')).toMatch(/does not let Drashti open it/u);
          expectPlain(items);
        }
      } finally {
        chmodSync(locked, 0o700);
      }
    },
  );

  it.skipIf(process.platform === 'win32')('links that lead nowhere, or to themselves', async () => {
    const w = world();
    const self = join(w.stick, 'self.txt');
    symlinkSync(self, self);
    symlinkSync(join(w.stick, 'gone.png'), join(w.stick, 'picture.png'));
    const chosen = await w.bring([self]);
    expect(said(chosen.items)).toEqual(['failed: It is a link that leads nowhere: choose the file itself.']);
    const folder = await w.bring([w.stick]);
    expect(folder.items.map((i) => i.outcome)).toEqual(['skipped', 'skipped']);
    expectPlain(folder.items);
  });

  it('a folder with nothing in it says there was nothing', async () => {
    const w = world();
    expect((await w.bring([w.stick])).run.message).toBe(
      'There was nothing to bring in: no files were found there.',
    );
  });
});

describe('bundles made badly, or to do harm', () => {
  const song = { name: 'song.txt', data: Buffer.from(SONG) };

  it('a bundle within a bundle is not opened, however many there are', async () => {
    const w = world();
    let bundle = makeZip([song]);
    for (let depth = 0; depth < 4; depth++)
      bundle = makeZip(
        Array.from({ length: 5 }, (_, i) => ({
          name: `${String(i)}.probundle`,
          data: bundle,
          deflate: true,
        })),
      );
    const { items } = await w.bring([w.put('nest.probundle', bundle)]);
    expect(items).toHaveLength(5);
    expect(items.every((i) => i.outcome === 'failed')).toBe(true);
    expectPlain(items);
  });

  it('one that would grow to fill the disk is left closed', async () => {
    const w = world();
    const zip = makeZip([{ name: 'zeros.mov', data: Buffer.alloc(1000), deflate: true }]);
    // The size its list gives, as a real one of that size would.
    zip.writeUInt32LE(0xf0000000, zip.lastIndexOf(Buffer.from('504b0102', 'hex')) + 24);
    const path = w.put('huge.probundle', zip);
    const { items } = await w.bring([path]);
    expect(said(items)).toEqual([
      'failed: Could not open the bundle. It would grow to 3.8 GB when opened, which no real one does, so it was left closed.',
    ]);
  });

  it('an odd name inside costs that one file its name, never the rest', async () => {
    const w = world();
    const other = { name: 'other.txt', data: Buffer.from('[Verse 1]\nAnother line\n') };
    const third = { name: `${'a'.repeat(300)}.txt`, data: Buffer.from('[Verse 1]\nA third line\n') };
    const path = w.put('odd.probundle', makeZip([{ ...song, name: 'nul\0name.txt' }, third, other]));
    const { items } = await w.bring([path]);
    expect(items.map((i) => i.outcome)).toEqual(['imported', 'imported', 'imported']);
    // A file and a folder of one name: the file is kept, what is in the folder is named as left out.
    const clash = await w.bring([
      w.put('clash.probundle', makeZip([{ ...song, name: 'x' }, { ...song, name: 'x/song.txt' }, other])),
    ]);
    expect(clash.items.at(-1)?.issues[0]?.message).toBe('x/song.txt: something beside it has the same name.');
    expectPlain(clash.items);
  });

  it.each([
    ['their letters’ case', 'Song.txt', 'song.txt'],
    ['how an accent is written', 'śrī.txt'.normalize('NFC'), 'śrī.txt'.normalize('NFD')],
    // 254 letters each: no room for a number after it.
    ['nothing, and as long as a name may be', `${'a'.repeat(250)}.txt`, `${'a'.repeat(250)}.txt`],
    ['a letter the drive folds and we do not', 'straße.txt', 'STRASSE.txt'],
  ])('two names alike but for %s: neither is written over the other', async (_, one, two) => {
    const w = world();
    const path = w.put(
      'twins.probundle',
      makeZip([
        { ...song, name: one },
        { name: two, data: Buffer.from('[Verse 1]\nAnother line\n') },
      ]),
    );
    const { items } = await w.bring([path]);
    // Both came in, or the report names the one that did not.
    const [first, second] = items;
    expect(first?.outcome).toBe('imported');
    if (second?.outcome !== 'imported')
      expect(second?.issues[0]?.message).toBe(`${two}: something beside it has the same name.`);
    if (two !== 'STRASSE.txt') expect(second?.outcome).toBe('imported');
  });

  it('a file named as the folder itself is written nowhere, not beside it either', async () => {
    const w = world();
    const { items } = await w.bring([
      w.put('dot.probundle', makeZip(['.', '.', './.'].map((name) => ({ ...song, name })))),
    ]);
    // world.bring looks for what is left in the temporary folder.
    expect(items[0]?.issues.map((i) => i.message)).toEqual([
      '.: its path would leave the archive folder.',
      '.: its path would leave the archive folder.',
      './.: its path would leave the archive folder.',
    ]);
  });

  it('the log says what was wrong, never a name from inside', async () => {
    const w = world();
    const zip = makeZip([{ ...song, name: 'Placeholder secret.txt' }]);
    zip.writeUInt32LE(0, 0);
    const { items } = await w.bring([w.put('broken.probundle', zip)]);
    expect(items[0]?.outcome).toBe('failed');
    expect(w.logged.join('\n')).toMatch(/An entry is broken/u);
    expect(w.logged.join('\n')).not.toMatch(/secret|stick/u);
  });

  it('nothing leaves its folder', async () => {
    const w = world();
    const names = [
      '../../escaped.txt',
      '/escaped.txt',
      'C:\\escaped.txt',
      'in/../../escaped.txt',
      '..\\escaped.txt',
    ];
    const path = w.put('escape.probundle', makeZip(names.map((name) => ({ ...song, name }))));
    const { items } = await w.bring([path]);
    expect(items[0]?.issues).toHaveLength(names.length);
    expect(existsSync(join(w.stick, '..', 'escaped.txt')) || existsSync(join(dir, 'escaped.txt'))).toBe(
      false,
    );
  });

  it('a link inside is never followed: a file sent through it does not land where it leads', async () => {
    const w = world();
    const outside = join(w.stick, '..', 'outside');
    mkdirSync(outside);
    const path = w.put(
      'linked.probundle',
      makeZip([
        { name: 'away', data: outside, unixMode: 0o120777 },
        { ...song, name: 'away/escaped.txt' },
        { name: 'secret.txt', data: join(outside, 'secret'), unixMode: 0o120777 },
        { ...song, name: 'good.txt' },
      ]),
    );
    writeFileSync(join(outside, 'secret'), 'Words from outside');
    const { items } = await w.bring([path]);
    expect(readdirSync(outside)).toEqual(['secret']);
    expect(w.words()).not.toContain('Words from outside');
    expect(items.find((i) => i.sourcePath.endsWith('good.txt'))?.outcome).toBe('imported');
  });

  it('Cancel stops one in the middle of its unpacking', async () => {
    const w = world();
    const files = Array.from({ length: 300 }, (_, i) => ({ ...song, name: `${String(i)}.txt` }));
    const stop = new AbortController();
    const { run, items } = await w.bring(
      [w.put('many.probundle', makeZip(files))],
      () => {
        stop.abort();
      },
      { signal: stop.signal },
    );
    expect(run.status).toBe('cancelled');
    expect(items).toEqual([]);
  });
});

describe('a file under another kind’s name', () => {
  it('a picture named as a song is refused, never made into slides of signs', async () => {
    const w = world();
    const { items } = await w.bring([
      w.put('picture.txt', PNG),
      w.put('filled.txt', Buffer.concat([Buffer.from(SONG), Buffer.alloc(5000)])),
      // Words as Windows’ Notepad saves them as “Unicode”: whole words, though every other byte is nothing.
      w.put('notepad.txt', Buffer.from(`\uFEFF${SONG}`, 'utf16le')),
      w.put('no mark.txt', Buffer.from(SONG, 'utf16le')),
      // Some old programs end a text file with a zero or a few: the song without them.
      w.put('ended.txt', `${SONG}\0`),
      w.put('ended by four.txt', `${SONG}\0\0\0\0`),
      w.put('ended wide.txt', Buffer.from(`\uFEFF${SONG}\0`, 'utf16le')),
      w.put('ended by five.txt', `${SONG}\0\0\0\0\0`),
    ]);
    expect(Object.fromEntries(items.map((i) => [i.name, i.outcome]))).toMatchObject({
      'picture.txt': 'failed',
      'filled.txt': 'failed',
      notepad: 'imported',
      'no mark': 'imported',
      ended: 'imported',
      'ended by four': 'imported',
      'ended wide': 'imported',
      'ended by five.txt': 'failed',
    });
    expect(w.words()).toContain('Placeholder line');
    expect(w.words()).not.toContain('u0000');
    expectPlain(items);
  });

  it.each([
    ['broken', '<p:presentation x=1>'],
    ['nested 20,000 deep', `${'<a>'.repeat(20_000)}${'</a>'.repeat(20_000)}`],
  ])('a deck with a part %s says so without the reader’s own words', async (_how, data) => {
    const w = world();
    const slides = ['ppt/presentation.xml', 'ppt/_rels/presentation.xml.rels', 'ppt/slides/slide1.xml'];
    const { items } = await w.bring([
      w.put('talk.pptx', makeZip(slides.map((name) => ({ name, data, deflate: true })))),
      w.put('song.docx', makeZip([{ name: 'word/document.xml', data, deflate: true }])),
      w.put('song.pro6', data),
    ]);
    expect(items).toHaveLength(3);
    expect(items.filter((i) => i.outcome === 'imported')).toEqual([]);
    expectPlain(items);
  });

  it('a whole book of verses says what was left out once, and calls no verse without text that had some', async () => {
    const w = world();
    const verses = (n: number, words: string) =>
      Array.from({ length: n }, (_, i) => `[Verse ${String(i % 2500)}]\n${words}\n`).join('\n');
    const { items } = await w.bring([
      w.put('book.txt', verses(3000, 'Placeholder line')),
      w.put('headings.txt', `${verses(2500, '')}\n[Chorus]\nPlaceholder line\n`),
    ]);
    expect(items[0]?.issues.map((i) => i.message)).toEqual([
      'Only the first 2,000 slides were imported; 1000 more were left out.',
    ]);
    const headings = items[1]?.issues.map((i) => i.message) ?? [];
    expect(headings).toHaveLength(21);
    expect(headings.at(-1)).toBe('2,480 more groups have no text, so they were left out.');
    // Verses 0 to 499 come twice past the limit: that is no repeat of the ones that came in.
    expect(w.count('arrangements')).toBe(0);
  });

  it('an empty text file, and a picture that is none, say what to do next', async () => {
    const w = world({ ffmpeg: true });
    const { items } = await w.bring([w.put('empty.txt', ''), w.put('words.png', 'placeholder words')]);
    expect(said(items)).toEqual([
      'failed: The file has no text to make slides from. If its words should be there, copy it again, then import it again.',
      'failed: words.png is not a picture Drashti can read: what is inside it is not a picture (it may be damaged, or another kind of file with a picture’s name). Copy it again, or save it as a JPEG or PNG, then import that.',
    ]);
  });

  it('a deck damaged inside is told in our words, not the unpacker’s', async () => {
    const w = world();
    const deck = makeZip([{ name: 'ppt/presentation.xml', data: 'placeholder '.repeat(50), deflate: true }]);
    // The first packed byte after its header: a kind of block there is not.
    deck[30 + 'ppt/presentation.xml'.length] = 0xff;
    const { items } = await w.bring([w.put('deck.pptx', deck)]);
    expect(said(items)).toEqual([
      'failed: This file looks damaged (a part of it is not whole). If it opens in PowerPoint, save it again there (or save it as PDF) and import that.',
    ]);
  });

  it('a deck locked with a password, or an old one with a new name, is not called damaged', async () => {
    const w = world();
    // Office saves every locked document the same way: only what is inside it differs.
    const { items } = await w.bring([
      w.put('locked.pptx', makeProtectedDocx()),
      w.put('old.pptx', makeOldWordDoc()),
    ]);
    expect(said(items)).toEqual([
      'failed: This PowerPoint file is protected with a password. Open it in PowerPoint, take the password off (File › Info › Protect Presentation), save it, and import it again.',
      'failed: This is an old PowerPoint file with a .pptx name. Open it in PowerPoint and save it as a PowerPoint Presentation (.pptx), then import that.',
    ]);
  });

  it('a Keynote deck locked with a password says so', async () => {
    const w = world();
    // Keynote keeps the zip and scrambles what is in it, with these two beside: a check of the password, and its hint.
    const { items } = await w.bring([
      w.put(
        'locked.key',
        makeZip([
          { name: '.iwpv2', data: Buffer.alloc(100, 7) },
          { name: '.iwph', data: 'Placeholder hint' },
          { name: 'Index/Document.iwa', data: Buffer.alloc(400, 9) },
        ]),
      ),
    ]);
    expect(said(items)).toEqual([
      'failed: This Keynote file is protected with a password. Open it in Keynote, take the password off (File › Change Password), save it, and import it again.',
    ]);
  });

  it('a name that means something to the computer’s language is still said', async () => {
    const w = world();
    const names = ['constructor', 'x.constructor', 'x.__proto__', 'toString', 'x.valueOf'];
    const { items } = await w.bring(names.map((name) => w.put(name, 'placeholder')));
    expect(items.map((i) => [i.name, i.outcome])).toEqual(names.map((name) => [name, 'unsupported']));
    expectPlain(items);
  });

  it('a list of sounds, and captions alone, say how they come in', async () => {
    const w = world();
    const { items } = await w.bring(
      ['list.m3u', 'list.m3u8', 'words.srt', 'words.vtt'].map((name) => w.put(name, 'Placeholder')),
    );
    const how = (name: string) => items.find((i) => i.name === name)?.message;
    expect(how('list.m3u')).toContain('in Audio, choose + › Import');
    expect(how('list.m3u8')).toBe(how('list.m3u'));
    expect(how('words.srt')).toContain('give both the same name');
    expect(how('words.vtt')).toBe(how('words.srt'));
  });

  it.each([
    ['show.ppsx', 'save it as a PowerPoint Presentation (.pptx)'],
    ['old show.pps', 'save it as a PowerPoint Presentation (.pptx)'],
    ['template.potx', 'save it as a PowerPoint Presentation (.pptx)'],
    ['macros.pptm', 'save it as a PowerPoint Presentation (.pptx)'],
    ['songs.zip', 'Unpack it first'],
    ['songs.rar', 'Unpack it first'],
    ['Gujarati.ttf', 'install it on this computer'],
    ['drashti.sqlite', 'File › Restore Library…'],
  ])('%s, which Drashti does not read, says what to do with it', async (name, how) => {
    const w = world();
    const { items } = await w.bring([w.put(name, '{}')]);
    expect(items).toMatchObject([{ outcome: 'unsupported', name }]);
    expect(items[0]?.message).toContain(how);
  });
});

describe.skipIf(!ffmpegHere(ffmpeg))('a copy to the stick that stopped part-way', () => {
  it.each(['clip.mp4', 'clip.mov', 'song.mp3', 'picture.jpg', 'picture.png'])(
    '%s with nothing in it is refused',
    async (name) => {
      const w = world({ ffmpeg: true });
      const { items } = await w.bring([w.put(name, '')]);
      expect(items[0]?.outcome).toBe('failed');
      expectPlain(items);
    },
  );

  it('a video or picture cut short comes in with a warning', async () => {
    const w = world({ ffmpeg: true });
    // A movie whose box of what it holds was still to come, as an editor writes it at the end; a picture cut in half.
    const ftyp = Buffer.from('00000014667479707174202000000200717420200000', 'hex').subarray(0, 20);
    const mdat = Buffer.concat([Buffer.from('00100000', 'hex'), Buffer.from('mdat'), Buffer.alloc(4000, 7)]);
    const movie = w.put('clip.mov', Buffer.concat([ftyp, mdat]));
    const { items } = await w.bring([movie, w.put('picture.png', PNG.subarray(0, 45))]);
    expect(items.map((i) => [i.name, i.issues.map((x) => x.code)])).toEqual([
      ['clip.mov', ['not-whole']],
      ['picture.png', ['not-whole']],
    ]);
    expectPlain(items);
    // The whole picture says nothing.
    expect((await w.bring([w.put('whole.png', PNG)])).items[0]?.issues).toEqual([]);
  });
});
