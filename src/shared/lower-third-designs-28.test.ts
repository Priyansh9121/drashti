import { describe, expect, it } from 'vitest';
import { contrastRatio, over } from './contrast';
import { CHOREOGRAPHIES, isChoreography } from './lower-third-choreographies';
import { ALPHA28_DESIGNS } from './lower-third-designs-28';
import { OFFERED_MOTIONS, OFFERED_STYLES } from './lower-third-studio';
import { styleDrawing } from './lower-third-styles';
import { LOWER_THIRD_TEMPLATES, templatesOfTier } from './lower-third-templates';
import { lowerThirdInputSchema, shownLines } from './lower-thirds';

/*
 * alpha.28's templates in three tiers (the owner, 10 Dec 2026): Standard (animated, light on any computer), Pro
 * (richer: masks, layers, kinetic words, idle motion) and Max (Pro's moves with light rendered in Blender, on a
 * computer with a graphics chip; its Pro version elsewhere). Each is a choreography of its own tier with a look of
 * its own, placeholder words only, made of what the studio offers, its words easy to read.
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
const templateOf = (id: string) => LOWER_THIRD_TEMPLATES.find((t) => t.id === id);

describe('alpha.28 templates', () => {
  it('come last in the gallery, each by its own name, after the 86 before them', () => {
    expect(LOWER_THIRD_TEMPLATES).toHaveLength(86 + ALPHA28_DESIGNS.length);
    expect(LOWER_THIRD_TEMPLATES.slice(86).map((t) => t.id)).toEqual(ALPHA28_DESIGNS.map((d) => d.id));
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

  it('each one’s move is a choreography of its tier, its look one the studio offers, its words placeholders', () => {
    for (const d of ALPHA28_DESIGNS) {
      const t = templateOf(d.id);
      expect(t, d.id).toBeDefined();
      if (!t) continue;
      expect(t.tier, d.id).toBe(d.tier);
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

  it('the gallery’s tiers: Standard holds the 86 before alpha.28 and alpha.28’s Standard ones; Pro and Max theirs', () => {
    const standard = templatesOfTier('standard');
    expect(standard.slice(0, 86)).toEqual(LOWER_THIRD_TEMPLATES.slice(0, 86));
    expect(standard.slice(86).map((t) => t.name)).toEqual(STANDARD);
    for (const tier of ['pro', 'max'] as const)
      expect(templatesOfTier(tier).map((t) => t.id)).toEqual(
        ALPHA28_DESIGNS.filter((d) => d.tier === tier).map((d) => d.id),
      );
    expect(LOWER_THIRD_TEMPLATES.slice(0, 86).every((t) => t.tier === 'standard')).toBe(true);
  });
});
