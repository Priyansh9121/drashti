import { expect, test, type Page } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import designs from '../every-colour/a31-lower-thirds.json';
import { dispatch, streamWatched } from '../helpers/seeing/hall-looks';
import {
  importAndGetIds,
  launchApp,
  letTimePass,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  setUpScreen,
} from '../helpers/helpers';
import { testFfmpeg } from '../helpers/shows/stream-helpers';
import { aHair } from './never-drawn';

/*
 * The first showing of each lower third with a story of its own (render/films/), on a computer that never drew one, with
 * a full HD video playing under it in the hall and on the stream: no frame late because of it. Beside them two of the
 * Max designs before them. Needs a graphics chip, and a Mac with little else to do; it says its times.
 *   A31_ONLY=LG-02,MX      only these, or all whose names begin so
 *   A31_ONCE=1             each shown once
 *   A31_CPU=4              the hall's and the stream's page slowed so many times
 */
const LATE_MS = 34;
const only = process.env['A31_ONLY']?.split(',');
const slower = Number(process.env['A31_CPU'] ?? 1);
const wanted = designs.filter((d) =>
  only ? only.some((id) => d.id.startsWith(id)) : /^(?:LG|CL|MX-0[12])/u.test(d.id),
);

type Watching = typeof globalThis & { shown?: number[] };

/** The computer keeps what its chip made of a shader for good: each is a hair another at every run. */
const neverDrawn = (page: Page, hair: string) =>
  page.evaluate(({ by, writes }) => {
    const of = WebGL2RenderingContext.prototype;
    // eslint-disable-next-line @typescript-eslint/unbound-method -- called on the context it was asked of, below
    const given = of.shaderSource;
    of.shaderSource = function (shader, source) {
      const other = source.replace(writes, `$&${by} * `);
      if (other === source) console.error(`A shader as the computer may know it: ${source.slice(0, 200)}`);
      given.call(this, shader, other);
    };
  }, aHair(hair));

/** Every frame of the page from now on. */
const watch = (page: Page) =>
  page.evaluate(() => {
    const frames: number[] = [];
    (globalThis as Watching).shown = frames;
    const next = (now: number) => {
      frames.push(now);
      requestAnimationFrame(next);
    };
    requestAnimationFrame(next);
  });
/** Since it was last asked: the longest it stood between two frames (ms), how many stood long; and its video's lost ones. */
const since = (page: Page) =>
  page.evaluate((late) => {
    const { shown: frames = [] } = globalThis as Watching;
    const gaps = frames.slice(1).map((at, i) => at - (frames[i] ?? at));
    frames.splice(0, frames.length - 1);
    return {
      longest: Math.round(Math.max(0, ...gaps)),
      late: gaps.filter((gap) => gap > late).length,
      lost: document.querySelector('video')?.getVideoPlaybackQuality().droppedVideoFrames ?? 0,
    };
  }, LATE_MS);

test('the first showing of each holds no frame of the hall or the stream', async () => {
  test.setTimeout(180_000 + wanted.length * 25_000);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-lt-first-'));
  const { app } = await launchApp({
    DRASHTI_WINDOWED_OUTPUTS: '1',
    DRASHTI_TEST_GPU_COMPOSITING: 'enabled',
  });
  try {
    const file = join(dir, 'Placeholder film.mp4');
    const source = ['-f', 'lavfi', '-i', 'testsrc2=s=1920x1080:r=30:d=30', '-preset', 'ultrafast'];
    const made = spawnSync(testFfmpeg() ?? '', ['-loglevel', 'error', '-nostdin', ...source, file]);
    expect(made.status, made.stderr.toString()).toBe(0);
    const win = await operatorPage(app);
    await operatorReady(win);
    const [mediaId = ''] = await importAndGetIds(win, [file]);
    await setUpScreen(win, 'Main Hall', 0);
    const hall = await outputPage(app);
    await outputReady(hall);
    const known: string[] = [];
    const hair = (1 + Math.random() * 1e-4).toFixed(9);
    await neverDrawn(hall, hair);
    const stream = await streamWatched(app, win);
    await neverDrawn(stream, hair);
    const pages = { hall, stream };
    for (const page of Object.values(pages))
      page.on('console', (said) => {
        if (said.text().startsWith('A shader as')) known.push(said.text());
      });
    if (slower > 1)
      for (const page of Object.values(pages)) {
        const cdp = await page.context().newCDPSession(page);
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: slower });
      }
    for (const page of Object.values(pages)) await watch(page);
    await letTimePass(win, 15_000, 'the show stands still, and what is wanted later is made ready');
    const ahead = { hall: await since(hall), stream: await since(stream) };
    console.log(`made ready, slowed ${String(slower)} times: ${JSON.stringify(ahead)}`);
    expect(
      await dispatch(win, {
        type: 'setBackground',
        background: { kind: 'media', mediaId, media: 'video', fit: 'fill', loop: true },
      }),
    ).toMatchObject({ ok: true });
    await expect
      .poll(() => hall.evaluate(() => document.querySelector('video')?.currentTime ?? 0))
      .toBeGreaterThan(1);
    for (const page of Object.values(pages)) await since(page);
    await letTimePass(win, 3000, 'the video alone');
    console.log(
      `the video alone: ${JSON.stringify({ hall: await since(hall), stream: await since(stream) })}`,
    );
    for (const d of wanted)
      for (const time of process.env['A31_ONCE'] ? ['first'] : ['first', 'second']) {
        const shown = await dispatch(win, {
          type: 'showLowerThird',
          lowerThird: {
            id: `placeholder-first-${d.id}`,
            lines: ['Placeholder Longfirstname Verylongfamilyname', 'Placeholder role', ''],
            look: {
              text: '#ffffff',
              band: '#101828',
              bandOpacity: 1,
              font: 'Noto Sans',
              weight: 700,
              size: 5,
              align: 'left',
              bottom: 8,
              style: `lt30-${d.id}`,
            },
            where: 'both',
            animation: 'slide-left-steady',
          },
        });
        expect(shown, d.id).toMatchObject({ ok: true });
        await letTimePass(win, d.inMs + 300, 'it comes');
        const drawn = await hall.locator(`[data-lt30="${d.id}"]`).getAttribute('data-film');
        const coming = { hall: await since(hall), stream: await since(stream) };
        await dispatch(win, { type: 'hideLowerThird' });
        await expect(hall.locator('[data-lt30]')).toHaveCount(0);
        await letTimePass(win, 500, 'its context is given back');
        const going = { hall: await since(hall), stream: await since(stream) };
        console.log(
          `${d.id} ${d.name}, ${time} (${drawn ?? 'as before'}): coming ${JSON.stringify(coming)}, going ${JSON.stringify(going)}`,
        );
        for (const [name, page] of Object.entries({ hall: coming.hall, stream: coming.stream }))
          expect.soft(page.longest, `${d.id}, ${time}: ${name}, coming`).toBeLessThanOrEqual(LATE_MS);
        for (const [name, page] of Object.entries({ hall: going.hall, stream: going.stream }))
          expect.soft(page.longest, `${d.id}, ${time}: ${name}, going`).toBeLessThanOrEqual(LATE_MS);
      }
    expect(known, 'every shader is one the computer never saw').toEqual([]);
  } finally {
    await app.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
