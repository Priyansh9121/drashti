import { useEffect, useReducer } from 'react';
import { timeLeft } from '../../../../shared/words/format';
import { cx } from '../drawing/cx';

/** It is said once this much time has gone by and this much of the work is done: before, it would be a guess. */
const AFTER_MS = 8000;
const AFTER_DONE = 0.03;

interface Reckoned {
  /** When this window first saw the work, and how far it was then. */
  from: { at: number; done: number } | null;
  /** How far it was when it was last seen. */
  last: number;
  /** How long the rest takes at the pace since (ms); null while that cannot be told. */
  left: number | null;
}
export const NOT_SEEN: Reckoned = { from: null, last: 0, left: null };
/** Reckoned again at `now` (ms), the work being `done` (0 to 1; null while unknown). Going back, it is other work. */
export function reckon(
  { from: was, last }: Reckoned,
  { now, done }: { now: number; done: number | null },
): Reckoned {
  if (done === null) return NOT_SEEN;
  const from = was && done >= last ? was : { at: now, done };
  const passed = now - from.at;
  const came = done - from.done;
  return {
    from,
    last: done,
    left: passed < AFTER_MS || came < AFTER_DONE || done >= 1 ? null : (passed / came) * (1 - done),
  };
}

/**
 * The time left of work now `done` (0 to 1; null while unknown). Not read out: the bar beside it says how far the work
 * is, and these words change by themselves.
 */
export function TimeLeft({ done, className }: { done: number | null; className?: string }) {
  const [{ left }, see] = useReducer(reckon, NOT_SEEN);
  useEffect(() => {
    see({ now: performance.now(), done });
  }, [done]);
  return left === null ? null : (
    <span aria-hidden="true" className={cx('shrink-0 text-xs text-muted', className)} data-testid="time-left">
      {timeLeft(left)}
    </span>
  );
}
