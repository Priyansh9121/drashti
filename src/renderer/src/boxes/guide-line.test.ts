import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { EDITOR } from '../../../shared/appearance/appearances';
import { neverWanted31 } from '../../../shared/appearance/derive';
import { contrastRatio } from '../../../shared/contrast';
import { GUIDE_COLOURS, GUIDE_EDGE, guideFrame, guideLine, guideTop, guideWords } from './guide-line';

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

describe('the safe-area marks over a slide', () => {
  const colours = { ...GUIDE_COLOURS, guide: EDITOR.guide };

  it('are of two tones that stand apart, so they are seen on every slide, and their words are read', () => {
    for (const [mark, colour] of Object.entries(colours)) {
      expect(neverWanted31(colour), mark).toBe(false);
      expect(contrastRatio(colour, GUIDE_EDGE), mark).toBeGreaterThanOrEqual(4.5);
      for (const slide of ['#ffffff', '#f6f4ee', '#101218', '#000000'])
        expect(
          Math.max(contrastRatio(colour, slide), contrastRatio(GUIDE_EDGE, slide)),
          `${mark} ${slide}`,
        ).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('are drawn in both tones: frames, a band’s top, a cut’s line, and words on their plate', () => {
    expect(guideFrame(2)).toEqual({
      border: `2px solid ${GUIDE_EDGE}`,
      outline: '2px dashed var(--color-guide)',
      outlineOffset: -2,
    });
    expect(guideTop(1, colours.message).background).toContain(
      `${colours.message} 0 4px, ${GUIDE_EDGE} 0 7px`,
    );
    expect(guideWords(colours.cut)).toEqual({ color: colours.cut, background: GUIDE_EDGE });
    const marks = readFileSync(join(__dirname, '../editor/SafeAreas.tsx'), 'utf8');
    expect(marks).not.toMatch(/var\(--color-|BLACK/u);
    expect(marks.match(/\.\.\.label\(scale\),\s+\.\.\.guideWords\(/gu)).toHaveLength(3);
  });
});
