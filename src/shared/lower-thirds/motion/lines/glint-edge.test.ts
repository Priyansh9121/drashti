import { describe, expect, it } from 'vitest';
import { ltMotionProblems29, sampleLtBox29, sampleLtContext29 } from '../kit/conformance';
import { ltSample29, type LtKey29, type LtMotionFrame29 } from '../kit/contract';
import { GLINT_EDGE_COUNT_29, GLINT_EDGE_MOTION_29 as motion, glintEdgeBoundaries29 } from './glint-edge';
import {
  drainToBottom29,
  relayChain29,
  relayTravel29,
  spacingMorph29,
} from '../../rework/lt-rework-painters';

const k = (...pairs: [number, number][]): LtKey29[] => pairs.map(([atMs, value]) => ({ atMs, value }));
const ctx = sampleLtContext29();
const node = (f: LtMotionFrame29, id: string) => {
  const n = f.nodes?.find((x) => x.id === id);
  if (!n) throw new Error(id);
  return n;
};
const scale = (t?: string) => Number(/scale[XY]\(([^)]+)\)/u.exec(t ?? '')?.[1]);
const rule = { x: 0, y: 0.98 * ctx.box.height, width: ctx.box.width, height: 0.008 * ctx.box.height };

describe('glint-edge (JSON keyframes through ltSample29)', () => {
  it('conforms and has 12 + 12 + 1 nodes', () => {
    expect(ltMotionProblems29(motion)).toEqual([]);
    expect(GLINT_EDGE_COUNT_29).toBe(12);
    expect(motion.scene(ctx)).toHaveLength(25);
  });

  it('in: relay switches the points on 0 -> 300, columns scaleY 80 -> 460, rule scaleX 300 -> 500', () => {
    const relay = k([0, 0], [300, 1], [700, 1]);
    for (const ms of [0, 100, 300]) {
      const p = ltSample29(relay, ms);
      for (const i of [0, 5, 11])
        expect(node(motion.frame('in', ms, ctx), `p0-${String(i)}`).opacity).toBeCloseTo(
          relayChain29(i, 12, p),
          12,
        );
    }
    expect(node(motion.frame('in', 300, ctx), 'p0-11').opacity).toBe(1);
    expect(scale(node(motion.frame('in', 80, ctx), 'p1-3').transform)).toBe(0);
    expect(scale(node(motion.frame('in', 270, ctx), 'p1-3').transform)).toBeCloseTo(
      ltSample29(k([80, 0], [460, 1]), 270),
      12,
    );
    expect(scale(node(motion.frame('in', 460, ctx), 'p1-11').transform)).toBe(1);
    expect(scale(node(motion.frame('in', 300, ctx), 'p2').transform)).toBe(0);
    expect(scale(node(motion.frame('in', 400, ctx), 'p2').transform)).toBeCloseTo(
      ltSample29(k([300, 0], [500, 1]), 400),
      12,
    );
    expect(scale(node(motion.frame('in', 500, ctx), 'p2').transform)).toBe(1);
    expect(motion.frame('in', 240, ctx).native?.name?.op).toBe(0);
    expect(motion.frame('in', 500, ctx).native?.name?.op).toBe(1);
    expect(motion.frame('in', 560, ctx).native?.role?.op).toBe(1);
  });

  it('out: columns drain into the bottom rule 100 -> 320, points fade 0 -> 240, rule fades 260 -> 420', () => {
    const b = glintEdgeBoundaries29(ctx.box);
    const col = (i: number) => ({
      x: b[i] ?? 0,
      y: 0.05 * ctx.box.height,
      width: (b[i + 1] ?? 0) - (b[i] ?? 0),
      height: 0.9 * ctx.box.height,
    });
    const at100 = node(motion.frame('out', 100, ctx), 'p1-4');
    expect([at100.x, at100.y, at100.width, at100.height]).toEqual([
      col(4).x,
      col(4).y,
      col(4).width,
      col(4).height,
    ]);
    const d = ltSample29(k([100, 0], [320, 1]), 200);
    const mid = node(motion.frame('out', 200, ctx), 'p1-4');
    const expected = drainToBottom29(col(4), rule, d);
    expect(mid.y).toBeCloseTo(expected.y, 9);
    expect(mid.height).toBeCloseTo(expected.height, 9);
    const end = node(motion.frame('out', 320, ctx), 'p1-4');
    expect(end.y).toBeCloseTo(rule.y, 9);
    expect(end.height).toBeCloseTo(rule.height, 9);
    expect(node(motion.frame('out', 0, ctx), 'p0-7').opacity).toBe(1);
    expect(node(motion.frame('out', 120, ctx), 'p0-7').opacity).toBeCloseTo(
      ltSample29(k([0, 1], [240, 0]), 120),
      12,
    );
    expect(node(motion.frame('out', 240, ctx), 'p0-7').opacity).toBe(0);
    expect(node(motion.frame('out', 260, ctx), 'p2').opacity).toBe(1);
    expect(node(motion.frame('out', 420, ctx), 'p2').opacity).toBe(0);
    expect(motion.frame('out', 140, ctx).native?.name?.op).toBe(0);
  });

  it('takeover: the chain persists and respaces, columns scaleY 60 -> 340, words exchange', () => {
    const from = { ...sampleLtBox29(), width: 800 };
    const c = { ...ctx, from };
    const a = glintEdgeBoundaries29(from);
    const b = glintEdgeBoundaries29(ctx.box);
    const m = (t: number) => spacingMorph29(a, b, t) ?? [];
    const x = (i: number, t: number) => ((m(t)[i] ?? 0) + (m(t)[i + 1] ?? 0)) / 2;
    expect(node(motion.frame('takeover', 0, c), 'p0-2').cx).toBeCloseTo(x(2, 0), 9);
    expect(node(motion.frame('takeover', 240, c), 'p0-2').cx).toBeCloseTo(x(2, 1), 9);
    expect(node(motion.frame('takeover', 120, c), 'p0-2').cx).toBeCloseTo(
      x(2, ltSample29(k([0, 0], [240, 1]), 120)),
      9,
    );
    expect(node(motion.frame('takeover', 0, c), 'p0-2').opacity).toBe(1);
    expect(scale(node(motion.frame('takeover', 60, c), 'p1-2').transform)).toBe(0);
    expect(scale(node(motion.frame('takeover', 200, c), 'p1-2').transform)).toBeCloseTo(
      ltSample29(k([60, 0], [340, 1]), 200),
      12,
    );
    expect(scale(node(motion.frame('takeover', 340, c), 'p1-2').transform)).toBe(1);
    expect(node(motion.frame('takeover', 240, c), 'p1-0').x).toBeCloseTo(b[0] ?? 0, 9);
    expect(motion.frame('takeover', 300, c).fromWords).toBe(1);
    expect(motion.frame('takeover', 600, c).fromWords).toBe(0);
    expect(motion.frame('takeover', 560, c).native?.name?.op).toBe(1);
  });

  it('still: one low-opacity point relay, 0.12 -> 0.2 -> 0.12 over 12000', () => {
    const max = k([0, 0.12], [6000, 0.2], [12000, 0.12]);
    expect(node(motion.frame('still', 0, ctx), 'p0-0').opacity).toBeCloseTo(0.12, 12);
    expect(node(motion.frame('still', 0, ctx), 'p0-5').opacity).toBe(0);
    const m = ltSample29(max, 3000);
    expect(node(motion.frame('still', 3000, ctx), 'p0-3').opacity).toBeCloseTo(
      relayTravel29(3, 12, ltSample29(k([0, 0], [6000, 1]), 3000), m),
      12,
    );
    expect(JSON.stringify(motion.frame('still', 12000, ctx))).toBe(
      JSON.stringify(motion.frame('still', 0, ctx)),
    );
    expect(node(motion.frame('still', 0, ctx), 'p2').opacity).toBe(1);
  });

  it('calm and reduced', () => {
    const calm = { ...ctx, movement: 'calm' as const };
    expect(scale(node(motion.frame('in', 250, calm), 'p1-0').transform)).toBe(1);
    expect(node(motion.frame('in', 250, calm), 'p0-5').opacity).toBeLessThanOrEqual(0.1);
    expect(motion.frame('in', 178, calm).native?.name?.op).toBeGreaterThan(0.95);
    expect(node(motion.frame('out', 180, calm), 'p2').opacity).toBe(0);
    expect(ltMotionProblems29(motion, calm)).toEqual([]);
    const r = { ...ctx, reduced: true };
    expect(JSON.stringify(motion.frame('in', 0, r))).toBe(JSON.stringify(motion.frame('in', 700, ctx)));
    expect(node(motion.frame('still', 4000, r), 'p0-5').opacity).toBe(1);
    expect(JSON.stringify(motion.frame('takeover', 1, r))).toBe(
      JSON.stringify(motion.frame('takeover', 600, ctx)),
    );
    expect(ltMotionProblems29(motion, r)).toEqual([]);
  });
});
