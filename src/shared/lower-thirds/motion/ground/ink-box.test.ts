/**
 * E119: the contract's grapheme and word rects are ink boxes (ink-box.ts). THE RULE, as the view measures a line:
 * every glyph's ink lies inside the ink box of the cluster it is drawn in, or of the cluster on its row whose column it
 * reaches into; so a ground laid under a run of clusters holds their ink, whatever face draws them. Clusters keep their
 * advance in x (touching ones keep touching), and a row's clusters share one span in y.
 */
import { describe, expect, it } from 'vitest';
import type { LtRect29 } from '../kit/contract';
import { inkBoxes29, inkUnion29, wordInkBoxes29, type LtClusterMeasure29 } from './ink-box';

const rect = (x: number, y: number, width: number, height: number): LtRect29 => ({ x, y, width, height });
const right = (r: LtRect29) => r.x + r.width;
const bottom = (r: LtRect29) => r.y + r.height;

/** A row of clusters at y 20, 80 high, laid out from x 40: [advance width, ink or null]. */
function row(
  parts: readonly (readonly [number, ((x: number) => LtRect29) | null, number?])[],
  y = 20,
): LtClusterMeasure29[] {
  let x = 40;
  return parts.map(([width, ink, gapAfter]) => {
    const c = { advance: rect(x, y, width, 80), ink: ink ? ink(x) : null };
    x += width + (gapAfter ?? 0);
    return c;
  });
}

/**
 * THE RULE, checked point by point: every ink, at every quarter pixel across it, lies in the y span of a box of its row
 * that holds that x. `room` lists the ink that may pass it (a gap's far half: the cluster across it owns that).
 */
function inkOffTheBoxes(clusters: readonly LtClusterMeasure29[], boxes: readonly LtRect29[]): string[] {
  const out: string[] = [];
  clusters.forEach((c, i) => {
    const ink = c.ink;
    if (!ink) return;
    const mine = boxes[i];
    if (!mine) return;
    for (let x = ink.x; x <= right(ink) + 1e-9; x += 0.25) {
      const holders = boxes.filter(
        (b, k) =>
          b.x - 1e-9 <= x &&
          right(b) + 1e-9 >= x &&
          Math.abs((boxes[k]?.y ?? 0) - mine.y) < 1e-9 &&
          b.y <= ink.y + 1e-9 &&
          bottom(b) + 1e-9 >= bottom(ink),
      );
      if (holders.length === 0) out.push(`cluster ${String(i)}: ink at x ${x.toFixed(2)} on no box`);
    }
  });
  return out;
}

