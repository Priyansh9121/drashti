import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { openDatabase } from '../../db/base/database';
import { probeMedia } from '../media/probe';
import { ComingFiles } from './coming-media';

vi.mock('../media/probe', () => ({ probeMedia: vi.fn() }));

/** Node reads files for the whole main process, the hall's film too, on so many threads (UV_THREADPOOL_SIZE's own). */
const THREADS = 4;

it('files that OneDrive or iCloud must fetch before they can be read leave the hall’s film its threads', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'drashti-looks-'));
  const db = openDatabase(':memory:');
  let [waiting, most] = [0, 0];
  const fetched: (() => void)[] = [];
  vi.mocked(probeMedia).mockImplementation(async () => {
    most = Math.max(most, ++waiting);
    await new Promise<void>((resolve) => fetched.push(resolve));
    waiting--;
    return { kind: 'video', playable: true, format: 'MP4 video' };
  });
  mkdirSync(join(dir, 'Media'));
  const paths = Array.from({ length: 6 }, (_, n) => join(dir, `Placeholder ${String(n)}.mp4`));
  for (const path of paths) writeFileSync(path, 'placeholder');
  const coming = new ComingFiles({
    db,
    mediaDir: join(dir, 'Media'),
    write: (write) => {
      write();
      return Promise.resolve();
    },
    importFiles: () => undefined,
    freeBytes: () => 1024 ** 4,
    up: () => false,
    changed: () => undefined,
    said: () => undefined,
    goneWhileUp: () => undefined,
    readyAgain: () => undefined,
    log: () => undefined,
  });
  try {
    let rows = 0;
    const taken = coming.take(paths).then((given) => {
      rows = given.length;
    });
    await expect
      .poll(() => {
        fetched.shift()?.();
        return rows;
      })
      .toBe(paths.length);
    await taken;
    expect(most).toBeLessThanOrEqual(THREADS / 2);
  } finally {
    coming.stop();
    db.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
});
