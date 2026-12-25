import { describe, expect, it } from 'vitest';
import { ltMotion29, ltSample29, type LtBox29, type LtNodeFrame29 } from '../kit/contract';
import { ltMotionProblems29, sampleLtBox29, sampleLtContext29 } from '../kit/conformance';
import {
  LETTER_SPREAD_GUIDE_OPACITY,
  LETTER_SPREAD_LOOP_KEYS,
  LETTER_SPREAD_MOTION as motion,
  LETTER_SPREAD_OUT_KEYS,
  LETTER_SPREAD_TAKEOVER_KEYS,
  letterSpreadGuides,
  letterSpreadOutGeometry,
  letterSpreadPoint,
} from './letter-spread';
import { LNB_LOOP_OPACITY_MAX } from '../kit/lnb-kit';

const ctx = sampleLtContext29();
const node = (nodes: readonly LtNodeFrame29[] | undefined, id: string) => nodes?.find((n) => n.id === id);

describe('letter-spread lifecycle (connectorShorten / textExtentConnectorMorph / extentGuideTravel)', () => {
  it('conforms to the contract and is registered under its reviewed id', () => {
    expect(ltMotionProblems29(motion)).toEqual([]);
    expect(ltMotionProblems29(motion, sampleLtContext29({ movement: 'calm' }))).toEqual([]);
    expect(ltMotion29('letter-spread')).toBe(motion);
    expect(motion.owns).toEqual(['out', 'still', 'takeover']);
    expect([motion.inMs, motion.outMs, motion.takeoverMs, motion.loopMs]).toEqual([900, 420, 600, 12000]);
  });

  it('samples the JSON keys exactly at each key', () => {
    expect([0, 189, 420].map((ms) => ltSample29(LETTER_SPREAD_OUT_KEYS, ms))).toEqual([0, 0.74, 1]);
    expect([0, 270, 600].map((ms) => ltSample29(LETTER_SPREAD_TAKEOVER_KEYS, ms))).toEqual([0, 0.8, 1]);
    expect([0, 6000, 12000].map((ms) => ltSample29(LETTER_SPREAD_LOOP_KEYS, ms))).toEqual([0, 1, 0]);
  });

  it('out: the ground contracts to the text extent and the connectors shorten to their nodes', () => {
    const g = letterSpreadGuides(ctx.box);
    const start = motion.frame('out', 0, ctx);
    expect(start.native?.panel).toEqual({ op: 1, cl: letterSpreadOutGeometry(ctx.box, 0).clip });
    expect(start.native?.panel?.cl).toBe('inset(0 0.000% 0 0.000%)');
    expect(node(start.nodes, 'p0-0-l')).toMatchObject({ x1: g[0]?.outerL, x2: g[0]?.innerL });
    expect(start.native?.name?.op).toBe(1);

    const mid = motion.frame('out', 189, ctx);
    const geometry = letterSpreadOutGeometry(ctx.box, 0.74);
    expect(geometry.contract).toBe(1);
    expect(mid.native?.panel).toEqual({ op: 1, cl: geometry.clip });
    // Contracted to the union extent: left 38 of 1100, right 1100 - 478.
    expect(geometry.clip).toBe('inset(0 56.545% 0 3.455%)');
    expect(node(mid.nodes, 'p0-0-l')?.x1).toBeCloseTo(g[0]?.innerL ?? NaN, 9);
    expect(node(mid.nodes, 'p0-1-r')?.x2).toBeCloseTo(g[1]?.innerR ?? NaN, 9);
    expect(mid.native?.name?.op).toBe(0);
    expect(mid.native?.role?.op).toBe(0);

    const end = motion.frame('out', 420, ctx);
    expect(end.native?.panel?.op).toBe(0);
    expect(node(end.nodes, 'p1-0-l')?.opacity).toBe(0);
    expect(end.native?.name?.op).toBe(0);
  });

  it('takeover: the guides remap from the outgoing text extents to the incoming ones; words crossfade', () => {
    const from: LtBox29 = {
      ...sampleLtBox29(),
      width: 900,
      lines: sampleLtBox29().lines.map((l) => ({ ...l, rect: { ...l.rect, width: l.rect.width - 100 } })),
    };
    const take = { ...ctx, from };
    const a = letterSpreadGuides(from);
    const b = letterSpreadGuides(ctx.box);
    const start = motion.frame('takeover', 0, take);
    expect(node(start.nodes, 'p1-0-r')?.cx).toBe(a[0]?.innerR);
    expect(node(start.nodes, 'p0-0-r')?.x2).toBe(a[0]?.outerR);
    expect(start.fromWords).toBe(1);
    expect(start.native?.name?.op).toBe(0);
    const mid = motion.frame('takeover', 270, take);
    const at = (x: number, y: number) => x + (y - x) * 0.8;
    expect(node(mid.nodes, 'p1-0-r')?.cx).toBeCloseTo(at(a[0]?.innerR ?? 0, b[0]?.innerR ?? 0), 9);
    expect(node(mid.nodes, 'p1-1-r')?.cx).toBeCloseTo(at(a[1]?.innerR ?? 0, b[1]?.innerR ?? 0), 9);
    expect(mid.fromWords).toBeCloseTo(
      ltSample29(
        [
          { atMs: 300, value: 1 },
          { atMs: 600, value: 0 },
        ],
        270,
      ),
      9,
    );
    expect(motion.frame('takeover', 300, take).fromWords).toBe(1);
    expect(motion.frame('takeover', 560, take).native?.name?.op).toBe(1);
    const end = motion.frame('takeover', 600, take);
    expect(node(end.nodes, 'p1-0-r')?.cx).toBe(b[0]?.innerR);
    expect(end.fromWords).toBe(0);
    expect(end.native?.role?.op).toBe(1);
    // Without a measured outgoing band the guides morph from this item's own geometry.
    expect(node(motion.frame('takeover', 0, ctx).nodes, 'p1-0-r')?.cx).toBe(b[0]?.innerR);
  });

  it('loop: a fine point travels between the edge and extent nodes, never inside the word bounds', () => {
    const g = letterSpreadGuides(ctx.box)[0];
    if (!g) throw new Error('no guide');
    expect(node(motion.frame('still', 0, ctx).nodes, 'p2')).toEqual({
      id: 'p2',
      ...letterSpreadPoint(g, 0),
    });
    expect(letterSpreadPoint(g, 0)).toMatchObject({ cx: g.outerL, opacity: 0 });
    expect(node(motion.frame('still', 6000, ctx).nodes, 'p2')).toMatchObject({ cx: g.outerR, opacity: 0 });
    expect(node(motion.frame('still', 12000, ctx).nodes, 'p2')).toMatchObject({ cx: g.outerL, opacity: 0 });
    const name = ctx.box.lines[0]?.rect;
    if (!name) throw new Error('no name');
    for (let ms = 0; ms < 12000; ms += 250) {
      const p = node(motion.frame('still', ms, ctx).nodes, 'p2');
      const inside = (p?.cx ?? 0) > name.x && (p?.cx ?? 0) < name.x + name.width;
      expect(inside && (p?.opacity ?? 0) > 0).toBe(false);
      expect(p?.opacity ?? 0).toBeLessThanOrEqual(LNB_LOOP_OPACITY_MAX);
    }
    expect(node(motion.frame('still', 0, ctx).nodes, 'p0-0-l')?.opacity).toBe(LETTER_SPREAD_GUIDE_OPACITY);
  });

  it('calm and reduced: crossfade takeover, slower loop, no loop and a cut when reduced', () => {
    const calm = sampleLtContext29({ movement: 'calm' });
    expect(motion.frame('takeover', 125, calm).fromWords).toBeCloseTo(
      ltSample29(
        [
          { atMs: 0, value: 1 },
          { atMs: 250, value: 0 },
        ],
        125,
      ),
      9,
    );
    expect(motion.frame('takeover', 250, calm).native?.name?.op).toBe(1);
    expect(node(motion.frame('still', 12000, calm).nodes, 'p2')?.cx).toBe(
      letterSpreadGuides(calm.box)[0]?.outerR,
    );
    expect(motion.frame('out', 180, calm).native?.panel?.op).toBe(0);
    const reduced = sampleLtContext29({ reduced: true });
    expect(motion.frame('takeover', 0, reduced).fromWords).toBe(0);
    expect(motion.frame('takeover', 0, reduced).native?.name?.op).toBe(1);
    expect(node(motion.frame('still', 3000, reduced).nodes, 'p2')?.opacity).toBe(0);
  });
});
