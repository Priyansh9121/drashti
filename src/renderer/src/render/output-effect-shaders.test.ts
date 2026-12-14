import { describe, expect, it } from 'vitest';
import { OUTPUT_EFFECT_FRAGMENTS, OUTPUT_EFFECT_VERTEX, outputEffectFragment } from './output-effect-shaders';

describe('the frozen reviewed output shader port', () => {
  it('contains exactly the seven transition shaders and three reusable lower-third ornaments', () => {
    expect(Object.keys(OUTPUT_EFFECT_FRAGMENTS)).toEqual([
      'ripple',
      'noise',
      'curtain',
      'page',
      'particles',
      'swirl',
      'pixel',
      'lt-beam',
      'lt-ribbon',
      'lt-particles',
    ]);
    expect(OUTPUT_EFFECT_VERTEX).toContain('gl_Position');
  });
  it.each(['ripple', 'noise', 'curtain', 'page', 'particles', 'swirl', 'pixel'])(
    '%s has exact endpoint guards and uses only supplied progress',
    (key) => {
      const shader = outputEffectFragment(key);
      expect(shader).toContain('uniform float p');
      expect(shader).toContain('if (p <= 0.0)');
      expect(shader).toContain('if (p >= 1.0)');
      expect(shader).toContain('texture2D(tA, vUv)');
      expect(shader).toContain('texture2D(tB, vUv)');
      expect(shader).not.toMatch(/uTime|time\(|random\(/u);
    },
  );
  it('refuses an unknown shader and keeps lower-third ornaments clear outside their active range', () => {
    expect(outputEffectFragment('unknown')).toBeUndefined();
    expect(outputEffectFragment('lt-beam')).toContain('vec4(0.0)');
  });
});
