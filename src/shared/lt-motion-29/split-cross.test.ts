import { describe, expect, it } from 'vitest';
import { ltMotionProblems29, sampleLtContext29 } from './conformance';
import { splitCrossGrounds, splitCrossMotion as motion } from './split-cross';

// Keyframes are LT-ANIMATION-LIFECYCLES-29.json split-cross: out 0/189/420 -> 0/0.6/1, takeover 0/270/600 -> 0/0.78/1,
// loop 0/6000/12000 -> 0/1/0, shared word crossfade.
const ctx = sampleLtContext29();
const node = (f: ReturnType<typeof motion.frame>, id: string) => f.nodes?.find((n) => n.id === id);

describe('split-cross lifecycle', () => {
  it('conforms to the contract', () => {
    expect(ltMotionProblems29(motion)).toEqual([]);
    expect(ltMotionProblems29(motion, sampleLtContext29({ movement: 'calm' }))).toEqual([]);
    expect(ltMotionProblems29(motion, sampleLtContext29({ reduced: true }))).toEqual([]);
    expect(motion.owns).toEqual(['out', 'still', 'takeover']);
    expect([motion.outMs, motion.takeoverMs, motion.loopMs]).toEqual([420, 600, 12000]);
  });

  it('derives the joint from the overlap of the padded name and role grounds', () => {
    const g = splitCrossGrounds(ctx.box);
    expect(g.joint).toEqual({ x: 32, y: 112, width: 392, height: 20 });
  });

  it('out: four-edge release: start, 189 ms key, end', () => {
    const start = motion.frame('out', 0, ctx);
    expect(node(start, 'p2')?.opacity).toBe(1);
    expect(node(start, 'p3-0')?.opacity).toBe(0);
    const key = motion.frame('out', 189, ctx);
    expect(node(key, 'p2')?.opacity).toBeCloseTo(0, 9);
    // 0.3 of the top edge (392 px) remains, centred on the joint
    const top = node(key, 'p3-0');
    expect((top?.x2 ?? 0) - (top?.x1 ?? 0)).toBeCloseTo(392 * 0.3, 6);
    expect(top?.opacity).toBe(1);
    expect(node(key, 'p3-3')?.opacity).toBe(1);
    expect(key.native?.name?.op).toBe(0);
    const mid = motion.frame('out', 300, ctx);
    expect(node(mid, 'p3-3')?.opacity).toBeGreaterThan(0);
    const end = motion.frame('out', 420, ctx);
    for (const id of ['p3-0', 'p3-1', 'p3-2', 'p3-3']) expect(node(end, id)?.opacity).toBeCloseTo(0, 9);
  });

  it('takeover: interlock morph from the outgoing joint, grounds in by the 0.78 key', () => {
    const outgoing = {
      ...ctx.box,
      lines: ctx.box.lines.map((l) => ({ ...l, rect: { ...l.rect, x: l.rect.x + 100 } })),
    };
    const c = sampleLtContext29({ from: outgoing });
    const from = splitCrossGrounds(outgoing).joint;
    const to = splitCrossGrounds(ctx.box).joint;
    const start = motion.frame('takeover', 0, c);
    expect(node(start, 'p2')?.x).toBe(from.x);
    expect(node(start, 'p0')?.opacity).toBe(0);
    expect(start.fromWords).toBe(1);
    const key = motion.frame('takeover', 270, c);
    expect(node(key, 'p0')?.opacity).toBe(1);
    const end = motion.frame('takeover', 600, c);
    expect(node(end, 'p2')?.x).toBe(to.x);
    expect(node(end, 'p2')?.width).toBe(to.width);
    expect(end.fromWords).toBe(0);
    expect(end.native?.name?.op).toBe(1);
    expect(motion.frame('takeover', 300, c).native?.name?.op).toBe(0);
  });

  it('loop: dim corner trace along the contour, wraps, reduced is landed', () => {
    expect(node(motion.frame('still', 0, ctx), 'p4')?.opacity).toBe(0);
    const mid = motion.frame('still', 3000, ctx);
    expect(node(mid, 'p4')?.opacity).toBeGreaterThan(0);
    expect(node(mid, 'p4')?.opacity).toBeLessThanOrEqual(0.1);
    expect(JSON.stringify(motion.frame('still', 15000, ctx))).toBe(JSON.stringify(mid));
    expect(node(motion.frame('still', 3000, sampleLtContext29({ reduced: true })), 'p4')?.opacity).toBe(0);
    expect(motion.frame('takeover', 5, sampleLtContext29({ reduced: true })).native?.name?.op).toBe(1);
  });
});
