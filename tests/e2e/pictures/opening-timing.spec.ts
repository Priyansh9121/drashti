import { expect, type Page, test } from '@playwright/test';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import {
  OPENING_DEFAULT_PHOTO_URL,
  OPENING_MS,
  OPENING_START_HOLD_MS,
} from '../../../src/shared/wallpapers/opening';
import type { ProbeRead } from '../../../src/renderer/src/render/transition/big-moments/motion-probe';
import {
  chooseMenuItem,
  letTimePass,
  operatorPage,
  operatorReady,
  type PageGlobals,
  setUpScreen,
} from '../helpers/helpers';
import { launchApp, relaunchApp } from './opening-folder';
import { selectLiveTool } from '../helpers/seeing/live-tools';
import { logLines } from '../helpers/log-lines';
import { fromThePagesStart } from './opening-hold';

type TimingGlobals = typeof globalThis & {
  /** When the preview's photo had decoded, and when the preview was gone (ms, the page's clock). */
  openingPreview?: { decodedAt: number | null; goneAt: number | null };
  /** Each frame the operator window drew as Drashti started (the order test below). */
  openingOrder?: OrderFrame[];
  /** The seconds left on a running countdown, at each frame. */
  openingCountdown?: number[];
};

/** How late the main process answers for the photo in the limit's test (ms): long past the window's limit. */
const PHOTO_LATE_MS = 30_000;

/** The operator window's own GPU warm-up (its LIVE picture's, render/warm-up/WarmUp.tsx), while it draws. */
const LIVE_WARM_UP = '[data-testid="live-preview"] [data-warm-up]';

/** A frame of the operator window as Drashti starts: the window underneath opened, and the opening over it. */
interface OrderFrame {
  at: number;
  opened: boolean;
  cover: boolean;
  held: boolean;
  up: boolean;
}

/** In the operator page from its first moments: whether the window had opened and the opening was there, at every frame. */
function noteOrder(neverOpens: boolean): void {
  const g = globalThis as TimingGlobals;
  if (g.openingOrder) return;
  const seen: OrderFrame[] = [];
  g.openingOrder = seen;
  const root = document.documentElement;
  if (neverOpens) {
    const keepClosed = () => root.removeAttribute('data-opened');
    new MutationObserver(keepClosed).observe(root, { attributes: true, attributeFilter: ['data-opened'] });
    keepClosed();
  }
  const look = () => {
    const player = document.querySelector('[data-testid="opening"]');
    seen.push({
      at: performance.now(),
      opened: root.hasAttribute('data-opened'),
      cover: player !== null,
      held: player?.getAttribute('data-opening-held') === 'true',
      up: player?.getAttribute('data-opening-up') === 'true',
    });
    if (seen.length < 6000) requestAnimationFrame(look);
  };
  look();
}

/** The frames noted from when the opening came until it had gone, and the first one after it. */
async function orderOf(win: Page): Promise<{ over: OrderFrame[]; after: OrderFrame }> {
  const cover = win.getByTestId('opening-start');
  await expect
    .poll(
      () => win.evaluate(() => (globalThis as TimingGlobals).openingOrder?.some((f) => f.cover) ?? false),
      { message: 'the opening came', timeout: 15_000 },
    )
    .toBe(true);
  await expect(cover).toHaveCount(0, { timeout: OPENING_START_HOLD_MS + 10_000 });
  await letTimePass(win, 100, 'a frame drawn after it');
  const seen = await win.evaluate(() => (globalThis as TimingGlobals).openingOrder ?? []);
  const came = seen.findIndex((f) => f.cover);
  const gone = seen.findIndex((f, i) => i > came && !f.cover);
  const after = seen[gone];
  if (!after) throw new Error('No frame after the opening.');
  expect(
    seen.slice(gone).some((f) => f.cover),
    'it never comes again',
  ).toBe(false);
  return { over: seen.slice(came, gone), after };
}

/** A library started once and quit on purpose, so the next start is a person's start of the same version. */
async function startedOnce(): Promise<string> {
  const { app, userData } = await launchApp();
  await operatorReady(await operatorPage(app));
  await app.close();
  return userData;
}

