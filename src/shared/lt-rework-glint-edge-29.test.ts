import { describe, expect, it } from 'vitest';
import { LT_REWORK_GLINT_EDGE_29 } from './lt-rework-glint-edge-29';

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
});
