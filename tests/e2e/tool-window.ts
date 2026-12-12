import { expect, type ElectronApplication, type Locator, type Page } from '@playwright/test';
import { selectLiveTool } from './live-tools';

/*
 * Messages and Timers are on the side, as Lower Thirds is (alpha.28, P11): their panels are the operator window's
 * tools. Only New message and Edit (New timer and Edit) open a small window, on that one message or timer.
 */

/** Open Messages or Timers in the operator window's tool drawer: its real panel there. */
export async function openToolPanel(operator: Page, kind: 'messages' | 'timers'): Promise<Locator> {
  await selectLiveTool(operator, kind);
  const panel = operator.getByTestId(`tool-slot-${kind}`).getByTestId(kind);
  await expect(panel).toBeVisible();
  return panel;
}

function editorPages(app: ElectronApplication, kind: 'messages' | 'timers'): Page[] {
  return app.windows().filter((page) => {
    if (page.isClosed()) return false;
    try {
      const url = new URL(page.url());
      return url.pathname.endsWith('/tools.html') && url.searchParams.get('tool') === kind;
    } catch {
      return false;
    }
  });
}

/**
 * Press New message or Edit (New timer or Edit) and take the small window it opens: a new one, or the one already
 * open brought forward. Its main landmark is named as the window is ("New message", "Edit timer").
 */
export async function openEditor(
  app: ElectronApplication,
  press: Locator,
  kind: 'messages' | 'timers',
): Promise<Page> {
  const existing = editorPages(app, kind)[0];
  const opening = existing ? null : app.waitForEvent('window');
  await press.click();
  const page = existing ?? (await opening);
  if (!page) throw new Error('The small window did not open');
  await page.waitForURL(/tools\.html/);
  const thing = kind === 'messages' ? 'message' : 'timer';
  await expect(page.getByRole('main', { name: new RegExp(`^(New|Edit) ${thing}$`) })).toBeVisible();
  await expect(page.getByTestId(kind === 'messages' ? 'message-form' : 'timer-form')).toBeVisible();
  return page;
}

/** The small window now open; a missing window is a setup failure, never a hidden inline fallback. */
export function toolWindow(app: ElectronApplication, kind: 'messages' | 'timers'): Page {
  const page = editorPages(app, kind)[0];
  if (!page) throw new Error(`No ${kind === 'messages' ? 'message' : 'timer'} window is open`);
  return page;
}

/** Wait for the small window to close (saved, cancelled or deleted). */
export async function editorClosed(app: ElectronApplication, kind: 'messages' | 'timers'): Promise<void> {
  await expect.poll(() => editorPages(app, kind).length).toBe(0);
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
