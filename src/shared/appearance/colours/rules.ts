import { contrastRatio, deltaE00, over, VISIONS, type Vision } from '../../words/contrast';
import type { Appearance, ColourToken, DecorationToken } from './appearances';
import { brandGold, goldGrounds } from '../drawing/brand';
import { hexToOklch } from './oklch';
import { SIGNAL_MIN } from './signals';
import type { Zone } from './zones';
import { ZONE_NAMES, ZONE_TOKENS, ZONES } from './zones';

/*
 * The rules every appearance meets (Sessions 39–40), from Drashti's design rules (docs/design.md §2): text at
 * 4.5:1 or more on every surface, every fill with its text, control edges at 3:1 where controls sit, the
 * design lab's stronger aims (secondary words at 7:1; the words on panels at least 10:1, aiming at 10–13:1, since
 * the owner's Q60-36: 15:1 kept every dark appearance near-black), and the primary kept
 * apart from LIVE, ON AIR and a warning (CIEDE2000, at least 10, for usual colour vision and simulated
 * protanopia, deuteranopia and tritanopia) and from success and danger (at least 7). Ratios are compared
 * unrounded (2.999 fails 3). The built-in appearances are measured by tests/rules/look/colours-and-movement/contrast.test.ts; one a person
 * makes is measured as it is made, and refused when it fails (Session 40).
 *
 * Session 42, the decoration (appearances.ts): the header's words at 4.5:1 on it, and the focus ring, a control's
 * edge and a warning button (by its edge or its fill) at 3:1 there; section headings' words at 4.5:1 on every surface; the second
 * colour at 3:1 wherever it marks something, as it is drawn (the chosen row's edge is drawn at 70%); and the second
 * colour and the headings kept apart from the states as the primary is (the second colour from all but ON AIR,
 * below), so nothing that only marks or decorates can be taken for a state; and
 * LIVE, ON AIR and the network sit in the header on a panel of their own (operator/top-bar/Header.tsx), never on the
 * header's colour, so the states are always read on the surfaces measured above.
 *
 * Session 44, more places for colour: every rule on each zone's own surfaces too (zones.ts: the left column, the
 * middle, the right column and the layer bar); the header's rules at every point of its gradient, and the panels'
 * title strips' as a place where words and controls sit (every text colour at 4.5:1, the focus ring, controls'
 * edges and the chosen tab's underline at 3:1); a lit layer button's words at 4.5:1 on its fill and its dot (LIVE's
 * red) at 3:1 there; and a lit layer button's fill, and an unlit one's edge, kept apart from the states, so a
 * layer button's own colour is never taken for LIVE.
 *
 * Session 60, comfortable appearances (the owner's Q60-36, Q1 A): LIVE's frame and lit dots are measured in
 * `live-edge` (a lighter red on the lifted dark surfaces, LIVE's own red elsewhere), kept 10 from everything that
 * acts, marks or decorates as LIVE's own is; the LIVE label stays white on `live`.
 *
 * alpha.28, Signature 3 (the owner: kumkum red = on the screens now, bhagwa = next, kesar = needs a look): the
 * signals kept apart from each other, not only from what acts. LIVE (and its frame), ON AIR, what goes next and a
 * warning, every two at least 10 for everyone; until alpha.28 nothing compared them, and the light appearances'
 * amber warning was 3.7 from LIVE's red for a person without working green cones. What goes next marks at 3:1 on
 * every surface (`next`), its words read at 4.5:1 everywhere words do (`next-fg`) and on its fill (`next-wash`).
 *
 * alpha.28, Signature 3's brand (brand.ts): the throne's gold on the ticks (the chosen playlist, the open tool, the
 * chosen wallpaper) is a mark, at 3:1 on every surface it can sit on, and never a signal: kept 10 from LIVE, its
 * frame, what goes next and a warning, as they are kept from each other.
 */

/** The brand's gold on the ticks (brand.ts): worked out from an appearance's own colours, not one of its tokens. */
export type BrandToken = 'brand-gold';

type Colour = ColourToken | DecorationToken | BrandToken | 'white' | 'black';

