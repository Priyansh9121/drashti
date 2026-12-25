import { ACTIVE_APPEARANCES, DEFAULT_LIGHT, DEFAULT_DARK } from '../helpers/seeing/approved-appearance-axis';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { familyOf, FOLLOW } from '../../../src/shared/appearance/colours/appearances';
import { APPROVED_COLOURS_30 } from '../../../src/shared/appearance/colours/approved-look';
import { expectNoSeriousA11yIssues, settled } from '../helpers/a11y';
import {
  chooseMenuItem,
  launchApp,
  OWN_APPEARANCE,
  operatorPage,
  operatorReady,
  relaunchApp,
} from '../helpers/helpers';
import { COLOUR_GROUPS as FAMILIES } from '../../../src/shared/appearance/colours/colour-count.fixture';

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
const CATALOGUE = ACTIVE_APPEARANCES;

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
  await search.fill('shiny');
  await expect(choices(win)).toHaveCount(
    CATALOGUE.filter((a) => `${a.name} ${familyOf(a)}`.toLowerCase().includes('shiny')).length,
  );
  await search.fill('Royal blue');
  const named = CATALOGUE.filter((a) => a.name.includes('Royal blue'));
  await expect(choices(win)).toHaveCount(named.length);
  for (const a of named) await expect(sheet(win).locator(`[data-choice="${a.id}"]`)).toBeVisible();
  await search.fill('no such look');
  await expect(choices(win)).toHaveCount(0);
  await expect(sheet(win).getByText('No appearance is called that.')).toBeVisible();
  await search.fill('');
  await expect(choices(win)).toHaveCount(CATALOGUE.length + 1);
  await app.close();
});

test('Made for a purpose: each card says its use, a word of the use finds it, and the chosen one is the window at once', async () => {
  const { app } = await launchApp(OWN_APPEARANCE);
  const win = await operatorPage(app);
  await win.setViewportSize({ width: 1440, height: 900 });
  await operatorReady(win);
  await openWindow(win, app);
  const made = APPROVED_COLOURS_30.flatMap((c) =>
    c.group === 'Made for a purpose' && 'use' in c
      ? [{ id: c.id, name: c.name, use: c.use ?? '', t: c.t }]
      : [],
  );
  expect(made).toHaveLength(8);
  const search = sheet(win).getByRole('searchbox', { name: 'Find an appearance' });
  for (const { id, name, use, t } of made) {
    await search.fill(use);
    await expect(choices(win)).toHaveCount(1);
    const card = sheet(win).locator(`[data-choice="${id}"]`);
    await expect(card).toContainText(name);
    await expect(card).toContainText(use);
    await card.click();
    await expect(card).toHaveAttribute('aria-checked', 'true');
    const html = win.locator('html');
    await expect(html).toHaveAttribute('data-appearance', id);
    await expect(html).toHaveAttribute('data-material', 'glass');
    // Keys of another tone than the window's have words of their own.
    await expect(html).toHaveAttribute('data-key-tone', t.kt === t.tx ? 'window' : 'own');
    await expect
      .poll(() => html.evaluate((el) => getComputedStyle(el).getPropertyValue('--console-bg').trim()), {
        message: id,
      })
      .toBe(t.bg);
  }
  await app.close();
});

test('favourites: the chosen one starred, shown first after the ten defaults, kept over a restart and unstarred', async () => {
  // A choice kept over a restart gives its own switch (ci.yml's job in Black starts every other test in Black).
  const STARRED = 's55';
  const first = await launchApp(OWN_APPEARANCE);
  let win = await operatorPage(first.app);
  await operatorReady(win);
  await openWindow(win, first.app);
  await sheet(win).locator(`[data-choice="${STARRED}"]`).click();
  await expect(sheet(win).locator(`[data-choice="${STARRED}"]`)).toHaveAttribute('aria-checked', 'true');
  const star = sheet(win).getByTestId('appearance-favourite');
  await expect(star).toHaveAttribute('aria-pressed', 'false');
  await expect(star).toHaveAccessibleName('Favourite: Royal blue and liquid gold');
  await star.click();
  await expect(star).toHaveAttribute('aria-pressed', 'true');
  await expect(family(win, 'Favourites').locator(`[data-choice="${STARRED}"]`)).toBeVisible();
  const order = await sheet(win)
    .locator('[data-testid="appearance-family"]')
    .evaluateAll((els) => els.map((el) => el.getAttribute('data-family')));
  expect(order[0]).toBe('Favourites');
  expect(order.slice(1)).toEqual(FAMILIES);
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
 * Moving, kept per computer: On at first. Its words say what the shown colour moves, or that it is still (alpha.31's
 * shiny colours move, the owner's "rich movable colours", 23 Dec 2026; the two simple ones do not); Off and On are said
 * on <html> at once. What moves, and what holds it, is appearance-moving.spec.ts's.
 */
test('Moving: On / Off says what the shown colour moves, or that it is still, and Off and On are said at once; the keyboard and axe, dark and light', async () => {
  const { app } = await launchApp(OWN_APPEARANCE);
  const win = await operatorPage(app);
  await win.setViewportSize({ width: 1024, height: 645 });
  await operatorReady(win);
  // Follow the computer shows the first dark colour on a dark computer and the first light one on a light one.
  const shown = (await app.evaluate(({ nativeTheme }) => nativeTheme.shouldUseDarkColors))
    ? DEFAULT_DARK
    : DEFAULT_LIGHT;
  await openWindow(win, app);
  const moving = sheet(win).getByRole('switch', { name: 'Moving' });
  await expect(moving).toHaveAttribute('aria-checked', 'true');
  const words = sheet(win).getByTestId('appearance-moving-words');
  const says = (a: typeof shown) =>
    a.moving ? `${a.name} moves: ${a.moving.words}.` : `${a.name} is still.`;
  await expect(words).toContainText(says(shown));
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
  // A simple colour says it is still.
  for (const still of CATALOGUE.filter((a) => !a.moving)) {
    await sheet(win).locator(`[data-choice="${still.id}"]`).click();
    await expect(words).toContainText(says(still));
  }
  // However long its words are, the cards under them keep their place: moved, they were scrolled back under the pointer,
  // and any scroll ends the bar's sweep (D-02).
  const cards = sheet(win).getByTestId('appearance-choices');
  const places: Record<string, number> = {};
  for (const kinds of new Set(CATALOGUE.map((a) => a.moving?.kinds.join(' ') ?? ''))) {
    const one = CATALOGUE.filter((a) => (a.moving?.kinds.join(' ') ?? '') === kinds).sort(
      (a, b) => b.name.length - a.name.length,
    )[0];
    if (!one) continue;
    await sheet(win).locator(`[data-choice="${one.id}"]`).click();
    await expect(words).toContainText(says(one));
    places[one.name] = await cards.evaluate((el) => (el as HTMLElement).offsetTop);
  }
  expect(new Set(Object.values(places)).size, JSON.stringify(places)).toBe(1);
  // axe in a dark appearance and in a light one ("both modes").
  for (const id of [DEFAULT_DARK.id, DEFAULT_LIGHT.id]) {
    await sheet(win).locator(`[data-choice="${id}"]`).click();
    await expect(win.locator('html')).toHaveAttribute('data-appearance', id);
    await expectNoSeriousA11yIssues(win, `the Appearance window in ${id}`);
  }
  await app.close();
});
