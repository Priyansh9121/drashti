import {
  existsSync,
  lstatSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import type { BigIntStats, Stats } from 'node:fs';
import type * as FsPromises from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { publishDownload } from './link-publication';

// Every byte and FD is real. The wrapper establishes an exact, portable post-writer-close mtime,
// before publication's read-FD snapshot, so restoration cannot accidentally fail on timestamp rounding.
const fixture = vi.hoisted(() => ({
  destination: '',
  closeFailureSource: '',
  completedTarget: '',
  completedBytes: '',
  sourceClosed: false,
  deferredSource: '',
  deferredTarget: '',
  sourceOpen: false,
  unlinkPending: false,
  unlinkRequested: false,
  unlinkFinished: false,
  lifecycleSourceClosed: false,
  deferredRequests: 0,
  actualUnlinks: 0,
  copyBudgetReads: 0,
  beforeUnlinkBytes: '',
  afterUnlinkBytes: '',
  beforeUnlink: undefined as BigIntStats | undefined,
  afterUnlink: undefined as BigIntStats | undefined,
}));
vi.mock('node:fs/promises', async (original) => {
  const actual = await original<typeof FsPromises>();
  const unlinkSource = async () => {
    fixture.beforeUnlinkBytes = readFileSync(fixture.deferredTarget).toString('hex');
    fixture.beforeUnlink = lstatSync(fixture.deferredTarget, { bigint: true });
    await actual.unlink(fixture.deferredSource);
    fixture.actualUnlinks++;
    fixture.afterUnlink = lstatSync(fixture.deferredTarget, { bigint: true });
    fixture.afterUnlinkBytes = readFileSync(fixture.deferredTarget).toString('hex');
    fixture.unlinkFinished = true;
  };
  return {
    ...actual,
    unlink: async (...args: Parameters<typeof actual.unlink>) => {
      if (args[0] !== fixture.deferredSource) return actual.unlink(...args);
      if (fixture.unlinkRequested) throw new Error('Duplicate private-source unlink in lifecycle fixture.');
      fixture.unlinkRequested = true;
      if (fixture.sourceOpen) {
        fixture.deferredRequests++;
        fixture.unlinkPending = true;
      } else await unlinkSource();
    },
    open: async (...args: Parameters<typeof actual.open>) => {
      const handle = await actual.open(...args);
      if (args[0] === fixture.destination && args[1] === 'wx') {
        const close = handle.close.bind(handle);
        handle.close = async () => {
          await close();
          utimesSync(fixture.destination, 10_000, 10_000);
        };
      }
      if (args[0] === fixture.closeFailureSource && args[1] === 'r') {
        const close = handle.close.bind(handle);
        handle.close = async () => {
          await close();
          fixture.sourceClosed = true;
          fixture.completedBytes = readFileSync(fixture.completedTarget).toString('hex');
          throw new Error('Controlled completed-copy FD close refusal.');
        };
      }
      if (args[0] === fixture.deferredSource && args[1] === 'r') {
        fixture.sourceOpen = true;
        const close = handle.close.bind(handle);
        handle.close = async () => {
          await close();
          fixture.sourceOpen = false;
          fixture.lifecycleSourceClosed = true;
          if (fixture.unlinkPending) {
            fixture.unlinkPending = false;
            await unlinkSource();
          }
        };
      }
      return handle;
    },
  };
});
const roots: string[] = [];
afterEach(() => {
  fixture.destination = '';
  fixture.closeFailureSource = '';
  fixture.completedTarget = '';
  fixture.completedBytes = '';
  fixture.sourceClosed = false;
  fixture.deferredSource = '';
  fixture.deferredTarget = '';
  fixture.sourceOpen = false;
  fixture.unlinkPending = false;
  fixture.unlinkRequested = false;
  fixture.unlinkFinished = false;
  fixture.lifecycleSourceClosed = false;
  fixture.deferredRequests = 0;
  fixture.actualUnlinks = 0;
  fixture.copyBudgetReads = 0;
  fixture.beforeUnlinkBytes = '';
  fixture.afterUnlinkBytes = '';
  fixture.beforeUnlink = undefined;
  fixture.afterUnlink = undefined;
  for (const root of roots.splice(0))
    rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

describe('Windows publication lifetime and mark authority', () => {
  it('binds final hardlink metadata after a real private-name unlink deferred until its source FD closes', async () => {
    const root = realpathSync(mkdtempSync(join(tmpdir(), 'drashti-link-deferred-unlink-')));
    roots.push(root);
    const source = join(root, 'source.mp3'),
      target = join(root, 'output.mp3');
    const content = Buffer.alloc(4096, 0x65);
    writeFileSync(source, content);
    fixture.deferredSource = source;
    fixture.deferredTarget = target;
    let published: Awaited<ReturnType<typeof publishDownload>> | undefined;
    let failure: unknown;
    try {
      published = await publishDownload(source, target, {
        freeBytes: () => {
          fixture.copyBudgetReads++;
          throw new Error('No second full copy for a hardlink.');
        },
      });
    } catch (error) {
      failure = error;
    }
    // Every operation is real; only our private unlink's completion follows the source FD's close.
    // Establish the actual unlink/metadata prerequisites separately from the expected success.
    expect(fixture.unlinkRequested).toBe(true);
    expect(fixture.unlinkFinished).toBe(true);
    expect(fixture.actualUnlinks).toBe(1);
    expect(fixture.copyBudgetReads).toBe(0);
    expect(fixture.sourceOpen).toBe(false);
    expect(fixture.lifecycleSourceClosed).toBe(true);
    expect(fixture.unlinkPending).toBe(false);
    expect(fixture.beforeUnlink).toBeDefined();
    expect(fixture.beforeUnlink?.isFile()).toBe(true);
    expect(fixture.afterUnlink?.isFile()).toBe(true);
    expect(fixture.afterUnlink?.dev).toBe(fixture.beforeUnlink?.dev);
    expect(fixture.afterUnlink?.ino).toBe(fixture.beforeUnlink?.ino);
    expect(fixture.afterUnlink?.size).toBe(fixture.beforeUnlink?.size);
    expect(fixture.afterUnlink?.mtimeNs).toBe(fixture.beforeUnlink?.mtimeNs);
    // A real deferred metadata change is a prerequisite for the old ordering to count as RED.
    // A source-close-first candidate need not manufacture a timestamp difference.
    if (fixture.deferredRequests > 0)
      expect(fixture.afterUnlink?.ctimeNs).not.toBe(fixture.beforeUnlink?.ctimeNs);
    expect(fixture.beforeUnlinkBytes).toBe(content.toString('hex'));
    expect(fixture.afterUnlinkBytes).toBe(content.toString('hex'));
    expect(readFileSync(target)).toEqual(content);
    expect(existsSync(source)).toBe(false);
    const detail = JSON.stringify(
      {
        before: fixture.beforeUnlink,
        after: fixture.afterUnlink,
        deferredRequests: fixture.deferredRequests,
        sourceClosed: fixture.lifecycleSourceClosed,
      },
      (_key: string, value: unknown) => (typeof value === 'bigint' ? value.toString() : value),
    );
    expect(failure, `unchanged-byte publication after its own source unlink: ${detail}`).toBeUndefined();
    expect(await published?.current()).toBe(true);
  });

  it('retains a completed public copy if a real input FD closes but its final close result refuses completion', async () => {
    const root = realpathSync(mkdtempSync(join(tmpdir(), 'drashti-link-close-')));
    roots.push(root);
    const source = join(root, 'source.mp3'),
      target = join(root, 'output.mp3');
    const content = Buffer.alloc(4096, 0x65);
    writeFileSync(source, content);
    fixture.closeFailureSource = source;
    fixture.completedTarget = target;
    let failed = false;
    try {
      await publishDownload(source, target, {
        copy: true,
        keepSource: true,
        freeBytes: () => Promise.resolve(100 * 1024 ** 3),
      });
    } catch {
      failed = true;
    }
    expect(fixture.sourceClosed).toBe(true);
    expect(fixture.completedBytes).toBe(content.toString('hex'));
    expect(failed).toBe(true);
    expect(readFileSync(source)).toEqual(content);
    expect(readFileSync(target)).toEqual(content);
  });

  it('refuses same-inode payload bytes changed during its mark even with exact restored mtime', async () => {
    const root = realpathSync(mkdtempSync(join(tmpdir(), 'drashti-link-mark-')));
    roots.push(root);
    const source = join(root, 'source.mp3'),
      target = join(root, 'output.mp3');
    const content = Buffer.alloc(4096, 0x65),
      sentinel = Buffer.alloc(content.length, 0x78);
    writeFileSync(source, content);
    fixture.destination = target;
    let before: Stats | undefined, after: Stats | undefined;
    let exact = false;
    let ctimeChanged = false;
    let failed = false;
    try {
      await publishDownload(source, target, {
        copy: true,
        keepSource: true,
        freeBytes: () => Promise.resolve(100 * 1024 ** 3),
        markCopy: (file) => {
          const original = lstatSync(file, { bigint: true });
          before = lstatSync(file);
          writeFileSync(file, sentinel);
          utimesSync(file, 10_000, 10_000);
          const changed = lstatSync(file, { bigint: true });
          after = lstatSync(file);
          exact = original.mtimeNs === changed.mtimeNs;
          ctimeChanged = original.ctimeNs !== changed.ctimeNs;
          return Promise.resolve();
        },
      });
    } catch {
      failed = true;
    }
    expect(before).toBeDefined();
    expect(after?.ino).toBe(before?.ino);
    expect(after?.size).toBe(content.length);
    // Before the repair this is a completed-payload mutation with identical size and exact mtime.
    // After mark-empty, nonempty default-stream data must be refused before any source byte is written.
    if (before?.size === content.length) {
      expect(after?.size).toBe(before.size);
      expect(exact).toBe(true);
      expect(ctimeChanged).toBe(true);
    } else expect(before?.size).toBe(0);
    expect(failed).toBe(true);
    expect(readFileSync(target)).toEqual(sentinel);
    expect(readFileSync(source)).toEqual(content);
  });
});
