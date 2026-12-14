import { describe, expect, it } from 'vitest';
import type { PaintTrack29 } from './lower-third-template-types-29';
import { sampleTemplatePaint29 } from './lower-third-template-frame-29';
import { lowerThirdFadeEase } from './lower-third-29-frame';

const track: PaintTrack29 = Object.freeze({
  target: 'abstract-paint',
  operation: 'move-paint',
  easing: 'linear',
  keyframes: [
    { p: 0, pose: { x: -20, opacity: 0 } },
    { p: 1, pose: { x: 0, opacity: 1 } },
  ],
});

describe('seeked numeric template paint, independently of template activation', () => {
  it('supplies all source defaults and lands both endpoints exactly', () => {
    expect(sampleTemplatePaint29(track, -10)).toEqual({
      x: -20,
      y: 0,
      scaleX: 1,
      scaleY: 1,
      rotateZ: 0,
      opacity: 0,
      strokeProgress: 1,
      aperture: 1,
      lightProgress: 0,
    });
    expect(sampleTemplatePaint29(track, 10)).toMatchObject({ x: 0, opacity: 1, aperture: 1 });
  });

  it('uses each adjacent keyframe interval rather than one endpoint tween', () => {
    const piecewise: PaintTrack29 = {
      ...track,
      keyframes: [
        { p: 0, pose: { x: 0 } },
        { p: 0.25, pose: { x: 8 } },
        { p: 1, pose: { x: 20 } },
      ],
    };
    expect(sampleTemplatePaint29(piecewise, 0.25)?.x).toBe(8);
    expect(sampleTemplatePaint29(piecewise, 0.625)?.x).toBe(14);
  });

  it('matches the retained native cubic and an independently soluble symmetric curve', () => {
    const native = { ...track, easing: 'cubic-bezier(0.23,1,0.32,1)' };
    expect(sampleTemplatePaint29(native, 0.5)?.opacity).toBeCloseTo(lowerThirdFadeEase(0.5), 9);
    const symmetric = { ...track, easing: 'cubic-bezier(0.3333333333333333,0,0.6666666666666666,1)' };
    expect(sampleTemplatePaint29(symmetric, 0.25)?.opacity).toBeCloseTo(0.15625, 9);
  });

  it('retains authored transform overshoot instead of flattening it into a fade', () => {
    const bounce: PaintTrack29 = {
      ...track,
      easing: 'cubic-bezier(0.34,1.12,0.64,1)',
      keyframes: [
        { p: 0, pose: { scaleX: 0 } },
        { p: 1, pose: { scaleX: 1 } },
      ],
    };
    expect(sampleTemplatePaint29(bounce, 0.7904)?.scaleX).toBeCloseTo(1.00352, 7);
  });

  it('is deterministic across seeks without changing the supplied graph', () => {
    const before = JSON.stringify(track);
    const expected = sampleTemplatePaint29(track, 0.37);
    expect(expected).not.toBeNull();
    for (const at of [0.9, 0.1, 1, -3, 0.37]) sampleTemplatePaint29(track, at);
    expect(sampleTemplatePaint29(track, 0.37)).toEqual(expected);
    expect(JSON.stringify(track)).toBe(before);
  });

  it('refuses invalid progress, unsupported easing and malformed keyframe order', () => {
    for (const progress of [Number.NaN, Number.POSITIVE_INFINITY])
      expect(sampleTemplatePaint29(track, progress)).toBeNull();
    for (const easing of [
      'unknown()',
      'linear; background:url(x)',
      'cubic-bezier(2,0,0,1)',
      'cubic-bezier(0,,1,1)',
      'cubic-bezier(0x0,0,1,1)',
    ])
      expect(sampleTemplatePaint29({ ...track, easing }, 0.5)).toBeNull();
    expect(sampleTemplatePaint29({ ...track, keyframes: [] }, 0.5)).toBeNull();
    expect(sampleTemplatePaint29({ ...track, keyframes: [...track.keyframes].reverse() }, 0.5)).toBeNull();
  });
});
