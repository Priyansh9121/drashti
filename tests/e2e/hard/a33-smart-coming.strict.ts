import { expect, test } from '@playwright/test';
import {
  closeSync,
  ftruncateSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  statSync,
  utimesSync,
  writeSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launchApp, operatorPage, operatorReady, type PageGlobals } from '../helpers/helpers';
import { makeClip } from '../helpers/seeing/hall-looks';
import { makeTestImage } from '../helpers/shows/test-media';

/*
 * A smart playlist of a folder of eight files, five of them long videos (alpha.33). A recording of an older iMac showed
 * 31 s of "This playlist is empty", then every row at once: each file has its row at once, says that it waits, and is a
 * row to use a moment later, long before it is copied. The videos are small ones made as long to read as real
 * ones, by an empty box at their end that takes no room on the disk. Placeholder pictures only.
 */
const PADDED = 1024 ** 3;

/** A box of nothing at the end of a video, as large as a film. */
function pad(file: string): void {
  const at = statSync(file).size;
  const header = Buffer.alloc(16);
  header.writeUInt32BE(1, 0);
  header.write('free', 4, 'latin1');
  header.writeBigUInt64BE(BigInt(PADDED), 8);
  const fd = openSync(file, 'r+');
  writeSync(fd, header, 0, header.length, at);
  ftruncateSync(fd, at + PADDED);
  closeSync(fd);
}

test('a smart playlist has a row for each file at once, and each as soon as it is in', async () => {
  test.setTimeout(180_000);
  const folder = join(mkdtempSync(join(tmpdir(), 'drashti-a33-smart-')), 'Placeholder folder');
  mkdirSync(folder);
  const { app } = await launchApp({ DRASHTI_TEST_NO_TEST_SLIDES: '1' });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const files: string[] = [];
    for (let n = 1; n <= 5; n++) {
      const file = makeClip(join(folder, `Placeholder film ${String(n)}.mp4`), 'h264', 1 + n);
      pad(file);
      files.push(file);
    }
    for (let n = 1; n <= 3; n++) {
      const file = join(folder, `Placeholder picture ${String(n)}.png`);
      await makeTestImage(win, file, { color: ['#402010', '#104020', '#102040'][n - 1] ?? '#000000' });
      files.push(file);
    }
    const lain = new Date(Date.now() - 3_600_000);
    for (const file of files) utimesSync(file, lain, lain);
    await win.evaluate(() => {
      const seen: { at: number; rows: number; coming: number; empty: boolean }[] = [];
      Object.assign(globalThis, { a33rows: seen });
      const from = performance.now();
      const look = () => {
        const rows = document.querySelectorAll('[data-testid="open-playlist"] [data-item-row]').length;
        const coming = document.querySelectorAll('[data-testid="coming-row"]').length;
        const empty = (document.querySelector('[data-testid="open-playlist"]')?.textContent ?? '').includes(
          'This playlist is empty',
        );
        const last = seen.at(-1);
        if (last?.rows !== rows || last.coming !== coming || last.empty !== empty)
          seen.push({ at: Math.round(performance.now() - from), rows, coming, empty });
        requestAnimationFrame(look);
      };
      look();
    });
    const made = await win.evaluate(
      async (folder) =>
        (await (globalThis as PageGlobals).drashti.playlists.createSmartFrom([folder])).made[0],
      folder,
    );
    await win.getByTestId('playlist-node').filter({ hasText: 'Placeholder folder' }).click();
    expect(made).toBeDefined();
    const rows = win.getByTestId('open-playlist').getByTestId('playlist-item');
    await expect(rows).toHaveCount(8, { timeout: 120_000 });
    const seen = await win.evaluate(
      () =>
        (globalThis as unknown as { a33rows: { at: number; rows: number; coming: number; empty: boolean }[] })
          .a33rows,
    );
    console.log(JSON.stringify(seen));
    const open = seen.filter((s) => s.rows + s.coming > 0 || s.empty);
    const from = open[0]?.at ?? 0;
    const at = (found: (s: (typeof seen)[number]) => boolean) => (seen.find(found)?.at ?? Infinity) - from;
    console.log(
      JSON.stringify({
        named: at((s) => s.rows + s.coming === 8),
        first: at((s) => s.rows > 0),
        all: at((s) => s.rows === 8),
      }),
    );
    expect(
      seen.filter((s) => s.empty),
      'never said to be empty',
    ).toEqual([]);
    expect(
      open.every((s) => s.rows + s.coming === 8),
      'each file has its row, all the time',
    ).toBe(true);
    // They joined one after the other as each was copied; now all of them once they have held still for half a second.
    expect(
      at((s) => s.rows === 8),
      'all of them to use',
    ).toBeLessThanOrEqual(2500);
    await expect(rows).toHaveText([
      ...[1, 2, 3, 4, 5].map((n) => new RegExp(`Placeholder film ${String(n)}`, 'u')),
      ...[1, 2, 3].map((n) => new RegExp(`Placeholder picture ${String(n)}`, 'u')),
    ]);
    await expect(win.getByTestId('coming-row')).toHaveCount(0);
  } finally {
    await app.close();
  }
});
