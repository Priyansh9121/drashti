import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  parseDraftCatalogue,
  type DraftCombination,
} from '../../../../src/shared/appearance/combinations/draft-combination-schema';
import { DRAFT_ARRANGEMENTS } from '../../../../src/shared/appearance/combinations/combination-manifest';
import { contrastRatio } from '../../../../src/shared/words/contrast';

/*
 * The middle's words under every alpha.29 colour set (the lead's batch 2, after the group chip:
 * group-chip-contrast.test.ts). A set gives each zone its own words, but the window's words are its left zone's
 * (combination-appearance.ts), so the middle drew the left's ordinary and secondary words on its own surface. Those
 * fell under 4.5:1 in 1,016 of the 2,000 sets, at 1.00:1 where a light middle meets a dark list. Its title strip was
 * the left's band, where the middle's words would fall short in 1,024. In a set the middle's words are now its own,
 * on its own strip (styles/app.css, playlists/panel/layout-middle.css). This measures every ground those rules draw words
 * on, as a set draws them: Depth on, with its own row formulas (styles/look-depth.css), so every panel of the middle is its surface.
 */

const source = (file: string) =>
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

const sets = () => {
  const dir = join(__dirname, '..', '..', '..', '..', 'src', 'shared', 'appearance', 'catalogues');
  return readdirSync(dir)
    .filter((name) => name.endsWith('.json'))
    .map((name) => parseDraftCatalogue(JSON.parse(readFileSync(join(dir, name), 'utf8'))));
};
const token = (entry: DraftCombination, name: string): string => {
  const value = entry.tokens[name];
  if (typeof value !== 'string') throw new Error(`${entry.arrangement}/${entry.id}: no ${name}`);
  return value;
};

/** Each ground the middle draws words on in a set, with the words drawn there. */
function middleGrounds(entry: DraftCombination): { where: string; words: string; ground: string }[] {
  const dark = entry.base === 'dark';
  const surface = token(entry, '--zone-middle-surface');
  const text = token(entry, '--zone-middle-text');
  const muted = token(entry, '--zone-middle-muted');
  // In the middle --color-fg is its text, so the row and state mixes (layouts.css, look-depth.css) mix that.
  const next = token(entry, '--zone-right-next-text'); // --color-next, Saral's and Ek's --d-warm
  const fills: [string, string][] = [
    // Found and marked rows; a control's hover (look-depth.css --state-hover).
    ['state-hover', dark ? srgb(text, 0.03, surface) : srgb(text, 0.06, surface)],
    // A chosen card, a control at rest (--state-fill).
    ['state-fill', dark ? surface : srgb(text, 0.1, surface)],
    ['state-press', dark ? surface : srgb(text, 0.14, surface)],
    // Pointed at and pressed in each Layout (layouts.css --d-hover, --d-hover-strong = --d-press; layout-middle.css).
    ['Saral hover', oklab(surface, 0.88, next)],
    ['Saral and Ek hover-strong, press', oklab(surface, 0.84, next)],
    ['Rekha hover', oklab(surface, 0.92, text)],
    ['Rekha press', oklab(surface, 0.88, text)],
    // LIVE's row: its base the surface, its red tint over it (look-depth.css).
    ['LIVE row', srgb('#d42a31', dark ? 0x1c / 255 : 0x14 / 255, surface)],
  ];
  const rest = dark ? srgb(text, 0.03, surface) : oklab(surface, 0.94, text);
  const wash = token(entry, '--zone-left-surface'); // --color-next-wash, --color-warning-bg
  const band = token(entry, '--zone-middle-band');
  const onBand = token(entry, '--zone-middle-on-band');
  return [
    { where: 'text on the surface', words: text, ground: surface },
    { where: 'secondary words (and a placeholder) on the surface', words: muted, ground: surface },
    { where: 'a group chip on a resting row', words: text, ground: rest },
    ...fills.map(([fill, ground]) => ({
      where: `text, secondary words too, on ${fill}`,
      words: text,
      ground,
    })),
    { where: 'the window’s text on a NEXT row', words: token(entry, '--zone-left-text'), ground: wash },
    {
      where: 'the window’s secondary words on a NEXT row',
      words: token(entry, '--zone-left-muted'),
      ground: wash,
    },
    { where: 'words straight on the title strip', words: onBand, ground: band },
    ...(entry.tokens['--zone-middle-row-alt'] === undefined
      ? []
      : [
          { where: 'text on an even cue row', words: text, ground: token(entry, '--zone-middle-row-alt') },
          {
            where: 'secondary words on an even cue row',
            words: muted,
            ground: token(entry, '--zone-middle-row-alt'),
          },
        ]),
  ];
}

