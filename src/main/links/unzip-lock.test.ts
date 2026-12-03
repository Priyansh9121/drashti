import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import type * as FsPromises from 'node:fs/promises';
import { tmpdir } from 'node:os';
import type * as TimersPromises from 'node:timers/promises';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { makeZip } from '../import/testing/zip-writer';
import { unpackFolderZip } from './unzip';

/*
 * A Dropbox folder's move into place through a moment's Windows lock (alpha.27 F5, codex win27 WIN27-G6; the lead's
 * 21:28 plan): an antivirus or search indexer reading the unpacked files can hold the work folder for a moment, and
 * Windows then answers the move with EBUSY, EPERM or EACCES. One such answer refused the whole folder. The move is now
 * tried again after state-file.ts's waits (throughLockLater, as F4 has it), and the folder keeps its name.
 */

const moves = vi.hoisted(() => ({ held: 0, code: 'EBUSY', calls: 0 }));
/**
 * The two removals beside the move (the lead's 08:4x on reviewer27's F5 INFO 2), each held for a moment when asked: the
 * claimed name's emptying (rmdir) and the work folder's removal after a refusal (rm, of the work folder only).
 */
const sides = vi.hoisted(() => ({ rmdirHeld: 0, rmdirCalls: 0, rmHeld: 0, rmCalls: 0 }));
/** state-file.ts's waits, recorded; at once when `fast` (EPERM held throughout would wait 3.5 s). */
const waits = vi.hoisted(() => ({ fast: false, ms: [] as number[] }));
vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof FsPromises>();
  const held = () => Object.assign(new Error('Placeholder: held for a moment'), { code: 'EBUSY' });
  return {
    ...actual,
    rename: vi.fn(async (from: string, to: string) => {
      moves.calls++;
      if (moves.held > 0) {
        moves.held--;
        throw Object.assign(new Error('Placeholder: held for a moment'), { code: moves.code });
      }
      await actual.rename(from, to);
    }),
    rmdir: vi.fn(async (path: Parameters<typeof actual.rmdir>[0]) => {
      sides.rmdirCalls++;
      if (sides.rmdirHeld > 0) {
        sides.rmdirHeld--;
        throw held();
      }
      await actual.rmdir(path);
    }),
    rm: vi.fn(async (path: Parameters<typeof actual.rm>[0], options?: Parameters<typeof actual.rm>[1]) => {
      if (String(path).includes('.drashti-unpacking-')) {
        sides.rmCalls++;
        if (sides.rmHeld > 0) {
          sides.rmHeld--;
          throw held();
        }
      }
      await actual.rm(path, options);
    }),
  };
});
vi.mock('node:timers/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof TimersPromises>();
  return {
    ...actual,
    setTimeout: vi.fn(async (ms?: number) => {
      waits.ms.push(ms ?? 0);
      if (!waits.fast) await actual.setTimeout(ms);
    }),
  };
});

const actualPlatform = Object.getOwnPropertyDescriptor(process, 'platform');
const onSystem = (platform: NodeJS.Platform) => {
  if (actualPlatform) Object.defineProperty(process, 'platform', { ...actualPlatform, value: platform });
};
afterEach(() => {
  if (actualPlatform) Object.defineProperty(process, 'platform', actualPlatform);
  moves.held = 0;
  moves.code = 'EBUSY';
  moves.calls = 0;
  Object.assign(sides, { rmdirHeld: 0, rmdirCalls: 0, rmHeld: 0, rmCalls: 0 });
  waits.fast = false;
  waits.ms.length = 0;
});

/** No Windows mark written here: the system is only said to be Windows. */
const LIMITS = {
  maxFiles: 100,
  maxBytes: 10 * 1024 * 1024,
  freeBytes: () => 100 * 1024 ** 3,
  keepFree: 0,
  mark: () => Promise.resolve(false),
};

function unpack() {
  const dir = mkdtempSync(join(tmpdir(), 'drashti-unzip-lock-'));
  const zip = join(dir, '.drashti-placeholder.part');
  writeFileSync(zip, makeZip([{ name: 'Placeholder deck.pptx', data: 'pptx bytes' }]));
  return { dir, result: unpackFolderZip(zip, dir, 'Placeholder folder', LIMITS) };
}

