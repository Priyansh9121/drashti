import { createElement, useEffect, useState, type ComponentType } from 'react';
import { onceDrawnAndIdle } from '../render/warm-up/once-drawn-idle';

/**
 * Code that a window's start does without, a dialog's, a gallery's or a panel's, in a chunk of its own (sc-pstart, for
 * the owner's older Intel Macs; tests/e2e/start-and-quit/page-weight.spec.ts). Read ahead, it is there in the drawing that opens it.
 *
 * Never React's lazy(): that waits a turn even for code that is there, and React holds what follows an empty Suspense
 * back for 300 ms, so a dialog whose code had been read ahead took a third of a second the first time it was opened.
 */
export function chunk31<M extends object>(ask: () => Promise<M>) {
  let now: M | undefined;
  /** Asks for it ahead (operator/LazyDialogs.tsx). */
  const load = () => ask().then((code) => (now = code));

  /**
   * It, or undefined until it is there: asked for once the window is idle, or at once when `wanted`; `failed` when it
   * is wanted and could not be loaded.
   */
  const useCode = (wanted: boolean, failed: (why: Error) => void): M | undefined => {
    const [, drawAgain] = useState(now);
    const code = now;
    useEffect(() => {
      if (code) return;
      let gone = false;
      let cancel: (() => void) | undefined;
      const get = () => {
        load().then(
          (there) => {
            if (!gone) drawAgain(there);
          },
          (why: unknown) => {
            if (!gone && wanted) failed(why instanceof Error ? why : new Error(String(why)));
          },
        );
      };
      if (wanted) get();
      else if (typeof requestAnimationFrame === 'function') cancel = onceDrawnAndIdle(get);
      return () => {
        gone = true;
        cancel?.();
      };
    }, [code, wanted, failed]);
    return code;
  };

  /** A component of it, for what is drawn only while open: `Meanwhile` until its code is there. */
  const part = <P extends object>(
    named: (code: M) => ComponentType<P>,
    Meanwhile: ComponentType<P> = () => null,
  ) =>
    function Part(props: P) {
      const [broken, setBroken] = useState<Error | null>(null);
      const code = useCode(true, setBroken);
      // To the window's boundary, as an error of its own drawing.
      if (broken) throw broken;
      return createElement(code ? named(code) : Meanwhile, props);
    };

  return { load, part, useCode };
}
