import { describe, expect, it } from 'vitest';
import { mergeReviewedNative29, reviewedFrame } from './lower-third-29-frame';
import { reviewedLowerThird } from './lower-third-29';
import {
  LT_KERNEL_PATH_MAX_29,
  LT_MAX_VOLUME_SPACES_29,
  ltBandVolumes29,
  ltKernelPath29,
  ltKernelProfile29,
  ltReplacesReviewedOrnament29,
  ltVolumeKeysPerChannel29,
  ltVolumeReplacedNodes29,
  ltVolumeRoute29,
} from './lt-max-volumes-29';
import { ltMotion29, ltMotionIds29 } from './lt-motion-29';
import { LT_MOTION_PHASES_29, ltSample29, type LtBox29, type LtMotion29 } from './lt-motion-29/contract';
import { sampleLtBox29, sampleLtContext29 } from './lt-motion-29/conformance';
import { GOLD_SPARKS_PARTS_29 } from './lt-motion-29/gold-sparks';
import { PARTICLES_GL_PARTS_29 } from './lt-motion-29/particles-gl';
import { LT_GPU_SECTION_MIN_29, ltGpuChannel29 } from './lt-motion-29/gpu';
import { ORNAMENT_VOLUME_PROFILES } from './max-ornament';
import { maxVolumeFrame29, maxVolumeSpec29 } from './max-template-volume-29';

const MAX_IDS = [
  'beam-gl',
  'gold-sparks',
  'gold-thread',
  'particles-gl',
  'ribbon-gl',
  'ribbon-wave',
] as const;
const motionOf = (id: string): LtMotion29 => {
  const motion = ltMotion29(id);
  if (!motion) throw new Error(`${id}: not registered`);
  return motion;
};
/** The sample band (1080p) and the same words on a 4K screen and a wider, shorter band. */
const BANDS: readonly LtBox29[] = [
  sampleLtBox29(),
  { ...sampleLtBox29(), width: 2200, height: 416, px: 2 },
  { ...sampleLtBox29(), width: 1500, height: 160, px: 1 },
];
const close = (a: number, b: number) => expect(a).toBeCloseTo(b, 6);
// D5-A→B update: the kernel is given the look's text and ground colours and anchors at their own depth, as the mount
// gives them (beam-gl and gold-thread's own volumes have text-ink lights and parts, which need the text colour).
const specOf = (id: string, box: LtBox29) => {
  const band = ltBandVolumes29(motionOf(id), box);
  if (!band) throw new Error(`${id}: no volumes`);
  return {
    band,
    spec: maxVolumeSpec29(id, band.volumes, {
      reference: band.reference,
      accent: '#c8a24a',
      colours: { text: '#ffffff', ground: '#101828' },
      anchorDepth: true,
      seed: 29,
    }),
  };
};

