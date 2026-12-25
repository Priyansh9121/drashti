import { Mesh, type Object3D } from 'three';
import { describe, expect, it } from 'vitest';
import type { TemplateVolume29 } from '../../../../../shared/lower-thirds/templates/lower-third-template-types';
import { beamGl29 } from '../../../../../shared/lower-thirds/motion/light/beam-gl';
import { sampleLtBox29 } from '../../../../../shared/lower-thirds/motion/kit/conformance';
import type { LtBox29 } from '../../../../../shared/lower-thirds/motion/kit/contract';
import { goldThread29 } from '../../../../../shared/lower-thirds/motion/light/gold-thread';
import { ltGpuShift29, ltGpuSpace29 } from '../../../../../shared/lower-thirds/motion/light/gpu';
import {
  maxcBands29,
  MAXC_TRIANGLE_BUDGET_29,
  maxcTriangles29,
} from '../../../../../shared/lower-thirds/motion/light/maxc-gpu-test-kit';
import {
  maxVolumeFrame29,
  maxVolumeSpec29,
  type MaxVolumeAt29,
  type MaxVolumeSpecOptions29,
} from '../../../../../shared/lower-thirds/volumes/max-template-volume';
import { buildMaxOrnamentGraph } from './max-ornament-three';

/*
 * beam-gl's and gold-thread's GPU volumes, built per band (gpuFor), through the kernel itself (three, CPU only), as an
 * item's host mounts them: the band's own frame, the accent, text and ground colours, the anchor's depth drawn. Every
 * volume is accepted, the real mesh is inside the Max triangle budget, and every frame of every phase (a takeover
 * from another band included) leaves every vertex finite.
 */
const options = (box: LtBox29, more: Partial<MaxVolumeSpecOptions29> = {}): MaxVolumeSpecOptions29 => {
  const s = ltGpuSpace29(box);
  return {
    reference: { width: s.width, height: s.height },
    accent: '#c8a24a',
    colours: { text: '#ffffff', ground: '#101418' },
    anchorDepth: true,
    seed: 29,
    triangleBudget: MAXC_TRIANGLE_BUDGET_29,
    ...more,
  };
};
const finite = (root: Object3D) => {
  let all = true;
  root.traverse((object) => {
    if (object instanceof Mesh)
      all &&= Array.from(object.geometry.getAttribute('position').array).every(Number.isFinite);
  });
  return all;
};

describe('the maxc Max items build and draw real kernel meshes inside the budget on every band', () => {
  it.each([beamGl29, goldThread29].map((motion) => [motion.id, motion] as const))('%s', (_id, motion) => {
    const from = { ...sampleLtBox29(), width: 900, height: 160, x: 40, y: -20 };
    for (const box of maxcBands29()) {
      const volumes = motion.gpuFor?.(box) ?? [];
      // Their text-ink edge and light need the host's text colour: without it the item stays Pro.
      expect(maxVolumeSpec29(motion.id, volumes, options(box, { colours: undefined }))).toBeNull();
      const spec = maxVolumeSpec29(motion.id, volumes, options(box));
      expect(spec, `${motion.id} on ${String(box.width)}`).not.toBeNull();
      if (!spec) continue;
      const graph = buildMaxOrnamentGraph(spec);
      expect(graph).not.toBeNull();
      if (!graph) continue;
      expect(graph.root.children.map((group) => group.name)).toEqual(volumes.map((volume) => volume.id));
      expect(graph.triangles).toBeGreaterThan(0);
      expect(graph.triangles).toBeLessThanOrEqual(MAXC_TRIANGLE_BUDGET_29);
      // The shared tests' triangle model holds the real mesh.
      expect(graph.triangles).toBeLessThanOrEqual(maxcTriangles29(volumes));
      // A takeover's previous volumes: the outgoing band's, moved into this band's space.
      const shift = ltGpuShift29(ltGpuSpace29(from), ltGpuSpace29(box));
      const previous = (motion.gpuFor?.(from) ?? []).map((volume): TemplateVolume29 => ({
        ...volume,
        position: [volume.position[0] + shift[0], volume.position[1] + shift[1], volume.position[2]],
      }));
      const frames: MaxVolumeAt29[] = [];
      for (let i = 0; i <= 10; i++)
        frames.push(
          { phase: 'in', p: i / 10 },
          { phase: 'out', p: i / 10 },
          { phase: 'takeover', p: i / 10, previous },
          { phase: 'hold', p: 1, loopMs: (motion.loopMs * i) / 10 },
        );
      for (const at of frames) {
        graph.apply(maxVolumeFrame29(spec, volumes, at));
        expect(finite(graph.root), `${motion.id} ${at.phase} ${String(at.p)}`).toBe(true);
      }
      graph.dispose();
    }
  });
});
