import { flowDrop } from '../../../shared/sabha-flow-drop';
import { create } from 'zustand';
import type { SabhaFlow, SabhaFlowSnapshot, SabhaFlowState } from '../../../shared/sabha-flow';
import { nextUpIndex, nowWithin } from '../../../shared/sabha-flow';
import { closeLibrary, useLibraryTab } from '../library/library-store';
import { readPersisted, writePersisted } from '../ui/persist';

/*
 * Sabha flow in the operator window (alpha.23, QA23-FLOW-1 and QA23-FLOW-2): the current flow and Now, as the main
 * process says (read once, then told as they change: flow:changed), and the panel's own asks: Choose PDF… (Replace…),
 * Remove, and marking Now (a row's click, Back and Next). Main keeps the PDF, what was read from it and Now, across
 * restarts; nothing here reaches a screen.
 */

interface FlowStore {
  flow: SabhaFlow | null;
  /** Now: an index into the flow's items, or null (not started). */
  now: number | null;
  /** The first read has come. */
  loaded: boolean;
  /** Choose PDF… is open or reading. */
  choosing: boolean;
  /** Why the last ask did not go (a PDF refused, Now refused), until the next ask. */
  problem: string | null;
  /** What a drop left out (files that are not PDFs, PDFs after the first), said once its PDF is taken; until the next ask. */
  note: string | null;
  /** A PDF dropped while a flow is there: waiting on "Replace the running order?". */
  dropped: DroppedFlow | null;
}

/** A PDF dropped on the panel and taken from the files dropped (shared/sabha-flow-drop.ts). */
export interface DroppedFlow {
  file: string;
  name: string;
  note: string | null;
}

export const useFlow = create<FlowStore>(() => ({
  flow: null,
  now: null,
  loaded: false,
  choosing: false,
  problem: null,
  note: null,
  dropped: null,
}));

/** Now as the state says it, for this flow only (a state for another flow is not this one's). */
const nowOf = (flow: SabhaFlow | null, state: SabhaFlowState | null): number | null =>
  flow !== null && state !== null && state.flowId === flow.id ? nowWithin(flow, state.now) : null;

function apply({ flow, state }: SabhaFlowSnapshot): void {
  useFlow.setState({ flow, now: nowOf(flow, state), loaded: true });
}

/**
 * Whether the Sabha flow space is open (flowspace27, the owner's O31: "a space of its own, like Library"): remembered on
 * this computer under the key that said the panel was unfolded (alpha.23), so nobody's setting is lost; shut to begin
 * with. `asked`: opened by the operator's press of its button, so it takes the keyboard as it opens; a space open at the
 * window's start, or opened by a PDF dropped on its button, takes none (the show keeps the keyboard through a drop).
 */
const OPEN_KEY = 'panel.sabha-flow.open';
const isBoolean = (v: unknown): v is boolean => typeof v === 'boolean';

export const useFlowPanel = create<{ open: boolean; asked: boolean }>(() => ({
  open: readPersisted(OPEN_KEY, false, isBoolean),
  asked: false,
}));

/**
 * Open or close the Sabha flow space. One space at a time (flowspace27): opening it shuts the library. `takesKeyboard`:
 * false for a drop, which opens it and leaves the keyboard where it was.
 */
export function setFlowPanelOpen(open: boolean, takesKeyboard = open): void {
  if (open) closeLibrary();
  useFlowPanel.setState({ open, asked: open && takesKeyboard });
  writePersisted(OPEN_KEY, open);
}

// One space at a time: every way into the library (its button, Cmd+F, a list asked for from elsewhere) shuts Sabha flow.
useLibraryTab.subscribe((now, before) => {
  if (now.open && !before.open && useFlowPanel.getState().open) setFlowPanelOpen(false);
});

let connected = false;

/** Read the flow and Now once, and follow their changes (once per window). */
export function connectFlow(): void {
  if (connected) return;
  connected = true;
  // A change told before the first read is answered is newer than that answer.
  let told = false;
  window.drashti.flow.onChanged((snapshot) => {
    told = true;
    apply(snapshot);
  });
  void window.drashti.flow.get().then(
    (snapshot) => {
      if (!told) apply(snapshot);
    },
    () => {
      if (!told) useFlow.setState({ loaded: true });
    },
  );
}

/** Choose PDF… (and Replace…): Main's file dialog; the new flow starts with nothing Now. */
export async function chooseFlow(): Promise<void> {
  await takeFlow();
}

