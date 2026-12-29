import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { appendFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DEFAULT_TIMER_LOOK, type TimerShow } from '../../../src/shared/messages-and-timers/timer-look';
import { readProcesses } from '../../soak/meters';
import { allocated } from '../../soak/one-kind';
import { dispatch, makeClip } from '../helpers/seeing/hall-looks';
import {
  importAndGetIds,
  launchApp,
  letTimePass,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  type PageGlobals,
  setUpScreen,
} from '../helpers/helpers';
import { putFilm, relaunchApp, withOpenings } from '../pictures/opening-folder';
import { setMovement } from '../helpers/shows/placeholder-slides';

/*
 * What a page has taken off and still holds (alpha.33, hard testing). A video or a canvas that is only taken off the
 * page keeps its file, its decoder and its pictures until the page is next cleared up, and a hall's page, which makes
 * next to nothing, may not be for many minutes: with one more at every Next, that is an evening's growth. Nothing is
 * collected here: each has to let go by itself.
 */

type Kept = typeof globalThis & {
  a33Gone?: Set<WeakRef<HTMLVideoElement | HTMLCanvasElement>>;
  a33Made?: Set<WeakRef<HTMLCanvasElement>>;
};

/** Every video and canvas that leaves this page from now on, and every canvas drawn on, is known, and kept by nobody for it. */
const know = (page: Page): Promise<void> =>
  page.evaluate(() => {
    const gone = new Set<WeakRef<HTMLVideoElement | HTMLCanvasElement>>();
    (globalThis as Kept).a33Gone = gone;
    new MutationObserver((changes) => {
      for (const { removedNodes } of changes)
        for (const node of removedNodes) {
          if (!(node instanceof Element)) continue;
          for (const el of [node, ...node.querySelectorAll('video, canvas')])
            if (el instanceof HTMLVideoElement || el instanceof HTMLCanvasElement) gone.add(new WeakRef(el));
        }
    }).observe(document, { childList: true, subtree: true });
    const made = new Set<WeakRef<HTMLCanvasElement>>();
    (globalThis as Kept).a33Made = made;
    const known = new WeakSet<HTMLCanvasElement>();
    const getContext = Reflect.get(HTMLCanvasElement.prototype, 'getContext') as (
      ...how: unknown[]
    ) => unknown;
    Object.assign(HTMLCanvasElement.prototype, {
      getContext(this: HTMLCanvasElement, ...how: unknown[]) {
        if (!known.has(this)) made.add(new WeakRef(this));
        known.add(this);
        return Reflect.apply(getContext, this, how);
      },
    });
  });

/** The canvases drawn on since that are not on the page and hold a picture (a chip's drawing that was given back holds none). */
const aside = (page: Page): Promise<{ many: number; megapixels: number; sizes: string[] }> =>
  page.evaluate(() => {
    const sizes: string[] = [];
    let pixels = 0;
    for (const ref of (globalThis as Kept).a33Made ?? []) {
      const el = ref.deref();
      if (!el || el.isConnected || el.width * el.height < 1e4) continue;
      if (!el.getContext('2d') && el.getContext('webgl2')?.isContextLost() !== false) continue;
      sizes.push(`${String(el.width)}x${String(el.height)}`);
      pixels += el.width * el.height;
    }
    return { many: sizes.length, megapixels: Math.round(pixels / 1e4) / 100, sizes };
  });

interface Held {
  /** Videos off the page with their file still in them, and what they were for. */
  videos: string[];
  /** Canvases off the page with a picture still in them, and its size. */
  canvases: string[];
  megapixels: number;
}
const held = (page: Page): Promise<Held> =>
  page.evaluate(() => {
    const videos: string[] = [];
    const canvases: string[] = [];
    let pixels = 0;
    const each = new Set([...((globalThis as Kept).a33Gone ?? [])].map((ref) => ref.deref()));
    for (const el of each) {
      if (!el || el.isConnected) continue;
      const named = Object.keys(el.dataset).join(' ');
      if (el instanceof HTMLVideoElement) {
        if (el.hasAttribute('src')) videos.push(`${named} ready ${String(el.readyState)}`);
      } else if (el.width * el.height > 0) {
        canvases.push(`${named} ${String(el.width)}x${String(el.height)}`);
        pixels += el.width * el.height;
      }
    }
    return { videos, canvases, megapixels: Math.round(pixels / 1e5) / 10 };
  });

