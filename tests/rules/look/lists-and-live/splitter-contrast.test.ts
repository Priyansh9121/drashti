import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BLACK, BUILT_IN, WHITE } from '../../../../src/shared/appearance/colours/appearances';
import { APPROVED_APPEARANCES_30 } from '../../../../src/shared/appearance/colours/approved-appearance';
import { OWN_SAMPLES } from '../../../../src/shared/appearance/colours/own-samples.fixture';
import { contrastRatio, over } from '../../../../src/shared/words/contrast';

const source = readFileSync(join(__dirname, '../../../../src/renderer/src/ui/panels/Splitter.tsx'), 'utf8');
const hoverAlpha = source.includes('group-hover:bg-accent/70') ? 0.7 : 1;

describe('splitter resting affordance contrast', () => {
  it('uses the control edge token rather than the decorative divider token', () => {
    expect(source).toMatch(/absolute bg-field transition-colors/u);
  });

  for (const appearance of [...BUILT_IN, ...OWN_SAMPLES, ...APPROVED_APPEARANCES_30]) {
    it(`${appearance.name}: the resting and hovered handle meet 3:1 on their native ground`, () => {
      expect(contrastRatio(appearance.colours.field, appearance.colours.ink)).toBeGreaterThanOrEqual(3);
      expect(
        contrastRatio(
          over(appearance.colours.accent, hoverAlpha, appearance.colours.ink),
          appearance.colours.ink,
        ),
      ).toBeGreaterThanOrEqual(3);
    });
  }

  for (const [appearance, ground] of [
    [BLACK, '#030304'],
    [WHITE, '#d6d9dd'],
  ] as const) {
    it(`${appearance.name}: the control edge also meets 3:1 on the legacy Depth ground`, () => {
      expect(contrastRatio(appearance.colours.field, ground)).toBeGreaterThanOrEqual(3);
    });
  }
});

/*
 * Windows' contrast themes (forced colours): the system paints every background in the theme's Canvas, which would
 * erase the line, a splitter's only mark (Depth's own paint stands down there: look-depth.css is not forced colours).
 * ui/panels/splitter-forced-colors.css takes the line out of that (forced-color-adjust: none) and paints it twice, its
 * background and its outline, in the theme's own colours: its text colour at rest, its highlight when pointed at,
 * reached by the keyboard or pressed. Read here from the source, as look-depth.test.ts reads look-depth.css.
 */
describe('the splitter line in forced colours', () => {
  const FILE = join(__dirname, '../../../../src/renderer/src/ui/panels/splitter-forced-colors.css');
  const sheet = (existsSync(FILE) ? readFileSync(FILE, 'utf8') : '').replace(/\/\*[\s\S]*?\*\//gu, '').trim();
  const OUTER = '@media (forced-colors: active)';
  /** The rules inside the one forced-colours block, or none when the file is not that block alone. */
  const rules = (() => {
    if (!sheet.startsWith(OUTER) || !sheet.endsWith('}')) return [];
    const inner = sheet.slice(sheet.indexOf('{') + 1, -1);
    return [...inner.matchAll(/([^{}]+)\{([^{}]*)\}/gu)].map((m) => ({
      selector: (m[1] ?? '').trim().replace(/\s+/gu, ' '),
      decls: Object.fromEntries(
        (m[2] ?? '')
          .split(';')
          .map((d) => d.trim())
          .filter((d) => d !== '')
          .map((d): [string, string] => [
            d.slice(0, d.indexOf(':')).trim(),
            d.slice(d.indexOf(':') + 1).trim(),
          ]),
      ),
    }));
  })();
  const block = (selector: string): Record<string, string> =>
    Object.assign({}, ...rules.filter((r) => r.selector === selector).map((r) => r.decls)) as Record<
      string,
      string
    >;
  // CSS Color 4's system colours: what a contrast theme sets and the system keeps.
  const SYSTEM = new Set(
    [
      'AccentColor',
      'AccentColorText',
      'ActiveText',
      'ButtonBorder',
      'ButtonFace',
      'ButtonText',
      'Canvas',
      'CanvasText',
      'Field',
      'FieldText',
      'GrayText',
      'Highlight',
      'HighlightText',
      'LinkText',
      'Mark',
      'MarkText',
      'SelectedItem',
      'SelectedItemText',
      'VisitedText',
    ].map((name) => name.toLowerCase()),
  );
  // Splitter.tsx's handles alone (the menus' separators have no orientation and no line).
  const HANDLE = "[role='separator'][aria-orientation]";
  const rest = block(`${HANDLE} > span`);
  /** What a state draws: the rest's declarations, then its own over them (the same specificity order the page uses). */
  const states = {
    rest,
    hover: { ...rest, ...block(`${HANDLE}:hover > span`) },
    'keyboard focus or press': { ...rest, ...block(`${HANDLE}:is(:focus-visible, :active) > span`) },
  };
  /** A state's two paints: its background and its outline's colour (the outline's last word). */
  const paints = (decls: Record<string, string>) => ({
    background: decls['background-color'],
    outline: decls['outline']?.split(/\s+/u).at(-1),
  });

  it('Splitter.tsx loads it, outside any cascade layer, so it wins over the Tailwind utilities that paint the line', () => {
    expect(source).toMatch(/^import '\.\/splitter-forced-colors\.css';$/mu);
    expect(sheet).not.toMatch(/@layer/u);
    expect(rules.length, 'one forced-colours block of rules').toBeGreaterThan(0);
  });

  it('keeps the line out of the forced Canvas, and paints it in system colours alone, in every state', () => {
    const wrong: string[] = [];
    for (const [state, decls] of Object.entries(states)) {
      if (decls['forced-color-adjust'] !== 'none') wrong.push(`${state}: forced-color-adjust is not none`);
      for (const [paint, value] of Object.entries(paints(decls)))
        if (value === undefined || !SYSTEM.has(value.toLowerCase()))
          wrong.push(`${state}: its ${paint} is ${String(value)}, not a system colour`);
    }
    expect(wrong).toEqual([]);
  });

  it('draws the theme’s text colour at rest and its highlight when pointed at, focused or pressed', () => {
    expect(paints(states.rest)).toEqual({ background: 'CanvasText', outline: 'CanvasText' });
    expect(paints(states.hover)).toEqual({ background: 'Highlight', outline: 'Highlight' });
    expect(paints(states['keyboard focus or press'])).toEqual({
      background: 'Highlight',
      outline: 'Highlight',
    });
    // The outline lies inside the line's own box, so it draws the line again without making it wider.
    expect(rest['outline-offset']).toBe('-1px');
    expect(rest['outline']).toMatch(/^1px solid /u);
  });
});
