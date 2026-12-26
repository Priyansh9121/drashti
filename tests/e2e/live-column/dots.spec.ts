import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type ElectronApplication, expect, type Page, test } from '@playwright/test';
import type { AudienceTimerLook } from '../../../src/shared/messages-and-timers/timer-look';
import { DEFAULT_TIMER_LOOK } from '../../../src/shared/messages-and-timers/timer-look';
import { expectNoSeriousA11yIssues } from '../helpers/a11y';
import { timeMomentHall } from '../transitions/big-moment-recording';
import {
  importAndGetIds,
  launchApp,
  openSection,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  type PageGlobals,
  setUpScreen,
} from '../helpers/helpers';
import { engineState, goLive, holdClock, makeSlides } from '../helpers/shows/placeholder-slides';
import { makeTestVideo } from '../helpers/shows/test-media';

/*
 * A timer for the audience drawn in dots (alpha.31): chosen in the timer's look, a board of round lamps on the hall's
 * screens; its lamps change on the second, only those that differ; full screen, a countdown's last ten seconds stand
 * alone; its frames stay smooth over a playing video; and a timer in letters is drawn as it always was. Placeholder
 * words and generated pictures only. A31_OUT=<folder> keeps its stills, the last three seconds and the frames' figures.
 */

/** Where a picture or the figures go: A31_OUT keeps them when the tests pass too. */
function keptAt(name: string): string {
  const out = process.env['A31_OUT'];
  if (!out) return test.info().outputPath(name);
  mkdirSync(out, { recursive: true });
  return join(out, name);
}

let app: ElectronApplication;
let win: Page;
let hall: Page;
let timerId = '';

test.beforeEach(async () => {
  test.setTimeout(240_000);
  ({ app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_TEST_CLOCK_HOLD: '1' }));
  win = await operatorPage(app);
  await operatorReady(win);
  await setUpScreen(win, 'Main Hall', 0);
  hall = await outputPage(app);
  await outputReady(hall);
  // Movement allowed, whatever this computer asks for: with less of it the numbers do not bounce as they settle.
  await hall.emulateMedia({ reducedMotion: 'no-preference' });
  // The hall's own size, whatever this computer's display is.
  const cdp = await hall.context().newCDPSession(hall);
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 1920,
    height: 1080,
    deviceScaleFactor: 1,
    mobile: false,
  });
  timerId = await win.evaluate(async () => {
    const d = (globalThis as PageGlobals).drashti;
    const made = await d.timers.create({
      name: 'Placeholder dots',
      kind: 'countdown',
      durationMs: 120_000,
      targetTime: null,
      allowsOverrun: false,
    });
    if (!made.ok) throw new Error(made.message);
    return made.id;
  });
});
test.afterEach(async () => {
  await holdClock(app, null);
  await app.close();
});

const run = (command: Parameters<PageGlobals['drashti']['engine']['dispatch']>[0]) =>
  win.evaluate(async (command) => {
    const done = await (globalThis as PageGlobals).drashti.engine.dispatch(command);
    if (!done.ok) throw new Error(done.message);
  }, command);

/** The timer in this look, and this long. */
async function dress(look: Partial<AudienceTimerLook>, durationMs = 120_000): Promise<void> {
  await win.evaluate(
    async ({ timerId, look, durationMs }) => {
      const saved = await (globalThis as PageGlobals).drashti.timers.update(timerId, {
        name: 'Placeholder dots',
        kind: 'countdown',
        durationMs,
        targetTime: null,
        allowsOverrun: false,
        look,
      });
      if (!saved.ok) throw new Error(saved.message);
    },
    { timerId, look: { ...DEFAULT_TIMER_LOOK, ...look }, durationMs },
  );
}

/** Counted from its start again, and up; when it started (the engine's clock). */
async function startAndShow(): Promise<number> {
  await run({ type: 'resetTimer', timerId });
  await run({ type: 'startTimer', timerId });
  await run({ type: 'showAudienceTimer', timerId });
  const started = (await engineState(win)).timers.find((t) => t.id === timerId)?.startedAt;
  if (started == null) throw new Error('not started');
  return started;
}

const onHall = () => hall.locator('[data-layer="timer"]');
const time = () => onHall().getByTestId('audience-timer-time');
const settled = () =>
  hall.evaluate(
    () => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
  );