describe('the middle’s words under every alpha.29 colour set', () => {
  it('are the middle’s own in a set, and the window’s with none', () => {
    const app = flat(source('styles/app.css'));
    for (const said of [
      '--middle-words: var(--zone-middle-text, var(--color-fg));',
      '--middle-words-muted: var(--zone-middle-muted, var(--color-muted));',
      '--middle-words-faint: var(--zone-middle-muted, var(--color-faint));',
      '--middle-words-on-fill: var(--zone-middle-text, var(--color-muted));',
      '--middle-words-faint-on-fill: var(--zone-middle-text, var(--color-faint));',
      '--middle-words-on-band: var(--zone-middle-on-band, var(--color-fg));',
      '--middle-words-on-band-muted: var(--zone-middle-on-band, var(--color-muted));',
      '--middle-strip-image: linear-gradient(90deg, var(--zone-middle-band), var(--zone-middle-band));',
      '--window-strip-image: var(--strip-image);',
      '--window-words: var(--color-fg);',
      '--window-words-muted: var(--color-muted);',
      '--window-words-faint: var(--color-faint);',
    ])
      expect(app).toContain(said);
    // Said on the root, where the appearance writes its colours, never in a zone (a zone cannot name what it inherits).
    const root = /:root \{ --middle-words: [^}]*\}/u.exec(app)?.[0] ?? '';
    expect(root).toContain('--window-words-faint: var(--color-faint);');
    const middle = /\[data-zone='middle'\] \{[^}]*\}/u.exec(app)?.[0] ?? '';
    expect(middle).toContain('--color-fg: var(--middle-words);');
    expect(middle).toContain('--color-muted: var(--middle-words-muted);');
    expect(middle).toContain('--color-faint: var(--middle-words-faint);');
    expect(middle).toContain('--strip-image: var(--middle-strip-image, var(--window-strip-image));');
    expect(middle).toContain('color: var(--color-fg);');
  });

  it('take the window’s on its washes, the text on its rows’ fills and the band’s own on its strip', () => {
    const rows = flat(source('playlists/panel/layout-middle.css'));
    expect(rows).toContain(
      "[data-zone='middle'] :is([data-testid='slide-thumb'][data-next='true'], [data-testid='playlist-item'][data-last-seconds]) { --color-fg: var(--window-words); --color-muted: var(--window-words-muted); --color-faint: var(--window-words-faint); color: var(--color-fg); }",
    );
    expect(rows).toContain(
      "[data-zone='middle'] :is([data-testid='slide-thumb'], [data-testid='playlist-item']):is( :hover, :active, [aria-current='true'], [data-found], [data-live], .list-row-selected, .list-row-marked, .list-row-drop ):not([data-next='true'], [data-last-seconds]) { --color-muted: var(--middle-words-on-fill); --color-faint: var(--middle-words-faint-on-fill); }",
    );
    expect(rows).toContain(
      "[data-zone='middle'] [data-strip] { --color-muted: var(--middle-words-on-band-muted); color: var(--middle-words-on-band); }",
    );
    // The grounds measured below, as the window says them.
    expect(flat(source('ui/panels/Field.tsx'))).toContain('bg-panel-2 px-2 text-sm text-fg');
    expect(flat(source('ui/panels/Field.tsx'))).toContain('placeholder:text-faint');
    expect(flat(source('playlists/rows/SlideRow.tsx'))).toContain("'border-transparent bg-next-wash ");
    expect(flat(source('playlists/panel/OpenPlaylist.tsx'))).toContain(
      "endingItem === item.id && 'border-warning! bg-warning-bg!'",
    );
  });

  it('reach 4.5:1 on every ground they are drawn on, in every set of all twenty catalogues', () => {
    const all = sets();
    expect(all.map((c) => c.arrangement).sort()).toEqual([...DRAFT_ARRANGEMENTS].sort());
    const low: string[] = [];
    let measured = 0;
    for (const catalogue of all)
      for (const entry of catalogue.combinations) {
        measured += 1;
        for (const { where, words, ground } of middleGrounds(entry)) {
          const r = contrastRatio(words, ground);
          if (r < 4.5)
            low.push(
              `${entry.arrangement}/${entry.id} ${entry.base}, ${where}: ${words} on ${ground} ${r.toFixed(2)}:1`,
            );
        }
      }
    expect(measured).toBe(2000);
    expect(low).toEqual([]);
  });
});
