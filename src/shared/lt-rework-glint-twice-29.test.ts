import { describe, expect, it } from 'vitest';
import { reworkPoseAt29 } from './lt-rework-tracks-29';
import { LT_REWORK_GLINT_TWICE_29 } from './lt-rework-glint-twice-29';

const at = (phase: 'in' | 'out' | 'takeover' | 'loop', ms: number, key: string) =>
  reworkPoseAt29(LT_REWORK_GLINT_TWICE_29, phase, ms).get(key);

describe('glint-twice rework (LT-ANIMATION-REWORKS-29.json)', () => {
  it('keeps the authored identity, parts and phase lengths', () => {
    expect(LT_REWORK_GLINT_TWICE_29.id).toBe('glint-twice');
    expect(LT_REWORK_GLINT_TWICE_29.sha256).toBe(
      '66d396c48714f5e62db1448def6c120132ecbaf2744e8b8ea4d7aabca22c759a',
    );
    expect(LT_REWORK_GLINT_TWICE_29.parts.map((p) => p.kind)).toEqual(['ellipse-crop', 'round-rect', 'line']);
    expect([
      LT_REWORK_GLINT_TWICE_29.in.durationMs,
      LT_REWORK_GLINT_TWICE_29.out.durationMs,
      LT_REWORK_GLINT_TWICE_29.takeover.durationMs,
      LT_REWORK_GLINT_TWICE_29.loop.durationMs,
    ]).toEqual([700, 420, 600, 12000]);
    expect(LT_REWORK_GLINT_TWICE_29.reduced).toEqual({ construct: false, loop: false, handover: 'cut' });
    expect(LT_REWORK_GLINT_TWICE_29.calm.maxOrnamentOpacity).toBe(0.1);
  });
  it('matches the authored values at start, mid and end', () => {
    expect(at('in', 0, 'p0.arcProgress')).toBeCloseTo(0, 6);
    expect(at('in', 230, 'p0.arcProgress')).toBeCloseTo(0.5, 6);
    expect(at('in', 460, 'p0.arcProgress')).toBeCloseTo(1, 6);
    expect(at('in', 140, 'p1.opacity')).toBeCloseTo(0.5, 6);
    expect(at('in', 280, 'p1.opacity')).toBeCloseTo(1, 6);
    expect(at('in', 160, 'p2.scaleX')).toBeCloseTo(0, 6);
    expect(at('in', 300, 'p2.scaleX')).toBeCloseTo(0.5, 6);
    expect(at('in', 440, 'p2.scaleX')).toBeCloseTo(1, 6);
    expect(at('out', 0, 'p0.radiusScale')).toBeCloseTo(1, 6);
    expect(at('out', 280, 'p0.radiusScale')).toBeCloseTo(0.05, 6);
    expect(at('out', 420, 'p0.radiusScale')).toBeCloseTo(0, 6);
    expect(at('out', 100, 'p2.eraseProgress')).toBeCloseTo(0, 6);
    expect(at('out', 420, 'p2.eraseProgress')).toBeCloseTo(1, 6);
    expect(at('out', 180, 'p1.opacity')).toBeCloseTo(1, 6);
    expect(at('out', 300, 'p1.opacity')).toBeCloseTo(0.5, 6);
    expect(at('out', 420, 'p1.opacity')).toBeCloseTo(0, 6);
    expect(at('takeover', 160, 'shared.ellipse.centreMorph')).toBeCloseTo(0.5, 6);
    expect(at('takeover', 320, 'shared.ellipse.centreMorph')).toBeCloseTo(1, 6);
    expect(at('takeover', 100, 'to.p0.arcProgress')).toBeCloseTo(0, 6);
    expect(at('takeover', 270, 'to.p0.arcProgress')).toBeCloseTo(0.5, 6);
    expect(at('takeover', 440, 'to.p0.arcProgress')).toBeCloseTo(1, 6);
    expect(at('loop', 0, 'p0.arcProgress')).toBeCloseTo(0, 6);
    expect(at('loop', 3000, 'p0.arcProgress')).toBeCloseTo(0.5, 6);
    expect(at('loop', 12000, 'p0.arcProgress')).toBeCloseTo(0, 6);
    expect(at('loop', 6000, 'p0.opacity')).toBeCloseTo(0.18, 6);
    expect(at('loop', 0, 'p0.opacity')).toBeCloseTo(0.08, 6);
  });
});
