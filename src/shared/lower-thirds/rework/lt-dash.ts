/**
 * A normalised (pathLength=1) dash value as SVG text, for every painter that writes stroke-dasharray or
 * stroke-dashoffset on such a path: rounded to 6 decimals, so the string stays short and free of float noise (no -0),
 * yet a slow light still glides. Rounded to 3 decimals, a dash stepped by a thousandth of its path at a time, a few px
 * on a lower third's contour: a slow loop light (corner-close's, underline-dual's) visibly ticked along instead of
 * gliding. A millionth is under 0.01 px on any band.
 */
export function ltDashNum29(n: number): string {
  const r = Math.round(n * 1e6) / 1e6;
  return String(Object.is(r, -0) ? 0 : r);
}
