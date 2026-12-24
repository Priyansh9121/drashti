import type { Zones } from './zones';
import { plainZones } from './zones';
import type { ArrangementId } from './arrangements';
import type { SwitchStyle } from './switches';

/*
 * Drashti's appearances (Sessions 39–40): the look of its own windows, chosen in the app (View › Appearance)
 * and kept per computer, outside the library. An appearance is a complete set of the interface's colour tokens,
 * over the same names as app.css's @theme, so no component changes for one; its shadows' tints follow from its
 * base and its primary and live colours (vars.ts). Every one meets every rule (rules.ts, measured by
 * src/main/contrast.test.ts). The audience screens, the stream's page, the stage display and the phone pages
 * never take one (body.output keeps its own, and body.web is Black, fixed since Session 41: app.css).
 *
 * The states keep their meaning in every appearance: LIVE is always red with its label, REC a red dot, a warning
 * kesar yellow, danger red, ON AIR and what worked the page's own paint (alpha.31: own-paints31.ts; the violet and the
 * green below are only measured against), and the slide editor's guide and selection the same on any slide. Each
 * appearance may tune their shades so they meet the rules on its own surfaces.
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
export type Decoration = Readonly<Record<DecorationToken, string>>;

/** Dark (light words on dark surfaces) or light: the native parts (menus, scroll bars, pickers) follow it. */
export type AppearanceBase = 'dark' | 'light';

/** The family of the ones a person makes. */
export const OWN_FAMILY = 'Your own';
/*
 * A live appearance's moving light (his motion safety rule, Session 60; the owner's "rich movable colours", 23 Dec 2026):
 * soft lights behind the panels, one along the metal under the top bar, and one that passes over the bar; never over
 * LIVE, the show's controls, rows or words, never the screens in the hall, the stream, nodes or phones.
 */
export const MOTION_KINDS = ['light', 'blaze', 'sweep'] as const;
export type MotionKind = (typeof MOTION_KINDS)[number];

export interface LookMoving {
  /** What moves, in words (the Appearance window says it). */
  readonly words: string;
  readonly kinds: readonly MotionKind[];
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

/** Black and White: their words and surfaces are the window's own, with no decoration. */
export const onOwnGround = (a: Appearance): boolean => a.id === 'black' || a.id === 'white';

/**
 * The decoration of an appearance with no colours of its own there (Black and White): exactly what the window
 * drew before Session 42. The header is a panel, its name in the words' colour and its buttons in the secondary
 * words', with the window's focus ring and controls' edges; the marks are the focus ring's colour; headings are secondary words.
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
  /** How the on/off switches are drawn (switches.ts), said on <html> as data-switches; none said is Plain. */
  switches?: SwitchStyle;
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
  /** How the on/off switches are drawn (alpha.31): the one chosen; none said, the colour's own. */
  switches?: SwitchStyle;
  /** The shown colour's own switches. */
  coloursSwitches?: SwitchStyle;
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

/**
 * Black and White: the plain dark and the plain light set, from which the phones' pages, a slide's safe areas and what a
 * window shows before its colour is set take theirs. The colours to choose are the owner's (approved-appearance30.ts).
 */
export const BUILT_IN: readonly Appearance[] = [BLACK, WHITE];
