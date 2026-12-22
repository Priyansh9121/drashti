import { expect, it } from 'vitest';
import { nativeTextureSize30 } from './native-texture-size30';
const logical = { width: 1920, height: 1080 };
it('rasterizes the small hall on its real pixel grid rather than downsampling a1920px glyph bitmap', () => {
  expect(nativeTextureSize30(logical, { width: 903, height: 508 }, 1)).toEqual({ width: 903, height: 508 });
  expect(nativeTextureSize30(logical, { width: 903, height: 508 }, 2)).toEqual({ width: 1806, height: 1016 });
  expect(nativeTextureSize30(logical, logical, 1)).toEqual(logical);
});
it('keeps the existing capture ceiling on a very large display and finite fallback before layout', () => {
  expect(nativeTextureSize30(logical, { width: 7680, height: 4320 }, 2)).toEqual({
    width: 4096,
    height: 2304,
  });
  expect(nativeTextureSize30(logical, { width: 0, height: 0 }, Number.NaN)).toEqual(logical);
});
