import { describe, expect, it } from 'vitest';
import { TEMPLATE_DESIGNS_29 } from '../../templates/lower-third-template-data';
import type { TemplateVolume29, VolumeKeyframe29 } from '../../templates/lower-third-template-types';
import { maxVolumeSpec29 } from '../../volumes/max-template-volume';
import { ltMotionProblems29, sampleLtBox29 } from '../kit/conformance';
import { ltEase29, type LtMotion29 } from '../kit/contract';
import {
  LT_GPU_DEPTH_MAX_29,
  LT_GPU_REST_29,
  LT_GPU_SECTION_MIN_29,
  ltGpuChannel29,
  ltGpuFraction29,
  ltGpuLength29,
  ltGpuPoint29,
  ltGpuPointAt29,
  ltGpuProblems29,
  ltGpuShift29,
  ltGpuSpace29,
} from './gpu';

const keys = (...list: Partial<VolumeKeyframe29>[]): VolumeKeyframe29[] =>
  list.map((key) => ({ p: 0, z: 0, opacity: 1, ...key }));
const base = {
  sourceNode: 'p0',
  position: [-5.5, -0.75, 0] as const,
  depth: 0.04,
  segmentsMax: 48,
  material: { roughness: 0.42, metalness: 0.35, colourRole: 'accent' as const },
  assembly: keys({ p: 0 }, { p: 1 }),
  exit: keys({ p: 0 }, { p: 1, opacity: 0 }),
  takeover: {
    kind: 'continuous-volume-anchor-remap' as const,
    mechanism: 'pathBoundsMorph',
    from: 'previous-volume-anchors' as const,
    keyframes: keys({ p: 0, morph: 0 }, { p: 0.6, morph: 1 }),
  },
  liveLoop: {
    periodMs: 12000,
    activeFraction: 1,
    activePartOnly: true,
    wordsAffected: false as const,
    keyframes: keys({ p: 0 }),
  },
};
/** Every new channel and block in use, as the six reviewed Max items need them. */
const SAMPLE: TemplateVolume29[] = [
  {
    ...base,
    id: 'underline',
    geometry: 'swept-profile',
    profile: 'flat-ribbon',
    path: [
      [0, 0, 0],
      [11, 0, 0],
    ],
    thickness: 0.02,
    contour: { span: [0, 1], closed: false },
    light: { colourRole: 'text', edge: 'hard', facing: 30 },
    fold: { panels: 36, panelsPerFold: 4, sections: 3 },
    view: { kind: 'perspective', focal: 6, vanish: [0, 0.4] },
    assembly: keys(
      { p: 0, sweep: 0, skewX: 0.6, twist: 140, fold: 0.18, foldFlatten: 0 },
      { p: 0.6, sweep: 1, skewX: 0.1, twist: 0, fold: 0, foldFlatten: 1 },
    ),
    exit: keys(
      { p: 0, twist: 140, twistAt: -0.2, twistWidth: 0.2, gapAt: 0.8, gapLength: 0.05, foldStack: 0 },
      { p: 1, twistAt: 1.2, gapLength: 1, foldStack: 1, opacity: 0 },
    ),
    liveLoop: {
      ...base.liveLoop,
      keyframes: keys(
        { p: 0, lightAt: 0, lightWidth: 0.08, lightOpacity: 0.08, foldPhase: 0 },
        { p: 0.5, lightAt: 1, lightOpacity: 0.2, foldPhase: 1 },
        { p: 1, lightAt: 0, lightOpacity: 0.08, foldPhase: 0 },
      ),
    },
  },
  {
    ...base,
    id: 'sparks',
    geometry: 'point-field',
    profile: 'rounded-rail',
    path: [
      [0, -0.3, -0.2],
      [11, 0.3, 0.2],
    ],
    segmentsMax: 2 * (1 + 6 + 8),
    points: {
      drawPoints: true,
      points: [
        {
          rest: [11, 0, 0, 1, 1],
          assembly: [
            [0, 0, 0, 1, 1],
            [11, 0, 0, 1, 1],
          ],
        },
        { rest: [5, 0.1, 0, 0.5, 0.6] },
      ],
      trail: {
        lagMs: 16,
        points: Array.from({ length: 6 }, (_, i) => ({
          offset: [0, -0.04 * (i + 1), -0.02 * (i + 1)] as const,
          size: 0.75 - 0.08 * i,
          opacity: 1 - 0.13 * i,
        })),
      },
      emitter: { seed: 29, count: 8, lifeMs: 400, spread: [0.1, 0.1, 0.05], end: [0.2, 0] },
    },
    assembly: keys({ p: 0, points: 0 }, { p: 0.657, points: 1 }),
  },
];

const sample = (i: number): TemplateVolume29 => {
  const volume = SAMPLE[i];
  if (!volume) throw new Error('sample');
  return volume;
};

