import { LOWER_THIRD_DESIGNS_30 } from './lower-third-clock-30';
import { describe, expect, it } from 'vitest';
import legacy from './__fixtures__/lower-third-legacy-inputs-29.json';
import { NEW_LOWER_THIRD_TEMPLATES_29 } from './lower-third-designs-29';
import {
  BEST_LOWER_THIRD_TEMPLATES,
  LEGACY_LOWER_THIRD_TEMPLATES,
  RECOMMENDED_LOWER_THIRD_TEMPLATES,
  LOWER_THIRD_TEMPLATES,
  templatesOfTier,
} from './lower-third-templates';
import { findTemplates } from './lower-third-search';
import { lowerThirdInputSchema } from './lower-thirds';
import { templateDesign29 } from './lower-third-template-data-29';

/** alpha.31's own designs (render/films/; their ids are pinned in lower-third-catalogue-30.test.ts). */
const FILMS_31 = 12;

describe('the reviewed200 in the actual native catalogue and gallery paths', () => {
  it('keeps the original108 first, then every reviewed200 exactly once', () => {
    expect(LOWER_THIRD_TEMPLATES.slice(0, 108).map(({ id, input }) => ({ id, input }))).toEqual(legacy);
    expect(LOWER_THIRD_TEMPLATES.slice(0, 308)).toHaveLength(308);
    expect(LOWER_THIRD_TEMPLATES).toHaveLength(402 + FILMS_31);
    expect(LOWER_THIRD_TEMPLATES.slice(308).map((t) => t.id)).toEqual(
      LOWER_THIRD_DESIGNS_30.map((d) => `lt30-${d.id}`),
    );
    expect(LOWER_THIRD_TEMPLATES.slice(108, 308).map(({ id }) => id)).toEqual(
      NEW_LOWER_THIRD_TEMPLATES_29.map(({ id }) => id),
    );
    expect(new Set(LOWER_THIRD_TEMPLATES.map(({ id }) => id)).size).toBe(402);
    expect(new Set(LOWER_THIRD_TEMPLATES.slice(0, 308).map(({ name }) => name.toLowerCase())).size).toBe(308);
    // Lead ruling (owner-delegated, 14 Dec): alpha.28's curated Best 20 stays exactly as it was (its exact list is
    // pinned in lower-third-studio.test.ts). The new 94 lead Recommended; the original curated 20 remain intact
    // after them. All retains the original 308 unchanged, followed by the exact approved 94.
    const legacyIds = new Set(LEGACY_LOWER_THIRD_TEMPLATES.map(({ id }) => id));
    expect(BEST_LOWER_THIRD_TEMPLATES).toHaveLength(20);
    expect(RECOMMENDED_LOWER_THIRD_TEMPLATES).toHaveLength(114 + FILMS_31);
    expect(BEST_LOWER_THIRD_TEMPLATES.filter(({ id }) => !legacyIds.has(id))).toEqual([]);
  });

  it.each(NEW_LOWER_THIRD_TEMPLATES_29)(
    'registers $id without changing its reviewed words, look or plan identity',
    (expected) => {
      const template = LOWER_THIRD_TEMPLATES.find(({ id }) => id === expected.id);
      expect(template).toEqual(expected);
      if (!template) return;
      const design = templateDesign29(template.input.look.style);
      expect(design?.template).toEqual(template);
      expect(template.input.lines.filter(Boolean).every((line) => line.startsWith('Placeholder'))).toBe(true);
      expect(template.input.logo).toBeUndefined();
      expect(design?.motion.wordsReadableByMs).toBeLessThanOrEqual(600);
    },
  );

  it.each(NEW_LOWER_THIRD_TEMPLATES_29)(
    'finds $id by its current name and canonical tier in the real gallery search',
    (template) => {
      expect(findTemplates(LOWER_THIRD_TEMPLATES, template.name).map(({ id }) => id)).toContain(template.id);
      expect(
        findTemplates(LOWER_THIRD_TEMPLATES, `${template.tier} ${template.name}`).map(({ id }) => id),
      ).toContain(template.id);
      expect(templatesOfTier(template.tier).map(({ id }) => id)).toContain(template.id);
      for (const other of ['standard', 'pro', 'max'] as const)
        if (other !== template.tier)
          expect(templatesOfTier(other).map(({ id }) => id)).not.toContain(template.id);
    },
  );

  it.each(NEW_LOWER_THIRD_TEMPLATES_29)(
    'accepts the exact $id native saved input and retains custom words and an own-logo slot',
    ({ input }) => {
      const initial = lowerThirdInputSchema.safeParse(input);
      expect(initial.success).toBe(true);
      if (initial.success) expect(initial.data).toEqual(input);
      const saved = {
        ...input,
        lines: ['User name', 'વપરાશકર્તાની ભૂમિકા', 'User third line'],
        logo: { media: '8cc06266-6341-449e-910c-000000000002', fit: 'contain' },
      };
      const parsed = lowerThirdInputSchema.safeParse(saved);
      expect(parsed.success).toBe(true);
      if (parsed.success) expect(parsed.data).toEqual(saved);
    },
  );

  it('projects all308 effective tiers into the real tier collections', () => {
    expect(templatesOfTier('standard').filter((t) => !t.id.startsWith('lt30-'))).toHaveLength(31);
    expect(templatesOfTier('standard').filter((t) => t.id.startsWith('lt30-'))).toHaveLength(12);
    expect(templatesOfTier('pro').filter((t) => !t.id.startsWith('lt30-'))).toHaveLength(191);
    expect(templatesOfTier('pro').filter((t) => t.id.startsWith('lt30-'))).toHaveLength(12);
    expect(templatesOfTier('max').filter((t) => !t.id.startsWith('lt30-'))).toHaveLength(86);
    expect(templatesOfTier('max').filter((t) => t.id.startsWith('lt30-'))).toHaveLength(70 + FILMS_31);
    expect(
      ['standard', 'pro', 'max'].flatMap((tier) =>
        LOWER_THIRD_TEMPLATES.filter((template) => template.tier === tier),
      ),
    ).toHaveLength(402 + FILMS_31);
  });

  it.each(['lt29-unregistered', 'lt29-__proto__', 'constructor', 'toString'])(
    'still refuses an unregistered style or animation %s',
    (unknown) => {
      const first = NEW_LOWER_THIRD_TEMPLATES_29[0];
      expect(first).toBeDefined();
      if (!first) return;
      expect(
        lowerThirdInputSchema.safeParse({ ...first.input, look: { ...first.input.look, style: unknown } })
          .success,
      ).toBe(false);
      expect(lowerThirdInputSchema.safeParse({ ...first.input, animation: unknown }).success).toBe(false);
    },
  );
});
