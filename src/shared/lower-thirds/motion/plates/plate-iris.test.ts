import { describe, expect, it } from 'vitest';
import { reviewedLowerThird } from '../../lower-third';
import { ltEase29, ltMotion29, type LtMotionFrame29, type LtNodeFrame29 } from '../kit/contract';
import { ltMotionProblems29, sampleLtBox29, sampleLtContext29 } from '../kit/conformance';
import {
  PLATE_IRIS_ARC_OPACITY,
  PLATE_IRIS_HIGHLIGHT_LENGTH,
  PLATE_IRIS_MOTION,
  plateIrisArcPath,
  plateIrisValue,
  plateIrisWedgePoints,
  plateIrisWedges,
} from './plate-iris';

const ctx = sampleLtContext29();
const node = (frame: LtMotionFrame29, id: string): LtNodeFrame29 => {
  const found = frame.nodes?.find((n) => n.id === id);
  if (!found) throw new Error(`no node ${id}`);
  return found;
};
const area = (points: string) => {
  const p = points.split(' ').map((xy) => xy.split(',').map(Number) as [number, number]);
  let s = 0;
  for (let i = 0; i < p.length; i++) {
    const [ax, ay] = p[i] ?? [0, 0];
    const [bx, by] = p[(i + 1) % p.length] ?? [0, 0];
    s += ax * by - bx * ay;
  }
  return Math.abs(s) / 2;
};
const pathPoints = (d: string) =>
  [...d.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/gu)].map((m) => [Number(m[1]), Number(m[2])] as const);

