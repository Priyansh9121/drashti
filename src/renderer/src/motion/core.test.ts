import { describe, expect, it } from 'vitest';
import { resolveSlideMotion } from './policy';

describe('the slide motion policy', () => {
  it('uses Fade for Calm, Reduced and the computer preference, and lines for kirtan words', () => {
    expect(resolveSlideMotion('whip-pan', { mode: 'bold' })).toBe('whip-pan');
    expect(resolveSlideMotion('whip-pan', { mode: 'calm' })).toBe('dissolve');
    expect(resolveSlideMotion('words', { mode: 'calm', kirtan: true })).toBe('dissolve');
    expect(resolveSlideMotion('doors', { mode: 'reduced' })).toBe('dissolve');
    expect(resolveSlideMotion('doors', { mode: 'bold', prefersReducedMotion: true })).toBe('dissolve');
    expect(resolveSlideMotion('words', { mode: 'bold', kirtan: true })).toBe('lines');
    expect(resolveSlideMotion('crash-zoom', { mode: 'bold', kirtan: true })).toBe('lines');
    expect(resolveSlideMotion('refrain-hold', { mode: 'bold', requiresKirtan: true })).toBe('focus-pull');
  });
});
