import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { expectNoSeriousA11yIssues } from '../helpers/a11y';
import { launchApp, operatorPage, operatorReady, type PageGlobals } from '../helpers/helpers';
import { helpOn } from '../helpers/help';

/*
 * The next thing to do (Session 26g): in a show, Next under LIVE is the one primary on the screen,
 * with its key, Back beside it, and no picture of what comes next; Clear all is a strong secondary
 * in its old place with its old key, and Put it back takes that place. Next and Back by mouse do
 * exactly what their keys do, at once. Placeholder content only.
 *
 * alpha.28 UI P5 (Direction A): Next shows Space, the key the operators press for it (→ does the same), 1.8 times as
 * wide as Back. alpha.29: Back, Next and Oops sit under the program in a `1fr 1.6fr auto` grid, so Next is 1.6 times as
 * wide as Back (design-zones/BUILD-SPEC.md §1, "Back, Next and Oops sit under the program in a `1fr 1.6fr auto` grid";
 * arrangement-live.css `.arrangement-live-actions`, 2d2aa5976; the lead's ruling of 14 Dec 21:56 that the arranged
 * LIVE's Back · Next · Oops matches the approved redesign).
 */

const live = (win: Page) =>
  win.evaluate(async () => {
    const { state } = await (globalThis as PageGlobals).drashti.engine.snapshot();
    return { presentation: state.live.presentationId, slide: state.live.slideIndex };
  });

/** The enabled primary buttons in the window, outside dialogs, by their words. */
const primaries = (win: Page) =>
  win.evaluate(() =>
    [...document.querySelectorAll<HTMLButtonElement>('[data-variant="primary"]')]
      .filter((b) => !b.disabled && b.offsetParent !== null && !b.closest('[aria-modal="true"]'))
      .map((b) => b.textContent.replace(/\s+/gu, ' ').trim()),
  );

test('in a show, Next under LIVE is the one primary, with its key; Back beside it; no picture of what comes next', async () => {
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await win.setViewportSize({ width: 1280, height: 720 });
  await operatorReady(win);
  await helpOn(win);
  const next = win.getByTestId('show-next');
  const back = win.getByTestId('show-back');
  await expect(next).toBeVisible();
  await expect(next).toContainText('Next');
  await expect(next.locator('kbd')).toHaveText('Space');
  await expect(back.locator('kbd')).toHaveText('←');
  // Under LIVE, Back on the left.
  const [nextBox, backBox, liveBox] = await Promise.all([
    next.boundingBox(),
    back.boundingBox(),
    win.getByTestId('live-preview').boundingBox(),
  ]);
  expect(nextBox && liveBox && nextBox.y > liveBox.y + liveBox.height - 1).toBe(true);
  expect(backBox && nextBox && backBox.x < nextBox.x).toBe(true);
  expect(backBox && nextBox && Math.abs(nextBox.width - 1.6 * backBox.width)).toBeLessThanOrEqual(0.5);
  // A presentation is shown, nothing live yet: Next starts it, and is the one primary.
  await expect(back).toBeDisabled();
  expect(await primaries(win)).toEqual(['NextSpace']);
  await expect(win.getByTestId('next-preview')).toHaveCount(0);

  // Next and Back by mouse do what the keys do.
  await next.click();
  await expect.poll(() => live(win)).toMatchObject({ slide: 0 });
  const presentation = (await live(win)).presentation;
  // Space does what Next does (its key on the button).
  await win.keyboard.press('Space');
  await expect.poll(() => live(win)).toEqual({ presentation, slide: 1 });
  await win.keyboard.press('ArrowLeft');
  await expect.poll(() => live(win)).toEqual({ presentation, slide: 0 });
  await next.click();
  await expect.poll(() => live(win)).toEqual({ presentation, slide: 1 });
  await back.click();
  await expect.poll(() => live(win)).toEqual({ presentation, slide: 0 });
  await win.keyboard.press('ArrowRight');
  await expect.poll(() => live(win)).toEqual({ presentation, slide: 1 });
  await win.keyboard.press('ArrowLeft');
  await expect.poll(() => live(win)).toEqual({ presentation, slide: 0 });
  expect(await primaries(win)).toEqual(['NextSpace']);
  await expectNoSeriousA11yIssues(win, 'the window in a show');

  // Clear all: a strong secondary, where it was, with its key; Put it back takes its place.
  const clearAll = win.getByRole('button', { name: /^Clear all/u });
  await expect(clearAll).toHaveAttribute('data-variant', 'strong');
  await expect(clearAll.locator('kbd')).toHaveText('F1');
  const clearBox = await clearAll.boundingBox();
  await clearAll.click();
  const putBack = win.getByTestId('put-back');
  await expect(putBack).toHaveAttribute('data-variant', 'warning');
  expect((await putBack.boundingBox())?.x).toBe(clearBox?.x);
  await putBack.click();
  await expect.poll(() => live(win)).toEqual({ presentation, slide: 0 });
  await app.close();
});

test('at the end of the show Next stays the primary and does what → does there: nothing more', async () => {
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  const last = await win.evaluate(async () => {
    const d = (globalThis as PageGlobals).drashti;
    const [p] = await d.library.listPresentations();
    const slideIndex = (p?.slideCount ?? 1) - 1;
    await d.engine.dispatch({ type: 'goLive', presentationId: p?.id ?? '', slideIndex });
    return slideIndex;
  });
  expect(last).toBeGreaterThan(0);
  await expect.poll(() => live(win)).toMatchObject({ slide: last });
  // Never redrawn as slides change (Session 26g: a computer without a graphics chip), Next stays lit.
  await expect(win.getByTestId('show-next')).toBeEnabled();
  expect(await primaries(win)).toEqual(['NextSpace']);
  await win.getByTestId('show-next').click();
  await win.keyboard.press('ArrowRight');
  await expect.poll(() => live(win)).toMatchObject({ slide: last });
  await app.close();
});
