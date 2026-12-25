import Database from 'better-sqlite3';
import type { BrowserWindow } from 'electron';
import { ChildProcess, spawn } from 'node:child_process';
import { EventEmitter, once } from 'node:events';
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, onTestFinished, vi } from 'vitest';
import type { FromBackupWorker, ToBackupWorker } from '../../backup/protocol';
import { indexesAnew, indexesAnewAtStart } from '../../db/library/background-rebuild';
import { openDatabase } from '../../db/base/database';
import { LATEST_VERSION } from '../../db/base/migrate';
import { killAndWait } from '../../testing/processes/killed-children';
import { holdRestore, type RestoreOutcome, requestRestore, restoreInTurn } from './backup';
import { openInOrder } from './in-order';

/* The library put in order before Drashti opens (alpha.31): Main waits for it with its hands free, and a window says so. */

const dirs: string[] = [];
const others: ChildProcess[] = [];
afterEach(async () => {
  // Ended first: Windows removes no folder that a process has a file open in.
  await killAndWait(others.splice(0));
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
const options = { schema: LATEST_VERSION, app: '1.0.0', now: new Date() };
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
  // The library that is there now asks to be put in order (a backup taken though damaged can too): never in Main.
  expect(x.posted[1]).toEqual({ type: 'mend', file: x.file });
  expect(x.start).not.toHaveBeenCalled();
  expect(x.said.close(), 'the same window, to its end').toBe(false);
  await x.answers({ type: 'failed', code: 'SQLITE_FULL', message: 'placeholder' });
  expect(x.notInOrder).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ code: 'SQLITE_FULL' }));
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

/* Main alone killed in the middle of a restore: on Windows its process may go on, with Drashti started again beside it. */
it('an earlier start’s restore still goes on: Drashti waits for it behind the same window, though nothing is asked for any more', () => {
  const x = world(true);
  const letGo = holdRestore(x.dir, 0);
  x.open();
  expect(x.make).toHaveBeenCalledExactlyOnceWith('restore');
  expect(x.posted).toEqual([{ type: 'restore', userData: x.dir, schema: LATEST_VERSION, app: '1.0.0' }]);
  expect(x.start).not.toHaveBeenCalled();
  letGo?.();
  const next = world(false);
  holdRestore(next.dir, 0)?.();
  next.open();
  expect(next.start, 'over').toHaveBeenCalledOnce();
  expect(next.make).not.toHaveBeenCalled();
});
/** Another process with the turn to restore, until it is killed, or for `ms`. */
async function another(dir: string, ms = 60_000): Promise<ChildProcess> {
  const held = spawn(
    process.execPath,
    [
      '-e',
      `const db = new (require('better-sqlite3'))(${JSON.stringify(join(dir, 'restore-going-on.lock'))});
       db.exec('BEGIN EXCLUSIVE'); console.log('held'); setTimeout(() => {}, ${String(ms)});`,
    ],
    { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, stdio: ['ignore', 'pipe', 'ignore'] },
  );
  others.push(held);
  await once(held.stdout, 'data');
  return held;
}
/** The Drashti that asked is gone, seen at the look after `looks` others: its process ends, which a throw stands in for. */
function itsDrashtiGone(looks = 0) {
  const kill = vi.spyOn(process, 'kill').mockImplementation(() => {
    if (looks-- > 0) return true;
    throw Object.assign(new Error('placeholder'), { code: 'ESRCH' });
  });
  return vi.spyOn(process, 'exit').mockImplementation(() => {
    kill.mockRestore();
    throw new Error('ended');
  });
}
it('one restore at a time: the system lets go of a killed one’s turn, and one whose Drashti has gone does nothing', async () => {
  const x = restoring();
  const held = await another(x.dir);
  expect(holdRestore(x.dir, 0)).toBeNull();
  held.kill('SIGKILL');
  await once(held, 'exit');

  const ended = itsDrashtiGone();
  expect(() => restoreInTurn(x.dir, options)).toThrow('ended');
  ended.mockRestore();
  expect(existsSync(join(x.dir, 'restore-request.json')), 'left for the next start').toBe(true);
  expect(restoreInTurn(x.dir, options)).toMatchObject({ restored: false, code: 'no-library' });
  const turn = holdRestore(x.dir, 0);
  turn?.();
  expect(turn, 'let go of').not.toBeNull();
});
it('an earlier one that never ends (a dead stick) is waited for a while only: Drashti opens with the library as it is, and says so', async () => {
  const x = restoring();
  await another(x.dir);
  expect(restoreInTurn(x.dir, options, 50)).toMatchObject({
    restored: false,
    code: 'still-copying',
    message: expect.stringContaining('Restart the computer') as string,
  });
  expect(
    existsSync(join(x.dir, 'restore-request.json')),
    'said not to be done: it comes at no later start',
  ).toBe(false);
});
it('an earlier one that moves the library already is waited for to its end', async () => {
  const x = world(false);
  writeFileSync(join(x.dir, 'restore-in-progress.json'), 'placeholder');
  await another(x.dir, 700);
  expect(restoreInTurn(x.dir, options, 50)).not.toMatchObject({ code: 'still-copying' });
});
/** A library, and a restore asked for from a whole backup of it. */
function backedUp() {
  const x = world(false);
  const backup = join(x.dir, 'Placeholder backup');
  mkdirSync(backup);
  copyFileSync(x.file, join(backup, 'drashti.sqlite'));
  const note = { app: '1.0.0', schema: LATEST_VERSION, createdAt: new Date().toISOString(), media: false };
  writeFileSync(join(backup, 'backup.json'), JSON.stringify(note));
  requestRestore(x.dir, backup);
  return { ...x, backup };
}
const its = (dir: string) => statSync(join(dir, 'drashti.sqlite')).ino;
it('one still copying as its Drashti goes stops there: it never moves a library that the next Drashti has open', () => {
  const x = backedUp();
  const was = its(x.dir);
  const ended = itsDrashtiGone(1);
  restoreInTurn(x.dir, options);
  expect(ended).toHaveBeenCalledOnce();
  ended.mockRestore();
  expect(its(x.dir), 'the same file').toBe(was);
  expect(readdirSync(x.dir)).not.toContain('restore-in-progress.json');
});
it('nor does one a later start has left to itself, though its Drashti seems to be there (its number given to another program)', () => {
  const x = backedUp();
  const was = its(x.dir);
  const kill = vi.spyOn(process, 'kill').mockImplementation(() => {
    writeFileSync(join(x.dir, 'restore-left-to-itself'), '');
    return true;
  });
  const exit = vi.spyOn(process, 'exit').mockImplementation(() => {
    throw new Error('ended');
  });
  onTestFinished(() => {
    exit.mockRestore();
    kill.mockRestore();
  });
  restoreInTurn(x.dir, options);
  expect(exit).toHaveBeenCalledOnce();
  expect(its(x.dir), 'the same file').toBe(was);
  expect(readdirSync(x.dir)).not.toContain('restore-in-progress.json');
});

