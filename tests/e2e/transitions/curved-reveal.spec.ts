import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  curvedEdge31,
  curvedRise31,
} from '../../../src/renderer/src/render/transition/big-moments/curved-reveal';
import { type LightGrid, ninths, redWatch, swings } from '../../../src/shared/stream/flash';
import { NEW_LOWER_THIRD } from '../../../src/shared/lower-thirds/lower-thirds';
import { timeMomentHall } from './big-moment-recording';
import { dispatch, streamWatched } from '../helpers/seeing/hall-looks';
import {
  importAndGetIds,
  launchApp,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  type PageGlobals,
  setUpScreen,
} from '../helpers/helpers';
import {
  engineState,
  goLive,
  holdClock,
  makeSlides,
  setTransition,
} from '../helpers/shows/placeholder-slides';
import { gridOf } from '../helpers/seeing/pixels';
import { decodePng } from '../helpers/seeing/png-decode';
import { makeTestVideo } from '../helpers/shows/test-media';

/*
 * Curved reveal (alpha.31) on the hall's own screen, on Calm, as every hall is: its edge is one arc of a circle where
 * the shared clock puts it, cut in the same place on the hall and on the stream, with nothing between the two slides but
 * a shade; it ends on the very pixels a Fade ends on; a 4:3 deck's bars, a lower third and a playing video stay as they
 * are; going back, changing again half way and reduced motion are right. CURVED_OUT=<folder> keeps eight moments of each
 * case. Generated pictures and placeholder words only.
 */

test.use({ screenshot: 'off', trace: 'off', video: 'off' });

const KIND = 'curved-reveal';
const STEADY = 900;
const OUT = process.env['CURVED_OUT'];
const MOMENTS = [0.06, 0.12, 0.18, 0.25, 0.33, 0.42, 0.54, 0.68] as const;
const VERSE = ['Placeholder first line\nપહેલી લીટી', 'Placeholder second line\nબીજી લીટી\nदूसरी पंक्ति'];
const layerOf = (page: Page) => page.locator('[data-layer="slide"]').first();

/** A bright picture with a photo's lights and darks: a pale sky, hills, a bed of small flowers. */
async function drawPlace(page: Page, file: string, evening: boolean): Promise<string> {
  const base64 = await page.evaluate((evening) => {
    const canvas = document.createElement('canvas');
    canvas.width = 1920;
    canvas.height = 1080;
    const c = canvas.getContext('2d');
    if (!c) throw new Error('no 2d context');
    let seed = evening ? 7 : 11;
    const chance = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    const sky = c.createLinearGradient(0, 0, 0, 1080);
    (evening ? ['#fff3d6', '#f7b267', '#7a4b7a'] : ['#cfe9ff', '#8fc7ee', '#f4f9ff']).forEach((colour, i) =>
      sky.addColorStop(i / 2, colour),
    );
    c.fillStyle = sky;
    c.fillRect(0, 0, 1920, 1080);
    (evening ? ['#8a5a6d', '#4a3350', '#1d1626'] : ['#7fb069', '#3f7d3a', '#1f4a24']).forEach((colour, i) => {
      c.fillStyle = colour;
      c.beginPath();
      c.moveTo(0, 1080);
      for (let x = 0; x <= 1920; x += 24)
        c.lineTo(x, 1080 * (0.52 + i * 0.15 + 0.07 * Math.sin(i * 2 + (x / 48) * (0.16 + 0.05 * i))));
      c.lineTo(1920, 1080);
      c.fill();
    });
    for (let i = 0; i < 320; i++) {
      const near = chance();
      c.fillStyle =
        (evening ? ['#ffb45a', '#ffe08a', '#d97a4a'] : ['#ffffff', '#ffd23f', '#ff5d8f'])[i % 3] ?? '';
      c.beginPath();
      c.arc(chance() * 1920, 1080 * (0.7 + 0.3 * near), 3 + 13 * near, 0, 7);
      c.fill();
    }
    return canvas.toDataURL('image/png').split(',')[1] ?? '';
  }, evening);
  writeFileSync(file, Buffer.from(base64, 'base64'));
  return file;
}

