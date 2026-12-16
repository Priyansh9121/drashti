/**
 * One reading ground, never laid twice (sweep A108, A116). An item's ground copy (an overlay node in the 'ground'
 * ink) and the native panel it lies on are the same reading ground. Where one of them already grounds the other at
 * its full opacity, the other is cut away there. A translucent look's ground is then laid once, not twice. An opaque
 * look draws exactly what it drew: the part cut away lay under a full-opacity ground (or over one, in the same ink).
 * A cut stops short of the covering ground's own edges by LT_HANDOVER_OVERLAP_PX_29, so the cut ground still reaches
 * in under them and no antialiased seam opens between the two.
 */
import type { LtRect29 } from './contract';

/** How far a cut ground still reaches in under the ground that covers it (band px). */
export const LT_HANDOVER_OVERLAP_PX_29 = 1;

type Span = readonly [number, number];
interface Part {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The union of rectangles as disjoint ones: horizontal slabs, each with its merged spans. */
export function ltDisjoint29(rects: readonly LtRect29[]): Part[] {
  const ys = [...new Set(rects.flatMap((r) => [r.y, r.y + r.height]))].sort((a, b) => a - b);
  const out: Part[] = [];
  for (let k = 0; k + 1 < ys.length; k += 1) {
    const y0 = ys[k] ?? 0;
    const y1 = ys[k + 1] ?? y0;
    if (y1 <= y0) continue;
    const spans: Span[] = rects
      .filter((r) => r.y <= y0 && r.y + r.height >= y1)
      .map((r): Span => [r.x, r.x + r.width])
      .sort((a, b) => a[0] - b[0]);
    const merged: [number, number][] = [];
    for (const [a, b] of spans) {
      const last = merged.at(-1);
      if (last && a <= last[1]) last[1] = Math.max(last[1], b);
      else merged.push([a, b]);
    }
    for (const [a, b] of merged) {
      // A slab that continues one just above with the same span joins it (fewer points, the same region).
      const above = out.find((r) => r.x === a && r.x + r.width === b && r.y + r.height === y0);
      if (above) above.height = y1 - above.y;
      else out.push({ x: a, y: y0, width: b - a, height: y1 - y0 });
    }
  }
  return out;
}

const pct = (v: number): string => {
  const n = Math.min(100, Math.max(0, 100 * v));
  const text = n.toFixed(3).replace(/\.?0+$/u, '');
  return `${text === '-0' ? '0' : text}%`;
};

/**
 * The clip of a ground drawn over `self` (band px; the clip is taken on that box) that leaves out what `covers`
 * already ground there at full opacity: an even-odd polygon, each covered part cut out of it, short of a cover's
 * edges that lie inside `self` by `overlap`. '' when no cover reaches it; an empty inset when the covers take it all.
 */
export function ltGroundCut29(
  self: LtRect29,
  covers: readonly LtRect29[],
  overlap: number = LT_HANDOVER_OVERLAP_PX_29,
): string {
  if (self.width <= 0 || self.height <= 0) return '';
  const right = self.x + self.width;
  const bottom = self.y + self.height;
  const holes: LtRect29[] = [];
  for (const c of covers) {
    const x0 = c.x > self.x ? c.x + overlap : self.x;
    const y0 = c.y > self.y ? c.y + overlap : self.y;
    const x1 = c.x + c.width < right ? c.x + c.width - overlap : right;
    const y1 = c.y + c.height < bottom ? c.y + c.height - overlap : bottom;
    if (x1 > x0 && y1 > y0) holes.push({ x: x0, y: y0, width: x1 - x0, height: y1 - y0 });
  }
  if (holes.length === 0) return '';
  const parts = ltDisjoint29(holes);
  const [only] = parts;
  const whole =
    parts.length === 1 &&
    only !== undefined &&
    only.x <= self.x &&
    only.y <= self.y &&
    only.x + only.width >= right &&
    only.y + only.height >= bottom;
  if (whole) return 'inset(50%)';
  const fx = (x: number) => pct((x - self.x) / self.width);
  const fy = (y: number) => pct((y - self.y) / self.height);
  const points = ['0% 0%', '100% 0%', '100% 100%', '0% 100%', '0% 0%'];
  for (const h of parts) {
    const [a, b, c, d] = [fx(h.x), fy(h.y), fx(h.x + h.width), fy(h.y + h.height)];
    // Into the hole and round it, then back out the same way: the bridge has no area.
    points.push(`${a} ${b}`, `${a} ${d}`, `${c} ${d}`, `${c} ${b}`, `${a} ${b}`, '0% 0%');
  }
  return `polygon(evenodd, ${points.join(', ')})`;
}
