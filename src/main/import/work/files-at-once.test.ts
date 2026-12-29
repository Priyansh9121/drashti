import { randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openDatabase, type Db } from '../../db/base/database';
import { MediaStore } from '../media/media-store';
import { runImport, type PipelineContext } from './pipeline';

/*
 * Several files read and copied at once (alpha.33): only where the main process says nothing is up, each written to the
 * library in its own turn, and none left on the disk that nothing names. Placeholder bytes only.
 */
let dir: string;
let db: Db;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'drashti-at-once-'));
  mkdirSync(join(dir, 'Media'));
  db = openDatabase(':memory:');
});
afterEach(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

const COUNT = 8;
/** Imports COUNT sounds; the later ones are quicker to read than those before them. `bytes`: what each holds. */
async function bring(
  more: Partial<PipelineContext>,
  bytes = (n: number) => `Placeholder ${String(n)}`,
  wait = (n: number) => 5 * (COUNT - n),
) {
  const media = new MediaStore(db, { dir: join(dir, 'Media'), freeBytes: () => 1024 ** 4 });
  const paths = Array.from({ length: COUNT }, (_, n) => join(dir, `Placeholder ${String(n)}.mp3`));
  paths.forEach((path, n) => writeFileSync(path, bytes(n)));
  let [going, most] = [0, 0];
  /** Which were begun, in their order, and which stopped before they were read. */
  const [begun, stopped]: [number[], number[]] = [[], []];
  const stage = media.stage.bind(media);
  vi.spyOn(media, 'stage').mockImplementation(async (...args) => {
    most = Math.max(most, ++going);
    try {
      const nth = paths.indexOf(args[0]);
      begun.push(nth);
      await new Promise((r) => {
        setTimeout(r, wait(nth));
        args[2]?.addEventListener('abort', r, { once: true });
      });
      if (args[2]?.aborted) stopped.push(nth);
      return await stage(...args);
    } finally {
      going -= 1;
    }
  });
  const run = await runImport({ db, media, runId: randomUUID(), paths, options: {}, ...more });
  const names = db.prepare('SELECT name FROM media ORDER BY rowid').pluck().all() as string[];
  const files = readdirSync(join(dir, 'Media'), { recursive: true, withFileTypes: true }).filter((e) =>
    e.isFile(),
  ).length;
  return { run, names, files, most, begun, stopped };
}

describe('files of one import', () => {
  it('go several at once where nothing is up, into the library in their order', async () => {
    const { run, names, files, most } = await bring({ wide: () => Promise.resolve(true) });
    expect(most).toBeGreaterThan(1);
    expect(run.totals.imported).toBe(COUNT);
    expect(names).toEqual(Array.from({ length: COUNT }, (_, n) => `Placeholder ${String(n)}.mp3`));
    expect(files).toBe(COUNT);
  });

  it('go one after the other while something is up', async () => {
    const { run, most } = await bring({ wide: () => Promise.resolve(false) });
    expect(most).toBe(1);
    expect(run.totals.imported).toBe(COUNT);
  });

  it('that hold the same bytes are one in the library, however they come', async () => {
    const { run, names, files } = await bring({ wide: () => Promise.resolve(true) }, () => 'Placeholder');
    expect(run.totals).toMatchObject({ imported: 1, skipped: COUNT - 1, failed: 0 });
    expect(names).toHaveLength(1);
    expect(files).toBe(1);
  });

  it('that were read before a Cancel came leave nothing behind', async () => {
    let cancelled = false;
    const { run, names, files } = await bring({
      wide: () => Promise.resolve(true),
      isCancelled: () => cancelled,
      onProgress: ({ done }) => (cancelled ||= done >= 2),
      progressEveryMs: 0,
    });
    expect(run.status).toBe('cancelled');
    expect(names.length).toBeLessThan(COUNT);
    expect(files).toBe(names.length);
  });

  it('stop being several as something goes up in the middle of a long one: that one alone goes on, and none is lost', async () => {
    const from = performance.now();
    // Each takes long; something goes up a moment after the first few began.
    const { run, names, files, begun, stopped } = await bring(
      { wide: () => Promise.resolve(performance.now() - from < 150) },
      undefined,
      (n) => (n < 4 ? 500 : 5),
    );
    expect(stopped.length).toBeGreaterThan(0);
    expect(stopped).not.toContain(0);
    // Nothing else is begun until the first is through; then each in its turn, those that were stopped once more.
    expect(begun.slice(stopped.length + 1)).toEqual(Array.from({ length: COUNT - 1 }, (_, n) => n + 1));
    expect(run.totals).toMatchObject({ imported: COUNT, failed: 0 });
    expect(names).toEqual(Array.from({ length: COUNT }, (_, n) => `Placeholder ${String(n)}.mp3`));
    expect(files).toBe(COUNT);
  });
});
