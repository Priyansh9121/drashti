import { describe, expect, it } from 'vitest';
import { LT_REWORK_WORD_CASCADE_FADE_29 } from './lt-rework-word-cascade-fade-29';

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
});
