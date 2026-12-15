import { describe, expect, it } from 'vitest';
import { WORD_CROSSFADE_29, sampleKeys, wordCrossfade } from './lower-third-lifecycle-core-29';
import { hairlineCentreSnapshot } from './lower-third-lifecycle-hairline-centre-29';

// Expected numbers are the authored keyframes of LT-ANIMATION-LIFECYCLES-29.json (sha256 4814054a...).
describe('lifecycle core', () => {
  it('samples keyframes linearly and clamps', () => {
    const keys = [
      [0, 1],
      [189, 0.28],
      [420, 0],
    ] as const;
    expect(sampleKeys(keys, -5)).toBe(1);
    expect(sampleKeys(keys, 189)).toBeCloseTo(0.28, 10);
    expect(sampleKeys(keys, 94.5)).toBeCloseTo(0.64, 10);
    expect(sampleKeys(keys, 999)).toBe(0);
  });
  it('word crossfade is the authored opacity-only pair', () => {
    expect(WORD_CROSSFADE_29.takeoverMs).toBe(250);
    expect(wordCrossfade(0)).toEqual({ from: 1, to: 0 });
    expect(wordCrossfade(300)).toEqual({ from: 1, to: 0 });
    expect(wordCrossfade(450).from).toBeCloseTo(0.5, 10);
    expect(wordCrossfade(560).to).toBe(1);
    expect(wordCrossfade(600)).toEqual({ from: 0, to: 1 });
  });
});

describe('hairline-centre', () => {
  it('out scaleY closes the panel onto the retained hairline', () => {
    const at = (t: number) => hairlineCentreSnapshot('out', t);
    expect(at(0).op).toBe('scaleY');
    expect(at(0).parts.panel?.sy).toBe(1);
    expect(at(189).parts.panel?.sy).toBeCloseTo(0.28, 10);
    expect(at(420).parts.panel?.sy).toBe(0);
    expect(at(0).parts.panel?.org).toBe('50% 50%');
    for (const t of [0, 189, 420]) expect(at(t).parts.accent).toMatchObject({ sx: 1, op: 1, kind: 'line' });
    expect(at(210).words.from).toBeCloseTo(0.5, 10);
  });
  it('takeover splitHeightMorph grows both halves from the hairline', () => {
    const at = (t: number) => hairlineCentreSnapshot('takeover', t);
    expect(at(0).metrics).toMatchObject({ upperHeight: 0, lowerHeight: 0 });
    expect(at(270).metrics).toMatchObject({ upperHeight: 0.8, lowerHeight: 0.8 });
    expect(at(600).parts.toPanel?.sy).toBe(1);
    expect(at(270).parts.accent?.op).toBe(1);
    expect(at(450).words.from).toBeCloseTo(0.5, 10);
  });
  it('loop bilateralDash leaves the centre, reaches both ends and returns', () => {
    const at = (t: number) => hairlineCentreSnapshot('loop', t);
    expect(at(0).metrics['offset']).toBe(0);
    expect(at(6000).metrics['offset']).toBe(0.5);
    expect(at(12000).metrics['offset']).toBe(0);
    expect(at(18000).metrics['offset']).toBe(0.5);
    const mid = at(3000).dashes;
    expect(mid).toHaveLength(2);
    expect((mid[0]!.from + mid[0]!.to) / 2).toBeCloseTo(0.25, 10);
    expect((mid[1]!.from + mid[1]!.to) / 2).toBeCloseTo(0.75, 10);
    expect(mid[0]!.opacity).toBeLessThanOrEqual(0.1);
  });
});
