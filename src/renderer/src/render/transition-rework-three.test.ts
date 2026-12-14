import { describe, expect, it, vi } from 'vitest';
import { Group, Mesh, MeshStandardMaterial, PerspectiveCamera, Scene } from 'three';
import type { Material } from 'three';
import { buildTransitionReworkScene } from './transition-rework-three';
import { transitionReworkSnapshot } from './transition-reworks';

const palette = { accent: '#c2a26c', ground: '#1e2530' };
describe('the two approved real3D transition constructions (CPU objects, no GPU/performance claim)', () => {
  it.each([
    ['depth-shutters', 'barn-doors-v', 2],
    ['nested-frame-passage', 'zoom-through', 12],
  ] as const)(
    'builds actual lit volumes for %s, never word meshes or picture planes',
    (scene, kind, count) => {
      const graph = buildTransitionReworkScene(scene, palette);
      expect(graph).not.toBeNull();
      if (!graph) return;
      expect(graph.scene).toBeInstanceOf(Scene);
      expect(graph.root).toBeInstanceOf(Group);
      expect(graph.camera).toBeInstanceOf(PerspectiveCamera);
      const meshes: Mesh[] = [];
      graph.root.traverse((object) => {
        if (object instanceof Mesh) meshes.push(object);
      });
      expect(meshes).toHaveLength(count);
      for (const mesh of meshes) {
        expect(mesh.geometry.type).toBe('ExtrudeGeometry');
        const numbers = Array.from(mesh.geometry.getAttribute('position').array);
        expect(numbers.every(Number.isFinite)).toBe(true);
        const z = numbers.filter((_, index) => index % 3 === 2);
        expect(Math.max(...z) - Math.min(...z)).toBeGreaterThanOrEqual(18);
        for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
          expect(material).toBeInstanceOf(MeshStandardMaterial);
          expect(material).toHaveProperty('map', null);
        }
      }
      const snapshot = transitionReworkSnapshot(kind, 0.3);
      expect(snapshot).toBeDefined();
      if (snapshot) expect(graph.apply(snapshot.decoration, { width: 1280, height: 720 })).toBe(true);
      expect(graph.scene.children.filter((node) => 'isLight' in node).length).toBeGreaterThanOrEqual(2);
      graph.dispose();
    },
  );

  it('seeks the outer-edge shutter hinges and the frame camera rather than scaling a flat face', () => {
    const shutters = buildTransitionReworkScene('depth-shutters', palette);
    const passage = buildTransitionReworkScene('nested-frame-passage', palette);
    expect(shutters).not.toBeNull();
    expect(passage).not.toBeNull();
    const door = transitionReworkSnapshot('barn-doors-v', 0.3);
    const frames = transitionReworkSnapshot('zoom-through', 0.3);
    if (!shutters || !passage || !door || !frames) return;
    shutters.apply(door.decoration, { width: 1280, height: 720 });
    expect(shutters.root.children.map((node) => node.position.x)).toEqual([-448, 448]);
    expect(Number(shutters.root.children[0]?.rotation.toArray()[1])).toBeCloseTo(
      (-57.024 * Math.PI) / 180,
      8,
    );
    passage.apply(frames.decoration, { width: 1280, height: 720 });
    expect(passage.root.children.map((node) => node.position.z)).toEqual([0, 36, 72]);
    expect(passage.camera.position.z).toBeCloseTo(497.792, 5);
    shutters.dispose();
    passage.dispose();
  });

  it('releases every owned geometry/material once and rejects draws after disposal', () => {
    const graph = buildTransitionReworkScene('nested-frame-passage', palette);
    expect(graph).not.toBeNull();
    if (!graph) return;
    const geometries = new Set<Mesh['geometry']>();
    const materials = new Set<Material>();
    const disposal: (() => void)[] = [];
    graph.root.traverse((object) => {
      if (!(object instanceof Mesh)) return;
      geometries.add(object.geometry);
      for (const material of Array.isArray(object.material) ? object.material : [object.material])
        materials.add(material);
    });
    for (const geometry of geometries) disposal.push(vi.spyOn(geometry, 'dispose'));
    for (const material of materials) disposal.push(vi.spyOn(material, 'dispose'));
    graph.dispose();
    graph.dispose();
    for (const dispose of disposal) expect(dispose).toHaveBeenCalledTimes(1);
    expect(graph.apply([], { width: 1280, height: 720 })).toBe(false);
  });
});
