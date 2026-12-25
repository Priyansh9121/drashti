import { describe, expect, it } from 'vitest';
import { ltMotionProblems29, sampleLtBox29, sampleLtContext29 } from '../kit/conformance';
import { ltMotion29, type LtLineBox29 } from '../kit/contract';

const ZERO = { x: 0, y: 0, width: 0, height: 0 };
import { hairlineCentreMotion as motion } from './hairline-centre';

const ctx = sampleLtContext29();
const line0 = (b: { lines: readonly LtLineBox29[] }): LtLineBox29 =>
  b.lines[0] ?? { rect: ZERO, words: [], graphemes: [] };
const g = { lineY: 116, t: 3 };
const node = (f: ReturnType<typeof motion.frame>, id: string) => f.nodes?.find((n) => n.id === id);

describe('hairline-centre lifecycle', () => {
  it('conforms and registers', () => {
    expect(ltMotionProblems29(motion)).toEqual([]);
    expect(ltMotionProblems29(motion, sampleLtContext29({ movement: 'calm' }))).toEqual([]);
    expect(ltMotionProblems29(motion, sampleLtContext29({ reduced: true }))).toEqual([]);
    expect(ltMotion29('hairline-centre')).toBe(motion);
    expect(motion.owns).toEqual(['out', 'still', 'takeover']);
  });

  it('out scaleY follows the JSON keys 1 -> 0.28 -> 0', () => {
    expect(motion.frame('out', 0, ctx).native?.panel?.sy).toBe(1);
    expect(motion.frame('out', 189, ctx).native?.panel?.sy).toBe(0.28);
    expect(motion.frame('out', 420, ctx).native?.panel?.sy).toBe(0);
    expect(motion.frame('out', 420, ctx).native?.name?.op).toBe(0);
    expect(motion.frame('out', 0, ctx).native?.name?.op).toBe(1);
  });

  it('takeover splitHeightMorph follows 0 -> 0.8 -> 1', () => {
    const h = (ms: number) => node(motion.frame('takeover', ms, ctx), 'upper')?.height ?? -1;
    expect(h(0)).toBe(0);
    expect(h(270)).toBeCloseTo(0.8 * g.lineY, 9);
    expect(h(600)).toBeCloseTo(g.lineY, 9);
    expect(motion.frame('takeover', 0, ctx).native?.name?.op).toBe(0);
    expect(motion.frame('takeover', 600, ctx).native?.name?.op).toBe(1);
    expect(motion.frame('takeover', 0, ctx).fromWords).toBe(1);
    expect(motion.frame('takeover', 600, ctx).fromWords).toBe(0);
  });

  it('takeover morphs the hairline from the outgoing band', () => {
    const from = { ...sampleLtBox29(), width: 900 };
    const f = motion.frame('takeover', 0, sampleLtContext29({ from }));
    expect(f.native?.accent?.sx).toBe(1);
    const shifted = {
      ...from,
      lines: [{ ...line0(from), rect: { x: 100, y: 40, width: 300, height: 92 } }],
    };
    const f2 = motion.frame('takeover', 0, sampleLtContext29({ from: shifted }));
    expect(f2.native?.accent?.sx).toBeCloseTo(300 / 420, 9);
    expect(motion.frame('takeover', 600, sampleLtContext29({ from: shifted })).native?.accent?.sx).toBe(1);
  });

  it('loop bilateralDash: from the centre, to both ends at 6000, back at 12000', () => {
    const at = (ms: number) => {
      const f = motion.frame('still', ms, ctx);
      return [node(f, 'dashA'), node(f, 'dashB')] as const;
    };
    expect(at(0)[0]?.opacity).toBe(0);
    const [a, b] = at(6000);
    expect(a?.dashOffset).toBeCloseTo(0.02, 9);
    expect(b?.dashOffset).toBeCloseTo(-(1 - 0.02), 9);
    expect(at(12000)[0]?.dashOffset).toBeCloseTo(-(0.5 - 0.02), 9);
    expect(JSON.stringify(motion.frame('still', 12500, ctx))).toBe(
      JSON.stringify(motion.frame('still', 500, ctx)),
    );
  });

  it('calm and reduced follow the item rules', () => {
    const calm = sampleLtContext29({ movement: 'calm' });
    expect(motion.frame('out', 180, calm).native?.panel?.sy).toBe(0);
    expect(motion.frame('takeover', 250, calm).native?.name?.op).toBe(1);
    expect(motion.frame('takeover', 0, calm).nodes?.find((n) => n.id === 'upper')?.height).toBe(g.lineY);
    const peak = Math.max(
      ...[0, 3000, 6000, 12000, 18000].map((ms) =>
        Math.max(...(motion.frame('still', ms, calm).nodes ?? []).map((n) => n.opacity ?? 0)),
      ),
    );
    expect(peak).toBeLessThanOrEqual(0.1 + 1e-9);
    const red = sampleLtContext29({ reduced: true });
    expect(motion.frame('takeover', 100, red).fromWords).toBe(0);
    expect(motion.frame('takeover', 100, red).native?.name?.op).toBe(1);
    expect(JSON.stringify(motion.frame('still', 0, red))).toBe(
      JSON.stringify(motion.frame('still', 7000, red)),
    );
  });
});
