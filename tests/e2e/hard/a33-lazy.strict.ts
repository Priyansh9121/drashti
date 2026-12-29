import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { appendFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  importAndGetIds,
  launchApp,
  letTimePass,
  operatorPage,
  operatorReady,
  type PageGlobals,
} from '../helpers/helpers';
import { testFfmpeg } from '../helpers/shows/stream-helpers';

/*
 * Pictures out of sight wait (alpha.33; the owner, 30 Dec 2026: "Lazy load every image below the fold"). A playlist of
 * 2,000 pictures, each a file of its own of 1600 × 900: how many are asked for as it opens, when those in sight are
 * there, what the window's process holds, and whether any place in sight is ever without its picture as the list is
 * scrolled at a hand's pace. A33_PICTURES takes another number. Test patterns only.
 */
const PICTURES = Number(process.env['A33_PICTURES'] ?? '2000');
const OUT = process.env['A31_OUT'];
/** What one call may bring in or add. */
const AT_ONCE = 500;
const say = (line: string) => {
  console.log(`LAZY ${line}`);
  if (OUT) appendFileSync(join(OUT, 'a33-lazy.txt'), `${line}\n`);
};

/** What the window's process holds (MB), as the system counts it, once what nothing holds is cleared up. */
async function heldMb(app: ElectronApplication, win: Page): Promise<number> {
  const cdp = await win.context().newCDPSession(win);
  await cdp.send('HeapProfiler.collectGarbage');
  await cdp.detach();
  await letTimePass(win, 2000, 'what was cleared up is given back');
  return app.evaluate(({ app: a, BrowserWindow }, url) => {
    const pid = BrowserWindow.getAllWindows()
      .find((w) => w.webContents.getURL() === url)
      ?.webContents.getOSProcessId();
    return Math.round((a.getAppMetrics().find((m) => m.pid === pid)?.memory.workingSetSize ?? 0) / 1024);
  }, win.url());
}

/** The list's places: how many there are, how many have an address, and those in sight without their picture. */
const places = (win: Page) =>
  win.evaluate(() => {
    const list = document.querySelector('[data-testid="playlist-items"]');
    if (!list) throw new Error('no list');
    const box = list.getBoundingClientRect();
    const all = [...list.querySelectorAll<HTMLImageElement>('[data-item-preview] img')];
    const inSight = all.filter((img) => {
      const at = img.getBoundingClientRect();
      return at.bottom > box.top && at.top < Math.min(box.bottom, innerHeight);
    });
    return {
      all: all.length,
      asked: all.filter((img) => img.getAttribute('src')).length,
      inSight: inSight.length,
      empty: inSight.filter((img) => !(img.complete && img.naturalWidth > 0)).length,
      tall: list.scrollHeight,
      firstAsked: Boolean(all[0]?.getAttribute('src')),
    };
  });

