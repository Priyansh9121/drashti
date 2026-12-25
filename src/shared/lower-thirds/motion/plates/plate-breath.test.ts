import { describe, expect, it } from 'vitest';
import { reviewedLowerThird } from '../../lower-third';
import { ltMotion29, type LtMotionFrame29, type LtNodeFrame29 } from '../kit/contract';
import { ltMotionProblems29, sampleLtBox29, sampleLtContext29 } from '../kit/conformance';
import {
  PLATE_BREATH_MOTION,
  PLATE_BREATH_SWELL_PX1080,
  plateBreathContour,
  plateBreathRingPath,
  plateBreathValue,
} from './plate-breath';

const ctx = sampleLtContext29();
const node = (frame: LtMotionFrame29, id: string): LtNodeFrame29 => {
  const found = frame.nodes?.find((n) => n.id === id);
  if (!found) throw new Error(`no node ${id}`);
  return found;
};

describe('plate-breath lifecycle (LtMotion29)', () => {
  it('conforms to the contract, registered once with the JSON lengths', () => {
    expect(ltMotionProblems29(PLATE_BREATH_MOTION)).toEqual([]);
    expect(ltMotionProblems29(PLATE_BREATH_MOTION, sampleLtContext29({ movement: 'calm' }))).toEqual([]);
    expect(ltMotion29('plate-breath')).toBe(PLATE_BREATH_MOTION);
    expect(PLATE_BREATH_MOTION.sha256).toBe(
      '18ac8ce5ccf545db6535cc892610d5e60b4811eae16cd44b1e832de8b63b07de',
    );
    expect(PLATE_BREATH_MOTION.owns).toEqual(['out', 'still', 'takeover']);
    expect(PLATE_BREATH_MOTION.inMs).toBe(reviewedLowerThird('plate-breath')?.inMs);
    expect([PLATE_BREATH_MOTION.outMs, PLATE_BREATH_MOTION.takeoverMs, PLATE_BREATH_MOTION.loopMs]).toEqual([
      420, 600, 12000,
    ]);
  });

  it('out centreAccentRelease: 0 / 0.72 / 1 at 0 / 189 / 420 ms; accent draws to its centre, outer edge leads', () => {
    expect([0, 189, 420].map((ms) => plateBreathValue('out', ms, ctx))).toEqual([0, 0.72, 1]);
    const box = sampleLtBox29();
    const start = PLATE_BREATH_MOTION.frame('out', 0, ctx);
    expect(start.native?.accent).toEqual({ op: 1, kind: 'bar', sy: 1, org: '50% 50%' });
    expect(start.native?.panel?.op).toBe(1);
    expect(node(start, 'edge-ring')).toMatchObject({ opacity: 1, d: plateBreathRingPath(box, 0) });
    const mid = PLATE_BREATH_MOTION.frame('out', 189, ctx);
    expect(mid.native?.accent?.sy).toBeCloseTo(0.28, 12);
    expect(mid.native?.panel?.op).toBeCloseTo(0.28, 12);
    // The outer edge band fades ahead of the interior ground.
    expect(node(mid, 'edge-ring').opacity).toBeCloseTo(0.28 ** 2, 12);
    expect(node(mid, 'edge-ring').d).toBe(plateBreathRingPath(box, 24 * 0.72));
    expect(mid.native?.panel?.cl).toBe(
      'inset(calc(var(--lt29-pixel, 1px) * 17.28) calc(var(--lt29-pixel, 1px) * 17.28) calc(var(--lt29-pixel, 1px) * 17.28) 0)',
    );
    expect(mid.native?.name?.op).toBe(0);
    const end = PLATE_BREATH_MOTION.frame('out', 420, ctx);
    expect(end.native?.accent?.sy).toBe(0);
    expect(end.native?.panel?.op).toBe(0);
    expect(node(end, 'edge-ring').opacity).toBe(0);
  });

  it('takeover singleContourBreath: 0 / 0.76 / 1 at 0 / 270 / 600 ms; old bounds -> new with one shallow swell', () => {
    expect([0, 270, 600].map((ms) => plateBreathValue('takeover', ms, ctx))).toEqual([0, 0.76, 1]);
    const to = sampleLtBox29();
    const from = { ...to, width: 760, height: 150, lines: [] };
    const c = sampleLtContext29({ from });
    const start = PLATE_BREATH_MOTION.frame('takeover', 0, c);
    expect(node(start, 'contour')).toMatchObject({ opacity: 1, x: 0, y: 0, width: 760, height: 150 });
    expect(start.native?.panel?.op).toBe(0);
    expect(start.fromWords).toBe(1);
    const mid = PLATE_BREATH_MOTION.frame('takeover', 270, c);
    const g = plateBreathContour(from, to, 0.76, 1);
    expect(node(mid, 'contour')).toMatchObject({ x: g.x, width: g.width, height: g.height });
    expect(g.swell).toBeCloseTo(PLATE_BREATH_SWELL_PX1080 * Math.sin(Math.PI * 0.76), 12);
    expect(g.width).toBeCloseTo(760 + 0.76 * 340 + 2 * g.swell, 9);
    const last = PLATE_BREATH_MOTION.frame('takeover', 600, c);
    const flat = plateBreathContour(from, to, 1, 1);
    expect(flat.width).toBeCloseTo(1100, 9);
    expect(flat.height).toBeCloseTo(208, 9);
    expect(node(last, 'contour').opacity).toBe(0);
    expect(last.native?.panel?.op).toBe(1);
    expect(last.native?.name?.op).toBe(1);
    expect(last.fromWords).toBe(0);
  });

  it('still accentOpacitySwell: 0 / 1 / 0 at 0 / 6000 / 12000 ms; only the accent moves, within 0.1', () => {
    expect([0, 6000, 12000].map((ms) => plateBreathValue('still', ms, ctx))).toEqual([0, 1, 0]);
    const at = (ms: number) => PLATE_BREATH_MOTION.frame('still', ms, ctx);
    expect(at(0).native?.accent?.op).toBe(1);
    expect(at(6000).native?.accent?.op).toBeCloseTo(0.9, 12);
    expect(at(12000).native?.accent?.op).toBe(1);
    expect(at(6000).native?.panel).toEqual({ op: 1 });
    expect(at(6000).native?.name).toEqual({ op: 1 });
    expect(at(6000).nodes?.every((n) => n.opacity === 0)).toBe(true);
  });

  it('calm and reduced', () => {
    const calm = sampleLtContext29({ movement: 'calm' });
    expect(PLATE_BREATH_MOTION.frame('still', 12000, calm).native?.accent?.op).toBeCloseTo(0.9, 12);
    expect(PLATE_BREATH_MOTION.frame('takeover', 250, calm).fromWords).toBe(0);
    expect(PLATE_BREATH_MOTION.frame('out', 180, calm).native?.accent?.sy).toBe(0);
    const reduced = sampleLtContext29({ reduced: true });
    expect(PLATE_BREATH_MOTION.frame('still', 6000, reduced).native?.accent?.op).toBe(1);
    const cut = PLATE_BREATH_MOTION.frame('takeover', 0, reduced);
    expect(cut.fromWords).toBe(0);
    expect(cut.native?.panel?.op).toBe(1);
    expect(PLATE_BREATH_MOTION.frame('in', 10, ctx)).toEqual({});
  });
});
