import { describe, expect, it } from 'vitest';
import { reviewedLowerThird } from '../../lower-third';
import {
  CARD_LIFT_EDGE_PX1080,
  CARD_LIFT_FOOT_PX1080,
  CARD_LIFT_GROUND_RISE_PX1080,
  CARD_LIFT_LOOP_KEYS,
  CARD_LIFT_OUT_KEYS,
  CARD_LIFT_REFLECTION_SHARE,
  CARD_LIFT_TAKEOVER_KEYS,
  cardLift29,
} from './card-lift';
import { ltMotionProblems29, sampleLtBox29, sampleLtContext29 } from '../kit/conformance';
import { ltMotion29, type LtMotionFrame29, type LtNodeFrame29 } from '../kit/contract';
import { LND_LOOP_OPACITY_MAX } from '../kit/lifecycle-lnd';

const ctx = sampleLtContext29();
const node = (frame: LtMotionFrame29, id: string): LtNodeFrame29 => {
  const found = frame.nodes?.find((n) => n.id === id);
  if (!found) throw new Error(`no node ${id}`);
  return found;
};
const points = (p: string | undefined) =>
  (p ?? '').split(' ').map((xy) => xy.split(',').map(Number) as [number, number]);
const ys = (p: string | undefined) => points(p).map(([, y]) => y);
const xs = (p: string | undefined) => points(p).map(([x]) => x);
const words = (frame: LtMotionFrame29) => [frame.native?.name?.op, frame.native?.role?.op];

