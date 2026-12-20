import { expect, test } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { chooseMenuItem, launchApp, operatorPage, operatorReady, type PageGlobals } from './helpers';
import { releaseServer } from './release-server';
import { sizeOperatorWindow } from './window-size';

// The existing update fixture downloads generated local bytes, never an actual installer.
// The button is pressed natively; only the existing on-air gate holds its real operation at zero.
for (const colour of ['15', '63']) {
  test(`${colour}: real Download keeps its target through zero, cancellation and checked success`, async () => {
    const info = test.info();
    test.setTimeout(90_000);
    const release = await releaseServer({ '9.9.9': randomBytes(2 * 1024 * 1024) }, '9.9.9');
    const { app } = await launchApp({
      DRASHTI_UPDATE_URL: release.base,
      DRASHTI_TEST_UPDATE_INSTALL: join(mkdtempSync(join(tmpdir(), 'drashti-work30-')), 'install.json'),
      DRASHTI_TEST_ON_AIR_HOOK: '1',
      DRASHTI_TEST_UPDATE_RATE: String(512 * 1024),
      DRASHTI_TEST_MOTION_AT_START: 'on',
    });
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      await sizeOperatorWindow(app, win, { width: 1024, height: 700 });
      await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('pro'));
      await win.evaluate((id) => (globalThis as PageGlobals).drashti.appearance.choose(id), colour);
      await chooseMenuItem(app, 'check-for-updates');
      const dialog = win.getByTestId('updates-dialog');
      await dialog.getByTestId('updates-check').click();
      const download = dialog.getByTestId('updates-download');
      await expect(download).toBeEnabled();
      const idle = await download.boundingBox();
      if (!idle) throw new Error('The native Download target is absent');
      await dialog.screenshot({ path: info.outputPath(`${colour}-work-idle.png`) });
      const onAir = (on: boolean) =>
        app.evaluate((_, value) => {
          (globalThis as { drashtiTestOnAir?: (on: boolean) => void }).drashtiTestOnAir?.(value);
        }, on);
      await onAir(true);
      await download.click();
      await expect(dialog).toContainText('Waiting: the stream is on air or recording');
      await expect(download).toHaveAttribute('aria-busy', 'true');
      await expect(download.locator('[data-console-work30]')).toHaveAttribute('data-console-work30', 'known');
      await expect(download.locator('[data-console-work30] > span')).toHaveCSS(
        'transform',
        'matrix(0, 0, 0, 1, 0, 0)',
      );
      expect(release.served()).toBe(0);
      const assertTarget = async () => {
        const box = await download.boundingBox();
        if (!box) throw new Error('The original Download target disappeared');
        expect(Math.abs(box.width - idle.width)).toBeLessThanOrEqual(0.5);
        expect(Math.abs(box.height - idle.height)).toBeLessThanOrEqual(0.5);
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(1024);
      };
      await assertTarget();
      await expect(dialog.getByRole('button', { name: 'Stop', exact: true })).toBeEnabled();
      await dialog.screenshot({ path: info.outputPath(`${colour}-work-busy-zero.png`) });
      const firstOperation = await download.getAttribute('data-work-id30');
      expect(firstOperation).toBeTruthy();
      await dialog.getByRole('button', { name: 'Stop', exact: true }).click();
      await expect(download).toBeEnabled();
      await expect(download).not.toHaveAttribute('aria-busy', 'true');
      await expect(download.locator('[data-console-work30]')).toHaveCount(0);
      await expect(download.locator('[data-console-work-label30]')).not.toHaveAttribute('data-done', '');
      await expect(download.locator('[data-console-ring30]')).toHaveCount(0);
      await assertTarget();
      await download.click();
      await expect(dialog).toContainText('Waiting: the stream is on air or recording');
      expect(await download.getAttribute('data-work-id30')).not.toBe(firstOperation);
      await onAir(false);
      await expect
        .poll(async () => {
          const view = await win.evaluate(() => (globalThis as PageGlobals).drashti.updates.view());
          return (
            view.phase === 'downloading' &&
            view.progress !== null &&
            view.progress.done > 0 &&
            view.progress.done < view.progress.total
          );
        })
        .toBe(true);
      await expect(download).toHaveAttribute('aria-busy', 'true');
      await expect(download.locator('[data-console-work-label30]')).not.toHaveAttribute('data-done', '');
      await assertTarget();
      await dialog.screenshot({ path: info.outputPath(`${colour}-work-busy-progress.png`) });
      // Bytes remain actual: no fabricated duration-driven fraction or early success while downloading.
      await expect(dialog.getByTestId('updates-ready')).toContainText('Downloaded and checked', {
        timeout: 30_000,
      });
      await expect(download).toHaveAccessibleName('Download');
      await expect(download.locator('[data-console-work-label30]')).toHaveAttribute('data-done', '');
      await expect(download.locator('[data-console-work30]')).toHaveCount(0);
      await assertTarget();
      await expect(dialog.getByTestId('updates-install-on-quit')).toBeEnabled();
      await dialog.screenshot({ path: info.outputPath(`${colour}-work-done.png`) });
      // Only the disabled status origin retires. The actual install choice is already available above.
      await expect(download).toHaveCount(0, { timeout: 3000 });
      await expect(dialog.getByTestId('updates-install-on-quit')).toBeEnabled();
    } finally {
      await app.close();
      release.close();
    }
  });
}