describe('the Max GPU contract (ONE unit space, new channels)', () => {
  it('gives one unit space per band: 100 authored px a unit, centred, y up, scaling with the band', () => {
    const box = sampleLtBox29();
    const space = ltGpuSpace29(box);
    expect(space).toEqual({
      width: 1100,
      height: 208,
      bandPxPerUnit: 100,
      halfWidth: 5.5,
      halfHeight: 1.04,
      centre: [550, 104],
    });
    const big = ltGpuSpace29({ ...box, width: 1650, height: 312, px: 1.5 });
    expect(big.bandPxPerUnit).toBe(150);
    expect([big.width, big.height, big.halfWidth, big.halfHeight]).toEqual([1100, 208, 5.5, 1.04]);
    // A template's frame is its own 1280 x 720 scene in the same convention maxk's adapter reads.
    expect(ltGpuSpace29({ width: 1280, height: 720, px: 1 })).toMatchObject({
      halfWidth: 6.4,
      halfHeight: 3.6,
    });
    for (const s of [space, big])
      for (const [fx, fy] of [
        [0, 0],
        [1, 1],
        [0.5, 0.85],
        [0.02, 0.67],
      ] as const) {
        const [ux, uy] = ltGpuFraction29(s, fx, fy);
        const [px, py] = ltGpuPoint29(
          s,
          fx * s.width * (s.bandPxPerUnit / 100),
          fy * s.height * (s.bandPxPerUnit / 100),
        );
        expect(px).toBeCloseTo(ux, 12);
        expect(py).toBeCloseTo(uy, 12);
      }
    expect(ltGpuFraction29(space, 0, 0)).toEqual([-5.5, 1.04]);
    expect(ltGpuFraction29(space, 1, 1)).toEqual([5.5, -1.04]);
    expect(ltGpuLength29(18)).toBe(0.18);
    // ctx.from 40 px above and 100 px right of this band, same size: its origin is 0.4 up and 1 right, in units.
    expect(ltGpuShift29(ltGpuSpace29({ ...box, x: 100, y: -40 }), space)).toEqual([1, 0.4]);
    expect(ltGpuShift29(space, space)).toEqual([0, 0]);
  });

  it('reads each channel on its own keys, with the documented rest values', () => {
    const list = keys({ p: 0, sweep: 0 }, { p: 0.5, lightOpacity: 0.2 }, { p: 0.6, sweep: 1 }, { p: 1 });
    expect(ltGpuChannel29(list, 'sweep', 0)).toBe(0);
    expect(ltGpuChannel29(list, 'sweep', 0.3)).toBeCloseTo(ltEase29(0.5), 12);
    expect(ltGpuChannel29(list, 'sweep', 0.6)).toBe(1);
    expect(ltGpuChannel29(list, 'sweep', 0.9)).toBe(1);
    expect(ltGpuChannel29(list, 'lightOpacity', 0)).toBe(0.2);
    expect(ltGpuChannel29(list, 'twist', 0.4)).toBe(LT_GPU_REST_29.twist);
    expect(ltGpuChannel29(list, 'lightWidth', 0.4)).toBe(1);
    expect(ltGpuChannel29(list, 'scaleX', 0.4)).toBe(1);
    expect(ltGpuChannel29(list, 'points', 0.4)).toBeUndefined();
    expect(ltGpuChannel29(list, 'morph', 0.4)).toBeUndefined();
  });

  it('walks a point track linearly between equally spaced states', () => {
    const track = [
      [0, 0, 0, 1, 0],
      [2, 0, 0, 1, 1],
      [2, 4, 0, 0, 1],
    ] as const;
    expect(ltGpuPointAt29(track, 0.25)).toEqual([1, 0, 0, 1, 0.5]);
    expect(ltGpuPointAt29(track, 0.75)).toEqual([2, 2, 0, 0.5, 1]);
    expect(ltGpuPointAt29(track, 2)).toEqual([2, 4, 0, 0, 1]);
    expect(ltGpuPointAt29([track[1]], 0.5)).toEqual(track[1]);
    expect(ltGpuPointAt29([], 0.5)).toBeUndefined();
  });

  it('keeps every Max template inside the contract (backwards compatible)', () => {
    const max = TEMPLATE_DESIGNS_29.filter((design) => design.gpu !== null);
    expect(max.length).toBe(80);
    for (const design of max) expect(ltGpuProblems29(design.gpu?.sceneGraph ?? [])).toEqual([]);
  });

  it('accepts every new field in use, and refuses channels on the wrong geometry', () => {
    expect(ltGpuProblems29(SAMPLE)).toEqual([]);
    const [mesh, field] = SAMPLE;
    if (!mesh || !field) throw new Error('sample');
    const solid: TemplateVolume29 = { ...mesh, id: 'solid', geometry: 'chamfered-solid', light: undefined };
    expect(ltGpuProblems29([solid]).join('\n')).toMatch(/sweep needs a swept profile/u);
    const dark: TemplateVolume29 = { ...mesh, light: undefined };
    expect(ltGpuProblems29([dark]).join('\n')).toMatch(/lightOpacity needs light/u);
    const early: TemplateVolume29 = { ...mesh, assembly: keys({ p: 0, morph: 0 }) };
    expect(ltGpuProblems29([early]).join('\n')).toMatch(/morph is for takeover keys only/u);
    const bare: TemplateVolume29 = { ...field, points: undefined };
    expect(ltGpuProblems29([bare]).join('\n')).toMatch(/needs them/u);
    const crowded: TemplateVolume29 = { ...field, segmentsMax: 4 };
    expect(ltGpuProblems29([crowded]).join('\n')).toMatch(/over segmentsMax/u);
    expect(ltGpuProblems29([mesh, mesh]).join('\n')).toMatch(/duplicate id/u);
  });

  it('holds every volume to what the kernel can draw: kernel profiles, sections, depth', () => {
    const mesh = sample(0);
    // A 2 authored px rail is 0.02 units here (drawable); MAXB's old space made it 2/1080 units (a 0.19 px section).
    const rail: TemplateVolume29 = {
      ...mesh,
      view: undefined,
      depth: ltGpuLength29(4),
      thickness: ltGpuLength29(2),
    };
    expect(ltGpuProblems29([rail])).toEqual([]);
    expect(ltGpuProblems29([{ ...rail, thickness: 2 / 1080 }]).join('\n')).toMatch(/thinnest section/u);
    expect(ltGpuProblems29([{ ...rail, depth: 2 / 1080 }]).join('\n')).toMatch(/thinnest section/u);
    expect(ltGpuProblems29([{ ...rail, profile: 'sheared-cross-section: height 0.09' }]).join('\n')).toMatch(
      /kernel’s words/u,
    );
    // The contract's thinnest section is exactly the kernel's own minimum, so it builds.
    const thinnest: TemplateVolume29 = {
      ...rail,
      geometry: 'chamfered-solid',
      depth: LT_GPU_SECTION_MIN_29,
      thickness: undefined,
      contour: undefined,
      light: undefined,
      fold: undefined,
      assembly: keys({ p: 0 }),
      exit: keys({ p: 0 }),
      liveLoop: { ...base.liveLoop, keyframes: keys({ p: 0 }) },
    };
    expect(ltGpuProblems29([thinnest])).toEqual([]);
    const options = { reference: { width: 1100, height: 208 }, accent: '#c9a227', seed: 29 };
    expect(maxVolumeSpec29('thinnest', [thinnest], options)).not.toBeNull();
    // Depth: past the camera's reach, or through a perspective's eye, is refused.
    const deep: TemplateVolume29 = { ...thinnest, position: [0, 0, LT_GPU_DEPTH_MAX_29] };
    expect(ltGpuProblems29([deep]).join('\n')).toMatch(/past the camera/u);
    const eye: TemplateVolume29 = {
      ...thinnest,
      position: [-5.5, -0.75, 0.2],
      view: { kind: 'perspective', focal: 0.1, vanish: [0, 0] },
    };
    expect(ltGpuProblems29([eye]).join('\n')).toMatch(/perspective’s eye/u);
  });

  it('hands a point field to the kernel as its points node (bead, box, diameter, most beads)', () => {
    // A frame tall enough for the sample's box (the box must lie inside the frame).
    const options = { reference: { width: 1100, height: 220 }, accent: '#c9a227', seed: 29 };
    const node = maxVolumeSpec29('sparks', [sample(1)], options)?.nodes[0];
    if (node?.kind !== 'points') throw new Error('Expected a points node');
    expect(node.bead).toBe('rounded-rail');
    expect(node.section).toBeCloseTo(sample(1).depth * 100, 9);
    expect(node.count).toBe(sample(1).segmentsMax);
    expect(node.box).toEqual([
      [0, 30, -20],
      [1100, -30, 20],
    ]);
  });

  it('checks gpuFor in conformance: pure, in contract, and gpu its sample-band snapshot', () => {
    const at = (width: number): TemplateVolume29[] => [
      {
        ...sample(0),
        path: [
          [0, 0, 0],
          [width / 100, 0, 0],
        ],
      },
    ];
    const motion: LtMotion29 = {
      id: 'gpu-sample',
      kind: 'rework',
      sha256: 'f3513cf1fffcd9b2',
      owns: ['in'],
      inMs: 700,
      outMs: 420,
      takeoverMs: 600,
      loopMs: 0,
      gpu: at(1100),
      gpuFor: (box) => at(box.width / box.px),
      scene: () => [],
      frame: () => ({}),
    };
    expect(ltMotionProblems29(motion)).toEqual([]);
    expect(ltMotionProblems29({ ...motion, gpu: at(900) })).toContain('gpu is not gpuFor(sampleLtBox29())');
    const bad = { ...motion, gpuFor: () => [{ ...sample(1), points: undefined }] };
    expect(ltMotionProblems29(bad).some((problem) => problem.startsWith('gpu: '))).toBe(true);
  });
});
