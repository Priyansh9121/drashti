import { expect, it } from 'vitest';
import { filterRowFrames30 } from './filter-motion30';
it('kept filter rows translate by whole pixels and rest at their native layout', () => {
  expect(filterRowFrames30(100.4, 40.1)).toEqual([{ translate: '0px 60px' }, { translate: 'none' }]);
  expect(filterRowFrames30(40.1, 100.4)).toEqual([{ translate: '0px -60px' }, { translate: 'none' }]);
  expect(filterRowFrames30(40, 40.2)).toBeNull();
});
it('new visible filter rows fade without travelling or scaling', () => {
  expect(filterRowFrames30(undefined, 40)).toEqual([{ opacity: 0 }, { opacity: 1 }]);
});
