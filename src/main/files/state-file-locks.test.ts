import type * as Fs from 'node:fs';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import type * as FsPromises from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { writePriority } from '../app/priority';
import { writeRole } from '../app/role';
import { DEFAULT_APPEARANCE, writeAppearance } from '../appearance/appearance-file';
import { WaitingFile } from '../outputs/setup/screens-setup';
import { initialEngineState } from '../../shared/engine/state';
import { reportReference } from '../../shared/help/report';
import { writeDeckAnimations } from '../import/deck/deck-setting';
import { LiveStateWriter, quitOnPurpose } from '../recovery/live-state';
import { ReportOutbox } from '../report/outbox';
import { writeVideoInputs } from '../video-inputs/video-inputs-file';
import { writePrivateBeside, writePrivateState } from './state-file';
import { writeWhole } from './write-whole';

/*
 * A private state file is written beside it, then moved into place (writePrivateState), or written beside it for its
 * caller to move (writePrivateBeside), and whatever is beside it goes first. On a Windows PC something else can hold a
 * file for a moment (its antivirus or search indexer reading one just written, a backup tool): removing or replacing
 * it answers EBUSY, EPERM or EACCES once, and a moment later it works. One such answer made the whole save fail (codex
 * win27 WIN27-2). Now each of those two steps is tried again after a short wait, three times at most (25, 50, 100 ms:
 * 175 ms more at the very worst for a step, so 350 ms for a save's two, on Main's thread too), and then the error
 * stands; any other error stands at once, and on any other system nothing is tried again. A save that leaves out the
 * flush (the node's last picture, written up to once a second) never waits: losing one costs nothing, the next is a
 * second away (lead 14:0x, reviewer27 NIT-1). The disk here is a real folder; only these answers are made up, where a
 * row says, and the waits are counted, never waited.
 */
type Step = 'rmSync' | 'renameSync' | 'rm';
const trouble = vi.hoisted(() => ({
  /** The answers each step gives next, one a call, before it works. */
  next: { rmSync: [] as string[], renameSync: [] as string[], rm: [] as string[] },
  /** An answer a step gives every time (a lock that does not clear). */
  always: { rmSync: null as string | null, renameSync: null as string | null, rm: null as string | null },
  calls: { rmSync: 0, renameSync: 0, rm: 0 },
  /** The answers a move off Main's thread gives next (renameWhenLetGo), before it works. */
  moves: [] as string[],
  /** The waits asked for (ms), in order, whether on Main's thread or not. */
  waits: [] as number[],
  answer(step: 'rmSync' | 'renameSync' | 'rm'): Error | null {
    this.calls[step]++;
    const code = this.always[step] ?? this.next[step].shift();
    return code ? Object.assign(new Error(`${code}: placeholder answer`), { code }) : null;
  },
}));
vi.mock('node:fs', async (importOriginal) => {
  const real = await importOriginal<typeof Fs>();
  return {
    ...real,
    rmSync: (...args: Parameters<typeof Fs.rmSync>) => {
      const error = trouble.answer('rmSync');
      if (error) throw error;
      real.rmSync(...args);
    },
    renameSync: (...args: Parameters<typeof Fs.renameSync>) => {
      const error = trouble.answer('renameSync');
      if (error) throw error;
      real.renameSync(...args);
    },
  };
});
vi.mock('node:fs/promises', async (importOriginal) => {
  const real = await importOriginal<typeof FsPromises>();
  return {
    ...real,
    rm: async (...args: Parameters<typeof FsPromises.rm>) => {
      const error = trouble.answer('rm');
      if (error) throw error;
      await real.rm(...args);
    },
    rename: async (...args: Parameters<typeof FsPromises.rename>) => {
      const code = trouble.moves.shift();
      if (code) throw Object.assign(new Error(`${code}: placeholder answer`), { code });
      await real.rename(...args);
    },
  };
});
vi.mock('node:timers/promises', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  setTimeout: (ms: number) => {
    trouble.waits.push(ms);
    return Promise.resolve();
  },
}));