describe('the Max items’ volumes on a measured band (maxk’s convention)', () => {
  it('exactly the six Max items carry volumes, and each has its space', () => {
    expect(ltMotionIds29().filter((id) => (motionOf(id).gpu?.length ?? 0) > 0)).toEqual([...MAX_IDS]);
    expect(Object.keys(LT_MAX_VOLUME_SPACES_29).sort()).toEqual([...MAX_IDS]);
  });

  it.each(MAX_IDS)('%s: the kernel takes every band’s volumes, inside the band, with real depth', (id) => {
    for (const box of BANDS) {
      const { band, spec } = specOf(id, box);
      expect(band.reference).toEqual({ width: box.width / box.px, height: box.height / box.px });
      expect(spec, `${id} at ${String(box.width)}x${String(box.height)}`).not.toBeNull();
      if (!spec) continue;
      expect(spec.camera).toBe('fixed-orthographic');
      for (const volume of band.volumes) {
        expect(ORNAMENT_VOLUME_PROFILES as readonly string[]).toContain(volume.profile);
        expect(volume.depth * 100).toBeGreaterThanOrEqual(0.5);
      }
      for (const at of [
        { phase: 'in', p: 0.5 },
        { phase: 'out', p: 0.5 },
        { phase: 'takeover', p: 0.5 },
        { phase: 'hold', p: 1, loopMs: 3000 },
      ] as const) {
        const frame = maxVolumeFrame29(spec, band.volumes, at);
        expect(frame.nodes).toHaveLength(band.volumes.length);
        for (const node of frame.nodes)
          expect(Object.values(node).every((v) => typeof v !== 'number' || Number.isFinite(v))).toBe(true);
      }
    }
  });

  // D5-A→B update: gold-sparks and particles-gl build their volumes per band (gpuFor, sc-maxg3), drawn as built, as maxc's
  // are; the 1280 x 216 reference band is gone. Each underline still runs across its part, gold-sparks' drawn on by its
  // sweep from path[0] (its left end), particles-gl's centred and never swept (opacity only).
  it('maxa: built on the band itself (D5-B), gold-sparks’ underline swept from its left end, particles-gl’s centred', () => {
    // Units to 3 places (0.1 authored px), as before.
    const near = (a: number, b: number) => expect(a).toBeCloseTo(b, 3);
    for (const box of BANDS) {
      const [W, H] = [box.width / box.px, box.height / box.px];
      for (const [id, part] of [
        ['gold-sparks', GOLD_SPARKS_PARTS_29.p2],
        ['particles-gl', PARTICLES_GL_PARTS_29.p2],
      ] as const) {
        const volumes = ltBandVolumes29(motionOf(id), box)?.volumes ?? [];
        expect(volumes).toEqual(motionOf(id).gpuFor?.(box));
        for (const volume of volumes)
          expect(ORNAMENT_VOLUME_PROFILES as readonly string[]).toContain(volume.profile);
        const rail = volumes.find((v) => v.sourceNode === 'p2');
        if (!rail) throw new Error(`${id}: p2`);
        // Its ends are the part's, its anchor the part's centre (y up), its depth the part's height.
        near(rail.position[0] + (rail.path[0]?.[0] ?? NaN), ((part.x - 0.5) * W) / 100);
        near(
          rail.position[0] + (rail.path[rail.path.length - 1]?.[0] ?? NaN),
          ((part.x + part.width - 0.5) * W) / 100,
        );
        near(rail.position[1], ((0.5 - (part.y + part.height / 2)) * H) / 100);
        near(rail.depth, Math.max(LT_GPU_SECTION_MIN_29, (part.height * H) / 100));
      }
    }
    // A sweep from path[0]: the kernel draws the rail from its start, undrawn as it starts to come in, whole once in,
    // never scaled across. particles-gl's axis has no sweep in any phase.
    const { band, spec } = specOf('gold-sparks', sampleLtBox29());
    if (!spec) throw new Error('spec');
    const at = band.volumes.findIndex((v) => v.sourceNode === 'p2');
    for (const [p, sweep] of [
      [0, 0],
      [1, 1],
    ] as const) {
      const node = maxVolumeFrame29(spec, band.volumes, { phase: 'in', p }).nodes[at];
      expect(node?.sweep).toBe(sweep);
      expect(node?.sx).toBe(1);
    }
    const axis = ltBandVolumes29(motionOf('particles-gl'), sampleLtBox29())?.volumes.find(
      (v) => v.sourceNode === 'p2',
    );
    if (!axis) throw new Error('particles-gl');
    for (const keys of [axis.assembly, axis.exit, axis.takeover.keyframes, axis.liveLoop.keyframes]) {
      expect(keys.length).toBeGreaterThan(0);
      for (const key of keys) expect(key.sweep).toBeUndefined();
    }
  });

  // D5-A→B update (sc-maxg2): maxb's two items now build their own FULL design per band (gpuFor), in the one unit
  // space with every channel at its own keys; they are drawn as they are, not placed here.
  it('maxb: ribbon-gl and ribbon-wave build their own volumes per band (gpuFor), handed on as they are', () => {
    for (const id of ['ribbon-gl', 'ribbon-wave'] as const)
      for (const box of BANDS) {
        const motion = motionOf(id);
        const band = ltBandVolumes29(motion, box);
        expect(band?.reference).toEqual({ width: box.width / box.px, height: box.height / box.px });
        // Exactly the item's own build for this band: no rescale, no re-keying (every channel at its own keys).
        expect(band?.volumes).toEqual(motion.gpuFor?.(box));
        expect(band?.volumes).toHaveLength(id === 'ribbon-gl' ? 3 : 2);
      }
    // The depth shadow sits 12 authored px behind, 2 px thick: -0.12 and 0.02 units, its anchor's resting depth (no
    // key moves it: z is at rest in every key).
    const placed = ltBandVolumes29(motionOf('ribbon-gl'), sampleLtBox29())?.volumes ?? [];
    const shadow = placed.find((v) => v.id === 'ribbon-gl-p2');
    expect(shadow?.position[2]).toBe(-0.12);
    expect(shadow?.thickness).toBe(0.02);
    for (const key of [...(shadow?.assembly ?? []), ...(shadow?.exit ?? [])]) expect(key.z).toBeUndefined();
    // The full design's live channels reach the kernel: the strip's sweep, twist and light, the sheet's fold.
    const strip = placed.find((v) => v.id === 'ribbon-gl-p0');
    expect(strip?.assembly.some((k) => k.sweep !== undefined && k.twist !== undefined)).toBe(true);
    expect(strip?.liveLoop.keyframes.some((k) => k.lightOpacity !== undefined)).toBe(true);
    const sheet = ltBandVolumes29(motionOf('ribbon-wave'), sampleLtBox29())?.volumes.find(
      (v) => v.id === 'ribbon-wave-p0',
    );
    expect(sheet?.assembly.some((k) => k.fold !== undefined && k.foldFlatten !== undefined)).toBe(true);
  });

  // D5-A→B update: maxc's two items now build their own volumes per band (gpuFor, sc-maxg1), already in the kernel's
  // words and every channel at its own JSON times; they are drawn as they are, not placed here.
  it('maxc: built on the band itself, each profile in the kernel’s words, each channel at its own keys', () => {
    for (const id of ['beam-gl', 'gold-thread'] as const)
      for (const box of BANDS) {
        const volumes = ltBandVolumes29(motionOf(id), box)?.volumes ?? [];
        expect(volumes).toEqual(motionOf(id).gpuFor?.(box));
        for (const volume of volumes)
          expect(ORNAMENT_VOLUME_PROFILES as readonly string[]).toContain(volume.profile);
      }
    const box = sampleLtBox29();
    const thread = ltBandVolumes29(motionOf('gold-thread'), box)?.volumes ?? [];
    const arm = thread.find((v) => v.id === 'gold-thread-p0-tl-top');
    if (!arm) throw new Error('arm');
    expect(arm.profile).toBe('flat-ribbon');
    expect(thread.find((v) => v.id === 'gold-thread-p1')?.profile).toBe('rounded-rail');
    expect(thread.find((v) => v.id === 'gold-thread-p2')?.profile).toBe('flat-ribbon');
    expect(ltBandVolumes29(motionOf('beam-gl'), box)?.volumes[0]?.profile).toBe('flat-ribbon');
    // Built on this band's own layout, not the sample band the static field holds.
    const wide = ltBandVolumes29(motionOf('gold-thread'), BANDS[2] ?? box)?.volumes[0];
    expect(wide?.position).not.toEqual(motionOf('gold-thread').gpu?.[0]?.position);
    // railBuildProgress (the sweep) keys at 0 and 460 ms of 700; depth (scaleZ) at 320 ms. At 320 the arm is part
    // built, not whole: its sweep is read from its own keys, absent at the depth's key.
    const at320 = arm.assembly.find((k) => Math.abs(k.p - 320 / 700) < 1e-6);
    expect(at320?.sweep).toBeUndefined();
    const sweep = ltGpuChannel29(arm.assembly, 'sweep', 320 / 700) ?? NaN;
    expect(sweep).toBeGreaterThan(0);
    expect(sweep).toBeLessThan(1);
    close(
      sweep,
      ltSample29(
        [
          { atMs: 0, value: 0 },
          { atMs: 460 / 700, value: 1 },
        ],
        320 / 700,
      ),
    );
    close(at320?.scaleZ ?? NaN, 1);
    expect(at320?.scaleY).toBeUndefined();
  });

  it('reads each channel at its own keys, and leaves a list keyed in full as it is', () => {
    const keys = ltVolumeKeysPerChannel29([
      { p: 0, z: 0, scaleX: 0, opacity: 1 },
      { p: 0.5, z: 0, scaleZ: 1, opacity: 1 },
      { p: 1, z: 0, scaleX: 1, scaleZ: 0, opacity: 1 },
    ]);
    expect(keys.map((k) => k.p)).toEqual([0, 0.5, 1]);
    close(
      keys[1]?.scaleX ?? NaN,
      ltSample29(
        [
          { atMs: 0, value: 0 },
          { atMs: 1, value: 1 },
        ],
        0.5,
      ),
    );
    // Before its first key a channel holds it.
    expect(keys[0]?.scaleZ).toBe(1);
    expect(keys[2]?.scaleZ).toBe(0);
    const full = [
      { p: 0, z: 0.1, rotateX: 30, scaleX: 0, opacity: 0 },
      { p: 1, z: 0.1, rotateX: 0, scaleX: 1, opacity: 1 },
    ];
    expect(ltVolumeKeysPerChannel29(full)).toEqual(full);
  });

  it('names a profile in the kernel’s words, or keeps it (the kernel then refuses it: Pro)', () => {
    expect(ltKernelProfile29('rounded-rail')).toBe('rounded-rail');
    expect(ltKernelProfile29('sheared-cross-section: height 0.06')).toBe('flat-ribbon');
    expect(ltKernelProfile29('shallow-rail: 0.04 wide')).toBe('rounded-rail');
    expect(ltKernelProfile29('something else')).toBe('something else');
  });

  it('fits a path past the kernel’s 64 points by dropping only the points on a straight run (the same shape)', () => {
    // Every Max item's paths fit on every band. D5-A→B update (sc-maxg2): ribbon-wave's sheet is its own 37-point
    // path (the kernel folds it: fold panels), handed on unfitted.
    for (const id of MAX_IDS)
      for (const box of BANDS)
        for (const volume of ltBandVolumes29(motionOf(id), box)?.volumes ?? [])
          expect(volume.path.length, `${id} ${volume.id}`).toBeLessThanOrEqual(LT_KERNEL_PATH_MAX_29);
    const sheet = ltBandVolumes29(motionOf('ribbon-wave'), sampleLtBox29())?.volumes.find(
      (v) => v.id === 'ribbon-wave-p0',
    );
    expect(sheet?.path).toEqual(motionOf('ribbon-wave').gpuFor?.(sampleLtBox29())[0]?.path);
    expect(sheet?.path.length).toBe(37);
    // A corrugated outline with a point per panel (D5-A's sheet: each fold's corner and the midpoint of its straight
    // run), 75 points, is fitted to its 38 corners.
    const outline = Array.from({ length: 75 }, (_, i): readonly [number, number, number] =>
      i % 2 === 0 ? [i / 2, 0, ((i / 2) % 2) * 0.18] : [i / 2, 0, 0.09],
    );
    const fitted = ltKernelPath29(outline);
    expect(fitted).toHaveLength(38);
    // A dropped point lies on the kept outline: each fold's corner stays, each midpoint goes.
    const kept = fitted;
    const onKept = ([x, y, z]: readonly [number, number, number]) =>
      kept.some((a, i) => {
        const b = kept[i + 1];
        if (!b) return false;
        const t = (x - a[0]) / (b[0] - a[0] || 1);
        return (
          t >= 0 &&
          t <= 1 &&
          b[1] === a[1] &&
          Math.abs(y - a[1]) < 1e-9 &&
          Math.abs(z - (a[2] + t * (b[2] - a[2]))) < 1e-4
        );
      });
    expect(outline.every(onKept)).toBe(true);
    expect(fitted.filter((_, i) => i > 0 && i < 37).every(([x]) => Number.isInteger(x))).toBe(true);
    // A path that fits, and one with no straight run, are left as they are.
    const short = [
      [0, 0, 0],
      [1, 0, 0],
      [2, 0, 0],
    ] as const;
    expect(ltKernelPath29(short)).toBe(short);
    const zigzag = Array.from({ length: 70 }, (_, i) => [i, i % 2, 0] as const);
    expect(ltKernelPath29(zigzag)).toHaveLength(70);
    const line = Array.from({ length: 70 }, (_, i) => [i, 0, 0] as const);
    expect(ltKernelPath29(line)).toEqual([line[0], line[69]]);
  });

  it('has no volumes without gpu or without a measured band', () => {
    expect(ltBandVolumes29(motionOf('plate-shutter'), sampleLtBox29())).toBeNull();
    expect(ltBandVolumes29(motionOf('ribbon-gl'), { ...sampleLtBox29(), width: 0 })).toBeNull();
    expect(ltBandVolumes29(motionOf('ribbon-gl'), { ...sampleLtBox29(), px: 0 })).toBeNull();
  });
});

