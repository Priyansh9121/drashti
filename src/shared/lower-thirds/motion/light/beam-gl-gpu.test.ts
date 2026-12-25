import { describe, expect, it } from 'vitest';
import type { TemplateVolume29, VolumeKeyframe29 } from '../../templates/lower-third-template-types';
import { ORNAMENT_VOLUME_PROFILES } from '../../volumes/max-ornament';
import {
  BEAM_GL_DEPTH_PX_1080,
  BEAM_GL_EDGE_OPACITY_29,
  BEAM_GL_END_PLATE_29,
  BEAM_GL_FOCAL_PX_1080,
  BEAM_GL_LIGHT_WIDTH_29,
  BEAM_GL_TAKEOVER_LIGHT_OPACITY_29,
  BEAM_GL_TRACKS_29,
  beamGl29,
  beamGlGeometry29,
  beamGlGpu29,
  beamGlState29,
} from './beam-gl';
import { ltMotionProblems29, sampleLtBox29, sampleLtContext29 } from '../kit/conformance';
import type { LtBox29, LtKey29, LtMotionPhase29 } from '../kit/contract';
import {
  LT_GPU_SECTION_MIN_29,
  ltGpuChannel29,
  ltGpuLength29,
  ltGpuPoint29,
  ltGpuProblems29,
  ltGpuSpace29,
  type LtGpuChannel29,
} from './gpu';
import {
  MAXC_TRIANGLE_BUDGET_29,
  maxcBands29,
  maxcDrawn29,
  maxcRibbonPoint29,
  maxcTriangles29,
  maxcTwinPrint29,
  maxcWithoutFromInk29,
} from './maxc-gpu-test-kit';

const T = BEAM_GL_TRACKS_29;
const bold = sampleLtContext29();
const volumesOf = (box: LtBox29) => {
  const [p0, p1, p2] = beamGlGpu29(box);
  if (!p0 || !p1 || !p2) throw new Error('beam-gl has three volumes');
  return { p0, p1, p2 };
};
const listOf = (volume: TemplateVolume29, phase: LtMotionPhase29): readonly VolumeKeyframe29[] =>
  phase === 'in'
    ? volume.assembly
    : phase === 'out'
      ? volume.exit
      : phase === 'takeover'
        ? volume.takeover.keyframes
        : volume.liveLoop.keyframes;
const lengthOf = (phase: LtMotionPhase29) =>
  phase === 'in' ? T.in.ms : phase === 'out' ? T.out.ms : phase === 'takeover' ? T.takeover.ms : T.loop.ms;
/** [p, value] wherever a key gives the channel. */
const keyed = (keys: readonly VolumeKeyframe29[], channel: LtGpuChannel29) =>
  keys.flatMap((key) => (key[channel] === undefined ? [] : [[key.p, key[channel]]]));
/** A JSON track as [p, value] keys of a phase, its values mapped. */
const authored = (keys: readonly LtKey29[], ms: number, map = (v: number) => v) =>
  keys.map((key) => [key.atMs / ms, map(key.value)]);
const expectKeys = (actual: unknown[][], expected: unknown[][]) => {
  expect(actual).toHaveLength(expected.length);
  actual.forEach((pair, i) => {
    expect(pair[0]).toBeCloseTo(expected[i]?.[0] as number, 12);
    expect(pair[1]).toBeCloseTo(expected[i]?.[1] as number, 12);
  });
};

