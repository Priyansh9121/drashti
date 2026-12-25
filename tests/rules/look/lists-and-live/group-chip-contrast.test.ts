import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { combinationAppearance } from '../../../../src/shared/appearance/combinations/combination-appearance.fixture';
import { parseDraftCatalogue } from '../../../../src/shared/appearance/combinations/draft-combination-schema';
import { DRAFT_ARRANGEMENTS } from '../../../../src/shared/appearance/combinations/combination-manifest';
import { contrastRatio } from '../../../../src/shared/words/contrast';

/*
 * A slide's group chip in the middle under every alpha.29 colour set (the a11y run's shard 3: 4.23:1 in Black's, three
 * axe failures). Its ground stays a resting row's --d-rest (middle-look.test.ts; styles/layouts.css): a set draws with
 * the original row formulas (appearance-service.ts supplies the legacy Depth vars for a curated set), so in the middle
 * zone that is the middle's surface with the zone's words mixed in: the window's when this was written, the middle's
 * own since the lead's batch 2 gave the middle its own words (styles/app.css), so the ground is measured as it is drawn
 * now (the lead's batch 3). Its words are the middle's own text there
 * (playlists/panel/layout-middle.css), the art director's remedy where the secondary words fall short (layout-contrast.test.ts):
 * at 4.5:1 on that ground in each of the twenty catalogues' sets, a dark base's and a light one's.
 */

const css = (file: string) =>
  readFileSync(join(__dirname, '..', '..', '..', '..', 'src', 'renderer', 'src', file), 'utf8');
const flat = (text: string) => text.replace(/\/\*[\s\S]*?\*\//gu, '').replace(/\s+/gu, ' ');

type Rgb = readonly [number, number, number];
const toLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toGamma = (v: number) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
const rgbOf = (hex: string): Rgb => {
  const h = hex.replace('#', '');
  return [0, 2, 4].map((at) => parseInt(h.slice(at, at + 2), 16) / 255) as unknown as Rgb;
};
const hexOf = (rgb: readonly number[]) =>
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
    ].map((v) => toGamma(Math.min(1, Math.max(0, v)))),
  );
};
/** color-mix(in srgb, a p%, b), for opaque colours. */
const srgb = (a: string, p: number, b: string) => {
  const x = rgbOf(a);
  const y = rgbOf(b);
  return hexOf(x.map((v, i) => v * p + (y[i] ?? 0) * (1 - p)));
};
/** color-mix(in oklab, a p%, b), for opaque colours. */
const oklab = (a: string, p: number, b: string) => {
  const x = toOklab(a);
  const y = toOklab(b);
  return fromOklab(x.map((v, i) => v * p + (y[i] ?? 0) * (1 - p)) as unknown as Rgb);
};

const catalogues = () => {
  const dir = join(__dirname, '..', '..', '..', '..', 'src', 'shared', 'appearance', 'catalogues');
  return readdirSync(dir)
    .filter((name) => name.endsWith('.json'))
    .map((name) => parseDraftCatalogue(JSON.parse(readFileSync(join(dir, name), 'utf8'))));
};

describe('a slide’s group chip under every alpha.29 colour set', () => {
  it('takes the middle’s own text in the middle zone, on a resting row’s ground', () => {
    const middle = flat(css('playlists/panel/layout-middle.css'));
    expect(middle).toContain(
      "[data-zone='middle'] [data-testid='slide-group'] { color: var(--zone-middle-text, var(--color-muted)); }",
    );
    // The ground this measures: a resting row's, said for a dark base and a light one.
    const layouts = flat(css('styles/layouts.css'));
    expect(layouts).toContain(
      '--d-rest: var(--state-row, color-mix(in srgb, var(--color-fg) 3%, var(--color-panel)));',
    );
    expect(layouts).toContain('--d-rest: color-mix(in oklab, var(--color-panel) 94%, var(--color-fg) 6%);');
    expect(flat(css('styles/look-depth.css'))).toContain(
      '--state-row: color-mix(in srgb, var(--color-fg) 3%, var(--color-panel));',
    );
    // The words mixed into that ground in the middle: its own (batch 2).
    expect(flat(css('styles/app.css'))).toContain('--color-fg: var(--middle-words);');
    expect(flat(css('styles/app.css'))).toContain(
      '--middle-words: var(--zone-middle-text, var(--color-fg));',
    );
  });

  it('its words at 4.5:1 on a resting row’s --d-rest in the middle as drawn now, every set of all twenty catalogues', () => {
    const all = catalogues();
    expect(all.map((c) => c.arrangement).sort()).toEqual([...DRAFT_ARRANGEMENTS].sort());
    const low: string[] = [];
    let measured = 0;
    for (const catalogue of all)
      for (const entry of catalogue.combinations) {
        const a = combinationAppearance(entry);
        // In [data-zone='middle']: its panel the middle's (app.css), the window's words (--color-fg) as they are.
        const panel = a.zones.middle.panel;
        const words = entry.tokens['--zone-middle-text'];
        if (words === undefined) {
          low.push(`${catalogue.arrangement}/${entry.id}: no --zone-middle-text`);
          continue;
        }
        // The middle's --color-fg is its own words (styles/app.css: --middle-words), so --d-rest mixes those.
        const rest = a.base === 'dark' ? srgb(words, 0.03, panel) : oklab(panel, 0.94, words);
        const r = contrastRatio(words, rest);
        measured += 1;
        if (r < 4.5)
          low.push(`${catalogue.arrangement}/${entry.id} ${a.base}: ${words} on ${rest} ${r.toFixed(2)}:1`);
      }
    expect(measured).toBe(2000);
    expect(low).toEqual([]);
  });
});
