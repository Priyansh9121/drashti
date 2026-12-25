import { familyOf, OWN_FAMILY, type Appearance } from '../colours/appearances';
import { CORE_DISPLAY_GROUP } from '../combinations/combination-manifest';

/**
 * The appearances in the Appearance window's order (alpha.29), so View › Appearance lists them as the window does:
 * each family once, its sets together in the list's order (AppearanceDialog.tsx). With a catalogue, its ten defaults
 * first under Default, then each family in the order of its first set, then one's own, so none is left out.
 *
 * The window's Favourites are the window's own: the menu has no stars, so a starred set stays in its family there.
 */
export function inWindowOrder(list: readonly Appearance[]): Appearance[] {
  const families = [...new Set(list.map(familyOf))];
  const order = [
    CORE_DISPLAY_GROUP,
    ...families.filter((family) => family !== CORE_DISPLAY_GROUP && family !== OWN_FAMILY),
    OWN_FAMILY,
  ];
  return order.flatMap((family) => list.filter((a) => familyOf(a) === family));
}
