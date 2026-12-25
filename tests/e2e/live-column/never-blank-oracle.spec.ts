import { expect, test } from '@playwright/test';
import { dispatch } from '../helpers/seeing/hall-looks';
import {
  launchApp,
  letTimePass,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  setUpScreen,
  type PageGlobals,
} from '../helpers/helpers';
import {
  faultsOf,
  recordNeverBlank,
  said,
  screenOf,
  spansIn,
  summaryLines,
} from '../helpers/seeing/never-blank';

/*
 * The "never blank" oracle itself (never-blank.ts), proved on faults made on purpose, so a green recording means the
 * screens held and not that the recorder saw nothing (alpha.30, for A30-MODE-SWITCH-FLICKER and A30-ALL-COMBINATIONS):
 * a still second, nothing found; Black-out on the hall for a moment, black frames and black read back by Main; a white
 * flash over the operator window for two frames, a flicker; the hall's page held 300 ms, a gap. A strict local run: in
 * the suite with A30_NEVER_BLANK=1 (playwright.config.ts).
 */

test('the never-blank oracle finds nothing on still screens, and finds Black-out, a two-frame flash and a held page', async () => {
  test.setTimeout(180_000);
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1' });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await setUpScreen(win);
    const hall = await outputPage(app);
    await outputReady(hall);
    // White words on black: neither black nor blank (never-blank.ts FLAT), so Black-out is a change.
    const id = await win.evaluate(async () => {
      const made = await (globalThis as PageGlobals).drashti.library.newFromWords(
        'Placeholder oracle',
        'Placeholder words for the oracle',
      );
      if (!made.ok) throw new Error(made.message);
      return made.id;
    });
    await dispatch(win, { type: 'goLive', presentationId: id, slideIndex: 0 });
    await expect(hall.getByTestId('output-root')).toContainText('Placeholder words for the oracle');
    await letTimePass(win, 1000, 'the hall settled on the slide');
    const rec = await recordNeverBlank(
      app,
      [
        { name: 'operator', page: win },
        { name: 'hall', page: hall },
      ],
      { readback: true },
    );
    await letTimePass(win, 1000, 'a still second: nothing may be found in it');
    const blackout = rec.mark('black-out');
    await dispatch(win, { type: 'setBlackout', on: true });
    await letTimePass(win, 800, 'Black-out held');
    await dispatch(win, { type: 'setBlackout', on: false });
    await expect(hall.getByTestId('output-root')).toContainText('Placeholder words for the oracle');
    await letTimePass(win, 800, 'the hall back on the slide');
    const flash = rec.mark('flash');
    await win.evaluate(async () => {
      const cover = document.createElement('div');
      cover.style.cssText = 'position:fixed;inset:0;background:#fff;z-index:2147483647';
      document.body.append(cover);
      const frame = () => new Promise<void>((done) => requestAnimationFrame(() => done()));
      await frame();
      await frame();
      cover.remove();
      await frame();
    });
    await letTimePass(win, 500, 'the window back');
    const hold = rec.mark('hold');
    await hall.evaluate(() => {
      const end = performance.now() + 300;
      while (performance.now() < end) {
        // The hall's page held, as a long task holds it.
      }
    });
    await letTimePass(win, 500, 'the hall drawing again');
    const report = await rec.stop();
    console.log(`A30_NEVER_BLANK_ORACLE\n  ${summaryLines(report).join('\n  ')}`);
    const hallFaults = faultsOf(screenOf(report, 'hall'));
    const operatorFaults = faultsOf(screenOf(report, 'operator'));
    // Nothing in the still second.
    for (const [name, faults] of [
      ['hall', hallFaults],
      ['operator', operatorFaults],
    ] as const)
      for (const [kind, spans] of Object.entries(faults))
        expect(said(report, spansIn(spans, report.since, blackout)), `${name}'s ${kind} while still`).toEqual(
          [],
        );
    expect(said(report, spansIn(hallFaults.black, blackout, flash)), 'Black-out: black frames').not.toEqual(
      [],
    );
    expect(said(report, spansIn(hallFaults.readBack, blackout, flash)), 'Black-out: read back').not.toEqual(
      [],
    );
    expect(
      said(report, spansIn(operatorFaults.transient, flash, hold)),
      'the flash: a flicker of the window',
    ).not.toEqual([]);
    expect(
      spansIn(hallFaults.gaps, hold, report.until).some((g) => g.ms >= 250),
      `the held page: a gap (${said(report, hallFaults.gaps).join('; ')})`,
    ).toBe(true);
  } finally {
    await app.close();
  }
});
