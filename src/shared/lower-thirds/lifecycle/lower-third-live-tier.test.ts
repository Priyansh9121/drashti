import { describe, expect, it } from 'vitest';
import reference from '../../__fixtures__/ui29-lower-third-tier-reference.json';
import { LOWER_THIRD_TEMPLATES } from '../templates/lower-third-templates';
import { LOWER_THIRD_29_IDS } from '../lower-third';
import { animationById } from '../designs/lower-third-animations';
import { DEFAULT_LOWER_THIRD_LOOK, lowerThirdInputSchema, type LowerThirdInput } from '../lower-thirds';
import * as Live from './lower-third-live';

function tier(input: LowerThirdInput) {
  const resolver = Live.lowerThirdLiveTier;
  expect(
    resolver,
    'resolve the published motion classification from saved fields, without a template id',
  ).toBeTypeOf('function');
  return resolver(input);
}

describe('saved lower-third tier compatibility with Bottom’s published source audit', () => {
  it.each(reference.rows)(
    '$id: keeps the exact saved input and resolves its canonical $tier tier',
    async (row) => {
      const template = LOWER_THIRD_TEMPLATES.find((item) => item.id === row.id);
      expect(template).toBeDefined();
      if (!template) throw new Error('The original108 catalogue must retain every template');
      const saved = template.input;
      const before = JSON.stringify(saved);
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(before));
      expect(Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')).toBe(
        row.savedInputSha256,
      );
      expect(lowerThirdInputSchema.parse(saved)).toEqual(saved);
      expect(tier(saved)).toBe(row.tier);
      expect(JSON.stringify(saved)).toBe(before);
      // A library UUID, edited words and the user's own logo carry no template identity.
      const customised = {
        ...saved,
        id: 'library-copy',
        lines: ['Saved user words', 'શ્રી સ્વામિનારાયણ'],
        logo: { media: 'user-logo' },
      };
      expect(tier(customised)).toBe(row.tier);
      expect(customised.logo.media).toBe('user-logo');
      expect(customised.lines).toEqual(['Saved user words', 'શ્રી સ્વામિનારાયણ']);
    },
  );

  it('uses actual incoming and outgoing animation plus background motion for custom saved records', () => {
    const animation = 'fade-steady';
    const input: LowerThirdInput = {
      lines: ['Saved user words'],
      look: DEFAULT_LOWER_THIRD_LOOK,
      animation,
      where: 'both',
    };
    expect(tier(input)).toBe('standard');
    expect(tier({ ...input, outAnimation: 'slide-left-steady' })).toBe('pro');
    expect(tier({ ...input, look: { ...input.look, motion: 'line' } })).toBe('pro');
  });

  it('recognises all42 Pro and6 Max reviewed IDs using their actual effective metadata', () => {
    for (const animation of LOWER_THIRD_29_IDS) {
      const input: LowerThirdInput = {
        lines: ['Placeholder name'],
        look: DEFAULT_LOWER_THIRD_LOOK,
        animation,
        where: 'both',
      };
      expect(tier(input)).toBe(animationById(animation).reviewed?.tier);
    }
  });
});