async function hallOpen(): Promise<{ app: ElectronApplication; win: Page; hall: Page }> {
  const { app } = await launchApp({
    DRASHTI_WINDOWED_OUTPUTS: '1',
    DRASHTI_TEST_MOTION_AT_START: 'lively',
    DRASHTI_TEST_GPU_COMPOSITING: 'enabled',
  });
  const win = await operatorPage(app);
  await operatorReady(win);
  await setUpScreen(win, 'Main Hall', 0);
  const hall = await outputPage(app);
  await outputReady(hall);
  await know(hall);
  await know(win);
  return { app, win, hall };
}

async function said(app: ElectronApplication, what: string, pages: Record<string, Page>): Promise<void> {
  const mb = Object.fromEntries(
    (await readProcesses(app)).filter((p) => p.mb > 40).map((p) => [p.name, Math.round(p.mb)]),
  );
  const off = Object.fromEntries(
    await Promise.all(
      Object.entries(pages).map(async ([name, page]) => {
        const { videos, canvases, megapixels } = await held(page);
        return [name, { videos: videos.length, canvases: canvases.length, megapixels }] as const;
      }),
    ),
  );
  const line = JSON.stringify({ what, mb, off });
  console.log(line);
  const out = process.env['A31_OUT'];
  if (out) appendFileSync(out.replace(/[^/]+$/u, 'a33-memory.jsonl'), `${line}\n`);
}

test('each video that was loaded ahead for Next lets go of its file once Next has passed it', async () => {
  test.setTimeout(300_000);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-a33-'));
  const many = 10;
  const files = Array.from({ length: many }, (_, n) =>
    makeClip(join(dir, `Placeholder video ${String(n + 1)}.mp4`), 'owner', 5 + n),
  );
  const { app, win, hall } = await hallOpen();
  const videos = await importAndGetIds(win, files);
  const { playlistId, first } = await win.evaluate(async (ids) => {
    const { playlists } = (globalThis as PageGlobals).drashti;
    const made = await playlists.create('Placeholder evening', null, false);
    if (!made.ok) throw new Error(made.message);
    const playlistId = made.ids[0] ?? '';
    const added = await playlists.addItems(
      playlistId,
      null,
      ids.map((mediaId) => ({ kind: 'media' as const, mediaId })),
    );
    if (!added.ok) throw new Error(added.message);
    return { playlistId, first: (await playlists.items(playlistId))[0]?.id ?? '' };
  }, videos);
  await dispatch(win, { type: 'playItem', playlistId, itemId: first });
  await letTimePass(win, 2500, 'the first video plays, the second is loaded ahead');
  await said(app, 'the first of the videos', { hall, win });
  for (let n = 1; n < many; n++) {
    await dispatch(win, { type: 'next' });
    await letTimePass(win, 1500, 'the video comes in');
  }
  await said(app, `after ${String(many)} videos`, { hall, win });
  const { videos: left } = await held(hall);
  await app.close();
  expect(left, 'videos off the page that still hold their file').toEqual([]);
});

