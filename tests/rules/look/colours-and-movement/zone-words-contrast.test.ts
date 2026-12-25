import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { combinationAppearance } from '../../../../src/shared/appearance/combinations/combination-appearance.fixture';
import { DRAFT_ARRANGEMENTS } from '../../../../src/shared/appearance/combinations/combination-manifest';
import {
  parseDraftCatalogue,
  type DraftCombination,
} from '../../../../src/shared/appearance/combinations/draft-combination-schema';
import { SET_ZONES } from '../../../../src/shared/appearance/colours/set-words';
import { appearanceVars } from '../../../../src/shared/appearance/colours/vars';
import { BLACK } from '../../../../src/shared/appearance/colours/appearances';
import { contrastRatio } from '../../../../src/shared/words/contrast';

/*
 * Every zone's words under every alpha.29 colour set (the lead's batch 3, after the middle's: middle-words-contrast.test.ts).
 * The window's words are the left zone's (combination-appearance.ts), and they fell under 4.5:1 on the other zones'
 * surfaces: the right's in 974 of the 2,000 sets, the desk's in 900, the top's in 817, the bar's in 376, the side's in 363.
 * Danger's red (LIVE's label, a fill) fell short on the left's surface in 1,873, NEXT's tag on its wash in 1,137. In a set
 * each zone now draws its own words, secondary words, headings, strips and danger's red (styles/app.css,
 * shared/appearance/colours/set-words.ts). This measures what the window draws, as appearanceVars and combinationAppearance give
 * it, on every ground each zone draws it on: its surface, its rows' and controls' fills as a set paints them (Depth on,
 * with its original formulas: appearance-service.ts gives a curated set the legacy Depth vars, so every panel of a zone
 * is its surface), its title strips, and the window's washes inside it. The fills are worked out here as the CSS mixes
 * them, from the zone's own words.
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
const drawn = (vars: Readonly<Record<string, string>>, name: string): string => {
  const value = vars[name];
  if (value === undefined || !/^#[0-9a-f]{6}$/u.test(value)) throw new Error(`${name} is ${String(value)}`);
  return value;
};

/**
 * The fills a zone's rows and controls take in a set, mixed from its words as the CSS does: Depth's hover, fill and press
 * where Depth paints its controls' states (the left, the middle, and the rest under LIVE in the right:
 * styles/look-depth.css), and every Layout's hover and strong hover (its press) and the LIVE row everywhere.
 */
function fills(entry: DraftCombination, zone: string, surface: string, words: string): [string, string][] {
  const dark = entry.base === 'dark';
  const next = token(entry, '--zone-right-next-text'); // --color-next: Saral's and Ek's --d-warm
  const depth: [string, string][] =
    zone === 'left' || zone === 'middle' || zone === 'right' || zone === 'window'
      ? [
          ['Depth’s hover', dark ? srgb(words, 0.03, surface) : srgb(words, 0.06, surface)],
          ['Depth’s fill', dark ? surface : srgb(words, 0.1, surface)],
          ['Depth’s press', dark ? surface : srgb(words, 0.14, surface)],
        ]
      : [];
  return [
    ...depth,
    ['Saral’s and Ek’s hover', oklab(surface, 0.88, next)],
    ['Saral’s and Ek’s strong hover and press', oklab(surface, 0.84, next)],
    ['Rekha’s hover', oklab(surface, 0.92, words)],
    ['Rekha’s strong hover and press', oklab(surface, 0.88, words)],
    ['the LIVE row', srgb('#d42a31', dark ? 0x1c / 255 : 0x14 / 255, surface)],
  ];
}

/**
 * Where a zone's own text, white already, falls short on a fill a light base lifts toward it (a pressed control), on
 * the Layouts' own press formulas as `fills` writes them (Depth's press 14% of the words, Rekha's strong hover and
 * press 12%): nothing in the words can go further, so batch 3 held each to what it measured on them. Since batch 4
 * (fad93211e9) these sets' presses take less of the words where needed (`--set-press-depth-<zone>`,
 * `--set-press-rekha-<zone>`, app.css), so the window no longer draws these three fills; set-marks-contrast.test.ts
 * measures the presses as drawn. These pins stay on the formulas they name (D020).
 */
