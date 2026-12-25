import { consoleColumn } from '../helpers/seeing/console-columns';
import type { Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { settled } from '../helpers/a11y';
import { helpOn } from '../helpers/help';
import type { PageGlobals } from '../helpers/helpers';
import { launchApp, operatorPage, operatorReady, relaunchApp } from '../helpers/helpers';
import { SCAN, writeFlows } from './sabha-flow-fixtures';
import { CI_WINDOW, sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * Sabha flow in a space of its own, like Library (alpha.27 flowspace27; the owner's O31: "make sabha flow in a space of
 * its own, it looks very conjusted when opening all sabha flow and playlists/folders at the same time. clicking sabha
 * flow creates a new space in just the left side, like clicking library opens a new GUI"). Its button sits beside
 * Library at the top of the left column; pressed, its space lies over the playlists, folders and wallpapers, exactly
 * where the library opens, under its own heading, and both buttons are gone (the lead's 22:28 ruling). Close or Esc
 * shuts it, the keyboard back on its button; Esc in the PDF page's Zoom box puts the zoom back first, and Esc in its
 * What is this? card shuts the card alone (the last test). One space at a time: every way into the library (Cmd+F here)
 * shuts it. Whether it was open is remembered on this computer. Simple Mode, when Sabha flow is chosen there, has its
 * button alone. A PDF dropped on the shut button opens the space and is the running order: sabha-flow-drop.spec.ts's
 * first test, at its end.
 */

/** Whether the keyboard is in this element. */
const hasKeyboard = (el: Locator) => el.evaluate((e) => e.contains(document.activeElement));

/**
 * The space's box less the box it lies over (all 0: exactly over it), and whether what it covers is inert. The room
 * takes in the space's own reach back, read from it: where the list stands before the playlists' divider, the sheets
 * over the list reach back over the body's 8 px end to the line (75cd460cf4, option 2: inset-inline-end -8px, and its
 * padding-inline-end keeps what is on it in the room); elsewhere it is 0.
 */
const overThePlaylists = (space: Locator) =>
  space.evaluate((el) => {
    const room = el.parentElement?.getBoundingClientRect();
    const own = el.getBoundingClientRect();
    const under = el.parentElement?.firstElementChild ?? null;
    const reach = Math.max(0, -(Number.parseFloat(getComputedStyle(el).insetInlineEnd) || 0));
    return {
      off: room
        ? [own.x - room.x, own.y - room.y, own.width - (room.width + reach), own.height - room.height].map(
            Math.round,
          )
        : null,
      inert: under !== el && under?.hasAttribute('inert') === true,
    };
  });

/**
 * The space over the playlists from the first look: what it covers shut off, its height and its two sizes already its
 * own. It may come in from the side by the page's 32 px at most, and by 18 as ever on a computer that draws slowly
 * (use-console-page.ts; 18 on all of them until alpha.31's bdfaae1dd), and rests exactly over them.
 */
async function comesOverThePlaylists(space: Locator): Promise<void> {
  const first = await overThePlaylists(space);
  expect(first.inert, 'the playlists shut off at once').toBe(true);
  expect(first.off?.slice(1), 'its top and sizes its own at once').toEqual([0, 0, 0]);
  const perf = await space.page().locator('html').getAttribute('data-perf');
  expect(Math.abs(first.off?.[0] ?? Number.NaN), 'no further aside than the page').toBeLessThanOrEqual(
    perf === 'light' || perf === 'minimal' ? 18 : 32,
  );
  await expect.poll(() => overThePlaylists(space)).toEqual({ off: [0, 0, 0, 0], inert: true });
}

/**
 * The left column's head row in Pro Mode, each in px: how far Library is from its own width (its icon, words, padding
 * and edges), how far the two are from equal halves, how far Sabha flow starts from the row's gap after Library, and
 * how far it ends from the row's own end (inside its padding). In a window 1200 px wide or more they are a switch in two
 * halves (alpha.31's look, look.css); in a narrower one Library takes its own width and Sabha flow the rest
 * (alpha.29, BUILD-SPEC.md §1a; 781956238, arrangement-left.css).
 */
const headRow = (win: Page) =>
  win.getByTestId('column-left').evaluate((column) => {
    const library = column.querySelector('[data-testid="library-button"]');
    const flow = column.querySelector('[data-testid="sabha-flow-button"]');
    const row = library?.parentElement;
    if (!library || !flow || !row || flow.parentElement !== row) return null;
    const px = (value: string) => Number.parseFloat(value) || 0;
    const contents = document.createRange();
    contents.selectNodeContents(library);
    const own = getComputedStyle(library);
    const ownWidth =
      contents.getBoundingClientRect().width +
      px(own.paddingLeft) +
      px(own.paddingRight) +
      px(own.borderLeftWidth) +
      px(own.borderRightWidth);
    const rowStyle = getComputedStyle(row);
    const rowBox = row.getBoundingClientRect();
    const rowEnd = rowBox.right - px(rowStyle.borderRightWidth) - px(rowStyle.paddingRight);
    const libraryBox = library.getBoundingClientRect();
    const flowBox = flow.getBoundingClientRect();
    return {
      libraryOwn: Math.abs(libraryBox.width - ownWidth),
      halves: Math.abs(libraryBox.width - flowBox.width),
      flowStart: Math.abs(flowBox.left - libraryBox.right - px(rowStyle.columnGap)),
      flowEnd: Math.abs(flowBox.right - rowEnd),
    };
  });

/** The Sabha flow's space, its button and Library's, in the operator window's left column. */
function parts(win: Page) {
  const left = win.getByTestId('column-left');
  return {
    space: left.getByTestId('sabha-flow'),
    button: left.getByTestId('sabha-flow-button'),
    library: left.getByTestId('library-button'),
  };
}

test('Sabha flow opens in a space of its own over the playlists, like Library: both buttons gone while it is open, Close and Esc shut it with the keyboard back on its button, Esc in the Zoom box puts the zoom back first, Cmd+F shuts it for the library, remembered over a restart', async () => {
  test.setTimeout(180_000);
  const { scan } = await writeFlows({ scan: SCAN });
  const { app, userData } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  await sizeOperatorWindow(app, win, { width: 1280, height: 720 });
  const { space, button, library } = parts(win);

  // Shut to begin with: where both names fit, the two buttons stay side by side, in two halves of the row at this
  // width (alpha.31; alpha.29: Library at its own width, Sabha flow the rest).
  await expect(space).toHaveCount(0);
  await expect(library).toBeVisible();
  await expect(button).toHaveText('Sabha flow');
  const libraryBox = await library.boundingBox();
  const buttonBox = await button.boundingBox();
  expect(Math.round(buttonBox?.y ?? 0)).toBe(Math.round(libraryBox?.y ?? -1));
  expect(buttonBox?.x ?? 0).toBeGreaterThan(libraryBox?.x ?? Infinity);
  const row = await headRow(win);
  expect(row, 'Library and Sabha flow in one head row').not.toBeNull();
  expect(row?.halves ?? Infinity, 'Library and Sabha flow in two halves').toBeLessThan(1);
  expect(row?.flowStart ?? Infinity, 'Sabha flow from the gap after Library').toBeLessThan(1);
  expect(row?.flowEnd ?? Infinity, 'Sabha flow to the row’s end').toBeLessThan(1);
  await sizeOperatorWindow(app, win, CI_WINDOW);

  // Open: its space over the playlists under its heading, at the column's top, both buttons gone, what it covers inert;
  // the keyboard in it (no flow yet: on Choose PDF…).
  await button.click();
  await expect(space.getByRole('heading', { name: 'Sabha flow', exact: true })).toBeVisible();
  await expect(button).toHaveCount(0);
  await expect(library).toHaveCount(0);
  await comesOverThePlaylists(space);
  expect(
    await space.evaluate((el) =>
      Math.round(
        el.getBoundingClientRect().top -
          (el.closest('[data-left-column]')?.getBoundingClientRect().top ?? Number.NaN),
      ),
    ),
  ).toBe(0);
  await expect(space.getByTestId('flow-choose')).toBeFocused();

  // Close shuts it: both buttons back, the keyboard on its button.
  await space.getByRole('button', { name: 'Close the Sabha flow', exact: true }).click();
  await expect(space).toHaveCount(0);
  await expect(library).toBeVisible();
  await expect(button).toBeFocused();

  // Esc shuts it too.
  await button.click();
  await expect(space.getByTestId('flow-choose')).toBeFocused();
  await win.keyboard.press('Escape');
  await expect(space).toHaveCount(0);
  await expect(button).toBeFocused();

  // With a PDF's page shown: Esc in the Zoom box puts the zoom typed back and leaves the space open; the next Esc
  // shuts it.
  await button.click();
  await app.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [path] });
  }, scan);
  await space.getByRole('button', { name: 'Choose PDF…' }).click();
  await expect(space.getByTestId('flow-page').first()).toBeVisible({ timeout: 30_000 });
  const zoom = space.getByRole('textbox', { name: 'Zoom', exact: true });
  const was = await zoom.inputValue();
  await zoom.fill('300');
  await zoom.press('Escape');
  await expect(zoom).toHaveValue(was);
  await expect(space.getByRole('heading', { name: 'Sabha flow', exact: true })).toBeVisible();
  await expect.poll(() => hasKeyboard(space)).toBe(true);
  await win.keyboard.press('Escape');
  await expect(space).toHaveCount(0);
  await expect(button).toBeFocused();

  // One space at a time: Cmd+F (Ctrl+F) opens the library at its search box, exactly where the space was, and shuts
  // Sabha flow; the library shut, both buttons are back.
  await button.click();
  await expect(space).toHaveCount(1);
  // Each once it has come in from the side (DESIGN.md's Movement), not on the way.
  await settled(win);
  const spaceBox = await space.boundingBox();
  await win.keyboard.press(process.platform === 'darwin' ? 'Meta+f' : 'Control+f');
  const sheet = win.getByTestId('library-sheet');
  await expect(sheet).toBeVisible();
  await expect(win.locator('#library-search')).toBeFocused();
  await expect(space).toHaveCount(0);
  await expect(button).toHaveCount(0);
  await settled(win);
  expect(await sheet.boundingBox()).toEqual(spaceBox);
  await win.getByTestId('library-close').click();
  await expect(sheet).toHaveCount(0);
  await expect(button).toBeVisible();
  await expect(library).toBeVisible();

  // Remembered over a restart: open, it opens again, taking no keyboard at the start; shut, it starts shut.
  await button.click();
  await expect(space).toHaveCount(1);
  await app.close();
  const again = await relaunchApp(userData);
  const win2 = await operatorPage(again.app);
  await operatorReady(win2);
  const after = parts(win2);
  await expect(after.space.getByRole('heading', { name: 'Sabha flow', exact: true })).toBeVisible();
  await expect(after.button).toHaveCount(0);
  await expect(after.library).toHaveCount(0);
  expect(await hasKeyboard(after.space)).toBe(false);
  await after.space.getByRole('button', { name: 'Close the Sabha flow', exact: true }).click();
  await expect(after.space).toHaveCount(0);
  await again.app.close();
  const third = await relaunchApp(userData);
  const win3 = await operatorPage(third.app);
  await operatorReady(win3);
  const shut = parts(win3);
  await expect(shut.button).toBeVisible();
  await expect(shut.library).toBeVisible();
  await expect(shut.space).toHaveCount(0);
  await third.app.close();
});

