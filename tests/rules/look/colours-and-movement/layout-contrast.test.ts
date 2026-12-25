import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { type Appearance, BUILT_IN } from '../../../../src/shared/appearance/colours/appearances';
import { APPROVED_APPEARANCES_30 } from '../../../../src/shared/appearance/colours/approved-appearance';
import { OWN_SAMPLES } from '../../../../src/shared/appearance/colours/own-samples.fixture';
import { ZONES } from '../../../../src/shared/appearance/colours/zones';

/*
 * The window's own colours (alpha.28 UI pass; reports/ui29/build/P0-contract.md §2a): every --d-* fill is a mix of the
 * shown appearance's own colours (styles/layouts.css), and the words drawn on a fill stay readable on it in every
 * appearance: the words and the secondary words at 4.5:1 on a control's or row's fill
 * pointed at, a stronger one and a pressed one (the stronger), on the zone's own panel and on the sides as they are
 * warmed (in B · Depth one surface up); on the warm sides the quietest words too, with the section titles' colour
 * at 4.5:1 where they sit; and on the window's ground every word at 4.5:1, with
 * the fields' edges and the keyboard ring at 3:1; every word at 4.5:1 on a resting row's --d-rest, and the section
 * titles' colour on the ground's ink (the phones' too). Measured as Chromium mixes them (color-mix in oklab, or in srgb
 * where the sheet says so), in the window and in each zone.
 */

/** Black, White, a person's own colours and the owner's 55 (alpha.31; the 84 built-in looks before). */
const LOOKS: readonly Appearance[] = [...BUILT_IN, ...OWN_SAMPLES, ...APPROVED_APPEARANCES_30];
const layoutsCss = readFileSync(
  join(__dirname, '..', '..', '..', '..', 'src', 'renderer', 'src', 'styles', 'layouts.css'),
  'utf8',
);