const WHITE_ON_A_LIFTED_FILL: Readonly<Record<string, number>> = {
  'companion-desk/companion-desk-first-light-relay side: Rekha’s strong hover and press': 4.49,
  'laptop-deck/laptop-deck-two-upper-accents right: Depth’s press': 4.48,
  'laptop-deck/laptop-deck-pale-preparation-dark-witness side: Rekha’s strong hover and press': 4.43,
};

interface Drawn {
  where: string;
  fill: string;
  words: string;
  ground: string;
}

/** Every word each zone draws in a set, on every ground it draws it on. */
function zoneWords(entry: DraftCombination): Drawn[] {
  const a = combinationAppearance(entry);
  const vars = appearanceVars(a);
  const out: Drawn[] = [];
  const wash = token(entry, '--zone-left-surface'); // the window's washes: NEXT's, a warning's, a danger's, a success's
  for (const zone of SET_ZONES) {
    if (entry.tokens[`--zone-${zone}-surface`] === undefined) continue;
    const surface = token(entry, `--zone-${zone}-surface`);
    // Its words, headings, and on a fill its secondary words: its own text (the window's in the left, the same).
    const words = token(entry, `--zone-${zone}-text`);
    const muted = token(entry, `--zone-${zone}-muted`);
    const danger = drawn(vars, `--danger-words-${zone}`);
    const grounds: [string, string][] = [['its surface', surface], ...fills(entry, zone, surface, words)];
    if (zone === 'left') grounds.push(['a chosen row', token(entry, '--zone-left-selected')]);
    for (const [fill, ground] of grounds) {
      out.push({
        where: `${zone}: its words, headings and secondary words`,
        fill: `${zone}: ${fill}`,
        words,
        ground,
      });
      out.push({ where: `${zone}: danger’s red`, fill: `${zone}: ${fill}`, words: danger, ground });
    }
    out.push({
      where: `${zone}: secondary words at rest`,
      fill: `${zone}: its surface`,
      words: muted,
      ground: surface,
    });
    // The right column's resting rows (LIVE's own rows, the rest under LIVE) keep their secondary words.
    if (zone === 'right')
      out.push({
        where: 'right: secondary words at rest',
        fill: 'right: a resting row',
        words: muted,
        ground: entry.base === 'dark' ? srgb(words, 0.03, surface) : oklab(surface, 0.94, words),
      });
    out.push({
      where: `${zone}: words, secondary words and headings straight on it`,
      fill: `${zone}: its title strip`,
      words: token(entry, `--zone-${zone}-on-band`),
      ground: token(entry, `--zone-${zone}-band`),
    });
  }
  // On the window's washes, in any zone: the window's words, danger's red and NEXT's tag.
  const onWash = (where: string, words: string) => out.push({ where, fill: 'a wash', words, ground: wash });
  onWash('the window’s words', a.colours.fg);
  onWash('the window’s secondary words', a.colours.muted);
  onWash('the window’s danger', a.colours.danger);
  onWash('NEXT’s tag', a.colours['next-fg']);
  out.push({
    where: 'a danger’s words',
    fill: 'its wash',
    words: a.colours['danger-fg'],
    ground: a.colours['danger-bg'],
  });
  // Words on LIVE's fill (the LIVE badge, a lit control): white, on LIVE's fill deepened for them (batch 4).
  out.push({ where: 'words on LIVE’s fill', fill: 'LIVE’s fill', words: '#ffffff', ground: a.colours.live });
  // The window's danger (dialogs, menus) on the window's grounds, the left zone's.
  for (const [fill, ground] of [['its panel', wash], ...fills(entry, 'window', wash, a.colours.fg)] as [
    string,
    string,
  ][])
    out.push({
      where: 'the window: danger’s red',
      fill: `the window: ${fill}`,
      words: a.colours.danger,
      ground,
    });
  return out;
}

