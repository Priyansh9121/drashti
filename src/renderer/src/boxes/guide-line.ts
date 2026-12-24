/** The edge of a guide line, so that it is seen on a dark slide too. */
export const GUIDE_EDGE = '#ffffff';

/** A guide line over a slide: its blue, and a white edge `px` wide on every side of it. */
export const guideLine = (px: number) => ({
  background: 'var(--color-guide)',
  boxShadow: `0 0 0 ${String(px)}px ${GUIDE_EDGE}`,
});
