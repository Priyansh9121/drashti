/**
 * gold-sparks and particles-gl point fields built by the kernel (max-ornament-three.ts): its counted triangles are
 * the beads it allocates, an 80-triangle icosphere each, inside the scene's budget with the rail's live mesh
 * (sc-maxgpu's estimate: (segmentsMax + 2 x path points + 16) x 2 x 12 sides) on every band.
 */
import { describe, expect, it } from 'vitest';
import type { TemplateVolume29 } from '../../../shared/lower-third-template-types-29';
import { sampleLtBox29 } from '../../../shared/lt-motion-29/conformance';
import type { LtBox29 } from '../../../shared/lt-motion-29/contract';
import { goldSparksGpuFor29 } from '../../../shared/lt-motion-29/gold-sparks';
import { ltGpuSpace29 } from '../../../shared/lt-motion-29/gpu';
import { particlesGlGpuFor29 } from '../../../shared/lt-motion-29/particles-gl';
import { maxVolumeSpec29 } from '../../../shared/max-template-volume-29';
import { buildMaxOrnamentGraph } from './max-ornament-three';

const BANDS: readonly LtBox29[] = [
  sampleLtBox29(),
  { ...sampleLtBox29(), width: 1680, height: 300, px: 1.4 },
  { ...sampleLtBox29(), width: 560, height: 110, px: 0.5 },
];
const TRIANGLE_BUDGET = 18000;
const ICOSPHERE_TRIANGLES = 80;
const railMesh = (rail: TemplateVolume29) => (rail.segmentsMax + 2 * rail.path.length + 16) * 2 * 12;

describe('gold-sparks and particles-gl point fields: the kernel graph', () => {
  it('allocates exactly their beads, an icosphere each, within the triangle budget with the rail', () => {
    for (const [id, gpuFor] of [
      ['gold-sparks', goldSparksGpuFor29],
      ['particles-gl', particlesGlGpuFor29],
    ] as const)
      for (const box of BANDS) {
        const volumes = gpuFor(box);
        const fields = volumes.filter((v) => v.geometry === 'point-field');
        const rail = volumes.find((v) => v.id === 'volume-p2');
        if (!rail) throw new Error(`no rail in ${id}`);
        const space = ltGpuSpace29(box);
        const spec = maxVolumeSpec29(id, fields, {
          reference: { width: space.width, height: space.height },
          accent: '#c9a227',
          seed: 29,
          triangleBudget: TRIANGLE_BUDGET,
        });
        if (!spec) throw new Error(`the kernel refused ${id} on ${String(box.width)}`);
        const graph = buildMaxOrnamentGraph(spec);
        if (!graph) throw new Error(`no graph for ${id} on ${String(box.width)}`);
        const beads = fields.reduce((sum, v) => sum + v.segmentsMax, 0);
        expect(graph.triangles).toBe(beads * ICOSPHERE_TRIANGLES);
        expect(graph.triangles + railMesh(rail)).toBeLessThanOrEqual(TRIANGLE_BUDGET);
        graph.dispose();
      }
  });
});
