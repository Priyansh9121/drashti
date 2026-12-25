import { describe, expect, it } from 'vitest';
import { Mesh, OrthographicCamera } from 'three';
import { TEMPLATE_DESIGNS_29 } from '../../../../../shared/lower-thirds/templates/lower-third-template-data';
import type { TemplateDesign29 } from '../../../../../shared/lower-thirds/templates/lower-third-template-types';
import {
  ORNAMENT_VOLUME_PROFILES,
  type MaxOrnamentSpec,
  type OrnamentPoint3,
  type OrnamentVolumeProfile,
} from '../../../../../shared/lower-thirds/volumes/max-ornament';
import {
  maxVolumeFrame29,
  maxVolumeSpec29,
} from '../../../../../shared/lower-thirds/volumes/max-template-volume';
import { buildMaxOrnamentGraph } from './max-ornament-three';
import { templateVolumeDrawSize29 } from './max-template-volume';

/*
 * SC-RVMAXK: an independent review of the Max volume changes to the shared kernel. Each block pins one finding.
 */
const PROFILES = [...ORNAMENT_VOLUME_PROFILES];
type MaxDesign = TemplateDesign29 & { gpu: NonNullable<TemplateDesign29['gpu']> };
const MAX = TEMPLATE_DESIGNS_29.filter((design): design is MaxDesign => design.gpu !== null);
const specOf = (design: MaxDesign) => {
  const spec = maxVolumeSpec29(design.id, design.gpu.sceneGraph, {
    reference: { width: design.scene.width, height: design.scene.height },
    accent: '#c8a040',
    seed: design.gpu.fixedSeed,
    triangleBudget: design.gpu.triangleBudget,
  });
  if (!spec) throw new Error(`Expected a spec: ${design.id}`);
  return spec;
};

describe('a template volume stays on its flat source node on any output shape (4:3 included)', () => {
  const design = MAX[0];
  if (!design) throw new Error('Expected a Max template');
  const reference = { width: design.scene.width, height: design.scene.height };
  /*
   * The volume canvas covers the template's reference box, which the scene stretches to the output canvas; so a
   * volume is in register when its anchor lands at the same share of the buffer as of the reference box.
   */
  const placed = (size: { width: number; height: number }) => {
    const spec = specOf(design);
    const graph = buildMaxOrnamentGraph(spec);
    if (!graph) throw new Error('Expected a graph');
    graph.resize(size.width, size.height);
    graph.apply(maxVolumeFrame29(spec, design.gpu.sceneGraph, { phase: 'hold', p: 1 }));
    const camera = graph.camera;
    if (!(camera instanceof OrthographicCamera)) throw new Error('Expected the fixed orthographic camera');
    const rows = graph.root.children.map((group, i) => {
      const node = spec.nodes[i];
      if (node?.kind !== 'volume') throw new Error('Expected a volume node');
      const ndc = [
        (2 * group.position.x - (camera.right + camera.left)) / (camera.right - camera.left),
        (2 * group.position.y - (camera.top + camera.bottom)) / (camera.top - camera.bottom),
      ];
      const stage = [
        ((node.anchor[0] - spec.bounds.x) / spec.bounds.width) * 2 - 1,
        1 - ((node.anchor[1] - spec.bounds.y) / spec.bounds.height) * 2,
      ];
      return { ndc, stage };
    });
    graph.dispose();
    return rows;
  };
  const worst = (rows: ReturnType<typeof placed>) =>
    Math.max(
      ...rows.flatMap(({ ndc, stage }) => [
        Math.abs((ndc[0] ?? 0) - (stage[0] ?? 0)),
        Math.abs((ndc[1] ?? 0) - (stage[1] ?? 0)),
      ]),
    );

  it('the scenario: drawn at a 1024 x 768 output’s own size, the volumes letterbox off the stretched layout', () => {
    // Half a buffer is 384 px tall: 0.05 NDC is about 19 px off its source node and floors.
    expect(worst(placed({ width: 1024, height: 768 }))).toBeGreaterThan(0.05);
  });

  it.each([
    [1024, 768],
    [1280, 1024],
    [1920, 1200],
    [2560, 1080],
    [1920, 1080],
    [3840, 2160],
  ])(
    'drawn at templateVolumeDrawSize29 on a %i x %i output, every anchor is in register',
    (width, height) => {
      const size = templateVolumeDrawSize29({ width, height }, reference);
      // Within a buffer pixel of where the 2D stage puts it.
      expect(worst(placed(size))).toBeLessThan(2 / Math.min(size.width, size.height));
    },
  );

  it('keeps 16:9 outputs at their own size, never draws coarser than the output, and stays inside the backend’s 8192 px', () => {
    expect(templateVolumeDrawSize29({ width: 1920, height: 1080 }, reference)).toEqual({
      width: 1920,
      height: 1080,
    });
    expect(templateVolumeDrawSize29({ width: 1280, height: 720 }, reference)).toEqual({
      width: 1280,
      height: 720,
    });
    for (const canvas of [
      { width: 1024, height: 768 },
      { width: 1080, height: 1920 },
      { width: 2560, height: 1080 },
    ]) {
      const size = templateVolumeDrawSize29(canvas, reference);
      expect(size.width).toBeGreaterThanOrEqual(canvas.width);
      expect(size.height).toBeGreaterThanOrEqual(canvas.height);
      expect(Math.abs(size.width / size.height - reference.width / reference.height)).toBeLessThan(0.002);
    }
    const tall = templateVolumeDrawSize29({ width: 1000, height: 8000 }, reference);
    expect(Math.max(tall.width, tall.height)).toBeLessThanOrEqual(8192);
  });
});

