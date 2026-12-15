import { describe, expect, it } from 'vitest';
import { ltEase29, ltMotion29 } from './contract';
import { ltMotionProblems29, sampleLtBox29, sampleLtContext29 } from './conformance';
import { goldThread29, goldThreadGeometry29, goldThreadGpu29, goldThreadState29 } from './gold-thread';
import { beamGl29 } from './beam-gl';
import { ltVolumeChannel29 } from './maxc-shared';

const bold = sampleLtContext29();
const box = sampleLtBox29();
const perimeter = 2 * (0.98 * box.width + 0.96 * box.height);
const gap = 0.2 * box.width;
const bridged = (g: { hairline: readonly (readonly (readonly [number, number])[])[] }) =>
  g.hairline.reduce((sum, [a, b]) => sum + (b?.[0] ?? 0) - (a?.[0] ?? 0), 0);
const geometry = (phase: Parameters<typeof goldThread29.frame>[0], ms: number, ctx = bold) =>
  goldThreadGeometry29(goldThreadState29(phase, ms, ctx), ctx.box, ctx.from);

describe('gold-thread (Extruded frame, Max) flat twin', () => {
  it('conforms and registers', () => {
    expect(ltMotionProblems29(goldThread29)).toEqual([]);
    expect(ltMotionProblems29(goldThread29, sampleLtContext29({ movement: 'calm' }))).toEqual([]);
    expect(ltMotionProblems29(goldThread29, sampleLtContext29({ reduced: true }))).toEqual([]);
    expect(ltMotion29('gold-thread')).toBe(goldThread29);
    expect(goldThread29.sha256.startsWith('18490e5e')).toBe(true);
  });

  it('in: rails grow at the joints, depth reaches 5 px, the gap opens and remains', () => {
    const s = (ms: number) => goldThreadState29('in', ms, bold);
    expect([s(0).railBuild, s(0).depthPx, s(0).gapProgress]).toEqual([0, 0, 0]);
    expect(s(230).railBuild).toBeCloseTo(ltEase29(0.5), 12);
    expect(s(160).depthPx).toBeCloseTo(5 * ltEase29(0.5), 12);
    expect(s(230).gapProgress).toBeCloseTo(ltEase29(0.5), 12);
    expect([s(460).railBuild, s(320).depthPx, s(460).gapProgress]).toEqual([1, 5, 1]);
    expect([s(700).railBuild, s(700).depthPx, s(700).gapProgress]).toEqual([1, 5, 1]);
    expect([s(240).name, s(500).name, s(300).role, s(560).role]).toEqual([0, 1, 0, 1]);
    expect(geometry('in', 0).railLength).toBe(0);
    // At 0 the hairline closes the gap; landed, it is open and the rails stop at the gap's ends.
    expect(bridged(geometry('in', 0))).toBeCloseTo(gap, 6);
    expect(geometry('in', 700).hairline).toHaveLength(0);
    expect(geometry('in', 700).railLength).toBeCloseTo(perimeter - gap, 6);
    // Half-way, each joint has grown half of its arms: half of the open contour.
    expect(geometry('in', 230).railLength).toBeCloseTo((perimeter - gap) * ltEase29(0.5), 6);
  });

  it('in: depth faces have no width at 0 px and real width at 5 px', () => {
    const flat = geometry('in', 460).depth[0] ?? [];
    expect(flat).toHaveLength(4);
    const area = (q: readonly (readonly [number, number])[]) =>
      Math.abs(
        q.reduce((sum, [x, y], i) => {
          const [nx, ny] = q[(i + 1) % q.length] ?? [0, 0];
          return sum + x * ny - nx * y;
        }, 0) / 2,
      );
    expect(
      area(
        goldThreadGeometry29({ ...goldThreadState29('in', 700, bold), depthPx: 0 }, box, undefined)
          .depth[0] ?? [],
      ),
    ).toBeCloseTo(0, 6);
    expect(area(geometry('in', 700).depth[0] ?? [])).toBeGreaterThan(1);
  });

  it('out: the gap expands along the rails, the depth flattens, the back plane fades', () => {
    const s = (ms: number) => goldThreadState29('out', ms, bold);
    expect([s(0).gapLength, s(80).depthPx, s(160).plane, s(0).name]).toEqual([0.05, 5, 1, 1]);
    expect(s(130).gapLength).toBeCloseTo(0.05 + 0.95 * ltEase29(0.5), 12);
    expect(s(200).depthPx).toBeCloseTo(5 - 5 * ltEase29(0.5), 12);
    expect(s(290).plane).toBeCloseTo(1 - ltEase29(0.5), 12);
    expect([s(260).gapLength, s(320).depthPx, s(420).plane, s(140).name, s(160).role]).toEqual([
      1, 0, 0, 0, 0,
    ]);
    expect(geometry('out', 0).railLength).toBeCloseTo(perimeter - gap, 6);
    expect(geometry('out', 260).railLength).toBe(0);
    expect(geometry('out', 420).front).toHaveLength(0);
  });

  it('takeover: the corners morph from the outgoing contour while the gap opens at its new joint', () => {
    const from = { ...box, width: 800, height: 150 };
    const ctx = sampleLtContext29({ from });
    const s = (ms: number) => goldThreadState29('takeover', ms, ctx);
    expect([s(0).morph, s(380).morph, s(600).morph]).toEqual([0, 1, 1]);
    expect(s(190).morph).toBeCloseTo(ltEase29(0.5), 12);
    expect([s(0).gapProgress, s(460).gapProgress]).toEqual([0, 1]);
    expect(s(230).gapProgress).toBeCloseTo(ltEase29(0.5), 12);
    expect([s(0).fromWords, s(600).fromWords, s(300).name, s(560).name]).toEqual([1, 0, 0, 1]);
    const start = geometry('takeover', 0, ctx);
    const end = geometry('takeover', 600, ctx);
    const right = (g: typeof start) => Math.max(...g.front.flat().map(([x]) => x));
    expect(right(start)).toBeCloseTo(0.99 * 800, 6);
    expect(right(end)).toBeCloseTo(0.99 * box.width, 6);
    expect(bridged(start)).toBeCloseTo(0.2 * 800, 6);
    expect(goldThread29.frame('takeover', 0, ctx).fromWords).toBe(1);
  });

  it('loop: a dim reflected segment circulates the open rail contour and returns', () => {
    const s = (ms: number) => goldThreadState29('still', ms, bold);
    expect([s(0).highlight, s(0).lightOpacity]).toEqual([0, 0.08]);
    expect([s(6000).highlight, s(6000).lightOpacity]).toEqual([1, 0.18]);
    expect(s(3000).highlight).toBeCloseTo(ltEase29(0.5), 12);
    expect(s(12000)).toEqual(s(0));
    const lit = (ms: number) => geometry('still', ms).highlight.flat();
    expect(lit(0)).not.toEqual(lit(3000));
    expect(geometry('still', 3000).front).toEqual(geometry('still', 0).front);
  });

  it('calm crossfades under maxOrnamentOpacity; reduced lands and cuts', () => {
    const calm = sampleLtContext29({ movement: 'calm' });
    expect(goldThreadState29('in', 250, calm).name).toBe(1);
    for (const ms of [0, 6000, 12000])
      for (const n of goldThread29.frame('still', ms, calm).nodes ?? [])
        expect(n.opacity ?? 0).toBeLessThanOrEqual(0.1);
    const reduced = sampleLtContext29({ reduced: true });
    expect(goldThread29.frame('in', 0, reduced)).toEqual(goldThread29.frame('in', 700, bold));
    expect(goldThread29.frame('takeover', 0, reduced).fromWords).toBe(0);
  });

  it('hides the reviewed thread vector and stays structurally distinct from beam-gl', () => {
    expect(goldThread29.frame('in', 0, bold).native?.lottie).toBe(0);
    const kinds = (m: typeof beamGl29) => m.scene(bold).map((n) => `${n.part}:${n.kind}`);
    expect(kinds(goldThread29)).not.toEqual(kinds(beamGl29));
    expect(goldThread29.gpu?.map((v) => v.geometry)).not.toEqual(beamGl29.gpu?.map((v) => v.geometry));
  });

  it('gpu: eight joint-anchored rail arms and the back plane, JSON key times verbatim', () => {
    const volumes = goldThread29.gpu ?? [];
    expect(volumes).toHaveLength(9);
    const arm = volumes[0];
    expect(arm?.sourceNode).toBe('p0');
    const assembly = arm?.assembly ?? [];
    expect(ltVolumeChannel29(assembly, 'scaleX', 0)).toBe(0);
    expect(ltVolumeChannel29(assembly, 'scaleX', 460 / 700)).toBe(1);
    expect(ltVolumeChannel29(assembly, 'scaleZ', 320 / 700)).toBe(1);
    expect(arm?.exit.map((k) => [k.p, k.scaleZ])).toEqual([
      [0.190476, 1],
      [0.761905, 0],
      [1, 0],
    ]);
    const plane = volumes[8];
    expect(plane?.sourceNode).toBe('p2');
    expect(plane?.exit.map((k) => k.opacity)).toEqual([
      1,
      1,
      1,
      expect.closeTo(1 - ltEase29(160 / 260), 12),
      0,
    ]);
    expect(goldThreadGpu29({ ...box, height: 416 }).length).toBe(9);
  });
});
