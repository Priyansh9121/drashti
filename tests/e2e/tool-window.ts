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

/** The actual already opened tool page; a missing window is a setup failure, never a hidden inline fallback. */
export function toolWindow(app: ElectronApplication, kind: 'messages' | 'timers'): Page {
  const page = app.windows().find((page) => {
    try {
      const url = new URL(page.url());
      return url.pathname.endsWith('/tools.html') && url.searchParams.get('tool') === kind;
    } catch {
      return false;
    }
  });
  if (!page) throw new Error(`The ${kind} window has not been opened`);
  return page;
}

export async function sizeToolWindow(
  app: ElectronApplication,
  kind: 'messages' | 'timers',
  size: { width: number; height: number },
): Promise<void> {
  const page = toolWindow(app, kind);
  await app.evaluate(
    ({ BrowserWindow }, { href, size }) => {
      const window = BrowserWindow.getAllWindows().find((window) => window.webContents.getURL() === href);
      if (!window) throw new Error('The tool window no longer exists');
      window.setContentSize(size.width, size.height);
    },
    { href: page.url(), size },
  );
  await page.setViewportSize(size);
  await expect.poll(() => page.evaluate(() => [innerWidth, innerHeight])).toEqual([size.width, size.height]);
}
