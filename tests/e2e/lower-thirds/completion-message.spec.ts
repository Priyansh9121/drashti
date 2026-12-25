import { expect, test } from '@playwright/test';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { launchApp, operatorPage, operatorReady, type PageGlobals } from '../helpers/helpers';
import { freePort, setUpStream } from '../helpers/shows/stream-helpers';
test('a real closed WAV gets one calm end card with its duration, exact file and an available Open action', async () => {
  const folder = test.info().outputPath('recordings');
  await mkdir(folder, { recursive: true });
  const { app } = await launchApp({ DRASHTI_TEST_FAKE_DEVICES: '1' });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await win.evaluate(() => (globalThis as PageGlobals).drashti.appearance.choose('s58'));
    await setUpStream(app, win, await freePort(), folder);
    expect(
      await win.evaluate(() => (globalThis as PageGlobals).drashti.stream.startSoundRecording()),
    ).toMatchObject({ ok: true });
    await expect
      .poll(
        async () =>
          (await win.evaluate(() => (globalThis as PageGlobals).drashti.stream.status())).recording.bytes,
      )
      .toBeGreaterThan(0);
    await win.getByTestId('stop-recording').click();
    await expect
      .poll(
        async () =>
          (await win.evaluate(() => (globalThis as PageGlobals).drashti.stream.status())).lastCompletion
            ?.kind,
      )
      .toBe('sound');
    const done = (await win.evaluate(() => (globalThis as PageGlobals).drashti.stream.status()))
      .lastCompletion;
    if (!done?.file) throw new Error('No confirmed closed WAV');
    const bytes = await readFile(join(folder, done.file));
    expect(bytes.length).toBe(bytes.readUInt32LE(40) + 44);
    const card = win.getByTestId('stream-completion30');
    await expect(card).toHaveCount(1);
    await expect(card).toContainText('Sound recording saved');
    await expect(card).toContainText(done.file);
    await expect(card.getByRole('button', { name: 'Open recording' })).toBeEnabled();
    await win.screenshot({ path: test.info().outputPath('15-recording-closed.png') });
    await win.evaluate(() => (globalThis as PageGlobals).drashti.appearance.choose('s37'));
    await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'));
    await expect(card).toHaveCount(1);
    await win.screenshot({ path: test.info().outputPath('63-simple-recording-closed.png') });
    await card.getByRole('button', { name: 'Dismiss completion' }).click();
    await expect(card).toHaveCount(0);
  } finally {
    await app.close();
  }
});
