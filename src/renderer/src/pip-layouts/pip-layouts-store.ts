import { create } from 'zustand';
import type { Rect } from '../../../shared/slides/model';
import {
  DEFAULT_PIP_LAYOUT_ID,
  duplicatePipLayout,
  findPipLayout,
  freshPipLayoutName,
  isBuiltInPipLayout,
  newPipLayout,
  pipBoxFromCanvas,
  type PipLayout,
  type PipLayoutBoxKind,
  type PipLayoutsResult,
  pipLayoutWithBox,
} from '../../../shared/pip/pip-layouts';

/*
 * Picture in Picture's layouts on a page (alpha.28, P10): the library's list as main tells it (any window that shows
 * them: the operator window's editor, the Picture in Picture window's picker), and the layout editor's state, as the
 * stage layout editor's (stage/stage-layouts-store.ts): a built-in shown as it is (Duplicate makes one to change), one
 * of his own changed in a copy kept until Save, each change a step Undo takes back.
 */

/** A change to the layout shown, and how it was before, for Undo. */
export interface PipLayoutStep {
  text: string;
  before: PipLayout;
}

export interface PipLayoutsStore {
  /** His own, as the library has them. */
  own: PipLayout[];
  /** The layout for the next box (and the box up's). */
  chosenId: string;
  /** The editor. */
  open: boolean;
  /** The layout shown in it. */
  shownId: string;
  /** One of his own being changed (a new one's id is ''), or null for a built-in shown as it is. */
  editing: PipLayout | null;
  /** As saved: null for one not saved yet. */
  saved: PipLayout | null;
  /** The box chosen on the canvas. */
  boxKind: PipLayoutBoxKind | null;
  problem: string | null;
  steps: PipLayoutStep[];
  saving: boolean;
}

export const usePipLayouts = create<PipLayoutsStore>(() => ({
  own: [],
  chosenId: DEFAULT_PIP_LAYOUT_ID,
  open: false,
  shownId: DEFAULT_PIP_LAYOUT_ID,
  editing: null,
  saved: null,
  boxKind: null,
  problem: null,
  steps: [],
  saving: false,
}));

const KEEP_STEPS = 100;

let started = false;

/** Read the library's layouts now, and follow them as main tells (followed once per page). */
export function connectPipLayouts(): Promise<void> {
  if (!started) {
    started = true;
    window.drashti.pip.onLayoutsChanged((state) => {
      usePipLayouts.setState({ own: state.own, chosenId: state.chosenId });
    });
  }
  return window.drashti.pip.layouts().then((state) => {
    usePipLayouts.setState({ own: state.own, chosenId: state.chosenId });
  });
}

const same = (a: PipLayout | null, b: PipLayout | null) => JSON.stringify(a) === JSON.stringify(b);

/** Changes not saved yet: a new one, or his own changed. */
export const isPipLayoutDirty = (s: Pick<PipLayoutsStore, 'editing' | 'saved'>): boolean =>
  s.editing !== null && !same(s.editing, s.saved);

export const lastPipStep = (s: Pick<PipLayoutsStore, 'steps'>): PipLayoutStep | null =>
  s.steps.at(-1) ?? null;

/** Show a layout in the editor (changes to the one shown are dropped: the editor asks first). */
export function showPipLayout(id: string): void {
  const { own } = usePipLayouts.getState();
  const layout = findPipLayout(id, own) ?? findPipLayout(DEFAULT_PIP_LAYOUT_ID, own);
  const mine = layout !== null && !isBuiltInPipLayout(layout.id) ? layout : null;
  usePipLayouts.setState({
    shownId: layout?.id ?? DEFAULT_PIP_LAYOUT_ID,
    editing: mine,
    saved: mine,
    boxKind: null,
    problem: null,
    steps: [],
  });
}

/** Open the editor at a layout, or at the one chosen. */
export function openPipLayouts(id?: string | null): void {
  const before = usePipLayouts.getState();
  // A second Edit layouts request brings the current draft forward, never discards it.
  if (before.open && (isPipLayoutDirty(before) || before.saving)) return;
  const asked = id ?? before.chosenId;
  usePipLayouts.setState({ open: true });
  showPipLayout(asked);
  const first = usePipLayouts.getState().shownId;
  // Read again as it opens: one of his own not known on this page yet is shown once it is, unless he moved on.
  void connectPipLayouts().then(() => {
    const s = usePipLayouts.getState();
    const wanted = id ?? s.chosenId;
    const still = s.open && s.shownId === first && s.steps.length === 0 && !isPipLayoutDirty(s);
    if (still && wanted !== first) showPipLayout(wanted);
  });
}

export function closePipLayouts(): void {
  usePipLayouts.setState({
    open: false,
    editing: null,
    saved: null,
    boxKind: null,
    problem: null,
    steps: [],
  });
}

/** A change to his own layout shown: a step for Undo. A built-in is never changed in place. */
export function changePipLayout(fn: (l: PipLayout) => PipLayout, text: string): void {
  const s = usePipLayouts.getState();
  if (!s.editing) return;
  const next = fn(s.editing);
  if (same(next, s.editing)) return;
  usePipLayouts.setState({
    editing: next,
    problem: null,
    steps: [...s.steps, { text, before: s.editing }].slice(-KEEP_STEPS),
  });
}

