import type { ElectronApplication, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  killApp,
  launchApp,
  letTimePass,
  liveWarmUpOver,
  operatorPage,
  operatorReady,
  outputPage,
  relaunchApp,
  setUpScreen,
} from '../helpers/helpers';
import { logLines } from '../helpers/log-lines';

/*
 * No GPU warm-up at a start whose drawing an earlier one already made (alpha.31, main/outputs/warm-up/warmed-before.ts): the
 * hall screen draws the show at once and the LIVE picture warms nothing up, once each has drawn its warm-up whole on
 * this computer; and a start after a crash warms both up again. What else brings it back (another Drashti, chip or
 * driver, the shader cache gone, the GPU process stopped) is warmed-before.test.ts's.
 */

const SCREENS = {
  DRASHTI_WINDOWED_OUTPUTS: '1',
  DRASHTI_EXTRA_DISPLAYS: '1',
  // Off in the app until the check of the system's own store is in (main/index.ts, skipsProven).
  DRASHTI_TEST_WARMED_BEFORE: '1',
};
const NONE =
  /Warm-up of output ".+": none of its own, an earlier start drew it whole with this Drashti and graphics chip$/u;

/** A page's warm-up marks for a trace (render/warm-up/WarmUp.tsx). */
const warmUpMarks = (page: Page) =>
  page.evaluate(() =>
    performance
      .getEntriesByType('mark')
      .map((m) => m.name)
      .filter((name) => name.startsWith('drashti-warm-up')),
  );

/** What Main has kept of the warm-ups drawn whole: whose. */
const kept = (userData: string): string[] => {
  const file = join(userData, 'warmed-before.json');
  return existsSync(file) ? Object.keys(JSON.parse(readFileSync(file, 'utf8')) as object).sort() : [];
};

/**
 * A start with its hall screen up, its warm-ups over or none: how the hall's ended, and each page's marks. `live`: LIVE
 * warms up. It begins beside the show since alpha.33, once the hall's is over and nobody has pressed for five seconds:
 * where it is to have none, it is given twice as long to begin one.
 */
async function started(app: ElectronApplication, live = true) {
  const win = await operatorPage(app);
  await operatorReady(win);
  const out = await outputPage(app);
  const root = out.getByTestId('output-root');
  await expect(root).toHaveAttribute('data-warm-up', /^(?:done|not-needed)$/u, { timeout: 90_000 });
  if (live) await liveWarmUpOver(win);
  else await letTimePass(win, 10_000, 'a warm-up of LIVE would begin in it');
  return {
    hall: await root.getAttribute('data-warm-up'),
    marks: [...(await warmUpMarks(out)), ...(await warmUpMarks(win))],
  };
}

test('a start after one that drew its warm-ups whole draws the show at once, with none of its own; after a crash they are drawn again', async () => {
  // CI's Windows draws in software, where nothing warms up (warm-up-choice.ts): there is nothing to keep.
  test.skip(process.platform !== 'darwin', 'a graphics chip of its own is needed');
  test.setTimeout(480_000);
  const first = await launchApp(SCREENS);
  const { userData } = first;
  // Each start warms up what none before it drew whole, until both were: at once, but a busy computer may stop one short
  // (never kept, warmed-before.test.ts), and it is drawn again at the next.
  for (let n = 1; kept(userData).length < 2; n++) {
    expect(n, 'starts until the hall and LIVE were both drawn whole').toBeLessThanOrEqual(3);
    const { app } = n === 1 ? first : await relaunchApp(userData, SCREENS);
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      const had = kept(userData);
      if (n === 1) await setUpScreen(win, 'Main Hall', 0);
      const was = await started(app, !had.includes('live'));
      expect(was.hall).toBe(had.includes('hall') ? 'not-needed' : 'done');
      expect(was.marks.includes('drashti-warm-up:output')).toBe(!had.includes('hall'));
      expect(was.marks.includes('drashti-warm-up:live')).toBe(!had.includes('live'));
      // Kept 10 s after each ended, and no later.
      await expect
        .poll(() => kept(userData).length, { timeout: 15_000 })
        .toBe(2)
        .catch(() => undefined);
    } finally {
      await app.close();
    }
  }
  // As the app is for now: every start warms up, whatever is kept.
  const off = await relaunchApp(userData, { ...SCREENS, DRASHTI_TEST_WARMED_BEFORE: '0' });
  try {
    const was = await started(off.app);
    expect(was.hall).toBe('done');
    expect(was.marks).toEqual(expect.arrayContaining(['drashti-warm-up:output', 'drashti-warm-up:live']));
  } finally {
    await off.app.close();
  }
  const next = await relaunchApp(userData, SCREENS);
  try {
    expect(await started(next.app, false)).toEqual({ hall: 'not-needed', marks: [] });
    await expect.poll(() => logLines(userData).filter((line) => NONE.test(line)).length).toBe(1);
  } finally {
    await killApp(next.app);
  }
  const afterCrash = await relaunchApp(userData, SCREENS);
  try {
    const was = await started(afterCrash.app);
    expect(was.hall).toBe('done');
    expect(was.marks).toEqual(expect.arrayContaining(['drashti-warm-up:output', 'drashti-warm-up:live']));
  } finally {
    await afterCrash.app.close();
  }
});
