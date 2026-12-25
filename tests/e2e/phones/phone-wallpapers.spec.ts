import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expectNoSeriousA11yIssues } from '../helpers/a11y';
import { device, networkOn, NETWORK_ENV, pairByQr, pairingCode } from '../helpers/shows/devices';
import {
  importAndGetIds,
  launchApp,
  operatorPage,
  operatorReady,
  type PageGlobals,
} from '../helpers/helpers';
import { expectPhoneRefuses } from '../helpers/shows/phone-refuses';
import { setUpPlaceholderShow } from '../helpers/shows/placeholder-show';
import { makeTestImage } from '../helpers/shows/test-media';

/*
 * The wallpapers and a phone (Session 55, Part 9, from Part 6; alpha.23, QA23-PHONE-1, the owner: "no video access in
 * either of simple or pro mode in phone, they cant change videos, only ppts an pdfs"): a paired phone may no longer
 * list, choose, rename, delete or bring back a wallpaper, each refused in words (403) with nothing changed. What the
 * phone did moved to the operator window (its Playlists panel, as wallpapers.spec.ts walks it): one click chooses one
 * (what the screens show whenever nothing is up), a click on the chosen one chooses none, its right-click menu
 * renames it and deletes it with Undo. Placeholder pictures only (generated).
 * Since alpha.29 the window's Wallpapers panel, alpha.28's, is in the picker the Wallpaper row's ▾ opens, the row at the
 * left column's foot directly above the bar of clears (781956238 "Build list columns and the approved wallpaper picker",
 * 33ed72189; ui29 CHANGES-29.md Layout §5, design-zones/BUILD-SPEC.md §1b; the lead's Wallpaper picker ruling): a click
 * on a tile chooses it (or none, on the chosen one) and shuts the picker; it stays open under a tile's menu and dialogs;
 * open, it lies over the left column's foot, so the Undo line's Undo is pressed with it shut (as wallpapers.spec.ts).
 */

const view = (win: Page) => win.evaluate(() => (globalThis as PageGlobals).drashti.wallpapers.view());

/** The picker the Wallpaper row's ▾ opens (alpha.29), holding alpha.28's Wallpapers panel. */
const picker = (win: Page) => win.getByTestId('wallpaper-picker');

/** A wallpaper's tile in the operator window's Wallpapers panel, in the open picker. */
const tile = (win: Page, name: string) =>
  picker(win).getByTestId('wallpapers').getByTestId('wallpaper-tile').filter({ hasText: name });

/** The picker opened by the ▾ of the Wallpaper row, at the left column's foot (it was shut). */
async function openPicker(win: Page): Promise<void> {
  await expect(picker(win)).toHaveCount(0);
  await win.locator('[data-arrangement-slot="wallpaper"]').getByTestId('wallpaper-choose').click();
  await expect(picker(win)).toBeVisible();
}

/** The picker shut by its Close (×). */
async function shutPicker(win: Page): Promise<void> {
  await picker(win).getByTestId('wallpaper-picker-close').click();
  await expect(picker(win)).toHaveCount(0);
}