test('Simple Mode with Sabha flow chosen: its button alone at the top of the left column, its space over the playlists, Close and Esc shutting it with the keyboard back on its button, open or shut as Pro Mode left it', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  await sizeOperatorWindow(app, win, CI_WINDOW);
  const { space, button, library } = parts(win);
  const setMode = async (mode: 'pro' | 'simple') => {
    await win.evaluate((m) => (globalThis as PageGlobals).drashti.app.setMode(m), mode);
    await expect(win.getByTestId('simple-mode')).toHaveCount(mode === 'simple' ? 1 : 0);
  };
  // Not chosen: no button and no space in Simple Mode.
  await setMode('simple');
  await expect(button).toHaveCount(0);
  await expect(space).toHaveCount(0);
  await setMode('pro');
  expect(
    await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setSimpleFeature('sabha-flow', true)),
  ).toEqual({ ok: true, chosen: ['picture-in-picture', 'sabha-flow'] });
  await setMode('simple');

  // Chosen: its button alone, no Library.
  await expect(button).toHaveText('Sabha flow');
  await expect(library).toHaveCount(0);
  await expect(space).toHaveCount(0);

  // Open: over the playlists under its heading, the button gone, what it covers inert, the keyboard in it.
  await button.click();
  await expect(space.getByRole('heading', { name: 'Sabha flow', exact: true })).toBeVisible();
  await expect(button).toHaveCount(0);
  await comesOverThePlaylists(space);
  await expect.poll(() => hasKeyboard(space)).toBe(true);

  // Close, then Esc: shut, the keyboard back on its button.
  await space.getByRole('button', { name: 'Close the Sabha flow', exact: true }).click();
  await expect(space).toHaveCount(0);
  await expect(button).toBeFocused();
  await button.click();
  await expect.poll(() => hasKeyboard(space)).toBe(true);
  await win.keyboard.press('Escape');
  await expect(space).toHaveCount(0);
  await expect(button).toBeFocused();

  // One memory for both modes: opened here, it is open in Pro Mode (both buttons gone); shut there, shut here.
  await button.click();
  await expect(space).toHaveCount(1);
  await setMode('pro');
  await expect(space.getByRole('heading', { name: 'Sabha flow', exact: true })).toBeVisible();
  await expect(library).toHaveCount(0);
  await space.getByRole('button', { name: 'Close the Sabha flow', exact: true }).click();
  await expect(library).toBeVisible();
  await setMode('simple');
  await expect(space).toHaveCount(0);
  await expect(button).toBeVisible();
  await app.close();
});

