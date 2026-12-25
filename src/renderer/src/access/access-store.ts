import { create } from 'zustand';
import type { AccessView } from '../../../shared/access/access';
import { tokenTaken } from './lock-steps';

/*
 * Access by Gmail (Session 54), as a window shows it: the main process's view, kept up to date. The main process
 * decides everything; a window only shows the view and asks it to act.
 */

export const useAccess = create<{
  view: AccessView | null;
  /** When the view came, on the window's own monotonic clock (performance.now()): what the line counts down from. */
  toldAt: number;
  /** The token just typed was taken (lock-steps.ts). */
  taken: boolean;
}>(() => ({ view: null, toldAt: 0, taken: false }));

const told = (view: AccessView) => {
  useAccess.setState((was) => ({
    view,
    toldAt: performance.now(),
    taken: tokenTaken(was.view, view, was.taken),
  }));
};

let connected = false;

/** Follow the view from now on (once a page). */
export function connectAccess(): void {
  if (connected) return;
  connected = true;
  window.drashti.access.onChanged(told);
  void window.drashti.access.view().then((view) => {
    // A change heard meanwhile is newer.
    if (useAccess.getState().view === null) told(view);
  });
}

/** Ask the main process to act; the view it answers is shown. */
export async function act(run: () => Promise<AccessView>): Promise<void> {
  try {
    told(await run());
  } catch {
    // Refused (Drashti stopped meanwhile): the view it sends says so.
  }
}
