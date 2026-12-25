import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { PageGlobals } from '../helpers/helpers';
import { launchApp, operatorPage, operatorReady } from '../helpers/helpers';

/*
 * Put it back's offer after Clear all (alpha.27, the owner's review of 8 Dec, item 7: "the put back under wallpaper
 * should be there for some time, not for so long"; it stayed until something else went up). It now goes 10 s after
 * Clear all, as the Undo line under the wallpapers does, and Clear all is back in its place: nothing is put back and
 * nothing taken down. Its time stands still while the pointer rests on it or the keyboard is on it, then goes on with
 * what it had left, at least 2 s. Pro and Simple Mode alike. Placeholder slides only.
 *
 * The tests' clock for it is held (helpers.ts: DRASHTI_TEST_PUT_BACK=held) and moved on here; one test lets the
 * window's own clock run, to see the real 10 s.
 */

interface Later {
  drashtiTestPutBackLater?: (ms: number) => void;
}

/** Put it back's clock moved on by `ms`. */
const later = (win: Page, ms: number) =>
  win.evaluate((by) => {
    const move = (globalThis as Later).drashtiTestPutBackLater;
    if (!move) throw new Error('Put it back’s clock is not held (DRASHTI_TEST_PUT_BACK=held)');
    move(by);
  }, ms);

const engineState = (win: Page) =>
  win.evaluate(async () => (await (globalThis as PageGlobals).drashti.engine.snapshot()).state);

/** A placeholder slide up, then Clear all (F1): Put it back offered in Clear all's place. */
async function clearAllOffered(win: Page, putBackId: string): Promise<void> {
  const problem = await win.evaluate(async () => {
    const d = (globalThis as PageGlobals).drashti;
    const [first] = await d.library.listPresentations();
    if (!first) return 'no placeholder presentation';
    await d.engine.dispatch({ type: 'goLive', presentationId: first.id, slideIndex: 0 });
    return '';
  });
  expect(problem).toBe('');
  await expect.poll(async () => (await engineState(win)).layers.slide).not.toBeNull();
  await win.keyboard.press('F1');
  await expect(win.getByTestId(putBackId)).toBeVisible();
  expect((await engineState(win)).canPutBack).toBe(true);
}

/** The offer gone: Clear all back in its place, dimmed with nothing up, and nothing put back. */
async function offerGone(
  win: Page,
  putBackId: string,
  clearAll: ReturnType<Page['getByRole']>,
): Promise<void> {
  await expect(win.getByTestId(putBackId)).toHaveCount(0);
  await expect(clearAll).toBeVisible();
  await expect(clearAll).toHaveAttribute('data-dimmed', 'true');
  const state = await engineState(win);
  expect(state.canPutBack).toBe(false);
  // Nothing came back: the slide Clear all took down is still down.
  expect(state.layers.slide).toBeNull();
}

for (const simple of [false, true])
  test(`${simple ? 'Simple' : 'Pro'} Mode: Put it back goes after 10 s, Clear all back and nothing undone; held while the pointer or keyboard is on it`, async () => {
    test.setTimeout(120_000);
    const { app } = await launchApp();
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      await win.setViewportSize({ width: 1024, height: 645 });
      if (simple) {
        expect(
          await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple')),
        ).toMatchObject({ ok: true });
        await expect(win.getByTestId('simple-buttons')).toBeVisible();
      }
      const putBackId = simple ? 'simple-put-back' : 'put-back';
      const bar = win.getByTestId(simple ? 'simple-buttons' : 'layer-bar');
      const clearAll = bar.getByRole('button', { name: /^Clear all/u });
      // Its 10 s: there at 9 s, gone at 10, Clear all back, the slide still down.
      await clearAllOffered(win, putBackId);
      await win.mouse.move(0, 0);
      await later(win, 9_000);
      await expect(win.getByTestId(putBackId)).toBeVisible();
      await later(win, 1_000);
      await offerGone(win, putBackId, clearAll);
      // Oops still has what Clear all took down: the offer's end took nothing from it.
      expect((await engineState(win)).canOops).toBe(true);

      // The pointer resting on it: its time stands still, then goes on with what it had left (6 s here).
      await clearAllOffered(win, putBackId);
      await later(win, 4_000);
      await win.getByTestId(putBackId).hover();
      await later(win, 60_000);
      await expect(win.getByTestId(putBackId)).toBeVisible();
      await win.mouse.move(0, 0);
      await later(win, 5_999);
      await expect(win.getByTestId(putBackId)).toBeVisible();
      await later(win, 1);
      await offerGone(win, putBackId, clearAll);

      // The keyboard on it (its ring showing): the same, at least 2 s once it has left.
      await clearAllOffered(win, putBackId);
      await later(win, 9_500);
      // The keyboard in use (its ring shows on what it reaches), then on Put it back.
      await win.keyboard.press('Tab');
      await win.getByTestId(putBackId).focus();
      expect(await win.getByTestId(putBackId).evaluate((b) => b.matches(':focus-visible'))).toBe(true);
      await later(win, 60_000);
      await expect(win.getByTestId(putBackId)).toBeVisible();
      await win.getByTestId(putBackId).blur();
      await later(win, 1_999);
      await expect(win.getByTestId(putBackId)).toBeVisible();
      await later(win, 1);
      await offerGone(win, putBackId, clearAll);

      // Pressed in its time, it still puts back, as before.
      await clearAllOffered(win, putBackId);
      await later(win, 9_000);
      await win.getByTestId(putBackId).click();
      await expect(win.getByTestId(putBackId)).toHaveCount(0);
      await expect.poll(async () => (await engineState(win)).layers.slide).not.toBeNull();
      await expect(clearAll).toBeEnabled();
    } finally {
      await app.close();
    }
  });

test('Put it back goes by the window’s own clock too, about 10 s after Clear all', async () => {
  test.setTimeout(90_000);
  // The window's own clock, not the tests' held one.
  const { app } = await launchApp({ DRASHTI_TEST_PUT_BACK: '0' });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await clearAllOffered(win, 'put-back');
    const shown = Date.now();
    await win.mouse.move(0, 0);
    expect(await win.evaluate(() => 'drashtiTestPutBackLater' in globalThis)).toBe(false);
    await expect(win.getByTestId('put-back')).toHaveCount(0, { timeout: 30_000 });
    const after = Date.now() - shown;
    // Not before its 10 s (less what F1 took to show it), and well before a minute.
    expect(after).toBeGreaterThanOrEqual(9_000);
    expect(after).toBeLessThan(30_000);
    await offerGone(
      win,
      'put-back',
      win.getByTestId('layer-bar').getByRole('button', { name: /^Clear all/u }),
    );
  } finally {
    await app.close();
  }
});