describe('card-lift (lifecycle, LtMotion29)', () => {
  it('conforms to the contract in bold, calm and reduced', () => {
    expect(ltMotion29('card-lift')).toBe(cardLift29);
    expect(ltMotionProblems29(cardLift29)).toEqual([]);
    expect(ltMotionProblems29(cardLift29, sampleLtContext29({ movement: 'calm' }))).toEqual([]);
    expect(ltMotionProblems29(cardLift29, sampleLtContext29({ reduced: true }))).toEqual([]);
    const from = { ...sampleLtBox29(), width: 760, height: 120 };
    expect(ltMotionProblems29(cardLift29, sampleLtContext29({ from }))).toEqual([]);
  });

  it('keeps the native entry and the authored lengths', () => {
    expect(cardLift29.owns).toEqual(['out', 'still', 'takeover']);
    expect(cardLift29.inMs).toBe(reviewedLowerThird('card-lift')?.inMs);
    expect([cardLift29.outMs, cardLift29.takeoverMs, cardLift29.loopMs]).toEqual([420, 600, 12000]);
    expect(CARD_LIFT_OUT_KEYS.map((k) => [k.atMs, k.value])).toEqual([
      [0, 0],
      [189, 0.76],
      [420, 1],
    ]);
    expect(CARD_LIFT_TAKEOVER_KEYS.map((k) => [k.atMs, k.value])).toEqual([
      [0, 0],
      [270, 0.8],
      [600, 1],
    ]);
    expect(CARD_LIFT_LOOP_KEYS.map((k) => [k.atMs, k.value])).toEqual([
      [0, 0],
      [6000, 1],
      [12000, 0],
    ]);
    for (const node of cardLift29.scene(ctx)) expect(node.rest.opacity).toBe(0);
  });

  it('out lowerEdgeFold: standing at 0, folded flat into the foot at 189 (0.76), foot dissolved at 420 (1)', () => {
    const start = cardLift29.frame('out', 0, ctx);
    expect(start.native?.panel?.rx ?? 0).toBe(0);
    expect(start.native?.panel?.op).toBe(1);
    expect(words(start)).toEqual([1, 1]);
    expect(node(start, 'ground-name').opacity).toBe(1);
    expect(Math.min(...ys(node(start, 'foot').points))).toBe(208);
    // The fold's accent starts exactly on the native 'under' accent (name bottom 116, 5px), which hands over.
    expect(ys(node(start, 'accent-fold').points)).toEqual([116, 116, 121, 121]);
    expect(start.native?.accent?.op).toBe(0);

    const mid = cardLift29.frame('out', 189, ctx);
    expect(mid.native?.panel?.rx).toBe(90);
    expect(mid.native?.panel?.org).toBe('50% 100%');
    expect(mid.native?.panel?.op).toBe(1);
    expect(words(mid)).toEqual([0, 0]);
    expect(Math.min(...ys(node(mid, 'foot').points))).toBeCloseTo(208 - CARD_LIFT_FOOT_PX1080, 6);
    expect(node(mid, 'foot').opacity).toBe(1);
    // Lying flat, the folded accent sits on the lower edge and has narrowed towards the centre (perspective).
    expect(ys(node(mid, 'accent-fold').points).every((y) => Math.abs(y - 208) < 1e-6)).toBe(true);
    const nx = xs(node(mid, 'accent-fold').points);
    expect(Math.min(...nx)).toBeGreaterThan(48);

    const end = cardLift29.frame('out', 420, ctx);
    expect(end.native?.panel?.op).toBe(0);
    expect(node(end, 'foot').opacity).toBe(0);
    expect(node(end, 'accent-fold').opacity).toBe(0);
    expect(words(end)).toEqual([0, 0]);
    // Never a reverse downward card travel, never a moving word.
    for (const ms of [0, 60, 189, 300, 420]) {
      const f = cardLift29.frame('out', ms, ctx);
      expect(f.native?.panel?.y ?? 0).toBe(0);
      expect([f.native?.name?.y ?? 0, f.native?.role?.y ?? 0, f.native?.name?.x ?? 0]).toEqual([0, 0, 0]);
    }
  });

  it('takeover elevationLineMorph: line from the outgoing width at 0, full at 270 (0.8), settled at 600 (1)', () => {
    const from = { ...sampleLtBox29(), width: 760, height: 120 };
    const tctx = sampleLtContext29({ from });
    const start = cardLift29.frame('takeover', 0, tctx);
    expect(node(start, 'elevation')).toMatchObject({
      opacity: 1,
      x: 0,
      width: 760,
      y: 208 - CARD_LIFT_EDGE_PX1080,
    });
    expect(start.native?.panel).toMatchObject({ op: 0, y: CARD_LIFT_GROUND_RISE_PX1080 });
    expect(start.fromWords).toBe(1);
    expect(words(start)).toEqual([0, 0]);

    const mid = cardLift29.frame('takeover', 270, tctx);
    expect(node(mid, 'elevation')).toMatchObject({ width: 1100, height: CARD_LIFT_EDGE_PX1080 });
    expect(mid.native?.panel?.op).toBe(1);
    expect(mid.native?.panel?.y).toBeCloseTo(CARD_LIFT_GROUND_RISE_PX1080 * 0.2, 9);

    // The JSON word crossfade: outgoing holds to 300 and clears at 600; incoming starts at 300 and is whole by 560.
    expect(cardLift29.frame('takeover', 300, tctx).fromWords).toBe(1);
    expect(words(cardLift29.frame('takeover', 300, tctx))).toEqual([0, 0]);
    expect(words(cardLift29.frame('takeover', 560, tctx))).toEqual([1, 1]);

    const end = cardLift29.frame('takeover', 600, tctx);
    expect(end.fromWords).toBe(0);
    expect(node(end, 'elevation')).toMatchObject({ opacity: 0, height: 0 });
    expect(end.native?.panel).toMatchObject({ op: 1, y: 0 });
    expect(end.native?.accent).toMatchObject({ op: 1, kind: 'under' });
    for (const ms of [0, 150, 300, 450, 600]) {
      const f = cardLift29.frame('takeover', ms, tctx);
      expect(f.native?.panel?.y ?? 0).toBeLessThanOrEqual(CARD_LIFT_GROUND_RISE_PX1080);
      expect([f.native?.name?.y ?? 0, f.native?.role?.y ?? 0]).toEqual([0, 0]);
    }
    // No outgoing band measured: the line morphs from this band's own width.
    expect(node(cardLift29.frame('takeover', 0, ctx), 'elevation').width).toBe(1100);
  });

  it('loop elevationEdgeHighlight: one dim reflection along the lower edge, start / far end / start', () => {
    const at = (ms: number, more = {}) =>
      node(cardLift29.frame('still', ms, sampleLtContext29(more)), 'reflection');
    const half = (CARD_LIFT_REFLECTION_SHARE * 1100) / 2;
    const centre = (p: string | undefined) => (Math.min(...xs(p)) + Math.max(...xs(p))) / 2;
    expect(centre(at(0).points)).toBeCloseTo(half + CARD_LIFT_EDGE_PX1080 / 2, 6);
    expect(centre(at(6000).points)).toBeCloseTo(1100 - half - CARD_LIFT_EDGE_PX1080 / 2, 6);
    expect(at(12000).points).toBe(at(0).points);
    for (const ms of [0, 3000, 6000, 9000]) {
      expect(at(ms).opacity).toBe(LND_LOOP_OPACITY_MAX);
      expect(Math.min(...ys(at(ms).points))).toBeCloseTo(208 - CARD_LIFT_EDGE_PX1080, 6);
    }
    // Calm: the same track over 24 s.
    expect(at(12000, { movement: 'calm' }).points).toBe(at(6000).points);
    // Reduced: no loop at all.
    expect(at(6000, { reduced: true }).opacity).toBe(0);
  });

  it('calm crossfades and reduced cuts', () => {
    const calm = sampleLtContext29({ movement: 'calm' });
    expect(cardLift29.frame('takeover', 125, calm).fromWords).toBe(1);
    expect(cardLift29.frame('takeover', 250, calm).fromWords).toBe(0);
    expect(words(cardLift29.frame('takeover', 240, calm))).toEqual([1, 1]);
    expect(cardLift29.frame('out', 180, calm).native?.panel?.op).toBe(0);
    expect(cardLift29.frame('out', 0, calm).native?.panel?.rx ?? 0).toBe(0);
    const reduced = sampleLtContext29({ reduced: true });
    expect(cardLift29.frame('takeover', 0, reduced).fromWords).toBe(0);
    expect(words(cardLift29.frame('takeover', 0, reduced))).toEqual([1, 1]);
    expect(words(cardLift29.frame('out', 0, reduced))).toEqual([0, 0]);
  });
});
