import { contrastRatio, deltaE00, VISIONS } from '../contrast';
import type { Appearance } from './appearances';
import { gradientPoints } from './rules';

/*
 * Drashti's name in Gujarati beside "Drashti" in the top bar (alpha.28, Signature 3; the owner: "Yes, દૃષ્ટિ
 * (Recommended)"), behind a thin rule. The brand's colours, measured from the owner's opening photo
 * (resources/opening/default.jpg): the cushion's velvet maroon for the name, the carved throne's gold for the rule.
 * Brand only, never a signal: so each is used only where it reads on that appearance's top bar and is kept 10 from
 * LIVE's red; elsewhere the name takes the top bar's own words' colour and the rule its controls' edge.
 *
 * The name reads at 4.5:1 at every point of the top bar's gradient and on a live look's touch (rules.ts, as the
 * top bar's own words do); the rule, a line that marks nothing, at 3:1 there so it is seen.
 */

/** The name, as the dictionary spells it (the owner chose દૃષ્ટિ over દ્રષ્ટિ). */
export { GUJARATI_NAME } from './wordmark-name';

/**
 * Velvet maroon and throne gold, for a light top bar and a dark one (Signature 3's sig-swami.css). The light gold
 * is a touch lighter than the mockup's #a8874f (CIEDE2000 2.6): that one is 7.9 from LIVE's red for a person without
 * working green cones, this one 10.2, at 3.14:1 on White's top bar.
 */
export const BRAND = {
  maroon: { light: '#7a1a28', dark: '#cf6a77' },
  gold: { light: '#ab8d5c', dark: '#c2a26c' },
} as const;

export interface WordmarkColours {
  /** The Gujarati name. */
  name: string;
  /** The rule between it and "Drashti". */
  rule: string;
}

/** Every colour a top bar's words sit on: each point of its gradient and a live look's touch. */
export function headerGrounds(a: Appearance): string[] {
  const d = a.decoration;
  return [...gradientPoints(d.header, d['header-2']), ...(a.moving?.touch ? [a.moving.touch] : [])];
}

const apart = (x: string, y: string) => Math.min(...VISIONS.map((v) => deltaE00(x, y, v)));

/** The first colour that meets `ratio` on every ground and is 10 from LIVE (its own red and its frame's), or none. */
function first(colours: readonly string[], grounds: readonly string[], ratio: number, a: Appearance) {
  return colours.find(
    (c) =>
      grounds.every((g) => contrastRatio(c, g) >= ratio) &&
      apart(c, a.colours.live) >= 10 &&
      apart(c, a.colours['live-edge']) >= 10,
  );
}

/** The wordmark's colours on an appearance's top bar: a dark top bar tries the brand's dark colours first. */
export function wordmarkColours(a: Appearance): WordmarkColours {
  const grounds = headerGrounds(a);
  const d = a.decoration;
  const ground = grounds[0] ?? d.header;
  const side = contrastRatio('#000000', ground) >= contrastRatio('#ffffff', ground) ? 'light' : 'dark';
  const other = side === 'light' ? 'dark' : 'light';
  return {
    name: first([BRAND.maroon[side], BRAND.maroon[other]], grounds, 4.5, a) ?? d['on-header'],
    rule: first([BRAND.gold[side], BRAND.gold[other]], grounds, 3, a) ?? d['header-field'],
  };
}
