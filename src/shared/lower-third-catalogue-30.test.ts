import { expect, it } from 'vitest';
import { LOWER_THIRD_TEMPLATES } from './lower-third-templates';
import { lowerThirdInputSchema } from './lower-thirds';
import { resolveLowerThirdTier } from './lower-third-tier-29';

it('registers all 94 new templates with native validation and tier binding', () => {
  const approved = LOWER_THIRD_TEMPLATES.filter((t) => t.id.startsWith('lt30-'));
  expect(approved).toHaveLength(94);
  expect(approved[0]?.id).toBe('lt30-ST-01');
  for (const template of approved) {
    expect(lowerThirdInputSchema.safeParse(template.input).success).toBe(true);
    expect(resolveLowerThirdTier(template.input).drawing).toBe('tiered');
    expect(resolveLowerThirdTier(template.input).tier).toBe(template.tier);
  }
  expect(LOWER_THIRD_TEMPLATES.some((t) => !t.id.startsWith('lt30-'))).toBe(true);
});
