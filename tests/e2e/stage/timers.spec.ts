import { editorClosed, openEditor, openToolPanel } from '../helpers/seeing/tool-window';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { PageGlobals } from '../helpers/helpers';
import {
  holdStill,
  launchApp,
  letTimePass,
  operatorPage,
  operatorReady,
  outputPages,
  outputReady,
  setUpScreen,
} from '../helpers/helpers';

/*
 * Timers: the engine sends only start, pause and reset; every window works
 * out the time from the shared clock, so two outputs show the same time
 * without a message every second. Show for the audience puts the timer up on the
 * hall's screens in its own look (Session 55, Part 15: before, Show on the screens put it
 * up alone in the slide's place, and before Session 50 as a message).
 */

const snapshot = (win: Page) => win.evaluate(() => (globalThis as PageGlobals).drashti.engine.snapshot());

/** Wait until the timer is half-way through a second, so no window is about to turn over. */
async function midSecond(page: Page, startedAt: number): Promise<void> {
  const phase = (Date.now() - startedAt) % 1000;
  await letTimePass(page, (1500 - phase) % 1000, 'to the middle of a second of the timer');
}

test('a countdown on the audience screens stays in step on two windows, with no message a second', async () => {
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_EXTRA_DISPLAYS: '1' });
  const win = await operatorPage(app);
  await setUpScreen(win, 'Main Hall', 0);
  await setUpScreen(win, 'Overflow', 1);
  await expect.poll(() => outputPages(app).length).toBe(2);
  const [a, b] = outputPages(app) as [Page, Page];
  for (const o of [a, b]) await outputReady(o);

  // Make a countdown in the operator window, start it, and show it on the screens.
  // On the side (alpha.28, P11); New timer opens its own small window.
  const timers = await openToolPanel(win, 'timers');
  const form = (
    await openEditor(app, timers.getByRole('button', { name: 'New timer' }), 'timers')
  ).getByTestId('timer-form');
  await form.getByRole('textbox', { name: 'Timer name' }).fill('Placeholder sabha starts in');
  await form.getByRole('textbox', { name: 'Length' }).fill('5:00');
  await form.getByRole('button', { name: 'Save' }).click();
  await editorClosed(app, 'timers');
  const row = timers.getByTestId('timer-row');
  await expect(row.getByTestId('timer-value')).toHaveText('5:00');
  await row.getByRole('button', { name: 'Start' }).click();
  await row.getByRole('button', { name: 'Show for the audience' }).click();
  const timerOn = (p: Page) => p.locator('[data-layer="timer"] [data-testid="audience-timer-time"]');
  const timeOf = async (p: Page) => (await timerOn(p).getAttribute('data-time')) ?? '';
  for (const p of [a, b]) await expect(timerOn(p)).toHaveAttribute('data-time', /^4:/);

  const state = (await snapshot(win)).state;
  const startedAt = state.timers[0]?.startedAt ?? 0;
  expect(startedAt).toBeGreaterThan(0);
  const rev = (await snapshot(win)).rev;

  // Sampled together, half-way through a second: the same time on both, counting down.
  const seen: string[] = [];
  for (let i = 0; i < 3; i++) {
    await midSecond(win, startedAt);
    const [ta, tb] = await Promise.all([timeOf(a), timeOf(b)]);
    expect(ta).toBe(tb);
    seen.push(ta);
  }
  expect(new Set(seen).size).toBe(3);
  // Nothing was sent while it counted.
  expect((await snapshot(win)).rev).toBe(rev);

  // Pause: both stop at the same time and stay there.
  await row.getByRole('button', { name: 'Pause' }).click();
  await expect(row).not.toHaveAttribute('data-running', 'true');
  const paused = await timeOf(a);
  await holdStill(
    async () => (await timeOf(a)) === paused && (await timeOf(b)) === paused,
    1500,
    'paused, both windows stay where they stopped',
  );
  // Reset: back to 5:00 everywhere.
  await row.getByRole('button', { name: 'Reset' }).click();
  for (const p of [a, b]) await expect(timerOn(p)).toHaveAttribute('data-time', '5:00');

  // Taken off the screens (Hide).
  await row.getByRole('button', { name: 'Hide' }).click();
  for (const p of [a, b]) await expect(timerOn(p)).toHaveCount(0);

  await app.close();
});

test('a timer deleted in its small window comes back with Undo as itself: a playlist row that starts it starts it again', async () => {
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  const row = await win.evaluate(async () => {
    const d = (globalThis as PageGlobals).drashti;
    const timer = await d.timers.create({
      name: 'Placeholder talk',
      kind: 'countdown',
      durationMs: 300_000,
      targetTime: null,
      allowsOverrun: true,
    });
    const deck = await d.library.newFromWords('Placeholder words', 'Placeholder slide');
    const list = await d.playlists.create('Placeholder sabha', null, false);
    if (!timer.ok || !deck.ok || !list.ok) throw new Error('The timer and its row were not made');
    const playlistId = list.ids[0] ?? '';
    await d.playlists.addItems(playlistId, null, [{ kind: 'presentation', presentationId: deck.id }]);
    const itemId = (await d.playlists.items(playlistId))[0]?.id ?? '';
    const cued = await d.playlists.setTimers(itemId, [{ timerId: timer.id, action: 'start' }]);
    if (!cued.ok) throw new Error(cued.message);
    return { timerId: timer.id, playlistId, itemId };
  });
  const before = (await snapshot(win)).state.timers;
  expect(before.map((t) => t.id)).toEqual([row.timerId]);

  const timers = await openToolPanel(win, 'timers');
  const editor = await openEditor(app, timers.getByRole('button', { name: 'Edit' }), 'timers');
  await editor.getByTestId('timer-form').getByRole('button', { name: 'Delete' }).click();
  await editorClosed(app, 'timers');
  await expect(timers.getByTestId('timer-row')).toHaveCount(0);

  const line = win.getByTestId('undo-removal');
  await expect(line).toContainText('Deleted the timer “Placeholder talk”');
  await line.getByRole('button', { name: /Undo/u }).click();
  await expect(timers.getByTestId('timer-row')).toHaveCount(1);
  expect((await snapshot(win)).state.timers).toEqual(before);

  await win.evaluate(
    ({ playlistId, itemId }) =>
      (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'playItem', playlistId, itemId }),
    row,
  );
  await expect(timers.getByTestId('timer-row')).toHaveAttribute('data-running', 'true');
  await app.close();
});
