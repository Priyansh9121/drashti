import { describe, expect, it } from 'vitest';
import { TEMPLATE_DESIGNS_29 } from '../templates/lower-third-template-data';
import type { TemplateVolume29, VolumeKeyframe29 } from '../templates/lower-third-template-types';
import { ltEase29 } from '../motion/kit/contract';
import { ltGpuChannel29, ltGpuProblems29 } from '../motion/light/gpu';
import { ornamentUnit } from './max-ornament';
import {
  isLiveVolume29,
  maxVolumeFrame29,
  maxVolumeSpec29,
  sampleVolumeKeys29,
  volumePose29,
} from './max-template-volume';

const keys = (...list: Partial<VolumeKeyframe29>[]): VolumeKeyframe29[] =>
  list.map((key) => ({ p: 0, z: 0, opacity: 1, ...key }));
/** A swept underline using every live block and channel (as the reviewed Max items need them). */
const underline: TemplateVolume29 = {
  id: 'underline',
  sourceNode: 'p2',
  geometry: 'swept-profile',
  profile: 'flat-ribbon',
  position: [-5, -1, 0.5],
  path: [
    [0, 0, 0],
    [10, 0, 0],
  ],
  depth: 0.04,
  thickness: 0.02,
  segmentsMax: 48,
  material: { roughness: 0.4, metalness: 0.4, colourRole: 'accent' },
  contour: { span: [0, 1], closed: false },
  light: { colourRole: 'text', edge: 'soft', facing: 30 },
  fold: { panels: 12, panelsPerFold: 4, sections: 3 },
  view: { kind: 'perspective', focal: 6, vanish: [0, 0.4] },
  assembly: keys(
    { p: 0, sweep: 0, skewX: 0.6, twist: 140, fold: 0.18 },
    { p: 1, sweep: 1, skewX: 0, twist: 0, fold: 0 },
  ),
  exit: keys({ p: 0, gapAt: 0.5, gapLength: 0 }, { p: 1, gapLength: 1, opacity: 0 }),
  takeover: {
    kind: 'continuous-volume-anchor-remap',
    mechanism: 'pathBoundsMorph',
    from: 'previous-volume-anchors',
    keyframes: keys({ p: 0, morph: 0 }, { p: 1, morph: 1 }),
  },
  liveLoop: {
    periodMs: 4000,
    activeFraction: 1,
    activePartOnly: true,
    wordsAffected: false,
    keyframes: keys({ p: 0, lightAt: 0, lightOpacity: 0.2 }, { p: 1, lightAt: 1, lightOpacity: 0.2 }),
  },
};
const options = {
  reference: { width: 1280, height: 720 },
  accent: '#c9a227',
  colours: { text: '#f8f4e8' },
  seed: 29,
};

describe('a live swept volume through maxk’s adapter', () => {
  it('conforms, and reaches the kernel as a live node with its parts in source px', () => {
    expect(ltGpuProblems29([underline])).toEqual([]);
    expect(isLiveVolume29(underline)).toBe(true);
    // Its light is the text role: without that colour it stays on the Pro twin.
    expect(maxVolumeSpec29('u', [underline], { ...options, colours: {} })).toBeNull();
    const node = maxVolumeSpec29('u', [underline], options)?.nodes[0];
    if (node?.kind !== 'volume') throw new Error('Expected a volume node');
    expect(node.live).toBe(true);
    expect(node.thickness).toBeCloseTo(2, 9);
    expect(node.contour).toEqual({ span: [0, 1], closed: false });
    expect(node.light).toMatchObject({ colour: '#f8f4e8', edge: 'soft' });
    expect(node.light?.facing).toBeCloseTo(Math.PI / 6, 12);
    expect(node.fold).toEqual({ panels: 12, panelsPerFold: 4, sections: 3 });
    expect(node.view).toEqual({ kind: 'perspective', focal: 600, vanish: [640, 320] });
    // The templates' anchor z stays undrawn unless asked (an item's host asks).
    expect(node.lift).toBeUndefined();
    const item = maxVolumeSpec29('u', [underline], { ...options, anchorDepth: true })?.nodes[0];
    expect(item?.kind === 'volume' ? item.lift : undefined).toBeCloseTo(50, 9);
  });

  it('sends each live channel per frame, in the kernel’s measures', () => {
    const spec = maxVolumeSpec29('u', [underline], options);
    if (!spec) throw new Error('Expected a spec');
    const unit = ornamentUnit(spec.bounds) * 100;
    const at = (phase: 'in' | 'out' | 'hold', p: number) =>
      maxVolumeFrame29(spec, [underline], { phase, p }).nodes[0];
    const read = (list: readonly VolumeKeyframe29[], name: 'sweep' | 'twist' | 'fold' | 'skewX', p: number) =>
      ltGpuChannel29(list, name, p) ?? Number.NaN;
    const mid = at('in', 0.4);
    expect(mid?.sweep).toBeCloseTo(read(underline.assembly, 'sweep', 0.4), 12);
    expect(mid?.twist).toBeCloseTo((read(underline.assembly, 'twist', 0.4) * Math.PI) / 180, 12);
    expect(mid?.fold).toBeCloseTo(read(underline.assembly, 'fold', 0.4) * unit, 12);
    expect(mid?.skewX).toBeCloseTo(read(underline.assembly, 'skewX', 0.4), 12);
    // Unkeyed channels are at rest: the out keys give the gap only, so the sweep is whole.
    expect(at('out', 0.5)?.sweep).toBe(1);
    expect(at('out', 0.5)?.gapAt).toBe(0.5);
    expect(at('hold', 0.25)?.lightOpacity).toBeCloseTo(0.2, 12);
    // No template volume is live: the 80 templates stay plain nodes with plain poses.
    const templates = TEMPLATE_DESIGNS_29.flatMap((each) => each.gpu?.sceneGraph ?? []);
    expect(templates.length).toBeGreaterThan(400);
    expect(templates.filter(isLiveVolume29).map((volume) => volume.id)).toEqual([]);
  });

  it('morphs its path from the paired previous volume (same id) through the takeover', () => {
    const spec = maxVolumeSpec29('u', [underline], options);
    if (!spec) throw new Error('Expected a spec');
    const unit = ornamentUnit(spec.bounds) * 100;
    const previous: TemplateVolume29 = {
      ...underline,
      position: [-3, 1, 0],
      path: [
        [0, 1, 0],
        [4, 1, 0],
      ],
    };
    const other: TemplateVolume29 = { ...underline, id: 'other', position: [4, 2, 0] };
    const at = (p: number) =>
      maxVolumeFrame29(spec, [underline], { phase: 'takeover', p, previous: [other, previous] }).nodes[0];
    // Paired by id (not index 0): it starts on the previous anchor and path.
    expect(at(0)?.x).toBeCloseTo(2 * unit, 12);
    expect(at(0)?.path).toEqual([
      [0, unit, 0],
      [4 * unit, unit, 0],
    ]);
    expect(at(1)?.x).toBe(0);
    expect(at(1)?.path?.[1]?.[0]).toBeCloseTo(10 * unit, 12);
  });
});

