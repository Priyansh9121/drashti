import { isBigMoment30, type BigMoment30 } from '../wallpapers/big-moments';

/**
 * Seven calm slide changes that redraw the whole slide (alpha.31; the owner, 25 Dec: "flex all … add all this"): what the
 * picker shows under this name, in this order. Drawn by the hall's graphics chip (render/transition/hall-moves.ts), a Fade where
 * there is none. Never a default.
 */
export const HALL_MOVES_NAME = 'Water, glass and light';
const move = <K extends string, N extends string>(
  kind: K,
  name: N,
  durationMs: number,
  family = HALL_MOVES_NAME,
) => ({
  kind,
  name,
  family,
  tier: 'max' as const,
  calmSafe: true,
  durationMs,
  nativeEffect: kind,
});
export const HALL_MOVES = [
  move('liquid', 'Liquid', 1000),
  move('fluted-glass', 'Fluted glass', 1000),
  move('ink-in-water', 'Ink in water', 1100),
  move('lens', 'Lens', 900),
  move('silk-curtain', 'Silk curtain', 900),
  move('dawn', 'Dawn', 1200),
  // alpha.32 (the owner, 26 Dec: the mandir's doors "in slides animations" too).
  move('mandir-doors', 'The mandir’s doors', 1200),
] as const;
/** The old slide stands whole for this part of their clock (0.2 of the way to words that can be read): meanwhile the two
 * slides are taken and sent. Pictures that come later still are waited for twice as long, then the slide fades. */
export const HALL_MOVES_WAIT = 0.2;
/**
 * Two changes that a volunteer finds under Depth, drawn in the same way since 25 Dec: tall lacquered doors that open out
 * of the slide, and a passage of dark glass and gold frames to the next one. They keep their names, places and lengths.
 */
export const HALL_DEPTHS = [
  move('barn-doors-v', 'Depth shutters', 1200, 'Depth'),
  move('zoom-through', 'Nested frame passage', 1200, 'Depth'),
] as const;
export type HallMove = (typeof HALL_MOVES | typeof HALL_DEPTHS)[number]['kind'];
export const isHallMove = (kind: string): kind is HallMove =>
  [...HALL_MOVES, ...HALL_DEPTHS].some((item) => item.kind === kind);
/** The changes the chip draws with the two slides whole, their pictures too: these and the Big moments. */
export const drawsWholeSlides = (kind: string): kind is HallMove | BigMoment30 =>
  isHallMove(kind) || isBigMoment30(kind);