describe('which flat-twin nodes a volume stands in for while the GPU draws', () => {
  const replaced = (id: string) => {
    const motion = motionOf(id);
    const ctx = sampleLtContext29();
    const band = ltBandVolumes29(motion, ctx.box);
    return {
      nodes: motion.scene(ctx),
      ids: band ? ltVolumeReplacedNodes29(motion.scene(ctx), band.volumes) : [],
    };
  };

  // D5-A→B update: beam-gl's and gold-thread's own volumes draw every part, p0's light in its light block too (whose
  // flat light would otherwise draw twice); a dot is a volume's only where it is a point field: gold-sparks' emitter
  // and trail and particles-gl's two layers (D5-B, sc-maxg3), each part drawn on the GPU.
  it('each item: its volumes’ own parts, a dot only a point field’s, a light only a light block’s', () => {
    const range = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => `${prefix}${String(i)}`);
    expect(replaced('gold-sparks').ids).toEqual(['p2', ...range('p1-', 6), 'p0']);
    expect(replaced('particles-gl').ids).toEqual([...range('p1-', 32), 'p2', ...range('p0-', 24)]);
    expect(replaced('beam-gl').ids).toEqual(['p0-top', 'p0-front', 'p0-light', 'p1', 'p2']);
    expect(replaced('gold-thread').ids).toEqual(['p2', 'p0-depth', 'p0-front', 'p0-light', 'p1']);
    // D5-A→B update (sc-maxg2): ribbon-gl's strip has a light block, so it draws p0's lit faces too.
    expect(replaced('ribbon-gl').ids).toEqual([
      'p2',
      ...range('p0-', 24).flatMap((face, i) => [face, `p0-light-${String(i)}`]),
      'p1',
    ]);
    expect(replaced('ribbon-wave').ids).toEqual([...range('p0-', 36), 'p1']);
  });

  // D5-A→B update: a light keeps drawing unless its part's volume has a light block (beam-gl's and gold-thread's p0);
  // an item placed from its static gpu (no gpuFor) still keeps parts its volumes cannot draw.
  it.each(MAX_IDS)('%s: what the volumes cannot draw keeps drawing over them', (id) => {
    const { nodes, ids } = replaced(id);
    const kept = nodes.filter((node) => !ids.includes(node.id));
    if (!motionOf(id).gpuFor) expect(kept.length).toBeGreaterThan(0);
    const volumes = ltBandVolumes29(motionOf(id), sampleLtContext29().box)?.volumes ?? [];
    const lit = new Set(volumes.filter((v) => v.light).map((v) => v.sourceNode));
    const points = new Set(volumes.filter((v) => v.geometry === 'point-field').map((v) => v.sourceNode));
    for (const node of nodes) {
      if (node.kind === 'dot' && !points.has(node.part)) expect(ids).not.toContain(node.id);
      if (/(?:^|-)light(?:-|$)/u.test(node.id))
        expect(ids.includes(node.id), node.id).toBe(lit.has(node.part));
    }
  });
});

