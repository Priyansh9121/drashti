import { describe, expect, it } from 'vitest';
import { ltMotionProblems29, sampleLtBox29, sampleLtContext29 } from '../kit/conformance';
import { ltSample29, type LtKey29, type LtMotionFrame29 } from '../kit/contract';
import {
  UNDERLINE_DUAL_MOTION_29 as motion,
  underlineDualBaselineY29,
  underlineDualCurve29,
} from './underline-dual';
import { curveFlatten29, pathMorph29 } from '../../rework/lt-rework-painters';

const k = (...pairs: [number, number][]): LtKey29[] => pairs.map(([atMs, value]) => ({ atMs, value }));
const ctx = sampleLtContext29();
const node = (f: LtMotionFrame29, id: string) => {
  const n = f.nodes?.find((x) => x.id === id);
  if (!n) throw new Error(id);
  return n;
};
const scale = (t?: string) => Number(/scale[XY]\(([^)]+)\)/u.exec(t ?? '')?.[1]);
const drawn = (a?: string) => Number(a?.split(' ')[0]);

describe('underline-dual (JSON keyframes through ltSample29)', () => {
  it('conforms', () => expect(ltMotionProblems29(motion)).toEqual([]));

  it('the curve passes both points', () => {
    const box = sampleLtBox29();
    const y = underlineDualBaselineY29(box);
    const curve = underlineDualCurve29(box);
    expect(curve[0]?.[0]).toBeCloseTo(0.02 * box.width, 9);
    expect(curve[12]?.[0]).toBeCloseTo(0.98 * box.width, 9);
    expect(y).toBeCloseTo(0.78 * box.height, 9);
  });

  it('in: stroke draws 0 -> 1 by 460, dots fade at 100..260 / 220..380', () => {
    const draw = k([0, 0], [460, 1], [700, 1]);
    for (const ms of [0, 230, 460])
      expect(drawn(node(motion.frame('in', ms, ctx), 'p0').dashArray)).toBeCloseTo(ltSample29(draw, ms), 3);
    expect(node(motion.frame('in', 100, ctx), 'p1').opacity).toBe(0);
    expect(node(motion.frame('in', 180, ctx), 'p1').opacity).toBeCloseTo(
      ltSample29(k([100, 0], [260, 1]), 180),
      12,
    );
    expect(node(motion.frame('in', 260, ctx), 'p1').opacity).toBe(1);
    expect(node(motion.frame('in', 220, ctx), 'p2').opacity).toBe(0);
    expect(node(motion.frame('in', 300, ctx), 'p2').opacity).toBeCloseTo(
      ltSample29(k([220, 0], [380, 1]), 300),
      12,
    );
    expect(node(motion.frame('in', 380, ctx), 'p2').opacity).toBe(1);
    expect(motion.frame('in', 0, ctx).native?.name?.op).toBe(0);
    expect(motion.frame('in', 500, ctx).native?.name?.op).toBe(1);
    expect(motion.frame('in', 560, ctx).native?.role?.op).toBe(1);
  });

  it('out: dots fade first, curve flattens (80..240) then shortens (180..420)', () => {
    const curve = underlineDualCurve29(ctx.box);
    const y = underlineDualBaselineY29(ctx.box);
    expect(node(motion.frame('out', 160, ctx), 'p1').opacity).toBe(0);
    expect(node(motion.frame('out', 180, ctx), 'p2').opacity).toBe(0);
    expect(node(motion.frame('out', 0, ctx), 'p1').opacity).toBe(1);
    expect(node(motion.frame('out', 80, ctx), 'p0').d).toBe(curveFlatten29(curve, y, 0));
    expect(node(motion.frame('out', 240, ctx), 'p0').d).toBe(curveFlatten29(curve, y, 1));
    expect(node(motion.frame('out', 160, ctx), 'p0').d).toBe(
      curveFlatten29(curve, y, ltSample29(k([80, 0], [240, 1]), 160)),
    );
    expect(scale(node(motion.frame('out', 180, ctx), 'p0').transform)).toBe(1);
    expect(scale(node(motion.frame('out', 300, ctx), 'p0').transform)).toBeCloseTo(
      ltSample29(k([180, 1], [420, 0]), 300),
      12,
    );
    expect(scale(node(motion.frame('out', 420, ctx), 'p0').transform)).toBe(0);
    expect(motion.frame('out', 140, ctx).native?.name?.op).toBe(0);
  });

  it('takeover: shared stroke morphs between the baselines, dash 0 -> 1 by 480', () => {
    const from = { ...sampleLtBox29(), width: 900, height: 160 };
    const c = { ...ctx, from };
    const a = underlineDualCurve29(from);
    const b = underlineDualCurve29(ctx.box);
    expect(node(motion.frame('takeover', 0, c), 'p0').d).toBe(pathMorph29(a, b, 0));
    expect(node(motion.frame('takeover', 400, c), 'p0').d).toBe(pathMorph29(a, b, 1));
    expect(node(motion.frame('takeover', 200, c), 'p0').d).toBe(
      pathMorph29(a, b, ltSample29(k([0, 0], [400, 1]), 200)),
    );
    expect(node(motion.frame('takeover', 0, c), 'p0-dash').dashOffset).toBeCloseTo(0, 12);
    expect(node(motion.frame('takeover', 480, c), 'p0-dash').dashOffset).toBeCloseTo(-0.86, 12);
    expect(node(motion.frame('takeover', 240, c), 'p0-dash').dashOffset).toBeCloseTo(
      -0.86 * ltSample29(k([0, 0], [480, 1]), 240),
      3,
    );
    expect(motion.frame('takeover', 300, c).fromWords).toBe(1);
    expect(motion.frame('takeover', 600, c).fromWords).toBe(0);
    expect(motion.frame('takeover', 560, c).native?.name?.op).toBe(1);
  });

  it('still: dash travels the path, 0.1 -> 0.2 -> 0.1 over 12000', () => {
    expect(node(motion.frame('still', 0, ctx), 'p0-dash').opacity).toBeCloseTo(0.1, 12);
    expect(node(motion.frame('still', 6000, ctx), 'p0-dash').opacity).toBeCloseTo(0.2, 12);
    expect(node(motion.frame('still', 6000, ctx), 'p0-dash').dashOffset).toBeCloseTo(-0.86, 12);
    expect(node(motion.frame('still', 2000, ctx), 'p0-dash').opacity).toBeCloseTo(
      ltSample29(k([0, 0.1], [6000, 0.2]), 2000),
      12,
    );
    expect(JSON.stringify(motion.frame('still', 12000, ctx))).toBe(
      JSON.stringify(motion.frame('still', 0, ctx)),
    );
  });

  it('calm and reduced', () => {
    const calm = { ...ctx, movement: 'calm' as const };
    expect(drawn(node(motion.frame('in', 250, calm), 'p0').dashArray)).toBe(1);
    expect(node(motion.frame('in', 250, calm), 'p1').opacity).toBeLessThanOrEqual(0.1);
    expect(scale(node(motion.frame('out', 180, calm), 'p0').transform)).toBe(0);
    expect(node(motion.frame('still', 12000, calm), 'p0-dash').opacity).toBeLessThanOrEqual(0.1);
    expect(ltMotionProblems29(motion, calm)).toEqual([]);
    const r = { ...ctx, reduced: true };
    expect(JSON.stringify(motion.frame('in', 0, r))).toBe(JSON.stringify(motion.frame('in', 700, ctx)));
    expect(node(motion.frame('still', 4000, r), 'p0-dash').opacity).toBe(0);
    expect(JSON.stringify(motion.frame('takeover', 1, r))).toBe(
      JSON.stringify(motion.frame('takeover', 600, ctx)),
    );
    expect(ltMotionProblems29(motion, r)).toEqual([]);
  });
});
