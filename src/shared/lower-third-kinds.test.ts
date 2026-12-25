import { describe, expect, it } from 'vitest';
import { LOWER_THIRD_NAMES_30, LOWER_THIRD_STYLE_KEYS_30 } from './lower-third-identity-30';
import { kindOfStyle, LOWER_THIRD_KINDS } from './lower-third-kinds';
import { findTemplates } from './lower-third-search';
import { LOWER_THIRD_TEMPLATES } from './lower-third-templates';

/*
 * The five kinds (the owner, 25 Dec 2026: "give simple, standard, premium, or something realistic, etc. classify based on
 * the designs"): each design has one, said once, and the search knows them by name.
 */
describe('the kinds of the lower thirds', () => {
  it('are five, in this order, each with a short line', () => {
    expect(LOWER_THIRD_KINDS.map((k) => k.name)).toEqual([
      'Simple',
      'Standard',
      'Premium',
      'Festive',
      'Playful',
    ]);
    for (const { id, name, line } of LOWER_THIRD_KINDS) {
      expect(id).toBe(name.toLowerCase());
      expect(line.length, line).toBeLessThanOrEqual(72);
    }
  });

  it('hold every design once: none without a kind, none in two', () => {
    const placed = LOWER_THIRD_KINDS.flatMap((k) => k.designs);
    expect(LOWER_THIRD_STYLE_KEYS_30).toHaveLength(106);
    expect([...placed].sort()).toEqual([...LOWER_THIRD_STYLE_KEYS_30].sort());
    expect(LOWER_THIRD_KINDS.map((k) => k.designs.length)).toEqual([11, 28, 45, 12, 10]);
  });

  it('keep what is revered out of Playful', () => {
    const playful = LOWER_THIRD_KINDS.find((k) => k.id === 'playful')?.designs ?? [];
    expect(playful.map((id) => LOWER_THIRD_NAMES_30[id])).toEqual([
      'Little train',
      'Neon sign',
      'Clockwork',
      'Hologram',
      'Rolling ball',
      'Camera shutter',
      'Ring of letters',
      'Twister',
      'Falling letters',
      'Spinning drums',
    ]);
    // Its page stands a mandir up.
    expect(kindOfStyle('lt30-OB-05')?.name).toBe('Festive');
  });

  it('are found by their names; an older design has none and is found as before', () => {
    const designs = LOWER_THIRD_TEMPLATES.filter((t) => t.id.startsWith('lt30-'));
    const older = LOWER_THIRD_TEMPLATES.filter((t) => !t.id.startsWith('lt30-'));
    for (const kind of LOWER_THIRD_KINDS)
      expect(
        findTemplates(designs, kind.name)
          .map((t) => t.input.look.style)
          .sort(),
      ).toEqual([...kind.designs].sort());
    for (const t of older) expect(kindOfStyle(t.input.look.style), t.id).toBeUndefined();
    for (const word of ['pro', 'max'])
      for (const list of [designs, older]) {
        const found = new Set(findTemplates(list, word).map((t) => t.id));
        for (const t of list) if (t.tier === word) expect(found.has(t.id), `${word}: ${t.id}`).toBe(true);
      }
  });
});