async function takeFlow(file?: string, note: string | null = null): Promise<void> {
  if (useFlow.getState().choosing) return;
  useFlow.setState({ choosing: true, problem: null, note: null, dropped: null });
  try {
    const result = await window.drashti.flow.choose(file);
    if (result === null) return;
    if (result.ok) useFlow.setState({ flow: result.flow, now: null, loaded: true, note });
    else useFlow.setState({ problem: result.message });
  } catch {
    useFlow.setState({ problem: 'Drashti couldn’t take that PDF. Try again, or choose another.' });
  } finally {
    useFlow.setState({ choosing: false });
  }
}

/** Said of a drop while a PDF is still being read, or before the flow kept from the last run has been read. */
export const STILL_READING = 'Drashti is still reading the Sabha flow: drop the PDF again once it is shown.';

/** Files dropped on the panel (`setup`: Pro Mode's panel, which sets the flow up). */
export function dropFlowFiles(paths: readonly string[], setup: boolean): void {
  useFlow.setState({ problem: null, note: null, dropped: null });
  const choice = flowDrop(paths, { setup });
  if (!choice.take) {
    useFlow.setState({ problem: choice.message });
    return;
  }
  const { choosing, loaded, flow } = useFlow.getState();
  if (choosing || !loaded) {
    useFlow.setState({ problem: STILL_READING });
    return;
  }
  if (flow) useFlow.setState({ dropped: { file: choice.file, name: choice.name, note: choice.note } });
  else void takeFlow(choice.file, choice.note);
}

/** "Replace the running order?" answered Replace: the dropped PDF is chosen. */
export function confirmDroppedFlow(): void {
  const dropped = useFlow.getState().dropped;
  useFlow.setState({ dropped: null });
  if (dropped) void takeFlow(dropped.file, dropped.note);
}

/** "Replace the running order?" answered Cancel: the flow stays as it is. */
export function cancelDroppedFlow(): void {
  useFlow.setState({ dropped: null });
}

/** Remove: Drashti's copy goes (the operator's own PDF stays where it is). */
export async function removeFlow(): Promise<void> {
  useFlow.setState({ problem: null });
  try {
    await window.drashti.flow.remove();
  } catch {
    // Refused (Drashti stopped, say): the flow stays, and the panel says so (a22-review-flow S10).
    useFlow.setState({ problem: 'Drashti couldn’t remove the Sabha flow. Try again.' });
    return;
  }
  useFlow.setState({ flow: null, now: null });
}

/**
 * The Now last asked of Main and not answered yet (a22-review-flow M3): Back and Next step from it, so two quick presses
 * are two steps, never one from a Now Main has not said yet. `ask` counts the asks: only the latest one's answer is
 * shown (an answer a newer ask overtook says nothing; Main keeps the newest Now and says it).
 */
let asked: { flowId: string; now: number | null } | null = null;
let ask = 0;

/** Said when a mark could not reach Main at all (its ask failed on its way). */
export const NOW_NOT_MARKED = 'Drashti couldn’t mark Now in the Sabha flow. Try again.';

/** Where Back and Next step from: the Now last asked for this flow, while Main has not answered it; else Now. */
function stepFrom(flow: SabhaFlow, now: number | null): number | null {
  return asked !== null && asked.flowId === flow.id ? asked.now : now;
}

/**
 * Mark Now (null: not started). Refused for a flow replaced meanwhile: the panel then shows the new one. An ask that
 * fails on its way says so (NOW_NOT_MARKED), Now staying as Main has it.
 */
export async function setFlowNow(now: number | null): Promise<void> {
  const { flow } = useFlow.getState();
  if (flow === null) return;
  const mine = ++ask;
  asked = { flowId: flow.id, now };
  try {
    const result = await window.drashti.flow.setNow(flow.id, now);
    // A newer ask is on its way: its answer says where Now is.
    if (mine !== ask) return;
    if (!result.ok) {
      useFlow.setState({ problem: result.message });
      return;
    }
    const current = useFlow.getState().flow;
    useFlow.setState({ now: nowOf(current, result.state), problem: null });
  } catch {
    if (mine === ask) useFlow.setState({ problem: NOW_NOT_MARKED });
  } finally {
    if (mine === ask) asked = null;
  }
}

/** Next: Now moves to the item after it (the first item when nothing is Now yet); nothing after the last. */
export function flowNext(): void {
  const { flow, now } = useFlow.getState();
  if (flow === null) return;
  const next = nextUpIndex(flow, stepFrom(flow, now));
  if (next !== null) void setFlowNow(next);
}

/** Back: Now moves to the item before it; from the first item, back to not started; nothing before that. */
export function flowBack(): void {
  const { flow, now } = useFlow.getState();
  if (flow === null) return;
  const from = stepFrom(flow, now);
  if (from === null) return;
  void setFlowNow(from > 0 ? from - 1 : null);
}
