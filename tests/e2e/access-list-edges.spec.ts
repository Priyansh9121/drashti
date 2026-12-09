import type { ElectronApplication, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { chooseMenuItem, launchApp, operatorPage, operatorReady, windowShowing } from './helpers';

/*
 * The Access List's own edges (alpha.27, a-settings, ui-dialogs11), at CI's 1024 × 645 and wider:
 * - its search field shows the whole of what it says it finds (“Gmail, name, computer or note”), which was cut at
 *   every size, the field a fixed 224 px, while its toolbar stays one row;
 * - the Gmail column's words start where its heading's do, as every other column's: the chosen row's 2 px mark at
 *   its left had put them 2 px further in than their heading;
 * - Add a Gmail… and Edit note… give the keyboard back to their button as they close, which went to the window's
 *   body: their field took it by autoFocus before the dialog heard where it came from.
 */

const isList = (p: Page) => p.url().includes('access-list.html');

async function sizeList(app: ElectronApplication, list: Page, size: { width: number; height: number }) {
  await app.evaluate(({ BrowserWindow }, want) => {
    BrowserWindow.getAllWindows()
      .find((w) => w.webContents.getURL().includes('access-list.html'))
      ?.setContentSize(want.width, want.height);
  }, size);
  await list.setViewportSize(size);
  await expect.poll(() => list.evaluate(() => [innerWidth, innerHeight])).toEqual([size.width, size.height]);
}

test('the Access List’s search says all it finds, its toolbar one row, and the Gmail column’s words under their heading, at 1024 × 645 and wider', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp({}, undefined, { as: 'owner' });
  try {
    await operatorReady(await operatorPage(app));
    await chooseMenuItem(app, 'access-list');
    const list = await windowShowing(app, isList, 'the Access List');
    await expect(list.getByTestId('access-table')).toBeVisible({ timeout: 30_000 });
    await expect(list.locator('[data-testid="access-row"]')).toHaveCount(1);
    await list.evaluate(() => document.fonts.ready.then(() => undefined));

    for (const size of [
      { width: 1024, height: 645 },
      { width: 1440, height: 900 },
      { width: 1920, height: 1080 },
    ]) {
      const at = `${String(size.width)} × ${String(size.height)}`;
      await sizeList(app, list, size);

      // What the search field says, against the room inside it (its padding off), in its own font.
      const search = await list.getByTestId('access-search').evaluate((node) => {
        const input = node as HTMLInputElement;
        const cs = getComputedStyle(input);
        const context = document.createElement('canvas').getContext('2d');
        if (!context) throw new Error('No canvas to measure with');
        context.font = cs.font;
        return {
          words: context.measureText(input.placeholder).width,
          room: input.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight),
        };
      });
      expect(
        search.words,
        `${at}: the search field’s words within it (${String(search.room)} px)`,
      ).toBeLessThanOrEqual(search.room);

      // The toolbar one row: the search, the status choice and the buttons side by side.
      const middles = await list.getByTestId('access-toolbar').evaluate((bar) =>
        [...bar.children].map((child) => {
          const r = child.getBoundingClientRect();
          return r.top + r.height / 2;
        }),
      );
      expect(
        Math.max(...middles) - Math.min(...middles),
        `${at}: the toolbar one row (${middles.join(', ')})`,
      ).toBeLessThanOrEqual(1);

      // Each of the first two columns: its cells' content where its heading's words start.
      const lefts = await list.getByTestId('access-table').evaluate((table) => {
        const wordsLeft = (el: Element | null) => {
          if (!el) throw new Error('A heading or a cell is missing');
          const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
          for (let n = walker.nextNode(); n; n = walker.nextNode()) {
            if (!n.textContent?.trim()) continue;
            const range = document.createRange();
            range.selectNodeContents(n);
            const r = range.getBoundingClientRect();
            if (r.width > 0) return r.left;
          }
          throw new Error('No words in a heading or a cell');
        };
        const heads = table.querySelectorAll('thead th');
        const row = table.querySelector('[data-testid="access-row"]');
        const cells = row ? row.querySelectorAll(':scope > th, :scope > td') : [];
        // A cell's content starts inside its border and padding (a badge in it brings padding of its own).
        const contentLeft = (el: Element | undefined) => {
          if (!el) throw new Error('A cell is missing');
          return (
            el.getBoundingClientRect().left + el.clientLeft + parseFloat(getComputedStyle(el).paddingLeft)
          );
        };
        return [0, 1].map((i) => ({
          heading: wordsLeft(heads[i]?.querySelector('span') ?? null),
          cell: contentLeft(cells[i]),
        }));
      });
      for (const [i, { heading, cell }] of lefts.entries())
        expect(
          Math.abs(cell - heading),
          `${at}: column ${String(i + 1)}’s cells under its heading’s words`,
        ).toBeLessThanOrEqual(0.5);
    }
  } finally {
    await app.close();
  }
});

test('the Access List’s Add a Gmail… and Edit note… take the keyboard into their field, and give it back to their button as they close: by Esc and by Cancel', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp({}, undefined, { as: 'owner' });
  try {
    await operatorReady(await operatorPage(app));
    await chooseMenuItem(app, 'access-list');
    const list = await windowShowing(app, isList, 'the Access List');
    await expect(list.getByTestId('access-table')).toBeVisible({ timeout: 30_000 });
    const modal = list.locator('[aria-modal="true"]');

    // Add a Gmail…, from the keyboard: its field has the keyboard, and the button has it back after.
    const add = list.getByTestId('access-add-open');
    for (const how of ['Esc', 'Cancel'] as const) {
      await add.focus();
      await list.keyboard.press('Enter');
      await expect(modal.getByRole('textbox', { name: 'Gmail' })).toBeFocused();
      if (how === 'Esc') await list.keyboard.press('Escape');
      else await modal.getByRole('button', { name: 'Cancel', exact: true }).click();
      await expect(modal).toHaveCount(0);
      await expect(add, `Add a Gmail… closed by ${how}: the keyboard back on its button`).toBeFocused();
    }

    // Edit note…, the owner's own row chosen (every row may have a note).
    await list.locator('[data-testid="access-row"] th button').first().click();
    const note = list.getByTestId('access-note');
    for (const how of ['Esc', 'Cancel'] as const) {
      await note.focus();
      await list.keyboard.press('Enter');
      await expect(list.getByTestId('access-note-text')).toBeFocused();
      if (how === 'Esc') await list.keyboard.press('Escape');
      else await modal.getByRole('button', { name: 'Cancel', exact: true }).click();
      await expect(modal).toHaveCount(0);
      await expect(note, `Edit note… closed by ${how}: the keyboard back on its button`).toBeFocused();
    }
  } finally {
    await app.close();
  }
});