async function still(name: string): Promise<Buffer> {
  await settled();
  const png = await hall.screenshot({ type: 'png' });
  writeFileSync(keptAt(`${name}.png`), png);
  return png;
}

test('Dots is chosen in the timer’s look with a picture of each, kept with the timer, and Letters come back exactly as they were', async () => {
  await dress({ label: 'Placeholder ends in', timeLeft: 'ring' });
  const started = await startAndShow();
  const at = started + 45_500;
  await holdClock(app, at);
  await expect(time()).toHaveText('1:15');
  const letters = await still('letters-before');

  await openSection(win, 'timers');
  const row = win.getByTestId('timers').getByTestId('timer-row').filter({ hasText: 'Placeholder dots' });
  const open = async () => {
    await row.getByRole('button', { name: 'How it looks for the audience…' }).click();
    return win.getByTestId('timer-look');
  };
  let look = await open();
  const choice = (name: string) =>
    look.getByRole('radiogroup', { name: 'Digits' }).getByRole('radio', { name });
  await expect(choice('Letters')).toHaveAttribute('aria-checked', 'true');
  await expect(look.getByText('last 10 seconds')).toHaveCount(0);
  await choice('Dots').click();
  await expect(choice('Dots')).toHaveAttribute('aria-checked', 'true');
  await expect(look.getByText('last 10 seconds')).toBeVisible();
  await expect(look.getByTestId('timer-look-preview').locator('svg[data-digits="dots"]')).toHaveCount(1);
  await expectNoSeriousA11yIssues(win, 'a timer’s digits', '[data-testid="timer-look"]');
  await look.screenshot({ path: keptAt('dialog.png') });
  await look.getByRole('button', { name: 'Save' }).click();
  await expect(look).toHaveCount(0);
  expect((await engineState(win)).timers.find((t) => t.id === timerId)?.look).toMatchObject({
    digits: 'dots',
    timeLeft: 'ring',
    label: 'Placeholder ends in',
  });
  // On the hall: one picture of a few paths, with its label and its ring.
  await expect(time()).toHaveAttribute('data-digits', 'dots');
  await expect(time()).toHaveAttribute('data-time', '1:15');
  await expect(onHall().getByTestId('audience-timer-label')).toHaveText('Placeholder ends in');
  await expect(onHall().locator('[data-time-left="ring"]')).toHaveCount(1);
  expect(await time().locator('*').count(), 'its elements').toBeLessThanOrEqual(12);
  expect((await still('dots-ring')).equals(letters)).toBe(false);

  // Letters again, by the keyboard: the same picture as before, to the pixel, and nothing of the dots kept in its look.
  look = await open();
  await choice('Dots').press('ArrowLeft');
  await expect(choice('Letters')).toHaveAttribute('aria-checked', 'true');
  await look.getByRole('button', { name: 'Save' }).click();
  await expect(look).toHaveCount(0);
  await expect(time()).toHaveText('1:15');
  expect((await engineState(win)).timers.find((t) => t.id === timerId)?.look).not.toHaveProperty('digits');
  expect((await still('letters-after')).equals(letters), 'letters to the pixel').toBe(true);
});

