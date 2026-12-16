import { luminance, over, WORDS_CONTRAST_MIN } from '../contrast';

/** contrast.ts's contrastRatio, with each colour's luminance worked out once (a set's fits measure thousands). */
const luminances = new Map<string, number>();
const lightness = (hex: string): number => {
  const known = luminances.get(hex);
  if (known !== undefined) return known;
  const worked = luminance(hex);
  if (luminances.size > 4096) luminances.clear(); // a bounded memory: the colours of a few sets at a time
  luminances.set(hex, worked);
  return worked;
};
const contrastRatio = (a: string, b: string): number => {
  const [x, y] = [lightness(a.toLowerCase()), lightness(b.toLowerCase())];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};

/** A mark's least contrast on what is around it (WCAG 1.4.11). */
const MARK_CONTRAST_MIN = 3;

/*
 * Words a colour set supplies only as fills (alpha.29, the lead's batch 3). LIVE's red and NEXT's orange are the right
 * zone's fills (--zone-right-live-label, --zone-right-next-text), and as words they fell short: danger's red under
 * 4.5:1 on the left zone's surface in 1,873 of the 2,000 sets (2.51:1 in first-run Black), NEXT's tag on its row's
 * wash in 1,137. So each is the set's own colour taken toward black or white, in OKLab, just far enough to reach 4.5:1
 * on every ground it is drawn on: itself wherever it already does. Danger's is worked out for each zone of the window
 * (each draws its own surface and fills), NEXT's tag for its row's wash. src/main/zone-words-contrast.test.ts measures
 * them, with every other word a zone draws, in all 2,000 sets.
 */

/** The zones a set gives words to, as the window names them (data-zone). */
export const SET_ZONES = ['left', 'middle', 'right', 'bar', 'top', 'desk', 'side'] as const;
export type SetZone = (typeof SET_ZONES)[number];

/** LIVE's tint over a row (styles/look-depth.css: --state-live-tint), the same red in every set. */
const LIVE_TINT = '#d42a31';

const linear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const gamma = (v: number) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
const labs = new Map<string, readonly [number, number, number]>();
const toLab = (hex: string): readonly [number, number, number] => {
  const known = labs.get(hex);
  if (known) return known;
  const [r, g, b] = [1, 3, 5].map((at) => linear(parseInt(hex.slice(at, at + 2), 16) / 255)) as [
    number,
    number,
    number,
  ];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const lab = [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ] as const;
  if (labs.size > 4096) labs.clear();
  labs.set(hex, lab);
  return lab;
};

