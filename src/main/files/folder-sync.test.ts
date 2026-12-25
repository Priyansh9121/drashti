import type * as Fs from 'node:fs';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import type * as FsPromises from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ENGINE_STATE_VERSION, initialEngineState } from '../../shared/engine/state';
import { ChatStore } from '../chat/chat-store';
import { NodeStore } from '../node-mode/node-state';
import { writePrivateState } from './state-file';
import { folderSyncsAsked } from '../testing/processes/unit-folder-sync';

// The real folder sync here: the unit project's setup stubs it everywhere else (testing/processes/unit-folder-sync.ts).
vi.unmock('./folder-sync');

/*
 * A private file is written beside its place, flushed to the disk, then moved into place (X08, SEC-3:
 * writePrivateState). The move is a change to the folder that holds it, and that change is on the disk only once the
 * folder is synced too: until then a power cut can bring back the file as it was before the save, or no file at all
 * on a first save (privfiles27 F9; D1 x08-modes residual b, B UP-RES-1). So after a move that waits for the disk, its
 * folder is synced as well: on Main's thread where the save is, off it for the day's chat as it goes. Never for a
 * save that leaves out the flush (a node's last picture), never on Windows (Node cannot open a folder there to sync
 * it), and never at the save's cost: a folder that cannot be opened or synced leaves the file in place, whole.
 *
 * The disk here is a real folder; Node's own calls are seen in order, and only an answer a row asks for is made up.
 */
const disk = vi.hoisted(() => ({
  /** What was asked of the disk, in order: a move into place, a sync, a close (by path). */
  steps: [] as string[],
  /** The paths of the files and folders open now, by their numbers. */
  open: new Map<number, string>(),
  /** An answer opening a folder, or syncing what is open, gives instead (made up), or none. */
  refuse: { open: null as string | null, sync: null as string | null },
  answer(code: string | null): void {
    if (code) throw Object.assign(new Error(`${code}: placeholder answer`), { code });
  },
}));
vi.mock('node:fs', async (importOriginal) => {
  const real = await importOriginal<typeof Fs>();
  return {
    ...real,
    openSync: (...args: Parameters<typeof Fs.openSync>) => {
      if (real.statSync(args[0], { throwIfNoEntry: false })?.isDirectory()) disk.answer(disk.refuse.open);
      const fd = real.openSync(...args);
      disk.open.set(fd, String(args[0]));
      return fd;
    },
    fsyncSync: (fd: number) => {
      disk.steps.push(`sync ${disk.open.get(fd) ?? 'a file'}`);
      disk.answer(disk.refuse.sync);
      real.fsyncSync(fd);
    },
    closeSync: (fd: number) => {
      disk.steps.push(`close ${disk.open.get(fd) ?? 'a file'}`);
      disk.open.delete(fd);
      real.closeSync(fd);
    },
    renameSync: (...args: Parameters<typeof Fs.renameSync>) => {
      disk.steps.push(`move ${String(args[1])}`);
      real.renameSync(...args);
    },
  };
});
vi.mock('node:fs/promises', async (importOriginal) => {
  const real = await importOriginal<typeof FsPromises>();
  return {
    ...real,
    open: async (...args: Parameters<typeof FsPromises.open>) => {
      const where = String(args[0]);
      if ((await real.stat(where).catch(() => null))?.isDirectory()) disk.answer(disk.refuse.open);
      const handle = await real.open(...args);
      return {
        sync: async () => {
          disk.steps.push(`sync ${where} later`);
          disk.answer(disk.refuse.sync);
          await handle.sync();
        },
        close: async () => {
          disk.steps.push(`close ${where} later`);
          await handle.close();
        },
      };
    },
  };
});

