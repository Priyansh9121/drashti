import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { contrastRatio, deltaE00, deltaE00Lab, luminance } from '../shared/contrast';
import type { Appearance, Colours } from '../shared/appearance/appearances';
import {
  BLACK,
  BUILT_IN,
  builtIn,
  COLOUR_TOKENS,
  COMBO_FAMILY,
  COMFORT_DARK_STATES,
  DARK_STATES,
  DECORATION_TOKENS,
  AMBER_BEFORE,
  APPEARANCE_FAMILIES,
  familyOf,
  LIGHT_FAMILY_SIGNALS,
  onOwnGround,
  plainDecoration,
  WHITE,
  withAmberFallback,
} from '../shared/appearance/appearances';
import {
  appearanceProblems,
  BUTTON_EDGES,
  colourlessPlaces,
  decorationLacks,
  hueApart,
  hueCount,
  HUES,
  lookApart,
  lookApartColoured,
  LOOKS_APART,
  measureContrast,
  measureDistances,
  places,
  WORDS_AIM,
  type Measured,
} from '../shared/appearance/rules';
import { neverWanted31 } from '../shared/appearance/derive';
import { hexToOklch } from '../shared/appearance/oklch';
import {
  AMBER_FALLBACK,
  BHAGWA_HUES,
  inHues,
  KESAR_HUES,
  RECOLOURED,
  SIGNAL_CHROMA,
} from '../shared/appearance/signals';
import { appearanceVars } from '../shared/appearance/vars';
import { wordmarkColours } from '../shared/appearance/wordmark';
import { ZONE_TOKENS, ZONES, zonesOf } from '../shared/appearance/zones';

/*
 * Every appearance's contrast and colour distance (Sessions 39–40; the rules are the design lab's, Session 26g, now on
 * every appearance): text at 4.5:1 or more on every surface, every fill with its text, control edges at 3:1
 * where controls sit, the words at 15:1 on panels and secondary words at 7:1, and the primary at least 10
 * (CIEDE2000) from LIVE, ON AIR and a warning, and 7 from success and danger, in usual colour vision and in
 * simulated protanopia, deuteranopia and tritanopia (src/shared/appearance/rules.ts). Ratios are compared
 * unrounded (2.999 fails 3). The buttons' classes and app.css's tokens are read from the source, so the test
 * follows any change to them. It prints each appearance's tables (docs/design.md quotes them).
 *
 * Session 42, more colourful appearances: the decoration's rules too (the header's words at 4.5:1, its focus ring
 * and controls at 3:1, headings at 4.5:1, the second colour at 3:1 as drawn and apart from the states), and every
 * appearance but Black and White more than one colour (rules.ts, decorationLacks): a header colour of its own, a
 * band, coloured headings and surfaces that carry its hue.
 *
 * Session 60 (the owner's Q60-30 and Q60-36): every appearance but Black comfortable (dark panels a deep tint,
 * 3–6 % luminance, light ones soft paper, 75–85 %, the words at 10–13:1 on every panel), Black kept exactly as it
 * was and White softened to paper; LIVE's frame and lit dots lighter on the comfortable dark ones; every two of a
 * base at least LOOKS_APART apart (rules.ts, lookApart); and each in a family.
 */

const renderer = join(__dirname, '..', 'renderer', 'src');
const css = readFileSync(join(renderer, 'styles', 'app.css'), 'utf8');
const button = readFileSync(join(renderer, 'ui', 'Button.tsx'), 'utf8');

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

