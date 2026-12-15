/**
 * gold-sparks and particles-gl built whole by the kernel (max-ornament-three.ts): the graph's counted triangles are
 * its live rail's and exactly the beads it allocates, an 80-triangle icosphere each, inside the scene's budget on
 * every band.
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

const trianglesOf = (id: string, box: LtBox29, volumes: readonly TemplateVolume29[]) => {
  const space = ltGpuSpace29(box);
  const spec = maxVolumeSpec29(id, volumes, {
    reference: { width: space.width, height: space.height },
    accent: '#c9a227',
    seed: 29,
    triangleBudget: TRIANGLE_BUDGET,
  });
  if (!spec) throw new Error(`the kernel refused ${id} on ${String(box.width)}`);
  const graph = buildMaxOrnamentGraph(spec);
  if (!graph) throw new Error(`no graph for ${id} on ${String(box.width)}`);
  const { triangles } = graph;
  graph.dispose();
  return triangles;
};

describe('gold-sparks and particles-gl: the kernel graph', () => {
  it('builds the live rail and exactly the beads, an icosphere each, within the triangle budget', () => {
    for (const [id, gpuFor] of [
      ['gold-sparks', goldSparksGpuFor29],
      ['particles-gl', particlesGlGpuFor29],
    ] as const)
      for (const box of BANDS) {
        const volumes = gpuFor(box);
        const rail = volumes.filter((v) => v.geometry !== 'point-field');
        const beads = volumes.reduce((sum, v) => sum + (v.geometry === 'point-field' ? v.segmentsMax : 0), 0);
        const whole = trianglesOf(id, box, volumes);
        expect(whole - trianglesOf(id, box, rail)).toBe(beads * ICOSPHERE_TRIANGLES);
        expect(whole).toBeLessThanOrEqual(TRIANGLE_BUDGET);
      }
  });
});