test('its lamps on the hall: over black, a picture and a slide, in a corner, and the last seconds alone', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'drashti-a31-dots-'));
  const picture = join(dir, 'Placeholder dusk.png');
  const base64 = await win.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 1920;
    canvas.height = 1080;
    const g = canvas.getContext('2d');
    if (!g) throw new Error('no 2d context');
    const sky = g.createLinearGradient(0, 0, 0, 1080);
    for (const [stop, color] of [
      [0, '#fbe3b4'],
      [0.45, '#f0a35a'],
      [0.75, '#b4583c'],
      [1, '#4a2c40'],
    ] as const)
      sky.addColorStop(stop, color);
    g.fillStyle = sky;
    g.fillRect(0, 0, 1920, 1080);
    for (let i = 0; i < 4; i++) {
      g.fillStyle = `rgba(74, 44, 64, ${String(0.2 + i * 0.2)})`;
      g.beginPath();
      g.moveTo(0, 1080);
      for (let x = 0; x <= 1920; x += 20)
        g.lineTo(x, 640 + i * 95 + 60 * Math.sin(x / (170 + i * 40) + i * 2));
      g.lineTo(1920, 1080);
      g.fill();
    }
    return canvas.toDataURL('image/png').split(',')[1] ?? '';
  });
  writeFileSync(picture, Buffer.from(base64, 'base64'));
  const [mediaId = ''] = await importAndGetIds(win, [picture]);
  const slides = await makeSlides(
    win,
    'Placeholder slides',
    [{ background: '#fdfaf3', words: 'Placeholder words of a slide', wordsColor: '#2a2320' }],
    { kind: 'cut', durationMs: 0 },
  );
  const pictureBehind = () =>
    run({
      type: 'setBackground',
      background: { kind: 'media', mediaId, media: 'image', fit: 'fill', loop: false },
    });
  const shoot = async (name: string, look: Partial<AudienceTimerLook>, left: number, shows: string) => {
    await holdClock(app, null);
    await dress({ digits: 'dots', ...look });
    const started = await startAndShow();
    await holdClock(app, started + 120_000 - left);
    await expect(time()).toHaveAttribute('data-time', shows);
    await still(name);
  };

  await run({ type: 'clearAll' });
  await shoot('black', { over: 'wallpaper' }, 105_500, '1:46');
  await shoot(
    'black-label-ring',
    { over: 'wallpaper', label: 'The sabha starts in', timeLeft: 'ring' },
    75_500,
    '1:16',
  );
  await pictureBehind();
  await shoot('picture', { label: 'Placeholder starts in' }, 105_500, '1:46');
  await shoot('picture-ring', { label: 'Placeholder starts in', timeLeft: 'ring' }, 75_500, '1:16');
  await goLive(win, slides, 0);
  await shoot('slide-corner', { place: 'top-right', label: 'Activity ends in' }, 75_500, '1:16');
  await shoot('slide-corner-ring', { place: 'bottom-right', timeLeft: 'ring' }, 32_500, '0:33');
  await shoot('slide-full-bar', { timeLeft: 'bar' }, 42_500, '0:43');
  await shoot('slide-second', { warn: null }, 6_400, '7');

  // In a corner a countdown's last seconds stay a time.
  await expect(onHall()).toHaveAttribute('data-second', '7');
  await shoot('slide-corner-end', { place: 'top-right' }, 6_400, '0:07');
  await expect(onHall()).not.toHaveAttribute('data-second');

  // The last three seconds and zero, a frame at a time: over the picture, then over black.
  await run({ type: 'clearAll' });
  for (const [where, look] of [
    ['picture', { warn: null, label: 'Placeholder starts in' }],
    ['black', { warn: null, label: 'Placeholder starts in', over: 'wallpaper' }],
  ] as const) {
    await holdClock(app, null);
    if (where === 'picture') await pictureBehind();
    await dress({ digits: 'dots', ...look });
    const zero = (await startAndShow()) + 120_000;
    for (const [i, left] of [
      3000, 2960, 2920, 2850, 2700, 2000, 1960, 1850, 1000, 960, 850, 0, -40, -80, -300,
    ].entries()) {
      // Just after the second has turned: as it turns, the second before is still there.
      await holdClock(app, zero - left + 1);
      await expect(onHall()).toHaveAttribute(
        left > 0 ? 'data-second' : 'data-shows',
        left > 0 ? String(Math.ceil((left - 1) / 1000)) : 'time',
      );
      await still(`last-${where}-${String(i).padStart(2, '0')}-${String(3000 - left)}ms`);
    }
    await expect(time()).toHaveAttribute('data-time', '0:00');
    await expect(onHall().getByTestId('audience-timer-label')).toHaveText('Placeholder starts in');
  }

  // Part-way through a turn the new second is a little bigger and fading in; with reduced motion it is just there.
  await holdClock(app, null);
  const again = (await startAndShow()) + 120_000;
  const grown = () =>
    hall.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('[data-layer="timer"] [style*="scale("]')].map(
        (e) => e.style.transform,
      ),
    );
  await holdClock(app, again - 5000 + 60);
  await expect(onHall()).toHaveAttribute('data-second', '5');
  await expect.poll(async () => (await grown()).length).toBe(1);
  // The second before is still going, at the strength the engine's clock gives it: no style of the panel's fades it.
  const going = await hall.locator('[data-timer-was]').evaluate((e) => ({
    asked: Number((e as HTMLElement).style.opacity),
    drawn: Number(getComputedStyle(e).opacity),
    animations: e.getAnimations().length,
  }));
  expect(going.asked).toBeGreaterThan(0.3);
  expect(going.drawn).toBeCloseTo(going.asked, 2);
  expect(going.animations).toBe(0);
  await hall.emulateMedia({ reducedMotion: 'reduce' });
  await holdClock(app, again - 4000 + 60);
  await expect(onHall()).toHaveAttribute('data-second', '4');
  await expect.poll(grown).toEqual([]);
  await expect(hall.locator('[data-timer-was]')).toHaveCount(0);
  await hall.emulateMedia({ reducedMotion: 'no-preference' });
});

