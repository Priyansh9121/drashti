import { describe, expect, it } from 'vitest';
import { APPROVED_APPEARANCES_30 } from './approved-appearance30';
import {
  CHILDREN_SWITCHES,
  GLASS_FAMILY,
  isSwitchStyle,
  SWITCH_NAMES,
  SWITCH_STYLES,
  switchesFor,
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

  it('are Glass only in the colours made of glass; every other colour, and one’s own, keeps Plain', () => {
    expect(switchesFor({ family: GLASS_FAMILY })).toBe('glass');
    expect(switchesFor({})).toBe('plain');
    for (const colour of APPROVED_APPEARANCES_30)
      expect(switchesFor(colour), colour.name).toBe(colour.family === GLASS_FAMILY ? 'glass' : 'plain');
    expect(APPROVED_APPEARANCES_30.filter((c) => switchesFor(c) === 'plain').length).toBeGreaterThanOrEqual(
      55,
    );
  });
});
