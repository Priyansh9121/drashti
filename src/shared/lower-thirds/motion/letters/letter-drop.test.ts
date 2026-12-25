import { describe, expect, it } from 'vitest';
import { ltEase29 } from '../kit/contract';
import { ltMotionProblems29 } from '../kit/conformance';
import { letterDrop29 as m } from './letter-drop';
import { ctxOf, node, outgoingBox } from '../kit/rw3a-test-kit';

const f = (phase: 'in' | 'out' | 'still' | 'takeover', ms: number, more = {}) =>
  m.frame(phase, ms, ctxOf(more));
const H = 208;

describe('letter-drop (LtMotion29)', () => {
  it('conforms to the contract', () => {
    expect(ltMotionProblems29(m)).toEqual([]);
    expect(ltMotionProblems29(m, ctxOf({ movement: 'calm' }))).toEqual([]);
    expect(ltMotionProblems29(m, ctxOf({ reduced: true }))).toEqual([]);
    expect(m.sha256).toBe('3f194a1aa1fb49bb7ae7c253474acaf59f9c20de7d758db6ab9a79acbf142298');
  });

  it('builds one dot, cell and edge per whole grapheme of the name (5 in the sample) and one role line', () => {
    const ids = m.scene(ctxOf()).map((n) => n.id);
    for (const part of ['p0', 'p1', 'p1-edge'])
      expect(ids.filter((i) => i.startsWith(`${part}-`) && /\d$/u.test(i)).length).toBeGreaterThanOrEqual(5);
    expect(ids.filter((i) => /^p0-\d+$/u.test(i))).toHaveLength(5);
    expect(ids).toContain('p2');
  });

  it('in: start / mid / end against the JSON keyframes', () => {
    const a = f('in', 0);
    expect(node(a, 'p0-0').opacity).toBe(0);
    expect(node(a, 'p1-0').opacity).toBe(0);
    expect(node(a, 'p2').dashOffset).toBe(1);
    // the role line sits on the role's bottom edge (128 + 56), never across the glyphs
    expect(node(f('in', 700), 'p2').y1).toBe(184);
    expect(a.native?.name?.op).toBe(0);
    expect(f('in', 180).native?.name?.op).toBe(0);
    expect(node(f('in', 180), 'p0-0').opacity).toBe(1);
    expect(node(f('in', 500), 'p0-0').opacity).toBe(0);
    const mid = node(f('in', 330), 'p0-0').opacity ?? Number.NaN;
    expect(mid).toBeCloseTo(1 - ltEase29(150 / 320), 12);
    // dotToCell 0 at 80 is the dot, 1 at 500 is the cell: height of the cell = the measured grapheme height (92)
    const d = node(f('in', 80), 'p1-0');
    expect(d.opacity).toBe(0);
    const c = node(f('in', 500), 'p1-0');
    expect(c.opacity).toBe(1);
    expect(c.height).toBeCloseTo(92, 9);
    expect(c.y).toBeCloseTo(24, 9);
    const half = node(f('in', 290), 'p1-0');
    expect(half.height).toBeCloseTo(2 * 0.01 * H + (92 - 2 * 0.01 * H) * ltEase29(0.5), 9);
    expect(node(f('in', 260), 'p2').dashOffset).toBe(1);
    expect(node(f('in', 500), 'p2').dashOffset).toBe(0);
    expect(node(f('in', 380), 'p2').dashOffset).toBeCloseTo(1 - ltEase29(0.5), 12);
    expect(f('in', 500).native?.name?.op).toBe(1);
    expect(f('in', 560).native?.role?.op).toBe(1);
    expect(f('in', 700).native?.name?.op).toBe(1);
  });

  it('out: cells round back into discs, discs fade, words fade without travel', () => {
    const a = f('out', 0);
    expect(a.native?.name?.op).toBe(1);
    expect(node(a, 'p1-0').height).toBeCloseTo(92, 9);
    expect(node(f('out', 40), 'p1-0').height).toBeCloseTo(92, 9);
    expect(node(f('out', 280), 'p1-0').opacity).toBe(0);
    expect(node(f('out', 160), 'p0-0').opacity).toBe(1);
    expect(node(f('out', 420), 'p0-0').opacity).toBe(0);
    expect(f('out', 140).native?.name?.op).toBe(0);
    expect(f('out', 160).native?.role?.op).toBe(0);
    const mid = node(f('out', 160), 'p1-0').height ?? Number.NaN;
    expect(mid).toBeLessThan(92);
    expect(mid).toBeGreaterThan(0.02 * H);
  });

  it('takeover: cell contours morph onto the incoming graphemes without moving the words', () => {
    const from = outgoingBox();
    const start = f('takeover', 0, { from });
    expect(start.fromWords).toBe(1);
    expect(start.native?.name?.op).toBe(0);
    // the first outgoing grapheme starts 40px right of the incoming one
    const own = node(f('takeover', 360, { from }), 'p1-0').x;
    expect(node(start, 'p1-0').x).toBeCloseTo((own ?? 0) + 40, 9);
    expect(own).toBeCloseTo(node(f('in', 700), 'p1-0').x ?? 0, 9);
    expect(node(f('takeover', 40, { from }), 'p1-0').opacity).toBe(0);
    expect(node(f('takeover', 300, { from }), 'p1-0').opacity).toBe(1);
    expect(f('takeover', 300, { from }).fromWords).toBe(1);
    expect(f('takeover', 600, { from }).fromWords).toBe(0);
    expect(f('takeover', 560, { from }).native?.name?.op).toBe(1);
    expect(node(f('takeover', 0), 'p1-0').x).toBeCloseTo(own ?? 0, 9);
  });

  it('still: a soft highlight relays along the cell edges and returns to the first frame', () => {
    const a = f('still', 0);
    expect(node(a, 'p1-edge-0').opacity).toBe(0);
    expect(JSON.stringify(f('still', 12000))).toBe(JSON.stringify(a));
    const peak = Math.max(
      ...[2000, 3000, 4000, 5000].flatMap((ms) =>
        [0, 1, 2, 3, 4].map((i) => node(f('still', ms), `p1-edge-${i}`).opacity ?? 0),
      ),
    );
    expect(peak).toBeGreaterThan(0);
    expect(peak).toBeLessThanOrEqual(0.18);
    expect(node(f('still', 0), 'p1-0').opacity).toBe(1);
    expect(node(f('still', 0), 'p0-0').opacity).toBe(0);
  });

  it('calm: 250/180, ornament at most 0.1; reduced: landed, no loop, takeover cut', () => {
    const calm = ctxOf({ movement: 'calm' });
    expect(m.frame('in', 250, calm).native?.name?.op).toBe(1);
    expect(m.frame('out', 180, calm).native?.name?.op).toBe(0);
    for (const p of ['in', 'still', 'takeover'] as const)
      for (const n of m.frame(p, 250, calm).nodes ?? []) expect(n.opacity ?? 0).toBeLessThanOrEqual(0.1);
    const red = ctxOf({ reduced: true });
    expect(m.frame('in', 0, red).native?.name?.op).toBe(1);
    expect(node(m.frame('in', 0, red), 'p2').dashOffset).toBe(0);
    expect(m.frame('takeover', 0, red).fromWords).toBe(0);
    expect(JSON.stringify(m.frame('still', 7000, red))).toBe(JSON.stringify(m.frame('still', 0, red)));
  });
});
