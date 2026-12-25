import { describe, expect, it } from 'vitest';
import { OPENING_TIMES } from '../../../shared/wallpapers/opening';
import { OPENING_REVEAL } from '../../../shared/wallpapers/opening-light';
import { glowAtRest, glowFrames, glowGradient } from './opening-reveal';

/** The window's easing tokens, as the player reads them (app.css). */
const EASE = {
  out: 'cubic-bezier(0.23, 1, 0.32, 1)',
  inOut: 'cubic-bezier(0.65, 0, 0.35, 1)',
  in: 'cubic-bezier(0.32, 0, 0.67, 0)',
};

const moved = (frames: Keyframe[]) => [
  ...new Set(frames.flatMap((k) => Object.keys(k)).filter((key) => !['offset', 'easing'].includes(key))),
];

describe('the lamp-light reveal’s glow (alpha.28)', () => {
  it('blooms from its ember, recedes, then washes out past the edges to nothing, over the two seconds', () => {
    const { frames, duration } = glowFrames(false, EASE);
    expect(duration).toBe(OPENING_TIMES.end);
    expect(moved(frames).sort()).toEqual(['opacity', 'transform']);
    const offsets = frames.map((k) => Number(k.offset));
    expect(offsets[0]).toBe(0);
    expect(offsets.at(-1)).toBe(1);
    expect([...offsets].sort((a, b) => a - b)).toEqual(offsets);
    // It starts where it held: its ember.
    const rest = glowAtRest(false);
    expect(frames[0]?.['transform']).toBe(rest.transform);
    expect(String(frames[0]?.['opacity'])).toBe(rest.opacity);
    const scales = frames.map((k) => Number(/scale\(([\d.]+)\)/u.exec(String(k['transform']))?.[1]));
    expect([...scales].sort((a, b) => a - b)).toEqual(scales);
    expect(scales[0]).toBe(OPENING_REVEAL.ember.scale);
    expect(frames.at(-1)?.['opacity']).toBe(0);
    // Its wash comes after the settle begins.
    expect(Number(frames[4]?.offset) * OPENING_TIMES.end).toBe(OPENING_REVEAL.wash.at);
  });

  it('still: there whole, crossfaded to the photo, nothing moving', () => {
    const { frames, duration } = glowFrames(true, EASE);
    expect(moved(frames)).toEqual(['opacity']);
    expect(duration).toBe(OPENING_TIMES.fadeIn);
    expect(glowAtRest(true)).toEqual({
      transform: `scale(${String(OPENING_REVEAL.bloom.scale)})`,
      opacity: '1',
    });
  });

  it('is one radial gradient in the warm colours: no filter, no blur', () => {
    for (const base of ['light', 'dark', undefined]) {
      const g = glowGradient(base);
      expect(g.startsWith('radial-gradient(circle closest-side,')).toBe(true);
      expect(g).not.toMatch(/blur|filter|url\(/u);
    }
  });
});
