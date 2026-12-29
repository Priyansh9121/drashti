import type * as ChildProcesses from 'node:child_process';
import { EventEmitter } from 'node:events';
import type * as Fs from 'node:fs';
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import type * as FsPromises from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AccessStore, type StoredAccess } from '../access/store';
import { copyRequests } from '../convert/edit/video-copy-files';
import { bakedPresentation } from '../import/deck/deck-import';
import { OfficeCopies } from '../import/deck/leftovers';
import { makeTestPdf } from '../import/testing/make-pdf';
import type { MediaWant } from '../../shared/nodes/nodes';
import { writePdfCopy } from '../library/pdf/pdf-copy-file';
import { PdfCopyHistory } from '../library/pdf/pdf-copy-history';
import { publishDownload } from '../links/link-publication';
import { PreviewMaker } from '../network/pictures/previews';
import { RenditionMaker } from '../network/pictures/renditions';
import { MediaCache } from '../node-mode/media-cache';
import { NodeStore } from '../node-mode/node-state';
import { SabhaFlowStore } from '../sabha-flow/sabha-flow-store';
import { Leftovers } from '../system/leftovers';

/*
 * A Windows PC's antivirus reads each file just written, and for that moment refuses to have it moved into its place
 * (state-file.ts, LOCK_WAITS_MS). What an operator asked for then came to nothing (alpha.33): a Sabha flow chosen, a deck
 * with its animations, a PDF saved over the one before. The disk is a real folder; only the refusals are made up, and the
 * waits are counted, never waited.
 */
const HELD = ['EBUSY', 'EPERM', 'EACCES'];
const trouble = vi.hoisted(() => ({
  /** What the next moves are answered, one a try, before one works. */
  next: [] as string[],
  /** Those of them Main's own thread stood still for. */
  still: 0,
  /** What is done as a wait off Main's thread begins. */
  meanwhile: null as (() => void) | null,
  /** What removing a file of this name is answered: once for each code. */
  removals: new Map<string, string[]>(),
  waits: [] as number[],
  kept(path: unknown): Error | null {
    const code = this.removals.get(String(path))?.shift();
    return code ? Object.assign(new Error(`${code}: placeholder answer`), { code }) : null;
  },
  refused(): Error | null {
    const code = this.next.shift();
    return code ? Object.assign(new Error(`${code}: placeholder answer`), { code }) : null;
  },
}));
vi.mock('node:fs', async (importOriginal) => {
  const real = await importOriginal<typeof Fs>();
  return {
    ...real,
    renameSync: (...args: Parameters<typeof Fs.renameSync>) => {
      const error = trouble.refused();
      if (error) throw error;
      real.renameSync(...args);
    },
    rmSync: (...args: Parameters<typeof Fs.rmSync>) => {
      const error = trouble.kept(args[0]);
      if (error) throw error;
      real.rmSync(...args);
    },
  };
});
vi.mock('node:fs/promises', async (importOriginal) => {
  const real = await importOriginal<typeof FsPromises>();
  return {
    ...real,
    rename: async (...args: Parameters<typeof FsPromises.rename>) => {
      const error = trouble.refused();
      if (error) throw error;
      await real.rename(...args);
    },
    rm: async (...args: Parameters<typeof FsPromises.rm>) => {
      const error = trouble.kept(args[0]);
      if (error) throw error;
      await real.rm(...args);
    },
    unlink: async (path: string) => {
      const error = trouble.kept(path);
      if (error) throw error;
      await real.unlink(path);
    },
  };
});
/** FFmpeg: it writes what it is asked for and ends, a turn later. */
vi.mock('node:child_process', async (importOriginal) => ({
  ...(await importOriginal<typeof ChildProcesses>()),
  spawn: (_file: string, args: string[]) => {
    const child = new EventEmitter();
    setImmediate(() => {
      writeFileSync(args.at(-1) ?? '', 'placeholder picture');
      child.emit('exit', 0);
    });
    return child;
  },
}));
vi.mock('node:timers/promises', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  setTimeout: (ms: number) => {
    trouble.waits.push(ms);
    trouble.meanwhile?.();
    trouble.meanwhile = null;
    return Promise.resolve();
  },
}));

