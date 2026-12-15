import { describe, expect, it } from 'vitest';
import { ltEase29, ltMotion29 } from './contract';
import { ltMotionProblems29, sampleLtBox29, sampleLtContext29 } from './conformance';
import {
  BEAM_GL_TAKEOVER_LIGHT_OPACITY_29,
  beamGl29,
  beamGlGeometry29,
  beamGlGpu29,
  beamGlState29,
} from './beam-gl';
import { ltPhaseP29, ltVolumeChannel29 } from './maxc-shared';

const bold = sampleLtContext29();
const box = sampleLtBox29();
const node = (phase: Parameters<typeof beamGl29.frame>[0], ms: number, id: string, ctx = bold) =>
  beamGl29.frame(phase, ms, ctx).nodes?.find((n) => n.id === id);
const xs = (points: string | undefined) => (points ?? '').split(' ').map((p) => Number(p.split(',')[0]));

describe('beam-gl (Sheared volume, Max) flat twin', () => {
  it('conforms and registers', () => {
    expect(ltMotionProblems29(beamGl29)).toEqual([]);
    expect(ltMotionProblems29(beamGl29, sampleLtContext29({ movement: 'calm' }))).toEqual([]);
    expect(ltMotionProblems29(beamGl29, sampleLtContext29({ reduced: true }))).toEqual([]);
    expect(ltMotion29('beam-gl')).toBe(beamGl29);
    expect(beamGl29.sha256.startsWith('09c6591c')).toBe(true);
  });

  it('in: extrusion, advance and shear at start / mid / end', () => {
    const s = (ms: number) => beamGlState29('in', ms, bold);
    expect([s(0).extrusion, s(0).advance, s(0).shear]).toEqual([0, 0, 0.12]);
    expect(s(210).extrusion).toBeCloseTo(ltEase29(0.5), 12);
    expect(s(210).advance).toBeCloseTo(ltEase29(0.5), 12);
    expect(s(230).shear).toBeCloseTo(0.12 + (0.02 - 0.12) * ltEase29(0.5), 12);
    expect([s(420).extrusion, s(420).advance, s(460).shear]).toEqual([1, 1, 0.02]);
    expect([s(700).extrusion, s(700).advance, s(700).shear]).toEqual([1, 1, 0.02]);
    // Words: name 0 until 240, 1 at 500; role 0 until 300, 1 at 560.
    expect([s(240).name, s(500).name, s(300).role, s(560).role]).toEqual([0, 1, 0, 1]);
  });

  it('in: the volume really extrudes from its left end and the end face advances with it', () => {
    const front0 = xs(node('in', 0, 'p0-front')?.points);
    expect(front0[1]).toBeCloseTo(front0[0] ?? 0, 1);
    const front = xs(node('in', 420, 'p0-front')?.points);
    expect(front[2]).toBeCloseTo(0.96 * box.width, 0);
    const end = xs(node('in', 420, 'p2')?.points);
    // The landed end face spans x 0.96..1.0 of the band (its back edge projected), as in the JSON parts.
    expect(Math.min(...end)).toBeCloseTo(0.96 * box.width, 0);
    expect(Math.max(...end)).toBeGreaterThan(0.99 * box.width);
    // Shear 0.12 at 0 ms leans the cross-section: the front face's top is right of its bottom.
    const g = beamGlGeometry29(beamGlState29('in', 100, bold), box, undefined);
    expect((g.front[0]?.[0] ?? 0) - (g.front[3]?.[0] ?? 0)).toBeGreaterThan(0);
  });

  it('out: depth collapses first, then the length goes to zero', () => {
    const s = (ms: number) => beamGlState29('out', ms, bold);
    expect([s(0).depthScale, s(0).lengthScale, s(0).name, s(0).role]).toEqual([1, 1, 1, 1]);
    expect(s(120).depthScale).toBeCloseTo(1 - ltEase29(0.5), 12);
    expect(s(300).lengthScale).toBeCloseTo(1 - ltEase29(0.5), 12);
    expect([s(240).depthScale, s(180).lengthScale, s(140).name, s(160).role]).toEqual([0, 1, 0, 0]);
    expect([s(420).depthScale, s(420).lengthScale]).toEqual([0, 0]);
    const g = beamGlGeometry29(s(240), box, undefined);
    // Depth 0: the top face has no height.
    expect(g.top[0]?.[1]).toBeCloseTo(g.top[3]?.[1] ?? 0, 6);
    const end = beamGlGeometry29(s(420), box, undefined);
    expect(end.front[1]?.[0]).toBeCloseTo(end.front[0]?.[0] ?? 0, 6);
  });

  it('takeover: the cross-section morphs from the outgoing band, the light crosses, words exchange', () => {
    const from = { ...box, height: 160, width: 900 };
    const ctx = sampleLtContext29({ from });
    const s = (ms: number) => beamGlState29('takeover', ms, ctx);
    expect([s(0).morph, s(360).morph, s(600).morph]).toEqual([0, 1, 1]);
    expect(s(180).morph).toBeCloseTo(ltEase29(0.5), 12);
    expect([s(100).lightFront, s(420).lightFront]).toEqual([0, 1]);
    expect(s(260).lightFront).toBeCloseTo(ltEase29(0.5), 12);
    expect(s(260).lightOpacity).toBe(BEAM_GL_TAKEOVER_LIGHT_OPACITY_29);
    expect([s(300).fromWords, s(600).fromWords, s(300).name, s(560).name]).toEqual([1, 0, 0, 1]);
    const start = beamGlGeometry29(s(0), box, from);
    expect(start.front[2]?.[1]).toBeCloseTo(0.87 * 160, 6);
    const end = beamGlGeometry29(s(600), box, from);
    expect(end.front[2]?.[1]).toBeCloseTo(0.87 * box.height, 6);
    expect(beamGl29.frame('takeover', 0, ctx).fromWords).toBe(1);
  });

  it('loop: one light front crosses and returns without moving the bounds', () => {
    const s = (ms: number) => beamGlState29('still', ms, bold);
    expect([s(0).lightFront, s(0).lightOpacity]).toEqual([0, 0.08]);
    expect([s(6000).lightFront, s(6000).lightOpacity]).toEqual([1, 0.2]);
    expect(s(3000).lightOpacity).toBeCloseTo(0.08 + 0.12 * ltEase29(0.5), 12);
    expect(s(12000)).toEqual(s(0));
    expect(node('still', 6000, 'p0-front')?.points).toBe(node('still', 0, 'p0-front')?.points);
    expect(node('still', 0, 'p0-light')?.d).not.toBe(node('still', 6000, 'p0-light')?.d);
  });

  it('calm crossfades under maxOrnamentOpacity on a 24 s loop; reduced lands and cuts', () => {
    const calm = sampleLtContext29({ movement: 'calm' });
    expect(beamGlState29('in', 250, calm).name).toBe(1);
    expect(beamGlState29('out', 180, calm).name).toBe(0);
    for (const ms of [0, 6000, 12000, 18000])
      for (const n of beamGl29.frame('still', ms, calm).nodes ?? [])
        expect(n.opacity ?? 0).toBeLessThanOrEqual(0.1);
    expect(beamGlState29('still', 12000, calm).lightFront).toBe(1);
    const reduced = sampleLtContext29({ reduced: true });
    expect(beamGl29.frame('in', 0, reduced)).toEqual(beamGl29.frame('in', 700, bold));
    expect(beamGl29.frame('takeover', 0, reduced).fromWords).toBe(0);
    expect(beamGlState29('out', 0, reduced).ornament).toBe(0);
  });

  it('hides the reviewed lt-beam shader and never draws words', () => {
    expect(beamGl29.frame('still', 0, bold).native?.gl).toEqual({ p: 0 });
    for (const n of beamGl29.scene(bold)) expect(['p0', 'p1', 'p2']).toContain(n.part);
  });

  it('gpu: one swept p0 volume carrying the JSON key times verbatim', () => {
    const [volume] = beamGl29.gpu ?? [];
    expect(beamGl29.gpu).toHaveLength(1);
    expect(volume?.sourceNode).toBe('p0');
    expect(volume?.assembly.map((k) => [k.p, k.scaleX])).toEqual([
      [0, 0],
      [0.6, 1],
      [1, 1],
    ]);
    const exit = volume?.exit ?? [];
    expect(ltVolumeChannel29(exit, 'scaleZ', 0)).toBe(1);
    expect(ltVolumeChannel29(exit, 'scaleZ', 240 / 420)).toBe(0);
    expect(ltVolumeChannel29(exit, 'scaleX', ltPhaseP29(180, 420))).toBe(1);
    expect(ltVolumeChannel29(exit, 'scaleX', 0.1)).toBe(1);
    expect(ltVolumeChannel29(exit, 'scaleX', 1)).toBe(0);
    expect(volume?.takeover.keyframes.map((k) => k.p)).toEqual([0, 0.6, 1]);
    expect(volume?.liveLoop.periodMs).toBe(12000);
    expect(beamGlGpu29({ ...box, width: 2200 })[0]?.path[1]?.[0]).toBeCloseTo(
      2 * (volume?.path[1]?.[0] ?? 0),
      6,
    );
  });
});