/** Every slide of a presentation made this size, its pictures and words with it. */
const resize = (win: Page, id: string, size: { width: number; height: number }) =>
  win.evaluate(
    async ({ id, size }) => {
      const d = (globalThis as PageGlobals).drashti;
      const opened = await d.library.slidesForEdit(id);
      if (!opened.ok) throw new Error(opened.message);
      const { doc } = opened;
      doc.width = size.width;
      doc.height = size.height;
      for (const slide of doc.groups.flatMap((g) => g.slides))
        for (const e of slide.elements)
          if (e.kind === 'image') e.frame = { x: 0, y: 0, ...size };
          else if (e.kind === 'text')
            e.frame = {
              x: size.width * 0.06,
              y: size.height * 0.3,
              width: size.width * 0.88,
              height: size.height * 0.4,
            };
      const saved = await d.library.saveSlides(id, doc, opened.stamp);
      if (!saved.ok) throw new Error(saved.message);
    },
    { id, size },
  );

/** Put up a slide on a held clock; when it came on. */
async function go(app: ElectronApplication, win: Page, id: string, slide: number): Promise<number> {
  await holdClock(app, Date.now() - 60_000);
  expect(await goLive(win, id, slide)).toMatchObject({ ok: true });
  const at = (await engineState(win)).layers.slide?.shownAt;
  if (at === undefined) throw new Error('No slide clock');
  return at;
}
/**
 * A slide's change starts once its pictures can be drawn: waited for before the clock moves on, or one that is ready late
 * would start where the clock is held then, and never end.
 */
async function started(pages: readonly Page[]): Promise<void> {
  for (const page of pages)
    await expect(page.locator('[data-fading="true"]:not([data-fade-start])')).toHaveCount(0);
}
async function settled(app: ElectronApplication, pages: readonly Page[], at: number): Promise<void> {
  await started(pages);
  await holdClock(app, at + 4000);
  for (const page of pages) await expect(page.locator('[data-fading="true"]')).toHaveCount(0);
}
/** The change `p` of its way, drawn on every page. */
async function moment(app: ElectronApplication, pages: readonly Page[], at: number, ms: number, p: number) {
  await started(pages);
  await holdClock(app, at + Math.round(ms * p));
  for (const page of pages) {
    await expect(layerOf(page)).toHaveAttribute('data-transition', KIND);
    await expect(layerOf(page)).toHaveAttribute('data-fade', (Math.round(ms * p) / ms).toFixed(3));
  }
}
/** How the six layers and the shade are drawn now. */
const drawn = (page: Page) =>
  layerOf(page).evaluate((layer) => {
    const of = (name: string) => {
      const node = layer.querySelector<HTMLElement>(name);
      return node ? [node.style.opacity, node.style.transform, node.style.clipPath].join('|') : null;
    };
    return {
      next: ['[data-slide-in]', '[data-ornaments-in]', '[data-words-in]'].map(of),
      before: ['[data-slide-out]', '[data-ornaments-out]', '[data-words-out]'].map(of),
    };
  });

/**
 * The edge on the hall's screen between two plain slides, the one before more blue than red and the next more red than
 * blue: how far it is from its circle, and the points above it lighter than the slide before, or below it in any colour
 * but the next slide's own (a shade on the new picture, a line on the edge).
 */
