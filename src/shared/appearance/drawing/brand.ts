import { contrastRatio, deltaE00, VISIONS } from '../../words/contrast';
import type { Appearance, ColourToken } from '../colours/appearances';
import { SIGNAL_MIN } from '../colours/signals';
import { ZONES } from '../colours/zones';

/*
 * The brand's gold (alpha.28, P12 Signature 3: the carved throne's gold, measured from the owner's opening photo): ticks
 * on the chosen playlist, the open tool and the chosen wallpaper, and the hairlines under the running order's groups
 * and along the status bar's top. Brand only, never a signal: a tick is a mark, so it reads at 3:1 on every surface it
 * can sit on (the window's own and each zone's), and it is kept SIGNAL_MIN from LIVE, LIVE's frame, what goes next
 * (bhagwa) and a warning (kesar) in every colour vision (rules.ts measures it as it does the signals). ON AIR is read
 * only from its own badge, never from a tick, as the second colour is not measured against it either.
 *
 * Gold where a shade of it can: the throne's gold first (wordmark.ts's, the light and the dark), then a deeper or a
 * paler one of the same hue, measured over the 68 looks. Where none can (the gold would read as bhagwa or kesar there,
 * or not be seen), the look keeps its own colour for the ticks, as before alpha.28 (its accent), or failing that its
 * words' grey; and its hairlines stay its own lines.
 */

/** The throne's gold and its nearest shades that hold on the looks' surfaces, for a light look and a dark one. */
export const GOLD_SHADES = {
  light: ['#ab8d5c', '#8c7759', '#897456'],
  dark: ['#c2a26c', '#c5b693'],
} as const;

/** The signals a tick is kept apart from. */
export const GOLD_APART = ['live', 'live-edge', 'next', 'warning'] as const satisfies readonly ColourToken[];

/** A look's own colours a tick falls back to, in turn, where no gold holds. */
const FALLBACK = ['accent', 'fg', 'muted', 'faint'] as const satisfies readonly ColourToken[];

/** How much of the gold a hairline is: a line that only divides, seen as gold, never as strong as a tick. */
export const HAIRLINE_ALPHA = 0.5;

const SURFACES = ['ink', 'panel', 'panel-2', 'panel-3'] as const;

/** Every surface a tick can sit on: the window's own, and each zone's. */
export function goldGrounds(a: Appearance): string[] {
  return [
    ...new Set([
      ...SURFACES.map((s) => a.colours[s]),
      ...ZONES.flatMap((z) => SURFACES.map((s) => a.zones[z][s])),
    ]),
  ];
}

/** The least CIEDE2000 between two colours over usual, protan, deutan and tritan vision. */
const apart = (x: string, y: string) => Math.min(...VISIONS.map((v) => deltaE00(x, y, v)));

/** What a tick colour fails on an appearance, in a line each; empty when it holds. */
export function tickProblems(a: Appearance, colour: string): string[] {
  return [
    ...goldGrounds(a).flatMap((g) => {
      const value = contrastRatio(colour, g);
      return value >= 3 ? [] : [`tick ${colour} on ${g}: ${value.toFixed(2)}:1, at least 3:1`];
    }),
    ...GOLD_APART.flatMap((s) => {
      const value = apart(colour, a.colours[s]);
      return value >= SIGNAL_MIN
        ? []
        : [`tick ${colour} vs ${s} ${a.colours[s]}: ${value.toFixed(1)}, at least ${String(SIGNAL_MIN)}`];
    }),
  ];
}

export interface BrandGold {
  /** The ticks' colour. */
  tick: string;
  /** Whether it is gold (a shade of the throne's), or the look's own. */
  gold: boolean;
  /** A tick's sign drawn on it (the chosen wallpaper's ✓): black or white, whichever reads more. */
  on: string;
  /** The hairlines: the gold, see-through (#rrggbbaa), or the look's own line where the ticks are not gold. */
  line: string;
}

const chosen = new WeakMap<Appearance, BrandGold>();

/** "#rrggbb" at an alpha, as "#rrggbbaa". */
const tinted = (hex: string, alpha: number) =>
  `${hex}${Math.round(alpha * 255)
    .toString(16)
    .padStart(2, '0')}`;

/** The brand's gold on an appearance (its ticks, their sign and its hairlines). */
export function brandGold(a: Appearance): BrandGold {
  const known = chosen.get(a);
  if (known !== undefined) return known;
  const other = a.base === 'dark' ? 'light' : 'dark';
  const gold = [...GOLD_SHADES[a.base], ...GOLD_SHADES[other]].find((c) => tickProblems(a, c).length === 0);
  const tick =
    gold ?? FALLBACK.map((t) => a.colours[t]).find((c) => tickProblems(a, c).length === 0) ?? a.colours.fg;
  const result: BrandGold = {
    tick,
    gold: gold !== undefined,
    on: contrastRatio('#000000', tick) >= contrastRatio('#ffffff', tick) ? '#000000' : '#ffffff',
    line: gold === undefined ? a.colours.line : tinted(gold, HAIRLINE_ALPHA),
  };
  chosen.set(a, result);
  return result;
}
