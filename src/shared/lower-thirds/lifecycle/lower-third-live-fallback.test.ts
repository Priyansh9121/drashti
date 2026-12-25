import { describe, expect, it } from 'vitest';
import { animationById, animationFrame, animationLength } from '../designs/lower-third-animations';
import { lowerThirdLiveFrame, lowerThirdLiveLength, lowerThirdLiveTier } from './lower-third-live';
import { DEFAULT_LOWER_THIRD_LOOK } from '../lower-thirds';

describe('the output consumes the canonical unknown-input fallback', () => {
  it('keeps the native drawing and deadline when the policy asks for alpha28 drawing', () => {
    const animation = animationById('slide-left-steady');
    const options = { tier: 'standard', movement: 'bold', drawing: 'alpha28' } as const;
    expect(lowerThirdLiveLength(animation, 'in', 4, options)).toBe(
      animationLength(animation, 'in', 4, 'bold'),
    );
    const expected = animationFrame(animation, 'in', 100, 4, 'bold');
    const actual = lowerThirdLiveFrame(animation, 'in', 100, 4, options);
    expect(actual.frame.box).toEqual(expected.box);
    expect(actual.frame.unit(0)).toEqual(expected.unit(0));
    expect(actual.ornament).toBeNull();
  });

  it('does not promote an unregistered animation through the native default slide', () => {
    expect(
      lowerThirdLiveTier({ animation: 'not-a-registered-animation', look: DEFAULT_LOWER_THIRD_LOOK }),
    ).toBe('standard');
  });

  it('does not invoke a saved input accessor while classifying it', () => {
    let reads = 0;
    const input = {
      get animation() {
        reads++;
        return 'slide-left-steady';
      },
      look: DEFAULT_LOWER_THIRD_LOOK,
    };
    expect(lowerThirdLiveTier(input)).toBe('standard');
    expect(reads).toBe(0);
  });
});
