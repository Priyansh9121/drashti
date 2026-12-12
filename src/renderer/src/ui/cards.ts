import { cx } from './cx';

/*
 * One inset card (alpha.28 UI pass, P6; reports/ui29/audit/tools.md X2): "a group of settings in a box" inside a dialog
 * or a panel was drawn at five radii, some filled and some not, two with a card's shadow. Now one box, at the look's
 * own corner, and one for a list whose rows are ruled. Each is marked for the Layouts' sheets (Rekha draws them as
 * ruled groups). Spread onto the element: `<div {...insetCard('space-y-2')}>`.
 */

export const INSET_CARD = 'rounded-lg border border-line bg-panel-2 p-3';
export const LIST_CARD = 'divide-y divide-line rounded-lg border border-line bg-panel-2';

export function insetCard(className?: string): { className: string; 'data-inset-card': '' } {
  return { className: cx(INSET_CARD, className), 'data-inset-card': '' };
}

export function listCard(className?: string): { className: string; 'data-list-card': '' } {
  return { className: cx(LIST_CARD, className), 'data-list-card': '' };
}
