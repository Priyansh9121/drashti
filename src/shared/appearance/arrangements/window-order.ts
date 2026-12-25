import { familyOf, OWN_FAMILY, type Appearance } from '../colours/appearances';

/**
 * The appearances in the Appearance window's order (alpha.29), so View › Appearance lists them as the window does:
 * each family once, its colours together in the list's order (AppearanceDialog.tsx), then one's own, so none is left out.
 *
 * The window's Favourites are the window's own: the menu has no stars, so a starred one stays in its family there.
 */
export function inWindowOrder(list: readonly Appearance[]): Appearance[] {
  const families = [...new Set(list.map(familyOf))].filter((family) => family !== OWN_FAMILY);
  return [...families, OWN_FAMILY].flatMap((family) => list.filter((a) => familyOf(a) === family));
}