test('a lower third with a light lets go of its films when it goes', async () => {
  test.setTimeout(300_000);
  const { app, win, hall } = await hallOpen();
  // Since session 55 every screen moves Calm: only Bold, which tests alone can ask for, plays a light on a hall.
  await setMovement(app, 'bold');
  await expect(hall.getByTestId('output-root')).toHaveAttribute('data-movement', 'bold');
  let seen = 0;
  await said(app, 'before the lower thirds', { hall, win });
  for (let n = 0; n < 12; n++) {
    await dispatch(win, {
      type: 'showLowerThird',
      lowerThird: {
        id: `placeholder-lt-${String(n)}`,
        lines: [`Placeholder name ${String(n)}`, 'Placeholder role', ''],
        look: {
          ...{ style: 'box', band: '#0b0f1a', bandOpacity: 0.94, accent: '#f5c56b', text: '#ffffff' },
          ...{ font: 'Montserrat', weight: 700, size: 5, align: 'left', bottom: 8 },
        },
        where: 'both',
        animation: ['lt28-golden-streak', 'lt28-glass-ribbon', 'lt28-light-rays'][n % 3],
      },
    });
    await letTimePass(win, 1500, 'it comes');
    seen += await hall.locator('video[data-lt-light-clip]').count();
    await dispatch(win, { type: 'hideLowerThird' });
    await letTimePass(win, 2000, 'it goes');
  }
  await said(app, 'after 12 lower thirds with a light', { hall, win });
  const { videos: left } = await held(hall);
  await app.close();
  expect(seen, 'films of a light on the hall').toBeGreaterThan(0);
  expect(left, 'films off the page that are still held').toEqual([]);
});

test('a lower third that is drawn leaves no picture of it behind', async () => {
  test.setTimeout(300_000);
  const { app, win, hall } = await hallOpen();
  for (let n = 0; n < 12; n++) {
    await dispatch(win, {
      type: 'showLowerThird',
      lowerThird: {
        id: `placeholder-lt-${String(n)}`,
        lines: [`Placeholder name ${String(n)}`, 'Placeholder role', ''],
        look: {
          ...{ style: `lt30-${n % 2 ? 'LG-01' : 'CL-01'}`, band: '#101828', bandOpacity: 1, text: '#ffffff' },
          ...{ font: 'Noto Sans', weight: 700, size: 5, align: 'left', bottom: 8 },
        },
        where: 'both',
        animation: 'slide-left-steady',
      },
    });
    await letTimePass(win, 1500, 'it comes');
    await dispatch(win, { type: 'hideLowerThird' });
    await letTimePass(win, 2500, 'it goes');
  }
  await said(app, 'after 12 drawn lower thirds', { hall, win });
  const { canvases } = await held(hall);
  await app.close();
  expect(canvases, 'canvases off the page that still hold their picture').toEqual([]);
});

test('what a lower third’s words are drawn from is let go with it', async () => {
  test.setTimeout(300_000);
  const { app, win, hall } = await hallOpen();
  const block = async (from: number) => {
    for (let n = from; n < from + 12; n++) {
      await dispatch(win, {
        type: 'showLowerThird',
        lowerThird: {
          id: `placeholder-lt-${String(n)}`,
          lines: [`Placeholder longer name ${String(n)}`, 'Placeholder role', ''],
          look: {
            ...{
              style: `lt30-${n % 2 ? 'LG-01' : 'CL-01'}`,
              band: '#101828',
              bandOpacity: 1,
              text: '#ffffff',
            },
            ...{ font: 'Noto Sans', weight: 700, size: 5, align: 'left', bottom: 8 },
          },
          where: 'both',
          animation: 'slide-left-steady',
        },
      });
      await letTimePass(win, 1200, 'it comes');
      await dispatch(win, { type: 'hideLowerThird' });
      await letTimePass(win, 1800, 'it goes');
    }
    return aside(hall);
  };
  const first = await block(0);
  const second = await block(12);
  console.log(JSON.stringify({ what: 'canvases aside after 12 and 24 lower thirds', first, second }));
  await app.close();
  expect(second.many, 'canvases aside: no more after 24 lower thirds than after 12').toBeLessThanOrEqual(
    first.many,
  );
});

