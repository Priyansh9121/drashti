import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Appearance } from '../shared/appearance/appearances';
import {
  APPEARANCE_FAMILIES,
  BLACK,
  BUILT_IN,
  COLOUR_TOKENS,
  COMBO_FAMILY,
  DECORATION_TOKENS,
  familyOf,
  onOwnGround,
  plainDecoration,
  WHITE,
} from '../shared/appearance/appearances';
import { COMBOS } from '../shared/appearance/combos';
import { appearanceProblems, LOOKS_APART, lookApart, lookApartColoured } from '../shared/appearance/rules';
import { depthStateVars } from './appearance/appearance-service';

/*
 * The colour combos (alpha.28; the owner, 12 Dec: “add more colour combinations to white and black, but unique, not
 * just colours”, then “give white combos” and “good” to the sheets). Each is White or Black with two or three colours
 * that belong together, on its top bar, the line under it, Next, the chosen thing's mark and the headings, and one
 * small detail of its own (styles/looks-combos.css). The ground stays its base's exactly.
 */

/** White's eight, in the window's order. */
const WHITE_COMBOS = ['sinhasan', 'mayur', 'galgota', 'parijat', 'diya', 'gulab', 'jambu', 'sindoor'];

const baseOf = (a: Appearance): Appearance => (a.base === 'dark' ? BLACK : WHITE);
/** The colours a combo makes its own: Next's (every primary button's) and the words on it. */
const OWN_COLOURS = new Set(['primary-hi', 'primary', 'primary-lo', 'on-primary', 'primary-edge']);
/** The decoration a combo makes its own: the top bar and its words, the marks and the headings. */
const OWN_DECORATION = new Set([
  'header',
  'header-2',
  'on-header',
  'on-header-muted',
  'header-ring',
  'header-field',
  'second',
  'heading',
]);
const CSS = readFileSync(join(__dirname, '..', 'renderer', 'src', 'styles', 'looks-combos.css'), 'utf8');
const OPERATOR = readFileSync(join(__dirname, '..', 'renderer', 'src', 'operator', 'main.tsx'), 'utf8');

describe('colour combos (alpha.28, the owner: “add more colour combinations to white and black”)', () => {
  it('White’s eight are in the Colour combos family, right after Black and White, on their base’s own ground', () => {
    expect(APPEARANCE_FAMILIES.slice(0, 2)).toEqual(['Plain', COMBO_FAMILY]);
    expect(
      BUILT_IN.slice(2)
        .filter((a) => a.base === 'light' && familyOf(a) === COMBO_FAMILY)
        .map((a) => a.id),
    ).toEqual(WHITE_COMBOS);
    expect(BUILT_IN.slice(2, 2 + COMBOS.length)).toEqual(COMBOS);
    for (const a of COMBOS) expect(onOwnGround(a), a.name).toBe(true);
    expect(onOwnGround(BLACK) && onOwnGround(WHITE)).toBe(true);
    expect(BUILT_IN.filter((a) => onOwnGround(a)).length).toBe(2 + COMBOS.length);
  });

  it.each(COMBOS.map((a) => [a.name, a] as const))(
    '%s keeps its base’s ground (every surface, word, line, state and zone, no band), with colour only on its top bar, Next, the marks and the headings',
    (_name, a) => {
      const base = baseOf(a);
      for (const t of COLOUR_TOKENS) if (!OWN_COLOURS.has(t)) expect(a.colours[t], t).toBe(base.colours[t]);
      expect(a.zones).toEqual(base.zones);
      expect(a.tints).toBeUndefined();
      expect(a.moving).toBeUndefined();
      const plain = plainDecoration(base.colours);
      for (const t of DECORATION_TOKENS)
        if (!OWN_DECORATION.has(t)) expect(a.decoration[t], t).toEqual(plain[t]);
      expect(a.decoration.band).toEqual([]);
      // Its own colours: a top bar, a Next, a mark and headings unlike its base's.
      expect(a.decoration.header).not.toBe(base.decoration.header);
      expect(a.colours.primary).not.toBe(base.colours.primary);
      expect(a.decoration.second).not.toBe(base.decoration.second);
      expect(a.decoration.heading).not.toBe(base.decoration.heading);
      expect(appearanceProblems(a)).toEqual([]);
    },
  );

  it('paints rows, hovers and presses as its base does (Black’s and White’s own state paints)', () => {
    for (const a of COMBOS) expect(depthStateVars(a), a.name).toEqual(depthStateVars(baseOf(a)));
  });

  it('each has the line under its top bar and one detail of its own, none in forced colours (styles/looks-combos.css)', () => {
    expect(OPERATOR).toContain("import '../styles/looks-combos.css';");
    const body = CSS.replace(/\/\*[\s\S]*?\*\//gu, '').trim();
    // Every rule inside one block that forced colours skip.
    expect(body.startsWith('@media not (forced-colors: active) {')).toBe(true);
    expect(body.indexOf('@media', 1)).toBe(-1);
    for (const id of WHITE_COMBOS) {
      const named = CSS.split(`[data-appearance='${id}']`).length - 1;
      // Once in the line under the top bar, once in its own detail's block.
      expect(named, id).toBe(2);
    }
    for (const a of BUILT_IN.filter((b) => familyOf(b) !== COMBO_FAMILY))
      expect(CSS, a.id).not.toContain(`[data-appearance='${a.id}']`);
    // Flat: no animation, filter, gradient or picture of its own.
    expect(body).not.toMatch(/animation|transition|filter|gradient|url\(/u);
  });

  it('measures “no two alike” for a combo on its five coloured places (the owner’s “Yes, allow both”, 12 Dec)', () => {
    const [sinhasan, diya] = [COMBOS[0], COMBOS[4]];
    if (!sinhasan || !diya) throw new Error('two combos');
    // Over all fourteen places two combos share the window, its panels and the middle.
    expect(lookApart(sinhasan, diya)).toBeLessThan(lookApartColoured(sinhasan, diya));
    expect(lookApartColoured(sinhasan, { ...sinhasan, id: 'twin' })).toBe(0);
    expect(lookApartColoured(sinhasan, diya)).toBeGreaterThanOrEqual(LOOKS_APART);
    // A coloured place apart counts: the top bar alone moves it.
    const other = { ...sinhasan, decoration: { ...sinhasan.decoration, header: '#000000' } };
    expect(lookApartColoured(sinhasan, other)).toBeGreaterThan(0);
  });
});
