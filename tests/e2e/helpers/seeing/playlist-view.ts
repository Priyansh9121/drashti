import type { Locator } from '@playwright/test';
import { expect } from '@playwright/test';

/*
 * View, as an operator works it (J1, the owner's "Compact icons, same row", 8 Dec 2026): one icon button in the open
 * playlist's header and a presentation's slides' heading, its menu holding List, Thumbnail grid and Large preview cards
 * and, for the grid and cards, the preview sizes, each a radio choice. Until then a "View" list ("Playlist layout") and
 * a Preview size slider ("Playlist preview size"); these read what those read, each as strictly.
 */

const LAYOUT_NAMES = { list: 'List', grid: 'Thumbnail grid', cards: 'Large preview cards' } as const;
const SIZE_NAMES = { 160: 'Small', 208: 'Medium', 256: 'Large', 320: 'Extra large' } as const;
export type ViewLayout = keyof typeof LAYOUT_NAMES;
export type PreviewWidth = keyof typeof SIZE_NAMES;

/** The View button in `scope` (the open playlist, or the slides). */
export const viewButton = (scope: Locator): Locator => scope.getByTestId('playlist-view');

/** View's menu, opened by a click on its button as an operator's. */
async function openViewMenu(scope: Locator): Promise<Locator> {
  const button = viewButton(scope);
  await expect(button).toHaveAttribute('aria-expanded', 'false');
  await button.click();
  const menu = scope.page().getByRole('menu', { name: 'View', exact: true });
  await expect(menu).toBeVisible();
  await expect(button).toHaveAttribute('aria-expanded', 'true');
  return menu;
}

/** Closed again by Esc, nothing chosen. */
async function closeViewMenu(scope: Locator, menu: Locator): Promise<void> {
  await scope.page().keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
}

/** A view chosen from View's menu (the earlier list's selectOption). */
export async function chooseView(scope: Locator, layout: ViewLayout): Promise<void> {
  const menu = await openViewMenu(scope);
  await menu.getByRole('menuitemradio', { name: LAYOUT_NAMES[layout], exact: true }).click();
  await expect(menu).toHaveCount(0);
}

/** A preview size chosen from View's menu (the earlier slider's fill). */
export async function choosePreviewSize(scope: Locator, width: PreviewWidth): Promise<void> {
  const menu = await openViewMenu(scope);
  await menu.getByRole('menuitemradio', { name: `Preview size: ${SIZE_NAMES[width]}`, exact: true }).click();
  await expect(menu).toHaveCount(0);
}

/** The view in use (the earlier list's value): the button's name says it, and its menu ticks it alone. */
export async function expectView(scope: Locator, layout: ViewLayout): Promise<void> {
  await expect(viewButton(scope)).toHaveAccessibleName(
    new RegExp(`^View: ${LAYOUT_NAMES[layout]}(?:,|$)`, 'u'),
  );
  const menu = await openViewMenu(scope);
  for (const [each, name] of Object.entries(LAYOUT_NAMES))
    await expect(menu.getByRole('menuitemradio', { name, exact: true })).toHaveAttribute(
      'aria-checked',
      String(each === layout),
    );
  await closeViewMenu(scope, menu);
}

/**
 * The preview size in use (the earlier slider's value): its menu ticks it alone, and the previews in `scope` take that
 * width.
 */
export async function expectPreviewSize(scope: Locator, width: PreviewWidth): Promise<void> {
  const menu = await openViewMenu(scope);
  for (const [each, name] of Object.entries(SIZE_NAMES))
    await expect(
      menu.getByRole('menuitemradio', { name: `Preview size: ${name}`, exact: true }),
    ).toHaveAttribute('aria-checked', String(Number(each) === width));
  await closeViewMenu(scope, menu);
  await expect
    .poll(() =>
      scope.evaluate((el) => (el as HTMLElement).style.getPropertyValue('--playlist-preview-width')),
    )
    .toBe(`${String(width)}px`);
}

/** No preview size offered (List: the earlier slider was not there). */
export async function expectNoPreviewSizes(scope: Locator): Promise<void> {
  const menu = await openViewMenu(scope);
  await expect(menu.getByRole('menuitemradio', { name: /^Preview size/u })).toHaveCount(0);
  await closeViewMenu(scope, menu);
}
