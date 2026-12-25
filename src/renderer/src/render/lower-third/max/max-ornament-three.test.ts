import { describe, expect, it, vi } from 'vitest';
import { Group, Mesh, PerspectiveCamera, Scene } from 'three';
import { ornamentFrame, type MaxOrnamentSpec } from '../../../../../shared/lower-thirds/volumes/max-ornament';
import { buildMaxOrnamentGraph } from './max-ornament-three';

const spec: MaxOrnamentSpec = {
  id: 'lt29-abstract-depth-sample',
  seed: 2973,
  motion: 'particles-gl',
  material: 'metal',
  bounds: { x: 96, y: 512, width: 128, height: 128 },
  nodes: [
    {
      id: 'bowl',
      kind: 'polygon',
      points: [
        [108, 584],
        [160, 608],
        [208, 584],
      ],
      fill: '#eed2a8',
      stroke: '#282018',
      strokeWidth: 2,
      opacity: 1,
    },
    {
      id: 'hoop',
      kind: 'polyline',
      points: [
        [108, 600],
        [116, 536],
        [168, 520],
        [212, 600],
      ],
      fill: 'none',
      stroke: '#eed2a8',
      strokeWidth: 4,
      opacity: 1,
    },
    {
      id: 'bead',
      kind: 'ellipse',
      cx: 160,
      cy: 568,
      rx: 5,
      ry: 7,
      fill: '#eed2a8',
      stroke: 'none',
      strokeWidth: 0,
      opacity: 1,
    },
  ],
};

describe('real three scene construction without a GPU/performance claim', () => {
  it('retains a fitted camera distance when the next frame seeks a narrow responsive slot', () => {
    const graph = buildMaxOrnamentGraph(spec);
    expect(graph).not.toBeNull();
    if (!graph) return;
    graph.resize(64, 128);
    graph.apply(ornamentFrame(spec, { phase: 'hold', elapsedMs: 100, lengthMs: 900, movement: 'bold' }));
    const actual = graph as unknown as { camera: PerspectiveCamera };
    expect(actual.camera.position.z).toBeGreaterThan(4);
    graph.dispose();
  });

  it('builds real lit volumes and paths from the supplied approved silhouette', () => {
    const graph = buildMaxOrnamentGraph(spec);
    expect(graph).not.toBeNull();
    if (!graph) return;
    const actual = graph as unknown as { scene: Scene; camera: PerspectiveCamera; root: Group };
    expect(actual.scene).toBeInstanceOf(Scene);
    expect(actual.camera).toBeInstanceOf(PerspectiveCamera);
    expect(actual.root).toBeInstanceOf(Group);
    const meshes: Mesh[] = [];
    actual.root.traverse((object) => {
      if (object instanceof Mesh) meshes.push(object);
    });
    expect(meshes.length).toBeGreaterThanOrEqual(3);
    const volumes = meshes.filter((mesh) => mesh.geometry.type === 'ExtrudeGeometry');
    expect(volumes.length).toBeGreaterThanOrEqual(2);
    expect(meshes.some((mesh) => mesh.geometry.type === 'TubeGeometry')).toBe(true);
    for (const mesh of meshes) {
      const attribute = mesh.geometry.getAttribute('position');
      const positions = Array.from(attribute.array);
      expect(positions.every(Number.isFinite)).toBe(true);
      const zs = positions.filter((_, i) => i % 3 === 2);
      expect(Math.max(...zs) - Math.min(...zs)).toBeGreaterThan(0);
    }
    expect(actual.scene.children.filter((object) => 'isLight' in object).length).toBeGreaterThanOrEqual(2);
    graph.dispose();
  });

  it('seeks actual object transforms and frees geometry/material resources exactly once', () => {
    const graph = buildMaxOrnamentGraph(spec);
    expect(graph).not.toBeNull();
    if (!graph) return;
    const actual = graph as unknown as { root: Group; camera: PerspectiveCamera };
    const disposals: (() => void)[] = [];
    actual.root.traverse((object) => {
      if (!(object instanceof Mesh)) return;
      disposals.push(vi.spyOn(object.geometry, 'dispose'));
      for (const material of Array.isArray(object.material) ? object.material : [object.material])
        disposals.push(vi.spyOn(material, 'dispose'));
    });
    const frame = ornamentFrame(spec, { phase: 'in', elapsedMs: 327, lengthMs: 900, movement: 'bold' });
    graph.apply(frame);
    const first = JSON.stringify(
      actual.root.children.map((node) => [
        node.position.toArray(),
        node.rotation.toArray(),
        node.scale.toArray(),
      ]),
    );
    graph.apply(ornamentFrame(spec, { phase: 'hold', elapsedMs: 5000, lengthMs: 900, movement: 'bold' }));
    expect(
      JSON.stringify(
        actual.root.children.map((node) => [
          node.position.toArray(),
          node.rotation.toArray(),
          node.scale.toArray(),
        ]),
      ),
    ).not.toBe(first);
    graph.apply(frame);
    expect(
      JSON.stringify(
        actual.root.children.map((node) => [
          node.position.toArray(),
          node.rotation.toArray(),
          node.scale.toArray(),
        ]),
      ),
    ).toBe(first);
    expect(actual.camera.position.x).toBe(frame.camera[0]);
    graph.dispose();
    graph.dispose();
    expect(disposals.length).toBeGreaterThan(0);
    for (const dispose of disposals) expect(dispose).toHaveBeenCalledTimes(1);
  });
});