/** color-mix(in oklab, a share, b), for opaque colours, clipped into sRGB as a browser draws it. */
export function oklabMix(a: string, share: number, b: string): string {
  const [x, y] = [toLab(a.toLowerCase()), toLab(b.toLowerCase())];
  const [L, A, B] = x.map((v, i) => v * share + (y[i] ?? 0) * (1 - share)) as [number, number, number];
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  return `#${[
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ]
    .map((v) =>
      Math.round(gamma(Math.min(1, Math.max(0, v))) * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
}

/**
 * A colour taken toward black or white (whichever reads better on the worst of its grounds: on a mid-tone surface that
 * can be the one nearer the surface), in OKLab, by as little as reaches 4.5:1 on every ground: the colour itself when
 * it already does. The grounds may depend on the paint (a zone's fills are mixed from its own words).
 */
export function readableOn(
  colour: string,
  grounds: readonly string[] | ((paint: string) => readonly string[]),
  least: number = WORDS_CONTRAST_MIN,
): string {
  const on = typeof grounds === 'function' ? grounds : () => grounds;
  const own = on(colour.toLowerCase());
  const worst = (end: string) => Math.min(...own.map((ground) => contrastRatio(end, ground)));
  const toward = worst('#000000') > worst('#ffffff') ? '#000000' : '#ffffff';
  // A ground not even that end reaches 4.5:1 on (a fill a light base lifts toward a dark zone's white words) is left
  // out: nothing can, so the colour is worked out on the rest. Where the end only just reaches it, so must the colour.
  const reads = (paint: string, needed: number) =>
    on(paint).every((ground) => {
      const end = contrastRatio(toward, ground);
      return end < least || contrastRatio(paint, ground) >= Math.min(needed, end);
    });
  if (reads(colour.toLowerCase(), least)) return colour.toLowerCase();
  // The most of the colour that reads, by halves (a mix reads the better the more of the end it takes). A mix is kept a
  // little clear of the line, so a ground worked out a hair differently (a browser's own mix) still holds.
  let reading = 0;
  let short = 100;
  while (short - reading > 1) {
    const share = Math.floor((reading + short) / 2);
    if (reads(oklabMix(colour, share / 100, toward), least + 0.05)) reading = share;
    else short = share;
  }
  return reading === 0 ? toward : oklabMix(colour, reading / 100, toward);
}

/** What a set's colours give, worked out once for each set (its tokens are frozen with it). */
const worked = new WeakMap<object, Map<string, unknown>>();
function once<T>(tokens: Readonly<Record<string, string>>, key: string, make: () => T): T {
  let known = worked.get(tokens);
  if (!known) worked.set(tokens, (known = new Map<string, unknown>()));
  if (!known.has(key)) known.set(key, make());
  return known.get(key) as T;
}

const role = (tokens: Readonly<Record<string, string>>, name: string): string => {
  const value = tokens[name];
  if (typeof value !== 'string') throw new Error(`Missing supplied combination role ${name}.`);
  return value;
};

/** The share of a zone's words each press mixes into its surface (styles/look-depth.css, styles/layouts.css). */
const DEPTH_PRESS = 14;
const DEPTH_HOVER = 6;
const REKHA_PRESS = 12;
const REKHA_HOVER = 8;

/**
 * How much of a zone's words a press takes: its own share, or, where its words would fall under 4.5:1 on it (a light
 * base lifting a dark zone toward its white words), the most that keeps them readable. Never down to its hover's
 * share, so a press still reads as one, lifted further the same way.
 */
function pressShare(words: string, at: (share: number) => string, own: number, hover: number): number {
  if (contrastRatio(words, at(own / 100)) >= WORDS_CONTRAST_MIN) return own;
  for (let share = own - 1; share > hover + 1; share -= 1)
    if (contrastRatio(words, at(share / 100)) >= WORDS_CONTRAST_MIN + 0.05) return share;
  return hover + 1;
}

/**
 * A zone's two presses in a set, each mixed from its words as drawn: Depth's in a light base (styles/look-depth.css,
 * --state-press) and Rekha's stronger fill (styles/layouts.css, --d-hover-strong), at the share pressShare keeps.
 */
export function setPresses(
  tokens: Readonly<Record<string, string>>,
  base: 'dark' | 'light',
  zone: SetZone,
): { depth: string; depthShare: number; rekha: string; rekhaShare: number } {
  return once(tokens, `presses ${base} ${zone}`, () => presses(tokens, base, zone));
}

function presses(
  tokens: Readonly<Record<string, string>>,
  base: 'dark' | 'light',
  zone: SetZone,
): { depth: string; depthShare: number; rekha: string; rekhaShare: number } {
  const surface = role(tokens, `--zone-${zone}-surface`);
  const words = role(tokens, `--zone-${zone}-text`);
  const depthAt = (share: number) => (base === 'dark' ? surface : over(words, share, surface));
  const rekhaAt = (share: number) => oklabMix(surface, 1 - share, words);
  const depthShare = base === 'dark' ? DEPTH_PRESS : pressShare(words, depthAt, DEPTH_PRESS, DEPTH_HOVER);
  const rekhaShare = pressShare(words, rekhaAt, REKHA_PRESS, REKHA_HOVER);
  return { depth: depthAt(depthShare / 100), depthShare, rekha: rekhaAt(rekhaShare / 100), rekhaShare };
}

/**
 * Every ground a zone of a set draws words on: its surface, then the fills its rows and controls take as a set draws
 * them (Depth on, with its original formulas, so every panel of a zone is its surface): a resting row; Depth's hover,
 * fill and press where Depth paints its controls' states (the left, the middle and the rest under LIVE, in the right:
 * styles/look-depth.css); Saral's and Ek's hover and its stronger one, Rekha's two (styles/layouts.css; the stronger
 * is each Layout's press); the LIVE row (its tint over the surface); and in the left a chosen row (the lists'
 * --zone-left-selected, operator/arrangement-left.css). Each press at the share setPresses keeps the words at.
 */
export function setGrounds(
  tokens: Readonly<Record<string, string>>,
  base: 'dark' | 'light',
  zone: SetZone,
  text?: string,
): readonly string[] {
  if (text === undefined)
    return once(tokens, `grounds ${base} ${zone}`, () =>
      groundsOf(tokens, base, zone, role(tokens, `--zone-${zone}-text`)),
    );
  return groundsOf(tokens, base, zone, text);
}

function groundsOf(
  tokens: Readonly<Record<string, string>>,
  base: 'dark' | 'light',
  zone: SetZone,
  text: string,
): readonly string[] {
  const surface = role(tokens, `--zone-${zone}-surface`);
  const next = role(tokens, '--zone-right-next-text');
  const dark = base === 'dark';
  const depth = zone === 'left' || zone === 'middle' || zone === 'right';
  const press = setPresses(tokens, base, zone);
  return [
    surface,
    dark ? over(text, 0.03, surface) : oklabMix(surface, 0.94, text),
    ...(depth
      ? [
          over(text, dark ? 0.03 : 0.06, surface),
          dark ? surface : over(text, 0.1, surface),
          dark ? surface : over(text, press.depthShare / 100, surface),
        ]
      : []),
    oklabMix(surface, 0.88, next),
    oklabMix(surface, 0.84, next),
    oklabMix(surface, 0.92, text),
    oklabMix(surface, 1 - press.rekhaShare / 100, text),
    over(LIVE_TINT, dark ? 0x1c / 255 : 0x14 / 255, surface),
    ...(zone === 'left' ? [role(tokens, '--zone-left-selected')] : []),
  ];
}

/** The zones a set gives words to: every one but the side in a set with no side (its roles absent). */
export const setZonesOf = (tokens: Readonly<Record<string, string>>): SetZone[] =>
  SET_ZONES.filter((zone) => typeof tokens[`--zone-${zone}-surface`] === 'string');

/** Danger's words in a zone: LIVE's red, readable on every one of the zone's grounds. */
export const dangerWords = (
  tokens: Readonly<Record<string, string>>,
  base: 'dark' | 'light',
  zone: SetZone,
) =>
  once(tokens, `danger ${base} ${zone}`, () =>
    readableOn(role(tokens, '--zone-right-live-label'), setGrounds(tokens, base, zone)),
  );

/** NEXT's tag: NEXT's orange, readable on its row's wash (--color-next-wash, the left zone's surface). */
export const nextWords = (tokens: Readonly<Record<string, string>>) =>
  once(tokens, 'next', () =>
    readableOn(role(tokens, '--zone-right-next-text'), [role(tokens, '--zone-left-surface')]),
  );

/** LIVE's fill (--color-live): LIVE's red, deep enough that its white words read (a badge, a lit cover). */
export const liveFill = (tokens: Readonly<Record<string, string>>) =>
  once(tokens, 'live', () => readableOn(role(tokens, '--zone-right-live-label'), ['#ffffff']));

/**
 * ON AIR's words (operator's ON AIR badge, white on --color-onair): white where they read on the set's colour for it
 * (--tool-audio-list, kept as the set gives it), else taken toward black until they do.
 */
export const onairWords = (tokens: Readonly<Record<string, string>>) =>
  once(tokens, 'onair', () => readableOn('#ffffff', [role(tokens, '--tool-audio-list')]));

/** The share of LIVE's fill the header's lit Picture in Picture opener lays over its ground (operator/Header.tsx). */
export const PIP_LIT_TINT = 0.15;

/**
 * LIVE's marks in a zone (--color-live-edge: LIVE's frame and dots, a lit control's edge and mark): LIVE's edge at 3:1
 * on every ground of the zone, and on a lit control's tint of LIVE's fill (the header's Picture in Picture opener).
 */
export const liveMarks = (
  tokens: Readonly<Record<string, string>>,
  base: 'dark' | 'light',
  zone: SetZone,
): string =>
  once(tokens, `marks ${base} ${zone}`, () =>
    readableOn(
      role(tokens, '--zone-right-live-edge'),
      [
        ...setGrounds(tokens, base, zone),
        over(liveFill(tokens), PIP_LIT_TINT, role(tokens, `--zone-${zone}-surface`)),
      ],
      MARK_CONTRAST_MIN,
    ),
  );

/**
 * Depth's ring round the live picture (--state-live-ring, look-depth.css): LIVE's edge at 45% in dark sets, a red at
 * 0x4b in light ones. Where that falls under 3:1 on a zone's surface, the zone's LIVE mark at the least alpha that
 * reaches it ("#rrggbbaa"); undefined where the ring already reads.
 */
const RING = { dark: 0.45, light: 0x4b / 255 } as const;
const LIGHT_RING = '#d42a31';
export const liveRing = (
  tokens: Readonly<Record<string, string>>,
  base: 'dark' | 'light',
  zone: SetZone,
): string | undefined =>
  once(tokens, `ring ${base} ${zone}`, () => {
    const surface = role(tokens, `--zone-${zone}-surface`);
    const own = base === 'dark' ? role(tokens, '--zone-right-live-edge') : LIGHT_RING;
    if (contrastRatio(over(own, RING[base], surface), surface) >= MARK_CONTRAST_MIN) return undefined;
    const mark = liveMarks(tokens, base, zone);
    let [short, reading] = [RING[base], 1];
    for (let step = 0; step < 14; step++) {
      const share = (short + reading) / 2;
      if (contrastRatio(over(mark, share, surface), surface) >= MARK_CONTRAST_MIN + 0.05) reading = share;
      else short = share;
    }
    const alpha = Math.min(255, Math.ceil(reading * 255));
    return `${mark.toLowerCase()}${alpha.toString(16).padStart(2, '0')}`;
  });

/**
 * The two lines between the columns (operator/arrangement-columns.ts: `list`, the playlists' edge, and `live`, LIVE's):
 * in each arrangement, the zone each is drawn in and the two columns it stands between along each part of its length.
 * arrangement-divider-sides.test.ts holds this to the grid.
 */
export interface DividerSide {
  readonly zone: SetZone;
  readonly between: readonly (readonly [SetZone, SetZone])[];
}
export const DIVIDER_COLUMNS = ['list', 'live'] as const;
type Dividers = Readonly<Record<(typeof DIVIDER_COLUMNS)[number], DividerSide>>;
const PLAIN: Dividers = {
  list: { zone: 'left', between: [['left', 'middle']] },
  live: { zone: 'middle', between: [['middle', 'right']] },
};
const WIDE_LIVE: Dividers = {
  list: {
    zone: 'left',
    between: [
      ['left', 'right'],
      ['left', 'middle'],
    ],
  },
  live: {
    zone: 'right',
    between: [
      ['right', 'side'],
      ['middle', 'side'],
    ],
  },
};
const SIDE_AFTER: Dividers = {
  list: {
    zone: 'left',
    between: [
      ['left', 'middle'],
      ['left', 'right'],
    ],
  },
  live: {
    zone: 'middle',
    between: [
      ['middle', 'side'],
      ['right', 'side'],
    ],
  },
};
export const DIVIDER_SIDES: Readonly<Record<string, Dividers>> = {
  console: PLAIN,
  night: PLAIN,
  daylight: PLAIN,
  'slides-first': PLAIN,
  'cue-list': PLAIN,
  'reading-desk': PLAIN,
  'lyrics-desk': PLAIN,
  'room-to-read': PLAIN,
  mirror: {
    list: { zone: 'middle', between: [['middle', 'left']] },
    live: { zone: 'right', between: [['right', 'middle']] },
  },
  studio: WIDE_LIVE,
  'big-live': WIDE_LIVE,
  'companion-desk': SIDE_AFTER,
  'video-watch': SIDE_AFTER,
  'media-workbench': {
    list: { zone: 'left', between: [['left', 'middle']] },
    live: { zone: 'side', between: [['side', 'right']] },
  },
  'laptop-deck': {
    list: {
      zone: 'left',
      between: [
        ['left', 'middle'],
        ['left', 'right'],
      ],
    },
    live: { zone: 'right', between: [['right', 'side']] },
  },
  'stage-cues': {
    list: { zone: 'left', between: [['left', 'middle']] },
    live: { zone: 'right', between: [['right', 'left']] },
  },
  'cross-desk': {
    list: {
      zone: 'middle',
      between: [
        ['middle', 'left'],
        ['side', 'left'],
      ],
    },
    live: {
      zone: 'left',
      between: [
        ['left', 'right'],
        ['left', 'desk'],
      ],
    },
  },
  'inner-spine': {
    list: { zone: 'left', between: [['left', 'top']] },
    live: { zone: 'middle', between: [['middle', 'right']] },
  },
  'broadcast-bridge': {
    list: {
      zone: 'left',
      between: [
        ['left', 'right'],
        ['left', 'middle'],
        ['left', 'desk'],
      ],
    },
    live: { zone: 'middle', between: [['middle', 'side']] },
  },
  'paired-bays': {
    list: { zone: 'left', between: [['left', 'top']] },
    live: { zone: 'right', between: [['right', 'side']] },
  },
};

/** Two columns 3:1 apart show their boundary without a line (the lead's rule for the lines between columns). */
export const COLUMNS_APART_MIN = MARK_CONTRAST_MIN;

const worstOn = (colour: string, grounds: readonly string[]) =>
  Math.min(...grounds.map((ground) => contrastRatio(colour, ground)));

/**
 * A line between grounds: the colour taken toward black or white by the least that stands 3:1 off every one of them.
 * Unlike readableOn, the line must clear a dark ground and a light one at once, so it may end between them. Where no
 * colour can (a dark ground and a light one under 9:1 apart), the lightness that stands furthest off the nearer.
 * Worked out on lightness, then found on the way to black or white (a mix's lightness only falls toward black).
 */
export function lineBetween(colour: string, grounds: readonly string[], least = MARK_CONTRAST_MIN): string {
  if (worstOn(colour, grounds) >= least) return colour;
  const aim = least + 0.05;
  const lums = grounds.map((ground) => lightness(ground.toLowerCase())).sort((x, y) => x - y);
  const worstAt = (at: number) =>
    Math.min(...lums.map((ground) => (Math.max(at, ground) + 0.05) / (Math.min(at, ground) + 0.05)));
  const own = lightness(colour.toLowerCase());
  // Where the line clears every ground: an interval's ends are among each ground's two bounds.
  const clear = [
    0,
    1,
    ...lums.flatMap((ground) => [(ground + 0.05) / aim - 0.05, aim * (ground + 0.05) - 0.05]),
  ]
    .filter((at) => at >= 0 && at <= 1 && worstAt(at) >= aim - 1e-9)
    .sort((x, y) => Math.abs(x - own) - Math.abs(y - own));
  // Else between two grounds next in lightness, as far off each (their geometric mean), or past all of them.
  const between = [
    0,
    1,
    ...lums.slice(1).map((ground, at) => Math.sqrt((ground + 0.05) * ((lums[at] ?? 0) + 0.05)) - 0.05),
  ];
  const target =
    clear[0] ??
    between.reduce((best, at) => (worstAt(at) > worstAt(best) + 1e-9 ? at : best), between[0] ?? 0);
  const end = target < own ? '#000000' : '#ffffff';
  const past = (mixed: string) =>
    end === '#000000' ? lightness(mixed) <= target : lightness(mixed) >= target;
  let [short, reaching] = [0, 1];
  for (let half = 0; half < 18; half++) {
    const share = (short + reaching) / 2;
    if (past(oklabMix(end, share, colour))) reaching = share;
    else short = share;
  }
  return oklabMix(end, reaching, colour);
}

/**
 * A line between columns in a set. A column boundary shows at 3:1: the line stands 3:1 off both columns of every part
 * of its length whose two columns are closer than 3:1 to each other. Where it can stand 3:1 off every column it runs
 * beside, it does (lineBetween on them all); else it clears the close pairs only. A line already 3:1 off every column
 * it runs beside is kept (undefined).
 */
const lineFor = (
  tokens: Readonly<Record<string, string>>,
  key: string,
  ownRole: string,
  between: DividerSide['between'],
): string | undefined => {
  const zones = [...new Set(between.flat())];
  if (!zones.every((zone) => tokens[`--zone-${zone}-surface`] !== undefined)) return undefined;
  return once(tokens, key, () => {
    const surface = (zone: SetZone) => role(tokens, `--zone-${zone}-surface`);
    const own = role(tokens, ownRole);
    const close = between.filter(([a, b]) => contrastRatio(surface(a), surface(b)) < COLUMNS_APART_MIN);
    const clears = (line: string) =>
      close.every((pair) => pair.every((zone) => contrastRatio(line, surface(zone)) >= MARK_CONTRAST_MIN));
    const everywhere = lineBetween(own, zones.map(surface));
    const line = clears(everywhere) ? everywhere : lineBetween(own, [...new Set(close.flat())].map(surface));
    return line === own ? undefined : line;
  });
};

/** The arrangement's line between the columns (`list` or `live`), drawn in its zone's edge. */
export const dividerLine = (
  set: { readonly arrangement?: string; readonly tokens: Readonly<Record<string, string>> },
  column: (typeof DIVIDER_COLUMNS)[number],
): string | undefined => {
  const side = set.arrangement === undefined ? undefined : DIVIDER_SIDES[set.arrangement]?.[column];
  return side && lineFor(set.tokens, `divider ${column}`, `--zone-${side.zone}-edge`, side.between);
};

/**
 * Simple Mode's and Practice's columns (operator/Layout.tsx): left, middle and right in every set, their two splitters
 * drawn in the window's field (the left zone's edge).
 */
export const LAYOUT_SIDES: Dividers = PLAIN;
export const layoutLine = (
  tokens: Readonly<Record<string, string>>,
  column: (typeof DIVIDER_COLUMNS)[number],
): string | undefined =>
  lineFor(tokens, `layout ${column}`, '--zone-left-edge', LAYOUT_SIDES[column].between);

/** The accent drawn as words or a mark in a zone (.text-accent): the set's accent, readable on the zone's grounds. */
export const accentWords = (
  tokens: Readonly<Record<string, string>>,
  base: 'dark' | 'light',
  zone: SetZone,
) =>
  once(tokens, `accent ${base} ${zone}`, () =>
    readableOn(role(tokens, '--zone-left-selected-edge'), setGrounds(tokens, base, zone)),
  );

/** A warning drawn as words or a mark in a zone (.text-warning): the set's amber, readable on the zone's grounds. */
export const warningWords = (
  tokens: Readonly<Record<string, string>>,
  base: 'dark' | 'light',
  zone: SetZone,
) =>
  once(tokens, `warning ${base} ${zone}`, () =>
    readableOn(role(tokens, '--zone-desk-meter-hot'), setGrounds(tokens, base, zone)),
  );

/**
 * The window's headings outside the columns (a dialog's, a menu's): the left band's words, the window's heading, where
 * they read on the window's surface and fills, else taken toward black or white until they do.
 */
export const windowHeading = (tokens: Readonly<Record<string, string>>, base: 'dark' | 'light') =>
  once(tokens, `heading ${base}`, () =>
    readableOn(role(tokens, '--zone-left-on-band'), setGrounds(tokens, base, 'left')),
  );

/**
 * What a set gives each zone of the window (styles/app.css): danger's words, LIVE's marks, the accent's and a warning's
 * words, and its presses where they differ from the Layouts' own; the window's own outside the columns, its words
 * and headings; and ON AIR's words. For an appearance that is not a set, and for a zone a set has none of, nothing ('initial'), so the
 * window's own are drawn.
 */
const wordVarsCache = {
  dark: new WeakMap<object, Readonly<Record<string, string>>>(),
  light: new WeakMap<object, Readonly<Record<string, string>>>(),
};

export function setWordVars(
  set: { readonly arrangement?: string; readonly tokens: Readonly<Record<string, string>> } | undefined,
  base: 'dark' | 'light',
): Readonly<Record<string, string>> {
  const cached = set ? wordVarsCache[base].get(set.tokens) : undefined;
  if (cached) return cached;
  const vars: Record<string, string> = {};
  const zones = set ? setZonesOf(set.tokens) : [];
  for (const zone of SET_ZONES) {
    const has = set !== undefined && zones.includes(zone);
    vars[`--danger-words-${zone}`] = has ? dangerWords(set.tokens, base, zone) : 'initial';
    vars[`--set-live-edge-${zone}`] = has ? liveMarks(set.tokens, base, zone) : 'initial';
    vars[`--set-live-ring-${zone}`] = (has ? liveRing(set.tokens, base, zone) : undefined) ?? 'initial';
    vars[`--set-accent-${zone}`] = has ? accentWords(set.tokens, base, zone) : 'initial';
    vars[`--set-warning-${zone}`] = has ? warningWords(set.tokens, base, zone) : 'initial';
    const press = has ? setPresses(set.tokens, base, zone) : undefined;
    vars[`--set-press-depth-${zone}`] = press && press.depthShare !== DEPTH_PRESS ? press.depth : 'initial';
    vars[`--set-press-rekha-${zone}`] = press && press.rekhaShare !== REKHA_PRESS ? press.rekha : 'initial';
  }
  vars['--set-words-window'] = set ? role(set.tokens, '--zone-left-text') : 'initial';
  vars['--set-heading-window'] = set ? windowHeading(set.tokens, base) : 'initial';
  vars['--set-onair-words'] = set ? onairWords(set.tokens) : 'initial';
  for (const column of DIVIDER_COLUMNS) {
    vars[`--set-divider-${column}`] = (set ? dividerLine(set, column) : undefined) ?? 'initial';
    vars[`--set-layout-line-${column}`] = (set ? layoutLine(set.tokens, column) : undefined) ?? 'initial';
  }
  const done = Object.freeze(vars);
  // A set's tokens are frozen with it, so this is worked out once (the Appearance window draws a hundred sets).
  if (set) wordVarsCache[base].set(set.tokens, done);
  return done;
}
