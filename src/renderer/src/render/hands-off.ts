/*
 * Whether somebody is at work in this window (alpha.31), for the LIVE picture's unseen GPU warm-up, which gives way to
 * them. By the window's own presses, not Chromium's word for them (navigator.userActivation), which holds for some five
 * seconds after each.
 */
/** How long after the last press nobody is. */
const QUIET_MS = 1000;
/** A pointer that only moves, never still, is waited for no longer than this at a time. */
const MOVES_MS = 5000;
const IDLE_WITHIN_MS = 2000;
const USES = ['pointerdown', 'pointermove', 'pointerup', 'keydown', 'wheel', 'dragover'];

/** When the window was last pressed and its pointer last moved, by the page's clock; null until it is watched. */
let pressedAt: number | null = null;
let movedAt = -Infinity;

function used(event: Event): void {
  if (event.type === 'pointermove' && !(event as PointerEvent).buttons) movedAt = performance.now();
  else pressedAt = performance.now();
}

/** Once nobody has pressed for a moment (counted from the first call at the earliest), and the window is idle. */
export function handsOff(): Promise<void> {
  if (pressedAt === null) {
    pressedAt = performance.now();
    for (const use of USES) window.addEventListener(use, used, { capture: true, passive: true });
  }
  const movesUntil = performance.now() + MOVES_MS;
  return new Promise((resolve) => {
    const look = () => {
      const now = performance.now();
      const left = Math.max(pressedAt ?? 0, now < movesUntil ? movedAt : 0) + QUIET_MS - now;
      // eslint-disable-next-line no-restricted-syntax -- paces the unseen warm-up's drawing: no frame waits on it
      if (left > 0) setTimeout(look, left);
      else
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
