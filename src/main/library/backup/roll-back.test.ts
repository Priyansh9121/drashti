import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { LATEST_VERSION, openDatabase } from '../../db/base/database';
import { PresentationRepo } from '../../db/library/presentations';
import { libraryEmptied } from '../library-problem';
import {
  applyPendingRestore,
  backupLibrary,
  checkBackup,
  FROM_BEFORE,
  LIBRARY_FILE,
  requestRestore,
  restoreNotShown,
  restoreSettled,
  rollBackRestore,
} from './backup';

/*
 * The way back from a restore whose library Drashti cannot use (alpha.31), stopped or refused at each change of the disk.
 * Every next start must find one whole library, with all that belongs to it, and say how it went: never none, which a
 * start would take for a new Drashti and open empty without a word. Placeholder names only.
 */

const disk = vi.hoisted((): { answer: ((op: string, paths: string[]) => string | null) | null } => ({
  answer: null,
}));
vi.mock('node:fs', async (original) => {
  const actual = await original<Record<string, unknown>>();
  const changes = [
    'rename',
    'rm',
    'unlink',
    'rmdir',
    'writeFile',
    'write',
    'open',
    'copyFile',
    'cp',
    'mkdir',
    'chmod',
  ];
  const guarded = changes.map((op) => {
    const name = `${op}Sync`;
    const real = actual[name] as (...args: unknown[]) => unknown;
    return [
      name,
      (...args: unknown[]) => {
        const paths = args.filter((a): a is string => typeof a === 'string');
        const code = disk.answer?.(op, paths);
        if (code) throw Object.assign(new Error(`placeholder: ${code}`), { code });
        return real(...args);
      },
    ];
  });
  return { ...actual, ...(Object.fromEntries(guarded) as object) };
});
afterEach(() => {
  disk.answer = null;
});

const RESTORED = 'Placeholder restored';
const BEFORE = 'Placeholder before';
const NEWEST = 'Placeholder newest, in the journal only';
const at = (minute: number) => new Date(2026, 8, 30, 8, minute);
const start = (d: string, minute: number) =>
  applyPendingRestore(d, { schema: LATEST_VERSION, app: '1.0.0', now: at(minute) });

function add(dir: string, name: string) {
  mkdirSync(join(dir, 'Media'), { recursive: true });
  const db = openDatabase(join(dir, LIBRARY_FILE));
  const repo = new PresentationRepo(db);
  repo.insert({ libraryId: repo.ensureLibrary('Default'), name, groups: [] });
  writeFileSync(join(dir, 'Media', `${name}.txt`), name);
  return { db, repo };
}

/** A data folder just restored, whose library has not opened as it should; made once, and copied for each trial. */
let made = '';
let keptIn = '';
beforeAll(async () => {
  const root = mkdtempSync(join(tmpdir(), 'drashti-roll-back-'));
  const backup = join(root, 'backup');
  const { db } = add(backup, RESTORED);
  const { folder } = await backupLibrary(db, root, {
    mediaDir: join(backup, 'Media'),
    app: '1.0.0',
    schema: LATEST_VERSION,
    now: at(0),
  });
  db.close();
  // The one from before, ended by a power cut: its newest work is in its journal only.
  const live = join(root, 'live');
  const before = add(live, BEFORE);
  before.db.pragma('wal_checkpoint(TRUNCATE)');
  before.repo.insert({ libraryId: before.repo.ensureLibrary('Default'), name: NEWEST, groups: [] });
  const data = join(root, 'data');
  mkdirSync(data);
  for (const suffix of ['', '-wal'])
    copyFileSync(join(live, `${LIBRARY_FILE}${suffix}`), join(data, `${LIBRARY_FILE}${suffix}`));
  cpSync(join(live, 'Media'), join(data, 'Media'), { recursive: true });
  before.db.close();
  writeFileSync(join(data, `${LIBRARY_FILE}.v3.bak`), 'upgrade copy of before');
  writeFileSync(join(data, 'live-state.json'), '{}');
  requestRestore(data, folder);
  const outcome = start(data, 1);
  if (!outcome.restored) throw new Error('not restored');
  ({ keptIn } = outcome);
  writeFileSync(join(data, `${LIBRARY_FILE}-wal`), '');
  writeFileSync(join(data, `${LIBRARY_FILE}.v8.bak`), 'upgrade copy of the restored');
  made = data;
});

