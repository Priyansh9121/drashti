import { describe, expect, it } from 'vitest';
import { ltMotion29, ltSample29, type LtMotionFrame29, type LtNodeFrame29 } from '../kit/contract';
import { ltMotionProblems29, sampleLtBox29, sampleLtContext29 } from '../kit/conformance';
import {
  GOLD_SPARKS_EMITTER_OPACITY_29,
  GOLD_SPARKS_GPU_29,
  GOLD_SPARKS_MOTION_29 as motion,
  GOLD_SPARKS_PANEL_OPACITY_29,
  GOLD_SPARKS_TRAIL_COUNT_29,
  GOLD_SPARKS_TRAIL_FAR_OPACITY_29,
  GOLD_SPARKS_TRAIL_LAG_MS_29,
} from './gold-sparks';

const ctx = sampleLtContext29();
const box = sampleLtBox29();
const W = box.width;
const H = box.height;
const k = (...pairs: [number, number][]) => pairs.map(([atMs, value]) => ({ atMs, value }));
const node = (f: LtMotionFrame29, id: string): LtNodeFrame29 => {
  const found = f.nodes?.find((n) => n.id === id);
  if (!found) throw new Error(`no node ${id}`);
  return found;
};
const r3 = (n: number) => Math.round(n * 1000) / 1000;
const emitterY = 0.84 * H;
const pathY = 0.855 * H;

