import { describe, expect, it } from 'vitest';
import { ltMotion29, ltSample29, type LtBox29, type LtNodeFrame29 } from '../kit/contract';
import { ltMotionProblems29, sampleLtBox29, sampleLtContext29 } from '../kit/conformance';
import { LNB_LOOP_OPACITY_MAX } from '../kit/lnb-kit';
import {
  TYPE_CARET_LOOP_KEYS,
  TYPE_CARET_MOTION as motion,
  TYPE_CARET_OUT_KEYS,
  TYPE_CARET_TAKEOVER_KEYS,
  typeCaretEndPoint,
  typeCaretHighlight,
  typeCaretLineStart,
  typeCaretOutGeometry,
  typeCaretSeam,
} from './type-caret';

const ctx = sampleLtContext29();
const node = (nodes: readonly LtNodeFrame29[] | undefined, id: string) => nodes?.find((n) => n.id === id);

describe('type-caret lifecycle (blankCollectingEdge / endpointSeamMorph / endEdgeHighlight)', () => {
  it('conforms to the contract and is registered under its reviewed id', () => {
    expect(ltMotionProblems29(motion)).toEqual([]);
    expect(ltMotionProblems29(motion, sampleLtContext29({ movement: 'calm' }))).toEqual([]);
    expect(ltMotion29('type-caret')).toBe(motion);
    expect(motion.owns).toEqual(['out', 'still', 'takeover']);
    expect([motion.inMs, motion.outMs, motion.takeoverMs, motion.loopMs]).toEqual([900, 420, 600, 12000]);
  });

  it('samples the JSON keys exactly at each key', () => {
    expect([0, 189, 420].map((ms) => ltSample29(TYPE_CARET_OUT_KEYS, ms))).toEqual([0, 0.65, 1]);
    expect([0, 270, 600].map((ms) => ltSample29(TYPE_CARET_TAKEOVER_KEYS, ms))).toEqual([0, 0.76, 1]);
    expect([0, 6000, 12000].map((ms) => ltSample29(TYPE_CARET_LOOP_KEYS, ms))).toEqual([0, 1, 0]);
  });

  it('out: the caret stays gone, words fade, the edge forms, then crosses and collects the blank ground', () => {
    const start = motion.frame('out', 0, ctx);
    expect(start.native?.caret).toEqual({ left: 100, op: 0 });
    expect(start.native?.name?.op).toBe(1);
    expect(node(start.nodes, 'p0')).toMatchObject({ x: 0, height: 0, opacity: 0 });
    expect(start.native?.panel).toEqual({ op: 1, cl: 'inset(0 0 0 0.000%)' });

    const mid = motion.frame('out', 189, ctx);
    const formed = typeCaretOutGeometry(ctx.box, 0.65);
    expect(node(mid.nodes, 'p0')).toEqual({ id: 'p0', ...formed.edge });
    expect(formed.edge).toMatchObject({ x: 0, y: 0, width: 3, height: 208, opacity: 1 });
    expect(mid.native?.name?.op).toBe(0);
    expect(mid.native?.role?.op).toBe(0);
    expect(mid.native?.caret?.op).toBe(0);
    expect(mid.native?.panel?.cl).toBe('inset(0 0 0 0.000%)');

    const crossing = motion.frame('out', 260, ctx);
    const edge = node(crossing.nodes, 'p0');
    expect(edge?.x ?? 0).toBeGreaterThan(0);
    expect(edge?.width ?? 0).toBeGreaterThan(3);

    const end = motion.frame('out', 420, ctx);
    expect(node(end.nodes, 'p0')).toMatchObject({ x: 1100 - 12, width: 12, opacity: 0 });
    expect(end.native?.panel).toEqual({ op: 0, cl: typeCaretOutGeometry(ctx.box, 1).clip });
  });

  it('takeover: the outgoing end point becomes a seam at the new line start, then the incoming start edge', () => {
    const from: LtBox29 = {
      ...sampleLtBox29(),
      lines: sampleLtBox29().lines.map((l, i) =>
        i === 0 ? { ...l, rect: { ...l.rect, width: 300, height: 80 } } : l,
      ),
    };
    const take = { ...ctx, from };
    const a = typeCaretEndPoint(from);
    const b = typeCaretLineStart(ctx.box);
    const start = node(motion.frame('takeover', 0, take).nodes, 'p1');
    expect(start).toMatchObject({ x: a.cx - a.width / 2, height: a.height, opacity: 1 });
    expect(a.cx).toBeCloseTo(48 + 300 + 0.06 * 64 + (0.075 * 64) / 2, 9);
    const mid = node(motion.frame('takeover', 270, take).nodes, 'p1');
    expect(mid).toMatchObject({ x: b.cx - b.width / 2, height: b.height, opacity: 1 });
    expect(b.cx).toBeLessThan(48);
    const end = motion.frame('takeover', 600, take);
    expect(node(end.nodes, 'p1')).toMatchObject({ x: 0, y: 0, height: 208, opacity: 0 });
    expect(node(end.nodes, 'p1')).toEqual({ id: 'p1', ...typeCaretSeam(ctx.box, from, 1).rect, opacity: 0 });
    expect(motion.frame('takeover', 0, take).fromWords).toBe(1);
    expect(motion.frame('takeover', 300, take).native?.name?.op).toBe(0);
    expect(motion.frame('takeover', 560, take).native?.name?.op).toBe(1);
    expect(end.fromWords).toBe(0);
    expect(end.native?.caret?.op).toBe(0);
    // Without a measured outgoing band the seam starts at this item's own end point.
    const own = typeCaretEndPoint(ctx.box);
    expect(node(motion.frame('takeover', 0, ctx).nodes, 'p1')?.x).toBeCloseTo(own.cx - own.width / 2, 9);
  });

  it('loop: a dim line on the end edge extends about its middle and retracts', () => {
    expect(node(motion.frame('still', 0, ctx).nodes, 'p2')).toMatchObject({ y1: 104, y2: 104 });
    expect(node(motion.frame('still', 6000, ctx).nodes, 'p2')).toEqual({
      id: 'p2',
      ...typeCaretHighlight(ctx.box, 1),
      opacity: LNB_LOOP_OPACITY_MAX,
    });
    expect(typeCaretHighlight(ctx.box, 1)).toEqual({ x1: 1099, y1: 0, x2: 1099, y2: 208 });
    expect(node(motion.frame('still', 12000, ctx).nodes, 'p2')).toMatchObject({ y1: 104, y2: 104 });
    expect(motion.frame('still', 6000, ctx).native?.caret?.op).toBe(0);
  });

  it('calm and reduced: crossfade takeover, slower loop, no loop and a cut when reduced', () => {
    const calm = sampleLtContext29({ movement: 'calm' });
    expect(node(motion.frame('takeover', 100, calm).nodes, 'p1')?.opacity).toBe(0);
    expect(motion.frame('takeover', 250, calm).fromWords).toBe(0);
    expect(node(motion.frame('still', 12000, calm).nodes, 'p2')).toMatchObject({ y1: 0, y2: 208 });
    expect(motion.frame('out', 180, calm).native?.name?.op).toBe(0);
    const reduced = sampleLtContext29({ reduced: true });
    expect(motion.frame('takeover', 0, reduced).fromWords).toBe(0);
    expect(node(motion.frame('still', 6000, reduced).nodes, 'p2')?.opacity).toBe(0);
  });
});