describe('per-channel keys (the Max GPU contract) and the templates', () => {
  it('reads a key without z or opacity at rest (0 and 1), and lets another channel’s key sit inside a ramp', () => {
    const bare: TemplateVolume29 = {
      ...underline,
      assembly: [
        { p: 0, rotateZ: 10 },
        { p: 1, rotateZ: 20 },
      ],
      // ribbon-wave's shape: a foldStack key inside the opacity ramp, which gives neither z nor opacity.
      exit: [
        { p: 0.4, opacity: 1 },
        { p: 0.5, foldStack: 0 },
        { p: 1, foldStack: 1, opacity: 0 },
      ],
    };
    expect(ltGpuProblems29([bare])).toEqual([]);
    const landing = volumePose29(bare, { phase: 'in', p: 0.5 });
    expect(landing.z).toBe(0);
    expect(landing.opacity).toBe(1);
    expect(landing.rotateZ).toBeCloseTo(10 + 10 * ltEase29(0.5), 12);
    // The dissolve keeps its authored ease from 0.4 to 1: the foldStack key at 0.5 does not cut it.
    expect(volumePose29(bare, { phase: 'out', p: 0.7 }).opacity).toBeCloseTo(1 - ltEase29(0.5), 12);
    const spec = maxVolumeSpec29('u', [bare], options);
    if (!spec) throw new Error('Expected a spec');
    const node = maxVolumeFrame29(spec, [bare], { phase: 'in', p: 0.5 }).nodes[0];
    expect(node?.z).toBe(0);
    expect(node?.opacity).toBe(1);
  });

  it('reads each channel on its own keys: a channel holds past its last key instead of falling to rest', () => {
    const turned: TemplateVolume29 = {
      ...underline,
      assembly: keys({ p: 0, rotateZ: 10 }, { p: 0.5, z: 1 }, { p: 1, z: 2 }),
    };
    const pose = volumePose29(turned, { phase: 'in', p: 1 });
    expect(pose.rotateZ).toBe(10);
    expect(pose.z).toBe(2);
  });

  it('gives every template volume the same pose as before (their keys never mix channel sets)', () => {
    let seen = 0;
    for (const design of TEMPLATE_DESIGNS_29) {
      for (const volume of design.gpu?.sceneGraph ?? []) {
        for (const p of [0, 0.13, 0.5, 0.87, 1]) {
          for (const [phase, list] of [
            ['in', volume.assembly],
            ['out', volume.exit],
            ['takeover', volume.takeover.keyframes],
          ] as const) {
            const now = volumePose29(volume, { phase, p });
            const before = sampleVolumeKeys29(list, p);
            for (const channel of Object.keys(before) as (keyof typeof before)[])
              expect(now[channel]).toBeCloseTo(before[channel], 12);
            seen++;
          }
        }
      }
    }
    expect(seen).toBeGreaterThan(0);
  });
});
