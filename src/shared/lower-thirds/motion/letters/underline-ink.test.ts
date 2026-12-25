import { describe, expect, it } from 'vitest';
import { vectorOrnament29 } from '../../templates/lower-third-vector-ornaments';
import { ltMotion29, ltSample29, type LtMotionFrame29, type LtNodeFrame29 } from '../kit/contract';
import { ltMotionProblems29, sampleLtBox29, sampleLtContext29 } from '../kit/conformance';
import {
  INK_BOX_PX1080,
  INK_BROKEN_AT,
  INK_GAP_MAX,
  INK_HIGHLIGHT_LENGTH,
  INK_HIGHLIGHT_TAPER,
  INK_SEGMENTS,
  inkPath,
  inkPoints,
  underlineInkMotion as motion,
  UNDERLINE_INK_OUT_KEYS,
  UNDERLINE_INK_TAKEOVER_KEYS,
} from './underline-ink';
import { LNA_LOOP_KEYS, LNA_LOOP_OPACITY_MAX } from '../kit/lifecycle-kit-lna';

const ctx = sampleLtContext29();
const node = (f: LtMotionFrame29, id: string): LtNodeFrame29 => {
  const n = f.nodes?.find((x) => x.id === id);
  if (!n) throw new Error(`no node ${id}`);
  return n;
};
const dashes = (n: LtNodeFrame29) => (n.dashArray ?? '').split(' ').map(Number);