async function edgeOn(
  hall: Page,
  p: number,
  colours: Record<'before' | 'next', readonly [number, number, number]>,
): Promise<{ wrong: string[]; far: number }> {
  const { width, rgba } = decodePng(await hall.screenshot({ scale: 'device' }));
  // Where the slides are in the window, in the screenshot's own pixels: beside or above them it is black.
  const box = await hall.getByTestId('scene').first().boundingBox();
  if (!box) throw new Error('No scene');
  const dpr = width / (await hall.evaluate(() => innerWidth));
  const [left, top, wide, high] = [box.x * dpr, box.y * dpr, box.width * dpr, box.height * dpr];
  const foot = Math.floor(top + high) - 2;
  const { side, middle } = curvedEdge31(curvedRise31(Math.round(STEADY * p) / STEADY, STEADY), wide / high);
  const bow = Math.max(0.01, (middle - side) * high);
  const half = wide * 0.52;
  const radius = (half * half + bow * bow) / (2 * bow);
  let far = 0;
  const wrong: string[] = [];
  for (let x = Math.ceil(left) + 1; x < left + wide - 2; x += Math.max(1, Math.floor(wide / 160))) {
    const across = x + 0.5 - left - wide / 2;
    const want = top + high * (1 - side) - bow + radius - Math.sqrt(radius ** 2 - across ** 2);
    const colour = (y: number) => {
      const i = (y * width + x) * 4;
      return [rgba[i] ?? 0, rgba[i + 1] ?? 0, rgba[i + 2] ?? 0] as const;
    };
    // The next slide has more red than blue and the one before less, shaded or not.
    let edge = foot;
    while (edge > top && colour(edge - 1)[0] > colour(edge - 1)[2]) edge--;
    far = Math.max(far, Math.abs(edge - Math.max(top, want)));
    for (let y = Math.ceil(top) + 1; y < foot; y += 3) {
      const at = colour(y);
      if (y > edge + 2 && at.some((value, i) => Math.abs(value - (colours.next[i] ?? 0)) > 3))
        wrong.push(`below the edge, ${String(x)},${String(y)}: ${at.join()}`);
      else if (y < edge - 2 && at.some((value, i) => value > (colours.before[i] ?? 0) + 3))
        wrong.push(`over the edge, ${String(x)},${String(y)}: ${at.join()}`);
    }
  }
  return { wrong, far };
}

async function film(
  app: ElectronApplication,
  hall: Page,
  name: string,
  at: number,
  ms: number,
  settledAt = true,
): Promise<void> {
  if (!OUT) return;
  mkdirSync(OUT, { recursive: true });
  for (const [i, p] of MOMENTS.entries()) {
    await moment(app, [hall], at, ms, p);
    await hall.screenshot({ path: join(OUT, `${name}-${String(i + 1)}.png`) });
  }
  if (settledAt) await settled(app, [hall], at);
}