test('an animated timer that has gone leaves no picture of the whole screen behind', async () => {
  test.setTimeout(300_000);
  const { app, win, hall } = await hallOpen();
  await said(app, 'before the timers', { hall, win });
  const shows: TimerShow[] = ['flaps', 'rings', 'flaps', 'rings', 'flaps', 'rings', 'flaps', 'rings'];
  for (const [n, digits] of shows.entries()) {
    const id = await win.evaluate(
      async ({ look, n }) => {
        const { timers } = (globalThis as PageGlobals).drashti;
        const made = await timers.create({
          name: `Placeholder timer ${String(n)}`,
          kind: 'countdown',
          durationMs: 60_000,
          targetTime: null,
          allowsOverrun: false,
          look,
        });
        if (!made.ok) throw new Error(made.message);
        return made.id;
      },
      { n, look: { ...DEFAULT_TIMER_LOOK, digits } },
    );
    await dispatch(win, { type: 'startTimer', timerId: id });
    await dispatch(win, { type: 'showAudienceTimer', timerId: id });
    await hall.locator('canvas[data-timer-show]').first().waitFor({ state: 'attached' });
    await letTimePass(win, 1500, 'it is up');
    await dispatch(win, { type: 'hideAudienceTimer' });
    await letTimePass(win, 1500, 'it goes');
    await win.evaluate((id) => (globalThis as PageGlobals).drashti.timers.remove(id), id);
  }
  await said(app, 'after 8 animated timers', { hall, win });
  const { canvases } = await held(hall);
  await app.close();
  expect(canvases, 'canvases off the page that still hold their picture').toEqual([]);
});

test('the opening’s film is let go once the opening has gone', async () => {
  test.setTimeout(180_000);
  const first = await launchApp({}, withOpenings());
  const before = await operatorPage(first.app);
  await operatorReady(before);
  await putFilm(before, first.userData, 'doors');
  await before.evaluate(() => (globalThis as PageGlobals).drashti.opening.setChoice({ film: 'doors' }));
  await first.app.close();
  const { app } = await relaunchApp(first.userData, {
    DRASHTI_TEST_OPENING: '1',
    DRASHTI_TEST_MOTION_AT_START: 'lively',
  });
  const win = await operatorPage(app);
  await know(win);
  await win.getByTestId('opening').locator('video').waitFor({ state: 'attached', timeout: 20_000 });
  await expect(win.getByTestId('opening')).toHaveCount(0, { timeout: 30_000 });
  await letTimePass(win, 1500, 'the window is there');
  await said(app, 'after the opening', { win });
  const { videos: left } = await held(win);
  await app.close();
  expect(left, 'films off the page that are still held').toEqual([]);
});

/* By hand: A31_REST=1. What stands in memory with a hall open and nothing up, by what holds it; what a clearing-up takes. */
test('what stands at rest', async () => {
  test.skip(process.env['A31_REST'] !== '1', 'started by hand: A31_REST=1');
  test.setTimeout(600_000);
  const { app, win, hall } = await hallOpen();
  const out = mkdtempSync(join(tmpdir(), 'drashti-a33-'));
  const look = async (what: string) => {
    const all = await readProcesses(app);
    console.log(
      `REST ${what}: ${String(Math.round(all.reduce((sum, p) => sum + p.mb, 0)))} MB, ${all.map((p) => `${p.name} ${String(Math.round(p.mb))}`).join(', ')}`,
    );
    const big = Object.fromEntries(all.filter((p) => p.mb > 20).map((p) => [p.name, p.pid]));
    for (const [name, parts] of Object.entries(await allocated(app, join(out, 'rest.json'), big)))
      console.log(
        `  ${name}: ${Object.entries(parts)
          .sort((a, b) => b[1] - a[1])
          .slice(0, 45)
          .map(([part, mb]) => `${part} ${mb.toFixed(1)}`)
          .join(', ')}`,
      );
  };
  await letTimePass(win, 60_000, 'all that is made ready at the start is made');
  console.log(
    await app.evaluate(({ webContents }) =>
      webContents
        .getAllWebContents()
        .map((c) => `${String(c.getOSProcessId())} ${c.getURL().split('/').at(-1)?.split('?')[0] ?? ''}`)
        .join('; '),
    ),
  );
  await look('a minute after the hall is there');
  const lines = await Promise.all([hall, win].map((page) => page.context().newCDPSession(page)));
  for (const line of lines) await line.send('HeapProfiler.collectGarbage');
  await letTimePass(win, 5000, 'cleared up');
  await look('cleared up');
  for (const line of lines) await line.send('Memory.simulatePressureNotification', { level: 'critical' });
  await letTimePass(win, 10_000, 'told that memory is short');
  await look('told that memory is short');
  await app.close();
});
