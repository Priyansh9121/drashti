import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * Windows' contrast themes (forced colours) for the shared controls whose state a background alone drew (the
 * splitter's line is splitter-contrast.test.ts). The system paints every background in the theme's Canvas, so each
 * control's forced-colours sheet takes those marks out of that (forced-color-adjust: none) and paints them in the
 * theme's own colours, the system colours alone. Read here from the source, as splitter-contrast.test.ts reads
 * splitter-forced-colors.css; tests/e2e/a11y-gaps.spec.ts reads what the window draws.
 */

const RENDERER = join(__dirname, '../renderer/src');
const read = (path: string): string => {
  const file = join(RENDERER, path);
  return existsSync(file) ? readFileSync(file, 'utf8') : '';
};

type Rules = { selector: string; decls: Record<string, string> }[];

const OUTER = '@media (forced-colors: active)';
/** The rules inside a sheet's one forced-colours block, or none when the sheet is not that block alone. */
function forcedRules(path: string): Rules {
  const sheet = read(path).replace(/\/\*[\s\S]*?\*\//gu, '').trim();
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
}

/** What one selector declares, its rules in order. */
function block(rules: Rules, selector: string): Record<string, string> {
  const declared: Record<string, string> = {};
  for (const r of rules) if (r.selector === selector) Object.assign(declared, r.decls);
  return declared;
}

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

/** The declarations that carry a colour; the colour is the value's last word (`1px solid CanvasText`). */
const COLOURED = new Set([
  'background-color',
  'color',
  'fill',
  'stroke',
  'outline',
  'outline-color',
  'border',
  'border-color',
]);
const colourOf = (value: string): string => value.split(/\s+/u).at(-1) ?? '';

/**
 * The checks every sheet shares: its component loads it (as Splitter.tsx loads its own), it lies outside any cascade
 * layer (so it wins over the Tailwind utilities that paint the control), it is one forced-colours block, and every
 * colour in it is a system colour.
 */
function sheetChecks(component: string, sheet: string, rules: Rules): void {
  const name = sheet.split('/').at(-1) ?? sheet;
  it(`${component} loads ${name}, outside any cascade layer, in system colours alone`, () => {
    expect(read(component)).toMatch(new RegExp(`^import '\\./${name.replace(/\./gu, '\\.')}';$`, 'mu'));
    expect(read(sheet)).not.toMatch(/@layer/u);
    expect(rules.length, 'one forced-colours block of rules').toBeGreaterThan(0);
    const wrong = rules.flatMap((r) =>
      Object.entries(r.decls)
        .filter(([property, value]) => COLOURED.has(property) && !SYSTEM.has(colourOf(value).toLowerCase()))
        .map(([property, value]) => `${r.selector} { ${property}: ${value} }`),
    );
    expect(wrong).toEqual([]);
  });
}

/*
 * F5 · Progress: the track was a background and the fill another, no edge, so the whole bar went (its value reached a
 * screen reader alone). In forced colours the track has an edge in the theme's text colour and the fill is the
 * theme's highlight, kept out of the Canvas.
 */
describe('a progress bar in forced colours (F5)', () => {
  const rules = forcedRules('ui/progress-forced-colors.css');
  sheetChecks('ui/Progress.tsx', 'ui/progress-forced-colors.css', rules);

  it('marks its track, decorative or not, for the sheet to find', () => {
    expect(read('ui/Progress.tsx')).toMatch(/<div\s+data-progress=""\s/u);
  });

  it('draws the track’s edge in the theme’s text colour and the part done in its highlight', () => {
    const track = block(rules, '[data-progress]');
    const done = block(rules, '[data-progress] > div');
    expect(track['border']).toBe('1px solid CanvasText');
    expect(done['forced-color-adjust'], 'the part done is kept out of the Canvas').toBe('none');
    expect(done['background-color']).toBe('Highlight');
  });
});