const platform = Object.getOwnPropertyDescriptor(process, 'platform');
const onSystem = (name: NodeJS.Platform) => {
  Object.defineProperty(process, 'platform', { ...platform, value: name });
};
let dir = '';
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'drashti-folder-sync-'));
  disk.steps = [];
  disk.open.clear();
  disk.refuse = { open: null, sync: null };
});
afterEach(() => {
  if (platform) Object.defineProperty(process, 'platform', platform);
  disk.refuse = { open: null, sync: null };
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

/** Words, made when the test runs: nothing here is a real secret, or looks like one. */
const words = (...parts: string[]) => JSON.stringify({ placeholder: parts.join('-') });

/** 10:00 UTC on a placeholder day. */
const MORNING = Date.UTC(2026, 10, 25, 10, 0);

/** The day's chat in the folder, with one message waiting to be written; `written` writes it as it goes. */
function chat() {
  const file = join(dir, 'chat', 'today.json');
  const pending: (() => void)[] = [];
  const logs: string[] = [];
  const store = new ChatStore({
    file,
    now: () => MORNING,
    timeZone: 'UTC',
    later: (run) => {
      pending.push(run);
    },
    log: (_level, message) => {
      logs.push(message);
    },
  });
  store.load();
  store.add({ id: 'device-1', name: 'Person 1' }, 'Placeholder one');
  const written = async () => {
    for (const run of pending.splice(0)) run();
    await store.settled();
  };
  return { file, folder: dirname(file), logs, store, written };
}

describe('a private file’s move into place is on the disk too: its folder is synced after it (privfiles27 F9)', () => {
  it.skipIf(process.platform === 'win32')(
    'writePrivateState: moved, then its folder synced and closed, on Main’s thread',
    () => {
      const file = join(dir, 'identity.json');
      const text = words('saved', 'whole');
      writePrivateState(file, text);
      expect(disk.steps).toEqual([`move ${file}`, `sync ${dir}`, `close ${dir}`]);
      expect(readFileSync(file, 'utf8')).toBe(text);
      expect(disk.open.size, 'nothing left open').toBe(0);
    },
  );

  it.skipIf(process.platform === 'win32')(
    'the day’s chat as it goes: moved on Main’s thread, its folder synced after it, off the thread',
    async () => {
      const { file, folder, logs, written } = chat();
      await written();
      expect(disk.steps).toEqual([`move ${file}`, `sync ${folder} later`, `close ${folder} later`]);
      expect(logs).toEqual([]);
      expect(readFileSync(file, 'utf8')).toContain('Placeholder one');
    },
  );

  it.skipIf(process.platform === 'win32')(
    'the day’s chat at quit: written on Main’s thread, and its folder synced there too',
    () => {
      const { file, folder, logs, store } = chat();
      store.flush();
      expect(disk.steps).toEqual([`move ${file}`, `sync ${folder}`, `close ${folder}`]);
      expect(logs).toEqual([]);
      expect(readFileSync(file, 'utf8')).toContain('Placeholder one');
    },
  );

  it('not a node’s last picture: its save leaves out the flush, and so its folder’s sync', () => {
    const store = new NodeStore(dir);
    const state = initialEngineState();
    store.writeShow({ kind: 'snapshot', version: ENGINE_STATE_VERSION, rev: 4, sentAt: 1, state }, 0);
    expect(disk.steps).toEqual([`move ${store.showFile}`]);
    expect(new NodeStore(dir).readShow()?.snapshot.rev).toBe(4);
  });

  it('not on Windows: no folder is opened to sync, on Main’s thread or off it', async () => {
    onSystem('win32');
    const file = join(dir, 'identity.json');
    writePrivateState(file, words('saved', 'windows'));
    const { file: chatFile, written } = chat();
    await written();
    expect(disk.steps).toEqual([`move ${file}`, `move ${chatFile}`]);
    expect(readFileSync(file, 'utf8')).toBe(words('saved', 'windows'));
  });

  it.skipIf(process.platform === 'win32')(
    'a folder that cannot be opened or synced never fails the save: the file is in place, whole',
    async () => {
      const file = join(dir, 'identity.json');
      disk.refuse.open = 'EACCES';
      expect(() => {
        writePrivateState(file, words('saved', 'unopened'));
      }, 'the save stands').not.toThrow();
      expect(disk.steps).toEqual([`move ${file}`]);
      expect(readFileSync(file, 'utf8')).toBe(words('saved', 'unopened'));
      disk.refuse = { open: null, sync: 'EIO' };
      disk.steps = [];
      expect(() => {
        writePrivateState(file, words('saved', 'unsynced'));
      }, 'the save stands').not.toThrow();
      expect(disk.steps, 'closed even so').toEqual([`move ${file}`, `sync ${dir}`, `close ${dir}`]);
      expect(readFileSync(file, 'utf8')).toBe(words('saved', 'unsynced'));
      expect(disk.open.size, 'nothing left open').toBe(0);
      // And off Main's thread: the day's chat says nothing of it, and is kept.
      disk.steps = [];
      const { file: chatFile, folder, logs, written } = chat();
      await written();
      expect(disk.steps).toEqual([`move ${chatFile}`, `sync ${folder} later`, `close ${folder} later`]);
      expect(logs).toEqual([]);
      expect(readFileSync(chatFile, 'utf8')).toContain('Placeholder one');
    },
  );

  it.skipIf(process.platform === 'win32')(
    'the real sync runs in this file, never the unit tests’ stub (testing/processes/unit-folder-sync.ts): it reaches the disk',
    () => {
      const before = folderSyncsAsked().length;
      const file = join(dir, 'identity.json');
      writePrivateState(file, words('saved', 'real'));
      expect(disk.steps, 'the folder opened, synced and closed for real').toEqual([
        `move ${file}`,
        `sync ${dir}`,
        `close ${dir}`,
      ]);
      expect(folderSyncsAsked().length, 'the stub recorded nothing here').toBe(before);
    },
  );

  // The rows above that sync a real folder are skipped on a real Windows disk, where there is none to sync, by design
  // (the lead's ruling of 4 Dec 2026 on B17′'s Windows run 47204612167); this one says what Windows does instead.
  it.runIf(process.platform === 'win32')(
    'on a real Windows disk: each save is its move alone, nothing is left open, and the files are whole',
    async () => {
      const before = folderSyncsAsked().length;
      const file = join(dir, 'identity.json');
      expect(() => {
        writePrivateState(file, words('saved', 'real', 'windows'));
      }, 'the save stands').not.toThrow();
      const { file: chatFile, logs, written } = chat();
      await written();
      expect(disk.steps, 'no folder opened, synced or closed').toEqual([`move ${file}`, `move ${chatFile}`]);
      expect(disk.open.size, 'nothing left open').toBe(0);
      expect(readFileSync(file, 'utf8')).toBe(words('saved', 'real', 'windows'));
      expect(readFileSync(chatFile, 'utf8')).toContain('Placeholder one');
      expect(logs).toEqual([]);
      expect(folderSyncsAsked().length, 'the real one ran: the stub recorded nothing here').toBe(before);
    },
  );
});
