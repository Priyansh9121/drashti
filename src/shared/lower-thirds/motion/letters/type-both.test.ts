import { describe, expect, it } from 'vitest';
import { ltEase29 } from '../kit/contract';
import { ltMotionProblems29 } from '../kit/conformance';
import { ctxOf, node, outgoingBox } from '../kit/rw3a-test-kit';
import { typeBoth29 as m } from './type-both';

const f = (phase: 'in' | 'out' | 'still' | 'takeover', ms: number, more = {}) =>
  m.frame(phase, ms, ctxOf(more));
const W = 1100;
const H = 208;

describe('type-both (LtMotion29)', () => {
  it('conforms to the contract', () => {
    expect(ltMotionProblems29(m)).toEqual([]);
    expect(ltMotionProblems29(m, ctxOf({ movement: 'calm' }))).toEqual([]);
    expect(ltMotionProblems29(m, ctxOf({ reduced: true }))).toEqual([]);
    expect(m.sha256).toBe('061edbd2647c9b6140a6996af7d02c3de0d9143e8810cb8413d5e555a438b942');
  });

  it('maps the grounds onto their measured lines (x authored) and the depth onto the band', () => {
    const rest = Object.fromEntries(m.scene(ctxOf()).map((n) => [n.id, n.rest]));
    expect(rest['p0']).toMatchObject({ x: 0, y: 24, width: 0.92 * W, height: 92 });
    expect(rest['p1']).toMatchObject({ x: 0.08 * W, y: 128, width: 0.92 * W, height: 56 });
    expect(rest['p2']).toMatchObject({ x: 0.02 * W, y: 0.1 * H, width: 0.96 * W, height: 0.78 * H });
  });

  it('in: start / mid / end against the JSON keyframes', () => {
    const a = f('in', 0);
    expect(node(a, 'p0').opacity).toBe(0);
    expect(node(a, 'p1').opacity).toBe(0);
    expect(node(a, 'p2').opacity).toBe(0.3);
    expect(a.native?.name?.op).toBe(0);
    // pressProgress 0.7 at 130 (name) and 260 (role): the press opacity is the progress
    expect(node(f('in', 130), 'p0').opacity).toBeCloseTo(0.7, 12);
    expect(node(f('in', 260), 'p1').opacity).toBeCloseTo(0.7, 12);
    expect(node(f('in', 100), 'p1').opacity).toBe(0);
    expect(node(f('in', 280), 'p0').opacity).toBe(1);
    expect(node(f('in', 420), 'p1').opacity).toBe(1);
    expect(node(f('in', 205), 'p0').opacity).toBeCloseTo(0.7 + 0.3 * ltEase29(0.5), 12);
    expect(node(f('in', 420), 'p2').opacity).toBe(0.08);
    expect(node(f('in', 210), 'p2').opacity).toBeCloseTo(0.3 + (0.08 - 0.3) * ltEase29(0.5), 12);
    expect(f('in', 240).native?.name?.op).toBe(0);
    expect(f('in', 500).native?.name?.op).toBe(1);
    expect(f('in', 300).native?.role?.op).toBe(0);
    expect(f('in', 560).native?.role?.op).toBe(1);
    const end = f('in', 700);
    expect(node(end, 'p0').transform).toBe('translate(0px, 0px) scale(1)');
    expect(node(end, 'p0').clipPath).toBe('inset(0 0 0 0%)');
  });

  it('out: depth separates diagonally, grounds erase as blocks, words fade without travel', () => {
    const a = f('out', 0);
    expect(a.native?.name?.op).toBe(1);
    expect(node(a, 'p2').transform).toBe('translate(0px, 0px)');
    expect(node(a, 'p0').clipPath).toBe('inset(0 0 0 0%)');
    expect(node(f('out', 280), 'p2').transform).toBe('translate(12px, 8px)');
    expect(node(f('out', 420), 'p2').transform).toBe('translate(12px, 8px)');
    expect(node(f('out', 100), 'p0').clipPath).toBe('inset(0 0 0 0%)');
    expect(node(f('out', 420), 'p0').clipPath).toBe('inset(0 0 0 100%)');
    expect(node(f('out', 420), 'p1').clipPath).toBe('inset(0 0 0 100%)');
    expect(node(f('out', 140), 'p2').transform).toBe(
      `translate(${12 * ltEase29(140 / 280)}px, ${8 * ltEase29(140 / 280)}px)`,
    );
    expect(f('out', 140).native?.name?.op).toBe(0);
    expect(f('out', 160).native?.role?.op).toBe(0);
  });

  it('takeover: the depth face morphs to the new bounds, the new grounds are impressed, then the words exchange', () => {
    const from = outgoingBox();
    const s = f('takeover', 0, { from });
    expect(node(s, 'p2').x).toBeCloseTo(0.02 * W, 9);
    expect(node(s, 'p0').opacity).toBe(0);
    const wider = { ...from, width: 1000, height: 200 };
    const w0 = f('takeover', 0, { from: wider });
    expect(node(w0, 'p2').x).toBeCloseTo(0.02 * 1000, 9);
    expect(node(w0, 'p2').width).toBeCloseTo(0.96 * 1000, 9);
    const w1 = f('takeover', 280, { from: wider });
    expect(node(w1, 'p2').x).toBeCloseTo(0.02 * W, 9);
    expect(node(w1, 'p2').height).toBeCloseTo(0.78 * H, 9);
    expect(node(f('takeover', 60, { from }), 'p0').opacity).toBe(0);
    expect(node(f('takeover', 340, { from }), 'p0').opacity).toBe(1);
    expect(node(f('takeover', 340, { from }), 'p1').opacity).toBe(1);
    expect(f('takeover', 300, { from }).fromWords).toBe(1);
    expect(f('takeover', 300, { from }).native?.name?.op).toBe(0);
    expect(f('takeover', 600, { from }).fromWords).toBe(0);
    expect(f('takeover', 560, { from }).native?.name?.op).toBe(1);
  });

  it('still: a dim reflection runs along the depth edge and returns to the first frame', () => {
    const a = f('still', 0);
    expect(node(a, 'p2-edge').opacity).toBe(0);
    expect(node(a, 'p2').opacity).toBe(0.08);
    expect(JSON.stringify(f('still', 12000))).toBe(JSON.stringify(a));
    const mid = node(f('still', 3000), 'p2-edge').opacity ?? Number.NaN;
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThanOrEqual(0.16);
  });

  it('calm: 250/180, ornament at most 0.1; reduced: landed, no loop, takeover cut', () => {
    const calm = ctxOf({ movement: 'calm' });
    expect(m.frame('in', 250, calm).native?.name?.op).toBe(1);
    expect(m.frame('out', 180, calm).native?.name?.op).toBe(0);
    for (const p of ['in', 'still', 'takeover'] as const)
      for (const n of m.frame(p, 250, calm).nodes ?? []) expect(n.opacity ?? 0).toBeLessThanOrEqual(0.1);
    const red = ctxOf({ reduced: true });
    expect(m.frame('in', 0, red).native?.name?.op).toBe(1);
    expect(node(m.frame('in', 0, red), 'p0').opacity).toBe(1);
    expect(m.frame('takeover', 0, red).fromWords).toBe(0);
    expect(JSON.stringify(m.frame('still', 7000, red))).toBe(JSON.stringify(m.frame('still', 0, red)));
  });
});
