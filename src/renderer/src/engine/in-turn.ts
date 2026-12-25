import { useEngine } from './engine-store';

/* What the operator window's commands (operator/actions.ts) and a remote's taps (web/taps.ts) wait on to go in turn. */

/** Until this window's or page's copy of the engine state has reached `rev`, a second at most. */
export function seen(rev: number): Promise<void> {
  return new Promise((resolve) => {
    if (useEngine.getState().rev >= rev) {
      resolve();
      return;
    }
    const stop = useEngine.subscribe((s) => {
      if (s.rev < rev) return;
      stop();
      clearTimeout(timer);
      resolve();
    });
    const timer = setTimeout(() => {
      stop();
      resolve();
    }, 1000);
  });
}

/** Settled when `promise` is, or after `ms`, whichever comes first. */
export function within(promise: Promise<unknown>, ms: number): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    const done = () => {
      clearTimeout(timer);
      resolve();
    };
    promise.then(done, done);
  });
}
