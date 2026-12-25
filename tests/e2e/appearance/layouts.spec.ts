import { expect, test } from '@playwright/test';
import { inLayout, inLayoutTitle, layoutsAt, withEachLayout } from '../helpers/seeing/layouts';
import { CI_WINDOW } from '../helpers/seeing/window-size';

const OTHER_WINDOW = { width: 1410, height: 900 };

test('Saral, the one Layout, runs once at CI’s window and at the others, under the title it always had', () => {
  expect(layoutsAt(CI_WINDOW)).toEqual(['saral']);
  expect(layoutsAt(OTHER_WINDOW)).toEqual(['saral']);
  expect(withEachLayout([CI_WINDOW, OTHER_WINDOW], (size) => size)).toEqual([
    [CI_WINDOW, 'saral'],
    [OTHER_WINDOW, 'saral'],
  ]);
  expect(inLayoutTitle('saral')).toBe('');
  inLayout('saral');
  for (const gone of ['ek', 'rekha'] as const)
    expect(() => {
      inLayout(gone);
    }).toThrow(/Retired runtime layout/u);
});
