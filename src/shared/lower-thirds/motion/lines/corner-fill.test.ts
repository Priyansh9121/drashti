import { describe, expect, it } from 'vitest';
import { ltMotionProblems29, sampleLtContext29 } from '../kit/conformance';
import { cornerFillMotion as motion } from './corner-fill';

// Keyframes are LT-ANIMATION-LIFECYCLES-29.json corner-fill: out 0/189/420 -> 0/0.7/1, takeover 0/270/600 -> 0/0.8/1,
// loop 0/6000/12000 -> 0/1/0, shared word crossfade.
const ctx = sampleLtContext29();
const node = (f: ReturnType<typeof motion.frame>, id: string) => f.nodes?.find((n) => n.id === id);

describe('corner-fill lifecycle', () => {
  it('conforms to the contract', () => {
    expect(ltMotionProblems29(motion)).toEqual([]);
    expect(ltMotionProblems29(motion, sampleLtContext29({ movement: 'calm' }))).toEqual([]);
    expect(ltMotionProblems29(motion, sampleLtContext29({ reduced: true }))).toEqual([]);
    expect(motion.owns).toEqual(['out', 'still', 'takeover']);
    expect([motion.outMs, motion.takeoverMs, motion.loopMs]).toEqual([420, 600, 12000]);
  });

  it('out: three strips tile the plate, flatten by 189 ms, fade by 420', () => {
    const start = motion.frame('out', 0, ctx);
    expect(start.native?.panel?.op).toBe(0);
    expect(node(start, 'p0-0')?.opacity).toBe(1);
    expect((node(start, 'p0-1')?.points ?? '').split(' ').length).toBeGreaterThanOrEqual(3);
    const key = motion.frame('out', 189, ctx);
    // flatten 1: every band collapses to its centre diagonal (zero width) while still fully opaque
    expect(node(key, 'p0-0')?.opacity).toBe(1);
    const flat = (node(key, 'p0-1')?.points ?? '').split(' ');
    expect(new Set(flat).size).toBeLessThanOrEqual(2);
    const mid = motion.frame('out', 300, ctx);
    expect(node(mid, 'p0-2')?.opacity).toBeGreaterThan(0);
    expect(node(mid, 'p0-2')?.opacity).toBeLessThan(1);
    const end = motion.frame('out', 420, ctx);
    expect(node(end, 'p0-2')?.opacity).toBeCloseTo(0, 9);
    expect(end.native?.name?.op).toBe(0);
    expect(end.native?.accent?.op).toBeCloseTo(0, 9);
  });

  it('takeover: expanding union from the outgoing plate, ground in by the 0.8 key', () => {
    const c = sampleLtContext29({ from: { ...ctx.box, width: 600, height: 120 } });
    const start = motion.frame('takeover', 0, c);
    expect(node(start, 'p1')?.points).toBe('0,0 600,0 600,120 0,120');
    expect(node(start, 'p2')?.opacity).toBe(0);
    expect(start.fromWords).toBe(1);
    expect(start.native?.name?.op).toBe(0);
    const key = motion.frame('takeover', 270, c);
    expect(node(key, 'p2')?.opacity).toBe(1);
    const end = motion.frame('takeover', 600, c);
    expect(node(end, 'p1')?.points).toBe('0,0 1100,0 1100,208 0,208');
    expect(end.fromWords).toBe(0);
    expect(end.native?.name?.op).toBe(1);
    expect(motion.frame('takeover', 300, c).native?.name?.op).toBe(0);
  });

  it('loop: dim diagonal trace, wraps, reduced is landed', () => {
    expect(node(motion.frame('still', 0, ctx), 'p3')?.opacity).toBe(0);
    const mid = motion.frame('still', 3000, ctx);
    expect(node(mid, 'p3')?.opacity).toBeGreaterThan(0);
    expect(node(mid, 'p3')?.opacity).toBeLessThanOrEqual(0.1);
    expect(JSON.stringify(motion.frame('still', 15000, ctx))).toBe(JSON.stringify(mid));
    expect(node(motion.frame('still', 3000, sampleLtContext29({ reduced: true })), 'p3')?.opacity).toBe(0);
    expect(motion.frame('takeover', 5, sampleLtContext29({ reduced: true })).native?.name?.op).toBe(1);
  });
});
