import * as editorStore from './pip-layouts-store';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BUILT_IN_PIP_LAYOUTS,
  builtInPipLayout,
  PIP_SIDE_BY_SIDE,
  PIP_SLIDES_BIG,
  type PipLayout,
  type PipLayoutsResult,
  type PipLayoutsState,
} from '../../../shared/pip/pip-layouts';
import {
  changePipLayout,
  closePipLayouts,
  connectPipLayouts,
  deletePipLayout,
  dragPipBox,
  duplicatePipLayoutShown,
  isPipLayoutDirty,
  lastPipStep,
  movePipBox,
  newPipLayoutShown,
  openPipLayouts,
  savePipLayout,
  showPipLayout,
  undoPipLayout,
  usePipLayouts,
} from './pip-layouts-store';

/*
 * P10 (alpha.28): the layout editor's state, as the stage layout editor's (stage-layouts-store.ts): the built-ins shown
 * as they are (Duplicate makes one to change), his own changed in a copy kept until Save, each change a step Undo
 * takes back, and the library's list as main tells it. Placeholder names only.
 */

let own: PipLayout[] = [];
let chosenId = PIP_SLIDES_BIG;
const saved: PipLayout[] = [];
let refuse: string | null = null;
let told: ((s: PipLayoutsState) => void) | null = null;
const state = (): PipLayoutsState => ({ own: [...own], chosenId });

beforeEach(() => {
  own = [];
  chosenId = PIP_SLIDES_BIG;
  saved.length = 0;
  refuse = null;
  (globalThis as { window?: unknown }).window = {
    drashti: {
      pip: {
        layouts: () => Promise.resolve(state()),
        onLayoutsChanged: (listener: (s: PipLayoutsState) => void) => {
          told = listener;
          return () => undefined;
        },
        saveLayout: (layout: PipLayout): Promise<PipLayoutsResult> => {
          if (refuse !== null) return Promise.resolve({ ok: false, message: refuse });
          saved.push(layout);
          const id = layout.id === '' ? `new-${String(saved.length)}` : layout.id;
          own = [...own.filter((l) => l.id !== id), { ...layout, id }];
          return Promise.resolve({ ok: true, state: state(), id });
        },
        removeLayout: (id: string): Promise<PipLayoutsResult> => {
          own = own.filter((l) => l.id !== id);
          if (chosenId === id) chosenId = PIP_SLIDES_BIG;
          return Promise.resolve({ ok: true, state: state() });
        },
      },
    },
  };
  usePipLayouts.setState({ own: [], chosenId: PIP_SLIDES_BIG });
});

afterEach(() => {
  closePipLayouts();
  delete (globalThis as { window?: unknown }).window;
});

const s = () => usePipLayouts.getState();

describe('the layout editor', () => {
  it('opens on the layout chosen, a built-in shown as it is, nothing to save', () => {
    usePipLayouts.setState({ chosenId: PIP_SIDE_BY_SIDE });
    openPipLayouts();
    expect(s()).toMatchObject({ open: true, shownId: PIP_SIDE_BY_SIDE, editing: null });
    expect(isPipLayoutDirty(s())).toBe(false);
  });

  it('Duplicate makes one of his own from a built-in, saved under a new id', async () => {
    openPipLayouts(PIP_SIDE_BY_SIDE);
    duplicatePipLayoutShown();
    expect(s().editing).toMatchObject({ id: '', name: 'Side by side copy' });
    expect(isPipLayoutDirty(s())).toBe(true);
    expect(await savePipLayout()).toBe(true);
    expect(saved[0]).toMatchObject({ id: '', name: 'Side by side copy' });
    expect(s()).toMatchObject({ shownId: 'new-1', own: [{ id: 'new-1' }] });
    expect(s().editing?.id).toBe('new-1');
    expect(isPipLayoutDirty(s())).toBe(false);
  });

  it('each change is a step Undo takes back, said in words', () => {
    openPipLayouts();
    newPipLayoutShown();
    expect(s().editing?.name).toBe('New layout');
    const before = s().editing;
    movePipBox('speaker', { x: 1000, y: 100, width: 600, height: 400 });
    expect(lastPipStep(s())?.text).toBe('Moved or resized the speaker box');
    expect(s().editing?.boxes.find((b) => b.kind === 'speaker')).toMatchObject({ x: 0.5208, y: 0.0926 });
    changePipLayout((l) => ({ ...l, name: 'Placeholder layout' }), 'Renamed the layout');
    expect(undoPipLayout()).toBe(true);
    expect(s().editing?.name).toBe('New layout');
    expect(undoPipLayout()).toBe(true);
    expect(s().editing).toEqual(before);
    expect(undoPipLayout()).toBe(false);
  });

  it('a drag is drawn as it goes, and is one step for Undo when let go', () => {
    openPipLayouts();
    newPipLayoutShown();
    const before = s().editing;
    dragPipBox('slides', { x: 96, y: 54, width: 960, height: 540 });
    dragPipBox('slides', { x: 192, y: 108, width: 960, height: 540 });
    expect(s().editing?.boxes[0]).toMatchObject({ x: 0.1, y: 0.1 });
    expect(s().steps).toHaveLength(0);
    movePipBox('slides', { x: 192, y: 108, width: 960, height: 540 });
    expect(s().steps).toHaveLength(1);
    expect(undoPipLayout()).toBe(true);
    expect(s().editing).toEqual(before);
  });

  it('a built-in is never changed in place', () => {
    openPipLayouts(PIP_SIDE_BY_SIDE);
    movePipBox('speaker', { x: 0, y: 0, width: 600, height: 400 });
    expect(s().editing).toBeNull();
    expect(BUILT_IN_PIP_LAYOUTS[1]?.boxes[1]).toMatchObject({ x: 0.66 });
  });

  it('a save the library refuses keeps the changes and says why', async () => {
    openPipLayouts();
    newPipLayoutShown();
    refuse = 'Another layout is called “New layout”.';
    expect(await savePipLayout()).toBe(false);
    expect(s().problem).toBe(refuse);
    expect(isPipLayoutDirty(s())).toBe(true);
  });

  it('Delete takes his own away and shows the chosen layout', async () => {
    openPipLayouts();
    newPipLayoutShown();
    await savePipLayout();
    expect(await deletePipLayout('new-1')).toBe(true);
    expect(s()).toMatchObject({ own: [], shownId: PIP_SLIDES_BIG, editing: null });
  });

  it('shows another of his own as saved, and follows the library as main tells it', async () => {
    own = [{ ...builtInPipLayout('speaker-big'), id: 'mine', name: 'Placeholder layout' }];
    await connectPipLayouts();
    expect(s().own.map((l) => l.id)).toEqual(['mine']);
    openPipLayouts('mine');
    expect(s().editing?.name).toBe('Placeholder layout');
    showPipLayout(PIP_SLIDES_BIG);
    expect(s().editing).toBeNull();
    told?.({ own: [], chosenId: PIP_SIDE_BY_SIDE });
    expect(s()).toMatchObject({ own: [], chosenId: PIP_SIDE_BY_SIDE });
  });
});

