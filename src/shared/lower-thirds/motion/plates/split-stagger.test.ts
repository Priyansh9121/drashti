import { describe, expect, it } from 'vitest';
import { ltMotionProblems29, sampleLtBox29, sampleLtContext29 } from '../kit/conformance';
import { ltMotion29, type LtMotionFrame29, type LtNodeFrame29 } from '../kit/contract';
import { splitStagger29 as motion } from './split-stagger';

const ctx = sampleLtContext29();
const node = (f: LtMotionFrame29, id: string): LtNodeFrame29 => {
  const n = f.nodes?.find((x) => x.id === id);
  if (!n) throw new Error(`no node ${id}`);
  return n;
};
const at = (phase: 'in' | 'out' | 'still' | 'takeover', ms: number, c = ctx) => motion.frame(phase, ms, c);
// Sample band 1100 x 208: p0 .05..(.45) of height = y 10.4, h 83.2; p1 y 126.88, h 58.24; p2 x 132.
const P0 = { y: 10.4, h: 83.2 };
const P1 = { y: 0.61 * 208, h: 0.28 * 208 };
const height = (f: LtMotionFrame29, id: string) => node(f, id).height ?? 0;

describe('split-stagger', () => {
  it('conforms and registers', () => {
    expect(ltMotionProblems29(motion)).toEqual([]);
    expect(ltMotionProblems29(motion, sampleLtContext29({ movement: 'calm' }))).toEqual([]);
    expect(ltMotionProblems29(motion, sampleLtContext29({ reduced: true }))).toEqual([]);
    expect(ltMotion29('split-stagger')).toBe(motion);
    expect([motion.inMs, motion.outMs, motion.takeoverMs, motion.loopMs]).toEqual([700, 420, 600, 12000]);
  });

  it('in: p0 scaleY 1.02 / 0.98 / 1 at 0 / 160 / 380, p1 at 100 / 260 / 480, joint opacity 0 -> 1 by 420', () => {
    expect(height(at('in', 0), 'p0')).toBeCloseTo(P0.h * 1.02, 9);
    expect(height(at('in', 160), 'p0')).toBeCloseTo(P0.h * 0.98, 9);
    expect(height(at('in', 380), 'p0')).toBeCloseTo(P0.h, 9);
    expect(height(at('in', 700), 'p0')).toBeCloseTo(P0.h, 9);
    expect(height(at('in', 100), 'p1')).toBeCloseTo(P1.h * 1.02, 9);
    expect(height(at('in', 260), 'p1')).toBeCloseTo(P1.h * 0.98, 9);
    expect(height(at('in', 480), 'p1')).toBeCloseTo(P1.h, 9);
    expect(height(at('in', 60), 'p1')).toBeCloseTo(P1.h * 1.02, 9);
    // pressed about the ground's own centre
    const f = at('in', 0);
    expect((node(f, 'p0').y ?? 0) + height(f, 'p0') / 2).toBeCloseTo(P0.y + P0.h / 2, 9);
    expect(node(at('in', 0), 'p2').opacity).toBe(0);
    expect(node(at('in', 420), 'p2').opacity).toBe(1);
    const mid = node(at('in', 210), 'p2').opacity ?? 0;
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(1);
    expect(at('in', 240).native?.name?.op).toBe(0);
    expect(at('in', 500).native?.name?.op).toBe(1);
    expect(at('in', 300).native?.role?.op).toBe(0);
    expect(at('in', 560).native?.role?.op).toBe(1);
    expect(at('in', 0).native?.flare?.op).toBe(0);
  });

  it('out: joint shears +24 px and fades 140..420, name ground fades by 320, words fade', () => {
    expect(node(at('out', 0), 'p2').x).toBeCloseTo(0.12 * 1100, 9);
    expect(node(at('out', 300), 'p2').x).toBeCloseTo(0.12 * 1100 + 24, 9);
    expect(node(at('out', 140), 'p2').opacity).toBe(1);
    expect(node(at('out', 420), 'p2').opacity).toBe(0);
    expect(node(at('out', 0), 'p0').opacity).toBe(1);
    expect(node(at('out', 320), 'p0').opacity).toBe(0);
    expect(at('out', 0).native?.name?.op).toBe(1);
    expect(at('out', 140).native?.name?.op).toBe(0);
    expect(at('out', 160).native?.role?.op).toBe(0);
  });

  it('takeover: joint exchanges from the outgoing joint by 320, incoming grounds scaleY .98 -> 1, words cross', () => {
    const from = { ...sampleLtBox29(), width: 800, height: 150 };
    const c = sampleLtContext29({ from });
    expect(node(at('takeover', 0, c), 'p2').x).toBeCloseTo(0.12 * 800, 9);
    expect(node(at('takeover', 320, c), 'p2').x).toBeCloseTo(0.12 * 1100, 9);
    expect(height(at('takeover', 0, c), 'p0')).toBeCloseTo(P0.h * 0.98, 9);
    expect(height(at('takeover', 280, c), 'p0')).toBeCloseTo(P0.h, 9);
    expect(height(at('takeover', 100, c), 'p1')).toBeCloseTo(P1.h * 0.98, 9);
    expect(height(at('takeover', 420, c), 'p1')).toBeCloseTo(P1.h, 9);
    expect(at('takeover', 300, c).fromWords).toBe(1);
    expect(at('takeover', 600, c).fromWords).toBe(0);
    expect(at('takeover', 560, c).native?.name?.op).toBe(1);
  });

  it('still loop: light 0 -> 1 across the joint, opacity 0.08 / 0.18 / 0.08; reduced = landed', () => {
    expect(node(at('still', 0), 'p2-light').opacity).toBe(0.08);
    expect(node(at('still', 6000), 'p2-light').opacity).toBeCloseTo(0.18, 12);
    expect(node(at('still', 12000), 'p2-light').opacity).toBe(0.08);
    expect(node(at('still', 0), 'p2-light').x1).toBeCloseTo(0.12 * 1100, 9);
    expect(node(at('still', 6000), 'p2-light').x2).toBeCloseTo(0.12 * 1100 + 0.66 * 1100, 9);
    expect(node(at('still', 0), 'p2').opacity).toBe(1);
    const reduced = sampleLtContext29({ reduced: true });
    expect(node(at('still', 6000, reduced), 'p2-light').opacity).toBe(0);
    expect(height(at('takeover', 10, reduced), 'p0')).toBeCloseTo(P0.h, 9);
  });

  it('calm: ornament opacity capped at 0.1 and on the calm lengths', () => {
    const calm = sampleLtContext29({ movement: 'calm' });
    const f = at('in', 250, calm);
    for (const n of f.nodes ?? []) expect(n.opacity ?? 0).toBeLessThanOrEqual(0.1);
    expect(height(f, 'p0')).toBeCloseTo(P0.h, 9);
    expect(node(at('out', 180, calm), 'p2').opacity).toBe(0);
  });
});
