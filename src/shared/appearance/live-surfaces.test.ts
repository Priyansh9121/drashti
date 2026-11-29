import { describe, expect, it } from 'vitest';
import { BUILT_IN, WHITE } from './appearances';
import { contrastRatio, over } from '../contrast';
import { appearanceProblems, inZone, measureContrast } from './rules';
import { appearanceVars, headerImage, stripImage } from './vars';
import { ZONES } from './zones';

describe('the owner’s exact white appearance', () => {
  it('draws every ground and panel in pure #FFFFFF, including every zone and the header', () => {
    for (const token of ['ink', 'panel', 'panel-2', 'panel-3'] as const) {
      expect(WHITE.colours[token], token).toBe('#ffffff');
      for (const zone of ZONES) expect(WHITE.zones[zone][token], `${zone} ${token}`).toBe('#ffffff');
    }
    for (const token of ['header', 'header-2', 'strip', 'strip-2', 'layer'] as const)
      expect(WHITE.decoration[token], token).toBe('#ffffff');
    expect(WHITE.moving).toBeUndefined();
    expect(headerImage(WHITE)).toBe('none');
    expect(stripImage(WHITE)).toBe('none');
    expect(appearanceVars(WHITE)['--band-height']).toBe('0px');
  });

  it('keeps all words at 4.5:1 and crisp dividers and control edges at 3:1', () => {
    expect(appearanceProblems(WHITE)).toEqual([]);
    for (const zone of ZONES) {
      const a = inZone(WHITE, zone);
      expect(measureContrast(a).filter((m) => !m.ok)).toEqual([]);
      for (const edge of ['line', 'line-strong', 'field', 'primary-edge', 'live-edge'] as const)
        expect(contrastRatio(a.colours[edge], '#ffffff'), `${zone} ${edge}`).toBeGreaterThanOrEqual(3);
    }
  });
});

describe('live surface light uses the appearance’s already measured surfaces', () => {
  for (const a of BUILT_IN.filter((look) => look.moving)) {
    it(`${a.name}: every point of the moving light keeps words and control edges readable`, () => {
      for (const zone of ZONES) {
        const c = inZone(a, zone).colours;
        for (const under of [c.ink, c.panel, a.decoration.strip, a.decoration['strip-2']])
          for (const top of [c.ink, c['panel-2']])
            for (let step = 0; step <= 100; step++) {
              const light = over(top, step / 100, under);
              for (const word of ['fg', 'muted', 'faint', 'accent', 'danger', 'rec'] as const)
                expect(
                  contrastRatio(c[word], light),
                  `${zone} ${word}: ${top} over ${under} at ${step}%`,
                ).toBeGreaterThanOrEqual(4.5);
              expect(
                contrastRatio(a.decoration.heading, light),
                `${zone} heading at ${step}%`,
              ).toBeGreaterThanOrEqual(4.5);
              for (const edge of ['field', 'primary-edge', 'live-edge'] as const)
                expect(
                  contrastRatio(c[edge], light),
                  `${zone} ${edge}: ${top} over ${under} at ${step}%`,
                ).toBeGreaterThanOrEqual(3);
            }
      }
    });
  }
});
