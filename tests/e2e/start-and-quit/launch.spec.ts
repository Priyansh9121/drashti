import { expect, test } from '@playwright/test';
import { launchApp, operatorPage, type PageGlobals } from '../helpers/helpers';

test('opens a sandboxed, context-isolated operator window', async () => {
  // As an installed Drashti opens: without the e2e tests' held clock for Put it back (helpers.ts), which every other
  // spec keeps because the offer's end also ends what Put it back and the library sweep can bring back; and without the
  // sound page's reading of its own loudness (audio.html?meter=1), which the tests alone have since alpha.31.
  const { app } = await launchApp({ DRASHTI_TEST_PUT_BACK: '0', DRASHTI_TEST_SOUND_METER: 'off' });
  const win = await operatorPage(app);
  await expect(win).toHaveTitle('Drashti');
  await expect(win.getByTestId('app-info')).toContainText('Electron');

  // No Node in the page; the bridge exists, which contextBridge only allows with context isolation.
  const page = await win.evaluate(() => ({
    require: typeof (globalThis as { require?: unknown }).require,
    process: typeof (globalThis as { process?: unknown }).process,
    bridge: typeof (globalThis as { drashti?: unknown }).drashti,
    ipcRenderer: typeof (globalThis as { ipcRenderer?: unknown }).ipcRenderer,
  }));
  expect(page).toEqual({
    require: 'undefined',
    process: 'undefined',
    bridge: 'object',
    ipcRenderer: 'undefined',
  });

  // The OS reports every window's renderer process as sandboxed (macOS and Windows): the operator
  // window, the hidden audio player and (since alpha.22, L8) the hidden display-copy worker, opened empty at start.
  await expect.poll(() => app.windows().some((w) => w.url().includes('audio.html'))).toBe(true);
  await expect
    .poll(() => app.windows().some((w) => w.url().includes('display-copy.html')), { timeout: 20_000 })
    .toBe(true);
  const sandboxed = await app.evaluate(({ app: electronApp, BrowserWindow }) =>
    BrowserWindow.getAllWindows().map((w) => ({
      page: w.webContents.getURL().split('/').pop(),
      sandboxed: electronApp.getAppMetrics().find((m) => m.pid === w.webContents.getOSProcessId())?.sandboxed,
    })),
  );
  expect(sandboxed.map((w) => w.page).sort()).toEqual([
    'audio.html',
    'display-copy.html?purpose=display',
    'index.html',
  ]);
  if (process.platform === 'darwin' || process.platform === 'win32')
    for (const w of sandboxed) expect(w, w.page).toMatchObject({ sandboxed: true });
  // The display-copy worker is context-isolated too: no Node in its page, and its bridge exists.
  const worker = app.windows().find((w) => w.url().includes('display-copy.html'));
  expect(
    await worker?.evaluate(() => ({
      require: typeof (globalThis as { require?: unknown }).require,
      process: typeof (globalThis as { process?: unknown }).process,
      bridge: typeof (globalThis as { drashti?: unknown }).drashti,
    })),
  ).toEqual({ require: 'undefined', process: 'undefined', bridge: 'object' });

  await app.close();
});

test('the operator window reaches the show engine through the typed bridge', async () => {
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await expect(win.getByTestId('live-text')).toHaveText('Nothing live');

  // The first Look went live as Drashti started: the revision after that is the next one.
  const { rev } = await win.evaluate(() => (globalThis as PageGlobals).drashti.engine.snapshot());
  const result = await win.evaluate(() =>
    (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'toggleBlackout' }),
  );
  expect(result).toEqual({ ok: true, changed: true, rev: rev + 1 });
  // Its state in words, said once (no aria-pressed besides, Session 25).
  await expect(win.getByTestId('blackout-button')).toHaveAccessibleName(/^Black-out is on/u);

  // Invalid input is rejected by the main process, not trusted.
  const bad = await win.evaluate(() =>
    (globalThis as PageGlobals).drashti.engine.dispatch({
      type: 'goLive',
      presentationId: '',
      slideIndex: -1,
    }),
  );
  expect(bad).toMatchObject({ ok: false, error: 'invalid-command' });
  await app.close();
});