test('Curved reveal: one clean arc on the hall and the stream, on Calm, that ends as a Fade does, also when it takes over half way', async () => {
  test.setTimeout(420_000);
  const { app } = await launchApp(
    {
      DRASHTI_WINDOWED_OUTPUTS: '1',
      DRASHTI_TEST_CLOCK_HOLD: '1',
      DRASHTI_TEST_GPU_COMPOSITING: 'enabled',
    },
    undefined,
    {},
    // The slides' own colours in the screenshots, whatever this computer's display is.
    ['--force-color-profile=srgb'],
  );
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const dir = mkdtempSync(join(tmpdir(), 'drashti-curved-'));
    const [evening = '', garden = ''] = await importAndGetIds(win, [
      await drawPlace(win, join(dir, 'Placeholder evening.png'), true),
      await drawPlace(win, join(dir, 'Placeholder garden.png'), false),
    ]);
    const change = { kind: KIND, durationMs: STEADY } as const;
    const plain = await makeSlides(
      win,
      'Placeholder plain',
      [{ background: '#3060c0' }, { background: '#e0c040' }, { background: '#208050' }],
      change,
    );
    const black = await makeSlides(
      win,
      'Placeholder words on black',
      VERSE.map((words) => ({ words, wordsColor: '#ffffff', background: '#000000' })),
      change,
    );
    const photo = await makeSlides(
      win,
      'Placeholder words on photos',
      [
        { picture: evening, words: VERSE[0], wordsColor: '#ffffff' },
        { picture: garden, words: VERSE[1], wordsColor: '#10233a' },
      ],
      change,
    );
    const deck = await makeSlides(
      win,
      'Placeholder 4 to 3',
      [
        { picture: garden, words: VERSE[0], wordsColor: '#10233a' },
        { picture: evening, words: VERSE[1], wordsColor: '#ffffff' },
      ],
      change,
    );
    await resize(win, deck, { width: 1440, height: 1080 });
    await setUpScreen(win);
    const hall = await outputPage(app);
    await outputReady(hall);
    const stream = await streamWatched(app, win);
    const pages = [hall, stream] as const;
    for (const page of pages) await page.emulateMedia({ reducedMotion: 'no-preference' });
    await expect(hall.getByTestId('output-root')).toHaveAttribute('data-movement', 'calm');

    // One arc, where the clock puts it, on plain colours: each column of the screen has the slide before (shaded, never
    // lighter) above it and the next slide's own colour below.
    await settled(app, pages, await go(app, win, plain, 0));
    let at = await go(app, win, plain, 1);
    for (const p of [0.08, 0.2, 0.3, 0.45, 0.6]) {
      await moment(app, pages, at, STEADY, p);
      const [a, b] = [await drawn(hall), await drawn(stream)];
      expect(new Set(a.next).size, 'every layer of the next slide alike').toBe(1);
      expect(new Set(a.before).size, 'every layer of the slide before alike').toBe(1);
      expect(b, 'the hall and the stream cut in the same place').toEqual(a);
      const { wrong, far } = await edgeOn(hall, p, { before: [48, 96, 192], next: [224, 192, 64] });
      expect.soft(wrong.slice(0, 5), `at ${String(p)}: ${String(wrong.length)} points`).toEqual([]);
      expect.soft(far, `the edge at ${String(p)}, in pixels from its circle`).toBeLessThanOrEqual(2.5);
    }

    // The films: words on black and on bright photos, forward and Back; a 4:3 deck, its bars as they were.
    for (const [name, id] of [
      ['black', black],
      ['photo', photo],
      ['deck43', deck],
    ] as const) {
      for (const [way, from, to] of [
        ['', 0, 1],
        ['-back', 1, 0],
      ] as const) {
        await settled(app, pages, await go(app, win, id, from));
        at = await go(app, win, id, to);
        if (name === 'deck43') {
          await moment(app, pages, at, STEADY, 0.3);
          const { width, height, rgba } = decodePng(await hall.screenshot({ scale: 'device' }));
          let light = 0;
          for (let y = 0; y < height; y += 4)
            for (let x = 0; x < width * 0.12; x += 4)
              for (const i of [(y * width + x) * 4, (y * width + width - 1 - x) * 4])
                light = Math.max(light, rgba[i] ?? 0, rgba[i + 1] ?? 0, rgba[i + 2] ?? 0);
          expect(light, 'nothing of the change on the bars').toBe(0);
        }
        await film(app, hall, `${name}${way}`, at, STEADY);
        await settled(app, pages, at);
      }
    }

    // It ends on the very pixels a Fade ends on; so does a change that took over half way through another.
    const ends = async (id: string, slide: number) => {
      await setTransition(win, id, { kind: 'dissolve', durationMs: 500 });
      await settled(app, pages, await go(app, win, id, 0));
      await settled(app, pages, await go(app, win, id, slide));
      const picture = await hall.screenshot();
      await setTransition(win, id, change);
      return picture;
    };
    const wanted = await ends(photo, 1);
    await settled(app, pages, await go(app, win, photo, 0));
    at = await go(app, win, photo, 1);
    await moment(app, pages, at, STEADY, 0.3);
    const fresh = await drawn(hall);
    await settled(app, pages, at);
    expect((await hall.screenshot()).equals(wanted), 'the same last picture as a Fade').toBe(true);
    at = await go(app, win, photo, 0);
    await moment(app, pages, at, STEADY, 0.3);
    await holdClock(app, at + 270);
    expect(await goLive(win, photo, 1)).toMatchObject({ ok: true });
    const again = (await engineState(win)).layers.slide?.shownAt ?? 0;
    // Nothing of the change it took over from is left: it draws as one that began from a still slide.
    await moment(app, pages, again, STEADY, 0.3);
    for (const page of pages) expect(await drawn(page), 'after taking over half way').toEqual(fresh);
    await film(app, hall, 'photo-interrupted', again, STEADY, false);
    await settled(app, pages, again);
    expect((await hall.screenshot()).equals(wanted), 'the same last picture after an interruption').toBe(
      true,
    );

    // Quick and Slow, and the plain Fade with reduced motion.
    for (const [name, ms] of [
      ['quick', 540],
      ['slow', 1440],
    ] as const) {
      await setTransition(win, photo, { kind: KIND, durationMs: ms });
      await settled(app, pages, await go(app, win, photo, 0));
      at = await go(app, win, photo, 1);
      await moment(app, pages, at, ms, 0.25);
      await film(app, hall, `photo-${name}`, at, ms);
    }
    await setTransition(win, photo, change);
    await settled(app, pages, await go(app, win, photo, 0));
    await hall.emulateMedia({ reducedMotion: 'reduce' });
    at = await go(app, win, photo, 1);
    await holdClock(app, at + 200);
    await expect(layerOf(hall)).toHaveAttribute('data-transition', 'dissolve');
    await expect(layerOf(hall)).toHaveAttribute('data-transition-ms', '500');
    await expect(hall.locator('[data-transition-parts]')).toHaveCount(0);
    await expect(layerOf(stream)).toHaveAttribute('data-transition', KIND);
    await settled(app, pages, at);
    await hall.emulateMedia({ reducedMotion: 'no-preference' });
  } finally {
    await holdClock(app, null).catch(() => undefined);
    await app.close();
  }
});

