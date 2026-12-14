import { describe, expect, it } from 'vitest';
import { REVIEWED_LOWER_THIRDS } from '../../src/shared/lower-third-29';
import { findAnimations, findTemplates } from '../../src/shared/lower-third-search';
import { LOWER_THIRD_TEMPLATES, templatesOfTier } from '../../src/shared/lower-third-templates';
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
  it.each(REVIEWED_LOWER_THIRDS)('$id remains reachable by its real native animation search', (item) => {
    for (const phase of ['in', 'out'] as const)
      expect(findAnimations(item.name, phase).some((entry) => entry.animation.id === item.id)).toBe(true);
  });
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
