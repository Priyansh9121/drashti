import { describe, expect, it } from 'vitest';
import { ltMotionProblems29, sampleLtBox29, sampleLtContext29 } from '../kit/conformance';
import { ltMotion29, type LtLineBox29 } from '../kit/contract';

const ZERO = { x: 0, y: 0, width: 0, height: 0 };
import { splitMeetMotion as motion } from './split-meet';

const ctx = sampleLtContext29();
const line0 = (b: { lines: readonly LtLineBox29[] }): LtLineBox29 =>
  b.lines[0] ?? { rect: ZERO, words: [], graphemes: [] };
const line1 = (b: { lines: readonly LtLineBox29[] }): LtLineBox29 => b.lines[1] ?? line0(b);
const node = (f: ReturnType<typeof motion.frame>, id: string) => f.nodes?.find((n) => n.id === id);
// sample band: name 48..468 -> nameW 516, role 48..408 -> roleW 456; split between 116 and 128 -> 122; H 208

describe('split-meet lifecycle', () => {
  it('conforms and registers', () => {
    expect(ltMotionProblems29(motion)).toEqual([]);
    expect(ltMotionProblems29(motion, sampleLtContext29({ movement: 'calm' }))).toEqual([]);
    expect(ltMotionProblems29(motion, sampleLtContext29({ reduced: true }))).toEqual([]);
    expect(ltMotion29('split-meet')).toBe(motion);
  });

  it('out thinToParallelRules: grounds thin to 3 px rules by 0.7, rules gone at 1', () => {
    const f0 = motion.frame('out', 0, ctx);
    expect(node(f0, 'nameGround')?.height).toBe(122);
    expect(node(f0, 'roleGround')?.height).toBe(86);
    expect(node(f0, 'nameGround')?.opacity).toBe(1);
    expect(f0.native?.panel?.op).toBe(0);
    const f1 = motion.frame('out', 189, ctx);
    expect(node(f1, 'nameGround')?.height).toBeCloseTo(3, 9);
    expect(node(f1, 'roleGround')?.y).toBeCloseTo(205, 9);
    expect(node(f1, 'roleGround')?.opacity).toBeCloseTo(1, 12);
    const f2 = motion.frame('out', 420, ctx);
    expect(node(f2, 'nameGround')?.opacity).toBeCloseTo(0, 12);
    expect(f2.native?.name?.op).toBe(0);
    expect(f2.native?.role?.op).toBe(0);
  });

  it('takeover pairedGroundMorph: widths from the outgoing band to this one', () => {
    const b = sampleLtBox29();
    const from = {
      ...b,
      lines: [
        { ...line0(b), rect: { x: 40, y: 24, width: 200, height: 92 } },
        { ...line1(b), rect: { x: 40, y: 128, width: 600, height: 56 } },
      ],
    };
    const f = (ms: number) => motion.frame('takeover', ms, sampleLtContext29({ from }));
    expect(node(f(0), 'nameGround')?.width).toBe(280);
    expect(node(f(0), 'roleGround')?.width).toBe(680);
    expect(node(f(270), 'nameGround')?.width).toBeCloseTo(280 + (516 - 280) * 0.8, 9);
    expect(node(f(600), 'nameGround')?.width).toBeCloseTo(516, 9);
    expect(node(f(600), 'roleGround')?.width).toBeCloseTo(456, 9);
    expect(f(0).native?.name?.op).toBe(0);
    expect(f(600).native?.name?.op).toBe(1);
    expect(f(600).fromWords).toBe(0);
  });

  it('loop pairedEdgeDashes: opposite directions along the outer edges', () => {
    const at = (ms: number, id: string) => node(motion.frame('still', ms, ctx), id);
    expect(at(0, 'edgeName')?.opacity).toBe(0);
    expect(at(0, 'edgeName')?.dashOffset).toBeCloseTo(0, 9);
    expect(at(6000, 'edgeName')?.dashOffset).toBeCloseTo(-(1 - 0.08), 9);
    expect(at(6000, 'edgeRole')?.dashOffset).toBeCloseTo(0, 9);
    expect(at(12000, 'edgeName')?.dashOffset).toBeCloseTo(0, 9);
    expect(JSON.stringify(motion.frame('still', 15000, ctx))).toBe(
      JSON.stringify(motion.frame('still', 3000, ctx)),
    );
  });

  it('calm and reduced', () => {
    const calm = sampleLtContext29({ movement: 'calm' });
    expect(motion.frame('out', 180, calm).native?.name?.op).toBe(0);
    expect(node(motion.frame('takeover', 0, calm), 'nameGround')?.opacity).toBe(0);
    expect(node(motion.frame('takeover', 250, calm), 'nameGround')?.opacity).toBe(1);
    const peak = Math.max(
      ...[3000, 12000, 18000, 21000].map((ms) =>
        Math.max(...(motion.frame('still', ms, calm).nodes ?? []).map((n) => n.opacity ?? 0)),
      ),
    );
    expect(peak).toBeLessThanOrEqual(0.1 + 1e-9);
    const red = sampleLtContext29({ reduced: true });
    expect(motion.frame('takeover', 50, red).fromWords).toBe(0);
    expect(motion.frame('takeover', 50, red).native?.panel).toBeUndefined();
    expect(JSON.stringify(motion.frame('still', 0, red))).toBe(
      JSON.stringify(motion.frame('still', 4000, red)),
    );
  });
});
