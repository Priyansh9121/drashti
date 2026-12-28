import { expect, test } from '@playwright/test';
import { chooseMenuItem, launchApp, operatorPage, operatorReady } from '../helpers/helpers';
import { livelyOnAChip, watchMovement } from '../helpers/seeing/watch-movement';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * The line figures of the empty places (alpha.31, ui/drawing/LineFigure.tsx): each answers the mouse once and rests, stays still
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
    // The playlists' own place has no figure since alpha.32: a new playlist's, open in the middle.
    await win.getByTestId('empty-new-playlist').click();
    await win.keyboard.press('Enter');
    const words = win.getByTestId('open-playlist').getByText('This playlist is empty');
    const empty = win.locator('.lamp-empty').filter({ has: words });
    const figure = empty.locator('[data-line-figure="shelf"]');
    const wayOn = empty.getByRole('button', { name: 'Add files…' });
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
    await expect(win.locator('html')).toHaveAttribute('data-console-motion', 'off');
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

/*
 * About's three lamps stand on a stand of the same lines, in a light from above that is lit once as the window opens; then
 * the lamps are lit one after the other (help/about.css). With reduced motion nothing in it moves: a11y.spec.ts.
 */
test('About is lit once as it opens, its light, the stand’s edge and its three lamps, and rests', async () => {
  const { app } = await launchApp({
    DRASHTI_TEST_MOTION_AT_START: 'lively',
    DRASHTI_TEST_GPU_COMPOSITING: 'enabled',
  });
  try {
    const win = await operatorPage(app);
    await win.emulateMedia({ reducedMotion: 'no-preference' });
    await operatorReady(win);
    await livelyOnAChip(win);
    await sizeOperatorWindow(app, win, { width: 1024, height: 645 });
    // The mouse was the last to be used: for a key nothing would move.
    await win.mouse.move(512, 300);
    await win.mouse.move(520, 300);
    const ran = await watchMovement(win, {
      inside: '[data-about-light], [data-edge], [data-about-flames]',
    });
    await chooseMenuItem(app, 'about');
    const about = win.getByTestId('about');
    await expect(about.getByTestId('about-version')).toHaveText(/^Drashti \d+\.\d+\.\d+/);
    const flames = about.locator('[data-about-flames] > span');
    await expect(flames).toHaveCount(3);
    await expect
      .poll(() =>
        about.evaluate((el) => el.getAnimations({ subtree: true }).every((a) => a.playState === 'finished')),
      )
      .toBe(true);
    expect([...(await ran())].sort()).toEqual([
      'about: opacity 320',
      'about: opacity 420',
      'about: strokeDasharray 460',
    ]);
    // All three are lit, each from its own part of the one picture.
    expect(await flames.evaluateAll((all) => all.map((one) => getComputedStyle(one).opacity))).toEqual([
      '1',
      '1',
      '1',
    ]);
    expect(
      await flames.evaluateAll((all) =>
        all.every((one) =>
          /about-lit-(?:dark|light)[^"]*\.webp/u.test(getComputedStyle(one).backgroundImage),
        ),
      ),
    ).toBe(true);
    // Nothing is cut in the smallest window: the whole of it, its name and its key.
    await expect(about).toBeInViewport({ ratio: 1 });
    expect(
      await about.locator('[data-dialog-body]').evaluate((el) => el.scrollHeight - el.clientHeight),
    ).toBeLessThanOrEqual(0);
  } finally {
    await app.close();
  }
});
