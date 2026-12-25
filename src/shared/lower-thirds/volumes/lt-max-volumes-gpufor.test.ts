import { describe, expect, it } from 'vitest';
import type { TemplateVolume29 } from '../templates/lower-third-template-types';
import { DEFAULT_LOWER_THIRD_LOOK } from '../lower-thirds';
import {
  ltBandVolumes29,
  ltFromInkColours29,
  ltHasVolumes29,
  ltKernelColour29,
  ltMixColour29,
  ltPreviousVolumes29,
  ltVolumeColours29,
  ltVolumeInks29,
  ltVolumeInkSources29,
  ltVolumeReplacedNodes29,
} from './lt-max-volumes';
import { ltMotion29 } from '../motion/kit';
import { sampleLtBox29, sampleLtContext29 } from '../motion/kit/conformance';
import type { LtBox29, LtMotion29, LtNode29 } from '../motion/kit/contract';
import { ltGpuShift29, ltGpuSpace29 } from '../motion/light/gpu';

/*
 * The reviewed Max items on the per-band GPU contract (sc-maxint, from sc-maxg1's hand-over): an item's own
 * gpuFor(box) first (1), the look's text and ground colours (2), a takeover's previous volumes moved into the band
 * (3), the flat lights a light block draws (4), and a takeover's volumes fading from the outgoing look (5).
 */

const motionOf = (id: string): LtMotion29 => {
  const motion = ltMotion29(id);
  if (!motion) throw new Error(`${id}: not registered`);
  return motion;
};
const BANDS: readonly LtBox29[] = [
  sampleLtBox29(),
  { ...sampleLtBox29(), width: 2200, height: 416, px: 2 },
  { ...sampleLtBox29(), width: 1500, height: 160, px: 1 },
];
const BUILT = ['beam-gl', 'gold-thread'] as const;

describe('1. an item’s own gpuFor(box) first; the per-item placing only as the fallback', () => {
  it.each(BUILT)('%s: its gpuFor(box), as it is, in the band’s one unit space', (id) => {
    const motion = motionOf(id);
    for (const box of BANDS) {
      expect(motion.gpuFor?.(box).length ?? 0).toBeGreaterThan(0);
      const band = ltBandVolumes29(motion, box);
      const space = ltGpuSpace29(box);
      expect(band?.volumes).toEqual(motion.gpuFor?.(box));
      expect(band?.reference).toEqual({ width: space.width, height: space.height });
    }
  });

  it('prefers gpuFor over a static gpu, and places a static gpu only without one', () => {
    const own = motionOf('ribbon-gl');
    const fallback = ltBandVolumes29(own, sampleLtBox29());
    expect(fallback).not.toBeNull();
    const built: TemplateVolume29[] = (motionOf('beam-gl').gpuFor?.(sampleLtBox29()) ?? []).slice(0, 1);
    const both: LtMotion29 = { ...own, gpuFor: () => built };
    expect(ltBandVolumes29(both, sampleLtBox29())?.volumes).toBe(built);
    // Without gpuFor the static gpu is placed as before.
    expect(ltBandVolumes29({ ...own }, sampleLtBox29())).toEqual(fallback);
    // An empty build, or no measured band: none.
    expect(ltBandVolumes29({ ...own, gpuFor: () => [] }, sampleLtBox29())).toBeNull();
    expect(ltBandVolumes29(both, { ...sampleLtBox29(), px: 0 })).toBeNull();
  });

  it('counts an item with gpuFor or a static gpu as having volumes, and no other', () => {
    expect(ltHasVolumes29(motionOf('beam-gl'))).toBe(true);
    expect(ltHasVolumes29(motionOf('ribbon-gl'))).toBe(true);
    expect(ltHasVolumes29(motionOf('plate-shutter'))).toBe(false);
    expect(ltHasVolumes29({ ...motionOf('ribbon-gl'), gpu: undefined, gpuFor: () => [] })).toBe(true);
    // Neither (ribbon-gl builds its own since sc-maxg2: both taken away).
    expect(ltHasVolumes29({ ...motionOf('ribbon-gl'), gpu: [], gpuFor: undefined })).toBe(false);
    expect(ltHasVolumes29(null)).toBe(false);
  });
});