const platform = Object.getOwnPropertyDescriptor(process, 'platform');
const onSystem = (name: NodeJS.Platform) => {
  Object.defineProperty(process, 'platform', { ...platform, value: name });
};
let dir = '';
let file = '';
let beside = '';
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'drashti-state-locks-'));
  file = join(dir, 'identity.json');
  beside = `${file}.writing`;
  trouble.next = { rmSync: [], renameSync: [], rm: [] };
  trouble.always = { rmSync: null, renameSync: null, rm: null };
  trouble.calls = { rmSync: 0, renameSync: 0, rm: 0 };
  trouble.moves = [];
  trouble.waits = [];
  // Main's thread waits with Atomics.wait (state-file.ts pause): counted here, never waited.
  vi.spyOn(Atomics, 'wait').mockImplementation((...args: Parameters<typeof Atomics.wait>) => {
    trouble.waits.push(args[3] ?? Infinity);
    return 'timed-out';
  });
  onSystem('win32');
});
afterEach(() => {
  vi.restoreAllMocks();
  if (platform) Object.defineProperty(process, 'platform', platform);
  trouble.next = { rmSync: [], renameSync: [], rm: [] };
  trouble.always = { rmSync: null, renameSync: null, rm: null };
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

/** Words, made when the test runs: nothing here is a real secret, or looks like one. */
const words = (...parts: string[]) => JSON.stringify({ placeholder: parts.join('-') });
const HELD = ['EBUSY', 'EPERM', 'EACCES'];
const steps = (): Record<Step, number> => ({ ...trouble.calls });
/** The code of the error a save stands on, or "none". */
function thrown(save: () => void): string {
  try {
    save();
  } catch (error) {
    return (error as NodeJS.ErrnoException).code ?? String(error);
  }
  return 'none';
}

describe('on Windows, a moment’s lock does not lose a private state save (codex win27 WIN27-2)', () => {
  it.each(HELD)(
    '%s once as what is beside it is removed: tried again, and the file is saved whole',
    (code) => {
      trouble.next.rmSync = [code];
      const text = words('saved', code);
      writePrivateState(file, text);
      expect(readFileSync(file, 'utf8')).toBe(text);
      expect(existsSync(beside)).toBe(false);
      expect(steps()).toEqual({ rmSync: 2, renameSync: 1, rm: 0 });
      expect(trouble.waits).toEqual([25]);
    },
  );

  it.each(HELD)(
    '%s once as the new file replaces the old: tried again, and the new one is in place',
    (code) => {
      writeFileSync(file, words('old'));
      trouble.next.renameSync = [code];
      const text = words('new', code);
      writePrivateState(file, text);
      expect(readFileSync(file, 'utf8')).toBe(text);
      expect(existsSync(beside)).toBe(false);
      expect(steps()).toEqual({ rmSync: 1, renameSync: 2, rm: 0 });
      expect(trouble.waits).toEqual([25]);
    },
  );

  it.each(HELD)(
    '%s once off Main’s thread, as what is beside it is removed: tried again, and it is written',
    async (code) => {
      trouble.next.rm = [code];
      const text = words('beside', code);
      await writePrivateBeside(beside, text);
      expect(readFileSync(beside, 'utf8')).toBe(text);
      expect(steps()).toEqual({ rmSync: 0, renameSync: 0, rm: 2 });
      expect(trouble.waits).toEqual([25]);
    },
  );

  it('a lock that does not clear: four tries, 175 ms of waiting for that step, then its error, the old file kept', async () => {
    writeFileSync(file, words('old'));
    trouble.always.rmSync = 'EBUSY';
    expect(thrown(() => writePrivateState(file, words('new')))).toBe('EBUSY');
    expect(steps()).toEqual({ rmSync: 4, renameSync: 0, rm: 0 });
    expect(trouble.waits).toEqual([25, 50, 100]);
    expect(readFileSync(file, 'utf8')).toBe(words('old'));

    trouble.always.rmSync = null;
    trouble.always.renameSync = 'EPERM';
    trouble.calls = { rmSync: 0, renameSync: 0, rm: 0 };
    trouble.waits = [];
    expect(thrown(() => writePrivateState(file, words('new')))).toBe('EPERM');
    expect(steps()).toEqual({ rmSync: 1, renameSync: 4, rm: 0 });
    expect(trouble.waits).toEqual([25, 50, 100]);
    expect(readFileSync(file, 'utf8')).toBe(words('old'));

    trouble.always.renameSync = null;
    trouble.always.rm = 'EACCES';
    trouble.calls = { rmSync: 0, renameSync: 0, rm: 0 };
    trouble.waits = [];
    await expect(writePrivateBeside(beside, words('new'))).rejects.toMatchObject({ code: 'EACCES' });
    expect(steps()).toEqual({ rmSync: 0, renameSync: 0, rm: 4 });
    expect(trouble.waits).toEqual([25, 50, 100]);
  });

  it('any other error is not a moment’s lock: it stands at once, nothing waited for, the old file kept', async () => {
    writeFileSync(file, words('old'));
    trouble.next.rmSync = ['EIO'];
    expect(thrown(() => writePrivateState(file, words('new')))).toBe('EIO');
    trouble.next.renameSync = ['EIO'];
    expect(thrown(() => writePrivateState(file, words('new')))).toBe('EIO');
    trouble.next.rm = ['EIO'];
    await expect(writePrivateBeside(beside, words('new'))).rejects.toMatchObject({ code: 'EIO' });
    expect(steps()).toEqual({ rmSync: 2, renameSync: 1, rm: 1 });
    expect(trouble.waits).toEqual([]);
    expect(readFileSync(file, 'utf8')).toBe(words('old'));
  });

  it.each(['rmSync', 'renameSync'] as const)(
    'a file with a secret still waits through the whole schedule: %s held three times, then it is saved',
    (step) => {
      writeFileSync(file, words('old'));
      trouble.next[step] = [...HELD];
      const text = words('new', step);
      writePrivateState(file, text);
      expect(readFileSync(file, 'utf8')).toBe(text);
      expect(existsSync(beside)).toBe(false);
      expect(trouble.calls[step]).toBe(4);
      expect(trouble.waits).toEqual([25, 50, 100]);
    },
  );

  it('one save waits 350 ms at the very most: both its steps held three times, then it is saved', () => {
    writeFileSync(file, words('old'));
    trouble.next.rmSync = ['EBUSY', 'EBUSY', 'EBUSY'];
    trouble.next.renameSync = ['EACCES', 'EACCES', 'EACCES'];
    const text = words('new', 'both');
    writePrivateState(file, text);
    expect(readFileSync(file, 'utf8')).toBe(text);
    expect(steps()).toEqual({ rmSync: 4, renameSync: 4, rm: 0 });
    expect(trouble.waits).toEqual([25, 50, 100, 25, 50, 100]);
    expect(trouble.waits.reduce((all, ms) => all + ms, 0)).toBeLessThanOrEqual(350);
  });

  it('a save that leaves out the flush (the node’s last picture, written often) never waits: a lock stands', () => {
    const often = (text: string) => {
      writePrivateState(file, text, { beside, flush: false });
    };
    writeFileSync(file, words('old'));
    for (const code of HELD) {
      trouble.next.rmSync = [code];
      expect(thrown(() => often(words('new')))).toBe(code);
      trouble.next.renameSync = [code];
      expect(thrown(() => often(words('new')))).toBe(code);
    }
    expect(steps()).toEqual({ rmSync: 6, renameSync: 3, rm: 0 });
    expect(trouble.waits).toEqual([]);
    expect(readFileSync(file, 'utf8')).toBe(words('old'));
    // The next one, with nothing in the way, is saved.
    often(words('picture'));
    expect(readFileSync(file, 'utf8')).toBe(words('picture'));
    expect(existsSync(beside)).toBe(false);
  });
});

/*
 * This computer's own settings moved into place as it starts or as the operator chooses (alpha.31): one such answer
 * ended the first start with no window (the role), or lost a colour chosen for the next start, how high Drashti runs,
 * or the change of screens to go back over after a crash.
 */
describe('on Windows, a moment’s lock does not lose one of this computer’s own settings', () => {
  it.each([
    ['the role', 'drashti-role.json', () => writeRole(dir, 'node')],
    ['how high it runs', 'drashti-priority.json', () => writePriority(dir, 'normal')],
    ['the appearance', 'drashti-appearance.json', () => writeAppearance(dir, DEFAULT_APPEARANCE)],
    [
      'a change of screens',
      'keep-screens.json',
      () => new WaitingFile(join(dir, 'keep-screens.json')).keep([]),
    ],
    ['decks with their animations', 'deck-animations.json', () => writeDeckAnimations(dir, true)],
    ['the video inputs', 'drashti-video-inputs.json', () => writeVideoInputs(dir, [])],
  ] as const)('%s: held three times, it is in place; held on, its error stands', (_what, name, write) => {
    const kept = join(dir, name);
    writeFileSync(kept, words('old'));
    trouble.next.renameSync = [...HELD];
    write();
    expect(readFileSync(kept, 'utf8')).not.toBe(words('old'));
    expect(trouble.waits).toEqual([25, 50, 100]);
    trouble.always.renameSync = 'EPERM';
    expect(thrown(write)).toBe('EPERM');
  });
});

/* These say in the log that they could not be kept, and go on. */
describe('on Windows, a moment’s lock does not lose what is kept as Drashti quits, or a report for sending', () => {
  it('the show and the mark of a quit on purpose: each held three times, and the next start finds both', () => {
    const files = { state: join(dir, 'live-state.json'), cleanMark: join(dir, 'live-state.clean') };
    const said: string[] = [];
    const quit = () => {
      const writer = new LiveStateWriter(files, { log: (line) => said.push(line) });
      writer.update(initialEngineState());
      writer.markClean();
      return writer.session;
    };
    // The show's three, the show in its place ('' is no answer: it works), then the mark's.
    trouble.next.renameSync = [...HELD, '', ...HELD];
    const session = quit();
    expect(existsSync(files.state)).toBe(true);
    expect(quitOnPurpose(files)).toBe(session);
    expect(trouble.waits).toEqual([25, 50, 100, 25, 50, 100]);
    expect(said).toEqual([]);
    trouble.always.renameSync = 'EPERM';
    quit();
    expect(said).toHaveLength(2);
    expect(quitOnPurpose(files)).toBe(session);
  });

  it('the show cannot be saved and its half-written file is held: the mark is written all the same', () => {
    const files = { state: join(dir, 'live-state.json'), cleanMark: join(dir, 'live-state.clean') };
    const writer = new LiveStateWriter(files);
    writer.update(initialEngineState());
    trouble.next.renameSync = ['ENOSPC'];
    trouble.always.rmSync = 'EBUSY';
    writer.markClean();
    expect(existsSync(files.state)).toBe(false);
    expect(JSON.parse(readFileSync(files.cleanMark, 'utf8'))).toEqual({ session: writer.session });
  });

  it('a report: held three times, it is kept', () => {
    const said: string[] = [];
    const outbox = new ReportOutbox({
      dir,
      send: () => Promise.reject(new Error('not sent in this test')),
      canSend: () => false,
      onAir: () => false,
      now: () => Date.UTC(2026, 11, 3),
      setTimer: () => () => undefined,
      changed: () => undefined,
      reached: () => undefined,
      log: (line) => said.push(line),
    });
    const id = 'f'.repeat(32);
    trouble.next.renameSync = [...HELD];
    outbox.prepared({
      id,
      reference: reportReference(id),
      prepared: Date.UTC(2026, 11, 3),
      subject: 'Placeholder subject',
      text: 'Placeholder text as reviewed.',
      call: { id, written: Date.UTC(2026, 11, 3), from: 'pro', features: [], files: [] },
    });
    expect(existsSync(join(dir, id, 'report.json'))).toBe(true);
    expect(trouble.waits).toEqual([25, 50, 100]);
    expect(said).toEqual([]);
  });
});

describe('on Windows, a file moved into its place off Main’s thread waits until a scanner lets it go', () => {
  it('held for some seconds, it is in its place, and nothing is left beside it', async () => {
    writeFileSync(file, words('old'));
    trouble.moves = [...HELD, ...HELD];
    await writeWhole(file, words('new'));
    expect(readFileSync(file, 'utf8')).toBe(words('new'));
    expect(trouble.waits).toEqual([25, 50, 100, 500, 1000, 2000]);
    expect(readdirSync(dir)).toEqual(['identity.json']);
  });
});

describe('on a Mac or Linux these answers are not a moment’s lock', () => {
  it.each(['darwin', 'linux'] as const)(
    'on %s each stands at once, as before, nothing waited for',
    async (name) => {
      onSystem(name);
      writeFileSync(file, words('old'));
      for (const code of HELD) {
        trouble.next.rmSync = [code];
        expect(thrown(() => writePrivateState(file, words('new')))).toBe(code);
        trouble.next.renameSync = [code];
        expect(thrown(() => writePrivateState(file, words('new')))).toBe(code);
        trouble.next.rm = [code];
        await expect(writePrivateBeside(beside, words('new'))).rejects.toMatchObject({ code });
      }
      expect(steps()).toEqual({ rmSync: 6, renameSync: 3, rm: 3 });
      expect(trouble.waits).toEqual([]);
      expect(readFileSync(file, 'utf8')).toBe(words('old'));
    },
  );
});
