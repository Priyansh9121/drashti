import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * No blur round a rounded corner (appearance-drawing.spec): it is a new way of drawing for a computer without a graphics
 * chip. Every soft shadow is a blurred rectangle whose spread takes in its box's corner (app.css, "Depth"), in app.css's
 * own scale and in every Layout's.
 */
const STYLES = join(__dirname, '..', '..', '..', '..', 'src', 'renderer', 'src', 'styles');
const APP_CSS = readFileSync(join(STYLES, 'app.css'), 'utf8');
const BUTTON = readFileSync(
  join(__dirname, '..', '..', '..', '..', 'src', 'renderer', 'src', 'ui', 'buttons', 'Button.tsx'),
  'utf8',
);

describe('no corner is rounder than the soft shadow round it', () => {
  it('app.css’s own: the primary’s glow, the cards’ and the overlays’ shadows', () => {
    // The primary's glow -8 px (md and smaller buttons), -12 (lg), -18 (xl), the overlays' and cards' -18.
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
    const corners = [...APP_CSS.matchAll(/--radius-(xs|sm|md|lg|xl): (\d+)px;/gu)];
    expect(corners.length).toBeGreaterThanOrEqual(5);
    const rounder = corners
      .filter(([, size = '', px = '0']) => Number(px) > (most[size] ?? 0))
      .map(([line]) => line);
    expect(rounder).toEqual([]);
  });

  it('every Layout’s corners: each soft shadow’s spread takes in how far they grew, so no blur rounds a corner (appearance-drawing.spec)', () => {
    // The Layouts (alpha.28 UI pass, styles/layouts.css) set rounder corners than app.css's own, which the spreads
    // were measured against (above): Saral's md 10 px under the md glow's -8 drew a blur round a corner (a28-integ-trial's
    // m59, appearance-drawing.spec :462). Each spread takes in how far the Layout's corners grew (--d-corner-grow).
    const LAYOUTS_CSS = readFileSync(join(STYLES, 'layouts.css'), 'utf8');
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