const volumeSpec = (
  geometry: 'swept-profile' | 'chamfered-solid',
  path: readonly OrnamentPoint3[],
  profile: OrnamentVolumeProfile = 'flat-ribbon',
): MaxOrnamentSpec => ({
  id: 'review-volume',
  seed: 29,
  motion: 'beam-gl',
  material: 'metal',
  bounds: { x: 0, y: 0, width: 1280, height: 720 },
  camera: 'fixed-orthographic',
  nodes: [
    {
      id: 'volume',
      kind: 'volume',
      geometry,
      profile,
      anchor: [640, 360],
      path,
      section: 24,
      segments: 16,
      roughness: 0.4,
      metalness: 0.5,
      fill: '#c8a040',
      stroke: 'none',
      strokeWidth: 0,
      opacity: 1,
    },
  ],
});
/** Every vertex the volume's meshes hold, in kernel world units. */
const vertices = (spec: MaxOrnamentSpec) => {
  const graph = buildMaxOrnamentGraph(spec);
  if (!graph) throw new Error('Expected a graph');
  const values: number[] = [];
  graph.root.traverse((object) => {
    if (object instanceof Mesh) values.push(...Array.from(object.geometry.getAttribute('position').array));
  });
  const triangles = graph.triangles;
  graph.dispose();
  return { values, triangles };
};
const extent = (values: readonly number[], axis: number) => {
  const own = values.filter((_, n) => n % 3 === axis);
  return Math.max(...own) - Math.min(...own);
};

describe('a swept volume ignores a point that repeats the one before it (no flare, no collapse, no twist)', () => {
  const A: OrnamentPoint3 = [-100, 0, 0],
    B: OrnamentPoint3 = [100, 0, 0],
    UP: OrnamentPoint3 = [0, -100, 0],
    DOWN: OrnamentPoint3 = [0, 100, 0];
  it.each(PROFILES)('%s: the same mesh as the path without the repeat', (profile) => {
    for (const [plain, repeated] of [
      [
        [A, B],
        [A, B, B],
      ],
      [
        [A, B],
        [A, A, B],
      ],
      [
        [UP, DOWN],
        [UP, DOWN, DOWN],
      ],
      [
        [A, B, DOWN],
        [A, B, B, DOWN],
      ],
    ] as const) {
      const want = vertices(volumeSpec('swept-profile', plain, profile));
      const got = vertices(volumeSpec('swept-profile', repeated, profile));
      expect(got.values).toEqual(want.values);
      expect(got.triangles).toBe(want.triangles);
    }
  });

  it('the scenario: a ribbon ending on a repeated point keeps its own width there', () => {
    // Before: the ring at B took the widest mitre (1 / 0.35), a ribbon 2.9x as wide at its end.
    const width = (path: readonly OrnamentPoint3[]) =>
      extent(vertices(volumeSpec('swept-profile', path)).values, 1);
    expect(width([A, B, B])).toBeCloseTo(width([A, B]), 9);
  });
});

describe('a chamfered solid whose path travels only in z is a post, never an empty mesh', () => {
  it.each(PROFILES)('%s: real triangles, every vertex finite, a section wide on the page', (profile) => {
    const unit = 1.6 / 1280;
    const { values, triangles } = vertices(
      volumeSpec(
        'chamfered-solid',
        [
          [0, 0, 0],
          [0, 0, 40],
        ],
        profile,
      ),
    );
    expect(triangles).toBeGreaterThan(0);
    expect(values.length).toBeGreaterThan(0);
    expect(values.every(Number.isFinite)).toBe(true);
    expect(extent(values, 0)).toBeCloseTo(24 * unit, 6);
    expect(extent(values, 1)).toBeCloseTo(24 * unit, 6);
    expect(extent(values, 2)).toBeGreaterThan(0);
  });

  it('a bar along a page path is unchanged (the same mesh as before this fix)', () => {
    const bar = vertices(
      volumeSpec('chamfered-solid', [
        [-100, 0, 0],
        [100, 0, 20],
      ]),
    );
    expect(bar.values.every(Number.isFinite)).toBe(true);
    expect(extent(bar.values, 0)).toBeCloseTo(200 * (1.6 / 1280), 6);
    expect(extent(bar.values, 1)).toBeCloseTo(24 * (1.6 / 1280), 6);
  });
});
