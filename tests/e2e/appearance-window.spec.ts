import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { familyOf, FOLLOW } from '../../src/shared/appearance/appearances';
import consoleCatalogue from '../../src/shared/appearance/catalogues/console.json';
import { combinationAppearance } from '../../src/shared/appearance/combination-appearance';
import { CORE_DISPLAY_GROUP } from '../../src/shared/appearance/combination-manifest';
import { parseDraftCatalogue } from '../../src/shared/appearance/draft-combination-schema';
import { expectNoSeriousA11yIssues, settled } from './a11y';
import {
  chooseMenuItem,
  launchApp,
  OWN_APPEARANCE,
  operatorPage,
  operatorReady,
  relaunchApp,
} from './helpers';

/*
 * The Appearance window (Session 60, the owner's Q60-36 (4) and Q60-45: 64 appearances): every one in its family,
 * found by a word of its name or its family, favourites first (kept on this computer), and Moving: On / Off with what
 * the chosen one moves in words. One Tab stop for the choices, the arrows move the choice; it fits CI's 1024 × 645
 * operator window, and axe passes in a dark and a light appearance. Placeholder content only.
 *
 * alpha.29 (CHANGES-29 Colour §1–2: the old appearances are gone; each layout has its own colour sets with the same ten
 * defaults): the window lists the Console arrangement's catalogue (bc490edcf, 24ea55095), the ten defaults first under
 * Default, then Favourites, then the catalogue's families in its order (HANDOVER-codex-ui29-layout-core.md:1601).
 */

/** What the window lists in Console, the first-run arrangement (68105b6ba): its catalogue, as the app presents it. */
const CATALOGUE = parseDraftCatalogue(consoleCatalogue).combinations.map(combinationAppearance);
/** The families in the window's order: the ten defaults, then the catalogue's own families as they come in it. */
const FAMILIES = [
  CORE_DISPLAY_GROUP,
  'Mandir',
  'Deep night',
  'Daylight',
  'Pastel',
  'Jewel',
  'Earth',
  'Festival',
  'Seasonal',
  'High contrast',
  'Monochrome accent',
] as const;

const sheet = (win: Page) => win.getByTestId('appearance-dialog');
const choices = (win: Page) => sheet(win).locator('[data-testid="appearance-choice"]:visible');
const family = (win: Page, name: string) =>
  sheet(win).locator(`[data-testid="appearance-family"][data-family="${name}"]`);

async function openWindow(win: Page, app: Parameters<typeof chooseMenuItem>[0]): Promise<void> {
  await chooseMenuItem(app, 'appearance-window');
  await expect(sheet(win)).toBeVisible();
}

