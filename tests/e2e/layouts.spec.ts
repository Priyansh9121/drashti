import { expect, test } from '@playwright/test';
import { deepStrictEqual } from 'node:assert';
import { LAYOUTS } from '../../src/shared/appearance/appearances';
import { inLayout, inLayoutTitle, layoutsAt, layoutSwitch, withEachLayout } from './layouts';
import { CI_WINDOW } from './window-size';

const ORIGINAL_LAYOUT = process.env['DRASHTI_E2E_LAYOUT'];
const OTHER_WINDOW = { width: 1410, height: 900 };

test.afterEach(() => {
  if (ORIGINAL_LAYOUT === undefined) delete process.env['DRASHTI_E2E_LAYOUT'];
  else process.env['DRASHTI_E2E_LAYOUT'] = ORIGINAL_LAYOUT;
});

test('without a forced Layout, every Layout runs at CI’s window and Saral at the other windows', () => {
  delete process.env['DRASHTI_E2E_LAYOUT'];
  expect(layoutsAt(CI_WINDOW)).toEqual(['saral', 'ek', 'rekha']);
  expect(layoutsAt(OTHER_WINDOW)).toEqual(['saral']);
  expect(withEachLayout([CI_WINDOW, OTHER_WINDOW], (size) => size)).toEqual([
    [CI_WINDOW, 'saral'],
    [CI_WINDOW, 'ek'],
    [CI_WINDOW, 'rekha'],
    [OTHER_WINDOW, 'saral'],
  ]);
});

test('empty and unknown Layout switches are ignored, as in the app', () => {
  for (const layout of ['', 'unknown', 'Ek']) {
    process.env['DRASHTI_E2E_LAYOUT'] = layout;
    expect(layoutsAt(CI_WINDOW)).toEqual(['saral', 'ek', 'rekha']);
    expect(layoutsAt(OTHER_WINDOW)).toEqual(['saral']);
  }
});

for (const layout of LAYOUTS) {
  test(`the ${layout} sweep names and checks the Layout every app starts in, at every window`, () => {
    process.env['DRASHTI_E2E_LAYOUT'] = layout;
    deepStrictEqual(layoutsAt(CI_WINDOW), [layout]);
    expect(layoutsAt(OTHER_WINDOW)).toEqual([layout]);
    expect(withEachLayout([CI_WINDOW, OTHER_WINDOW], (size) => size)).toEqual([
      [CI_WINDOW, layout],
      [OTHER_WINDOW, layout],
    ]);
    inLayout(layout);
    // launchApp applies the annotation after the run's environment, so this is the app's Layout switch.
    const env = { ...process.env, ...layoutSwitch(test.info().annotations) };
    expect(env.DRASHTI_E2E_LAYOUT).toBe(layout);
    expect(inLayoutTitle(layout)).toBe({ saral: '', ek: ' (in Ek)', rekha: ' (in Rekha)' }[layout]);
  });
}
