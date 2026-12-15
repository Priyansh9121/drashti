import { describe, expect, it } from 'vitest';
import { ltMotion29, ltSample29, type LtMotionFrame29, type LtNodeFrame29 } from './contract';
import { ltMotionProblems29, sampleLtBox29, sampleLtContext29 } from './conformance';
import {
  PARTICLES_GL_BACK_COUNT_29,
  PARTICLES_GL_BACK_OPACITY_29,
  PARTICLES_GL_FRONT_COUNT_29,
  PARTICLES_GL_GPU_29,
  PARTICLES_GL_MOTION_29 as motion,
  PARTICLES_GL_PANEL_OPACITY_29,
} from './particles-gl';

const ctx = sampleLtContext29();
const box = sampleLtBox29();
const W = box.width;
const H = box.height;
const k = (...pairs: [number, number][]) => pairs.map(([atMs, value]) => ({ atMs, value }));
const r3 = (n: number) => Math.round(n * 1000) / 1000;
const node = (f: LtMotionFrame29, id: string): LtNodeFrame29 => {
  const found = f.nodes?.find((n) => n.id === id);
  if (!found) throw new Error(`no node ${id}`);
  return found;
};
const layer = (f: LtMotionFrame29, prefix: 'p0-' | 'p1-') =>
  (f.nodes ?? []).filter((n) => n.id.startsWith(prefix));
const maxOp = (nodes: readonly LtNodeFrame29[]) => Math.max(...nodes.map((n) => n.opacity ?? 0));
const axisY = r3(0.754 * H);
const inside = (
  n: { cx?: number; cy?: number },
  part: { x: number; y: number; width: number; height: number },
) => {
  const cx = n.cx ?? Number.NaN;
  const cy = n.cy ?? Number.NaN;
  return (
    cx >= part.x * W - 1e-6 &&
    cx <= (part.x + part.width) * W + 1e-6 &&
    cy >= part.y * H - 1e-6 &&
    cy <= (part.y + part.height) * H + 1e-6
  );
};
const FRONT = { x: 0, y: 0.56, width: 1, height: 0.34 };
const BACK = { x: 0.04, y: 0.52, width: 0.92, height: 0.38 };

