import { expect, test } from '@playwright/test';
import { launchApp, operatorPage, operatorReady, type PageGlobals } from '../helpers/helpers';

/*
 * A stream key pasted on the end of the address (security SEC-2): Stream settings say so and offer to move it into
 * Stream key, where it is kept in this computer's secure storage; nothing is refused or moved by itself. A made-up
 * key only; nothing goes live.
 */

// Put together here so no key-shaped text is kept in the repository (the secret scan).
const KEY = ['placeholder', 'pasted', 'key'].join('-');
// Not the new profile's own address, so the profile has a change to save.
const ADDRESS = 'rtmps://placeholder-ingest.example.invalid/live2';

test('a key pasted on the end of the address is moved into Stream key, and kept there, not in the address', async () => {
  const { app } = await launchApp({ DRASHTI_TEST_FAKE_DEVICES: '1' });
  const win = await operatorPage(app);
  await operatorReady(win);
  await win.getByTestId('open-stream').click();
  await win.getByTestId('open-stream-settings').click();
  const url = win.getByTestId('stream-url');
  await url.fill(ADDRESS);
  await expect(win.getByTestId('stream-url-has-key')).toHaveCount(0);

  await url.fill(`${ADDRESS}/${KEY}`);
  await expect(win.getByTestId('stream-url-has-key')).toContainText('seems to end with the stream key');
  await win.getByTestId('stream-url-has-key-move').click();
  await expect(url).toHaveValue(ADDRESS);
  await expect(win.getByTestId('stream-url-has-key')).toHaveCount(0);
  await expect(win.getByTestId('stream-key-input')).toHaveValue(KEY);

  await win.getByTestId('save-stream-key').click();
  await expect(win.getByTestId('stream-key-saved')).toBeVisible();
  await win.getByTestId('save-stream-profile').click();
  await expect
    .poll(async () =>
      win.evaluate(async () => {
        const { profiles, activeId } = await (globalThis as PageGlobals).drashti.stream.profiles();
        const p = profiles.find((x) => x.id === activeId);
        return p ? { url: p.url, hasKey: p.hasKey } : null;
      }),
    )
    .toEqual({ url: ADDRESS, hasKey: true });
  expect(await win.evaluate(() => document.documentElement.outerHTML)).not.toContain(KEY);
  await app.close();
});
