import {
  createOperatorRuntime,
  type OperatorMode,
  type OperatorPort,
  type OperatorRequest,
} from './operator-runtime';
import { prepareOperatorSpring } from './operator-spring';
import { ownToggleKnob, toggleKnobFrames } from './operator-toggle';

export interface EditorToggleSnapshot {
  knob: HTMLSpanElement;
  checked: boolean;
  left: number;
  finalLeft: number;
}
export interface EditorToggleAnimation {
  cancel: () => void;
  complete: () => void;
  finished: Promise<unknown>;
}
export interface EditorTogglePort<Target extends object> extends Omit<OperatorPort, 'create'> {
  read: (target: Target) => EditorToggleSnapshot | null;
  duration: (token: '--dur-move' | '--dur-hover', knob: HTMLSpanElement) => number;
  animate: (
    knob: HTMLSpanElement,
    frames: readonly string[],
    mode: Exclude<OperatorMode, 'off'>,
    durationMs: number,
  ) => EditorToggleAnimation;
}

/** D-01 only, using the operator's gates, bounded leases and exact existing-knob ownership. */
export function createEditorToggleRuntime<Target extends object>(port: EditorTogglePort<Target>) {
  prepareOperatorSpring();
  const now = port.now ?? (() => performance.now());
  const keys = new WeakMap<Target, object>();
  const plans = new WeakMap<
    OperatorRequest,
    {
      target: Target;
      knob: HTMLSpanElement;
      frames: readonly string[];
    }
  >();
  let pending: { target: Target; snapshot: EditorToggleSnapshot; at: number } | null = null;
  let disposed = false;
  let knobAnimationStarts = 0;
  let activeKnobs = 0;
  const runtime = createOperatorRuntime({
    ...port,
    create: (request, mode, done) => {
      const plan = plans.get(request);
      if (!plan) throw new Error('Missing D-01 native knob plan');
      const paint = ownToggleKnob(plan.knob);
      activeKnobs++;
      let animation: EditorToggleAnimation | undefined;
      let cancelled = false;
      const cancel = () => {
        if (cancelled) return;
        cancelled = true;
        animation?.cancel();
        paint.remove();
        activeKnobs--;
      };
      try {
        knobAnimationStarts++;
        animation = port.animate(plan.knob, plan.frames, mode, request.durationMs);
        void animation.finished.then(done, done);
        return {
          cancel,
          finish: () => animation?.complete(),
          visible: () => port.read(plan.target)?.knob === plan.knob,
        };
      } catch (error) {
        cancel();
        throw error;
      }
    },
  });
  const inputAllowed = () => {
    const f = port.facts();
    return (
      !disposed &&
      f.mode !== 'off' &&
      !f.reduced &&
      f.opened &&
      f.visible &&
      f.sinceShow > 800 &&
      f.finePointer &&
      f.recentInput === 'pointer'
    );
  };
  const settle = () => runtime.cancelAll(() => true);
  const cancel = () => {
    pending = null;
    settle();
  };
  return {
    capture: (target: Target | null) => {
      pending = null;
      if (!target || !inputAllowed()) return false;
      const snapshot = port.read(target);
      if (!snapshot) return false;
      pending = { target, snapshot, at: now() };
      return true;
    },
    changed: (target: Target) => {
      const before = pending;
      if (before?.target !== target) return false;
      pending = null;
      if (!inputAllowed() || now() - before.at >= 500) return false;
      const current = port.read(target);
      if (current?.knob !== before.snapshot.knob || current.checked === before.snapshot.checked) return false;
      let key = keys.get(target);
      if (!key) {
        key = {};
        keys.set(target, key);
      }
      const facts = port.facts();
      const lively = facts.mode === 'lively' && facts.chip;
      const request: OperatorRequest = {
        key,
        item: 'D-01',
        cause: 'pointer',
        pointerOnly: true,
        durationMs: port.duration(lively ? '--dur-move' : '--dur-hover', current.knob),
        safe: () => !disposed && port.read(target)?.knob === current.knob,
      };
      plans.set(request, {
        target,
        knob: current.knob,
        frames: toggleKnobFrames(before.snapshot.left, current.finalLeft),
      });
      return runtime.play(request);
    },
    settle,
    cancel,
    sync: () => {
      if (!inputAllowed()) pending = null;
      runtime.sync();
    },
    destroy: () => {
      disposed = true;
      pending = null;
      runtime.destroy();
    },
    observation: () => ({ ...runtime.observation(), knobAnimationStarts, activeKnobs }),
  };
}