describe('ink boxes (E119): the grapheme and word rects hold the ink', () => {
  it('without ink (no canvas here) the boxes are the advance boxes, as before', () => {
    const clusters = row([
      [30, null],
      [20, null, 12],
      [25, null],
    ]);
    expect(inkBoxes29(clusters)).toEqual(clusters.map((c) => c.advance));
    expect(inkUnion29(clusters)).toBeNull();
    const words = [rect(40, 20, 50, 80), rect(102, 20, 25, 80)];
    expect(wordInkBoxes29(words, clusters, inkBoxes29(clusters))).toEqual(words);
  });

  it("pads the whole row by the font's tails and tops, exactly that much, and keeps every advance in x", () => {
    // A fallback face: the second cluster's tail hangs 7.4 px below the line font's height, the first's top 2.4 above.
    const clusters = row([
      [30, (x) => rect(x + 1, 17.6, 28, 60)],
      [20, (x) => rect(x + 2, 40, 16, 67.4)],
      [25, (x) => rect(x + 1, 40, 23, 40)],
    ]);
    const boxes = inkBoxes29(clusters);
    const r2 = (r: LtRect29) => [r.x, r.y, r.width, Math.round(r.height * 100) / 100];
    expect(boxes.map(r2)).toEqual([
      [40, 17.6, 30, 89.8],
      [70, 17.6, 20, 89.8],
      [90, 17.6, 25, 89.8],
    ]);
    expect(inkOffTheBoxes(clusters, boxes)).toEqual([]);
    // The advance boxes alone (the old contract) leave the tail and the top off a ground laid under them.
    expect(
      inkOffTheBoxes(
        clusters,
        clusters.map((c) => c.advance),
      ).length,
    ).toBeGreaterThan(0);
  });

  it("a glyph reaching into a touching neighbour's column sits on the neighbour's box; the cells still touch", () => {
    // 'ગૃ' in Noto Serif Gujarati: its sign reaches 0.18 em (11.6 px) past its advance, under the next cluster.
    const clusters = row([
      [30, (x) => rect(x + 1, 40, 40.6, 58)],
      [26, (x) => rect(x + 2, 40, 22, 40)],
    ]);
    const boxes = inkBoxes29(clusters);
    expect(boxes.map((b) => [b.x, b.width])).toEqual([
      [40, 30],
      [70, 26],
    ]);
    expect(boxes[1]?.y).toBe(20);
    expect(bottom(boxes[1] ?? rect(0, 0, 0, 0))).toBe(100);
    expect(inkOffTheBoxes(clusters, boxes)).toEqual([]);
  });

  it('grows a cluster into a word gap by its own ink, never past half the gap, and fully at the ends of a row', () => {
    const clusters = row([
      [30, (x) => rect(x - 3, 30, 43, 50), 16],
      [20, (x) => rect(x - 2, 30, 34, 50), 14],
      [25, (x) => rect(x - 12, 30, 45, 50)],
    ]);
    const boxes = inkBoxes29(clusters);
    // Row start: all 3 px. Into the 16 px gap: 8 px of the 10 the first reaches. Into the 14 px gap: 7 px of the
    // second's 12 and 7 of the third's 12. Row end: all 8 px.
    expect(boxes.map((b) => [b.x, right(b)])).toEqual([
      [37, 78],
      [84, 113],
      [113, 153],
    ]);
    // A gap's far half is the other cluster's: past it, an ink is on a ground only if that cluster reaches there
    // (the second's and the third's meet). The first's last 2 px are the case the rule leaves to the measure: the
    // real reaches into a word gap are far under half of it (gujarati-ink-29.test.ts).
    const off = inkOffTheBoxes(clusters, boxes);
    expect(off.length).toBeGreaterThan(0);
    expect(
      off.every((s) => s.startsWith('cluster 0: ink at x 7') || s.startsWith('cluster 0: ink at x 8')),
    ).toBe(true);
  });

  it('a wrapped line pads each row by its own ink', () => {
    const top = row([
      [30, (x) => rect(x, 30, 30, 75)],
      [20, (x) => rect(x, 30, 20, 50)],
    ]);
    const second = row([[40, (x) => rect(x, 120, 40, 40)]], 100);
    const boxes = inkBoxes29([...top, ...second]);
    expect(boxes.map((b) => [b.y, bottom(b)])).toEqual([
      [20, 105],
      [20, 105],
      [100, 180],
    ]);
  });

  it('a word box is its advance grown to its clusters, and the ink union is where the glyphs are drawn', () => {
    const clusters = row([
      [30, (x) => rect(x - 2, 17, 34, 60), 16],
      [20, (x) => rect(x + 1, 40, 18, 68)],
    ]);
    const boxes = inkBoxes29(clusters);
    const words = wordInkBoxes29([rect(40, 20, 30, 80), rect(86, 20, 20, 80)], clusters, boxes);
    expect(words).toEqual([rect(38, 17, 34, 91), rect(86, 17, 20, 91)]);
    expect(inkUnion29(clusters)).toEqual(rect(38, 17, 67, 91));
  });

  it('holds the rule over many made-up rows (tails, tops, overhangs into neighbours and under half a gap)', () => {
    let seed = 7;
    const rnd = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    for (let n = 0; n < 300; n++) {
      const count = 2 + Math.floor(rnd() * 9);
      const widths = Array.from({ length: count }, () => 8 + rnd() * 40);
      const gaps = Array.from({ length: count }, () => (rnd() < 0.3 ? 8 + rnd() * 20 : 0));
      const advances: LtRect29[] = [];
      let x = 40;
      widths.forEach((w, i) => {
        advances.push(rect(x, 20, w, 80));
        x += w + (gaps[i] ?? 0);
      });
      // How far a cluster's ink may pass its advance on one side: freely at a row's end, under half a gap, and over
      // a touching neighbour at most as far as that neighbour's own column goes.
      const most = (gap: number | null, neighbour: number) =>
        gap === null ? 10 : gap > 0 ? gap / 2 - 0.01 : neighbour;
      const clusters: LtClusterMeasure29[] = advances.map((a, i) => {
        if (rnd() < 0.1) return { advance: a, ink: null };
        const side = (gap: number | null, neighbour: number) =>
          rnd() < 0.3 ? rnd() * most(gap, neighbour) : -rnd() * 3;
        const left = side(i > 0 ? (gaps[i - 1] ?? 0) : null, widths[i - 1] ?? 0);
        const reach = side(i < count - 1 ? (gaps[i] ?? 0) : null, widths[i + 1] ?? 0);
        const top = 20 + (rnd() - 0.6) * 20;
        const foot = 100 + (rnd() - 0.4) * 20;
        return { advance: a, ink: rect(a.x - left, top, a.width + left + reach, foot - top) };
      });
      const boxes = inkBoxes29(clusters);
      expect(inkOffTheBoxes(clusters, boxes), `row ${String(n)}`).toEqual([]);
      boxes.forEach((b, i) => {
        const a = advances[i] ?? b;
        expect(b.x).toBeLessThanOrEqual(a.x);
        expect(right(b)).toBeGreaterThanOrEqual(right(a));
        expect(b.y).toBeLessThanOrEqual(a.y);
        expect(bottom(b)).toBeGreaterThanOrEqual(bottom(a));
        // Clusters that touch still touch, and no box reaches over a neighbour's advance.
        const next = advances[i + 1];
        if (next) expect(right(b)).toBeLessThanOrEqual(next.x + 1e-9);
      });
    }
  });
});
