import type { Locator, Page } from '@playwright/test';
import { expect } from '@playwright/test';
import assert from 'node:assert/strict';
import type { PageGlobals } from './helpers';
import { BASICS_ARRANGEMENTS } from './ui29-basics-contract';
import { flowColumnFaults } from './ui29-arrangement-contract';

/** Shared behavior checks for the actual arranged operator column; never call from an output page. */
export function arrangedListParts(win: Page) {
  const column = win.locator('[data-arrangement-slot="left"]');
  return {
    column,
    library: column.getByTestId('library-button'),
    flowButton: column.getByTestId('sabha-flow-button'),
    flow: column.getByTestId('sabha-flow'),
  };
}

/** Both complete names stay beside each other, including D’s mirrored and E/F/G’s narrow columns. */
export async function expectArrangedListHead(win: Page): Promise<void> {
  const { column, library, flowButton } = arrangedListParts(win);
  await expect(library).toHaveAccessibleName('Library');
  await expect(flowButton).toHaveAccessibleName('Sabha flow');
  const fit = await column.evaluate((node) => {
    const room = node.getBoundingClientRect();
    const buttons = ['library-button', 'sabha-flow-button'].map((id) => {
      const button = node.querySelector<HTMLButtonElement>(`[data-testid="${id}"]`);
      if (!button) return null;
      const box = button.getBoundingClientRect();
      return {
        x: box.x,
        y: box.y,
        right: box.right,
        width: box.width,
        height: box.height,
        cut: button.scrollWidth > button.clientWidth,
        inside: box.left >= room.left && box.right <= room.right,
        icons: Array.from(button.querySelectorAll('svg')).filter(
          (icon) => getComputedStyle(icon).display !== 'none',
        ).length,
      };
    });
    return { narrow: room.width < 220, buttons };
  });
  const [a, b] = fit.buttons;
  expect(a).toBeTruthy();
  expect(b).toBeTruthy();
  if (!a || !b) throw new Error('Both list-column buttons are required');
  expect(a.y).toBe(b.y);
  expect(b.x).toBeGreaterThanOrEqual(a.right);
  for (const button of fit.buttons) {
    expect(button).toBeTruthy();
    if (!button) throw new Error('Both list-column buttons are required');
    expect(button.height).toBe(28);
    expect(button.cut).toBe(false);
    expect(button.inside).toBe(true);
    if (fit.narrow) expect(button.icons).toBe(0);
  }
}

/** A loaded flow keeps its whole steady lines in its existing full-column overlay, without a new splitter. */
export async function expectArrangedFlowRoom(win: Page, view: 'list' | 'page' = 'list'): Promise<void> {
  const { column, flow, flowButton } = arrangedListParts(win);
  await expect(flowButton).toHaveCount(0);
  await expect(column.getByTestId('library-button')).toHaveCount(0);
  for (const part of [
    flow.getByTestId('flow-now'),
    flow.getByTestId('flow-next'),
    flow.getByTestId('flow-back-button'),
    flow.getByTestId('flow-next-button'),
  ]) {
    await expectWholeIn(part, flow);
  }
  await expectArrangedFlowFloor(win, view);
  await expect(column.getByRole('separator')).toHaveCount(0);
  const before = await flow.boundingBox();
  await flow.getByTestId('flow-next-button').click();
  expect(await flow.boundingBox()).toEqual(before);
}

/** Actual native Quick-row and column measurements; no inferred37px row or absent-metric discount. */
export async function readArrangedFlowColumn(win: Page) {
  const { column } = arrangedListParts(win);
  await expect(column).toHaveCount(1);
  const selected = await win.getByTestId('arrangement-grid').getAttribute('data-arrangement');
  const arrangement = BASICS_ARRANGEMENTS.find((id) => id === selected);
  assert(arrangement, 'the actual mounted arrangement must be one of the approved20');
  const quick = win.getByTestId('quick-bar');
  const count = await quick.count();
  expect(count, 'at most one original native Quick bar').toBeLessThanOrEqual(1);
  if (count) await expect(quick).toBeVisible();
  const [columnHeight, quickRow, pinCount, viewport] = await Promise.all([
    column.evaluate((element) => element.getBoundingClientRect().height),
    count ? quick.evaluate((element) => element.getBoundingClientRect().height) : Promise.resolve(0),
    win.getByTestId('quick-pin').count(),
    win.evaluate(() => ({ width: window.innerWidth, height: window.innerHeight })),
  ]);
  return { arrangement, viewport, room: { column: columnHeight, quickRow, pinCount } };
}

