import type { IpcMainInvokeEvent } from 'electron';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { EngineCommand } from '../../shared/engine/commands';
import { type EngineState, initialEngineState, type PipLayer } from '../../shared/engine/state';
import { IPC } from '../../shared/bridge/ipc';
import { builtInPipLayout, type PipLayout, type PipLayoutsState } from '../../shared/pip/pip-layouts';
import { DEFAULT_PIP_PLACE } from '../../shared/pip/pip';
import { handlePipLayouts } from './pip-layouts-ipc';
import { PipLayoutsLibrary } from './pip-layouts';

/*
 * The pip/pipl join (alpha.28): Picture in Picture's own window reads the layouts, chooses one and asks for the
 * editor (Edit layouts…), as the operator window does; making, changing and deleting one stay the operator window's
 * editor's. Any other page is answered nothing, every id is checked before it is used, and both windows hear of a
 * change. The library is the real one over settings in memory. Placeholder names only.
 */

const handlers = vi.hoisted(() => new Map<string, (...args: unknown[]) => unknown>());
vi.mock('../ipc/handle', () => ({
  handle: (channel: string, run: (...args: unknown[]) => unknown) => handlers.set(channel, run),
}));

const OPERATOR = { sender: { id: 1 } } as unknown as IpcMainInvokeEvent;
const PIP_WINDOW = { sender: { id: 2 } } as unknown as IpcMainInvokeEvent;
const OTHER = { sender: { id: 3 } } as unknown as IpcMainInvokeEvent;

const call = (channel: string, event: IpcMainInvokeEvent, ...args: unknown[]) => {
  const run = handlers.get(channel);
  if (!run) throw new Error(`no handler for ${channel}`);
  return run(event, ...args);
};

function setup(up: PipLayer | null = null) {
  handlers.clear();
  const store = new Map<string, unknown>();
  let n = 0;
  const library = new PipLayoutsLibrary({
    settings: { get: (name) => store.get(name), set: (name, value) => store.set(name, value) },
    newId: () => `own-${String(++n)}`,
  });
  const state: EngineState = { ...initialEngineState(), layers: { ...initialEngineState().layers, pip: up } };
  const dispatched: EngineCommand[] = [];
  const toOperator: [string, unknown][] = [];
  const toPipWindow: [string, unknown][] = [];
  const shown = { operator: 0 };
  const ipc = handlePipLayouts({
    layouts: library,
    engine: {
      current: state,
      dispatch: (command) => {
        dispatched.push(command);
      },
    },
    fromOperator: (e) => e === OPERATOR,
    fromPipWindow: (e) => e === PIP_WINDOW,
    toOperator: (channel, payload) => {
      toOperator.push([channel, payload]);
    },
    toPipWindow: (channel, payload) => {
      toPipWindow.push([channel, payload]);
    },
    showOperator: () => {
      shown.operator += 1;
    },
  });
  return { library, ipc, dispatched, toOperator, toPipWindow, shown };
}

const own = (name: string): PipLayout => ({ ...builtInPipLayout('side-by-side'), id: '', name });
const boxUp: PipLayer = { source: { kind: 'slides' }, place: DEFAULT_PIP_PLACE, swapped: false, shownAt: 1 };

