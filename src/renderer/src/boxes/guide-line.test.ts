import { describe, expect, it } from 'vitest';
import { EDITOR } from '../../../shared/appearance/appearances';
import { neverWanted31 } from '../../../shared/appearance/derive';
import { contrastRatio } from '../../../shared/contrast';
import { GUIDE_EDGE, guideLine } from './guide-line';

describe('a guide line over a slide', () => {
  it('is a blue, never pink, with a white edge', () => {
    expect(neverWanted31(EDITOR.guide)).toBe(false);
    expect(guideLine(2)).toEqual({ background: 'var(--color-guide)', boxShadow: `0 0 0 2px ${GUIDE_EDGE}` });
  });

  it('is seen on every slide, light, dark or between: its blue or its edge at 3:1', () => {
    for (let level = 0; level <= 255; level++) {
      const slide = `#${level.toString(16).padStart(2, '0').repeat(3)}`;
      expect(
        Math.max(contrastRatio(EDITOR.guide, slide), contrastRatio(GUIDE_EDGE, slide)),
        slide,
      ).toBeGreaterThanOrEqual(3);
    }
    expect(contrastRatio(EDITOR.guide, GUIDE_EDGE)).toBeGreaterThanOrEqual(3);
  });
});
