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
const IDLE_WITHIN_MS = 2000;
const USES = ['pointerdown', 'pointermove', 'pointerup', 'keydown', 'wheel', 'dragover'];

/** When the window was last pressed and its pointer last moved, by the page's clock; null until it is watched. */
let pressedAt: number | null = null;
let movedAt = -Infinity;

// eslint-disable-next-line no-restricted-properties -- when this window was last pressed, never a moment of the show
const pageNow = () => performance.now();

function used(event: Event): void {
  if (event.type === 'pointermove' && !(event as PointerEvent).buttons) movedAt = pageNow();
  else pressedAt = pageNow();
}

/**
 * Once nobody has pressed for a moment (counted from the first call at the earliest), and the window is idle. In the
 * window's first minute that moment is `atStartMs`.
 */
export function handsOff(atStartMs = QUIET_MS): Promise<void> {
  if (pressedAt === null) {
    pressedAt = pageNow();
    for (const use of USES) window.addEventListener(use, used, { capture: true, passive: true });
  }
  const movesUntil = pageNow() + MOVES_MS;
  return new Promise((resolve) => {
    const look = () => {
      const now = pageNow();
      const left =
        Math.max(pressedAt ?? 0, now < movesUntil ? movedAt : 0) +
        (now < STARTED_MS ? atStartMs : QUIET_MS) -
        now;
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
