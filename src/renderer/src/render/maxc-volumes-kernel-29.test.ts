import { describe, expect, it } from 'vitest';
import { beamGl29 } from '../../../shared/lt-motion-29/beam-gl';
import { goldThread29 } from '../../../shared/lt-motion-29/gold-thread';
import { maxcBands29, MAXC_TRIANGLE_BUDGET_29 } from '../../../shared/lt-motion-29/maxc-gpu-test-kit';
import { maxVolumeSpec29 } from '../../../shared/max-template-volume-29';
import { buildMaxOrnamentGraph } from './max-ornament-three';

/*
 * beam-gl's and gold-thread's GPU volumes, built per band (gpuFor), through the kernel itself (three, CPU only), as
 * createLtMotionVolumeHost29 builds them: every volume accepted, and the real mesh inside the Max triangle budget.
 */
describe('the maxc Max items build real kernel meshes inside the budget on every band', () => {
  it.each([beamGl29, goldThread29].map((motion) => [motion.id, motion] as const))('%s', (_id, motion) => {
    for (const box of maxcBands29()) {
      const volumes = motion.gpuFor?.(box) ?? [];
      const spec = maxVolumeSpec29(motion.id, volumes, {
        reference: { width: box.width / box.px, height: box.height / box.px },
        accent: '#c8a24a',
        seed: 29,
        triangleBudget: MAXC_TRIANGLE_BUDGET_29,
      });
      expect(spec, `${motion.id} on ${String(box.width)}`).not.toBeNull();
      if (!spec) continue;
      const graph = buildMaxOrnamentGraph(spec);
      expect(graph).not.toBeNull();
      if (!graph) continue;
      expect(graph.root.children.map((group) => group.name)).toEqual(volumes.map((volume) => volume.id));
      expect(graph.triangles).toBeGreaterThan(0);
      expect(graph.triangles).toBeLessThanOrEqual(MAXC_TRIANGLE_BUDGET_29);
      graph.dispose();
    }
  });
});
