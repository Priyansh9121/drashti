import { describe, expect, it } from 'vitest';
import { loudnessEase } from './loudness-ease';

describe('measurement easing', () => {
  it('does not slow a mute or the initial level', () => {
    const param = {} as AudioParam;
    expect(loudnessEase(param, 1, 1, 1, 0)).toBe(0.015);
    expect(loudnessEase(param, 0.24, 1, 0.24, 1)).toBe(0.3);
    expect(loudnessEase(param, 0.24, 0, 0, 1.1)).toBe(0.015);
    expect(loudnessEase(param, 0.24, 1, 0.24, 2.5)).toBe(0.05);
    expect(loudnessEase(param, 0.24, 1, 0.24, 2.9)).toBe(0.015);
  });
  it('keeps separate players independent', () => {
    const first = {} as AudioParam;
    const second = {} as AudioParam;
    loudnessEase(first, 1, 1, 1, 0);
    expect(loudnessEase(first, 0.24, 1, 0.24, 1)).toBe(0.3);
    expect(loudnessEase(second, 0.24, 1, 0.24, 1)).toBe(0.015);
  });
});

describe('the operator’s level', () => {
  /** How far a sound has come after `after` seconds of the ease it was given. */
  const come = (ease: number, after: number) => 1 - Math.exp(-after / ease);

  it('glides there in about 150 ms from however far away, up or down, and then the music steps aside as before', () => {
    const param = {} as AudioParam;
    loudnessEase(param, 1, 0.05, 0.05, 0);
    const up = loudnessEase(param, 1, 1, 1, 1);
    expect(come(up, 0.02), 'no sudden loud jump').toBeLessThan(0.4);
    expect(come(up, 0.15), 'there in about 150 ms').toBeGreaterThan(0.94);
    // The stream's page asks again and again while it goes: it keeps the same ease until it is there.
    expect(loudnessEase(param, 1, 1, 1, 1.25)).toBe(up);
    expect(loudnessEase(param, 1, 1, 0.2, 1.4)).toBe(0.015);
    expect(loudnessEase(param, 1, 0.1, 0.1, 2)).toBe(up);
  });

  it('a mute is at once, however lately the level was moved, and the sound comes back in the same 150 ms', () => {
    const param = {} as AudioParam;
    loudnessEase(param, 1, 0.5, 0.5, 0);
    loudnessEase(param, 1, 0.9, 0.9, 1);
    expect(loudnessEase(param, 1, 0, 0, 1.05)).toBe(0.015);
    expect(loudnessEase(param, 1, 0.9, 0.9, 5)).toBe(0.05);
  });
});
