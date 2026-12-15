import { describe, expect, it } from 'vitest';
import { LT_REWORK_GLINT_TWICE_29 } from './lt-rework-glint-twice-29';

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
});
