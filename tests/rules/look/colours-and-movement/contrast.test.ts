import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { contrastRatio, deltaE00, deltaE00Lab, luminance } from '../../../../src/shared/words/contrast';
import type { Appearance, Colours } from '../../../../src/shared/appearance/colours/appearances';
import {
  BLACK,
  BUILT_IN,
  COLOUR_TOKENS,
  DARK_STATES,
  DECORATION_TOKENS,
  LIGHT_FAMILY_SIGNALS,
  plainDecoration,
  WHITE,
} from '../../../../src/shared/appearance/colours/appearances';
import { APPROVED_APPEARANCES_30 } from '../../../../src/shared/appearance/colours/approved-appearance';
import { madeAppearance } from '../../../../src/shared/appearance/colours/derive';
import { hexToOklch } from '../../../../src/shared/appearance/colours/oklch';
import { OWN_MADE, OWN_SAMPLES } from '../../../../src/shared/appearance/colours/own-samples.fixture';
import {
  appearanceProblems,
  BUTTON_EDGES,
  decorationLacks,
  measureContrast,
  measureDistances,
  WORDS_AIM,
  type Measured,
} from '../../../../src/shared/appearance/colours/rules';
import { neverWanted31 } from '../../../../src/shared/appearance/colours/derive';
import {
  BHAGWA_HUES,
  inHues,
  KESAR_HUES,
  SIGNAL_CHROMA,
} from '../../../../src/shared/appearance/colours/signals';
import { appearanceVars } from '../../../../src/shared/appearance/colours/vars';
import { wordmarkColours } from '../../../../src/shared/appearance/drawing/wordmark';
import { plainZones, ZONE_TOKENS, ZONES } from '../../../../src/shared/appearance/colours/zones';

/*
 * Every appearance's contrast and colour distance (Sessions 39–40; the rules are the design lab's, Session 26g, now on
 * every appearance): text at 4.5:1 or more on every surface, every fill with its text, control edges at 3:1
 * where controls sit, the words at 15:1 on panels and secondary words at 7:1, and the primary at least 10
 * (CIEDE2000) from LIVE, ON AIR and a warning, and 7 from success and danger, in usual colour vision and in
 * simulated protanopia, deuteranopia and tritanopia (src/shared/appearance/colours/rules.ts). Ratios are compared
 * unrounded (2.999 fails 3). The buttons' classes and app.css's tokens are read from the source, so the test
 * follows any change to them. It prints Black's and White's tables (docs/design.md quotes them).
 *
 * Session 42: the decoration's rules too (the header's words at 4.5:1, its focus ring and controls at 3:1, headings at
 * 4.5:1, the second colour at 3:1 as drawn and apart from the states). Session 60: LIVE's frame and lit dots.
 *
 * alpha.31: the owner's 55 took the place of the 84 built-in looks these were measured on. The same limits are measured
 * on Black, on White and on a hundred colours a person could make their own (own-samples.fixture.ts), and on the 55
 * where a rule asks the same of them; what the 55 are held to besides is in approved-colours.test.ts,
 * approved-look.test.ts and own-paints.test.ts.
 */

/** Black, White and the samples of a person's own colour. */
const MEASURED: readonly Appearance[] = [...BUILT_IN, ...OWN_SAMPLES];
/** And the owner's 55, for a rule that asks the same of them. */
const ALL: readonly Appearance[] = [...MEASURED, ...APPROVED_APPEARANCES_30];

const renderer = join(__dirname, '..', '..', '..', '..', 'src', 'renderer', 'src');
const css = readFileSync(join(renderer, 'styles', 'app.css'), 'utf8');
const button = readFileSync(join(renderer, 'ui', 'buttons', 'Button.tsx'), 'utf8');

