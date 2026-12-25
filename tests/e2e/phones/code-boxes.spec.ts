import { expect, test } from '@playwright/test';
import { device, networkOn, NETWORK_ENV, pairingCode } from '../helpers/shows/devices';
import { launchApp, operatorPage, operatorReady } from '../helpers/helpers';

/*
 * A pairing code in boxes (alpha.31, ui/numbers/CodeBoxes.tsx): one real field under six boxes on the phone, the same boxes on
 * Drashti's own side with the code as one text, and the tick for a yes alone.
 */
for (const engine of ['webkit', 'chromium'] as const)
  test(`${engine}: a code is one text in six boxes, taken from a message in any digits, and only a yes draws the tick`, async () => {
    const { app } = await launchApp(NETWORK_ENV);
    const phone = await device(engine);
    let go: () => void = () => undefined;
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      const { base } = await networkOn(win);
      await win.getByTestId('open-network').click();
      const panel = win.getByTestId('network-panel');
      await panel.getByTestId('pair-name').fill('Code boxes proof');
      await panel.getByTestId('pair-remote').click();
      const shown = panel.getByTestId('pairing-code');
      await expect(shown.locator('[data-code-box]')).toHaveCount(6);
      // Selected whole by one press, as one text to copy.
      const code = (await shown.textContent()) ?? '';
      expect(code).toMatch(/^\d{6}$/u);
      await expect(shown).toHaveAccessibleName(code.split('').join(' '));

      const p = phone.page;
      await p.goto(base + '/pair');
      const input = p.getByTestId('pair-code');
      const row = p.locator('[data-code-row="figures"]');
      const tick = p.locator('[data-code-tick]');
      const figures = () =>
        row
          .locator('[data-letter]')
          .evaluateAll((all) => all.map((el) => el.getAttribute('data-letter')).join(''));
      await expect(row.locator('[data-code-box]')).toHaveCount(6);
      await input.fill(code.slice(0, 3));
      expect(await figures()).toBe(code.slice(0, 3));

      const wrong = code === '000000' ? '111111' : '000000';
      await input.fill(wrong);
      await expect(p.getByRole('alert')).toContainText('wrong or has expired');
      await expect(tick).toHaveCount(0);

      // The answer is held back: no tick until it is a yes.
      const held = new Promise<void>((done) => {
        go = done;
      });
      await p.route('**/api/v1/pair', async (route) => {
        await held;
        await route.continue();
      });
      // As it stands in a message, its figures Gujarati.
      const gujarati = Array.from(code, (d) => String.fromCodePoint(0x0ae6 + Number(d)));
      await input.fill(`${gujarati.slice(0, 3).join('')} ${gujarati.slice(3).join('')}`);
      await expect(row).toHaveAttribute('data-state', 'waiting');
      expect(await figures()).toBe(code);
      await expect(tick).toHaveCount(0);
      const ticked = tick.waitFor({ state: 'attached' });
      go();
      await ticked;
      await p.waitForURL(base + '/remote');
    } finally {
      go();
      await phone.close();
      await app.close();
    }
  });

/* Where nothing moves the yes was once told to the page as it stood before it: "taken", and the phone never went on. */
test('with reduced motion a yes still opens the phone’s own page', async () => {
  const { app } = await launchApp(NETWORK_ENV);
  const phone = await device('chromium');
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const { base } = await networkOn(win);
    const code = await pairingCode(win, 'remote', 'Code boxes at rest');
    const p = phone.page;
    await p.emulateMedia({ reducedMotion: 'reduce' });
    await p.goto(base + '/pair');
    await p.getByTestId('pair-code').fill(code);
    await p.waitForURL(base + '/remote');
  } finally {
    await phone.close();
    await app.close();
  }
});