/** A trial's own copy of that data folder. Removed at its end: only ever the folder made here. */
function trial<T>(run: (dir: string) => T): T {
  const own = mkdtempSync(join(tmpdir(), 'drashti-roll-back-trial-'));
  try {
    cpSync(made, own, { recursive: true });
    return run(own);
  } finally {
    disk.answer = null;
    rmSync(own, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}

/** A trial for the first change of the disk, the second, and so on; `run` gives false when none was left to stop at. */
function eachChange(run: (dir: string, change: number) => boolean): number {
  let change = 1;
  while (trial((dir) => run(dir, change))) change++;
  return change - 1;
}

/** One whole library there, with its own media and upgrade copy, and nothing half done beside it. */
function whole(dir: string, which: 'before' | 'restored', when: string) {
  const file = join(dir, LIBRARY_FILE);
  expect(existsSync(file), `${when}: a library is there`).toBe(true);
  expect(libraryEmptied(file), when).toBe(false);
  const db = openDatabase(file);
  const names = new PresentationRepo(db).list().map((p) => p.name);
  db.close();
  const before = which === 'before';
  expect(names.sort(), when).toEqual(before ? [BEFORE, NEWEST] : [RESTORED]);
  expect(readdirSync(join(dir, 'Media')), when).toEqual([`${before ? BEFORE : RESTORED}.txt`]);
  expect(
    readdirSync(dir).filter((name) => name.endsWith('.bak')),
    when,
  ).toEqual([`${LIBRARY_FILE}.${before ? 'v3' : 'v8'}.bak`]);
  expect(
    readdirSync(dir).filter((name) => /\.from-before|\.tmp|\.restoring/u.test(name)),
    when,
  ).toEqual([]);
  expect(checkBackup(join(dir, 'Backups', keptIn), LATEST_VERSION), `${when}: the kept one`).toMatchObject({
    ok: true,
  });
}

describe('the way back from a restore (alpha.31)', () => {
  it('stopped at any change of the disk: the next start has one whole library, and says which', () => {
    const ends = new Set<string>();
    const stops = eachChange((dir, change) => {
      let n = 0;
      let when = '';
      disk.answer = (op, paths) => {
        n++;
        if (n === change) when = `stopped at change ${String(n)} (${op} ${basename(paths.at(-1) ?? '')})`;
        return n >= change ? 'EIO' : null;
      };
      rollBackRestore(dir, keptIn, { now: at(2) });
      disk.answer = null;
      if (when === '') return false;
      const next = start(dir, 3);
      if (!next.restored && next.code === 'put-back') {
        expect(next.message, when).toContain('put back the one from before the restore');
        whole(dir, 'before', when);
        expect(restoreNotShown(dir), when).toBeNull();
        ends.add('put back at this start');
      } else if (restoreNotShown(dir)) {
        // Still the restored one: this start is the restoring one again, so who may connect is kept.
        expect(restoreNotShown(dir), when).toMatchObject({ restored: true, keptIn });
        whole(dir, 'restored', when);
        ends.add('the restored one');
      } else {
        whole(dir, 'before', when);
        ends.add('back already');
      }
      return true;
    });
    expect(stops, 'the places it was stopped at').toBeGreaterThan(20);
    expect([...ends]).toEqual(expect.arrayContaining(['put back at this start', 'the restored one']));
  }, 90_000);

  it('no room from any change on: one whole library stays, and the words say which is in use', () => {
    const stops = eachChange((dir, change) => {
      let n = 0;
      let when = '';
      // A full drive still renames and removes; it takes no new bytes.
      disk.answer = (op, paths) => {
        if (['rename', 'rm', 'unlink', 'rmdir', 'chmod'].includes(op)) return null;
        n++;
        if (n === change) when = `no room from ${String(n)} (${op} ${basename(paths.at(-1) ?? '')})`;
        return n >= change ? 'ENOSPC' : null;
      };
      const back = rollBackRestore(dir, keptIn, { now: at(2) });
      disk.answer = null;
      if (when === '') return false;
      expect(existsSync(join(dir, LIBRARY_FILE)), when).toBe(true);
      if (!back.ok) {
        expect(back.message, when).toContain('this computer’s drive is full');
        expect(back.message, when).toContain('the restored one is still in use');
      }
      const next = start(dir, 3);
      const putBack = !next.restored && next.code === 'put-back';
      whole(dir, back.ok || putBack ? 'before' : 'restored', when);
      return true;
    });
    expect(stops).toBeGreaterThan(5);
  }, 90_000);

  it('any one change refused: what moved goes back, and the next start has one whole library', () => {
    eachChange((dir, change) => {
      let n = 0;
      let when = '';
      disk.answer = (op, paths) => {
        n++;
        if (n !== change) return null;
        when = `refused at change ${String(n)} (${op} ${basename(paths.at(-1) ?? '')})`;
        return 'EIO';
      };
      const back = rollBackRestore(dir, keptIn, { now: at(2) });
      disk.answer = null;
      if (when === '') return false;
      expect(existsSync(join(dir, LIBRARY_FILE)), when).toBe(true);
      const next = start(dir, 3);
      // Its media refused alone: the library is back, and what is missing is told of.
      if (back.ok && back.but) {
        expect(back.but, when).toContain(`Backups/${keptIn}`);
        expect(restoreNotShown(dir), when).toBeNull();
        expect(readdirSync(join(dir, 'Media')), `${when}: media of one of them, never none`).toHaveLength(1);
        return true;
      }
      const putBack = !next.restored && next.code === 'put-back';
      whole(dir, back.ok || putBack ? 'before' : 'restored', when);
      return true;
    });
  }, 90_000);

  it('on Windows, every file and folder held for a moment as it is moved: the way back and a restore go through', () => {
    trial((dir) => {
      const platform = vi.spyOn(process, 'platform', 'get').mockReturnValue('win32');
      try {
        const held = new Set<string>();
        disk.answer = (op, [file = '', to = '']) => {
          // Moved; made its user's own; read as it is made sure of on the disk; and the old journals taken away.
          const step =
            op === 'rename' ||
            op === 'chmod' ||
            (op === 'open' && to === 'r+') ||
            (op === 'rm' && file.startsWith(join(dir, `${LIBRARY_FILE}-`)));
          if (!step || held.has(`${op} ${file} > ${to}`)) return null;
          held.add(`${op} ${file} > ${to}`);
          return 'EPERM';
        };
        const outcome = rollBackRestore(dir, keptIn, { now: at(2) });
        expect(outcome).toMatchObject({ ok: true });
        expect(outcome).not.toHaveProperty('but');
        const back = held.size;
        whole(dir, 'before', 'the way back');
        restoreSettled(dir);
        requestRestore(dir, join(dir, 'Backups', keptIn));
        expect(start(dir, 3)).toMatchObject({ restored: true });
        expect(back, 'moves of the way back').toBeGreaterThan(5);
        expect(held.size, 'moves of the restore').toBeGreaterThan(back + 2);
      } finally {
        platform.mockRestore();
      }
    });
  });

  it('its journal held by another program, twice in a row, then let go: the restored one stays until it can', () => {
    trial((dir) => {
      for (const minute of [2, 3]) {
        disk.answer = (op, paths) =>
          op === 'rename' && paths[0] === join(dir, `${LIBRARY_FILE}-wal`) ? 'EBUSY' : null;
        expect(rollBackRestore(dir, keptIn, { now: at(minute) })).toMatchObject({ ok: false });
        disk.answer = null;
        expect(start(dir, minute)).toMatchObject({ restored: false, code: null });
        expect(restoreNotShown(dir)).toMatchObject({ restored: true, keptIn });
      }
      expect(rollBackRestore(dir, keptIn, { now: at(4) })).toMatchObject({ ok: true });
      whole(dir, 'before', 'once let go');
    });
  });

  it('stopped on its way, then held at the next starts: each of them is still the restoring one', () => {
    trial((dir) => {
      const file = join(dir, LIBRARY_FILE);
      const wal = `${file}-wal`;
      let gone = false;
      // Killed at its first move: noted, and the copy whole beside.
      disk.answer = (op, paths) => {
        gone ||= op === 'rename' && paths[0] === wal;
        return gone ? 'EIO' : null;
      };
      rollBackRestore(dir, keptIn, { now: at(2) });
      disk.answer = null;
      expect(existsSync(`${file}.from-before`)).toBe(true);
      // No room to note that it is given up, either.
      disk.answer = (op, paths) =>
        op === 'rename' && paths[0] === wal ? 'EBUSY' : /^(?:open|write)$/u.test(op) ? 'ENOSPC' : null;
      for (const minute of [3, 4]) {
        // Restored: true, so who may connect is taken from the library from before, and its window ends it.
        expect(start(dir, minute)).toMatchObject({ restored: true, keptIn });
        expect(rollBackRestore(dir, keptIn, { now: at(minute) })).toMatchObject({ ok: false });
        expect(restoreNotShown(dir)).toMatchObject({ restored: true, keptIn });
      }
      disk.answer = null;
      restoreSettled(dir);
      expect(start(dir, 5), 'an evening’s work in it is never undone').toMatchObject({
        restored: false,
        code: null,
      });
      // The start after drops the copy beside, and nothing else.
      whole(dir, 'restored', 'after its window');
    });
  });

  it('no library at all after a restore: the one from before goes in', () => {
    trial((dir) => {
      for (const suffix of ['', '-wal']) rmSync(join(dir, `${LIBRARY_FILE}${suffix}`));
      expect(start(dir, 3)).toMatchObject({ restored: false, code: 'put-back' });
      expect(readFileSync(join(dir, `${LIBRARY_FILE}.v3.bak`), 'utf8')).toBe('upgrade copy of before');
      whole(dir, 'before', 'the library gone');
    });
  });

  it('and with that one gone too, no new one in their place without a word', () => {
    trial((dir) => {
      for (const suffix of ['', '-wal']) rmSync(join(dir, `${LIBRARY_FILE}${suffix}`));
      renameSync(join(dir, 'Backups'), join(dir, 'Backups taken away'));
      expect(start(dir, 3)).toMatchObject({ restored: false, code: 'put-back' });
      expect(libraryEmptied(join(dir, LIBRARY_FILE)), 'Drashti says so, and goes').toBe(true);
    });
  });

  it('once the window has shown, the restore is over: the next start is an ordinary one', () => {
    trial((dir) => {
      expect(restoreNotShown(dir)).toMatchObject({ restored: true, keptIn, media: true });
      restoreSettled(dir);
      expect(readdirSync(dir)).not.toContain(FROM_BEFORE);
    });
    // Its note held: it says nothing any more, all the same.
    trial((dir) => {
      disk.answer = (op, paths) => (op === 'rm' && paths[0]?.endsWith(FROM_BEFORE) ? 'EBUSY' : null);
      restoreSettled(dir);
      expect(start(dir, 3)).toEqual({ restored: false, code: null, message: null });
      expect(restoreNotShown(dir)).toBeNull();
      whole(dir, 'restored', 'after its window');
    });
  });
});