/** A block of app.css by its opening, without its braces. */
function block(start: RegExp): string {
  const at = start.exec(css)?.index;
  if (at === undefined) throw new Error(`app.css has no ${String(start)} block`);
  const open = css.indexOf('{', at);
  let depth = 0;
  for (let i = open; i < css.length; i++) {
    if (css[i] === '{') depth++;
    else if (css[i] === '}' && --depth === 0) return css.slice(open + 1, i);
  }
  throw new Error(`app.css's ${String(start)} block never closes`);
}
/** The colour tokens a block sets. */
const coloursIn = (text: string): Record<string, string> =>
  Object.fromEntries(
    [...text.matchAll(/--color-([a-z0-9-]+):\s*(#[0-9a-f]{6})\b/giu)].map((m): [string, string] => [
      m[1] ?? '',
      (m[2] ?? '').toLowerCase(),
    ]),
  );

const truncate = (v: number, places = 2) => (Math.floor(v * 10 ** places) / 10 ** places).toFixed(places);

function table(a: Appearance, rows: Measured[], distance: boolean): string {
  return [
    `${a.name} (${a.base}): ${distance ? 'colours never confused' : 'contrast'}`,
    distance
      ? '| Pair | Colours | Least | In | Rule | Result |'
      : '| Pair | Colours | Ratio | Rule | Result |',
    distance ? '|---|---|---:|---|---:|---|' : '|---|---|---:|---:|---|',
    ...rows.map((m) =>
      distance
        ? `| ${m.what} | ${m.colours} | ${truncate(m.value, 1)} | ${m.vision ?? ''} | ≥ ${String(m.min)} | ${m.ok ? 'pass' : '**FAIL**'} |`
        : `| ${m.what} | ${m.colours} | ${truncate(m.value)} | ≥ ${String(m.min)}:1 | ${m.ok ? 'pass' : '**FAIL**'} |`,
    ),
    `Failures: ${String(rows.filter((m) => !m.ok).length)} of ${String(rows.length)}.`,
  ].join('\n');
}

describe('every appearance’s contrast (docs/design.md §2)', () => {
  it('the samples are at least as many as the built-in looks they stand for, dark and light, of every kind of hue', () => {
    expect(OWN_SAMPLES.length).toBeGreaterThanOrEqual(84);
    for (const base of ['dark', 'light'] as const) {
      const own = OWN_SAMPLES.filter((a) => a.base === base);
      expect(own.length, base).toBeGreaterThanOrEqual(40);
      const hues = new Set(
        own.flatMap((a) => {
          const { c, h } = hexToOklch(a.colours.primary);
          return c < 0.03 ? [] : [Math.floor(h / 30)];
        }),
      );
      // Of the circle's twelfths, those where a colour can stand apart from LIVE, ON AIR and a warning.
      expect(hues.size, base).toBeGreaterThanOrEqual(8);
    }
  });

  it('whatever main colour a person gives, a refused one too, every word, edge and fill keeps its contrast, and only the main colour itself is ever too close to a state', () => {
    // One of the 214: a strong button's edge that cannot be lightened far enough without leaving its hue.
    const short = OWN_MADE.flatMap((a) =>
      measureContrast(a).flatMap((m) => (m.ok ? [] : [`${a.name}: ${m.what}`])),
    );
    expect(short).toEqual(short.filter((what) => what.includes('strong button’s edge')));
    expect(short.length).toBeLessThanOrEqual(1);
    const near = OWN_MADE.flatMap((a) => measureDistances(a).flatMap((m) => (m.ok ? [] : [m.what])));
    expect(near.filter((what) => !what.startsWith('primary'))).toEqual([]);
  });

  it.each(MEASURED.map((a) => [a.name, a] as const))(
    '%s meets every contrast rule, unrounded',
    (_name, a) => {
      const rows = measureContrast(a);
      if (BUILT_IN.includes(a)) console.info(table(a, rows, false));
      expect(rows.filter((m) => !m.ok).map((m) => `${m.what}: ${truncate(m.value)}`)).toEqual([]);
    },
  );

  // A warning's words also stand straight on a surface, with no wash: the Backups window, a playlist's row, a top card.
  it.each(MEASURED.map((a) => [a.name, a] as const))(
    '%s reads a warning’s words at 7:1 on every surface',
    (_name, a) => {
      for (const ground of ['ink', 'panel', 'panel-2', 'panel-3'] as const)
        expect(contrastRatio(a.colours['warning-fg'], a.colours[ground]), ground).toBeGreaterThanOrEqual(7);
    },
  );

  it.each(MEASURED.map((a) => [a.name, a] as const))(
    '%s keeps its primary apart from LIVE, ON AIR and a warning, for everyone',
    (_name, a) => {
      const rows = measureDistances(a);
      if (BUILT_IN.includes(a)) console.info(table(a, rows, true));
      expect(
        rows.filter((m) => !m.ok).map((m) => `${m.what}: ${truncate(m.value, 1)} (${m.vision ?? ''})`),
      ).toEqual([]);
    },
  );

  it('every appearance sets every colour, in #rrggbb, with names and ids of its own', () => {
    for (const a of ALL) expect(Object.keys(a.colours).sort(), a.name).toEqual([...COLOUR_TOKENS].sort());
    // One of the 55's lines may be a see-through white: approved-colours.test.ts reads theirs.
    for (const a of MEASURED)
      for (const [name, hex] of Object.entries(a.colours))
        expect(hex, `${a.name} ${name}`).toMatch(/^#[0-9a-f]{6}$/u);
    expect(new Set(ALL.map((a) => a.id)).size).toBe(ALL.length);
    expect(new Set(ALL.map((a) => a.name)).size).toBe(ALL.length);
  });

  it('would see a failure: Black’s secondary words dimmed below 4.5:1 (the named mutation)', () => {
    const dimmed: Appearance = { ...BLACK, colours: { ...BLACK.colours, muted: '#55555c' } };
    const problems = appearanceProblems(dimmed);
    expect(problems.some((p) => p.startsWith('secondary words on panels: '))).toBe(true);
    expect(problems.some((p) => p.startsWith('muted on panel-3: '))).toBe(true);
    expect(appearanceProblems(BLACK)).toEqual([]);
    // And a primary too close to LIVE.
    const near: Appearance = { ...BLACK, colours: { ...BLACK.colours, primary: '#d0302f' } };
    expect(appearanceProblems(near).some((p) => p.startsWith('primary vs live: '))).toBe(true);
  });
});

describe('Black, White and the decoration’s own rules (Session 42)', () => {
  it('Black is kept exactly as it was (Q60-36, Q2 A), but for Signature 3’s maroon-black neutrals (alpha.28, P12): its colours, its panel for a header, the focus ring’s colour to mark', () => {
    expect(BLACK.colours).toEqual({
      ink: '#110a0c',
      panel: '#190f12',
      'panel-2': '#211418',
      'panel-3': '#311e24',
      line: '#3b272d',
      'line-strong': '#5b4148',
      field: '#8a8083',
      fg: '#f7eeee',
      muted: '#dccbcd',
      faint: '#b5a1a4',
      accent: '#8ab4f8',
      'primary-hi': '#ffffff',
      primary: '#ededf0',
      'primary-lo': '#d6d6dc',
      'on-primary': '#0b0b0e',
      'primary-edge': '#c9c9d1',
      ...DARK_STATES,
    });
    // LIVE's frame is LIVE's own red in Black: it reads 3.7:1 on Black's panels.
    expect(BLACK.colours['live-edge']).toBe(BLACK.colours.live);
    expect(BLACK.decoration).toEqual({
      header: '#190f12',
      'on-header': '#f7eeee',
      'on-header-muted': '#dccbcd',
      'header-ring': '#8ab4f8',
      'header-field': '#8a8083',
      second: '#8ab4f8',
      heading: '#dccbcd',
      // Session 44: a flat header, no title strips, and the layer buttons as before.
      'header-2': '#190f12',
      strip: '#190f12',
      'strip-2': '#190f12',
      layer: '#211418',
      'layer-edge': '#3b272d',
    });
  });

  it('White is one exact ground (QA25-LIVELOOKS-1; a light cream #f3eee3 since alpha.28 (12 Dec, the owner on the warm white: “this is tooo white”)), stays plain and keeps the panel words at 10–13:1', () => {
    expect(WHITE.decoration).toEqual(plainDecoration(WHITE.colours));
    for (const token of ['ink', 'panel', 'panel-2', 'panel-3'] as const)
      expect(WHITE.colours[token], token).toBe('#f3eee3');
    expect(contrastRatio(WHITE.colours.fg, WHITE.colours.panel)).toBeGreaterThanOrEqual(WORDS_AIM.least);
    expect(contrastRatio(WHITE.colours.fg, WHITE.colours.panel)).toBeLessThanOrEqual(WORDS_AIM.most);
    // Its edges and words in the cream's own hue, barely tinted (the warm white's and the banner's before, neutral
    // on the rose-ivory and pure white before them).
    const cream = hexToOklch('#f3eee3').h;
    for (const token of ['line', 'line-strong', 'field', 'fg', 'muted', 'faint'] as const) {
      const step = hexToOklch(WHITE.colours[token]);
      expect(Math.abs(step.h - cream), `${token}: the cream's hue`).toBeLessThan(5);
      expect(step.c, `${token}: barely tinted`).toBeLessThan(0.02);
    }
    // On the cream LIGHT_STATES's bhagwa is 2.8:1: the paper looks' dark bhagwa and darker kesar (its own on the warm white).
    expect(WHITE.colours).toMatchObject(LIGHT_FAMILY_SIGNALS);
  });

  it('Black and White draw no gradient, and every zone their own surfaces', () => {
    for (const a of [BLACK, WHITE]) {
      const vars = appearanceVars(a);
      // Session 44: no gradient, and every zone its own surfaces.
      expect(vars['--header-image']).toBe('none');
      expect(vars['--strip-image']).toBe('none');
      for (const zone of ZONES)
        for (const t of ZONE_TOKENS)
          expect(vars[`--zone-${zone}-${t}`], `${a.name} ${zone} ${t}`).toBe(a.colours[t]);
    }
  });

  it('would see a failure: a colourful appearance without the new colours, or with words on its header below 4.5:1', () => {
    const own = madeAppearance('own-see', 'Placeholder own', 'light', '#16a3a0');
    expect(appearanceProblems(own)).toEqual([]);
    const without: Appearance = { ...own, decoration: plainDecoration(own.colours) };
    expect(decorationLacks(without)).toEqual(
      expect.arrayContaining(['a header colour apart from its panels and window']),
    );
    const faint: Appearance = {
      ...own,
      decoration: { ...own.decoration, 'on-header': own.decoration.header },
    };
    expect(appearanceProblems(faint).some((p) => p.startsWith('words on the header: 1.00:1'))).toBe(true);
    // And a mark that could be taken for LIVE.
    const red: Appearance = { ...own, decoration: { ...own.decoration, second: '#d42a31' } };
    expect(appearanceProblems(red).some((p) => p.startsWith('second vs live: '))).toBe(true);
  });
});

describe('the zones (Session 44)', () => {
  it.each(ALL.map((a) => [a.name, a] as const))('%s: each of its zones is its own surfaces', (_name, a) => {
    expect(a.zones).toEqual(plainZones(a.colours));
  });
});

describe('the tokens in app.css and the buttons in ui/buttons/Button.tsx', () => {
  it('app.css’s @theme holds Black’s colours and decoration: what a window shows before its appearance is set', () => {
    // Session 44: and the colours only the gradients draw, kept in a static theme of their own.
    const theme = { ...coloursIn(block(/@theme\s*\{/u)), ...coloursIn(block(/@theme static\s*\{/u)) };
    expect(theme).toEqual({
      ...Object.fromEntries(COLOUR_TOKENS.map((name) => [name, BLACK.colours[name]])),
      ...Object.fromEntries(DECORATION_TOKENS.map((name) => [name, BLACK.decoration[name]])),
    });
    // Session 44: every zone Black's own surfaces, and no gradient.
    const root = block(/^:root\s*\{/mu);
    for (const zone of ZONES)
      for (const t of ZONE_TOKENS)
        expect(root).toMatch(new RegExp(`--zone-${zone}-${t}:\\s*${BLACK.colours[t]};`, 'u'));
    expect(root).toMatch(/--header-image:\s*none;/u);
    expect(root).toMatch(/--strip-image:\s*none;/u);
  });

  it('app.css’s :root holds Black’s colours for the Gujarati name in the top bar (alpha.28, wordmark.ts): what a window shows before its appearance is set', () => {
    const root = block(/^:root\s*\{/mu);
    const black = wordmarkColours(BLACK);
    expect(root).toMatch(new RegExp(`--wordmark:\\s*${black.name};`, 'u'));
    expect(root).toMatch(new RegExp(`--wordmark-rule:\\s*${black.rule};`, 'u'));
  });

  it('app.css’s :root holds Black’s brand gold and Next’s flame (alpha.28, Signature 3: brand.ts, flame.ts): what a window shows before its appearance is set', () => {
    const root = block(/^:root\s*\{/mu);
    const vars = appearanceVars(BLACK);
    for (const name of [
      '--brand-gold',
      '--brand-gold-on',
      '--brand-gold-line',
      '--next-flame',
      '--next-flame-under',
    ])
      expect(root, name).toMatch(new RegExp(`${name}:\\s*${vars[name] ?? ''};`, 'u'));
  });

  it('the audience screens and the phone pages set every colour of their own, so no appearance reaches them', () => {
    for (const start of [/^body\.output\s*\{/mu, /^body\.web\s*\{/mu]) {
      const own = coloursIn(block(start));
      expect(Object.keys(own).sort(), String(start)).toEqual([...COLOUR_TOKENS].sort());
    }
  });

  it('the phone pages are Black, fixed (Session 41): body.web’s colours meet Black’s rules, and are Black’s with its tints', () => {
    const web = block(/^body\.web\s*\{/mu);
    const phones: Appearance = {
      ...BLACK,
      id: 'phones',
      name: 'The phone pages',
      colours: coloursIn(web) as Colours,
    };
    console.info(table(phones, measureContrast(phones), false));
    expect(appearanceProblems(phones)).toEqual([]);
    expect(phones.colours).toEqual(
      Object.fromEntries(COLOUR_TOKENS.map((name) => [name, BLACK.colours[name]])),
    );
    // The shadows' tints too (vars.ts), and nothing of the lamp's light.
    const tints = Object.fromEntries(
      [...web.matchAll(/(--depth-[a-z-]+):\s*(#[0-9a-f]{8})\b/giu)].map((m): [string, string] => [
        m[1] ?? '',
        (m[2] ?? '').toLowerCase(),
      ]),
    );
    expect(tints).toEqual(
      Object.fromEntries(
        Object.entries(appearanceVars(BLACK)).filter(([name]) => name.startsWith('--depth-')),
      ),
    );
    expect(web).not.toMatch(/--lamp-/u);
  });

  it('a phone page says what worked in its own blue, never in green', () => {
    const page = Object.fromEntries(
      [...css.matchAll(/^body\.web\s*\{([^}]*)\}/gmu)].flatMap((block) =>
        [...(block[1] ?? '').matchAll(/(--color-[a-z0-9-]+):\s*([^;]+);/gu)].map((m) => [
          m[1] ?? '',
          m[2] ?? '',
        ]),
      ),
    ) as Record<string, string>;
    const drawn = (name: string): string => {
      const value = page[name] ?? '';
      const role = /^var\((--[a-z0-9-]+)\)$/u.exec(value)?.[1];
      return role === undefined ? value : drawn(role);
    };
    expect(drawn('--color-success')).toBe(drawn('--color-accent'));
    for (const name of ['success', 'success-bg', 'success-fg'])
      expect(neverWanted31(drawn(`--color-${name}`)), name).toBe(false);
    expect(contrastRatio(drawn('--color-success-fg'), drawn('--color-success-bg'))).toBeGreaterThanOrEqual(7);
    expect(contrastRatio(drawn('--color-success'), drawn('--color-success-bg'))).toBeGreaterThanOrEqual(3);
  });

  it('the phone pages’ theme-color is Black’s ink, so the phone’s own bar matches the page (alpha.28: Signature 3 moved the ink)', () => {
    // Every page drawn as a phone page (body.web), read from its HTML: one theme-color each, Black's ink exactly.
    const pages = join(__dirname, '..', '..', '..', '..', 'src', 'renderer');
    const html = (name: string) => readFileSync(join(pages, name), 'utf8');
    const phones = readdirSync(pages)
      .filter((name) => name.endsWith('.html'))
      .filter((name) => /<body\b[^>]*\bclass="(?:[^"]*\s)?web(?:\s[^"]*)?"/u.test(html(name)))
      .sort();
    expect(phones).toEqual(['camera.html', 'chat.html', 'pair.html', 'remote.html']);
    for (const name of phones) {
      const colours = [...html(name).matchAll(/<meta\s+name="theme-color"[^>]*\bcontent="([^"]*)"/giu)].map(
        (m) => m[1],
      );
      expect(colours, name).toEqual([BLACK.colours.ink]);
    }
  });

  it('each button variant’s edge is the solid colour the rules measure, and the primary draws -hi to -lo with its own words', () => {
    const classes = (name: string) => new RegExp(`^\\s*${name}:\\s*'([^']*)'`, 'mu').exec(button)?.[1] ?? '';
    for (const [variant, edge] of Object.entries(BUTTON_EDGES))
      expect(classes(variant).split(/\s+/u), variant).toContain(`border-${edge}`);
    const primary = classes('primary');
    expect(primary).toContain('from-primary-hi');
    expect(primary).toContain('to-primary-lo');
    expect(primary).toContain('text-on-primary');
    expect(primary).not.toContain('text-white');
  });
});

describe('colour difference (CIEDE2000)', () => {
  it('measures colour difference correctly (Sharma, Wu and Dalal 2005, pairs 1 and 17)', () => {
    expect(deltaE00Lab([50, 2.6772, -79.7751], [50, 0, -82.7485])).toBeCloseTo(2.0425, 4);
    expect(deltaE00Lab([50, 2.5, 0], [73, 25, -18])).toBeCloseTo(27.1492, 4);
    expect(deltaE00('#123456', '#123456')).toBe(0);
  });
});

describe('comfortable words (Session 60, the owner’s Q60-30 and Q60-36)', () => {
  it.each(ALL.map((a) => [a.name, a] as const))(
    '%s: the words at 10:1 at least on every panel; on White’s one exact ground (a light cream since alpha.28) at most 13:1',
    (_name, a) => {
      if (a.id === WHITE.id) expect(WHITE.colours.panel).toBe('#f3eee3');
      for (const p of [a.colours.panel, ...ZONES.map((z) => a.zones[z].panel)]) {
        if (a.id === WHITE.id) expect(luminance(p)).toBe(luminance('#f3eee3'));
        const words = contrastRatio(a.colours.fg, p);
        expect(words, `${a.name} words on ${p}`).toBeGreaterThanOrEqual(WORDS_AIM.least);
        if (a.id === WHITE.id) expect(words, `${a.name} words on ${p}`).toBeLessThanOrEqual(WORDS_AIM.most);
      }
    },
  );

  it('LIVE’s frame and lit dots are LIVE’s own red, as its label is, in Black, in White and in one’s own', () => {
    for (const a of MEASURED) {
      expect(a.colours.live, a.name).toBe('#d42a31');
      expect(a.colours['live-edge'], a.name).toBe(a.colours.live);
    }
  });
});

/*
 * alpha.28, Signature 3 (the owner, 10 Dec: "not in diya colours, mahant swami colours"; warnings "become yellow";
 * 11 Dec, option A): in every appearance and family a warning is kesar yellow (the tilak's, measured #e2aa2c, hue
 * 82°), never amber, and what goes next is bhagwa (the robe's, #ef7b26 and #d76018, hues 46–51°). Their shades are
 * each appearance's own, so they meet its rules; their hues are the signals' meaning (signals.ts). Each is a colour,
 * not a grey, where it is drawn strongest: kesar's in its mark or its fill, bhagwa's in its mark.
 */
describe('the signals’ meaning (alpha.28, Signature 3): kesar needs a look, bhagwa is next', () => {
  it.each(MEASURED.map((a) => [a.name, a] as const))(
    '%s: a warning in kesar yellow and what goes next in bhagwa',
    (_name, a) => {
      const c = a.colours;
      const hue = (t: keyof Colours) => hexToOklch(c[t]).h;
      for (const t of ['warning', 'warning-bg', 'warning-fg'] as const)
        expect(inHues(hue(t), KESAR_HUES), `${a.name} ${t} ${c[t]} ${hue(t).toFixed(1)}°`).toBe(true);
      for (const t of ['next', 'next-fg', 'next-wash'] as const)
        expect(inHues(hue(t), BHAGWA_HUES), `${a.name} ${t} ${c[t]} ${hue(t).toFixed(1)}°`).toBe(true);
      const strongest = (...ts: (keyof Colours)[]) => Math.max(...ts.map((t) => hexToOklch(c[t]).c));
      expect(strongest('warning', 'warning-bg'), `${a.name} kesar`).toBeGreaterThanOrEqual(SIGNAL_CHROMA);
      expect(strongest('next'), `${a.name} bhagwa`).toBeGreaterThanOrEqual(SIGNAL_CHROMA);
    },
  );

  it('would see a failure: the amber warnings until alpha.28 are not kesar, and a grey is no signal', () => {
    for (const amber of ['#f2b23e', '#b45309']) expect(inHues(hexToOklch(amber).h, KESAR_HUES)).toBe(false);
    expect(inHues(hexToOklch('#e2aa2c').h, KESAR_HUES)).toBe(true);
    for (const robe of ['#ef7b26', '#d76018']) expect(inHues(hexToOklch(robe).h, BHAGWA_HUES)).toBe(true);
    expect(hexToOklch('#8a8580').c).toBeLessThan(SIGNAL_CHROMA);
  });
});

/** Source-derived consumer pairs: an opaque token check alone missed these two rendered regressions. */
const searchResults = readFileSync(join(renderer, 'library', 'list', 'SearchResults.tsx'), 'utf8');
const layerBar = readFileSync(join(renderer, 'operator', 'live', 'LayerBar.tsx'), 'utf8');
const markedClasses = /<mark\b[^>]*className="([^"]+)"/u.exec(searchResults)?.[1] ?? '';
const coverOnClasses = /^const ON = '([^']+)'/mu.exec(layerBar)?.[1] ?? '';

type Srgb = readonly number[];

/** Source-over in sRGB without quantizing channels before the contrast comparison. */
function classPaint(classes: string, prefix: string, colours: Colours, under: Srgb): number[] {
  const found = new RegExp(`(?:^|\\s)${prefix}-([a-z-]+)(?:/(\\d+))?(?:\\s|$)`, 'u').exec(classes);
  if (!found) throw new Error(`No ${prefix} paint in ${classes}`);
  const token = found[1] ?? '';
  const hex = token === 'white' ? '#ffffff' : colours[token as keyof Colours];
  if (!hex) throw new Error(`Unknown ${prefix} paint in ${classes}`);
  const alpha = found[2] === undefined ? 1 : Number(found[2]) / 100;
  return [1, 3, 5].map(
    (at, i) => parseInt(hex.slice(at, at + 2), 16) * alpha + (under[i] ?? 0) * (1 - alpha),
  );
}

function srgbRatio(a: Srgb, b: Srgb): number {
  const light = (rgb: Srgb) =>
    rgb.reduce((sum, channel, i) => {
      const s = channel / 255;
      const linear = s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      return sum + linear * ([0.2126, 0.7152, 0.0722][i] ?? 0);
    }, 0);
  const [hi = 0, lo = 0] = [light(a), light(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const srgb = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));

describe('search words and lit covers as their shared consumers draw them', () => {
  it.each(MEASURED.map((a) => [a.name, a] as const))(
    '%s: marked search words read at 4.5:1 on idle, hovered and selected left-zone hits',
    (_name, a) => {
      const c = { ...a.colours, ...a.zones.left };
      for (const surface of ['panel', 'panel-2', 'panel-3'] as const) {
        const fill = classPaint(markedClasses, 'bg', c, srgb(c[surface]));
        const words = classPaint(markedClasses, 'text', c, fill);
        expect(srgbRatio(words, fill), `${a.name}: marked words on left ${surface}`).toBeGreaterThanOrEqual(
          4.5,
        );
      }
    },
  );

  it.each(MEASURED.map((a) => [a.name, a] as const))(
    '%s: lit Black-out and Wallpaper have a 3:1 edge and 4.5:1 words in the shared Pro/Simple bar',
    (_name, a) => {
      const c = { ...a.colours, ...a.zones.bar };
      const ground = srgb(c.panel);
      const fill = classPaint(coverOnClasses, 'bg', c, ground);
      const edge = classPaint(coverOnClasses, 'border', c, fill);
      const words = classPaint(coverOnClasses, 'text', c, fill);
      const drawn = `${a.name}: edge ${edge.join(',')}, fill ${fill.join(',')} on ${c.panel}`;
      expect(srgbRatio(edge, ground), drawn).toBeGreaterThanOrEqual(3);
      expect(srgbRatio(words, fill), `${drawn}, white words on red`).toBeGreaterThanOrEqual(4.5);
      expect(fill).toEqual(srgb(c.live));
      expect(words).toEqual([255, 255, 255]);
    },
  );
});