export interface ContrastRule {
  what: string;
  fg: Colour;
  bg: Colour;
  /** Drawn see-through: `fg` at this alpha over `under` (or over `bg`). */
  alpha?: number;
  under?: Colour;
  /** A control seen by its fill or its edge (WCAG 1.4.11): `fg` or this, whichever stands out more. */
  or?: Colour;
  /** The background is a gradient from `bg` to this (Session 44), measured at its worst point. */
  to?: Colour;
  min: number;
  /** Where the rule comes from. */
  source: string;
}

/**
 * The words on panels (the owner's Q60-36, Q1 A): at least 10:1, aiming at 10–13:1, so a dark panel can be a deep
 * tint rather than near-black and a light one soft paper rather than near-white (15:1 until then).
 */
export const WORDS_AIM = { least: 10, most: 13 } as const;

const SURFACES = ['ink', 'panel', 'panel-2', 'panel-3'] as const;
/** Where controls sit: the window, panels, and raised cards and dialogs' fields. */
const CONTROL_SURFACES = ['ink', 'panel', 'panel-2'] as const;
/** Text colours that must read on every surface. */
const TEXT = [
  'fg',
  'muted',
  'faint',
  'accent',
  'danger',
  'warning-fg',
  'success-fg',
  'danger-fg',
  'rec',
  // alpha.28: the NEXT tag's words, and Up next's.
  'next-fg',
] as const;
/** Fills, with the text drawn on them. */
const FILLS: readonly (readonly [Colour, ColourToken])[] = [
  ['white', 'live'],
  ['on-primary', 'primary'],
  ['on-primary', 'primary-hi'],
  ['on-primary', 'primary-lo'],
  ['white', 'onair'],
  ['white', 'danger-strong'],
  ['warning-fg', 'warning-bg'],
  ['success-fg', 'success-bg'],
  ['danger-fg', 'danger-bg'],
  ['fg', 'warning-bg'],
  ['fg', 'danger-bg'],
  // alpha.28: the NEXT row, its tag's words and its own on its bhagwa fill.
  ['next-fg', 'next-wash'],
  ['fg', 'next-wash'],
  // The setup wizard's step numbers, in the window's own colour on the accent.
  ['ink', 'accent'],
];

/**
 * Each Button variant's edge as drawn (ui/buttons/Button.tsx; contrast.test.ts checks the classes say so): the colour
 * of its border, solid, over its own background.
 */
export const BUTTON_EDGES = {
  secondary: 'field',
  strong: 'primary-edge',
  danger: 'danger',
  warning: 'warning',
} as const satisfies Record<string, ColourToken>;

export const CONTRAST_RULES: readonly ContrastRule[] = [
  {
    what: 'words on panels',
    fg: 'fg',
    bg: 'panel',
    min: WORDS_AIM.least,
    source: 'design.md (fg at least 10:1 on panels, aiming at 10–13:1)',
  },
  { what: 'secondary words on panels', fg: 'muted', bg: 'panel', min: 7, source: 'design.md (muted 7:1)' },
  { what: 'secondary words on cards', fg: 'muted', bg: 'panel-2', min: 7, source: 'design.md (muted 7:1)' },
  ...TEXT.flatMap((fg) =>
    SURFACES.map((bg) => ({ what: `${fg} on ${bg}`, fg, bg, min: 4.5, source: 'WCAG 1.4.3' })),
  ),
  ...FILLS.map(([fg, bg]) => ({ what: `${fg} on ${bg}`, fg, bg, min: 4.5, source: 'WCAG 1.4.3 (a fill)' })),
  ...SURFACES.map((bg) => ({
    what: `focus ring vs ${bg}`,
    fg: 'accent' as const,
    bg,
    min: 3,
    source: 'WCAG 1.4.11',
  })),
  ...SURFACES.map((bg) => ({
    what: `control edge vs ${bg}`,
    fg: 'field' as const,
    bg,
    min: 3,
    source: 'WCAG 1.4.11',
  })),
  ...Object.entries(BUTTON_EDGES).flatMap(([variant, edge]) =>
    CONTROL_SURFACES.map((bg) => ({
      what: `${variant} button’s edge vs ${bg}`,
      fg: edge,
      bg,
      min: 3,
      source: 'WCAG 1.4.11 (ui/buttons/Button.tsx)',
    })),
  ),
  {
    what: 'live border vs panel (live row, thumbnail)',
    fg: 'live-edge',
    bg: 'panel',
    min: 3,
    source: 'WCAG 1.4.11',
  },
  {
    what: 'live border vs the black slide inside it',
    fg: 'live-edge',
    bg: 'black',
    min: 3,
    source: 'WCAG 1.4.11',
  },
  { what: 'live (lit clear dot) vs panel-2', fg: 'live-edge', bg: 'panel-2', min: 3, source: 'WCAG 1.4.11' },
  { what: 'warning (Stopped rail) vs panel-2', fg: 'warning', bg: 'panel-2', min: 3, source: 'WCAG 1.4.11' },
  ...SURFACES.map((bg) => ({
    what: `next (the NEXT row’s edge, Up next’s dot) vs ${bg}`,
    fg: 'next' as const,
    bg,
    min: 3,
    source: 'WCAG 1.4.11 (alpha.28, Signature 3)',
  })),
  ...decorationRules(),
];

