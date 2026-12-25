import { describe, expect, it } from 'vitest';
import { ltMotion29, ltSample29, type LtMotionFrame29, type LtNodeFrame29 } from '../kit/contract';
import { ltMotionProblems29, sampleLtBox29, sampleLtContext29 } from '../kit/conformance';
import { LNA_LOOP_KEYS, LNA_LOOP_OPACITY_MAX } from '../kit/lifecycle-kit-lna';
import {
  BASELINE_FILL,
  BASELINE_OPACITY,
  cellBaselines,
  clusterWave,
  groupErase,
  letterRiseMotion as motion,
  LETTER_RISE_OUT_KEYS,
  LETTER_RISE_TAKEOVER_KEYS,
} from './letter-rise';

const ctx = sampleLtContext29();
const node = (f: LtMotionFrame29, id: string): LtNodeFrame29 => {
  const n = f.nodes?.find((x) => x.id === id);
  if (!n) throw new Error(`no node ${id}`);
  return n;
};
const baselines = cellBaselines(ctx.box);
const length = (n: LtNodeFrame29) => (n.x2 ?? 0) - (n.x1 ?? 0);

describe('letter-rise lifecycle (LtMotion29)', () => {
  it('conforms and registers under its reviewed id with the item hash', () => {
    expect(ltMotionProblems29(motion)).toEqual([]);
    expect(ltMotionProblems29(motion, sampleLtContext29({ movement: 'calm' }))).toEqual([]);
    expect(ltMotion29('letter-rise')).toBe(motion);
    expect(motion.sha256).toBe('26033a760679984d97ecd7c73129df4c9148e2591974c1a13e301f5a3ea1e7e9');
    expect(motion.owns).toEqual(['out', 'still', 'takeover']);
    expect([motion.inMs, motion.outMs, motion.takeoverMs, motion.loopMs]).toEqual([900, 420, 600, 12000]);
  });

  it('pins the JSON keyframes verbatim', () => {
    expect(LETTER_RISE_OUT_KEYS).toEqual([
      { atMs: 0, value: 0 },
      { atMs: 189, value: 0.8 },
      { atMs: 420, value: 1 },
    ]);
    expect(LETTER_RISE_TAKEOVER_KEYS).toEqual([
      { atMs: 0, value: 0 },
      { atMs: 270, value: 0.78 },
      { atMs: 600, value: 1 },
    ]);
  });

  it('puts one short baseline under each whole grapheme cluster, grouped by whole word', () => {
    // Name સાં|જ|ની|સ|ભા = words સાંજની (0) | સભા (1); role 16 cells over two words (groups 2, 3).
    expect(baselines.filter((b) => b.line === 0).map((b) => b.group)).toEqual([0, 0, 0, 1, 1]);
    expect(new Set(baselines.filter((b) => b.line === 1).map((b) => b.group))).toEqual(new Set([2, 3]));
    const first = baselines[0];
    expect(first?.cx).toBe(48 + 96 / 2);
    expect(first?.halfWidth).toBeCloseTo((96 * BASELINE_FILL) / 2, 12);
    expect(motion.scene(ctx)).toHaveLength(5 + 16);
    expect(motion.scene(ctx).every((n) => n.rest.opacity === 0)).toBe(true);
  });

  it('out: baselines erase in whole-word groups while complete words fade; nothing travels', () => {
    const start = motion.frame('out', 0, ctx);
    expect(node(start, 'base-0-0').opacity).toBe(BASELINE_OPACITY);
    expect(length(node(start, 'base-0-0'))).toBeCloseTo(96 * BASELINE_FILL, 2);
    expect(start.native?.name?.op).toBe(1);
    // 189 ms: the authored 0.8; each group has erased by its own staggered share.
    const mid = motion.frame('out', 189, ctx);
    const groups = 4;
    const e0 = groupErase(0.8, 0, groups);
    const e3 = groupErase(0.8, 3, groups);
    expect(e0).toBeGreaterThan(e3);
    expect(length(node(mid, 'base-0-0'))).toBeCloseTo(96 * BASELINE_FILL * (1 - e0), 2);
    // All cells of one word erase together.
    expect(length(node(mid, 'base-0-1')) / (74 * BASELINE_FILL)).toBeCloseTo(1 - e0, 2);
    expect(mid.native?.name?.y ?? 0).toBe(0);
    expect(mid.native?.name?.cl).toBe('inset(0 -4px 0 -4px)');
    const v = ltSample29(LETTER_RISE_OUT_KEYS, 300);
    expect(motion.frame('out', 300, ctx).native?.panel?.op).toBeCloseTo(1 - v, 12);
    const end = motion.frame('out', 420, ctx);
    for (const b of baselines) expect(node(end, `base-${b.id}`).opacity).toBe(0);
    expect(end.native?.name?.op).toBe(0);
    expect(end.native?.role?.op).toBe(0);
  });

  it('takeover: each baseline remaps from the outgoing grapheme cell to its own; words only crossfade', () => {
    const base = sampleLtBox29();
    const name = base.lines[0];
    if (!name) throw new Error('sample has a name');
    const from = {
      ...base,
      lines: [
        {
          ...name,
          rect: { x: 48, y: 30, width: 200, height: 80 },
          graphemes: [
            { x: 48, y: 30, width: 100, height: 80 },
            { x: 148, y: 30, width: 100, height: 80 },
          ],
        },
        ...base.lines.slice(1),
      ],
    };
    const t = sampleLtContext29({ from });
    const at = (ms: number) => motion.frame('takeover', ms, t);
    // Five incoming clusters over two outgoing ones: 0,1 <- 0 ; 2 <- 1 (round) ; 3,4 <- 1.
    const zero = node(at(0), 'base-0-4');
    expect(zero.x1).toBeCloseTo(198 - 30, 3);
    expect(zero.x2).toBeCloseTo(198 + 30, 3);
    // Just below the outgoing cluster's feet (its rect and its line end at 30 + 80): clear of a below-base tail.
    expect(zero.y1).toBeCloseTo(30 + 80 + 1.5, 3);
    expect(zero.opacity).toBe(0);
    const own = baselines.find((b) => b.id === '0-4');
    if (!own) throw new Error('fifth cluster');
    const mid = node(at(270), 'base-0-4');
    expect((mid.x1 ?? 0) + (mid.x2 ?? 0)).toBeCloseTo(2 * (198 + (own.cx - 198) * 0.78), 2);
    expect(mid.opacity).toBeCloseTo(BASELINE_OPACITY * Math.sin(Math.PI * 0.78), 12);
    const end = node(at(600), 'base-0-4');
    expect(end).toMatchObject({ x1: own.cx - own.halfWidth, x2: own.cx + own.halfWidth, opacity: 0 });
    expect(at(600).native?.panel?.op).toBe(1);
    expect([at(300).fromWords, at(300).native?.name?.op]).toEqual([1, 0]);
    expect(at(560).native?.name?.op).toBe(1);
    expect(at(600).fromWords).toBe(0);
  });

  it('loop: a dim wave passes beneath the fixed cluster dashes, left to right and back', () => {
    const at = (ms: number) => motion.frame('still', ms, ctx);
    const op = (f: LtMotionFrame29, id: string) => node(f, `base-${id}`).opacity ?? 0;
    expect(baselines.every((b) => op(at(0), b.id) === 0)).toBe(true);
    for (const ms of [800, 2000, 4000, 9000])
      for (const b of baselines) expect(op(at(ms), b.id)).toBeLessThanOrEqual(LNA_LOOP_OPACITY_MAX);
    // The wave front reaches the left cells first; geometry never changes.
    const early = Array.from({ length: 100 }, (_, i) => at(i * 5)).find((f) => op(f, '0-0') > 0);
    if (!early) throw new Error('the wave never reaches the first cluster');
    expect(op(early, '0-4')).toBe(0);
    expect(node(early, 'base-0-0')).toMatchObject({ x1: node(at(0), 'base-0-0').x1 });
    // Each dash's brightness is the wave at its cell centre for the authored loop value.
    const v = ltSample29(LNA_LOOP_KEYS, 2000);
    const xs = baselines.map((b) => b.cx);
    const x0 = Math.min(...xs);
    const span = Math.max(...xs) - x0;
    for (const b of baselines) expect(op(at(2000), b.id)).toBeCloseTo(clusterWave(v, (b.cx - x0) / span), 12);
    expect(at(12000)).toEqual(at(0));
  });

  it('calm and reduced: calm crossfades in 250 ms; reduced cuts and never loops', () => {
    const calm = sampleLtContext29({ movement: 'calm' });
    expect(motion.frame('takeover', 250, calm).native?.name?.op).toBe(1);
    expect(motion.frame('takeover', 250, calm).fromWords).toBe(0);
    expect(motion.frame('out', 180, calm).native?.role?.op).toBe(0);
    const reduced = sampleLtContext29({ reduced: true });
    expect(motion.frame('takeover', 0, reduced).native?.name?.op).toBe(1);
    expect(motion.frame('still', 3000, reduced)).toEqual(motion.frame('still', 0, reduced));
  });
});