describe('beam-gl (Sheared volume, Max) on the GPU: the full design', () => {
  it('builds its volumes per band inside the GPU contract and conforms on three bands; gpu is the sample band', () => {
    for (const box of maxcBands29()) {
      expect(ltGpuProblems29(beamGlGpu29(box))).toEqual([]);
      for (const more of [{}, { movement: 'calm' as const }, { reduced: true }])
        expect(ltMotionProblems29(beamGl29, sampleLtContext29({ ...more, box }))).toEqual([]);
      expect(beamGl29.gpuFor?.(box)).toEqual(beamGlGpu29(box));
    }
    expect(beamGl29.gpu).toEqual(beamGlGpu29(sampleLtBox29()));
    expect(JSON.stringify(beamGlGpu29(sampleLtBox29()))).toBe(JSON.stringify(beamGlGpu29(sampleLtBox29())));
  });

  it("is three volumes in the kernel's words: the volume, its text-ink front edge and its end face, in perspective", () => {
    const box = sampleLtBox29();
    const { p0, p1, p2 } = volumesOf(box);
    expect(
      [p0, p1, p2].map((v) => [v.id, v.sourceNode, v.geometry, v.profile, v.material.colourRole]),
    ).toEqual([
      ['beam-gl-p0', 'p0', 'swept-profile', 'flat-ribbon', 'accent'],
      ['beam-gl-p1', 'p1', 'swept-profile', 'flat-ribbon', 'text'],
      ['beam-gl-p2', 'p2', 'swept-profile', 'flat-ribbon', 'accent'],
    ]);
    for (const v of [p0, p1, p2]) {
      expect(ORNAMENT_VOLUME_PROFILES).toContain(v.profile);
      expect(v.view).toEqual(p0.view);
      expect(v.position).toEqual(p0.position);
    }
    // The flat twin's own perspective: its focal length, and its vanishing point (in units).
    const space = ltGpuSpace29(box);
    expect(p0.view?.kind).toBe('perspective');
    if (p0.view?.kind !== 'perspective') return;
    expect(p0.view.focal).toBe(ltGpuLength29(BEAM_GL_FOCAL_PX_1080));
    // The volume: as tall as the front face (0.81..0.87 of the band), BEAM_GL_DEPTH_PX_1080 deep, 0.96 of it long.
    expect(p0.depth).toBeCloseTo(
      ltGpuPoint29(space, 0, 0.81 * box.height)[1] - ltGpuPoint29(space, 0, 0.87 * box.height)[1],
      12,
    );
    expect(p0.thickness).toBe(ltGpuLength29(BEAM_GL_DEPTH_PX_1080));
    expect(p0.path[1]?.[0]).toBeCloseTo((0.96 * box.width) / space.bandPxPerUnit, 12);
    expect(p0.light).toEqual({ colourRole: 'text', edge: 'hard' });
    expect([p1.light, p2.light]).toEqual([undefined, undefined]);
    // The edge: the line's stroke, on the front face; the end plate: p0's section, just past its head.
    expect(p1.depth).toBeCloseTo((0.008 * box.height) / space.bandPxPerUnit, 12);
    expect(p1.thickness).toBe(LT_GPU_SECTION_MIN_29);
    expect([p2.depth, p2.thickness]).toEqual([p0.depth, p0.thickness]);
    expect(p2.path[1]?.[0]).toBeCloseTo((p0.path[1]?.[0] ?? 0) + BEAM_GL_END_PLATE_29, 12);
  });

  it("landed, it projects onto the flat twin's faces on every band", () => {
    for (const box of maxcBands29()) {
      const space = ltGpuSpace29(box);
      const flat = beamGlGeometry29(beamGlState29('still', 0, bold), box, undefined);
      const u = ([x, y]: readonly [number, number]) => ltGpuPoint29(space, x, y);
      const { p0, p1, p2 } = volumesOf(box);
      const skewX = ltGpuChannel29(p0.liveLoop.keyframes, 'skewX', 0) ?? 0;
      const drawn = (v: TemplateVolume29, along: number, across: number, toward: number) =>
        maxcDrawn29(v, maxcRibbonPoint29(v, along, across, toward), { skewX });
      const head = (p2.path[1]?.[0] ?? 0) - BEAM_GL_END_PLATE_29;
      const at = head / (p2.path[1]?.[0] ?? 1);
      const pairs: [readonly [number, number], readonly [number, number] | undefined][] = [
        // Front face (z 0): top-left, top-right, bottom-right, bottom-left.
        [drawn(p0, 0, 1, 1), flat.front[0]],
        [drawn(p0, 1, 1, 1), flat.front[1]],
        [drawn(p0, 1, -1, 1), flat.front[2]],
        [drawn(p0, 0, -1, 1), flat.front[3]],
        // The top face's back edge, at the volume's depth.
        [drawn(p0, 1, 1, -1), flat.top[2]],
        [drawn(p0, 0, 1, -1), flat.top[3]],
        // The front edge line.
        [drawn(p1, 0, 0, -1), flat.edge[0]],
        [drawn(p1, 1, 0, -1), flat.edge[1]],
        // The end face, where the plate meets the volume's head.
        [drawn(p2, at, 1, 1), flat.end[0]],
        [drawn(p2, at, -1, 1), flat.end[1]],
        [drawn(p2, at, -1, -1), flat.end[2]],
        [drawn(p2, at, 1, -1), flat.end[3]],
      ];
      for (const [gpu, twin] of pairs) {
        expect(twin).toBeDefined();
        const [x, y] = u(twin ?? [0, 0]);
        expect(gpu[0]).toBeCloseTo(x, 9);
        expect(gpu[1]).toBeCloseTo(y, 9);
      }
    }
  });

  it('keys every channel at its JSON times, verbatim', () => {
    const box = sampleLtBox29();
    const aspect = box.width / box.height;
    const { p0, p1, p2 } = volumesOf(box);
    const span = p0.path[1]?.[0] ?? 0;
    const length2 = p2.path[1]?.[0] ?? 1;
    // in: extrusionProgress draws on p0 and p1, advanceProgress the end plate; shear leans all three.
    expectKeys(keyed(p0.assembly, 'sweep'), authored(T.in.extrusionProgress, T.in.ms));
    expectKeys(keyed(p1.assembly, 'sweep'), authored(T.in.extrusionProgress, T.in.ms));
    for (const v of [p0, p1, p2])
      expectKeys(
        keyed(v.assembly, 'skewX'),
        authored(T.in.shear, T.in.ms, (s) => s * aspect),
      );
    expectKeys(
      keyed(p2.assembly, 'sweep'),
      authored(T.in.advanceProgress, T.in.ms, (a) => (a * span + BEAM_GL_END_PLATE_29) / length2),
    );
    expectKeys(
      keyed(p2.assembly, 'gapAt'),
      authored(T.in.advanceProgress, T.in.ms, (a) => (a * span) / length2 - 0.5),
    );
    expectKeys(
      keyed(p0.assembly, 'lightOpacity'),
      authored(T.in.extrusionProgress, T.in.ms, (e) => e * 0.08),
    );
    // out: lengthScale draws them back, depthScale collapses the depth.
    expectKeys(keyed(p0.exit, 'sweep'), authored(T.out.lengthScale, T.out.ms));
    expectKeys(keyed(p1.exit, 'sweep'), authored(T.out.lengthScale, T.out.ms));
    expectKeys(keyed(p0.exit, 'scaleZ'), authored(T.out.depthScale, T.out.ms));
    expectKeys(keyed(p2.exit, 'scaleZ'), authored(T.out.depthScale, T.out.ms));
    expectKeys(
      keyed(p2.exit, 'sweep'),
      authored(T.out.lengthScale, T.out.ms, (a) => (a * span + BEAM_GL_END_PLATE_29) / length2),
    );
    // takeover: crossSectionMorph morphs all three; the light front crosses.
    for (const v of [p0, p1, p2])
      expectKeys(keyed(v.takeover.keyframes, 'morph'), authored(T.takeover.crossSectionMorph, T.takeover.ms));
    expectKeys(keyed(p0.takeover.keyframes, 'lightAt'), authored(T.takeover.lightFront, T.takeover.ms));
    expectKeys(keyed(p0.takeover.keyframes, 'lightOpacity'), [[0, BEAM_GL_TAKEOVER_LIGHT_OPACITY_29]]);
    // loop: one light front crosses and returns; nothing else moves.
    expectKeys(keyed(p0.liveLoop.keyframes, 'lightAt'), authored(T.loop.lightFront, T.loop.ms));
    expectKeys(keyed(p0.liveLoop.keyframes, 'lightOpacity'), authored(T.loop.lightOpacity, T.loop.ms));
    expect([p0, p1, p2].map((v) => v.liveLoop.activePartOnly)).toEqual([true, false, false]);
    expect(p0.liveLoop.periodMs).toBe(T.loop.ms);
    for (const v of [p0, p1, p2])
      for (const phase of ['in', 'out', 'takeover', 'still'] as const) {
        const keys = listOf(v, phase);
        expect(keys[0]?.p).toBe(0);
        expect(keys[keys.length - 1]?.p).toBe(1);
        expect(keys.map((key) => key.z)).toEqual(keys.map(() => 0));
      }
  });

  it("every channel follows the flat twin's state through every phase", () => {
    for (const box of maxcBands29()) {
      const aspect = box.width / box.height;
      const { p0, p1, p2 } = volumesOf(box);
      const span = p0.path[1]?.[0] ?? 0;
      const length2 = p2.path[1]?.[0] ?? 1;
      for (const phase of ['in', 'out', 'takeover', 'still'] as const) {
        const length = lengthOf(phase);
        for (let i = 0; i <= 120; i++) {
          const ms = (length * i) / 120;
          const s = beamGlState29(phase, ms, bold);
          const read = (v: TemplateVolume29, channel: LtGpuChannel29) =>
            ltGpuChannel29(listOf(v, phase), channel, ms / length) ?? Number.NaN;
          const drawn = s.extrusion * s.lengthScale;
          const end = s.advance * s.lengthScale;
          const close = (v: TemplateVolume29, channel: LtGpuChannel29, value: number) =>
            expect(read(v, channel), `${v.id} ${phase}@${String(ms)} ${channel}`).toBeCloseTo(value, 9);
          close(p0, 'sweep', drawn);
          close(p1, 'sweep', drawn);
          close(p2, 'sweep', (end * span + BEAM_GL_END_PLATE_29) / length2);
          close(p2, 'gapAt', (end * span) / length2 - 0.5);
          close(p2, 'gapLength', 1);
          for (const v of [p0, p1, p2]) close(v, 'skewX', s.shear * aspect);
          close(p0, 'scaleZ', s.depthScale);
          close(p2, 'scaleZ', s.depthScale);
          close(p1, 'scaleZ', 1);
          // The flat twin's lit slice sits lightFront of the way along the drawn part; it moves only while the
          // volume is whole, so lightFront of the whole path is the same place.
          if (drawn < 1) expect(s.lightFront).toBe(0);
          close(p0, 'lightAt', s.lightFront);
          close(p0, 'lightWidth', BEAM_GL_LIGHT_WIDTH_29);
          close(p0, 'lightOpacity', s.lightOpacity);
          close(p0, 'opacity', 1);
          close(p1, 'opacity', BEAM_GL_EDGE_OPACITY_29);
          close(p2, 'opacity', 1);
          if (phase === 'takeover') for (const v of [p0, p1, p2]) close(v, 'morph', s.morph);
        }
      }
    }
  });

  it("a takeover's previous volumes pair with these by id and path, so the kernel morphs each", () => {
    const box = sampleLtBox29();
    const from = { ...box, width: 900, height: 160, x: 40, y: -20 };
    const here = beamGlGpu29(box);
    const there = beamGlGpu29(from);
    expect(there.map((v) => v.id)).toEqual(here.map((v) => v.id));
    expect(there.map((v) => v.path.length)).toEqual(here.map((v) => v.path.length));
    expect(ltGpuProblems29(there)).toEqual([]);
  });

  it('keeps within the Max triangle budget on every band', () => {
    for (const box of maxcBands29()) {
      const count = maxcTriangles29(beamGlGpu29(box));
      expect(count).toBeGreaterThan(0);
      expect(count).toBeLessThanOrEqual(MAXC_TRIANGLE_BUDGET_29);
    }
  });

  it('leaves the Pro flat twin and the words exactly as they were', () => {
    // The digest of every scene and frame on three bands in Bold, Calm, Reduced and a takeover: with sc-ltv2's D4
    // takeover fromInk, and without it; both since sc-ltv2's D3 (a takeover starts where the outgoing band is drawn,
    // ctx.from x/y). Both lead-approved. A takeover from an outgoing band at this band's own place is exactly as
    // before D3.
    expect(maxcTwinPrint29(beamGl29)).toBe('1cc9080fc9566a48:1167389');
    expect(maxcTwinPrint29(maxcWithoutFromInk29(beamGl29))).toBe('f3b3a1abf34ba5a8:1138325');
    expect(beamGl29.frame('in', 560, bold).native).toEqual({
      name: { op: 1 },
      role: { op: 1 },
      gl: { p: 0 },
    });
  });
});
