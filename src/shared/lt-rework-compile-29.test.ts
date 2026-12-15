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
  it('maps the painted channels instead of leaving them unmapped, with progress-normalised keys', () => {
    const each = [
      LT_REWORK_CORNER_CLOSE_29,
      LT_REWORK_UNDERLINE_DUAL_29,
      LT_REWORK_GLINT_EDGE_29,
      LT_REWORK_GLINT_TWICE_29,
      LT_REWORK_WORD_CASCADE_FADE_29,
    ];
    for (const design of each)
      for (const phase of ['in', 'out', 'takeover', 'loop'] as const)
        expect(compileReworkPhase29(design, phase).unmapped, `${design.id} ${phase}`).toEqual([]);
    const arc = compileReworkPhase29(LT_REWORK_GLINT_TWICE_29, 'in').channels.find(
      (c) => c.property === 'arcProgress',
    );
    expect(arc?.painter).toBe('arcPath29');
    expect(arc?.keys.map((k) => k.p)).toEqual([0, 460 / 700, 1]);
    const relay = compileReworkPhase29(LT_REWORK_GLINT_EDGE_29, 'in').channels.map(
      (c) => `${c.target}.${c.property}`,
    );
    expect(relay).toEqual(['p0[*12].relayProgress', 'p1[*12].scaleY']);
    const flat = compileReworkPhase29(LT_REWORK_UNDERLINE_DUAL_29, 'out').channels.map((c) => c.property);
    expect(flat).toContain('curveFlatten');
  });
});