test('Curved reveal: over a playing video with a lower third up, neither is cut or moved and no frame is late', async () => {
  test.setTimeout(240_000);
  const { app } = await launchApp({
    DRASHTI_WINDOWED_OUTPUTS: '1',
    DRASHTI_TEST_CLOCK_HOLD: '1',
    DRASHTI_TEST_GPU_COMPOSITING: 'enabled',
  });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const dir = mkdtempSync(join(tmpdir(), 'drashti-curved-video-'));
    const over = await makeSlides(
      win,
      'Placeholder over video',
      VERSE.map((words) => ({ words, wordsColor: '#ffffff' })),
      { kind: KIND, durationMs: STEADY },
    );
    await setUpScreen(win);
    const hall = await outputPage(app);
    await outputReady(hall);
    const pages = [hall] as const;
    await hall.emulateMedia({ reducedMotion: 'no-preference' });
    const [video = ''] = await importAndGetIds(win, [
      await makeTestVideo(hall, join(dir, 'Placeholder video.mp4'), {
        seconds: 20,
        width: 1280,
        height: 720,
        fps: 30,
        h264: true,
      }),
    ]);
    await holdClock(app, null);
    await dispatch(win, {
      type: 'setBackground',
      background: { kind: 'media', mediaId: video, media: 'video', fit: 'fill', loop: true },
    });
    await hall.waitForFunction((id) => {
      const v = document.querySelector<HTMLVideoElement>(
        `[data-layer="background"] video[data-media-id="${id}"]`,
      );
      return v !== null && !v.paused && v.readyState >= 2 && v.currentTime > 0;
    }, video);
    await dispatch(win, {
      type: 'showLowerThird',
      lowerThird: {
        ...NEW_LOWER_THIRD,
        id: 'curved-third',
        lines: ['Placeholder name', 'Placeholder title', ''],
      },
    });
    const third = hall.getByTestId('lower-third-layer');
    await expect(third).toHaveAttribute('data-lt-phase', 'still');
    const place = await third.boundingBox();
    await settled(app, pages, await go(app, win, over, 0));
    const at = await go(app, win, over, 1);
    await moment(app, pages, at, STEADY, 0.3);
    expect(await third.boundingBox()).toEqual(place);
    expect(await layerOf(hall).locator('[data-testid="lower-third-layer"]').count()).toBe(0);
    await film(app, hall, 'video-third', at, STEADY);
    await holdClock(app, null);
    const play = async (slide: number) => {
      expect(await goLive(win, over, slide)).toMatchObject({ ok: true });
      const from = (await engineState(win)).layers.slide?.shownAt ?? 0;
      await hall.waitForFunction((end) => Date.now() > end, from + STEADY + 150);
    };
    await play(0);
    const stop = await timeMomentHall(hall);
    for (const slide of [1, 0, 1, 0, 1, 0]) await play(slide);
    const frames = await stop();
    console.log('CURVED FRAMES', JSON.stringify({ ...frames, raw: undefined }));
    expect(frames.count).toBeGreaterThan(100);
    expect(frames.p95, 'hall p95 gap with a playing video').toBeLessThan(50);
  } finally {
    await holdClock(app, null).catch(() => undefined);
    await app.close();
  }
});

