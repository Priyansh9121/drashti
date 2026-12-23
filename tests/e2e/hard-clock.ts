import type { ElectronApplication, Page } from '@playwright/test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/*
 * A computer whose clock is wrong, and is set right in the middle of a sabha: Drashti's own Date is moved, in its main
 * process and in every page of it, never this computer's clock. Its monotonic clock and its timers go on, as they do
 * when a real clock is set.
 */

/** Date, moved by globalThis.hardClock.by (ms): the same words for the main process (loaded before it) and a page. */
const MOVED = `(() => {
  if (globalThis.hardClock) return;
  const Real = globalThis.Date;
  const real = Real.now.bind(Real);
  const hard = (globalThis.hardClock = { by: 0 });
  Real.now = () => real() + hard.by;
  globalThis.Date = new Proxy(Real, {
    construct: (t, args, self) => Reflect.construct(t, args.length === 0 ? [real() + hard.by] : args, self === globalThis.Date ? t : self),
    apply: () => new Real(real() + hard.by).toString(),
  });
})();`;

interface HardClock {
  hardClock?: { by: number };
}

/** What a Drashti whose clock will be moved is started with (launchApp's chromiumArgs). */
export function movedClockArgs(): string[] {
  const file = join(mkdtempSync(join(tmpdir(), 'drashti-clock-')), 'clock.cjs');
  writeFileSync(file, MOVED);
  return ['-r', file];
}

/** Every page of this Drashti, with the moved Date in it. */
async function pages(app: ElectronApplication): Promise<Page[]> {
  const all = app.windows().filter((p) => !p.isClosed());
  await Promise.all(all.map((p) => p.evaluate(MOVED)));
  return all;
}

/** The computer's clock set `by` ms from its own, for the whole of Drashti at once. */
export async function setClockBy(app: ElectronApplication, by: number): Promise<void> {
  const all = await pages(app);
  const set = (by: number) => {
    const { hardClock } = globalThis as HardClock;
    if (!hardClock) throw new Error('its Date cannot be moved');
    hardClock.by = by;
  };
  await Promise.all([
    app.evaluate((_e, by) => {
      const { hardClock } = globalThis as HardClock;
      if (!hardClock) throw new Error('its Date cannot be moved');
      hardClock.by = by;
    }, by),
    ...all.map((p) => p.evaluate(set, by)),
  ]);
}
