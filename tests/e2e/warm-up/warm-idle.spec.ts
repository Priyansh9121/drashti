import { expect, type Page, test } from '@playwright/test';
import {
  launchApp,
  letTimePass,
  operatorPage,
  operatorReady,
  outputPage,
  setUpScreen,
} from '../helpers/helpers';
import { allowTestTime, vmCapTimed, waitsFor } from '../helpers/ci-virtual-mac';

const WARM_IDLE_VM_CAP = 'WARM-IDLE-VM-CAP';
const timed = vmCapTimed(WARM_IDLE_VM_CAP);
const DURING_MS = 30_000;

/*
 * The LIVE picture's GPU warm-up on a slower computer (sc-warm, E188; render/warm-up/WarmUp.tsx). As Drashti starts, the LIVE
 * picture draws every kind of the show's drawing, unseen, so the GPU has made what the first Take needs. Put in all at
 * once, its scenes took the operator window's main thread for 0.9 s here (3.6 s with it slowed 4x, an older Intel Mac)
 * and every frame was dropped meanwhile, and again as they all turned part-way at once. And while a warm-up held its
 * page's clock still, the slides' transitions and the backgrounds' dissolves it draws part-way each asked for a frame
 * every frame, about 400 a frame, to draw the same again: on every page that warms up (a hall screen's, the stream
 * page's), for as long as a test keeps it drawn. Now the LIVE picture's drawing comes in, and turns part-way, at idle
 * moments a few scenes at a time, and those stand still with the clock everywhere.
 * A test switch keeps the warm-up drawn, to look at; a graphics chip as Chromium says, or none.
 */

const HOLD = { DRASHTI_TEST_HOLD_WARM_UP: '1' };
const WITH_A_CHIP = { DRASHTI_TEST_GPU_COMPOSITING: 'enabled' };
const WITHOUT_A_CHIP = { DRASHTI_TEST_GPU_COMPOSITING: 'disabled_software' };
const LIVE = '[data-testid="live-preview"]';

/**
 * Every frame asked for over 30 of the page's frames, counted from its own frame clock (never through the count), and
 * whether the warm-up in `scope` is still drawn (held).
 */
async function framesAsked(
  page: Page,
  scope: string,
): Promise<{ frames: number; asked: number; still: boolean }> {
  return page.evaluate(
    (scope) =>
      new Promise<{ frames: number; asked: number; still: boolean }>((resolve) => {
        const own = window.requestAnimationFrame.bind(window);
        let asked = 0;
        window.requestAnimationFrame = (callback: FrameRequestCallback) => {
          asked += 1;
          return own(callback);
        };
        let frames = 0;
        const count = () => {
          frames += 1;
          if (frames < 30) {
            own(count);
            return;
          }
          window.requestAnimationFrame = own;
          const tree = document.querySelector(scope)?.querySelector('[data-warm-up]')?.shadowRoot;
          resolve({ frames, asked, still: tree?.querySelector('[data-warm-scene]') !== null });
        };
        own(count);
      }),
    scope,
  );
}

test('the LIVE picture’s warm-up puts its drawing in, and turns it part-way, at idle moments, a few scenes at a time, before its frames', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp({ ...HOLD, ...WITH_A_CHIP });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await expect(win.locator(`${LIVE} [data-warm-up="during"]`)).toHaveCount(1, { timeout: 30_000 });
    const seen = await win.evaluate((live) => {
      const marks = (name: string) => performance.getEntriesByName(name).map((e) => e.startTime);
      const tree = document.querySelector(live)?.querySelector('[data-warm-up]')?.shadowRoot;
      return {
        began: marks('drashti-warm-up:live'),
        slices: marks('drashti-warm-up:live-slice'),
        turns: marks('drashti-warm-up:live-turn'),
        scenes: tree?.querySelectorAll('[data-warm-scene]').length ?? 0,
      };
    }, LIVE);
    // Its drawing begun once (its mark, for a trace), then put in over several idle moments, in order.
    expect(seen.began, 'the warm-up’s drawing begun').toHaveLength(1);
    expect(seen.slices.length, 'slices put in').toBeGreaterThan(1);
    expect(seen.slices.length, 'never more slices than scenes').toBeLessThanOrEqual(seen.scenes);
    expect(seen.slices[0] ?? 0, 'the first slice after it began').toBeGreaterThanOrEqual(
      seen.began[0] ?? Infinity,
    );
    expect([...seen.slices].sort((a, b) => a - b)).toEqual(seen.slices);
    // Then turned part-way over several idle moments too, once all of it was in.
    expect(seen.turns.length, 'slices turned').toBeGreaterThan(1);
    expect(seen.turns.length, 'never more turned slices than scenes').toBeLessThanOrEqual(seen.scenes);
    expect(seen.turns[0] ?? 0, 'the first turned after the last put in').toBeGreaterThan(
      seen.slices.at(-1) ?? Infinity,
    );
    expect([...seen.turns].sort((a, b) => a - b)).toEqual(seen.turns);
  } finally {
    await app.close();
  }
});

