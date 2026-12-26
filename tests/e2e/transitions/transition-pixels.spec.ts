import type { ElectronApplication, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { TransitionKind } from '../../../src/shared/slides/model';
import { isPhase2Transition } from '../../../src/shared/decks/phase2-transition-registry';
import type { PageGlobals } from '../helpers/helpers';
import {
  importAndGetIds,
  launchApp,
  operatorPage,
  operatorReady,
  outputPages,
  setUpScreen,
  outputReady,
} from '../helpers/helpers';
import { EASE } from '../../../src/renderer/src/render/transition/easing';
import { canvasPixels } from '../helpers/seeing/pixels';
import { setMovement } from '../helpers/shows/placeholder-slides';

/*
 * Each transition the same on two screens (Session 26d): two audience
 * outputs, held at the same moments of the engine's clock (a test switch),
 * part-way through a fade, a fade through black, a slide and a slow zoom.
 * Every point compared between the two, and with the colours the transition
 * should give there. Generated pictures only: two colours side by side.
 */

const MS = 3000;
const OLD = { left: [200, 40, 40], right: [40, 200, 40] } as const;
const NEW = { left: [40, 40, 200], right: [200, 200, 40] } as const;

/** A picture of two colours side by side, drawn in the page. */
async function splitPicture(page: Page, file: string, left: readonly number[], right: readonly number[]) {
  const base64 = await page.evaluate(
    ({ left, right }) => {
      const canvas = document.createElement('canvas');
      canvas.width = 640;
      canvas.height = 360;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('no 2d context');
      ctx.fillStyle = `rgb(${left.join(',')})`;
      ctx.fillRect(0, 0, 320, 360);
      ctx.fillStyle = `rgb(${right.join(',')})`;
      ctx.fillRect(320, 0, 320, 360);
      return canvas.toDataURL('image/png').split(',')[1] ?? '';
    },
    { left: [...left], right: [...right] },
  );
  writeFileSync(file, Buffer.from(base64, 'base64'));
  return file;
}

/** The output showing a screen, ready to draw the show (Session 27's warm-up). */
async function outputFor(app: ElectronApplication, screenId: string): Promise<Page> {
  let found: Page | undefined;
  await expect
    .poll(async () => {
      for (const p of outputPages(app))
        if ((await p.getByTestId('output-root').getAttribute('data-screen')) === screenId) found = p;
      return found !== undefined;
    })
    .toBe(true);
  if (!found) throw new Error(`no output for ${screenId}`);
  await outputReady(found);
  return found;
}

const hold = (app: ElectronApplication, at: number | null) =>
  app.evaluate(
    (_e, at) =>
      (globalThis as { drashtiTestHoldClock?: (at: number | null) => number }).drashtiTestHoldClock?.(at) ??
      0,
    at,
  );

const snapshot = (win: Page) =>
  win.evaluate(async () => (await (globalThis as PageGlobals).drashti.engine.snapshot()).state);

/** Points on the canvas: a quarter in, the middle and three quarters in, along the middle line. */
const POINTS = [
  { x: 480, y: 540 },
  { x: 960, y: 300 },
  { x: 1440, y: 540 },
  { x: 480, y: 900 },
  { x: 1440, y: 900 },
];

/*
 * The screens' compositing is not exactly the mix in sRGB numbers: a dark channel rising (40 to 200) reads
 * about 15 above it part-way (measured: 95 for 80, 134 for 120), a falling one within 1. So the colours a
 * transition should give are checked within 18; the two screens against each other within 6.
 */
const close = (a: readonly number[] | undefined, b: readonly number[], within = 18) =>
  a !== undefined && b.every((c, i) => Math.abs((a[i] ?? -999) - c) <= within);
const mix = (a: readonly number[], b: readonly number[], p: number) =>
  a.map((c, i) => c * (1 - p) + (b[i] ?? 0) * p);
const dim = (a: readonly number[], f: number) => a.map((c) => c * f);

/** What each transition should show at the left quarter and the right quarter, at `p`. */
function expected(kind: TransitionKind, p: number): { left: number[]; right: number[] } | null {
  // The newly approved output parts keep the same strict picture-only dissolve reference.
  if (isPhase2Transition(kind)) {
    const e = EASE.smooth(p);
    return { left: mix(OLD.left, NEW.left, e), right: mix(OLD.right, NEW.right, e) };
  }
  switch (kind) {
    // Catalogue and Session 27 moves apply to words/ornaments only: these picture-only slides dissolve.
    case 'focus-pull':
    case 'line-cascade':
    case 'word-rise':
    case 'refrain-hold':
    case 'iris':
    case 'doors':
    case 'light-sweep':
    case 'push-in':
    case 'pull-out':
    case 'crane-up':
    case 'parallax-truck':
    case 'whip-pan':
    case 'orbit':
    case 'dolly-zoom':
    case 'speed-line-wipe':
    case 'crash-zoom':
    case 'impact-cut':
    case 'lines':
    case 'words':
    case 'dissolve':
    case 'zoom': {
      // Calm's eased dissolve (Session 27): smoothstep, in + out = 1.
      const e = EASE.smooth(p);
      return { left: mix(OLD.left, NEW.left, e), right: mix(OLD.right, NEW.right, e) };
    }
    // Chosen, these three are drawn on a Calm screen as on a Bold one (alpha.31): the pictures dissolve on Bold's curve.
    case 'wipe':
    case 'push':
    case 'zoom-dissolve': {
      const e = EASE.inOut(p);
      return { left: mix(OLD.left, NEW.left, e), right: mix(OLD.right, NEW.right, e) };
    }
    case 'fade-black': {
      const black = 1 - Math.abs(2 * p - 1);
      return p < 0.5
        ? { left: dim(OLD.left, 1 - black), right: dim(OLD.right, 1 - black) }
        : { left: dim(NEW.left, 1 - black), right: dim(NEW.right, 1 - black) };
    }
    case 'slide':
      // Half-way the old slide's right half is on the left, and the new one's left half on the right.
      return p === 0.5 ? { left: [...OLD.right], right: [...NEW.left] } : null;
    case 'cut':
      return null;
  }
}

test('each transition is the same on two screens at the same moment, and gives the colours it should', async () => {
  test.setTimeout(300_000);
  // Every screen draws in sRGB, the colour space the expected colours are worked out in, whatever the computer's own
  // screen is (a Display P3 Mac read the right dissolve back converted to P3); as the master's pixel comparisons do
  // (9afa575f2 "Keep master pixel comparisons in one colour space"; editor-design-motion.spec.ts).
  const { app } = await launchApp(
    {
      DRASHTI_WINDOWED_OUTPUTS: '1',
      DRASHTI_EXTRA_DISPLAYS: '2',
      DRASHTI_TEST_CLOCK_HOLD: '1',
      // As with a graphics chip, which GitHub's Windows has not: without one a change on a Calm screen is the Fade.
      DRASHTI_TEST_GPU_COMPOSITING: 'enabled',
    },
    undefined,
    {},
    ['--force-color-profile=srgb'],
  );
  expect(await app.evaluate(({ app }) => app.commandLine.getSwitchValue('force-color-profile'))).toBe('srgb');
  const win = await operatorPage(app);
  await operatorReady(win);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-transition-pixels-'));
  const oldPicture = await splitPicture(win, join(dir, 'Placeholder old.png'), OLD.left, OLD.right);
  const newPicture = await splitPicture(win, join(dir, 'Placeholder new.png'), NEW.left, NEW.right);
  const [oldId = '', newId = ''] = await importAndGetIds(win, [oldPicture, newPicture]);
  // A Repeat Slides playlist of the two that never moves on by itself here (600 s each).
  const playlistId = await win.evaluate(
    async ({ oldId, newId }) => {
      const d = (globalThis as PageGlobals).drashti;
      const made = await d.playlists.createRepeat(null);
      const id = made.ok ? (made.ids[0] ?? '') : '';
      await d.playlists.addItems(id, null, [
        { kind: 'media', mediaId: oldId },
        { kind: 'media', mediaId: newId },
      ]);
      return id;
    },
    { oldId, newId },
  );
  // The main display and the test's first pretend one (CI's first two), however many this computer has: both
  // windows on one physical screen, so their pixels are read alike (Session 53; setUpScreen's own choice since
  // Session 54).
  const mainScreen = await setUpScreen(win, 'Main Hall', 0);
  const sideScreen = await setUpScreen(win, 'Side Hall', 1);
  await expect.poll(() => outputPages(app).length).toBe(2);
  // Each by its screen, not by the order the windows came: the side hall's can open first (Checkpoint D, a CI
  // Mac: Bold set for the side hall, and the window taken as the side hall's was the main hall's, still Calm).
  const one = await outputFor(app, mainScreen);
  const two = await outputFor(app, sideScreen);
  const both = [one, two];
  // Once round (cut), so both pictures are loaded and drawn before anything is measured.
  const settings = (kind: TransitionKind, durationMs: number) =>
    win.evaluate(
      ({ id, kind, durationMs }) =>
        (globalThis as PageGlobals).drashti.playlists.setRepeat(id, {
          secondsEach: 600,
          transition: { kind, durationMs },
        }),
      { id: playlistId, kind, durationMs },
    );
  const show = (slideIndex: number) =>
    win.evaluate(
      ({ id, slideIndex }) =>
        (globalThis as PageGlobals).drashti.engine.dispatch({
          type: 'startRepeat',
          playlistId: id,
          slideIndex,
        }),
      { id: playlistId, slideIndex },
    );
  await settings('cut', 0);
  for (const i of [1, 0]) {
    await show(i);
    for (const p of both) await expect(p.locator('[data-layer="slide"] img')).toHaveCount(1);
  }
  for (const p of both)
    await expect
      .poll(async () => close((await canvasPixels(p, [POINTS[0] ?? { x: 0, y: 0 }]))[0], OLD.left))
      .toBe(true);

  for (const kind of [
    'dissolve',
    'fade-black',
    'slide',
    'zoom',
    'wipe',
    'push',
    'zoom-dissolve',
    'lines',
    'words',
  ] as const) {
    await settings(kind, MS);
    await hold(app, null);
    await show(0);
    for (const p of both) await expect(p.locator('[data-fading="true"]')).toHaveCount(0, { timeout: MS * 3 });
    // Held before the next slide comes on: it waits at its very start on both screens.
    await hold(app, Date.now() - 60_000);
    await show(1);
    const shownAt = (await snapshot(win)).layers.slide?.shownAt ?? 0;
    for (const p of both)
      await expect(p.locator('[data-layer="slide"][data-fading="true"]')).toHaveAttribute(
        'data-fade-start',
        String(shownAt),
      );
    // Timed by its length as drawn: a chosen Wipe, Push or Zoom is over in about a second (alpha.31), whatever was asked.
    const ms = Number(await one.locator('[data-layer="slide"]').getAttribute('data-transition-ms'));
    expect(ms, `${kind}: its length as drawn`).toBe(
      ['wipe', 'push', 'zoom-dissolve'].includes(kind) ? 1100 : MS,
    );
    for (const at of [0.25, 0.5, 0.75]) {
      await hold(app, shownAt + at * ms);
      for (const p of both)
        await expect(p.locator('[data-layer="slide"]')).toHaveAttribute('data-fade', at.toFixed(3));
      const [a, b] = [await canvasPixels(one, POINTS), await canvasPixels(two, POINTS)];
      // The two screens the same, point for point.
      for (const [i, colour] of a.entries())
        expect(
          close(colour, b[i] ?? [], 6),
          `${kind} at ${String(at)}, point ${String(i)}: ${String(colour)} and ${String(b[i])}`,
        ).toBe(true);
      // And what the transition should give there.
      const want = expected(kind, at);
      if (want) {
        expect(
          close(a[0], want.left),
          `${kind} at ${String(at)}, left: ${String(a[0])}, wanted ${String(want.left)}`,
        ).toBe(true);
        expect(
          close(a[2], want.right),
          `${kind} at ${String(at)}, right: ${String(a[2])}, wanted ${String(want.right)}`,
        ).toBe(true);
      }
    }
    // A slow zoom grows the slide on both screens alike, by the engine's clock.
    if (kind === 'zoom') {
      await hold(app, shownAt + 300_000);
      const scales = await Promise.all(
        both.map((p) =>
          p.locator('[data-slide-in] [data-zoom]').evaluate((el) => getComputedStyle(el).transform),
        ),
      );
      expect(scales[0]).toBe(scales[1]);
      expect(scales[0]).toMatch(/^matrix\(1\.0[3-5]/u);
    }
    await hold(app, null);
  }

  // Bold (Session 27): a dissolve eases on Bold's curve, Calm's on its own, at the same held moment of the same
  // engine change on both screens. Every group moves alike since Session 55 (Movement went with Looks; the
  // performance check asks for Bold, as this does through a test seam).
  const opacity = (p: Page) =>
    p.locator('[data-slide-in]').evaluate((el) => Number((el as HTMLElement).style.opacity));
  for (const [movement, ease] of [
    ['calm', EASE.smooth],
    ['bold', EASE.inOut],
  ] as const) {
    await setMovement(app, movement);
    for (const p of both)
      await expect(p.getByTestId('output-root')).toHaveAttribute('data-movement', movement);
    await settings('dissolve', MS);
    await show(0);
    for (const p of both) await expect(p.locator('[data-fading="true"]')).toHaveCount(0, { timeout: MS * 3 });
    await hold(app, Date.now() - 60_000);
    await show(1);
    const shownAt = (await snapshot(win)).layers.slide?.shownAt ?? 0;
    await hold(app, shownAt + 0.25 * MS);
    for (const p of both)
      await expect(p.locator('[data-layer="slide"]')).toHaveAttribute('data-fade', '0.250');
    for (const p of both) {
      expect(await opacity(p)).toBeCloseTo(ease(0.25), 4);
      const [point] = await canvasPixels(p, POINTS);
      expect(close(point, mix(OLD.left, NEW.left, ease(0.25))), `${movement}: ${String(point)}`).toBe(true);
    }
    await hold(app, null);
  }
  await app.close();
});
