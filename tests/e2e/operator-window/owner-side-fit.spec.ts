import { expect, test } from '@playwright/test';
import { launchApp, operatorPage, operatorReady } from '../helpers/helpers';
import { editorClosed, openEditor, openToolPanel, sizeToolWindow } from '../helpers/seeing/tool-window';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';

// P11 at the owner's size and the small window: the list stays on the side, only New opens an editor,
// and its Save/Cancel footer remains in view while a long message-look form scrolls above it.
for (const size of [
  { width: 1512, height: 982 },
  { width: 1024, height: 645 },
]) {
  test(`side lists and editor footer at ${String(size.width)} × ${String(size.height)}`, async () => {
    const { app } = await launchApp();
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      await sizeOperatorWindow(app, win, size);
      for (const kind of ['messages', 'timers'] as const) {
        const panel = await openToolPanel(win, kind);
        const editors = () =>
          app.windows().filter((p) => /tools\.html\?tool=(messages|timers)/u.test(p.url()));
        expect(editors()).toHaveLength(0);
        await expect(win.getByTestId(`tool-rail-${kind}`)).toHaveAttribute('aria-expanded', 'true');
        const thing = kind === 'messages' ? 'message' : 'timer';
        const page = await openEditor(
          app,
          panel.getByRole('button', { name: `New ${thing}`, exact: true }),
          kind,
        );
        await sizeToolWindow(app, kind, { width: kind === 'messages' ? 600 : 440, height: 400 });
        for (const label of ['Save', 'Cancel']) {
          const control = page.getByRole('button', { name: label, exact: true });
          const rect = await control.boundingBox();
          const viewport = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
          expect(rect, `${kind} ${label} has a box`).not.toBeNull();
          if (!rect) throw new Error('Missing editor footer control');
          expect(rect.x).toBeGreaterThanOrEqual(0);
          expect(rect.y).toBeGreaterThanOrEqual(0);
          expect(rect.x + rect.width).toBeLessThanOrEqual(viewport.width);
          expect(rect.y + rect.height).toBeLessThanOrEqual(viewport.height);
        }
        await page.getByRole('button', { name: 'Cancel', exact: true }).click();
        await editorClosed(app, kind);
        await expect(panel).toBeVisible();
      }
    } finally {
      await app.close();
    }
  });
}
