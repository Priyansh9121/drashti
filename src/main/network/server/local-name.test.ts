import type * as ChildProcess from 'node:child_process';
import { execFile, spawnSync } from 'node:child_process';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/* This computer's name asked for ahead, in the background (alpha.31): nothing is run, the starts are seen here. */

vi.mock('node:child_process', async (original) => {
  const real = await original<typeof ChildProcess>();
  return { ...real, spawnSync: vi.fn(), execFile: vi.fn() };
});

/** The module as a start has it, nothing known yet; `answer` ends the background question. */
async function started() {
  vi.resetModules();
  vi.mocked(execFile).mockReset();
  vi.mocked(spawnSync).mockReset();
  vi.mocked(spawnSync).mockReturnValue({ status: 0, stdout: 'placeholder-asked\n' } as ReturnType<
    typeof spawnSync
  >);
  const names = await import('./local-name');
  const answer = (error: Error | null, said: string) => {
    const done = vi.mocked(execFile).mock.calls[0]?.at(-1) as (error: Error | null, said: string) => void;
    done(error, said);
  };
  return { ...names, answer };
}

describe('this computer’s local name, asked for ahead', () => {
  let names: Awaited<ReturnType<typeof started>>;
  beforeEach(async () => {
    names = await started();
  });

  it('a Mac’s is known without Main waiting, from the same helper by its full path', () => {
    names.askLocalName('darwin');
    expect(vi.mocked(execFile).mock.calls[0]?.slice(0, 2)).toEqual([
      '/usr/sbin/scutil',
      ['--get', 'LocalHostName'],
    ]);
    names.answer(null, 'Placeholder-Ahead\n');
    expect(names.localName('darwin')).toBe('placeholder-ahead.local');
    expect(spawnSync).not.toHaveBeenCalled();
  });

  it('wanted before the answer, or with none, is asked as before', () => {
    names.askLocalName('darwin');
    expect(names.localName('darwin')).toBe('placeholder-asked.local');
    // The answer coming after changes nothing.
    names.answer(null, 'placeholder-late\n');
    expect(names.localName('darwin')).toBe('placeholder-asked.local');
    expect(spawnSync).toHaveBeenCalledTimes(1);
  });

  it('a failed question leaves it to be asked', () => {
    names.askLocalName('darwin');
    names.answer(new Error('no answer'), '');
    expect(names.localName('darwin')).toBe('placeholder-asked.local');
  });

  it('elsewhere there is nothing to ask', () => {
    names.askLocalName('win32');
    expect(execFile).not.toHaveBeenCalled();
  });
});
