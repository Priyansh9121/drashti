import { describe, expect, it } from 'vitest';
import { REVIEWED_LOWER_THIRDS } from '../../src/shared/lower-third-29';
import { isLowerThirdAnimation } from '../../src/shared/lower-third-animations';
import { TIER_NAMES } from '../../src/shared/lower-third-choreographies';
import {
  findReviewedPicks29,
  REVIEWED_PICKS_29,
  reviewedPickName29,
  reviewedPickNote29,
  studioAnimationName,
} from '../../src/shared/lower-third-picker-29';
import { findTemplates } from '../../src/shared/lower-third-search';
import { LOWER_THIRD_TEMPLATES, templatesOfTier } from '../../src/shared/lower-third-templates';
import { lowerThirdInputSchema, NEW_LOWER_THIRD } from '../../src/shared/lower-thirds';
import { ltMotion29 } from '../../src/shared/lt-motion-29';
import reviewedOriginal from '../../src/shared/__fixtures__/ui29-lower-third-reference.json';
import oracle from './ui29-lt-retier-oracle.json';

/** These are real producer-source gates. Red means missing implementation, never a fixture-derived runtime PASS. */
describe('latest owner tier policy, including all108 legacy', () => {
  it.each(oracle.rows)('$id belongs to $newTier from Bottom’s actual motion evidence', (row) => {
    const current = LOWER_THIRD_TEMPLATES.find((t) => t.id === row.id);
    expect(current, 'retier cannot remove a saved template').toBeDefined();
    expect(current?.tier).toBe(row.newTier);
    expect(templatesOfTier(row.newTier as 'standard' | 'pro' | 'max').some((t) => t.id === row.id)).toBe(
      true,
    );
    for (const other of ['standard', 'pro', 'max'] as const)
      if (other !== row.newTier) expect(templatesOfTier(other).some((t) => t.id === row.id)).toBe(false);
  });
  it('keeps every one of the48 approved animations registered', () => {
    expect(REVIEWED_LOWER_THIRDS.map((t) => t.id)).toEqual(reviewedOriginal.items.map((t) => t.id));
  });
  it.each(reviewedOriginal.items)('$id is Pro or Max; the24 formerly Standard are retiered', (item) => {
    const current = REVIEWED_LOWER_THIRDS.find((t) => t.id === item.id);
    expect(current?.tier).toBe(item.tier === 'max' ? 'max' : 'pro');
  });
  // The lead's ruling (16 Dec 2026): operators pick the 48 in the Studio's own section of them (StudioTabs'
  // AnimationTab lists findReviewedPicks29), not in the library search, which stays as it was.
  it.each(REVIEWED_LOWER_THIRDS)(
    '$id is found and chosen in the Studio’s section of the 48, by its name and its tier',
    (item) => {
      const tier = TIER_NAMES[item.tier];
      const shown = reviewedPickName29(item.id) ?? '';
      // Its name: readable words, never its id, and what "Comes in" shows once it is chosen.
      expect(shown).not.toBe('');
      expect(shown).not.toContain(item.id);
      expect(studioAnimationName(item.id)).toBe(shown);
      // Listed once, under its family and its tier, with that tier.
      const listed = REVIEWED_PICKS_29.filter((pick) => pick.animation.id === item.id);
      expect(listed).toHaveLength(1);
      expect(listed[0]?.tier).toBe(item.tier);
      expect(listed[0]?.group).toBe(`${item.family} (${tier})`);
      // Found by the Studio's one box: by the name it shows and by its reviewed entry's, alone and with its tier,
      // and never with the other tier.
      const other = item.tier === 'max' ? 'pro' : 'max';
      const finds = (query: string) =>
        findReviewedPicks29(query).some((pick) => pick.animation.id === item.id);
      for (const name of [shown, item.name]) {
        expect(finds(name), name).toBe(true);
        expect(finds(`${item.tier} ${name}`), `${item.tier} ${name}`).toBe(true);
        expect(finds(`${other} ${name}`), `${other} ${name}`).toBe(false);
      }
      // Chosen: its row sets the way in to its id, which a saved layer keeps; it goes out its own way, and the
      // Studio says its tier plainly.
      expect(listed[0]?.animation.reviewed?.id).toBe(item.id);
      expect(isLowerThirdAnimation(item.id)).toBe(true);
      const saved = lowerThirdInputSchema.parse({
        ...NEW_LOWER_THIRD,
        lines: ['Placeholder name', 'Placeholder title'],
        animation: item.id,
      });
      expect(saved.animation).toBe(item.id);
      expect(ltMotion29(item.id)?.owns).toContain('out');
      const note = reviewedPickNote29(item.id, { motion: 'lively', chip: 'yes', reduced: false }) ?? [];
      expect(note).toHaveLength(1);
      expect(note[0]?.startsWith(`${tier}: `), note[0]).toBe(true);
    },
  );
  it.each(oracle.rows)('$id is found by its new tier in native template search', (row) => {
    const current = LOWER_THIRD_TEMPLATES.find((t) => t.id === row.id);
    expect(current).toBeDefined();
    expect(
      findTemplates(LOWER_THIRD_TEMPLATES, `${row.newTier} ${current?.name ?? ''}`).some(
        (t) => t.id === row.id,
      ),
    ).toBe(true);
  });
});