describe('every zone’s words under every alpha.29 colour set', () => {
  it('are each zone’s own in a set, and the window’s with none', () => {
    const app = flat(source('styles/app.css'));
    for (const zone of ['right', 'bar', 'top', 'desk', 'side']) {
      const block =
        new RegExp(`\\[data-zone='${zone}'\\] \\{ --zone-words-now: [^}]*\\}`, 'u').exec(app)?.[0] ?? '';
      expect(block, zone).toContain(
        `--zone-words-now: var(${zone === 'desk' ? '--window-words' : `--zone-${zone}-text`});`,
      );
      expect(block, zone).toContain(
        `--zone-muted-now: var(${zone === 'desk' ? '--window-words-muted' : `--zone-${zone}-muted`});`,
      );
      expect(block, zone).toContain(
        `--zone-on-band-now: var(${zone === 'desk' ? '--window-words' : `--zone-${zone}-on-band`});`,
      );
      expect(block, zone).toContain(
        zone === 'desk'
          ? '--zone-strip-now: linear-gradient(90deg, var(--window-panel-2), var(--window-panel-2));'
          : `--zone-strip-now: linear-gradient(90deg, var(--zone-${zone}-band), var(--zone-${zone}-band));`,
      );
      expect(block, zone).toContain(`--color-danger: var(--danger-words-${zone}, var(--window-danger));`);
      if (zone === 'top' || zone === 'desk' || zone === 'side') {
        expect(block, zone).toContain(
          `--zone-surface-now: var(${zone === 'desk' ? '--window-panel' : `--zone-${zone}-surface`});`,
        );
        expect(block, zone).toContain(
          `--zone-line-now: var(${zone === 'desk' ? '--window-line' : `--zone-${zone}-line`});`,
        );
        expect(block, zone).toContain(
          `--zone-edge-now: var(${zone === 'desk' ? '--window-line-strong' : `--zone-${zone}-edge`});`,
        );
      }
    }
    for (const zone of ['left', 'middle']) {
      const block =
        new RegExp(`\\[data-zone='${zone}'\\] \\{ --zone-words-now: [^}]*\\}`, 'u').exec(app)?.[0] ?? '';
      expect(block, zone).toContain(
        `--zone-words-now: var(${zone === 'desk' ? '--window-words' : `--zone-${zone}-text`});`,
      );
      expect(block, zone).toContain(`--color-heading: var(--zone-${zone}-text, var(--window-heading));`);
      expect(block, zone).toContain(`--color-danger: var(--danger-words-${zone}, var(--window-danger));`);
    }
    const zones =
      ":is([data-zone='right'], [data-zone='bar'], [data-zone='top'], [data-zone='desk'], [data-zone='side'])";
    expect(app).toContain(
      `${zones} { --color-fg: var(--zone-words-now, var(--window-words)); --color-muted: var(--zone-muted-now, var(--window-words-muted)); --color-faint: var(--zone-muted-now, var(--window-words-faint)); --color-heading: var(--zone-words-now, var(--window-heading)); --strip-image: var(--zone-strip-now, var(--window-strip-image)); color: var(--color-fg); }`,
    );
    expect(app).toContain(
      ":is([data-zone='top'], [data-zone='desk'], [data-zone='side']) { --color-ink: var(--zone-surface-now, var(--window-ink)); --color-panel: var(--zone-surface-now, var(--window-panel)); --color-panel-2: var(--zone-surface-now, var(--window-panel-2)); --color-panel-3: var(--zone-surface-now, var(--window-panel-3)); --color-line: var(--zone-line-now, var(--window-line)); --color-line-strong: var(--zone-edge-now, var(--window-line-strong)); --color-field: var(--zone-edge-now, var(--window-field)); }",
    );
    expect(app).toContain(
      `${zones} [data-strip] { --color-muted: var(--zone-on-band-now, var(--window-words-muted)); --color-heading: var(--zone-on-band-now, var(--window-heading)); color: var(--zone-on-band-now, var(--window-words)); }`,
    );
    expect(app).toContain(
      "[data-zone='left'] [data-strip] { --color-heading: var(--zone-left-on-band, var(--window-heading)); }",
    );
    expect(app).toContain(
      "[data-zone='middle'] [data-strip] { --color-heading: var(--zone-middle-on-band, var(--window-heading)); }",
    );
    const root = /:root \{ --window-heading: [^}]*\}/u.exec(app)?.[0] ?? '';
    for (const name of [
      'heading',
      'danger',
      'ink',
      'panel',
      'panel-2',
      'panel-3',
      'line',
      'line-strong',
      'field',
    ])
      expect(root).toContain(`--window-${name}: var(--color-${name});`);
  });

  it('take the zone’s words on a fill, and keep the window’s on its washes', () => {
    const app = flat(source('styles/app.css'));
    expect(app).toContain(
      ":not( [data-next='true'], [data-last-seconds], .bg-next-wash, .bg-warning-bg, .bg-danger-bg, .bg-success-bg ) { --color-muted: var(--zone-words-now, var(--window-words-muted)); --color-faint: var(--zone-words-now, var(--window-words-faint)); }",
    );
    for (const state of [
      ':hover',
      ':active',
      "[aria-pressed='true']",
      "[aria-selected='true']",
      "[aria-current]:not([aria-current='false'])",
      "[aria-expanded='true']",
      '.list-row-selected',
      '.list-row-marked',
    ])
      expect(app).toContain(state);
    expect(app).toContain(
      ':is(.bg-next-wash, .bg-warning-bg, .bg-danger-bg, .bg-success-bg, .bg-warning-bg\\!) { --color-fg: var(--window-words); --color-muted: var(--window-words-muted); --color-faint: var(--window-words-faint); --color-heading: var(--window-heading); --color-danger: var(--window-danger); --zone-words-now: var(--window-words); }',
    );
    // Approved Console state words meet 4.5:1; the exact white fallback remains for custom/legacy appearances.
    expect(flat(source('styles/app.css'))).toContain(
      '.bg-live.text-white { color: var(--console-live-words, #fff); }',
    );
    // The NEXT row keeps its wash when pressed too, as when pointed at (playlists/panel/layout-middle.css).
    expect(flat(source('playlists/panel/layout-middle.css'))).toContain(
      "[data-testid='slide-thumb']:not([aria-current], [data-next]) ):active { background-color: var(--d-press, var(--state-press, var(--color-panel-3))); }",
    );
  });

  it('draw nothing of their own in an appearance that is not a set', () => {
    const vars = appearanceVars(BLACK);
    for (const zone of SET_ZONES) expect(vars[`--danger-words-${zone}`]).toBe('initial');
  });

  it('reach 4.5:1 on every ground each zone draws them on, in every set of all twenty catalogues', () => {
    const all = sets();
    expect(all.map((c) => c.arrangement).sort()).toEqual([...DRAFT_ARRANGEMENTS].sort());
    const low: string[] = [];
    let measured = 0;
    let pairs = 0;
    const seen = new Set<string>();
    for (const catalogue of all)
      for (const entry of catalogue.combinations) {
        measured += 1;
        for (const { where, fill, words, ground } of zoneWords(entry)) {
          pairs += 1;
          const r = contrastRatio(words, ground);
          const known = WHITE_ON_A_LIFTED_FILL[`${entry.arrangement}/${entry.id} ${fill}`];
          if (known !== undefined) {
            // The zone's own white words hold what they measure now; danger's red is worked out on its other grounds.
            if (words.toLowerCase() === '#ffffff') {
              expect(r, `${entry.arrangement}/${entry.id} ${fill}`).toBeGreaterThanOrEqual(known - 0.005);
              seen.add(`${entry.arrangement}/${entry.id} ${fill}`);
            }
            continue;
          }
          if (r < 4.5)
            low.push(
              `${entry.arrangement}/${entry.id} ${entry.base}, ${where} on ${fill}: ${words} on ${ground} ${r.toFixed(2)}:1`,
            );
        }
      }
    expect(low.slice(0, 40)).toEqual([]);
    expect(measured).toBe(2000);
    // Some 125 a set: each zone's surface and fills, its strip, the washes and the window's grounds.
    expect(pairs).toBeGreaterThan(2000 * 120);
    expect([...seen].sort()).toEqual(Object.keys(WHITE_ON_A_LIFTED_FILL).sort());
  });

  it('keep the set’s own red and orange wherever they already read', () => {
    const changed = { danger: 0, next: 0 };
    for (const catalogue of sets())
      for (const entry of catalogue.combinations) {
        const a = combinationAppearance(entry);
        const red = token(entry, '--zone-right-live-label').toLowerCase();
        const windowPanel = token(entry, '--zone-left-surface');
        const windowGrounds = [
          windowPanel,
          token(entry, '--zone-left-selected'),
          ...fills(entry, 'left', windowPanel, a.colours.fg).map(([, ground]) => ground),
          entry.base === 'dark'
            ? srgb(a.colours.fg, 0.03, windowPanel)
            : oklab(windowPanel, 0.94, a.colours.fg),
        ];
        if (windowGrounds.every((ground) => contrastRatio(red, ground) >= 4.5) && a.colours.danger !== red)
          changed.danger += 1;
        const orange = token(entry, '--zone-right-next-text').toLowerCase();
        if (contrastRatio(orange, windowPanel) >= 4.5 && a.colours['next-fg'] !== orange) changed.next += 1;
      }
    expect(changed).toEqual({ danger: 0, next: 0 });
  });
});
