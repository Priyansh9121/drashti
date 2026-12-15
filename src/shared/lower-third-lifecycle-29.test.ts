import { describe, expect, it } from 'vitest';
import { WORD_CROSSFADE_29 } from './lower-third-lifecycle-core-29';

// Expected numbers are the authored keyframes of LT-ANIMATION-LIFECYCLES-29.json (sha256 4814054a...).
describe('lifecycle core', () => {
  it('word crossfade is the authored opacity-only pair', () => {
    expect(WORD_CROSSFADE_29.takeoverMs).toBe(250);
  });
});