/** These are visible floors, so an oversized panel hidden by body scrolling cannot pass. */
export async function expectArrangedFlowFloor(win: Page, view: 'list' | 'page'): Promise<void> {
  const { flow } = arrangedListParts(win);
  await expect(flow).toBeVisible();
  const measured = await readArrangedFlowColumn(win);
  expect(
    flowColumnFaults(measured.arrangement, measured.room),
    `gross/net column evidence: ${JSON.stringify(measured)}`,
  ).toEqual([]);
  const body = flow.getByTestId('sabha-flow-body');
  const frame = view === 'list' ? flow.locator('#sabha-flow-panel-list') : flow.getByTestId('flow-page-view');
  await expect(frame).toBeVisible();
  const room = await frame.evaluate((element) => {
    const body = element.closest('[data-testid="sabha-flow-body"]');
    if (!body) throw new Error('The flow view must be in its original body');
    const viewport = body.getBoundingClientRect();
    const box = element.getBoundingClientRect();
    return {
      height: box.height,
      visible: Math.max(0, Math.min(box.bottom, viewport.bottom) - Math.max(box.top, viewport.top)),
    };
  });
  const floor = view === 'list' ? 96 : 192;
  expect(room.height).toBeGreaterThanOrEqual(floor);
  expect(room.visible, 'the minimum room is visible below the whole pinned part').toBeGreaterThanOrEqual(
    floor,
  );
  for (const part of [
    flow.locator(':scope > header'),
    flow.getByTestId('flow-file'),
    flow.getByTestId('flow-now-next'),
  ])
    await expectWholeIn(part, flow);
  const tabs = flow.getByRole('tablist', { name: 'Sabha flow view' });
  if (await tabs.count()) await expectWholeIn(tabs, body);
  const headingCut = await flow
    .getByRole('heading', { name: 'Sabha flow', exact: true })
    .evaluate((element) => element.scrollWidth > element.clientWidth);
  expect(headingCut, 'the open space heading remains whole').toBe(false);
}

async function expectWholeIn(part: Locator, frame: Locator): Promise<void> {
  await expect(part).toBeVisible();
  const outside = await part.evaluate(
    (node, frameId) => {
      const frame = node.closest(`[data-testid="${frameId}"]`);
      if (!frame) return true;
      const room = frame.getBoundingClientRect();
      const box = node.getBoundingClientRect();
      return box.top < room.top || box.bottom > room.bottom || box.left < room.left || box.right > room.right;
    },
    await frame.getAttribute('data-testid'),
  );
  expect(outside).toBe(false);
}

