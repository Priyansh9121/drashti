import { expect, type Page } from '@playwright/test';
import type { ToolId } from '../../src/renderer/src/operator/tool-dock-state';

/** Use the actual canonical triggers, including their original More access path. */
export async function openRegionTool(page: Page, id: ToolId): Promise<void> {
  const trigger = page.getByTestId(`tool-rail-${id}`);
  if (!(await trigger.isVisible())) {
    const more = page.getByTestId('tool-more');
    await more.focus();
    await more.press('Enter');
    await expect(trigger).toBeVisible();
  }
  await trigger.focus();
  await trigger.press('Enter');
  await expect(page.getByTestId(`tool-slot-${id}`)).toBeVisible();
}

/** Foreground boxes may not cover the name or Calendar; structural ancestors are not foreground. */
export async function assertHeaderNameDateClear(page: Page): Promise<void> {
  const collisions = await page.evaluate(() => {
    interface Box {
      left: number;
      top: number;
      right: number;
      bottom: number;
    }
    const visibleBox = (node: Element): Box | null => {
      const rect = node.getBoundingClientRect();
      const box: Box = { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom };
      if (rect.width <= 0 || rect.height <= 0 || node.closest('.look-layer')) return null;
      for (let at: Element | null = node; at; at = at.parentElement) {
        const style = getComputedStyle(at);
        if (
          style.display === 'none' ||
          style.visibility !== 'visible' ||
          Number(style.opacity) === 0 ||
          style.getPropertyValue('clip') === 'rect(0px, 0px, 0px, 0px)'
        )
          return null;
        if (at === node) continue;
        const clip = at.getBoundingClientRect();
        if (['hidden', 'clip', 'auto', 'scroll'].includes(style.overflowX)) {
          box.left = Math.max(box.left, clip.left + at.clientLeft);
          box.right = Math.min(box.right, clip.left + at.clientLeft + at.clientWidth);
        }
        if (['hidden', 'clip', 'auto', 'scroll'].includes(style.overflowY)) {
          box.top = Math.max(box.top, clip.top + at.clientTop);
          box.bottom = Math.min(box.bottom, clip.top + at.clientTop + at.clientHeight);
        }
      }
      return box.right > box.left && box.bottom > box.top ? box : null;
    };
    const name = document.querySelector('[data-testid="drashti-home"]')?.closest('.arrangement-header-brand');
    const date = document.querySelector('[data-testid="today-calendar"]');
    if (!name || !date) throw new Error('Missing actual arranged name or Calendar box');
    const out: { anchor: string; other: string; box: Box; otherBox: Box }[] = [];
    const nodes = [...document.querySelectorAll('body *')];
    for (const [label, anchor] of [
      ['name', name],
      ['date', date],
    ] as const) {
      const box = visibleBox(anchor);
      if (!box) throw new Error(`${label} box is not visible`);
      for (const node of nodes) {
        if (node.contains(anchor) || anchor.contains(node)) continue;
        const otherBox = visibleBox(node);
        if (!otherBox) continue;
        if (
          Math.min(box.right, otherBox.right) > Math.max(box.left, otherBox.left) &&
          Math.min(box.bottom, otherBox.bottom) > Math.max(box.top, otherBox.top)
        )
          out.push({
            anchor: label,
            other:
              node.getAttribute('data-testid') ??
              node.getAttribute('data-tool-icon') ??
              `${node.tagName}.${node.className}`,
            box,
            otherBox,
          });
      }
    }
    return out;
  });
  expect(collisions, 'name and date must intersect no other foreground element').toEqual([]);
}

/** The panel stays in the tool host; the one gold bar stays inside its own visible button. */
export async function assertChosenToolRegion(page: Page, id: ToolId): Promise<void> {
  const slot = page.getByTestId(`tool-slot-${id}`);
  await expect(slot).toBeVisible();
  await expect(page.locator('[data-tool-slot]:not([hidden])')).toHaveCount(1);
  expect(
    await slot.evaluate((node) =>
      node.closest('[data-arrangement-slot]')?.getAttribute('data-arrangement-slot'),
    ),
  ).toBe('tool');
  await expect(page.getByTestId('app-header').locator('[data-tool-slot]')).toHaveCount(0);
  const bar = page.locator('[data-tool-open-bar]:visible');
  await expect(bar).toHaveCount(1);
  const marker = await bar.evaluate((node) => {
    const button = node.closest('button');
    const box = node.getBoundingClientRect();
    const owner = button?.getBoundingClientRect();
    return {
      owner: button?.getAttribute('data-testid'),
      anchored: (node as HTMLElement).offsetParent === button,
      inside: Boolean(
        owner &&
        box.width > 0 &&
        box.height > 0 &&
        box.left >= owner.left &&
        box.right <= owner.right &&
        box.top >= owner.top &&
        box.bottom <= owner.bottom,
      ),
    };
  });
  expect([`tool-rail-${id}`, 'tool-more']).toContain(marker.owner);
  expect(marker.anchored, 'the selected marker is anchored to its own button').toBe(true);
  expect(marker.inside, 'the selected marker stays inside its own button').toBe(true);
  await assertHeaderNameDateClear(page);
}