/** The decoration's rules (Session 42). */
function decorationRules(): ContrastRule[] {
  const header = 'operator/top-bar/Header.tsx';
  return [
    {
      what: 'words on the header',
      fg: 'on-header',
      bg: 'header',
      to: 'header-2',
      min: 4.5,
      source: 'WCAG 1.4.3',
    },
    {
      what: 'the header’s buttons’ words',
      fg: 'on-header-muted',
      bg: 'header',
      to: 'header-2',
      min: 4.5,
      source: 'WCAG 1.4.3',
    },
    {
      what: 'focus ring vs header',
      fg: 'header-ring',
      bg: 'header',
      to: 'header-2',
      min: 3,
      source: 'WCAG 1.4.11',
    },
    {
      what: 'control edge vs header (Screens, What is this?)',
      fg: 'header-field',
      bg: 'header',
      to: 'header-2',
      min: 3,
      source: `WCAG 1.4.11 (${header})`,
    },
    {
      what: 'a warning on the header (the network’s badge when not listening): its edge or its fill',
      fg: 'warning',
      or: 'warning-bg',
      bg: 'header',
      to: 'header-2',
      min: 3,
      source: `WCAG 1.4.11 (${header})`,
    },
    ...SURFACES.map((bg) => ({
      what: `heading on ${bg}`,
      fg: 'heading' as const,
      bg,
      min: 4.5,
      source: 'WCAG 1.4.3 (ui/panels/Panel.tsx)',
    })),
    ...SURFACES.map((bg) => ({
      what: `second (the chosen tab’s underline) vs ${bg}`,
      fg: 'second' as const,
      bg,
      min: 3,
      source: 'WCAG 1.4.11 (ui/panels/Tabs.tsx)',
    })),
    ...(['panel-3', 'panel'] as const).map((bg) => ({
      what: `the chosen row’s edge (second at 70% on panel-3) vs ${bg}`,
      fg: 'second' as const,
      alpha: 0.7,
      under: 'panel-3' as const,
      bg,
      min: 3,
      source: 'WCAG 1.4.11 (ui/lists/ListRow.tsx)',
    })),
    ...stripRules(),
    {
      what: 'words on a lit layer button',
      fg: 'fg',
      bg: 'layer',
      min: 4.5,
      source: 'WCAG 1.4.3 (operator/live/LayerBar.tsx)',
    },
    {
      what: 'a lit layer button’s dot (live) on its fill',
      fg: 'live-edge',
      bg: 'layer',
      min: 3,
      source: 'WCAG 1.4.11 (operator/live/LayerBar.tsx)',
    },
  ];
}