test('while the LIVE picture’s warm-up holds the clock still, the transitions and dissolves it draws ask for no frames', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp({ ...HOLD, ...WITH_A_CHIP });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await expect(win.locator(`${LIVE} [data-warm-up="during"]`)).toHaveCount(1, { timeout: 30_000 });
    await letTimePass(win, 1500, 'the held warm-up’s own frames (until they come on time) are over');
    const asked = await framesAsked(win, LIVE);
    expect(asked.still, 'the warm-up still drawn (held)').toBe(true);
    // Before, about 400 a frame. A frame's few left are the window's own (the warm-up's other drawing, its LIVE box).
    expect(
      asked.asked / asked.frames,
      `frames asked for per frame (${String(asked.asked)} in ${String(asked.frames)})`,
    ).toBeLessThan(20);
  } finally {
    await app.close();
  }
});

test('while a hall screen’s and the stream page’s warm-ups hold their clocks still, without a graphics chip, what they draw asks for no frames', async () => {
  test.setTimeout(150_000);
  // As warm-up.spec.ts' every-page test (its 180 s run out on Windows' CI, and warm-up-backgrounds' on a loaded Mac):
  // the LIVE picture's, a hall screen's and the stream page's warm-ups all kept drawn at once, drawn without a chip.
  const { app } = await launchApp({
    ...HOLD,
    ...WITHOUT_A_CHIP,
    DRASHTI_WINDOWED_OUTPUTS: '1',
    DRASHTI_TEST_FAKE_DEVICES: '1',
  });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    // O89 (the lead's ruling of 18 Dec 2026, O40's shape): three pages warming up at once. On CI's virtual Mac alone,
    // each wait runs to its allowance (60 s) and the test's timeout widens by as much, said in WARM-IDLE-VM-CAP lines:
    // GA29s's Mac part 9 (job 154494530039) had the stream page's warm-up not yet drawn at 30 s, both tries. 30 s
    // everywhere else, as before.
    const waits = await waitsFor(win);
    allowTestTime(WARM_IDLE_VM_CAP, waits, 3);
    const during = Math.max(DURING_MS, waits.readyMs);
    await timed(waits, 'the LIVE picture’s warm-up drawn', DURING_MS, () =>
      expect(win.locator(`${LIVE} [data-warm-up="during"]`)).toHaveCount(1, { timeout: during }),
    );
    await setUpScreen(win);
    const out = await outputPage(app);
    const output = '[data-testid="output-root"]';
    await timed(waits, 'a hall screen’s warm-up drawn', DURING_MS, () =>
      expect(out.locator(`${output} [data-warm-up="during"]`)).toHaveCount(1, { timeout: during }),
    );
    await win.getByTestId('open-stream').click();
    const isStream = (p: Page) => p.url().includes('stream.html');
    const program =
      app.windows().find(isStream) ?? (await app.waitForEvent('window', { predicate: isStream }));
    const stream = '[data-testid="program-root"]';
    await timed(waits, 'the stream page’s warm-up drawn', DURING_MS, () =>
      expect(program.locator(`${stream} [data-warm-up="during"]`)).toHaveCount(1, { timeout: during }),
    );
    await letTimePass(win, 1500, 'the held warm-ups’ own frames (until they come on time) are over');
    for (const [what, page, scope] of [
      ['the LIVE picture', win, LIVE],
      ['a hall screen', out, output],
      ['the stream’s page', program, stream],
    ] as const) {
      const asked = await framesAsked(page, scope);
      expect(asked.still, `${what}: the warm-up still drawn (held)`).toBe(true);
      expect(
        asked.asked / asked.frames,
        `${what}: frames asked for per frame (${String(asked.asked)} in ${String(asked.frames)})`,
      ).toBeLessThan(20);
    }
  } finally {
    await app.close();
  }
});