describe('2. the look’s colours in the kernel’s words (#rrggbb)', () => {
  it('takes #rgb and #rrggbb, in lower case, and nothing else', () => {
    expect(ltKernelColour29('#ABCDEF')).toBe('#abcdef');
    expect(ltKernelColour29('#fa0')).toBe('#ffaa00');
    expect(ltKernelColour29(' #101828 ')).toBe('#101828');
    for (const bad of ['#10182880', 'red', 'rgb(1,2,3)', '', null, undefined])
      expect(ltKernelColour29(bad)).toBeUndefined();
  });

  it('a look’s accent (or the default), its text and its band as the ground, without its alpha', () => {
    expect(ltVolumeColours29(DEFAULT_LOWER_THIRD_LOOK, '#c8a24a')).toEqual({
      accent: ltKernelColour29(DEFAULT_LOWER_THIRD_LOOK.accent ?? '#c8a24a'),
      text: DEFAULT_LOWER_THIRD_LOOK.text,
      ground: DEFAULT_LOWER_THIRD_LOOK.band,
    });
    expect(ltVolumeColours29({ text: 'white', band: '#123' }, '#C8A24A')).toEqual({
      accent: '#c8a24a',
      ground: '#112233',
    });
  });
});

describe('3. a takeover’s previous volumes: the outgoing item’s own, moved into the incoming band', () => {
  const box = sampleLtBox29();
  it.each(BUILT)('%s: gpuFor(ctx.from), each anchor moved by ltGpuShift29', (id) => {
    const motion = motionOf(id);
    // The outgoing band, measured in the incoming band's px: 40 px right and 20 px up of it, a little smaller.
    const from: LtBox29 = { ...box, x: 40, y: -20, width: box.width - 60, height: box.height - 10 };
    const previous = ltPreviousVolumes29(motion, from, box);
    const own = motion.gpuFor?.(from) ?? [];
    const [dx, dy] = ltGpuShift29(ltGpuSpace29(from), ltGpuSpace29(box));
    expect(previous).toHaveLength(own.length);
    previous?.forEach((volume, i) => {
      const was = own[i];
      expect(volume.id).toBe(was?.id);
      expect(volume.position[0]).toBeCloseTo((was?.position[0] ?? NaN) + dx, 12);
      expect(volume.position[1]).toBeCloseTo((was?.position[1] ?? NaN) + dy, 12);
      expect(volume.position[2]).toBe(was?.position[2]);
      expect({ ...volume, position: null }).toEqual({ ...was, position: null });
    });
    // The shift: from's centre in to's units (y up).
    expect(dx).toBeCloseTo((40 + (box.width - 60) / 2 - box.width / 2) / (100 * box.px), 12);
    expect(dy).toBeCloseTo((box.height / 2 - (-20 + (box.height - 10) / 2)) / (100 * box.px), 12);
  });

  it('the same band: the outgoing volumes as they are; an outgoing item without volumes: none', () => {
    expect(ltPreviousVolumes29(motionOf('beam-gl'), box, box)).toEqual(motionOf('beam-gl').gpuFor?.(box));
    expect(ltPreviousVolumes29(motionOf('plate-shutter'), box, box)).toBeNull();
    // A fallback item's placed static gpu moves the same way.
    const from = { ...box, x: 12, y: 0 };
    const placed = ltBandVolumes29(motionOf('ribbon-gl'), from)?.volumes ?? [];
    const moved = ltPreviousVolumes29(motionOf('ribbon-gl'), from, box) ?? [];
    expect(moved[0]?.position[0]).toBeCloseTo((placed[0]?.position[0] ?? NaN) + 12 / (100 * box.px), 12);
  });
});

