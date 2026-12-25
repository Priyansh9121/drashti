import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { writePrivateState } from '../../files/state-file';
import { folderSyncsAsked } from './unit-folder-sync';

// An ordinary unit file: the 'unit' project's setup (vitest.config.ts) stubs F9's folder sync here, as in every one.
it('a flushed save in an ordinary unit test file asks the stub for its folder’s sync: recorded, its file named', () => {
  const dir = mkdtempSync(join(tmpdir(), 'drashti-unit-folder-sync-'));
  try {
    const before = folderSyncsAsked().length;
    const file = join(dir, 'placeholder.json');
    writePrivateState(file, JSON.stringify({ placeholder: 'saved' }));
    expect(folderSyncsAsked().slice(before), 'the save’s folder sync, as the stub recorded it').toEqual([
      { file, later: false },
    ]);
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
});
