import { transformSync } from 'esbuild';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type * as workerThreads from 'node:worker_threads';
import { describe, expect, it, vi } from 'vitest';
import { quitDeadline, watchQuit } from './quit-deadline';

/* The last deadline of a quit (alpha.31), in a process of its own whose main thread stands still. */

const threads = vi.hoisted(() => ({ none: false }));
vi.mock('node:worker_threads', async (real) => {
  const actual = await real<typeof workerThreads>();
  return {
    ...actual,
    Worker: class extends actual.Worker {
      constructor(...args: ConstructorParameters<typeof actual.Worker>) {
        if (threads.none) throw new Error('placeholder: no thread to be had');
        super(...args);
      }
    },
  };
});

const { code } = transformSync(readFileSync(join(__dirname, 'quit-deadline.ts'), 'utf8'), {
  loader: 'ts',
  format: 'cjs',
});
/** Runs `then` after the deadline is set; `still(ms)` is a main thread that answers nothing. */
async function quits(then: string) {
  const dir = mkdtempSync(join(tmpdir(), 'drashti-deadline-'));
  const mark = join(dir, 'mark');
  const program = join(dir, 'quit.cjs');
  writeFileSync(
    program,
    `${code}
    const still = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
    const mark = { file: ${JSON.stringify(mark)}, text: 'on purpose' };
    ${then}`,
  );
  const child = spawn(process.execPath, [program], {
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
    stdio: 'ignore',
  });
  const [ended] = (await once(child, 'exit')) as [number | null];
  return { byItself: ended === 0, marked: existsSync(mark) ? readFileSync(mark, 'utf8') : null };
}

describe('the last deadline of a quit', () => {
  it('ends a quit whose main thread stands still, and marks it as one on purpose', async () => {
    expect(await quits(`module.exports.quitDeadline(mark, 300); still(60_000); process.exit(0);`)).toEqual({
      byItself: false,
      marked: 'on purpose',
    });
  }, 30_000);

  it('gives a slow update its own time, and writes over no mark by then', async () => {
    expect(
      await quits(`module.exports.quitDeadline(mark, 800).later(60_000); still(2500); process.exit(0);`),
    ).toEqual({ byItself: true, marked: null });
    expect(
      await quits(`module.exports.quitDeadline(mark, 60_000).later(300); still(60_000); process.exit(0);`),
    ).toEqual({ byItself: false, marked: null });
  }, 60_000);

  // The whole process stands still and comes back later, as in a computer that sleeps: no time of the quit's own.
  const SLEEPS = `require('node:child_process').spawn('/bin/sh', ['-c', 'sleep 4; kill -CONT ' + process.pid]);
    process.kill(process.pid, 'SIGSTOP');`;
  it.skipIf(process.platform === 'win32').each(['quitDeadline', 'watchQuit'])(
    'a computer that sleeps in the middle of a quit and wakes: the quit has its time left (%s)',
    async (which) => {
      expect(
        // 700 ms first: its thread runs by then.
        await quits(
          `module.exports.${which}(mark, 3000); still(700); ${SLEEPS} still(1500); process.exit(0);`,
        ),
      ).toEqual({ byItself: true, marked: null });
    },
    30_000,
  );

  it('taken back, it ends nothing', async () => {
    expect(
      await quits(`module.exports.quitDeadline(mark, 500).stop(); still(3000); process.exit(0);`),
    ).toEqual({ byItself: true, marked: null });
  }, 30_000);

  it('says when its thread runs, and that it came to nothing: the process ends only then', async () => {
    const begun = `const it = module.exports.quitDeadline(mark, 60_000);
      void it.begun.then(() => process.exit(0));
      setTimeout(() => process.exit(1), 20_000);`;
    expect(await quits(begun)).toEqual({ byItself: true, marked: null });
    expect(await quits(`${begun} it.stop();`)).toEqual({ byItself: true, marked: null });
  }, 60_000);

  it('with no thread to be had, the quit goes on without it', () => {
    threads.none = true;
    try {
      expect(quitDeadline(null)).toBeNull();
      expect(watchQuit(null)).not.toThrow();
    } finally {
      threads.none = false;
    }
  });
});

describe('the watch over a quit until its windows have closed (alpha.31)', () => {
  const ENDED = { byItself: false, marked: 'on purpose' };
  const RUNS_ON = { byItself: true, marked: null };
  it.each([
    ['its main thread stands still at once', ENDED, `still(60_000); process.exit(0);`],
    [
      'its main thread stands still a moment later, as a window closes',
      ENDED,
      `setTimeout(() => { still(60_000); process.exit(0); }, 100);`,
    ],
    [
      'the quit was refused and nobody told the watch: the show goes on',
      RUNS_ON,
      `setTimeout(() => process.exit(0), 4000);`,
    ],
    [
      'the same, and long after that something holds the main thread up',
      RUNS_ON,
      `setTimeout(() => { still(3000); process.exit(0); }, 1500);`,
    ],
    [
      'its main thread is slow, never still',
      RUNS_ON,
      `let n = 0; const slow = () => { still(500); if (++n < 8) setTimeout(slow, 40); else process.exit(0); }; slow();`,
    ],
    ['refused while the watch still begins', RUNS_ON, `stop(); still(3000); process.exit(0);`],
    [
      'refused, with the mark of the run before still there',
      { byItself: true, marked: 'another run' },
      `require('node:fs').writeFileSync(mark.file, 'another run'); stop(); process.exit(0);`,
    ],
    [
      'refused, then quit again, and still the second time',
      ENDED,
      `stop(); module.exports.watchQuit(mark, 900); still(60_000); process.exit(0);`,
    ],
  ])(
    '%s',
    async (_, how, then) => {
      expect(await quits(`const stop = module.exports.watchQuit(mark, 900); ${then}`)).toEqual(how);
    },
    30_000,
  );

  const LAST_SECOND = `const { readFileSync } = require('node:fs');
    const marked = () => { try { return readFileSync(mark.file, 'utf8') === mark.text; } catch { return false; } };
    const stop = module.exports.watchQuit(mark, 900); while (!marked()) still(5);`;
  it.each([
    ['lives on', `setTimeout(() => process.exit(0), 2500);`],
    ['is told of a refusal at once', `stop(); process.exit(0);`],
  ])(
    'its main thread comes back in the very last second and %s: no mark stays, or a later crash is a quit on purpose',
    async (_, then) => {
      expect(await quits(`${LAST_SECOND} ${then}`)).toEqual(RUNS_ON);
    },
    30_000,
  );
});
