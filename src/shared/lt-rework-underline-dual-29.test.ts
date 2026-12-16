import { describe, expect, it } from 'vitest';
import { LT_REWORK_UNDERLINE_DUAL_29 } from './lt-rework-underline-dual-29';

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
});