/** Main part and F12 use the same existing cover action; choosing has its own working access path. */
export async function expectArrangedWallpaperToggle(win: Page): Promise<void> {
  const row = win.locator('[data-arrangement-slot="wallpaper"]');
  const toggle = row.getByTestId('wallpaper-button');
  const before = await win.evaluate(
    async () => (await (globalThis as PageGlobals).drashti.engine.snapshot()).state.wallpaper,
  );
  await toggle.click();
  await expect
    .poll(async () =>
      win.evaluate(async () => (await (globalThis as PageGlobals).drashti.engine.snapshot()).state.wallpaper),
    )
    .toBe(!before);
  await expect(toggle.locator('.arrangement-wallpaper-words')).toHaveText(
    before ? 'Wallpaper' : 'Wallpaper is on',
  );
  await win.keyboard.press('F12');
  await expect
    .poll(async () =>
      win.evaluate(async () => (await (globalThis as PageGlobals).drashti.engine.snapshot()).state.wallpaper),
    )
    .toBe(before);
  await row.getByRole('button', { name: 'Choose the wallpaper', exact: true }).click();
  await expect(win.getByTestId('wallpapers')).toBeVisible();
  await expect(win.getByTestId('wallpapers-import')).toBeVisible();
  await expectArrangedWallpaperPicker(win);
  // It is nonmodal: the existing show action still works while a picker control holds the keyboard.
  await win.keyboard.press('F12');
  await expect
    .poll(async () =>
      win.evaluate(async () => (await (globalThis as PageGlobals).drashti.engine.snapshot()).state.wallpaper),
    )
    .toBe(!before);
  await expect(toggle.locator('.arrangement-wallpaper-words')).toHaveText(
    before ? 'Wallpaper' : 'Wallpaper is on',
  );
  await expect(win.getByTestId('wallpaper-picker')).toBeVisible();
  await win.keyboard.press('F12');
  await expect
    .poll(async () =>
      win.evaluate(async () => (await (globalThis as PageGlobals).drashti.engine.snapshot()).state.wallpaper),
    )
    .toBe(before);
}

/** Call on the actual joined picker. No palette substitution, screenshot or generated picture is used. */
export async function expectArrangedWallpaperPicker(win: Page): Promise<void> {
  const slot = win.locator('[data-arrangement-slot="wallpaper"]');
  const arrow = slot.getByRole('button', { name: 'Choose the wallpaper', exact: true });
  const picker = win.getByRole('dialog', { name: 'Choose the wallpaper', exact: true });
  await expect(arrow).toHaveAttribute('aria-expanded', 'true');
  await expect(arrow).toHaveAttribute('aria-controls', 'wallpaper-picker');
  await expect(picker).toHaveAttribute('aria-modal', 'false');
  await expect(picker.getByTestId('wallpaper-none')).toHaveCount(0);
  await expect(picker.getByRole('button', { name: 'Import…', exact: true })).toBeVisible();
  await expect(picker.getByRole('button', { name: 'Close the wallpaper picker', exact: true })).toBeVisible();
  await expect(picker.getByText('Drag pictures here to add them', { exact: true })).toBeVisible();
  const chosen = picker.locator('[data-wallpaper-choice][aria-pressed="true"]');
  const view = await win.evaluate(() => (globalThis as PageGlobals).drashti.wallpapers.view());
  const hasChosen = view.wallpapers.some((wallpaper) => wallpaper.id === view.chosenId);
  const choices = picker.locator('[data-wallpaper-choice]');
  await expect(choices).toHaveCount(view.wallpapers.length);
  await expect(chosen).toHaveCount(hasChosen ? 1 : 0);
  if (hasChosen) await expect(chosen).toBeFocused();
  else if (view.wallpapers.length > 0) await expect(choices.first()).toBeFocused();
  else await expect(picker.getByTestId('wallpapers-import')).toBeFocused();
  const fit = await picker.evaluate((element) => {
    const root = document.querySelector('[data-testid="arrangement-grid"]');
    const slot = root?.querySelector('[data-arrangement-slot="wallpaper"]');
    const main = slot?.querySelector<HTMLElement>('[data-testid="wallpaper-button"]');
    const arrow = slot?.querySelector<HTMLElement>('[data-testid="wallpaper-choose"]');
    const thumbnail = slot?.querySelector<HTMLElement>('[data-wallpaper-thumbnail]');
    const top = root?.querySelector('[data-arrangement-slot="top"]');
    const grid = element.querySelector<HTMLElement>('[data-wallpaper-grid]');
    if (!root || !slot || !main || !arrow || !thumbnail || !top)
      throw new Error('The actual grid and wallpaper control are required');
    if (!grid && !element.querySelector('[data-testid="wallpapers-empty"]'))
      throw new Error('The original wallpaper grid or empty panel is required');
    const box = element.getBoundingClientRect();
    const column = slot.getBoundingClientRect();
    const button = main.getBoundingClientRect();
    const key = main.querySelector('kbd');
    const importWords = element.querySelector('.wallpaper-picker-import-words');
    return {
      width: box.width,
      left: box.left,
      right: box.right,
      top: box.top,
      bottom: box.bottom,
      column: { width: column.width, left: column.left, right: column.right, height: column.height },
      button: { top: button.top, height: button.height, cut: main.scrollWidth > main.clientWidth },
      arrow: { width: arrow.getBoundingClientRect().width, height: arrow.getBoundingClientRect().height },
      thumbnail: {
        width: thumbnail.getBoundingClientRect().width,
        height: thumbnail.getBoundingClientRect().height,
      },
      topEnd: top.getBoundingClientRect().bottom,
      columns: grid ? getComputedStyle(grid).gridTemplateColumns.trim().split(/\s+/u).length : 0,
      keyDisplay: key ? getComputedStyle(key).display : null,
      importDisplay: importWords ? getComputedStyle(importWords).display : null,
      images: Array.from(grid?.querySelectorAll<HTMLElement>('[data-wallpaper-picture]') ?? []).map(
        (picture) => {
          const rect = picture.getBoundingClientRect();
          return { width: rect.width, height: rect.height };
        },
      ),
      zone: element.getAttribute('data-wallpaper-zone'),
      expectedZone: slot.getAttribute('data-zone'),
    };
  });
  expect(fit.column.height).toBe(36);
  expect(fit.left).toBe(fit.column.left + 6);
  expect(fit.right).toBe(fit.column.right - 6);
  expect(fit.button.top - fit.bottom).toBe(4);
  expect(fit.top).toBeGreaterThanOrEqual(fit.topEnd + 8);
  expect(fit.button.height).toBe(28);
  expect(fit.button.cut).toBe(false);
  expect(fit.arrow).toEqual({ width: 30, height: 28 });
  expect(fit.thumbnail).toEqual({ width: 26, height: 15 });
  if (view.wallpapers.length > 0) expect(fit.columns).toBe(fit.width >= 270 ? 3 : 2);
  else {
    expect(fit.columns).toBe(0);
    await expect(picker.getByTestId('wallpapers-empty')).toBeVisible();
  }
  expect(fit.zone).toBe(fit.expectedZone);
  if (fit.column.width < 220) expect(fit.keyDisplay).toBe('none');
  if (fit.width < 220) expect(fit.importDisplay).toBe('none');
  for (const picture of fit.images) expect(picture.height).toBeCloseTo((picture.width * 9) / 16, 1);
}

