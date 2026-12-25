import { describe, expect, it } from 'vitest';
import { TEMPLATE_DESIGNS_29 } from '../templates/lower-third-template-data';
import type { TemplateDesign29, TemplateVolume29 } from '../templates/lower-third-template-types';
import { ltEase29 } from '../motion/kit/contract';
import { isOrnamentFrame, ornamentUnit } from './max-ornament';
import {
  MAX_VOLUME_PX_PER_UNIT_29,
  maxVolumeFrame29,
  maxVolumeRoute29,
  maxVolumeSpec29,
  sampleVolumeKeys29,
  volumeLoopProgress29,
  volumePose29,
} from './max-template-volume';

const MAX = TEMPLATE_DESIGNS_29.filter(
  (design): design is TemplateDesign29 & { gpu: NonNullable<TemplateDesign29['gpu']> } => design.gpu !== null,
);
const specOf = (design: (typeof MAX)[number]) =>
  maxVolumeSpec29(design.id, design.gpu.sceneGraph, {
    reference: { width: design.scene.width, height: design.scene.height },
    accent: design.template.input.look.accent ?? '#ffffff',
    seed: design.gpu.fixedSeed,
    triangleBudget: design.gpu.triangleBudget,
  });
const first = MAX[0];
if (!first) throw new Error('Expected Max templates with a scene graph');
const volume = (design: (typeof MAX)[number], i = 0): TemplateVolume29 => {
  const found = design.gpu.sceneGraph[i];
  if (!found) throw new Error('Expected a volume');
  return found;
};

describe('Max TemplateVolume adapter: the data, as the kernel takes it', () => {
  it('every Max template (and only Max ones) carries a scene graph', () => {
    expect(MAX.length).toBeGreaterThan(0);
    for (const design of MAX) expect(design.template.tier, design.id).toBe('max');
  });

  it.each(MAX.map((design) => [design.id, design] as const))(
    '%s: the kernel accepts every volume, in register with its source node',
    (_id, design) => {
      const spec = specOf(design);
      expect(spec, design.id).not.toBeNull();
      if (!spec) return;
      expect(spec.camera).toBe('fixed-orthographic');
      expect(spec.seed).toBe(design.gpu.fixedSeed);
      expect(spec.triangleBudget).toBe(18000);
      expect(spec.nodes).toHaveLength(design.gpu.sceneGraph.length);
      const scene = new Map(design.scene.nodes.map((node) => [node.id, node]));
      for (const [i, node] of spec.nodes.entries()) {
        const source = volume(design, i);
        if (node.kind !== 'volume') throw new Error('Expected a volume node');
        expect(node.geometry).toBe(source.geometry);
        expect(node.profile).toBe(source.profile);
        expect(node.segments).toBe(source.segmentsMax);
        expect(node.roughness).toBe(source.material.roughness);
        expect(node.metalness).toBe(source.material.metalness);
        expect(node.fill).toBe(design.template.input.look.accent);
        expect(node.section).toBeCloseTo(source.depth * MAX_VOLUME_PX_PER_UNIT_29, 9);
        // XYZ kept: every authored z is in the kernel's path.
        expect(node.path.map(([, , z]) => z / MAX_VOLUME_PX_PER_UNIT_29)).toEqual(
          source.path.map(([, , z]) => expect.closeTo(z, 9) as unknown),
        );
        // A solid's path is its source rectangle, to the pixel (the data keeps 0.01 unit = 1 px precision).
        const rect = scene.get(source.sourceNode);
        expect(rect, source.sourceNode).toBeDefined();
        if (rect?.kind === 'rect') {
          const xs = node.path.map(([x]) => node.anchor[0] + x),
            ys = node.path.map(([, y]) => node.anchor[1] + y);
          expect(Math.abs(Math.min(...xs) - rect.x)).toBeLessThan(0.5);
          expect(Math.abs(Math.max(...xs) - (rect.x + rect.width))).toBeLessThan(0.5);
          expect(Math.abs(Math.min(...ys) - rect.y)).toBeLessThan(0.5);
          expect(Math.abs(Math.max(...ys) - (rect.y + rect.height))).toBeLessThan(0.5);
        }
      }
    },
  );

  it('refuses what the kernel cannot honour (no volumes, an unknown profile, a colour that is not one)', () => {
    const options = { reference: { width: 1280, height: 720 }, accent: '#9be0cc', seed: 29 };
    expect(maxVolumeSpec29('x', [], options)).toBeNull();
    expect(maxVolumeSpec29('x', [{ ...volume(first), profile: 'star' }], options)).toBeNull();
    expect(maxVolumeSpec29('x', [volume(first)], { ...options, accent: 'red' })).toBeNull();
    expect(maxVolumeSpec29('x', [volume(first)], options)).not.toBeNull();
  });
});

