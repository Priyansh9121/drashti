import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { QUIT_REMOVAL_MS, removeAtQuit, type QuitRemovalDeps } from './quit-removal';

/*
 * A part-file removed as Drashti quits, just after the FFmpeg writing it was killed (rc1's quit.spec.ts:260 on CI's
 * Windows VM in Black, part 2, run 48043492249: ".<id>.mp4" still there after the quit, both attempts). On Windows the
 * killed FFmpeg holds its file a moment longer and the removal is refused (EBUSY, or EPERM while it is being deleted).
 * A Mac removes an open file at once, so these play Windows' refusals with a stand-in remover and clock.
 */

/** A remover refusing with `code` the first `times` tries, and a clock that moves only by the waits. */
function heldFor(times: number, code = 'EBUSY') {
  let now = 0;
  let refusals = times;
  const waits: number[] = [];
  const removed: string[] = [];
  const deps: QuitRemovalDeps = {
    remove: (path) => {
      if (refusals > 0) {
        refusals -= 1;
        throw Object.assign(new Error(`${code}: resource busy or locked, unlink '${path}'`), { code });
      }
      removed.push(path);
    },
    pause: (ms) => {
      waits.push(ms);
      now += ms;
    },
    now: () => now,
  };
  return { deps, waits, removed };
}

describe('a part-file removed as Drashti quits (Windows holds it a moment after its FFmpeg is killed)', () => {
  it('is removed once Windows lets it go, waiting a little longer each time', () => {
    const held = heldFor(3);
    expect(removeAtQuit('D:\\Saved\\.part.mp4', held.deps)).toBe(true);
    expect(held.removed).toEqual(['D:\\Saved\\.part.mp4']);
    expect(held.waits).toEqual([25, 50, 100]);
  });

  it('waits out EPERM too (a file being deleted while its program still has it)', () => {
    const held = heldFor(2, 'EPERM');
    expect(removeAtQuit('D:\\Saved\\.part.mp4', held.deps)).toBe(true);
    expect(held.waits).toEqual([25, 50]);
  });

  it('stops waiting after QUIT_REMOVAL_MS in all, and leaves it to the next start', () => {
    const held = heldFor(Number.POSITIVE_INFINITY);
    expect(removeAtQuit('D:\\Saved\\.part.mp4', held.deps)).toBe(false);
    expect(held.removed).toEqual([]);
    expect(held.waits.reduce((a, b) => a + b, 0)).toBe(QUIT_REMOVAL_MS);
  });

  it('never waits for any other refusal', () => {
    const held = heldFor(1, 'EIO');
    expect(removeAtQuit('D:\\Saved\\.part.mp4', held.deps)).toBe(false);
    expect(held.waits).toEqual([]);
  });

  it('removes a real file at once, with no wait', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'drashti-quit-removal-')), '.part.mp4');
    writeFileSync(file, 'part');
    expect(removeAtQuit(file)).toBe(true);
    expect(existsSync(file)).toBe(false);
  });

  it('is what the conversions use as Drashti quits, for a part being saved and a copy being made', () => {
    const source = readFileSync(join(__dirname, '../plan/convert-service.ts'), 'utf8');
    const close = source.slice(source.indexOf('  close(): void {'));
    const body = close.slice(0, close.indexOf('\n  }\n'));
    // A combine's pieces go with it, in the same wait.
    expect(body).toMatch(/removeAtQuit\(\[\s*file\.tmp,.*pieces\.folder/su);
    expect(body).toContain('removeAtQuit(running.tmp)');
    expect(body).not.toContain('removeQuietly(');
  });
});
