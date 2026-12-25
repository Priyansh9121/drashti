import { LIGHT_STATES } from '../../../shared/appearance/colours/appearances';

/*
 * What Drashti draws over a slide in its editors (alpha.31): a slide may be light, dark or a photograph, so every line
 * is of two tones, its own colour and white, and every word stands on a white plate. Each colour is 4.5:1 or more on
 * white, so a line is seen and a word is read whatever lies under them.
 */

/** A line's second tone, and the plate its words stand on. */
export const GUIDE_EDGE = '#ffffff';

/** A guide's and a safe frame's blue, a message's deep orange, a cut's red. */
export const GUIDE_COLOURS = {
  guide: 'var(--color-guide)',
  message: LIGHT_STATES['next-fg'],
  cut: LIGHT_STATES.danger,
} as const;

/** A line over a slide: its colour, and a white edge `px` wide on every side of it. */
export const guideLine = (px: number, colour: string = GUIDE_COLOURS.guide) => ({
  background: colour,
  boxShadow: `0 0 0 ${String(px)}px ${GUIDE_EDGE}`,
});

/** A dashed frame over a slide: its colour's dashes, with white between them. */
export const guideFrame = (px: number, colour: string = GUIDE_COLOURS.guide) => ({
  border: `${String(px)}px solid ${GUIDE_EDGE}`,
  outline: `${String(px)}px dashed ${colour}`,
  outlineOffset: -px,
});

/** The same dashes, along the top of a band only. */
export const guideTop = (px: number, colour: string) => ({
  background: `repeating-linear-gradient(90deg, ${colour} 0 ${String(px * 4)}px, ${GUIDE_EDGE} 0 ${String(px * 7)}px) top / 100% ${String(px)}px no-repeat`,
});

/** A line's words: its colour, on white. */
export const guideWords = (colour: string = GUIDE_COLOURS.guide) => ({
  color: colour,
  background: GUIDE_EDGE,
});