describe('plate-iris lifecycle (LtMotion29)', () => {
  it('conforms to the contract, registered once with the JSON lengths', () => {
    expect(ltMotionProblems29(PLATE_IRIS_MOTION)).toEqual([]);
    expect(ltMotionProblems29(PLATE_IRIS_MOTION, sampleLtContext29({ movement: 'calm' }))).toEqual([]);
    expect(ltMotion29('plate-iris')).toBe(PLATE_IRIS_MOTION);
    expect(PLATE_IRIS_MOTION.sha256).toBe('b944063f6b85788a860d30f15ad1e2c5ce55c27eb049509678a204fe1e9e4400');
    expect(PLATE_IRIS_MOTION.owns).toEqual(['out', 'still', 'takeover']);
    expect(PLATE_IRIS_MOTION.inMs).toBe(reviewedLowerThird('plate-iris')?.inMs);
    expect([PLATE_IRIS_MOTION.outMs, PLATE_IRIS_MOTION.takeoverMs, PLATE_IRIS_MOTION.loopMs]).toEqual([
      420, 600, 12000,
    ]);
  });

  it('out perimeterWedgeRelease: 0 / 0.74 / 1 at 0 / 189 / 420 ms; the wedge fan flattens onto the edge', () => {
    expect([0, 189, 420].map((ms) => plateIrisValue('out', ms, ctx))).toEqual([0, 0.74, 1]);
    const box = sampleLtBox29();
    const wedges = plateIrisWedges(box);
    expect(wedges).toHaveLength(16);
    const full = 1100 * 208;
    const total = (v: number) => plateIrisWedgePoints(box, v).reduce((s, w) => s + area(w.points), 0);
    // v 0: the fan from the iris centre (6% 50%) covers the whole plate (bases overlap by a hair).
    expect(total(0)).toBeGreaterThanOrEqual(full);
    expect(total(0)).toBeLessThan(full * 1.02);
    expect(total(0.74) / total(0)).toBeCloseTo(0.26, 9);
    expect(total(1)).toBeCloseTo(0, 6);
    const start = PLATE_IRIS_MOTION.frame('out', 0, ctx);
    expect(start.native?.panel?.op).toBe(0);
    expect(start.native?.name?.op).toBe(1);
    expect(node(start, 'wedge-0')).toMatchObject({
      opacity: 1,
      points: plateIrisWedgePoints(box, 0)[0]?.points,
    });
    const mid = PLATE_IRIS_MOTION.frame('out', 189, ctx);
    expect(node(mid, 'wedge-3').points).toBe(plateIrisWedgePoints(box, 0.74)[3]?.points);
    expect(mid.native?.role?.op).toBe(0);
    const end = PLATE_IRIS_MOTION.frame('out', 420, ctx);
    const apex = plateIrisWedgePoints(box, 1)[2]?.apex;
    expect(apex?.y).toBe(0);
    expect(node(end, 'wedge-2').points).toBe(plateIrisWedgePoints(box, 1)[2]?.points);
  });

  it('takeover arcToContourMorph: 0 / 0.8 / 1 at 0 / 270 / 600 ms; open edge goes old contour -> round -> new', () => {
    expect([0, 270, 600].map((ms) => plateIrisValue('takeover', ms, ctx))).toEqual([0, 0.8, 1]);
    const to = sampleLtBox29();
    const from = { ...to, width: 700, height: 150, lines: [] };
    const onRect = (box: { width: number; height: number }, [x, y]: readonly [number, number]) =>
      Math.abs(x) < 0.02 ||
      Math.abs(y) < 0.02 ||
      Math.abs(x - box.width) < 0.02 ||
      Math.abs(y - box.height) < 0.02;
    expect(pathPoints(plateIrisArcPath(from, to, 0)).every((p) => onRect(from, p))).toBe(true);
    expect(pathPoints(plateIrisArcPath(from, to, 1)).every((p) => onRect(to, p))).toBe(true);
    // Open: the gap faces the iris side, so the path never reaches the left edge's middle.
    const end = pathPoints(plateIrisArcPath(from, to, 1));
    expect(end.some(([x, y]) => x < 1 && Math.abs(y - 104) < 20)).toBe(false);
    const c = sampleLtContext29({ from });
    const start = PLATE_IRIS_MOTION.frame('takeover', 0, c);
    expect(node(start, 'arc')).toMatchObject({ opacity: 0, d: plateIrisArcPath(from, to, 0) });
    expect(node(start, 'from-ground')).toMatchObject({ opacity: 1, width: 700, height: 150 });
    expect(start.native?.panel?.op).toBe(0);
    expect(start.fromWords).toBe(1);
    const mid = PLATE_IRIS_MOTION.frame('takeover', 270, c);
    expect(node(mid, 'arc').d).toBe(plateIrisArcPath(from, to, 0.8));
    expect(node(mid, 'arc').opacity).toBeCloseTo(PLATE_IRIS_ARC_OPACITY * Math.sin(Math.PI * 0.8), 12);
    expect(mid.native?.panel?.op).toBe(0.8);
    const last = PLATE_IRIS_MOTION.frame('takeover', 600, c);
    expect(last.native?.panel?.op).toBe(1);
    expect(last.native?.name?.op).toBe(1);
    expect(last.fromWords).toBe(0);
    expect(node(last, 'arc').opacity).toBeCloseTo(0, 12);
  });

  it('still openArcHighlight: 0 / 1 / 0 at 0 / 6000 / 12000 ms; a short arc runs the open edge and reflects', () => {
    expect([0, 6000, 12000].map((ms) => plateIrisValue('still', ms, ctx))).toEqual([0, 1, 0]);
    const at = (ms: number) => node(PLATE_IRIS_MOTION.frame('still', ms, ctx), 'highlight');
    expect(at(0)).toMatchObject({ opacity: 0.1, dashOffset: 0 });
    expect(at(6000).dashOffset).toBeCloseTo(-(1 - PLATE_IRIS_HIGHLIGHT_LENGTH), 12);
    expect(at(12000).dashOffset).toBeCloseTo(0, 12);
    const rest = PLATE_IRIS_MOTION.scene(ctx).find((n) => n.id === 'highlight');
    expect(rest?.rest.dashArray).toBe('0.06 2');
  });

  it('calm and reduced', () => {
    const calm = sampleLtContext29({ movement: 'calm' });
    expect(plateIrisValue('still', 12000, calm)).toBe(1);
    expect(PLATE_IRIS_MOTION.frame('takeover', 125, calm).fromWords).toBeCloseTo(1 - ltEase29(0.5), 12);
    expect(PLATE_IRIS_MOTION.frame('takeover', 250, calm).native?.name?.op).toBe(1);
    const reduced = sampleLtContext29({ reduced: true });
    expect(PLATE_IRIS_MOTION.frame('still', 6000, reduced).nodes?.every((n) => n.opacity === 0)).toBe(true);
    expect(PLATE_IRIS_MOTION.frame('takeover', 0, reduced).fromWords).toBe(0);
    expect(PLATE_IRIS_MOTION.frame('in', 10, ctx)).toEqual({});
  });
});
