/*
 * The Picture in Picture window's ONE seam to P10's layouts (alpha.28). a28-ui-pipl owns the model
 * (shared/pip-layouts.ts), the engine's layoutId and the editor; its API is at the top of
 * reports/ui29/HANDOVER-pipl.md. Until the two branches join, this file holds a minimal local copy of what the window
 * needs of it: each layout's id and name, the chosen one, and P10's four methods on this page's bridge
 * (window.drashti.pip: layouts, chooseLayout, openLayoutEditor, onLayoutsChanged). With them absent (this branch alone)
 * the window offers the classic box alone and nothing to edit.
 *
 * FOR THE INTEGRATOR: import BUILT_IN_PIP_LAYOUTS, DEFAULT_PIP_LAYOUT_ID and PipLayoutsState from
 * shared/pip-layouts.ts in place of the copies below, add the four methods to PAGE_METHODS.pip (shared/ipc-policy.ts,
 * its test and the e2e bridge-keys test), and layoutsBridge then finds them.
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
export interface PipLayoutsBridge {
  layouts(): Promise<PipLayoutsSeenState>;
  chooseLayout(id: string): Promise<unknown>;
  openLayoutEditor(id?: string): Promise<void>;
  onLayoutsChanged(listener: (state: PipLayoutsSeenState) => void): () => void;
}

/** The classic box at its place (P10's 'slides-big', DEFAULT_PIP_LAYOUT_ID): the engine's box with no layout. */
export const CLASSIC_PIP_LAYOUT_ID = 'slides-big';

/** P10's three built-ins, by id and name, in its order (its BUILT_IN_PIP_LAYOUTS). */
export const BUILT_IN_LAYOUT_OPTIONS: readonly PipLayoutOption[] = [
  { id: CLASSIC_PIP_LAYOUT_ID, name: 'Slides big, speaker small' },
  { id: 'side-by-side', name: 'Side by side' },
  { id: 'speaker-big', name: 'Speaker big, slides small' },
];

/** What the window's picker shows: the layouts to choose from, the chosen one, and whether Edit layouts… can open. */
export interface PipLayoutsView {
  readonly options: readonly PipLayoutOption[];
  readonly chosenId: string;
  readonly canEdit: boolean;
}

/** No layouts on this page (or not read yet): the classic box alone, chosen, nothing to edit. */
export const CLASSIC_ONLY: PipLayoutsView = {
  options: BUILT_IN_LAYOUT_OPTIONS.slice(0, 1),
  chosenId: CLASSIC_PIP_LAYOUT_ID,
  canEdit: false,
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
  return {
    options,
    chosenId: options.some((o) => o.id === state.chosenId) ? state.chosenId : CLASSIC_PIP_LAYOUT_ID,
    canEdit: true,
  };
}

/** The corners and sizes are the classic box's alone: every other layout places its boxes itself (P10). */
export const showsPlace = (layoutId: string): boolean => layoutId === CLASSIC_PIP_LAYOUT_ID;
