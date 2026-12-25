import { describe, expect, it } from 'vitest';
import { parseEngineCommand } from '../../engine/commands';
import { initialEngineState } from '../../engine/state';
import { mediaInState, mediaUpNow } from '../../nodes/node-media';
import {
  DEFAULT_LOWER_THIRD_LOOK,
  type LowerThirdInput,
  lowerThirdInputSchema,
  lowerThirdSchema,
} from '../lower-thirds';

/*
 * A lower third's logo (alpha.28): a picture from the library, drawn in a square at the start of its panel. It is
 * optional, kept beside the look (never in it), and travels with the lower third to every screen, node and phone.
 */

const input: LowerThirdInput = {
  lines: ['Placeholder name', 'Placeholder role'],
  look: DEFAULT_LOWER_THIRD_LOOK,
  where: 'both',
  animation: 'lt28-hairline',
};

describe('a lower third’s logo', () => {
  it('is optional: one without a logo, or with a library picture, is kept', () => {
    expect(lowerThirdInputSchema.safeParse(input).success).toBe(true);
    expect(lowerThirdInputSchema.safeParse({ ...input, logo: { media: 'placeholder-logo' } }).success).toBe(
      true,
    );
    expect(
      lowerThirdInputSchema.safeParse({ ...input, logo: { media: 'placeholder-logo', fit: 'contain' } })
        .success,
    ).toBe(true);
  });

  it('refuses a logo of any other shape: no picture, a path, another fit, or a field it does not know', () => {
    for (const logo of [
      null,
      'placeholder-logo',
      {},
      { media: '' },
      { media: '../outside.png' },
      { media: '/Users/placeholder/logo.png' },
      { media: 'placeholder-logo', fit: 'cover' },
      { media: 'placeholder-logo', url: 'https://placeholder.invalid/logo.png' },
    ])
      expect(lowerThirdInputSchema.safeParse({ ...input, logo }).success, JSON.stringify(logo)).toBe(false);
  });

  it('goes up with the lower third: the engine takes it, and a node copies its picture while it is up', () => {
    const logo = { media: 'placeholder-logo' };
    expect(lowerThirdSchema.safeParse({ id: 'placeholder', ...input, logo }).success).toBe(true);
    expect(
      parseEngineCommand({ type: 'showLowerThird', lowerThird: { id: 'placeholder', ...input, logo } }),
    ).toMatchObject({ ok: true });
    const state = initialEngineState();
    state.layers.lowerThird = { id: 'placeholder', ...input, logo, shownAt: 0 };
    expect(mediaInState(state).now).toEqual(['placeholder-logo']);
    expect(mediaUpNow(state).has('placeholder-logo')).toBe(true);
    state.layers.lowerThird = { id: 'placeholder', ...input, shownAt: 0 };
    expect(mediaInState(state).now).toEqual([]);
  });
});
