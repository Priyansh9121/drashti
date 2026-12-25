import { describe, expect, it } from 'vitest';
import { ltMotion29, type LtMotionFrame29, type LtNodeFrame29 } from '../kit/contract';
import { ltMotionProblems29, sampleLtBox29, sampleLtContext29 } from '../kit/conformance';
import { pulseCentre29 } from './maxb-ribbon-kit';
import { RIBBON_GL_SEGMENTS, ribbonGl29, ribbonGlGeometry29, ribbonGlTracks29 } from './ribbon-gl';

const ctx = sampleLtContext29();
const node = (f: LtMotionFrame29, id: string): LtNodeFrame29 => {
  const found = f.nodes?.find((n) => n.id === id);
  if (!found) throw new Error(`no node ${id}`);
  return found;
};
const pts = (n: LtNodeFrame29) => (n.points ?? '').split(' ').map((p) => p.split(',').map(Number));
const ornamentOpacities = (f: LtMotionFrame29) => (f.nodes ?? []).map((n) => n.opacity ?? 1);

describe('ribbon-gl (Twisted strip)', () => {
  it('conforms to the contract, in Bold, Calm and a takeover from another band', () => {
    expect(ltMotion29('ribbon-gl')).toBe(ribbonGl29);
    expect(ribbonGl29.sha256).toBe('1ce447fdcd09018130d91699ce8ef027bfc81ab38630c6f2ca0ef671d9f7bb81');
    expect(ltMotionProblems29(ribbonGl29)).toEqual([]);
    expect(ltMotionProblems29(ribbonGl29, sampleLtContext29({ movement: 'calm' }))).toEqual([]);
    const from = { ...sampleLtBox29(), width: 900, height: 160 };
    expect(ltMotionProblems29(ribbonGl29, sampleLtContext29({ from }))).toEqual([]);
    expect([ribbonGl29.inMs, ribbonGl29.outMs, ribbonGl29.takeoverMs, ribbonGl29.loopMs]).toEqual([
      700, 420, 600, 12000,
    ]);
  });

  it('samples every in track verbatim at start, keys and end', () => {
    const at = (ms: number) => ribbonGlTracks29('in', ms);
    expect(at(0)).toMatchObject({ extensionProgress: 0, torsionDeg: 140, p2Opacity: 0, name: 0, role: 0 });
    expect(at(80)['p2Opacity']).toBe(0);
    expect(at(240)['name']).toBe(0);
    expect(at(300)['role']).toBe(0);
    expect(at(420)['p2Opacity']).toBe(0.15);
    expect(at(440)['extensionProgress']).toBe(1);
    expect(at(460)['torsionDeg']).toBe(0);
    expect(at(500)['name']).toBe(1);
    expect(at(560)['role']).toBe(1);
    expect(at(700)).toMatchObject({ extensionProgress: 1, torsionDeg: 0, p2Opacity: 0.15, name: 1, role: 1 });
    const mid = at(220);
    expect(mid['extensionProgress']).toBeGreaterThan(0);
    expect(mid['extensionProgress']).toBeLessThan(1);
    expect(mid['torsionDeg']).toBeGreaterThan(0);
    expect(mid['torsionDeg']).toBeLessThan(140);
  });

  it('extends from its near end with one twist, and lies flat when landed', () => {
    const start = ribbonGl29.frame('in', 0, ctx);
    expect(node(start, 'p1').x1).toBe(node(start, 'p1').x2);
    expect(node(start, 'p2').width).toBe(0);
    expect(start.native?.name?.op).toBe(0);
    // Mid-way: the leading end is turned past 90 degrees (back face, darker) while the anchored end faces front.
    const mid = ribbonGl29.frame('in', 120, ctx);
    const first = node(mid, 'p0-0').opacity ?? 0;
    const last = node(mid, `p0-${String(RIBBON_GL_SEGMENTS - 1)}`).opacity ?? 0;
    expect(first).toBeGreaterThan(last);
    expect(node(mid, 'p1').x2).toBeGreaterThan(node(mid, 'p1').x1 ?? 0);
    // Landed: every quad spans the full breadth about the axis, face-on.
    const end = ribbonGl29.frame('in', 700, ctx);
    const g = ribbonGlGeometry29(ctx.box);
    for (let i = 0; i < RIBBON_GL_SEGMENTS; i++) {
      const quad = pts(node(end, `p0-${String(i)}`));
      const ys = quad.map(([, y]) => y ?? 0);
      expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThanOrEqual(g.breadth - 0.01);
      expect(node(end, `p0-${String(i)}`).opacity).toBe(1);
    }
    expect(node(end, 'p1')).toMatchObject({ x1: 0, x2: 1100, y1: g.axisY, y2: g.axisY });
    expect(node(end, 'p2').opacity).toBe(0.15);
    expect(end.native).toMatchObject({ name: { op: 1 }, role: { op: 1 }, gl: { p: 0 } });
    expect(ribbonGl29.frame('in', 600, ctx).native?.name?.op).toBe(1);
  });

  it('out: a torsion pulse travels off the far end, then the strip contracts along its centreline', () => {
    expect(ribbonGlTracks29('out', 0)).toMatchObject({ torsionExit: 0, lengthScale: 1, name: 1, role: 1 });
    expect(ribbonGlTracks29('out', 140)).toMatchObject({ lengthScale: 1, name: 0 });
    expect(ribbonGlTracks29('out', 160)['role']).toBe(0);
    expect(ribbonGlTracks29('out', 280)['torsionExit']).toBe(1);
    expect(ribbonGlTracks29('out', 420)).toMatchObject({ torsionExit: 1, lengthScale: 0, name: 0, role: 0 });
    const landed = ribbonGl29.frame('in', 700, ctx);
    expect(ribbonGl29.frame('out', 0, ctx).nodes).toEqual(landed.nodes);
    // While the pulse travels, some quads are turned (dimmer) and the strip is still whole.
    const mid = ribbonGl29.frame('out', 100, ctx);
    const dims = (mid.nodes ?? []).filter((n) => /^p0-\d+$/u.test(n.id) && (n.opacity ?? 1) < 1);
    expect(dims.length).toBeGreaterThan(0);
    expect(node(mid, 'p1').x2).toBe(1100);
    const end = ribbonGl29.frame('out', 420, ctx);
    expect(node(end, 'p1').x2).toBe(node(end, 'p1').x1);
    expect(node(end, 'p2').width).toBe(0);
  });

  it('loops: the first loop frame is the landed frame, and the loop returns to it exactly', () => {
    expect(ribbonGlTracks29('still', 0)).toEqual({ torsionPhase: 0, lightOpacity: 0.08 });
    expect(ribbonGlTracks29('still', 6000)).toEqual({ torsionPhase: 1, lightOpacity: 0.18 });
    expect(ribbonGlTracks29('still', 12000)).toEqual({ torsionPhase: 0, lightOpacity: 0.08 });
    const landed = ribbonGl29.frame('in', 700, ctx);
    expect(ribbonGl29.frame('still', 0, ctx)).toEqual(landed);
    expect(ribbonGl29.frame('still', 12000, ctx)).toEqual(ribbonGl29.frame('still', 0, ctx));
    const mid = ribbonGl29.frame('still', 3000, ctx);
    expect(mid).not.toEqual(landed);
    expect(node(mid, 'p0-light-0').opacity).toBeGreaterThan(0.08);
  });

  it('takeover: one strip remaps from the outgoing spline to its own, and the words exchange in place', () => {
    const t = (ms: number) => ribbonGlTracks29('takeover', ms);
    expect(t(0)).toEqual({ splineMorph: 0, torsionDeg: 30, fromWords: 1, toWords: 0 });
    expect(t(300)).toMatchObject({ fromWords: 1, toWords: 0 });
    expect(t(360)['torsionDeg']).toBe(0);
    expect(t(400)['splineMorph']).toBe(1);
    expect(t(560)['toWords']).toBe(1);
    expect(t(600)).toEqual({ splineMorph: 1, torsionDeg: 0, fromWords: 0, toWords: 1 });
    const from = { ...sampleLtBox29(), width: 900, height: 160 };
    const c = sampleLtContext29({ from });
    const start = ribbonGl29.frame('takeover', 0, c);
    expect(node(start, 'p1')).toMatchObject({ x1: 0, x2: 900, y1: ribbonGlGeometry29(from).axisY });
    expect(start.fromWords).toBe(1);
    const end = ribbonGl29.frame('takeover', 600, c);
    // The landed strip, in this item's own look again (the outgoing look's share, fromInk, back at 0).
    expect(end.nodes).toEqual(ribbonGl29.frame('in', 700, ctx).nodes?.map((n) => ({ ...n, fromInk: 0 })));
    expect(end.fromWords).toBe(0);
    expect(end.native?.name?.op).toBe(1);
  });

  it('Reduced: landed, no loop, a takeover cuts; Calm: ornaments capped at 0.1', () => {
    const reduced = sampleLtContext29({ reduced: true });
    const landed = ribbonGl29.frame('in', 700, ctx);
    expect(ribbonGl29.frame('in', 0, reduced)).toEqual(landed);
    expect(ribbonGl29.frame('still', 4321, reduced)).toEqual(landed);
    expect(ribbonGl29.frame('takeover', 0, reduced).fromWords).toBe(0);
    const calm = sampleLtContext29({ movement: 'calm' });
    for (const [phase, ms] of [
      ['in', 0],
      ['still', 6000],
      ['takeover', 100],
      ['out', 180],
    ] as const)
      for (const o of ornamentOpacities(ribbonGl29.frame(phase, ms, calm)))
        expect(o).toBeLessThanOrEqual(0.1);
  });

  it('describes its 3D parts for the shared kernel with the authored keys (D5-B, sample band)', () => {
    // D5-A -> D5-B: the full design in the ONE unit space (1 unit = 100 authored px, band centre, y up), each
    // channel keyed only at its own authored keys. Three volumes, as before.
    const gpu = ribbonGl29.gpu ?? [];
    expect(gpu.map((v) => [v.id, v.sourceNode, v.geometry, v.profile])).toEqual([
      ['ribbon-gl-p0', 'p0', 'swept-profile', 'flat-ribbon'],
      ['ribbon-gl-p1', 'p1', 'swept-profile', 'rounded-rail'],
      ['ribbon-gl-p2', 'p2', 'swept-profile', 'flat-ribbon'],
    ]);
    const [strip, rail, depth] = gpu;
    if (!strip || !rail || !depth) throw new Error('no volumes');
    const loop = { periodMs: 12000, activeFraction: 1, activePartOnly: true, wordsAffected: false };
    // p0: the strip, its lit faces and its twist.
    expect(strip).toMatchObject({
      position: [-5.5, -0.32032, 0],
      depth: 0.416,
      thickness: 0.02,
      segmentsMax: 64,
      material: { roughness: 0.42, metalness: 0.35, colourRole: 'accent' },
      light: { colourRole: 'text', edge: 'hard', facing: 30 },
      view: { kind: 'perspective', focal: 12, vanish: [0, -0.32032] },
      liveLoop: loop,
    });
    expect(strip.path).toHaveLength(64);
    expect([strip.path[0], strip.path[63]]).toEqual([
      [0, 0, 0],
      [11, 0, 0],
    ]);
    expect(Math.max(...strip.path.map(([, , z]) => z))).toBeCloseTo(0.6, 3);
    expect(strip.assembly).toEqual([
      { p: 0, sweep: 0, twist: 140, lightOpacity: 0.08 },
      { p: 440 / 700, sweep: 1 },
      { p: 460 / 700, twist: 0 },
      { p: 1, sweep: 1, twist: 0 },
    ]);
    expect(strip.exit).toEqual([
      { p: 0, twist: 140, twistWidth: 0.2, twistAt: pulseCentre29(0, 0.2), lightOpacity: 0.08 },
      { p: 140 / 420, sweep: 1 },
      { p: 280 / 420, twistAt: pulseCentre29(1, 0.2) },
      { p: 1, sweep: 0, twistAt: pulseCentre29(1, 0.2) },
    ]);
    expect(strip.takeover).toMatchObject({
      kind: 'continuous-volume-anchor-remap',
      from: 'previous-volume-anchors',
      keyframes: [
        { p: 0, morph: 0, twist: 30, lightOpacity: 0.08 },
        { p: 360 / 600, twist: 0 },
        { p: 400 / 600, morph: 1 },
        { p: 1, morph: 1, twist: 0 },
      ],
    });
    expect(strip.takeover.keyframes).toHaveLength(4);
    expect(strip.liveLoop.keyframes).toEqual([
      { p: 0, twist: 14, twistWidth: 0.25, twistAt: -0.25, lightOpacity: 0.08 },
      { p: 0.5, twistAt: 1.25, lightOpacity: 0.18 },
      { p: 1, twistAt: -0.25, lightOpacity: 0.08 },
    ]);
    // p1: the centreline on the strip's front face.
    expect(rail).toMatchObject({
      position: [-5.5, -0.32032, 0.01832],
      depth: 0.01664,
      segmentsMax: 64,
      material: { colourRole: 'ground' },
      view: strip.view,
      liveLoop: { ...loop, keyframes: [{ p: 0, opacity: 0.6 }] },
    });
    expect(rail.path).toEqual(strip.path);
    expect(rail.assembly).toEqual([
      { p: 0, sweep: 0, opacity: 0.6 },
      { p: 440 / 700, sweep: 1 },
      { p: 1, sweep: 1 },
    ]);
    expect(rail.exit).toEqual([
      { p: 0, opacity: 0.6 },
      { p: 140 / 420, sweep: 1 },
      { p: 1, sweep: 0 },
    ]);
    expect(rail.takeover.keyframes).toEqual([
      { p: 0, morph: 0, opacity: 0.6 },
      { p: 400 / 600, morph: 1 },
      { p: 1, morph: 1 },
    ]);
    // p2: the depth shadow, 12 px behind the strip under p2's stretch of it (the strip's contour 0.02..0.98), spread by
    // the view's ratio; its drawn part ends at the strip's head (a gap from the head to the end).
    expect(depth).toMatchObject({
      depth: 0.052,
      thickness: 0.02,
      segmentsMax: 64,
      material: { colourRole: 'accent' },
      contour: { span: [0.02, 0.98], closed: false },
      view: strip.view,
      liveLoop: { ...loop, keyframes: [{ p: 0, opacity: 0.15 }] },
    });
    // From 2% to 98% of the strip's arc (z 0.037396 there), its x spread by (12 - z + 0.12) / (12 - z).
    expect(depth.position[0]).toBeCloseTo(-5.334553, 6);
    expect(depth.position.slice(1)).toEqual([-0.3796, -0.12]);
    expect(depth.path).toHaveLength(64);
    expect(depth.path[0]?.[0]).toBe(0);
    expect(depth.path[0]?.[2]).toBeCloseTo(0.037396, 6);
    expect(depth.path[63]?.[0]).toBeCloseTo(10.669106, 6);
    expect(depth.path[63]?.[2]).toBeCloseTo(0.037396, 6);
    expect(depth.path.every(([, y]) => y === 0)).toBe(true);
    expect(depth.assembly).toEqual([
      { p: 0, gapAt: 0.5, gapLength: 1 },
      { p: 80 / 700, opacity: 0 },
      { p: 420 / 700, opacity: 0.15 },
      { p: 440 / 700, gapAt: 1, gapLength: 0 },
      { p: 1, gapAt: 1, gapLength: 0, opacity: 0.15 },
    ]);
    expect(depth.exit).toEqual([
      { p: 0, opacity: 0.15 },
      { p: 140 / 420, gapAt: 1, gapLength: 0 },
      { p: 1, gapAt: 0.5, gapLength: 1 },
    ]);
    expect(depth.takeover.keyframes).toEqual([
      { p: 0, morph: 0, opacity: 0.15 },
      { p: 400 / 600, morph: 1 },
      { p: 1, morph: 1 },
    ]);
    for (const v of gpu)
      for (const k of [...v.assembly, ...v.exit, ...v.takeover.keyframes, ...v.liveLoop.keyframes])
        for (const n of Object.values(k)) expect(Number.isFinite(n)).toBe(true);
  });
});