/** The panels' title strips (Session 44): their words, and the controls and marks on them. */
function stripRules(): ContrastRule[] {
  const strip = 'ui/panels/Panel.tsx, the title strips';
  const edges = [...new Set<Colour>(['accent', 'field', 'second', ...Object.values(BUTTON_EDGES)])];
  return [
    ...[...TEXT, 'heading' as const].map((fg) => ({
      what: `${fg} on the title strips`,
      fg,
      bg: 'strip' as const,
      to: 'strip-2' as const,
      min: 4.5,
      source: `WCAG 1.4.3 (${strip})`,
    })),
    ...edges.map((fg) => ({
      what: `${fg === 'accent' ? 'focus ring' : fg === 'second' ? 'the chosen tab’s underline' : `${fg} (a control’s edge)`} vs the title strips`,
      fg,
      bg: 'strip' as const,
      to: 'strip-2' as const,
      min: 3,
      source: `WCAG 1.4.11 (${strip})`,
    })),
  ];
}

/**
 * The signals kept apart from each other (alpha.28, Signature 3): on the screens now (LIVE's red and its frame's),
 * ON AIR, what goes next (bhagwa) and needs a look (kesar), every two at least 10 in every colour vision.
 */
export const SIGNAL_RULES: readonly (readonly [string, ColourToken, ColourToken, number])[] = [
  ['next vs live', 'next', 'live', SIGNAL_MIN],
  ['next vs live-edge', 'next', 'live-edge', SIGNAL_MIN],
  ['next vs onair', 'next', 'onair', SIGNAL_MIN],
  ['warning vs live', 'warning', 'live', SIGNAL_MIN],
  ['warning vs live-edge', 'warning', 'live-edge', SIGNAL_MIN],
  ['warning vs onair', 'warning', 'onair', SIGNAL_MIN],
  ['next vs warning', 'next', 'warning', SIGNAL_MIN],
];

/** Colours that must never be confused: [what, colour, colour, the least CIEDE2000 in any colour vision]. */
export const DISTANCE_RULES: readonly (readonly [
  string,
  ColourToken | DecorationToken | BrandToken,
  ColourToken,
  number,
])[] = [
  ...(['primary', 'primary-hi', 'primary-lo', 'primary-edge'] as const).flatMap((p) =>
    (['live', 'onair', 'warning'] as const).map((s) => [`${p} vs ${s}`, p, s, 10] as const),
  ),
  ['primary vs success', 'primary', 'success', 7],
  ['primary vs danger', 'primary', 'danger', 7],
  // Session 42: what marks, and the headings' words, are never taken for a state either. ON AIR is read only
  // from its own badge (filled, with its words), never from an underline or a row's edge, so the second
  // colour is not measured against it: White's, its focus ring's blue as before Session 42, is 0.6 from it for
  // a person without working green cones.
  ['second vs live', 'second', 'live', 10],
  ['second vs warning', 'second', 'warning', 10],
  ...(['live', 'onair', 'warning'] as const).map((s) => [`heading vs ${s}`, 'heading', s, 10] as const),
  ['second vs success', 'second', 'success', 7],
  ['second vs danger', 'second', 'danger', 7],
  ['heading vs danger', 'heading', 'danger', 7],
  // Session 44: a layer button's own colour is never taken for a state, and an unlit one's edge never for a lit
  // one's (LIVE's red).
  ...(['live', 'onair', 'warning'] as const).map(
    (s) => [`a lit layer button vs ${s}`, 'layer', s, 10] as const,
  ),
  ['an unlit layer button’s edge vs live', 'layer-edge', 'live', 10],
  // Session 60 (Q60-36, Q1 A): LIVE's frame and lit dot, lighter on the comfortable dark surfaces, as LIVE's own.
  ...(
    [
      'primary',
      'primary-hi',
      'primary-lo',
      'primary-edge',
      'second',
      'heading',
      'layer',
      'layer-edge',
    ] as const
  ).map((x) => [`${x} vs live-edge`, x, 'live-edge', 10] as const),
  ...SIGNAL_RULES,
  // alpha.28, Signature 3's brand: the gold ticks never taken for a signal (brand.ts).
  ...(['live', 'live-edge', 'next', 'warning'] as const).map(
    (s) => [`brand-gold vs ${s}`, 'brand-gold', s, SIGNAL_MIN] as const,
  ),
];

