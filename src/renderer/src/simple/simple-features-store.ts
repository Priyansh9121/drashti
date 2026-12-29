import { createContext, useContext } from 'react';
import { create } from 'zustand';
import type { SimpleFeature } from '../../../shared/controls/simple-features';
import { atOnce } from '../library/undo/at-once';
import { useMode } from '../operator/top-bar/mode-store';

/*
 * Simple Mode Features in the window (alpha.22, shared/controls/simple-features.ts): which of Pro Mode's tools Simple Mode has,
 * as the main process says (read once, then told as it changes), and whether Edit › Simple Mode Features…'s window is
 * open. Simple Mode shows each chosen tool's section (simple/SimpleFeatureSections.tsx) inside OperateOnly, where each
 * section leaves out what sets it up: that stays Pro Mode's, as Simple Mode's lock in the main process keeps it. Picture
 * in Picture has no section: its own window leaves that out itself, by the mode (pip/pip-window-store.ts `simple`).
 */

export const useSimpleFeatures = create<{ chosen: readonly SimpleFeature[]; open: boolean }>(() => ({
  chosen: [],
  open: false,
}));

const beforeChosenListeners = new Set<(chosen: readonly SimpleFeature[]) => void>();

/** Recover a disappearing tool's focus before any chosen-feature subscriber can remove its root. */
export function beforeChosenChange(listener: (chosen: readonly SimpleFeature[]) => void): () => void {
  beforeChosenListeners.add(listener);
  return () => {
    beforeChosenListeners.delete(listener);
  };
}

/** The renderer publishes only after its mounted disclosure owner has prepared the new eligibility. */
export function commitChosen(chosen: readonly SimpleFeature[]): void {
  for (const listener of [...beforeChosenListeners]) listener(chosen);
  useSimpleFeatures.setState({ chosen });
}

/** The tools as Main has them, and laid over them a switch on its way there. */
const tools = atOnce<readonly SimpleFeature[]>(() => useSimpleFeatures.getState().chosen, commitChosen);

/** One tool's switch, shown at once; `refused` says why it went back. */
export async function chooseFeature(
  feature: SimpleFeature,
  on: boolean,
  refused: (why: string | null) => void,
): Promise<void> {
  const { answer } = tools.change(
    (chosen) => [...chosen.filter((f) => f !== feature), ...(on ? [feature] : [])],
    () => window.drashti.app.setSimpleFeature(feature, on),
    { refused },
  );
  const result = await answer;
  if (!result.ok) return;
  refused(null);
  tools.told(result.chosen);
}

let connected = false;

/** Read the tools once and follow their changes, and open the window when the menu asks (once per window). */
export function connectSimpleFeatures(): void {
  if (connected) return;
  connected = true;
  // A change told before the first read is answered is newer than that answer.
  let told = false;
  window.drashti.app.onSimpleFeaturesChanged((chosen) => {
    told = true;
    tools.told(chosen);
  });
  window.drashti.app.onShowSimpleFeatures(() => {
    useSimpleFeatures.setState({ open: true });
  });
  // Its window is Pro Mode's: gone as Simple Mode comes, never back by itself after.
  window.drashti.app.onModeChanged((mode) => {
    if (mode === 'simple') useSimpleFeatures.setState({ open: false });
  });
  void window.drashti.app.simpleFeatures().then(
    (chosen) => {
      if (!told) tools.told(chosen);
    },
    () => undefined,
  );
}

export function closeSimpleFeatures(): void {
  useSimpleFeatures.setState({ open: false });
}

/**
 * Inside Simple Mode's sections of Pro Mode's tools: true. A section reads it (useOperateOnly) and leaves out what sets
 * its tool up (making, changing, deleting, pinning, choosing a layout), keeping what runs the show.
 */
export const OperateOnly = createContext(false);

export const useOperateOnly = (): boolean => useContext(OperateOnly);

/** Whether a tool's Pro Mode parts are this mode's: in Pro Mode, or in Simple Mode while the tool is chosen. */
export function useToolHere(feature: SimpleFeature): boolean {
  const pro = useMode((s) => s.mode !== 'simple');
  const chosen = useSimpleFeatures((s) => s.chosen.includes(feature));
  return pro || chosen;
}

/** The same, as it is now, outside a component (a chat popup's click). */
export function toolHereNow(feature: SimpleFeature): boolean {
  return useMode.getState().mode !== 'simple' || useSimpleFeatures.getState().chosen.includes(feature);
}
