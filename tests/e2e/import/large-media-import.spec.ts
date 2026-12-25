import { createHash } from 'node:crypto';
import {
  createReadStream,
  mkdtempSync,
  readdirSync,
  rmSync,
  statSync,
  truncateSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { expect, test } from '@playwright/test';
import { launchApp, operatorPage, operatorReady, type PageGlobals } from '../helpers/helpers';

/** A valid PCM WAV of generated silence: its header and declared data length agree, including for the large file. */
function generatedWav(file: string, dataBytes: number) {
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + dataBytes, 4);
  header.write('WAVEfmt ', 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(48_000, 24);
  header.writeUInt32LE(96_000, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(dataBytes, 40);
  writeFileSync(file, header);
  truncateSync(file, 44 + dataBytes);
}
async function digest(file: string) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file, { highWaterMark: 1024 * 1024 }))
    hash.update(chunk as Buffer);
  return hash.digest('hex');
}

test('a large direct import keeps complete owned bytes and fresh-worker duplicates keep the same file and media IDs', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'drashti-large-import-'));
  const small = join(dir, 'Placeholder import throughput small.wav');
  const large = join(dir, 'Placeholder import throughput large.wav');
  generatedWav(small, 4096);
  generatedWav(large, 64 * 1024 * 1024);
  const expected = await digest(large);
  const { app, userData } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const layers = await win.evaluate(
      async () => (await (globalThis as PageGlobals).drashti.engine.snapshot()).state.layers,
    );
    const result = await win.evaluate(
      (files) => (globalThis as PageGlobals).drashti.library.importPaths(files),
      [small, large],
    );
    expect(result.ok, JSON.stringify(result)).toBe(true);
    expect(result.ok && result.run.totals).toMatchObject({ imported: 2, failed: 0, media: 2 });
    const before = await win.evaluate(async () =>
      (await (globalThis as PageGlobals).drashti.library.listMedia())
        .filter((item) => item.name.startsWith('Placeholder import throughput '))
        .sort((a, b) => a.name.localeCompare(b.name)),
    );
    expect(before.map((item) => item.name)).toEqual([basename(large), basename(small)]);
    expect(before.every((item) => item.kind === 'audio' && !item.missing && item.unplayable === null)).toBe(
      true,
    );
    const mediaDir = join(userData, 'Media');
    const owned = join(mediaDir, expected.slice(0, 2), `${expected}.wav`);
    expect(statSync(owned).size).toBe(statSync(large).size);
    expect(await digest(owned)).toBe(expected);
    const kept = statSync(owned);
    const again = await win.evaluate(
      (files) => (globalThis as PageGlobals).drashti.library.importPaths(files),
      [small, large],
    );
    expect(again.ok, JSON.stringify(again)).toBe(true);
    expect(again.ok && again.run.totals).toMatchObject({ imported: 0, skipped: 2, failed: 0 });
    const after = await win.evaluate(async () =>
      (await (globalThis as PageGlobals).drashti.library.listMedia())
        .filter((item) => item.name.startsWith('Placeholder import throughput '))
        .sort((a, b) => a.name.localeCompare(b.name)),
    );
    expect(after).toEqual(before);
    const stillKept = statSync(owned);
    expect({ ino: stillKept.ino, mtimeMs: stillKept.mtimeMs, size: stillKept.size }).toEqual({
      ino: kept.ino,
      mtimeMs: kept.mtimeMs,
      size: kept.size,
    });
    expect(await digest(large)).toBe(expected);
    expect(await digest(owned)).toBe(expected);
    const files = readdirSync(mediaDir, { recursive: true, encoding: 'utf8' }).filter((name) =>
      name.endsWith('.wav'),
    );
    expect(files).toHaveLength(2);
    expect(readdirSync(mediaDir).filter((name) => name.startsWith('.importing-'))).toEqual([]);
    expect(
      await win.evaluate(
        async () => (await (globalThis as PageGlobals).drashti.engine.snapshot()).state.layers,
      ),
    ).toEqual(layers);
    console.log(
      'LARGE_MEDIA_IMPORT ' +
        JSON.stringify({
          bytes: stillKept.size,
          sha256: expected,
          imported: 2,
          duplicateSkipped: 2,
          ids: before.map((item) => item.id),
        }),
    );
  } finally {
    await app.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