export interface Measured {
  what: string;
  /** "fg #f5f5f7 on panel #121215", or the two colours compared. */
  colours: string;
  value: number;
  min: number;
  /** For a distance, the colour vision it is least in. */
  vision?: Vision;
  source: string;
  ok: boolean;
}

/** An appearance's colour by its name (white and black as themselves). */
export function colourOf(a: Appearance, name: Colour): string {
  if (name === 'white') return '#ffffff';
  if (name === 'black') return '#000000';
  if (name === 'brand-gold') return brandGold(a).tick;
  return name in a.colours ? a.colours[name as ColourToken] : a.decoration[name as DecorationToken];
}

/** How many points of a gradient are measured, ends included. */
const GRADIENT_POINTS = 17;

/** A gradient's colours from one end to the other, as a page draws one between two #rrggbb colours (in sRGB). */
export function gradientPoints(from: string, to: string, n = GRADIENT_POINTS): string[] {
  if (from === to) return [from];
  const rgb = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
  const [x, y] = [rgb(from), rgb(to)];
  return Array.from({ length: n }, (_, i) => {
    const t = i / (n - 1);
    return `#${x
      .map((v, k) =>
        Math.round(v + ((y[k] ?? v) - v) * t)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')}`;
  });
}

/** One rule on one appearance: at the worst point of its background when that is a gradient. */
function measureRule(a: Appearance, r: ContrastRule): Measured {
  const ends = colourOf(a, r.bg);
  const backgrounds = r.to === undefined ? [ends] : gradientPoints(ends, colourOf(a, r.to));
  let worst: { value: number; text: string } | null = null;
  for (const bg of backgrounds) {
    const solid = colourOf(a, r.fg);
    const drawn = r.alpha === undefined ? solid : over(solid, r.alpha, colourOf(a, r.under ?? r.bg));
    const other = r.or === undefined ? null : colourOf(a, r.or);
    const fg = other !== null && contrastRatio(other, bg) > contrastRatio(drawn, bg) ? other : drawn;
    const value = contrastRatio(fg, bg);
    const name = fg === other ? (r.or ?? r.fg) : r.fg;
    const where = r.to === undefined ? `${r.bg} ${bg}` : `${r.bg}–${r.to} at ${bg}`;
    if (worst === null || value < worst.value)
      worst = {
        value,
        text: `${name} ${fg}${r.alpha === undefined ? '' : ` (${solid} at ${String(r.alpha * 100)}%)`} on ${where}`,
      };
  }
  const value = worst?.value ?? 0;
  return {
    what: r.what,
    colours: worst?.text ?? '',
    value,
    min: r.min,
    source: r.source,
    ok: value >= r.min,
  };
}

/** An appearance as it is drawn inside one of its zones: the zone's surfaces over its own (Session 44). */
export function inZone(a: Appearance, zone: Zone): Appearance {
  return { ...a, colours: { ...a.colours, ...a.zones[zone] } };
}

const ZONED = new Set<string>(ZONE_TOKENS);
/** Whether a rule measures a colour a zone changes. */
const zoned = (r: ContrastRule) => [r.fg, r.bg, r.or, r.under].some((c) => c !== undefined && ZONED.has(c));
/** Whether a zone is drawn in surfaces of its own. */
const tinted = (a: Appearance, zone: Zone) => ZONE_TOKENS.some((t) => a.zones[zone][t] !== a.colours[t]);

/**
 * Every contrast rule, measured on one appearance; and, for each zone in colours of its own, every rule that
 * measures a colour the zone changes, there ("…, in the left column").
 */
export function measureContrast(a: Appearance): Measured[] {
  const rows = CONTRAST_RULES.map((r) => measureRule(a, r));
  for (const zone of ZONES) {
    if (!tinted(a, zone)) continue;
    const z = inZone(a, zone);
    for (const r of CONTRAST_RULES.filter(zoned))
      rows.push({ ...measureRule(z, r), what: `${r.what}, in ${ZONE_NAMES[zone]}` });
  }
  return rows;
}

