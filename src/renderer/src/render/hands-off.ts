/*
 * Whether somebody is at work in this window (alpha.31), for the LIVE picture's unseen GPU warm-up, which gives way to
 * them. By the window's own presses, not Chromium's word for them (navigator.userActivation), which holds for some five
 * seconds after each.
 */
/** How long after the last press nobody is. */
const QUIET_MS = 1000;
const USES = ['pointerdown', 'pointermove', 'pointerup', 'keydown', 'wheel', 'dragover'];

/** When the window was last used, by the page's clock; null until it is watched. */
let usedAt: number | null = null;
const quietIn = () => (usedAt ?? performance.now()) + QUIET_MS - performance.now();

/** Somebody pressed, typed, scrolled or moved the pointer a moment ago. */
export const handsOn = (): boolean => quietIn() > 0;

/** Once nobody has for a moment (counted from the first call at the earliest), and the window is idle. */
export function handsOff(): Promise<void> {
  if (usedAt === null) {
    const used = () => {
      usedAt = performance.now();
    };
    used();
    for (const use of USES) window.addEventListener(use, used, { capture: true, passive: true });
  }
  return new Promise((resolve) => {
    const look = () => {
      // eslint-disable-next-line no-restricted-syntax -- paces the unseen warm-up's drawing: no frame waits on it
      if (handsOn()) setTimeout(look, quietIn());
      else
        requestIdleCallback(() => {
          resolve();
        });
    };
    look();
  });
}
