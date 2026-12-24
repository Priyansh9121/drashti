import { create } from 'zustand';
import {
  arrangementOrDefault,
  type ArrangementId,
  type ArrangementSelection,
} from '../../../shared/appearance/arrangements';
import { arrangementChoiceCommand } from '../../../shared/appearance/combination-selection';
import type {
  AppearanceView,
  InterfaceMotion,
  Layout,
  OwnAppearance,
} from '../../../shared/appearance/appearances';
import type { ChosenSwitches } from '../../../shared/appearance/switches';
import { revealColours31 } from '../motion/window-change31';

/*
 * The Appearance window (Sessions 39–40): open from View › Appearance…, what it shows (every appearance, the
 * choice, what that shows now), and choosing. The window itself draws in the appearance by the preload, at
 * once; this only keeps the Appearance window's own view up to date. Pro Mode only.
 */

interface AppearanceWindow {
  open: boolean;
  /** The colour the sun switch is on its way to (ui/switches/day-turn.ts), until it is there. */
  going: string | null;
  pending: boolean;
  view: AppearanceView | null;
  /** A choice that could not be made, in words, until the next one works. */
  problem: string | null;
}

export const useAppearance = create<AppearanceWindow>(() => ({
  open: false,
  going: null,
  pending: false,
  view: null,
  problem: null,
}));

export function chooseArrangement(arrangement: ArrangementId): Promise<void> {
  return chooseAppearance(arrangementChoiceCommand(arrangement));
}

/** Derived from the one Main snapshot; no second saved arrangement or colour state in React. */
export function useArrangementSelection(): ArrangementSelection {
  const arrangement = useAppearance((state) =>
    arrangementOrDefault(
      state.view?.arrangement ??
        (typeof document === 'undefined' ? undefined : document.documentElement.dataset['arrangement']),
    ),
  );
  return { arrangement, chooseArrangement };
}

const snapshotProblem = 'Drashti couldn’t read the appearances. Close this and open it again.';
let refreshTicket = 0;
async function refresh(): Promise<void> {
  const ticket = ++refreshTicket;
  try {
    const view = await window.drashti.appearance.view();
    if (ticket !== refreshTicket) return;
    useAppearance.setState((state) => ({
      view,
      problem: state.problem === snapshotProblem ? null : state.problem,
    }));
  } catch {
    if (ticket !== refreshTicket) return;
    useAppearance.setState({
      problem: snapshotProblem,
    });
  }
}

export function openAppearance(): void {
  useAppearance.setState({ open: true, problem: null });
  void refresh();
}

export function closeAppearance(): void {
  useAppearance.setState({ open: false, problem: null });
}

let pendingChoices = 0;

/**
 * Choose Follow the computer or an appearance: every window changes at once. A card's colour is poured over the window;
 * the sun switch shows its own way there (`show`).
 */
export async function chooseAppearance(
  choice: string,
  show: (choice: string, change: () => Promise<boolean>) => Promise<unknown> = revealColours31,
): Promise<void> {
  pendingChoices++;
  useAppearance.setState({ pending: true });
  try {
    await show(choice, async () => {
      const result = await window.drashti.appearance.choose(choice);
      useAppearance.setState({ problem: result.ok ? null : result.message });
      return result.ok;
    });
    await refresh();
  } finally {
    pendingChoices--;
    useAppearance.setState({ pending: pendingChoices > 0 });
  }
}

/** Make one's own and choose it (Session 40): the new one's id, or why it could not be made. */
export async function makeAppearance(fields: Omit<OwnAppearance, 'id'>): Promise<string | null> {
  const result = await window.drashti.appearance.make(fields);
  useAppearance.setState({ problem: result.ok ? null : result.message });
  await refresh();
  return result.ok ? result.id : null;
}

/** Delete one's own: if it was in use, this computer follows its own setting again. */
export async function removeAppearance(id: string): Promise<void> {
  const result = await window.drashti.appearance.remove(id);
  useAppearance.setState({ problem: result.ok ? null : result.message });
  await refresh();
}

/** Moving: On or Off (Session 60): whether a live appearance's touch moves at all, in every window at once. */
export async function chooseMoving(on: boolean): Promise<void> {
  const result = await window.drashti.appearance.setMoving(on);
  useAppearance.setState({ problem: result.ok ? null : result.message });
  await refresh();
}

/** Star or unstar an appearance (Session 60): kept on this computer, shown first in the window. */
export async function starAppearance(id: string, on: boolean): Promise<void> {
  const result = await window.drashti.appearance.setFavourite(id, on);
  useAppearance.setState({ problem: result.ok ? null : result.message });
  await refresh();
}

/** How the on/off switches are drawn (alpha.31), in every one of Drashti's own windows at once. */
export async function chooseSwitches(choice: ChosenSwitches): Promise<void> {
  const result = await window.drashti.appearance.setSwitches(choice);
  useAppearance.setState({ problem: result.ok ? null : result.message });
  await refresh();
}

/** Interface motion (Session 40): Calm, Lively or Off, in every one of Drashti's own windows at once. */
export async function chooseMotion(motion: InterfaceMotion): Promise<void> {
  const result = await window.drashti.appearance.setMotion(motion);
  useAppearance.setState({ problem: result.ok ? null : result.message });
  await refresh();
}

/** The Layout (alpha.28 UI pass): Saral, Ek or Rekha, in every one of Drashti's own windows at once. */
export async function chooseLayout(layout: Layout): Promise<void> {
  const result = await window.drashti.appearance.setLayout(layout);
  useAppearance.setState({ problem: result.ok ? null : result.message });
  await refresh();
}

let connected = false;

/** View › Appearance… opens it; a change made elsewhere (the menu, the computer turning light or dark) shows. */
export function connectAppearance(): void {
  if (connected) return;
  connected = true;
  window.drashti.appearance.onOpen(openAppearance);
  window.drashti.appearance.onChanged(() => {
    void refresh();
  });
  void refresh();
}
