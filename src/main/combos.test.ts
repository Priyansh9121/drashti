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
import { deltaE00 } from '../shared/contrast';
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
/** Black's eight, in the window's order: each the twin of White's at the same place, its colours and detail. */
const BLACK_COMBOS = ['darbar', 'neelkanth', 'genda', 'raat-rani', 'jyot', 'gulkand', 'jamun', 'kumkum'];
const TWINS = BLACK_COMBOS.map((id, i) => [id, WHITE_COMBOS[i] ?? ''] as const);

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
const APP_CSS = readFileSync(join(__dirname, '..', 'renderer', 'src', 'styles', 'app.css'), 'utf8');
const BUTTON = readFileSync(join(__dirname, '..', 'renderer', 'src', 'ui', 'Button.tsx'), 'utf8');
const combo = (id: string): Appearance => {
  const found = COMBOS.find((a) => a.id === id);
  if (!found) throw new Error(`no colour combo ${id}`);
  return found;
};
/** A combo's own block in looks-combos.css (its detail), its colours left out: what a twin shares with its twin. */
const detailOf = (id: string): string => {
  const head = `:root[data-window-look='depth'][data-appearance='${id}'] {`;
  const start = CSS.indexOf(head);
  if (start < 0) throw new Error(`no detail block for ${id}`);
  let depth = 0;
  for (let i = start + head.length - 1; i < CSS.length; i += 1) {
    if (CSS[i] === '{') depth += 1;
    else if (CSS[i] === '}' && --depth === 0)
      return CSS.slice(start + head.length, i)
        .replace(/#[0-9a-f]{6}\b/giu, '#colour')
        .replace(/\s+/gu, ' ');
  }
  throw new Error(`an open detail block for ${id}`);
};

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

  it('Black’s eight follow White’s, twin for twin, in the Colour combos family on Black’s own ground', () => {
    expect(COMBOS.map((a) => a.id)).toEqual([...WHITE_COMBOS, ...BLACK_COMBOS]);
    expect(
      BUILT_IN.slice(2)
        .filter((a) => a.base === 'dark' && familyOf(a) === COMBO_FAMILY)
        .map((a) => a.id),
    ).toEqual(BLACK_COMBOS);
    for (const id of BLACK_COMBOS) {
      const a = combo(id);
      expect(a.base, id).toBe('dark');
      expect(onOwnGround(a), id).toBe(true);
      // LIVE's own red frame on Black's ground, as Black's (not the comfortable dark looks' lighter one).
      expect(a.colours['live-edge'], id).toBe(BLACK.colours['live-edge']);
    }
  });

  it.each(TWINS)(
    '%s, %s’s twin on Black: the same detail (styles/looks-combos.css), and its top bar or Next at least 10 from its twin’s',
    (id, twin) => {
      const [a, b] = [combo(id), combo(twin)];
      expect(CSS.split(`[data-appearance='${id}']`).length - 1, id).toBe(2);
      expect(detailOf(id)).toBe(detailOf(twin));
      // Two of window, top bar and Next at least 10 apart across bases too: the windows differ, and so must one more.
      const apart = Math.max(
        deltaE00(a.decoration.header, b.decoration.header),
        deltaE00(a.colours.primary, b.colours.primary),
      );
      expect(apart, `${id} and ${twin}`).toBeGreaterThanOrEqual(10);
    },
  );

  it('Darbar turns Sinhasan round: a gold top bar with a maroon Next, an ivory double rule under it', () => {
    const [darbar, sinhasan] = [combo('darbar'), combo('sinhasan')];
    expect(darbar.decoration.header).toBe('#c9a227');
    expect(darbar.colours.primary).toBe('#7a1d3a');
    expect(deltaE00(darbar.decoration.header, sinhasan.decoration.header)).toBeGreaterThanOrEqual(10);
    expect(CSS).toContain('--k-rule: 6px double #e8d9a8;');
  });

  it('no corner rounder than the soft shadow round it: no blur round a rounded corner (appearance-drawing.spec)', () => {
    // Every soft shadow is a blurred rectangle whose spread takes in its box's corner (app.css, "Depth"): the
    // primary's glow -8 px (md and smaller buttons), -12 (lg), -18 (xl), the overlays' and cards' -18. A corner
    // rounder than that is a new way of drawing for a computer without a graphics chip. Black's scale meets them.
    expect(APP_CSS).toContain('var(--glow-spread, -8px)');
    expect(APP_CSS).toMatch(
      /--shadow-card:\s[^;]* 0 12px 28px calc\(-18px - var\(--d-corner-grow, 0px\)\) /u,
    );
    expect(APP_CSS).toMatch(
      /--shadow-overlay:\s[^;]* 0 24px 52px calc\(-18px - var\(--d-corner-grow, 0px\)\) /u,
    );
    expect(BUTTON).toMatch(/lg: '[^']*rounded-lg \[--glow-spread:-12px\]'/u);
    expect(BUTTON).toMatch(/xl: '[^']*rounded-xl \[--glow-spread:-18px\]'/u);
    const most: Record<string, number> = { xs: 8, sm: 8, md: 8, lg: 12, xl: 18 };
    const rounder = [...CSS.matchAll(/--radius-(xs|sm|md|lg|xl): (\d+)px;/gu)]
      .filter(([, size = '', px = '0']) => Number(px) > (most[size] ?? 0))
      .map(([line]) => line);
    expect(rounder).toEqual([]);
  });

  it('every Layout’s corners: each soft shadow’s spread takes in how far they grew, so no blur rounds a corner (appearance-drawing.spec)', () => {
    // The Layouts (alpha.28 UI pass, styles/layouts.css) set rounder corners than app.css's own, which the spreads
    // were measured against (above): Saral's md 10 px under the md glow's -8 drew a blur round a corner (a28-integ-trial's
    // m59, appearance-drawing.spec :462). Each spread takes in how far the Layout's corners grew (--d-corner-grow).
    const LAYOUTS_CSS = readFileSync(
      join(__dirname, '..', 'renderer', 'src', 'styles', 'layouts.css'),
      'utf8',
    );
    const flat = (text: string) =>
      text
        .replace(/\/\*[\s\S]*?\*\//gu, '')
        .replace(/\s+/gu, ' ')
        .replace(/\( /gu, '(')
        .replace(/ \)/gu, ')');
    const SIZES = ['xs', 'sm', 'md', 'lg', 'xl'] as const;
    type Size = (typeof SIZES)[number];
    const radii = (block: string): Partial<Record<Size, number>> =>
      Object.fromEntries(
        [...block.matchAll(/--radius-(xs|sm|md|lg|xl): (\d+)px;/gu)].map(([, size = '', px = '0']) => [
          size,
          Number(px),
        ]),
      );
    // app.css's own corners (the first block that says them): a Layout's own blocks change them.
    const base = radii(
      flat(APP_CSS)
        .split('}')
        .find((block) => block.includes('--radius-xl:')) ?? '',
    );
    for (const size of SIZES) expect(base[size], size).toBeGreaterThan(0);
    // How far the corners grew: said once, where the corners are, from the corners themselves.
    const grows =
      flat(LAYOUTS_CSS).match(
        /--d-corner-grow: max\(0px((?:, var\(--radius-(?:xs|sm|md|lg|xl)\) - \d+px)+)\);/gu,
      ) ?? [];
    expect(grows).toHaveLength(1);
    const terms = [...(grows[0] ?? '').matchAll(/var\(--radius-(xs|sm|md|lg|xl)\) - (\d+)px/gu)].map(
      ([, size = '', px = '0']) => [size as Size, Number(px)] as const,
    );
    // Measured against the most each corner may be under the spreads (above: the primary's glow -8 up to md).
    const most: Record<Size, number> = { xs: 8, sm: 8, md: 8, lg: 12, xl: 18 };
    expect(terms).toEqual(SIZES.map((size) => [size, most[size]]));
    // Where corners are set, it is worked out again: the phones' Saral corners and the audience's own.
    expect(flat(LAYOUTS_CSS)).toContain(':root, body.web, body.output { --d-corner-grow: max(');
    // Every soft shadow in app.css takes it in, the primary's glow (rest and pointed at) too.
    const APP = flat(APP_CSS);
    for (const [token, spread] of [
      ['--shadow-card', -18],
      ['--shadow-overlay', -18],
      ['--shadow-live', -14],
      ['--shadow-live-thumb', -12],
    ] as const)
      expect(APP, token).toMatch(
        new RegExp(`${token}: [^;]* calc\\(${String(spread)}px - var\\(--d-corner-grow, 0px\\)\\) `, 'u'),
      );
    expect(APP.match(/calc\(var\(--glow-spread, -8px\) - var\(--d-corner-grow, 0px\)\)/gu)).toHaveLength(2);
    // In each Layout, each shadow round the corner it was measured for: spread + corner at most 0.
    const PAIRS: readonly (readonly [string, number, Size])[] = [
      ['the primary’s glow, md and smaller buttons', -8, 'md'],
      ['the primary’s glow, lg', -12, 'lg'],
      ['the primary’s glow, xl', -18, 'xl'],
      ['cards and overlays', -18, 'xl'],
    ];
    const over: string[] = [];
    for (const layout of ['saral', 'ek', 'rekha'] as const) {
      const blocks = [
        ...flat(LAYOUTS_CSS).matchAll(
          new RegExp(`:root\\[data-layout='${layout}'\\][^{]*\\{([^}]*)\\}`, 'gu'),
        ),
      ];
      const own = { ...base, ...Object.assign({}, ...blocks.map(([, body = '']) => radii(body))) } as Record<
        Size,
        number
      >;
      const grow = Math.max(0, ...terms.map(([size, px]) => own[size] - px));
      for (const [what, spread, size] of PAIRS)
        if (spread - grow + own[size] > 0)
          over.push(
            `${layout}: ${what}: spread ${String(spread - grow)} round a ${String(own[size])} px corner`,
          );
    }
    expect(over).toEqual([]);
  });
});
