import { describe, expect, it } from 'vitest';
import { ltEase29, ltMotion29 } from '../kit/contract';
import { ltMotionProblems29, sampleLtBox29, sampleLtContext29 } from '../kit/conformance';
import { plateDrop29 } from './plate-drop';
import { edgeAngle, nodeOf, ptsOf } from '../kit/rw4-test-util';

const m = plateDrop29;
const ctx = sampleLtContext29();
const e = ltEase29;
const mid = (a: number, b: number, k = 0.5) => a + (b - a) * e(k);
const planeTop = (frame: ReturnType<typeof m.frame>) => ptsOf(nodeOf(frame, 'p1').points)[0]?.[1] ?? 0;

describe('plate-drop (rework)', () => {
  it('conforms and is registered', () => {
    expect(ltMotionProblems29(m)).toEqual([]);
    expect(ltMotionProblems29(m, sampleLtContext29({ movement: 'calm' }))).toEqual([]);
    expect(ltMotionProblems29(m, sampleLtContext29({ reduced: true }))).toEqual([]);
    expect(ltMotion29('plate-drop')).toBe(m);
    expect([m.inMs, m.outMs, m.takeoverMs, m.loopMs]).toEqual([700, 420, 600, 12000]);
  });

  it('in: line draws 0 -> 1 -> 0, plane drops -16px and levels 3deg, stop scales 200..460, words 240..500 / 300..560', () => {
    const f = (ms: number) => m.frame('in', ms, ctx);
    const reach = (ms: number) => {
      const n = nodeOf(f(ms), 'p0');
      return Math.hypot((n.x2 ?? 0) - (n.x1 ?? 0), (n.y2 ?? 0) - (n.y1 ?? 0));
    };
    const full = Math.hypot(0.2 * 1100, 0.22 * 208);
    expect(reach(0)).toBe(0);
    expect(reach(80)).toBeCloseTo(full * e(0.5), 6);
    expect(reach(160)).toBeCloseTo(full, 9);
    expect(reach(430)).toBeCloseTo(full * (1 - e(0.5)), 6);
    expect(reach(700)).toBeCloseTo(0, 9);
    const top = 0.14 * 208;
    expect(planeTop(f(400))).toBeCloseTo(top, 6);
    expect(edgeAngle(nodeOf(f(0), 'p1').points)).toBeCloseTo(3, 4);
    expect(edgeAngle(nodeOf(f(180), 'p1').points)).toBeCloseTo(mid(3, 0), 4);
    expect(edgeAngle(nodeOf(f(360), 'p1').points)).toBeCloseTo(0, 4);
    // translate -16px at 0 (the rotation about the centre also moves the top-left corner)
    const centreY = (ms: number) => {
      const ys = ptsOf(nodeOf(f(ms), 'p1').points).map((p) => p[1]);
      return (Math.max(...ys) + Math.min(...ys)) / 2;
    };
    expect(centreY(0)).toBeCloseTo(top + (0.82 * 208) / 2 - 16, 6);
    expect(centreY(200)).toBeCloseTo(top + (0.82 * 208) / 2 + mid(-16, 0, 0.5), 6);
    const stop = (ms: number) => {
      const n = nodeOf(f(ms), 'p2');
      return (n.x2 ?? 0) - (n.x1 ?? 0);
    };
    expect([stop(200), stop(460), stop(700)]).toEqual([0, 1100, 1100]);
    expect(stop(330)).toBeCloseTo(1100 * e(0.5), 6);
    const name = (ms: number) => f(ms).native?.name?.op;
    expect([name(0), name(240), name(500)]).toEqual([0, 0, 1]);
    const role = (ms: number) => f(ms).native?.role?.op;
    expect([role(300), role(560)]).toEqual([0, 1]);
    expect(f(5).native?.flare?.op).toBe(0);
  });

  it('out: stop detaches 12px, plane fades 140..420, words fade', () => {
    const f = (ms: number) => m.frame('out', ms, ctx);
    const y = (ms: number) => nodeOf(f(ms), 'p2').y1 ?? 0;
    const base = (0.97 + 0.004) * 208;
    expect(y(0)).toBeCloseTo(base, 6);
    expect(y(130)).toBeCloseTo(base + 12 * e(0.5), 6);
    expect(y(260)).toBeCloseTo(base + 12, 9);
    expect(nodeOf(f(140), 'p1').opacity).toBe(1);
    expect(nodeOf(f(280), 'p1').opacity).toBeCloseTo(1 - e(0.5), 9);
    expect(nodeOf(f(420), 'p1').opacity).toBe(0);
    // the tension line is withdrawn at rest (in ends at drawProgress 0), so its shortening draws nothing
    expect(nodeOf(f(0), 'p0').opacity).toBe(0);
    const name = (ms: number) => f(ms).native?.name?.op;
    expect([name(0), name(140), name(420)]).toEqual([1, 0, 0]);
  });

  it('still: point travels 0 -> 1 -> 0 along the diagonal, opacity 0.08 -> 0.18 -> 0.08', () => {
    const p = (ms: number) => nodeOf(m.frame('still', ms, ctx), 'p0-point');
    const ax = 0.96 * 1100;
    const bx = 0.76 * 1100;
    expect(p(0).cx).toBeCloseTo(ax, 9);
    expect(p(6000).cx).toBeCloseTo(bx, 9);
    expect(p(3000).cx).toBeCloseTo(ax + (bx - ax) * e(0.5), 6);
    expect(p(12000).cx).toBeCloseTo(ax, 9);
    expect(p(0).opacity).toBeCloseTo(0.08, 9);
    expect(p(6000).opacity).toBeCloseTo(0.18, 9);
    expect(p(12000).opacity).toBeCloseTo(0.08, 9);
    expect(JSON.stringify(m.frame('still', 0, ctx).nodes)).toBe(
      JSON.stringify(m.frame('still', 12000, ctx).nodes),
    );
  });

  it('takeover: anchor point morphs 0..260, plane levels 1.5 -> 0, stop draws 160..420, words cross', () => {
    const from = { ...sampleLtBox29(), width: 880, height: 150 };
    const c = sampleLtContext29({ from });
    const f = (ms: number) => m.frame('takeover', ms, c);
    const pt = (ms: number) => nodeOf(f(ms), 'p0-point');
    expect(pt(0).cx).toBeCloseTo(0.96 * 880, 9);
    expect(pt(0).cy).toBeCloseTo(0, 9);
    expect(pt(260).cx).toBeCloseTo(0.96 * 1100, 9);
    expect(pt(130).cx).toBeCloseTo(0.96 * (880 + 220 * e(0.5)), 6);
    expect(edgeAngle(nodeOf(f(0), 'p1').points)).toBeCloseTo(1.5, 4);
    expect(edgeAngle(nodeOf(f(340), 'p1').points)).toBeCloseTo(0, 4);
    expect(edgeAngle(nodeOf(f(170), 'p1').points)).toBeCloseTo(mid(1.5, 0), 4);
    const stop = (ms: number) => (nodeOf(f(ms), 'p2').x2 ?? 0) - (nodeOf(f(ms), 'p2').x1 ?? 0);
    expect([stop(160), stop(420)]).toEqual([0, 1100]);
    expect([f(0).fromWords, f(300).fromWords, f(600).fromWords]).toEqual([1, 1, 0]);
    expect([f(0).native?.name?.op, f(300).native?.name?.op, f(560).native?.name?.op]).toEqual([0, 0, 1]);
    expect(nodeOf(m.frame('takeover', 0, ctx), 'p0-point').cx).toBeCloseTo(0.96 * 1100, 9);
  });

  it('calm and reduced', () => {
    const calm = sampleLtContext29({ movement: 'calm' });
    expect([m.frame('in', 0, calm).native?.name?.op, m.frame('in', 250, calm).native?.name?.op]).toEqual([
      0, 1,
    ]);
    for (const n of m.frame('in', 250, calm).nodes ?? []) expect(n.opacity ?? 0).toBeLessThanOrEqual(0.1);
    const red = sampleLtContext29({ reduced: true });
    expect(JSON.stringify(m.frame('in', 0, red).nodes)).toBe(
      JSON.stringify(m.frame('still', 4242, red).nodes),
    );
    expect(m.frame('takeover', 0, red).fromWords).toBe(0);
  });

  it('the scene is the landed frame', () => {
    const landed = m.frame('still', 0, ctx).nodes ?? [];
    for (const n of m.scene(ctx)) expect({ id: n.id, ...n.rest }).toEqual(nodeOf({ nodes: landed }, n.id));
  });
});
