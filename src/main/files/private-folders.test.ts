import type * as Fs from 'node:fs';
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChatStore } from '../chat/chat-store';
import { loadIdentity } from '../nodes/identity';
import { narrowPrivateFiles } from './private-files';

/*
 * The folders in the data folder that hold only secrets (privfiles27 F8 B; D1 x08-modes residual c): node-link/ (Main's
 * identity for its nodes), chat/ (the day's chat) and automatic-error-reports/. Their files are this user's only, but a
 * folder others can open lets them list what is in it and see when each changed. So Drashti makes node-link/ and
 * chat/ this user's only (0700), as the error reports already make theirs, and at each start one others or the group
 * can open is narrowed again: only a real folder, through its own open (a link is never followed, a file never
 * changed), never stopping the start, and never on Windows (the data folder's own permissions decide there). The log
 * says which secret's folder was narrowed, by its kind (the lead's words, 19:00 3 Dec), never a path or a user name;
 * a folder already this user's only, not there, or not this user's to change is not said.
 */

/** A folder's fchmod as Node does it (counted), or refused as for one this user does not own; and what is still open. */
const disk = vi.hoisted(() => ({ refuse: false, changed: 0, open: new Set<number>() }));
vi.mock('node:fs', async (importOriginal) => {
  const real = await importOriginal<typeof Fs>();
  return {
    ...real,
    openSync: (...args: Parameters<typeof Fs.openSync>) => {
      const fd = real.openSync(...args);
      disk.open.add(fd);
      return fd;
    },
    closeSync: (fd: number) => {
      disk.open.delete(fd);
      real.closeSync(fd);
    },
    fchmodSync: (...args: Parameters<typeof Fs.fchmodSync>) => {
      if (real.fstatSync(args[0]).isDirectory()) {
        disk.changed++;
        if (disk.refuse) throw Object.assign(new Error('EPERM: operation not permitted'), { code: 'EPERM' });
      }
      real.fchmodSync(...args);
    },
  };
});

let dir = '';
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'drashti-private-folders-'));
  disk.refuse = false;
  disk.changed = 0;
  disk.open.clear();
});
afterEach(() => {
  disk.refuse = false;
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

const modeOf = (path: string) => (lstatSync(path).mode & 0o777).toString(8);
const FOLDERS = ['node-link', 'chat', 'automatic-error-reports'];
/** The line a narrowed folder gives, by its secret's kind. */
const said = (kind: string) =>
  `Private files: the folder of ${kind} could be opened by others on this computer; it is this user’s only again`;
/** A folder as a start before F8 B left it, or a copy without its modes: others can open it. */
function opened(name: string, mode = 0o755): string {
  const folder = join(dir, name);
  mkdirSync(folder, { recursive: true });
  chmodSync(folder, mode);
  return folder;
}
/** The day's chat in the data folder, with one message waiting to be written. */
function chat() {
  const pending: (() => void)[] = [];
  const store = new ChatStore({
    file: join(dir, 'chat', 'today.json'),
    now: () => Date.UTC(2026, 10, 25, 10, 0),
    timeZone: 'UTC',
    later: (run) => {
      pending.push(run);
    },
    log: () => undefined,
  });
  store.load();
  store.add({ id: 'device-1', name: 'Person 1' }, 'Placeholder one');
  return { store, pending };
}

describe.skipIf(process.platform === 'win32')(
  'the folders that hold only secrets are this user’s only (privfiles27 F8 B; not on Windows: its folder’s permissions decide)',
  () => {
    it('node-link/ is made this user’s only with Main’s identity for its nodes', () => {
      expect(loadIdentity(dir, 'Placeholder Main', { log: () => undefined }).ok).toBe(true);
      expect(modeOf(join(dir, 'node-link'))).toBe('700');
    });

    it('chat/ is made this user’s only by the day’s chat, as it goes and at quit', async () => {
      const going = chat();
      for (const run of going.pending.splice(0)) run();
      await going.store.settled();
      expect(modeOf(join(dir, 'chat'))).toBe('700');
      rmSync(join(dir, 'chat'), { recursive: true });
      chat().store.flush();
      expect(existsSync(join(dir, 'chat', 'today.json'))).toBe(true);
      expect(modeOf(join(dir, 'chat'))).toBe('700');
    });

    it('at each start, each one others or the group can open is narrowed (0755, 0750, 0705), and said by its kind', () => {
      const folders = FOLDERS.map((name, i) => opened(name, [0o755, 0o750, 0o705][i]));
      const lines: string[] = [];
      expect(
        narrowPrivateFiles(dir, (line) => lines.push(line)),
        'files narrowed: none',
      ).toBe(0);
      expect(folders.map(modeOf)).toEqual(['700', '700', '700']);
      expect(lines, 'each by its kind, never a path').toEqual([
        said('Main’s identity for its nodes'),
        said('automatic error reports'),
        said('the day’s messages'),
      ]);
      expect(disk.open.size, 'nothing left open').toBe(0);
    });

    it('one already this user’s only is left unchanged, and one not there is not made', () => {
      const folder = opened('node-link', 0o700);
      const lines: string[] = [];
      narrowPrivateFiles(dir, (line) => lines.push(line));
      expect(modeOf(folder)).toBe('700');
      expect(disk.changed, 'never changed again').toBe(0);
      expect(lines, 'nothing said').toEqual([]);
      expect(existsSync(join(dir, 'chat'))).toBe(false);
      expect(existsSync(join(dir, 'automatic-error-reports'))).toBe(false);
    });

    it('a link in a folder’s place is not followed, and a file in its place is not changed', () => {
      const elsewhere = opened('elsewhere');
      symlinkSync(elsewhere, join(dir, 'node-link'));
      writeFileSync(join(dir, 'chat'), 'placeholder words');
      chmodSync(join(dir, 'chat'), 0o644);
      const lines: string[] = [];
      narrowPrivateFiles(dir, (line) => lines.push(line));
      expect(modeOf(elsewhere)).toBe('755');
      expect(modeOf(join(dir, 'chat'))).toBe('644');
      expect(lines, 'nothing said').toEqual([]);
      expect(disk.open.size, 'nothing left open').toBe(0);
    });

    it('one it cannot change stays as it is, and the start goes on: its files are still narrowed', () => {
      const folder = opened('node-link');
      writeFileSync(join(folder, 'identity.json'), 'placeholder words');
      chmodSync(join(folder, 'identity.json'), 0o644);
      disk.refuse = true;
      const lines: string[] = [];
      let count = -1;
      expect(() => {
        count = narrowPrivateFiles(dir, (line) => lines.push(line));
      }, 'the start goes on').not.toThrow();
      expect(count).toBe(1);
      expect(modeOf(folder)).toBe('755');
      expect(modeOf(join(folder, 'identity.json'))).toBe('600');
      expect(lines, 'its file’s line alone: nothing said of the folder').toEqual([
        'Private files: Main’s identity for its nodes could be read by others on this computer; it is this user’s only again',
      ]);
      expect(disk.open.size, 'nothing left open').toBe(0);
    });
  },
);

describe('the folders that hold only secrets, on Windows', () => {
  it('are not touched at the start', () => {
    const folders = FOLDERS.map((name) => opened(name));
    const before = folders.map(modeOf);
    narrowPrivateFiles(dir, () => undefined, 'win32');
    expect(folders.map(modeOf)).toEqual(before);
    expect(disk.changed).toBe(0);
  });
});