describe('every built-in appearance’s contrast (docs/design.md §2)', () => {
  it.each(BUILT_IN.map((a) => [a.name, a] as const))(
    '%s meets every contrast rule, unrounded',
    (_name, a) => {
      const rows = measureContrast(a);
      console.info(table(a, rows, false));
      expect(rows.filter((m) => !m.ok).map((m) => `${m.what}: ${truncate(m.value)}`)).toEqual([]);
    },
  );

  it.each(BUILT_IN.map((a) => [a.name, a] as const))(
    '%s keeps its primary apart from LIVE, ON AIR and a warning, for everyone',
    (_name, a) => {
      const rows = measureDistances(a);
      console.info(table(a, rows, true));
      expect(
        rows.filter((m) => !m.ok).map((m) => `${m.what}: ${truncate(m.value, 1)} (${m.vision ?? ''})`),
      ).toEqual([]);
    },
  );

  it('every appearance sets every colour, in #rrggbb, with names and ids of its own', () => {
    for (const a of BUILT_IN) {
      expect(Object.keys(a.colours).sort(), a.name).toEqual([...COLOUR_TOKENS].sort());
      for (const [name, hex] of Object.entries(a.colours))
        expect(hex, `${a.name} ${name}`).toMatch(/^#[0-9a-f]{6}$/u);
    }
    expect(new Set(BUILT_IN.map((a) => a.id)).size).toBe(BUILT_IN.length);
    expect(new Set(BUILT_IN.map((a) => a.name)).size).toBe(BUILT_IN.length);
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

/** Every appearance but Black, White and their colour combos (alpha.28): the colourful ones. */
const COLOURFUL = BUILT_IN.filter((a) => !onOwnGround(a));
/** alpha.8's colourful ones (Session 44 reworked them). */
const ALPHA_8 = [
  'dhaja',
  'tiranga',
  'saffron',
  'peacock',
  'midnight-blue',
  'sandalwood',
  'lotus',
  'marble',
  'tulsi',
  'diwali',
  'holi',
  'aarti',
];

describe('more colourful appearances (Session 42): more places for colour', () => {
  it('Black is kept exactly as it was (Q60-36, Q2 A), but for Signature 3’s maroon-black neutrals (alpha.28, P12): its colours, its panel for a header, no band, the focus ring’s colour to mark', () => {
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
      band: [],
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

  it.each(COLOURFUL.map((a) => [a.name, a] as const))(
    '%s is more than one colour: a header of its own, a band, coloured headings, surfaces with its hue',
    (_name, a) => {
      const d = a.decoration;
      console.info(
        `${a.name}: header ${d.header} (${d['on-header']}), band ${d.band.join(' ')}, second ${d.second}, headings ${d.heading}`,
      );
      expect(decorationLacks(a)).toEqual([]);
      const vars = appearanceVars(a);
      for (const name of DECORATION_TOKENS) expect(vars[`--color-${name}`], name).toBe(d[name]);
    },
  );

  it('the built-in appearances, in the menu’s order, each clearly different: two of its window, header and next thing to do at least 10 from every other’s', () => {
    expect(BUILT_IN.map((a) => a.name)).toEqual([
      'Black',
      'White',
      // White's colour combos (alpha.28).
      'Sinhasan',
      'Mayur',
      'Galgota',
      'Parijat',
      'Diya',
      'Gulab',
      'Jambu',
      'Sindoor',
      // Black's colour combos, White's eight's twins in the same order (alpha.28).
      'Darbar',
      'Neelkanth',
      'Genda',
      'Raat Rani',
      'Jyot',
      'Gulkand',
      'Jamun',
      'Kumkum',
      'Dhaja',
      'Tiranga',
      'Sandhya',
      'Dusk Slate',
      'Dusk Rose',
      'Dusk Sage',
      'Dusk Indigo',
      'Dusk Amber',
      'Dusk Teal',
      'Diwali',
      'Holi',
      'Aarti',
      'Navratri',
      'Uttarayan',
      'Janmashtami',
      'Sharad Purnima',
      'Dev Diwali',
      'Vasant Panchami',
      'Annakut',
      'Raksha Bandhan',
      'Ganesh Chaturthi',
      'Guru Purnima',
      'Peacock',
      'Midnight Blue',
      'Lotus',
      'Tulsi',
      'Monsoon',
      'Forest',
      'Prabhat',
      'Himalaya',
      'Mogra',
      'Gulmohar',
      'Kesuda',
      'Champa',
      'Sagar',
      'Akash',
      'Chandni',
      'Ratna',
      'Manek',
      'Panna',
      'Neelam',
      'Moti',
      'Pukhraj',
      'Heera',
      'Neel',
      'Mehndi',
      'Haldi',
      'Bandhani',
      'Patola',
      'Ajrakh',
      'Kalamkari',
      'Madhubani',
      'Warli',
      'Saffron',
      'Sandalwood',
      'Marble',
      'Sandstone',
      'Teak',
      'Pittal',
      'Tamra',
      'Gold Leaf',
      'Kesar',
      'Broadcast',
      'Stage desk',
      'Daylight',
      'Signal',
    ]);
    const alike: string[] = [];
    for (const [i, a] of BUILT_IN.entries())
      for (const b of BUILT_IN.slice(i + 1)) {
        const apart = [
          deltaE00(a.colours.ink, b.colours.ink),
          deltaE00(a.decoration.header, b.decoration.header),
          deltaE00(a.colours.primary, b.colours.primary),
        ].sort((x, y) => y - x);
        if ((apart[1] ?? 0) < 10) alike.push(`${a.name} and ${b.name}: ${truncate(apart[1] ?? 0, 1)}`);
      }
    expect(alike).toEqual([]);
  });

  it('Dhaja and Tiranga are the flags’ colours, colours only, with the flag’s red kept from Next', () => {
    const dhaja = builtIn('dhaja');
    const tiranga = builtIn('tiranga');
    expect(dhaja?.name).toBe('Dhaja');
    expect(tiranga?.name).toBe('Tiranga');
    if (!dhaja || !tiranga) return;
    // The mandir flag: red and white stripes, red outside, with the logo's gold between them; a deep red header.
    const [red, white, gold] = [dhaja.decoration.band[0] ?? '', '#ffffff', dhaja.decoration.band[2] ?? ''];
    expect(dhaja.decoration.band).toEqual([red, white, gold, white, red]);
    expect(hexToOklch(red).h).toBeLessThan(35);
    expect(hexToOklch(gold).h).toBeGreaterThan(60);
    expect(hexToOklch(gold).h).toBeLessThan(100);
    expect(hexToOklch(dhaja.decoration.header).h).toBeLessThan(35);
    expect(hexToOklch(dhaja.decoration.header).l).toBeLessThan(0.5);
    // Red stays in the header and the band: the next thing to do is white.
    expect(hexToOklch(dhaja.colours.primary).c).toBeLessThan(0.03);
    expect(hexToOklch(dhaja.colours.primary).l).toBeGreaterThan(0.95);
    // India's flag, in the commonly published shades: saffron, white and India green, and the wheel's navy.
    expect(tiranga.decoration.band).toEqual(['#ff9933', '#ffffff', '#138808']);
    expect(tiranga.decoration.header).toBe('#000080');
    expect(tiranga.colours.primary).toBe('#ff9933');
    // Never named for an organisation.
    for (const a of BUILT_IN) expect(a.name).not.toMatch(/baps/iu);
  });

  it('would see a failure: a colourful appearance without the new colours, or with words on its header below 4.5:1', () => {
    const saffron = BUILT_IN.find((a) => a.id === 'saffron') ?? BLACK;
    const without: Appearance = { ...saffron, decoration: plainDecoration(saffron.colours) };
    expect(decorationLacks(without)).toEqual(
      expect.arrayContaining([
        'a band of 2 to 5 colours (it has 0)',
        'a header colour apart from its panels and window',
      ]),
    );
    const faint: Appearance = {
      ...saffron,
      decoration: { ...saffron.decoration, 'on-header': saffron.decoration.header },
    };
    expect(appearanceProblems(faint).some((p) => p.startsWith('words on the header: 1.00:1'))).toBe(true);
    // And a mark that could be taken for LIVE.
    const red: Appearance = { ...saffron, decoration: { ...saffron.decoration, second: '#d42a31' } };
    expect(appearanceProblems(red).some((p) => p.startsWith('second vs live: '))).toBe(true);
  });
});

/** The hue of each place, or null where it has none (rules.ts, places). */
function placeHues(a: Appearance): (number | null)[] {
  const least = a.base === 'dark' ? HUES.dark : HUES.light;
  return places(a).map(([, colours]) => {
    const hued = colours.map(hexToOklch).find((c) => c.c >= least);
    return hued === undefined ? null : hued.h;
  });
}

describe('real colour (Session 44): four hues at least, in every place', () => {
  it.each(COLOURFUL.map((a) => [a.name, a] as const))(
    '%s draws each place in a colour of its kind, with four hues at least among them',
    (_name, a) => {
      const hues = hueCount(a);
      console.info(`${a.name}: ${String(hues.count)} hues: ${hues.chosen.join('; ')}`);
      expect(colourlessPlaces(a)).toEqual([]);
      expect(hues.count).toBeGreaterThanOrEqual(HUES.least);
    },
  );

  it('the colourful appearances: alpha.8’s twelve and Session 44’s twelve, re-tuned, and more, after Black and White', () => {
    expect(BUILT_IN.slice(0, 2)).toEqual([BLACK, WHITE]);
    expect(COLOURFUL.length).toBeGreaterThanOrEqual(24);
    for (const id of ALPHA_8)
      expect(
        COLOURFUL.map((a) => a.id),
        id,
      ).toContain(id);
  });

  it('each a clearly different combination: two of a base differ in the hue of three of their places at least', () => {
    const alike: string[] = [];
    for (const [i, a] of COLOURFUL.entries())
      for (const b of COLOURFUL.slice(i + 1)) {
        if (a.base !== b.base) continue;
        const [x, y] = [placeHues(a), placeHues(b)];
        const differ = x.filter((h, k) => {
          const other = y[k] ?? null;
          return h === null || other === null ? h !== other : hueApart(h, other) >= HUES.apart;
        }).length;
        if (differ < 3) alike.push(`${a.name} and ${b.name}: ${String(differ)}`);
      }
    expect(alike).toEqual([]);
  });

  it.each(BUILT_IN.map((a) => [a.name, a] as const))(
    '%s: its zones are its own surfaces in their hues, as zones.ts works them out (Black and White: its own)',
    (_name, a) => {
      const tints = a.tints ?? { left: null, middle: null, right: null, bar: null };
      expect(a.zones).toEqual(zonesOf(a.colours, a.base === 'dark', tints));
      expect(onOwnGround(a), 'tinted zones but on Black’s or White’s own ground').toBe(a.tints === undefined);
    },
  );
});

describe('the tokens in app.css and the buttons in ui/Button.tsx', () => {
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
    const pages = join(__dirname, '..', 'renderer');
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

describe('comfortable appearances (Session 60, the owner’s Q60-30 and Q60-36)', () => {
  // Black and its colour combos keep Black's own ground (alpha.28).
  it.each(BUILT_IN.filter((a) => !(onOwnGround(a) && a.base === 'dark')).map((a) => [a.name, a] as const))(
    '%s: every panel a deep tint, soft paper or White’s one exact ground (a light cream since alpha.28), and the words on it at 10–13:1',
    (_name, a) => {
      const panels = [a.colours.panel, ...ZONES.map((z) => a.zones[z].panel)];
      const white = luminance(WHITE.colours.panel);
      // White and its colour combos: White's one exact ground.
      const [lo, hi] = onOwnGround(a) ? [white, white] : a.base === 'dark' ? [0.03, 0.06] : [0.75, 0.85];
      if (a.id === WHITE.id) expect(WHITE.colours.panel).toBe('#f3eee3');
      for (const p of panels) {
        expect(luminance(p), `${a.name} panel ${p}`).toBeGreaterThanOrEqual(lo);
        expect(luminance(p), `${a.name} panel ${p}`).toBeLessThanOrEqual(hi);
        const words = contrastRatio(a.colours.fg, p);
        expect(words, `${a.name} words on ${p}`).toBeGreaterThanOrEqual(WORDS_AIM.least);
        expect(words, `${a.name} words on ${p}`).toBeLessThanOrEqual(WORDS_AIM.most);
      }
    },
  );

  it('LIVE’s frame and lit dots: the lighter red on every comfortable dark appearance, LIVE’s own on Black’s own ground and the light ones; the LIVE label always LIVE’s own red', () => {
    for (const a of BUILT_IN) {
      expect(a.colours.live, a.name).toBe('#d42a31');
      // Black's colour combos keep Black's ground, where LIVE's own red reads (alpha.28).
      const lighter = a.base === 'dark' && !onOwnGround(a);
      expect(a.colours['live-edge'], a.name).toBe(
        lighter ? COMFORT_DARK_STATES['live-edge'] : a.colours.live,
      );
    }
    expect(COMFORT_DARK_STATES['live-edge']).toBe('#ff5a60');
  });

  it(`no two alike: every two appearances of a base at least ${String(LOOKS_APART)} apart (OKLab, fourteen places; a colour combo, its five coloured places)`, () => {
    const close: string[] = [];
    let least = { apart: Infinity, pair: '' };
    for (const [i, a] of BUILT_IN.entries())
      for (const b of BUILT_IN.slice(i + 1)) {
        if (a.base !== b.base) continue;
        // The owner's “Yes, allow both” (alpha.28, 12 Dec): a colour combo keeps its base's ground, so beside any
        // look of its base it is measured on the places it colours (rules.ts, lookApartColoured).
        const combo = familyOf(a) === COMBO_FAMILY || familyOf(b) === COMBO_FAMILY;
        const apart = combo ? lookApartColoured(a, b) : lookApart(a, b);
        if (apart < least.apart) least = { apart, pair: `${a.name} and ${b.name}` };
        if (apart < LOOKS_APART) close.push(`${a.name} and ${b.name}: ${truncate(apart, 1)}`);
      }
    console.info(`The closest two: ${least.pair}, ${truncate(least.apart, 2)} apart`);
    expect(close).toEqual([]);
    // Would see a failure: an appearance under another name is 0 apart from it.
    const twin = BUILT_IN[2] ?? BLACK;
    expect(lookApart(twin, { ...twin, id: 'twin', name: 'Twin' })).toBe(0);
  });

  it('Haldi a bit more yellow, apart from White (alpha.28; the owner, 11 Dec: “Haldi a bit more yellow”)', () => {
    // Chosen when White was his cream #e8e0cc, 5.97 from Haldi (9.0 from his light cream since): Haldi takes
    // turmeric's yellow a little stronger on its surfaces, its middle and layer bar and its title strips, each at its
    // own luminance (every word, mark and edge reads as before), and stands at least LOOKS_APART from White.
    const haldi = BUILT_IN.find((a) => a.id === 'haldi') ?? WHITE;
    expect({
      ink: haldi.colours.ink,
      panel: haldi.colours.panel,
      'panel-2': haldi.colours['panel-2'],
      middle: haldi.zones.middle.panel,
      bar: haldi.zones.bar.panel,
      strip: haldi.decoration.strip,
      'strip-2': haldi.decoration['strip-2'],
    }).toEqual({
      ink: '#dfdea0',
      panel: '#e6e5b6',
      'panel-2': '#ebedbd',
      middle: '#f7e1a6',
      bar: '#fdddbd',
      strip: '#d2e3a7',
      'strip-2': '#eedba2',
    });
    expect(lookApart(WHITE, haldi)).toBeGreaterThanOrEqual(LOOKS_APART);
  });

  it('every built-in appearance is in a family, the families together and in the window’s order', () => {
    const order = BUILT_IN.map(familyOf);
    const seen = order.filter((f, i) => order.indexOf(f) === i);
    expect(seen).toEqual([...APPEARANCE_FAMILIES]);
    for (const [i, f] of order.entries())
      expect(order.indexOf(f), `${String(i)} ${f}`).toBe(order.indexOf(f));
    expect(order.every((f, i) => i === 0 || seen.indexOf(f) >= seen.indexOf(order[i - 1] ?? f))).toBe(true);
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
  const measured = BUILT_IN.filter((a) => !(AMBER_FALLBACK as ReadonlySet<string>).has(a.id));

  it.each(measured.map((a) => [a.name, a] as const))(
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

  it('the six re-coloured looks (option A, for the owner’s review): each one turned down is as it was before alpha.28, and meets every rule but the signals’', () => {
    expect(Object.keys(AMBER_BEFORE).sort()).toEqual([...RECOLOURED].sort());
    for (const id of RECOLOURED) {
      const now = builtIn(id) ?? BLACK;
      expect(now.id).toBe(id);
      const before = withAmberFallback(now, new Set([id]));
      expect(hexToOklch(before.colours.warning).h, `${id} amber`).toBeLessThan(KESAR_HUES.from);
      expect(appearanceProblems(before, new Set([id])), id).toEqual([]);
      expect(decorationLacks(before), id).toEqual([]);
      // Nothing else of the look changes when it is turned down.
      expect(withAmberFallback(now, new Set()), id).toBe(now);
    }
    // What each re-colour moved (reports/ui29/sig3/six-recolour.png): their own heading, second colour or top bar.
    const was = (id: string) => withAmberFallback(builtIn(id) ?? BLACK, new Set([id])).decoration;
    const moved = (id: string) => {
      const [now, before] = [builtIn(id)?.decoration ?? BLACK.decoration, was(id)];
      return DECORATION_TOKENS.filter((t) => now[t] !== before[t]);
    };
    expect(moved('annakut')).toEqual(['second', 'heading']);
    expect(moved('guru-purnima')).toEqual(['header-2']);
    expect(moved('gulmohar')).toEqual(['second']);
    expect(moved('champa')).toEqual([]);
    expect(moved('moti')).toEqual([]);
    expect(moved('gold-leaf')).toEqual(['second', 'heading']);
    expect(was('guru-purnima')['header-2']).toBe('#eb870e');
    expect(was('gold-leaf').heading).toBe('#1f2000');
  });

  it('would see a failure: the amber warnings until alpha.28 are not kesar, and a grey is no signal', () => {
    for (const amber of ['#f2b23e', '#b45309']) expect(inHues(hexToOklch(amber).h, KESAR_HUES)).toBe(false);
    expect(inHues(hexToOklch('#e2aa2c').h, KESAR_HUES)).toBe(true);
    for (const robe of ['#ef7b26', '#d76018']) expect(inHues(hexToOklch(robe).h, BHAGWA_HUES)).toBe(true);
    expect(hexToOklch('#8a8580').c).toBeLessThan(SIGNAL_CHROMA);
  });
});

/** Source-derived consumer pairs: an opaque token check alone missed these two rendered regressions. */
const searchResults = readFileSync(join(renderer, 'library', 'SearchResults.tsx'), 'utf8');
const layerBar = readFileSync(join(renderer, 'operator', 'LayerBar.tsx'), 'utf8');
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

describe('search words and lit covers as their shared consumers draw them, in every old and new appearance', () => {
  it.each(BUILT_IN.map((a) => [a.name, a] as const))(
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

  it.each(BUILT_IN.map((a) => [a.name, a] as const))(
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
