import { describe, expect, it } from 'vitest';
import { vectorOrnament29 } from './lower-third-vector-ornaments-29';

describe('frozen lower third ornaments as native vectors', () => {
  it('keeps the frozen wave, ink and frame boxes and curve coordinates', () => {
    const wave = vectorOrnament29('wave', 1);
    expect(wave?.viewBox).toBe('0 0 400 60');
    expect(wave?.box).toEqual({ left: 0, right: 0, bottom: -40, height: 54 });
    expect(wave?.paths[0]?.d).toContain('C18 40 32 20 50 20');
    const ink = vectorOrnament29('ink', 1);
    expect(ink?.box).toEqual({ left: 34, right: 40, top: 96, height: 34 });
    expect(ink?.paths[0]?.d).toBe('M10 26 C70 18 100 20 160 16 C220 20 340 16 390 24');
    const thread = vectorOrnament29('thread', 1);
    expect(thread?.box).toEqual({ inset: -10 });
    expect(thread?.paths[0]?.d).toBe('M4 4 L396 4 L396 96 L4 96 Z');
  });
  it('seeks deterministically, lands and creates nothing in Reduced', () => {
    expect(vectorOrnament29('wave', 0)?.paths[0]?.progress).toBe(0);
    expect(vectorOrnament29('wave', 1)?.paths[0]?.progress).toBe(1);
    expect(vectorOrnament29('ink', 0.5)).toEqual(vectorOrnament29('ink', 0.5));
    for (const kind of ['wave', 'ink', 'thread', 'sparks'] as const)
      expect(vectorOrnament29(kind, 0.5, true)).toBeNull();
    expect(vectorOrnament29('wave', NaN)).toBeNull();
  });
  it('replaces forbidden star art with five abstract circular light points', () => {
    const sparks = vectorOrnament29('sparks', 0.5);
    expect(sparks?.paths).toHaveLength(5);
    expect(sparks?.box).toEqual({ inset: '-40px -30px' });
    for (const path of sparks?.paths ?? []) {
      expect(path.d).toContain('a2 2');
      expect(path.d).not.toMatch(/[Ll]/);
    }
  });
});