describe('Max TemplateVolume phases: a seek of the authored keyframes', () => {
  const keys = volume(first).assembly;

  it('returns the authored value at each key, holds outside, and eases (ltEase29) inside a segment', () => {
    for (const key of keys) {
      const pose = sampleVolumeKeys29(keys, key.p);
      expect(pose.z).toBe(key.z);
      expect(pose.opacity).toBe(key.opacity);
    }
    expect(sampleVolumeKeys29(keys, -1)).toEqual(sampleVolumeKeys29(keys, 0));
    expect(sampleVolumeKeys29(keys, 2)).toEqual(sampleVolumeKeys29(keys, 1));
    const [a, b] = keys;
    if (!a || !b || a.opacity === b.opacity) throw new Error('Expected a moving first segment');
    const mid = (a.p + b.p) / 2;
    expect(sampleVolumeKeys29(keys, mid).opacity).toBeCloseTo(
      (a.opacity ?? 1) + ((b.opacity ?? 1) - (a.opacity ?? 1)) * ltEase29(0.5),
      12,
    );
  });

  it.each(MAX.map((design) => [design.id, design] as const))(
    '%s: in = assembly, out = exit (never reversed assembly), takeover and loop at start, mid and end',
    (_id, design) => {
      for (const v of design.gpu.sceneGraph) {
        const at = (phase: 'in' | 'out' | 'hold' | 'takeover', p: number) => volumePose29(v, { phase, p });
        const keyed = (list: typeof v.assembly, p: number) => sampleVolumeKeys29(list, p);
        for (const p of [0, 0.5, 1]) {
          expect(at('in', p)).toEqual(keyed(v.assembly, p));
          expect(at('out', p)).toEqual(keyed(v.exit, p));
          expect(at('takeover', p)).toEqual(keyed(v.takeover.keyframes, p));
          expect(at('hold', p)).toEqual(
            v.liveLoop.activePartOnly ? keyed(v.liveLoop.keyframes, p) : keyed(v.liveLoop.keyframes, 0),
          );
        }
        // Landed at the end of in; gone at the end of out.
        expect(at('in', 1).opacity).toBe(v.assembly[v.assembly.length - 1]?.opacity);
        expect(at('out', 1).opacity).toBe(v.exit[v.exit.length - 1]?.opacity);
        expect(at('out', 1).opacity).toBe(0);
        // The loop starts and ends at rest.
        expect(at('hold', 0)).toEqual(at('hold', 1));
      }
    },
  );

  it('the template clock loop and each volume’s own loop agree (same period and active part in the data)', () => {
    for (const design of MAX) {
      const plan = design.motion.plan.loop;
      expect(plan, design.id).not.toBeNull();
      for (const v of design.gpu.sceneGraph) {
        expect(v.liveLoop.periodMs).toBe(plan?.periodMs);
        expect(v.liveLoop.activeFraction).toBe(plan?.activeFraction);
        expect(v.liveLoop.wordsAffected).toBe(false);
      }
    }
    const v = volume(first);
    const period = v.liveLoop.periodMs,
      active = period * v.liveLoop.activeFraction;
    expect(volumeLoopProgress29(v, 0)).toBe(0);
    expect(volumeLoopProgress29(v, active / 2)).toBeCloseTo(0.5, 12);
    expect(volumeLoopProgress29(v, active * 2)).toBe(1);
    expect(volumeLoopProgress29(v, period + active / 2)).toBeCloseTo(0.5, 12);
  });

  it('reduced motion: landed for in, hold and takeover, gone for out, no loop', () => {
    const v = volume(first);
    const landed = sampleVolumeKeys29(v.assembly, 1);
    for (const phase of ['in', 'hold', 'takeover'] as const)
      for (const p of [0, 0.3, 1]) expect(volumePose29(v, { phase, p, reduced: true })).toEqual(landed);
    expect(volumePose29(v, { phase: 'out', p: 0, reduced: true }).opacity).toBe(0);
  });
});

