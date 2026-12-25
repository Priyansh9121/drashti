import type { DrashtiBridge } from '../../../shared/bridge/bridge';
import {
  BUILT_IN_PIP_LAYOUTS,
  DEFAULT_PIP_LAYOUT_ID,
  type PipLayout,
  pipLayoutSchema,
} from '../../../shared/pip/pip-layouts';

/*
 * The Picture in Picture window's ONE seam to P10's layouts (alpha.28). a28-ui-pipl owns the model
 * (shared/pip/pip-layouts.ts), the engine's layoutId and the editor; its API is at the top of
 * reports/ui29/HANDOVER-pipl.md. Joined (the pip/pipl join): the built-ins are P10's, and this page's bridge has P10's
 * four methods (window.drashti.pip: layouts, chooseLayout, openLayoutEditor, onLayoutsChanged; shared/bridge/ipc-policy.ts
 * PAGE_METHODS.pip, answered by main/pip/pip-layouts-ipc.ts). With them absent the window offers the classic box alone
 * and nothing to edit.
 */

/** What the window needs of a layout: its id and its name (P10's PipLayout has its background and boxes too). */
export interface PipLayoutOption {
  readonly id: string;
  readonly name: string;
}

/** P10's PipLayoutsState, as far as the window reads it: the operator's own layouts and the chosen one. */
export interface PipLayoutsSeenState {
  readonly own: readonly PipLayoutOption[];
  readonly chosenId: string;
}

/** P10's four methods on this page's bridge (HANDOVER-pipl.md, "The bridge"). */
export type PipLayoutsBridge = Pick<
  DrashtiBridge['pip'],
  'layouts' | 'chooseLayout' | 'openLayoutEditor' | 'onLayoutsChanged'
>;

/** The classic box at its place (P10's 'slides-big', DEFAULT_PIP_LAYOUT_ID): the engine's box with no layout. */
export const CLASSIC_PIP_LAYOUT_ID = DEFAULT_PIP_LAYOUT_ID;

/** P10's three built-ins, by id and name, in its order (its BUILT_IN_PIP_LAYOUTS). */
export const BUILT_IN_LAYOUT_OPTIONS: readonly PipLayoutOption[] = BUILT_IN_PIP_LAYOUTS.map(
  ({ id, name }) => ({
    id,
    name,
  }),
);

/** What the window's picker shows: the layouts to choose from, the chosen one, and whether Edit layouts… can open. */
export interface PipLayoutsView {
  readonly options: readonly PipLayoutOption[];
  readonly chosenId: string;
  readonly canEdit: boolean;
  /** Each layout's whole shape, for the preview: the built-ins, then his own as P10 sent them (checked whole). */
  readonly layouts: readonly PipLayout[];
}

/** No layouts on this page (or not read yet): the classic box alone, chosen, nothing to edit. */
export const CLASSIC_ONLY: PipLayoutsView = {
  options: BUILT_IN_LAYOUT_OPTIONS.slice(0, 1),
  chosenId: CLASSIC_PIP_LAYOUT_ID,
  canEdit: false,
  layouts: BUILT_IN_PIP_LAYOUTS.slice(0, 1),
};

/** P10's methods on the page's bridge, when all four are there; else null. */
export function layoutsBridge(pip: unknown): PipLayoutsBridge | null {
  if (pip === null || typeof pip !== 'object') return null;
  const has = pip as Partial<Record<keyof PipLayoutsBridge, unknown>>;
  return typeof has.layouts === 'function' &&
    typeof has.chooseLayout === 'function' &&
    typeof has.openLayoutEditor === 'function' &&
    typeof has.onLayoutsChanged === 'function'
    ? (pip as PipLayoutsBridge)
    : null;
}

/** The picker's view of P10's state: the built-ins, then the operator's own (no built-in twice), the chosen one. */
export function layoutsView(state: PipLayoutsSeenState): PipLayoutsView {
  const builtIn = new Set(BUILT_IN_LAYOUT_OPTIONS.map((o) => o.id));
  const options = [
    ...BUILT_IN_LAYOUT_OPTIONS,
    ...state.own.filter((o) => !builtIn.has(o.id)).map(({ id, name }) => ({ id, name })),
  ];
  const own = state.own.flatMap((o) => {
    const whole = pipLayoutSchema.safeParse(o);
    return whole.success && !builtIn.has(whole.data.id) ? [whole.data] : [];
  });
  return {
    options,
    chosenId: options.some((o) => o.id === state.chosenId) ? state.chosenId : CLASSIC_PIP_LAYOUT_ID,
    canEdit: true,
    layouts: [...BUILT_IN_PIP_LAYOUTS, ...own],
  };
}

/**
 * The layout the screens will draw the next box in (the preview with nothing up): the chosen one's shape; none for
 * Slides big, the classic box at its place.
 */
export function chosenShape(view: PipLayoutsView): PipLayout | undefined {
  if (view.chosenId === CLASSIC_PIP_LAYOUT_ID) return undefined;
  return view.layouts.find((l) => l.id === view.chosenId);
}

/** The corners and sizes are the classic box's alone: every other layout places its boxes itself (P10). */
export const showsPlace = (layoutId: string): boolean => layoutId === CLASSIC_PIP_LAYOUT_ID;
