import { expect, test, type Page, type Locator } from '@playwright/test';
import { device, networkOn, NETWORK_ENV, pairByQr, pairingCode } from '../helpers/shows/devices';
import { launchApp, operatorPage, operatorReady } from '../helpers/helpers';
async function fakeKeyboard(p: Page, height: number) {
  await p.evaluate(
    (height) => (globalThis as unknown as { __keyboard30: (height: number) => void }).__keyboard30(height),
    height,
  );
}
async function visiblePair(p: Page, input: Locator, button: Locator) {
  await expect
    .poll(async () => {
      const a = await input.boundingBox(),
        b = await button.boundingBox();
      return !!a && !!b && a.y >= -0.5 && a.y + a.height <= 330.5 && b.y >= -0.5 && b.y + b.height <= 330.5;
    })
    .toBe(true);
  expect(await p.evaluate(() => scrollY), 'document does not jump').toBe(0);
}
for (const engine of ['webkit', 'chromium'] as const)
  test(`${engine}: visible viewport keyboard keeps pairing, remote chat and messages clear`, async () => {
    test.setTimeout(120000);
    const { app } = await launchApp(NETWORK_ENV);
    const phone = await device(engine);
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      const { base } = await networkOn(win);
      const p = phone.page;
      await p.addInitScript(() => {
        let height: number | null = null;
        const native = visualViewport;
        const view = Object.assign(new EventTarget(), {
          get height() {
            return height ?? native?.height ?? innerHeight;
          },
          get width() {
            return native?.width ?? innerWidth;
          },
          offsetTop: 0,
          offsetLeft: 0,
          scale: 1,
          pageTop: 0,
          pageLeft: 0,
        });
        Object.defineProperty(view, 'height', { get: () => height ?? native?.height ?? innerHeight });
        Object.defineProperty(window, 'visualViewport', { configurable: true, value: view });
        (globalThis as unknown as { __keyboard30: (h: number) => void }).__keyboard30 = (h) => {
          height = h;
          view.dispatchEvent(new Event('resize'));
        };
      });
      await p.goto(`${base}/pair`);
      const code = p.getByTestId('pair-code');
      await code.fill('12345');
      await fakeKeyboard(p, 330);
      await visiblePair(p, code, p.getByRole('button', { name: 'Pair', exact: true }));
      await p.screenshot({ path: test.info().outputPath(`${engine}-pair-keyboard.png`) });
      await fakeKeyboard(p, p.viewportSize()?.height ?? 812);
      expect(await p.evaluate(() => scrollY)).toBe(0);
      // Leave the pair document so the QR fragment is read on a fresh page, as on a scan.
      await p.goto('about:blank');
      await pairByQr(p, base, await pairingCode(win, 'remote', 'Keyboard proof'), '/remote');
      await expect(p.getByTestId('connection')).toHaveText('Connected');
      await p.getByTestId('remote-tab-chat').tap();
      const name = p.getByTestId('chat-name');
      await name.fill('Keyboard proof');
      await fakeKeyboard(p, 330);
      await visiblePair(p, name, p.getByTestId('chat-name-save'));
      await p.getByTestId('chat-name-save').tap();
      await expect(p.getByTestId('chat-own-name')).toHaveText('Keyboard proof');
      await fakeKeyboard(p, p.viewportSize()?.height ?? 812);
      for (const path of ['/remote', '/chat']) {
        if (path === '/chat') await p.goto(base + '/chat');
        const box = p.getByTestId('chat-text-box');
        await box.fill('Keyboard proof message');
        await fakeKeyboard(p, 330);
        await visiblePair(p, box, p.getByTestId('chat-send'));
        await p.screenshot({ path: test.info().outputPath(`${engine}-${path.slice(1)}-keyboard.png`) });
        await p.getByTestId('chat-send').tap();
        await expect(box).toHaveValue('');
        await fakeKeyboard(p, p.viewportSize()?.height ?? 812);
        expect(await p.evaluate(() => scrollY)).toBe(0);
      }
    } finally {
      await phone.close();
      await app.close();
    }
  });
