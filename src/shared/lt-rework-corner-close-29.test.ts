import { describe, expect, it } from 'vitest';
import { reworkPoseAt29 } from './lt-rework-tracks-29';
import { LT_REWORK_CORNER_CLOSE_29 } from './lt-rework-corner-close-29';

const at = (phase: 'in' | 'out' | 'takeover' | 'loop', ms: number, key: string) =>
  reworkPoseAt29(LT_REWORK_CORNER_CLOSE_29, phase, ms).get(key);

describe('corner-close rework (LT-ANIMATION-REWORKS-29.json)', () => {
  it('keeps the authored identity, parts and phase lengths', () => {
    expect(LT_REWORK_CORNER_CLOSE_29.id).toBe('corner-close');
    expect(LT_REWORK_CORNER_CLOSE_29.sha256).toBe(
      '3ca19aa490878c9c43c104e60ccdfa7b72fe776209e6bb7cb92718c593401dc8',
    );
    expect(LT_REWORK_CORNER_CLOSE_29.parts.map((p) => p.kind)).toEqual([
      'blank-plane',
      'blank-plane',
      'open-path',
    ]);
    expect([
      LT_REWORK_CORNER_CLOSE_29.in.durationMs,
      LT_REWORK_CORNER_CLOSE_29.out.durationMs,
      LT_REWORK_CORNER_CLOSE_29.takeover.durationMs,
      LT_REWORK_CORNER_CLOSE_29.loop.durationMs,
    ]).toEqual([700, 420, 600, 12000]);
    expect(LT_REWORK_CORNER_CLOSE_29.reduced).toEqual({ construct: false, loop: false, handover: 'cut' });
    expect(LT_REWORK_CORNER_CLOSE_29.calm.maxOrnamentOpacity).toBe(0.1);
  });
  it('matches the authored values at start, mid and end', () => {
    expect(at('in', 0, 'p0.scaleX')).toBeCloseTo(1, 6);
    expect(at('in', 190, 'p0.scaleX')).toBeCloseTo(0.5, 6);
    expect(at('in', 380, 'p0.scaleX')).toBeCloseTo(0, 6);
    expect(at('in', 700, 'p0.scaleX')).toBeCloseTo(0, 6);
    expect(at('in', 210, 'p1.scaleX')).toBeCloseTo(0.5, 6);
    expect(at('in', 170, 'p2.drawProgress')).toBeCloseTo(0.5, 6);
    expect(at('in', 340, 'p2.drawProgress')).toBeCloseTo(1, 6);
    expect(at('in', 120, 'name.opacity')).toBeCloseTo(0, 6);
    expect(at('in', 370, 'name.opacity')).toBeCloseTo(0.5, 6);
    expect(at('in', 560, 'role.opacity')).toBeCloseTo(1, 6);
    expect(at('out', 0, 'p2.eraseProgress')).toBeCloseTo(0, 6);
    expect(at('out', 170, 'p2.eraseProgress')).toBeCloseTo(0.5, 6);
    expect(at('out', 420, 'p2.eraseProgress')).toBeCloseTo(1, 6);
    expect(at('out', 180, 'p0.opacity')).toBeCloseTo(0.2, 6);
    expect(at('out', 300, 'p0.opacity')).toBeCloseTo(0.1, 6);
    expect(at('out', 420, 'p1.opacity')).toBeCloseTo(0, 6);
    expect(at('takeover', 0, 'shared.contour.pathMorph')).toBeCloseTo(0, 6);
    expect(at('takeover', 170, 'shared.contour.pathMorph')).toBeCloseTo(0.5, 6);
    expect(at('takeover', 60, 'to.p1.scaleX')).toBeCloseTo(0.5, 6);
    expect(at('takeover', 360, 'to.p1.scaleX')).toBeCloseTo(0, 6);
    expect(at('takeover', 150, 'from.words.opacity')).toBeCloseTo(1, 6);
    expect(at('takeover', 450, 'from.words.opacity')).toBeCloseTo(0.5, 6);
    expect(at('loop', 0, 'p2.highlightProgress')).toBeCloseTo(0, 6);
    expect(at('loop', 3000, 'p2.highlightProgress')).toBeCloseTo(0.5, 6);
    expect(at('loop', 12000, 'p2.highlightProgress')).toBeCloseTo(0, 6);
    expect(at('loop', 6000, 'p2.highlightOpacity')).toBeCloseTo(0.18, 6);
    expect(at('loop', 0, 'p2.highlightOpacity')).toBeCloseTo(0.08, 6);
  });
});