test('the preview’s photo stands for its whole second, counted from when it had decoded', async () => {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await chooseMenuItem(app, 'opening');
    const dialog = win.getByTestId('opening-dialog');
    // The test runner supplies a generated placeholder for the default photo.
    await expect(dialog.locator(`img[src="${OPENING_DEFAULT_PHOTO_URL}"]`)).toBeVisible();
    await win.evaluate((url) => {
      const probe: NonNullable<TimingGlobals['openingPreview']> = { decodedAt: null, goneAt: null };
      (globalThis as TimingGlobals).openingPreview = probe;
      const decode = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'decode')?.value as (
        this: HTMLImageElement,
      ) => Promise<void>;
      // A decode that takes 400 ms, as a slow computer's: under the 600 ms a photo not up yet is waited for.
      HTMLImageElement.prototype.decode = async function (this: HTMLImageElement) {
        const from = performance.now();
        while (this.src === url && performance.now() - from < 400)
          await new Promise((drawn) => requestAnimationFrame(drawn));
        await decode.call(this);
        if (this.src === url) probe.decodedAt ??= performance.now();
      };
      let came = false;
      const look = () => {
        const there = document.querySelector('[data-testid="opening-preview"]') !== null;
        came ||= there;
        if (came && !there) probe.goneAt = performance.now();
        else requestAnimationFrame(look);
      };
      look();
    }, OPENING_DEFAULT_PHOTO_URL);
    await dialog.getByTestId('opening-play').click();
    const read = () => win.evaluate(() => (globalThis as TimingGlobals).openingPreview ?? null);
    await expect.poll(async () => (await read())?.goneAt ?? null, { timeout: 10_000 }).not.toBeNull();
    const probe = await read();
    expect((probe?.goneAt ?? 0) - (probe?.decodedAt ?? 0)).toBeGreaterThanOrEqual(OPENING_MS);
  } finally {
    await app.close();
  }
});

test('as Drashti starts, the photo is up before the window underneath has opened, and stands until it has', async () => {
  test.setTimeout(120_000);
  const { app } = await relaunchApp(await startedOnce(), { DRASHTI_TEST_OPENING: '1' });
  try {
    await fromThePagesStart(app, noteOrder, false);
    const win = await operatorPage(app);
    const { over, after } = await orderOf(win);
    expect(after.opened, 'the window underneath had opened when the opening went').toBe(true);
    const up = over.find((f) => f.up);
    expect(up, 'its photo was up').toBeDefined();
    expect(
      after.at - (up?.at ?? 0),
      'and stood its whole second, but for the frame it came in',
    ).toBeGreaterThan(OPENING_MS - 100);
    // Until the window had opened it held; and then nothing else held it.
    expect(over.filter((f) => !f.held && !f.opened)).toEqual([]);
    await operatorReady(win);
  } finally {
    await app.close();
  }
});

for (const late of [false, true])
  test(`with the window underneath never opening, the opening goes at its limit${late ? ', its photo not up by then either' : ''}`, async () => {
    test.setTimeout(120_000);
    const userData = await startedOnce();
    const { app } = await relaunchApp(userData, {
      DRASHTI_TEST_OPENING: '1',
      // The photo's file answered long past the limit by the main process.
      ...(late ? { DRASHTI_TEST_MEDIA_DELAY_MS: String(PHOTO_LATE_MS) } : {}),
    });
    try {
      await fromThePagesStart(app, noteOrder, true);
      const win = await operatorPage(app);
      const { over, after } = await orderOf(win);
      const lasted = after.at - (over[0]?.at ?? 0);
      // Its limit counts from when it was asked for, a moment before its first frame seen here.
      expect(lasted).toBeGreaterThanOrEqual(OPENING_START_HOLD_MS - 2000);
      expect(lasted).toBeLessThanOrEqual(OPENING_START_HOLD_MS + 3000);
      expect(over.some((f) => f.up)).toBe(!late);
      await expect
        .poll(() => logLines(userData).find((l) => l.includes('Opening: ended')) ?? '')
        .toMatch(
          late
            ? /; its photo was never up; the window was not ready by its limit$/u
            : /; its photo was up after \d+ ms and stood \d+ ms; the window was not ready by its limit$/u,
        );
    } finally {
      await app.close();
    }
  });

