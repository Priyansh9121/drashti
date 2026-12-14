import { test } from '@playwright/test';
import { LAYOUTS, type Layout } from '../../src/shared/appearance/appearances';
import { CI_WINDOW } from './window-size';

/*
 * The fit specs in each Layout (alpha.28 UI pass; reports/ui29/build/P0-contract.md §7). In the normal suite every case
 * of operator-fit and a28-ui-frame runs in Saral, under the title it always had; and each case at CI's own window,
 * 1024 × 645, the tightest, runs again in Ek and in Rekha (the lead's ruling, 12 Dec 2026). For a whole local sweep in
 * one Layout, give the run DRASHTI_E2E_LAYOUT=ek (or rekha): layoutsAt selects that Layout at every window, so the
 * case's title, assertions and app agree. Each case says its Layout first (inLayout): an annotation launchApp turns
 * into DRASHTI_E2E_LAYOUT, a switch for the tests only, never honoured packaged (switches.ts). Specs without layout
 * parameters (fit-sweep.spec.ts too) inherit the run's switch as before. An unknown Layout is ignored, as in the app.
 */

/** The Layouts a case runs in at CI's own window: every one, Saral first. */
export const FIT_LAYOUTS: readonly Layout[] = LAYOUTS;
/** Elsewhere, Saral in the normal suite. */
const RUNS_OWN: readonly Layout[] = ['saral'];

/** A local sweep's Layout at every window; otherwise all three at CI's 1024 × 645, else Saral. */
export const layoutsAt = (size: { readonly width: number; readonly height: number }): readonly Layout[] => {
  const forced = LAYOUTS.find((layout) => layout === process.env['DRASHTI_E2E_LAYOUT']);
  if (forced !== undefined) return [forced];
  return size.width === CI_WINDOW.width && size.height === CI_WINDOW.height ? FIT_LAYOUTS : RUNS_OWN;
};

const NAMES: Readonly<Record<Layout, string>> = { saral: 'Saral', ek: 'Ek', rekha: 'Rekha' };

/** The annotation a test names its Layout by (inLayout), which launchApp reads (layoutSwitch). */
const LAYOUT_ANNOTATION = 'drashti-layout';

/**
 * Said first in a test that runs in a Layout: every Drashti it starts from then on starts in it (launchApp). Saral
 * needs no annotation: layoutsAt selects it only when the run's switch is absent, unknown or Saral itself.
 */
export function inLayout(layout: Layout): void {
  if (layout !== 'saral') test.info().annotations.push({ type: LAYOUT_ANNOTATION, description: layout });
}

/** The end of a test's title in a Layout: none in Saral, so its title is the one it always had. */
export const inLayoutTitle = (layout: Layout): string => (layout === 'saral' ? '' : ` (in ${NAMES[layout]})`);

/** Each item with each Layout its case runs in at its window (layoutsAt), the items' own order kept: [item, Layout]. */
export const withEachLayout = <T>(
  items: readonly T[],
  windowOf: (item: T) => { readonly width: number; readonly height: number },
): (readonly [T, Layout])[] =>
  items.flatMap((item) => layoutsAt(windowOf(item)).map((layout) => [item, layout] as const));

/** The switch for the Layout a test's annotation names, or none (the run's own environment then stands). */
export function layoutSwitch(annotations: readonly { type: string; description?: string }[]): {
  DRASHTI_E2E_LAYOUT?: string;
} {
  const layout = annotations.find((a) => a.type === LAYOUT_ANNOTATION)?.description;
  return layout === undefined ? {} : { DRASHTI_E2E_LAYOUT: layout };
}
