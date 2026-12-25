import { describe, expect, it } from 'vitest';
import { ltEase29, ltMotion29 } from '../kit/contract';
import { ltMotionProblems29, sampleLtBox29, sampleLtContext29 } from '../kit/conformance';
import { swapCross29, SWAP_CROSS_CONNECTORS } from './swap-cross';
import { edgeAngle, nodeOf, ptsOf } from '../kit/rw4-test-util';

const m = swapCross29;
const ctx = sampleLtContext29();
const e = ltEase29;
const mid = (a: number, b: number, k = 0.5) => a + (b - a) * e(k);

describe('swap-cross (rework)', () => {
  it('conforms and is registered', () => {
    expect(ltMotionProblems29(m)).toEqual([]);
    expect(ltMotionProblems29(m, sampleLtContext29({ movement: 'calm' }))).toEqual([]);
    expect(ltMotionProblems29(m, sampleLtContext29({ reduced: true }))).toEqual([]);
    expect(ltMotion29('swap-cross')).toBe(m);
    expect(m.owns).toEqual(['in', 'out', 'still', 'takeover']);
    expect([m.inMs, m.outMs, m.takeoverMs, m.loopMs]).toEqual([700, 420, 600, 12000]);
  });

  it('in: rail scaleX 0 -> 1 at 180; planes swing -2, 0.6, 0 / 2, -0.5, 0; words fade 240..500 / 300..560', () => {
    const rail = (ms: number) => {
      const n = nodeOf(m.frame('in', ms, ctx), 'p0');
      return (n.x2 ?? 0) - (n.x1 ?? 0);
    };
    const full = 0.92 * 1100;
    expect(rail(0)).toBe(0);
    expect(rail(90)).toBeCloseTo(full * e(0.5), 6);
    expect(rail(180)).toBeCloseTo(full, 9);
    expect(rail(700)).toBeCloseTo(full, 9);
    const p2 = (ms: number) => edgeAngle(nodeOf(m.frame('in', ms, ctx), 'p2').points);
    expect(p2(80)).toBeCloseTo(-2, 4);
    expect(p2(160)).toBeCloseTo(mid(-2, 0.6), 6);
    expect(p2(240)).toBeCloseTo(0.6, 4);
    expect(p2(420)).toBeCloseTo(0, 4);
    const p3 = (ms: number) => edgeAngle(nodeOf(m.frame('in', ms, ctx), 'p3').points);
    expect(p3(140)).toBeCloseTo(2, 4);
    expect(p3(220)).toBeCloseTo(mid(2, -0.5), 6);
    expect(p3(300)).toBeCloseTo(-0.5, 4);
    expect(p3(460)).toBeCloseTo(0, 4);
    const name = (ms: number) => m.frame('in', ms, ctx).native?.name?.op;
    expect([name(0), name(240), name(500), name(700)]).toEqual([0, 0, 1, 1]);
    expect(name(370)).toBeCloseTo(e(0.5), 9);
    const role = (ms: number) => m.frame('in', ms, ctx).native?.role?.op;
    expect([role(300), role(560)]).toEqual([0, 1]);
    // the replaced native accent and flare are off; the planes never leave the band's reading area
    expect(m.frame('in', 100, ctx).native?.accent?.op).toBe(0);
    expect(m.frame('in', 100, ctx).native?.flare?.op).toBe(0);
  });

  it('out: connectors shorten, planes flatten, rail and words fade', () => {
    const conn = (ms: number) => {
      const n = nodeOf(m.frame('out', ms, ctx), 'p1-0');
      return (n.y2 ?? 0) - (n.y1 ?? 0);
    };
    expect(conn(0)).toBeCloseTo(0.08 * 208, 9);
    expect(conn(90)).toBeCloseTo(0.08 * 208 * (1 - e(0.5)), 6);
    expect(conn(180)).toBeCloseTo(0, 9);
    const height = (ms: number) => {
      const ys = ptsOf(nodeOf(m.frame('out', ms, ctx), 'p2').points).map((p) => p[1]);
      return Math.max(...ys) - Math.min(...ys);
    };
    expect(height(100)).toBeCloseTo(0.36 * 208, 6);
    expect(height(320)).toBeCloseTo(0.36 * 208 * 0.03, 6);
    expect(height(420)).toBeCloseTo(0, 9);
    const rail = (ms: number) => nodeOf(m.frame('out', ms, ctx), 'p0').opacity;
    expect([rail(240), rail(420)]).toEqual([1, 0]);
    expect(rail(330)).toBeCloseTo(1 - e(0.5), 9);
    const name = (ms: number) => m.frame('out', ms, ctx).native?.name?.op;
    expect([name(0), name(140), name(420)]).toEqual([1, 0, 0]);
  });

  it('still: rail highlight 0 -> 1 -> 0 and opacity 0.8 -> 1 -> 0.8 over 12000', () => {
    const seg = (ms: number) => nodeOf(m.frame('still', ms, ctx), 'p0-seg-0');
    expect(seg(0).opacity).toBeCloseTo(0.8, 9);
    expect(seg(6000).opacity).toBeCloseTo(1, 9);
    expect(seg(12000).opacity).toBeCloseTo(0.8, 9);
    const rail = nodeOf(m.frame('still', 0, ctx), 'p0');
    const reach = (rail.x2 ?? 0) - (rail.x1 ?? 0);
    const sl = reach * 0.08;
    expect(seg(0).x1).toBeCloseTo(rail.x1 ?? 0, 9);
    expect(seg(6000).x2).toBeCloseTo(rail.x2 ?? 0, 6);
    expect(seg(3000).x1).toBeCloseTo((rail.x1 ?? 0) + (reach - sl) * e(0.5), 6);
    expect(seg(24000).x1).toBeCloseTo(seg(0).x1 ?? 0, 9);
    expect(JSON.stringify(m.frame('still', 0, ctx).nodes)).toBe(
      JSON.stringify(m.frame('still', 12000, ctx).nodes),
    );
  });

  it('takeover: rail bounds and connector spacing remap, planes settle 1.2 -> 0, words cross', () => {
    const from = { ...sampleLtBox29(), width: 880 };
    const c = sampleLtContext29({ from });
    const rail = (ms: number) => nodeOf(m.frame('takeover', ms, c), 'p0');
    expect(rail(0).x1).toBeCloseTo(0.04 * 880, 9);
    expect((rail(0).x2 ?? 0) - (rail(0).x1 ?? 0)).toBeCloseTo(0.92 * 880, 9);
    expect((rail(110).x2 ?? 0) - (rail(110).x1 ?? 0)).toBeCloseTo(0.92 * (880 + 220 * e(0.5)), 6);
    expect(rail(220).x1).toBeCloseTo(0.04 * 1100, 9);
    const cx = (ms: number, i: number) => nodeOf(m.frame('takeover', ms, c), `p1-${String(i)}`).x1 ?? 0;
    const last = SWAP_CROSS_CONNECTORS - 1;
    expect(cx(0, 0)).toBeCloseTo(0.16 * 880, 9);
    expect(cx(0, last)).toBeCloseTo(0.56 * 880, 9);
    expect(cx(320, 0)).toBeCloseTo(0.16 * 1100, 9);
    expect(cx(320, last)).toBeCloseTo(0.56 * 1100, 9);
    const rot = (ms: number) => edgeAngle(nodeOf(m.frame('takeover', ms, c), 'p2').points);
    expect(rot(100)).toBeCloseTo(1.2, 4);
    expect(rot(240)).toBeCloseTo(mid(1.2, 0, 140 / 280), 6);
    expect(rot(380)).toBeCloseTo(0, 4);
    const f = (ms: number) => m.frame('takeover', ms, c);
    expect([f(0).fromWords, f(300).fromWords, f(600).fromWords]).toEqual([1, 1, 0]);
    expect([f(0).native?.name?.op, f(300).native?.name?.op, f(560).native?.name?.op]).toEqual([0, 0, 1]);
    // no outgoing band: morph from this item's own geometry
    expect(nodeOf(m.frame('takeover', 0, ctx), 'p0').x1).toBeCloseTo(0.04 * 1100, 9);
  });

  it('calm: crossfade 250/180, ornament capped at 0.1; reduced: landed, cut', () => {
    const calm = sampleLtContext29({ movement: 'calm' });
    expect(m.frame('in', 0, calm).native?.name?.op).toBe(0);
    expect(m.frame('in', 250, calm).native?.name?.op).toBe(1);
    expect(m.frame('out', 180, calm).native?.name?.op).toBe(0);
    for (const n of m.frame('still', 3000, calm).nodes ?? []) expect(n.opacity ?? 0).toBeLessThanOrEqual(0.1);
    const red = sampleLtContext29({ reduced: true });
    expect(m.frame('in', 0, red).native?.name?.op).toBe(1);
    expect(m.frame('takeover', 0, red).fromWords).toBe(0);
    expect(JSON.stringify(m.frame('in', 0, red).nodes)).toBe(
      JSON.stringify(m.frame('still', 9999, red).nodes),
    );
  });

  it('the scene is the landed frame', () => {
    const scene = m.scene(ctx);
    const landed = m.frame('still', 0, ctx).nodes ?? [];
    expect(scene.map((n) => n.id)).toEqual(landed.map((n) => n.id));
    for (const n of scene) expect({ id: n.id, ...n.rest }).toEqual(nodeOf({ nodes: landed }, n.id));
  });
});
