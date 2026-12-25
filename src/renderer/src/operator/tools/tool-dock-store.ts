import type { SimpleFeature } from '../../../../shared/controls/simple-features';
import type { ToolDockMode, ToolDockState, ToolId } from './tool-dock-state';
import { eligibleToolIds, initialToolDockState, reduceToolDock } from './tool-dock-state';

export type ToolDockCause = 'rail' | 'header' | 'external' | 'availability' | 'mode';
export type ToolDockRequestResult = 'applied' | 'queued' | 'ignored';

export interface ToolDockIntent {
  readonly modeEpoch: number;
  readonly sequence: number;
  readonly toolId: ToolId | null;
  readonly cause: ToolDockCause;
}

export interface ToolDockSnapshot {
  readonly state: ToolDockState;
  readonly modeEpoch: number;
  readonly intent: ToolDockIntent | null;
}

export interface ToolDockChange {
  readonly previous: ToolDockState;
  readonly next: ToolDockState;
  readonly cause: ToolDockCause;
  readonly willUnmount?: boolean;
}

export interface ToolModeFocusHandoff {
  readonly mode: ToolDockMode;
  readonly id: ToolId;
}

export interface ToolDockView {
  hasModal(): boolean;
  /** The actual modal owner publishes only after normal trap cleanup and focus return. */
  afterModalFocusReturn: (listener: () => void) => () => void;
  /** Runs only for the current subscription after the real trap's normal focus return and a no-modal recheck. */
  afterModalSettled?(): void;
  /** Recover focus and prune only directly owned root copies before any state is published. */
  beforeChange(change: ToolDockChange): void;
}

export interface ToolOpenAskSource {
  take(count: number): ToolDockRequestResult;
  dispose(): void;
}

