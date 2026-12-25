import { describe, expect, it } from 'vitest';
import { TEMPLATE_DESIGNS_29 } from '../../../../../shared/lower-thirds/templates/lower-third-template-data';
import type { TemplateVolume29 } from '../../../../../shared/lower-thirds/templates/lower-third-template-types';
import { beamGl29 } from '../../../../../shared/lower-thirds/motion/light/beam-gl';
import { sampleLtBox29 } from '../../../../../shared/lower-thirds/motion/kit/conformance';
import type { LtBox29, LtMotion29, LtRect29 } from '../../../../../shared/lower-thirds/motion/kit/contract';
import { GOLD_SPARKS_MOTION_29 } from '../../../../../shared/lower-thirds/motion/light/gold-sparks';
import { goldThread29 } from '../../../../../shared/lower-thirds/motion/light/gold-thread';
import { ltGpuSpace29 } from '../../../../../shared/lower-thirds/motion/light/gpu';
import { maxcBands29 } from '../../../../../shared/lower-thirds/motion/light/maxc-gpu-test-kit';
import { PARTICLES_GL_MOTION_29 } from '../../../../../shared/lower-thirds/motion/light/particles-gl';
import { ribbonGl29 } from '../../../../../shared/lower-thirds/motion/light/ribbon-gl';
import { ribbonWave29 } from '../../../../../shared/lower-thirds/motion/light/ribbon-wave';
import { maxVolumeSpec29 } from '../../../../../shared/lower-thirds/volumes/max-template-volume';
import { buildMaxOrnamentGraph } from './max-ornament-three';

/*
 * The kernel's limits beyond the contract (its header, B143), against the six reviewed Max items on three bands (built
 * by gpuFor, as their host builds them) and the Max templates: none reaches one where it would show.
 */
const ITEMS = [
  GOLD_SPARKS_MOTION_29,
  PARTICLES_GL_MOTION_29,
  ribbonGl29,
  ribbonWave29,
  beamGl29,
  goldThread29,
];
/** The item host's triangle budget (createLtMotionVolumeHost29's default). */
const BUDGET = 18000;
/** A band as an output k times the size draws it: every measured rect, and its px, scaled with it. */
const scaled = (box: LtBox29, k: number): LtBox29 => {
  const r = (rect: LtRect29): LtRect29 => ({
    x: rect.x * k,
    y: rect.y * k,
    width: rect.width * k,
    height: rect.height * k,
  });
  return {
    width: box.width * k,
    height: box.height * k,
    px: box.px * k,
    lines: box.lines.map((line) => ({
      rect: r(line.rect),
      words: line.words.map(r),
      graphemes: line.graphemes.map(r),
    })),
  };
};
/**
 * The sample band (1080p), maxc's wide band (px 1.25) and the sample on a 720p output. Not maxc's narrow band: it keeps
 * the sample's 1080p text lines (the role line ends 34 px below it), so an item that follows its lines is refused there.
 */
const BANDS = [sampleLtBox29(), maxcBands29()[1] ?? sampleLtBox29(), scaled(sampleLtBox29(), 2 / 3)];
const bands = (motion: LtMotion29) =>
  BANDS.map((box) => ({ box, volumes: motion.gpuFor ? motion.gpuFor(box) : (motion.gpu ?? []) }));
const everyVolume = (): { owner: string; volume: TemplateVolume29 }[] => [
  ...ITEMS.flatMap((motion) =>
    bands(motion).flatMap(({ volumes }) => volumes.map((volume) => ({ owner: motion.id, volume }))),
  ),
  ...TEMPLATE_DESIGNS_29.flatMap((design) =>
    (design.gpu?.sceneGraph ?? []).map((volume) => ({ owner: design.id, volume })),
  ),
];
const repeatsAPoint = (volume: TemplateVolume29) =>
  volume.path.some((point, i) => i > 0 && point.every((value, axis) => value === volume.path[i - 1]?.[axis]));
const morphs = (volume: TemplateVolume29) => volume.takeover.keyframes.some((key) => key.morph !== undefined);

describe('no reviewed Max item reaches a kernel limit where it would show (B143)', () => {
  it.each(ITEMS.map((motion) => [motion.id, motion] as const))(
    '%s: its round and flat beads and its meshes fit the triangle budget on every band',
    (id, motion) => {
      for (const { box, volumes } of bands(motion)) {
        const space = ltGpuSpace29(box);
        const spec = maxVolumeSpec29(id, volumes, {
          reference: { width: space.width, height: space.height },
          accent: '#c8a24a',
          colours: { text: '#ffffff', ground: '#101418' },
          anchorDepth: true,
          seed: 29,
          triangleBudget: BUDGET,
        });
        expect(spec, `${id} on ${String(box.width)}`).not.toBeNull();
        const graph = spec ? buildMaxOrnamentGraph(spec) : null;
        expect(graph, `${id} on ${String(box.width)}`).not.toBeNull();
        expect(graph?.triangles ?? Infinity).toBeLessThanOrEqual(BUDGET);
        graph?.dispose();
      }
    },
  );

  it('no swept profile that morphs its path repeats a point (the kernel drops one, and the morph path with it)', () => {
    const swept = everyVolume().filter(({ volume }) => volume.geometry === 'swept-profile');
    expect(swept.length).toBeGreaterThan(0);
    expect(
      swept
        .filter(({ volume }) => morphs(volume) && repeatsAPoint(volume))
        .map(({ owner, volume }) => `${owner} ${volume.id}`),
    ).toEqual([]);
  });

  it('every light weighted by facing is on a volume without a fold (its facing follows the twist only)', () => {
    const faced = everyVolume().filter(({ volume }) => volume.light?.facing !== undefined);
    // ribbon-gl's lit faces, as its flat twin weights its quads by the twist's turn.
    expect(new Set(faced.map(({ owner }) => owner))).toEqual(new Set([ribbonGl29.id]));
    expect(faced.filter(({ volume }) => volume.fold !== undefined).map(({ volume }) => volume.id)).toEqual(
      [],
    );
  });
});
