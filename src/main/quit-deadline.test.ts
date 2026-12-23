import { transformSync } from 'esbuild';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type * as workerThreads from 'node:worker_threads';
import { describe, expect, it, vi } from 'vitest';
import { quitDeadline } from './quit-deadline';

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

  it('is one deadline for the windows’ closing and what comes after, each with its own time, and none once the quit is refused', async () => {
    expect(
      await quits(
        `module.exports.quitDeadline(null, 60_000).later(300, mark); still(60_000); process.exit(0);`,
      ),
    ).toEqual({ byItself: false, marked: 'on purpose' });
    expect(
      await quits(`module.exports.quitDeadline(mark, 500).stop(); still(3000); process.exit(0);`),
    ).toEqual({ byItself: true, marked: null });
  }, 60_000);

  it('with no thread to be had, the quit goes on without it', () => {
    threads.none = true;
    try {
      expect(quitDeadline(null)).toBeNull();
    } finally {
      threads.none = false;
    }
  });
});