describe('the old reviewed ornaments, switched off for the Max items', () => {
  const sampled = (motion: LtMotion29) =>
    LT_MOTION_PHASES_29.filter((phase) => motion.owns.includes(phase)).flatMap((phase) => {
      const length =
        phase === 'in'
          ? motion.inMs
          : phase === 'out'
            ? motion.outMs
            : phase === 'takeover'
              ? motion.takeoverMs
              : motion.loopMs;
      return [0, 0.25, 0.5, 0.75, 1].map((f) => ({
        phase,
        native: motion.frame(phase, f * length, sampleLtContext29()).native,
      }));
    });

  it.each(MAX_IDS)('%s: replaces its reviewed shader and vector ornament, and every frame says so', (id) => {
    const motion = motionOf(id);
    const reviewed = reviewedLowerThird(id);
    expect(reviewed?.gl ?? reviewed?.lottie, `${id} had an old ornament`).toBeDefined();
    expect(ltReplacesReviewedOrnament29(motion, id)).toBe(true);
    for (const { phase, native } of sampled(motion)) {
      if (reviewed?.gl) expect(native?.gl?.p, `${id} ${phase}`).toBe(0);
      if (reviewed?.lottie) expect(native?.lottie, `${id} ${phase}`).toBe(0);
    }
  });

  it('keeps the old paths for any other item, and for another animation’s reviewed item (a saved out)', () => {
    expect(ltReplacesReviewedOrnament29(motionOf('underline-ink'), 'underline-ink')).toBe(false);
    expect(ltReplacesReviewedOrnament29(motionOf('plate-shutter'), 'plate-shutter')).toBe(false);
    expect(ltReplacesReviewedOrnament29(motionOf('ribbon-gl'), 'gold-thread')).toBe(false);
    expect(ltReplacesReviewedOrnament29(null, 'ribbon-gl')).toBe(false);
  });

  it('the merge honours an item’s lottie and gl; one that says nothing keeps the reviewed item’s own', () => {
    const item = reviewedLowerThird('gold-sparks');
    const shader = reviewedLowerThird('ribbon-gl');
    if (!item || !shader) throw new Error('reviewed');
    const sparks = reviewedFrame(item, 'in', 450, 1, 'bold');
    expect(sparks.reviewed?.parts.lottie).toBeGreaterThan(0);
    expect(mergeReviewedNative29(sparks, { lottie: 0 }).reviewed?.parts.lottie).toBe(0);
    expect(mergeReviewedNative29(sparks, { name: { op: 1 } }).reviewed?.parts.lottie).toBe(
      sparks.reviewed?.parts.lottie,
    );
    const ribbon = reviewedFrame(shader, 'in', 450, 1, 'bold');
    expect(ribbon.reviewed?.parts.gl?.p).toBeGreaterThan(0);
    expect(mergeReviewedNative29(ribbon, { gl: { p: 0 } }).reviewed?.parts.gl).toEqual({ p: 0 });
    expect(mergeReviewedNative29(ribbon, { name: { op: 1 } }).reviewed?.parts.gl).toEqual(
      ribbon.reviewed?.parts.gl,
    );
  });
});