/** Every distance rule, measured on one appearance: the least of the four colour visions. */
export function measureDistances(a: Appearance): Measured[] {
  return DISTANCE_RULES.map(([what, x, y, min]) => {
    const each = VISIONS.map((v) => deltaE00(colourOf(a, x), a.colours[y], v));
    const value = Math.min(...each);
    return {
      what,
      colours: `${x} ${colourOf(a, x)} and ${y} ${a.colours[y]}`,
      value,
      min,
      vision: VISIONS[each.indexOf(value)] ?? 'usual',
      source: 'CIEDE2000, usual and simulated colour vision (Machado 2009)',
      ok: value >= min,
    };
  });
}

const MAIN_RULES = DISTANCE_RULES.filter(([, paint]) => paint.startsWith('primary'));
/** The main colour's distance rules alone, stopping at the first it fails: asked first of each of many colours tried. */
export const mainStandsApart = (c: Appearance['colours']): boolean =>
  MAIN_RULES.every(([, paint, state, min]) =>
    VISIONS.every((v) => deltaE00(c[paint as ColourToken], c[state], v) >= min),
  );

/** What an appearance fails, in a line each ("muted on panel: 4.31, at least 7"); empty when it meets them all. */
export function appearanceProblems(a: Appearance): string[] {
  const cut = (v: number, places: number) => (Math.floor(v * 10 ** places) / 10 ** places).toFixed(places);
  return [
    ...[...measureContrast(a), ...measureBrand(a)]
      .filter((m) => !m.ok)
      .map((m) => `${m.what}: ${cut(m.value, 2)}:1, at least ${String(m.min)}:1`),
    ...measureDistances(a)
      .filter((m) => !m.ok)
      .map((m) => `${m.what}: ${cut(m.value, 1)} (${m.vision ?? 'usual'}), at least ${String(m.min)}`),
  ];
}

/**
 * The brand's gold ticks (alpha.28, Signature 3; brand.ts): at 3:1 on every surface they can sit on, the window's own
 * and each zone's (a tick is a mark: WCAG 1.4.11).
 */
export function measureBrand(a: Appearance): Measured[] {
  const tick = brandGold(a).tick;
  return goldGrounds(a).map((ground) => {
    const value = contrastRatio(tick, ground);
    return {
      what: `the brand’s gold tick vs ${ground}`,
      colours: `brand-gold ${tick} on ${ground}`,
      value,
      min: 3,
      source: 'WCAG 1.4.11 (alpha.28, Signature 3: the chosen playlist, the open tool, the chosen wallpaper)',
      ok: value >= 3,
    };
  });
}

/*
 * More than one colour (Session 42): what one a person makes has in the decoration's places. A header colour of its own,
 * apart from its panels and window (CIEDE2000 10 at least) and a colour, not a grey (OKLCH chroma 0.04 at least);
 * headings in a colour (chroma 0.05); and surfaces that carry its hue: the window's chroma 0.018 at least, and a dark
 * appearance's panels 0.03.
 */
export const COLOURFUL = { apart: 10, header: 0.04, heading: 0.05, window: 0.018, darkPanels: 0.03 } as const;

/** What an appearance lacks to be more than one colour, in a line each; empty when it has it all. */
export function decorationLacks(a: Appearance): string[] {
  const d = a.decoration;
  const c = a.colours;
  const chroma = (hex: string) => hexToOklch(hex).c;
  const lacks: string[] = [];
  if (Math.min(deltaE00(d.header, c.panel), deltaE00(d.header, c.ink)) < COLOURFUL.apart)
    lacks.push('a header colour apart from its panels and window');
  if (chroma(d.header) < COLOURFUL.header) lacks.push('a header in a colour, not a grey');
  if (chroma(d.heading) < COLOURFUL.heading) lacks.push('headings in a colour');
  if (chroma(c.ink) < COLOURFUL.window) lacks.push('a window that carries its hue');
  if (a.base === 'dark' && Math.min(chroma(c.panel), chroma(c['panel-2'])) < COLOURFUL.darkPanels)
    lacks.push('panels that carry its hue');
  return lacks;
}
