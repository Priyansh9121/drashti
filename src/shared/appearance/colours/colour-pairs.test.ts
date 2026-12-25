import { describe, expect, it } from 'vitest';
import { APPROVED_COLOURS_30, partnerOf31 } from './approved-look';
import { SWITCH_STOPS } from '../switches/switch-stops';

/* A light colour and the dark one that belongs to it (the owner, 25 Dec 2026: "the toggle from black to white"). */
const named = (id: string) => {
  const colour = APPROVED_COLOURS_30.find((entry) => entry.id === id);
  if (!colour) throw new Error(`No colour ${id}`);
  return colour;
};

describe('the pairs of the colours', () => {
  it('gives every colour a partner in the list that is dark where it is light', () => {
    for (const { id, dark } of APPROVED_COLOURS_30) expect(named(partnerOf31(id)).dark, id).toBe(!dark);
  });
  it('leads back from a partner to the colour that names it', () => {
    const pairs = APPROVED_COLOURS_30.filter((colour) => colour.pair !== undefined);
    expect(pairs).toHaveLength(40);
    for (const { id } of pairs) expect(partnerOf31(partnerOf31(id)), id).toBe(id);
  });
  it('gives every other one, and one’s own, Pearl Day or Pearl Night', () => {
    expect([named('s82').name, named('s83').name]).toEqual(['Pearl Day', 'Pearl Night']);
    for (const { id, dark, pair } of APPROVED_COLOURS_30)
      if (pair === undefined) expect(partnerOf31(id), id).toBe(dark ? 's82' : 's83');
    expect(partnerOf31('own-abc123', true)).toBe('s82');
    expect(partnerOf31('own-abc123', false)).toBe('s83');
  });
  it('has the switch’s four stops in the order of the day', () => {
    expect(SWITCH_STOPS.map((id) => named(id).name)).toEqual([
      'Palace Sunrise',
      'Pearl Day',
      'White Onyx and Black Amber',
      'Pearl Night',
    ]);
  });
});
