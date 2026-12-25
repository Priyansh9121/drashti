import { describe, expect, it } from 'vitest';
import { ltMotionProblems29, sampleLtBox29, sampleLtContext29 } from '../kit/conformance';
import { ltSample29, type LtKey29, type LtMotionFrame29 } from '../kit/contract';
import { CORNER_CLOSE_MOTION_29 as motion, cornerCloseContour29 } from './corner-close';
import { pathMorph29 } from '../../rework/lt-rework-painters';

const k = (...pairs: [number, number][]): LtKey29[] => pairs.map(([atMs, value]) => ({ atMs, value }));
const ctx = sampleLtContext29();
const node = (f: LtMotionFrame29, id: string) => {
  const n = f.nodes?.find((x) => x.id === id);
  if (!n) throw new Error(id);
  return n;
};
const scale = (t?: string) => Number(/scale[XY]\(([^)]+)\)/u.exec(t ?? '')?.[1]);
const drawn = (a?: string) => Number(a?.split(' ')[0]);

describe('corner-close (JSON keyframes through ltSample29)', () => {
  it('conforms', () => expect(ltMotionProblems29(motion)).toEqual([]));

  it('in: planes scaleX 1 -> 0 (380 / 420), contour draws by 340, words per track', () => {
    const p0 = k([0, 1], [380, 0], [700, 0]);
    const p1 = k([0, 1], [420, 0], [700, 0]);
    const draw = k([0, 0], [340, 1], [700, 1]);
    for (const ms of [0, 190, 380, 700])
      expect(scale(node(motion.frame('in', ms, ctx), 'p0').transform)).toBeCloseTo(ltSample29(p0, ms), 12);
    for (const ms of [0, 210, 420])
      expect(scale(node(motion.frame('in', ms, ctx), 'p1').transform)).toBeCloseTo(ltSample29(p1, ms), 12);
    expect(scale(node(motion.frame('in', 380, ctx), 'p0').transform)).toBe(0);
    for (const ms of [0, 170, 340])
      expect(drawn(node(motion.frame('in', ms, ctx), 'p2').dashArray)).toBeCloseTo(ltSample29(draw, ms), 3);
    expect(motion.frame('in', 0, ctx).native?.name?.op).toBe(0);
    expect(motion.frame('in', 240, ctx).native?.name?.op).toBe(0);
    expect(motion.frame('in', 500, ctx).native?.name?.op).toBe(1);
    expect(motion.frame('in', 560, ctx).native?.role?.op).toBe(1);
    expect(motion.frame('in', 370, ctx).native?.name?.op).toBeCloseTo(
      ltSample29(k([240, 0], [500, 1]), 370),
      12,
    );
    expect(motion.frame('in', 0, ctx).native?.accent?.op).toBe(0);
    expect(motion.frame('in', 0, ctx).native?.flare?.op).toBe(0);
  });

  it('out: contour erases from its open corner, planes fade 0.2 -> 0 from 180', () => {
    const erase = k([0, 0], [340, 1], [420, 1]);
    const f0 = motion.frame('out', 0, ctx);
    expect(node(f0, 'p2').dashArray).toBe('0 0 1 1');
    expect(node(f0, 'p0').opacity).toBe(0.2);
    const mid = motion.frame('out', 170, ctx);
    const e = ltSample29(erase, 170);
    expect(node(mid, 'p2').dashArray).toBe(
      `0 ${String(Math.round(e * 1e6) / 1e6)} ${String(Math.round((1 - e) * 1e6) / 1e6)} 1`,
    );
    expect(node(motion.frame('out', 300, ctx), 'p1').opacity).toBeCloseTo(
      ltSample29(k([180, 0.2], [420, 0]), 300),
      12,
    );
    const end = motion.frame('out', 420, ctx);
    expect(node(end, 'p0').opacity).toBe(0);
    expect(node(end, 'p2').dashArray).toBe('0 1 0 1');
    expect(end.native?.name?.op).toBe(0);
    expect(motion.frame('out', 140, ctx).native?.name?.op).toBe(0);
  });

  it('takeover: contour morphs from the outgoing band, planes 0.5 -> 0, words exchange', () => {
    const from = { ...sampleLtBox29(), width: 800, height: 150 };
    const c = { ...ctx, from };
    const to = cornerCloseContour29(ctx.box);
    expect(node(motion.frame('takeover', 0, c), 'p2').d).toBe(pathMorph29(cornerCloseContour29(from), to, 0));
    expect(node(motion.frame('takeover', 340, c), 'p2').d).toBe(
      pathMorph29(cornerCloseContour29(from), to, 1),
    );
    const mid = node(motion.frame('takeover', 170, c), 'p2').d;
    expect(mid).toBe(pathMorph29(cornerCloseContour29(from), to, ltSample29(k([0, 0], [340, 1]), 170)));
    expect(scale(node(motion.frame('takeover', 0, c), 'p0').transform)).toBe(0.5);
    expect(scale(node(motion.frame('takeover', 60, c), 'p1').transform)).toBe(0.5);
    expect(scale(node(motion.frame('takeover', 150, c), 'p0').transform)).toBeCloseTo(
      ltSample29(k([0, 0.5], [300, 0]), 150),
      12,
    );
    expect(scale(node(motion.frame('takeover', 360, c), 'p1').transform)).toBe(0);
    expect(motion.frame('takeover', 300, c).fromWords).toBe(1);
    expect(motion.frame('takeover', 600, c).fromWords).toBe(0);
    expect(motion.frame('takeover', 300, c).native?.name?.op).toBe(0);
    expect(motion.frame('takeover', 560, c).native?.name?.op).toBe(1);
    // no outgoing geometry: morph from its own
    expect(node(motion.frame('takeover', 100, ctx), 'p2').d).toBe(
      node(motion.frame('takeover', 340, ctx), 'p2').d,
    );
  });

  it('still: highlight follows the contour, 0.08 -> 0.18 -> 0.08 over 12000', () => {
    const opacity = k([0, 0.08], [6000, 0.18], [12000, 0.08]);
    expect(node(motion.frame('still', 0, ctx), 'p2-hl').opacity).toBeCloseTo(0.08, 12);
    expect(node(motion.frame('still', 3000, ctx), 'p2-hl').opacity).toBeCloseTo(
      ltSample29(opacity, 3000),
      12,
    );
    expect(node(motion.frame('still', 6000, ctx), 'p2-hl').opacity).toBeCloseTo(0.18, 12);
    expect(node(motion.frame('still', 6000, ctx), 'p2-hl').dashOffset).toBeCloseTo(-0.86, 12);
    expect(JSON.stringify(motion.frame('still', 12000, ctx))).toBe(
      JSON.stringify(motion.frame('still', 0, ctx)),
    );
    expect(node(motion.frame('still', 0, ctx), 'p0').opacity).toBe(0);
  });

  it('calm: 250 in / 180 out, ornaments held at 0.1, loop 24000', () => {
    const calm = { ...ctx, movement: 'calm' as const };
    expect(scale(node(motion.frame('in', 250, calm), 'p0').transform)).toBe(0);
    expect(motion.frame('in', 250, calm).native?.name?.op).toBe(1);
    expect(motion.frame('in', 178, calm).native?.name?.op).toBeGreaterThan(0.95);
    expect(node(motion.frame('in', 250, calm), 'p2').opacity).toBeLessThanOrEqual(0.1);
    expect(node(motion.frame('out', 180, calm), 'p2').dashArray).toBe('0 1 0 1');
    expect(motion.frame('out', 180, calm).native?.name?.op).toBe(0);
    expect(node(motion.frame('still', 12000, calm), 'p2-hl').opacity).toBe(0.1);
    expect(JSON.stringify(motion.frame('still', 24000, calm))).toBe(
      JSON.stringify(motion.frame('still', 0, calm)),
    );
    expect(ltMotionProblems29(motion, calm)).toEqual([]);
  });

  it('reduced: landed in/still, no loop, takeover is a cut', () => {
    const r = { ...ctx, reduced: true };
    expect(JSON.stringify(motion.frame('in', 0, r))).toBe(JSON.stringify(motion.frame('in', 700, ctx)));
    expect(motion.frame('in', 0, r).native?.name?.op).toBe(1);
    expect(node(motion.frame('still', 4000, r), 'p2-hl').opacity).toBe(0);
    expect(JSON.stringify(motion.frame('takeover', 10, r))).toBe(
      JSON.stringify(motion.frame('takeover', 600, ctx)),
    );
    expect(motion.frame('takeover', 10, r).fromWords).toBe(0);
    expect(ltMotionProblems29(motion, r)).toEqual([]);
  });
});