test('every appearance in its family, in the window’s order; found by a word of its name or its family; fits 1024 × 645', async () => {
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await win.setViewportSize({ width: 1024, height: 645 });
  await operatorReady(win);
  await openWindow(win, app);
  // Follow the computer, then each family with its heading, in the window's order.
  const shown = await sheet(win)
    .locator('[data-testid="appearance-family"]')
    .evaluateAll((els) => els.map((el) => el.getAttribute('data-family')));
  expect(shown).toEqual([...FAMILIES]);
  for (const name of FAMILIES) {
    await expect(family(win, name).getByRole('heading', { name, exact: true })).toBeVisible();
    await expect(family(win, name).locator('[data-testid="appearance-choice"]')).toHaveCount(
      CATALOGUE.filter((a) => familyOf(a) === name).length,
    );
  }
  await expect(choices(win)).toHaveCount(CATALOGUE.length + 1);
  // It fits: nothing wider than the window, nothing below it but what scrolls inside the sheet. Measured once the sheet has
  // slid in (16 px from the right): part-way, its edge is still past the window's (the third mid-way CI, Black part 1).
  await settled(win);
  const box = await sheet(win).boundingBox();
  expect(box?.x ?? -1).toBeGreaterThanOrEqual(0);
  expect((box?.x ?? 0) + (box?.width ?? 2000)).toBeLessThanOrEqual(1024);
  expect((box?.y ?? 0) + (box?.height ?? 2000)).toBeLessThanOrEqual(645);
  expect(await win.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  // Found by a word of its name or of its family; nothing found says so in words.
  const search = sheet(win).getByRole('searchbox', { name: 'Find an appearance' });
  await search.fill('jewel');
  await expect(choices(win)).toHaveCount(CATALOGUE.filter((a) => familyOf(a) === 'Jewel').length);
  await search.fill('rangoli');
  await expect(choices(win)).toHaveCount(2);
  await expect(sheet(win).locator('[data-choice="console-festival-rangoli-evening"]')).toBeVisible();
  await expect(sheet(win).locator('[data-choice="console-festival-rangoli-window"]')).toBeVisible();
  await search.fill('no such look');
  await expect(choices(win)).toHaveCount(0);
  await expect(sheet(win).getByText('No appearance is called that.')).toBeVisible();
  await search.fill('');
  await expect(choices(win)).toHaveCount(CATALOGUE.length + 1);
  await app.close();
});

test('favourites: the chosen one starred, shown first after the ten defaults, kept over a restart and unstarred', async () => {
  // A choice kept over a restart gives its own switch (ci.yml's job in Black starts every other test in Black).
  // One of the catalogue's own (not one of the ten defaults, which keep their place under Default when starred).
  const STARRED = 'console-jewel-emerald-court';
  const first = await launchApp(OWN_APPEARANCE);
  let win = await operatorPage(first.app);
  await operatorReady(win);
  await openWindow(win, first.app);
  await sheet(win).locator(`[data-choice="${STARRED}"]`).click();
  await expect(sheet(win).locator(`[data-choice="${STARRED}"]`)).toHaveAttribute('aria-checked', 'true');
  const star = sheet(win).getByTestId('appearance-favourite');
  await expect(star).toHaveAttribute('aria-pressed', 'false');
  await expect(star).toHaveAccessibleName('Favourite: Emerald Court');
  await star.click();
  await expect(star).toHaveAttribute('aria-pressed', 'true');
  await expect(family(win, 'Favourites').locator(`[data-choice="${STARRED}"]`)).toBeVisible();
  const order = await sheet(win)
    .locator('[data-testid="appearance-family"]')
    .evaluateAll((els) => els.map((el) => el.getAttribute('data-family')));
  expect(order[0]).toBe(CORE_DISPLAY_GROUP);
  expect(order[1]).toBe('Favourites');
  await first.app.close();
  const again = await relaunchApp(first.userData, OWN_APPEARANCE);
  win = await operatorPage(again.app);
  await operatorReady(win);
  await openWindow(win, again.app);
  await expect(family(win, 'Favourites').locator(`[data-choice="${STARRED}"]`)).toBeVisible();
  await sheet(win).getByTestId('appearance-favourite').click();
  await expect(family(win, 'Favourites')).toHaveCount(0);
  await again.app.close();
});

/*
 * Moving (a lead-approved supersede, 16 Dec): no alpha.29 colour set moves, and alpha.28's Diwali is Follow the
 * computer now (CHANGES-29.md Colour §1, §4; cf6f14bd1 "Start Main with the twenty bundled colour catalogues",
 * bc490edcf "Prepare strict catalogue service mount": combinationAppearance has no `moving`; 59c653fd4 "Persist
 * arrangement choices": any old choice but Black or White is read as Follow). So "Diwali moves: … glow" and Off
 * stopping its glow are retired with the live looks (appearance-moving.spec.ts: a saved Diwali opens still). The switch
 * stays, kept per computer (CATALOGUE-MOUNT-API.md:25, "Moving … remain supported"): On at first, its words naming the
 * chosen one as still (AppearanceDialog.tsx MovingChoice), Off and On said on <html> at once. The keyboard and axe as
 * before, from Follow the computer, where Diwali starts now.
 */
test('Moving: On / Off says the chosen one is still, and Off and On are said at once; the keyboard and axe, dark and light', async () => {
  const { app } = await launchApp(OWN_APPEARANCE);
  const win = await operatorPage(app);
  await win.setViewportSize({ width: 1024, height: 645 });
  await operatorReady(win);
  // Follow the computer shows Black on a dark computer and White on a light one (CHANGES-29 Colour §3).
  const shown = (await app.evaluate(({ nativeTheme }) => nativeTheme.shouldUseDarkColors))
    ? 'Black'
    : 'White';
  await openWindow(win, app);
  const moving = sheet(win).getByRole('switch', { name: 'Moving' });
  await expect(moving).toHaveAttribute('aria-checked', 'true');
  await expect(sheet(win).getByTestId('appearance-moving-words')).toContainText(`${shown} is still.`);
  await moving.click();
  await expect(moving).toHaveAttribute('aria-checked', 'false');
  await expect(win.locator('html')).toHaveAttribute('data-moving', 'off');
  await moving.click();
  await expect(win.locator('html')).toHaveAttribute('data-moving', 'on');
  // One Tab stop for the choices: it lands on the chosen one, and the arrows move the choice.
  const chosen = sheet(win).locator('[data-testid="appearance-choice"][aria-checked="true"]');
  await chosen.focus();
  await expect(chosen).toHaveAttribute('data-choice', FOLLOW);
  await win.keyboard.press('ArrowRight');
  await expect(
    sheet(win).locator('[data-testid="appearance-choice"][aria-checked="true"]'),
  ).not.toHaveAttribute('data-choice', FOLLOW);
  await expect(sheet(win).locator('[data-testid="appearance-choice"][aria-checked="true"]')).toBeFocused();
  // axe in a dark appearance and in a light one ("both modes").
  for (const id of ['black', 'white']) {
    await sheet(win).locator(`[data-choice="${id}"]`).click();
    await expect(win.locator('html')).toHaveAttribute('data-appearance', id);
    await expectNoSeriousA11yIssues(win, `the Appearance window in ${id}`);
  }
  await app.close();
});