describe('Max TemplateVolume frames for the kernel', () => {
  it.each(MAX.map((design) => [design.id, design] as const))(
    '%s: valid kernel frames at the start, middle and end of every phase; deterministic',
    (_id, design) => {
      const spec = specOf(design);
      if (!spec) throw new Error('Expected a spec');
      for (const phase of ['in', 'out', 'hold', 'takeover'] as const)
        for (const p of [0, 0.5, 1]) {
          const at = { phase, p, previous: MAX[1]?.gpu.sceneGraph };
          const frame = maxVolumeFrame29(spec, design.gpu.sceneGraph, at);
          expect(isOrnamentFrame(spec, frame), `${phase} ${String(p)}`).toBe(true);
          expect(maxVolumeFrame29(spec, design.gpu.sceneGraph, at)).toEqual(frame);
          expect(JSON.stringify(maxVolumeFrame29(spec, design.gpu.sceneGraph, at))).toBe(
            JSON.stringify(frame),
          );
        }
    },
  );

  it('maps authored z and degrees into kernel units, with the fixed camera and the rest light', () => {
    const spec = specOf(first);
    if (!spec) throw new Error('Expected a spec');
    const v = volume(first);
    const frame = maxVolumeFrame29(spec, first.gpu.sceneGraph, { phase: 'out', p: 0.5 });
    const pose = sampleVolumeKeys29(v.exit, 0.5);
    const node = frame.nodes[0];
    expect(node?.z).toBeCloseTo(pose.z * MAX_VOLUME_PX_PER_UNIT_29 * ornamentUnit(spec.bounds), 12);
    expect(node?.ry).toBeCloseTo((pose.rotateY * Math.PI) / 180, 12);
    expect(frame.camera).toEqual([0, 0, 4]);
    expect(frame.light).toEqual([1.4, 1.8, 3, 2.2]);
  });

  it('takeover remaps from the previous volume anchors continuously, landing on its own', () => {
    const [a, b] = MAX;
    if (!a || !b) throw new Error('Expected two Max templates');
    const spec = specOf(b);
    if (!spec) throw new Error('Expected a spec');
    const at = (p: number) =>
      maxVolumeFrame29(spec, b.gpu.sceneGraph, { phase: 'takeover', p, previous: a.gpu.sceneGraph });
    const start = at(0),
      mid = at(0.5),
      end = at(1);
    const moved = b.gpu.sceneGraph.findIndex((v, i) => {
      const from = a.gpu.sceneGraph[i % a.gpu.sceneGraph.length];
      return from !== undefined && from.position[0] !== v.position[0];
    });
    expect(moved).toBeGreaterThanOrEqual(0);
    expect(start.nodes[moved]?.x).not.toBe(0);
    expect(Math.abs(mid.nodes[moved]?.x ?? 0)).toBeLessThan(Math.abs(start.nodes[moved]?.x ?? 0));
    for (const node of end.nodes) {
      expect(node.x).toBe(0);
      expect(node.y).toBe(0);
    }
    // Without a previous drawing, no travel.
    for (const node of maxVolumeFrame29(spec, b.gpu.sceneGraph, { phase: 'takeover', p: 0 }).nodes)
      expect([node.x, node.y]).toEqual([0, 0]);
  });
});

describe('Max TemplateVolume fallback: when the automatic Pro version shows', () => {
  const base = {
    gpu: first.gpu,
    tier: 'max',
    movement: 'bold',
    reduced: false,
    chip: true,
    scope: 'output',
    visible: true,
    failed: false,
  } as const;

  it('draws only a Max template, in Bold, on a visible output with a chip and a working kernel', () => {
    expect(maxVolumeRoute29(base)).toEqual({ mode: 'max', reason: 'drawn' });
    expect(maxVolumeRoute29({ ...base, chip: false })).toEqual({ mode: 'pro', reason: 'no-gpu' });
    expect(maxVolumeRoute29({ ...base, failed: true })).toEqual({ mode: 'pro', reason: 'failed' });
    expect(maxVolumeRoute29({ ...base, reduced: true })).toEqual({ mode: 'pro', reason: 'reduced' });
    expect(maxVolumeRoute29({ ...base, movement: 'calm' })).toEqual({ mode: 'pro', reason: 'calm' });
    expect(maxVolumeRoute29({ ...base, scope: 'operator' })).toEqual({ mode: 'pro', reason: 'operator' });
    expect(maxVolumeRoute29({ ...base, visible: false })).toEqual({ mode: 'pro', reason: 'hidden' });
    expect(maxVolumeRoute29({ ...base, tier: 'pro' })).toEqual({ mode: 'pro', reason: 'not-max' });
    expect(maxVolumeRoute29({ ...base, gpu: null })).toEqual({ mode: 'pro', reason: 'no-volumes' });
    expect(maxVolumeRoute29({ ...base, gpu: { ...first.gpu, textInGpu: true as false } })).toEqual({
      mode: 'pro',
      reason: 'contract',
    });
  });

  it('every Max template’s contract holds, and its Calm policy moves no volume (so Calm is Pro)', () => {
    for (const design of MAX) {
      expect(maxVolumeRoute29({ ...base, gpu: design.gpu }).mode, design.id).toBe('max');
      expect(design.gpu.fallbackChangesWords).toBe(false);
      expect(design.motion.calm.inMs).toBe(250);
      expect(design.motion.calm.outMs).toBe(180);
      expect(design.motion.calm.loop).toMatch(/paint-only opacity/u);
      expect(design.motion.calm.takeover).toMatch(/whole crossfade/u);
    }
  });
});
