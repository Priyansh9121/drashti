/*
 * Whether somebody is at work in this window (alpha.31), for the LIVE picture's unseen GPU warm-up, which gives way to
 * them. By the window's own presses, not Chromium's word for them (navigator.userActivation), which holds for some five
 * seconds after each.
 */
/** How long after the last press nobody is. */
const QUIET_MS = 1000;
/** Until when a window has only just started, where one can ask for more. */
const STARTED_MS = 60_000;
/** A pointer that only moves, never still, is waited for no longer than this at a time. */
const MOVES_MS = 5000;
/** A window that is never idle is waited for no longer: each small lot asks again. */
const IDLE_WITHIN_MS = 500;
const USES = ['pointerdown', 'pointermove', 'pointerup', 'keydown', 'wheel', 'dragover'];

/** When the window was last pressed and its pointer last moved, by the page's clock; null until it is watched. */
let pressedAt: number | null = null;
let movedAt = -Infinity;

// eslint-disable-next-line no-restricted-properties -- when this window was last pressed, never a moment of the show
const pageNow = () => performance.now();

/*
 * The operator window's hands are the screens' too (alpha.33): one graphics process draws them all, so a hall screen's
 * unseen drawing gives way to a press here as LIVE's does. Said from page to page, never through Main, which has a press
 * to carry out then: a press or a move at most every TELL_MS, and that the window is open, its opening gone.
 */
type Said = 'pressed' | 'moved' | 'opened' | 'opened?';
const TELL_MS = 200;
/** A window that never says it is open (a node has none, or it was closed) is waited for so long. */
const OPENS_WITHIN_MS = 20_000;
let line: BroadcastChannel | null = null;
const toldAt = { pressed: -Infinity, moved: -Infinity };
let opened = false;
const listeners = new Set<() => void>();

function heardHands(moved: boolean): void {
  if (moved) movedAt = pageNow();
  else pressedAt = pageNow();
  if (!moved) for (const listener of listeners) listener();
}

function used(event: Event): void {
  const moved = event.type === 'pointermove' && !(event as PointerEvent).buttons;
  heardHands(moved);
  const said = moved ? 'moved' : 'pressed';
  if (!line || pageNow() - toldAt[said] < TELL_MS) return;
  toldAt[said] = pageNow();
  line.postMessage(said satisfies Said);
}

/** `listener` at each press, here or as the operator window says, until what comes back is called. */
export function onHands(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function watch(): void {
  if (pressedAt !== null) return;
  pressedAt = pageNow();
  for (const use of USES) window.addEventListener(use, used, { capture: true, passive: true });
}

const channel = (): BroadcastChannel | null =>
  typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('drashti-hands');

/** The operator window, from its start: says its hands to the screens. What comes back says that it is open. */
export function tellHands(): () => void {
  watch();
  if (line) return () => undefined;
  line = channel();
  line?.addEventListener('message', ({ data }: MessageEvent<Said>) => {
    if (data === 'opened?' && opened) line?.postMessage('opened' satisfies Said);
  });
  return () => {
    opened = true;
    line?.postMessage('opened' satisfies Said);
  };
}

/** A screen's page: hears them. Resolves once the operator window is open, or has not said so for long. */
export function hearHands(): Promise<void> {
  watch();
  line ??= channel();
  return new Promise((resolve) => {
    // eslint-disable-next-line no-restricted-syntax -- only when the unseen warm-up may begin: it decides no frame
    const limit = setTimeout(resolve, OPENS_WITHIN_MS);
    line?.addEventListener('message', ({ data }: MessageEvent<Said>) => {
      if (data === 'pressed' || data === 'moved') heardHands(data === 'moved');
      if (data !== 'opened') return;
      clearTimeout(limit);
      resolve();
    });
    line?.postMessage('opened?' satisfies Said);
  });
}

/**
 * Once nobody has pressed for `quietMs` (counted from the first call at the earliest), and the window is idle. In the
 * window's first minute that moment is `atStartMs`. A pointer that only moves is waited for no longer than a moment.
 */
export function handsOff(atStartMs = QUIET_MS, quietMs = QUIET_MS): Promise<void> {
  watch();
  const movesUntil = pageNow() + MOVES_MS;
  return new Promise((resolve) => {
    const look = () => {
      const now = pageNow();
      const quiet = now < STARTED_MS ? atStartMs : quietMs;
      const left =
        Math.max((pressedAt ?? 0) + quiet, now < movesUntil ? movedAt + Math.min(quiet, QUIET_MS) : 0) - now;
      // eslint-disable-next-line no-restricted-syntax -- paces the unseen warm-up's drawing: no frame waits on it
      if (left > 0) setTimeout(look, left);
      else
        // eslint-disable-next-line no-restricted-syntax -- the same: it says when nobody presses, and draws nothing
        requestIdleCallback(
          () => {
            resolve();
          },
          { timeout: IDLE_WITHIN_MS },
        );
    };
    look();
  });
}
