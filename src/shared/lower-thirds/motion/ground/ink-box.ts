/**
 * alpha.29 lower thirds: a measured line's ink boxes (E119). The view (measureLtBox29) measures each cluster twice:
 * - its advance box, the Range rect over it: its advance in x, and in y the height of the line's own (first) font;
 * - its real ink, from canvas measureText in the cluster's own font, fallback faces included.
 * This turns the two into the contract's grapheme and word rects (LtLineBox29), so a ground laid under them holds the
 * ink, not only the line font's height.
 *
 * Why: a line takes its ascent and descent from its first font, but a letter that font lacks is drawn by a fallback.
 * A Gujarati name in Montserrat is drawn by Noto Sans Gujarati, whose 'ુ', 'ૃ' and '્ર' hang about 0.115 em below
 * Montserrat's descent; Noto Serif Gujarati's 'ગૃ' also reaches 0.18 em past its advance on the right.
 *
 * THE RULE (ink-box.test.ts; gujarati-clusters.test.ts holds every item to it on real bands): every glyph's ink
 * lies inside the ink box of the cluster it is drawn in, or of the cluster on its row whose column it reaches into.
 * - In y, the clusters of one row share one span: every advance box and every ink of the row. That is the font-aware
 *   pad: exactly as far as the row's ink passes the line font's height, and nothing where it does not.
 * - In x, a cluster keeps its advance, grown only where its own ink passes it into no other cluster's column: at the
 *   ends of the row, and into a gap (a space), never past half the gap (the cluster across it may reach in as well).
 *   Clusters that touch keep touching, so a ground per cluster still never puts an edge inside a neighbour.
 * Without ink (no canvas here, or a blank cluster) a cluster's ink box is its advance box, as before.
 */
import type { LtRect29 } from '../kit/contract';

/** One measured cluster: its advance box, and its real ink (null: none, or not measurable here). */
export interface LtClusterMeasure29 {
  readonly advance: LtRect29;
  readonly ink: LtRect29 | null;
}

/** Two clusters closer than this (band px) touch: there is no gap between them to grow into. */
const TOUCH = 0.5;

const right = (r: LtRect29) => r.x + r.width;
const bottom = (r: LtRect29) => r.y + r.height;
/** Two advance boxes on one row: they share more than half the shorter one's height (a wrapped line starts a row). */
const sameRow = (a: LtRect29, b: LtRect29) =>
  Math.min(bottom(a), bottom(b)) - Math.max(a.y, b.y) > Math.min(a.height, b.height) / 2;

/** The rows of a line, as runs of cluster indexes in reading order. */
function rowsOf(clusters: readonly LtClusterMeasure29[]): number[][] {
  const rows: number[][] = [];
  clusters.forEach((c, i) => {
    const row = rows[rows.length - 1];
    const last = row ? clusters[row[row.length - 1] ?? -1] : undefined;
    if (row && last && sameRow(last.advance, c.advance)) row.push(i);
    else rows.push([i]);
  });
  return rows;
}

/** How far a cluster may grow into the gap beside it: all the way at a row's end, half a gap, nothing at a neighbour. */
const room = (gap: number | null) => (gap === null ? Number.POSITIVE_INFINITY : gap > TOUCH ? gap / 2 : 0);

/** The contract's grapheme rects for a line's clusters (no spaces among them), in the same order: their ink boxes. */
export function inkBoxes29(clusters: readonly LtClusterMeasure29[]): LtRect29[] {
  const boxes: LtRect29[] = clusters.map((c) => c.advance);
  for (const row of rowsOf(clusters)) {
    const members = row.flatMap((i) => {
      const c = clusters[i];
      return c ? [c] : [];
    });
    const spans = members.flatMap((c) => (c.ink ? [c.advance, c.ink] : [c.advance]));
    const top = Math.min(...spans.map((r) => r.y));
    const foot = Math.max(...spans.map(bottom));
    row.forEach((i, k) => {
      const c = clusters[i];
      if (!c) return;
      const prev = clusters[row[k - 1] ?? -1];
      const next = clusters[row[k + 1] ?? -1];
      const a = c.advance;
      const left = c.ink
        ? Math.min(Math.max(0, a.x - c.ink.x), room(prev ? a.x - right(prev.advance) : null))
        : 0;
      const grow = c.ink
        ? Math.min(Math.max(0, right(c.ink) - right(a)), room(next ? next.advance.x - right(a) : null))
        : 0;
      boxes[i] = { x: a.x - left, y: top, width: a.width + left + grow, height: foot - top };
    });
  }
  return boxes;
}

/**
 * The contract's word rects: each word's advance box (its Range rect) grown to the ink boxes of its clusters (those
 * whose advance centre lies in it), so a ground on a word holds every glyph of it.
 */
export function wordInkBoxes29(
  words: readonly LtRect29[],
  clusters: readonly LtClusterMeasure29[],
  boxes: readonly LtRect29[],
): LtRect29[] {
  return words.map((w) => {
    let x0 = w.x;
    let y0 = w.y;
    let x1 = right(w);
    let y1 = bottom(w);
    clusters.forEach((c, i) => {
      const box = boxes[i];
      const cx = c.advance.x + c.advance.width / 2;
      const cy = c.advance.y + c.advance.height / 2;
      if (!box || cx < w.x || cx > right(w) || cy < w.y || cy > bottom(w)) return;
      x0 = Math.min(x0, box.x);
      y0 = Math.min(y0, box.y);
      x1 = Math.max(x1, right(box));
      y1 = Math.max(y1, bottom(box));
    });
    return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
  });
}

/** The union of the clusters' real ink (null: none measured): where the words' glyphs are actually drawn. */
export function inkUnion29(clusters: readonly LtClusterMeasure29[]): LtRect29 | null {
  const inks = clusters.flatMap((c) => (c.ink ? [c.ink] : []));
  if (inks.length === 0) return null;
  const x = Math.min(...inks.map((r) => r.x));
  const y = Math.min(...inks.map((r) => r.y));
  return { x, y, width: Math.max(...inks.map(right)) - x, height: Math.max(...inks.map(bottom)) - y };
}
