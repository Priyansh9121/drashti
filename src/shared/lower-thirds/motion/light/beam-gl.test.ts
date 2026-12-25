import { describe, expect, it } from 'vitest';
import { ltEase29, ltMotion29 } from '../kit/contract';
import { ltMotionProblems29, sampleLtBox29, sampleLtContext29 } from '../kit/conformance';
import {
  BEAM_GL_END_PLATE_29,
  BEAM_GL_TAKEOVER_LIGHT_OPACITY_29,
  beamGl29,
  beamGlGeometry29,
  beamGlGpu29,
  beamGlState29,
} from './beam-gl';
import type { VolumeKeyframe29 } from '../../templates/lower-third-template-types';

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

  it('gpu (D5-B): the volume, its front edge and its end face, carrying the JSON key times verbatim', () => {
    const volumes = beamGl29.gpu ?? [];
    expect(volumes).toHaveLength(3);
    expect(volumes.map((v) => [v.id, v.sourceNode, v.geometry, v.profile, v.material.colourRole])).toEqual([
      ['beam-gl-p0', 'p0', 'swept-profile', 'flat-ribbon', 'accent'],
      ['beam-gl-p1', 'p1', 'swept-profile', 'flat-ribbon', 'text'],
      ['beam-gl-p2', 'p2', 'swept-profile', 'flat-ribbon', 'accent'],
    ]);
    const [p0, p1, p2] = volumes;
    if (!p0 || !p1 || !p2) return;
    const keyed = (keys: readonly VolumeKeyframe29[], channel: keyof VolumeKeyframe29) =>
      keys.flatMap((key) => (key[channel] === undefined ? [] : [[key.p, key[channel]]]));
    const aspect = box.width / box.height;
    const span = p0.path[1]?.[0] ?? 0;
    const length2 = p2.path[1]?.[0] ?? 0;
    // in: extrusionProgress draws p0 and p1 on from the left end (sweep); shear leans all three.
    for (const v of [p0, p1])
      expect(keyed(v.assembly, 'sweep')).toEqual([
        [0, 0],
        [420 / 700, 1],
        [1, 1],
      ]);
    for (const v of [p0, p1, p2])
      expect(keyed(v.assembly, 'skewX')).toEqual([
        [0, 0.12 * aspect],
        [460 / 700, 0.02 * aspect],
        [1, 0.02 * aspect],
      ]);
    expect(keyed(p0.assembly, 'lightOpacity')).toEqual([
      [0, 0],
      [420 / 700, 0.08],
      [1, 0.08],
    ]);
    // advanceProgress: the end face rides the head (drawn to it plus the plate, cut up to it).
    expect(keyed(p2.assembly, 'sweep')).toEqual([
      [0, BEAM_GL_END_PLATE_29 / length2],
      [420 / 700, 1],
      [1, 1],
    ]);
    expect(keyed(p2.assembly, 'gapAt')).toEqual([
      [0, -0.5],
      [420 / 700, span / length2 - 0.5],
      [1, span / length2 - 0.5],
    ]);
    // out: depthScale collapses the depth, then lengthScale draws the volume back to its left end.
    for (const v of [p0, p2])
      expect(keyed(v.exit, 'scaleZ')).toEqual([
        [0, 1],
        [240 / 420, 0],
        [1, 0],
      ]);
    for (const v of [p0, p1])
      expect(keyed(v.exit, 'sweep')).toEqual([
        [180 / 420, 1],
        [1, 0],
      ]);
    // takeover: crossSectionMorph on every volume; the light front crosses at the loop's peak opacity.
    for (const v of [p0, p1, p2])
      expect(keyed(v.takeover.keyframes, 'morph')).toEqual([
        [0, 0],
        [360 / 600, 1],
        [1, 1],
      ]);
    expect(keyed(p0.takeover.keyframes, 'lightAt')).toEqual([
      [100 / 600, 0],
      [420 / 600, 1],
      [1, 1],
    ]);
    expect(keyed(p0.takeover.keyframes, 'lightOpacity')).toEqual([[0, BEAM_GL_TAKEOVER_LIGHT_OPACITY_29]]);
    // loop: one light front crosses and returns; the bounds stay.
    expect(p0.liveLoop.periodMs).toBe(12000);
    expect(keyed(p0.liveLoop.keyframes, 'lightAt')).toEqual([
      [0, 0],
      [0.5, 1],
      [1, 0],
    ]);
    expect(keyed(p0.liveLoop.keyframes, 'lightOpacity')).toEqual([
      [0, 0.08],
      [0.5, 0.2],
      [1, 0.08],
    ]);
    // Landed: p0 and p1 whole (sweep at rest), the end plate drawn just past the head.
    expect([p0, p1, p2].map((v) => keyed(v.liveLoop.keyframes, 'sweep'))).toEqual([[], [], [[0, 1]]]);
    expect(keyed(p2.liveLoop.keyframes, 'gapAt')).toEqual([[0, span / length2 - 0.5]]);
    expect(beamGlGpu29({ ...box, width: 2200 })[0]?.path[1]?.[0]).toBeCloseTo(2 * span, 6);
  });
});