for (const hall of [false, true])
  test(`the opening never holds for the window’s own GPU warm-up, which begins only once it has gone${hall ? ', with a hall screen here' : ''}`, async () => {
    // Until alpha.31 the opening stood over the finished controls for all of that warm-up, some 1.5 s on a quick Mac and
    // 10 s on a slow one.
    test.setTimeout(240_000);
    const screens: Record<string, string> = hall
      ? { DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_EXTRA_DISPLAYS: '1' }
      : {};
    const first = await launchApp(screens);
    const setUp = await operatorPage(first.app);
    await operatorReady(setUp);
    if (hall) await setUpScreen(setUp, 'Main Hall', 0);
    await first.app.close();
    // The motion probe keeps every frame of the operator window from its start (render/transition/big-moments/motion-probe.ts): the opening can
    // be over before a look from here comes.
    const { app } = await relaunchApp(first.userData, {
      ...screens,
      DRASHTI_TEST_OPENING: '1',
      DRASHTI_TEST_MOTION_PROBE: '1',
    });
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      const line = () => logLines(first.userData).find((l) => l.includes('Opening: ended')) ?? '';
      await expect
        .poll(line, { timeout: OPENING_START_HOLD_MS + 15_000 })
        .toMatch(/Opening: ended by itself/u);
      console.log(line());
      // Let go before its limit: held for a warm-up that itself waits for its end, it would come to that.
      expect(line()).toMatch(/; the window was ready$/u);
      await expect(win.locator(LIVE_WARM_UP)).toHaveCount(0, { timeout: 120_000 });
      const record: ProbeRead | undefined = await win.evaluate(() =>
        window.drashtiMotionProbe?.read(0, Number.MAX_SAFE_INTEGER),
      );
      if (!record) throw new Error('The motion probe kept no record.');
      const said = (track: string) =>
        (record.states[track] ?? []).map((state, n) => ({ state, frame: record.changes[track]?.[n] ?? -1 }));
      const gone = said('opening-shown').findLast((s) => s.state === '')?.frame ?? -1;
      expect(gone, 'the frame the opening had gone at').toBeGreaterThan(0);
      const marks = said('live-warm-up').filter((s) => s.state !== '');
      // Nothing of it, its code neither, while the opening is there: the first frame seen is no change, so not kept.
      const begun = marks.find((s) => s.state !== 'waits');
      // A Mac always draws with its graphics chip, so its LIVE picture warms up; CI's Windows has nothing to warm.
      if (process.platform === 'darwin') expect(begun, 'the window warmed its GPU up').toBeDefined();
      if (begun) expect(begun.frame, `${line()}: its warm-up began after`).toBeGreaterThan(gone);
      // A lot at a time, whichever way it came to wait: with a hall screen its turn comes after the opening too.
      const lots = await win.evaluate(
        () => performance.getEntriesByName('drashti-warm-up:live-lot', 'mark').length,
      );
      if (process.platform === 'darwin') expect(lots, 'lots it was drawn in').toBeGreaterThan(20);
    } finally {
      await app.close();
    }
  });

test('the window’s own GPU warm-up gives way: nothing of it is drawn while somebody types, and then it goes on to its end', async () => {
  // It is drawn once the opening has gone, so whoever starts Drashti may be at work by then (alpha.31).
  test.skip(process.platform !== 'darwin', 'CI’s Windows draws without a graphics chip: nothing to warm');
  test.setTimeout(240_000);
  const first = await launchApp();
  await operatorReady(await operatorPage(first.app));
  await first.app.close();
  const { app } = await relaunchApp(first.userData, { DRASHTI_TEST_OPENING: '1' });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const lots = () =>
      win.evaluate(() => performance.getEntriesByName('drashti-warm-up:live-lot', 'mark').length);
    await expect.poll(lots, { timeout: 60_000, intervals: [50] }).toBeGreaterThan(0);
    await win.keyboard.press('Shift');
    await letTimePass(win, 500, 'the lot being drawn as the first press comes is drawn to its end');
    const before = await lots();
    for (let i = 0; i < 12; i++) {
      await win.keyboard.press('Shift');
      await letTimePass(win, 250, 'somebody types, four keys a second');
    }
    expect(await lots(), 'drawn while somebody typed').toBe(before);
    await expect(win.locator(LIVE_WARM_UP)).toHaveCount(0, { timeout: 120_000 });
    expect(await lots(), 'drawn once nobody did').toBeGreaterThan(before);
  } finally {
    await app.close();
  }
});

