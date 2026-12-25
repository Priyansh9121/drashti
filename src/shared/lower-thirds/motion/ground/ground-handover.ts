/**
 * One reading ground, never laid twice (sweep A108, A116). An item's ground copy (an overlay node in the 'ground'
 * ink) and the native panel it lies on are the same reading ground. Where one of them already grounds the other at
 * its full opacity, the other is cut away there. A translucent look's ground is then laid once, not twice. An opaque
 * look draws exactly what it drew: the part cut away lay under a full-opacity ground (or over one, in the same ink).
 * A cut stops short of the covering ground's own edges by LT_HANDOVER_OVERLAP_PX_29, so the cut ground still reaches
 * in under them and no antialiased seam opens between the two.
 */
import type { LtRect29 } from '../kit/contract';

/** How far a cut ground still reaches in under the ground that covers it (band px). */
export const LT_HANDOVER_OVERLAP_PX_29 = 1;

type Span = readonly [number, number];
interface Part {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** A slab's spans (in order of where they start) merged where they meet. */
function merged(spans: Iterable<Span>): [number, number][] {
  const out: [number, number][] = [];
  for (const [a, b] of spans) {
    const last = out.at(-1);
    if (last && a <= last[1]) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}

const finite = (r: LtRect29): boolean =>
  Number.isFinite(r.x) &&
  Number.isFinite(r.y) &&
  Number.isFinite(r.x + r.width) &&
  Number.isFinite(r.y + r.height);

/** The union of rectangles as disjoint ones: horizontal slabs, each with its merged spans. */
export function ltDisjoint29(rects: readonly LtRect29[]): Part[] {
  const ys = [...new Set(rects.flatMap((r) => [r.y, r.y + r.height]))].sort((a, b) => a - b);
  // A band's rectangles take one sweep down the slabs; any with a value that is not finite take each slab's own pass
  // over all of them. Both give the same parts in the same order.
  return rects.every(finite) ? swept(rects, ys) : slabbed(rects, ys);
}

/** Each slab's own pass: the rectangles over it, by where they start, merged; each joins a part that ends on it. */
function slabbed(rects: readonly LtRect29[], ys: readonly number[]): Part[] {
  const out: Part[] = [];
  for (let k = 0; k + 1 < ys.length; k += 1) {
    const y0 = ys[k] ?? 0;
    const y1 = ys[k + 1] ?? y0;
    if (y1 <= y0) continue;
    const spans: Span[] = rects
      .filter((r) => r.y <= y0 && r.y + r.height >= y1)
      .map((r): Span => [r.x, r.x + r.width])
      .sort((a, b) => a[0] - b[0]);
    for (const [a, b] of merged(spans)) {
      // A slab that continues one just above with the same span joins it (fewer points, the same region).
      const above = out.find((r) => r.x === a && r.x + r.width === b && r.y + r.height === y0);
      if (above) above.height = y1 - above.y;
      else out.push({ x: a, y: y0, width: b - a, height: y1 - y0 });
    }
  }
  return out;
}

/** The ones of `live` in order of their row (`rowOf`, below `rows`), each row's in their own order. */
function byRow(live: readonly number[], rowOf: Int32Array, rows: number): Int32Array {
  const first = new Int32Array(rows + 1);
  for (const i of live) {
    const k = (rowOf[i] ?? 0) + 1;
    first[k] = (first[k] ?? 0) + 1;
  }
  for (let k = 1; k <= rows; k += 1) first[k] = (first[k] ?? 0) + (first[k - 1] ?? 0);
  const out = new Int32Array(live.length);
  for (const i of live) {
    const k = rowOf[i] ?? 0;
    out[first[k] ?? 0] = i;
    first[k] = (first[k] ?? 0) + 1;
  }
  return out;
}

/**
 * The same as `slabbed`, by one sweep down the slabs. A rectangle lies over slab k (ys[k] to ys[k + 1]) from the y it
 * starts on to the one it ends on: it joins the slabs' list there and leaves it there. The list is kept in the order
 * the stable sort by x leaves them (by x, then in their own order). The parts are filed by their bottom (y + height,
 * read as `slabbed` reads it), each list in their order, so the first part on a slab's top with a span is found there.
 */
function swept(rects: readonly LtRect29[], ys: readonly number[]): Part[] {
  const row = new Map<number, number>();
  ys.forEach((y, k) => row.set(y, k));
  const n = rects.length;
  const x0 = new Float64Array(n);
  const x1 = new Float64Array(n);
  const s = new Int32Array(n);
  const e = new Int32Array(n);
  const live: number[] = [];
  rects.forEach((r, i) => {
    x0[i] = r.x;
    x1[i] = r.x + r.width;
    s[i] = row.get(r.y) ?? 0;
    e[i] = row.get(r.y + r.height) ?? 0;
    if ((e[i] ?? 0) > (s[i] ?? 0)) live.push(i);
  });
  const joins = byRow(live, s, ys.length);
  const leaves = byRow(live, e, ys.length);
  const over: number[] = [];
  // Where rectangle i lies (or would) in the list: after every one before it.
  const placeOf = (i: number): number => {
    const a = x0[i] ?? 0;
    let lo = 0;
    let hi = over.length;
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2);
      const j = over[mid] ?? i;
      const b = x0[j] ?? 0;
      if (b < a || (b === a && j < i)) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  const out: Part[] = [];
  const byBottom = new Map<number, number[]>();
  const file = (p: number, part: Part): void => {
    const bottom = part.y + part.height;
    const list = byBottom.get(bottom);
    if (!list) {
      byBottom.set(bottom, [p]);
      return;
    }
    let at = list.length;
    while (at > 0 && (list[at - 1] ?? p) > p) at -= 1;
    list.splice(at, 0, p);
  };
  // A slab that continues one just above with the same span joins it (fewer points, the same region).
  const lay = (a: number, b: number, y0: number, y1: number): void => {
    const open = byBottom.get(y0);
    let q = -1;
    if (open)
      for (let m = 0; m < open.length; m += 1) {
        const r = out[open[m] ?? -1];
        if (r?.x === a && r.x + r.width === b) {
          q = m;
          break;
        }
      }
    const p = open?.[q];
    const above = p === undefined ? undefined : out[p];
    if (open && p !== undefined && above) {
      open.splice(q, 1);
      above.height = y1 - above.y;
      file(p, above);
    } else {
      const part = { x: a, y: y0, width: b - a, height: y1 - y0 };
      out.push(part);
      file(out.length - 1, part);
    }
  };
  let joined = 0;
  let left = 0;
  for (let k = 0; k + 1 < ys.length; k += 1) {
    for (; left < leaves.length && e[leaves[left] ?? 0] === k; left += 1)
      over.splice(placeOf(leaves[left] ?? 0), 1);
    for (; joined < joins.length && s[joins[joined] ?? 0] === k; joined += 1) {
      const i = joins[joined] ?? 0;
      over.splice(placeOf(i), 0, i);
    }
    const y0 = ys[k] ?? 0;
    const y1 = ys[k + 1] ?? y0;
    if (y1 <= y0) continue;
    // The spans merged where they meet, as `merged` merges them, each laid as it is done.
    let has = false;
    let a = 0;
    let b = 0;
    for (const i of over) {
      const ia = x0[i] ?? 0;
      const ib = x1[i] ?? 0;
      if (has && ia <= b) b = Math.max(b, ib);
      else {
        if (has) lay(a, b, y0, y1);
        has = true;
        a = ia;
        b = ib;
      }
    }
    if (has) lay(a, b, y0, y1);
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
