import { contrastRatio, deltaE00, VISIONS } from '../../words/contrast';
import type { Appearance, ColourToken } from '../colours/appearances';
import { SIGNAL_MIN } from '../colours/signals';

/*
 * Next's flame line (alpha.28, P12 Signature 3, the owner's "a NEXT colour for next"): a 3 px bhagwa line along the
 * foot of Next, inside its edge, so the one press that puts up what goes next carries next's colour. It lies on the
 * primary's fill, and on its hover and pressed shades, so it is the first bhagwa that marks at 3:1 on all three and
 * keeps SIGNAL_MIN from LIVE, LIVE's frame, ON AIR and a warning in every colour vision: the look's own `next`, then
 * its words' shade (`next-fg`), then Signature 3's own (White's and Black's, and the light families' deep one), for
 * a fill the look's own does not read on. Where none does, Next draws no flame and stays as it was.
 */

/** Signature 3's bhagwa shades: Black's, White's mark and words, and the light families' deep mark (appearances.ts). */
export const FLAME_SHADES = ['#f9901f', '#df7212', '#a34b0b', '#7a3100'] as const;

/** The primary's fills the flame lies on: at rest, under the pointer, pressed. */
export const FLAME_GROUNDS = [
  'primary',
  'primary-hi',
  'primary-lo',
] as const satisfies readonly ColourToken[];

/** The signals the flame is kept apart from (it is next's own colour, so not from next). */
export const FLAME_APART = [
  'live',
  'live-edge',
  'onair',
  'warning',
] as const satisfies readonly ColourToken[];

/** The least CIEDE2000 between two colours over usual, protan, deutan and tritan vision. */
const apart = (x: string, y: string) => Math.min(...VISIONS.map((v) => deltaE00(x, y, v)));

/** What a flame colour fails on an appearance, in a line each; empty when it may be drawn. */
export function flameProblems(a: Appearance, colour: string): string[] {
  return [
    ...FLAME_GROUNDS.flatMap((g) => {
      const value = contrastRatio(colour, a.colours[g]);
      return value >= 3
        ? []
        : [`flame ${colour} on ${g} ${a.colours[g]}: ${value.toFixed(2)}:1, at least 3:1`];
    }),
    ...FLAME_APART.flatMap((s) => {
      const value = apart(colour, a.colours[s]);
      return value >= SIGNAL_MIN
        ? []
        : [`flame ${colour} vs ${s} ${a.colours[s]}: ${value.toFixed(1)}, at least ${String(SIGNAL_MIN)}`];
    }),
  ];
}

const chosen = new WeakMap<Appearance, string | null>();

/** Next's flame on an appearance: the first bhagwa that may be drawn on its primary's fills, or none. */
export function nextFlame(a: Appearance): string | null {
  const known = chosen.get(a);
  if (known !== undefined) return known;
  const colour =
    [a.colours.next, a.colours['next-fg'], ...FLAME_SHADES].find((c) => flameProblems(a, c).length === 0) ??
    null;
  chosen.set(a, colour);
  return colour;
}
