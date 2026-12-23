import Database from 'better-sqlite3';
import type { BrowserWindow } from 'electron';
import { EventEmitter } from 'node:events';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import type { FromBackupWorker, ToBackupWorker } from '../backup/protocol';
import { indexesAnew, indexesAnewAtStart } from '../db/background-rebuild';
import { openDatabase } from '../db/database';
import { openInOrder } from './in-order';

/* The library put in order before Drashti opens (alpha.31): Main waits for it with its hands free, and a window says so. */

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});
class Window extends EventEmitter {
  gone = false;
  isDestroyed = () => this.gone;
  destroy = () => {
    this.gone = true;
    this.emit('closed');
  };
}
function world(mark: boolean) {
  const dir = mkdtempSync(join(tmpdir(), 'drashti-in-order-'));
  dirs.push(dir);
  const file = join(dir, 'drashti.sqlite');
  const db = openDatabase(file);
  if (mark) indexesAnewAtStart(db);
  db.close();
  const said = new Window();
  const operator = new Window();
  const posted: ToBackupWorker[] = [];
  let answer: (message: FromBackupWorker) => void = () => undefined;
  const kill = vi.fn();
  const make = vi.fn(() => said as unknown as BrowserWindow);
  const start = vi.fn((): BrowserWindow | null => operator as unknown as BrowserWindow);
  const quit = vi.fn();
  const startFailed = vi.fn();
  const open = () => {
    openInOrder({
      file,
      worker: () => ({
        post: (message) => posted.push(message),
        onMessage: (listener) => (answer = listener),
        onExit: () => undefined,
        kill,
      }),
      window: make,
      start,
      startFailed,
      quit,
      log: { info: () => undefined, warn: () => undefined },
    });
  };
  const answers = async (message: FromBackupWorker) => {
    answer(message);
    await new Promise((resolve) => setImmediate(resolve));
  };
  return { dir, file, said, operator, posted, kill, make, start, quit, startFailed, open, answers };
}

it('nothing asked for: Drashti opens at once, with no window and no process, and nothing is left beside the library', () => {
  const x = world(false);
  x.open();
  expect(x.start).toHaveBeenCalledOnce();
  expect(x.make).not.toHaveBeenCalled();
  expect(readdirSync(x.dir)).toEqual(['drashti.sqlite']);
});
it('no library yet: Drashti opens at once, and none is made here', () => {
  const x = world(false);
  rmSync(x.file);
  x.open();
  expect(x.start).toHaveBeenCalledOnce();
  expect(readdirSync(x.dir)).toEqual([]);
});
it('asked for: the window says so until Drashti’s own is seen, and only then does Drashti open', async () => {
  const x = world(true);
  x.open();
  expect(x.make).toHaveBeenCalledOnce();
  expect(x.posted).toEqual([{ type: 'mend', file: x.file }]);
  expect(x.start).not.toHaveBeenCalled();
  await x.answers({ type: 'mended' });
  expect(x.start).toHaveBeenCalledOnce();
  expect(x.said.gone).toBe(false);
  x.operator.emit('show');
  expect(x.said.gone).toBe(true);
  expect(x.quit).not.toHaveBeenCalled();
});
it('it cannot be done: Drashti opens all the same, and one that stops as it opens is said', async () => {
  const x = world(true);
  x.start.mockImplementation(() => {
    throw new Error('placeholder');
  });
  x.open();
  await x.answers({ type: 'failed', code: 'SQLITE_FULL', message: 'placeholder' });
  expect(x.start).toHaveBeenCalledOnce();
  expect(x.startFailed).toHaveBeenCalledOnce();
});
it('the window closed meanwhile: its process ends and Drashti quits; nothing opens after that, and it is still asked for', async () => {
  const x = world(true);
  x.open();
  x.said.destroy();
  expect(x.kill).toHaveBeenCalledOnce();
  expect(x.quit).toHaveBeenCalledOnce();
  await x.answers({ type: 'mended' });
  expect(x.start).not.toHaveBeenCalled();
  const db = new Database(x.file);
  expect(indexesAnew(db, () => undefined)).toBe(true);
  db.close();
});