describe('a Dropbox folder moved into place through a moment’s Windows lock (alpha.27 F5)', () => {
  it('on Windows, a move held for a moment is tried again, and the folder keeps its name', async () => {
    onSystem('win32');
    for (const code of ['EBUSY', 'EACCES']) {
      moves.held = 2;
      moves.code = code;
      moves.calls = 0;
      const { dir, result } = unpack();
      const done = await result;
      expect(done.ok ? done.folder : done.rule).toBe(join(dir, 'Placeholder folder'));
      expect(moves.calls).toBe(3);
      expect(readFileSync(join(dir, 'Placeholder folder', 'Placeholder deck.pptx'), 'utf8')).toBe(
        'pptx bytes',
      );
      // Nothing is left beside it: no work folder, and no "Placeholder folder (2)".
      expect(readdirSync(dir).sort()).toEqual(['.drashti-placeholder.part', 'Placeholder folder']);
    }
  });

  it('on Windows, a move still held after every wait refuses the folder, and nothing is kept', async () => {
    onSystem('win32');
    moves.held = 10;
    const { dir, result } = unpack();
    const done = await result;
    expect(done.ok ? 'unpacked' : done.rule).toBe('write');
    // Tried at once and after each of the three waits, then the error stands.
    expect(moves.calls).toBe(4);
    expect(readdirSync(dir)).toEqual(['.drashti-placeholder.part']);
  });

  // EPERM, what Windows likely answers here, is the one answer that takes the name's rounds (reviewer27's SHOULD-1).
  it('on Windows, EPERM held past the old 20 tries: the folder still keeps its name, 22 tries in all', async () => {
    onSystem('win32');
    waits.fast = true;
    moves.held = 21;
    moves.code = 'EPERM';
    const { dir, result } = unpack();
    const done = await result;
    expect(done.ok ? done.folder : done.rule).toBe(join(dir, 'Placeholder folder'));
    expect(moves.calls).toBe(22);
    // Five rounds of a move and its three waits, then the sixth round's first wait.
    expect(waits.ms).toEqual([...Array.from({ length: 5 }, () => [25, 50, 100]).flat(), 25]);
    expect(readdirSync(dir).sort()).toEqual(['.drashti-placeholder.part', 'Placeholder folder']);
  });

  it('on Windows, EPERM held throughout: 20 rounds of 4 tries and 60 waits, then refused, and nothing is kept', async () => {
    onSystem('win32');
    waits.fast = true;
    moves.held = 1000;
    moves.code = 'EPERM';
    const { dir, result } = unpack();
    const done = await result;
    expect(done.ok ? 'unpacked' : done.rule).toBe('write');
    expect(moves.calls).toBe(80);
    expect(waits.ms).toEqual(Array.from({ length: 20 }, () => [25, 50, 100]).flat());
    expect(readdirSync(dir)).toEqual(['.drashti-placeholder.part']);
  });

  // The two removals beside the move (the lead's 08:4x on reviewer27's F5 INFO 2).
  it('on Windows, the claimed name held for a moment as it is emptied: tried again, and the folder keeps its name', async () => {
    onSystem('win32');
    sides.rmdirHeld = 2;
    const { dir, result } = unpack();
    const done = await result;
    expect(done.ok ? done.folder : done.rule).toBe(join(dir, 'Placeholder folder'));
    expect(sides.rmdirCalls).toBe(3);
    expect(readFileSync(join(dir, 'Placeholder folder', 'Placeholder deck.pptx'), 'utf8')).toBe('pptx bytes');
    expect(readdirSync(dir).sort()).toEqual(['.drashti-placeholder.part', 'Placeholder folder']);
  });

  it('on Windows, a refused folder’s work folder held for a moment: tried again, and nothing is left beside it', async () => {
    onSystem('win32');
    moves.held = 10;
    sides.rmHeld = 2;
    const { dir, result } = unpack();
    const done = await result;
    expect(done.ok ? 'unpacked' : done.rule).toBe('write');
    expect(sides.rmCalls).toBe(3);
    // A leading dot does not hide .drashti-unpacking-… on Windows.
    expect(readdirSync(dir)).toEqual(['.drashti-placeholder.part']);
  });

  it('on any other system, the same answer stands at once: it is no moment’s lock there', async () => {
    onSystem('darwin');
    moves.held = 1;
    const { dir, result } = unpack();
    const done = await result;
    expect(done.ok ? 'unpacked' : done.rule).toBe('write');
    expect(moves.calls).toBe(1);
    expect(existsSync(join(dir, 'Placeholder folder'))).toBe(false);
  });
});
