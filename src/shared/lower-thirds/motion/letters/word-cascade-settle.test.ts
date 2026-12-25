import { describe, expect, it } from 'vitest';
import { ltEase29 } from '../kit/contract';
import { ltMotionProblems29 } from '../kit/conformance';
import { ctxOf, node, outgoingBox } from '../kit/rw3a-test-kit';
import { wordCascadeSettle29 as m } from './word-cascade-settle';

const f = (phase: 'in' | 'out' | 'still' | 'takeover', ms: number, more = {}) =>
  m.frame(phase, ms, ctxOf(more));

describe('word-cascade-settle (LtMotion29)', () => {
  it('conforms to the contract', () => {
    expect(ltMotionProblems29(m)).toEqual([]);
    expect(ltMotionProblems29(m, ctxOf({ movement: 'calm' }))).toEqual([]);
    expect(ltMotionProblems29(m, ctxOf({ reduced: true }))).toEqual([]);
    expect(m.sha256).toBe('07f29dfcd0875714c45c758e9a2a56ec3974439d31652a3ae37fe5d9c3841dba');
  });

  it('builds one connector and one cell per name word (2 words in the sample)', () => {
    const ids = m.scene(ctxOf()).map((n) => n.id);
    expect(ids.filter((i) => /^p1-\d+$/u.test(i))).toEqual(['p1-0', 'p1-1']);
    expect(ids.filter((i) => /^p2-\d+$/u.test(i))).toEqual(['p2-0', 'p2-1']);
  });

  it('puts each cell on its measured word and ends each connector at the cell top', () => {
    const rest = Object.fromEntries(m.scene(ctxOf()).map((n) => [n.id, n.rest]));
    expect(rest['p2-1']).toMatchObject({ y: 24, height: 92 });
    expect(rest['p1-0']).toMatchObject({ y2: 24 });
  });

  it('in: start / mid / end against the JSON keyframes', () => {
    const a = f('in', 0);
    expect(node(a, 'p0').transform).toBe('scaleX(0)');
    expect(node(a, 'p1-0').transform).toBe('scaleY(0)');
    expect(node(a, 'p2-0').transform).toBe('translate(0px, -12px)');
    expect(a.native?.name?.op).toBe(0);
    expect(a.native?.role?.op).toBe(0);
    const mid = f('in', 130);
    expect(node(mid, 'p0').transform).toBe(`scaleX(${ltEase29(130 / 180)})`);
    expect(node(f('in', 180), 'p0').transform).toBe('scaleX(1)');
    expect(node(f('in', 340), 'p1-1').transform).toBe('scaleY(1)');
    expect(node(f('in', 480), 'p2-1').transform).toBe('translate(0px, 0px)');
    const y = 12 * ltEase29(0.5);
    expect(node(f('in', 280), 'p2-0').transform).toBe(`translate(0px, ${-12 + y}px)`);
    expect(f('in', 240).native?.name?.op).toBe(0);
    expect(f('in', 300).native?.role?.op).toBe(0);
    const end = f('in', 700);
    expect(end.native?.name?.op).toBe(1);
    expect(end.native?.role?.op).toBe(1);
    expect(node(end, 'p0').opacity).toBe(1);
    expect(f('in', 500).native?.name?.op).toBe(1);
    expect(f('in', 560).native?.role?.op).toBe(1);
  });

  it('out: connectors detach, cells and rule fade, words fade without travel', () => {
    const a = f('out', 0);
    expect(a.native?.name?.op).toBe(1);
    expect(node(a, 'p1-0').dashArray).toBe('0.2 0');
    expect(node(a, 'p2-0').opacity).toBe(1);
    expect(f('out', 140).native?.name?.op).toBe(0);
    expect(f('out', 160).native?.role?.op).toBe(0);
    expect(node(f('out', 140), 'p2-0').opacity).toBe(1);
    expect(node(f('out', 220), 'p0').opacity).toBe(1);
    const e = f('out', 420);
    expect(node(e, 'p2-0').opacity).toBe(0);
    expect(node(e, 'p0').opacity).toBe(0);
    expect(node(f('out', 260), 'p1-0').dashArray).toBe('0.08 0.12');
    expect(node(f('out', 260), 'p1-0').transform).toBe('translate(0px, 6px)');
    const mid = node(f('out', 280), 'p2-0').opacity ?? Number.NaN;
    expect(mid).toBeCloseTo(1 - ltEase29(140 / 280), 12);
  });

  it('takeover: connector endpoints remap to the incoming word centres, then words crossfade', () => {
    const from = outgoingBox();
    const start = f('takeover', 0, { from });
    // outgoing first word centre = 48 + 125 + 40; own first word centre (padded) is the cell centre
    expect(node(start, 'p1-0').x1).toBe(213);
    expect(start.fromWords).toBe(1);
    expect(start.native?.name?.op).toBe(0);
    const own = node(f('takeover', 360, { from }), 'p1-0').x1;
    expect(own).toBe(node(f('in', 700), 'p1-0').x1);
    expect(node(f('takeover', 360, { from }), 'p1-1').x1).toBe(node(f('in', 700), 'p1-1').x1);
    expect(node(f('takeover', 80, { from }), 'p2-0').opacity).toBe(0);
    expect(node(f('takeover', 320, { from }), 'p2-0').opacity).toBe(1);
    expect(f('takeover', 300, { from }).fromWords).toBe(1);
    expect(f('takeover', 300, { from }).native?.name?.op).toBe(0);
    const end = f('takeover', 600, { from });
    expect(end.fromWords).toBe(0);
    expect(end.native?.name?.op).toBe(1);
    expect(f('takeover', 560, { from }).native?.name?.op).toBe(1);
    expect(node(f('takeover', 100), 'p1-0').x1).toBe(node(f('in', 700), 'p1-0').x1);
  });

  it('still: only a dim highlight runs and the loop returns to its first frame', () => {
    const a = f('still', 0);
    expect(node(a, 'p0-hl').opacity).toBe(0);
    expect(a.native?.name?.op).toBe(1);
    expect(JSON.stringify(f('still', 12000))).toBe(JSON.stringify(a));
    const mid = node(f('still', 3000), 'p1-hl-0').opacity ?? Number.NaN;
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThanOrEqual(0.18);
    expect(node(f('still', 6000), 'p0-hl').opacity).toBe(0);
  });

  it('calm: 250/180 word fades, ornament at most 0.1; reduced: landed, no loop, takeover is a cut', () => {
    const calm = ctxOf({ movement: 'calm' });
    expect(m.frame('in', 250, calm).native?.name?.op).toBe(1);
    expect(m.frame('in', 0, calm).native?.name?.op).toBe(0);
    expect(m.frame('out', 180, calm).native?.name?.op).toBe(0);
    for (const p of ['in', 'still', 'takeover'] as const)
      for (const n of m.frame(p, 250, calm).nodes ?? []) expect(n.opacity ?? 0).toBeLessThanOrEqual(0.1);
    const red = ctxOf({ reduced: true });
    expect(m.frame('in', 0, red).native?.name?.op).toBe(1);
    expect(node(m.frame('in', 0, red), 'p0').transform).toBe('scaleX(1)');
    expect(m.frame('takeover', 0, red).fromWords).toBe(0);
    expect(JSON.stringify(m.frame('still', 7000, red))).toBe(JSON.stringify(m.frame('still', 0, red)));
  });
});
