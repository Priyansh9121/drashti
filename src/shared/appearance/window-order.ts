import { APPEARANCE_FAMILIES, familyOf, OWN_FAMILY, type Appearance } from './appearances';
import { CORE_DISPLAY_GROUP } from './combination-manifest';

/**
 * The appearances in the Appearance window's order (alpha.29), so View › Appearance lists them as the window does:
 * each family once, its sets together in the list's order (AppearanceDialog.tsx). With a catalogue, its ten defaults
 * first under Default, then each family in the order of its first set, then one's own. Without one (the built-in
 * list), the families in APPEARANCE_FAMILIES' order, then one's own. A family the window doesn't name still comes,
 * before one's own, so none is left out.
 *
 * The window's Favourites are the window's own: the menu has no stars, so a starred set stays in its family there.
 */
export function inWindowOrder(list: readonly Appearance[]): Appearance[] {
  const families = [...new Set(list.map(familyOf))];
  const named: readonly string[] = families.includes(CORE_DISPLAY_GROUP)
    ? [CORE_DISPLAY_GROUP]
    : APPEARANCE_FAMILIES;
  const order = [
    ...named,
    ...families.filter((family) => !named.includes(family) && family !== OWN_FAMILY),
    OWN_FAMILY,
  ];
  return order.flatMap((family) => list.filter((a) => familyOf(a) === family));
}