/** Renderer disclosure only: there is deliberately no engine, IPC, storage or tool-service port. */
export function createToolDockStore(initial = initialToolDockState()) {
  let snapshot: ToolDockSnapshot = { state: initial, modeEpoch: 0, intent: null };
  let view: ToolDockView | null = null;
  let modalUnsettled = false;
  let viewReady = false;
  let attachment = 0;
  let modalBinding = 0;
  let stopModal: (() => void) | null = null;
  let changingMode: ToolDockMode | null = null;
  let modeFocus: ToolModeFocusHandoff | null = null;
  let sequence = 0;
  let changing = false;
  const listeners = new Set<() => void>();
  let pending: {
    id: ToolId | null;
    cause: ToolDockCause;
    toggle: boolean;
    epoch: number;
    source?: object;
  } | null = null;

  const emit = () => {
    for (const listener of [...listeners]) listener();
  };
  const commit = (next: ToolDockState, cause: ToolDockCause, id: ToolId | null, invalidate = false) => {
    if (changing) throw new Error('A tool disclosure transaction cannot reenter pre-hide recovery.');
    changing = true;
    try {
      view?.beforeChange({ previous: snapshot.state, next, cause });
      const modeEpoch = snapshot.modeEpoch + (invalidate ? 1 : 0);
      if (invalidate) pending = null;
      const structural =
        invalidate || next.selected[next.mode] !== snapshot.state.selected[snapshot.state.mode];
      if (structural) sequence += 1;
      snapshot = {
        state: next,
        modeEpoch,
        intent: structural ? { modeEpoch, sequence, toolId: id, cause } : snapshot.intent,
      };
    } finally {
      changing = false;
    }
    emit();
  };

  const request = (
    id: ToolId | null,
    cause: ToolDockCause,
    toggle = false,
    source?: object,
  ): ToolDockRequestResult => {
    if (id !== null && !eligibleToolIds(snapshot.state).includes(id)) return 'ignored';
    if (changing) throw new Error('A tool disclosure transaction cannot reenter pre-hide recovery.');
    if (!view || !viewReady || changingMode !== null) return 'ignored';
    if (view.hasModal()) modalUnsettled = true;
    if (modalUnsettled) {
      pending = { id, cause, toggle, epoch: snapshot.modeEpoch, ...(source ? { source } : {}) };
      return 'queued';
    }
    const next = reduceToolDock(snapshot.state, { type: 'select', id, toggle });
    const older = pending;
    // Even an admitted no-op selection supersedes an older queued request.
    pending = null;
    if (next === snapshot.state) return cause === 'external' ? 'applied' : 'ignored';
    try {
      commit(next, cause, next.selected[next.mode]);
    } catch (error) {
      pending = older;
      throw error;
    }
    return 'applied';
  };

  const flushPending = (): ToolDockRequestResult => {
    const held = pending;
    if (!held) return 'ignored';
    if (!view || !viewReady) return 'ignored';
    if (view.hasModal()) modalUnsettled = true;
    if (modalUnsettled) return 'queued';
    pending = null;
    if (held.epoch !== snapshot.modeEpoch) return 'ignored';
    try {
      return request(held.id, held.cause, held.toggle, held.source);
    } catch (error) {
      pending = held;
      throw error;
    }
  };

  const bindActualModal = () => {
    const owner = view;
    if (!owner) return;
    const binding = ++modalBinding;
    viewReady = false;
    const previous = stopModal;
    stopModal = null;
    previous?.();
    if (view !== owner || binding !== modalBinding) return;
    const stop = owner.afterModalFocusReturn(() => {
      if (view !== owner || binding !== modalBinding || !viewReady) return;
      // Nested/on-top ownership is rechecked only after the actual owner's normal focus return.
      modalUnsettled = owner.hasModal();
      if (!modalUnsettled) {
        owner.afterModalSettled?.();
        flushPending();
      }
    });
    if (view !== owner || binding !== modalBinding) {
      stop();
      return;
    }
    stopModal = stop;
    viewReady = true;
  };

  return {
    getSnapshot: () => snapshot,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    request,
    focus: (id: ToolId) => {
      // Focusing the stable trigger during pre-hide must not publish a partially completed transaction.
      if (changing) return;
      const state = reduceToolDock(snapshot.state, { type: 'focus', id });
      if (state === snapshot.state) return;
      snapshot = { ...snapshot, state };
      emit();
    },
    setMode(mode: ToolDockMode) {
      const next = reduceToolDock(snapshot.state, { type: 'mode', mode });
      if (next !== snapshot.state) commit(next, 'mode', next.selected[mode], true);
      if (changingMode === mode) changingMode = null;
    },
    /** Prepare the old DOM before Main's authoritative mode is published. Do not expose a new body in the old app. */
    prepareMode(mode: ToolDockMode) {
      const next = reduceToolDock(snapshot.state, { type: 'mode', mode });
      if (next === snapshot.state) {
        if (changingMode === null) return;
        // Main can change away and back before React replaces the app. Renew the retired root epoch in place,
        // rather than waiting for an incoming dock that will never mount or leaving all fresh requests blocked.
        changingMode = null;
        const focus = modeFocus;
        if (focus)
          modeFocus = Object.freeze({
            mode,
            id: eligibleToolIds(next).includes(focus.id) ? focus.id : 'audio',
          });
        const modeEpoch = snapshot.modeEpoch + 1;
        sequence += 1;
        snapshot = {
          state: next,
          modeEpoch,
          intent: { modeEpoch, sequence, toolId: next.selected[mode], cause: 'mode' },
        };
        emit();
        return;
      }
      if (changing) throw new Error('A tool disclosure transaction cannot reenter pre-hide recovery.');
      const previous = snapshot.state;
      modeFocus = null;
      pending = null;
      changingMode = mode;
      // Old callbacks must be obsolete before exact cancellation or focus can synchronously reenter the view.
      snapshot = { ...snapshot, modeEpoch: snapshot.modeEpoch + 1, intent: null };
      changing = true;
      try {
        view?.beforeChange({ previous, next, cause: 'mode', willUnmount: true });
      } finally {
        changing = false;
      }
    },
    stageModeFocus(mode: ToolDockMode, id: ToolId) {
      modeFocus = Object.freeze({ mode, id });
    },
    getModeFocus: () => modeFocus,
    resolveModeFocus() {
      if (modeFocus?.mode !== snapshot.state.mode) return null;
      return {
        handoff: modeFocus,
        id: eligibleToolIds(snapshot.state).includes(modeFocus.id) ? modeFocus.id : ('audio' as const),
      };
    },
    finishModeFocus(expected: ToolModeFocusHandoff) {
      if (modeFocus === expected) modeFocus = null;
    },
    /** Called from the separately owned before-chosen-publication boundary, not after a node disappears. */
    setChosen(chosen: readonly SimpleFeature[]) {
      const next = reduceToolDock(snapshot.state, { type: 'features', chosen });
      if (next === snapshot.state) return;
      commit(next, 'availability', next.selected[next.mode]);
      if (pending?.id && !eligibleToolIds(next).includes(pending.id)) pending = null;
    },
    attach(nextView: ToolDockView) {
      if (view) throw new Error('Only one mounted tool dock may own this controller.');
      const owner = ++attachment;
      view = nextView;
      try {
        bindActualModal();
      } catch (error) {
        if (attachment === owner) {
          view = null;
          viewReady = false;
          modalBinding += 1;
        }
        throw error;
      }
      return () => {
        if (view !== nextView || attachment !== owner) return;
        view = null;
        viewReady = false;
        attachment += 1;
        modalBinding += 1;
        modalUnsettled = false;
        pending = null;
        snapshot = { ...snapshot, modeEpoch: snapshot.modeEpoch + 1, intent: null };
        const stop = stopModal;
        stopModal = null;
        stop?.();
      };
    },
    /** Rebind the actual modal lifecycle without ending the mounted root/ask epochs. */
    rebindModalBoundary: bindActualModal,
    /** Establish in the matched root's mount effect; dispose when that root's mount epoch ends. */
    createAskSource(id: ToolId, atMount: number): ToolOpenAskSource {
      let seen = Number.isSafeInteger(atMount) && atMount >= 0 ? atMount : 0;
      let active = true;
      const epoch = snapshot.modeEpoch;
      const source = {};
      return {
        take(count) {
          if (!active || epoch !== snapshot.modeEpoch || !Number.isSafeInteger(count) || count <= seen)
            return 'ignored';
          const result = request(id, 'external', false, source);
          if (result !== 'ignored') seen = count;
          return result;
        },
        dispose() {
          active = false;
          if (pending?.source === source) pending = null;
        },
      };
    },
    /** The mounted view calls this only after the actual modal is gone and normal focus restoration has run. */
    flushPending,
  };
}

export type ToolDockStore = ReturnType<typeof createToolDockStore>;
/** One renderer run, shared by its mutually exclusive Pro/Simple compositions; never persisted. */
export const toolDockStore = createToolDockStore();