const BOX_WORDS: Record<PipLayoutBoxKind, string> = { slides: 'slides', speaker: 'speaker' };

/** The layout as a drag began: the whole drag is one step for Undo. */
let dragFrom: PipLayout | null = null;

/** A box being dragged on the editor's canvas: drawn where it is now, no step yet. */
export function dragPipBox(kind: PipLayoutBoxKind, frame: Rect): void {
  const { editing } = usePipLayouts.getState();
  if (!editing) return;
  dragFrom ??= editing;
  usePipLayouts.setState({ editing: pipLayoutWithBox(editing, kind, pipBoxFromCanvas(frame)) });
}

/** A box moved or resized on the editor's 1920 × 1080 canvas (or let go after a drag): one step. */
export function movePipBox(kind: PipLayoutBoxKind, frame: Rect): void {
  const from = dragFrom;
  dragFrom = null;
  if (from) usePipLayouts.setState({ editing: from });
  changePipLayout(
    (l) => pipLayoutWithBox(l, kind, pipBoxFromCanvas(frame)),
    `Moved or resized the ${BOX_WORDS[kind]} box`,
  );
}

export function choosePipBox(kind: PipLayoutBoxKind | null): void {
  usePipLayouts.setState({ boxKind: kind });
}

/** Undo: the last change to the layout shown taken back. */
export function undoPipLayout(): boolean {
  const s = usePipLayouts.getState();
  const step = s.steps.at(-1);
  if (!step) return false;
  usePipLayouts.setState({ editing: step.before, steps: s.steps.slice(0, -1), problem: null });
  return true;
}

/** Undo on the canvas or a control, while text fields keep their native undo. */
export function undoPipLayoutKey(
  event: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey'> & {
    isComposing?: boolean;
  },
  editingText: boolean,
): boolean {
  if (
    editingText ||
    event.isComposing ||
    event.altKey ||
    event.shiftKey ||
    !(event.ctrlKey || event.metaKey) ||
    event.key.toLowerCase() !== 'z'
  )
    return false;
  return undoPipLayout();
}

/** New: one of his own to place as he likes, starting as Side by side, not saved yet. */
export function newPipLayoutShown(): void {
  const { own } = usePipLayouts.getState();
  const layout = newPipLayout('', freshPipLayoutName('New layout', own));
  usePipLayouts.setState({
    shownId: '',
    editing: layout,
    saved: null,
    boxKind: null,
    problem: null,
    steps: [],
  });
}

/** Duplicate: the layout shown, as one of his own under a free name, not saved yet. */
export function duplicatePipLayoutShown(): void {
  const s = usePipLayouts.getState();
  const from = s.editing ?? findPipLayout(s.shownId, s.own);
  if (!from) return;
  const layout = duplicatePipLayout(from, '', s.own);
  usePipLayouts.setState({
    shownId: '',
    editing: layout,
    saved: null,
    boxKind: null,
    problem: null,
    steps: [],
  });
}

const settled = (r: PipLayoutsResult): r is Extract<PipLayoutsResult, { ok: true }> => {
  if (r.ok) {
    usePipLayouts.setState({ own: r.state.own, chosenId: r.state.chosenId });
    return true;
  }
  usePipLayouts.setState({ problem: r.message });
  return false;
};

let savingLayout: Promise<boolean> | null = null;

/** One save at a time; its answer marks only the submitted revision as saved. */
export function savePipLayout(): Promise<boolean> {
  if (savingLayout) return savingLayout;
  const { editing, steps } = usePipLayouts.getState();
  if (!editing) return Promise.resolve(false);
  const submittedSteps = new Set(steps);
  usePipLayouts.setState({ saving: true, problem: null });
  savingLayout = (async () => {
    try {
      const r = await window.drashti.pip.saveLayout(editing);
      if (!settled(r)) return false;
      const id = r.id ?? editing.id;
      const now = usePipLayouts.getState();
      if (now.editing === editing) showPipLayout(id);
      else if (now.editing?.id === editing.id) {
        const saved = r.state.own.find((l) => l.id === id) ?? { ...editing, id };
        // Edits made while the answer was pending remain a dirty draft, with their own Undo steps.
        usePipLayouts.setState({
          shownId: id,
          editing: { ...now.editing, id },
          saved,
          steps: now.steps
            .filter((step) => !submittedSteps.has(step))
            .map((step) => ({
              ...step,
              before: { ...step.before, id },
            })),
        });
        if (dragFrom?.id === editing.id) dragFrom = { ...dragFrom, id };
      }
      return true;
    } catch {
      usePipLayouts.setState({ problem: 'The layout could not be saved. Try again.' });
      return false;
    } finally {
      savingLayout = null;
      usePipLayouts.setState({ saving: false });
    }
  })();
  return savingLayout;
}

/** Delete one of his own; the editor then shows the chosen layout. */
export async function deletePipLayout(id: string): Promise<boolean> {
  const r = await window.drashti.pip.removeLayout(id);
  if (!settled(r)) return false;
  showPipLayout(r.state.chosenId);
  return true;
}

/** Choose the layout for the next box (the box up goes into it too). */
export async function choosePipLayout(id: string): Promise<boolean> {
  return settled(await window.drashti.pip.chooseLayout(id));
}
