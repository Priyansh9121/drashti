import { expect, test, type Page } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { appendFileSync, existsSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { hallReady, keep, NEW, start, troubles } from './hard-upgrade-run';
import { chooseMenuItem, killApp, outputPage, setUpScreen, type PageGlobals } from '../../helpers/helpers';
import { engineState, goLive, makeSlides } from '../../helpers/shows/placeholder-slides';
import { releaseServer } from '../../helpers/shows/release-server';

/*
 * An update that comes while a sabha is on (alpha.31's hard testing), from a release server on this computer: cut off
 * part way, with bytes that are not its release's, whole; Drashti killed and started again; its file changed on the
 * disk before the quit. The hall's slide never moves and nothing is installed before a quit. How it is run:
 * hard-upgrade.strict.ts.
 */

const view = (win: Page) => win.evaluate(() => (globalThis as PageGlobals).drashti.updates.view());

test('an update cut off, changed or whole never touches the hall, and installs only at a quit, and only its own bytes', async () => {
  test.setTimeout(240_000);
  let trouble: 'cut' | 'changed' | null = 'cut';
  const installer = randomBytes(3 * 1024 * 1024);
  const release = await releaseServer({ '9.9.9': installer }, '9.9.9', undefined, () => trouble);
  const installLog = join(mkdtempSync(join(tmpdir(), 'drashti-a31-update-')), 'install.json');
  const env = {
    DRASHTI_UPDATE_URL: release.base,
    DRASHTI_TEST_UPDATE_INSTALL: installLog,
    DRASHTI_TEST_UPDATE_RATE: String(8 * 1024 * 1024),
  };
  try {
    const first = await start(NEW, undefined, env);
    const { userData } = first;
    let { app, win } = first;
    const updatesFolder = () => readdirSync(join(userData, 'Updates')).sort();
    const id = await makeSlides(
      win,
      'Placeholder sabha',
      [
        { words: 'Placeholder live words', wordsColor: '#ffffff', background: '#203050' },
        { words: 'Placeholder next' },
      ],
      { kind: 'dissolve', durationMs: 300 },
    );
    await setUpScreen(win, 'Placeholder hall');
    let hall = await outputPage(app);
    await hallReady(hall);
    expect(await goLive(win, id, 0)).toMatchObject({ ok: true });
    const live = hall.getByText('Placeholder live words');
    await expect(live).toBeVisible();
    const shownAt = (await engineState(win)).layers.slide?.shownAt;
    const untouched = async (when: string) => {
      await expect(live, `${when}: the hall's slide`).toBeVisible();
      expect((await engineState(win)).layers.slide?.shownAt, `${when}: the slide went up again`).toBe(
        shownAt,
      );
      expect(existsSync(installLog), `${when}: something was installed`).toBe(false);
    };

    await chooseMenuItem(app, 'check-for-updates');
    let dialog = win.getByTestId('updates-dialog');
    const get = async () => {
      await dialog.getByTestId('updates-check').click();
      await dialog.getByTestId('updates-download').click();
    };
    // Cut off part way: said, nothing offered to install, what came is kept.
    await get();
    await expect(dialog.getByTestId('updates-message')).toBeVisible({ timeout: 30_000 });
    const cutWords = await dialog.getByTestId('updates-message').innerText();
    await keep(win, 'live-1-cut-off', { cutWords, folder: updatesFolder() });
    await expect(dialog.getByTestId('updates-ready')).toHaveCount(0);
    expect(updatesFolder().filter((n) => n.endsWith('.part'))).toHaveLength(1);
    await untouched('cut off');
    // The rest of it with other bytes: thrown away, never offered.
    trouble = 'changed';
    await get();
    await expect(dialog.getByTestId('updates-message')).toContainText('checksum', { timeout: 30_000 });
    await keep(win, 'live-2-changed', updatesFolder());
    await expect(dialog.getByTestId('updates-ready')).toHaveCount(0);
    expect(updatesFolder(), 'what is left of an update with other bytes').toEqual([]);
    await untouched('changed');
    // Whole.
    trouble = null;
    await get();
    await expect(dialog.getByTestId('updates-ready')).toBeVisible({ timeout: 30_000 });
    await dialog.getByTestId('updates-install-on-quit').click();
    await expect.poll(async () => (await view(win)).installOnQuit).toBe(true);
    await keep(win, 'live-3-whole', updatesFolder());
    await untouched('waiting to install');

    // Killed while live, and started again: the show is back, the say-so stands, nothing was installed.
    await killApp(app);
    expect(existsSync(installLog), 'a kill installed it').toBe(false);
    ({ app, win } = await start(NEW, userData, env));
    await expect.poll(async () => (await view(win)).installOnQuit, { timeout: 20_000 }).toBe(true);
    hall = await outputPage(app);
    await hallReady(hall);
    await expect(hall.getByText('Placeholder live words')).toBeVisible();
    // Its file changed on the disk before the quit: not installed, and the log says so.
    const [file = ''] = updatesFolder().filter((n) => n !== 'pending.json');
    appendFileSync(join(userData, 'Updates', file), 'x');
    await app.close();
    expect(existsSync(installLog), 'an update with changed bytes was installed').toBe(false);
    expect(troubles(userData).join('\n')).toContain('not installed: its file changed');

    // Once more, whole, and quit with the slide still up: installed now, its own bytes.
    ({ app, win } = await start(NEW, userData, env));
    await chooseMenuItem(app, 'check-for-updates');
    dialog = win.getByTestId('updates-dialog');
    await get();
    await expect(dialog.getByTestId('updates-ready')).toBeVisible({ timeout: 30_000 });
    await dialog.getByTestId('updates-install-on-quit').click();
    await expect.poll(async () => (await view(win)).installOnQuit).toBe(true);
    expect(await goLive(win, id, 0)).toMatchObject({ ok: true });
    expect(existsSync(installLog)).toBe(false);
    await app.close();
    const ran = JSON.parse(readFileSync(installLog, 'utf8')) as { file: string };
    expect(readFileSync(ran.file).equals(installer), 'the bytes installed').toBe(true);
    await keep(null, 'live-4-log', troubles(userData));
  } finally {
    release.close();
  }
});
