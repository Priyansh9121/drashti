import { expect, type Page, test } from '@playwright/test';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, createReadStream, mkdirSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { probeMedia } from '../../../src/main/import/media/probe';
import { launchApp, operatorPage, operatorReady, type PageGlobals } from '../helpers/helpers';
import { makeClip } from '../helpers/seeing/hall-looks';
import { testFfmpeg } from '../helpers/shows/stream-helpers';

/*
 * Where the time of bringing in one film of 1 GB goes (alpha.33), from this disk and from another: each step by itself,
 * and the whole import in the app. Figures only: run it with nothing beside it on the computer.
 */
const GB = 1024 ** 3;
const dir = mkdtempSync(join(tmpdir(), 'drashti-a33-figures-'));
const mount = join(dir, 'other disk');
test.afterAll(() => {
  if (process.platform === 'darwin') spawnSync('/usr/bin/hdiutil', ['detach', mount, '-force', '-quiet']);
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

const ffmpeg = () => testFfmpeg() ?? 'ffmpeg';
const ms = async (step: () => unknown): Promise<number> => {
  const from = performance.now();
  await step();
  return Math.round(performance.now() - from);
};
const hash = async (file: string) => {
  const sha = createHash('sha256');
  for await (const chunk of createReadStream(file, { highWaterMark: 1024 * 1024 }))
    sha.update(chunk as Buffer);
  return sha.digest('hex');
};
/** A real film of at least a gigabyte, 17.8 Mbit/s, as a camera makes it. */
function film(path: string): string {
  const piece = makeClip(join(dir, 'piece.mp4'), 'owner', 10);
  const loops = Math.ceil(GB / statSync(piece).size);
  execFileSync(ffmpeg(), [
    ...['-y', '-v', 'error', '-stream_loop', String(loops), '-i', piece],
    ...['-c', 'copy', '-movflags', '+faststart', path],
  ]);
  return path;
}
const bring = (win: Page, path: string) =>
  win.evaluate(async (path) => {
    const { library } = (globalThis as PageGlobals).drashti;
    const from = performance.now();
    const made = await library.importPaths([path]);
    return { took: Math.round(performance.now() - from), made };
  }, path);

test('where the time goes for a film of 1 GB, on this disk and from another', async () => {
  test.skip(process.platform !== 'darwin', 'another disk is made as a Mac makes one');
  test.setTimeout(8 * 60_000);
  const here = film(join(dir, 'Placeholder film here.mp4'));
  mkdirSync(mount);
  const image = join(dir, 'other.sparseimage');
  execFileSync('/usr/bin/hdiutil', [
    ...['create', '-type', 'SPARSE', '-size', '4g', '-fs', 'HFS+', '-volname', 'Placeholder disk'],
    ...['-quiet', image],
  ]);
  execFileSync('/usr/bin/hdiutil', ['attach', image, '-nobrowse', '-quiet', '-mountpoint', mount]);
  const there = join(mount, 'Placeholder film there.mp4');
  copyFileSync(here, there);
  // Not the same bytes as the other, or the second import would find it in the library already.
  execFileSync('/bin/sh', ['-c', 'printf "\\0\\0\\0\\010free" >> "$1"', 'sh', there]);
  for (const [where, file] of Object.entries({ here, there })) {
    const steps = {
      bytes: statSync(file).size,
      look: await ms(() => statSync(file)),
      clone:
        where === 'here' ? await ms(() => execFileSync('/bin/cp', ['-c', file, join(dir, 'cloned')])) : null,
      copy: await ms(() => {
        execFileSync('/bin/dd', [`if=${file}`, `of=${join(dir, 'copied')}`, 'bs=1m'], { stdio: 'ignore' });
      }),
      hash: await ms(() => hash(file)),
      header: await ms(() => probeMedia(file)),
      probe: await ms(() => spawnSync(ffmpeg(), ['-hide_banner', '-i', file])),
      still: await ms(() =>
        spawnSync(ffmpeg(), [
          '-v',
          'error',
          '-y',
          '-ss',
          '2',
          '-i',
          file,
          '-frames:v',
          '1',
          join(dir, 's.jpg'),
        ]),
      ),
      sound: await ms(() =>
        spawnSync(ffmpeg(), [
          '-v',
          'error',
          '-i',
          file,
          '-vn',
          '-af',
          'ebur128=peak=true',
          '-f',
          'null',
          '-',
        ]),
      ),
    };
    console.log(JSON.stringify({ where, steps }));
  }
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_TEST_FAKE_DEVICES: '1' });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    for (const [where, file] of Object.entries({ here, there })) {
      const { took, made } = await bring(win, file);
      expect(made.ok).toBe(true);
      console.log(JSON.stringify({ where, app: took, timings: made.ok ? made.timings : null }));
    }
  } finally {
    await app.close();
  }
});
