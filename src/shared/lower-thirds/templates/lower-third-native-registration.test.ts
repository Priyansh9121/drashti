import { describe, expect, it } from 'vitest';
import { TEMPLATE_CATALOGUE_SOURCE_29 } from './lower-third-template-catalogue-source';
import { lowerThirdInputSchema } from '../lower-thirds';
import { isLowerThirdAnimation } from '../designs/lower-third-animations';
import { TEMPLATE_REGISTRATIONS_29 } from './lower-third-template-registration';

describe('reviewed template identities in the native strict input boundary', () => {
  for (const template of TEMPLATE_CATALOGUE_SOURCE_29) {
    it(`loads ${template.id} with its exact style, words and user logo`, () => {
      const input = { ...template.input, logo: { media: 'user-own-logo', fit: 'contain' } };
      const parsed = lowerThirdInputSchema.safeParse(input);
      expect(parsed.success).toBe(true);
      if (parsed.success) {
        expect(parsed.data.look.style).toBe(template.input.look.style);
        expect(parsed.data.lines).toEqual(template.input.lines);
        expect(parsed.data.logo).toEqual(input.logo);
      }
      expect(isLowerThirdAnimation(template.input.animation)).toBe(true);
    });
  }
  it('refuses forged styles, animation prefixes and extra fields', () => {
    const template = TEMPLATE_CATALOGUE_SOURCE_29[0];
    expect(template).toBeDefined();
    if (!template) return;
    expect(
      lowerThirdInputSchema.safeParse({
        ...template.input,
        look: { ...template.input.look, style: 'lt29-forged' },
      }).success,
    ).toBe(false);
    expect(lowerThirdInputSchema.safeParse({ ...template.input, animation: 'lt29-forged' }).success).toBe(
      false,
    );
    expect(lowerThirdInputSchema.safeParse({ ...template.input, forged: true }).success).toBe(false);
    expect(TEMPLATE_REGISTRATIONS_29).toHaveLength(200);
  });
});
