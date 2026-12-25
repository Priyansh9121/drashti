import { describe, expect, it } from 'vitest';
import alpha29 from '../../../tests/e2e/every-colour/a31-alpha29-lower-thirds.json';
import { lowerThirdInputSchema } from '../lower-thirds/lower-thirds';
import { LOWER_THIRD_TEMPLATES } from '../lower-thirds/templates/lower-third-templates';

/** The old lower thirds stay ("Older designs"), until the owner says otherwise: a saved show opens as it was. */
describe('alpha.29’s lower thirds', () => {
  const now = new Map(LOWER_THIRD_TEMPLATES.map((t) => [t.id, t]));

  it('are all still there, none under another name', () => {
    expect(alpha29.length).toBeGreaterThan(100);
    expect(alpha29.filter((t) => now.get(t.id)?.name !== t.name).map((t) => `${t.id} ${t.name}`)).toEqual([]);
  });

  it('still open as they were saved', () => {
    for (const t of alpha29) {
      const read = lowerThirdInputSchema.safeParse(t.input);
      expect(read.success, `${t.id} opens`).toBe(true);
      expect(read.data, `${t.id} is unchanged`).toEqual(t.input);
    }
  });
});
