import type { Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { chooseMenuItem, launchApp, openLibrary, operatorPage, operatorReady } from '../helpers/helpers';
import { withOpenings } from '../pictures/opening-folder';
import { dispatch } from '../helpers/seeing/time-bar-helpers';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * The keyboard a dialog gives itself, as it opens and as it closes, is quiet (alpha.27, ui-dialogs11): the control has
 * the focus and its ring as ever, and the same name and description for a screen reader, but no tooltip. After any key,
 * a dialog opened from the menu showed its Close's tooltip over its first line, and Esc put the opener's tooltip up as
 * the dialog went, for someone using the mouse too. The user's own Tab, Shift+Tab, arrows and the pointer still show
 * tooltips as before. At CI's 1024 × 645.
 */

const SIZE = { width: 1024, height: 645 } as const;

async function settle(win: Page): Promise<void> {
  await win.evaluate(() => document.fonts.ready.then(() => undefined));
  await expect
    .poll(() =>
      win
        .locator('[aria-modal="true"]')
        .last()
        .evaluate((d) => d.getAnimations({ subtree: true }).filter((a) => a.playState === 'running').length),
    )
    .toBe(0);
}

/** Two frames on: a tooltip opened by the focus would be drawn by then. */
function frames(win: Page): Promise<void> {
  return win.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            resolve();
          });
        });
      }),
  );
}

/** A tooltip in sight with exactly these words. */
function tipOf(win: Page, words: string): Locator {
  return win.locator('[role="tooltip"]:visible').filter({ hasText: new RegExp(`^${words}$`, 'u') });
}

/** Its focus ring: the keyboard's focus (:focus-visible), drawn (an outline or a ring). */
function ring(control: Locator): Promise<{ keyboard: boolean; drawn: boolean }> {
  return control.evaluate((el) => {
    const s = getComputedStyle(el);
    return {
      keyboard: el.matches(':focus-visible'),
      drawn: (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0) || s.boxShadow !== 'none',
    };
  });
}

/** What a screen reader is told of it: its name and what describes it. */
function told(control: Locator): Promise<{ name: string | null; describedBy: string | null }> {
  return control.evaluate((el) => ({
    name: el.getAttribute('aria-label'),
    describedBy: el.getAttribute('aria-describedby'),
  }));
}

test('a dialog opened from the menu after a key: its Close has the keyboard and its ring, but no tooltip over the first line; the pointer, Tab and Shift+Tab show it', async () => {
  const { app } = await launchApp({}, withOpenings());
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await sizeOperatorWindow(app, win, SIZE);
    await win.mouse.move(1, 1);
    // Any key: an operator works the show by its keys.
    await win.keyboard.press('Tab');
    await chooseMenuItem(app, 'opening');
    const dialog = win.getByTestId('opening-dialog');
    await expect(dialog).toBeVisible();
    await settle(win);
    const close = dialog.getByRole('button', { name: 'Close the opening', exact: true });

    await expect(close, 'the dialog’s first control has the keyboard').toBeFocused();
    await expect.poll(() => ring(close), 'with its focus ring').toEqual({ keyboard: true, drawn: true });
    const quietly = await told(close);
    await frames(win);
    expect(await tipOf(win, 'Close the opening').count(), 'but no tooltip over the dialog’s first line').toBe(
      0,
    );

    // The pointer shows it, the keyboard staying.
    await close.hover();
    await expect(tipOf(win, 'Close the opening'), 'the pointer on Close shows its tooltip').toBeVisible();
    await win.mouse.move(1, 1);
    await expect(tipOf(win, 'Close the opening'), 'and it goes with the pointer').toHaveCount(0);
    await expect(close).toBeFocused();

    // The user's own Tab away and Shift+Tab back show it.
    await win.keyboard.press('Tab');
    await expect(close).not.toBeFocused();
    await win.keyboard.press('Shift+Tab');
    await expect(close, 'Shift+Tab is back on Close').toBeFocused();
    await expect(tipOf(win, 'Close the opening'), 'the user’s own Shift+Tab shows its tooltip').toBeVisible();
    await expect.poll(() => ring(close)).toEqual({ keyboard: true, drawn: true });
    expect(await told(close), 'a screen reader is told the same as with the user’s own focus').toEqual(
      quietly,
    );
  } finally {
    await app.close();
  }
});

test('Esc gives the keyboard back to the opener with its ring but no tooltip, after a click too; the pointer, Tab and the tool rail’s arrows show tooltips', async () => {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await sizeOperatorWindow(app, win, SIZE);
    await openLibrary(win);
    const opener = win.getByTestId('kirtan-bundle-export');
    const words = 'Export kirtan bundle…';

    // Opened with the mouse, closed with Esc, the pointer away from the opener.
    await opener.click();
    const dialog = win.getByTestId('kirtan-bundle-export-dialog');
    await expect(dialog).toBeVisible();
    await win.mouse.move(1, 1);
    await settle(win);
    await win.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(opener, 'the keyboard is back on the opener').toBeFocused();
    await expect
      .poll(() => ring(opener), 'with its focus ring (Esc is a key)')
      .toEqual({ keyboard: true, drawn: true });
    const quietly = await told(opener);
    await frames(win);
    expect(await tipOf(win, words).count(), 'but no tooltip pops up under it').toBe(0);

    // The pointer shows it.
    await opener.hover();
    await expect(tipOf(win, words), 'the pointer on the opener shows its tooltip').toBeVisible();
    await win.mouse.move(1, 1);
    await expect(tipOf(win, words)).toHaveCount(0);

    // The user's own Tab away and Shift+Tab back show it.
    await win.keyboard.press('Tab');
    await expect(opener).not.toBeFocused();
    await win.keyboard.press('Shift+Tab');
    await expect(opener, 'Shift+Tab is back on the opener').toBeFocused();
    await expect(tipOf(win, words), 'the user’s own Shift+Tab shows its tooltip').toBeVisible();
    expect(await told(opener), 'a screen reader is told the same as with the user’s own focus').toEqual(
      quietly,
    );

    // The tool rail's arrows: the tool they reach says under its name what goes on there, in a window with room for both
    // (alpha.31; no tip lies over LIVE beside it). A message is up on the stage, the second tool's.
    await sizeOperatorWindow(app, win, { width: 1440, height: 900 });
    await dispatch(win, { type: 'setStageMessage', text: 'Placeholder wait' });
    const rail = win.getByRole('toolbar', { name: 'Tools' });
    await expect(rail).toBeVisible();
    await rail.locator('[tabindex="0"]').focus();
    await win.keyboard.press('Home');
    const first = await win.evaluate(() => document.activeElement?.getAttribute('data-testid') ?? '');
    await win.keyboard.press('ArrowDown');
    const reached = win.locator(':focus');
    await expect(reached, 'ArrowDown moved along the rail').not.toHaveAttribute('data-testid', first);
    const tool = (await reached.getAttribute('aria-label')) ?? '';
    expect(tool, 'a named tool').not.toBe('');
    await expect(
      reached.locator('.placed-tool-now'),
      'the tool ArrowDown reached says how it stands',
    ).toBeVisible();
    await expect(rail.locator('.placed-tool-now'), 'and no other').toHaveCount(1);
  } finally {
    await app.close();
  }
});
