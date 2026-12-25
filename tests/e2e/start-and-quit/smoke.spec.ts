import { expectLiveWords } from '../helpers/seeing/live-words';
import { expect, test } from '@playwright/test';
import { TEST_LINES } from '../../../src/main/db/base/seed';
import { launchApp, openLibrary, operatorPage, useDisplay } from '../helpers/helpers';

/*
 * Smoke test (runs on macOS and Windows in CI): launch the app, give the
 * first display an output through the Screens panel, go live on slide 1,
 * and check the output window shows the slide's text.
 */
test('smoke: launch, go live on slide 1, the output window shows it', async () => {
  const { app } = await launchApp();
  const operator = await operatorPage(app);
  await expect(operator).toHaveTitle('Drashti');

  await operator.getByRole('button', { name: 'Screens', exact: true }).click();
  await operator.getByLabel('New group name').fill('Main Hall');
  await operator.getByRole('button', { name: 'Add group' }).click();
  const outputOpened = app.waitForEvent('window', { predicate: (w) => w.url().includes('output.html') });
  await useDisplay(operator);
  const output = await outputOpened;
  await operator.getByRole('button', { name: 'Close screens' }).click();

  await openLibrary(operator);
  await operator
    .getByTestId('presentation-list')
    .getByRole('button', { name: /^Language test slides/ })
    .click();
  await operator.getByTestId('slide-thumb').first().click();

  await expectLiveWords(operator, 'Language test slides · slide 1 of 3');
  for (const [lang, text] of Object.entries(TEST_LINES)) {
    await expect(output.locator(`[data-lang="${lang}"]`)).toHaveText(text);
    await expect(output.locator(`[data-lang="${lang}"]`)).toBeVisible();
  }
  await app.close();
});