describe('Picture in Picture’s layouts over IPC (the pip/pipl join)', () => {
  beforeEach(() => {
    handlers.clear();
  });

  it('lets the Picture in Picture window read them, choose one (the box up goes into it) and ask for the editor, which comes forward in the operator window', () => {
    const t = setup(boxUp);
    expect(call(IPC.pip.layouts, PIP_WINDOW)).toEqual({ own: [], chosenId: 'slides-big' });
    const chosen = call(IPC.pip.chooseLayout, PIP_WINDOW, 'side-by-side');
    expect(chosen).toMatchObject({ ok: true, state: { chosenId: 'side-by-side' } });
    expect(t.library.chosen()).toBe('side-by-side');
    expect(t.dispatched).toEqual([{ type: 'setPipLayout', layoutId: 'side-by-side' }]);
    expect(call(IPC.pip.openLayoutEditor, PIP_WINDOW, 'speaker-big')).toBeNull();
    expect(t.toOperator).toEqual([[IPC.pip.editLayouts, { layoutId: 'speaker-big' }]]);
    expect(t.shown.operator).toBe(1);
  });

  it('keeps making, changing and deleting a layout to the operator window’s editor', () => {
    const t = setup();
    const made = call(IPC.pip.saveLayout, OPERATOR, own('Placeholder own')) as { ok: boolean; id?: string };
    expect(made.ok).toBe(true);
    const id = made.id ?? '';
    for (const [channel, args] of [
      [IPC.pip.saveLayout, [{ ...own('Placeholder renamed'), id }]],
      [IPC.pip.saveLayout, [own('Placeholder another')]],
      [IPC.pip.removeLayout, [id]],
    ] as const) {
      expect(call(channel, PIP_WINDOW, ...args), channel).toMatchObject({ ok: false });
      expect(call(channel, OTHER, ...args), channel).toMatchObject({ ok: false });
    }
    expect(t.library.state().own.map((l) => l.name)).toEqual(['Placeholder own']);
    expect(call(IPC.pip.removeLayout, OPERATOR, id)).toMatchObject({ ok: true });
    expect(t.library.state().own).toEqual([]);
  });

  it('answers any other page nothing: no layouts, nothing chosen, no editor', () => {
    const t = setup(boxUp);
    call(IPC.pip.saveLayout, OPERATOR, own('Placeholder own'));
    expect(call(IPC.pip.layouts, OTHER)).toEqual({ own: [], chosenId: 'slides-big' });
    expect(call(IPC.pip.chooseLayout, OTHER, 'side-by-side')).toMatchObject({ ok: false });
    expect(t.library.chosen()).toBe('slides-big');
    expect(call(IPC.pip.openLayoutEditor, OTHER, null)).toBeNull();
    expect(t.toOperator).toEqual([]);
    expect(t.dispatched).toEqual([]);
    expect(t.shown.operator).toBe(0);
  });

  it('checks every id before it is used: a layout’s id is text of 1 to 128 characters; the editor opens at none for null', () => {
    const t = setup(boxUp);
    for (const bad of [42, '', 'x'.repeat(129), {}, ['side-by-side'], null, undefined]) {
      for (const from of [OPERATOR, PIP_WINDOW])
        expect(call(IPC.pip.chooseLayout, from, bad), JSON.stringify(bad)).toMatchObject({ ok: false });
      expect(call(IPC.pip.removeLayout, OPERATOR, bad), JSON.stringify(bad)).toMatchObject({ ok: false });
    }
    expect(t.library.chosen()).toBe('slides-big');
    expect(t.dispatched).toEqual([]);
    for (const bad of [42, '', 'x'.repeat(129), {}, ['speaker-big']])
      expect(call(IPC.pip.openLayoutEditor, PIP_WINDOW, bad), JSON.stringify(bad)).toBeNull();
    expect(t.toOperator).toEqual([]);
    expect(t.shown.operator).toBe(0);
    call(IPC.pip.openLayoutEditor, PIP_WINDOW, null);
    call(IPC.pip.openLayoutEditor, OPERATOR, undefined);
    expect(t.toOperator).toEqual([
      [IPC.pip.editLayouts, { layoutId: null }],
      [IPC.pip.editLayouts, { layoutId: null }],
    ]);
    // Asked from the operator window, it is already in front.
    expect(t.shown.operator).toBe(1);
  });

  it('chooses with no box up without a command; saving the layout the box up is in redraws it', () => {
    const none = setup();
    expect(call(IPC.pip.chooseLayout, PIP_WINDOW, 'speaker-big')).toMatchObject({ ok: true });
    expect(none.dispatched).toEqual([]);
    const t = setup({
      ...boxUp,
      layout: { ...builtInPipLayout('side-by-side'), id: 'own-1', name: 'Placeholder' },
    });
    const made = call(IPC.pip.saveLayout, OPERATOR, own('Placeholder')) as { ok: boolean; id?: string };
    expect(made).toMatchObject({ ok: true, id: 'own-1' });
    expect(t.dispatched).toEqual([{ type: 'setPipLayout', layoutId: 'own-1' }]);
  });

  it('tells both windows of a change', () => {
    const t = setup();
    const state: PipLayoutsState = { own: [], chosenId: 'side-by-side' };
    t.ipc.changed(state);
    expect(t.toOperator).toEqual([[IPC.pip.layoutsChanged, state]]);
    expect(t.toPipWindow).toEqual([[IPC.pip.layoutsChanged, state]]);
  });
});
