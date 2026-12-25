import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { expect, it } from 'vitest';
import { makeZip } from '../import/testing/zip-writer';
import { unpackFolderZip } from './unzip';

it.each([
  ['Clip.mp4', 'clip.mp4'],
  ['Videos/Clip.mp4', 'videos/clip.mp4'],
])('preserves both %s and %s with distinct names and their own bytes', async (first, second) => {
  const folder = mkdtempSync(join(tmpdir(), 'drashti-unzip-case-'));
  try {
    const zip = join(folder, 'placeholder.zip');
    writeFileSync(
      zip,
      makeZip([
        { name: first, data: 'first clip bytes' },
        { name: second, data: 'second clip bytes' },
      ]),
    );
    const result = await unpackFolderZip(zip, folder, 'Placeholder clips', {
      maxFiles: 10,
      maxBytes: 1024,
      freeBytes: () => 1024 * 1024,
      keepFree: 0,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.files.map((file) => basename(file)).sort()).toEqual(['Clip.mp4', 'clip (2).mp4']);
    expect(result.files.map((file) => readFileSync(file, 'utf8'))).toEqual([
      'first clip bytes',
      'second clip bytes',
    ]);
  } finally {
    rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
});