test('a list of 2,000 pictures asks for those in sight and the next, and lets go of those left behind', async () => {
  test.setTimeout(1_200_000);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-a33-lazy-'));
  const made = spawnSync(testFfmpeg() ?? 'ffmpeg', [
    ...['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=1600x900:r=25'],
    ...['-frames:v', String(PICTURES), '-q:v', '4', join(dir, 'Placeholder %04d.jpg')],
  ]);
  expect(made.status, made.stderr.toString()).toBe(0);
  const { app } = await launchApp({ DRASHTI_TEST_NO_TEST_SLIDES: '1' });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const files = Array.from({ length: PICTURES }, (_, i) =>
      join(dir, `Placeholder ${String(i + 1).padStart(4, '0')}.jpg`),
    );
    const media: string[] = [];
    for (let i = 0; i < files.length; i += AT_ONCE)
      media.push(...(await importAndGetIds(win, files.slice(i, i + AT_ONCE))));
    expect(media.filter((id) => id === '')).toEqual([]);
    await win.evaluate(
      async ({ ids, most }) => {
        const { playlists } = (globalThis as PageGlobals).drashti;
        const list = await playlists.create('Placeholder long', null, false);
        if (!list.ok) throw new Error(list.message);
        for (let i = 0; i < ids.length; i += most) {
          const added = await playlists.addItems(
            list.ids[0] ?? '',
            null,
            ids.slice(i, i + most).map((mediaId) => ({ kind: 'media' as const, mediaId })),
          );
          if (!added.ok) throw new Error(added.message);
        }
      },
      { ids: media, most: AT_ONCE },
    );
    await letTimePass(win, 5000, 'what the import set going is over');

    // What the window asks of the library's files, as the browser itself says it.
    const cdp = await win.context().newCDPSession(win);
    const asked = new Set<string>();
    cdp.on('Network.requestWillBeSent', ({ request }) => {
      if (/^drashti-media:\/\/(media|display|sharp|blur)\//u.test(request.url)) asked.add(request.url);
    });
    await cdp.send('Network.enable');
    const before = await heldMb(app, win);

    // From the press to the first frame in which every place in sight has its picture.
    const firstMs = await win.evaluate(async (count) => {
      const node = [...document.querySelectorAll<HTMLElement>('[data-testid="playlist-node"]')].find((n) =>
        n.textContent.includes('Placeholder long'),
      );
      if (!node) throw new Error('no playlist');
      const from = performance.now();
      node.click();
      for (;;) {
        await new Promise((drawn) => requestAnimationFrame(drawn));
        if (performance.now() - from > 60_000) throw new Error('the pictures in sight never came');
        const list = document.querySelector(`[data-testid="playlist-items"][data-count="${String(count)}"]`);
        if (!list) continue;
        const box = list.getBoundingClientRect();
        const seen = [...list.querySelectorAll<HTMLImageElement>('[data-item-preview] img')].filter((img) => {
          const at = img.getBoundingClientRect();
          return at.bottom > box.top && at.top < Math.min(box.bottom, innerHeight);
        });
        if (seen.length > 0 && seen.every((img) => img.complete && img.naturalWidth > 0))
          return performance.now() - from;
      }
    }, PICTURES);
    await expect.poll(async () => (await places(win)).all, { timeout: 120_000 }).toBe(PICTURES);
    await letTimePass(win, 6000, 'what the opening asked for is there');
    const opened = await places(win);
    const askedAtFirst = asked.size;
    const held = await heldMb(app, win);
    say(
      `open: first ${String(Math.round(firstMs))} ms, asked ${String(askedAtFirst)}, in sight ${String(opened.inSight)}, places with an address ${String(opened.asked)} of ${String(opened.all)}, window ${String(before)} -> ${String(held)} MB`,
    );

    // A hand's pace: a row a frame and a half, some 1,500 px a second, for six seconds.
    const scrolled = await win.evaluate(async () => {
      const list = document.querySelector('[data-testid="playlist-items"]');
      if (!list) throw new Error('no list');
      const box = list.getBoundingClientRect();
      const images = [...list.querySelectorAll<HTMLImageElement>('[data-item-preview] img')];
      const tall = list.scrollHeight;
      let frames = 0;
      let empty = 0;
      const from = performance.now();
      for (let now = from; now - from < 6000; now = await new Promise<number>(requestAnimationFrame)) {
        list.scrollTop = ((now - from) / 1000) * 1500;
        frames++;
        if (
          images.some((img) => {
            const at = img.getBoundingClientRect();
            return at.bottom > box.top && at.top < box.bottom && !(img.complete && img.naturalWidth > 0);
          })
        )
          empty++;
      }
      return { frames, empty, jumped: Math.abs(list.scrollHeight - tall) };
    });
    await letTimePass(win, 1500, 'the list at rest');
    const far = await places(win);
    say(
      `scrolled: ${String(scrolled.empty)} of ${String(scrolled.frames)} frames with a place empty, list ${String(scrolled.jumped)} px other, asked ${String(asked.size)}, places with an address ${String(far.asked)}, window ${String(await heldMb(app, win))} MB`,
    );

    // Thrown to its end: what is there comes, and nothing between is asked for.
    const beforeEnd = asked.size;
    await win.evaluate(() => {
      const list = document.querySelector('[data-testid="playlist-items"]');
      if (list) list.scrollTop = list.scrollHeight;
    });
    await expect.poll(async () => (await places(win)).empty, { timeout: 20_000 }).toBe(0);
    await letTimePass(win, 1500, 'the end of the list at rest');
    say(`its end: ${String(asked.size - beforeEnd)} more asked for`);

    expect(opened.empty, 'every place in sight has its picture').toBe(0);
    expect(askedAtFirst, 'asked for as it opens').toBeLessThanOrEqual(opened.inSight * 3 + 10);
    expect(scrolled.jumped, 'the list is as long as it was').toBeLessThanOrEqual(2);
    expect(scrolled.empty, 'no place in sight is empty at a hand’s pace').toBe(0);
    expect(far.firstAsked, 'the first picture, left far behind, is let go').toBe(false);
    expect(far.asked, 'the places that hold a picture').toBeLessThanOrEqual(far.inSight * 8 + 10);
    expect(asked.size - beforeEnd, 'asked for at its end').toBeLessThanOrEqual(opened.inSight * 3 + 10);
  } finally {
    await app.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
