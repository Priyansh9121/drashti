import { describe, expect, it } from 'vitest';
import { animationById } from './lower-third-animations';
import { TEMPLATE_ANIMATION_KEYS_29 } from './lower-third-template-registration-29';

describe('exact reviewed template animation dispatch before native scene activation', () => {
  for (const id of TEMPLATE_ANIMATION_KEYS_29) {
    it(`dispatches ${id} without substituting the legacy default animation`, () => {
      expect(animationById(id).id).toBe(id);
    });
  }
});
