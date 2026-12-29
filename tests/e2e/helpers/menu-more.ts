import type { Locator, Page } from '@playwright/test';

/** Behind the open right-click menu's More (alpha.33: files/file-menu.ts), where the rarely used choices stand. */
export async function openMore(win: Page | Locator): Promise<void> {
  await win.getByRole('menuitem', { name: 'More', exact: true }).click();
}

/** Behind the open menu's When it ends, where a video row's four choices stand. */
export async function openWhenEnds(win: Page | Locator): Promise<void> {
  await win.getByRole('menuitem', { name: /^When it ends/u }).click();
}
