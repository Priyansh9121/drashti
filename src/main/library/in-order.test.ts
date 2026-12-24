import Database from 'better-sqlite3';
import type { BrowserWindow } from 'electron';
import { EventEmitter } from 'node:events';
import { mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import type { FromBackupWorker, ToBackupWorker } from '../backup/protocol';
import { indexesAnew, indexesAnewAtStart } from '../db/background-rebuild';
import { openDatabase } from '../db/database';
import { LATEST_VERSION } from '../db/migrate';
import { type RestoreOutcome, requestRestore } from './backup';
import { openInOrder } from './in-order';

/* The library put in order before Drashti opens (alpha.31): Main waits for it with its hands free, and a window says so. */

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});
class Window extends EventEmitter {
  gone = false;
  isDestroyed = () => this.gone;
  /** Pressed closed, or by a quit: whether it went. */
  close = () => {
    let stays = false as boolean;
    this.emit('close', { preventDefault: () => (stays = true) });
    if (!stays) this.destroy();
    return !stays;
  };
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
  let exit: (code: number) => void = () => undefined;
  const start = vi.fn(
    (_restored?: () => RestoreOutcome): BrowserWindow | null => operator as unknown as BrowserWindow,
  );
  const quit = vi.fn();
  const quitRefused = vi.fn();
  const notInOrder = vi.fn();
  const startFailed = vi.fn();
  const open = () => {
    openInOrder({
      file,
      schema: LATEST_VERSION,
      app: '1.0.0',
      worker: () => ({
        post: (message) => posted.push(message),
        onMessage: (listener) => (answer = listener),
        onExit: (listener) => (exit = listener),
        kill,
      }),
      window: make,
      start,
      startFailed,
      quit,
      quitRefused,
      notInOrder,
      log: { info: () => undefined, warn: () => undefined },
    });
  };
  const answers = async (message: FromBackupWorker | null) => {
    if (message) answer(message);
    else exit(1);
    await new Promise((resolve) => setImmediate(resolve));
  };
  return {
    ...{ dir, file, said, operator, posted, kill, make, start, quit, quitRefused, notInOrder, startFailed },
    ...{ open, answers },
  };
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
  expect(x.make).toHaveBeenCalledExactlyOnceWith('in-order');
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
  expect(x.notInOrder).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ code: 'SQLITE_FULL' }));
  expect(x.start).toHaveBeenCalledOnce();
  expect(x.startFailed).toHaveBeenCalledOnce();
});
it('a library a newer Drashti wrote is not touched: the opening says so', () => {
  const x = world(true);
  const db = new Database(x.file);
  db.pragma('user_version = 9999');
  db.close();
  x.open();
  expect(x.make).not.toHaveBeenCalled();
  expect(x.start).toHaveBeenCalledOnce();
});
it('the window closed meanwhile: its process ends and Drashti quits; nothing opens after that, and it is still asked for', async () => {
  const x = world(true);
  x.open();
  expect(x.said.close()).toBe(true);
  expect(x.kill).toHaveBeenCalledOnce();
  expect(x.quit).toHaveBeenCalledOnce();
  await x.answers({ type: 'mended' });
  expect(x.start).not.toHaveBeenCalled();
  const db = new Database(x.file);
  expect(indexesAnew(db, () => undefined)).toBe(true);
  db.close();
});

/* A restore: its copying is the longer wait of the two, and ends in half a library only if it could be broken off. */
const restoring = () => {
  const x = world(true);
  requestRestore(x.dir, join(x.dir, 'Placeholder backup'));
  return x;
};
it('a restore asked for: the library is not touched before it, its window does not close, and Drashti hears what came of it', async () => {
  const x = restoring();
  const was = [statSync(x.file).mtimeMs, readdirSync(x.dir)];
  x.open();
  expect(x.make).toHaveBeenCalledExactlyOnceWith('restore');
  expect([statSync(x.file).mtimeMs, readdirSync(x.dir)]).toEqual(was);
  expect(x.posted).toEqual([{ type: 'restore', userData: x.dir, schema: LATEST_VERSION, app: '1.0.0' }]);
  expect(x.said.close(), 'closed, or a quit').toBe(false);
  expect(x.quitRefused).toHaveBeenCalledOnce();
  expect(x.kill).not.toHaveBeenCalled();
  const outcome = { restored: false, code: 'put-back', message: 'placeholder' } as const;
  await x.answers({ type: 'restore-done', outcome });
  expect(x.start.mock.lastCall?.[0]?.()).toBe(outcome);
  expect(x.said.close(), 'over: a quit as Drashti opens is not held').toBe(true);
});
it('a restore that fails is said by its code; one whose process is gone is gone on with as Drashti opens', async () => {
  const failed = restoring();
  failed.open();
  await failed.answers({ type: 'failed', code: 'EIO', message: 'placeholder' });
  expect(failed.start.mock.lastCall?.[0]).toThrow(expect.objectContaining({ code: 'EIO' }) as Error);
  const gone = restoring();
  gone.open();
  await gone.answers(null);
  expect(gone.start).toHaveBeenCalledExactlyOnceWith(undefined);
});
