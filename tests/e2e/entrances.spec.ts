import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { PageGlobals } from './helpers';
import { launchApp, letTimePass, operatorPage, operatorReady, outputPage, setUpScreen } from './helpers';
import { engineState, holdClock, setMovement } from './placeholder-slides';

/*
 * A message banner's entrance (Session 27, the design lab's): Calm fades in in place, Bold rises in from its
 * edge, timed by the engine's clock from when it went up. Changing a message's words or another message joining
 * never plays it again. Outputs held at moments (a test switch) show it part-way. Placeholder words only. The
 * ticker band's entrance was tried here through a phone's announcement, its only way up, until Announcements
 * was taken out after alpha.25.
 */

const dispatch = (win: Page, command: unknown) =>
  win.evaluate((c) => (globalThis as PageGlobals).drashti.engine.dispatch(c as never), command);

/** An element's entrance as it is drawn now: how far in (ms; '' when in place), its opacity and transform. */
const entering = (out: Page, selector: string) =>
  out.locator(selector).evaluate((el) => ({
    at: el.getAttribute('data-entrance-at') ?? '',
    opacity: (el as HTMLElement).style.opacity,
    transform: (el as HTMLElement).style.transform,
  }));

test('a message banner comes in from when it went up, Calm and Bold; an update or another message never plays it again', async () => {
  test.setTimeout(180_000);
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_TEST_CLOCK_HOLD: '1' });
  const win = await operatorPage(app);
  await operatorReady(win);
  await setUpScreen(win);
  const out = await outputPage(app);
  await expect(out.getByTestId('output-root')).toHaveAttribute('data-fonts', 'ready', { timeout: 20_000 });
  const banner = '[data-layer="messages"]';
  for (const movement of ['calm', 'bold'] as const) {
    await setMovement(app, movement);
    await expect(out.getByTestId('output-root')).toHaveAttribute('data-movement', movement);
    await holdClock(app, Date.now() - 60_000);
    await dispatch(win, { type: 'showMessage', message: { id: 'm1', text: 'Placeholder message one' } });
    const shownAt = (await engineState(win)).layers.messages[0]?.shownAt ?? 0;
    expect(shownAt).toBeGreaterThan(0);
    await holdClock(app, shownAt + 100);
    await expect.poll(async () => (await entering(out, banner)).at).toBe('100');
    const part = await entering(out, banner);
    expect(Number(part.opacity)).toBeGreaterThan(0);
    expect(Number(part.opacity)).toBeLessThan(1);
    if (movement === 'bold') expect(part.transform, 'Bold rises in from below').toMatch(/^translateY\(\d/u);
    else expect(part.transform, 'Calm fades in place').toBe('');
    await holdClock(app, shownAt + 1000);
    await expect.poll(async () => (await entering(out, banner)).at).toBe('');
    // New words for it, and a second message joining, well after its entrance (real time): nothing comes in
    // again (a replay would show, 100 ms in).
    await letTimePass(win, 400, 'well after its entrance, in real time');
    await dispatch(win, { type: 'showMessage', message: { id: 'm1', text: 'Placeholder message changed' } });
    await dispatch(win, { type: 'showMessage', message: { id: 'm2', text: 'Placeholder message two' } });
    const messages = (await engineState(win)).layers.messages;
    expect(messages.find((m) => m.id === 'm1')?.shownAt).toBe(shownAt);
    const joined = messages.find((m) => m.id === 'm2')?.shownAt ?? 0;
    await holdClock(app, joined + 100);
    await expect(out.locator(banner)).toContainText('Placeholder message changed');
    expect(await entering(out, banner)).toEqual({ at: '', opacity: '', transform: '' });
    await holdClock(app, null);
    await dispatch(win, { type: 'hideMessage', messageId: 'm1' });
    await dispatch(win, { type: 'hideMessage', messageId: 'm2' });
    await expect(out.locator(banner)).toHaveCount(0);
  }
  await app.close();
});
