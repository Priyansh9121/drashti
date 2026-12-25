import { describe, expect, it } from 'vitest';
import { ltEase29, ltMotion29 } from '../kit/contract';
import { ltMotionProblems29, sampleLtBox29, sampleLtContext29 } from '../kit/conformance';
import {
  plateSlant29,
  PLATE_SLANT_DASH_LENGTH,
  PLATE_SLANT_FACETS,
  PLATE_SLANT_JOINT_OPACITY,
} from './plate-slant';
import { nodeOf, ptsOf } from '../kit/rw4-test-util';

const m = plateSlant29;
const ctx = sampleLtContext29();
const e = ltEase29;
const area = (pts: [number, number][]) =>
  Math.abs(
    pts.reduce(
      (s, p, i) =>
        s + p[0] * (pts[(i + 1) % pts.length]?.[1] ?? 0) - (pts[(i + 1) % pts.length]?.[0] ?? 0) * p[1],
      0,
    ),
  ) / 2;
const dashFraction = (d: string | undefined) => Number((d ?? '').split(' ')[0]);

describe('plate-slant (rework)', () => {
  it('conforms and is registered', () => {
    expect(ltMotionProblems29(m)).toEqual([]);
    expect(ltMotionProblems29(m, sampleLtContext29({ movement: 'calm' }))).toEqual([]);
    expect(ltMotionProblems29(m, sampleLtContext29({ reduced: true }))).toEqual([]);
    expect(ltMotion29('plate-slant')).toBe(m);
    expect([m.inMs, m.outMs, m.takeoverMs, m.loopMs]).toEqual([700, 420, 600, 12000]);
  });

  it('in: facets wipe on at 0..260, 60..340, 120..420; joint draws 180..480; words 240..500 / 300..560', () => {
    const f = (ms: number, id: string) => nodeOf(m.frame('in', ms, ctx), id);
    // before its start a facet is empty and its outline is off
    expect(f(0, 'p0-fill').opacity).toBe(0);
    expect(area(ptsOf(f(0, 'p0-fill').points))).toBeCloseTo(0, 6);
    expect(f(0, 'p0').opacity).toBe(0);
    expect(f(60, 'p1').opacity).toBe(0);
    expect(f(120, 'p2').opacity).toBe(0);
    expect(f(130, 'p0').opacity).toBeCloseTo(e(0.5), 9);
    expect(f(260, 'p0').opacity).toBe(1);
    const full = area(ptsOf(f(700, 'p0-fill').points));
    const part = area(ptsOf(f(40, 'p0-fill').points));
    expect(part).toBeGreaterThan(0);
    expect(part).toBeLessThan(full);
    // the landed facet is exactly its authored vertices mapped onto the band
    const pts = ptsOf(f(700, 'p0-fill').points);
    const r = { x: 0, y: 0, w: 0.58 * 1100, h: 0.62 * 208 };
    PLATE_SLANT_FACETS.p0.forEach(([u, v], i) => {
      expect(pts[i]?.[0]).toBeCloseTo(r.x + u * r.w, 3);
      expect(pts[i]?.[1]).toBeCloseTo(r.y + v * r.h, 3);
    });
    expect(dashFraction(f(180, 'p3').dashArray)).toBe(0);
    expect(dashFraction(f(330, 'p3').dashArray)).toBeCloseTo(e(0.5), 9);
    expect(dashFraction(f(480, 'p3').dashArray)).toBe(1);
    const name = (ms: number) => m.frame('in', ms, ctx).native?.name?.op;
    expect([name(0), name(240), name(500)]).toEqual([0, 0, 1]);
    const role = (ms: number) => m.frame('in', ms, ctx).native?.role?.op;
    expect([role(300), role(560)]).toEqual([0, 1]);
    expect(m.frame('in', 10, ctx).native?.accent?.op).toBe(0);
  });

  it('out: joint unzips 0..240, facets flatten onto their edges 100..420', () => {
    const f = (ms: number, id: string) => nodeOf(m.frame('out', ms, ctx), id);
    expect(f(0, 'p3').dashArray).toBe('1 1');
    const a = (1 - e(0.5)) / 2;
    const [g1, g2, g3] = (f(120, 'p3').dashArray ?? '').split(' ').map(Number);
    expect(g1).toBeCloseTo(a, 3);
    expect(g2).toBeCloseTo(e(0.5), 3);
    expect(g3).toBeCloseTo(a, 3);
    expect(f(240, 'p3').dashArray).toBe('0 1 0 0');
    expect(f(100, 'p0-fill').opacity).toBe(1);
    expect(f(260, 'p0-fill').opacity).toBeCloseTo(1 - e(0.5), 9);
    expect(f(420, 'p1-fill').opacity).toBe(0);
    // flat: every outline vertex lies on its facet's edge
    const flat = ptsOf(f(420, 'p0').points);
    for (const p of flat) expect(p[1]).toBeCloseTo(0, 3);
    const p1 = ptsOf(f(420, 'p1').points);
    const [a0, b0] = [p1[2], p1[3]];
    for (const p of p1)
      expect(
        (p[0] - (a0?.[0] ?? 0)) * ((b0?.[1] ?? 0) - (a0?.[1] ?? 0)) -
          (p[1] - (a0?.[1] ?? 0)) * ((b0?.[0] ?? 0) - (a0?.[0] ?? 0)),
      ).toBeCloseTo(0, 2);
    const un = ptsOf(f(100, 'p0').points);
    expect(un[2]?.[1]).toBeCloseTo(0.62 * 208, 3);
    const name = (ms: number) => m.frame('out', ms, ctx).native?.name?.op;
    expect([name(0), name(140), name(420)]).toEqual([1, 0, 0]);
  });

  it('still: joint dash 0 -> 1 -> 0, opacity 0.1 -> 0.18 -> 0.1', () => {
    const d = (ms: number) => nodeOf(m.frame('still', ms, ctx), 'p3-dash');
    expect(d(0).opacity).toBeCloseTo(0.1, 9);
    expect(d(6000).opacity).toBeCloseTo(0.18, 9);
    expect(d(12000).opacity).toBeCloseTo(0.1, 9);
    expect(d(0).dashOffset).toBeCloseTo(0, 9);
    expect(d(6000).dashOffset).toBeCloseTo(-(1 - PLATE_SLANT_DASH_LENGTH), 9);
    expect(d(3000).dashOffset).toBeCloseTo(-(1 - PLATE_SLANT_DASH_LENGTH) * e(0.5), 9);
    expect(nodeOf(m.frame('still', 5000, ctx), 'p3').opacity).toBe(PLATE_SLANT_JOINT_OPACITY);
    expect(JSON.stringify(m.frame('still', 0, ctx).nodes)).toBe(
      JSON.stringify(m.frame('still', 12000, ctx).nodes),
    );
  });

  it('takeover: facet contours morph vertex for vertex 0..360, joint redraws 80..440, words cross', () => {
    const from = { ...sampleLtBox29(), width: 880 };
    const c = sampleLtContext29({ from });
    const f = (ms: number, id: string) => nodeOf(m.frame('takeover', ms, c), id);
    expect(ptsOf(f(0, 'p1').points)[1]?.[0]).toBeCloseTo((0.18 + 0.82 * 0.94) * 880, 3);
    expect(ptsOf(f(360, 'p1').points)[1]?.[0]).toBeCloseTo((0.18 + 0.82 * 0.94) * 1100, 3);
    const half = ptsOf(f(180, 'p1').points)[1]?.[0] ?? 0;
    const k = e(0.5);
    expect(half).toBeCloseTo((0.18 + 0.82 * 0.94) * (880 + 220 * k), 3);
    expect(dashFraction(f(80, 'p3').dashArray)).toBe(0);
    expect(dashFraction(f(260, 'p3').dashArray)).toBeCloseTo(e(0.5), 9);
    expect(dashFraction(f(440, 'p3').dashArray)).toBe(1);
    const w = (ms: number) => m.frame('takeover', ms, c);
    expect([w(0).fromWords, w(300).fromWords, w(600).fromWords]).toEqual([1, 1, 0]);
    expect([w(0).native?.name?.op, w(300).native?.name?.op, w(560).native?.name?.op]).toEqual([0, 0, 1]);
    expect(ptsOf(nodeOf(m.frame('takeover', 0, ctx), 'p1').points)[1]?.[0]).toBeCloseTo(
      (0.18 + 0.82 * 0.94) * 1100,
      3,
    );
  });

  it('calm and reduced', () => {
    const calm = sampleLtContext29({ movement: 'calm' });
    expect([m.frame('in', 0, calm).native?.name?.op, m.frame('in', 250, calm).native?.name?.op]).toEqual([
      0, 1,
    ]);
    for (const n of m.frame('in', 250, calm).nodes ?? []) expect(n.opacity ?? 0).toBeLessThanOrEqual(0.1);
    const red = sampleLtContext29({ reduced: true });
    expect(JSON.stringify(m.frame('in', 0, red).nodes)).toBe(
      JSON.stringify(m.frame('still', 7777, red).nodes),
    );
    expect(m.frame('takeover', 0, red).native?.name?.op).toBe(1);
  });

  it('the scene is the landed frame', () => {
    const landed = m.frame('still', 0, ctx).nodes ?? [];
    for (const n of m.scene(ctx)) expect({ id: n.id, ...n.rest }).toEqual(nodeOf({ nodes: landed }, n.id));
  });
});
