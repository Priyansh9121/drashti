import type { Tints, ZoneColours, Zones } from './zones';
import { plainZones } from './zones';
import { PROFESSIONAL_APPEARANCES } from './professional';
import { COMBOS } from './combos';
import { AMBER_FALLBACK, type Recoloured } from './signals';
import type { ArrangementId } from './arrangements';

/*
 * Drashti's appearances (Sessions 39–40): the look of its own windows, chosen in the app (View › Appearance)
 * and kept per computer, outside the library. An appearance is a complete set of the interface's colour tokens,
 * over the same names as app.css's @theme, so no component changes for one; its shadows' tints follow from its
 * base and its primary and live colours (vars.ts). Every one meets every rule (rules.ts, measured by
 * src/main/contrast.test.ts). The audience screens, the stream's page, the stage display and the phone pages
 * never take one (body.output keeps its own, and body.web is Black, fixed since Session 41: app.css).
 *
 * The states keep their meaning in every appearance: LIVE is always red with its label, ON AIR violet, REC a
 * red dot, a warning kesar yellow, success green, danger red, and the slide editor's guide and selection the same
 * on any slide. Each appearance may tune their shades so they meet the rules on its own surfaces.
 *
 * alpha.28, Signature 3 (the owner: "mahant swami colours", measured from resources/opening/default.jpg): three
 * signals, each with one meaning. Kumkum red is on the screens now (LIVE), bhagwa is what goes next (`next`), and
 * kesar yellow needs a look (`warning`, amber until alpha.28). Every two are kept 10 apart for everyone
 * (rules.ts). In the light appearances the hue of a signal that cannot be a 3:1 mark there lives in its fill
 * (`warning-bg`, `next-wash`), with dark shades of it for its marks and words.
 */

/** Every colour an appearance sets: the @theme's --color-* names. */
export const COLOUR_TOKENS = [
  'ink',
  'panel',
  'panel-2',
  'panel-3',
  'line',
  'line-strong',
  'field',
  'fg',
  'muted',
  'faint',
  'accent',
  'primary-hi',
  'primary',
  'primary-lo',
  'on-primary',
  'primary-edge',
  'live',
  /*
   * LIVE's frame and lit dot (the owner's Q60-36, Q1 A): LIVE's own red where it reads at 3:1 (Black, the light
   * appearances, one's own), a lighter red on the comfortable dark surfaces, where LIVE's own reads 2.4:1. The
   * LIVE label is always `live` with white words.
   */
  'live-edge',
  /*
   * What goes next (alpha.28, Signature 3): bhagwa. `next` marks (the NEXT row's edge, Up next's dot) at 3:1,
   * `next-fg` is its words at 4.5:1, and `next-wash` the NEXT row's fill.
   */
  'next',
  'next-fg',
  'next-wash',
  'warning',
  'warning-bg',
  'warning-fg',
  'success',
  'success-bg',
  'success-fg',
  'danger',
  'danger-strong',
  'danger-bg',
  'danger-fg',
  'onair',
  'rec',
  'guide',
  'selection',
] as const;
export type ColourToken = (typeof COLOUR_TOKENS)[number];
export type Colours = Readonly<Record<ColourToken, string>>;

/*
 * The decoration (Session 42): the colours that make an appearance more than one colour, in places that mark
 * and decorate but never act or tell a state. Each is a --color-* custom property too (vars.ts), so components
 * take them with no code per appearance; they are kept apart from `Colours` because the audience screens and
 * the phone pages never draw them (app.css's body.output and body.web set the colours above, and these only
 * appear in the operator's own windows).
 */
export const DECORATION_TOKENS = [
  /** The operator window's top bar (and Simple Mode's). */
  'header',
  /** The name on it. */
  'on-header',
  /** The words of the buttons on it. */
  'on-header-muted',
  /** The keyboard's place on it (the focus ring), where the window's own would not show. */
  'header-ring',
  /** The edges of the controls on it (Screens, What is this?). */
  'header-field',
  /** Things that mark without acting: the chosen tab's underline, the chosen row's edge. */
  'second',
  /** The words of section headings. */
  'heading',
  /*
   * Session 44, more places for colour: the header's far end (the header is a gradient from its colour to this,
   * left to right, and flat when they are the same); the panels' title strips (a gradient from `strip` to
   * `strip-2`, not drawn where both are the panel's own, as in Black and White); and the layer buttons (a lit
   * one's fill, and an unlit one's edge). Gradients only where nothing acts and nothing tells a state, never
   * moving (docs/design.md §5).
   */
  'header-2',
  'strip',
  'strip-2',
  'layer',
  'layer-edge',
] as const;
export type DecorationToken = (typeof DECORATION_TOKENS)[number];

/** The most colours a band has. */
export const BAND_MAX = 5;

export type Decoration = Readonly<Record<DecorationToken, string>> & {
  /**
   * The old appearances' sign: 2 to 5 colours, drawn as a thin strip under the header until alpha.31. Nothing draws
   * them now (the bar's line is its metal's); an old appearance's hues are still measured with them (rules.ts).
   */
  readonly band: readonly string[];
};

/** Dark (light words on dark surfaces) or light: the native parts (menus, scroll bars, pickers) follow it. */
export type AppearanceBase = 'dark' | 'light';

/**
 * The families the Appearance window shows the built-in appearances in (Session 60, the owner's Q60-36), in its
 * order; one a person makes is in "Your own".
 */
export const APPEARANCE_FAMILIES = [
  'Plain',
  'Colour combos',
  'Flags',
  'Dusk',
  'Festivals',
  'Nature',
  'Jewels',
  'Crafts and textiles',
  'Mandir materials',
  'Show tools',
] as const;
export type AppearanceFamily = (typeof APPEARANCE_FAMILIES)[number];
export const OWN_FAMILY = 'Your own';
/** White's and Black's colour combos (alpha.28, combos.ts): their own colours on White's or Black's own ground. */
export const COMBO_FAMILY: AppearanceFamily = 'Colour combos';

/*
 * A live appearance's moving touch (Session 60, the owner's Q60-36 (3) and his motion safety rule): only in the
 * header, never LIVE, the show's controls, rows or words, never the screens in the hall, the stream, nodes or phones.
 * The header's colours drift slowly between their ends, or a gentle touch of the family's: a glow, petals, colour
 * puffs, rain lines, kites, clouds.
 */
export const MOTION_KINDS = [
  'drift',
  'shimmer',
  'sparkle',
  'glint',
  'glow',
  'petals',
  'puffs',
  'rain',
  'kites',
  'clouds',
  'light',
  'blaze',
  'sweep',
] as const;
export type MotionKind = (typeof MOTION_KINDS)[number];
/** What draws over the header. The old band's own (shimmer, sparkle, glint) are drawn nowhere since alpha.31. */
export const HEADER_MOTIONS: readonly MotionKind[] = [
  'drift',
  'glow',
  'petals',
  'puffs',
  'rain',
  'kites',
  'clouds',
  'sweep',
];

export interface LookMoving {
  /** What moves, in words (the Appearance window says it). */
  readonly words: string;
  readonly kinds: readonly MotionKind[];
  /**
   * The colour a touch over the header draws in (a drift's far end, a glow, petals, puffs, rain, kites, clouds):
   * the header's words and controls are measured on it as on the header itself (rules.ts), so nothing moving ever
   * takes a word below its contrast.
   */
  readonly touch?: string;
}

export interface Appearance {
  /** "black", "white", … for the built-in ones; "own-…" for one a person made (Session 40). */
  readonly id: string;
  /** Its name, as the menu and the Appearance window show it. */
  readonly name: string;
  readonly base: AppearanceBase;
  readonly colours: Colours;
  readonly decoration: Decoration;
  /** The window's zones (Session 44, zones.ts): the left column, the middle, the right column, the layer bar. */
  readonly zones: Zones;
  /** A built-in one's family (Session 60); one a person makes has none (it is in "Your own"). */
  readonly family?: string;
  /** Curated catalogue cores are displayed first without changing their actual numeric family. */
  readonly displayGroup?: 'Default';
  /** Exact curated source for previews; custom/legacy appearances retain their original model. */
  readonly combination?: {
    readonly arrangement: ArrangementId;
    readonly tokens: Readonly<Record<string, string>>;
  };
  /** A live one's moving touch (Session 60); a still one has none. */
  readonly moving?: LookMoving;
  /**
   * A colourful built-in one's zones as OKLCH hue and chroma (Session 44, zones.ts): its `zones` are zonesOf(its
   * colours, these), written out so a window works nothing out as it opens (contrast.test.ts checks they still are).
   */
  readonly tints?: Tints;
}

/** The family an appearance is shown in. */
/**
 * A catalogue's family in words, as the window's headings, its search and View › Appearance show it (D092): applied
 * here, where it is shown, so an Appearance keeps its catalogue's own family (combinationAppearance, the slug). Most
 * catalogues name their families in words ("Deep night"); nine give some as slugs ("deep-night", "mono-accent"),
 * Night's for its ninety sets, which the window drew as they were. A slug's hyphens become spaces and its first letter
 * a capital, so it reads as the others do; a family already in words is kept as written. The catalogue's own bytes
 * (and their checker receipts) are unchanged.
 */
export const familyWords = (family: string): string =>
  /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/u.test(family)
    ? `${family.charAt(0).toUpperCase()}${family.slice(1).replaceAll('-', ' ')}`
    : family;

export const familyOf = (a: Appearance): string =>
  a.displayGroup ?? (a.family === undefined ? OWN_FAMILY : familyWords(a.family));

/**
 * Drawn on Black's or White's own ground: Black, White and their colour combos (alpha.28, combos.ts). Their window,
 * panels, zones, words and states are their base's exactly (no tinted zones, no band), so rows, hovers and presses
 * paint as Black's and White's do, and they are measured as Black and White are.
 */
export const onOwnGround = (a: Appearance): boolean => OWN_GROUND.has(a.id);
const OWN_GROUND: ReadonlySet<string> = /* @__PURE__ */ (() =>
  new Set(['black', 'white', ...COMBOS.map((a) => a.id)]))();

/**
 * The decoration of an appearance with no colours of its own there (Black and White): exactly what the window
 * drew before Session 42. The header is a panel, its name in the words' colour and its buttons in the secondary
 * words', with the window's focus ring and controls' edges; the marks are the focus ring's colour; headings are secondary words; and
 * there is no band.
 */
export const plainDecoration = (c: Colours): Decoration => ({
  header: c.panel,
  'on-header': c.fg,
  'on-header-muted': c.muted,
  'header-ring': c.accent,
  'header-field': c.field,
  second: c.accent,
  heading: c.muted,
  'header-2': c.panel,
  strip: c.panel,
  'strip-2': c.panel,
  layer: c['panel-2'],
  'layer-edge': c.line,
  band: [],
});

/** Follow the computer (the default): the dark or the light default, as macOS or Windows is set, changing when it changes. */
export const FOLLOW = 'follow';

/**
 * How the operator window moves (Session 40): Calm (Rising, Session 26g), Lively (more, never on a show
 * control), or Off. Reduced motion on the computer is Off, whatever is chosen.
 */
export type InterfaceMotion = 'calm' | 'lively' | 'off';
export const INTERFACE_MOTIONS: readonly InterfaceMotion[] = ['calm', 'lively', 'off'];

/**
 * The Layout (alpha.28 UI pass, the owner's "all different layouts put in drashti. we put layout selection as well"):
 * how Drashti's own windows are drawn, in every appearance. Saral (simple, calm and warm) is the first choice; Ek
 * (open, with floating panels) and Rekha (ruled and precise) are the others. Only styles follow it (<html data-layout>,
 * styles/layouts.css): no part of Drashti works differently, and the screens in the hall and the phones never change.
 */
export type Layout = 'saral' | 'ek' | 'rekha';
export const LAYOUTS: readonly Layout[] = ['saral', 'ek', 'rekha'];
export const DEFAULT_LAYOUT: Layout = 'saral';

/** What a window draws in now: the appearance shown, its custom properties (vars.ts) and the motion. */
export interface AppearanceNow {
  id: string;
  base: AppearanceBase;
  vars: Readonly<Record<string, string>>;
  motion: InterfaceMotion;
  /** Moving: On or Off (Session 60, the owner's safety rule), as chosen in the Appearance window. */
  moving: boolean;
  /** The shown appearance's moving touch, or none for a still one (Session 60). */
  look: readonly MotionKind[];
  /** This computer has four logical cores or fewer (Session 60, the owner's Q60-45): motion pauses while it streams or records. */
  slow: boolean;
  /**
   * Whether Chromium draws with a graphics chip (Session 60): unknown until its GPU process has said, so a live look
   * never moves before it is known (no chip: it never moves).
   */
  chip: 'unknown' | 'yes' | 'no';
  /** Native own-window visibility, independent of the page API; omitted from global settings snapshots. */
  windowVisible?: boolean;
  /**
   * Whether Drashti's operator window uses Depth's column structure. Every appearance keeps its own palette;
   * outputs keep their fixed drawing.
   */
  depth: boolean;
  /** The Layout (alpha.28 UI pass): Saral, Ek or Rekha, said on <html> as data-layout. */
  layout: Layout;
  /** Additive own-window grid metadata; the density Layout is unchanged. */
  arrangement?: ArrangementId;
}

/** One a person made (Session 40): kept as its name, base and accent; the rest is worked out (derive.ts). */
export interface OwnAppearance {
  /** "own-" and a random part, made once. */
  id: string;
  name: string;
  base: AppearanceBase;
  /** The next thing to do's colour, "#rrggbb", as chosen. */
  accent: string;
  /**
   * A second colour of one's own (Session 42), "#rrggbb", for what marks and the headings; without one it is
   * worked out from the accent (derive.ts).
   */
  second?: string;
}

/** The Appearance window's view: every appearance, what is chosen and what that shows now. */
export interface AppearanceView {
  /** FOLLOW, or an appearance's id. */
  choice: string;
  /** The appearance shown now (Follow the computer's: Black or White). */
  shown: string;
  list: readonly Appearance[];
  /** This computer's own, as kept (their ids are in `list` too). */
  own: readonly OwnAppearance[];
  motion: InterfaceMotion;
  /** The Layout (alpha.28 UI pass). */
  layout: Layout;
  arrangement?: ArrangementId;
  /** Moving: On or Off (Session 60). */
  moving: boolean;
  /** The appearances starred on this computer, in the order they were starred (Session 60). */
  favourites: readonly string[];
}

/**
 * The editor's marks, seen against any slide: the same in every appearance. A guide line is a blue deep enough that it, or
 * its white edge (boxes/guide-line.ts), is 3:1 on every slide.
 */
export const EDITOR = { guide: '#17409f', selection: '#2563eb' } as const;

/** The states on dark surfaces: Drashti's as they always were. */
export const DARK_STATES = {
  live: '#d42a31',
  'live-edge': '#d42a31',
  next: '#f9901f',
  'next-fg': '#f9901f',
  'next-wash': '#34190a',
  warning: '#f6d26f',
  'warning-bg': '#3a2c08',
  'warning-fg': '#ffe39a',
  success: '#4cc26a',
  'success-bg': '#0f2b18',
  'success-fg': '#9be8b0',
  danger: '#ff7b7b',
  'danger-strong': '#c4262e',
  'danger-bg': '#3a1214',
  'danger-fg': '#ffb4b4',
  onair: '#7c3aed',
  rec: '#ff5a5a',
  ...EDITOR,
} as const;

/**
 * The states on the comfortable dark surfaces (Session 60, the owner's Q60-36): Drashti's dark ones, with LIVE's frame and
 * lit dots in a lighter red (`live-edge`, Q1 A), where LIVE's own would read 2.4:1. Each appearance lifts the
 * shades of its words (REC, danger and the rest) as far as its own surfaces need.
 */
export const COMFORT_DARK_STATES = {
  ...DARK_STATES,
  'live-edge': '#ff5a60',
} as const;

/** The states on light surfaces: the same meanings, in shades that read on them. */
export const LIGHT_STATES = {
  live: '#d42a31',
  'live-edge': '#d42a31',
  next: '#df7212',
  'next-fg': '#a34b0b',
  'next-wash': '#fdeee3',
  warning: '#523900',
  'warning-bg': '#f7d56b',
  'warning-fg': '#3d2a00',
  success: '#15803d',
  'success-bg': '#dcf5e3',
  'success-fg': '#14532d',
  danger: '#b91c1c',
  'danger-strong': '#b91c1c',
  'danger-bg': '#fde4e4',
  'danger-fg': '#7f1d1d',
  onair: '#6d28d9',
  rec: '#b42020',
  ...EDITOR,
} as const;

/**
 * The light families' signals under option A (alpha.28, P12): on soft paper a bhagwa or kesar mark at 3:1 is dark,
 * so the marks are dark shades of their hues and the fills carry the hues. One's own light appearance takes them
 * too (derive.ts): its palest panels need a darker next than LIGHT_STATES's. So does White on its cream.
 */
export const LIGHT_FAMILY_SIGNALS = {
  next: '#7a3100',
  'next-fg': '#9e4600',
  'next-wash': '#fdeee3',
  warning: '#342300',
  'warning-bg': '#f7d56b',
  'warning-fg': '#3d2a00',
} as const;

/** The light appearances' amber warning until alpha.28 (LIGHT_STATES's then). */
const LIGHT_AMBER = { warning: '#b45309', 'warning-bg': '#fdf0d5', 'warning-fg': '#713f12' } as const;

/**
 * Option A's six re-coloured looks as they were until alpha.28 (signals.ts RECOLOURED): their amber warning, and
 * the heading, second colour or top bar each re-colour moved. A look the owner turns down (AMBER_FALLBACK) keeps it.
 */
export const AMBER_BEFORE: Readonly<
  Record<Recoloured, { colours: Partial<Colours>; decoration: Partial<Decoration> }>
> = {
  annakut: { colours: LIGHT_AMBER, decoration: { second: '#3e2e00', heading: '#571b01' } },
  'guru-purnima': { colours: { ...LIGHT_AMBER, warning: '#752900' }, decoration: { 'header-2': '#eb870e' } },
  gulmohar: { colours: { ...LIGHT_AMBER, warning: '#752900' }, decoration: { second: '#351b00' } },
  champa: { colours: { ...LIGHT_AMBER, warning: '#a84b00' }, decoration: {} },
  moti: { colours: { ...LIGHT_AMBER, warning: '#843300' }, decoration: {} },
  'gold-leaf': {
    colours: { ...LIGHT_AMBER, warning: '#813100' },
    decoration: { second: '#172800', heading: '#1f2000' },
  },
};

/** A built-in look, or, if the owner turned its re-colour down, the look as it was until alpha.28. */
export function withAmberFallback(a: Appearance, fallback: ReadonlySet<string> = AMBER_FALLBACK): Appearance {
  const before = fallback.has(a.id) ? AMBER_BEFORE[a.id as Recoloured] : undefined;
  if (before === undefined) return a;
  return {
    ...a,
    colours: { ...a.colours, ...before.colours },
    decoration: { ...a.decoration, ...before.decoration },
  };
}

const BLACK_COLOURS: Colours = {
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
};
/**
 * Black: near-black and neutral, with nothing coloured but the states; the next thing to do is the one white
 * button, the clearest thing there can be on black. Its neutrals since alpha.28 are Signature 3's maroon-black (the
 * owner's P12, "mahant swami colours": sig-swami.css's panel #190f12, its ground, raised and pressed, its lines and
 * words); before, the same steps in a plain grey-black (#121215; Q60-36).
 */
export const BLACK: Appearance = {
  id: 'black',
  name: 'Black',
  base: 'dark',
  family: 'Plain',
  colours: BLACK_COLOURS,
  decoration: plainDecoration(BLACK_COLOURS),
  zones: plainZones(BLACK_COLOURS),
};

const WHITE_COLOURS: Colours = {
  ink: '#f3eee3',
  panel: '#f3eee3',
  'panel-2': '#f3eee3',
  'panel-3': '#f3eee3',
  line: '#848077',
  'line-strong': '#6a665d',
  field: '#747067',
  fg: '#34312a',
  muted: '#413e38',
  faint: '#55524b',
  accent: '#1b47c9',
  'primary-hi': '#24252a',
  primary: '#1c1d22',
  'primary-lo': '#121317',
  'on-primary': '#ffffff',
  'primary-edge': '#24252a',
  ...LIGHT_STATES,
  ...LIGHT_FAMILY_SIGNALS,
  // Read at 4.5:1 on Depth's section pills too (look-depth.css: the cream under 6-14% of its words, down to #d8d4c9).
  danger: '#b41b1b',
  'danger-strong': '#b41b1b',
  rec: '#b12020',
};
/**
 * White: one ground for the window and every panel, crisp edges and dark words (QA25-LIVELOOKS-1). Since alpha.28 that
 * ground is a light cream, #f3eee3: the owner's option C, "lighter than now, but still clearly cream" (12 Dec, between
 * his banner's cream #e8e0cc, not white on a whole screen, and the warm white #fbf8f1: "this is tooo white";
 * Signature 3's rose-ivory #fdf9f9 before them, pure #FFFFFF before that). Its edges and words are the steps they were
 * on the rose-ivory, each at the same contrast on the cream, in its own hue (OKLCH chroma about 0.013, hue 87). On it
 * LIGHT_STATES's bhagwa is 2.8:1, so White takes the paper looks' signals (LIGHT_FAMILY_SIGNALS: the dark bhagwa, and
 * the darker kesar that keeps 10 from it), as Sandalwood and the rest do. Its danger and REC are its own a hair darker
 * (#b91c1c, #b42020), so they read at 4.5:1 on Depth's pressed pill as well. One ground still.
 */
