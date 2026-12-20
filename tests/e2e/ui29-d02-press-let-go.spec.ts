import { DEFAULT_DARK } from './approved-appearance-axis';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import {
  chooseMenuItem,
  launchApp,
  letTimePass,
  operatorPage,
  operatorReady,
  type PageGlobals,
} from './helpers';

/*
 * D-02's press, let go off its card by a touch (sc-review-2's L4, SC-REVIEW-2-NIGHT.md; the lead's fix for alpha.29,
 * 16 Dec). A touch's pointer is captured by the card it went down on (Chromium's implicit capture), so its pointerup is
 * the card's wherever the finger is lifted. A finger slid off the card chooses nothing (no click), and the press must
 * not wait for that appearance's write: the menu choosing the same appearance a moment later is no pointer's choice,
 * and sweeps nothing. The press is judged by the place it was let go, as a mouse's is.
 *
 * The touch is dispatched as the page hears a captured one: pointerdown on the card, pointerup on the card at the
 * place the finger was lifted, and no click. A press let go on its card, then that same write by the menu, sweeps (the
 * check that the band's sweep is seen here at all).
 */

/** Each D-02 paint on a band block from now (operator-bindings.ts sweep), counted. */
const countBandPaints = (win: Page) =>
  win.evaluate(() => {
    const w = globalThis as unknown as { d02Paints?: number; d02Watch?: MutationObserver };
    w.d02Paints = 0;
    w.d02Watch ??= new MutationObserver((changes) => {
      for (const change of changes)
        for (const node of change.addedNodes)
          if (
            node instanceof HTMLElement &&
            node.dataset['operatorMotionPaint'] !== undefined &&
            change.target instanceof HTMLElement &&
            change.target.parentElement?.hasAttribute('data-band')
          )
            w.d02Paints = (w.d02Paints ?? 0) + 1;
    });
    w.d02Watch.observe(document.documentElement, { childList: true, subtree: true });
  });
const bandPaints = (win: Page) =>
  win.evaluate(() => (globalThis as unknown as { d02Paints?: number }).d02Paints ?? 0);

/** A touch on the card, captured by it: down at its middle, lifted at `liftAt` (its middle if not given), no click. */
const touch = (win: Page, card: string, liftAt?: { x: number; y: number }) =>
  win.evaluate(
    ([selector, lift]) => {
      const el = document.querySelector(selector);
      if (!(el instanceof HTMLElement)) throw new Error(`no card ${selector}`);
      const box = el.getBoundingClientRect();
      const middle = { x: box.left + box.width / 2, y: box.top + box.height / 2 };
      const at = lift ?? middle;
      const pointer = (type: string, x: number, y: number, buttons: number) =>
        new PointerEvent(type, {
          bubbles: true,
          cancelable: true,
          composed: true,
          pointerId: 7,
          pointerType: 'touch',
          isPrimary: true,
          button: 0,
          buttons,
          clientX: x,
          clientY: y,
        });
      el.dispatchEvent(pointer('pointerdown', middle.x, middle.y, 1));
      // Captured: the card's pointerup, at the place the finger was lifted.
      el.dispatchEvent(pointer('pointerup', at.x, at.y, 0));
      const under = document.elementFromPoint(at.x, at.y);
      return { onCard: under !== null && el.contains(under) };
    },
    [card, liftAt ?? null] as const,
  );

test('D-02: a touch slid off its appearance card chooses nothing, and that appearance chosen by the menu then sweeps nothing (L4)', async () => {
  test.setTimeout(90_000);
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await win.setViewportSize({ width: 1280, height: 720 });
    await operatorReady(win);
    // Calm: its crossfade sweeps with a graphics chip or without one (operator-bindings.ts mode()).
    expect(
      await win.evaluate(() => (globalThis as PageGlobals).drashti.appearance.setMotion('calm')),
    ).toEqual({ ok: true });
    await expect(win.locator('html')).toHaveAttribute('data-interface-motion', 'calm');
    const band = win.locator('[data-band][data-testid="band"]').first();
    const made = await win.evaluate(() =>
      (globalThis as PageGlobals).drashti.appearance.make({
        name: 'Placeholder touch let go',
        base: 'dark',
        accent: '#0b5c7a',
      }),
    );
    if (!made.ok) throw new Error(made.message);
    const own = made.id;
    await expect(win.locator('html')).toHaveAttribute('data-appearance', own);
    await expect.poll(() => band.evaluate((el) => el.getBoundingClientRect().height)).toBeGreaterThan(0);

    // In front and shown: by design the owner starts nothing in a hidden window (ui29-operator-motion-items).
    await win.bringToFront();
    const dialog = win.getByTestId('appearance-dialog');
    await chooseMenuItem(app, 'appearance-window');
    await expect(dialog).toBeVisible();
    const card = `[data-testid="appearance-dialog"] [data-testid="appearance-choice"][data-choice="${own}"]`;
    await win.locator(card).scrollIntoViewIfNeeded();
    // Off the card: the window's top left corner, outside the Appearance window.
    const off = { x: 4, y: 4 };

    /** Away to Black by the menu (no press: nothing sweeps), then the press, then the menu choosing `own`. */
    const pressThenMenu = async (liftAt?: { x: number; y: number }) => {
      await chooseMenuItem(app, `appearance-${DEFAULT_DARK.id}`);
      await expect(win.locator('html')).toHaveAttribute('data-appearance', DEFAULT_DARK.id);
      await letTimePass(win, 900, 'the show has not changed for a moment');
      await countBandPaints(win);
      const lifted = await touch(win, card, liftAt);
      await chooseMenuItem(app, `appearance-${own}`);
      await expect(win.locator('html')).toHaveAttribute('data-appearance', own);
      await expect.poll(() => band.evaluate((el) => el.getBoundingClientRect().height)).toBeGreaterThan(0);
      await letTimePass(win, 600, 'long enough for a sweep to have started');
      return { ...lifted, paints: await bandPaints(win) };
    };

    // Let go on its card: the press waits for its write, and the menu's write of that appearance sweeps.
    const on = await pressThenMenu();
    expect(on.onCard, 'lifted on its card').toBe(true);
    expect(on.paints, 'the band swept for a press let go on its card').toBeGreaterThan(0);

    // Slid off its card (captured, so its pointerup is still the card's): it chose nothing, so nothing sweeps.
    const slid = await pressThenMenu(off);
    expect(slid.onCard, 'lifted off its card').toBe(false);
    expect(slid.paints, 'no sweep for a touch slid off its card').toBe(0);
  } finally {
    await app.close();
  }
});