test('over a playing video its lamps turn on the second, and the hall’s frames stay as smooth as with letters', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'drashti-a31-dots-'));
  const video = await makeTestVideo(hall, join(dir, 'Placeholder background.mp4'), {
    seconds: 12,
    width: 1280,
    height: 720,
    fps: 30,
    h264: true,
  });
  const [mediaId = ''] = await importAndGetIds(win, [video]);
  await run({
    type: 'setBackground',
    background: { kind: 'media', mediaId, media: 'video', fit: 'fill', loop: true },
  });
  await hall.waitForFunction((id) => {
    const v = document.querySelector<HTMLVideoElement>(
      `[data-layer="background"] video[data-media-id="${id}"]`,
    );
    return v && !v.paused && v.readyState >= 2 && v.currentTime > 0;
  }, mediaId);

  const results: Record<string, unknown> = {};
  const p95: Record<string, number> = {};
  for (const digits of ['letters', 'dots'] as const) {
    await run({ type: 'hideAudienceTimer' });
    await expect(onHall()).toHaveCount(0);
    await dress(
      digits === 'dots' ? { digits, label: 'Placeholder ends in' } : { label: 'Placeholder ends in' },
      14_000,
    );
    // When each second is first on the page, by the shared clock.
    await hall.evaluate(() => {
      const g = globalThis as { a31Turns?: { shows: string; at: number }[]; a31Stop?: () => void };
      g.a31Stop?.();
      const seen: { shows: string; at: number }[] = [];
      let live = true;
      const look = () => {
        if (!live) return;
        const el = document.querySelector('[data-layer="timer"] [data-testid="audience-timer-time"]');
        const shows = el?.getAttribute('data-time');
        if (shows && seen.at(-1)?.shows !== shows) seen.push({ shows, at: Date.now() });
        requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
      g.a31Turns = seen;
      g.a31Stop = () => {
        live = false;
      };
    });
    const stop = await timeMomentHall(hall);
    const started = await startAndShow();
    await expect(time()).toHaveAttribute('data-time', '0:00', { timeout: 30_000 });
    const frames = await stop();
    const turns = await hall.evaluate(
      () => (globalThis as { a31Turns?: { shows: string; at: number }[] }).a31Turns ?? [],
    );
    // Every second's lateness: the first is where it started.
    const late = turns.slice(1).map((t, i) => t.at - (started + (i + 1) * 1000));
    results[digits] = { frames: { ...frames, raw: undefined }, turns, late };
    writeFileSync(keptAt('timing.json'), JSON.stringify(results, null, 2));
    expect(frames.count).toBeGreaterThan(100);
    p95[digits] = frames.p95;
    if (digits === 'dots') {
      expect(turns.map((t) => t.shows)).toEqual([
        ...['0:14', '0:13', '0:12', '0:11'],
        ...['10', '9', '8', '7', '6', '5', '4', '3', '2', '1', '0:00'],
      ]);
      // On the second: within a few frames of it, where letters are read four times a second.
      const sorted = [...late].sort((a, b) => a - b);
      expect(sorted[Math.floor(sorted.length / 2)], `late: ${late.join(', ')}`).toBeLessThan(60);
      expect(Math.min(...late)).toBeGreaterThanOrEqual(0);
    }
  }
  expect(p95['dots'], JSON.stringify(p95)).toBeLessThan(50);
  expect(p95['dots'], JSON.stringify(p95)).toBeLessThanOrEqual((p95['letters'] ?? 0) + 9);
});