// The What is this? card is drawn through a portal, but React carries its keys up the React tree, so its Esc reaches
// the space's own Esc too, already prevented: only that keeps the space open (the lead's 08:58 on flowspace27's f3).
test('Esc in the Sabha flow’s What is this? card shuts the card alone: the space stays open, the keyboard back on its ?', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  await sizeOperatorWindow(app, win, CI_WINDOW);
  // Pro Mode, with Help on: Simple Mode has no ?, and Help is off at a first start.
  await helpOn(win);
  const { space, button } = parts(win);
  await button.click();
  const heading = space.getByRole('heading', { name: 'Sabha flow', exact: true });
  await expect(heading).toBeVisible();

  const ask = space.getByTestId('what-is-this-sabhaflow');
  await ask.click();
  const card = win.getByTestId('what-is-this');
  await expect(card).toBeVisible();
  await expect(card.getByRole('button', { name: 'Got it', exact: true })).toBeFocused();
  await win.keyboard.press('Escape');
  await expect(card).toHaveCount(0);
  await expect(heading, 'the space still open after the card’s Esc').toBeVisible();
  await expect(space.getByRole('button', { name: 'Close the Sabha flow', exact: true })).toBeVisible();
  await expect(ask).toBeFocused();
  await app.close();
});

test('the Library and Sabha flow controls keep their complete names and targets at the minimum left-column width', async () => {
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  try {
    for (const size of [CI_WINDOW, { width: 1410, height: 900 }]) {
      await sizeOperatorWindow(app, win, size);
      const splitter = win.getByRole('separator', { name: 'Resize the playlists', exact: true });
      await splitter.focus();
      await splitter.press('Home');
      // The playlists' least in Pro Mode, at every width: 232 px since the approved Console's room (window-size.spec.ts),
      // 224 in alpha.29 (arrangement-columns.ts; 6883eeb92, 96a5ae10b), 242 in alpha.28 (UI P3), 220 before.
      await expect(splitter).toHaveAttribute('aria-valuenow', String(consoleColumn(size.width, 'list').min));
      await win.evaluate(async () => {
        await document.fonts.ready;
      });
      await settled(win);
      await expect(win.getByTestId('library-button')).toHaveAccessibleName('Library');
      await expect(win.getByTestId('sabha-flow-button')).toHaveAccessibleName('Sabha flow');
      const faults = await win.getByTestId('column-left').evaluate((column) => {
        const room = column.getBoundingClientRect();
        const out: string[] = [];
        const buttons = ['library-button', 'sabha-flow-button'].map((id) => {
          const button = column.querySelector<HTMLButtonElement>(`[data-testid="${id}"]`);
          if (!button) {
            out.push(`${id} is absent`);
            return null;
          }
          const box = button.getBoundingClientRect();
          if (button.scrollWidth > button.clientWidth + 1)
            out.push(`${id} is cut (${String(button.scrollWidth)} > ${String(button.clientWidth)} px)`);
          if (box.width < 24 || box.height < 24) out.push(`${id} has a target below 24 px`);
          if (box.left < room.left - 0.5 || box.right > room.right + 0.5)
            out.push(`${id} is outside the left column`);
          return box;
        });
        const [library, flow] = buttons;
        if (
          library &&
          flow &&
          Math.min(library.right, flow.right) > Math.max(library.left, flow.left) &&
          Math.min(library.bottom, flow.bottom) > Math.max(library.top, flow.top)
        )
          out.push('the two controls overlap');
        return out;
      });
      expect(faults, `${String(size.width)} × ${String(size.height)}, left column at its least`).toEqual([]);
      const { button, library, space } = parts(win);
      const libraryBox = await library.boundingBox();
      const flowBox = await button.boundingBox();
      // alpha.29 keeps them side by side in the head row here too (BUILD-SPEC.md §1a: Library its own width, Sabha flow
      // the rest; two halves from 1200 px since alpha.31; in a list column under 220 px their icons drop, never the
      // words), where alpha.28 gave each its own row.
      expect(Math.round(flowBox?.y ?? 0), 'the intact names side by side in one row here').toBe(
        Math.round(libraryBox?.y ?? -1),
      );
      expect(flowBox?.x ?? 0, 'Sabha flow after Library').toBeGreaterThan(libraryBox?.x ?? Infinity);
      const row = await headRow(win);
      expect(row, 'Library and Sabha flow in one head row').not.toBeNull();
      if (size.width < 1200) expect(row?.libraryOwn ?? Infinity, 'Library at its own width').toBeLessThan(1);
      else expect(row?.halves ?? Infinity, 'Library and Sabha flow in two halves').toBeLessThan(1);
      expect(row?.flowStart ?? Infinity, 'Sabha flow from the gap after Library').toBeLessThan(1);
      expect(row?.flowEnd ?? Infinity, 'Sabha flow fills the rest of the row').toBeLessThan(1);
      await library.click();
      await expect(win.getByTestId('library-sheet')).toBeVisible();
      await expect(button).toHaveCount(0);
      await win.getByTestId('library-close').click();
      await button.click();
      await expect(space.getByRole('heading', { name: 'Sabha flow', exact: true })).toBeVisible();
      await expect(library).toHaveCount(0);
      await win.keyboard.press('Escape');
      await expect(space).toHaveCount(0);
      await expect(button).toBeFocused();
    }
  } finally {
    await app.close();
  }
});
