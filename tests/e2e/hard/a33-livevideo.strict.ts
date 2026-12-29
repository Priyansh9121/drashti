import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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
import { oldComputer } from '../helpers/old-computer';
import { dispatch } from '../helpers/seeing/hall-looks';
import { testFfmpeg } from '../helpers/shows/stream-helpers';

/*
 * A video on the hall all evening (alpha.33; the owner's iMac of 2019 with its small graphics chip): what its picture in
 * LIVE has the operator window draw, and how it goes up on a computer that is busy. Generated colours only.
 */
test.use({ screenshot: 'off', trace: 'off', video: 'off' });

const VIDEO = '[data-layer="background"] video';
interface Frame {
  at: number;
  media: number;
}
interface Watched {
  frames: Frame[];
  /** Jumps begun once it had played: its picture stands still until each has landed. */
  jumps: number;
}
type Own = typeof globalThis & { video33?: Watched & { stop: () => void } };

/** From now on: each frame that a background video put up after this shows on this page, and its jumps. */
const watch = (page: Page) =>
  page.evaluate((video) => {
    const own = globalThis as Own;
    own.video33?.stop();
    const root = document.querySelector('[data-testid="live-preview"], [data-testid="output-root"]');
    if (!root) throw new Error('no picture');
    const known = new WeakSet(root.querySelectorAll<HTMLVideoElement>(video));
    let on = true;
    const seen = { frames: [] as Frame[], jumps: 0 };
    const look = new MutationObserver(() => {
      for (const v of root.querySelectorAll<HTMLVideoElement>(video)) {
        if (known.has(v)) continue;
        known.add(v);
        let played = false;
        v.addEventListener('playing', () => (played = true));
        v.addEventListener('seeking', () => {
          if (on && played) seen.jumps++;
        });
        const next = () =>
          v.requestVideoFrameCallback((_now, m) => {
            if (!on) return;
            seen.frames.push({ at: performance.timeOrigin + m.expectedDisplayTime, media: m.mediaTime });
            next();
          });
        next();
      }
    });
    look.observe(root, { subtree: true, childList: true });
    own.video33 = Object.assign(seen, {
      stop: () => {
        on = false;
        look.disconnect();
      },
    });
  }, VIDEO);
const watched = (page: Page): Promise<Watched> =>
  page.evaluate(() => {
    const seen = (globalThis as Own).video33;
    seen?.stop();
    return { frames: seen?.frames ?? [], jumps: seen?.jumps ?? 0 };
  });
const stillest = (frames: Frame[]) =>
  Math.max(0, ...frames.slice(1).map((f, i) => f.at - (frames[i]?.at ?? f.at)));

async function withVideos(
  run: (s: {
    app: ElectronApplication;
    win: Page;
    hall: Page;
    dir: string;
    /** Puts up the next of three; when the engine has it begun (ms). */
    up: () => Promise<number>;
  }) => Promise<void>,
): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'drashti-livevideo-'));
  const { app } = await launchApp({
    DRASHTI_WINDOWED_OUTPUTS: '1',
    DRASHTI_TEST_MOTION_AT_START: 'lively',
    DRASHTI_TEST_GPU_COMPOSITING: 'enabled',
    DRASHTI_TEST_BRISK: '1',
  });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await setUpScreen(win, 'Main Hall', 0);
    const hall = await outputPage(app);
    await outputReady(hall);
    const files = ['A', 'B', 'C'].map((name, i) => {
      const path = join(dir, `Placeholder ${name}.mp4`);
      const picture = `gradients=s=1920x1080:r=30:d=30:seed=${String(i + 3)}:speed=0.02`;
      const coded = '-c:v libx264 -preset superfast -pix_fmt yuv420p -g 60 -b:v 10M -movflags +faststart';
      const made = spawnSync(
        testFfmpeg() ?? '',
        ['-loglevel', 'error', '-nostdin', '-y', '-f', 'lavfi', '-i', picture, ...coded.split(' '), path],
        { timeout: 300_000 },
      );
      if (made.status !== 0) throw new Error(made.stderr.toString());
      return path;
    });
    const ids = await importAndGetIds(win, files);
    let next = 0;
    const up = async () => {
      const mediaId = ids[next++ % ids.length] ?? '';
      await dispatch(win, {
        type: 'setBackground',
        background: { kind: 'media', mediaId, media: 'video', fit: 'fill', loop: true },
      });
      return win.evaluate(async () => {
        const { state } = await (globalThis as PageGlobals).drashti.engine.snapshot();
        const { background } = state.layers;
        if (background?.kind !== 'media') throw new Error('no video up');
        return background.startedAt;
      });
    };
    await letTimePass(win, 12_000, 'the start is over');
    await run({ app, win, hall, dir, up });
  } finally {
    await app.close();
    rmSync(dir, { recursive: true });
  }
}

