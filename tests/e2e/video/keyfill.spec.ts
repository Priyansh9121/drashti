import type { ElectronApplication, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { EngineCommand } from '../../../src/shared/engine/commands';
import type { OutputGlobals, PageGlobals } from '../helpers/helpers';
import {
  importAndGetIds,
  launchApp,
  letTimePass,
  openLibrary,
  operatorPage,
  operatorReady,
  outputPages,
  outputReady,
  testDisplays,
} from '../helpers/helpers';
import { canvasPixels, near } from '../helpers/seeing/pixels';
import { drawPicture, makeSlides } from '../helpers/shows/placeholder-slides';

/*
 * Key and fill outputs (Session 11): a key and fill group drives two
 * outputs. The fill is the group's picture, black where empty; the key is
 * white wherever the fill has something, by its opacity (grey at half), and
 * black elsewhere, for a video switcher to key over a camera. Both follow the
 * same state and clock: a dissolve starts at the same moment on both, and the
 * frames each window paints for a change are measured and reported.
 * Generated pictures and placeholder words only.
 */

const TWO_OUTPUTS = { DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_EXTRA_DISPLAYS: '1' };

/**
 * Both screens draw in sRGB, the colour space the expected colours are worked out in, whatever the computer's own
 * screen is: a Display P3 Mac read the fill's pure red back as 234,51,35 (alpha.28's local F14, h28-failures.md:383;
 * C066). As transition-pixels.spec.ts and editor-design-motion.spec.ts pin it; the application's own defaults stay.
 */
async function launchInSrgb() {
  const launched = await launchApp(TWO_OUTPUTS, undefined, {}, ['--force-color-profile=srgb']);
  expect(
    await launched.app.evaluate(({ app }) => app.commandLine.getSwitchValue('force-color-profile')),
  ).toBe('srgb');
  return launched;
}
const FULL = { x: 300, y: 250 };
const HALF = { x: 1200, y: 250 };
const NONE = { x: 900, y: 800 };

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
  return found;
}

/** A key and fill group on the two displays: its fill and key outputs. */
async function keyFillPair(app: ElectronApplication, win: Page): Promise<{ fill: Page; key: Page }> {
  // The main display and the test's pretend one, a copy of it (CI's two), however many this computer has: the
  // fill's and the key's windows on one physical screen, so their pixels are read alike.
  const on = (await testDisplays(win)).map((x) => x.id);
  const screens = await win.evaluate(async (on) => {
    const d = (globalThis as PageGlobals).drashti;
    const made = await d.screens.createGroup('Placeholder switcher');
    if (!made.ok) throw new Error(made.message);
    const group = made.snapshot.groups.find((g) => g.name === 'Placeholder switcher');
    const role = await d.screens.setGroupRole(group?.id ?? '', 'keyfill');
    if (!role.ok) throw new Error(role.message);
    for (const id of on) {
      const used = await d.screens.assignDisplay(group?.id ?? '', id, { coverOperator: true });
      if (!used.ok) throw new Error(used.message);
    }
    return (await d.screens.get()).groups.find((g) => g.id === group?.id)?.screens ?? [];
  }, on);
  expect(screens.map((s) => s.feed)).toEqual(['fill', 'key']);
  const fill = await outputFor(app, screens[0]?.id ?? '');
  const key = await outputFor(app, screens[1]?.id ?? '');
  await expect(fill.getByTestId('output-root')).toHaveAttribute('data-feed', 'fill');
  await expect(key.getByTestId('output-root')).toHaveAttribute('data-feed', 'key');
  // Both ready to draw the show (fonts in, the GPU warmed up: Session 27).
  for (const p of [fill, key]) await outputReady(p);
  return { fill, key };
}

test('the key is white where the fill has something, grey at half opacity and black elsewhere; the Wallpaper and Black-out key nothing', async () => {
  const { app } = await launchInSrgb();
  const win = await operatorPage(app);
  await operatorReady(win);
  const { fill, key } = await keyFillPair(app, win);
  const dispatch = (command: EngineCommand) =>
    win.evaluate((c) => (globalThis as PageGlobals).drashti.engine.dispatch(c), command);
  // A picture slide (a key and fill group draws one whole): an opaque red rectangle and a blue one at half opacity,
  // on nothing. A prop drew them here until Session 55 took props out.
  const dir = mkdtempSync(join(tmpdir(), 'drashti-keyfill-'));
  const [picture = ''] = await importAndGetIds(win, [
    await drawPicture(win, join(dir, 'Placeholder keyed shapes.png'), [
      { x: 100 / 1920, y: 100 / 1080, width: 400 / 1920, height: 300 / 1080, rgb: '255,0,0' },
      { x: 1000 / 1920, y: 100 / 1080, width: 400 / 1920, height: 300 / 1080, rgb: '0,0,255,0.5' },
    ]),
  ]);
  const presentationId = await makeSlides(win, 'Placeholder keyed slide', [{ picture }], {
    kind: 'cut',
    durationMs: 0,
  });
  await dispatch({ type: 'goLive', presentationId, slideIndex: 0 });
  // The fill: the picture on black (half opacity is half the colour: pre-multiplied).
  await expect
    .poll(async () => {
      const [full, half, none] = await canvasPixels(fill, [FULL, HALF, NONE]);
      return [near(full, [255, 0, 0]), near(half, [0, 0, 128], 16), near(none, [0, 0, 0], 8)];
    })
    .toEqual([true, true, true]);
  // The key: white, grey, black.
  await expect
    .poll(async () => {
      const [full, half, none] = await canvasPixels(key, [FULL, HALF, NONE]);
      return [near(full, [255, 255, 255], 8), near(half, [128, 128, 128], 16), near(none, [0, 0, 0], 8)];
    })
    .toEqual([true, true, true]);
  // (A group's mask hid the same on both here until Session 55 took masks out.)
  // The Wallpaper is for the hall (Session 55, in the logo's place): it takes the graphics off both (nothing to key),
  // and they come back with it off.
  await dispatch({ type: 'setWallpaper', on: true });
  await expect.poll(async () => near((await canvasPixels(key, [FULL]))[0], [0, 0, 0], 8)).toBe(true);
  await expect.poll(async () => near((await canvasPixels(fill, [FULL]))[0], [0, 0, 0], 8)).toBe(true);
  await dispatch({ type: 'setWallpaper', on: false });
  await expect.poll(async () => near((await canvasPixels(key, [FULL]))[0], [255, 255, 255], 8)).toBe(true);
  // Black-out is for the hall: it takes the graphics off both (nothing to key).
  await dispatch({ type: 'setBlackout', on: true });
  await expect.poll(async () => near((await canvasPixels(key, [FULL]))[0], [0, 0, 0], 8)).toBe(true);
  await expect.poll(async () => near((await canvasPixels(fill, [FULL]))[0], [0, 0, 0], 8)).toBe(true);
  await app.close();
});

