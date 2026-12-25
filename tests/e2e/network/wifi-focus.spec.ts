import { expect, test } from '@playwright/test';
import { launchApp, operatorPage, operatorReady } from '../helpers/helpers';

for (const phase of ['editing', 'cancel', 'save'] as const) {
  test(`Wi-Fi card hands local focus to its surviving control after ${phase}`, async () => {
    const { app } = await launchApp({ DRASHTI_TEST_NETWORK_LOCAL: '1' });
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      await win.getByTestId('open-network').click();
      const card = win.getByTestId('wifi-join-card');
      const setup = card.getByRole('button', { name: 'Set up Wi-Fi QR', exact: true });
      await setup.click();
      const name = card.getByLabel('Network name', { exact: true });
      await expect(name).toBeVisible();
      if (phase === 'editing') {
        expect(await name.evaluate((element) => document.activeElement === element)).toBe(true);
      } else if (phase === 'cancel') {
        await card.getByRole('button', { name: 'Cancel Wi-Fi changes', exact: true }).click();
        await expect(setup).toBeVisible();
        expect(await setup.evaluate((element) => document.activeElement === element)).toBe(true);
      } else {
        await name.fill('Placeholder focus network');
        await card.getByLabel('Wi-Fi security', { exact: true }).selectOption('nopass');
        await card.getByRole('button', { name: 'Remember on this computer', exact: true }).click();
        const edit = card.getByRole('button', { name: 'Edit Wi-Fi details', exact: true });
        await expect(edit).toBeEnabled();
        expect(await edit.evaluate((element) => document.activeElement === element)).toBe(true);
      }
    } finally {
      await app.close();
    }
  });
}
