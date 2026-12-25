import { expect, test } from '@playwright/test';
import { existsSync, writeFileSync } from 'node:fs';
import { accessEnvOf } from '../../helpers/access';
import { launchApp, operatorPage, operatorReady, type PageGlobals } from '../../helpers/helpers';
import { setUpPlaceholderShow } from '../../helpers/shows/placeholder-show';

/*
 * The data folder of the copy the owner opens to check alpha.31 before it is published: a placeholder sabha, let in, in
 * a colour. It is made once, never on a folder that is there already.
 *   A31_TRIAL_DATA=<new folder>   A31_TRIAL_ENV=<file for its switches>   A31_COLOUR=s11
 */
test('make the data folder of the copy the owner checks', async () => {
  const folder = process.env['A31_TRIAL_DATA'];
  const env = process.env['A31_TRIAL_ENV'];
  test.skip(!folder || !env, 'Only when asked: A31_TRIAL_DATA and A31_TRIAL_ENV');
  if (!folder || !env) return;
  expect(existsSync(folder), 'a new folder').toBe(false);
  const { app } = await launchApp({ DRASHTI_TEST_NO_TEST_SLIDES: '1' }, folder);
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await setUpPlaceholderShow(win, { video: true });
    await win.evaluate(async (colour) => {
      const { appearance } = (globalThis as PageGlobals).drashti;
      await appearance.setMotion('lively');
      await appearance.setMoving(true);
      const chosen = await appearance.choose(colour);
      if (!chosen.ok) throw new Error(chosen.message);
    }, process.env['A31_COLOUR'] ?? 's11');
    writeFileSync(
      env,
      Object.entries(accessEnvOf(folder))
        .map(([k, v]) => `export ${k}='${v}'\n`)
        .join(''),
    );
  } finally {
    await app.close();
  }
});
