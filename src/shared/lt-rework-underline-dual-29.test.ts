import { describe, expect, it } from 'vitest';
import { reworkPoseAt29 } from './lt-rework-tracks-29';
import { LT_REWORK_UNDERLINE_DUAL_29 } from './lt-rework-underline-dual-29';

const at = (phase: 'in' | 'out' | 'takeover' | 'loop', ms: number, key: string) =>
  reworkPoseAt29(LT_REWORK_UNDERLINE_DUAL_29, phase, ms).get(key);

describe('underline-dual rework (LT-ANIMATION-REWORKS-29.json)', () => {
  it('keeps the authored identity, parts and phase lengths', () => {
    expect(LT_REWORK_UNDERLINE_DUAL_29.id).toBe('underline-dual');
    expect(LT_REWORK_UNDERLINE_DUAL_29.sha256).toBe(
      'aef91463f386650d327b25010f8555c20379cac5f0d0cbbfd447dcfc999153f7',
    );
    expect(LT_REWORK_UNDERLINE_DUAL_29.parts.map((p) => p.kind)).toEqual(['open-path', 'dot', 'dot']);
    expect([
      LT_REWORK_UNDERLINE_DUAL_29.in.durationMs,
      LT_REWORK_UNDERLINE_DUAL_29.out.durationMs,
      LT_REWORK_UNDERLINE_DUAL_29.takeover.durationMs,
      LT_REWORK_UNDERLINE_DUAL_29.loop.durationMs,
    ]).toEqual([700, 420, 600, 12000]);
    expect(LT_REWORK_UNDERLINE_DUAL_29.reduced).toEqual({ construct: false, loop: false, handover: 'cut' });
    expect(LT_REWORK_UNDERLINE_DUAL_29.calm.maxOrnamentOpacity).toBe(0.1);
  });
  it('matches the authored values at start, mid and end', () => {
    expect(at('in', 0, 'p0.drawProgress')).toBeCloseTo(0, 6);
    expect(at('in', 230, 'p0.drawProgress')).toBeCloseTo(0.5, 6);
    expect(at('in', 460, 'p0.drawProgress')).toBeCloseTo(1, 6);
    expect(at('in', 100, 'p1.opacity')).toBeCloseTo(0, 6);
    expect(at('in', 180, 'p1.opacity')).toBeCloseTo(0.5, 6);
    expect(at('in', 260, 'p1.opacity')).toBeCloseTo(1, 6);
    expect(at('in', 300, 'p2.opacity')).toBeCloseTo(0.5, 6);
    expect(at('in', 700, 'p2.opacity')).toBeCloseTo(1, 6);
    expect(at('out', 0, 'p1.opacity')).toBeCloseTo(1, 6);
    expect(at('out', 80, 'p1.opacity')).toBeCloseTo(0.5, 6);
    expect(at('out', 180, 'p2.opacity')).toBeCloseTo(0, 6);
    expect(at('out', 80, 'p0.curveFlatten')).toBeCloseTo(0, 6);
    expect(at('out', 160, 'p0.curveFlatten')).toBeCloseTo(0.5, 6);
    expect(at('out', 240, 'p0.curveFlatten')).toBeCloseTo(1, 6);
    expect(at('out', 180, 'p0.scaleX')).toBeCloseTo(1, 6);
    expect(at('out', 300, 'p0.scaleX')).toBeCloseTo(0.5, 6);
    expect(at('out', 420, 'p0.scaleX')).toBeCloseTo(0, 6);
    expect(at('takeover', 0, 'shared.path.pathMorph')).toBeCloseTo(0, 6);
    expect(at('takeover', 200, 'shared.path.pathMorph')).toBeCloseTo(0.5, 6);
    expect(at('takeover', 240, 'to.p0.dashProgress')).toBeCloseTo(0.5, 6);
    expect(at('takeover', 600, 'to.p0.dashProgress')).toBeCloseTo(1, 6);
    expect(at('loop', 0, 'p0.dashProgress')).toBeCloseTo(0, 6);
    expect(at('loop', 3000, 'p0.dashProgress')).toBeCloseTo(0.5, 6);
    expect(at('loop', 6000, 'p0.dashOpacity')).toBeCloseTo(0.2, 6);
    expect(at('loop', 12000, 'p0.dashOpacity')).toBeCloseTo(0.1, 6);
  });
});
