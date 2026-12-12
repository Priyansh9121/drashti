/*
 * The signals (alpha.28, P12, Signature 3: the owner's "mahant swami colours", and his option A of 11 Dec 2026).
 * Kumkum red is on the screens now (LIVE), bhagwa is what goes next (`next`), and kesar yellow needs a look
 * (`warning`, amber until alpha.28). This file is the one place the choice lives: how far apart the signals are
 * kept, the hues that carry their meaning, and which re-coloured looks keep the amber they had until alpha.28.
 */

/** Every two signals at least this far apart for everyone (CIEDE2000, in usual, protan, deutan and tritan vision). */
export const SIGNAL_MIN = 10;

/**
 * The hues that carry the signals' meaning (OKLCH, read to the whole degree): kesar from the tilak (#e2aa2c, 82°),
 * bhagwa from the robe (#ef7b26 and #d76018, 46–51°).
 */
export const KESAR_HUES = { from: 80, to: 100 } as const;
export const BHAGWA_HUES = { from: 44, to: 64 } as const;

/** A signal is a colour, not a grey, where it is drawn strongest (OKLCH chroma, as option A was measured). */
export const SIGNAL_CHROMA = 0.08;

/** A hue (OKLCH degrees) inside one of the signals' bands, read to the whole degree. */
export const inHues = (hue: number, hues: { readonly from: number; readonly to: number }): boolean =>
  Math.round(hue) >= hues.from && Math.round(hue) <= hues.to;

/**
 * Option A's six looks whose own colours left no room for a kesar mark 10 from them that reads on their surfaces and
 * top bar. Each takes the smallest change of its own heading, second colour or top bar that makes room (Champa and
 * Moti: none, a near-black kesar mark), as the owner accepted them on 11 Dec 2026
 * (reports/ui29/sig3/six-recolour.png).
 */
export const RECOLOURED = ['annakut', 'guru-purnima', 'gulmohar', 'champa', 'moti', 'gold-leaf'] as const;
export type Recoloured = (typeof RECOLOURED)[number];

/**
 * The re-coloured looks the owner turns down: each keeps its colours and amber warning from before alpha.28
 * (appearances.ts, AMBER_BEFORE), and its warning and next are not measured as kesar and bhagwa. Empty: he accepted
 * all six.
 */
export const AMBER_FALLBACK: ReadonlySet<Recoloured> = new Set<Recoloured>([]);
