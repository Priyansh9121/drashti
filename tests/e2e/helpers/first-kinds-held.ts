import type { ElectronApplication, Page } from '@playwright/test';
import { expect } from '@playwright/test';

/**
 * Keeps the kinds the operator window makes by itself while nobody is at work, from ten quiet seconds on
 * (render/warm-up/first-kinds.ts), out of the traces of motionpanels-warm-pipelines.spec.ts and motionpanels.spec.ts: in the
 * first they would hide a kind the warm-up misses, and in the others they would be taken for the window's own. It makes
 * none where there is no Worker, so there is none once the warm-up says it is over; nothing else in that window begins
 * one after that. Asked for as Drashti starts, before its windows load. What comes back checks that the window came to
 * ask, and was held.
 */
export async function withoutFirstKinds(app: ElectronApplication): Promise<(win: Page) => Promise<void>> {
  await app.context().addInitScript(() => {
    const real = globalThis.Worker;
    Object.defineProperty(globalThis, 'Worker', {
      configurable: true,
      get: () => {
        const over = ['end', 'cut'].some(
          (how) => performance.getEntriesByName(`drashti-warm-up:live-${how}`).length > 0,
        );
        if (!over) return real;
        Reflect.set(globalThis, 'firstKindsHeld', true);
        return undefined;
      },
    });
  });
  return async (win) => {
    if ((await win.locator('html').getAttribute('data-chip')) !== 'yes') return;
    await expect
      .poll(() => win.evaluate(() => Reflect.has(globalThis, 'firstKindsHeld')), {
        message: 'what follows the warm-up came, and was held back',
      })
      .toBe(true);
  };
}
