import { expect, type Page } from '@playwright/test';

/** Console's visible LIVE badge carries the state; the line keeps the full original words. */
export async function expectLiveWords(page: Page, words: string | RegExp, contains = false): Promise<void> {
  const status = page.getByTestId('live-status');
  const badge = status.locator('[data-live-badge-room] > [data-badge]');
  await expect(badge).toHaveText('Live');
  await expect(badge).toHaveCSS('text-transform', 'uppercase');
  await expect(badge).toBeVisible();
  if (contains) await expect(status.getByTestId('live-text')).toContainText(words);
  else await expect(status.getByTestId('live-text')).toHaveText(words);
}
