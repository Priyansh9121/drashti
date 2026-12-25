import { expect, it } from 'vitest';
import { LOWER_THIRD_TEMPLATES } from './lower-third-templates';
import { lowerThirdInputSchema } from '../lower-thirds';
import { resolveLowerThirdTier } from '../lifecycle/lower-third-tier';

/** alpha.31's own designs (render/films/), after the 94 the owner chose. */
const FILMS = [
  'LG-01',
  'LG-02',
  'LG-03',
  'LG-04',
  'LG-05',
  'LG-06',
  'CL-01',
  'CL-02',
  'CL-03',
  'CL-04',
  'CL-05',
  'CL-06',
];

it('registers all 94 new templates, and alpha.31’s after them, with native validation and tier binding', () => {
  const approved = LOWER_THIRD_TEMPLATES.filter((t) => t.id.startsWith('lt30-'));
  expect(approved.slice(0, 94).at(-1)?.id).toBe('lt30-OB-18');
  expect(approved.slice(94).map((t) => t.id)).toEqual(FILMS.map((id) => `lt30-${id}`));
  expect(approved.slice(94).every((t) => t.tier === 'max')).toBe(true);
  expect(approved[0]?.id).toBe('lt30-ST-01');
  for (const template of approved) {
    expect(lowerThirdInputSchema.safeParse(template.input).success).toBe(true);
    expect(resolveLowerThirdTier(template.input).drawing).toBe('tiered');
    expect(resolveLowerThirdTier(template.input).tier).toBe(template.tier);
  }
  expect(LOWER_THIRD_TEMPLATES.some((t) => !t.id.startsWith('lt30-'))).toBe(true);
});
