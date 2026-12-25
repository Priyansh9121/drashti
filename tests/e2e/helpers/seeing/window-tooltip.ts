import type { Locator, Page } from '@playwright/test';
import { expect } from '@playwright/test';

/**
 * A control's tooltip, the window's own (ui/panels/Tooltip.tsx): since the alpha.28 UI pass (P1: audit topbar S3) the status
 * bar's controls say their words there, the system's tooltip (their title) before. Pointed at and read, then the pointer
 * away to the window's corner and every tooltip gone, so nothing of it is left over the bar for the checks after; a
 * failure names what is left. A tooltip that repeats its control's name is hidden from screen readers (aria-hidden),
 * so hidden ones are found too.
 */
export async function tooltipOf(win: Page, control: Locator): Promise<string> {
  const tip = win.getByRole('tooltip', { includeHidden: true });
  // Another control's tooltip would be read in its place: the pointer's goes as the pointer leaves it for the window's
  // top corner (the header's edge, no control); one the keyboard holds open stays, and fails here.
  await win.mouse.move(1, 1);
  await expect
    .poll(() => tip.allTextContents(), { message: 'no tooltip before the pointer comes' })
    .toEqual([]);
  await control.hover();
  await expect(tip).toBeVisible();
  const words = (await tip.textContent()) ?? '';
  await win.mouse.move(1, 1);
  await expect
    .poll(() => tip.allTextContents(), { message: 'no tooltip left once the pointer is away' })
    .toEqual([]);
  return words;
}
