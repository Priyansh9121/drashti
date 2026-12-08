import type { Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { launchApp, operatorPage, operatorReady, relaunchApp } from './helpers';
import type { PageGlobals } from './helpers';
import {
  chooseInPanel,
  ENGLISH,
  flowState,
  itemOf,
  lineOf,
  nextOf,
  nowOf,
  openPanel,
  seen,
  seenAll,
  writeFlows,
} from './sabha-flow';

/*
 * Changing the Sabha flow's list in the operator window (alpha.27, flowedit10; the owner, 9 Dec: "in sabha flow, i can
 * edit, remove or add new stuff in the list (not in pdf off course)"): a row's Edit (its pencil), its More menu's Add
 * item below… and Remove, Delete on a row from the keyboard, and Undo; Now staying on its item and Now and Next up
 * showing the list as changed; the PDF's page as it was; all of it kept across a restart; Replace… reading the new PDF
 * afresh. Main's store and the phone's copy of the list are unit-tested (sabha-flow-edit.test.ts). Placeholder PDFs only.
 */

const rowsOf = (panel: Locator) => seenAll(panel.getByTestId('flow-row'));

/** The flow's items as Main keeps them: each one's number and cells. */
const keptItems = (win: Page) =>
  win.evaluate(async () => {
    const { flow } = await (globalThis as PageGlobals).drashti.flow.get();
    return flow ? { items: flow.items.map((i) => [i.no, ...i.cells]), edits: flow.edits ?? 0 } : null;
  });

/** The item dialog: its fields filled as given (null: left as it is), then Save (or Add). */
async function fillItem(win: Page, no: string | null, cells: (string | null)[]): Promise<void> {
  const dialog = win.getByTestId('flow-item-dialog');
  await expect(dialog).toBeVisible();
  if (no !== null) await dialog.getByTestId('flow-item-no').fill(no);
  const fields = dialog.getByTestId('flow-item-cell');
  for (const [i, text] of cells.entries()) if (text !== null) await fields.nth(i).fill(text);
  await dialog.getByTestId('flow-item-save').click();
  await expect(dialog).toHaveCount(0);
}

test('Sabha flow: the operator edits, adds and removes items in the list (with Undo); kept across a restart; Replace starts afresh', async () => {
  test.setTimeout(240_000);
  const { english } = await writeFlows({ english: ENGLISH });
  const { app, userData } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  const panel = await openPanel(win);
  await chooseInPanel(app, panel, english, ENGLISH.fileName);
  const rows = panel.getByTestId('flow-row');
  await expect(rows).toHaveCount(5, { timeout: 30_000 });
  const pageBefore = await win.evaluate(async () => {
    const g = globalThis as PageGlobals;
    const { flow } = await g.drashti.flow.get();
    return flow ? Array.from((await g.drashti.flow.page(flow.id, 0)) ?? []).length : -1;
  });
  expect(pageBefore).toBeGreaterThan(0);

  // Now on item 2.
  await rows.nth(1).click();
  await expect.poll(() => seen(panel.getByTestId('flow-now'))).toBe(nowOf(itemOf(ENGLISH, 1)));

  // Edit item 3 (Next up) with its pencil: Next up shows it as changed at once.
  await rows.nth(2).hover();
  await panel.getByTestId('flow-row-edit').nth(2).click();
  const dialog = win.getByTestId('flow-item-dialog');
  await expect(dialog.getByTestId('flow-item-no')).toHaveValue('3');
  await expect(dialog.getByTestId('flow-item-cell')).toHaveCount(4);
  await expect(dialog.getByTestId('flow-item-cell').nth(1)).toHaveValue('Flowcheck words three');
  const edited = ['3', 'Talk', 'Flowcheck words changed', '10 min', 'Presenter B'];
  await fillItem(win, null, [null, 'Flowcheck words changed']);
  await expect.poll(() => seen(rows.nth(2))).toBe(lineOf(edited));
  await expect.poll(() => seen(panel.getByTestId('flow-next'))).toBe(nextOf(edited));

  // Add an item below item 1 from its More menu: numbered "1a" to begin with; Now stays on item 2.
  await rows.nth(0).hover();
  await panel.getByTestId('flow-row-more').nth(0).click();
  await win.getByRole('menuitem', { name: 'Add item below…' }).click();
  await expect(dialog.getByTestId('flow-item-no')).toHaveValue('1a');
  await fillItem(win, null, ['Welcome', 'Flowcheck words added', '2 min', 'Presenter A']);
  const added = ['1a', 'Welcome', 'Flowcheck words added', '2 min', 'Presenter A'];
  await expect
    .poll(() => rowsOf(panel))
    .toEqual([
      lineOf(itemOf(ENGLISH, 0)),
      lineOf(added),
      lineOf(itemOf(ENGLISH, 1)),
      lineOf(edited),
      lineOf(itemOf(ENGLISH, 3)),
      lineOf(itemOf(ENGLISH, 4)),
    ]);
  await expect.poll(() => seen(panel.getByTestId('flow-now'))).toBe(nowOf(itemOf(ENGLISH, 1)));
  await expect.poll(async () => (await flowState(win))?.now).toBe(2);

  // Delete on a row (the keyboard): it goes, no question; the keyboard stays in the list; Undo puts it back.
  await rows.nth(4).focus();
  await win.keyboard.press('Delete');
  await expect(rows).toHaveCount(5);
  await expect.poll(() => seen(rows.nth(4))).toBe(lineOf(itemOf(ENGLISH, 4)));
  await expect(rows.nth(4)).toBeFocused();
  const undo = win.getByTestId('undo-removal');
  await expect(undo).toContainText('Removed “4 · Reading” from the Sabha flow');
  await undo.getByRole('button').click();
  await expect(rows).toHaveCount(6);
  await expect.poll(() => seen(rows.nth(4))).toBe(lineOf(itemOf(ENGLISH, 3)));

  // Remove the Now item from its menu: Now goes to the item before it, Next up to the one after it.
  await rows.nth(2).hover();
  await panel.getByTestId('flow-row-more').nth(2).click();
  await win.getByRole('menuitem', { name: 'Remove' }).click();
  await expect(rows).toHaveCount(5);
  await expect.poll(() => seen(panel.getByTestId('flow-now'))).toBe(nowOf(added));
  await expect.poll(() => seen(panel.getByTestId('flow-next'))).toBe(nextOf(edited));

  const kept = await keptItems(win);
  expect(kept?.items).toEqual([itemOf(ENGLISH, 0), added, edited, itemOf(ENGLISH, 3), itemOf(ENGLISH, 4)]);
  // The PDF's page is as it was.
  await panel.getByRole('tab', { name: 'PDF page' }).click();
  await expect(panel.getByTestId('flow-file')).toHaveText(ENGLISH.fileName);
  expect(
    await win.evaluate(async () => {
      const g = globalThis as PageGlobals;
      const { flow } = await g.drashti.flow.get();
      return flow ? Array.from((await g.drashti.flow.page(flow.id, 0)) ?? []).length : -1;
    }),
  ).toBe(pageBefore);
  await app.close();

  // A restart: the list as changed, Now where it was.
  const second = await relaunchApp(userData);
  const again = await operatorPage(second.app);
  await operatorReady(again);
  expect(await keptItems(again)).toEqual(kept);
  const panel2 = await openPanel(again);
  await panel2.getByRole('tab', { name: 'Read list' }).click();
  await expect.poll(() => rowsOf(panel2)).toEqual(kept?.items.map((i) => lineOf(i)));
  await expect.poll(() => seen(panel2.getByTestId('flow-now'))).toBe(nowOf(added));

  // Replace… with the same PDF: read afresh, the changes gone, Now none.
  await chooseInPanel(second.app, panel2, english, ENGLISH.fileName);
  await expect.poll(() => keptItems(again)).toEqual({ items: ENGLISH.items, edits: 0 });
  await expect.poll(() => rowsOf(panel2)).toEqual(ENGLISH.items.map((i) => lineOf(i)));
  await second.app.close();
});