test('a countdown running in the operator window never shows another time while the window’s own GPU warm-up draws', async () => {
  // That warm-up stops the page's clock for its frames. It was under the opening's photo until alpha.31.
  test.skip(process.platform !== 'darwin', 'CI’s Windows draws without a graphics chip: nothing to warm');
  test.setTimeout(150_000);
  const first = await launchApp();
  const setUp = await operatorPage(first.app);
  await operatorReady(setUp);
  await setUp.evaluate(async () => {
    const made = await (globalThis as PageGlobals).drashti.timers.create({
      name: 'Placeholder countdown',
      kind: 'countdown',
      durationMs: 600_000,
      targetTime: null,
      allowsOverrun: false,
    });
    if (!made.ok) throw new Error('The placeholder timer was not created.');
  });
  await first.app.close();
  const { app } = await relaunchApp(first.userData, { DRASHTI_TEST_OPENING: '1' });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await expect(win.getByTestId('opening-start')).toHaveCount(0, {
      timeout: OPENING_START_HOLD_MS + 15_000,
    });
    const timers = await selectLiveTool(win, 'timers');
    await timers.getByTestId('timer-row').getByRole('button', { name: 'Start', exact: true }).click();
    await win.evaluate(() => {
      const seen: number[] = [];
      (globalThis as TimingGlobals).openingCountdown = seen;
      const look = () => {
        const [minutes, seconds] = (document.querySelector('[data-testid="timer-value"]')?.textContent ?? '')
          .split(':')
          .map(Number);
        if (minutes !== undefined && seconds !== undefined) seen.push(minutes * 60 + seconds);
        requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    });
    await letTimePass(win, 12_000, 'nothing is asked of the window meanwhile');
    const { seen, lots } = await win.evaluate(() => ({
      seen: (globalThis as TimingGlobals).openingCountdown ?? [],
      lots: performance.getEntriesByName('drashti-warm-up:live-lot', 'mark').length,
    }));
    expect(lots, 'lots drawn meanwhile').toBeGreaterThan(5);
    expect(new Set(seen).size, 'it counted').toBeGreaterThan(8);
    expect(
      seen.filter((left, n) => left > (seen[n - 1] ?? left) || left < (seen[n - 1] ?? left) - 2),
      'seconds left that did not come next',
    ).toEqual([]);
  } finally {
    await app.close();
  }
});

/** The figures in the log line of an opening that ended by itself (shared/wallpapers/opening.ts, openingFiguresWords). */
const FIGURES =
  /^Opening: ended by itself after (\d+) ms; its photo was up after (\d+) ms and stood (\d+) ms; the window was (?:not ready by its limit|ready)$/u;

test('as it ends, the log says its figures: how soon its photo was up, how long it stood, and why it went', async () => {
  // These lines are how a start on any computer can be read afterwards (Session 58, C4). DRASHTI_OPENING_STARTS starts it
  // that many times.
  const starts = Math.max(1, Number(process.env['DRASHTI_OPENING_STARTS'] ?? '1') || 1);
  test.setTimeout(60_000 + starts * (OPENING_START_HOLD_MS + 20_000));
  const userData = await startedOnce();
  const lines = () =>
    existsSync(join(userData, 'logs'))
      ? logLines(userData)
          .map((l) => l.slice(l.indexOf('Opening: ')))
          .filter((l) => l.startsWith('Opening: ended'))
      : [];
  for (let i = 0; i < starts; i++) {
    const before = lines().length;
    const { app } = await relaunchApp(userData, {
      DRASHTI_TEST_OPENING: '1',
    });
    try {
      await operatorPage(app);
      await expect.poll(() => lines().length, { timeout: OPENING_START_HOLD_MS + 30_000 }).toBe(before + 1);
    } finally {
      await app.close();
    }
    const line = lines().at(-1) ?? '';
    console.log(`start ${String(i + 1)}: ${line}`);
    const [after = 0, up = 0, stood = 0] = (FIGURES.exec(line) ?? []).slice(1).map(Number);
    expect(stood, line).toBeGreaterThanOrEqual(OPENING_MS);
    // The three agree, but for the way from the page to the main process.
    expect(after, line).toBeGreaterThanOrEqual(up + stood - 2);
  }
});
