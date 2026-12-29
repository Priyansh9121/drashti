import { expect, test, type Page } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  importAndGetIds,
  launchApp,
  letTimePass,
  openLibrary,
  operatorPage,
  operatorReady,
  type PageGlobals,
} from '../helpers/helpers';
import { testFfmpeg } from '../helpers/shows/stream-helpers';

/*
 * What the owner saw in the library's Media list (alpha.33, 30 Dec 2026): videos just played with a grey film sign for
 * a picture, others with a black square. Every video has a real picture there, kept, and there at once the next time;
 * a black one kept by an older Drashti is made again. Test patterns only.
 */
function film(file: string, black: number, seconds: number): string {
  const made = spawnSync(testFfmpeg() ?? 'ffmpeg', [
    ...['-y', '-v', 'error', '-f', 'lavfi', '-i', `testsrc2=s=640x360:r=25:d=${String(seconds)}`],
    ...(black > 0 ? ['-vf', `drawbox=t=fill:c=black:x=0:y=0:w=iw:h=ih:enable='lt(t,${String(black)})'`] : []),
    ...['-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', file],
  ]);
  if (made.status !== 0) throw new Error(made.stderr.toString());
  return file;
}

/** Of each video's place in the list: no picture, a black one, or a real one, as it is seen (its strip not over it). */
const pictures = (win: Page) =>
  win.getByTestId('video-hover').evaluateAll((all) =>
    Promise.all(
      all.map(async (place) => {
        const name = place.querySelector('[role="slider"]')?.getAttribute('aria-label') ?? '';
        const shown = place.querySelector('img');
        const said = (what: string) =>
          `${name.replace('Browse frames of ', '').replace('.mp4', '')}: ${what}`;
        if (!shown || shown.getClientRects().length === 0 || !(shown.complete && shown.naturalWidth > 0))
          return said('none');
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.src = shown.src;
        await img.decode();
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('no canvas');
        ctx.drawImage(img, 0, 0);
        const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
        let lit = 0;
        for (let i = 0; i < data.length; i += 4)
          if (Math.max(data[i] ?? 0, data[i + 1] ?? 0, data[i + 2] ?? 0) > 60) lit++;
        return said((lit * 4) / data.length > 0.2 ? 'real' : 'black');
      }),
    ).then((found) => found.sort()),
  );

async function mediaList(win: Page) {
  await openLibrary(win);
  await win.getByTestId('library-tab-media').click();
  await expect(win.getByTestId('video-hover')).toHaveCount(3);
  await win.mouse.move(2, 2);
}

test('every video of the Media list has a real picture: black at its start, just played, looked through, and kept black by an older Drashti', async () => {
  test.setTimeout(300_000);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-a33-lazy-videos-'));
  const env = { DRASHTI_TEST_NO_TEST_SLIDES: '1' };
  const real = [
    'Placeholder dark start: real',
    'Placeholder dark throughout: black',
    'Placeholder plain: real',
  ];
  const launched = await launchApp(env);
  const { userData } = launched;
  let { app } = launched;
  try {
    let win = await operatorPage(app);
    await operatorReady(win);
    const [dark = ''] = await importAndGetIds(win, [
      film(join(dir, 'Placeholder dark start.mp4'), 5, 12),
      film(join(dir, 'Placeholder plain.mp4'), 0, 6),
      film(join(dir, 'Placeholder dark throughout.mp4'), 60, 6),
    ]);
    await mediaList(win);
    await expect.poll(() => pictures(win), { timeout: 60_000 }).toEqual(real);

    // Played, and taken off again.
    const send = (command: unknown) =>
      win.evaluate((c) => (globalThis as PageGlobals).drashti.engine.dispatch(c as never), command);
    await send({
      type: 'setBackground',
      background: { kind: 'media', mediaId: dark, media: 'video', fit: 'fit', loop: false },
    });
    await letTimePass(win, 3000, 'the video plays');
    expect(await pictures(win), 'while it plays').toEqual(real);
    await send({ type: 'clearAll' });
    await letTimePass(win, 1500, 'the list as it is after the video');
    expect(await pictures(win), 'just played').toEqual(real);

    // Its strip made (the mouse on the row), and left: its still again, not the strip's first, black picture.
    const row = win.getByTestId('media-row').filter({ hasText: 'Placeholder dark start' });
    await row.hover();
    const strip = row.getByRole('slider');
    await expect(strip).toHaveCSS('background-image', /data:image\/jpeg/u, { timeout: 60_000 });
    await win.mouse.move(2, 2);
    await letTimePass(win, 500, 'the mouse is off the row');
    expect(await pictures(win), 'looked through').toEqual(real);
    await app.close();

    // The next start: all there as the list opens, and no video read for it.
    ({ app } = await launchApp(env, userData));
    win = await operatorPage(app);
    await operatorReady(win);
    await mediaList(win);
    await expect.poll(() => pictures(win), { timeout: 3000 }).toEqual(real);
    await app.close();

    // An older Drashti's: black stills kept in the media folder.
    const stills = readdirSync(userData, { recursive: true, encoding: 'utf8' }).filter((at) =>
      /stills[\\/][0-9a-f]{64}\.jpg$/u.test(at),
    );
    expect(stills).toHaveLength(3);
    const black = join(dir, 'black.jpg');
    expect(
      spawnSync(testFfmpeg() ?? 'ffmpeg', [
        ...['-y', '-v', 'error', '-f', 'lavfi', '-i', 'color=black:s=320x180', '-frames:v', '1', black],
      ]).status,
    ).toBe(0);
    const bytes = readFileSync(black);
    for (const at of stills) writeFileSync(join(userData, at), bytes);
    ({ app } = await launchApp(env, userData));
    win = await operatorPage(app);
    await operatorReady(win);
    await mediaList(win);
    await expect.poll(() => pictures(win), { timeout: 60_000 }).toEqual(real);
  } finally {
    await app.close().catch(() => undefined);
    rmSync(dir, { recursive: true, force: true });
  }
});
