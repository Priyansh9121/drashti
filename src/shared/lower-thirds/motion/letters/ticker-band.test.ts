import { describe, expect, it } from 'vitest';
import { ltMotion29, ltSample29, type LtBox29, type LtNodeFrame29 } from '../kit/contract';
import { ltMotionProblems29, sampleLtBox29, sampleLtContext29 } from '../kit/conformance';
import { LNB_LOOP_OPACITY_MAX } from '../kit/lnb-kit';
import {
  TICKER_BAND_LOOP_KEYS,
  TICKER_BAND_MOTION as motion,
  TICKER_BAND_OUT_KEYS,
  TICKER_BAND_TAKEOVER_KEYS,
  tickerBandDots,
  tickerBandMorph,
  tickerBandOutGeometry,
  tickerBandRect,
} from './ticker-band';

const ctx = sampleLtContext29();
const node = (nodes: readonly LtNodeFrame29[] | undefined, id: string) => nodes?.find((n) => n.id === id);

describe('ticker-band lifecycle (roleBandToSeam / roleBandContourMorph / dottedBandPath)', () => {
  it('conforms to the contract and is registered under its reviewed id', () => {
    expect(ltMotionProblems29(motion)).toEqual([]);
    expect(ltMotionProblems29(motion, sampleLtContext29({ movement: 'calm' }))).toEqual([]);
    const oneLine = { ...sampleLtBox29(), lines: sampleLtBox29().lines.slice(0, 1) };
    expect(ltMotionProblems29(motion, sampleLtContext29({ box: oneLine }))).toEqual([]);
    expect(ltMotion29('ticker-band')).toBe(motion);
    expect(motion.owns).toEqual(['out', 'still', 'takeover']);
    expect([motion.inMs, motion.outMs, motion.takeoverMs, motion.loopMs]).toEqual([900, 420, 600, 12000]);
  });

  it('samples the JSON keys exactly at each key', () => {
    expect([0, 189, 420].map((ms) => ltSample29(TICKER_BAND_OUT_KEYS, ms))).toEqual([0, 0.8, 1]);
    expect([0, 270, 600].map((ms) => ltSample29(TICKER_BAND_TAKEOVER_KEYS, ms))).toEqual([0, 0.78, 1]);
    expect([0, 6000, 12000].map((ms) => ltSample29(TICKER_BAND_LOOP_KEYS, ms))).toEqual([0, 1, 0]);
  });

  it('draws the native role band geometry (0.25em / 0.08em padding, 0.07em radius)', () => {
    // Role line 48,128 360x56 -> em 44.8.
    const band = tickerBandRect(ctx.box);
    expect(band.x).toBeCloseTo(48 - 11.2, 9);
    expect(band.y).toBeCloseTo(128 - 3.584, 9);
    expect(band.width).toBeCloseTo(360 + 22.4, 9);
    expect(band.height).toBeCloseTo(56 + 7.168, 9);
    expect(band.rx).toBeCloseTo(3.136, 9);
  });

  it('out: the role fades, the opaque band narrows into its lower seam, the name holds until it is complete', () => {
    const band = tickerBandRect(ctx.box);
    const start = motion.frame('out', 0, ctx);
    expect(node(start.nodes, 'p0')).toMatchObject({ y: band.y, height: band.height, opacity: 1 });
    expect(start.native?.role).toMatchObject({ op: 1, bar: true });
    expect(start.native?.name?.op).toBe(1);

    const mid = motion.frame('out', 189, ctx);
    expect(node(mid.nodes, 'p0')).toEqual({ id: 'p0', ...tickerBandOutGeometry(ctx.box, 0.8).band });
    expect(node(mid.nodes, 'p0')?.height).toBe(3);
    expect(node(mid.nodes, 'p0')?.y).toBeCloseTo(band.y + band.height - 3, 9);
    expect(node(mid.nodes, 'p0')?.opacity).toBe(1);
    expect(mid.native?.role?.op).toBe(0);
    expect(mid.native?.name?.op).toBe(1);
    expect(mid.native?.panel?.op).toBe(1);

    const end = motion.frame('out', 420, ctx);
    expect(node(end.nodes, 'p0')).toMatchObject({ height: 3, opacity: 0 });
    expect(end.native?.name?.op).toBe(0);
    expect(end.native?.panel?.op).toBe(0);
  });

  it('takeover: the opaque band changes from the outgoing role contour to the incoming one', () => {
    const from: LtBox29 = {
      ...sampleLtBox29(),
      lines: sampleLtBox29().lines.map((l, i) =>
        i === 1 ? { ...l, rect: { ...l.rect, width: 200, y: 120, height: 48 } } : l,
      ),
    };
    const take = { ...ctx, from };
    const a = tickerBandRect(from);
    const b = tickerBandRect(ctx.box);
    // The band's share of the outgoing look (fromInk) goes with its contour, 1 -> 0.
    expect(node(motion.frame('takeover', 0, take).nodes, 'p0')).toEqual({
      id: 'p0',
      ...a,
      opacity: 1,
      fromInk: 1,
    });
    const mid = node(motion.frame('takeover', 270, take).nodes, 'p0');
    expect(mid).toEqual({ id: 'p0', ...tickerBandMorph(ctx.box, from, 0.78), opacity: 1, fromInk: 1 - 0.78 });
    expect(mid?.width).toBeCloseTo(a.width + (b.width - a.width) * 0.78, 9);
    const end = motion.frame('takeover', 600, take);
    expect(node(end.nodes, 'p0')).toEqual({ id: 'p0', ...b, opacity: 1, fromInk: 0 });
    expect(motion.frame('takeover', 0, take).fromWords).toBe(1);
    expect(motion.frame('takeover', 270, take).native?.role?.op).toBe(0);
    expect(motion.frame('takeover', 560, take).native?.role?.op).toBe(1);
    expect(end.fromWords).toBe(0);
    // No measured outgoing band: the band stays on this item's own contour, still in the outgoing look at first.
    expect(node(motion.frame('takeover', 0, ctx).nodes, 'p0')).toEqual({
      id: 'p0',
      ...b,
      opacity: 1,
      fromInk: 1,
    });
  });

  it('loop: a dim dotted path under the static role band travels and returns', () => {
    const band = tickerBandRect(ctx.box);
    const start = node(motion.frame('still', 0, ctx).nodes, 'p1');
    expect(start).toEqual({ id: 'p1', ...tickerBandDots(ctx.box, 0), opacity: LNB_LOOP_OPACITY_MAX });
    expect(start?.dashOffset).toBe(-0);
    expect(start?.y1 ?? 0).toBeGreaterThan(band.y + band.height);
    expect(start?.y1 ?? Infinity).toBeLessThanOrEqual(ctx.box.height);
    const peak = node(motion.frame('still', 6000, ctx).nodes, 'p1');
    expect(peak?.dashOffset).toBeCloseTo(-120 / ((start?.x2 ?? 0) - (start?.x1 ?? 0)), 9);
    expect(node(motion.frame('still', 12000, ctx).nodes, 'p1')?.dashOffset).toBe(-0);
    expect(motion.frame('still', 6000, ctx).native?.role).toMatchObject({ op: 1 });
  });

  it('calm and reduced: crossfade over an opaque band, slower loop, no loop and a cut when reduced', () => {
    const calm = sampleLtContext29({ movement: 'calm' });
    expect(node(motion.frame('takeover', 100, calm).nodes, 'p0')).toMatchObject({ opacity: 1 });
    expect(motion.frame('takeover', 250, calm).fromWords).toBe(0);
    expect(node(motion.frame('still', 12000, calm).nodes, 'p1')?.dashOffset).toBeLessThan(0);
    expect(motion.frame('out', 180, calm).native?.role?.op).toBe(0);
    const reduced = sampleLtContext29({ reduced: true });
    expect(motion.frame('takeover', 0, reduced).fromWords).toBe(0);
    expect(node(motion.frame('still', 6000, reduced).nodes, 'p1')?.opacity).toBe(0);
  });
});
