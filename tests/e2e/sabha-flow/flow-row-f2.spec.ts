import { expectLiveWords } from '../helpers/seeing/live-words';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { PageGlobals } from '../helpers/helpers';
import {
  launchApp,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  setUpScreen,
} from '../helpers/helpers';
import { chooseInPanel, ENGLISH, openPanel, writeFlows } from './sabha-flow';

/*
 * K22 (alpha.29 bug hunt, 17 Dec; bh-opui with bh-review's fix): in Pro Mode the operator clicks an item in the Sabha
 * flow to mark it Now, and the keyboard stays on that row. F2, Clear slide, then opened the item's Edit dialog
 * instead: the slide stayed on the hall's screens and a dialog sat over the show, its Esc gave the keyboard back to
 * the row, and the next F2 opened it again. Now a row a click focused leaves F2 to the show, as a clicked button does
 * (useKeymap); a row the keyboard reached (Tab, or the page moving the focus there) still edits with F2
 * (sabha-flow-edit.spec.ts, ui-flows.spec.ts; FlowViews.tsx's rowKey, flow-edit.test.ts). Placeholder PDF only.
 */

/** What the operator sees after a key: the top bar's words, the hall screen's slide, and the item dialog. */
const shown = async (win: Page, output: Page) => ({
  live: (await win.getByTestId('live-text').textContent())?.replace(/\s+/gu, ' ').trim() ?? '',
  slideOnHall: await output.locator('[data-layer="slide"]').count(),
  editDialog: await win.getByTestId('flow-item-dialog').count(),
});

test('Sabha flow in Pro Mode: F2 after clicking a row (Now) clears the slide on the hall screen, no Edit dialog; a row the keyboard reached still edits with F2 (K22)', async () => {
  test.setTimeout(180_000);
  const { english } = await writeFlows({ english: ENGLISH });
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await setUpScreen(win);
    const output = await outputPage(app);
    await outputReady(output);

    // A slide up on the hall screen.
    const first = await win.evaluate(async () => {
      const d = (globalThis as PageGlobals).drashti;
      const first = (await d.library.listPresentations())[0];
      const doc = first ? await d.library.getPresentation(first.id) : null;
      return {
        id: first?.id ?? '',
        name: first?.name ?? '',
        slides: doc?.groups.reduce((count, group) => count + group.slides.length, 0) ?? 0,
      };
    });
    expect(first.id, 'a presentation to show').not.toBe('');
    await win.evaluate(
      (presentationId) =>
        (globalThis as PageGlobals).drashti.engine.dispatch({
          type: 'goLive',
          presentationId,
          slideIndex: 0,
        }),
      first.id,
    );
    await expect(output.locator('[data-layer="slide"]')).not.toHaveCount(0);
    await expectLiveWords(win, `${first.name} · slide 1 of ${first.slides}`);
    const live = await shown(win, output);

    // The flow open, and item 2 clicked: Now, the keyboard on its row, the slide still up.
    const panel = await openPanel(win);
    await chooseInPanel(app, panel, english, ENGLISH.fileName);
    const rows = panel.getByTestId('flow-row');
    await expect(rows).toHaveCount(5, { timeout: 30_000 });
    await rows.nth(1).click();
    await expect(rows.nth(1)).toHaveAttribute('aria-current', 'step');
    await expect(rows.nth(1)).toBeFocused();
    expect(await shown(win, output), 'a flow row changes nothing on the screens').toEqual(live);

    // F2, Clear slide: the slide goes from the hall screen; no dialog over the show.
    await win.keyboard.press('F2');
    await expect
      .poll(() => shown(win, output), { message: 'F2 on the clicked row' })
      .toEqual({ live: `Cleared: ${live.live}`, slideOnHall: 0, editDialog: 0 });
    await expect(rows.nth(1)).toBeFocused();
    console.log(`BH_OPUI K22 clicked row, F2: ${JSON.stringify(await shown(win, output))}`);

    // The keyboard leaves the row and comes back to it (Tab, Shift+Tab): F2 edits it, as before.
    await win.keyboard.press('Tab');
    await expect(rows.nth(1)).not.toBeFocused();
    await win.keyboard.press('Shift+Tab');
    await expect(rows.nth(1)).toBeFocused();
    const dialog = win.getByTestId('flow-item-dialog');
    await win.keyboard.press('F2');
    await expect(dialog.getByTestId('flow-item-no')).toHaveValue('2');
    await win.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);

    // Another row clicked, the slide up again: F2 clears it again.
    await win.evaluate(
      (presentationId) =>
        (globalThis as PageGlobals).drashti.engine.dispatch({
          type: 'goLive',
          presentationId,
          slideIndex: 1,
        }),
      first.id,
    );
    await expect(output.locator('[data-layer="slide"]')).not.toHaveCount(0);
    await rows.nth(2).click();
    await expect(rows.nth(2)).toHaveAttribute('aria-current', 'step');
    await win.keyboard.press('F2');
    await expect
      .poll(() => shown(win, output), { message: 'F2 on the second clicked row' })
      .toMatchObject({ slideOnHall: 0, editDialog: 0 });
    await expect(win.getByTestId('live-text')).toHaveText(/^Cleared: /u);
  } finally {
    await app.close();
  }
});