describe('underline-ink lifecycle (LtMotion29)', () => {
  it('conforms and registers under its reviewed id with the item hash', () => {
    expect(ltMotionProblems29(motion)).toEqual([]);
    expect(ltMotionProblems29(motion, sampleLtContext29({ movement: 'calm' }))).toEqual([]);
    expect(ltMotion29('underline-ink')).toBe(motion);
    expect(motion.sha256).toBe('3c4c91220349019c92f72ace975837a67f1df21f026d78f7ac67b9099832130d');
    expect(motion.owns).toEqual(['out', 'still', 'takeover']);
    expect([motion.inMs, motion.outMs, motion.takeoverMs, motion.loopMs]).toEqual([900, 420, 600, 12000]);
  });

  it('pins the JSON keyframes verbatim', () => {
    expect(UNDERLINE_INK_OUT_KEYS).toEqual([
      { atMs: 0, value: 0 },
      { atMs: 189, value: 0.72 },
      { atMs: 420, value: 1 },
    ]);
    expect(UNDERLINE_INK_TAKEOVER_KEYS).toEqual([
      { atMs: 0, value: 0 },
      { atMs: 270, value: 0.8 },
      { atMs: 600, value: 1 },
    ]);
  });

  it('draws the retained native ink contour exactly', () => {
    const native = vectorOrnament29('ink', 1);
    expect(native?.paths[0]?.d).toBe('M10 26 C70 18 100 20 160 16 C220 20 340 16 390 24');
    expect(native?.box).toEqual({ ...INK_BOX_PX1080 });
    expect(native?.viewBox).toBe('0 0 400 40');
    // 1100 px band at px 1: x = 34 + vx * 1026 / 400, y = 96 + vy * 34 / 40.
    expect(inkPoints(sampleLtBox29())[0]).toEqual([34 + (10 * 1026) / 400, 96 + (26 * 34) / 40]);
    expect(inkPoints(sampleLtBox29())[6]).toEqual([34 + (390 * 1026) / 400, 96 + (24 * 34) / 40]);
  });

  it('out: openSegmentFade breaks the open edge into segments, then they fade together', () => {
    const period = 1 / INK_SEGMENTS;
    const start = motion.frame('out', 0, ctx);
    expect(dashes(node(start, 'ink'))).toEqual([Number(period.toFixed(6)), 0]);
    expect(node(start, 'ink').opacity).toBe(1);
    expect(start.native?.lottie).toBe(0);
    expect(start.native?.name?.op).toBe(1);
    // 189 ms: the authored 0.72, the break is complete and the segments have not yet faded; the words have
    // cleared (D2: the bold out words fade over the out track's first key).
    const mid = motion.frame('out', 189, ctx);
    const [dash, gap] = dashes(node(mid, 'ink'));
    expect(gap).toBeCloseTo(period * INK_GAP_MAX, 3);
    expect(dash).toBeCloseTo(period * (1 - INK_GAP_MAX), 3);
    expect(node(mid, 'ink').opacity).toBe(1);
    expect(mid.native?.name?.op).toBeCloseTo(0, 12);
    expect(mid.native?.name?.y ?? 0).toBe(0);
    // Between the keys the segments fade with the authored track.
    const v = ltSample29(UNDERLINE_INK_OUT_KEYS, 300);
    expect(node(motion.frame('out', 300, ctx), 'ink').opacity).toBeCloseTo(
      1 - (v - INK_BROKEN_AT) / (1 - INK_BROKEN_AT),
      12,
    );
    const end = motion.frame('out', 420, ctx);
    expect(node(end, 'ink').opacity).toBe(0);
    expect(end.native?.name?.op).toBe(0);
    expect(end.native?.role?.op).toBe(0);
  });

  it('takeover: the one open stroke morphs from the outgoing contour; the words only crossfade', () => {
    const from = { ...sampleLtBox29(), width: 800 };
    const t = sampleLtContext29({ from });
    const at = (ms: number) => motion.frame('takeover', ms, t);
    expect(node(at(0), 'ink').d).toBe(inkPath(inkPoints(from)));
    expect(node(at(600), 'ink').d).toBe(inkPath(inkPoints(ctx.box)));
    const a = inkPoints(from)[3] ?? [0, 0];
    const b = inkPoints(ctx.box)[3] ?? [0, 0];
    // 270 ms: the authored 0.8 of the way from the outgoing to the incoming contour (point 3 of 7).
    const mid = (node(at(270), 'ink').d ?? '')
      .split(/[ MC]+/u)
      .filter(Boolean)
      .map(Number);
    expect(mid[6]).toBeCloseTo(a[0] + (b[0] - a[0]) * 0.8, 2);
    // Word crossfade: from 1 until 300 ms then 0 by 600; to 0 until 300 ms then readable (1) by 560 ms.
    expect([at(0).fromWords, at(0).native?.name?.op]).toEqual([1, 0]);
    expect([at(300).fromWords, at(300).native?.name?.op]).toEqual([1, 0]);
    expect(at(560).native?.name?.op).toBe(1);
    expect(at(600).fromWords).toBe(0);
    // Without ctx.from the stroke morphs from its own geometry.
    expect(node(motion.frame('takeover', 270, ctx), 'ink').d).toBe(inkPath(inkPoints(ctx.box)));
  });

  it('loop: one dim highlight slides along the ink path and back over 12 s', () => {
    const at = (ms: number) => node(motion.frame('still', ms, ctx), 'glow');
    expect(at(0).opacity).toBe(0);
    expect(at(6000).opacity).toBe(0);
    expect(at(12000)).toEqual(at(0));
    // Between the keys the highlight follows the authored loop track (ltSample29), dimmed at both path ends.
    for (const ms of [150, 300, 3000, 9000]) {
      const v = ltSample29(LNA_LOOP_KEYS, ms);
      const taper = Math.min(1, v * INK_HIGHLIGHT_TAPER, (1 - v) * INK_HIGHLIGHT_TAPER);
      expect(at(ms).opacity).toBeCloseTo(LNA_LOOP_OPACITY_MAX * Math.max(0, taper), 12);
      expect(at(ms).dashOffset).toBeCloseTo(-v * (1 - INK_HIGHLIGHT_LENGTH), 3);
    }
    expect(at(300).opacity).toBe(LNA_LOOP_OPACITY_MAX);
    for (const ms of [0, 1500, 3000, 4500, 9000]) expect(at(ms).opacity ?? 0).toBeLessThanOrEqual(0.1);
    expect(node(motion.frame('still', 3000, ctx), 'ink').opacity).toBe(0);
    // Calm: the same keys over 24 s.
    const calm = sampleLtContext29({ movement: 'calm' });
    expect(node(motion.frame('still', 6000, calm), 'glow')).toEqual(at(3000));
  });

  it('calm and reduced: calm crossfades in 250 ms and has no ink; reduced cuts and never loops', () => {
    const calm = sampleLtContext29({ movement: 'calm' });
    expect(motion.frame('takeover', 250, calm).native?.name?.op).toBe(1);
    expect(motion.frame('takeover', 250, calm).fromWords).toBe(0);
    expect(node(motion.frame('takeover', 125, calm), 'ink').opacity).toBe(0);
    expect(motion.frame('out', 180, calm).native?.name?.op).toBe(0);
    const reduced = sampleLtContext29({ reduced: true });
    expect(motion.frame('takeover', 0, reduced).fromWords).toBe(0);
    expect(motion.frame('takeover', 0, reduced).native?.name?.op).toBe(1);
    expect(motion.frame('still', 3000, reduced)).toEqual(motion.frame('still', 0, reduced));
  });
});
