import { describe, expect, it } from 'vitest';
import { reworkPoseAt29 } from './lt-rework-tracks-29';
import { LT_REWORK_WORD_CASCADE_FADE_29 } from './lt-rework-word-cascade-fade-29';

const at = (phase: 'in' | 'out' | 'takeover' | 'loop', ms: number, key: string) =>
  reworkPoseAt29(LT_REWORK_WORD_CASCADE_FADE_29, phase, ms).get(key);

describe('word-cascade-fade rework (LT-ANIMATION-REWORKS-29.json)', () => {
  it('keeps the authored identity, parts and phase lengths', () => {
    expect(LT_REWORK_WORD_CASCADE_FADE_29.id).toBe('word-cascade-fade');
    expect(LT_REWORK_WORD_CASCADE_FADE_29.sha256).toBe(
      'ab6fbb314de3f248ef7078109f4c37dfc0c50ba9918f9441fb9e137c3bce1730',
    );
    expect(LT_REWORK_WORD_CASCADE_FADE_29.parts.map((p) => p.kind)).toEqual([
      'round-rect',
      'dot',
      'open-path',
    ]);
    expect([
      LT_REWORK_WORD_CASCADE_FADE_29.in.durationMs,
      LT_REWORK_WORD_CASCADE_FADE_29.out.durationMs,
      LT_REWORK_WORD_CASCADE_FADE_29.takeover.durationMs,
      LT_REWORK_WORD_CASCADE_FADE_29.loop.durationMs,
    ]).toEqual([700, 420, 600, 12000]);
    expect(LT_REWORK_WORD_CASCADE_FADE_29.reduced).toEqual({
      construct: false,
      loop: false,
      handover: 'cut',
    });
    expect(LT_REWORK_WORD_CASCADE_FADE_29.calm.maxOrnamentOpacity).toBe(0.1);
  });
  it('matches the authored values at start, mid and end', () => {
    expect(at('in', 0, 'p0[*word].depositProgress')).toBeCloseTo(0, 6);
    expect(at('in', 250, 'p0[*word].depositProgress')).toBeCloseTo(0.5, 6);
    expect(at('in', 500, 'p0[*word].depositProgress')).toBeCloseTo(1, 6);
    expect(at('in', 250, 'p1.wordBoundaryProgress')).toBeCloseTo(0.5, 6);
    expect(at('in', 500, 'p1.wordBoundaryProgress')).toBeCloseTo(1, 6);
    expect(at('in', 80, 'p2.drawProgress')).toBeCloseTo(0, 6);
    expect(at('in', 280, 'p2.drawProgress')).toBeCloseTo(0.5, 6);
    expect(at('in', 480, 'p2.drawProgress')).toBeCloseTo(1, 6);
    expect(at('out', 0, 'p0[*word].mergeToRibbon')).toBeCloseTo(0, 6);
    expect(at('out', 150, 'p0[*word].mergeToRibbon')).toBeCloseTo(0.5, 6);
    expect(at('out', 300, 'p0[*word].mergeToRibbon')).toBeCloseTo(1, 6);
    expect(at('out', 120, 'p2.opacity')).toBeCloseTo(1, 6);
    expect(at('out', 270, 'p2.opacity')).toBeCloseTo(0.5, 6);
    expect(at('out', 420, 'p2.opacity')).toBeCloseTo(0, 6);
    expect(at('takeover', 180, 'shared.relay.boundaryMapMorph')).toBeCloseTo(0.5, 6);
    expect(at('takeover', 360, 'shared.relay.boundaryMapMorph')).toBeCloseTo(1, 6);
    expect(at('takeover', 80, 'to.p0[*word].depositProgress')).toBeCloseTo(0, 6);
    expect(at('takeover', 270, 'to.p0[*word].depositProgress')).toBeCloseTo(0.5, 6);
    expect(at('takeover', 460, 'to.p0[*word].depositProgress')).toBeCloseTo(1, 6);
    expect(at('loop', 0, 'p1.wordBoundaryProgress')).toBeCloseTo(0, 6);
    expect(at('loop', 3000, 'p1.wordBoundaryProgress')).toBeCloseTo(0.5, 6);
    expect(at('loop', 6000, 'p1.opacity')).toBeCloseTo(0.2, 6);
    expect(at('loop', 0, 'p1.opacity')).toBeCloseTo(0.1, 6);
  });
});
