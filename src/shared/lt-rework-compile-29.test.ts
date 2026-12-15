import { describe, expect, it } from 'vitest';
import { compileReworkPhase29 } from './lt-rework-compile-29';
import { sampleTemplatePaint29 } from './lower-third-template-frame-29';
import { LT_REWORK_CORNER_CLOSE_29 } from './lt-rework-corner-close-29';
import { LT_REWORK_GLINT_EDGE_29 } from './lt-rework-glint-edge-29';
import { LT_REWORK_GLINT_TWICE_29 } from './lt-rework-glint-twice-29';
import { LT_REWORK_UNDERLINE_DUAL_29 } from './lt-rework-underline-dual-29';
import { LT_REWORK_WORD_CASCADE_FADE_29 } from './lt-rework-word-cascade-fade-29';

describe('rework compile onto the existing painter channels', () => {
  it('corner-close in: plane scaleX and contour stroke match the authored tracks', () => {
    const { tracks, unmapped, words } = compileReworkPhase29(LT_REWORK_CORNER_CLOSE_29, 'in');
    expect(unmapped).toEqual([]);
    expect(words.map((t) => t.target)).toEqual(['name', 'role']);
    const get = (id: string) => {
      const track = tracks.find((t) => t.target === id);
      if (!track) throw new Error(id);
      return track;
    };
    expect(sampleTemplatePaint29(get('p0'), 190 / 700)?.scaleX).toBeCloseTo(0.5, 6);
    expect(sampleTemplatePaint29(get('p2'), 170 / 700)?.strokeProgress).toBeCloseTo(0.5, 6);
    expect(sampleTemplatePaint29(get('p2'), 1)?.strokeProgress).toBe(1);
  });
  it('corner-close out: eraseProgress becomes a draining stroke', () => {
    const { tracks } = compileReworkPhase29(LT_REWORK_CORNER_CLOSE_29, 'out');
    const p2 = tracks.find((t) => t.target === 'p2');
    if (!p2) throw new Error('p2');
    expect(sampleTemplatePaint29(p2, 0)?.strokeProgress).toBe(1);
    expect(sampleTemplatePaint29(p2, 170 / 420)?.strokeProgress).toBeCloseTo(0.5, 6);
    expect(sampleTemplatePaint29(p2, 1)?.strokeProgress).toBe(0);
  });
  it('reports the properties no painter has yet instead of approximating them', () => {
    const names = (design: Parameters<typeof compileReworkPhase29>[0]) =>
      compileReworkPhase29(design, 'in').unmapped.map((t) => `${t.target}.${t.property}`);
    expect(names(LT_REWORK_GLINT_EDGE_29)).toEqual(['p0[*12].relayProgress', 'p1[*12].scaleY']);
    expect(names(LT_REWORK_GLINT_TWICE_29)).toEqual(['p0.arcProgress']);
    expect(names(LT_REWORK_WORD_CASCADE_FADE_29)).toEqual([
      'p0[*word].depositProgress',
      'p1.wordBoundaryProgress',
    ]);
    expect(names(LT_REWORK_UNDERLINE_DUAL_29)).toEqual([]);
    expect(compileReworkPhase29(LT_REWORK_UNDERLINE_DUAL_29, 'out').unmapped).toEqual([
      expect.objectContaining({ property: 'curveFlatten' }),
    ]);
  });
});
