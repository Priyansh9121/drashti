import { expect, test } from '@playwright/test';
import { device, networkOn, NETWORK_ENV, pairingCode } from '../helpers/shows/devices';
import { launchApp, operatorPage, operatorReady } from '../helpers/helpers';
for (const engine of ['webkit', 'chromium'] as const)
  test(`${engine}: last digit pairs once, button stays, wrong code clears and focuses`, async () => {
    const { app } = await launchApp(NETWORK_ENV),
      phone = await device(engine);
    let release: () => void = () => undefined;
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      const { base } = await networkOn(win),
        code = await pairingCode(win, 'remote', 'Auto pair proof');
      const p = phone.page;
      let requests = 0;
      p.on('request', (r) => {
        if (r.url().endsWith('/api/v1/pair')) requests++;
      });
      await p.goto(base + '/pair');
      const input = p.getByTestId('pair-code'),
        button = p.getByRole('button', { name: 'Pair', exact: true });
      await input.fill(code.slice(0, 5));
      await expect(button).toBeVisible();
      await button.click();
      await expect(p.getByRole('alert')).toContainText('six numbers');
      expect(requests).toBe(0);
      const fullSize = p.viewportSize();
      if (!fullSize) throw new Error('No phone viewport');
      await p.setViewportSize({ width: fullSize.width, height: 330 });
      const wrong = code === '000000' ? '111111' : '000000';
      await input.fill(wrong);
      await expect(p.getByRole('alert')).toContainText('wrong or has expired');
      await expect(input).toHaveValue('');
      await expect(input).toBeFocused();
      expect(requests).toBe(1);
      const fieldBox = await input.boundingBox(),
        buttonBox = await button.boundingBox();
      if (!fieldBox || !buttonBox) throw new Error('No retry form');
      expect(fieldBox.y).toBeGreaterThanOrEqual(0);
      expect(fieldBox.y + fieldBox.height).toBeLessThanOrEqual(330.5);
      expect(buttonBox.y).toBeGreaterThanOrEqual(0);
      expect(buttonBox.y + buttonBox.height).toBeLessThanOrEqual(330.5);
      expect(await p.evaluate(() => scrollY)).toBe(0);
      await p.screenshot({ path: test.info().outputPath(`${engine}-pair-retry.png`) });
      await p.setViewportSize(fullSize);
      let resume: () => void = () => undefined;
      const held = new Promise<void>((done) => {
        resume = done;
      });
      release = resume;
      await p.route('**/api/v1/pair', async (route) => {
        await held;
        await route.continue();
      });
      await input.fill(code.slice(0, 5));
      expect(requests).toBe(1);
      await input.pressSequentially(code.slice(5));
      await expect(p.getByRole('button', { name: 'Pairing…', exact: true })).toBeVisible();
      await expect.poll(() => requests).toBe(2);
      await input.evaluate((n) => n.closest('form')?.requestSubmit());
      expect(requests).toBe(2);
      resume();
      await p.waitForURL(base + '/remote');
      await expect(p.getByTestId('connection')).toHaveText('Connected');
      expect(requests).toBe(2);
    } finally {
      release();
      await phone.close();
      await app.close();
    }
  });
