import { useEffect, useState } from 'react';
import { onceDrawnAndIdle } from '../../render/once-drawn-idle';

/**
 * A part of the studio its first frame does not need, as a chunk of its own (sc-pstart, for the owner's older Intel
 * Macs; tests/e2e/page-weight.spec.ts): the templates' gallery, and the question about changes not saved. Asked for once
 * the studio has drawn and is idle, so it is there before it is wanted and opens at once; wanted sooner, asked for then.
 * Null until it is there. `failed` when it is wanted and could not be loaded: the studio stays as it is and says so.
 */
export function useLaterPart<T>(load: () => Promise<T>, wanted: boolean, failed: () => void): T | null {
  const [loaded, setLoaded] = useState<T | null>(null);
  const there = loaded !== null;
  useEffect(() => {
    if (there) return;
    let gone = false;
    const ask = () => {
      void load().then(
        (part) => {
          if (!gone) setLoaded(() => part);
        },
        () => {
          if (!gone && wanted) failed();
        },
      );
    };
    let cancel: (() => void) | undefined;
    if (wanted) ask();
    else if (typeof requestAnimationFrame === 'function') cancel = onceDrawnAndIdle(ask);
    return () => {
      gone = true;
      cancel?.();
    };
  }, [there, load, wanted, failed]);
  return loaded;
}