test('Curved reveal: on an upright hall screen the new picture has no shade on it, from edge to foot', async () => {
  test.setTimeout(180_000);
  const { app } = await launchApp(
    {
      DRASHTI_WINDOWED_OUTPUTS: '1',
      DRASHTI_TEST_CLOCK_HOLD: '1',
      DRASHTI_TEST_GPU_COMPOSITING: 'enabled',
    },
    undefined,
    {},
    ['--force-color-profile=srgb'],
  );
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const dir = mkdtempSync(join(tmpdir(), 'drashti-curved-upright-'));
    const [evening = '', garden = ''] = await importAndGetIds(win, [
      await drawPlace(win, join(dir, 'Placeholder evening.png'), true),
      await drawPlace(win, join(dir, 'Placeholder garden.png'), false),
    ]);
    const upright = { width: 1080, height: 1920 };
    const change = { kind: KIND, durationMs: STEADY } as const;
    const light = await makeSlides(
      win,
      'Placeholder upright, light',
      [{ background: '#cfe0f0' }, { background: '#f6ecd2' }],
      change,
    );
    const photo = await makeSlides(
      win,
      'Placeholder upright photos',
      [
        { picture: evening, words: VERSE[0], wordsColor: '#ffffff' },
        { picture: garden, words: VERSE[1], wordsColor: '#10233a' },
      ],
      change,
    );
    for (const id of [light, photo]) await resize(win, id, upright);
    const screen = await setUpScreen(win);
    const hall = await outputPage(app);
    await outputReady(hall);
    await hall.emulateMedia({ reducedMotion: 'no-preference' });
    await win.evaluate(
      async ({ screen, upright }) => {
        const set = await (globalThis as PageGlobals).drashti.screens.updateScreen(screen, {
          canvasWidth: upright.width,
          canvasHeight: upright.height,
        });
        if (!set.ok) throw new Error(set.message);
      },
      { screen, upright },
    );
    await expect(hall.getByTestId('scene').first()).toHaveAttribute('data-canvas', '1080x1920');
    // The arc's circle closes again above the foot of an upright slide from about 262 ms, with the shade outside it.
    const times = [150, 235, 262, 285, 310, 335, 360, 370, 430, 560];
    await settled(app, [hall], await go(app, win, light, 0));
    let at = await go(app, win, light, 1);
    for (const t of times) {
      await moment(app, [hall], at, STEADY, t / STEADY);
      const { wrong, far } = await edgeOn(hall, t / STEADY, {
        before: [207, 224, 240],
        next: [246, 236, 210],
      });
      expect.soft(wrong.slice(0, 5), `at ${String(t)} ms: ${String(wrong.length)} points`).toEqual([]);
      expect.soft(far, `the edge at ${String(t)} ms, in pixels from its circle`).toBeLessThanOrEqual(2.5);
    }
    await settled(app, [hall], at);
    if (OUT) {
      mkdirSync(OUT, { recursive: true });
      for (const [name, id] of [
        ['upright-light', light],
        ['upright-photo', photo],
      ] as const) {
        await settled(app, [hall], await go(app, win, id, 0));
        at = await go(app, win, id, 1);
        for (const [i, t] of times.slice(1, 9).entries()) {
          await moment(app, [hall], at, STEADY, t / STEADY);
          const clip = (await hall.getByTestId('scene').first().boundingBox()) ?? undefined;
          await hall.screenshot({
            path: join(OUT, `${name}-${String(i + 1)}.png`),
            ...(clip ? { clip } : {}),
          });
        }
        await settled(app, [hall], at);
      }
    }
  } finally {
    await holdClock(app, null).catch(() => undefined);
    await app.close();
  }
});

