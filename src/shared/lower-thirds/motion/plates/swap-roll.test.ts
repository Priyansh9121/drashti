import { describe, expect, it } from 'vitest';
import { reviewedLowerThird } from '../../lower-third';
import { ltMotion29, type LtMotionFrame29, type LtNodeFrame29 } from '../kit/contract';
import { ltMotionProblems29, sampleLtBox29, sampleLtContext29 } from '../kit/conformance';
import {
  SWAP_ROLL_LEAF_SHADE_MAX,
  SWAP_ROLL_MOTION,
  swapRollLeaf,
  swapRollSeamClose,
  swapRollSeamY,
  swapRollValue,
} from './swap-roll';

const ctx = sampleLtContext29();
const node = (frame: LtMotionFrame29, id: string): LtNodeFrame29 => {
  const found = frame.nodes?.find((n) => n.id === id);
  if (!found) throw new Error(`no node ${id}`);
  return found;
};

describe('swap-roll lifecycle (LtMotion29)', () => {
  it('conforms to the contract, registered once with the JSON lengths', () => {
    expect(ltMotionProblems29(SWAP_ROLL_MOTION)).toEqual([]);
    expect(ltMotionProblems29(SWAP_ROLL_MOTION, sampleLtContext29({ movement: 'calm' }))).toEqual([]);
    expect(ltMotion29('swap-roll')).toBe(SWAP_ROLL_MOTION);
    expect(SWAP_ROLL_MOTION.sha256).toBe('20ffed19dca357109cfbdce1754394b2fa23939dbb0996919c55151e6d1b5d6e');
    expect(SWAP_ROLL_MOTION.owns).toEqual(['out', 'still', 'takeover']);
    expect(SWAP_ROLL_MOTION.inMs).toBe(reviewedLowerThird('swap-roll')?.inMs);
    expect([SWAP_ROLL_MOTION.outMs, SWAP_ROLL_MOTION.takeoverMs, SWAP_ROLL_MOTION.loopMs]).toEqual([
      420, 600, 12000,
    ]);
  });

  it('out viewportSeamClose: 0 / 0.8 / 1 at 0 / 189 / 420 ms; edges travel into the seam, ground closes on it', () => {
    expect([0, 189, 420].map((ms) => swapRollValue('out', ms, ctx))).toEqual([0, 0.8, 1]);
    const box = sampleLtBox29();
    const seam = swapRollSeamY(box);
    expect(seam).toBe(122);
    const start = SWAP_ROLL_MOTION.frame('out', 0, ctx);
    expect(node(start, 'edge-up')).toMatchObject({ opacity: 1, y: 0 });
    expect(node(start, 'edge-down')).toMatchObject({ opacity: 1, y: 206 });
    expect(start.native?.panel).toMatchObject({ op: 1, sy: 1 });
    expect(start.native?.name?.op).toBe(1);
    const mid = SWAP_ROLL_MOTION.frame('out', 189, ctx);
    const g = swapRollSeamClose(box, 0.8);
    expect(g.close).toBe(1);
    expect(node(mid, 'edge-up').y).toBeCloseTo(seam - 1, 9);
    expect(node(mid, 'edge-down').y).toBeCloseTo(seam - 1, 9);
    expect(mid.native?.panel?.sy).toBe(0);
    expect(mid.native?.panel?.org).toBe(`50% ${String(Math.round((100 * seam * 100) / 208) / 100)}%`);
    expect(mid.native?.name?.op).toBe(0);
    const end = SWAP_ROLL_MOTION.frame('out', 420, ctx);
    expect(node(end, 'edge-up').opacity).toBe(0);
    expect(node(end, 'edge-down').opacity).toBe(0);
    expect(end.native?.role?.op).toBe(0);
  });

  it('takeover blankFrontExchange: 0 / 0.78 / 1 at 0 / 270 / 600 ms; leaves turn about the seam, words crossfade', () => {
    expect([0, 270, 600].map((ms) => swapRollValue('takeover', ms, ctx))).toEqual([0, 0.78, 1]);
    const box = sampleLtBox29();
    const seam = swapRollSeamY(box);
    const start = SWAP_ROLL_MOTION.frame('takeover', 0, ctx);
    // Incoming leaves start edge-on (no area) on the seam; the outgoing leaves are flat (no shade).
    expect(node(start, 'leaf-in-up').points).toBe(swapRollLeaf(1100, seam, seam, -1, Math.PI / 2, 1).points);
    expect(swapRollLeaf(1100, seam, seam, -1, Math.PI / 2, 1).farY).toBeCloseTo(seam, 9);
    expect(node(start, 'leaf-out-up').opacity).toBe(0);
    expect(node(start, 'front-up').opacity).toBeCloseTo(0, 12);
    expect(start.fromWords).toBe(1);
    expect(start.native?.name?.op).toBe(0);
    const mid = SWAP_ROLL_MOTION.frame('takeover', 270, ctx);
    const up = (Math.PI / 2) * (1 - 0.78);
    expect(node(mid, 'leaf-in-up').points).toBe(swapRollLeaf(1100, seam, seam, -1, up, 1).points);
    expect(node(mid, 'leaf-in-up').opacity).toBeCloseTo(SWAP_ROLL_LEAF_SHADE_MAX * Math.sin(up), 12);
    expect(node(mid, 'front-up').y1).toBeLessThan(seam);
    expect(node(mid, 'front-down').y1).toBeGreaterThan(seam);
    const end = SWAP_ROLL_MOTION.frame('takeover', 600, ctx);
    // Flat: the incoming upper leaf spans band top to seam at full width, unshaded.
    expect(node(end, 'leaf-in-up').points).toBe('0,122 1100,122 1100,0 0,0');
    expect(node(end, 'leaf-in-up').opacity).toBe(0);
    expect(node(end, 'seam').opacity).toBeCloseTo(0, 12);
    expect(end.fromWords).toBe(0);
    expect(end.native?.name?.op).toBe(1);
    expect(SWAP_ROLL_MOTION.frame('takeover', 560, ctx).native?.role?.op).toBe(1);
  });

  it('takeover reads the outgoing geometry from ctx.from', () => {
    const from = { ...sampleLtBox29(), width: 800, height: 160, lines: [] };
    const a = SWAP_ROLL_MOTION.frame('takeover', 100, sampleLtContext29({ from }));
    const b = SWAP_ROLL_MOTION.frame('takeover', 100, ctx);
    expect(node(a, 'leaf-out-up').points).not.toBe(node(b, 'leaf-out-up').points);
    expect(node(a, 'from-ground')).toMatchObject({ width: 800, height: 160 });
  });

  it('still pairedSeamBreath: 0 / 1 / 0 at 0 / 6000 / 12000 ms, upper and lower highlights in opposite phase', () => {
    expect([0, 6000, 12000, 18000].map((ms) => swapRollValue('still', ms, ctx))).toEqual([0, 1, 0, 1]);
    const at = (ms: number) => SWAP_ROLL_MOTION.frame('still', ms, ctx);
    expect(node(at(0), 'hl-up').opacity).toBe(0);
    expect(node(at(0), 'hl-down').opacity).toBe(0.1);
    expect(node(at(6000), 'hl-up').opacity).toBe(0.1);
    expect(node(at(6000), 'hl-down').opacity).toBe(0);
    expect(node(at(12000), 'hl-up').opacity).toBe(0);
    expect(at(3000).native).toEqual({ panel: { op: 1 }, name: { op: 1 }, role: { op: 1 } });
  });

  it('calm: 24000 ms loop within 0.1, 250 ms crossfade takeover, out on the 180 ms calm length', () => {
    const calm = sampleLtContext29({ movement: 'calm' });
    expect(swapRollValue('still', 12000, calm)).toBe(1);
    const t = SWAP_ROLL_MOTION.frame('takeover', 250, calm);
    expect(t.fromWords).toBe(0);
    expect(t.native?.name?.op).toBe(1);
    expect(t.nodes?.every((n) => n.opacity === 0)).toBe(true);
    expect(swapRollValue('out', 180, calm)).toBe(1);
    expect(SWAP_ROLL_MOTION.frame('out', 180, calm).native?.panel?.sy).toBe(0);
  });

  it('reduced: landed still with no loop, takeover is a cut', () => {
    const reduced = sampleLtContext29({ reduced: true });
    const still = SWAP_ROLL_MOTION.frame('still', 6000, reduced);
    expect(still.nodes?.every((n) => n.opacity === 0)).toBe(true);
    const cut = SWAP_ROLL_MOTION.frame('takeover', 0, reduced);
    expect(cut.fromWords).toBe(0);
    expect(cut.native?.name?.op).toBe(1);
  });

  it('leaves the native entry alone', () => {
    expect(SWAP_ROLL_MOTION.frame('in', 100, ctx)).toEqual({});
    for (const n of SWAP_ROLL_MOTION.scene(ctx)) expect(n.rest.opacity).toBe(0);
  });
});
