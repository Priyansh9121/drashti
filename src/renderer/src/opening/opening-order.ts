import { OPENING_UNSEEN_HOLD_MS } from '../../../shared/wallpapers/opening';

/*
 * Drashti's start in the operator window with the opening's photo over it: what may happen when, decided here from what
 * the window knows, so a unit test can hold the order (OpeningAtStart.tsx follows it).
 *
 * The window underneath starts as soon as the photo's cover has drawn its first frame, never later: its controls, its
 * first data and its first drawing are the heaviest work of the start. The photo stands for its second, and until that
 * work is done (the window has opened: its controls drawn with their first data, the page then idle), and then the window
 * is simply there. Nothing in the opening moves (alpha.33, the owner's word of 29 Dec 2026), so it waits for nothing
 * else: not for the hall's screens to draw, nor for the window's frames to come evenly, as it did while it moved.
 *
 * The LIVE picture's GPU warm-up begins only once the opening has gone and nobody presses or types (alpha.31:
 * LivePreview.tsx, render/warm-up/warm-groups.ts): it takes seconds on a slow computer, and the window comes first.
 */

/** What the operator window knows as Drashti starts. */
export interface StartFacts {
  /** The main process's answer: not yet, no opening, or it plays. */
  plan: 'asking' | 'none' | 'plays';
  /** The opening has drawn its first frame over the window. */
  covered: boolean;
  /** The window underneath has opened: its controls drawn with their first data, the page then idle (ui/movement/motion.ts). */
  windowOpened: boolean;
  /** It has stood for OPENING_START_HOLD_MS: the window's limit. */
  startWaitedOut: boolean;
  /**
   * The window was covered from its start and is not yet on screen (alpha.28, a-openshown: a Mac with one display, a
   * show screen restored over it; OPENING_UNSEEN_HOLD_MS at most). Always false otherwise.
   */
  windowUnseen: boolean;
  /** It ended: a key, a click, or by itself. */
  ended: boolean;
}

/** Whether the opening stands on, its second over or not: until the window underneath has opened, or its limit. */
export function openingHolds(f: StartFacts): boolean {
  if (f.plan !== 'plays' || f.ended) return false;
  // Covered from its start: until the window is on screen, past the other limit (it has one of its own).
  return f.windowUnseen || !(f.windowOpened || f.startWaitedOut);
}

/** Whether the window underneath may start (the App mounts): at once with no opening, else once that covers it. */
export function windowMayStart(f: StartFacts): boolean {
  return f.plan === 'none' || f.ended || (f.plan === 'plays' && f.covered);
}

/**
 * Covered from its start, wait for the window to be on screen OPENING_UNSEEN_HOLD_MS at most: `over` then, and it
 * plays as at any start. Not covered, no timer at all. Returns what stops waiting (the window came on screen first).
 */
export function waitToBeSeen(
  unseen: boolean,
  over: () => void,
  limitMs: number = OPENING_UNSEEN_HOLD_MS,
): () => void {
  if (!unseen) return () => undefined;
  const limit = setTimeout(over, limitMs);
  return () => {
    clearTimeout(limit);
  };
}

/** The longest a photo that is not up holds the window up, once that has opened. */
const PHOTO_WAIT_MS = 600;

/**
 * How long until the opening goes (ms, from `now`), or null while it holds: what is up stands its whole time
 * (`lasts`, from when it was up); what is not up yet is waited for PHOTO_WAIT_MS more.
 */
export function goesIn(held: boolean, up: { at: number; lasts: number } | null, now: number): number | null {
  if (held) return null;
  return up ? Math.max(0, up.at + up.lasts - now) : PHOTO_WAIT_MS;
}

/** Start the app underneath the opening once its cover can draw. */
export function afterCoverFrame(covered: () => void): () => void {
  let waiting = true;
  const cancel = () => {
    waiting = false;
    cancelAnimationFrame(frame);
    clearTimeout(limit);
  };
  const ready = () => {
    if (!waiting) return;
    cancel();
    covered();
  };
  const frame = requestAnimationFrame(ready);
  // A minimized or covered window can stop getting frames. The cover is already mounted.
  const limit = setTimeout(ready, 100);
  return cancel;
}