describe('when the volumes draw, and when the Pro flat twin does (the same words)', () => {
  const max = {
    volumes: true,
    tier: 'max',
    movement: 'bold',
    reduced: false,
    chip: true,
    scope: 'output',
    visible: true,
    failed: false,
  } as const;
  it('draws on an audience screen with a chip, in Bold', () => {
    expect(ltVolumeRoute29(max)).toEqual({ mode: 'max', reason: 'drawn' });
    expect(ltVolumeRoute29({ ...max, scope: 'preview' })).toEqual({ mode: 'max', reason: 'drawn' });
  });
  it('is Pro for every other case, each with its reason', () => {
    expect(ltVolumeRoute29({ ...max, tier: 'pro' }).reason).toBe('not-max');
    expect(ltVolumeRoute29({ ...max, volumes: false }).reason).toBe('no-volumes');
    expect(ltVolumeRoute29({ ...max, scope: 'operator' }).reason).toBe('operator');
    expect(ltVolumeRoute29({ ...max, visible: false }).reason).toBe('hidden');
    expect(ltVolumeRoute29({ ...max, chip: false }).reason).toBe('no-gpu');
    expect(ltVolumeRoute29({ ...max, reduced: true }).reason).toBe('reduced');
    expect(ltVolumeRoute29({ ...max, movement: 'calm' }).reason).toBe('calm');
    expect(ltVolumeRoute29({ ...max, failed: true }).reason).toBe('failed');
    for (const change of [
      { tier: 'pro' },
      { volumes: false },
      { scope: 'operator' },
      { visible: false },
      { chip: false },
      { reduced: true },
      { movement: 'calm' },
      { failed: true },
    ] as const)
      expect(ltVolumeRoute29({ ...max, ...change }).mode).toBe('pro');
  });
});
