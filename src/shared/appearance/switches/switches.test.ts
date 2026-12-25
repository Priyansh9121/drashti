import { describe, expect, it } from 'vitest';
import { APPROVED_COLOURS_30 } from '../colours/approved-look';
import {
  CHILDREN_SWITCHES,
  isSwitchStyle,
  SWITCH_NAMES,
  SWITCH_STYLES,
  switchStyleFor,
  switchStyleOf,
} from './switches';

/* The thirteen kinds of on/off switch (alpha.31), and which one a computer has while nobody has chosen. */

describe('the switches', () => {
  it('are thirteen, Plain first, each with a plain name of its own, and the two for a children’s sabha last', () => {
    expect(SWITCH_STYLES).toHaveLength(13);
    expect(SWITCH_STYLES[0]).toBe('plain');
    const names = SWITCH_STYLES.map((style) => SWITCH_NAMES[style]);
    expect(new Set(names).size).toBe(13);
    for (const name of names) expect(name).toMatch(/^[A-Z][a-z]+(?: [a-z]+)?$/u);
    expect(SWITCH_STYLES.slice(-CHILDREN_SWITCHES.length)).toEqual(CHILDREN_SWITCHES);
  });

  it('reads anything it does not know as Plain', () => {
    for (const style of SWITCH_STYLES) {
      expect(isSwitchStyle(style)).toBe(true);
      expect(switchStyleOf(style)).toBe(style);
    }
    for (const other of ['', 'Glass', 'lava', '__proto__', 'toString', null, undefined, 3, ['glass'], {}])
      expect(switchStyleOf(other)).toBe('plain');
  });

  it('are Glass in every colour made of glass, whatever its group; every other colour, and one’s own, keeps Plain', () => {
    expect(switchStyleFor(undefined)).toBe('plain');
    expect(switchStyleFor({})).toBe('plain');
    const groups = (style: string) =>
      APPROVED_COLOURS_30.filter(({ t }) => switchStyleFor(t) === style).map(({ group }) => group);
    expect(new Set(groups('glass'))).toEqual(new Set(['Day and night', 'Made for a purpose']));
    expect(groups('plain').filter((group) => groups('glass').includes(group))).toEqual([]);
    // The 55 colours there were before the new ones.
    expect(groups('plain')).toHaveLength(55);
  });
});