describe('editor requests while a draft is changing', () => {
  it('a second external open preserves the dirty draft and its Undo steps', () => {
    openPipLayouts(PIP_SIDE_BY_SIDE);
    duplicatePipLayoutShown();
    changePipLayout((l) => ({ ...l, name: 'Unsaved placeholder' }), 'Renamed');
    const draft = s().editing;
    const steps = s().steps;
    openPipLayouts(PIP_SLIDES_BIG);
    expect(s().editing).toEqual(draft);
    expect(s().steps).toEqual(steps);
  });

  it('a save response preserves newer edits and their Undo history under the saved id', async () => {
    newPipLayoutShown();
    const submitted = s().editing;
    if (!submitted) throw new Error('Expected the new layout draft');
    let finish: ((r: PipLayoutsResult) => void) | undefined;
    vi.spyOn(window.drashti.pip, 'saveLayout').mockImplementation(
      () =>
        new Promise((r) => {
          finish = r;
        }),
    );
    const saving = savePipLayout();
    changePipLayout((l) => ({ ...l, name: 'Newer placeholder' }), 'Renamed after Save');
    finish?.({ ok: true, id: 'new-1', state: { own: [{ ...submitted, id: 'new-1' }], chosenId } });
    await saving;
    expect(s().editing).toMatchObject({ id: 'new-1', name: 'Newer placeholder' });
    expect(s().saved).toMatchObject({ id: 'new-1', name: submitted.name });
    expect(isPipLayoutDirty(s())).toBe(true);
    expect(undoPipLayout()).toBe(true);
    expect(s().editing).toMatchObject({ id: 'new-1', name: submitted.name });
  });

  it('two Save presses of one new draft create it only once', async () => {
    newPipLayoutShown();
    const submitted = s().editing;
    if (!submitted) throw new Error('Expected the new layout draft');
    let finish: ((r: PipLayoutsResult) => void) | undefined;
    const save = vi.spyOn(window.drashti.pip, 'saveLayout').mockImplementation(
      () =>
        new Promise((r) => {
          finish = r;
        }),
    );
    const first = savePipLayout();
    const second = savePipLayout();
    expect(save).toHaveBeenCalledTimes(1);
    finish?.({ ok: true, id: 'new-1', state: { own: [{ ...submitted, id: 'new-1' }], chosenId } });
    await Promise.all([first, second]);
  });

  it('Cmd/Ctrl+Z undoes a box edit, leaving text fields and redo alone', () => {
    const key = (
      editorStore as unknown as {
        undoPipLayoutKey?: (
          key: { key: string; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean },
          text: boolean,
        ) => boolean;
      }
    ).undoPipLayoutKey;
    expect(typeof key).toBe('function');
    if (!key) return;
    newPipLayoutShown();
    const before = s().editing;
    movePipBox('speaker', { x: 100, y: 50, width: 700, height: 400 });
    const event = { key: 'z', ctrlKey: false, metaKey: true, shiftKey: false, altKey: false };
    expect(key(event, true)).toBe(false);
    expect(key({ ...event, shiftKey: true }, false)).toBe(false);
    expect(key(event, false)).toBe(true);
    expect(s().editing).toEqual(before);
    movePipBox('speaker', { x: 100, y: 50, width: 700, height: 400 });
    expect(key({ ...event, ctrlKey: true, metaKey: false }, false)).toBe(true);
  });
});
