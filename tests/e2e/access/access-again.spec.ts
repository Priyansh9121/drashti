import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { callBody, placeholderComputer } from '../../access-core';
import { expectNoSeriousA11yIssues } from '../helpers/a11y';
import { ownerCall, PLACEHOLDER_PERSON, standInOf } from '../helpers/access';
import {
  chooseMenuItem,
  launchApp,
  lockPage,
  operatorPage,
  operatorReady,
  relaunchApp,
  windowShowing,
} from '../helpers/helpers';
import { expectFits } from '../helpers/seeing/fit';

/*
 * Signing in again (alpha.32), against the stand-in list on 127.0.0.1: the owner asks one Gmail, several, or all with
 * Select all; a Drashti that is open stays open; its next start asks before it opens, emails the token with nothing to
 * approve, and Not Now opens it all the same. Placeholder Gmails only.
 */

const OTHER = 'other.placeholder@example.com';
const card = (lock: Page) => lock.getByTestId('access-lock');

test('asked to sign in again: what is open stays open; the next start asks, Not Now opens it, and the token comes with nobody approving', async () => {
  test.setTimeout(180_000);
  const first = await launchApp({ DRASHTI_TEST_ACCESS_CHECK_MS: '500' });
  const list = standInOf(first.userData);
  const win = await operatorPage(first.app);
  await operatorReady(win);
  expect(ownerCall(list, 'again', { targets: [PLACEHOLDER_PERSON] })).toMatchObject({ ok: true, asked: 1 });
  // Heard at a check made after it (the list reads its Sheet again at once: it was just written).
  const checks = list.calls.filter((c) => c === 'check').length;
  await expect.poll(() => list.calls.filter((c) => c === 'check').length).toBeGreaterThan(checks + 1);
  await operatorReady(win);
  await expect(win.getByTestId('access-stopped')).toHaveCount(0);
  await first.app.close();

  // Not Now: open, with the access it has.
  const second = await relaunchApp(first.userData);
  let lock = await lockPage(second.app);
  await expect(lock.getByTestId('access-reason')).toHaveAttribute('data-reason', 'again');
  await expect(lock.getByRole('heading', { name: 'Sign in again' })).toBeVisible();
  await expect(lock.getByTestId('access-gmail')).toHaveValue(PLACEHOLDER_PERSON);
  await expectFits(card(lock), 'the lock screen, asked to sign in again');
  await expectNoSeriousA11yIssues(lock, 'the lock screen, asked to sign in again');
  expect(second.app.windows().filter((w) => !w.url().includes('lock.html'))).toEqual([]);
  await lock.getByTestId('access-not-now').click();
  await operatorReady(await operatorPage(second.app));
  await second.app.close();

  // Email Me a Token: to the person alone, and the boxes open by themselves.
  const third = await relaunchApp(first.userData);
  try {
    lock = await lockPage(third.app);
    const asked = list.list.mailTo(list.approver).length;
    await lock.getByTestId('access-request').click();
    await expect(card(lock)).toHaveAttribute('data-step', 'token');
    await expect(lock.getByTestId('access-not-now')).toBeVisible();
    expect(list.list.mailTo(list.approver)).toHaveLength(asked);
    await lock.getByTestId('access-token').fill(list.list.tokenFor(PLACEHOLDER_PERSON) ?? '');
    await lock.getByTestId('access-redeem').click();
    await operatorReady(await operatorPage(third.app));
  } finally {
    await third.app.close();
  }

  // Signed in: the start after it opens as ever.
  const fourth = await relaunchApp(first.userData);
  await operatorReady(await operatorPage(fourth.app));
  await fourth.app.close();
});

test('the owner asks one person, or everyone with Select all: the rows say so, the owner is never among them', async () => {
  test.setTimeout(120_000);
  const { app, access: s } = await launchApp({}, undefined, { as: 'owner' });
  try {
    await operatorReady(await operatorPage(app));
    for (const [gmail, name] of [
      [PLACEHOLDER_PERSON, 'Placeholder Hall Mac'],
      [OTHER, 'Placeholder Other Mac'],
    ] as const)
      s.grant(gmail, placeholderComputer(`again-${gmail}`, name));
    // One only asking is nobody to sign in again.
    s.list.handle(
      JSON.stringify(
        callBody('request', placeholderComputer('again-asker'), { gmail: 'asker@example.com' }).body,
      ),
    );
    await chooseMenuItem(app, 'access-list');
    const list = await windowShowing(app, (p) => p.url().includes('access-list.html'), 'the Access List');
    const row = (gmail: string) => list.locator(`[data-testid="access-row"][data-gmail="${gmail}"]`);
    await row(PLACEHOLDER_PERSON).locator('th button').click();
    await list.getByTestId('access-again-open').click();
    const people = list.getByTestId('access-again-people');
    await expect(people.getByRole('checkbox')).toHaveCount(2);
    await expect(people).not.toContainText(s.approver);
    // The one chosen in the list is ticked already.
    await expect(people.getByRole('checkbox', { name: PLACEHOLDER_PERSON })).toBeChecked();
    await expect(people.getByRole('checkbox', { name: OTHER })).not.toBeChecked();
    await expect(list.getByTestId('access-again-save')).toHaveText('Ask 1 person');
    await expectNoSeriousA11yIssues(list, 'Ask to sign in again');
    await list.getByTestId('access-again-save').click();
    await expect(list.getByTestId('access-said')).toContainText('Asked 1 person to sign in again');
    await expect(row(PLACEHOLDER_PERSON)).toContainText('Asked to sign in again');
    await expect(row(OTHER)).not.toContainText('Asked to sign in again');

    await list.getByTestId('access-again-open').click();
    await list.getByTestId('access-again-all').check();
    await expect(list.getByTestId('access-again-save')).toHaveText('Ask 2 people');
    await list.getByTestId('access-again-all').uncheck();
    await expect(list.getByTestId('access-again-save')).toBeDisabled();
    await list.getByTestId('access-again-all').check();
    await list.getByTestId('access-again-save').click();
    await expect(list.getByTestId('access-said')).toContainText('Asked 2 people to sign in again');
    await expect(row(OTHER)).toContainText('Asked to sign in again');
  } finally {
    await app.close();
  }
});
