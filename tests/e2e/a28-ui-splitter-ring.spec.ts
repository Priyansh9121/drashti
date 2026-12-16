import { expect, test } from '@playwright/test';
import { launchApp, operatorPage, operatorReady } from './helpers';

/*
 * The live column's divider after a mouse drag (alpha.28 UI, ui29 R4; the owner's blue box): the drag keeps the focus
 * on the divider (its arrows stay the show's, Next and Previous slide, until the keyboard reaches it: K25), but draws
 * no focus ring, which only a keyboard focus shows (:focus-visible over :focus). Tab onto it and the ring is there.
 */

test('a mouse drag of the live column divider leaves no focus ring; Tab onto it shows one', async () => {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await win.setViewportSize({ width: 1280, height: 720 });
    const sep = win.getByRole('separator', { name: /live column/i });
    const box = await sep.boundingBox();
    if (!box) throw new Error('No live column divider');
    const x = box.x + box.width / 2;
    const y = box.y + 200;
    await win.mouse.move(x, y);
    await win.mouse.down();
    await win.mouse.move(x - 60, y, { steps: 6 });
    await win.mouse.up();
    await win.mouse.move(640, 300);

    const state = () =>
      sep.evaluate((el) => ({ focused: document.activeElement === el, ring: el.matches(':focus-visible') }));
    expect(await state()).toEqual({ focused: true, ring: false });

    // Tab onto it from the Tab stop before it: the keyboard's focus shows the ring.
    await sep.evaluate((el) => {
      const stops = [...document.querySelectorAll<HTMLElement>('*')].filter(
        (e) => e.tabIndex >= 0 && !e.hasAttribute('disabled') && e.getClientRects().length > 0,
      );
      stops[stops.indexOf(el as HTMLElement) - 1]?.focus();
    });
    await win.keyboard.press('Tab');
    expect(await state()).toEqual({ focused: true, ring: true });
  } finally {
    await app.close();
  }
});