test('the wallpapers from a phone are refused in words, listed, chosen, renamed, deleted or brought back; the window chooses one with a click, none with a click on the chosen one, and renames or deletes it with Undo (Safari’s engine)', async () => {
  test.setTimeout(240_000);
  const { app } = await launchApp(NETWORK_ENV);
  const win = await operatorPage(app);
  await operatorReady(win);
  const show = await setUpPlaceholderShow(win);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-phone-wallpapers-'));
  const [dusk = ''] = await importAndGetIds(win, [
    await makeTestImage(win, join(dir, 'Placeholder dusk.png'), {
      width: 320,
      height: 180,
      color: '#5b2a86',
    }),
  ]);
  // Two wallpapers, made in the window: the placeholder backdrop and a dusk; none chosen.
  await win.evaluate(
    async (ids) => {
      const d = (globalThis as PageGlobals).drashti;
      for (const id of ids) {
        const added = await d.wallpapers.add([id], null);
        if (!added.ok) throw new Error(added.message);
      }
    },
    [show.pictureMediaId, dusk].filter((id) => id !== ''),
  );
  const { base } = await networkOn(win);
  const code = await pairingCode(win, 'remote', 'Placeholder phone');
  const phone = await device('webkit');
  const p = phone.page;
  try {
    await p.setViewportSize({ width: 375, height: 812 });
    await pairByQr(p, base, code, '/remote');
    await expect(p.getByTestId('connection')).toHaveText('Connected');
    // The phone's own requests, with the token its page keeps; the wallpapers as the window has them stay the same.
    const fromPhone = { win, page: p };
    const desk = () => view(win);

    // Listed: in the window's Wallpapers panel (in the Wallpaper row's picker since alpha.29); refused to the phone (it
    // was under the phone's playlist).
    await expectPhoneRefuses(fromPhone, 'GET', '/api/v1/wallpapers', undefined, 'media', desk);
    await openPicker(win);
    await expect(picker(win).getByTestId('wallpapers').getByTestId('wallpaper-tile')).toHaveCount(2);
    await expect(tile(win, 'Placeholder dusk')).toHaveAttribute('aria-pressed', 'false');
    const duskId = (await view(win)).wallpapers.find((w) => w.name === 'Placeholder dusk')?.id ?? '';
    expect(duskId).not.toBe('');

    // Moved to the window (was the phone's tap): one click chooses it. The phone's choice is refused.
    await expectPhoneRefuses(
      fromPhone,
      'POST',
      '/api/v1/wallpapers/choose',
      { wallpaperId: duskId },
      'media',
      desk,
    );
    await tile(win, 'Placeholder dusk').click();
    await expect.poll(async () => (await view(win)).chosenId).not.toBeNull();
    const now = await view(win);
    expect(now.wallpapers.find((w) => w.id === now.chosenId)?.name).toBe('Placeholder dusk');
    // The choice shuts the picker (alpha.29); opened again, the dusk's tile is the chosen one.
    await expect(picker(win)).toHaveCount(0);
    await openPicker(win);
    await expect(tile(win, 'Placeholder dusk')).toHaveAttribute('aria-pressed', 'true');
    // Another chosen (through the window's bridge): the dusk's tile follows.
    await win.evaluate(async () => {
      const d = (globalThis as PageGlobals).drashti;
      const other = (await d.wallpapers.view()).wallpapers.find((w) => w.name !== 'Placeholder dusk');
      if (other) await d.wallpapers.choose(other.id);
    });
    await expect(tile(win, 'Placeholder dusk')).toHaveAttribute('aria-pressed', 'false');
    // Moved to the window (was the phone's tap on the chosen one): a click on the chosen one chooses none (black).
    // The phone's "none" is refused, the other still chosen.
    await expectPhoneRefuses(
      fromPhone,
      'POST',
      '/api/v1/wallpapers/choose',
      { wallpaperId: null },
      'media',
      desk,
    );
    await picker(win)
      .getByTestId('wallpapers')
      .locator('[data-testid="wallpaper-tile"][aria-pressed="true"]')
      .click();
    await expect.poll(async () => (await view(win)).chosenId).toBeNull();
    // Choosing none shuts the picker too (alpha.29); the rest is done in it, opened again.
    await expect(picker(win)).toHaveCount(0);
    await openPicker(win);
    // Nothing serious for a screen reader, where the wallpapers now are.
    await expectNoSeriousA11yIssues(
      win,
      'the wallpapers in the operator window',
      '[data-testid="wallpapers"]',
    );

    // Moved to the window (was the phone's long press): Rename…, through the tile's right-click menu. The phone's
    // rename is refused.
    await expectPhoneRefuses(
      fromPhone,
      'POST',
      `/api/v1/wallpapers/${duskId}/rename`,
      { name: 'Placeholder evening sky' },
      'media',
      desk,
    );
    await tile(win, 'Placeholder dusk').click({ button: 'right' });
    await win.getByRole('menu').getByRole('menuitem', { name: 'Rename…' }).click();
    await win.getByTestId('rename-field').fill('Placeholder evening sky');
    await win.getByTestId('rename-save').click();
    await expect(tile(win, 'Placeholder evening sky')).toBeVisible();
    await expect
      .poll(async () => (await view(win)).wallpapers.map((w) => w.name).sort())
      .toContain('Placeholder evening sky');
    // Moved to the window: Delete (not chosen: at once), and Undo brings it back. The phone's delete and its Undo
    // are refused.
    await expectPhoneRefuses(
      fromPhone,
      'POST',
      `/api/v1/wallpapers/${duskId}/delete`,
      undefined,
      'media',
      desk,
    );
    await tile(win, 'Placeholder evening sky').click({ button: 'right' });
    await win.getByRole('menu').getByRole('menuitem', { name: 'Delete…' }).click();
    await expect(tile(win, 'Placeholder evening sky')).toHaveCount(0);
    await expect.poll(async () => (await view(win)).wallpapers.length).toBe(1);
    await expectPhoneRefuses(
      fromPhone,
      'POST',
      `/api/v1/wallpapers/${duskId}/restore`,
      undefined,
      'media',
      desk,
    );
    // The Undo line is the left column's foot, under the open picker (alpha.29): the picker shut first, opened after.
    await shutPicker(win);
    await win.getByTestId('undo-removal').getByRole('button', { name: /Undo/u }).click();
    await openPicker(win);
    await expect(tile(win, 'Placeholder evening sky')).toBeVisible();
    await expect.poll(async () => (await view(win)).wallpapers.length).toBe(2);
  } finally {
    await phone.close();
    await app.close();
  }
});
