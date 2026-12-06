import { expect, type ElectronApplication, type Page } from '@playwright/test';

/** Open/focus the actual native tool window, keeping the operator page for show-wide controls. */
export async function openToolWindow(
  app: ElectronApplication,
  operator: Page,
  kind: 'messages' | 'timers',
): Promise<Page> {
  const existing = app.windows().find((page) => {
    try {
      const url = new URL(page.url());
      return url.pathname.endsWith('/tools.html') && url.searchParams.get('tool') === kind;
    } catch {
      return false;
    }
  });
  const opening = existing ? null : app.waitForEvent('window');
  await operator.getByTestId(`tool-rail-${kind}`).click();
  const page = existing ?? (await opening);
  if (!page) throw new Error('The tool window did not open');
  await page.waitForURL(/tools\.html/);
  await expect(
    page.getByRole('main', { name: kind === 'messages' ? 'Messages window' : 'Timers window' }),
  ).toBeVisible();
  return page;
}