test('a frame of the video in LIVE has its own rectangle drawn, and nothing of the window', async () => {
  test.setTimeout(240_000);
  await withVideos(async ({ app, win, hall, dir, up }) => {
    const cdp = await app.context().newCDPSession(win);
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 2048,
      height: 1152,
      deviceScaleFactor: 2,
      mobile: false,
    });
    await up();
    const drawn = async (what: string) => {
      await letTimePass(win, 6000, 'it plays, and nothing else moves');
      await app.evaluate(({ contentTracing }) =>
        contentTracing.startRecording({
          included_categories: ['viz', 'disabled-by-default-viz.quads'],
          excluded_categories: ['*'],
        }),
      );
      await letTimePass(win, 4000, 'it plays');
      const file = join(dir, 'trace.json');
      await app.evaluate(({ contentTracing }, to) => contentTracing.stopRecording(to), file);
      interface Pass {
        output_rect: number[];
        damage_rect: number[];
      }
      const { traceEvents } = JSON.parse(readFileSync(file, 'utf8')) as {
        traceEvents: {
          name: string;
          ph: string;
          ts: number;
          args: { snapshot?: { frame?: { render_passes?: Pass[] } } };
        }[];
      };
      const count = (name: string) => traceEvents.filter((e) => e.name === name && e.ph === 'X').length;
      const area = (r: number[] = []) => (r[2] ?? 0) * (r[3] ?? 0);
      // The window's own frames, by its size. As the recording begins it asks for each window whole, once.
      const from = Math.min(...traceEvents.filter((e) => e.ts > 0).map((e) => e.ts));
      const all = traceEvents.flatMap((e) => {
        const pass = e.args.snapshot?.frame?.render_passes?.at(-1);
        return pass?.output_rect[2] === 4096
          ? [{ at: (e.ts - from) / 1000, area: area(pass.damage_rect) }]
          : [];
      });
      const own = all.filter((f) => f.at > 500);
      const whole = all.filter((f) => f.area > 4_000_000).map((f) => f.at.toFixed(0));
      const live = await win.evaluate((video) => {
        const box = document.querySelector(`[data-testid="live-preview"] ${video}`)?.getBoundingClientRect();
        return (box?.width ?? 0) * (box?.height ?? 0) * 4;
      }, VIDEO);
      const seen = {
        shown: count('SkiaOutputSurfaceImplOnGpu::SwapBuffers'),
        passes: count('SkiaOutputSurfaceImplOnGpu::FinishPaintRenderPass'),
        painted: own.reduce((sum, f) => sum + f.area, 0) / 105,
      };
      console.log(
        `${what}: ${String(seen.shown)} frames of window and hall in 4 s, ${String(seen.passes)} pictures put together first, the window drew ${String(own.length)} times, ${(seen.painted / 1000).toFixed(1)} thousand px for each frame of the video (LIVE is ${(live / 1000).toFixed(0)}); whole at ${whole.join(' ')} ms`,
      );
      expect(seen.shown, `${what}: it plays`).toBeGreaterThan(100);
      expect.soft(seen.passes / seen.shown, `${what}: pictures put together`).toBeLessThan(0.1);
      expect.soft(seen.painted / live, `${what}: the window's own drawing`).toBeLessThan(0.2);
    };
    await drawn('the video alone');
    await win.evaluate(async () => {
      const d = (globalThis as PageGlobals).drashti;
      const made = await d.library.newFromWords('Placeholder A', 'Placeholder words over it');
      if (!made.ok) throw new Error(made.message);
      await d.engine.dispatch({ type: 'goLive', presentationId: made.id, slideIndex: 0 });
    });
    await expect(hall.getByText('Placeholder words over it').first()).toBeVisible();
    await drawn('words over it');
    await win.getByTestId('tool-rail-timers').first().click();
    await drawn('words over it, Timers open');
  });
});

