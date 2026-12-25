import type { Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { chooseMenuItem, launchApp, OWN_APPEARANCE, operatorPage, operatorReady } from '../helpers/helpers';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * A dialog keeps Tab inside it (ui/dialogs/Dialog.tsx's trap; alpha.27, ui-dialogs11's second pass), at CI's 1024 × 645.
 * The trap counted the radios a group's Tab skips as stops: Stream's languages end in “Only these”, not chosen, so Tab
 * from “All” (the real last stop) was not caught and went out of the sheet, to the top bar's Stream. Now only what Tab
 * reaches counts, and a radio group is one stop at the trap's edges, one with nothing chosen too (review11's case:
 * none in a shipped dialog yet, so one is put at the end of the keys sheet here).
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

/** Where the keyboard is: inside `root` or not, which element (marked once, so a second visit is told), and whether it
 * is the root's first Tab stop (in the page's order: drawn, enabled, not taken out of Tab's round). */
function keyboardAt(root: Locator): Promise<{ inside: boolean; id: string; testId: string; first: boolean }> {
  return root.evaluate((r) => {
    const a = document.activeElement as HTMLElement | null;
    if (!a) return { inside: false, id: 'none', testId: '', first: false };
    const id = (a.dataset['tabRound'] ??= String(document.querySelectorAll('[data-tab-round]').length));
    const first = [
      ...r.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]',
      ),
    ].find((el) => el.tabIndex >= 0 && el.offsetParent !== null);
    return { inside: r.contains(a), id, testId: a.getAttribute('data-testid') ?? '', first: a === first };
  });
}

test('Stream: Tab from All, its last stop, goes round to its first control, and Shift+Tab from there back to All', async () => {
  const { app } = await launchApp(OWN_APPEARANCE);
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await sizeOperatorWindow(app, win, SIZE);
    await win.getByTestId('open-stream').click();
    const sheet = win.getByTestId('stream-panel');
    await expect(sheet).toBeVisible();
    await settle(win);
    const all = sheet.getByTestId('languages-all');
    await expect(all, 'All chosen: the group’s stop').toBeChecked();
    await expect(sheet.getByTestId('languages-some')).not.toBeChecked();

    await all.focus();
    await win.keyboard.press('Tab');
    const wrapped = await keyboardAt(sheet);
    expect(wrapped.inside, 'Tab from All stays inside the sheet').toBe(true);
    expect(wrapped.first, 'and lands on its first control').toBe(true);
    await win.keyboard.press('Shift+Tab');
    await expect(all, 'Shift+Tab from the first control lands on All').toBeFocused();

    // A whole round: every Tab stays inside, and it comes back to where it started; the languages are one stop.
    const start = await keyboardAt(sheet);
    const stops: string[] = [];
    for (let i = 0; i < 40; i++) {
      await win.keyboard.press('Tab');
      const at = await keyboardAt(sheet);
      expect(at.inside, `Tab ${String(i + 1)} stays inside the sheet`).toBe(true);
      if (at.id === start.id) break;
      stops.push(at.testId);
    }
    expect(stops.length, 'the round came back to All within 40 stops').toBeLessThan(40);
    expect(stops, 'Only these, not chosen, is not a stop').not.toContain('languages-some');
  } finally {
    await app.close();
  }
});

test('a radio group with nothing chosen, last in a dialog, is one stop: Tab from it goes round, Shift+Tab comes back to it', async () => {
  const { app } = await launchApp(OWN_APPEARANCE);
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await sizeOperatorWindow(app, win, SIZE);
    await chooseMenuItem(app, 'keyboard-shortcuts');
    const sheet = win.getByTestId('keys-sheet');
    await expect(sheet).toBeVisible();
    await settle(win);
    // Three choices, none chosen, after everything else in the dialog.
    await sheet.evaluate((root) => {
      const group = document.createElement('fieldset');
      group.dataset['testid'] = 'none-chosen';
      for (const word of ['One', 'Two', 'Three']) {
        const label = document.createElement('label');
        const radio = document.createElement('input');
        radio.type = 'radio';
        radio.name = 'ui11-none-chosen';
        radio.dataset['testid'] = `none-chosen-${word.toLowerCase()}`;
        label.append(radio, ` ${word}`);
        group.append(label);
      }
      root.append(group);
    });
    const group = sheet.getByTestId('none-chosen');
    const one = sheet.getByTestId('none-chosen-one');
    await expect(one).toBeVisible();
    await expect(sheet.locator('input[name="ui11-none-chosen"]:checked')).toHaveCount(0);

    // Tab arrives at a group with none chosen on its first radio: Tab from there leaves the group, so goes round.
    await one.focus();
    await win.keyboard.press('Tab');
    const wrapped = await keyboardAt(sheet);
    expect(wrapped.inside, 'Tab from the group stays inside the dialog').toBe(true);
    expect(wrapped.first, 'and lands on its first control').toBe(true);
    await win.keyboard.press('Shift+Tab');
    expect(
      await group.evaluate((g) => g.contains(document.activeElement)),
      'Shift+Tab from the first control comes back to the group',
    ).toBe(true);
  } finally {
    await app.close();
  }
});
