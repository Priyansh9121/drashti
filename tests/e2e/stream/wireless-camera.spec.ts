import { expect, test } from '@playwright/test';
import { expectNoSeriousA11yIssues, settled } from '../helpers/a11y';
import {
  launchApp,
  openSection,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  setUpScreen,
  type PageGlobals,
} from '../helpers/helpers';
import { CI_WINDOW, sizeOperatorWindow } from '../helpers/seeing/window-size';

/* Native UI/authority only. No trust installation, real key or test-only camera actor.
 * Actual phone browser trust and incoming media still need a separately authorized physical-device run. */

test('phone camera setup is reachable with this computer camera refused and requires HTTPS before native file selection', async () => {
  const { app } = await launchApp({ DRASHTI_TEST_CAMERA_ACCESS: 'denied' });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await sizeOperatorWindow(app, win, CI_WINDOW);
    const before = await win.evaluate(
      async () => (await (globalThis as PageGlobals).drashti.engine.snapshot()).state.layers,
    );
    await openSection(win, 'video-inputs');
    await win.getByTestId('add-video-input').click();
    await expect(win.getByTestId('video-input-refused')).toBeVisible();
    await win.getByRole('button', { name: 'Phone or tablet camera…', exact: true }).click();
    const camera = win.getByTestId('wireless-camera-dialog');
    await expect(camera).toBeVisible();
    await expect(camera.getByRole('button', { name: 'Add and pair', exact: true })).toBeDisabled();
    await camera.getByRole('button', { name: 'Set up secure connections…', exact: true }).click();
    await expect(camera.getByText(/certificate your phones already trust/u)).toBeVisible();
    await expect(camera.getByText(/Offline use needs a supplied private-CA/u)).toBeVisible();
    const origin = camera.getByRole('textbox', { name: 'Secure camera origin', exact: true });
    await origin.fill('http://camera.example:8443');
    expect(await origin.evaluate((node) => node.closest('[data-report-private]') !== null)).toBe(true);
    await camera.getByRole('button', { name: 'Choose certificate and key, then start', exact: true }).click();
    await expect(
      camera.getByText(
        'Choose a current certificate and matching private key for the secure camera address.',
        { exact: true },
      ),
    ).toBeVisible();
    const facts = await win.evaluate(async () => {
      const d = (globalThis as PageGlobals).drashti;
      return {
        status: await d.wirelessCameras.status(),
        access: await d.videoInputs.access(),
        inputs: await d.videoInputs.list(),
        layers: (await d.engine.snapshot()).state.layers,
      };
    });
    expect(facts.status).toEqual({ configured: false, on: false, state: 'off', cameras: [] });
    expect(facts.access).toBe('denied');
    expect(facts.inputs.inputs).toEqual([]);
    expect(facts.layers).toEqual(before);
    const forged = await win.evaluate(() =>
      (globalThis as PageGlobals).drashti.videoInputs.add({
        name: 'Generated forged wireless input',
        device: 'drashti-camera:00000000-0000-4000-8000-000000000001',
        fit: 'fit',
      }),
    );
    expect(forged).toMatchObject({ ok: false });
    await settled(win);
    await expectNoSeriousA11yIssues(win, 'Phone camera secure setup at the supported small window');
    await camera.getByRole('button', { name: 'Close phone or tablet camera', exact: true }).click();
    await expect(camera).toHaveCount(0);
    await expect(win.getByTestId('add-video-input')).toBeFocused();
    await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'));
    await expect(win.getByTestId('simple-mode')).toBeVisible();
    const refused = await win.evaluate(async () => {
      const api = (globalThis as PageGlobals).drashti.wirelessCameras;
      return {
        configure: await api.configure('http://camera.example:8443'),
        start: await api.setOn(true),
        create: await api.create('Generated refused phone', 'fit'),
      };
    });
    for (const result of Object.values(refused)) expect(result).toMatchObject({ ok: false });
  } finally {
    await app.close();
  }
});

test('real output preload has receiver methods without setup, certificate or pairing authority', async () => {
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1' });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await setUpScreen(win, 'Generated camera authority screen', 0);
    const output = await outputPage(app);
    await outputReady(output);
    const methods = await output.evaluate(() => {
      const api = (globalThis as PageGlobals).drashti.wirelessCameras;
      return {
        receive: ['status', 'attach', 'signal', 'playing', 'release', 'onChanged', 'onReceiver'].map(
          (key) => typeof api[key as keyof typeof api],
        ),
        setup: ['configure', 'readConfig', 'setOn', 'forget', 'pair', 'create', 'disconnect'].map(
          (key) => typeof api[key as keyof typeof api],
        ),
      };
    });
    expect(methods.receive).toEqual(Array.from({ length: 7 }, () => 'function'));
    expect(methods.setup).toEqual(Array.from({ length: 7 }, () => 'undefined'));
  } finally {
    await app.close();
  }
});
