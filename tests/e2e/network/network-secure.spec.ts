import { chromium, devices, expect, test } from '@playwright/test';
import { expectNoSeriousA11yIssues } from '../helpers/a11y';
import { networkOn, NETWORK_ENV, pairByQr } from '../helpers/shows/devices';
import { launchApp, operatorPage, operatorReady, type PageGlobals } from '../helpers/helpers';

/*
 * alpha.28: Remote and Stage phones pair at Drashti's secure address (HTTPS and WSS, the port after Drashti's own). The
 * first Remote pairing makes Drashti's certificate; the pairing QR then opens the secure address, and the Phones panel
 * shows "First time on this phone?" with the trust guide's QR and the fingerprint to compare. The phone here is a
 * browser told to accept the certificate (a real phone trusts Drashti's authority once: phone-tls.test.ts checks that
 * chain, its names and its constraints). Codes and tokens are made at run time and never printed.
 */

test('a Remote pairs at the secure address: its page and feed over HTTPS and WSS, with the trust guide on the plain one', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp(NETWORK_ENV);
  const win = await operatorPage(app);
  await win.setViewportSize({ width: 1280, height: 900 });
  await operatorReady(win);
  await win.getByTestId('open-network').click();
  const panel = win.getByTestId('network-panel');
  await expect(panel).toBeVisible();
  const { port, base } = await networkOn(win);
  const status = () => win.evaluate(async () => (globalThis as PageGlobals).drashti.network.status());
  // No certificate before the first Remote or Stage pairing: Drashti's start never asks the keychain for one.
  expect((await status()).secure?.state).toBe('waiting');

  await panel.getByTestId('pair-name').fill('Placeholder phone');
  await panel.getByTestId('pair-remote').click();
  const securePort = port + 1;
  // The code waits the moment the secure address takes to open, then shows at it.
  await expect
    .poll(async () => (await status()).pairing?.url ?? '', {
      message: 'the code shows at the secure address',
    })
    .toMatch(new RegExp(`^https://[^/]+:${securePort}/pair#c=\\d{6}$`, 'u'));
  const now = await status();
  expect(now.secure?.state).toBe('on');
  expect(now.secure?.port).toBe(securePort);
  expect(now.pairing?.url).toMatch(new RegExp(`^https://[^/]+:${securePort}/pair#c=\\d{6}$`, 'u'));
  // The panel: the secure address first, the words of what is secure, and the first time's guide with its fingerprint.
  await expect(panel.getByTestId('network-addresses').locator('li').first()).toHaveText(
    new RegExp(`^https://[^/]+:${securePort}$`, 'u'),
  );
  await expect(panel.getByTestId('network-not-encrypted')).toContainText(
    'Remote and Stage phones paired now',
  );
  // One line under the pairing QR; opened, the trust guide's QR and the fingerprint.
  const firstTime = panel.getByTestId('pairing-first-time');
  await expect(firstTime).toBeVisible();
  await expect(firstTime.getByTestId('trust-qr-code')).toBeHidden();
  await firstTime.getByText('First time on this phone?').click();
  await expect(firstTime.getByTestId('trust-qr-code')).toBeVisible();
  await expect(panel.getByTestId('qr-code')).toHaveCount(1);
  await expect(firstTime.getByTestId('secure-fingerprint')).toHaveText(/^([0-9A-F]{2} ){15}[0-9A-F]{2}$/u);
  await expectNoSeriousA11yIssues(win, 'the Phones panel with the first time’s guide');
  const code = (await panel.getByTestId('pairing-code').innerText()).replace(/\s/gu, '');

  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({ ...devices['Pixel 7'], ignoreHTTPSErrors: true });
    const phone = await context.newPage();
    // The trust guide, on the plain address: its steps and the authority's certificate; never a pairing code.
    await phone.goto(`${base}/secure`);
    await expect(phone.getByRole('heading', { level: 1 })).toHaveText('Trust this computer’s Drashti');
    await expect(phone.locator('a[data-for="apple"]')).toHaveAttribute('href', '/secure/drashti-phones.crt');
    expect(await phone.content()).not.toContain(code);
    const certificate = await context.request.get(`${base}/secure/drashti-phones.crt`);
    expect(certificate.status()).toBe(200);
    expect(certificate.headers()['content-type']).toBe('application/x-x509-ca-cert');
    // Paired at the secure address, the Remote's page and its feed work there, and say nothing of moving.
    const secureBase = `https://127.0.0.1:${securePort}`;
    await pairByQr(phone, secureBase, code, '/remote');
    await expect(phone.getByTestId('connection')).toHaveAttribute('data-state', 'online');
    await expect(phone.getByTestId('move-to-secure')).toHaveCount(0);
    expect(new URL(phone.url()).protocol).toBe('https:');
    await expect.poll(async () => (await status()).connected, { message: 'the phone is connected' }).toBe(1);
  } finally {
    await browser.close();
  }
  await app.close();
});
