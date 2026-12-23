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
import { afterAll, describe, expect, it } from 'vitest';
import type { ImportItemReport, ImportProgress } from '../../shared/import';
import { readInfo } from '../convert/read-info';
import { openDatabase } from '../db/database';
import { ImportRepo } from '../db/imports';
import { ffmpegHere, testFfmpeg } from '../testing/ffmpeg-here';
import { MediaStore } from './media-store';
import { runImport } from './pipeline';
import { makeTestDocx } from './testing/make-docx';
import { makeZip } from './testing/zip-writer';

/*
 * The USB stick from somebody's cousin (alpha.31): files cut short, damaged, badly named, made to fill the disk, or gone
 * while they are read. Each ends as the right thing or as words a volunteer can act on, never the system's own, and
 * leaves nothing behind in the temporary folder or the media folder. The window's side of it, the hall's picture
 * watched meanwhile, is tests/e2e/a31-hard-files.strict.ts.
 */

const dir = mkdtempSync(join(tmpdir(), 'drashti-hostile-'));
afterAll(() => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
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
  const media = new MediaStore(db, {
    dir: mediaDir,
    freeBytes: () => 1024 ** 4,
    ...(options.ffmpeg ? { readInfo: (file: string) => readInfo(ffmpeg, file) } : {}),
  });
  return {
    stick,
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
    expect(clash.items.at(-1)?.issues[0]?.message).toBe('x/song.txt: a folder beside it has the same name.');
    expectPlain(clash.items);
  });

  it('two names alike but for their letters’ case are two songs', async () => {
    const w = world();
    const path = w.put(
      'case.probundle',
      makeZip([
        { ...song, name: 'Song.txt' },
        { name: 'song.txt', data: Buffer.from('[Verse 1]\nAnother line\n') },
      ]),
    );
    const { items } = await w.bring([path]);
    expect(items.map((i) => i.outcome)).toEqual(['imported', 'imported']);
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