test('a video that begins a little late plays on into step: it never stands still again', async () => {
  test.setTimeout(240_000);
  await withVideos(async ({ win, hall, up }) => {
    // The first of an evening comes later still, on any computer.
    await up();
    await letTimePass(win, 3000, 'it plays');
    // As on an older computer: each video plays only 0.18 s after it is asked to.
    for (const page of [hall, win])
      await page.evaluate(() => {
        const play = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'play')
          ?.value as () => Promise<void>;
        const begun = new WeakSet<HTMLMediaElement>();
        HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
          if (begun.has(this)) return play.call(this);
          begun.add(this);
          return new Promise((done) =>
            setTimeout(() => {
              done(this.src === '' ? undefined : play.call(this));
            }, 180),
          );
        };
      });
    for (let n = 1; n <= 5; n++) {
      await letTimePass(win, 1500, 'the one before plays');
      for (const page of [hall, win]) await watch(page);
      const begun = await up();
      await letTimePass(win, 3500, 'it goes up');
      for (const [name, page] of [
        ['hall', hall],
        ['LIVE', win],
      ] as const) {
        const { frames, jumps } = await watched(page);
        const late = frames.map((f) => ({ after: f.at - begun, by: (f.at - begun) / 1000 - f.media }));
        const settled = late.filter((f) => f.after > 1700).map((f) => Math.abs(f.by));
        console.log(
          `late ${String(n)}, ${name}: ${String(jumps)} jumps, longest still from 0.45 s on ${stillest(frames.filter((f) => f.at - begun > 450)).toFixed(0)} ms, late by ${(late.find((f) => f.after > 450)?.by ?? NaN).toFixed(2)} s at 0.45 s, ${Math.max(...settled).toFixed(2)} at most from 1.7 s on`,
        );
        expect(frames.length, `${name} shows it`).toBeGreaterThan(60);
        expect.soft(jumps, `${name}: jumps once it plays`).toBe(0);
        expect.soft(Math.max(...settled), `${name}: in step`).toBeLessThan(0.1);
      }
    }
  });
});

test('videos put up on a computer four times slower: how often each stands still again', async () => {
  test.setTimeout(300_000);
  await withVideos(async ({ win, hall, up }) => {
    const slow = oldComputer('whole4');
    const lost = (page: Page) =>
      page.evaluate((video) => {
        const q = [...document.querySelectorAll<HTMLVideoElement>(video)].at(-1)?.getVideoPlaybackQuality();
        return { lost: q?.droppedVideoFrames ?? 0, all: q?.totalVideoFrames ?? 0 };
      }, VIDEO);
    const all = { hall: [] as Watched[], LIVE: [] as Watched[] };
    slow.begin();
    try {
      for (let n = 1; n <= 10; n++) {
        await letTimePass(win, 2000, 'the one before plays');
        for (const page of [hall, win]) await watch(page);
        await up();
        await letTimePass(win, 4000, 'it goes up');
        all.hall.push(await watched(hall));
        all.LIVE.push(await watched(win));
      }
      const before = [await lost(hall), await lost(win)];
      await letTimePass(win, 10_000, 'it plays');
      const after = [await lost(hall), await lost(win)];
      for (const [i, name] of ['hall', 'LIVE'].entries())
        console.log(
          `slow, ${name}: ${String((after[i]?.lost ?? 0) - (before[i]?.lost ?? 0))} of ${String((after[i]?.all ?? 0) - (before[i]?.all ?? 0))} frames lost in 10 s of play`,
        );
    } finally {
      await slow.end();
    }
    for (const [name, seen] of Object.entries(all))
      console.log(
        `slow, ${name}: jumps ${seen.map((s) => String(s.jumps)).join(' ')}; longest still ${seen.map((s) => stillest(s.frames).toFixed(0)).join(' ')} ms`,
      );
    for (const seen of all.hall) expect(seen.frames.length, 'the hall shows each').toBeGreaterThan(20);
    // One that begins later than a quarter of a second is still put right by a jump.
    expect(
      all.hall.filter((s) => s.jumps > 0).length,
      'of ten, those that stood still again',
    ).toBeLessThanOrEqual(3);
  });
});
