import { expect, test } from '@playwright/test';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { expectNoSeriousA11yIssues } from '../helpers/a11y';
import { apiCall, networkOn, NETWORK_ENV, pairToken } from '../helpers/shows/devices';
import { OWNERS_WINDOW, smallestContent, sweep } from '../helpers/seeing/fit-sweep';
import { holdTo, launchApp, operatorPage, operatorReady, relaunchApp } from '../helpers/helpers';
import { CI_WINDOW } from '../helpers/seeing/window-size';

/*
 * NET-1 question 2, the owner's option A (alpha.27): Phones and tablets marks, in words, a paired device not used for
 * 8 weeks, and one button removes such devices after asking, by the Remove every row has. Nothing is removed by
 * itself. Drashti writes a device's last-seen time only forwards and this clock is the real one, so the spec ages the
 * stored times of one device in the data folder while the app is closed. The marker's words are the recommended
 * ones, the owner's to confirm. Placeholder names; the token is made at run time and never printed.
 */

const OPERATOR = 'index.html';
const MARKER = 'Not used for 8 weeks';
const BUTTON = 'Remove devices not used for 8 weeks…';
const UNUSED = 'Placeholder phone with a long name for the hall and stage';
const USED = 'Placeholder stage tablet';

/** Sets the paired and last-seen times of the one paired device named `name` to `days` ago (the app closed). */
function ageDevice(userData: string, name: string, days: number): void {
  const at = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
  const db = new DatabaseSync(join(userData, 'drashti.sqlite'));
  try {
    const { changes } = db
      .prepare('UPDATE network_devices SET paired_at = ?, last_seen_at = ? WHERE name = ?')
      .run(at, at, name);
    if (Number(changes) !== 1)
      throw new Error(`one paired device by that name was expected, not ${String(changes)}`);
  } finally {
    db.close();
  }
}

/**
 * Two devices paired now, then the app closed: nothing is marked and nothing is offered yet. Its data folder (a new
 * one of this test's own) and the remote's token.
 */
async function pairTwo(): Promise<{ userData: string; token: string }> {
  const { app, userData } = await launchApp(NETWORK_ENV);
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const { port } = await networkOn(win);
    const token = await pairToken(win, port, 'remote', UNUSED);
    await pairToken(win, port, 'stage', USED);
    await win.getByTestId('open-network').click();
    const panel = win.getByTestId('network-panel');
    await expect(panel.getByTestId('device-row')).toHaveCount(2);
    await expect(panel.getByTestId('device-not-used')).toHaveCount(0);
    await expect(panel.getByTestId('remove-not-used')).toHaveCount(0);
    return { userData, token };
  } finally {
    await app.close();
  }
}

test('Phones marks a device not used for 8 weeks and removes such devices after asking; the panel and the question fit at the window’s least, at 1024 × 645 and at 1410 × 900', async () => {
  test.setTimeout(180_000);
  const { userData, token } = await pairTwo();
  // One of them last used 60 days ago.
  ageDevice(userData, UNUSED, 60);
  const { app } = await relaunchApp(userData, NETWORK_ENV);
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await win.getByTestId('open-network').click();
    const panel = win.getByTestId('network-panel');
    const rows = panel.getByTestId('device-row');
    await expect(rows).toHaveCount(2);
    await expect(rows.filter({ hasText: UNUSED }).getByTestId('device-not-used')).toHaveText(MARKER);
    await expect(rows.filter({ hasText: USED }).getByTestId('device-not-used')).toHaveCount(0);
    const button = panel.getByRole('button', { name: BUTTON, exact: true });
    await expect(button).toBeVisible();
    const sizes = [await smallestContent(app, OPERATOR), CI_WINDOW, OWNERS_WINDOW];
    await sweep(app, win, OPERATOR, panel, 'Phones and tablets with a device not used for 8 weeks', sizes);
    await expectNoSeriousA11yIssues(win, 'Phones and tablets with a device not used for 8 weeks');

    // It asks first, naming only the device not used; Cancel keeps it.
    await button.click();
    const ask = win.getByTestId('remove-not-used-confirm');
    await expect(ask).toBeVisible();
    await expect(ask).toContainText(UNUSED);
    await expect(ask).not.toContainText(USED);
    await sweep(
      app,
      win,
      OPERATOR,
      ask,
      'the question before devices not used for 8 weeks are removed',
      sizes,
    );
    await expectNoSeriousA11yIssues(win, 'the question before devices not used for 8 weeks are removed');
    await ask.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(ask).toBeHidden();
    await expect(rows).toHaveCount(2);

    // Remove takes that device only, and it is cut off.
    await button.click();
    await holdTo(ask, 'remove');
    await expect(ask).toBeHidden();
    await expect(rows).toHaveCount(1);
    await expect(rows).toContainText(USED);
    await expect(panel.getByTestId('remove-not-used')).toHaveCount(0);
    const { port } = await networkOn(win);
    expect((await apiCall(port, '/api/v1/me', { token })).status).toBe(401);
  } finally {
    await app.close();
  }
});
