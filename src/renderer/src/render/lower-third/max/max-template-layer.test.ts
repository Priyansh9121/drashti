import { PointLight, type OrthographicCamera } from 'three';
import { describe, expect, it } from 'vitest';
import { TEMPLATE_DESIGNS_29 } from '../../../../../shared/lower-thirds/templates/lower-third-template-data';
import { templateSceneFrame29 } from '../../../../../shared/lower-thirds/templates/lower-third-template-scene-frame';
import type { TemplateDesign29 } from '../../../../../shared/lower-thirds/templates/lower-third-template-types';
import { ornamentUnit } from '../../../../../shared/lower-thirds/volumes/max-ornament';
import {
  MAX_VOLUME_PX_PER_UNIT_29,
  maxVolumeFrame29,
  maxVolumeSpec29,
} from '../../../../../shared/lower-thirds/volumes/max-template-volume';
import { buildMaxOrnamentGraph } from './max-ornament-three';
import { templateVolumeAt29, templateVolumeFrame29, templateVolumeSpec29 } from './max-template-volume';

/*
 * The Max templates' GPU layer: each volume rests at its anchor's own z, as an item's does (B143), and the clock's
 * alpha fades its canvas once, through the scene root's CSS opacity, never again per volume (B158).
 */
type MaxDesign = TemplateDesign29 & { gpu: NonNullable<TemplateDesign29['gpu']> };
const MAX = TEMPLATE_DESIGNS_29.filter((design): design is MaxDesign => design.gpu !== null);
const ACCENT = '#c9a227';
const OPTIONS = { movement: 'bold', tier: 'max', reduced: false, drawing: 'tiered' } as const;
const liftOf = (node: object): number => ('lift' in node && typeof node.lift === 'number' ? node.lift : 0);

describe('a Max template draws each volume at its anchor’s own z (B143)', () => {
  it('rests each volume at its anchor z; every other part of its spec is as before', () => {
    let lifted = 0;
    for (const design of MAX) {
      const spec = templateVolumeSpec29(design, ACCENT);
      const before = maxVolumeSpec29(design.id, design.gpu.sceneGraph, {
        reference: { width: design.scene.width, height: design.scene.height },
        accent: ACCENT,
        seed: design.gpu.fixedSeed,
        triangleBudget: design.gpu.triangleBudget,
      });
      expect(spec, design.id).not.toBeNull();
      if (!spec || !before) throw new Error(`Expected specs: ${design.id}`);
      design.gpu.sceneGraph.forEach((volume, i) => {
        const node = spec.nodes[i];
        if (!node) throw new Error(`Expected a node: ${design.id} ${volume.id}`);
        expect(liftOf(node)).toBeCloseTo(volume.position[2] * MAX_VOLUME_PX_PER_UNIT_29, 9);
        if (volume.position[2] !== 0) lifted++;
        expect({ ...node, lift: undefined }).toEqual({ ...before.nodes[i], lift: undefined });
      });
      expect({ ...spec, nodes: [] }).toEqual({ ...before, nodes: [] });
    }
    // The templates' data carries anchor z (-0.8, 0.4, 1.2 units among them): drawn now.
    expect(lifted).toBeGreaterThan(0);
  });

  it('in the kernel each group rests there, plus its pose’s z; the camera and key light stay where they were', () => {
    for (const design of MAX) {
      const spec = templateVolumeSpec29(design, ACCENT);
      if (!spec) throw new Error(`Expected a spec: ${design.id}`);
      const graph = buildMaxOrnamentGraph(spec);
      if (!graph) throw new Error(`Expected a graph: ${design.id}`);
      const unit = ornamentUnit(spec.bounds);
      for (const [phase, ms] of [
        ['in', 300],
        ['hold', 600],
        ['out', 200],
      ] as const) {
        const scene = templateSceneFrame29(design, phase, ms, OPTIONS);
        if (!scene) throw new Error(`Expected a scene frame: ${design.id} ${phase}`);
        const frame = templateVolumeFrame29(spec, design.gpu.sceneGraph, phase, scene, false);
        graph.apply(frame);
        design.gpu.sceneGraph.forEach((volume, i) => {
          const group = graph.root.children[i];
          const pose = frame.nodes[i];
          if (!group || !pose) throw new Error(`Expected a node: ${design.id} ${volume.id}`);
          expect(group.position.z, `${design.id} ${volume.id}`).toBeCloseTo(
            volume.position[2] * MAX_VOLUME_PX_PER_UNIT_29 * unit + pose.z,
            9,
          );
        });
        expect(graph.camera.position.z, design.id).toBe(4);
        expect((graph.camera as OrthographicCamera).far).toBe(100);
        expect(graph.scene.children.find((child) => child instanceof PointLight)?.position.z).toBe(3);
      }
      graph.dispose();
    }
  });
});

describe('a Max template’s clock alpha fades its volumes once (B158)', () => {
  it('at full alpha the frame is the one the layer drew before; under it, no volume fades a second time', () => {
    let full = 0;
    for (const design of MAX) {
      const spec = templateVolumeSpec29(design, ACCENT);
      if (!spec) throw new Error(`Expected a spec: ${design.id}`);
      const volumes = design.gpu.sceneGraph;
      for (const [phase, ms] of [
        ['in', 0],
        ['in', 300],
        ['hold', 600],
        ['out', 200],
        ['out', 100_000],
      ] as const) {
        const scene = templateSceneFrame29(design, phase, ms, OPTIONS);
        if (!scene) continue;
        const now = templateVolumeFrame29(spec, volumes, phase, scene, false);
        // As the layer drew it before: the clock's alpha multiplied into each volume as well.
        const before = maxVolumeFrame29(spec, volumes, templateVolumeAt29(phase, scene, false));
        if (scene.clock.alpha === 1) {
          full++;
          expect(now).toEqual(before);
        }
        // Faded by the clock, the frame is the same: the scene root's opacity fades the canvas, once.
        const half = { ...scene, clock: { ...scene.clock, alpha: 0.5 } };
        const faded = templateVolumeFrame29(spec, volumes, phase, half, false);
        expect(faded).toEqual(
          templateVolumeFrame29(
            spec,
            volumes,
            phase,
            { ...scene, clock: { ...scene.clock, alpha: 1 } },
            false,
          ),
        );
        const twice = maxVolumeFrame29(spec, volumes, templateVolumeAt29(phase, half, false));
        faded.nodes.forEach((pose, i) => {
          expect(twice.nodes[i]?.opacity).toBeCloseTo(pose.opacity * 0.5, 12);
        });
      }
    }
    expect(full).toBeGreaterThan(MAX.length);
  });
});
