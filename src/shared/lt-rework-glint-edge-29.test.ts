import { describe, expect, it } from 'vitest';
import { reworkPoseAt29 } from './lt-rework-tracks-29';
import { LT_REWORK_GLINT_EDGE_29 } from './lt-rework-glint-edge-29';

const at = (phase: 'in' | 'out' | 'takeover' | 'loop', ms: number, key: string) =>
  reworkPoseAt29(LT_REWORK_GLINT_EDGE_29, phase, ms).get(key);

describe('glint-edge rework (LT-ANIMATION-REWORKS-29.json)', () => {
  it('keeps the authored identity, parts and phase lengths', () => {
    expect(LT_REWORK_GLINT_EDGE_29.id).toBe('glint-edge');
    expect(LT_REWORK_GLINT_EDGE_29.sha256).toBe(
      'a1669397d1c4649de9246fa274748a056ff63a9a0950a38da0e61bc4625e8ca6',
    );
    expect(LT_REWORK_GLINT_EDGE_29.parts.map((p) => p.kind)).toEqual(['dot', 'rect', 'line']);
    expect([
      LT_REWORK_GLINT_EDGE_29.in.durationMs,
      LT_REWORK_GLINT_EDGE_29.out.durationMs,
      LT_REWORK_GLINT_EDGE_29.takeover.durationMs,
      LT_REWORK_GLINT_EDGE_29.loop.durationMs,
    ]).toEqual([700, 420, 600, 12000]);
    expect(LT_REWORK_GLINT_EDGE_29.reduced).toEqual({ construct: false, loop: false, handover: 'cut' });
    expect(LT_REWORK_GLINT_EDGE_29.calm.maxOrnamentOpacity).toBe(0.1);
  });
  it('matches the authored values at start, mid and end', () => {
    expect(at('in', 0, 'p0[*12].relayProgress')).toBeCloseTo(0, 6);
    expect(at('in', 150, 'p0[*12].relayProgress')).toBeCloseTo(0.5, 6);
    expect(at('in', 300, 'p0[*12].relayProgress')).toBeCloseTo(1, 6);
    expect(at('in', 80, 'p1[*12].scaleY')).toBeCloseTo(0, 6);
    expect(at('in', 270, 'p1[*12].scaleY')).toBeCloseTo(0.5, 6);
    expect(at('in', 460, 'p1[*12].scaleY')).toBeCloseTo(1, 6);
    expect(at('in', 300, 'p2.scaleX')).toBeCloseTo(0, 6);
    expect(at('in', 400, 'p2.scaleX')).toBeCloseTo(0.5, 6);
    expect(at('in', 500, 'p2.scaleX')).toBeCloseTo(1, 6);
    expect(at('out', 100, 'p1[*12].drainToBottom')).toBeCloseTo(0, 6);
    expect(at('out', 210, 'p1[*12].drainToBottom')).toBeCloseTo(0.5, 6);
    expect(at('out', 420, 'p1[*12].drainToBottom')).toBeCloseTo(1, 6);
    expect(at('out', 120, 'p0[*12].opacity')).toBeCloseTo(0.5, 6);
    expect(at('out', 240, 'p0[*12].opacity')).toBeCloseTo(0, 6);
    expect(at('out', 340, 'p2.opacity')).toBeCloseTo(0.5, 6);
    expect(at('out', 420, 'p2.opacity')).toBeCloseTo(0, 6);
    expect(at('takeover', 120, 'shared.points.spacingMorph')).toBeCloseTo(0.5, 6);
    expect(at('takeover', 240, 'shared.points.spacingMorph')).toBeCloseTo(1, 6);
    expect(at('takeover', 60, 'to.p1[*12].scaleY')).toBeCloseTo(0, 6);
    expect(at('takeover', 200, 'to.p1[*12].scaleY')).toBeCloseTo(0.5, 6);
    expect(at('takeover', 340, 'to.p1[*12].scaleY')).toBeCloseTo(1, 6);
    expect(at('loop', 0, 'p0[*12].relayProgress')).toBeCloseTo(0, 6);
    expect(at('loop', 3000, 'p0[*12].relayProgress')).toBeCloseTo(0.5, 6);
    expect(at('loop', 6000, 'p0[*12].maxOpacity')).toBeCloseTo(0.2, 6);
    expect(at('loop', 0, 'p0[*12].maxOpacity')).toBeCloseTo(0.12, 6);
  });
});
