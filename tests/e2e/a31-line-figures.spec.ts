import { expect, test } from '@playwright/test';
import { launchApp, operatorPage, operatorReady } from './helpers';
import { livelyOnAChip } from './watch-movement';
import { sizeOperatorWindow } from './window-size';

/*
 * The line figures of the empty places (alpha.31, ui/LineFigure.tsx): each answers the mouse once and rests, stays still
 * with reduced motion, and goes first in a short window, where the words and the way on stay whole.
 */
test('an empty place’s figure answers the mouse, rests, and gives its room to the words', async () => {
  const { app } = await launchApp({
    DRASHTI_TEST_MOTION_AT_START: 'lively',
    DRASHTI_TEST_GPU_COMPOSITING: 'enabled',
  });
  try {
    const win = await operatorPage(app);
    await win.emulateMedia({ reducedMotion: 'no-preference' });
    await operatorReady(win);
    await livelyOnAChip(win);
    await sizeOperatorWindow(app, win, { width: 1440, height: 900 });
    const words = win.getByText('No playlists yet');
    const empty = win.locator('.lamp-empty').filter({ has: words });
    const figure = empty.locator('[data-line-figure="shelf"]');
    const wayOn = empty.getByTestId('empty-new-playlist');
    await expect(figure).toBeVisible();
    await expect(wayOn).toBeInViewport({ ratio: 1 });
    /** Its whole drawing, as text. */
    const drawn = () =>
      figure.evaluate((el) => [...el.querySelectorAll('path')].map((p) => p.getAttribute('d')).join('|'));
    await expect.poll(async () => (await drawn()).length).toBeGreaterThan(500);
    /** Once two frames in a row are the same, it rests. */
    const rests = () =>
      figure.evaluate(async (el) => {
        const all = () => [...el.querySelectorAll('path')].map((p) => p.getAttribute('d')).join('|');
        for (let was = '', now = all(); was !== now;) {
          was = now;
          for (let i = 0; i < 4; i++) await new Promise((next) => requestAnimationFrame(next));
          now = all();
        }
      });
    // Away from it first: where the mouse stood as the window opened is not asked.
    await win.mouse.move(720, 4);
    await rests();
    const atRest = await drawn();
    await words.hover();
    await expect.poll(drawn).not.toBe(atRest);
    await rests();
    const answered = await drawn();
    expect(answered).not.toBe(atRest);
    await win.mouse.move(720, 4);
    await expect.poll(drawn).toBe(atRest);

    await win.emulateMedia({ reducedMotion: 'reduce' });
    await expect(win.locator('html')).toHaveAttribute('data-console-motion30', 'off');
    await words.hover();
    await rests();
    expect(await drawn(), 'with reduced motion').toBe(atRest);

    await sizeOperatorWindow(app, win, { width: 1024, height: 645 });
    await expect(figure).toBeHidden();
    await expect(words).toBeInViewport({ ratio: 1 });
    await expect(wayOn).toBeInViewport({ ratio: 1 });
  } finally {
    await app.close();
  }
});
