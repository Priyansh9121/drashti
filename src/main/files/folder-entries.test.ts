import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import type * as FsPromises from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SCHEDULED_FOLDER } from '../../shared/library/backups';
import { prune } from '../backup/pooled';
import { scanPaths } from '../import/files/scan';
import { filesIn as backedUp } from '../library/backup/backup';
import { filesIn, folderHolds } from '../playlists/smart-folders';
import { folderEntries } from './folder-entries';

/*
 * A folder that OneDrive keeps (alpha.31). There Windows' readdir calls every file and folder a link, and lstat what it
 * is (libuv's scandir goes by the reparse attribute alone, its lstat reads what kind of one it is). Here readdir does.
 */
const oneDrive = vi.hoisted(() => ({ on: false }));
vi.mock('node:fs/promises', async (original) => {
  const actual = await original<typeof FsPromises>();
  return {
    ...actual,
    readdir: async (path: string, options: { withFileTypes: true }) => {
      const entries = await actual.readdir(path, options);
      if (oneDrive.on)
        for (const entry of entries)
          Object.assign(entry, {
            isFile: () => false,
            isDirectory: () => false,
            isSymbolicLink: () => true,
          });
      return entries;
    },
  };
});

let base = '';
beforeEach(() => {
  base = mkdtempSync(join(tmpdir(), 'drashti-onedrive-'));
  oneDrive.on = true;
});
afterEach(() => {
  oneDrive.on = false;
  rmSync(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

describe('a folder that OneDrive keeps', () => {
  it('its files are files and its folders folders; a true link stays a link', async () => {
    writeFileSync(join(base, 'placeholder.mp4'), 'x');
    mkdirSync(join(base, 'part'));
    symlinkSync(join(base, 'part'), join(base, 'led'), process.platform === 'win32' ? 'junction' : 'dir');
    const kinds = new Map(
      (await folderEntries(base)).map((e) => [
        e.name,
        [e.isFile(), e.isDirectory(), e.isSymbolicLink()].join(),
      ]),
    );
    expect(kinds).toEqual(
      new Map([
        ['placeholder.mp4', 'true,false,false'],
        ['part', 'false,true,false'],
        ['led', 'false,false,true'],
      ]),
    );
  });

  it('a smart playlist follows what is in it and in its folders', async () => {
    mkdirSync(join(base, 'part'));
    writeFileSync(join(base, 'one.mp4'), 'x');
    writeFileSync(join(base, 'part', 'two.jpg'), 'xy');
    expect([...((await filesIn(base, 100))?.files.keys() ?? [])].sort()).toEqual(['one.mp4', 'part/two.jpg']);
    expect(await folderHolds(join(base, 'part'))).toBe('follows');
  });

  it('an import and a backup take what is in it and in its folders', async () => {
    mkdirSync(join(base, 'My Music'));
    writeFileSync(join(base, 'My Music', 'one.mp3'), 'x');
    writeFileSync(join(base, 'two.jpg'), 'xy');
    const scan = await scanPaths([base]);
    expect(scan.files.map((f) => [basename(f.path), f.size]).sort()).toEqual([
      ['one.mp3', 1],
      ['two.jpg', 2],
    ]);
    expect(scan.skipped).toEqual([]);
    expect((await backedUp(base)).sort((a, b) => a.bytes - b.bytes)).toEqual([
      { path: join('My Music', 'one.mp3'), bytes: 1 },
      { path: 'two.jpg', bytes: 2 },
    ]);
  });

  it('the older scheduled backups in it go, as anywhere, and the shared media only they list', async () => {
    const scheduled = join(base, SCHEDULED_FOLDER);
    const backup = (day: number) => {
      const dir = join(scheduled, `Drashti backup 2026-10-0${String(day)} 21-00`);
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, '.drashti-scheduled'), '{}');
      writeFileSync(join(dir, 'media.json'), '{"files":[]}');
      const createdAt = new Date(Date.UTC(2026, 9, day, 21)).toISOString();
      writeFileSync(
        join(dir, 'backup.json'),
        JSON.stringify({ app: '1.0', schema: 5, createdAt, media: true, scheduled: true }),
      );
      return dir;
    };
    backup(1);
    backup(2);
    const newest = backup(3);
    mkdirSync(join(scheduled, 'Media', 'aa'), { recursive: true });
    writeFileSync(join(scheduled, 'Media', 'aa', 'placeholder.bin'), 'x');
    expect(await prune(scheduled, 1, newest)).toEqual({ removed: 2, poolRemoved: 1 });
    oneDrive.on = false;
    expect((await folderEntries(scheduled)).map((e) => e.name).sort()).toEqual([basename(newest), 'Media']);
  });
});