describe('4. the flat lights and dots a volume draws itself are hidden while it draws', () => {
  const ids = (id: string) => {
    const motion = motionOf(id);
    const ctx = sampleLtContext29();
    const band = ltBandVolumes29(motion, ctx.box);
    return band ? ltVolumeReplacedNodes29(motion.scene(ctx), band.volumes) : [];
  };

  it.each(BUILT)('%s: its light block draws the light, so its flat light node is hidden too', (id) => {
    expect(ids(id)).toContain('p0-light');
    const lit = (ltBandVolumes29(motionOf(id), sampleLtBox29())?.volumes ?? []).filter((v) => v.light);
    expect(lit.map((v) => v.sourceNode)).toContain('p0');
  });

  // ribbon-gl's own volumes (sc-maxg2's D5-B) have light blocks: without them, its flat lights keep drawing.
  it('a volume without a light block keeps its part’s flat lights drawing (ribbon-gl’s volumes without theirs)', () => {
    const ctx = sampleLtContext29();
    const scene = motionOf('ribbon-gl').scene(ctx);
    const lights = scene.filter((node) => /(?:^|-)light(?:-|$)/u.test(node.id));
    expect(lights.length).toBeGreaterThan(0);
    const volumes = ltBandVolumes29(motionOf('ribbon-gl'), ctx.box)?.volumes ?? [];
    expect(volumes.some((volume) => volume.light !== undefined)).toBe(true);
    const unlit = volumes.map(({ light, ...rest }) => rest);
    const replaced = ltVolumeReplacedNodes29(scene, unlit);
    for (const light of lights) expect(replaced).not.toContain(light.id);
    // With them, each light whose part's volume has one is the volume's.
    const lit = new Set(volumes.filter((volume) => volume.light).map((volume) => volume.sourceNode));
    for (const light of lights)
      expect(ids('ribbon-gl').includes(light.id), light.id).toBe(lit.has(light.part));
  });

  it('dots only where their part’s volume is a point field (its beads draw them)', () => {
    const node = (id: string, part: string, kind: LtNode29['kind']): LtNode29 =>
      ({ id, part, kind, layer: 'ornament' }) as unknown as LtNode29;
    const volume = (id: string, sourceNode: string, geometry: TemplateVolume29['geometry']) =>
      ({
        ...(motionOf('beam-gl').gpuFor?.(sampleLtBox29())[0] ?? {}),
        id,
        sourceNode,
        geometry,
      }) as TemplateVolume29;
    const nodes = [node('a-dot', 'a', 'dot'), node('a-rail', 'a', 'path'), node('b-dot', 'b', 'dot')];
    expect(
      ltVolumeReplacedNodes29(nodes, [volume('va', 'a', 'point-field'), volume('vb', 'b', 'swept-profile')]),
    ).toEqual(['a-dot', 'a-rail']);
  });
});

