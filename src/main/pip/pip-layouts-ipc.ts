import type { IpcMainInvokeEvent } from 'electron';
import type { EngineCommand } from '../../shared/engine/commands';
import type { EngineState } from '../../shared/engine/state';
import { type EventChannel, type EventContract, IPC } from '../../shared/bridge/ipc';
import {
  DEFAULT_PIP_LAYOUT_ID,
  pipLayoutIdSchema,
  type PipLayoutsResult,
  type PipLayoutsState,
} from '../../shared/pip/pip-layouts';
import { handle } from '../ipc/handle';
import type { PipLayoutsLibrary } from './pip-layouts';

/*
 * Picture in Picture's layouts over IPC (alpha.28: P10, and the pip/pipl join). The operator window's editor makes,
 * changes and deletes them; the operator window and Picture in Picture's own window read them, choose the one for the
 * box (the box up goes into it) and ask for the editor (Edit layouts…), which opens in the operator window and, asked
 * from the Picture in Picture window, comes forward there. Any other page is answered nothing. Every id is checked
 * before it is used (pipLayoutIdSchema); a layout is checked whole by the library (pipLayoutSchema). Simple Mode's
 * locks run before these (simple-mode.ts): save, remove and choose are Pro Mode's, choose Simple Mode's too while
 * Picture in Picture is chosen for it. Both windows hear of every change.
 */

type Send = <C extends EventChannel>(channel: C, payload: EventContract[C]) => void;

export interface PipLayoutsIpcDeps {
  layouts: Pick<PipLayoutsLibrary, 'state' | 'save' | 'remove' | 'choose'>;
  engine: { readonly current: EngineState; dispatch(command: EngineCommand): unknown };
  fromOperator: (e: IpcMainInvokeEvent) => boolean;
  /** Picture in Picture's own window (pip.html), its main frame. */
  fromPipWindow: (e: IpcMainInvokeEvent) => boolean;
  toOperator: Send;
  toPipWindow: Send;
  /** Drashti's main window brought forward (Edit layouts… asked from Picture in Picture's window). */
  showOperator: () => void;
}

const refused = (message: string): PipLayoutsResult => ({ ok: false, message });
const NOT_OPERATOR = refused('Only the operator window can change Picture in Picture layouts.');
const NOT_PIP = refused('Only the operator window and Picture in Picture’s window can choose a layout.');
const NO_LAYOUT = refused('That layout is not in the list any more.');
/** What a page that may not read them is answered: no layouts of his own, the classic box. */
const NONE: PipLayoutsState = { own: [], chosenId: DEFAULT_PIP_LAYOUT_ID };

export function handlePipLayouts(d: PipLayoutsIpcDeps): { changed: (state: PipLayoutsState) => void } {
  const fromEither = (e: IpcMainInvokeEvent) => d.fromOperator(e) || d.fromPipWindow(e);

  handle(IPC.pip.layouts, (e) => (fromEither(e) ? d.layouts.state() : NONE));

  handle(IPC.pip.saveLayout, (e, layout) => {
    if (!d.fromOperator(e)) return NOT_OPERATOR;
    const saved = d.layouts.save(layout);
    // The box up in this layout shows it as saved, on every screen.
    const up = d.engine.current.layers.pip;
    if (saved.ok && saved.id !== undefined && up?.layout?.id === saved.id)
      d.engine.dispatch({ type: 'setPipLayout', layoutId: saved.id });
    return saved;
  });

  // A layout the box up is in stays on the screens (the box carries it) until another is chosen.
  handle(IPC.pip.removeLayout, (e, layoutId) => {
    if (!d.fromOperator(e)) return NOT_OPERATOR;
    const id = pipLayoutIdSchema.safeParse(layoutId);
    return id.success ? d.layouts.remove(id.data) : NO_LAYOUT;
  });

  handle(IPC.pip.chooseLayout, (e, layoutId) => {
    if (!fromEither(e)) return NOT_PIP;
    const id = pipLayoutIdSchema.safeParse(layoutId);
    if (!id.success) return NO_LAYOUT;
    const chosen = d.layouts.choose(id.data);
    // The box up goes into it too.
    if (chosen.ok && d.engine.current.layers.pip)
      d.engine.dispatch({ type: 'setPipLayout', layoutId: chosen.state.chosenId });
    return chosen;
  });

  // Edit layouts…: the operator window opens the editor, at this layout or (null) the chosen one.
  handle(IPC.pip.openLayoutEditor, (e, layoutId) => {
    const operator = d.fromOperator(e);
    if (!operator && !d.fromPipWindow(e)) return null;
    const id = layoutId === null || layoutId === undefined ? null : pipLayoutIdSchema.safeParse(layoutId);
    if (id !== null && !id.success) return null;
    d.toOperator(IPC.pip.editLayouts, { layoutId: id === null ? null : id.data });
    if (!operator) d.showOperator();
    return null;
  });

  return {
    changed: (state) => {
      d.toOperator(IPC.pip.layoutsChanged, state);
      d.toPipWindow(IPC.pip.layoutsChanged, state);
    },
  };
}
