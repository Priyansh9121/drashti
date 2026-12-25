import { describe, expect, it } from 'vitest';
import { contrastRatio, over } from '../../words/contrast';
import { CHOREOGRAPHIES, isChoreography, type LowerThirdTier } from './lower-third-choreographies';
import { ALPHA28_DESIGNS } from './lower-third-designs-28';
import { OFFERED_MOTIONS, OFFERED_STYLES } from '../templates/lower-third-studio';
import { styleDrawing } from '../templates/lower-third-styles';
import { LOWER_THIRD_TEMPLATES } from '../templates/lower-third-templates';
import { lowerThirdInputSchema } from '../lower-thirds';
import { shownLines } from '../lower-third-words';

/*
 * Preserve alpha.28's source designs, choreography definitions and saved looks. The final alpha.29 owner policy
 * classifies every animated non-GPU template as Pro; source tier descriptors below remain historical metadata.
 * Only the effective gallery-tier expectations change under that explicit policy.
 */

const PLACEHOLDER = /^(Placeholder|નમૂના|नमूना)/u;
const STANDARD = [
  'Hairline',
  'Kicker tab',
  'Letterbox',
  'Cross bars',
  'Side rule',
  'Soft card',
  'Name lands',
  'Diya calm',
];
const PRO = [
  'Glint plate',
  'Slant whip',
  'Colour chase',
  'Word punch',
  'Layer stack',
  'Edge trace',
  'Ticker flip',
  'Aarti sweep',
];
// The owner adds200 templates after the original108. Preserve every original exact-count/order/tier
// assertion on its actual public-catalogue prefix; the new gallery606 cases assert the complete308.
const originalGallery = () => LOWER_THIRD_TEMPLATES.slice(0, 86 + ALPHA28_DESIGNS.length);
const originalTier = (tier: LowerThirdTier) => originalGallery().filter((template) => template.tier === tier);
const templateOf = (id: string) => LOWER_THIRD_TEMPLATES.find((t) => t.id === id);

describe('alpha.28 templates', () => {
  it('retain the original gallery prefix and order after the 86 before them', () => {
    expect(originalGallery()).toHaveLength(86 + ALPHA28_DESIGNS.length);
    expect(LOWER_THIRD_TEMPLATES.slice(86, 86 + ALPHA28_DESIGNS.length).map((t) => t.id)).toEqual(
      ALPHA28_DESIGNS.map((d) => d.id),
    );
    expect(new Set(LOWER_THIRD_TEMPLATES.map((t) => t.name.toLowerCase())).size).toBe(
      LOWER_THIRD_TEMPLATES.length,
    );
  });

  it('Standard: the eight, each with a Standard choreography of its own', () => {
    const standard = ALPHA28_DESIGNS.filter((d) => d.tier === 'standard');
    expect(standard.map((d) => d.name)).toEqual(STANDARD);
    expect(new Set(standard.map((d) => d.animation)).size).toBe(STANDARD.length);
  });

  it('Pro: the eight, richer: light, colour or a frame crossing, words punched in one by one, most moving gently while up', () => {
    const pro = ALPHA28_DESIGNS.filter((d) => d.tier === 'pro');
    expect(pro.map((d) => d.name)).toEqual(PRO);
    const moves = pro.map((d) => CHOREOGRAPHIES[d.animation]);
    expect(new Set(pro.map((d) => d.animation)).size).toBe(PRO.length);
    expect(new Set(moves.map((c) => c.flare).filter(Boolean))).toEqual(new Set(['glint', 'block', 'frame']));
    expect(moves.filter((c) => c.idle).length).toBeGreaterThanOrEqual(5);
    expect(moves.some((c) => c.unit === 'word')).toBe(true);
  });

  it('retains each saved choreography and look, with the owner final animated Pro/Max gallery tier', () => {
    for (const d of ALPHA28_DESIGNS) {
      const t = templateOf(d.id);
      expect(t, d.id).toBeDefined();
      if (!t) continue;
      expect(t.tier, d.id).toBe(d.tier === 'max' ? 'max' : 'pro');
      expect(isChoreography(t.input.animation), d.id).toBe(true);
      if (isChoreography(t.input.animation))
        expect(CHOREOGRAPHIES[t.input.animation].tier, d.id).toBe(d.tier);
      expect(lowerThirdInputSchema.safeParse(t.input).success, d.id).toBe(true);
      for (const line of shownLines(t.input.lines)) expect(line, d.id).toMatch(PLACEHOLDER);
      expect(OFFERED_STYLES, d.id).toContain(t.input.look.style ?? 'box');
      expect(OFFERED_MOTIONS, d.id).toContain(t.input.look.motion ?? 'none');
      expect(t.input.outAnimation, d.id).toBeUndefined();
    }
  });

  it('a flare (light or colour crossing) only on a style with one band of colour to cross', () => {
    for (const d of ALPHA28_DESIGNS) {
      const look = templateOf(d.id)?.input.look;
      if (!look || !isChoreography(d.animation) || !CHOREOGRAPHIES[d.animation].flare) continue;
      expect(styleDrawing(look, 40).fill, d.id).toBe('band');
    }
  });

  it('each one’s words stand out 4.5 to 1 at least from the band they sit on', () => {
    for (const d of ALPHA28_DESIGNS) {
      const look = templateOf(d.id)?.input.look;
      if (!look || look.style === 'words' || look.style === 'glass') continue;
      expect(look.bandOpacity, d.id).toBeGreaterThanOrEqual(0.85);
      const under = [look.band];
      if (look.motion === 'glow') under.push(over(look.accent ?? '#000000', 0.6, look.band));
      if (look.motion === 'shine') under.push(over('#ffffff', 0.34, look.band));
      if (look.motion === 'lamps') under.push(over(look.accent ?? '#000000', 0.6, look.band));
      for (const colour of under)
        expect(contrastRatio(look.text, colour), `${d.id} on ${colour}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('the original gallery follows actual motion: one still Standard, 101 animated Pro, six GPU Max', () => {
    expect(originalTier('standard').map((t) => t.id)).toEqual(['glass']);
    expect(originalTier('pro')).toHaveLength(101);
    expect(originalTier('max').map((t) => t.id)).toEqual(
      ALPHA28_DESIGNS.filter((d) => d.tier === 'max').map((d) => d.id),
    );
    expect(LOWER_THIRD_TEMPLATES.slice(0, 86).filter((t) => t.tier === 'pro')).toHaveLength(85);
  });
});
