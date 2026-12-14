import type { Locator, Page } from '@playwright/test';
import { expect } from '@playwright/test';
import type { PageGlobals } from './helpers';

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
export async function expectArrangedFlowRoom(win: Page): Promise<void> {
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
  await expect(column.getByRole('separator')).toHaveCount(0);
  const before = await flow.boundingBox();
  await flow.getByTestId('flow-next-button').click();
  expect(await flow.boundingBox()).toEqual(before);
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
  await expect(toggle).toContainText(before ? 'Wallpaper' : 'Wallpaper is on');
  await win.keyboard.press('F12');
  await expect
    .poll(async () =>
      win.evaluate(async () => (await (globalThis as PageGlobals).drashti.engine.snapshot()).state.wallpaper),
    )
    .toBe(before);
  await row.getByRole('button', { name: 'Choose the wallpaper', exact: true }).click();
  await expect(win.getByTestId('wallpapers')).toBeVisible();
  await expect(win.getByTestId('wallpapers-import')).toBeVisible();
}