export const WHITE: Appearance = {
  id: 'white',
  name: 'White',
  base: 'light',
  family: 'Plain',
  colours: WHITE_COLOURS,
  decoration: plainDecoration(WHITE_COLOURS),
  zones: plainZones(WHITE_COLOURS),
};

/** A zone's colours, in the order of ZONE_TOKENS: window, panel, raised, pressed, divider, strong divider, edge. */
const zone = (
  ink: string,
  panel: string,
  panel2: string,
  panel3: string,
  line: string,
  lineStrong: string,
  field: string,
): ZoneColours => ({
  ink,
  panel,
  'panel-2': panel2,
  'panel-3': panel3,
  line,
  'line-strong': lineStrong,
  field,
});

/*
 * The colourful appearances (Session 40, more colourful in Sessions 42 and 44), comfort-tuned in Session 60
 * (the owner's Q60-30 and Q60-36): every surface a deep tint (dark, 3–4.5 % luminance) or soft paper (light,
 * 76–85 %) rather than near-black or near-white, the words at 10–13:1, and every two of a base clearly apart
 * (src/main/contrast.test.ts). Made from a design per appearance (its subject's own colours; ideas from the
 * licensed design skills and the palettes of ui-ux-pro-max-skill's colors.csv, colours only, nothing copied) by
 * x48's maker, which moves only lightness and, within a design's range, hue and chroma, until every rule in
 * rules.ts holds.
 */

