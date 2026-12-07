import {
  lstatSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import type { Stats } from 'node:fs';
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
}));
vi.mock('node:fs/promises', async (original) => {
  const actual = await original<typeof FsPromises>();
  return {
    ...actual,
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
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

describe('exclusive-copy Windows mark authority', () => {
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
