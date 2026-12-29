/** The sides of displays that are not whole eights, as 1366 × 768, 1440 × 900, 1680 × 1050 and 2880 × 1620 have. */
const OTHER_SIDES = [1366, 900, 1050, 1100, 1300, 1620, 1700];

/**
 * How many pixels long a display's side is, or that of a window that fills one, by its `points`. Windows' scales leave
 * parts of a point, and Chromium takes each edge outwards: a 1920 × 1080 laptop at 175 % has 1098 × 618, which times 1.75
 * is no size any display has (1922 × 1082), and pictures were made at that size (alpha.33). There it is the whole size
 * just under: up to two points less, as a display beside another is out at both ends.
 */
export function pixelsOf(points: number, scale: number, windows: boolean): number {
  const most = points * scale;
  if (!windows || scale === 1) return Math.round(most);
  const fits = (side: number) => side > (points - 2) * scale + 0.01 && side <= most + 0.01;
  return [...OTHER_SIDES, Math.floor((most + 0.01) / 8) * 8].find(fits) ?? Math.round(most);
}