describe('particles-gl (Depth current)', () => {
  it('conforms to the contract (bold, calm, reduced, takeover from another band)', () => {
    expect(ltMotion29('particles-gl')).toBe(motion);
    expect(motion.sha256).toBe('c620e690c36891d93a59e8d2868905d12c32b6e45d5c03d914c31bb7a9630303');
    expect(motion.owns).toEqual(['in', 'out', 'still', 'takeover']);
    expect([motion.inMs, motion.outMs, motion.takeoverMs, motion.loopMs]).toEqual([700, 420, 600, 12000]);
    expect(ltMotionProblems29(motion)).toEqual([]);
    expect(ltMotionProblems29(motion, sampleLtContext29({ movement: 'calm' }))).toEqual([]);
    expect(ltMotionProblems29(motion, sampleLtContext29({ reduced: true }))).toEqual([]);
    const from = { ...box, width: 760, height: 150, px: 0.8 };
    expect(ltMotionProblems29(motion, sampleLtContext29({ from }))).toEqual([]);
  });

  it('draws two bounded seeded layers around one axis line: back, axis, front', () => {
    const scene = motion.scene(ctx);
    expect(scene).toHaveLength(PARTICLES_GL_FRONT_COUNT_29 + PARTICLES_GL_BACK_COUNT_29 + 1);
    expect(PARTICLES_GL_FRONT_COUNT_29 + PARTICLES_GL_BACK_COUNT_29).toBeLessThanOrEqual(64);
    const axis = scene.findIndex((n) => n.id === 'p2');
    expect(scene.slice(0, axis).every((n) => n.part === 'p1' && n.kind === 'dot')).toBe(true);
    expect(scene.slice(axis + 1).every((n) => n.part === 'p0' && n.kind === 'dot')).toBe(true);
    expect(scene[axis]).toMatchObject({
      kind: 'line',
      stroke: 'accent',
      strokeWidth: r3(0.008 * H),
      rest: { x1: 0, x2: W, y1: axisY, y2: axisY, opacity: 1 },
    });
    // Landed: every point gathered on the current, inside its own layer, at the loop's first maxOpacity.
    for (const n of scene) {
      if (n.part === 'p0') expect(inside(n.rest, FRONT)).toBe(true);
      if (n.part === 'p1') expect(inside(n.rest, BACK)).toBe(true);
      if (n.kind === 'dot') expect(Math.abs((n.rest.cy ?? 0) - axisY)).toBeLessThan(0.1 * H);
    }
    expect(maxOp(scene.filter((n) => n.part === 'p0').map((n) => ({ id: n.id, ...n.rest })))).toBe(0.1);
    expect(maxOp(scene.filter((n) => n.part === 'p1').map((n) => ({ id: n.id, ...n.rest })))).toBe(
      r3(0.1 * PARTICLES_GL_BACK_OPACITY_29),
    );
    // Deterministic seeds: same scene every time.
    expect(motion.scene(ctx)).toEqual(scene);
  });

  it('in: both layers gather on their own keys; the axis fades in at 260..500; words follow', () => {
    const landed = motion.frame('in', 700, ctx);
    const start = motion.frame('in', 0, ctx);
    // p0 gathers 0..460: unmoved points at 0 are hidden, and every point is on its landed spot from 460.
    expect(maxOp(layer(start, 'p0-'))).toBe(0);
    expect(layer(motion.frame('in', 460, ctx), 'p0-')).toEqual(layer(landed, 'p0-'));
    // p1 holds until 60 and lands at 500.
    expect(layer(motion.frame('in', 60, ctx), 'p1-')).toEqual(layer(start, 'p1-'));
    expect(maxOp(layer(motion.frame('in', 60, ctx), 'p1-'))).toBe(0);
    expect(layer(motion.frame('in', 500, ctx), 'p1-')).toEqual(layer(landed, 'p1-'));
    // Mid-gather: every point lies between its scattered and gathered spots, brighter than landed.
    const mid = motion.frame('in', 230, ctx);
    const q = ltSample29(k([0, 0], [460, 1], [700, 1]), 230);
    for (const n of layer(mid, 'p0-')) {
      const a = node(start, n.id);
      const b = node(landed, n.id);
      expect(n.cx).toBeCloseTo((a.cx ?? 0) + ((b.cx ?? 0) - (a.cx ?? 0)) * q, 2);
      expect(n.cy).toBeCloseTo((a.cy ?? 0) + ((b.cy ?? 0) - (a.cy ?? 0)) * q, 2);
    }
    expect(maxOp(layer(mid, 'p0-'))).toBeGreaterThan(0.1);
    const axis = k([260, 0], [500, 1], [700, 1]);
    for (const ms of [0, 260, 380, 500, 700])
      expect(node(motion.frame('in', ms, ctx), 'p2').opacity).toBe(r3(ltSample29(axis, ms)));
    const at = (ms: number) => motion.frame('in', ms, ctx).native;
    expect(at(240)?.name?.op).toBe(0);
    expect(at(500)?.name?.op).toBe(1);
    expect(at(300)?.role?.op).toBe(0);
    expect(at(430)?.role?.op).toBe(r3(ltSample29(k([0, 0], [300, 0], [560, 1]), 430)));
    expect(at(560)?.role?.op).toBe(1);
    expect(at(700)?.panel?.op).toBe(PARTICLES_GL_PANEL_OPACITY_29);
    // The reviewed gl particles and accent line are replaced, never drawn twice.
    expect(at(350)).toMatchObject({ gl: { p: 0 }, accent: { op: 0 }, flare: { op: 0 } });
  });

  it('out: front drains to its near edge, back to its far edge, the axis fades 160..420', () => {
    const start = motion.frame('out', 0, ctx);
    expect(start.nodes).toEqual(motion.frame('in', 700, ctx).nodes);
    const end = motion.frame('out', 420, ctx);
    expect(end.nodes?.every((n) => n.opacity === 0)).toBe(true);
    for (const n of layer(motion.frame('out', 340, ctx), 'p0-')) {
      expect(n.cy).toBe(r3(0.9 * H));
      expect(n.opacity).toBe(0);
    }
    for (const n of layer(end, 'p1-')) expect(n.cy).toBe(r3(0.52 * H));
    // p1 holds until 60.
    expect(layer(motion.frame('out', 60, ctx), 'p1-')).toEqual(layer(start, 'p1-'));
    const mid = motion.frame('out', 170, ctx);
    const d0 = ltSample29(k([0, 0], [340, 1], [420, 1]), 170);
    for (const n of layer(mid, 'p0-')) expect(n.opacity).toBe(r3(0.1 * (1 - d0)));
    const front = layer(mid, 'p0-')[0];
    const back = layer(mid, 'p1-')[0];
    expect(front?.r).toBeGreaterThan(node(start, 'p0-0').r ?? 0);
    expect(back?.r).toBeLessThan(node(start, 'p1-0').r ?? 0);
    const axis = k([160, 1], [420, 0]);
    for (const ms of [0, 160, 290, 420])
      expect(node(motion.frame('out', ms, ctx), 'p2').opacity).toBe(r3(ltSample29(axis, ms)));
    expect(motion.frame('out', 140, ctx).native?.name?.op).toBe(0);
    expect(motion.frame('out', 160, ctx).native?.role?.op).toBe(0);
  });

  it('still: the current drifts on currentPhase and maxOpacity, and returns to its first frame', () => {
    const phase = k([0, 0], [6000, 1], [12000, 0]);
    const max = k([0, 0.1], [6000, 0.18], [12000, 0.1]);
    const first = motion.frame('still', 0, ctx);
    expect(first.nodes).toEqual(motion.frame('in', 700, ctx).nodes);
    for (const ms of [0, 3000, 6000, 9000]) {
      const f = motion.frame('still', ms, ctx);
      expect(maxOp(layer(f, 'p0-'))).toBe(r3(ltSample29(max, ms)));
      // Front drifts 48 px * currentPhase along the current, back half that.
      const p = ltSample29(phase, ms);
      expect(node(f, 'p0-3').cx).toBeCloseTo((node(first, 'p0-3').cx ?? 0) + 48 * p, 2);
      expect(node(f, 'p1-3').cx).toBeCloseTo((node(first, 'p1-3').cx ?? 0) + 24 * p, 2);
      for (const n of layer(f, 'p0-')) expect(inside(n, FRONT)).toBe(true);
      for (const n of layer(f, 'p1-')) expect(inside(n, BACK)).toBe(true);
    }
    expect(motion.frame('still', 12000, ctx)).toEqual(first);
    expect(motion.frame('still', 30000, ctx)).toEqual(motion.frame('still', 6000, ctx));
  });

  it('takeover: the same seeded points remap between the two currents; words hand over on fixed keys', () => {
    const from = { ...box, width: 760, height: 150, px: 0.8 };
    const c = sampleLtContext29({ from });
    const outgoing = sampleLtContext29({ box: from });
    const morph = k([0, 0], [400, 1], [600, 1]);
    const a = motion.frame('in', 700, outgoing);
    const z = motion.frame('in', 700, ctx);
    for (const ms of [0, 200, 400, 600]) {
      const f = motion.frame('takeover', ms, c);
      const m = ltSample29(morph, ms);
      for (const id of ['p0-0', 'p0-11', 'p1-5', 'p1-31']) {
        const p = node(a, id);
        const q = node(z, id);
        expect(node(f, id).cx).toBeCloseTo((p.cx ?? 0) + ((q.cx ?? 0) - (p.cx ?? 0)) * m, 2);
        expect(node(f, id).cy).toBeCloseTo((p.cy ?? 0) + ((q.cy ?? 0) - (p.cy ?? 0)) * m, 2);
      }
    }
    // Landed, in this item's own look again: the points' share of the outgoing look (fromInk) back at 0.
    expect(motion.frame('takeover', 600, c).nodes).toEqual(
      z.nodes?.map((n) => (n.id === 'p2' ? n : { ...n, fromInk: 0 })),
    );
    const axis = k([100, 0], [360, 1], [600, 1]);
    for (const ms of [0, 100, 230, 360, 600])
      expect(node(motion.frame('takeover', ms, c), 'p2').opacity).toBe(r3(ltSample29(axis, ms)));
    const at = (ms: number) => motion.frame('takeover', ms, c);
    expect(at(0).fromWords).toBe(1);
    expect(at(300).fromWords).toBe(1);
    expect(at(600).fromWords).toBe(0);
    expect(at(300).native?.name?.op).toBe(0);
    expect(at(560).native?.role?.op).toBe(1);
    expect(at(0).native?.panel?.op).toBe(PARTICLES_GL_PANEL_OPACITY_29);
  });

  it('calm: crossfade in 250 / out 180, ornaments capped at 0.1, loop on 24000', () => {
    const calm = sampleLtContext29({ movement: 'calm' });
    const all = (f: LtMotionFrame29) => maxOp(f.nodes ?? []);
    expect(motion.frame('in', 0, calm).native?.name?.op).toBe(0);
    expect(motion.frame('in', 250, calm).native?.name?.op).toBe(1);
    expect(all(motion.frame('in', 250, calm))).toBe(0.1);
    expect(all(motion.frame('out', 180, calm))).toBe(0);
    for (const ms of [0, 6000, 12000, 18000])
      expect(all(motion.frame('still', ms, calm))).toBeLessThanOrEqual(0.1);
    expect(motion.frame('still', 24000, calm)).toEqual(motion.frame('still', 0, calm));
    const first = motion.frame('still', 0, calm);
    expect(node(motion.frame('still', 12000, calm), 'p0-3').cx).toBeCloseTo(
      (node(first, 'p0-3').cx ?? 0) + 48,
      2,
    );
    expect(motion.frame('in', 250, calm).nodes).toEqual(first.nodes);
    expect(motion.frame('takeover', 250, calm).fromWords).toBe(0);
  });

  it('reduced: landed frame, no loop, cuts', () => {
    const reduced = sampleLtContext29({ reduced: true });
    const landed = motion.frame('in', 700, ctx);
    expect(motion.frame('in', 0, reduced).nodes).toEqual(landed.nodes);
    expect(motion.frame('still', 9000, reduced).nodes).toEqual(landed.nodes);
    expect(motion.frame('takeover', 0, reduced).fromWords).toBe(0);
    expect(motion.frame('out', 0, reduced).nodes?.every((n) => n.opacity === 0)).toBe(true);
  });

  it('gpu: the axis as one swept rail with verbatim phase keyframes; points stay flat', () => {
    expect(motion.gpu).toBe(PARTICLES_GL_GPU_29);
    expect(PARTICLES_GL_GPU_29).toHaveLength(1);
    const v = PARTICLES_GL_GPU_29[0];
    expect(v?.sourceNode).toBe('p2');
    expect(v?.geometry).toBe('swept-profile');
    expect(v?.assembly).toEqual([
      { p: 0, z: 0, opacity: 0 },
      { p: r3(260 / 700), z: 0, opacity: 0 },
      { p: r3(500 / 700), z: 0, opacity: 1 },
      { p: 1, z: 0, opacity: 1 },
    ]);
    expect(v?.exit).toEqual([
      { p: 0, z: 0, opacity: 1 },
      { p: r3(160 / 420), z: 0, opacity: 1 },
      { p: 1, z: 0, opacity: 0 },
    ]);
    expect(v?.takeover.keyframes).toEqual([
      { p: 0, z: 0, opacity: 0 },
      { p: r3(100 / 600), z: 0, opacity: 0 },
      { p: r3(360 / 600), z: 0, opacity: 1 },
      { p: 1, z: 0, opacity: 1 },
    ]);
    expect(v?.liveLoop.keyframes.length).toBeGreaterThan(1);
  });
});
