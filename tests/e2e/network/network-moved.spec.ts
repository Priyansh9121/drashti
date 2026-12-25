import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { networkOn, NETWORK_ENV } from '../helpers/shows/devices';
import { launchApp, operatorPage, operatorReady, type PageGlobals } from '../helpers/helpers';

/*
 * The owner, 11 Dec 2026 (~18:40): "phone connection isnt easy. says unreachable. we on same wifi". His Mac moved from
 * the home Wi-Fi to his iPhone's hotspot while Phones listened, and the code on show kept the old address until he
 * changed the port. Here this computer's addresses come from a file (DRASHTI_TEST_NETWORK_ADDRESSES, placeholders,
 * never this computer's own), and the test moves it while a code is on show: Phones redraws by itself.
 */

test('Phones follows this computer to a phone’s hotspot: its address, the code on show, and what to do', async () => {
  test.setTimeout(90_000);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-moved-'));
  const file = join(dir, 'addresses');
  writeFileSync(file, '192.168.1.20');
  try {
    const { app } = await launchApp({ ...NETWORK_ENV, DRASHTI_TEST_NETWORK_ADDRESSES: file });
    const win = await operatorPage(app);
    await win.setViewportSize({ width: 1280, height: 720 });
    await operatorReady(win);
    await win.getByTestId('open-network').click();
    const panel = win.getByTestId('network-panel');
    await expect(panel).toBeVisible();
    await networkOn(win);
    await expect(panel.getByTestId('network-here')).toHaveText('This computer is at 192.168.1.20 now.');
    await expect(panel.getByTestId('network-moved')).toHaveCount(0);
    await expect(panel.getByTestId('network-hotspot')).toHaveCount(0);
    await panel.getByTestId('pair-name').fill('Placeholder phone');
    await panel.getByTestId('pair-remote').click();
    const qr = panel.getByTestId('qr-code');
    await expect(qr).toBeVisible();
    const drawn = () => qr.locator('path').getAttribute('d');
    const before = await drawn();
    const offered = () =>
      win.evaluate(
        async () => (await (globalThis as PageGlobals).drashti.network.status()).pairing?.url ?? '',
      );
    expect(await offered()).toContain('192.168.1.20');

    // The computer joins a phone's hotspot; nothing is pressed in Drashti.
    writeFileSync(file, '172.20.10.2');
    await expect(panel.getByTestId('network-here')).toHaveText('This computer is at 172.20.10.2 now.', {
      timeout: 10_000,
    });
    await expect(panel.getByTestId('network-moved')).toHaveText(
      'This computer moved to another network: scan the new code.',
    );
    await expect(panel.getByTestId('network-hotspot')).toHaveText(
      'This computer is on a phone’s hotspot: phones must join that same hotspot.',
    );
    await expect(panel.getByTestId('network-addresses')).toContainText('172.20.10.2');
    await expect(panel.getByTestId('network-addresses')).not.toContainText('192.168.1.20');
    // The same code, drawn again at the new address.
    expect(await offered()).toContain('172.20.10.2');
    await expect.poll(drawn).not.toBe(before);
    await app.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
