import { contrastRatio, over, WORDS_CONTRAST_MIN } from '../contrast';
import { hexToOklch, oklchToHex } from './oklch';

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

const toLab = (hex: string): [number, number, number] => {
  const { l, c, h } = hexToOklch(hex.toLowerCase());
  const at = (h * Math.PI) / 180;
  return [l, c * Math.cos(at), c * Math.sin(at)];
};

/** color-mix(in oklab, a share, b), for opaque colours. */
export function oklabMix(a: string, share: number, b: string): string {
  const [x, y] = [toLab(a), toLab(b)];
  const [l, A, B] = x.map((v, i) => v * share + (y[i] ?? 0) * (1 - share)) as [number, number, number];
  const c = Math.hypot(A, B);
  return oklchToHex({ l, c, h: c < 1e-6 ? 0 : ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360 });
}

/**
 * A colour taken toward black or white (whichever reads better on the worst of its grounds: on a mid-tone surface that
 * can be the one nearer the surface), in OKLab, by as little as reaches 4.5:1 on every ground: the colour itself when
 * it already does. The grounds may depend on the paint (a zone's fills are mixed from its own words).
 */
export function readableOn(
  colour: string,
  grounds: readonly string[] | ((paint: string) => readonly string[]),
): string {
  const on = typeof grounds === 'function' ? grounds : () => grounds;
  const own = on(colour.toLowerCase());
  const worst = (end: string) => Math.min(...own.map((ground) => contrastRatio(end, ground)));
  const toward = worst('#000000') > worst('#ffffff') ? '#000000' : '#ffffff';
  // A ground not even that end reaches 4.5:1 on (a fill a light base lifts toward a dark zone's white words) is left
  // out: nothing can, so the colour is worked out on the rest. Where the end only just reaches it, so must the colour.
  const reads = (paint: string, least: number) =>
    on(paint).every((ground) => {
      const end = contrastRatio(toward, ground);
      return end < WORDS_CONTRAST_MIN || contrastRatio(paint, ground) >= Math.min(least, end);
    });
  if (reads(colour.toLowerCase(), WORDS_CONTRAST_MIN)) return colour.toLowerCase();
  // A mix is kept a little clear of the line, so a ground worked out a hair differently (a browser's own mix) still holds.
  for (let share = 99; share > 0; share -= 1) {
    const paint = oklabMix(colour, share / 100, toward);
    if (reads(paint, WORDS_CONTRAST_MIN + 0.05)) return paint;
  }
  return toward;
}

const role = (tokens: Readonly<Record<string, string>>, name: string): string => {
  const value = tokens[name];
  if (typeof value !== 'string') throw new Error(`Missing supplied combination role ${name}.`);
  return value;
};

/**
 * Every ground a zone of a set draws words on: its surface, then the fills its rows and controls take as a set draws
 * them (Depth on, with its original formulas, so every panel of a zone is its surface): a resting row; Depth's hover,
 * fill and press where Depth paints its controls' states (the left, the middle and the rest under LIVE, in the right:
 * styles/look-depth.css); Saral's and Ek's hover and its stronger one, Rekha's two (styles/layouts.css; the stronger
 * is each Layout's press); the LIVE row (its tint over the surface); and in the left a chosen row (the lists'
 * --zone-left-selected, operator/arrangement-left.css).
 */
export function setGrounds(
  tokens: Readonly<Record<string, string>>,
  base: 'dark' | 'light',
  zone: SetZone,
  text: string = role(tokens, `--zone-${zone}-text`),
): string[] {
  const surface = role(tokens, `--zone-${zone}-surface`);
  const next = role(tokens, '--zone-right-next-text');
  const dark = base === 'dark';
  const depth = zone === 'left' || zone === 'middle' || zone === 'right';
  return [
    surface,
    dark ? over(text, 0.03, surface) : oklabMix(surface, 0.94, text),
    ...(depth
      ? [
          over(text, dark ? 0.03 : 0.06, surface),
          dark ? surface : over(text, 0.1, surface),
          dark ? surface : over(text, 0.14, surface),
        ]
      : []),
    oklabMix(surface, 0.88, next),
    oklabMix(surface, 0.84, next),
    oklabMix(surface, 0.92, text),
    oklabMix(surface, 0.88, text),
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
) => readableOn(role(tokens, '--zone-right-live-label'), setGrounds(tokens, base, zone));

/** NEXT's tag: NEXT's orange, readable on its row's wash (--color-next-wash, the left zone's surface). */
export const nextWords = (tokens: Readonly<Record<string, string>>) =>
  readableOn(role(tokens, '--zone-right-next-text'), [role(tokens, '--zone-left-surface')]);

/**
 * Danger's words for each zone of the window (styles/app.css), or, for an appearance that is not a set and for a zone a
 * set has none of, nothing ('initial'), so the window's own are used.
 */
const wordVarsCache = {
  dark: new WeakMap<object, Readonly<Record<string, string>>>(),
  light: new WeakMap<object, Readonly<Record<string, string>>>(),
};

export function setWordVars(
  set: { readonly tokens: Readonly<Record<string, string>> } | undefined,
  base: 'dark' | 'light',
): Readonly<Record<string, string>> {
  const cached = set ? wordVarsCache[base].get(set.tokens) : undefined;
  if (cached) return cached;
  const vars: Record<string, string> = {};
  const zones = set ? setZonesOf(set.tokens) : [];
  for (const zone of SET_ZONES) {
    const has = set !== undefined && zones.includes(zone);
    vars[`--danger-words-${zone}`] = has ? dangerWords(set.tokens, base, zone) : 'initial';
  }
  const done = Object.freeze(vars);
  // A set's tokens are frozen with it, so this is worked out once (the Appearance window draws a hundred sets).
  if (set) wordVarsCache[base].set(set.tokens, done);
  return done;
}