/*
 * As flash-ninths.spec.ts judges a change (WCAG 2.3.1: any ninth of the screen, and the frame, over any second), on the
 * pairs of slides that showed the boldest changes flashing. That spec runs this kind on every pair, shape and length
 * with UI29_FLASH_IDS=curved-reveal.
 */
test('Curved reveal: no part of the hall’s screen flashes more than 3 times a second, white, dark and photo slides', async () => {
  test.setTimeout(240_000);
  const { app } = await launchApp({
    DRASHTI_WINDOWED_OUTPUTS: '1',
    DRASHTI_TEST_CLOCK_HOLD: '1',
    DRASHTI_TEST_GPU_COMPOSITING: 'enabled',
  });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const dir = mkdtempSync(join(tmpdir(), 'drashti-curved-flash-'));
    const [evening = '', garden = ''] = await importAndGetIds(win, [
      await drawPlace(win, join(dir, 'Placeholder evening.png'), true),
      await drawPlace(win, join(dir, 'Placeholder garden.png'), false),
    ]);
    const ms = 1200;
    const id = await makeSlides(
      win,
      'Placeholder ninths',
      [
        { background: '#ffffff', words: 'Placeholder evening', wordsColor: '#111111' },
        { background: '#ffffff', words: 'Placeholder words', wordsColor: '#111111' },
        { background: '#000000', words: 'Placeholder evening', wordsColor: '#ffffff' },
        { picture: evening },
        { picture: garden },
      ],
      { kind: KIND, durationMs: ms },
    );
    await setUpScreen(win);
    const hall = await outputPage(app);
    await outputReady(hall);
    await hall.emulateMedia({ reducedMotion: 'no-preference' });
    const clip = (await hall.getByTestId('scene').first().boundingBox()) ?? undefined;
    const table: string[] = [];
    for (const [name, from, to] of [
      ['white to white', 0, 1],
      ['black to white', 2, 1],
      ['photo to photo', 3, 4],
    ] as const) {
      await settled(app, [hall], await go(app, win, id, from));
      const at = await go(app, win, id, to);
      const frames: LightGrid[] = [];
      const watch = redWatch();
      for (let i = 0; i <= 60; i++) {
        await moment(app, [hall], at, ms, i / 72);
        frames.push(await gridOf(hall, clip, watch));
      }
      await settled(app, [hall], at);
      for (let i = 0; i < 4; i++) frames.push(await gridOf(hall, clip, watch));
      const whole = frames.map(({ light }) => light.reduce((sum, value) => sum + value, 0) / light.length);
      const { light, red } = ninths(frames, 60);
      const most = { frame: swings(whole, 60).worst, ninth: light.worst, red: red.worst };
      table.push(`${name}: swings a second: ${JSON.stringify(most)}`);
      expect.soft(most.frame, `${name}: the frame, in swings a second`).toBeLessThanOrEqual(3);
      expect
        .soft(most.ninth, `${name}: any ninth, in swings a second (two are a flash)`)
        .toBeLessThanOrEqual(6);
      expect.soft(most.red, `${name}: any ninth, red`).toBeLessThanOrEqual(6);
    }
    console.log(`CURVED NINTHS\n${table.join('\n')}`);
  } finally {
    await holdClock(app, null).catch(() => undefined);
    await app.close();
  }
});
