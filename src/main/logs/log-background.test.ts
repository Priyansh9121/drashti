import { appendFileSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import type * as Fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { flushLog, log, logSettled, startLogFile } from './log';

/*
 * Drashti's log written in the background (B016, 16 Dec 2026; main/logs/log.ts): the main process never waits on the disk
 * for a line. On a computer short of memory, moving memory to its disk, one line's appendFileSync held the main process
 * 1.1 s in the Performance check (lower-thirds-29-max), and every slide change and lower third with it.
 */

/** The disk as the background writer finds it: free, busy (each write held until let go), or failing. */
const disk = vi.hoisted(() => ({ busy: false, held: [] as (() => void)[], failing: 0, writes: 0 }));
vi.mock('node:fs', async (importOriginal) => {
  const real = await importOriginal<typeof Fs>();
  return {
    ...real,
    write: (...args: unknown[]) => {
      disk.writes++;
      const go = () => {
        if (disk.failing > 0) {
          disk.failing--;
          (args.at(-1) as (error: Error | null) => void)(
            Object.assign(new Error('EIO: i/o error'), { code: 'EIO' }),
          );
          return;
        }
        (real.write as (...a: unknown[]) => void)(...args);
      };
      if (disk.busy) disk.held.push(go);
      else go();
    },
  };
});

const free = () => {
  disk.busy = false;
  for (const go of disk.held.splice(0)) go();
};
const aTurn = () => new Promise<void>((resolve) => setImmediate(resolve));
const folder = () => mkdtempSync(join(tmpdir(), 'drashti-log-bg-'));
const textOf = (dir: string, name = 'drashti.log') => {
  try {
    return readFileSync(join(dir, name), 'utf8');
  } catch {
    return '';
  }
};
/** A file's lines without their time (each line's own clock time differs from run to run). */
const linesOf = (text: string) =>
  text
    .trimEnd()
    .split('\n')
    .map((l) => l.replace(/^\S+ /u, ''));

afterEach(async () => {
  disk.failing = 0;
  free();
  await logSettled();
  disk.writes = 0;
});

describe('the log written in the background (B016)', () => {
  it('says a line without waiting for the disk; the lines are in the file once written, in the order said', async () => {
    const dir = folder();
    startLogFile(dir, { background: true });
    disk.busy = true;
    log.info('placeholder one');
    log.info('placeholder two');
    await aTurn();
    // The disk is busy: nothing has waited for it, and the lines are not in the file yet.
    expect(disk.held).toHaveLength(1);
    expect(textOf(dir)).toBe('');
    free();
    await logSettled();
    const lines = linesOf(textOf(dir));
    expect(lines[0]).toMatch(/^\[info\] Drashti’s log of \d{4}-\d{2}-\d{2} /u);
    expect(lines.slice(1)).toEqual(['[info] placeholder one', '[info] placeholder two']);
  });

  it('writes the lines said in one turn in one write', async () => {
    const dir = folder();
    startLogFile(dir, { background: true });
    for (let i = 0; i < 50; i++) log.info(`placeholder ${String(i)}`);
    await logSettled();
    expect(disk.writes).toBe(1);
    expect(linesOf(textOf(dir))).toHaveLength(51);
  });

  it('moves to a new part and a new day as a log written at once does: every line once, in its day’s file, in order', async () => {
    const run = async (background: boolean) => {
      const dir = folder();
      let now = new Date(2026, 11, 15, 10).getTime();
      startLogFile(dir, { partBytes: 300, now: () => now, background });
      // The disk busy throughout: each file moves with lines for it still to be written.
      disk.busy = background;
      for (let i = 0; i < 20; i++) log.info(`placeholder ${String(i)}`);
      now = new Date(2026, 11, 16, 0, 0, 1).getTime();
      for (let i = 20; i < 30; i++) log.info(`placeholder ${String(i)}`);
      free();
      await logSettled();
      return Object.fromEntries(readdirSync(dir).map((name) => [name, linesOf(textOf(dir, name))]));
    };
    /** The files in the order written: each day's parts in turn (its first unnumbered), then drashti.log. */
    const written = (name: string) => {
      const m = /^drashti-(\d{4}-\d{2}-\d{2})(?:\.(\d+))?\.log$/u.exec(name);
      return m ? `${m[1] ?? ''} ${(m[2] ?? '1').padStart(4, '0')}` : `~${name}`;
    };
    const atOnce = await run(false);
    const inBackground = await run(true);
    expect(Object.keys(atOnce).length).toBeGreaterThan(3);
    expect(inBackground).toEqual(atOnce);
    const said = Object.keys(inBackground)
      .sort((a, b) => (written(a) < written(b) ? -1 : 1))
      .flatMap((name) => inBackground[name] ?? [])
      .filter((l) => l.startsWith('[info] placeholder '));
    expect(said).toEqual(Array.from({ length: 30 }, (_, i) => `[info] placeholder ${String(i)}`));
  });

  it('at the end, writes at once what is left, in order; a write still going may add its lines again, never lose them', async () => {
    const dir = folder();
    startLogFile(dir, { background: true });
    disk.busy = true;
    log.info('placeholder a');
    await aTurn();
    log.info('placeholder b');
    flushLog();
    const atTheEnd = textOf(dir);
    expect(linesOf(atTheEnd).slice(1)).toEqual(['[info] placeholder a', '[info] placeholder b']);
    // The write that was going (the file's first line and placeholder a, said in one turn), if it reaches the disk
    // after all, adds its own lines once more: nothing else.
    free();
    await logSettled();
    const [first = '', a = ''] = atTheEnd.split('\n');
    expect(textOf(dir)).toBe(`${atTheEnd}${first}\n${a}\n`);
  });

  it('never writes over another Drashti’s lines in the same file (a second one started on this data folder: F1)', async () => {
    const dir = folder();
    startLogFile(dir, { background: true });
    log.info('placeholder one');
    await logSettled();
    // The other Drashti's line, at the file's end as appendFileSync puts it, then this one's next.
    appendFileSync(join(dir, 'drashti.log'), 'placeholder from the other one\n');
    log.info('placeholder two');
    await logSettled();
    expect(linesOf(textOf(dir)).slice(1)).toEqual([
      '[info] placeholder one',
      'from the other one',
      '[info] placeholder two',
    ]);
  });

  it('a write that fails never stops the lines after it, and leaves no gap in the file', async () => {
    const dir = folder();
    startLogFile(dir, { background: true });
    disk.failing = 1;
    log.info('placeholder lost');
    await logSettled();
    log.info('placeholder after');
    await logSettled();
    expect(textOf(dir)).toContain('[info] placeholder after');
    expect(textOf(dir)).not.toContain('placeholder lost');
    expect(textOf(dir)).not.toContain('\0');
  });

  it('writes each line at once unless asked (the end-to-end tests read the log as Drashti runs)', () => {
    const dir = folder();
    startLogFile(dir);
    disk.busy = true;
    log.info('placeholder at once');
    expect(textOf(dir)).toContain('[info] placeholder at once');
    expect(disk.held).toHaveLength(0);
  });

  it('is how Drashti writes its log, but where a test keeps a copy of it', () => {
    const main = readFileSync(join(__dirname, '../index.ts'), 'utf8');
    const copy = main.indexOf("const testLogCopy = packaged() ? undefined : sw('DRASHTI_TEST_LOG_COPY');");
    const started = main.indexOf(
      "startLogFile(join(app.getPath('userData'), 'logs'), { background: testLogCopy === undefined });",
    );
    expect(copy).toBeGreaterThan(0);
    expect(started).toBeGreaterThan(copy);
  });
});
