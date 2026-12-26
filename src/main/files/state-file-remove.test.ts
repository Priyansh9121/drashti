import type * as Fs from 'node:fs';
import {
  chmodSync,
  closeSync,
  constants,
  existsSync,
  linkSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readdirSync,
  readFileSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { removeSync } from './state-file';

/*
 * What was copied from outside can be read-only (a backup on a disc): rmSync leaves such a file where it is on Windows,
 * and all that is above it (GitHub's Windows, 25 Dec), and what a read-only folder holds on a Mac. removeSync takes them,
 * and nothing else. Real files; only what a row says is made up.
 */
const disk = vi.hoisted((): { othersGo: boolean; noChmod: boolean } => ({ othersGo: false, noChmod: false }));
vi.mock('node:fs', async (original) => {
  const real = await original<typeof Fs>();
  return {
    ...real,
    rmSync: () => {
      throw new Error('placeholder: rmSync is never asked');
    },
    unlinkSync: (path: string) => {
      // All that was beside it goes by itself, in the moment it takes to remove it.
      if (disk.othersGo)
        for (const name of real.readdirSync(dirname(path))) real.unlinkSync(join(dirname(path), name));
      else real.unlinkSync(path);
    },
    chmodSync: (path: string, mode: number) => {
      if (disk.noChmod) throw Object.assign(new Error('placeholder refusal'), { code: 'EPERM' });
      real.chmodSync(path, mode);
    },
  };
});

/** libuv's UV_FS_O_EXLOCK (Windows only): an open shared with no other program. */
const EXLOCK = 0x10000000;
const mayWrite = (path: string) => (statSync(path).mode & 0o200) !== 0;
let dir = '';
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'drashti-remove-'));
});
afterEach(() => {
  disk.othersGo = false;
  disk.noChmod = false;
  removeSync(dir);
});
const file = (path: string, mode: number) => {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, 'placeholder');
  chmodSync(path, mode);
};

describe('what is taken away though it may only be read (alpha.31)', () => {
  it.each([
    ['may be written', 0o644, 0o755],
    ['may only be read', 0o444, 0o555],
  ])('a folder of it, and never what a link leads to, which %s', (_, mode, folderMode) => {
    const [gone, elsewhere] = [join(dir, 'gone'), join(dir, 'elsewhere')];
    const kept = join(elsewhere, 'inner', 'kept.txt');
    file(kept, mode);
    file(join(gone, 'a.txt'), 0o444);
    file(join(gone, 'inner', 'b.txt'), 0o444);
    // On Windows a junction, which needs no right of an administrator's. A second name is the same file as `kept`.
    for (const link of [join(gone, 'link'), join(gone, 'inner', 'link')])
      symlinkSync(elsewhere, link, 'junction');
    linkSync(kept, join(gone, 'second name.txt'));
    for (const folder of [join(gone, 'inner'), gone]) chmodSync(folder, 0o555);
    for (const folder of [dirname(kept), elsewhere]) chmodSync(folder, folderMode);
    const was = [mayWrite(kept), mayWrite(elsewhere)];
    removeSync(gone);
    expect(readdirSync(dir)).toEqual(['elsewhere']);
    expect(readdirSync(elsewhere)).toEqual(['inner']);
    expect(readFileSync(kept, 'utf8')).toBe('placeholder');
    expect([mayWrite(kept), mayWrite(elsewhere)], 'as it was').toEqual(was);
  });

  it('one file of it, a link itself, or nothing there', () => {
    const [one, elsewhere, link] = [join(dir, 'a.txt'), join(dir, 'elsewhere'), join(dir, 'link')];
    file(one, 0o444);
    file(join(elsewhere, 'kept.txt'), 0o644);
    symlinkSync(elsewhere, link, 'junction');
    for (const path of [link, one, join(dir, 'never there')]) removeSync(path);
    expect(readdirSync(dir)).toEqual(['elsewhere']);
    expect(readdirSync(elsewhere)).toEqual(['kept.txt']);
  });

  it('others that go by themselves meanwhile, or a mode that cannot be set, stop nothing', () => {
    for (const stands of ['othersGo', 'noChmod'] as const) {
      const gone = join(dir, 'gone');
      for (const name of ['a.txt', 'b.txt', 'c.txt']) file(join(gone, name), 0o444);
      disk[stands] = true;
      removeSync(gone);
      expect(readdirSync(dir), stands).toEqual([]);
      disk[stands] = false;
    }
  });

  it('what the system refuses is refused still: one a program holds (Windows), or in a folder that is not to go', () => {
    const one = join(dir, 'held.txt');
    file(one, 0o644);
    const held = process.platform === 'win32' ? openSync(one, constants.O_RDWR | EXLOCK) : null;
    if (held === null) chmodSync(dir, 0o555);
    expect(() => {
      removeSync(one);
    }).toThrow(
      expect.objectContaining({ code: expect.stringMatching(/^E(?:BUSY|PERM|ACCES)$/u) as string }) as Error,
    );
    if (held === null) expect(mayWrite(dir), 'the folder above is as it was').toBe(false);
    else closeSync(held);
    expect(existsSync(one)).toBe(true);
  });
});
