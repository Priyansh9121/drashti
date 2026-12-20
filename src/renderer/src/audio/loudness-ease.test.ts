import { describe, expect, it } from 'vitest';
import { loudnessEase } from './loudness-ease';

describe('measurement easing', () => {
  it('does not slow a mute or the initial level', () => {
    const param = {} as AudioParam;
    expect(loudnessEase(param, 1, 1, 0)).toBe(0.015);
    expect(loudnessEase(param, 0.24, 0.24, 1)).toBe(0.3);
    expect(loudnessEase(param, 0.24, 0, 1.1)).toBe(0.015);
    expect(loudnessEase(param, 0.24, 0.24, 2.5)).toBe(0.015);
  });
  it('keeps separate players independent', () => {
    const first = {} as AudioParam;
    const second = {} as AudioParam;
    loudnessEase(first, 1, 1, 0);
    expect(loudnessEase(first, 0.24, 0.24, 1)).toBe(0.3);
    expect(loudnessEase(second, 0.24, 0.24, 1)).toBe(0.015);
  });
});