type Rgb = readonly [number, number, number];
const toLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toGamma = (v: number) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
const rgbOf = (hex: string): Rgb => {
  const h = hex.replace('#', '');
  return [0, 2, 4].map((at) => parseInt(h.slice(at, at + 2), 16) / 255) as unknown as Rgb;
};
const hexOf = (rgb: Rgb) =>
  `#${rgb
    .map((v) =>
      Math.round(Math.min(1, Math.max(0, v)) * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
const toOklab = (hex: string): Rgb => {
  const [r, g, b] = rgbOf(hex).map(toLinear) as unknown as Rgb;
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
};
const fromOklab = ([L, A, B]: Rgb): string => {
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  return hexOf(
    [
      4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
      -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
      -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
    ].map((v) => toGamma(Math.min(1, Math.max(0, v)))) as unknown as Rgb,
  );
};
/** color-mix(in srgb, a p%, b), for opaque colours: channel by channel, as they are written. */
const srgb = (a: string, p: number, b: string) => {
  const x = rgbOf(a);
  const y = rgbOf(b);
  return hexOf(x.map((v, i) => v * p + (y[i] ?? 0) * (1 - p)) as unknown as Rgb);
};
/** color-mix(in oklab, a p%, b), for opaque colours. */
const oklab = (a: string, p: number, b: string) => {
  const x = toOklab(a);
  const y = toOklab(b);
  return fromOklab(x.map((v, i) => v * p + (y[i] ?? 0) * (1 - p)) as unknown as Rgb);
};
const luminance = (hex: string) => {
  const [r, g, b] = rgbOf(hex).map(toLinear) as unknown as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (x: string, y: string) => {
  const [hi, lo] = [luminance(x), luminance(y)].sort((p, q) => q - p) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
};

/** The mixes styles/layouts.css says: pointed at and stronger (pressed is the stronger), as shares of the base. */
const MIX = { hover: 0.88, strong: 0.84 } as const;
/** The sides: the zone's panel with this share kept, the rest the look's next colour. */
const SIDE = 0.95;

/** The window and each zone, with the surfaces a control's fill is mixed from there. */
function places(a: Appearance) {
  const sets = [
    { where: 'the window', c: a.colours },
    ...ZONES.map((z) => ({ where: `the ${z} zone`, c: { ...a.colours, ...a.zones[z] } })),
  ];
  return sets.map(({ where, c }) => {
    return { where, c, bases: [c.panel, oklab(c.panel, SIDE, c.next), oklab(c['panel-2'], SIDE, c.next)] };
  });
}

describe('the window’s fills keep every appearance’s words readable', () => {
  it('styles/layouts.css says the mixes this test measures', () => {
    const flat = layoutsCss.replace(/\s+/gu, ' ');
    for (const said of [
      '--d-hover-base: var(--color-panel);',
      '--d-warm: var(--color-next);',
      '--d-hover: color-mix(in oklab, var(--d-hover-base) 88%, var(--d-warm) 12%);',
      '--d-hover-strong: color-mix(in oklab, var(--d-hover-base) 84%, var(--d-warm) 16%);',
      '--d-press: var(--d-hover-strong);',
      '--d-side: color-mix(in oklab, var(--color-panel) 95%, var(--d-warm) 5%);',
      '--d-heading: color-mix(in oklab, var(--color-fg) 70%, var(--d-warm) 30%);',
      '--d-rest: var(--state-row, color-mix(in srgb, var(--color-fg) 3%, var(--color-panel)));',
      '--d-rest: color-mix(in oklab, var(--color-panel) 94%, var(--color-fg) 6%);',
    ])
      expect(flat).toContain(said);
    // Said once each: the hover base, its two fills and the pressed one, the warmth they are mixed with and the side.
    for (const once of [
      '--d-hover-base:',
      '--d-hover:',
      '--d-hover-strong:',
      '--d-press:',
      '--d-warm:',
      '--d-side:',
    ])
      expect(flat.split(once).length - 1, once).toBe(1);
    // Every colour there is a mix of the look's own: no colour of its own.
    expect(layoutsCss.replace(/\/\*[\s\S]*?\*\//gu, '')).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/iu);
  });

  it('the words and the secondary words at 4.5:1 on a fill pointed at, a stronger one and a pressed one: every appearance', () => {
    expect(LOOKS.length).toBeGreaterThanOrEqual(84);
    const low: string[] = [];
    for (const a of LOOKS)
      for (const { where, c, bases } of places(a))
        for (const base of bases) {
          const fills = [
            ['--d-hover', oklab(base, MIX.hover, c.next)],
            ['--d-hover-strong and --d-press', oklab(base, MIX.strong, c.next)],
          ] as const;
          for (const [name, fill] of fills)
            for (const word of ['fg', 'muted'] as const) {
              const r = ratio(c[word], fill);
              if (r < 4.5)
                low.push(`${a.id} ${where} on ${base}: ${word} on ${name} ${fill} ${r.toFixed(2)}:1`);
            }
        }
    expect(low).toEqual([]);
  });

  it('the window’s ground (--color-ink): every word at 4.5:1, the fields’ edges and the keyboard ring at 3:1', () => {
    const low: string[] = [];
    for (const a of LOOKS)
      for (const { where, c } of places(a))
        for (const [word, least] of [
          ['fg', 4.5],
          ['muted', 4.5],
          ['faint', 4.5],
          ['field', 3],
          ['accent', 3],
        ] as const) {
          const r = ratio(c[word], c.ink);
          if (r < least) low.push(`${a.id} ${where}: ${word} on --color-ink ${c.ink} ${r.toFixed(2)}:1`);
        }
    expect(low).toEqual([]);
  });

  it('the warm side columns: every word at 4.5:1, the quietest too, and the section titles’ colour', () => {
    const low: string[] = [];
    for (const a of LOOKS)
      for (const { where, c } of places(a)) {
        // The side columns' surface, as B · Depth lifts it or as it is.
        for (const surface of [c.panel, c['panel-2']]) {
          const side = oklab(surface, SIDE, c.next);
          const heading = oklab(c.fg, 0.7, c.next);
          for (const word of ['fg', 'muted', 'faint'] as const) {
            const r = ratio(c[word], side);
            if (r < 4.5) low.push(`${a.id} ${where}: ${word} on --d-side ${side} ${r.toFixed(2)}:1`);
          }
          for (const [name, bg] of [
            ['--d-side', side],
            ['the panel', surface],
            ['--color-ink', c.ink],
          ] as const) {
            const r = ratio(heading, bg);
            if (r < 4.5) low.push(`${a.id} ${where}: --d-heading ${heading} on ${name} ${r.toFixed(2)}:1`);
          }
        }
      }
    expect(low).toEqual([]);
  });

  it('a resting row’s --d-rest: every word at 4.5:1, the quietest too, on a dark base and a light one', () => {
    const low: string[] = [];
    for (const a of LOOKS) {
      for (const { where, c } of places(a)) {
        // Dark: B · Depth's formula. Light: a shade under the panel.
        const rest = a.base === 'dark' ? srgb(c.fg, 0.03, c.panel) : oklab(c.panel, 0.94, c.fg);
        for (const word of ['fg', 'muted', 'faint'] as const) {
          const r = ratio(c[word], rest);
          if (r < 4.5) low.push(`${a.id} ${a.base} ${where}: ${word} on --d-rest ${rest} ${r.toFixed(2)}:1`);
        }
      }
    }
    expect(low).toEqual([]);
  });

  // A slide's group chip (alpha.28 UI P3; the art director, ART-DIRECTION.md §7): its words, the secondary words
  // (playlists/rows/SlideRow.tsx), drawn on a resting row's --d-rest; if a look fell short, its words would go to fg, never bolder or larger.
  it('a slide’s group chip: its words (muted) on --d-rest at 4.5:1, every appearance', () => {
    const flat = layoutsCss.replace(/\/\*[\s\S]*?\*\//gu, '').replace(/\s+/gu, ' ');
    expect(flat.split('--d-rest:').length - 1, 'the base’s and the light base’s').toBe(2);
    const low: string[] = [];
    for (const a of LOOKS) {
      for (const { where, c } of places(a)) {
        const rest = a.base === 'dark' ? srgb(c.fg, 0.03, c.panel) : oklab(c.panel, 0.94, c.fg);
        const r = ratio(c.muted, rest);
        if (r < 4.5) low.push(`${a.id} ${where}: muted on --d-rest ${rest} ${r.toFixed(2)}:1`);
      }
    }
    expect(LOOKS.length).toBeGreaterThanOrEqual(84);
    expect(low).toEqual([]);
  });
});
