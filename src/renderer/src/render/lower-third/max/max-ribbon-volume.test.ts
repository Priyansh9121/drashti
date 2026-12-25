import { describe, expect, it } from 'vitest';
import type { TemplateVolume29 } from '../../../../../shared/lower-thirds/templates/lower-third-template-types';
import type { LtBox29 } from '../../../../../shared/lower-thirds/motion/kit/contract';
import { sampleLtBox29 } from '../../../../../shared/lower-thirds/motion/kit/conformance';
import { ltGpuSpace29 } from '../../../../../shared/lower-thirds/motion/light/gpu';
import { ribbonGlGpu29 } from '../../../../../shared/lower-thirds/motion/light/ribbon-gl';
import { ribbonWaveGpu29 } from '../../../../../shared/lower-thirds/motion/light/ribbon-wave';
import { maxVolumeSpec29 } from '../../../../../shared/lower-thirds/volumes/max-template-volume';
import { buildMaxOrnamentGraph } from './max-ornament-three';

/*
 * SC-MAXG2: ribbon-gl's and ribbon-wave's D5-B volumes are accepted by the ONE kernel (no longer refused as 0.19 px
 * sections, nor for a live channel) and its built scene stays inside the Max triangle budget, on every band. Built
 * with the kernel's own CPU construction.
 */

/** TemplateGpu29.triangleBudget, the Max ceiling createLtMotionVolumeHost29 builds against. */
const BUDGET = 18000;
const SAMPLE = sampleLtBox29();
const BANDS: readonly (readonly [string, LtBox29])[] = [
  ['sample', SAMPLE],
  ['narrow', { ...SAMPLE, width: 900, height: 160 }],
  ['hidpi', { ...SAMPLE, width: 2700, height: 480, px: 2 }],
];
const ITEMS: readonly (readonly [string, (box: LtBox29) => readonly TemplateVolume29[]])[] = [
  ['ribbon-gl', ribbonGlGpu29],
  ['ribbon-wave', ribbonWaveGpu29],
];

/**
 * The kernel's triangles for one item's volumes on one band (the band in authored px is the reference frame). A null
 * spec is the kernel refusing the volumes (limits, budget, a colour role without a colour): the item would stay Pro.
 */
function triangles(id: string, volumes: readonly TemplateVolume29[], box: LtBox29): number {
  const s = ltGpuSpace29(box);
  const spec = maxVolumeSpec29(id, volumes, {
    reference: { width: s.width, height: s.height },
    accent: '#c9a227',
    // ribbon-gl's light and ribbon-wave's rail are text ink, ribbon-gl's centreline ground ink: the host's colours.
    colours: { text: '#f4efe2', ground: '#14110c' },
    // An LtMotion29 item's anchor z is its resting depth (the rail on the strip's face, the shadow behind).
    anchorDepth: true,
    seed: 29,
    triangleBudget: BUDGET,
  });
  if (!spec) throw new Error(`the kernel refused ${id}`);
  const graph = buildMaxOrnamentGraph(spec);
  if (!graph) throw new Error(`no graph for ${id}`);
  expect(graph.root.children.map((group) => group.name)).toEqual(volumes.map((volume) => volume.id));
  const count = graph.triangles;
  graph.dispose();
  return count;
}

describe('ribbon-gl and ribbon-wave Max volumes build inside the triangle budget', () => {
  it.each(BANDS)('on the %s band', (_band, box) => {
    const counts = ITEMS.map(([id, build]) => triangles(id, build(box), box));
    for (const count of counts) {
      expect(count).toBeGreaterThan(0);
      expect(count).toBeLessThanOrEqual(BUDGET);
    }
    // A takeover between the two draws both item scenes at once: still inside one budget.
    expect(counts.reduce((sum, count) => sum + count, 0)).toBeLessThanOrEqual(BUDGET);
  });
});
