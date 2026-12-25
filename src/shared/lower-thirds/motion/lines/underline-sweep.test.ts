import { describe, expect, it } from 'vitest';
import { ltEase29 } from '../kit/contract';
import { ltMotionProblems29, sampleLtContext29 } from '../kit/conformance';
import { underlineRect, underlineSweepMotion as motion } from './underline-sweep';

// Keyframes are LT-ANIMATION-LIFECYCLES-29.json underline-sweep: out 0/189/420 -> 0/0.72/1,
// takeover 0/270/600 -> 0/0.76/1, loop 0/6000/12000 -> 0/1/0, shared word crossfade.
const ctx = sampleLtContext29();
const node = (f: ReturnType<typeof motion.frame>, id: string) => f.nodes?.find((n) => n.id === id);

describe('underline-sweep lifecycle', () => {
  it('conforms to the contract', () => {
    expect(ltMotionProblems29(motion)).toEqual([]);
    expect(ltMotionProblems29(motion, sampleLtContext29({ movement: 'calm' }))).toEqual([]);
    expect(ltMotionProblems29(motion, sampleLtContext29({ reduced: true }))).toEqual([]);
    expect(motion.owns).toEqual(['out', 'still', 'takeover']);
    expect([motion.outMs, motion.takeoverMs, motion.loopMs]).toEqual([420, 600, 12000]);
  });

  it('sits under the name line, as wide as it', () => {
    expect(underlineRect(ctx.box)).toEqual({ x: 48, y: 116, width: 420, height: 5 });
  });

  it('out: shortens to one dim dash by the 0.72 key (189 ms), then fades', () => {
    const start = motion.frame('out', 0, ctx);
    expect(start.native?.accent?.sx).toBe(1);
    expect(start.native?.accent?.op).toBe(1);
    expect(start.native?.flare?.op).toBe(0);
    const key = motion.frame('out', 189, ctx);
    expect(key.native?.accent?.sx).toBeCloseTo(0.08, 9);
    expect(key.native?.accent?.op).toBeCloseTo(0.1, 9);
    const mid = motion.frame('out', 94.5, ctx);
    expect(mid.native?.accent?.sx).toBeCloseTo(1 - 0.92 * ltEase29(0.5), 9);
    const end = motion.frame('out', 420, ctx);
    expect(end.native?.accent?.op).toBeCloseTo(0, 9);
    expect(end.native?.name?.op).toBe(0);
  });

  it('takeover: one continuous line, anchored left, from outgoing to incoming length', () => {
    const outgoing = {
      ...ctx.box,
      lines: ctx.box.lines.slice(0, 1).map((l) => ({ ...l, rect: { x: 48, y: 24, width: 210, height: 92 } })),
    };
    const c = sampleLtContext29({ from: outgoing });
    const start = motion.frame('takeover', 0, c);
    expect(start.native?.accent?.sx).toBeCloseTo(0.5, 9);
    expect(start.native?.accent?.org).toBe('0% 50%');
    expect(start.native?.accent?.op).toBe(1);
    expect(start.fromWords).toBe(1);
    expect(start.native?.name?.op).toBe(0);
    expect(motion.frame('takeover', 270, c).native?.accent?.sx).toBeCloseTo(0.5 + 0.5 * 0.76, 9);
    const end = motion.frame('takeover', 600, c);
    expect(end.native?.accent?.sx).toBe(1);
    expect(end.fromWords).toBe(0);
    expect(end.native?.name?.op).toBe(1);
    expect(motion.frame('takeover', 300, c).native?.name?.op).toBe(0);
  });

  it('loop: dim dash travels the static baseline, wraps, reduced is landed', () => {
    const start = motion.frame('still', 0, ctx);
    expect(node(start, 'p0')?.opacity).toBe(0);
    expect(start.native?.accent?.sx).toBe(1);
    const mid = motion.frame('still', 3000, ctx);
    expect(node(mid, 'p0')?.opacity).toBeGreaterThan(0);
    expect(node(mid, 'p0')?.opacity).toBeLessThanOrEqual(0.1);
    expect(mid.native?.accent?.sx).toBe(1);
    expect(JSON.stringify(motion.frame('still', 15000, ctx))).toBe(JSON.stringify(mid));
    expect(node(motion.frame('still', 3000, sampleLtContext29({ reduced: true })), 'p0')?.opacity).toBe(0);
    expect(motion.frame('takeover', 5, sampleLtContext29({ reduced: true })).native?.name?.op).toBe(1);
  });
});