/** The built-in appearances, in the menu’s order (after Follow the computer): each one whole in its own entry. */
// Catalogue construction only allocates local data. Keep it removable from pages
// that use the approved Console or the two base token sets, not this legacy list.
const AS_WRITTEN: readonly Appearance[] = /* @__PURE__ */ ((): readonly Appearance[] => [
  BLACK,
  WHITE,
  // The colour combos (alpha.28): White's and Black's own colour combinations, after them.
  ...COMBOS,
  /**
   * Dhaja (Flags): the mandir flag's red and white stripes and the logo's gold, colours only; red kept in the
   * header and the band, so Next is white. Dark, at the twilight level.
   */
  {
    id: 'dhaja',
    name: 'Dhaja',
    base: 'dark',
    family: 'Flags',
    colours: {
      ink: '#4a2d30',
      panel: '#4f3235',
      'panel-2': '#55373a',
      'panel-3': '#5b3d40',
      line: '#6a4e50',
      'line-strong': '#7e6466',
      field: '#a28d8e',
      fg: '#fdf4f4',
      muted: '#e0d2d2',
      faint: '#c5b1b3',
      accent: '#ffd98a',
      'primary-hi': '#ffffff',
      primary: '#fdf4ec',
      'primary-lo': '#eee5dd',
      'on-primary': '#110f0d',
      'primary-edge': '#ffffff',
      ...COMFORT_DARK_STATES,
      next: '#ee8d00',
      'next-fg': '#ff9a39',
      warning: '#f6c755',
      danger: '#ff9795',
      rec: '#ff9891',
    },
    decoration: {
      header: '#8c1a22',
      'on-header': '#fdf1f1',
      'on-header-muted': '#f0cdca',
      'header-ring': '#fdf1f1',
      'header-field': '#f0cdca',
      second: '#fbfcac',
      heading: '#ffe4a6',
      'header-2': '#7a1238',
      strip: '#5d3440',
      'strip-2': '#5d343e',
      layer: '#3a3d67',
      'layer-edge': '#dfeecb',
      band: ['#d0202b', '#ffffff', '#f2b630', '#ffffff', '#d0202b'],
    },
    zones: {
      left: zone('#4d2b33', '#523038', '#58353d', '#5e3b43', '#6f4b53', '#866068', '#b0888f'),
      middle: zone('#482c3d', '#4e3042', '#533647', '#5a3b4d', '#6b4c5d', '#816173', '#ab899c'),
      right: zone('#3a351c', '#3f3a21', '#453f27', '#4a452c', '#5b553c', '#706a50', '#999377'),
      bar: zone('#4a2e22', '#4f3327', '#54382c', '#5b3e32', '#6c4e41', '#826356', '#ac8b7d'),
    },
    tints: { left: [6, 0.05], middle: [344, 0.05], right: [97, 0.04], bar: [45, 0.045] },
  },
  /**
   * Tiranga (Flags): India's flag colours in the commonly published shades (saffron #FF9933, white, India green
   * #138808, the wheel's navy #000080), colours only. Light, at the paper level.
   */
  {
    id: 'tiranga',
    name: 'Tiranga',
    base: 'light',
    family: 'Flags',
    colours: {
      ink: '#d6e5d3',
      panel: '#e0ebde',
      'panel-2': '#e6f1e4',
      'panel-3': '#d3ddd0',
      line: '#c3cbc0',
      'line-strong': '#a8b0a6',
      field: '#757b74',
      fg: '#222721',
      muted: '#40483e',
      faint: '#515d4f',
      accent: '#1d4ed8',
      'primary-hi': '#ffab61',
      primary: '#ff9933',
      'primary-lo': '#ef8b1d',
      'on-primary': '#190c03',
      'primary-edge': '#6a3600',
      ...LIGHT_STATES,
      next: '#7a3100',
      'next-fg': '#9e4600',
      warning: '#8d7a5b',
    },
    decoration: {
      header: '#000080',
      'on-header': '#ffffff',
      'on-header-muted': '#dfe3ff',
      'header-ring': '#ffffff',
      'header-field': '#dfe3ff',
      second: '#1a2a8c',
      heading: '#13306e',
      'header-2': '#1a1a6e',
      strip: '#fadbc0',
      'strip-2': '#e8e1bb',
      layer: '#bfd9b9',
      'layer-edge': '#2a498e',
      band: ['#ff9933', '#ffffff', '#138808'],
    },
    zones: {
      left: zone('#f1dece', '#f8e5d5', '#feebdb', '#ead7c7', '#d8c6b6', '#bdab9b', '#887668'),
      middle: zone('#d6e5d3', '#ddedda', '#e3f3e0', '#cfdfcc', '#becdba', '#a3b2a0', '#707d6c'),
      right: zone('#dbe1ef', '#e2e9f6', '#e8effc', '#d4dbe8', '#c3c9d6', '#a8aebb', '#747986'),
      bar: zone('#e7e2c7', '#eee9ce', '#f4efd4', '#e0dbc1', '#cecab0', '#b3af96', '#7e7962'),
    },
    tints: { left: [62, 0.03], middle: [140, 0.03], right: [265, 0.02], bar: [98, 0.035] },
  },
  /**
   * Sandhya (Dusk): the evening sky from indigo through rose to gold. Dark, at the night level. Moving: the
   * header’s sunset colours drift slowly.
   */
  {
    id: 'sandhya',
    name: 'Sandhya',
    base: 'dark',
    family: 'Dusk',
    moving: {
      words: 'the header’s sunset colours drift slowly',
      kinds: ['drift'],
      touch: '#902023',
    },
    colours: {
      ink: '#352640',
      panel: '#3b2b47',
      'panel-2': '#40304b',
      'panel-3': '#473754',
      line: '#584963',
      'line-strong': '#6e6078',
      field: '#94899c',
      fg: '#f2eff5',
      muted: '#cfcad4',
      faint: '#b2abb9',
      accent: '#ffc2d6',
      'primary-hi': '#c2c2ff',
      primary: '#b6b5fd',
      'primary-lo': '#a8a7ee',
      'on-primary': '#0e0d1c',
      'primary-edge': '#c2c2ff',
      ...COMFORT_DARK_STATES,
      next: '#e98b00',
      warning: '#f5c252',
      danger: '#ff8584',
      rec: '#ff8882',
    },
    decoration: {
      header: '#8a2052',
      'on-header': '#ffffff',
      'on-header-muted': '#f4d2dd',
      'header-ring': '#ffffff',
      'header-field': '#f4d2dd',
      second: '#b2deff',
      heading: '#ffdcc1',
      'header-2': '#974403',
      strip: '#393254',
      'strip-2': '#532b35',
      layer: '#1e4933',
      'layer-edge': '#ccb797',
      band: ['#3b2a8f', '#7a3fb8', '#e05a8a', '#ff8a5c', '#ffc04d'],
    },
    zones: {
      left: zone('#2d2844', '#332d4a', '#38324f', '#3f3957', '#504a69', '#676181', '#8f89ab'),
      middle: zone('#39243c', '#3f2a42', '#442e47', '#4b364f', '#5d4761', '#755d78', '#9e85a1'),
      right: zone('#3c2438', '#42293e', '#472e43', '#4f354a', '#61465c', '#795c73', '#a2849d'),
      bar: zone('#162e40', '#1b3346', '#20384b', '#274052', '#385165', '#4e687d', '#7591a6'),
    },
    tints: { left: [292, 0.05], middle: [322, 0.05], right: [333, 0.05], bar: [242, 0.045] },
  },
  /**
   * Dusk Slate (Dusk): a calm slate-blue dusk: flat colour, soft words. Dark, at the twilight level. Moving: the
   * header drifts slowly from slate to indigo and back.
   */
  {
    id: 'dusk-slate',
    name: 'Dusk Slate',
    base: 'dark',
    family: 'Dusk',
    moving: {
      words: 'the header drifts slowly from slate to indigo and back',
      kinds: ['drift'],
      touch: '#6f4c7e',
    },
    colours: {
      ink: '#2b3547',
      panel: '#303b4d',
      'panel-2': '#353f52',
      'panel-3': '#3b4559',
      line: '#4c5567',
      'line-strong': '#626b7b',
      field: '#8b929f',
      fg: '#f3f6fd',
      muted: '#d0d6e0',
      faint: '#afb6c5',
      accent: '#a8c4ff',
      'primary-hi': '#aca9f4',
      primary: '#a19ee8',
      'primary-lo': '#9390d9',
      'on-primary': '#0e0d1c',
      'primary-edge': '#aca9f4',
      ...COMFORT_DARK_STATES,
      'next-fg': '#ff9a39',
      danger: '#ff9795',
      rec: '#ff9891',
    },
    decoration: {
      header: '#59548b',
      'on-header': '#ffffff',
      'on-header-muted': '#d6d6f3',
      'header-ring': '#ffffff',
      'header-field': '#d6d6f3',
      second: '#a9aff6',
      heading: '#9db5ec',
      'header-2': '#59548b',
      strip: '#303b4d',
      'strip-2': '#303b4d',
      layer: '#1a4936',
      'layer-edge': '#cdb898',
      band: ['#3e4a8f', '#7b5ea8', '#c9a46a'],
    },
    zones: {
      left: zone('#203743', '#263d49', '#29424d', '#304854', '#405865', '#556e7b', '#7b96a3'),
      middle: zone('#3b3044', '#41364a', '#463a4e', '#4c4054', '#5c5065', '#72667c', '#9a8da4'),
      right: zone('#1b393b', '#213f41', '#254345', '#2b494b', '#3b5a5b', '#517071', '#779899'),
      bar: zone('#442e3a', '#4a3440', '#4e3844', '#553e4b', '#654e5b', '#7b6470', '#a48b98'),
    },
    tints: { left: [230, 0.036], middle: [310, 0.036], right: [199, 0.036], bar: [345, 0.036] },
  },
  /**
   * Dusk Rose (Dusk): a calm rose dusk: flat colour, soft words. Dark, at the twilight level. Moving: the header
   * drifts slowly from rose to plum and back.
   */
  {
    id: 'dusk-rose',
    name: 'Dusk Rose',
    base: 'dark',
    family: 'Dusk',
    moving: {
      words: 'the header drifts slowly from rose to plum and back',
      kinds: ['drift'],
      touch: '#83464d',
    },
    colours: {
      ink: '#492d31',
      panel: '#4e3336',
      'panel-2': '#53383b',
      'panel-3': '#5a3e41',
      line: '#694e51',
      'line-strong': '#7d6568',
      field: '#a08d8f',
      fg: '#fdf4f4',
      muted: '#e0d2d3',
      faint: '#c4b2b4',
      accent: '#a9d4ff',
      'primary-hi': '#8cecc1',
      primary: '#80e0b6',
      'primary-lo': '#71d1a8',
      'on-primary': '#03130c',
      'primary-edge': '#8cecc1',
      ...COMFORT_DARK_STATES,
      'next-fg': '#ff9a39',
      danger: '#ff9997',
      rec: '#ff9891',
    },
    decoration: {
      header: '#7c4765',
      'on-header': '#fffdfe',
      'on-header-muted': '#ebccdc',
      'header-ring': '#fffdfe',
      'header-field': '#ebccdc',
      second: '#67cbe4',
      heading: '#d7b1da',
      'header-2': '#7c4765',
      strip: '#4e3336',
      'strip-2': '#4e3336',
      layer: '#5e372b',
      'layer-edge': '#b7b594',
      band: ['#7a3d63', '#b0607d', '#d9a07e'],
    },
    zones: {
      left: zone('#412f3e', '#473444', '#4c3949', '#523f4f', '#624f60', '#796476', '#a18c9d'),
      middle: zone('#323348', '#36394d', '#3b3d52', '#414459', '#515369', '#676980', '#8e90a9'),
      right: zone('#462f29', '#4c342e', '#513933', '#583f39', '#684f49', '#7f655e', '#a88c84'),
      bar: zone('#293547', '#2e3b4d', '#334052', '#394659', '#485569', '#5e6c80', '#8493a8'),
    },
    tints: { left: [331, 0.036], middle: [280, 0.036], right: [35, 0.036], bar: [258, 0.036] },
  },
  /**
   * Dusk Sage (Dusk): a calm sage-green dusk: flat colour, soft words. Dark, at the night level.
   */
  {
    id: 'dusk-sage',
    name: 'Dusk Sage',
    base: 'dark',
    family: 'Dusk',
    colours: {
      ink: '#1c3120',
      panel: '#213626',
      'panel-2': '#263b2a',
      'panel-3': '#2d4331',
      line: '#405443',
      'line-strong': '#576a5a',
      field: '#829184',
      fg: '#ebf2ec',
      muted: '#c4cfc6',
      faint: '#a4b1a6',
      accent: '#a9d4ff',
      'primary-hi': '#ffffff',
      primary: '#fff4f1',
      'primary-lo': '#f0e5e2',
      'on-primary': '#110f0e',
      'primary-edge': '#ffffff',
      ...COMFORT_DARK_STATES,
      danger: '#ff8786',
      rec: '#ff8882',
    },
    decoration: {
      header: '#006c62',
      'on-header': '#ffffff',
      'on-header-muted': '#c3e8e1',
      'header-ring': '#ffffff',
      'header-field': '#c3e8e1',
      second: '#67cbe4',
      heading: '#f0fec9',
      'header-2': '#006c62',
      strip: '#213626',
      'strip-2': '#213626',
      layer: '#1b474f',
      'layer-edge': '#aeb2f2',
      band: ['#3f6f5a', '#7f9a62', '#c7b27a'],
    },
    zones: {
      left: zone('#262f1c', '#2b3421', '#2f3926', '#37412d', '#48523e', '#5d6953', '#85917b'),
      middle: zone('#332b16', '#38301b', '#3d3520', '#453d28', '#574e38', '#6d644e', '#958d74'),
      right: zone('#143037', '#19353c', '#1e3a41', '#264249', '#37535b', '#4c6a71', '#74939a'),
      bar: zone('#143037', '#19353c', '#1e3a41', '#264249', '#37535b', '#4c6a71', '#74939a'),
    },
    tints: { left: [130, 0.036], middle: [90, 0.036], right: [215, 0.036], bar: [215, 0.036] },
  },
  /**
   * Dusk Indigo (Dusk): a calm indigo dusk: flat colour, soft words. Dark, at the night level. Moving: the header
   * drifts slowly from indigo to violet and back.
   */
  {
    id: 'dusk-indigo',
    name: 'Dusk Indigo',
    base: 'dark',
    family: 'Dusk',
    moving: {
      words: 'the header drifts slowly from indigo to violet and back',
      kinds: ['drift'],
      touch: '#6e3b9b',
    },
    colours: {
      ink: '#30283f',
      panel: '#352e44',
      'panel-2': '#3a334a',
      'panel-3': '#423a51',
      line: '#534b61',
      'line-strong': '#696276',
      field: '#908b9b',
      fg: '#f1eff6',
      muted: '#cdcad5',
      faint: '#b0acbb',
      accent: '#b8c8ff',
      'primary-hi': '#fff5ff',
      primary: '#ffe3fe',
      'primary-lo': '#f0d4ef',
      'on-primary': '#130d13',
      'primary-edge': '#fff5ff',
      ...COMFORT_DARK_STATES,
      warning: '#f9d460',
      danger: '#ff8786',
      rec: '#ff8882',
    },
    decoration: {
      header: '#484aab',
      'on-header': '#f8f9ff',
      'on-header-muted': '#ced3f0',
      'header-ring': '#f8f9ff',
      'header-field': '#ced3f0',
      second: '#9ee49f',
      heading: '#dca6e1',
      'header-2': '#484aab',
      strip: '#352e44',
      'strip-2': '#352e44',
      layer: '#154658',
      'layer-edge': '#f9bd8e',
      band: ['#2e2a6a', '#5a4ab0', '#e8b4c8'],
    },
    zones: {
      left: zone('#2e293d', '#342e43', '#393348', '#403a4f', '#514b61', '#686278', '#918aa2'),
      middle: zone('#392633', '#3f2b38', '#45303e', '#4c3745', '#5e4856', '#755e6d', '#9e8796'),
      right: zone('#1a2e3c', '#203342', '#253847', '#2c404f', '#3d5160', '#526877', '#7a91a1'),
      bar: zone('#14302b', '#1a3631', '#1f3b36', '#26433d', '#38544e', '#4d6b65', '#75948d'),
    },
    tints: { left: [297, 0.036], middle: [340, 0.036], right: [241, 0.036], bar: [180, 0.036] },
  },
  /**
   * Dusk Amber (Dusk): a calm amber dusk: flat colour, soft words. Dark, at the night level.
   */
  {
    id: 'dusk-amber',
    name: 'Dusk Amber',
    base: 'dark',
    family: 'Dusk',
    colours: {
      ink: '#352b11',
      panel: '#3b3016',
      'panel-2': '#40351b',
      'panel-3': '#483c22',
      line: '#584e36',
      'line-strong': '#6e654f',
      field: '#948c7c',
      fg: '#f3f0e8',
      muted: '#d0ccc1',
      faint: '#b4ad9e',
      accent: '#a8d0ff',
      'primary-hi': '#b0f2e6',
      primary: '#a5e6db',
      'primary-lo': '#97d7cc',
      'on-primary': '#051210',
      'primary-edge': '#b0f2e6',
      ...COMFORT_DARK_STATES,
      next: '#f8910e',
      warning: '#fbce5c',
      danger: '#ff8786',
      rec: '#ff8882',
    },
    decoration: {
      header: '#594000',
      'on-header': '#f8f3eb',
      'on-header-muted': '#e1d3b7',
      'header-ring': '#f8f3eb',
      'header-field': '#e1d3b7',
      second: '#fff9a9',
      heading: '#dcd39e',
      'header-2': '#594000',
      strip: '#3b3016',
      'strip-2': '#3b3016',
      layer: '#4e3a53',
      'layer-edge': '#95e0e0',
      band: ['#7a5220', '#c08a3a', '#e8c890'],
    },
    zones: {
      left: zone('#352a17', '#3a301c', '#403420', '#473c28', '#594d39', '#70644f', '#988c75'),
      middle: zone('#3d2624', '#432b29', '#48302e', '#503735', '#624846', '#7b5f5d', '#a48683'),
      right: zone('#252f1c', '#2b3421', '#2f3926', '#36402c', '#48523e', '#5e6954', '#85917a'),
      bar: zone('#123037', '#17353d', '#1c3a42', '#234149', '#35535b', '#4b6a72', '#72939b'),
    },
    tints: { left: [82, 0.036], middle: [25, 0.036], right: [130, 0.036], bar: [215, 0.038] },
  },
  /**
   * Dusk Teal (Dusk): a calm teal dusk: flat colour, soft words. Dark, at the twilight level.
   */
  {
    id: 'dusk-teal',
    name: 'Dusk Teal',
    base: 'dark',
    family: 'Dusk',
    colours: {
      ink: '#183a40',
      panel: '#1e3f45',
      'panel-2': '#23444b',
      'panel-3': '#294a51',
      line: '#3c5a60',
      'line-strong': '#546f74',
      field: '#81969a',
      fg: '#eef8fa',
      muted: '#c9d8db',
      faint: '#a6b9be',
      accent: '#a8d8ff',
      'primary-hi': '#e1f6a6',
      primary: '#d6ea9b',
      'primary-lo': '#c7db8d',
      'on-primary': '#0e1103',
      'primary-edge': '#e1f6a6',
      ...COMFORT_DARK_STATES,
      'next-fg': '#ff9a39',
      warning: '#fae353',
      danger: '#ff9795',
      rec: '#ff9891',
    },
    decoration: {
      header: '#36606d',
      'on-header': '#ffffff',
      'on-header-muted': '#bcdeea',
      'header-ring': '#ffffff',
      'header-field': '#bcdeea',
      second: '#ffc4d1',
      heading: '#b8ffff',
      'header-2': '#36606d',
      strip: '#1e3f45',
      'strip-2': '#1e3f45',
      layer: '#1e4933',
      'layer-edge': '#bfc3aa',
      band: ['#1f5560', '#3a8a8a', '#a8d8c8'],
    },
    zones: {
      left: zone('#1d3940', '#223e45', '#27434a', '#2d4950', '#3d5960', '#526f77', '#79989f'),
      middle: zone('#273647', '#2c3b4c', '#304051', '#364658', '#465668', '#5b6c7f', '#8295a8'),
      right: zone('#2b3927', '#303e2c', '#354331', '#3a4937', '#4a5947', '#5e6f5b', '#869782'),
      bar: zone('#233746', '#283c4b', '#2d4150', '#334756', '#425867', '#586d7d', '#7f96a6'),
    },
    tints: { left: [214, 0.036], middle: [250, 0.036], right: [140, 0.036], bar: [240, 0.036] },
  },
  /**
   * Diwali (Festivals): diyas and rangoli: plum night, marigold, gold and pink. Dark, at the night level. Moving:
   * a diya’s glow breathes at the header’s end; the band shimmers.
   */
  {
    id: 'diwali',
    name: 'Diwali',
    base: 'dark',
    family: 'Festivals',
    moving: {
      words: 'a diya’s glow breathes at the header’s end, and the band shimmers',
      kinds: ['glow', 'shimmer'],
      touch: '#805000',
    },
    colours: {
      ink: '#3e2337',
      panel: '#44293c',
      'panel-2': '#4a2d41',
      'panel-3': '#513549',
      line: '#624759',
      'line-strong': '#775e6f',
      field: '#9b8895',
      fg: '#f5eef3',
      muted: '#d4c9d0',
      faint: '#b8aab3',
      accent: '#d9c4ff',
      'primary-hi': '#ffb12a',
      primary: '#f4a500',
      'primary-lo': '#e29800',
      'on-primary': '#170d02',
      'primary-edge': '#ffb12a',
      ...COMFORT_DARK_STATES,
      warning: '#ffed84',
      danger: '#ff8fb8',
      'danger-fg': '#ffc2d8',
      rec: '#ff8882',
    },
    decoration: {
      header: '#530b49',
      'on-header': '#faf1f8',
      'on-header-muted': '#e7cde1',
      'header-ring': '#faf1f8',
      'header-field': '#e7cde1',
      second: '#e4b6f4',
      heading: '#c5c7f9',
      'header-2': '#532002',
      strip: '#423050',
      'strip-2': '#542b2f',
      layer: '#5d3728',
      'layer-edge': '#e6d8a3',
      band: ['#ff8f1f', '#ffc23d', '#e83e8c', '#ffc23d', '#ff8f1f'],
    },
    zones: {
      left: zone('#3e2334', '#45283a', '#4a2d3f', '#523447', '#644659', '#7b5c6f', '#a58498'),
      middle: zone('#252a46', '#2b304b', '#2f3451', '#373c59', '#474d6b', '#5d6482', '#858cad'),
      right: zone('#432226', '#49282b', '#4e2d30', '#573438', '#6a4548', '#815b5e', '#ac8486'),
      bar: zone('#3b2812', '#422d18', '#47321d', '#4e3a24', '#604b35', '#78614b', '#a18a71'),
    },
    tints: { left: [342, 0.05], middle: [275, 0.05], right: [14, 0.05], bar: [67, 0.045] },
  },
  /**
   * Holi (Festivals): Holi's colours thrown on a clear aqua day. Light, at the paper level. Moving: puffs of
   * colour drift across the header.
   */
  {
    id: 'holi',
    name: 'Holi',
    base: 'light',
    family: 'Festivals',
    moving: {
      words: 'puffs of colour drift across the header',
      kinds: ['puffs'],
      touch: '#c0006e',
    },
    colours: {
      ink: '#bee8f1',
      panel: '#d1ecf3',
      'panel-2': '#d6f3f9',
      'panel-3': '#c3dfe5',
      line: '#b4cdd2',
      'line-strong': '#9cb2b6',
      field: '#6d7c7f',
      fg: '#1f2729',
      muted: '#39484b',
      faint: '#485d61',
      accent: '#1b46a3',
      'primary-hi': '#945476',
      primary: '#894a6c',
      'primary-lo': '#7b3d5f',
      'on-primary': '#ffffff',
      'primary-edge': '#945476',
      ...LIGHT_STATES,
      next: '#7a3100',
      'next-fg': '#9e4600',
      warning: '#352300',
    },
    decoration: {
      header: '#01697d',
      'on-header': '#ffffff',
      'on-header-muted': '#c3e7f1',
      'header-ring': '#ffffff',
      'header-field': '#c3e7f1',
      second: '#3842a3',
      heading: '#a1136f',
      'header-2': '#105894',
      strip: '#e7e1bb',
      'strip-2': '#cae8ca',
      layer: '#e2cbe1',
      'layer-edge': '#a7705f',
      band: ['#e0218a', '#ffd23f', '#2fb344', '#12b5c6', '#ff7a1a'],
    },
    zones: {
      left: zone('#c3e8ef', '#c8eef5', '#cff5fc', '#bce1e8', '#aacfd6', '#91b4bc', '#5c7f86'),
      middle: zone('#f5dbe1', '#fbe1e7', '#ffe9ee', '#eed4da', '#dcc3c8', '#c1a8ad', '#8b7379'),
      right: zone('#efe0bc', '#f6e6c2', '#fcedc8', '#e8d9b5', '#d6c8a4', '#bbad8a', '#867857'),
      bar: zone('#d5e6cb', '#dcedd1', '#e3f3d8', '#cfdfc5', '#bdceb3', '#a3b399', '#6f7d65'),
    },
    tints: { left: [212, 0.04], middle: [2, 0.03], right: [88, 0.05], bar: [133, 0.04] },
  },
  /**
   * Aarti (Festivals): the aarti's lamp: gold, saffron and crimson. Light, at the paper level. Moving: the
   * aarti’s flame glows and breathes at the header’s end.
   */
  {
    id: 'aarti',
    name: 'Aarti',
    base: 'light',
    family: 'Festivals',
    moving: {
      words: 'the aarti’s flame glows and breathes at the header’s end',
      kinds: ['glow'],
      touch: '#845b00',
    },
    colours: {
      ink: '#f2dfbb',
      panel: '#f3e6ce',
      'panel-2': '#f9edd5',
      'panel-3': '#e5d9c1',
      line: '#d3c8b3',
      'line-strong': '#b6ad9b',
      field: '#7f786b',
      fg: '#29261f',
      muted: '#4a453a',
      faint: '#615849',
      accent: '#2f4f8f',
      'primary-hi': '#9b165a',
      primary: '#8f0050',
      'primary-lo': '#7a0044',
      'on-primary': '#ffffff',
      'primary-edge': '#9b165a',
      ...LIGHT_STATES,
      next: '#7a3100',
      'next-fg': '#9e4600',
      warning: '#352300',
    },
    decoration: {
      header: '#805a0c',
      'on-header': '#ffffff',
      'on-header-muted': '#f3e0c6',
      'header-ring': '#ffffff',
      'header-field': '#f3e0c6',
      second: '#580042',
      heading: '#871261',
      'header-2': '#82440d',
      strip: '#e4e2bc',
      'strip-2': '#ffd7d0',
      layer: '#f4c5d6',
      'layer-edge': '#63417b',
      band: ['#b3122e', '#e0a526', '#f26b1d', '#e0a526', '#b3122e'],
    },
    zones: {
      left: zone('#e9e2c4', '#efe8ca', '#f6efd1', '#e2dbbd', '#d1caac', '#b6ae92', '#80785e'),
      middle: zone('#f5dcd4', '#fce2da', '#ffeae3', '#eed5cd', '#ddc4bc', '#c1a9a1', '#8a746d'),
      right: zone('#f2dcdd', '#f9e3e3', '#ffeaea', '#ecd5d6', '#dac4c5', '#bea9aa', '#887474'),
      bar: zone('#dae5cc', '#e0ecd3', '#e7f2da', '#d3dec6', '#c2cdb4', '#a7b29a', '#727c66'),
    },
    tints: { left: [95, 0.04], middle: [38, 0.03], right: [15, 0.025], bar: [127, 0.035] },
  },
  /**
   * Navratri (Festivals): the garba's nine nights: bright chaniya-choli colours on deep plum. Dark, at the dusk
   * level. Moving: the band shimmers like the garba’s lights.
   */
  {
    id: 'navratri',
    name: 'Navratri',
    base: 'dark',
    family: 'Festivals',
    moving: {
      words: 'the band shimmers like the garba’s lights',
      kinds: ['shimmer'],
    },
    colours: {
      ink: '#452738',
      panel: '#4b2d3e',
      'panel-2': '#513243',
      'panel-3': '#58394a',
      line: '#674a59',
      'line-strong': '#7c6170',
      field: '#9f8a95',
      fg: '#f8f1f4',
      muted: '#d9cdd3',
      faint: '#bdadb5',
      accent: '#ffd36b',
      'primary-hi': '#28c4d5',
      primary: '#08b9ca',
      'primary-lo': '#00aab9',
      'on-primary': '#001316',
      'primary-edge': '#28c4d5',
      ...COMFORT_DARK_STATES,
      next: '#e98b00',
      'next-fg': '#fe9427',
      warning: '#eec651',
      success: '#a5d64c',
      'success-bg': '#1d2b0b',
      'success-fg': '#d6f2a6',
      danger: '#ff9390',
      rec: '#ff918b',
    },
    decoration: {
      header: '#851a77',
      'on-header': '#faf1f8',
      'on-header-muted': '#e7cde1',
      'header-ring': '#faf1f8',
      'header-field': '#e7cde1',
      second: '#ffd1ea',
      heading: '#fff1ba',
      'header-2': '#2c3895',
      strip: '#4e334f',
      'strip-2': '#373a5c',
      layer: '#1e4558',
      'layer-edge': '#deb19c',
      band: ['#e0218a', '#ff8a1f', '#ffd23f', '#2fb344', '#2a5bd7'],
    },
    zones: {
      left: zone('#452735', '#4c2d3a', '#513240', '#593946', '#6a4857', '#815f6d', '#ab8695'),
      middle: zone('#1d3149', '#23374f', '#283c55', '#2f435c', '#3e546e', '#546a85', '#7a92ae'),
      right: zone('#24341e', '#293a24', '#2f4029', '#354730', '#45573f', '#5b6d54', '#81967b'),
      bar: zone('#462921', '#4c2f27', '#52342b', '#593b32', '#6a4b42', '#826157', '#ab887e'),
    },
    tints: { left: [352, 0.05], middle: [253, 0.05], right: [138, 0.045], bar: [38, 0.045] },
  },
  /**
   * Uttarayan (Festivals): the kite festival's blue sky full of bright kites. Light, at the paper level. Moving:
   * a few kites float across the header.
   */
  {
    id: 'uttarayan',
    name: 'Uttarayan',
    base: 'light',
    family: 'Festivals',
    moving: {
      words: 'a few kites float across the header',
      kinds: ['kites'],
      touch: '#c22a09',
    },
    colours: {
      ink: '#c8e6f5',
      panel: '#d7ebf5',
      'panel-2': '#ddf1fb',
      'panel-3': '#cadde7',
      line: '#baccd4',
      'line-strong': '#a1b0b7',
      field: '#707b80',
      fg: '#20272a',
      muted: '#3b484e',
      faint: '#4a5c65',
      accent: '#1d4ed8',
      'primary-hi': '#ffe087',
      primary: '#ffd23f',
      'primary-lo': '#f0c328',
      'on-primary': '#140f02',
      'primary-edge': '#4b3d00',
      ...LIGHT_STATES,
      next: '#7a3100',
      'next-fg': '#9e4600',
      warning: '#282100',
    },
    decoration: {
      header: '#12518d',
      'on-header': '#ffffff',
      'on-header-muted': '#d5e9ff',
      'header-ring': '#ffffff',
      'header-field': '#d5e9ff',
      second: '#035974',
      heading: '#0f5f7a',
      'header-2': '#0f6d7d',
      strip: '#c6e5f7',
      'strip-2': '#b8e9ea',
      layer: '#ddd2a6',
      'layer-edge': '#884d8e',
      band: ['#e8402a', '#ffd23f', '#2fb344', '#d6238a', '#2a6fd6'],
    },
    zones: {
      left: zone('#d0e5ed', '#d6ecf4', '#dcf2fa', '#c9dee6', '#b8cdd4', '#9db1b8', '#697c84'),
      middle: zone('#e4e4be', '#ebeac4', '#f1f0ca', '#ddddb7', '#cccca6', '#b0b08b', '#7c7b58'),
      right: zone('#efdde7', '#f6e3ed', '#fce9f3', '#e8d5df', '#d7c4ce', '#bba9b3', '#85747e'),
      bar: zone('#cbe9d6', '#d2efdc', '#d8f5e2', '#c4e1ce', '#b3d0be', '#99b5a2', '#657f6f'),
    },
    tints: { left: [223, 0.025], middle: [107, 0.05], right: [343, 0.025], bar: [157, 0.04] },
  },
  /**
   * Janmashtami (Festivals): Krishna's midnight: Yamuna blue, peacock feather and pitambar yellow. Dark, at the
   * night level. Moving: a peacock feather’s shimmer passes along the band.
   */
  {
    id: 'janmashtami',
    name: 'Janmashtami',
    base: 'dark',
    family: 'Festivals',
    moving: {
      words: 'a peacock feather’s shimmer passes along the band',
      kinds: ['shimmer'],
    },
    colours: {
      ink: '#052f48',
      panel: '#0d354e',
      'panel-2': '#123a53',
      'panel-3': '#1a415b',
      line: '#30526a',
      'line-strong': '#4a697f',
      field: '#7d909e',
      fg: '#eaf1f6',
      muted: '#c3cdd5',
      faint: '#a2b0ba',
      accent: '#a8d8ff',
      'primary-hi': '#c1ffe9',
      primary: '#acf6dc',
      'primary-lo': '#9de7cd',
      'on-primary': '#04130e',
      'primary-edge': '#c1ffe9',
      ...COMFORT_DARK_STATES,
      next: '#e98b00',
      warning: '#febf12',
      danger: '#ff8786',
      rec: '#ff8882',
    },
    decoration: {
      header: '#005463',
      'on-header': '#ebf6f8',
      'on-header-muted': '#b7dbe4',
      'header-ring': '#ebf6f8',
      'header-field': '#b7dbe4',
      second: '#3ad5c5',
      heading: '#ffdd8f',
      'header-2': '#062465',
      strip: '#243d1e',
      'strip-2': '#0a3c4f',
      layer: '#284459',
      'layer-edge': '#ffc59e',
      band: ['#102a6a', '#0a8a8a', '#3a9a3a', '#f0c020'],
    },
    zones: {
      left: zone('#05303d', '#0d3644', '#133b49', '#1b4250', '#2c5361', '#436b79', '#6b94a3'),
      middle: zone('#173121', '#1d3727', '#223c2b', '#294332', '#395442', '#4f6b58', '#779580'),
      right: zone('#382915', '#3e2f1a', '#43341f', '#4a3b26', '#5b4c36', '#73634c', '#9d8b73'),
      bar: zone('#302840', '#362e46', '#3b324c', '#423953', '#534a65', '#6a617c', '#9289a7'),
    },
    tints: { left: [223, 0.05], middle: [155, 0.045], right: [75, 0.04], bar: [300, 0.045] },
  },
  /**
   * Sharad Purnima (Festivals): the full moon of Sharad Purnima: silver and moonlit blue. Dark, at the twilight
   * level. Moving: the full moon glows softly at the header’s end.
   */
  {
    id: 'sharad-purnima',
    name: 'Sharad Purnima',
    base: 'dark',
    family: 'Festivals',
    moving: {
      words: 'the full moon glows softly at the header’s end',
      kinds: ['glow'],
      touch: '#f4f0d8',
    },
    colours: {
      ink: '#32324e',
      panel: '#373755',
      'panel-2': '#3c3c59',
      'panel-3': '#424261',
      line: '#52536e',
      'line-strong': '#676982',
      field: '#8f90a5',
      fg: '#f5f6fd',
      muted: '#d4d5e0',
      faint: '#b4b5c4',
      accent: '#c8d8ff',
      'primary-hi': '#ffffff',
      primary: '#fefded',
      'primary-lo': '#efeede',
      'on-primary': '#10100c',
      'primary-edge': '#ffffff',
      ...COMFORT_DARK_STATES,
      'next-fg': '#ff9a39',
      danger: '#ff9795',
      rec: '#ff9891',
    },
    decoration: {
      header: '#bfd8fa',
      'on-header': '#212831',
      'on-header-muted': '#3b4756',
      'header-ring': '#212831',
      'header-field': '#3b4756',
      second: '#f6f3ff',
      heading: '#c8baeb',
      'header-2': '#a7bbdd',
      strip: '#2a4353',
      'strip-2': '#234644',
      layer: '#403e58',
      'layer-edge': '#e5d7cc',
      band: ['#3a4a6a', '#c8d0e8', '#ffffff', '#c8d0e8'],
    },
    zones: {
      left: zone('#333249', '#37374f', '#3c3c54', '#42435a', '#53536b', '#686882', '#8f90ab'),
      middle: zone('#1c383d', '#223e43', '#274348', '#2d494f', '#3d595f', '#526f75', '#78979c'),
      right: zone('#3d3042', '#433547', '#473a4c', '#4e4053', '#5f5063', '#746679', '#9c8da1'),
      bar: zone('#22373e', '#273d44', '#2c4249', '#324850', '#425860', '#576e76', '#7d969e'),
    },
    tints: { left: [284, 0.04], middle: [210, 0.035], right: [318, 0.035], bar: [220, 0.03] },
  },
  /**
   * Dev Diwali (Festivals): rows of diyas along the river at dusk. Dark, at the dusk level. Moving: rows of diyas
   * glow along the band.
   */
  {
    id: 'dev-diwali',
    name: 'Dev Diwali',
    base: 'dark',
    family: 'Festivals',
    moving: {
      words: 'diyas twinkle along the band',
      kinds: ['sparkle'],
    },
    colours: {
      ink: '#093641',
      panel: '#113b47',
      'panel-2': '#16414d',
      'panel-3': '#1e4753',
      line: '#335863',
      'line-strong': '#4d6e78',
      field: '#7b949c',
      fg: '#ebf4f6',
      muted: '#c5d3d7',
      faint: '#a2b5bb',
      accent: '#a8d0ff',
      'primary-hi': '#fadeb5',
      primary: '#eed3aa',
      'primary-lo': '#dfc49c',
      'on-primary': '#140e06',
      'primary-edge': '#fadeb5',
      ...COMFORT_DARK_STATES,
      next: '#ffc38f',
      'next-fg': '#fe9427',
      warning: '#d9a00f',
      danger: '#ff908e',
      rec: '#ff918b',
    },
    decoration: {
      header: '#301d00',
      'on-header': '#f8f3eb',
      'on-header-muted': '#e5d2b8',
      'header-ring': '#f8f3eb',
      'header-field': '#e5d2b8',
      second: '#ffe18c',
      heading: '#f9ffcf',
      'header-2': '#002e50',
      strip: '#303b5c',
      'strip-2': '#453c13',
      layer: '#324023',
      'layer-edge': '#c4dfa1',
      band: ['#1a3a5a', '#f0a030', '#ffd870', '#f0a030', '#1a3a5a'],
    },
    zones: {
      left: zone('#233245', '#28374b', '#2d3d50', '#334357', '#445468', '#5a6a80', '#8092a8'),
      middle: zone('#3c2f19', '#41341e', '#473923', '#4d4029', '#5e5139', '#75674f', '#9d8e75'),
      right: zone('#1b343d', '#1f3942', '#253f48', '#2b454e', '#3c565f', '#526d76', '#78959e'),
      bar: zone('#422b2a', '#48302f', '#4e3534', '#543b3a', '#664c4b', '#7d6261', '#a68a88'),
    },
    tints: { left: [255, 0.04], middle: [80, 0.04], right: [220, 0.035], bar: [22, 0.035] },
  },
  /**
   * Vasant Panchami (Festivals): spring's yellow mustard fields and marigolds. Light, at the paper level.
   */
  {
    id: 'vasant-panchami',
    name: 'Vasant Panchami',
    base: 'light',
    family: 'Festivals',
    colours: {
      ink: '#e9e2b4',
      panel: '#ede9ca',
      'panel-2': '#f3efd0',
      'panel-3': '#dfdbbd',
      line: '#cecaaf',
      'line-strong': '#b2ae98',
      field: '#7c7a69',
      fg: '#27261f',
      muted: '#47463a',
      faint: '#5c5a49',
      accent: '#1d4ed8',
      'primary-hi': '#ffb657',
      primary: '#fba728',
      'primary-lo': '#ec9903',
      'on-primary': '#180d02',
      'primary-edge': '#5e3a00',
      ...LIGHT_STATES,
      next: '#7a3100',
      'next-fg': '#9e4600',
      warning: '#847253',
    },
    decoration: {
      header: '#2f5f13',
      'on-header': '#f3f8f1',
      'on-header-muted': '#c7dac0',
      'header-ring': '#f3f8f1',
      'header-field': '#c7dac0',
      second: '#1e3800',
      heading: '#00370f',
      'header-2': '#2f5f13',
      strip: '#d2e6c8',
      'strip-2': '#e4e1c7',
      layer: '#c0d4e8',
      'layer-edge': '#004a3f',
      band: ['#f8d820', '#ffffff', '#f0a020', '#6a9a2a'],
    },
    zones: {
      left: zone('#e3e3c0', '#ebeac8', '#f1f0ce', '#dddcba', '#ccccaa', '#b0b08f', '#7c7b5c'),
      middle: zone('#f7dbd1', '#ffe2d7', '#ffeae2', '#f1d4ca', '#e0c4ba', '#c3a89e', '#8d746b'),
      right: zone('#dae5cc', '#e1ecd3', '#e7f2d8', '#d3dec5', '#c2cdb5', '#a7b29a', '#737c66'),
      bar: zone('#d0e4ee', '#d8ebf5', '#def1fb', '#cadde7', '#baccd7', '#9eb1ba', '#6a7c85'),
    },
    tints: { left: [107, 0.045], middle: [40, 0.035], right: [126, 0.035], bar: [231, 0.025] },
  },
  /**
   * Annakut (Festivals): the Annakut's abundance: ghee, jaggery, marigold and banana leaf. Light, at the stone
   * level.
   */
  {
    id: 'annakut',
    name: 'Annakut',
    base: 'light',
    family: 'Festivals',
    colours: {
      ink: '#fbd2b9',
      panel: '#f8ddcc',
      'panel-2': '#ffe4d2',
      'panel-3': '#ead0bf',
      line: '#d7c0b0',
      'line-strong': '#baa699',
      field: '#82736a',
      fg: '#27211d',
      muted: '#4b4139',
      faint: '#635449',
      accent: '#1c4dd7',
      'primary-hi': '#72956d',
      primary: '#688a63',
      'primary-lo': '#64865f',
      'on-primary': '#0a1209',
      'primary-edge': '#60825b',
      ...LIGHT_STATES,
      next: '#7a3100',
      'next-fg': '#984300',
      warning: '#342300',
      danger: '#b51518',
      rec: '#b11c1d',
    },
    decoration: {
      header: '#724b11',
      'on-header': '#ffffff',
      'on-header-muted': '#ffedd6',
      'header-ring': '#ffffff',
      'header-field': '#ffedd6',
      second: '#443c2f', // option A's re-colour (signals.ts)
      heading: '#5b352f', // option A's re-colour (signals.ts)
      'header-2': '#915d0b',
      strip: '#e2dbc2',
      'strip-2': '#d0e0c9',
      layer: '#c6d7c0',
      'layer-edge': '#446858',
      band: ['#e8a020', '#f8e0a0', '#c84a1a', '#5a9a2a', '#f8f0e0'],
    },
    zones: {
      left: zone('#f1d4cc', '#f9dcd4', '#ffe4dc', '#eccfc7', '#dbbeb7', '#c0a49c', '#8a7069'),
      middle: zone('#d6dec4', '#dee6cc', '#e5edd3', '#d1d8be', '#c0c8af', '#a6ad94', '#727862'),
      right: zone('#edd4da', '#f6dce2', '#fde3e9', '#e8cfd5', '#d8bec4', '#bca4aa', '#877076'),
      bar: zone('#cedfcc', '#d6e7d4', '#ddeedb', '#cadac7', '#b9c9b7', '#9fae9c', '#6b7969'),
    },
    tints: { left: [35, 0.035], middle: [120, 0.035], right: [1, 0.03], bar: [142, 0.03] },
  },
  /**
   * Raksha Bandhan (Festivals): the rakhi's red thread and gold. Light, at the stone level.
   */
  {
    id: 'raksha-bandhan',
    name: 'Raksha Bandhan',
    base: 'light',
    family: 'Festivals',
    colours: {
      ink: '#f1d1e8',
      panel: '#f2dcec',
      'panel-2': '#f8e3f2',
      'panel-3': '#e3cfde',
      line: '#d1bfcc',
      'line-strong': '#b6a5b1',
      field: '#7e737b',
      fg: '#262125',
      muted: '#4a4047',
      faint: '#62525e',
      accent: '#1c4dd7',
      'primary-hi': '#781128',
      primary: '#6d001f',
      'primary-lo': '#590018',
      'on-primary': '#ffffff',
      'primary-edge': '#781128',
      ...LIGHT_STATES,
      next: '#7a3100',
      'next-fg': '#984300',
      warning: '#847253',
      danger: '#b51518',
      rec: '#b11c1d',
    },
    decoration: {
      header: '#72001a',
      'on-header': '#ffffff',
      'on-header-muted': '#ffebea',
      'header-ring': '#ffffff',
      'header-field': '#ffebea',
      second: '#6a0057',
      heading: '#891e22',
      'header-2': '#886200',
      strip: '#e5d6ea',
      'strip-2': '#d9dec5',
      layer: '#e6cbd6',
      'layer-edge': '#533620',
      band: ['#c8102e', '#f0c020', '#ffffff', '#f0c020', '#c8102e'],
    },
    zones: {
      left: zone('#e7d5e5', '#efdded', '#f7e4f4', '#e2d0e0', '#d1bfcf', '#b6a5b4', '#827180'),
      middle: zone('#dfdbc1', '#e7e3c9', '#edeacf', '#d9d6bc', '#c9c5ab', '#aeab92', '#7a765f'),
      right: zone('#dcd8ea', '#e4e0f2', '#ebe7f9', '#d7d3e5', '#c6c2d3', '#aca8b9', '#787384'),
      bar: zone('#edd4da', '#f6dce2', '#fde3e9', '#e8cfd5', '#d7bec4', '#bca4aa', '#877077'),
    },
    tints: { left: [330, 0.03], middle: [100, 0.035], right: [297, 0.025], bar: [0, 0.03] },
  },
  /**
   * Ganesh Chaturthi (Festivals): vermilion, marigold, durva green and modak white. Light, at the paper level.
   */
  {
    id: 'ganesh-chaturthi',
    name: 'Ganesh Chaturthi',
    base: 'light',
    family: 'Festivals',
    colours: {
      ink: '#ffd7dc',
      panel: '#fee1e4',
      'panel-2': '#ffe9eb',
      'panel-3': '#f0d3d7',
      line: '#dcc3c5',
      'line-strong': '#bfa8ab',
      field: '#857577',
      fg: '#2b2424',
      muted: '#504243',
      faint: '#685557',
      accent: '#1d4ed8',
      'primary-hi': '#732e0c',
      primary: '#682400',
      'primary-lo': '#561c00',
      'on-primary': '#ffffff',
      'primary-edge': '#732e0c',
      ...LIGHT_STATES,
      next: '#7a3100',
      'next-fg': '#9e4600',
      warning: '#847253',
    },
    decoration: {
      header: '#00511d',
      'on-header': '#f1f9f2',
      'on-header-muted': '#c2dbc4',
      'header-ring': '#f1f9f2',
      'header-field': '#c2dbc4',
      second: '#612c00',
      heading: '#09370a',
      'header-2': '#016218',
      strip: '#f8d8e0',
      'strip-2': '#e8e0c6',
      layer: '#e9cbc4',
      'layer-edge': '#293e23',
      band: ['#d84a1a', '#f8d020', '#3a8a2a', '#ffffff'],
    },
    zones: {
      left: zone('#f9dad5', '#ffe2dd', '#ffeae7', '#f2d4cf', '#e1c2be', '#c5a7a3', '#8e726f'),
      middle: zone('#d0e7d4', '#d7eeda', '#def4e1', '#c9e0cd', '#b8cfbc', '#9eb3a1', '#697e6d'),
      right: zone('#ece0c7', '#f4e7ce', '#faedd4', '#e5d9c1', '#d4c8b0', '#b9ad95', '#837762'),
      bar: zone('#eddce9', '#f4e4f1', '#faeaf7', '#e6d6e2', '#d5c5d1', '#b9a9b5', '#837480'),
    },
    tints: { left: [27, 0.035], middle: [150, 0.035], right: [83, 0.035], bar: [333, 0.025] },
  },
  /**
   * Guru Purnima (Festivals): saffron and white for the guru's day. Light, at the paper level.
   */
  {
    id: 'guru-purnima',
    name: 'Guru Purnima',
    base: 'light',
    family: 'Festivals',
    colours: {
      ink: '#f0ded1',
      panel: '#f2e5dd',
      'panel-2': '#f8ece3',
      'panel-3': '#e4d8cf',
      line: '#d2c7bf',
      'line-strong': '#b5aca5',
      field: '#7e7873',
      fg: '#2b2520',
      muted: '#4f433c',
      faint: '#66564c',
      accent: '#1d4ed8',
      'primary-hi': '#1d2b5a',
      primary: '#152250',
      'primary-lo': '#0b1643',
      'on-primary': '#ffffff',
      'primary-edge': '#1d2b5a',
      ...LIGHT_STATES,
      next: '#7a3100',
      'next-fg': '#9e4600',
      warning: '#847253',
      'warning-bg': '#ffec9d',
    },
    decoration: {
      header: '#d2660b',
      'on-header': '#000000',
      'on-header-muted': '#22140a',
      'header-ring': '#000000',
      'header-field': '#22140a',
      second: '#490012',
      heading: '#440605',
      'header-2': '#cd6f00', // option A's re-colour (signals.ts)
      strip: '#e2e2c7',
      'strip-2': '#d0e3ee',
      layer: '#c6d3e6',
      'layer-edge': '#6a4f85',
      band: ['#f0a030', '#ffffff', '#f0a030'],
    },
    zones: {
      left: zone('#f4ddd1', '#fae3d7', '#ffebe0', '#ecd6c9', '#dbc5b9', '#bfaa9e', '#89756b'),
      middle: zone('#dce2f0', '#e2e8f6', '#e9eefc', '#d5dae8', '#c4c9d6', '#a9aebb', '#747985'),
      right: zone('#f2dcdf', '#f9e2e5', '#ffe9eb', '#ebd5d7', '#dac4c6', '#bea9ab', '#887477'),
      bar: zone('#d4e5e0', '#daece6', '#e1f2ed', '#cdded9', '#bbcdc7', '#a1b2ac', '#6d7c78'),
    },
    tints: { left: [50, 0.03], middle: [270, 0.02], right: [10, 0.025], bar: [176, 0.02] },
  },
  /**
   * Peacock (Nature): the peacock's blues and greens with a touch of its feather's gold. Dark, at the night
   * level. Moving: the band shimmers like a peacock feather.
   */
  {
    id: 'peacock',
    name: 'Peacock',
    base: 'dark',
    family: 'Nature',
    moving: {
      words: 'the band shimmers like a peacock feather',
      kinds: ['shimmer'],
    },
    colours: {
      ink: '#003231',
      panel: '#023836',
      'panel-2': '#093d3b',
      'panel-3': '#144543',
      line: '#2d5654',
      'line-strong': '#486c6a',
      field: '#779291',
      fg: '#e8f2f1',
      muted: '#c0cfce',
      faint: '#9eb2b0',
      accent: '#86d7ff',
      'primary-hi': '#28aea7',
      primary: '#11a39c',
      'primary-lo': '#00948e',
      'on-primary': '#001312',
      'primary-edge': '#28aea7',
      ...COMFORT_DARK_STATES,
      success: '#a5d64c',
      'success-bg': '#1d2b0b',
      'success-fg': '#d6f2a6',
      danger: '#ff8786',
      rec: '#ff8784',
    },
    decoration: {
      header: '#004458',
      'on-header': '#ecf5fa',
      'on-header-muted': '#b8dae7',
      'header-ring': '#ecf5fa',
      'header-field': '#b8dae7',
      second: '#75c0ff',
      heading: '#77d6c1',
      'header-2': '#004e45',
      strip: '#0e3e34',
      'strip-2': '#2d3557',
      layer: '#57345c',
      'layer-edge': '#ffe0c8',
      band: ['#1f4fbf', '#16b3ac', '#3fa34d', '#e0b13a'],
    },
    zones: {
      left: zone('#0d3031', '#143637', '#193b3c', '#214344', '#325555', '#496b6c', '#6f9494'),
      middle: zone('#262a45', '#2b2f4b', '#303451', '#373c59', '#484d6b', '#5e6483', '#858cad'),
      right: zone('#1f301b', '#233620', '#283b24', '#30422c', '#41543d', '#566b52', '#7d9379'),
      bar: zone('#2e2743', '#342d4a', '#38324f', '#403a57', '#524b69', '#686181', '#8f89aa'),
    },
    tints: { left: [197, 0.04], middle: [276, 0.05], right: [140, 0.045], bar: [294, 0.05] },
  },
  /**
   * Midnight Blue (Nature): a clear night: deep navy and violet with a gold star in the band. Dark, at the night
   * level.
   */
  {
    id: 'midnight-blue',
    name: 'Midnight Blue',
    base: 'dark',
    family: 'Nature',
    colours: {
      ink: '#212a4c',
      panel: '#263052',
      'panel-2': '#2b3557',
      'panel-3': '#323c5f',
      line: '#444e6f',
      'line-strong': '#5b6583',
      field: '#868da0',
      fg: '#edf0f7',
      muted: '#c8ccd7',
      faint: '#a9aebc',
      accent: '#9cc3ff',
      'primary-hi': '#2ea6ff',
      primary: '#0b9bf6',
      'primary-lo': '#008de2',
      'on-primary': '#05101c',
      'primary-edge': '#2ea6ff',
      ...COMFORT_DARK_STATES,
      next: '#f99000',
      warning: '#f3c76c',
      danger: '#ff8786',
      rec: '#ff8882',
    },
    decoration: {
      header: '#222686',
      'on-header': '#f1f4fc',
      'on-header-muted': '#cbd4f0',
      'header-ring': '#f1f4fc',
      'header-field': '#cbd4f0',
      second: '#b9b5ef',
      heading: '#ffe3b8',
      'header-2': '#320b85',
      strip: '#113b51',
      'strip-2': '#403051',
      layer: '#663039',
      'layer-edge': '#daba97',
      band: ['#2a3f99', '#5aa2ff', '#c9d6ff', '#ffd27a'],
    },
    zones: {
      left: zone('#1b2c44', '#20324b', '#253750', '#2c3e58', '#3d506b', '#536782', '#798fac'),
      middle: zone('#29284a', '#2f2d50', '#333355', '#3a3a5d', '#4c4b70', '#626289', '#898ab2'),
      right: zone('#142e3c', '#1a3442', '#1f3947', '#26404e', '#385261', '#4e6978', '#7592a1'),
      bar: zone('#352540', '#3b2b46', '#40304b', '#473753', '#594865', '#705f7d', '#9887a6'),
    },
    tints: { left: [256, 0.05], middle: [284, 0.06], right: [232, 0.04], bar: [310, 0.05] },
  },
  /**
   * Lotus (Nature): the lotus's pinks with its leaf's green. Light, at the stone level.
   */
  {
    id: 'lotus',
    name: 'Lotus',
    base: 'light',
    family: 'Nature',
    colours: {
      ink: '#f5d1db',
      panel: '#f5dce3',
      'panel-2': '#fbe3ea',
      'panel-3': '#e7cfd6',
      line: '#d4bfc5',
      'line-strong': '#b8a5aa',
      field: '#807376',
      fg: '#282023',
      muted: '#4d3f43',
      faint: '#645257',
      accent: '#1c4dd7',
      'primary-hi': '#b63883',
      primary: '#aa2c79',
      'primary-lo': '#9b1a6c',
      'on-primary': '#ffffff',
      'primary-edge': '#b63883',
      ...LIGHT_STATES,
      next: '#7a3100',
      'next-fg': '#984300',
      warning: '#847253',
      danger: '#b51518',
      rec: '#b11c1d',
    },
    decoration: {
      header: '#8e0f52',
      'on-header': '#fcf1f4',
      'on-header-muted': '#edccd6',
      'header-ring': '#fcf1f4',
      'header-field': '#edccd6',
      second: '#005777',
      heading: '#831d7f',
      'header-2': '#780f6e',
      strip: '#f3d2eb',
      'strip-2': '#ded7fa',
      layer: '#c6d8b6',
      'layer-edge': '#155383',
      band: ['#e86a9a', '#f8c8d8', '#3c9a5f', '#f2d16b'],
    },
    zones: {
      left: zone('#eed4d8', '#f6dce0', '#fde3e7', '#e9cfd3', '#d8bec2', '#bda4a8', '#887074'),
      middle: zone('#e7d5e6', '#efddee', '#f6e4f5', '#e1d0e1', '#d1bfd0', '#b5a5b5', '#817181'),
      right: zone('#c9e0d2', '#d1e8da', '#d8efe1', '#c4dbcd', '#b3cabd', '#99afa2', '#667b6f'),
      bar: zone('#cadee8', '#d2e6f0', '#d9ecf6', '#c5d8e2', '#b4c8d1', '#9aadb6', '#677981'),
    },
    tints: { left: [7, 0.03], middle: [327, 0.03], right: [160, 0.03], bar: [230, 0.025] },
  },
  /**
   * Tulsi (Nature): tulsi's leaves and its violet manjari, with an ivory Next. Dark, at the night level.
   */
  {
    id: 'tulsi',
    name: 'Tulsi',
    base: 'dark',
    family: 'Nature',
    colours: {
      ink: '#153222',
      panel: '#1b3727',
      'panel-2': '#1f3c2c',
      'panel-3': '#274433',
      line: '#3a5545',
      'line-strong': '#536b5c',
      field: '#7f9286',
      fg: '#eaf2ed',
      muted: '#c3cfc7',
      faint: '#a2b2a8',
      accent: '#a9d8ff',
      'primary-hi': '#f4e9d2',
      primary: '#e8ddc7',
      'primary-lo': '#d9ceb9',
      'on-primary': '#110f0b',
      'primary-edge': '#f4e9d2',
      ...COMFORT_DARK_STATES,
      danger: '#ff8786',
      rec: '#ff8882',
    },
    decoration: {
      header: '#224f29',
      'on-header': '#eef6ef',
      'on-header-muted': '#c2dbc4',
      'header-ring': '#eef6ef',
      'header-field': '#c2dbc4',
      second: '#f5abfe',
      heading: '#c7a2e8',
      'header-2': '#1b4f44',
      strip: '#283d1b',
      'strip-2': '#41360d',
      layer: '#1e4843',
      'layer-edge': '#e2aed4',
      band: ['#2e7d4f', '#7a4fb0', '#f6efd6', '#7a4fb0', '#2e7d4f'],
    },
    zones: {
      left: zone('#133224', '#193729', '#1d3c2e', '#264435', '#375546', '#4d6c5c', '#749583'),
      middle: zone('#262f19', '#2b341e', '#303923', '#38412a', '#48523b', '#5e6951', '#869277'),
      right: zone('#143128', '#19362d', '#1e3b32', '#264339', '#37554b', '#4d6b60', '#759588'),
      bar: zone('#38253e', '#3d2a44', '#422f49', '#4a3751', '#5c4863', '#735e7b', '#9c86a4'),
    },
    tints: { left: [162, 0.045], middle: [127, 0.04], right: [170, 0.04], bar: [317, 0.05] },
  },
  /**
   * Monsoon (Nature): rain clouds, wet leaves and the first light after the rain. Dark, at the twilight level.
   * Moving: fine rain lines fall across the header.
   */
  {
    id: 'monsoon',
    name: 'Monsoon',
    base: 'dark',
    family: 'Nature',
    moving: {
      words: 'fine rain lines fall across the header',
      kinds: ['rain'],
      touch: '#4a5c71',
    },
    colours: {
      ink: '#1e3941',
      panel: '#233e46',
      'panel-2': '#28434b',
      'panel-3': '#2e4951',
      line: '#405960',
      'line-strong': '#586e75',
      field: '#84959a',
      fg: '#eff8fa',
      muted: '#cad8dc',
      faint: '#a6b9bf',
      accent: '#8fd3ff',
      'primary-hi': '#bfccff',
      primary: '#b3c0f7',
      'primary-lo': '#a5b2e8',
      'on-primary': '#0c0f1a',
      'primary-edge': '#bfccff',
      ...COMFORT_DARK_STATES,
      'next-fg': '#ff9a39',
      danger: '#ff9795',
      rec: '#ff9891',
    },
    decoration: {
      header: '#212564',
      'on-header': '#f1f4fc',
      'on-header-muted': '#cdd4f0',
      'header-ring': '#f1f4fc',
      'header-field': '#cdd4f0',
      second: '#54d9ab',
      heading: '#95dec9',
      'header-2': '#004457',
      strip: '#314061',
      'strip-2': '#1d473f',
      layer: '#373f23',
      'layer-edge': '#85d18f',
      band: ['#4a6fa5', '#2fb3a6', '#5fbf5f', '#ffe66d'],
    },
    zones: {
      left: zone('#27364a', '#2c3b4f', '#314054', '#36465a', '#46566b', '#5a6c81', '#8194aa'),
      middle: zone('#193a38', '#1e3f3d', '#234441', '#294a47', '#395b58', '#4e706d', '#759995'),
      right: zone('#1d3b2c', '#224031', '#284535', '#2e4b3c', '#3d5b4b', '#537160', '#799a87'),
      bar: zone('#34324f', '#393754', '#3e3b59', '#44415f', '#535270', '#696788', '#908fb1'),
    },
    tints: { left: [254, 0.04], middle: [188, 0.04], right: [160, 0.045], bar: [287, 0.05] },
  },
  /**
   * Forest (Nature): deep woods: moss, bark and leaf. Dark, at the twilight level.
   */
  {
    id: 'forest',
    name: 'Forest',
    base: 'dark',
    family: 'Nature',
    colours: {
      ink: '#33371d',
      panel: '#383d22',
      'panel-2': '#3d4127',
      'panel-3': '#43482d',
      line: '#53573f',
      'line-strong': '#686d56',
      field: '#909482',
      fg: '#f5f7ef',
      muted: '#d4d7cb',
      faint: '#b4b8a8',
      accent: '#9fe0c0',
      'primary-hi': '#d5eaa6',
      primary: '#cade9b',
      'primary-lo': '#bccf8d',
      'on-primary': '#0d1104',
      'primary-edge': '#d5eaa6',
      ...COMFORT_DARK_STATES,
      'next-fg': '#ff9a39',
      warning: '#ffd15a',
      danger: '#ff9997',
      rec: '#ff9891',
    },
    decoration: {
      header: '#543010',
      'on-header': '#fbf2ec',
      'on-header-muted': '#ead0bc',
      'header-ring': '#fbf2ec',
      'header-field': '#ead0bc',
      second: '#84c5fa',
      heading: '#c2e7b2',
      'header-2': '#114628',
      strip: '#28472a',
      'strip-2': '#2f4627',
      layer: '#4f3a51',
      'layer-edge': '#74c4ba',
      band: ['#2e6b4f', '#8db348', '#8a5a32', '#d9874a'],
    },
    zones: {
      left: zone('#1c3a2c', '#224032', '#264436', '#2d4b3c', '#3c5b4c', '#527161', '#789a88'),
      middle: zone('#193a36', '#1f403c', '#234440', '#2a4b47', '#395b55', '#4f716b', '#769993'),
      right: zone('#472f24', '#4d3529', '#52392d', '#584034', '#694f43', '#7f6558', '#a98d7e'),
      bar: zone('#35361e', '#3b3c24', '#3f4027', '#46472e', '#55563d', '#6b6c52', '#929579'),
    },
    tints: { left: [162, 0.045], middle: [184, 0.04], right: [48, 0.04], bar: [111, 0.04] },
  },
  /**
   * Prabhat (Nature): dawn: peach and rose light over a blue morning. Light, at the paper level. Moving: the
   * header’s dawn colours drift slowly.
   */
  {
    id: 'prabhat',
    name: 'Prabhat',
    base: 'light',
    family: 'Nature',
    moving: {
      words: 'the header’s dawn colours drift slowly',
      kinds: ['drift'],
      touch: '#965120',
    },
    colours: {
      ink: '#fadad8',
      panel: '#f9e3e1',
      'panel-2': '#ffe9e7',
      'panel-3': '#ebd5d4',
      line: '#d8c4c3',
      'line-strong': '#baaaa8',
      field: '#827676',
      fg: '#2c2423',
      muted: '#504342',
      faint: '#685553',
      accent: '#1d4ed8',
      'primary-hi': '#b4779a',
      primary: '#a96d8f',
      'primary-lo': '#a66a8c',
      'on-primary': '#180b12',
      'primary-edge': '#a76b8e',
      ...LIGHT_STATES,
      next: '#7a3100',
      'next-fg': '#9e4600',
      warning: '#352300',
    },
    decoration: {
      header: '#9b4945',
      'on-header': '#ffffff',
      'on-header-muted': '#ffe3df',
      'header-ring': '#ffffff',
      'header-field': '#ffe3df',
      second: '#a1277a',
      heading: '#7f5055',
      'header-2': '#9f4e19',
      strip: '#fdd9c2',
      'strip-2': '#e1e3bd',
      layer: '#b7d9cd',
      'layer-edge': '#6563a4',
      band: ['#e8708a', '#ffb38a', '#ffd166', '#7fc4f0'],
    },
    zones: {
      left: zone('#f2decf', '#f9e5d6', '#ffebdc', '#ebd7c8', '#d9c5b6', '#beaa9c', '#887569'),
      middle: zone('#f2dce2', '#f8e3e9', '#fee9ef', '#ead5db', '#d9c3ca', '#bda9ae', '#867479'),
      right: zone('#d0e5ed', '#d6ecf4', '#dcf2fa', '#c9dee6', '#b8ccd4', '#9db1b8', '#687c83'),
      bar: zone('#efe0c4', '#f7e6cb', '#fdecd1', '#e8d9be', '#d6c7ac', '#bbac92', '#85775f'),
    },
    tints: { left: [57, 0.03], middle: [358, 0.025], right: [223, 0.025], bar: [81, 0.04] },
  },
  /**
   * Himalaya (Nature): snow, ice and pine. Light, at the paper level.
   */
  {
    id: 'himalaya',
    name: 'Himalaya',
    base: 'light',
    family: 'Nature',
    colours: {
      ink: '#c8e6ef',
      panel: '#d6ebf0',
      'panel-2': '#ddf2f7',
      'panel-3': '#cadee3',
      line: '#baccd1',
      'line-strong': '#a1b1b5',
      field: '#707b7e',
      fg: '#1f2729',
      muted: '#39484c',
      faint: '#485d62',
      accent: '#1d4ed8',
      'primary-hi': '#3e7695',
      primary: '#346c8a',
      'primary-lo': '#265f7c',
      'on-primary': '#ffffff',
      'primary-edge': '#3e7695',
      ...LIGHT_STATES,
      next: '#7a3100',
      'next-fg': '#9e4600',
      warning: '#352300',
    },
    decoration: {
      header: '#8bcfe8',
      'on-header': '#1b292d',
      'on-header-muted': '#334951',
      'header-ring': '#1b292d',
      'header-field': '#334951',
      second: '#004f57',
      heading: '#233a69',
      'header-2': '#aadad0',
      strip: '#c1e7ee',
      'strip-2': '#c3e8dc',
      layer: '#b3d9dd',
      'layer-edge': '#524b7c',
      band: ['#8fd0ec', '#ffffff', '#2f6b52', '#5a6b80'],
    },
    zones: {
      left: zone('#cfe5ed', '#d5ebf3', '#dcf2fa', '#c9dee6', '#b8cdd4', '#9db2b9', '#697c84'),
      middle: zone('#e0e0ee', '#e6e6f5', '#ededfc', '#dad9e8', '#c8c8d6', '#adadbb', '#787785'),
      right: zone('#c9e8dd', '#d0eee3', '#d7f5ea', '#c3e1d7', '#b2d0c5', '#97b5aa', '#637f75'),
      bar: zone('#c7e8e1', '#ceeee8', '#d5f5ef', '#c1e2db', '#b0d0ca', '#95b5af', '#617f79'),
    },
    tints: { left: [223, 0.025], middle: [287, 0.02], right: [172, 0.035], bar: [183, 0.035] },
  },
  /**
   * Mogra (Nature): jasmine: white flowers among green leaves, with a pink accent. Light, at the stone level.
   */
  {
    id: 'mogra',
    name: 'Mogra',
    base: 'light',
    family: 'Nature',
    colours: {
      ink: '#c6e1cb',
      panel: '#d5e7d8',
      'panel-2': '#dcedde',
      'panel-3': '#c7d9ca',
      line: '#b8c8bb',
      'line-strong': '#a0aea2',
      field: '#6f7871',
      fg: '#1e241f',
      muted: '#3b453c',
      faint: '#4c5a4f',
      accent: '#1b4bd5',
      'primary-hi': '#752554',
      primary: '#6a1a4a',
      'primary-lo': '#5c0a3e',
      'on-primary': '#ffffff',
      'primary-edge': '#752554',
      ...LIGHT_STATES,
      next: '#7a3100',
      'next-fg': '#984300',
      warning: '#847253',
      danger: '#b51518',
      rec: '#b11c1d',
    },
    decoration: {
      header: '#2c623b',
      'on-header': '#ffffff',
      'on-header-muted': '#c4dec8',
      'header-ring': '#ffffff',
      'header-field': '#c4dec8',
      second: '#22528e',
      heading: '#113a1a',
      'header-2': '#29625d',
      strip: '#bce4d0',
      'strip-2': '#b4e4e6',
      layer: '#e4ccd4',
      'layer-edge': '#006789',
      band: ['#3a8f4a', '#ffffff', '#f3ecd0', '#d6457a'],
    },
    zones: {
      left: zone('#d0dfc7', '#d9e7cf', '#dfedd5', '#cad9c1', '#bbc8b2', '#a1af98', '#6d7965'),
      middle: zone('#e7d9bd', '#f0e1c5', '#f6e7cc', '#e2d3b7', '#d1c3a8', '#b7a98e', '#82745b'),
      right: zone('#e8d6e0', '#f1dee8', '#f7e4ee', '#e2d0da', '#d2bfc9', '#b7a6b0', '#82717b'),
      bar: zone('#c0e1dc', '#c9e9e5', '#cef0eb', '#bbdbd6', '#aacbc6', '#91b1ac', '#5d7b77'),
    },
    tints: { left: [133, 0.035], middle: [83, 0.04], right: [343, 0.025], bar: [186, 0.035] },
  },
  /**
   * Gulmohar (Nature): the gulmohar tree in flower: flame red and orange over green. Light, at the stone level.
   * Moving: a few flame-red petals drift down the header.
   */
  {
    id: 'gulmohar',
    name: 'Gulmohar',
    base: 'light',
    family: 'Nature',
    moving: {
      words: 'a few flame-red petals drift down the header',
      kinds: ['petals'],
      touch: '#ec643e',
    },
    colours: {
      ink: '#ecd6c6',
      panel: '#eee0d4',
      'panel-2': '#f5e6da',
      'panel-3': '#e0d2c7',
      line: '#cfc2b8',
      'line-strong': '#b3a89f',
      field: '#7c756f',
      fg: '#27211c',
      muted: '#4b4139',
      faint: '#625448',
      accent: '#1b4bd5',
      'primary-hi': '#4a7695',
      primary: '#406c8a',
      'primary-lo': '#335f7c',
      'on-primary': '#ffffff',
      'primary-edge': '#4a7695',
      ...LIGHT_STATES,
      next: '#7a3100',
      'next-fg': '#984300',
      warning: '#332400',
      danger: '#b51518',
      rec: '#b11c1d',
    },
    decoration: {
      header: '#e94b4f',
      'on-header': '#000000',
      'on-header-muted': '#231110',
      'header-ring': '#000000',
      'header-field': '#231110',
      second: '#593b2e', // option A's re-colour (signals.ts)
      heading: '#006558',
      'header-2': '#ff8560',
      strip: '#f5d3d8',
      'strip-2': '#f3d5c7',
      layer: '#b7d8d7',
      'layer-edge': '#787552',
      band: ['#d8401a', '#f08a2a', '#f8c840', '#3a8a3a'],
    },
    zones: {
      left: zone('#efd5c6', '#f7dece', '#fde4d4', '#e8d0c0', '#d8c0b0', '#bda697', '#887164'),
      middle: zone('#c9e0d2', '#d1e8da', '#d8eee1', '#c3dacc', '#b3cabd', '#9aafa3', '#667b6f'),
      right: zone('#ebd7c3', '#f4dfcb', '#fae6d1', '#e6d1bd', '#d5c1ae', '#baa793', '#857361'),
      bar: zone('#eed4d9', '#f6dce2', '#fde2e8', '#e9ced4', '#d8bec3', '#bca4a9', '#887076'),
    },
    tints: { left: [54, 0.035], middle: [160, 0.03], right: [67, 0.035], bar: [3, 0.03] },
  },
  /**
   * Kesuda (Nature): kesuda (palash) in flower: orange blossoms on dark branches. Light, at the paper level.
   * Moving: a few orange petals fall past the header.
   */
  {
    id: 'kesuda',
    name: 'Kesuda',
    base: 'light',
    family: 'Nature',
    moving: {
      words: 'a few orange petals fall past the header',
      kinds: ['petals'],
      touch: '#924500',
    },
    colours: {
      ink: '#ffd9ca',
      panel: '#ffe2d6',
      'panel-2': '#ffeae1',
      'panel-3': '#f1d4c9',
      line: '#dec3ba',
      'line-strong': '#c0a9a0',
      field: '#857670',
      fg: '#2c2422',
      muted: '#4f433e',
      faint: '#68554f',
      accent: '#1d4ed8',
      'primary-hi': '#317474',
      primary: '#256a6a',
      'primary-lo': '#145d5d',
      'on-primary': '#ffffff',
      'primary-edge': '#317474',
      ...LIGHT_STATES,
      next: '#7a3100',
      'next-fg': '#9e4600',
      warning: '#847253',
    },
    decoration: {
      header: '#230b00',
      'on-header': '#fbf2ec',
      'on-header-muted': '#eccfbe',
      'header-ring': '#fbf2ec',
      'header-field': '#eccfbe',
      second: '#473200',
      heading: '#483300',
      'header-2': '#3b1907',
      strip: '#fcd9cf',
      'strip-2': '#f9d8e4',
      layer: '#c3d7c7',
      'layer-edge': '#4f648f',
      band: ['#f06a0a', '#ff9a2a', '#2a1a10'],
    },
    zones: {
      left: zone('#efdfc8', '#f6e6cf', '#fdecd5', '#e8d8c1', '#d7c7b1', '#bcac96', '#867662'),
      middle: zone('#f5dbde', '#fde2e5', '#ffe9ec', '#eed4d6', '#ddc3c5', '#c1a8aa', '#8b7376'),
      right: zone('#e7e2c7', '#eee9ce', '#f4efd4', '#e0dbc1', '#cecab0', '#b3af96', '#7e7962'),
      bar: zone('#cfe5ec', '#d6ecf3', '#dcf2f9', '#c8dee5', '#b7cdd4', '#9db2b8', '#697c83'),
    },
    tints: { left: [75, 0.035], middle: [10, 0.03], right: [98, 0.035], bar: [220, 0.025] },
  },
  /**
   * Champa (Nature): champa (frangipani): cream and pink petals, golden centres, green leaves. Light, at the
   * paper level. Moving: a few white-and-gold petals drift across the header.
   */
  {
    id: 'champa',
    name: 'Champa',
    base: 'light',
    family: 'Nature',
    moving: {
      words: 'a few cream-and-gold petals drift across the header',
      kinds: ['petals'],
      touch: '#fff4e0',
    },
    colours: {
      ink: '#f6dbdc',
      panel: '#f6e3e4',
      'panel-2': '#fceaea',
      'panel-3': '#e8d6d6',
      line: '#d5c5c5',
      'line-strong': '#b8abab',
      field: '#807777',
      fg: '#2b2424',
      muted: '#504243',
      faint: '#685555',
      accent: '#1d4ed8',
      'primary-hi': '#e1b33d',
      primary: '#d5a82e',
      'primary-lo': '#c69a15',
      'on-primary': '#150e02',
      'primary-edge': '#4e3e00',
      ...LIGHT_STATES,
      next: '#7a3100',
      'next-fg': '#9e4600',
      warning: '#271b00',
    },
    decoration: {
      header: '#e2b2b7',
      'on-header': '#312425',
      'on-header-muted': '#564042',
      'header-ring': '#312425',
      'header-field': '#564042',
      second: '#4d3000',
      heading: '#6f2d3f',
      'header-2': '#e2b2b7',
      strip: '#f5dadc',
      'strip-2': '#e8e0c3',
      layer: '#d4d3ba',
      'layer-edge': '#71895e',
      band: ['#fff8f0', '#f8d870', '#f4b8c8', '#4a8a3a'],
    },
    zones: {
      left: zone('#f6dbdc', '#fde1e2', '#ffeaea', '#efd4d5', '#ddc3c4', '#c2a8a9', '#8b7375'),
      middle: zone('#e8e2c8', '#eee8ce', '#f5efd4', '#e1dbc1', '#cfc9af', '#b5ae95', '#7f7962'),
      right: zone('#d6e6d3', '#dcecd9', '#e3f3e0', '#cfdfcc', '#becdba', '#a4b2a0', '#6f7c6c'),
      bar: zone('#efdde8', '#f5e3ee', '#fce9f4', '#e8d5e1', '#d5c4cf', '#bbaab4', '#85747f'),
    },
    tints: { left: [15, 0.03], middle: [95, 0.035], right: [140, 0.03], bar: [340, 0.025] },
  },
  /**
   * Sagar (Nature): the sea (sagar): deep blues and greens, foam and sand. Dark, at the night level. Moving:
   * waves: the band shimmers and the header’s blues roll slowly.
   */
  {
    id: 'sagar',
    name: 'Sagar',
    base: 'dark',
    family: 'Nature',
    moving: {
      words: 'waves: the header’s blues roll slowly and the band shimmers',
      kinds: ['drift', 'shimmer'],
      touch: '#373977',
    },
    colours: {
      ink: '#00313e',
      panel: '#003746',
      'panel-2': '#053c4b',
      'panel-3': '#0f4352',
      line: '#2a5462',
      'line-strong': '#466b78',
      field: '#799199',
      fg: '#e9f2f5',
      muted: '#c0ced3',
      faint: '#9fb1b7',
      accent: '#ffe0b0',
      'primary-hi': '#66dcf0',
      primary: '#59d0e4',
      'primary-lo': '#48c1d5',
      'on-primary': '#001317',
      'primary-edge': '#66dcf0',
      ...COMFORT_DARK_STATES,
      danger: '#ff8786',
      rec: '#ff8882',
    },
    decoration: {
      header: '#064376',
      'on-header': '#ffffff',
      'on-header-muted': '#c5dbf2',
      'header-ring': '#ffffff',
      'header-field': '#c5dbf2',
      second: '#feffc4',
      heading: '#acc3f4',
      'header-2': '#006475',
      strip: '#033f33',
      'strip-2': '#183e27',
      layer: '#1c4842',
      'layer-edge': '#fff8ef',
      band: ['#0a4a78', '#1a8aa8', '#a8e8e8', '#e8d8b0'],
    },
    zones: {
      left: zone('#003231', '#063837', '#0d3d3c', '#164443', '#285554', '#406d6b', '#679693'),
      middle: zone('#0f3228', '#15372d', '#1a3c31', '#214338', '#33554a', '#4a6c60', '#709587'),
      right: zone('#1d2c45', '#23324c', '#273751', '#2e3d58', '#3f4f6b', '#556683', '#7c8ead'),
      bar: zone('#1c3020', '#223626', '#263b2b', '#2d4231', '#3e5342', '#556b59', '#7b9380'),
    },
    tints: { left: [192, 0.05], middle: [170, 0.045], right: [260, 0.05], bar: [150, 0.04] },
  },
  /**
   * Akash (Nature): the sky (akash): bright blue with white clouds and the sun. Light, at the paper level.
   * Moving: white clouds drift across the header.
   */
  {
    id: 'akash',
    name: 'Akash',
    base: 'light',
    family: 'Nature',
    moving: {
      words: 'white clouds drift across the header',
      kinds: ['clouds'],
      touch: '#ffffff',
    },
    colours: {
      ink: '#b9e8fd',
      panel: '#cdedfa',
      'panel-2': '#d6f2ff',
      'panel-3': '#c0dfec',
      line: '#b1cdd9',
      'line-strong': '#9ab2bc',
      field: '#6b7c83',
      fg: '#1f272a',
      muted: '#3b484d',
      faint: '#4a5c64',
      accent: '#1d4ed8',
      'primary-hi': '#5f75a1',
      primary: '#5d739f',
      'primary-lo': '#506691',
      'on-primary': '#ffffff',
      'primary-edge': '#5f75a1',
      ...LIGHT_STATES,
      next: '#7a3100',
      'next-fg': '#9e4600',
      warning: '#352300',
    },
    decoration: {
      header: '#2588da',
      'on-header': '#000000',
      'on-header-muted': '#0b1723',
      'header-ring': '#000000',
      'header-field': '#0b1723',
      second: '#5645ac',
      heading: '#00647a',
      'header-2': '#42a8fd',
      strip: '#d8e0f9',
      'strip-2': '#c5e6ee',
      layer: '#d7cee2',
      'layer-edge': '#4159a3',
      band: ['#3a8ad8', '#a8d8f8', '#ffffff', '#f0c040'],
    },
    zones: {
      left: zone('#d5e2f5', '#dce9fc', '#e4efff', '#cfdbee', '#becadd', '#a4afc2', '#6f7a8b'),
      middle: zone('#cbe7e0', '#d2eee7', '#d8f4ed', '#c4e0d9', '#b4cfc8', '#99b4ad', '#667e79'),
      right: zone('#f4dcd3', '#fbe3da', '#ffe9e2', '#eed5cc', '#dcc4bb', '#c1aaa1', '#8a746d'),
      bar: zone('#e4dff1', '#ebe5f8', '#f0ebfd', '#ddd8e9', '#cbc6d8', '#b1acbd', '#7c7687'),
    },
    tints: { left: [260, 0.03], middle: [180, 0.03], right: [40, 0.03], bar: [300, 0.025] },
  },
  /**
   * Chandni (Nature): moonlight (chandni): silver and night blue. Light, at the stone level. Moving: the moon
   * glows softly at the header’s end.
   */
  {
    id: 'chandni',
    name: 'Chandni',
    base: 'light',
    family: 'Nature',
    moving: {
      words: 'the moon glows softly at the header’s end',
      kinds: ['glow'],
      touch: '#565a6b',
    },
    colours: {
      ink: '#ddd8eb',
      panel: '#e4e1ed',
      'panel-2': '#eae7f3',
      'panel-3': '#d6d3df',
      line: '#c6c2ce',
      'line-strong': '#aba9b2',
      field: '#77757b',
      fg: '#232228',
      muted: '#44414c',
      faint: '#5a5464',
      accent: '#3a4ab8',
      'primary-hi': '#457a9b',
      primary: '#3d7292',
      'primary-lo': '#306584',
      'on-primary': '#ffffff',
      'primary-edge': '#457a9b',
      ...LIGHT_STATES,
      next: '#7a3100',
      'next-fg': '#984300',
      warning: '#352300',
      danger: '#b51518',
      rec: '#b11c1d',
    },
    decoration: {
      header: '#17133d',
      'on-header': '#f2f3fc',
      'on-header-muted': '#d0d3f0',
      'header-ring': '#f2f3fc',
      'header-field': '#d0d3f0',
      second: '#494984',
      heading: '#30124b',
      'header-2': '#271d54',
      strip: '#e4d7e5',
      'strip-2': '#c9e0e1',
      layer: '#c0d7cb',
      'layer-edge': '#575392',
      band: ['#1a2050', '#c8c8e8', '#f8f8ff'],
    },
    zones: {
      left: zone('#dfd8e9', '#e7e0f1', '#ede6f7', '#d9d2e3', '#c8c1d2', '#afa8b8', '#7a7383'),
      middle: zone('#d1dce7', '#d9e4f0', '#dfeaf6', '#cbd6e1', '#bac6d1', '#a0acb6', '#6d7782'),
      right: zone('#e0d8e5', '#e8e0ed', '#eee6f3', '#dad2df', '#c9c1cf', '#afa8b4', '#7b737f'),
      bar: zone('#ccdfdc', '#d4e7e4', '#daedea', '#c6d9d6', '#b5c8c5', '#9caeab', '#697978'),
    },
    tints: { left: [305, 0.025], middle: [247, 0.02], right: [312, 0.02], bar: [188, 0.02] },
  },
  /**
   * Ratna (Jewels): gems on velvet: emerald, sapphire, ruby, gold and pearl. Dark, at the twilight level.
   */
  {
    id: 'ratna',
    name: 'Ratna',
    base: 'dark',
    family: 'Jewels',
    colours: {
      ink: '#402f45',
      panel: '#46344a',
      'panel-2': '#4b3850',
      'panel-3': '#513f56',
      line: '#604f65',
      'line-strong': '#75667a',
      field: '#9a8e9d',
      fg: '#faf5fb',
      muted: '#dad3dd',
      faint: '#bdb3c0',
      accent: '#a8e6d0',
      'primary-hi': '#9afef4',
      primary: '#8ef2e8',
      'primary-lo': '#7fe3d9',
      'on-primary': '#011312',
      'primary-edge': '#9afef4',
      ...COMFORT_DARK_STATES,
      'next-fg': '#ff9a39',
      warning: '#ffe97e',
      danger: '#ff9795',
      rec: '#ff9891',
    },
    decoration: {
      header: '#0a4b34',
      'on-header': '#ecf6f1',
      'on-header-muted': '#bcdccb',
      'header-ring': '#ecf6f1',
      'header-field': '#bcdccb',
      second: '#fdc8d9',
      heading: '#96e3bb',
      'header-2': '#0e3073',
      strip: '#59354a',
      'strip-2': '#4a395b',
      layer: '#314b38',
      'layer-edge': '#e9c67d',
      band: ['#1f8a5a', '#2a4fb8', '#b8143a', '#e8b84a', '#f4efe6'],
    },
    zones: {
      left: zone('#22364e', '#273b54', '#2b4059', '#31465f', '#415670', '#566d87', '#7d94b0'),
      middle: zone('#163b2e', '#1b4033', '#204537', '#274c3e', '#375c4e', '#4c7263', '#739b8a'),
      right: zone('#4b2b37', '#51303d', '#553541', '#5d3b48', '#6d4b57', '#85616e', '#ae8895'),
      bar: zone('#43321a', '#48371f', '#4c3c23', '#534229', '#635239', '#7a684e', '#a29074'),
    },
    tints: { left: [253, 0.05], middle: [167, 0.05], right: [356, 0.05], bar: [77, 0.045] },
  },
  /**
   * Manek (Jewels): ruby (manek): deep crimson with gold and pearl. Dark, at the night level. Moving: a sparkle
   * crosses the band now and then.
   */
  {
    id: 'manek',
    name: 'Manek',
    base: 'dark',
    family: 'Jewels',
    moving: {
      words: 'a sparkle crosses the band now and then',
      kinds: ['sparkle'],
    },
    colours: {
      ink: '#491f25',
      panel: '#4e252a',
      'panel-2': '#542a2f',
      'panel-3': '#5c3136',
      line: '#6c4448',
      'line-strong': '#825b5f',
      field: '#9f8789',
      fg: '#f7eeee',
      muted: '#d7c9c9',
      faint: '#bca9ab',
      accent: '#ffd0a0',
      'primary-hi': '#e9c8de',
      primary: '#ddbdd3',
      'primary-lo': '#ceafc4',
      'on-primary': '#140d12',
      'primary-edge': '#e9c8de',
      ...COMFORT_DARK_STATES,
      next: '#fdc495',
      warning: '#c5aa00',
      danger: '#ff8786',
      rec: '#ff8882',
    },
    decoration: {
      header: '#780035',
      'on-header': '#fcf1f3',
      'on-header-muted': '#eeccd2',
      'header-ring': '#fcf1f3',
      'header-field': '#eeccd2',
      second: '#d7e690',
      heading: '#f4b4e6',
      'header-2': '#49003e',
      strip: '#542c26',
      'strip-2': '#353356',
      layer: '#593649',
      'layer-edge': '#c8c3aa',
      band: ['#9b111e', '#e0b84a', '#f4ead8', '#9b111e'],
    },
    zones: {
      left: zone('#432229', '#48282e', '#4e2d33', '#56333a', '#69454c', '#815b62', '#ab8389'),
      middle: zone('#352641', '#3b2b46', '#40304b', '#473753', '#594865', '#6f5f7c', '#9887a6'),
      right: zone('#3f2428', '#442a2e', '#4a2f33', '#52363a', '#64474b', '#7c5d61', '#a58588'),
      bar: zone('#202c40', '#253146', '#2a374b', '#313e53', '#424f65', '#58667c', '#7f8ea6'),
    },
    tints: { left: [8, 0.05], middle: [310, 0.05], right: [10, 0.04], bar: [260, 0.04] },
  },
  /**
   * Panna (Jewels): emerald (panna): deep green with gold. Dark, at the twilight level. Moving: a sparkle crosses
   * the band now and then.
   */
  {
    id: 'panna',
    name: 'Panna',
    base: 'dark',
    family: 'Jewels',
    moving: {
      words: 'a sparkle crosses the band now and then',
      kinds: ['sparkle'],
    },
    colours: {
      ink: '#003d2a',
      panel: '#09432f',
      'panel-2': '#104834',
      'panel-3': '#184e3a',
      line: '#305e4b',
      'line-strong': '#4b7361',
      field: '#80978c',
      fg: '#eff8f4',
      muted: '#ccd8d2',
      faint: '#a9bab1',
      accent: '#9ff0d0',
      'primary-hi': '#ffffff',
      primary: '#f2fffe',
      'primary-lo': '#e3f0ef',
      'on-primary': '#0d1010',
      'primary-edge': '#ffffff',
      ...COMFORT_DARK_STATES,
      next: '#e98b00',
      'next-fg': '#ff9a39',
      warning: '#fbc044',
      danger: '#ff9795',
      rec: '#ff9891',
    },
    decoration: {
      header: '#007852',
      'on-header': '#ffffff',
      'on-header-muted': '#d7f8e6',
      'header-ring': '#ffffff',
      'header-field': '#d7f8e6',
      second: '#f5f893',
      heading: '#97dbd3',
      'header-2': '#004835',
      strip: '#094944',
      'strip-2': '#4a4017',
      layer: '#33415c',
      'layer-edge': '#f1c792',
      band: ['#0b6e4f', '#2fa36b', '#e8d48a'],
    },
    zones: {
      left: zone('#223a20', '#284025', '#2d452a', '#324b30', '#425b3f', '#577154', '#7e997a'),
      middle: zone('#123a37', '#19403d', '#1e4542', '#244b48', '#355c59', '#4a726e', '#719a95'),
      right: zone('#283923', '#2d3f28', '#32432c', '#384932', '#485a42', '#5d7057', '#83987d'),
      bar: zone('#453020', '#4b3626', '#4f3b2a', '#564030', '#675140', '#7d6654', '#a68e7b'),
    },
    tints: { left: [142, 0.055], middle: [188, 0.045], right: [138, 0.045], bar: [60, 0.04] },
  },
  /**
   * Neelam (Jewels): sapphire (neelam): royal blue with gold. Dark, at the twilight level. Moving: a sparkle
   * crosses the band now and then.
   */
  {
    id: 'neelam',
    name: 'Neelam',
    base: 'dark',
    family: 'Jewels',
    moving: {
      words: 'a sparkle crosses the band now and then',
      kinds: ['sparkle'],
    },
    colours: {
      ink: '#0a3855',
      panel: '#103d5b',
      'panel-2': '#164260',
      'panel-3': '#1e4967',
      line: '#335975',
      'line-strong': '#4d6e88',
      field: '#8294a2',
      fg: '#f0f7fc',
      muted: '#ccd7df',
      faint: '#aab8c3',
      accent: '#9cc3ff',
      'primary-hi': '#eeecad',
      primary: '#e2e0a2',
      'primary-lo': '#d3d194',
      'on-primary': '#111004',
      'primary-edge': '#eeecad',
      ...COMFORT_DARK_STATES,
      'next-fg': '#ff9a39',
      warning: '#ffd661',
      danger: '#ff9997',
      rec: '#ff9891',
    },
    decoration: {
      header: '#191fa1',
      'on-header': '#f0f4fc',
      'on-header-muted': '#cad5f0',
      'header-ring': '#f0f4fc',
      'header-field': '#cad5f0',
      second: '#fbfcff',
      heading: '#95c7e8',
      'header-2': '#0f1277',
      strip: '#433b5e',
      'strip-2': '#4d3859',
      layer: '#22445e',
      'layer-edge': '#e8c870',
      band: ['#0f2a8a', '#3a6ad8', '#c8d8ff', '#e8c060'],
    },
    zones: {
      left: zone('#1e3653', '#233b58', '#283f5e', '#2f4665', '#3e5676', '#536c8d', '#7994b6'),
      middle: zone('#2c334f', '#313854', '#363d5a', '#3d4461', '#4c5472', '#616988', '#8791b1'),
      right: zone('#0e3a44', '#143f4a', '#19444f', '#214b55', '#315b66', '#46707b', '#6d99a4'),
      bar: zone('#453026', '#4a352b', '#4f3a2f', '#564135', '#675045', '#7d655a', '#a58d80'),
    },
    tints: { left: [255, 0.06], middle: [272, 0.05], right: [216, 0.05], bar: [49, 0.035] },
  },
  /**
   * Moti (Jewels): pearl (moti): soft lustrous whites, pinks and greys. Light, at the stone level. Moving: a soft
   * lustre passes along the band.
   */
  {
    id: 'moti',
    name: 'Moti',
    base: 'light',
    family: 'Jewels',
    moving: {
      words: 'a soft lustre passes along the band',
      kinds: ['glint'],
    },
    colours: {
      ink: '#e3d6e4',
      panel: '#e7e0e7',
      'panel-2': '#ede7ee',
      'panel-3': '#d9d3da',
      line: '#c8c2c8',
      'line-strong': '#aea8ae',
      field: '#787579',
      fg: '#252126',
      muted: '#484049',
      faint: '#5f5360',
      accent: '#3a4ab8',
      'primary-hi': '#55395f',
      primary: '#4b3055',
      'primary-lo': '#3f2449',
      'on-primary': '#ffffff',
      'primary-edge': '#55395f',
      ...LIGHT_STATES,
      next: '#7a3100',
      'next-fg': '#984300',
      warning: '#231d00',
      danger: '#b51518',
      rec: '#b11c1d',
    },
    decoration: {
      header: '#a990be',
      'on-header': '#0d0811',
      'on-header-muted': '#332a39',
      'header-ring': '#0d0811',
      'header-field': '#332a39',
      second: '#69416e',
      heading: '#7b3f6d',
      'header-2': '#dbafbe',
      strip: '#e1d8e4',
      'strip-2': '#dadae8',
      layer: '#e2ccd8',
      'layer-edge': '#7e4d67',
      band: ['#f4eef4', '#e0d8e8', '#c8c0d8', '#f8f0e8'],
    },
    zones: {
      left: zone('#e5d6df', '#eddee8', '#f4e5ee', '#e0d1da', '#cec0c9', '#b4a6af', '#7f727b'),
      middle: zone('#d5dae8', '#dde2f1', '#e4e9f7', '#d0d5e3', '#bfc4d1', '#a5aab7', '#717682'),
      right: zone('#e7d7d1', '#efdfd9', '#f6e6e0', '#e2d2cc', '#d1c1bb', '#b6a7a1', '#81736e'),
      bar: zone('#cbdede', '#d3e6e6', '#daeded', '#c6d9d9', '#b5c8c8', '#9caeae', '#69797a'),
    },
    tints: { left: [340, 0.02], middle: [270, 0.02], right: [40, 0.02], bar: [199, 0.02] },
  },
  /**
   * Pukhraj (Jewels): yellow sapphire (pukhraj): honey and topaz. Dark, at the twilight level.
   */
  {
    id: 'pukhraj',
    name: 'Pukhraj',
    base: 'dark',
    family: 'Jewels',
    colours: {
      ink: '#483011',
      panel: '#4e3517',
      'panel-2': '#533a1b',
      'panel-3': '#594021',
      line: '#685135',
      'line-strong': '#7c674e',
      field: '#9f8f7f',
      fg: '#fbf5ef',
      muted: '#dcd4ca',
      faint: '#bfb4a7',
      accent: '#a8d8ff',
      'primary-hi': '#ffffff',
      primary: '#f6fdff',
      'primary-lo': '#e7eef0',
      'on-primary': '#0e1010',
      'primary-edge': '#ffffff',
      ...COMFORT_DARK_STATES,
      next: '#fa8f19',
      'next-fg': '#ff9a39',
      warning: '#dfc176',
      danger: '#ff9795',
      rec: '#ff9891',
    },
    decoration: {
      header: '#f5ba00',
      'on-header': '#201b11',
      'on-header-muted': '#3f3726',
      'header-ring': '#201b11',
      'header-field': '#3f3726',
      second: '#fcffca',
      heading: '#f5f994',
      'header-2': '#da9b00',
      strip: '#3a441e',
      'strip-2': '#5e3531',
      layer: '#573746',
      'layer-edge': '#eefffe',
      band: ['#e8b820', '#f4d470', '#8a6410'],
    },
    zones: {
      left: zone('#3d3419', '#43391e', '#483e22', '#4d4428', '#5e5438', '#736a4c', '#9c9173'),
      middle: zone('#42321a', '#48371f', '#4d3c23', '#534229', '#645239', '#79684d', '#a28f73'),
      right: zone('#3d341c', '#423921', '#473e26', '#4d442c', '#5e543b', '#736a50', '#9b9177'),
      bar: zone('#1d393d', '#223e43', '#274349', '#2d494f', '#3d595f', '#526f75', '#78979d'),
    },
    tints: { left: [92, 0.045], middle: [77, 0.045], right: [90, 0.04], bar: [210, 0.035] },
  },
  /**
   * Heera (Jewels): diamond (heera): icy clear with a prism's glints. Dark, at the night level. Moving: a glint
   * sweeps the band and the header.
   */
  {
    id: 'heera',
    name: 'Heera',
    base: 'dark',
    family: 'Jewels',
    moving: {
      words: 'a glint sweeps along the band',
      kinds: ['glint'],
    },
    colours: {
      ink: '#192f36',
      panel: '#1e353b',
      'panel-2': '#233a40',
      'panel-3': '#2a4147',
      line: '#3d5257',
      'line-strong': '#56686e',
      field: '#819094',
      fg: '#e9f2f4',
      muted: '#c0ced2',
      faint: '#9eb1b6',
      accent: '#c0d8ff',
      'primary-hi': '#ffffff',
      primary: '#fafcff',
      'primary-lo': '#ebedf0',
      'on-primary': '#0f0f10',
      'primary-edge': '#ffffff',
      ...COMFORT_DARK_STATES,
      danger: '#ff8786',
      rec: '#ff8882',
    },
    decoration: {
      header: '#211a37',
      'on-header': '#f4f3fb',
      'on-header-muted': '#d6d1ee',
      'header-ring': '#f4f3fb',
      'header-field': '#d6d1ee',
      second: '#cffffc',
      heading: '#cdcafd',
      'header-2': '#433d5c',
      strip: '#103c46',
      'strip-2': '#462f47',
      layer: '#254457',
      'layer-edge': '#fbfcff',
      band: ['#a8e8ff', '#ffc8f0', '#fff0a8', '#c8b8ff', '#ffffff'],
    },
    zones: {
      left: zone('#142f35', '#1a353b', '#1f3a40', '#264147', '#365359', '#4d6970', '#749399'),
      middle: zone('#32283a', '#382d40', '#3d3245', '#44394d', '#564a5e', '#6c6075', '#95899f'),
      right: zone('#1b3025', '#21362b', '#263b30', '#2c4236', '#3d5347', '#536a5d', '#7b9385'),
      bar: zone('#32283a', '#382d40', '#3d3245', '#44394d', '#564a5e', '#6c6075', '#95899f'),
    },
    tints: { left: [212, 0.035], middle: [310, 0.035], right: [160, 0.035], bar: [310, 0.035] },
  },
  /**
   * Neel (Crafts and textiles): indigo dye, with ivory, madder red and gold. Dark, at the twilight level.
   */
  {
    id: 'neel',
    name: 'Neel',
    base: 'dark',
    family: 'Crafts and textiles',
    colours: {
      ink: '#313156',
      panel: '#35375c',
      'panel-2': '#3a3c61',
      'panel-3': '#404268',
      line: '#505275',
      'line-strong': '#666889',
      field: '#8f90a5',
      fg: '#f5f6fd',
      muted: '#d3d5e0',
      faint: '#b3b5c4',
      accent: '#a9c8ff',
      'primary-hi': '#fff6e9',
      primary: '#ffe8c8',
      'primary-lo': '#f0d9ba',
      'on-primary': '#130f08',
      'primary-edge': '#fff6e9',
      ...COMFORT_DARK_STATES,
      next: '#f58e02',
      'next-fg': '#ff9a39',
      warning: '#edbf71',
      danger: '#ff9795',
      rec: '#ff9891',
    },
    decoration: {
      header: '#551a14',
      'on-header': '#fcf2f0',
      'on-header-muted': '#efcdc7',
      'header-ring': '#fcf2f0',
      'header-field': '#efcdc7',
      second: '#80cec4',
      heading: '#c8d0ff',
      'header-2': '#1b257c',
      strip: '#443b5e',
      'strip-2': '#1d445c',
      layer: '#353d71',
      'layer-edge': '#e1c479',
      band: ['#2e3a9a', '#f3ead2', '#b8432f', '#d9a62e', '#2e3a9a'],
    },
    zones: {
      left: zone('#253454', '#2a3a5a', '#2f3f5f', '#354566', '#435577', '#586a8e', '#7f92b8'),
      middle: zone('#4d2c24', '#52322a', '#58362e', '#5e3d34', '#6f4c44', '#866259', '#af897e'),
      right: zone('#39351d', '#3e3b21', '#433f26', '#49462c', '#59553c', '#6f6b51', '#969376'),
      bar: zone('#193940', '#1e3f45', '#23444a', '#2a4a51', '#385a60', '#4e6f77', '#75989f'),
    },
    tints: { left: [263, 0.06], middle: [35, 0.05], right: [102, 0.04], bar: [212, 0.04] },
  },
  /**
   * Mehndi (Crafts and textiles): henna leaves and the warm stain they leave. Light, at the stone level.
   */
  {
    id: 'mehndi',
    name: 'Mehndi',
    base: 'light',
    family: 'Crafts and textiles',
    colours: {
      ink: '#d6deb9',
      panel: '#dfe5cb',
      'panel-2': '#e5ecd2',
      'panel-3': '#d2d7be',
      line: '#c1c7b0',
      'line-strong': '#a7ac99',
      field: '#74786a',
      fg: '#21231c',
      muted: '#414438',
      faint: '#555948',
      accent: '#1b4bd5',
      'primary-hi': '#4e2f15',
      primary: '#44260b',
      'primary-lo': '#381b01',
      'on-primary': '#ffffff',
      'primary-edge': '#4e2f15',
      ...LIGHT_STATES,
      next: '#7a3100',
      'next-fg': '#984300',
      warning: '#847253',
      danger: '#b51518',
      rec: '#b11c1d',
    },
    decoration: {
      header: '#3a4709',
      'on-header': '#f2f5ec',
      'on-header-muted': '#cfd8bc',
      'header-ring': '#f2f5ec',
      'header-field': '#cfd8bc',
      second: '#013400',
      heading: '#693c30',
      'header-2': '#6c2a06',
      strip: '#e8dbb6',
      'strip-2': '#e2dcb6',
      layer: '#e2cfb6',
      'layer-edge': '#005a50',
      band: ['#6b7a2a', '#9a4a2a', '#f3e7c9', '#c0613a'],
    },
    zones: {
      left: zone('#d6dec0', '#dee6c8', '#e5edcf', '#d0d8ba', '#c0c8ab', '#a6ad91', '#73795f'),
      middle: zone('#edd6cb', '#f5ded3', '#fce5da', '#e7d0c5', '#d6c0b5', '#bca69b', '#877268'),
      right: zone('#c7e1d0', '#cfe9d8', '#d6efdf', '#c1dbca', '#b1cbbb', '#97b0a0', '#647b6d'),
      bar: zone('#edd7bf', '#f5dfc7', '#fce6ce', '#e7d1b9', '#d7c1aa', '#bca790', '#87725d'),
    },
    tints: { left: [119, 0.04], middle: [46, 0.03], right: [158, 0.035], bar: [68, 0.04] },
  },
  /**
   * Haldi (Crafts and textiles): turmeric's yellow, with marigold and leaf green. Light, at the stone level. Since
   * alpha.28 (the owner, 11 Dec: “Haldi a bit more yellow”) its surfaces, middle, layer bar and title strips take
   * turmeric a little stronger, each at its own luminance, so it stands apart from White's cream.
   */
  {
    id: 'haldi',
    name: 'Haldi',
    base: 'light',
    family: 'Crafts and textiles',
    colours: {
      ink: '#dfdea0',
      panel: '#e6e5b6',
      'panel-2': '#ebedbd',
      'panel-3': '#d7d9a9',
      line: '#c6c89b',
      'line-strong': '#adac86',
      field: '#767768',
      fg: '#22231c',
      muted: '#434438',
      faint: '#575847',
      accent: '#1c4dd7',
      'primary-hi': '#511177',
      primary: '#47006c',
      'primary-lo': '#380057',
      'on-primary': '#ffffff',
      'primary-edge': '#511177',
      ...LIGHT_STATES,
      next: '#7a3100',
      'next-fg': '#984300',
      warning: '#847253',
      danger: '#b51518',
      rec: '#b11c1d',
    },
    decoration: {
      header: '#f7dc40',
      'on-header': '#29271b',
      'on-header-muted': '#494633',
      'header-ring': '#29271b',
      'header-field': '#494633',
      second: '#30428b',
      heading: '#492802',
      'header-2': '#fcce58',
      strip: '#d2e3a7',
      'strip-2': '#eedba2',
      layer: '#e4cfad',
      'layer-edge': '#006576',
      band: ['#f2c230', '#ff9a1f', '#3a8f3a', '#ffffff'],
    },
    zones: {
      left: zone('#cae1c9', '#d2e9d0', '#d9f0d7', '#c6dcc4', '#b5cbb3', '#9ab099', '#677b66'),
      middle: zone('#eeda9e', '#f7e1a6', '#fee9ac', '#e9d599', '#d8c489', '#bda96e', '#88743b'),
      right: zone('#ecd6d5', '#f4dedd', '#fbe5e4', '#e7d1d0', '#d6c0bf', '#bba5a4', '#857171'),
      bar: zone('#f6d5b6', '#fdddbd', '#ffe6cd', '#f1d0b1', '#dfc0a1', '#c3a587', '#8d7054'),
    },
    tints: { left: [143, 0.04], middle: [91, 0.08], right: [20, 0.025], bar: [66, 0.055] },
  },
  /**
   * Bandhani (Crafts and textiles): bandhani tie-dye: red, yellow, green and white dots; colours only. Light, at
   * the paper level.
   */
  {
    id: 'bandhani',
    name: 'Bandhani',
    base: 'light',
    family: 'Crafts and textiles',
    colours: {
      ink: '#ffd7df',
      panel: '#fce1e6',
      'panel-2': '#ffe8ec',
      'panel-3': '#eed4d9',
      line: '#dac3c8',
      'line-strong': '#bda9ad',
      field: '#847579',
      fg: '#2b2425',
      muted: '#504245',
      faint: '#685459',
      accent: '#1d4ed8',
      'primary-hi': '#2a1899',
      primary: '#24048d',
      'primary-lo': '#1b0073',
      'on-primary': '#ffffff',
      'primary-edge': '#2a1899',
      ...LIGHT_STATES,
      next: '#7a3100',
      'next-fg': '#9e4600',
      warning: '#352300',
    },
    decoration: {
      header: '#390018',
      'on-header': '#fcf1f3',
      'on-header-muted': '#eeccd4',
      'header-ring': '#fcf1f3',
      'header-field': '#eeccd4',
      second: '#9e0079',
      heading: '#7d025b',
      'header-2': '#760028',
      strip: '#f7d8e3',
      'strip-2': '#f4dcc5',
      layer: '#b7d8d6',
      'layer-edge': '#6c7a56',
      band: ['#c8102e', '#ffffff', '#f2c230', '#ffffff', '#1f8a3a'],
    },
    zones: {
      left: zone('#f5dae8', '#fce1ef', '#ffe8f4', '#eed4e2', '#dcc2cf', '#c1a7b4', '#8a727f'),
      middle: zone('#ece1c4', '#f3e7ca', '#f9edd0', '#e5dabd', '#d3c8ac', '#b9ad92', '#82785e'),
      right: zone('#d9e5cd', '#dfecd3', '#e5f2d9', '#d2dfc7', '#c0cdb5', '#a6b29b', '#717c67'),
      bar: zone('#f3dbe5', '#fae2ec', '#ffe8f2', '#edd4df', '#dac3cd', '#bfa8b1', '#88737c'),
    },
    tints: { left: [345, 0.035], middle: [88, 0.04], right: [130, 0.035], bar: [350, 0.03] },
  },
  /**
   * Patola (Crafts and textiles): Patan's patola double ikat: red, green, yellow, white and black; colours only.
   * Dark, at the twilight level.
   */
  {
    id: 'patola',
    name: 'Patola',
    base: 'dark',
    family: 'Crafts and textiles',
    colours: {
      ink: '#253a1f',
      panel: '#2a4025',
      'panel-2': '#2f4529',
      'panel-3': '#354b2f',
      line: '#465b41',
      'line-strong': '#5d7058',
      field: '#889684',
      fg: '#f2f8f1',
      muted: '#d0d8ce',
      faint: '#aeb9ab',
      accent: '#a8d8ff',
      'primary-hi': '#ffffff',
      primary: '#fff6c0',
      'primary-lo': '#f0e7b2',
      'on-primary': '#121005',
      'primary-edge': '#ffffff',
      ...COMFORT_DARK_STATES,
      'next-fg': '#ff9a39',
      warning: '#fbd500',
      danger: '#ff9997',
      rec: '#ff9891',
    },
    decoration: {
      header: '#a11f42',
      'on-header': '#fff7f8',
      'on-header-muted': '#efcccf',
      'header-ring': '#fff7f8',
      'header-field': '#efcccf',
      second: '#feb8ea',
      heading: '#fdf8c2',
      'header-2': '#2e5f36',
      strip: '#5b3545',
      'strip-2': '#424219',
      layer: '#51394f',
      'layer-edge': '#fff7e2',
      band: ['#b01e2e', '#1f7a4a', '#f2c230', '#ffffff', '#2a2a6a'],
    },
    zones: {
      left: zone('#2e381e', '#343d23', '#394228', '#3f482e', '#4f593e', '#646e52', '#8b9779'),
      middle: zone('#4c2c26', '#53312b', '#583730', '#5f3c36', '#704c46', '#87615a', '#b18981'),
      right: zone('#33371b', '#393c20', '#3e4125', '#44472b', '#53583b', '#696d50', '#909576'),
      bar: zone('#3c3046', '#41364c', '#463a51', '#4c4057', '#5c5168', '#72667e', '#9a8ea7'),
    },
    tints: { left: [125, 0.045], middle: [31, 0.05], right: [115, 0.045], bar: [308, 0.04] },
  },
  /**
   * Ajrakh (Crafts and textiles): ajrakh block print: indigo and madder red on black and white; colours only.
   * Dark, at the night level.
   */
  {
    id: 'ajrakh',
    name: 'Ajrakh',
    base: 'dark',
    family: 'Crafts and textiles',
    colours: {
      ink: '#252c40',
      panel: '#2a3146',
      'panel-2': '#2e364b',
      'panel-3': '#353d53',
      line: '#474f63',
      'line-strong': '#5e6578',
      field: '#878d9c',
      fg: '#edf0f7',
      muted: '#c8ccd7',
      faint: '#a8aebc',
      accent: '#a8c0ff',
      'primary-hi': '#dcc7ff',
      primary: '#d2b9fb',
      'primary-lo': '#c4abec',
      'on-primary': '#120c1a',
      'primary-edge': '#dcc7ff',
      ...COMFORT_DARK_STATES,
      next: '#ffae81',
      warning: '#c8b222',
      danger: '#ff8786',
      rec: '#ff8882',
    },
    decoration: {
      header: '#861703',
      'on-header': '#fcf2ef',
      'on-header-muted': '#efcdc5',
      'header-ring': '#fcf2ef',
      'header-field': '#efcdc5',
      second: '#ffcac8',
      heading: '#fadaac',
      'header-2': '#121f67',
      strip: '#4f3016',
      'strip-2': '#3c3253',
      layer: '#573844',
      'layer-edge': '#d7d3c3',
      band: ['#1a2a6a', '#a8281a', '#f4ead8', '#1a1a1a'],
    },
    zones: {
      left: zone('#1d2d40', '#223245', '#27374a', '#2e3e52', '#3f5064', '#54677c', '#7c8fa5'),
      middle: zone('#412427', '#47292c', '#4c2e31', '#543538', '#674649', '#7f5c5f', '#a98486'),
      right: zone('#192f3b', '#1f3440', '#233945', '#2a404d', '#3c525f', '#516876', '#78919f'),
      bar: zone('#372a1c', '#3c2f21', '#413426', '#483b2d', '#5a4d3e', '#716253', '#998b7a'),
    },
    tints: { left: [252, 0.04], middle: [14, 0.045], right: [233, 0.035], bar: [70, 0.03] },
  },
  /**
   * Kalamkari (Crafts and textiles): kalamkari painting: kalam black, rust, indigo and mustard on cream; colours
   * only. Light, at the stone level.
   */
  {
    id: 'kalamkari',
    name: 'Kalamkari',
    base: 'light',
    family: 'Crafts and textiles',
    colours: {
      ink: '#edd8b0',
      panel: '#eee1c6',
      'panel-2': '#f6e7cd',
      'panel-3': '#e1d3b9',
      line: '#cfc3ac',
      'line-strong': '#b3a995',
      field: '#7d7567',
      fg: '#25221b',
      muted: '#474237',
      faint: '#5e5646',
      accent: '#1b4bd5',
      'primary-hi': '#8a1710',
      primary: '#7e0403',
      'primary-lo': '#6a0000',
      'on-primary': '#ffffff',
      'primary-edge': '#8a1710',
      ...LIGHT_STATES,
      next: '#7a3100',
      'next-fg': '#984300',
      warning: '#847253',
      danger: '#b51518',
      rec: '#b11c1d',
    },
    decoration: {
      header: '#2a0e00',
      'on-header': '#fbf2ed',
      'on-header-muted': '#eccfbf',
      'header-ring': '#fbf2ed',
      'header-field': '#eccfbf',
      second: '#9c2549',
      heading: '#5a0b24',
      'header-2': '#621107',
      strip: '#d8dec1',
      'strip-2': '#e9d9c2',
      layer: '#cbd1e6',
      'layer-edge': '#4d2360',
      band: ['#2a3a7a', '#a84a1a', '#d8a830', '#2a2018'],
    },
    zones: {
      left: zone('#edd7c5', '#f6decd', '#fce5d3', '#e7d1bf', '#d7c1af', '#bca695', '#867262'),
      middle: zone('#ead7c8', '#f2dfcf', '#f9e6d6', '#e5d1c2', '#d4c1b2', '#b9a798', '#847265'),
      right: zone('#d4dbec', '#dce2f4', '#e2e9fa', '#ced5e6', '#bec4d6', '#a4aaba', '#707585'),
      bar: zone('#cfdfcc', '#d7e7d4', '#deeddb', '#c9d9c6', '#b9c9b6', '#a0ae9d', '#6b7969'),
    },
    tints: { left: [60, 0.035], middle: [60, 0.03], right: [270, 0.025], bar: [141, 0.03] },
  },
  /**
   * Madhubani (Crafts and textiles): Madhubani painting: bright red, yellow, green, blue and pink on paper;
   * colours only. Light, at the paper level.
   */
  {
    id: 'madhubani',
    name: 'Madhubani',
    base: 'light',
    family: 'Crafts and textiles',
    colours: {
      ink: '#ede0c4',
      panel: '#efe7d4',
      'panel-2': '#f5edda',
      'panel-3': '#e2dac8',
      line: '#cfc8b8',
      'line-strong': '#b4ad9f',
      field: '#7d796f',
      fg: '#28261f',
      muted: '#4a453a',
      faint: '#605949',
      accent: '#1d4ed8',
      'primary-hi': '#638cc0',
      primary: '#5981b5',
      'primary-lo': '#567fb2',
      'on-primary': '#07101b',
      'primary-edge': '#5880b3',
      ...LIGHT_STATES,
      next: '#7a3100',
      'next-fg': '#9e4600',
      warning: '#352300',
    },
    decoration: {
      header: '#203093',
      'on-header': '#f0f4fc',
      'on-header-muted': '#cad5f0',
      'header-ring': '#f0f4fc',
      'header-field': '#cad5f0',
      second: '#a50073',
      heading: '#4d477e',
      'header-2': '#280814',
      strip: '#f8d9d6',
      'strip-2': '#c1e8e2',
      layer: '#e1ccde',
      'layer-edge': '#a25771',
      band: ['#d82020', '#f8c820', '#1a8a3a', '#1a3a9a', '#e83a8a'],
    },
    zones: {
      left: zone('#dfe4c9', '#e6ebd0', '#ecf1d6', '#d9dec4', '#c7cbb2', '#acb198', '#787b64'),
      middle: zone('#f1dce9', '#f8e2ef', '#fee8f5', '#ead5e2', '#d8c3d0', '#bda8b5', '#877380'),
      right: zone('#cce8d9', '#d2efe0', '#d8f5e6', '#c6e1d3', '#b3cfc1', '#99b4a6', '#657f72'),
      bar: zone('#d3e3f5', '#d9eafb', '#e1f0ff', '#ccddee', '#bacbdc', '#a0b0c0', '#6c7a8a'),
    },
    tints: { left: [115, 0.035], middle: [340, 0.03], right: [164, 0.035], bar: [250, 0.03] },
  },
  /**
   * Warli (Crafts and textiles): Warli painting: rice-white figures on an earthen wall with a geru (red ochre)
   * border; colours only. Dark, at the night level.
   */
  {
    id: 'warli',
    name: 'Warli',
    base: 'dark',
    family: 'Crafts and textiles',
    colours: {
      ink: '#39291b',
      panel: '#3f2e20',
      'panel-2': '#443325',
      'panel-3': '#4b3a2c',
      line: '#5c4c3f',
      'line-strong': '#726257',
      field: '#978b81',
      fg: '#f5efe9',
      muted: '#d4cac2',
      faint: '#b9aba1',
      accent: '#ffd0a8',
      'primary-hi': '#ffffff',
      primary: '#fff1e3',
      'primary-lo': '#f0e2d4',
      'on-primary': '#120f0c',
      'primary-edge': '#ffffff',
      ...COMFORT_DARK_STATES,
      next: '#e98b00',
      warning: '#febf12',
      danger: '#ff8584',
      rec: '#ff8882',
    },
    decoration: {
      header: '#d36645',
      'on-header': '#000000',
      'on-header-muted': '#26150f',
      'header-ring': '#000000',
      'header-field': '#26150f',
      second: '#d1d08e',
      heading: '#ffd2cc',
      'header-2': '#d36645',
      strip: '#3f2e20',
      'strip-2': '#3f2e20',
      layer: '#314024',
      'layer-edge': '#e5d6cb',
      band: ['#a8461e', '#f8f0e0', '#6a5a3a', '#f8f0e0', '#a8461e'],
    },
    zones: {
      left: zone('#3f2521', '#452a26', '#4a2f2b', '#523632', '#644843', '#7b5e59', '#a68680'),
      middle: zone('#3f2526', '#452a2b', '#4a2f30', '#523636', '#654748', '#7c5d5e', '#a68686'),
      right: zone('#302c17', '#35311c', '#3a3621', '#413d28', '#534f39', '#69654f', '#918e75'),
      bar: zone('#18302c', '#1d3531', '#223a36', '#29423c', '#3a544e', '#516a65', '#77938c'),
    },
    tints: { left: [30, 0.04], middle: [18, 0.04], right: [100, 0.035], bar: [180, 0.032] },
  },
  /**
   * Saffron (Mandir materials): bhagwa: warm saffron-brown, kesar red, turmeric and the olive of neem leaves.
   * Dark, at the twilight level.
   */
  {
    id: 'saffron',
    name: 'Saffron',
    base: 'dark',
    family: 'Mandir materials',
    colours: {
      ink: '#4a2e21',
      panel: '#503327',
      'panel-2': '#55382b',
      'panel-3': '#5c3e31',
      line: '#6a4f43',
      'line-strong': '#7f655a',
      field: '#a28e85',
      fg: '#fdf5f1',
      muted: '#dfd3cd',
      faint: '#c3b3ab',
      accent: '#ffc58a',
      'primary-hi': '#ffaa51',
      primary: '#fc9a1e',
      'primary-lo': '#eb8c00',
      'on-primary': '#180c03',
      'primary-edge': '#ffaa51',
      ...COMFORT_DARK_STATES,
      'next-fg': '#ff9a39',
      warning: '#feed8c',
      danger: '#ff94bb',
      'danger-fg': '#ffc2d8',
      rec: '#ff9891',
    },
    decoration: {
      header: '#974e00',
      'on-header': '#ffffff',
      'on-header-muted': '#ffecdf',
      'header-ring': '#ffffff',
      'header-field': '#ffecdf',
      second: '#fffdfd',
      heading: '#e5b3a4',
      'header-2': '#8a6100',
      strip: '#533c18',
      'strip-2': '#454218',
      layer: '#483a5f',
      'layer-edge': '#d5eed8',
      band: ['#d8431c', '#f7923a', '#ffd166', '#f7923a', '#d8431c'],
    },
    zones: {
      left: zone('#482f1a', '#4e341f', '#533924', '#5a3f2a', '#6b4f39', '#81654e', '#ab8d75'),
      middle: zone('#4d2b2c', '#533030', '#583535', '#5f3b3b', '#704b4b', '#876160', '#b18888'),
      right: zone('#40321d', '#463722', '#4b3c26', '#51422c', '#61533c', '#786851', '#a09077'),
      bar: zone('#313720', '#353c25', '#3a412a', '#404830', '#50583f', '#656d54', '#8d967b'),
    },
    tints: { left: [60, 0.05], middle: [20, 0.05], right: [78, 0.04], bar: [122, 0.04] },
  },
  /**
   * Sandalwood (Mandir materials): sandal paste and its warm creams, with the mandir's red and gold in the band.
   * Light, at the paper level.
   */
  {
    id: 'sandalwood',
    name: 'Sandalwood',
    base: 'light',
    family: 'Mandir materials',
    colours: {
      ink: '#fddbc1',
      panel: '#fbe3d2',
      'panel-2': '#ffeada',
      'panel-3': '#edd6c5',
      line: '#d9c5b6',
      'line-strong': '#bcab9e',
      field: '#83776d',
      fg: '#2a2520',
      muted: '#4e443c',
      faint: '#66574b',
      accent: '#0b5e73',
      'primary-hi': '#12567a',
      primary: '#014c70',
      'primary-lo': '#003f5f',
      'on-primary': '#ffffff',
      'primary-edge': '#12567a',
      ...LIGHT_STATES,
      next: '#7a3100',
      'next-fg': '#9e4600',
      warning: '#352300',
      danger: '#a51616',
      'danger-strong': '#a51616',
    },
    decoration: {
      header: '#f3c389',
      'on-header': '#2d261c',
      'on-header-muted': '#504434',
      'header-ring': '#2d261c',
      'header-field': '#504434',
      second: '#006063',
      heading: '#00676e',
      'header-2': '#f6c4ab',
      strip: '#f9dbbe',
      'strip-2': '#f4ddbc',
      layer: '#d2d4b6',
      'layer-edge': '#066a72',
      band: ['#c81d25', '#f1dcb4', '#e8a317', '#f1dcb4', '#c81d25'],
    },
    zones: {
      left: zone('#f3ded0', '#f9e4d6', '#ffeadc', '#ecd6c9', '#d9c5b7', '#bfab9d', '#887569'),
      middle: zone('#e4e3c5', '#eaeacb', '#f0f0d1', '#dddcbe', '#cbcbad', '#b0b093', '#7b7a5f'),
      right: zone('#d2e7d7', '#d8eddd', '#def3e3', '#ccdfd0', '#bacebe', '#9fb3a4', '#6b7d70'),
      bar: zone('#cfe5ed', '#d6ebf3', '#dcf2f9', '#c8dee5', '#b8ccd4', '#9db2b9', '#697c84'),
    },
    tints: { left: [55, 0.03], middle: [106, 0.04], right: [152, 0.03], bar: [222, 0.025] },
  },
  /**
   * Marble (Mandir materials): white mandir marble, cool and quiet, with gold and navy. Light, at the paper
   * level.
   */
  {
    id: 'marble',
    name: 'Marble',
    base: 'light',
    family: 'Mandir materials',
    colours: {
      ink: '#d0e3f7',
      panel: '#dce9f6',
      'panel-2': '#e3effd',
      'panel-3': '#cfdce9',
      line: '#bfcad5',
      'line-strong': '#a5afb9',
      field: '#737a81',
      fg: '#22262c',
      muted: '#3e4750',
      faint: '#4e5b68',
      accent: '#0b5e9e',
      'primary-hi': '#093262',
      primary: '#002958',
      'primary-lo': '#001e45',
      'on-primary': '#ffffff',
      'primary-edge': '#093262',
      ...LIGHT_STATES,
      next: '#7a3100',
      'next-fg': '#9e4600',
      warning: '#352300',
    },
    decoration: {
      header: '#2d3c57',
      'on-header': '#eff4fc',
      'on-header-muted': '#c6d6f0',
      'header-ring': '#eff4fc',
      'header-field': '#c6d6f0',
      second: '#005d79',
      heading: '#455b81',
      'header-2': '#324774',
      strip: '#c5e5f5',
      'strip-2': '#e8dbf6',
      layer: '#e1d0ad',
      'layer-edge': '#5974a3',
      band: ['#c9a227', '#ffffff', '#1b3566', '#ffffff', '#c9a227'],
    },
    zones: {
      left: zone('#d2e4f0', '#d9eaf6', '#dff1fd', '#ccdde9', '#baccd7', '#a0b1bc', '#6c7b86'),
      middle: zone('#e4def1', '#eae5f7', '#f1ebfe', '#ddd8e9', '#ccc6d8', '#b0acbd', '#7b7687'),
      right: zone('#e7e1cb', '#eee8d1', '#f4eed7', '#e1dbc5', '#cfc9b3', '#b4ae99', '#7f7966'),
      bar: zone('#d3e4ea', '#daebf1', '#dff1f7', '#cddee4', '#bbccd2', '#a0b1b6', '#6c7b81'),
    },
    tints: { left: [238, 0.025], middle: [299, 0.025], right: [94, 0.03], bar: [222, 0.02] },
  },
  /**
   * Sandstone (Mandir materials): the mandir's carved pink sandstone. Light, at the stone level.
   */
  {
    id: 'sandstone',
    name: 'Sandstone',
    base: 'light',
    family: 'Mandir materials',
    colours: {
      ink: '#fecfcb',
      panel: '#fbdbd8',
      'panel-2': '#ffe3df',
      'panel-3': '#edceca',
      line: '#d9bebb',
      'line-strong': '#bda5a2',
      field: '#837270',
      fg: '#282120',
      muted: '#4d403e',
      faint: '#665250',
      accent: '#1c4dd7',
      'primary-hi': '#154c69',
      primary: '#07425f',
      'primary-lo': '#003650',
      'on-primary': '#ffffff',
      'primary-edge': '#154c69',
      ...LIGHT_STATES,
      next: '#7a3100',
      'next-fg': '#984300',
      warning: '#847253',
      danger: '#b51518',
      rec: '#b11c1d',
    },
    decoration: {
      header: '#9f4b27',
      'on-header': '#ffffff',
      'on-header-muted': '#ffe1d5',
      'header-ring': '#ffffff',
      'header-field': '#ffe1d5',
      second: '#952f43',
      heading: '#432700',
      'header-2': '#7c3b1a',
      strip: '#f2d4d9',
      'strip-2': '#eed4e2',
      layer: '#c8d2e6',
      'layer-edge': '#365670',
      band: ['#c87a5a', '#e8c0a0', '#8a4030'],
    },
    zones: {
      left: zone('#f2d3d1', '#fbdbda', '#ffe3e1', '#edcecc', '#dcbdbc', '#c1a4a2', '#8b6f6e'),
      middle: zone('#eed4da', '#f6dce2', '#fde3e9', '#e8cfd5', '#d7bec3', '#bda5aa', '#877075'),
      right: zone('#e1dac4', '#eae2cc', '#f1e9d3', '#dcd5bf', '#cbc4ae', '#b2aa95', '#7d7562'),
      bar: zone('#cedce6', '#d7e4ef', '#deebf5', '#c9d7e1', '#b9c6cf', '#a0acb6', '#6b7780'),
    },
    tints: { left: [21, 0.035], middle: [2, 0.03], right: [90, 0.03], bar: [240, 0.02] },
  },
  /**
   * Teak (Mandir materials): carved teak wood: warm browns. Dark, at the twilight level.
   */
  {
    id: 'teak',
    name: 'Teak',
    base: 'dark',
    family: 'Mandir materials',
    colours: {
      ink: '#46310f',
      panel: '#4b3715',
      'panel-2': '#503b19',
      'panel-3': '#574120',
      line: '#655234',
      'line-strong': '#7a684d',
      field: '#9c907e',
      fg: '#faf6ef',
      muted: '#dcd4ca',
      faint: '#beb5a7',
      accent: '#a8d8ff',
      'primary-hi': '#accef1',
      primary: '#a1c3e5',
      'primary-lo': '#93b5d6',
      'on-primary': '#091017',
      'primary-edge': '#accef1',
      ...COMFORT_DARK_STATES,
      next: '#ffae81',
      'next-fg': '#ff9a39',
      warning: '#c8b222',
      danger: '#ff9795',
      rec: '#ff9891',
    },
    decoration: {
      header: '#51230b',
      'on-header': '#fbf2ed',
      'on-header-muted': '#eecec0',
      'header-ring': '#fbf2ed',
      'header-field': '#eecec0',
      second: '#ffcfb7',
      heading: '#f6f6bf',
      'header-2': '#311405',
      strip: '#5e352f',
      'strip-2': '#5b3544',
      layer: '#493a1c',
      'layer-edge': '#ffddd5',
      band: ['#5a3418', '#a8702a', '#e8c890'],
    },
    zones: {
      left: zone('#4a2e23', '#503329', '#54382d', '#5b3e33', '#6c4e43', '#836357', '#ac8b7e'),
      middle: zone('#33371e', '#393c24', '#3d4028', '#43472e', '#54573e', '#696d53', '#909579'),
      right: zone('#482e2e', '#4f3334', '#533738', '#5a3d3e', '#6b4d4d', '#826363', '#aa8a89'),
      bar: zone('#203931', '#263f37', '#2a433b', '#304a41', '#415a51', '#567067', '#7c988d'),
    },
    tints: { left: [42, 0.045], middle: [115, 0.04], right: [19, 0.04], bar: [170, 0.035] },
  },
  /**
   * Pittal (Mandir materials): brass (pittal) lamps and bells, with verdigris. Dark, at the twilight level.
   * Moving: a glint of polished brass passes along the band.
   */
  {
    id: 'pittal',
    name: 'Pittal',
    base: 'dark',
    family: 'Mandir materials',
    moving: {
      words: 'a glint of polished brass passes along the band',
      kinds: ['glint'],
    },
    colours: {
      ink: '#343711',
      panel: '#3a3d18',
      'panel-2': '#3e421d',
      'panel-3': '#444823',
      line: '#545836',
      'line-strong': '#696d4f',
      field: '#91947f',
      fg: '#f5f7ef',
      muted: '#d5d6ca',
      faint: '#b5b7a8',
      accent: '#a8e0d0',
      'primary-hi': '#679b8e',
      primary: '#5d9084',
      'primary-lo': '#54867b',
      'on-primary': '#07120f',
      'primary-edge': '#679b8e',
      ...COMFORT_DARK_STATES,
      'next-fg': '#ff9a39',
      warning: '#ffcb70',
      danger: '#ff9795',
      rec: '#ff9891',
    },
    decoration: {
      header: '#786618',
      'on-header': '#ffffff',
      'on-header-muted': '#f4edce',
      'header-ring': '#ffffff',
      'header-field': '#f4edce',
      second: '#ffe6ce',
      heading: '#fffec6',
      'header-2': '#5f4903',
      strip: '#583a1e',
      'strip-2': '#4f3e17',
      layer: '#2f4126',
      'layer-edge': '#b2e1b0',
      band: ['#b8901a', '#e8c860', '#3fb8a0'],
    },
    zones: {
      left: zone('#3f3319', '#45391e', '#4a3d22', '#504328', '#605438', '#76694d', '#9e9173'),
      middle: zone('#3c3418', '#423a1e', '#463f23', '#4c4528', '#5d5538', '#726a4d', '#9b9273'),
      right: zone('#17393b', '#1d3f41', '#224446', '#284a4c', '#385b5d', '#4d7072', '#74999a'),
      bar: zone('#39351c', '#3f3b22', '#434027', '#49462c', '#59563c', '#6f6b51', '#979377'),
    },
    tints: { left: [86, 0.045], middle: [95, 0.045], right: [200, 0.04], bar: [101, 0.04] },
  },
  /**
   * Tamra (Mandir materials): copper (tamra) vessels, warm and bright, with verdigris. Dark, at the twilight
   * level.
   */
  {
    id: 'tamra',
    name: 'Tamra',
    base: 'dark',
    family: 'Mandir materials',
    colours: {
      ink: '#502c16',
      panel: '#55311b',
      'panel-2': '#5b3620',
      'panel-3': '#613c26',
      line: '#704d39',
      'line-strong': '#846451',
      field: '#a28e82',
      fg: '#fcf5f0',
      muted: '#dfd3cc',
      faint: '#c2b3aa',
      accent: '#a8d8ff',
      'primary-hi': '#e2cdc0',
      primary: '#d7c2b5',
      'primary-lo': '#c8b4a7',
      'on-primary': '#130e0c',
      'primary-edge': '#e2cdc0',
      ...COMFORT_DARK_STATES,
      next: '#e98b00',
      'next-fg': '#ff9a39',
      warning: '#f0c45e',
      danger: '#ff9795',
      rec: '#ff9891',
    },
    decoration: {
      header: '#00554e',
      'on-header': '#ebf6f4',
      'on-header-muted': '#b7dcd6',
      'header-ring': '#ebf6f4',
      'header-field': '#b7dcd6',
      second: '#79d4e4',
      heading: '#ffebc8',
      'header-2': '#00554e',
      strip: '#5d3440',
      'strip-2': '#5c3724',
      layer: '#3c3716',
      'layer-edge': '#adeddc',
      band: ['#b8582a', '#e8905a', '#5aa898'],
    },
    zones: {
      left: zone('#492f1b', '#4e3420', '#543925', '#5a3f2b', '#6b4f3a', '#82644f', '#ab8c75'),
      middle: zone('#462e39', '#4b323e', '#513743', '#573d49', '#684d5a', '#7f6370', '#a88a97'),
      right: zone('#1d393e', '#223e43', '#274349', '#2d494f', '#3d595f', '#526f75', '#79989d'),
      bar: zone('#463023', '#4c3428', '#513a2d', '#583f32', '#684f42', '#806557', '#a88d7e'),
    },
    tints: { left: [58, 0.05], middle: [350, 0.04], right: [210, 0.035], bar: [50, 0.04] },
  },
  /**
   * Gold Leaf (Mandir materials): gold leaf (varakh) on cream, with maroon. Light, at the stone level. Moving: a
   * glint of gold passes along the band.
   */
  {
    id: 'gold-leaf',
    name: 'Gold Leaf',
    base: 'light',
    family: 'Mandir materials',
    moving: {
      words: 'a glint of gold passes along the band',
      kinds: ['glint'],
    },
    colours: {
      ink: '#e3dbb0',
      panel: '#e8e3c6',
      'panel-2': '#efe9cd',
      'panel-3': '#dbd5b9',
      line: '#c9c5ac',
      'line-strong': '#afaa95',
      field: '#797667',
      fg: '#24221c',
      muted: '#454337',
      faint: '#5a5746',
      accent: '#1c4dd7',
      'primary-hi': '#673f44',
      primary: '#5d363b',
      'primary-lo': '#502a30',
      'on-primary': '#ffffff',
      'primary-edge': '#673f44',
      ...LIGHT_STATES,
      next: '#793207',
      'next-fg': '#984300',
      warning: '#302500',
      danger: '#b51518',
      rec: '#b11c1d',
    },
    decoration: {
      header: '#c1a601',
      'on-header': '#060500',
      'on-header-muted': '#2f2c1a',
      'header-ring': '#060500',
      'header-field': '#2f2c1a',
      second: '#14241b', // option A's re-colour (signals.ts)
      heading: '#041300', // option A's re-colour (signals.ts)
      'header-2': '#b09600',
      strip: '#f2d6c6',
      'strip-2': '#f0d6c7',
      layer: '#e1cbdf',
      'layer-edge': '#8d8d67',
      band: ['#d8b048', '#f8ecc0', '#a8801a'],
    },
    zones: {
      left: zone('#e2dbbd', '#eae3c5', '#f0e9cb', '#dcd5b7', '#cbc5a8', '#b1aa8e', '#7c765b'),
      middle: zone('#e5d9c5', '#ede1cd', '#f4e7d3', '#e0d3bf', '#cfc3af', '#b5a996', '#807463'),
      right: zone('#d3dec9', '#dbe6d1', '#e1edd8', '#ced8c4', '#bdc8b3', '#a3ae9a', '#6f7866'),
      bar: zone('#ecd5d6', '#f4ddde', '#fae4e4', '#e6d0d0', '#d5c0c0', '#baa5a5', '#857171'),
    },
    tints: { left: [96, 0.04], middle: [79, 0.03], right: [130, 0.03], bar: [16, 0.025] },
  },
  /**
   * Kesar (Mandir materials): saffron (kesar): its crimson threads, golden milk and the crocus's violet. Light,
   * at the stone level.
   */
  {
    id: 'kesar',
    name: 'Kesar',
    base: 'light',
    family: 'Mandir materials',
    colours: {
      ink: '#ecd8b0',
      panel: '#eee1c6',
      'panel-2': '#f5e8cd',
      'panel-3': '#e0d4b9',
      line: '#cec3ab',
      'line-strong': '#b2a995',
      field: '#7c7667',
      fg: '#25221b',
      muted: '#474237',
      faint: '#5d5646',
      accent: '#1c4dd7',
      'primary-hi': '#163195',
      primary: '#0f268a',
      'primary-lo': '#08167c',
      'on-primary': '#ffffff',
      'primary-edge': '#163195',
      ...LIGHT_STATES,
      next: '#7a3100',
      'next-fg': '#984300',
      warning: '#847253',
      danger: '#b51518',
      rec: '#b11c1d',
    },
    decoration: {
      header: '#91000e',
      'on-header': '#ffffff',
      'on-header-muted': '#fbd9d4',
      'header-ring': '#ffffff',
      'header-field': '#fbd9d4',
      second: '#482e00',
      heading: '#3e3088',
      'header-2': '#b32c00',
      strip: '#f2d5cd',
      'strip-2': '#d2dcf0',
      layer: '#cad2e6',
      'layer-edge': '#81448a',
      band: ['#c8400a', '#f0a020', '#8a5ab8', '#f8e8c8'],
    },
    zones: {
      left: zone('#e3dac0', '#ebe2c8', '#f2e9cf', '#ded5bc', '#cdc4ab', '#b2aa91', '#7e765f'),
      middle: zone('#d7d9ec', '#dfe2f4', '#e6e9fb', '#d2d4e6', '#c1c3d5', '#a6a9ba', '#737586'),
      right: zone('#eed4d6', '#f6dcdf', '#fee3e6', '#e9cfd1', '#d8bec0', '#bda4a6', '#887073'),
      bar: zone('#dedbc4', '#e6e3cc', '#edead3', '#d9d6bf', '#c8c5af', '#aeab95', '#7a7762'),
    },
    tints: { left: [90, 0.035], middle: [280, 0.025], right: [10, 0.03], bar: [100, 0.03] },
  },
  ...PROFESSIONAL_APPEARANCES,
])();
/** The built-in appearances, a re-coloured look the owner turned down as it was (signals.ts AMBER_FALLBACK). */
export const BUILT_IN: readonly Appearance[] = /* @__PURE__ */ AS_WRITTEN.map((a) => withAmberFallback(a));
/** A built-in appearance by its id. */
export const builtIn = (id: string): Appearance | undefined => BUILT_IN.find((a) => a.id === id);

/** What Follow the computer shows: Black when the computer is set dark, else White. */
export const followed = (dark: boolean): Appearance => (dark ? BLACK : WHITE);
