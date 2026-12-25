import { describe, expect, it } from 'vitest';
import { ltMotionProblems29, sampleLtBox29, sampleLtContext29 } from '../kit/conformance';
import { ltMotion29, type LtMotionFrame29, type LtNodeFrame29 } from '../kit/contract';
import { hairlineType29 as motion } from './hairline-type';

const ctx = sampleLtContext29();
const W = 1100;
const node = (f: LtMotionFrame29, id: string): LtNodeFrame29 => {
  const n = f.nodes?.find((x) => x.id === id);
  if (!n) throw new Error(`no node ${id}`);
  return n;
};
const at = (phase: 'in' | 'out' | 'still' | 'takeover', ms: number, c = ctx) => motion.frame(phase, ms, c);

describe('hairline-type', () => {
  it('conforms and registers', () => {
    expect(ltMotionProblems29(motion)).toEqual([]);
    expect(ltMotionProblems29(motion, sampleLtContext29({ movement: 'calm' }))).toEqual([]);
    expect(ltMotionProblems29(motion, sampleLtContext29({ reduced: true }))).toEqual([]);
    expect(ltMotion29('hairline-type')).toBe(motion);
    expect([motion.inMs, motion.outMs, motion.takeoverMs, motion.loopMs]).toEqual([700, 420, 600, 12000]);
  });

  it('draws one cell per grapheme cluster of the name line and never a word node', () => {
    const ids = motion.scene(ctx).map((n) => n.id);
    expect(ids).toEqual(['p0', 'p1-0', 'p1-1', 'p1-2', 'p1-3', 'p1-4', 'p2']);
  });

  it('in: baseline scaleX 0/1/1, cells reveal 120..560, shuttle path 0..560, words', () => {
    expect(node(at('in', 0), 'p0').x2).toBe(0);
    expect(node(at('in', 240), 'p0').x2).toBe(W);
    expect(node(at('in', 700), 'p0').x2).toBe(W);
    expect(node(at('in', 120), 'p1-0').opacity).toBe(0);
    expect(node(at('in', 120), 'p1-4').opacity).toBe(0);
    for (let i = 0; i < 5; i++) expect(node(at('in', 560), `p1-${String(i)}`).opacity).toBe(1);
    const mid = node(at('in', 340), 'p1-0').opacity ?? 0;
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThanOrEqual(1);
    expect(node(at('in', 0), 'p2').x).toBe(0);
    expect(node(at('in', 560), 'p2').x).toBe(W - 44);
    expect(at('in', 0).native?.name?.op).toBe(0);
    expect(at('in', 240).native?.name?.op).toBe(0);
    expect(at('in', 500).native?.name?.op).toBe(1);
    expect(at('in', 300).native?.role?.op).toBe(0);
    expect(at('in', 560).native?.role?.op).toBe(1);
    expect(at('in', 0).native?.accent?.op).toBe(0);
    expect(at('in', 0).native?.flare?.op).toBe(0);
  });

  it('cells stay inside their own slot: never travel past the authored 24 px', () => {
    const rest = motion.scene(ctx).find((n) => n.id === 'p1-2')?.rest.x ?? 0;
    const x = node(at('in', 300), 'p1-2').x ?? 0;
    expect(rest - x).toBeGreaterThanOrEqual(0);
    expect(rest - x).toBeLessThanOrEqual(24);
  });

  it('out: cells scaleY 1 -> 0 by 260, baseline erase 160..420, words fade', () => {
    const rest = motion.scene(ctx).find((n) => n.id === 'p1-1')?.rest.height ?? 0;
    expect(node(at('out', 0), 'p1-1').height).toBe(rest);
    expect(node(at('out', 260), 'p1-1').height).toBe(0);
    expect(node(at('out', 420), 'p1-1').height).toBe(0);
    expect(node(at('out', 160), 'p0').dashOffset).toBeCloseTo(0, 12);
    expect(node(at('out', 420), 'p0').dashOffset).toBe(-1);
    expect(at('out', 0).native?.name?.op).toBe(1);
    expect(at('out', 140).native?.name?.op).toBe(0);
    expect(at('out', 160).native?.role?.op).toBe(0);
  });

  it('takeover: cells morph from the outgoing run, baseline length morphs, words cross', () => {
    const from = { ...sampleLtBox29(), width: 800 };
    const c = sampleLtContext29({ from });
    const own = c.box.lines[0]?.graphemes[1];
    const old = from.lines[0]?.graphemes[1];
    expect(node(at('takeover', 0, c), 'p1-1').x).toBe(old?.x);
    expect(node(at('takeover', 360, c), 'p1-1').x).toBe(own?.x);
    expect(node(at('takeover', 0, c), 'p0').x2).toBe(800);
    expect(node(at('takeover', 360, c), 'p0').x2).toBe(W);
    expect(at('takeover', 300, c).fromWords).toBe(1);
    expect(at('takeover', 600, c).fromWords).toBe(0);
    expect(at('takeover', 300, c).native?.name?.op).toBe(0);
    expect(at('takeover', 560, c).native?.name?.op).toBe(1);
  });

  it('takeover reveals cells the outgoing run does not have (cellReveal 140..480)', () => {
    const base = sampleLtBox29();
    const line = ctx.box.lines[0];
    if (!line) throw new Error('no name line');
    const from = { ...base, lines: [{ ...line, graphemes: line.graphemes.slice(0, 2) }] };
    const c = sampleLtContext29({ from });
    expect(node(at('takeover', 140, c), 'p1-4').opacity).toBe(0);
    expect(node(at('takeover', 480, c), 'p1-4').opacity).toBe(1);
  });

  it('still loop: shuttle opacity 0 / 0.2 / 0, path 0 / 1 / 0; reduced is the landed frame', () => {
    expect(node(at('still', 0), 'p2').opacity).toBe(0);
    expect(node(at('still', 2000), 'p2').opacity).toBeCloseTo(0.2, 12);
    expect(node(at('still', 6000), 'p2').x).toBe(W - 44);
    expect(node(at('still', 12000), 'p2').opacity).toBe(0);
    expect(node(at('still', 12000), 'p2').x).toBe(0);
    const reduced = sampleLtContext29({ reduced: true });
    expect(node(at('still', 3000, reduced), 'p2').opacity).toBe(1);
    expect(node(at('takeover', 100, reduced), 'p1-0').opacity).toBe(1);
    expect(at('takeover', 100, reduced).fromWords).toBe(0);
  });

  it('calm: ornament opacity capped at 0.1, landed on the calm lengths, loop period 24000', () => {
    const calm = sampleLtContext29({ movement: 'calm' });
    const f = at('in', 250, calm);
    for (const n of f.nodes ?? []) expect(n.opacity ?? 0).toBeLessThanOrEqual(0.1);
    expect(f.native?.name?.op).toBe(1);
    expect(node(f, 'p0').x2).toBe(W);
    expect(node(at('out', 180, calm), 'p1-0').height).toBe(0);
    expect(node(at('still', 12000, calm), 'p2').x).toBe(W - 44);
    expect(node(at('still', 24000, calm), 'p2').x).toBe(0);
  });
});
