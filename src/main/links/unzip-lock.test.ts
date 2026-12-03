import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import type * as FsPromises from 'node:fs/promises';
import { tmpdir } from 'node:os';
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
vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof FsPromises>();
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
