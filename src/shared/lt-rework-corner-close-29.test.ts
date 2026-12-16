import { describe, expect, it } from 'vitest';
import { LT_REWORK_CORNER_CLOSE_29 } from './lt-rework-corner-close-29';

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
});
