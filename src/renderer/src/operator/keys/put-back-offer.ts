import { LINE_AFTER_HOLD_MS, LINE_MS } from '../../library/undo/undo';

/*
 * How long Put it back is offered after Clear all (alpha.27, the owner's review of 8 Dec, item 7: "the put back under
 * wallpaper should be there for some time, not for so long"): the Undo line's 10 s (library/undo/undo.ts), then Clear all is
 * back in its place. Its time stands still while the pointer rests on Put it back or the keyboard is on it, and goes on
 * with what it had left, at least 2 s, once both have left, as the Undo line's does. Its end only drops the offer (the
 * engine's dropPutBack, or the practice show's): nothing is put back and nothing taken down, and Oops still has what it
 * had. Until alpha.27 the offer stayed until something else went up.
 */

/** Put it back's time after Clear all: the Undo line's. */
export const OFFER_MS = LINE_MS;
/** Once the pointer and keyboard have both left it, at least this long more. */
export const OFFER_AFTER_HOLD_MS = LINE_AFTER_HOLD_MS;

/** What holds the offer's time still: the pointer on Put it back, or the keyboard on it (its ring showing). */
export type OfferHold = 'pointer' | 'keyboard';

/** A clock and a timer: the window's own, or a test's. `after` gives back what cancels it. */
export interface OfferTimers {
  now: () => number;
  after: (ms: number, run: () => void) => () => void;
}

export interface OfferClock {
  /** Put it back offered (shown): its time from now. */
  start: () => void;
  /** The offer gone another way (pressed, something else up, the bar gone): no drop. */
  stop: () => void;
  /** The pointer or keyboard on Put it back, or gone from it. Letting go of what never held it changes nothing. */
  hold: (hold: OfferHold, on: boolean) => void;
  /** Look at the time again (a test's clock moved on). */
  recheck: () => void;
}

/** One offer's clock: `drop` once its time is up, never while held, never once stopped. */
export function offerClock(drop: () => void, timers: OfferTimers): OfferClock {
  let running = false;
  let due = 0;
  // While held: the time it had left when the hold began (its whole time if offered while held).
  let heldLeft = 0;
  const holds = new Set<OfferHold>();
  let cancel: (() => void) | undefined;
  const stopTimer = () => {
    cancel?.();
    cancel = undefined;
  };
  // A timer that comes early (or a test's held clock) just waits on.
  const tick = (): void => {
    stopTimer();
    if (!running || holds.size > 0) return;
    const left = due - timers.now();
    if (left > 0) {
      cancel = timers.after(left, tick);
      return;
    }
    running = false;
    drop();
  };
  return {
    start: () => {
      running = true;
      due = timers.now() + OFFER_MS;
      heldLeft = OFFER_MS;
      tick();
    },
    stop: () => {
      running = false;
      holds.clear();
      stopTimer();
    },
    hold: (hold, on) => {
      const was = holds.size > 0;
      if (on) holds.add(hold);
      else if (!holds.delete(hold)) return;
      const now = holds.size > 0;
      if (now === was || !running) return;
      if (now) {
        heldLeft = Math.max(0, due - timers.now());
        stopTimer();
        return;
      }
      due = timers.now() + Math.max(heldLeft, OFFER_AFTER_HOLD_MS);
      tick();
    },
    recheck: tick,
  };
}

let clockNow = (): number => performance.now();

/** The operator window's timers (a test can hold its clock: holdOfferClock). */
export const windowTimers: OfferTimers = {
  now: () => clockNow(),
  after: (ms, run) => {
    const timer = setTimeout(run, ms);
    return () => {
      clearTimeout(timer);
    };
  },
};

/** The bar's running offer, for a test's clock to look at again. */
let shown: OfferClock | null = null;

/** The bar's offer running (LayerBar), or no longer. */
export function offerShown(clock: OfferClock, on: boolean): void {
  if (on) shown = clock;
  else if (shown === clock) shown = null;
}

/**
 * Tests only (put-back-offer-test.ts, under a test switch a packaged Drashti never honours): the offer's clock held
 * from now, moved on only by the function given back, so a test sees Put it back at 9 s and Clear all at 10.
 */
export function holdOfferClock(): (ms: number) => void {
  let held = clockNow();
  clockNow = () => held;
  return (ms) => {
    held += ms;
    shown?.recheck();
  };
}
