import type { Layout } from '../../../../src/shared/appearance/colours/appearances';
import { ACTIVE_LAYOUTS } from './approved-appearance-axis';

/*
 * The fit specs in each Layout (alpha.28 UI pass; reports/ui29/build/P0-contract.md §7). Since alpha.30 there is one,
 * Saral, so every case of operator-fit and a28-ui-frame runs in it once, under the title it always had.
 */

/** The Layouts a case runs in: Saral. */
export const FIT_LAYOUTS: readonly Layout[] = ACTIVE_LAYOUTS;
/** The same at every window. */
export const layoutsAt = (_size: { readonly width: number; readonly height: number }): readonly Layout[] =>
  FIT_LAYOUTS;

const NAMES: Readonly<Record<Layout, string>> = { saral: 'Saral', ek: 'Ek', rekha: 'Rekha' };

/** Said first in a test that runs in a Layout: refused for one there is no more. */
export function inLayout(layout: Layout): void {
  if (layout !== 'saral') throw new Error(`Retired runtime layout ${layout}; Console uses Saral density.`);
}

/** The end of a test's title in a Layout: none in Saral, so its title is the one it always had. */
export const inLayoutTitle = (layout: Layout): string => (layout === 'saral' ? '' : ` (in ${NAMES[layout]})`);

/** Each item with each Layout its case runs in at its window (layoutsAt), the items' own order kept: [item, Layout]. */
export const withEachLayout = <T>(
  items: readonly T[],
  windowOf: (item: T) => { readonly width: number; readonly height: number },
): (readonly [T, Layout])[] =>
  items.flatMap((item) => layoutsAt(windowOf(item)).map((layout) => [item, layout] as const));