describe('5. a takeover’s volumes start in the outgoing look and fade to their own, as the twin does', () => {
  it('mixes in sRGB as color-mix does: the outgoing colour at 1, its own at 0', () => {
    expect(ltMixColour29('#ff0000', '#0000ff', 1)).toBe('#ff0000');
    expect(ltMixColour29('#ff0000', '#0000ff', 0)).toBe('#0000ff');
    expect(ltMixColour29('#ff0000', '#0000ff', 0.5)).toBe('#800080');
    expect(ltMixColour29('#101828', '#ffffff', 0.25)).toBe('#c3c5c9');
    expect(ltMixColour29('#ff0000', '#0000ff', 2)).toBe('#ff0000');
    expect(ltMixColour29('#ff0000', '#0000ff', Number.NaN)).toBe('#0000ff');
  });

  const beam = () => {
    const motion = motionOf('beam-gl');
    const ctx = sampleLtContext29();
    const volumes = motion.gpuFor?.(ctx.box) ?? [];
    return { volumes, ...ltVolumeInkSources29(motion.scene(ctx), volumes) };
  };

  it('each volume follows its own part’s flat nodes, its light the part’s light nodes', () => {
    const { volumes, sources } = beam();
    expect(sources.map((s) => s.id)).toEqual(volumes.map((v) => v.id));
    const p0 = sources.find((s) => s.id === 'beam-gl-p0');
    expect(p0?.surface).toEqual(['p0-top', 'p0-front']);
    expect(p0?.lights).toEqual(['p0-light']);
    expect(p0?.role).toBe(volumes.find((v) => v.id === 'beam-gl-p0')?.material.colourRole);
    expect(p0?.light).toBe(volumes.find((v) => v.id === 'beam-gl-p0')?.light?.colourRole);
  });

  it('mixes each volume’s role colour by its part’s largest share; 0 keeps its own; its light by its lights’', () => {
    const { sources } = beam();
    const own = { accent: '#c8a24a', text: '#ffffff', ground: '#101828' };
    const from = { accent: '#2050e0', text: '#000000', ground: '#f0f0f0' };
    const shares = new Map([
      ['p0-top', 0.25],
      ['p0-front', 0.5],
    ]);
    const inks = ltVolumeInks29(sources, (id) => shares.get(id) ?? 0, own, from);
    const p0 = sources.find((s) => s.id === 'beam-gl-p0');
    if (!p0) throw new Error('p0');
    expect(inks.get('beam-gl-p0')).toEqual({ fill: ltMixColour29(from[p0.role], own[p0.role], 0.5) });
    // Nothing said for the other parts: their own colours (absent).
    expect([...inks.keys()]).toEqual(['beam-gl-p0']);
    // Its light follows the light node's share.
    const lit = ltVolumeInks29(sources, (id) => (id === 'p0-light' ? 1 : 0), own, from);
    expect(lit.get('beam-gl-p0')).toEqual({ glow: from[p0.light ?? 'text'] });
    // All at 0: every volume its own.
    expect(ltVolumeInks29(sources, () => 0, own, from).size).toBe(0);
    // The same look on both sides: nothing to fade.
    expect(ltVolumeInks29(sources, () => 1, own, own).size).toBe(0);
  });

  it('a node a scene paints in an outgoing ink is wholly the outgoing look’s', () => {
    const node = (id: string, fill: string): LtNode29 =>
      ({ id, part: 'p0', kind: 'path', layer: 'ornament', fill }) as unknown as LtNode29;
    const { outgoing } = ltVolumeInkSources29(
      [node('from-ground', 'fromGround'), node('own', 'ground'), node('accent', 'fromAccent')],
      [],
    );
    expect([...outgoing]).toEqual(['from-ground', 'accent']);
  });

  it('the outgoing look’s inks (sc-ltv2’s fromInks, ltLookInks29) in the kernel’s words: its ground without alpha', () => {
    // ltLookInks29's ground is hexAlpha(band, bandOpacity): "#rrggbbaa", or "#rgbaa" for a short band.
    expect(ltFromInkColours29({ ground: '#101828cc', accent: '#C8A24A', text: '#fff' })).toEqual({
      accent: '#c8a24a',
      text: '#ffffff',
      ground: '#101828',
    });
    expect(ltFromInkColours29({ ground: '#123ff', accent: '#2050e0', text: '#000000' })).toEqual({
      accent: '#2050e0',
      text: '#000000',
      ground: '#112233',
    });
    expect(ltFromInkColours29({ ground: '#101828', accent: 'red', text: 'rgb(0, 0, 0)' })).toEqual({
      ground: '#101828',
    });
    expect(ltFromInkColours29({ ground: '#1018', accent: '#2050e0', text: '#000000' })).toEqual({
      accent: '#2050e0',
      text: '#000000',
    });
    expect(ltFromInkColours29(null)).toBeNull();
    expect(ltFromInkColours29(undefined)).toBeNull();
  });
});