/** Existing context menu and modal remain usable over the nonmodal picker. */
export async function expectArrangedWallpaperEdit(win: Page, tile: Locator): Promise<void> {
  await tile.focus();
  await tile.press('Shift+F10');
  for (const name of [
    /^(?:Use as the wallpaper|Stop using it)/u,
    /^Edit wallpaper…/u,
    /^Rename…/u,
    /^Delete…/u,
  ]) {
    await expect(win.getByRole('menuitem', { name })).toBeVisible();
  }
  await win.getByRole('menu').getByRole('menuitem', { name: 'Edit wallpaper…', exact: true }).click();
  const editor = win.getByRole('dialog', { name: /^Edit “/u });
  await expect(editor).toBeVisible();
  await expect(editor.getByRole('list', { name: 'Its pictures, in order' })).toBeVisible();
  for (const id of ['wallpaper-editor-done', 'wallpaper-seconds', 'wallpaper-fade'])
    await expect(editor.getByTestId(id)).toBeVisible();
  await expect(win.getByTestId('wallpaper-picker')).toHaveCount(1);
  await editor.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(editor).toHaveCount(0);
  await expect(win.getByTestId('wallpaper-picker')).toBeVisible();
  await win.keyboard.press('Escape');
  await expect(win.getByTestId('wallpaper-picker')).toHaveCount(0);
  await expect(win.getByTestId('wallpaper-choose')).toBeFocused();
}
