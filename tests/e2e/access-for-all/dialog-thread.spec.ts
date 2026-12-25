import { expect, type Locator, test } from '@playwright/test';
import { chooseMenuItem, launchApp, operatorPage, operatorReady, type PageGlobals } from '../helpers/helpers';

type ThreadWindow = typeof globalThis & { threads: string[] };

/** Where a dialog's thread sits, as drawn (its header's ::after), and the dialog's own corner radius. */
const place = (dialog: Locator) =>
  dialog
    .locator('header')
    .first()
    .evaluate((h) => {
      const s = getComputedStyle(h, '::after');
      return {
        height: s.height,
        top: s.top,
        bottom: s.bottom,
        left: s.left,
        right: s.right,
        radius: getComputedStyle(h).getPropertyValue('--radius-xl').trim(),
      };
    });

/*
 * The thread a dialog or sheet arrives with (alpha.28 UI pass, P6: ui/dialogs/layout-dialogs.css, audit/tools.md O8): drawn
 * once as it arrives, never again while it is open. a28-review-ui #1: a Layout chosen with the Appearance sheet open
 * made a new box for Rekha's thread (or took Saral's back), and a new box starts its animation again. Its place is
 * the Layout's: Saral and Ek across the top edge (a dialog's clear of its corners, a sheet's whole), Rekha a hair
 * along the rule under the title, the dialog's whole width.
 */
test('the thread is drawn once as the Appearance sheet arrives, never again as approved colours change in it, and stays in the approved Saral position', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  // Nothing arrives while the window opens: the thread is an arrival's.
  const html = win.locator('html');
  await expect(html).toHaveAttribute('data-opened', '');
  await win.evaluate(() => {
    const w = globalThis as ThreadWindow;
    w.threads = [];
    document.addEventListener(
      'animationstart',
      (e) => {
        if (e.animationName === 'sutra-thread') w.threads.push(e.pseudoElement);
      },
      true,
    );
  });
  const threads = () => win.evaluate(() => (globalThis as ThreadWindow).threads);
  const running = () =>
    win.evaluate(
      () =>
        document
          .getAnimations()
          .filter((a) => a instanceof CSSAnimation && a.animationName === 'sutra-thread').length,
    );
  const frames = () =>
    win.evaluate(
      () => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
    );

  await chooseMenuItem(app, 'appearance-window');
  const sheet = win.getByTestId('appearance-dialog');
  await expect(sheet).toBeVisible();
  await expect.poll(async () => (await threads()).length, 'one thread as the sheet arrives').toBe(1);
  await expect.poll(running).toBe(0);

  // Owner Console-only layout: Ek/Rekha have no runtime successor. Keep the no-replay proof across colour changes.
  await expect(
    sheet.locator('[data-testid="layout-choice-rekha"], [data-testid="layout-choice-ek"]'),
  ).toHaveCount(0);
  for (const colour of ['s76', 's75', 's37']) {
    expect(
      await win.evaluate((id) => (globalThis as PageGlobals).drashti.appearance.choose(id), colour),
    ).toEqual({ ok: true });
    await expect(html).toHaveAttribute('data-appearance', colour);
    await expect(html).toHaveAttribute('data-layout', 'saral');
    await frames();
    expect(await running(), `${colour}: no thread drawn again`).toBe(0);
    expect(await threads(), `${colour}: no thread drawn again`).toHaveLength(1);
    const at = await place(sheet);
    expect([at.left, at.right, at.height, at.top]).toEqual(['0px', '0px', '2px', '0px']);
  }

  // A dialog's, in Saral: clear of its corners.
  await win.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  await chooseMenuItem(app, 'keyboard-shortcuts');
  const keys = win.getByTestId('keys-sheet');
  await expect(keys).toBeVisible();
  const saral = await place(keys);
  expect(saral.radius).toMatch(/^\d+px$/u);
  expect([saral.left, saral.right, saral.height, saral.top]).toEqual([
    saral.radius,
    saral.radius,
    '2px',
    '0px',
  ]);
  await win.keyboard.press('Escape');
  await expect(keys).toHaveCount(0);

  // A reopened dialog still uses Saral after a further approved colour change, with one new arrival only.
  await chooseMenuItem(app, 'appearance-window');
  await expect(sheet).toBeVisible();
  expect(await win.evaluate(() => (globalThis as PageGlobals).drashti.appearance.choose('s76'))).toEqual({
    ok: true,
  });
  await expect(html).toHaveAttribute('data-layout', 'saral');
  await win.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  await chooseMenuItem(app, 'keyboard-shortcuts');
  await expect(keys).toBeVisible();
  const reopened = await place(keys);
  expect([reopened.left, reopened.right, reopened.height, reopened.top]).toEqual([
    reopened.radius,
    reopened.radius,
    '2px',
    '0px',
  ]);
  await expect.poll(async () => (await threads()).length).toBe(4);
  await app.close();
});