/* A restore asked for happens at that start, or it is gone: none comes at a later one, over what was made since. */
const BESIDE: Record<string, (x: { dir: string }) => unknown> = {
  'nothing else': () => undefined,
  'one that hangs': (x) => another(x.dir),
  'one that was stopped while it copied': (x) => {
    const note = { from: 'Placeholder backup', keptIn: 'Before restore placeholder' };
    writeFileSync(join(x.dir, 'restore-copying.json'), JSON.stringify(note));
  },
  'one that was stopped as it began to move the library': (x) => {
    // As it stood when that one last looked for its Drashti: its journal written, nothing moved yet.
    const stopped = `${x.dir}-stopped`;
    dirs.push(stopped);
    let looks = 0;
    const kill = vi.spyOn(process, 'kill').mockImplementation(() => {
      if (looks++ === 1) cpSync(x.dir, stopped, { recursive: true, preserveTimestamps: true });
      return true;
    });
    restoreInTurn(x.dir, options);
    kill.mockRestore();
    rmSync(x.dir, { recursive: true });
    cpSync(stopped, x.dir, { recursive: true, preserveTimestamps: true });
    expect(readdirSync(x.dir)).toContain('restore-in-progress.json');
    requestRestore(x.dir, join(x.dir, 'Placeholder backup'));
  },
  'a way back that was stopped': (x) => {
    const back = { failedIn: 'Failed restore placeholder', out: [] };
    writeFileSync(
      join(x.dir, 'library-from-before.json'),
      JSON.stringify({ from: 'placeholder', keptIn: 'Before restore placeholder', media: false, back }),
    );
  },
};
it.each(Object.keys(BESIDE))(
  'asked for beside %s: at this start or never, and no later start puts anything back',
  async (what) => {
    const x = backedUp();
    const other = await BESIDE[what]?.(x);
    restoreInTurn(x.dir, options, 50);
    expect(readdirSync(x.dir)).not.toContain('restore-request.json');
    if (other instanceof ChildProcess) {
      expect(readdirSync(x.dir), 'that one moves nothing any more').toContain('restore-left-to-itself');
      other.kill('SIGKILL');
      await once(other, 'exit');
    }
    // Drashti opens, and a song is written.
    const db = openDatabase(x.file);
    db.prepare("INSERT INTO app_meta (key, value) VALUES ('placeholder', 'made since')").run();
    db.close();
    for (const later of ['the next start', 'the one after']) {
      expect(restoreInTurn(x.dir, options, 50), later).toMatchObject({ restored: false });
      const now = openDatabase(x.file);
      expect(now.prepare("SELECT value FROM app_meta WHERE key = 'placeholder'").pluck().get(), later).toBe(
        'made since',
      );
      now.close();
    }
    expect(readdirSync(x.dir)).not.toContain('restore-left-to-itself');
  },
);