const platform = Object.getOwnPropertyDescriptor(process, 'platform');
let dir = '';
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'drashti-moves-held-'));
  trouble.next = [];
  trouble.removals.clear();
  trouble.waits = [];
  trouble.still = 0;
  trouble.meanwhile = null;
  vi.spyOn(Atomics, 'wait').mockImplementation((...args: Parameters<typeof Atomics.wait>) => {
    trouble.waits.push(args[3] ?? Infinity);
    trouble.still++;
    return 'timed-out';
  });
  Object.defineProperty(process, 'platform', { ...platform, value: 'win32' });
});
afterEach(() => {
  vi.restoreAllMocks();
  if (platform) Object.defineProperty(process, 'platform', platform);
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

const ACCESS: StoredAccess = {
  v: 1,
  gmail: 'placeholder@example.org',
  grantId: 'a'.repeat(32),
  secret: 'b'.repeat(64),
  computerId: 'c'.repeat(64),
  owner: false,
  since: 1,
  lastAt: 0,
  activity: { minutes: 0, shows: 0, streams: 0, recordings: 0, imports: 0 },
};

const pdf = (text: string) => makeTestPdf([{ width: 240, height: 160, color: [20, 40, 80], text }]);

describe('on Windows, a file held for a moment as it is moved into its place', () => {
  it('a Sabha flow chosen is kept', async () => {
    const source = join(dir, 'Placeholder order.pdf');
    writeFileSync(source, '%PDF-1.7 placeholder');
    const store = new SabhaFlowStore({
      dir: join(dir, 'sabha-flow'),
      draw: (_pdf, outDir) => {
        const file = join(outDir, 'page-0001.png');
        writeFileSync(file, 'placeholder page');
        return Promise.resolve({
          ok: true,
          width: 1414,
          height: 2000,
          pages: [{ index: 0, file, notes: '' }],
          total: 1,
          failed: [],
        });
      },
      changed: () => undefined,
      log: () => undefined,
    });
    trouble.next = [...HELD];
    expect(await store.choose(source)).toMatchObject({ ok: true });
    expect(trouble.waits).toEqual([25, 50, 100]);
  });

  it('a deck with its animations comes in', async () => {
    const picture = join(dir, 'page-1.png');
    writeFileSync(picture, 'placeholder page');
    const slide = { hidden: false, notes: 'Placeholder notes', deck: null, media: [], transition: null };
    const baked = {
      deck: { slides: [slide] },
      deckFile: join(dir, 'Placeholder.pptx'),
      plan: { slides: [] },
      cuts: { slides: [], offSlides: [], offsets: [] },
      files: [],
      movie: { width: 1920, height: 1080 },
      choice: { moving: new Set(), leadIns: new Set() },
    } as unknown as Parameters<typeof bakedPresentation>[2];
    trouble.next = [...HELD];
    const made = await bakedPresentation(
      'Placeholder.pptx',
      join(dir, 'Placeholder.pptx'),
      baked,
      dir,
      null,
      dir,
      new Map([[0, picture]]),
    );
    expect(made.media.map((m) => existsSync(m.originalPath))).toEqual([true]);
    expect(trouble.waits).toEqual([25, 50, 100]);
  });

  it('a PDF saved over the one before is the new one', async () => {
    const mediaDir = join(dir, 'Media');
    mkdirSync(mediaDir);
    const outputPath = join(dir, 'Placeholder.pdf');
    writeFileSync(outputPath, pdf('Placeholder before'));
    const bytes = pdf('Placeholder after');
    trouble.next = [...HELD];
    await writePdfCopy({ bytes, outputPath, mediaDir, protectedSources: [] });
    expect(readFileSync(outputPath).equals(bytes)).toBe(true);
    expect(trouble.waits).toEqual([25, 50, 100]);
  });

  it('Undo takes the PDF saved away', async () => {
    const file = join(dir, 'Placeholder.pdf');
    const bytes = pdf('Placeholder saved');
    writeFileSync(file, bytes);
    const history = new PdfCopyHistory();
    const hash = createHash('sha256').update(bytes).digest('hex');
    const id = await history.keep(file, { identity: lstatSync(file, { bigint: true }), hash });
    trouble.next = [...HELD];
    expect(await history.show(id, false)).toBe(true);
    expect(existsSync(file)).toBe(false);
  });

  it('a phone gets its picture', async () => {
    const path = join(dir, 'Placeholder.heic');
    writeFileSync(path, 'placeholder picture');
    const maker = new RenditionMaker(join(dir, 'made'), null, {
      run: (args) => {
        writeFileSync(args.at(-1) ?? '', 'placeholder step');
        return Promise.resolve(true);
      },
      freeBytes: () => Promise.resolve(null),
    });
    trouble.next = [...HELD];
    expect(await maker.get('m1', { path, kind: 'image' }, 400)).toMatchObject({ original: false });
  });

  it('a node keeps the list of its copies: without it, all are copied again after a restart', async () => {
    const sha256 = 'd'.repeat(64);
    writeFileSync(join(dir, `${sha256}.mp4`), 'film');
    const saved = { files: { [sha256]: { ext: 'mp4', bytes: 4, wantedAt: 0 } }, ids: {} };
    writeFileSync(join(dir, 'index.json'), JSON.stringify(saved));
    const said: string[] = [];
    const cache = new MediaCache({
      dir,
      open: () => Promise.reject(new Error('placeholder: Main is away')),
      online: () => false,
      inUse: () => [],
      changed: () => undefined,
      log: (_level, message) => said.push(message),
      freeBytes: () => 1024 ** 4,
    });
    cache.setWanted([{ id: 'film', sha256, bytes: 4, ext: 'mp4' }]);
    trouble.next = [...HELD];
    await cache.close();
    expect(said).toEqual([]);
    expect(readFileSync(join(dir, 'index.json'), 'utf8')).toContain('"film"');
  });

  it('the videos’ smaller copies asked for are remembered', () => {
    const requests = copyRequests(join(dir, 'video-proxies.json'));
    trouble.next = [...HELD];
    requests.save(['m1']);
    expect(requests.load()).toEqual(['m1']);
  });

  it('a deck’s copy in PowerPoint’s folder is written down', () => {
    const copies = new OfficeCopies(join(dir, 'office-copies.json'));
    trouble.next = [...HELD];
    copies.add(join(dir, 'convert-1'));
    expect(copies.list()).toEqual([join(dir, 'convert-1')]);
  });

  it('a program started is written down, to be stopped after a crash', async () => {
    const said: string[] = [];
    const leftovers = new Leftovers({
      file: join(dir, 'started-programs.json'),
      facts: () => Promise.resolve(new Map([[7, { startedAt: 1, path: 'C:\\ffmpeg.exe' }]])),
      log: (_level, message) => said.push(message),
    });
    trouble.next = ['EPERM'];
    await leftovers.started(7, 'conversion');
    expect(leftovers.entries().map((e) => e.pid)).toEqual([7]);
    expect(said).toEqual([]);
  });

  it('what is kept every few seconds of a show never has Main stand still for it, so Next answers', async () => {
    const said: string[] = [];
    const store = new AccessStore(dir, (error) => said.push(error.message));
    store.save(ACCESS);
    trouble.next = [...HELD];
    store.nextAt(5000);
    await store.settled();
    expect(new AccessStore(dir).read()).toMatchObject({ status: 'ok', value: { lastAt: 5000 } });

    const leftovers = new Leftovers({
      file: join(dir, 'started-programs.json'),
      facts: () => Promise.resolve(new Map([[7, { startedAt: 1, path: 'C:\\ffmpeg.exe' }]])),
      log: (_level, message) => said.push(message),
    });
    trouble.next = [...HELD];
    await leftovers.started(7, 'conversion');
    await leftovers.settled();
    expect(readFileSync(join(dir, 'started-programs.json'), 'utf8')).toContain('"pid":7');
    expect(said).toEqual([]);
    expect(trouble.waits).toEqual([25, 50, 100, 25, 50, 100]);
    expect(trouble.still).toBe(0);
  });

  it('what is saved at once while an earlier save waits for the file is never written over by it', async () => {
    const store = new AccessStore(dir, () => undefined);
    store.save(ACCESS);
    store.nextAt(5000);
    // Refused, and the new way in is saved in that very moment.
    trouble.meanwhile = () => {
      store.save({ ...ACCESS, lastAt: 9000 });
    };
    trouble.next = ['EBUSY'];
    await store.settled();
    expect(new AccessStore(dir).read()).toMatchObject({ status: 'ok', value: { lastAt: 9000 } });
  });

  it('a thumbnail is made for a phone', async () => {
    const maker = new PreviewMaker(dir, 'placeholder-ffmpeg');
    trouble.next = [...HELD];
    expect(await maker.get('m1', { path: join(dir, 'Placeholder.png'), kind: 'image' })).not.toBeNull();
  });
});

describe('on Windows, a file held as it is taken away', () => {
  it('a thumbnail that cannot be made leaves the next phone’s to be made (nothing thrown in the network worker)', async () => {
    const maker = new PreviewMaker(dir, 'placeholder-ffmpeg');
    trouble.next = Array.from({ length: 4 }, () => 'EPERM');
    trouble.removals.set(join(dir, 'm1-320.jpg.part.jpg'), ['EPERM']);
    expect(await maker.get('m1', { path: join(dir, 'Placeholder.png'), kind: 'image' })).toBeNull();
    expect(await maker.get('m2', { path: join(dir, 'Placeholder.png'), kind: 'image' })).not.toBeNull();
  });

  it('a download just finished is saved, its working copy gone once a scanner lets it go', async () => {
    const work = join(realpathSync(dir), 'download.mp4');
    writeFileSync(work, 'placeholder film');
    trouble.removals.set(work, [...HELD, ...HELD]);
    const saved = await publishDownload(work, join(dir, 'Placeholder.mp4'));
    expect(await saved.current()).toBe(true);
    expect(existsSync(work)).toBe(false);
  });

  it('an old copy on a node stays, and the files Main wants now are copied all the same', async () => {
    const asked: string[] = [];
    const sha256 = 'a'.repeat(64);
    const old = join(dir, `${sha256}.mp4`);
    writeFileSync(old, 'old');
    writeFileSync(
      join(dir, 'index.json'),
      JSON.stringify({ files: { [sha256]: { ext: 'mp4', bytes: 3, wantedAt: 0 } }, ids: {} }),
    );
    const cache = new MediaCache({
      dir,
      open: (id) => {
        asked.push(id);
        return Promise.reject(new Error('placeholder: Main is away'));
      },
      online: () => true,
      inUse: () => [],
      changed: () => undefined,
      log: () => undefined,
      freeBytes: () => 1024 ** 4,
    });
    const want: MediaWant = { id: 'new', sha256: 'b'.repeat(64), bytes: 5, ext: 'jpg' };
    trouble.removals.set(old, ['EBUSY']);
    cache.setWanted([want]);
    await vi.waitFor(() => expect(asked).toEqual(['new']));
    expect(existsSync(old)).toBe(true);
    // Let go meanwhile: it goes the next time Main says what it wants.
    cache.setWanted([want]);
    expect(existsSync(old)).toBe(false);
  });

  it('a node never counts a copy as here once its file is gone, though the picture made of it is still held', () => {
    const sha256 = 'c'.repeat(64);
    const old = join(dir, `${sha256}.mp4`);
    writeFileSync(old, 'old');
    writeFileSync(
      join(dir, 'index.json'),
      JSON.stringify({
        files: { [sha256]: { ext: 'mp4', bytes: 3, wantedAt: 0 } },
        ids: { film: { sha256, ext: 'mp4', bytes: 3 } },
      }),
    );
    const cache = new MediaCache({
      dir,
      open: () => Promise.reject(new Error('placeholder: Main is away')),
      online: () => false,
      inUse: () => [],
      changed: () => undefined,
      log: () => undefined,
      freeBytes: () => 1024 ** 4,
    });
    expect(cache.has('film')).toBe(true);
    trouble.removals.set(join(dir, 'stills', `${sha256}.jpg`), ['EBUSY']);
    cache.setWanted([]);
    expect(existsSync(old)).toBe(false);
    // Wanted again: copied again, not played from a file that is not there.
    expect(cache.has('film')).toBe(false);
  });

  it('a node unpaired forgets its token and its last picture', () => {
    const files = ['node.json', 'node-show.json'].map((name) => join(dir, name));
    for (const file of files) {
      writeFileSync(file, '{}');
      trouble.removals.set(file, [...HELD]);
    }
    new NodeStore(dir).forget();
    expect(files.filter((file) => existsSync(file))).toEqual([]);
  });
});