describe('gold-sparks (Trace emitter)', () => {
  it('conforms to the contract (bold, calm, reduced, takeover from another band)', () => {
    expect(ltMotion29('gold-sparks')).toBe(motion);
    expect(motion.sha256).toBe('27f0128ba7eedef1210e10611d124a8271f2c99a680461cfea6036914ec1d4f9');
    expect(motion.owns).toEqual(['in', 'out', 'still', 'takeover']);
    expect([motion.inMs, motion.outMs, motion.takeoverMs, motion.loopMs]).toEqual([700, 420, 600, 12000]);
    expect(ltMotionProblems29(motion)).toEqual([]);
    expect(ltMotionProblems29(motion, sampleLtContext29({ movement: 'calm' }))).toEqual([]);
    expect(ltMotionProblems29(motion, sampleLtContext29({ reduced: true }))).toEqual([]);
    const from = { ...box, width: 800, height: 160 };
    expect(ltMotionProblems29(motion, sampleLtContext29({ from }))).toEqual([]);
  });

  it('draws the emitter, six trail points and the open path, landed at the end of in', () => {
    const scene = motion.scene(ctx);
    expect(scene.map((n) => n.id)).toEqual(['p2', 'p1-0', 'p1-1', 'p1-2', 'p1-3', 'p1-4', 'p1-5', 'p0']);
    expect(GOLD_SPARKS_TRAIL_COUNT_29).toBe(6);
    const p2 = scene[0];
    expect(p2?.kind).toBe('path');
    expect(p2?.stroke).toBe('accent');
    expect(p2?.strokeWidth).toBe(r3(0.01 * H));
    expect(p2?.rest.d).toBe(`M0 ${String(r3(pathY))} L${String(W)} ${String(r3(pathY))}`);
    expect(p2?.rest.dashOffset).toBe(0);
    const p0 = scene.at(-1);
    expect(p0?.rest).toMatchObject({ cx: W, cy: r3(emitterY), r: r3(0.02 * H), opacity: 1 });
    for (const n of scene.slice(1, 7)) {
      expect(n.kind).toBe('dot');
      expect(n.rest.cy).toBeGreaterThanOrEqual(0.7 * H - 1e-9);
      expect(n.rest.cy).toBeLessThanOrEqual(0.96 * H + 1e-9);
      expect(n.rest.r).toBeLessThan(0.02 * H);
    }
  });

  it('in: emitter pathProgress, p1 trailProgress, p2 drawProgress and words follow the keyframes', () => {
    const path = k([0, 0], [460, 1], [700, 1]);
    const trail = k([0, 0], [500, 1], [700, 1]);
    for (const ms of [0, 230, 460, 700]) {
      const f = motion.frame('in', ms, ctx);
      expect(node(f, 'p0').cx).toBe(r3(ltSample29(path, ms) * W));
      expect(node(f, 'p0').opacity).toBe(GOLD_SPARKS_EMITTER_OPACITY_29);
      expect(node(f, 'p2').dashOffset).toBe(r3(1 - ltSample29(path, ms)));
      // The nearest trail point is the trail head one lag earlier, at the trail's own opacity (1/6 deep).
      expect(node(f, 'p1-0').cx).toBe(r3(ltSample29(trail, ms - GOLD_SPARKS_TRAIL_LAG_MS_29) * W));
      const near = 1 + (GOLD_SPARKS_TRAIL_FAR_OPACITY_29 - 1) / 6;
      expect(node(f, 'p1-0').opacity).toBe(r3(ltSample29(trail, ms) * near));
    }
    const at = (ms: number) => motion.frame('in', ms, ctx).native;
    expect(at(0)?.name?.op).toBe(0);
    expect(at(240)?.name?.op).toBe(0);
    expect(at(370)?.name?.op).toBe(r3(ltSample29(k([0, 0], [240, 0], [500, 1]), 370)));
    expect(at(500)?.name?.op).toBe(1);
    expect(at(300)?.role?.op).toBe(0);
    expect(at(560)?.role?.op).toBe(1);
    expect(at(700)?.panel?.op).toBe(GOLD_SPARKS_PANEL_OPACITY_29);
    // The reviewed sparks ornament is replaced, never drawn twice.
    expect(at(350)).toMatchObject({ lottie: 0, accent: { op: 0 }, flare: { op: 0 } });
  });

  it('out: the emitter crosses back over the line (edgeDrain) while the trail and path fade', () => {
    const drain = k([0, 0], [320, 1], [420, 1]);
    const particles = k([0, 1], [420, 0]);
    for (const ms of [0, 160, 320, 420]) {
      const f = motion.frame('out', ms, ctx);
      expect(node(f, 'p0').cx).toBe(r3((1 - ltSample29(drain, ms)) * W));
      expect(node(f, 'p0').opacity).toBe(r3(ltSample29(particles, ms)));
      expect(node(f, 'p2').dashOffset).toBe(0);
    }
    expect(node(motion.frame('out', 0, ctx), 'p2').opacity).toBe(1);
    expect(node(motion.frame('out', 160, ctx), 'p2').opacity).toBe(1);
    expect(node(motion.frame('out', 290, ctx), 'p2').opacity).toBe(
      r3(ltSample29(k([160, 1], [420, 0]), 290)),
    );
    const end = motion.frame('out', 420, ctx);
    expect(end.nodes?.every((n) => n.opacity === 0)).toBe(true);
    expect(end.native?.name?.op).toBe(0);
    expect(end.native?.role?.op).toBe(0);
    expect(motion.frame('out', 140, ctx).native?.name?.op).toBe(0);
    expect(motion.frame('out', 160, ctx).native?.role?.op).toBe(0);
    // Out starts exactly where in landed.
    expect(motion.frame('out', 0, ctx).nodes).toEqual(motion.frame('in', 700, ctx).nodes);
  });

  it('still: one dim emitter follows the underline and returns to its first frame', () => {
    const path = k([0, 0], [6000, 1], [12000, 0]);
    const particles = k([0, 0.08], [6000, 0.18], [12000, 0.08]);
    for (const ms of [0, 3000, 6000, 9000]) {
      const f = motion.frame('still', ms, ctx);
      expect(node(f, 'p0').cx).toBe(r3(ltSample29(path, ms) * W));
      expect(node(f, 'p0').opacity).toBe(r3(ltSample29(particles, ms)));
      expect(f.native?.name?.op).toBe(1);
    }
    expect(motion.frame('still', 12000, ctx)).toEqual(motion.frame('still', 0, ctx));
    expect(motion.frame('still', 30000, ctx)).toEqual(motion.frame('still', 6000, ctx));
    // The six points stay bounded behind the emitter, inside the band, on both passes.
    for (const ms of [500, 5990, 6010, 11990]) {
      const f = motion.frame('still', ms, ctx);
      for (let i = 0; i < 6; i++) {
        const cx = node(f, `p1-${String(i)}`).cx ?? Number.NaN;
        expect(cx).toBeGreaterThanOrEqual(0);
        expect(cx).toBeLessThanOrEqual(W);
      }
    }
    const going = motion.frame('still', 2000, ctx);
    expect(node(going, 'p1-0').cx).toBeLessThan(node(going, 'p0').cx ?? 0);
    const coming = motion.frame('still', 8000, ctx);
    expect(node(coming, 'p1-0').cx).toBeGreaterThan(node(coming, 'p0').cx ?? 0);
  });

  it('takeover: the emitter bridges the two underline bounds; words hand over on fixed keys', () => {
    const from = { ...box, width: 800, height: 160 };
    const c = sampleLtContext29({ from });
    const morph = k([0, 0], [360, 1], [600, 1]);
    const draw = k([40, 0], [440, 1], [600, 1]);
    for (const ms of [0, 200, 360, 600]) {
      const f = motion.frame('takeover', ms, c);
      const m = ltSample29(morph, ms);
      const x0 = 0;
      const x1 = 800 + (W - 800) * m;
      expect(node(f, 'p0').cx).toBe(r3(x0 + (x1 - x0) * ltSample29(draw, ms)));
      expect(node(f, 'p0').cy).toBe(r3(0.84 * 160 + (emitterY - 0.84 * 160) * m));
      expect(node(f, 'p2').dashOffset).toBe(r3(1 - ltSample29(draw, ms)));
    }
    expect(node(motion.frame('takeover', 0, c), 'p2').d).toBe(
      `M0 ${String(r3(0.855 * 160))} L800 ${String(r3(0.855 * 160))}`,
    );
    const at = (ms: number) => motion.frame('takeover', ms, c);
    expect(at(0).fromWords).toBe(1);
    expect(at(300).fromWords).toBe(1);
    expect(at(450).fromWords).toBe(r3(ltSample29(k([0, 1], [300, 1], [600, 0]), 450)));
    expect(at(600).fromWords).toBe(0);
    expect(at(300).native?.name?.op).toBe(0);
    expect(at(560).native?.name?.op).toBe(1);
    expect(at(0).native?.panel?.op).toBe(GOLD_SPARKS_PANEL_OPACITY_29);
    // The takeover lands on this item's own landed geometry, in its own look again (fromInk back at 0).
    expect(motion.frame('takeover', 600, c).nodes?.find((n) => n.id === 'p0')).toEqual({
      ...motion.frame('in', 700, ctx).nodes?.find((n) => n.id === 'p0'),
      fromInk: 0,
    });
  });

  it('calm: crossfade in 250 / out 180, ornaments capped at 0.1, loop on 24000', () => {
    const calm = sampleLtContext29({ movement: 'calm' });
    const max = (f: LtMotionFrame29) => Math.max(...(f.nodes ?? []).map((n) => n.opacity ?? 0));
    expect(motion.frame('in', 0, calm).native?.name?.op).toBe(0);
    expect(motion.frame('in', 250, calm).native?.name?.op).toBe(1);
    expect(max(motion.frame('in', 250, calm))).toBeLessThanOrEqual(0.1);
    expect(motion.frame('out', 180, calm).native?.name?.op).toBe(0);
    expect(max(motion.frame('out', 180, calm))).toBe(0);
    for (const ms of [0, 6000, 12000, 18000])
      expect(max(motion.frame('still', ms, calm))).toBeLessThanOrEqual(0.1);
    expect(motion.frame('still', 24000, calm)).toEqual(motion.frame('still', 0, calm));
    // Half speed: calm 12000 is bold 6000 (the emitter at the far end).
    expect(node(motion.frame('still', 12000, calm), 'p0').cx).toBe(W);
    expect(motion.frame('takeover', 250, calm).fromWords).toBe(0);
    // Calm lands on the loop's first frame, so in -> still has no jump.
    expect(motion.frame('in', 250, calm).nodes).toEqual(motion.frame('still', 0, calm).nodes);
  });

  it('reduced: landed frame, no loop, cuts', () => {
    const reduced = sampleLtContext29({ reduced: true });
    const landed = motion.frame('in', 700, ctx);
    expect(motion.frame('in', 0, reduced).nodes).toEqual(landed.nodes);
    expect(motion.frame('still', 5000, reduced).nodes).toEqual(landed.nodes);
    expect(motion.frame('in', 0, reduced).native?.name?.op).toBe(1);
    expect(motion.frame('takeover', 0, reduced).fromWords).toBe(0);
    expect(motion.frame('takeover', 0, reduced).nodes).toEqual(landed.nodes);
    expect(motion.frame('out', 0, reduced).nodes?.every((n) => n.opacity === 0)).toBe(true);
  });

  it('gpu (D5-B): the underline drawn on by sweep, the emitter and its depth trail as point fields', () => {
    const r6 = (n: number) => Math.round(n * 1e6) / 1e6;
    const r4 = (n: number) => {
      const r = Math.round(n * 1e4) / 1e4;
      return Object.is(r, -0) ? 0 : r;
    };
    expect(motion.gpu).toBe(GOLD_SPARKS_GPU_29);
    expect(GOLD_SPARKS_GPU_29).toHaveLength(3);
    const v = GOLD_SPARKS_GPU_29[0];
    expect(v?.id).toBe('volume-p2');
    expect(v?.sourceNode).toBe('p2');
    expect(v?.geometry).toBe('swept-profile');
    expect(v?.material.colourRole).toBe('accent');
    // On the twin's line (0.855 of the band), end to end: the sample band is 11 units across, 2.08 units high.
    expect(v?.position).toEqual([0, r4((0.5 - 0.855) * 2.08), 0]);
    expect(v?.path).toEqual([
      [-5.5, 0, 0],
      [5.5, 0, 0],
    ]);
    expect(v?.depth).toBe(r4(0.01 * 2.08));
    expect(v?.assembly).toEqual([
      { p: 0, z: 0, opacity: 1, sweep: 0 },
      { p: r6(460 / 700), z: 0, opacity: 1, sweep: 1 },
      { p: 1, z: 0, opacity: 1, sweep: 1 },
    ]);
    expect(v?.exit).toEqual([
      { p: 0, z: 0, opacity: 1 },
      { p: r6(160 / 420), z: 0, opacity: 1 },
      { p: 1, z: 0, opacity: 0 },
    ]);
    expect(v?.takeover.keyframes).toEqual([
      { p: 0, z: 0, opacity: 1, sweep: 0, morph: 0 },
      { p: r6(40 / 600), z: 0, opacity: 1, sweep: 0 },
      { p: r6(360 / 600), z: 0, opacity: 1, morph: 1 },
      { p: r6(440 / 600), z: 0, opacity: 1, sweep: 1 },
      { p: 1, z: 0, opacity: 1, sweep: 1, morph: 1 },
    ]);
    expect(v?.liveLoop.periodMs).toBe(12000);
    expect(v?.liveLoop.wordsAffected).toBe(false);
    expect(v?.liveLoop.activePartOnly).toBe(false);
    expect(v?.liveLoop.keyframes).toEqual([
      { p: 0, z: 0, opacity: 1, sweep: 1 },
      { p: 1, z: 0, opacity: 1, sweep: 1 },
    ]);
    for (const list of [v?.assembly, v?.exit, v?.takeover.keyframes, v?.liveLoop.keyframes])
      expect(list?.length).toBeGreaterThan(1);

    // The point fields: the trail (an undrawn head leading six lagged points), then the emitter on top.
    const [, trail, emitter] = GOLD_SPARKS_GPU_29;
    expect([trail?.id, trail?.sourceNode, trail?.geometry]).toEqual(['volume-p1', 'p1', 'point-field']);
    expect([emitter?.id, emitter?.sourceNode, emitter?.geometry]).toEqual(['volume-p0', 'p0', 'point-field']);
    const lineY = r4((0.5 - 0.84) * 2.08);
    const bead = r4(0.04 * 2.08);
    for (const field of [trail, emitter]) {
      expect(field?.position).toEqual([0, lineY, 0]);
      expect(field?.depth).toBe(bead);
      expect(field?.profile).toBe('rounded-rail');
      expect(field?.material.colourRole).toBe('accent');
      expect(field?.points?.points).toHaveLength(1);
      expect(field?.points?.emitter).toBeUndefined();
      expect(field?.exit).toEqual([
        { p: 0, z: 0, opacity: 1, points: 0 },
        { p: r6(320 / 420), z: 0, opacity: 1, points: 1 },
        { p: 1, z: 0, opacity: 0, points: 1 },
      ]);
      expect(field?.takeover.keyframes).toEqual([
        { p: 0, z: 0, opacity: 1, points: 0, morph: 0 },
        { p: r6(40 / 600), z: 0, opacity: 1, points: 0 },
        { p: r6(360 / 600), z: 0, opacity: 1, morph: 1 },
        { p: r6(440 / 600), z: 0, opacity: 1, points: 1 },
        { p: 1, z: 0, opacity: 1, points: 1, morph: 1 },
      ]);
      expect(field?.liveLoop).toEqual({
        periodMs: 12000,
        activeFraction: 1,
        activePartOnly: true,
        wordsAffected: false,
        keyframes: [
          { p: 0, z: 0, opacity: 0.08, points: 0 },
          { p: 0.5, z: 0, opacity: 0.18, points: 1 },
          { p: 1, z: 0, opacity: 0.08, points: 0 },
        ],
      });
    }
    expect(trail?.assembly).toEqual([
      { p: 0, z: 0, opacity: 1, points: 0 },
      { p: r6(500 / 700), z: 0, opacity: 1, points: 1 },
      { p: 1, z: 0, opacity: 1, points: 1 },
    ]);
    expect(emitter?.assembly).toEqual([
      { p: 0, z: 0, opacity: 1, points: 0 },
      { p: r6(460 / 700), z: 0, opacity: 1, points: 1 },
      { p: 1, z: 0, opacity: 1, points: 1 },
    ]);
    expect(trail?.segmentsMax).toBe(GOLD_SPARKS_TRAIL_COUNT_29);
    expect(emitter?.segmentsMax).toBe(1);
    expect(trail?.points?.drawPoints).toBe(false);
    expect(emitter?.points?.drawPoints).toBe(true);
    // Tracks: across the line start to end; in, the trail head's opacity is its progress; out, 65 states along the
    // edge drain with the particle fade falling from 1 to its share at the drain's landing.
    const head = trail?.points?.points[0];
    const dot = emitter?.points?.points[0];
    expect(head?.rest).toEqual([5.5, 0, 0, 1, 1]);
    expect(dot?.rest).toEqual([5.5, 0, 0, 1, GOLD_SPARKS_EMITTER_OPACITY_29]);
    expect(head?.assembly).toEqual([
      [-5.5, 0, 0, 1, 0],
      [5.5, 0, 0, 1, 1],
    ]);
    for (const point of [head, dot]) {
      expect(point?.takeover).toEqual([
        [-5.5, 0, 0, 1, 1],
        [5.5, 0, 0, 1, 1],
      ]);
      expect(point?.liveLoop).toEqual([
        [-5.5, 0, 0, 1, 1],
        [5.5, 0, 0, 1, 1],
      ]);
      const exit = point?.exit ?? [];
      expect(exit).toHaveLength(65);
      exit.forEach((state, j) => {
        expect(state.slice(0, 4)).toEqual([r4((0.5 - j / 64) * 11), 0, 0, 1]);
        if (j > 0) expect(state[4]).toBeLessThan(exit[j - 1]?.[4] ?? 0);
      });
      expect(exit[0]?.[4]).toBe(1);
      expect(exit[64]?.[4]).toBe(r4(ltSample29(k([0, 1], [420, 0]), 320)));
    }
    expect(dot?.assembly).toEqual([
      [-5.5, 0, 0, 1, 1],
      [5.5, 0, 0, 1, 1],
    ]);
    expect(trail?.points?.trail).toEqual({
      lagMs: GOLD_SPARKS_TRAIL_LAG_MS_29,
      points: [
        { offset: [0, 0.0296, -0.04], size: 0.6833, opacity: 0.8917 },
        { offset: [0, 0.07, -0.08], size: 0.6167, opacity: 0.7833 },
        { offset: [0, 0.0609, -0.12], size: 0.55, opacity: 0.675 },
        { offset: [0, 0.1043, -0.16], size: 0.4833, opacity: 0.5667 },
        { offset: [0, 0.0682, -0.2], size: 0.4167, opacity: 0.4583 },
        { offset: [0, 0.1041, -0.24], size: 0.35, opacity: GOLD_SPARKS_TRAIL_FAR_OPACITY_29 },
      ],
    });
  });
});
