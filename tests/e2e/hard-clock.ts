import { type ElectronApplication, expect, type Page } from '@playwright/test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/*
 * A computer whose clock is wrong, and is set right in the middle of a sabha: Drashti's own Date is moved, in its main
 * process and in every page of it, never this computer's clock. Its monotonic clock and its timers go on, as they do
 * when a real clock is set.
 */

/**
 * Date, moved by globalThis.hardClock.by (ms), and by `next` from the moment `at` on, by this computer's own clock: every
 * process at the same instant, as when a real clock is set, however long a busy computer takes to tell them all. The
 * same words for the main process (loaded before it) and a page.
 */
const MOVED = `(() => {
  if (globalThis.hardClock) return;
  const Real = globalThis.Date;
  const real = Real.now.bind(Real);
  const hard = (globalThis.hardClock = { by: 0, next: 0, at: Infinity, real });
  const set = () => {
    const now = real();
    if (now >= hard.at) [hard.by, hard.at] = [hard.next, Infinity];
    return now + hard.by;
  };
  Real.now = set;
  globalThis.Date = new Proxy(Real, {
    construct: (t, args, self) => Reflect.construct(t, args.length === 0 ? [set()] : args, self === globalThis.Date ? t : self),
    apply: () => new Real(set()).toString(),
  });
})();`;

interface HardClock {
  hardClock?: { by: number; next: number; at: number; real: () => number };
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

/**
 * The computer's clock set `by` ms from its own, for the whole of Drashti at once, `ahead` ms from now: all are told
 * before then. Done once it is set; what it was set at, by this computer's own clock.
 */
export async function setClockBy(app: ElectronApplication, by: number, ahead = 1500): Promise<number> {
  const all = await pages(app);
  const at = Date.now() + ahead;
  const set = ({ by, at }: { by: number; at: number }) => {
    const { hardClock } = globalThis as HardClock;
    if (!hardClock) throw new Error('its Date cannot be moved');
    Object.assign(hardClock, { next: by, at });
    return hardClock.real();
  };
  const told = await Promise.all([
    app.evaluate(
      (_e, { by, at }) => {
        const { hardClock } = globalThis as HardClock;
        if (!hardClock) throw new Error('its Date cannot be moved');
        Object.assign(hardClock, { next: by, at });
        return hardClock.real();
      },
      { by, at },
    ),
    ...all.map((p) => p.evaluate(set, { by, at })),
  ]);
  const last = Math.max(...told);
  if (last >= at)
    throw new Error(
      `the computer was too busy to set its clock everywhere at once: ${String(last - at)} ms late`,
    );
  await expect.poll(() => Date.now(), { intervals: [10] }).toBeGreaterThan(at);
  return at;
}