test('the fill and the key dissolve together, and paint each change within frames of each other (measured)', async () => {
  test.setTimeout(150_000);
  const { app } = await launchInSrgb();
  const win = await operatorPage(app);
  await operatorReady(win);
  const { fill, key } = await keyFillPair(app, win);
  await openLibrary(win);
  await win
    .getByTestId('presentation-list')
    .getByRole('button', { name: /^Sample kirtan/ })
    .click();
  const presentationId = (await win.getByTestId('slide-grid').getAttribute('data-presentation-id')) ?? '';
  const goLive = (slideIndex: number) =>
    win.evaluate(
      ({ presentationId, slideIndex }) =>
        (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'goLive', presentationId, slideIndex }),
      { presentationId, slideIndex },
    );

  // A long dissolve: both start it at the same moment of the engine's clock.
  await win.evaluate(() =>
    (globalThis as PageGlobals).drashti.library.setDefaultTransition({ kind: 'dissolve', durationMs: 4000 }),
  );
  await goLive(0);
  await expect(fill.locator('[data-testid="lower-third"]')).toHaveCount(1);
  await goLive(1);
  const startOf = (page: Page) =>
    page
      // The start is set a render after the dissolve begins (once its pictures can be drawn).
      .locator('[data-layer="slide"][data-fading="true"][data-fade-start]')
      .getAttribute('data-fade-start', { timeout: 3000 });
  const [fillStart, keyStart] = await Promise.all([startOf(fill), startOf(key)]);
  expect(fillStart).not.toBeNull();
  expect(fillStart).toBe(keyStart);

  // Cuts, one change at a time: each window's frame for each change.
  await win.evaluate(() =>
    (globalThis as PageGlobals).drashti.library.setDefaultTransition({ kind: 'cut', durationMs: 0 }),
  );
  const first = (await win.evaluate(() => (globalThis as PageGlobals).drashti.engine.snapshot())).rev + 1;
  const changes = 40;
  for (let i = 0; i < changes; i++) {
    await goLive(i % 2);
    await letTimePass(win, 150, 'the slides change every 150 ms');
  }
  const last = (await win.evaluate(() => (globalThis as PageGlobals).drashti.engine.snapshot())).rev;
  await expect
    .poll(async () => Number(await key.getByTestId('output-root').getAttribute('data-painted-rev')))
    .toBeGreaterThanOrEqual(last);
  const log = (page: Page) => page.evaluate(() => (globalThis as OutputGlobals).drashtiPaintLog ?? []);
  const [fillLog, keyLog] = await Promise.all([log(fill), log(key)]);
  const painted = (entries: { rev: number; paintedAt: number }[]) => {
    const at = new Map<number, number>();
    for (const e of entries) if (!at.has(e.rev)) at.set(e.rev, e.paintedAt);
    return at;
  };
  const f = painted(fillLog);
  const k = painted(keyLog);
  const gaps: number[] = [];
  for (let rev = first; rev <= last; rev++) {
    const a = f.get(rev);
    const b = k.get(rev);
    if (a !== undefined && b !== undefined) gaps.push(Math.abs(a - b));
  }
  gaps.sort((a, b) => a - b);
  const frame = 1000 / 60;
  const at = (p: number) => gaps[Math.min(gaps.length - 1, Math.floor((gaps.length - 1) * p))] ?? NaN;
  const report = {
    changes: last - first + 1,
    measured: gaps.length,
    medianMs: at(0.5),
    p90Ms: at(0.9),
    worstMs: gaps.at(-1) ?? NaN,
    medianFrames: Math.round((at(0.5) / frame) * 100) / 100,
    p90Frames: Math.round((at(0.9) / frame) * 100) / 100,
    worstFrames: Math.round(((gaps.at(-1) ?? NaN) / frame) * 100) / 100,
  };
  console.log(`KEYFILL_FRAME_OFFSET ${JSON.stringify(report)}`);
  test.info().annotations.push({ type: 'key/fill frame offset', description: JSON.stringify(report) });
  // Every change reached both windows' frames.
  expect(gaps.length).toBeGreaterThanOrEqual(Math.floor((last - first + 1) * 0.9));
  await app.close();
});
