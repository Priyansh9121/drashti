import { randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, truncateSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { openDatabase } from '../../db/base/database';
import { MediaStore } from '../media/media-store';
import { runImport } from './pipeline';

async function directMediaImport(secondBytes: number) {
  const dir = mkdtempSync(join(tmpdir(), 'drashti-import-lock-'));
  const mediaDir = join(dir, 'Media');
  mkdirSync(mediaDir);
  const first = join(dir, 'Placeholder first.mp4');
  const second = join(dir, 'Placeholder second.mp4');
  writeFileSync(first, 'Placeholder first video bytes');
  writeFileSync(second, 'Placeholder second video bytes');
  truncateSync(second, secondBytes);
  const file = join(dir, 'library.sqlite');
  const db = openDatabase(file);
  const operator = openDatabase(file);
  operator.pragma('busy_timeout = 0');
  const media = new MediaStore(db, { dir: mediaDir, freeBytes: () => 1024 ** 4 });
  const stage = media.stage.bind(media);
  const atStage: { transactionOpen: boolean; operatorWrite: string }[] = [];
  vi.spyOn(media, 'stage').mockImplementation((...args) => {
    if (args[0] === second) {
      let operatorWrite = 'wrote';
      try {
        operator
          .prepare("INSERT INTO app_meta (key, value) VALUES ('placeholder operator edit', 'kept')")
          .run();
      } catch (error) {
        operatorWrite = (error as { code?: string }).code ?? 'failed';
      }
      atStage.push({ transactionOpen: db.inTransaction, operatorWrite });
    }
    return stage(...args);
  });
  try {
    const summary = await runImport({
      db,
      media,
      runId: randomUUID(),
      paths: [first, second],
      options: {},
      // The previous file's group is definitely open; no wall-clock or processor scheduling decides the test.
      batchBudgetMs: 60_000,
      batchClocks: { now: () => 0, cpu: () => 0 },
    });
    expect(summary.totals.imported).toBe(2);
    return atStage;
  } finally {
    operator.close();
    db.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}

describe('operator writes while a direct media import reads its next file', () => {
  it('lets the operator write before a large video is hashed, copied or probed', async () => {
    expect(await directMediaImport(64 * 1024 * 1024)).toEqual([
      { transactionOpen: false, operatorWrite: 'wrote' },
    ]);
  });

  it('keeps small media imports in their existing batch', async () => {
    expect(await directMediaImport(1024)).toEqual([{ transactionOpen: true, operatorWrite: 'SQLITE_BUSY' }]);
  });
});
