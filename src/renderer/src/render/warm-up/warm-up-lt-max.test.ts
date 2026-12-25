import { describe, expect, it } from 'vitest';
import { isTemplateStyle29 } from '../../../../shared/lower-thirds/designs/lower-third-designs-29';
import { ltBandVolumes29 } from '../../../../shared/lower-thirds/volumes/lt-max-volumes';
import { ltMotion29, ltMotionIds29 } from '../../../../shared/lower-thirds/motion/kit';
import type { LtBox29 } from '../../../../shared/lower-thirds/motion/kit/contract';
import { sampleLtBox29 } from '../../../../shared/lower-thirds/motion/kit/conformance';
import type { MaxOrnamentSpec } from '../../../../shared/lower-thirds/volumes/max-ornament';
import { maxVolumeSpec29 } from '../../../../shared/lower-thirds/volumes/max-template-volume';
import { loadedTemplateDesign29, loadTemplateDesigns29 } from '../lower-third/template/template-designs';
import { WARM_MAX_TEMPLATE_29, warmScenes } from './WarmUp';

/*
 * ONE Max warm path (sc-maxint, joined with sc-warm): the warm-up's one Max scene is its Max template's, drawn on the
 * screen's own volume route (MaxTemplateVolumeLayer29, createMaxVolumeHost29, the one output-effect session), gated on
 * a chip and Pro elsewhere (warm-up-templates.test.ts). The reviewed 48's Max items (lt-motion-volume.tsx) draw
 * on that same host and kernel, so that one scene warms theirs too, as long as their kernel specs ask for nothing its
 * spec does not: the same material and camera, and only volume geometries and profiles it has.
 */

const AT = 1_800_000_000_000;

const BANDS: readonly LtBox29[] = [
  sampleLtBox29(),
  { ...sampleLtBox29(), width: 2200, height: 416, px: 2 },
  { ...sampleLtBox29(), width: 1500, height: 160, px: 1 },
];

/** The reviewed Max items: every registered LtMotion29 with GPU volumes. */
const maxItems = () =>
  ltMotionIds29()
    .map((id) => ltMotion29(id))
    .filter((motion) => motion?.gpu !== undefined);

const volumeNodes = (spec: MaxOrnamentSpec) =>
  spec.nodes.flatMap((node) => (node.kind === 'volume' ? [node] : []));

describe('the warm-up’s one Max warm path', () => {
  it('has one Max scene, its Max template’s, and no reviewed Max item of its own', () => {
    const max = new Set(maxItems().map((motion) => motion?.id));
    const scenes = warmScenes().filter((s) => {
      const layer = s.state(true, AT).layers.lowerThird;
      if (!layer) return false;
      if (isTemplateStyle29(layer.look.style)) return layer.look.style === WARM_MAX_TEMPLATE_29;
      return max.has(layer.animation);
    });
    expect(scenes.map((s) => s.key)).toEqual([`lower-third-template29-max/${WARM_MAX_TEMPLATE_29}/bold`]);
  });

  it('warms every reviewed Max item’s kernel: the same material and camera, its geometries and profiles', async () => {
    await loadTemplateDesigns29();
    const design = loadedTemplateDesign29(WARM_MAX_TEMPLATE_29);
    if (!design?.gpu) throw new Error('the warm Max template has no GPU volumes');
    const warm = maxVolumeSpec29(design.id, design.gpu.sceneGraph, {
      reference: { width: design.scene.width, height: design.scene.height },
      accent: '#c9a227',
      seed: design.gpu.fixedSeed,
      triangleBudget: design.gpu.triangleBudget,
    });
    if (!warm) throw new Error('the kernel refuses the warm Max template');
    const geometries = new Set(volumeNodes(warm).map((node) => node.geometry));
    const profiles = new Set(volumeNodes(warm).map((node) => node.profile));
    const items = maxItems();
    expect(items).toHaveLength(6);
    for (const motion of items) {
      if (!motion) continue;
      for (const box of BANDS) {
        const band = ltBandVolumes29(motion, box);
        // D5-A→B update: the look's text and ground colours and anchors at their own depth, as the mount gives them
        // (beam-gl's and gold-thread's own volumes have text-ink lights and parts).
        const spec = band
          ? maxVolumeSpec29(motion.id, band.volumes, {
              reference: band.reference,
              accent: '#c9a227',
              colours: { text: '#ffffff', ground: '#101828' },
              anchorDepth: true,
              seed: 29,
              triangleBudget: 18000,
            })
          : null;
        const at = `${motion.id} on ${String(box.width)}x${String(box.height)}`;
        if (!spec) throw new Error(`${at}: the kernel refuses its volumes`);
        expect(spec.material, at).toBe(warm.material);
        expect(spec.camera, at).toBe(warm.camera);
        for (const node of volumeNodes(spec)) {
          expect(geometries, `${at}: ${node.id}`).toContain(node.geometry);
          expect(profiles, `${at}: ${node.id}`).toContain(node.profile);
        }
      }
    }
  });
});
