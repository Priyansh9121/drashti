import { expect, test } from '@playwright/test';
import { launchApp, operatorPage, operatorReady, type PageGlobals } from './helpers';

/** Native CI only: preserving isolated transport code must not expose an activation path. */
test('relay remains absent from the application bridge and Phones panel', async () => {
  const { app } = await launchApp({ DRASHTI_TEST_NETWORK_LOCAL: '1' });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const absent = await win.evaluate(() => {
      const bridge = (globalThis as PageGlobals).drashti;
      return !Object.keys(bridge).some((key) => /relay/iu.test(key));
    });
    expect(absent).toBe(true);
    await win.getByTestId('open-network').click();
    await expect(win.getByTestId('network-panel')).toBeVisible();
    await expect(win.getByTestId('relay-card')).toHaveCount(0);
    await expect(win.getByTestId('relay-endpoint')).toHaveCount(0);
  } finally {
    await app.close();
  }
});
