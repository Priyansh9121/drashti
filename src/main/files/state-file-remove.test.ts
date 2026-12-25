import type * as Fs from 'node:fs';
import {
  chmodSync,
  closeSync,
  constants,
  existsSync,
  linkSync,
  lstatSync,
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
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { removeSync } from './state-file';

/*
 * What was copied from outside can be read-only (a backup on a disc): rmSync leaves such a file where it is on Windows,
 * and all that is above it (GitHub's Windows, 25 Dec), and what a read-only folder holds on a Mac. removeSync takes them,
 * and nothing else. Real files; the rows "as on Windows" have rmSync refuse as it did there, so its way is walked on a
 * Mac too.
 */
const windows = vi.hoisted((): { on: boolean; goes: string | null } => ({ on: false, goes: null }));
vi.mock('node:fs', async (original) => {
  const real = await original<typeof Fs>();
  const readOnly = (path: string): boolean => {
    const found = real.lstatSync(path, { throwIfNoEntry: false });
    if (!found || found.isSymbolicLink()) return false;
    if (found.isDirectory()) return real.readdirSync(path).some((name) => readOnly(`${path}/${name}`));
    return (found.mode & 0o200) === 0;
  };
  return {
    ...real,
    rmSync: (path: string, options: Fs.RmOptions) => {
      // Refused, and gone by itself a moment later.
      if (path === windows.goes) real.unlinkSync(path);
      if (path === windows.goes || (windows.on && readOnly(path)))
        throw Object.assign(new Error('placeholder refusal'), { code: 'EPERM' });
      real.rmSync(path, options);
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
  windows.on = false;
  windows.goes = null;
  chmodSync(dir, 0o700);
  removeSync(dir);
});

describe('what is taken away though it may only be read (alpha.31)', () => {
  it.each(['as on this system', 'as on Windows'])(
    'a folder of it, and never what a link leads to, %s',
    (how) => {
      const [gone, elsewhere] = [join(dir, 'gone'), join(dir, 'elsewhere')];
      for (const folder of [join(gone, 'inner'), elsewhere]) mkdirSync(folder, { recursive: true });
      const kept = join(elsewhere, 'kept.txt');
      for (const file of [join(gone, 'a.txt'), join(gone, 'inner', 'b.txt'), kept]) {
        writeFileSync(file, 'placeholder');
        chmodSync(file, 0o444);
      }
      // On Windows a junction, which needs no right of an administrator's. A second name is the same file as `kept`.
      symlinkSync(elsewhere, join(gone, 'inner', 'link'), 'junction');
      linkSync(kept, join(gone, 'second name.txt'));
      for (const folder of [join(gone, 'inner'), gone, elsewhere]) chmodSync(folder, 0o555);
      windows.on = how === 'as on Windows';
      removeSync(gone);
      expect(readdirSync(dir)).toEqual(['elsewhere']);
      expect(readFileSync(kept, 'utf8')).toBe('placeholder');
      expect([mayWrite(kept), mayWrite(elsewhere)], 'as it was').toEqual([false, false]);
    },
  );

  it.each(['as on this system', 'as on Windows'])(
    'one file of it, a link itself, or nothing there, %s',
    (how) => {
      const [file, link] = [join(dir, 'a.txt'), join(dir, 'link')];
      writeFileSync(file, 'placeholder');
      chmodSync(file, 0o444);
      symlinkSync(join(dir, 'nowhere'), link, 'junction');
      windows.on = how === 'as on Windows';
      for (const path of [link, file, join(dir, 'never there')]) removeSync(path);
      expect(readdirSync(dir)).toEqual([]);
    },
  );

  it('one refused and gone a moment later keeps none of the others', () => {
    const gone = join(dir, 'gone');
    mkdirSync(gone);
    for (const name of ['a.txt', 'b.txt', 'c.txt']) {
      writeFileSync(join(gone, name), 'placeholder');
      chmodSync(join(gone, name), 0o444);
    }
    windows.on = true;
    windows.goes = join(gone, 'b.txt');
    removeSync(gone);
    expect(readdirSync(dir)).toEqual([]);
  });

  it('what the system refuses is refused still: one a program holds (Windows), or in a folder that is not to go', () => {
    const file = join(dir, 'held.txt');
    writeFileSync(file, 'placeholder');
    const held = process.platform === 'win32' ? openSync(file, constants.O_RDWR | EXLOCK) : null;
    if (held === null) chmodSync(dir, 0o555);
    expect(() => {
      removeSync(file);
    }).toThrow(
      expect.objectContaining({ code: expect.stringMatching(/^E(?:BUSY|PERM|ACCES)$/u) as string }) as Error,
    );
    if (held === null) expect(mayWrite(dir), 'the folder above is as it was').toBe(false);
    else closeSync(held);
    expect(existsSync(file) && lstatSync(file).isFile()).toBe(true);
  });
});
