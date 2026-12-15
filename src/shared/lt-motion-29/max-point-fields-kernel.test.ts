/**
 * gold-sparks and particles-gl point fields in sc-maxgpu's kernel (fe4e7c0b2): the adapter accepts them on every band,
 * and its own frames (maxVolumeFrame29, its beads from volumeBeads29) sit on the flat twin's dots. Their rails key
 * `sweep` and a mesh `morph`, which the kernel draws from its live-meshes commit; until then the item stays Pro, so
 * these specs are built from the two point fields.
 */
import { describe, expect, it } from 'vitest';
import type { TemplateVolume29 } from '../lower-third-template-types-29';
import { ornamentUnit } from '../max-ornament';
import {
  MAX_VOLUME_PX_PER_UNIT_29,
  maxVolumeFrame29,
  maxVolumeSpec29,
  type MaxVolumeAt29,
  type MaxVolumePhase29,
} from '../max-template-volume-29';
import { sampleLtBox29, sampleLtContext29 } from './conformance';
import {
  ltLoopMs29,
  type LtBox29,
  type LtMotion29,
  type LtMotionPhase29,
  type LtNodeFrame29,
} from './contract';
import { GOLD_SPARKS_MOTION_29, GOLD_SPARKS_TRAIL_COUNT_29, goldSparksGpuFor29 } from './gold-sparks';
import { LT_GPU_PX_PER_UNIT_29, ltGpuFraction29, ltGpuShift29, ltGpuSpace29 } from './gpu';
import { PARTICLES_GL_MOTION_29, particlesGlGpuFor29 } from './particles-gl';

/** Three measured bands: the 1080p sample, a large output's (px 1.4) and a small preview's (px 0.5). */
const BANDS: readonly LtBox29[] = [
  sampleLtBox29(),
  { ...sampleLtBox29(), width: 1680, height: 300, px: 1.4 },
  { ...sampleLtBox29(), width: 560, height: 110, px: 0.5 },
];
const ITEMS = [
  { motion: GOLD_SPARKS_MOTION_29, gpuFor: goldSparksGpuFor29 },
  { motion: PARTICLES_GL_MOTION_29, gpuFor: particlesGlGpuFor29 },
] as const;
const KERNEL_PHASE: Record<LtMotionPhase29, MaxVolumePhase29> = {
  in: 'in',
  out: 'out',
  still: 'hold',
  takeover: 'takeover',
};

const fieldsOf = (volumes: readonly TemplateVolume29[]) =>
  volumes.filter((v) => v.geometry === 'point-field');
const specOf = (id: string, box: LtBox29, fields: readonly TemplateVolume29[]) => {
  const space = ltGpuSpace29(box);
  return maxVolumeSpec29(id, fields, {
    reference: { width: space.width, height: space.height },
    accent: '#c9a227',
    colours: { text: '#f8f4e8', ground: '#101418' },
    seed: 29,
  });
};
const lengthOf = (motion: LtMotion29, phase: LtMotionPhase29) =>
  phase === 'in'
    ? motion.inMs
    : phase === 'out'
      ? motion.outMs
      : phase === 'takeover'
        ? motion.takeoverMs
        : motion.loopMs;
const node = (nodes: readonly LtNodeFrame29[] | undefined, id: string): LtNodeFrame29 => {
  const found = nodes?.find((n) => n.id === id);
  if (!found) throw new Error(`no node ${id}`);
  return found;
};

interface Bead {
  readonly x: number;
  readonly y: number;
  readonly r: number;
  readonly opacity: number;
}

/**
 * The kernel's beads for each point field at one moment, in the band's units: maxVolumeFrame29's node (its anchor's
 * takeover remap and its opacity) and the node's beads, from world units back to authored units.
 */
function kernelBeads(
  id: string,
  box: LtBox29,
  fields: readonly TemplateVolume29[],
  phase: LtMotionPhase29,
  ms: number,
  lengthMs: number,
  previous?: readonly TemplateVolume29[],
): Map<string, Bead[]> {
  const spec = specOf(id, box, fields);
  if (!spec) throw new Error(`the kernel refused ${id}`);
  const unit = ornamentUnit(spec.bounds) * MAX_VOLUME_PX_PER_UNIT_29;
  const kernel = KERNEL_PHASE[phase];
  const p = lengthMs > 0 ? Math.min(1, Math.max(0, ms / lengthMs)) : 1;
  const at: MaxVolumeAt29 =
    kernel === 'hold'
      ? { phase: kernel, p, loopMs: ms }
      : { phase: kernel, p, ms, lengthMs, ...(previous ? { previous } : {}) };
  const frame = maxVolumeFrame29(spec, fields, at);
  const out = new Map<string, Bead[]>();
  fields.forEach((volume, i) => {
    const pose = frame.nodes[i];
    if (pose?.id !== volume.id) throw new Error(`no pose for ${volume.id}`);
    const [ax, ay] = [volume.position[0] + pose.x / unit, volume.position[1] + pose.y / unit];
    out.set(
      volume.id,
      (pose.beads ?? []).map(([x, y, , size, opacity]) => ({
        x: ax + x / unit,
        y: ay + y / unit,
        r: size / unit / 2,
        opacity: opacity * pose.opacity,
      })),
    );
  });
  return out;
}

/** A twin dot in units (the band's own space). */
function dotOf(box: LtBox29, dot: LtNodeFrame29): Bead {
  const [x, y] = ltGpuFraction29(ltGpuSpace29(box), (dot.cx ?? 0) / box.width, (dot.cy ?? 0) / box.height);
  return { x, y, r: (dot.r ?? 0) / (LT_GPU_PX_PER_UNIT_29 * box.px), opacity: dot.opacity ?? 1 };
}

/** Within 1 authored px in place, 0.2 px in radius and 0.01 in opacity. */
function expectBead(kernel: Bead | undefined, twin: Bead, where: string, radius = true): void {
  expect(kernel, where).toBeDefined();
  if (!kernel) return;
  expect(Math.abs(kernel.x - twin.x), `${where} x`).toBeLessThan(0.01);
  expect(Math.abs(kernel.y - twin.y), `${where} y`).toBeLessThan(0.01);
  if (radius) expect(Math.abs(kernel.r - twin.r), `${where} r`).toBeLessThan(0.002);
  expect(Math.abs(kernel.opacity - twin.opacity), `${where} opacity`).toBeLessThan(0.01);
}

describe("gold-sparks and particles-gl point fields in sc-maxgpu's kernel", () => {
  it('are accepted by the kernel adapter on every band: one points node of segmentsMax beads per field', () => {
    for (const { motion, gpuFor } of ITEMS)
      for (const box of BANDS) {
        const fields = fieldsOf(gpuFor(box));
        expect(fields.map((v) => v.id)).toEqual(['volume-p1', 'volume-p0']);
        const spec = specOf(motion.id, box, fields);
        expect(spec, `${motion.id} ${String(box.width)}`).not.toBeNull();
        expect(spec?.nodes.map((n) => [n.id, n.kind, n.kind === 'points' ? n.count : 0])).toEqual(
          fields.map((v) => [v.id, 'points', v.segmentsMax]),
        );
      }
  });

  it("draws gold-sparks' emitter and its lagged depth trail on the flat twin's dots (in, out, still)", () => {
    const motion = GOLD_SPARKS_MOTION_29;
    for (const box of BANDS) {
      const ctx = sampleLtContext29({ box });
      const fields = fieldsOf(goldSparksGpuFor29(box));
      for (const phase of ['in', 'out', 'still'] as const) {
        const length = lengthOf(motion, phase);
        for (let ms = 0; ms <= length; ms += phase === 'still' ? 500 : 10) {
          const at = phase === 'still' ? ltLoopMs29(ms, length) : ms;
          const frame = motion.frame(phase, ms, ctx);
          const beads = kernelBeads(motion.id, box, fields, phase, at, length);
          const where = `${String(box.width)} ${phase}@${String(ms)}`;
          expectBead(beads.get('volume-p0')?.[0], dotOf(box, node(frame.nodes, 'p0')), `${where} p0`);
          // The kernel lists a trail deepest first: its bead m is trail point (count - 1 - m).
          const trail = beads.get('volume-p1') ?? [];
          expect(trail).toHaveLength(GOLD_SPARKS_TRAIL_COUNT_29);
          trail.forEach((bead, m) => {
            const i = GOLD_SPARKS_TRAIL_COUNT_29 - 1 - m;
            expectBead(bead, dotOf(box, node(frame.nodes, `p1-${String(i)}`)), `${where} p1-${String(i)}`);
          });
        }
      }
    }
  });

  it("draws particles-gl's two seeded layers on the flat twin's dots (in, out, still and the takeover remap)", () => {
    const motion = PARTICLES_GL_MOTION_29;
    for (const box of BANDS) {
      const ctx = sampleLtContext29({ box });
      const fields = fieldsOf(particlesGlGpuFor29(box));
      for (const phase of ['in', 'out', 'still'] as const) {
        const length = lengthOf(motion, phase);
        for (let ms = 0; ms <= length; ms += phase === 'still' ? 250 : 10) {
          const at = phase === 'still' ? ltLoopMs29(ms, length) : ms;
          const frame = motion.frame(phase, ms, ctx);
          const beads = kernelBeads(motion.id, box, fields, phase, at, length);
          for (const layer of ['p0', 'p1'] as const)
            (beads.get(`volume-${layer}`) ?? []).forEach((bead, j) =>
              expectBead(
                bead,
                dotOf(box, node(frame.nodes, `${layer}-${String(j)}`)),
                `${String(box.width)} ${phase}@${String(ms)} ${layer}-${String(j)}`,
              ),
            );
        }
      }
    }
    // The takeover: the outgoing item's fields, moved into this band's space (as the host passes them).
    const box = sampleLtBox29();
    const from: LtBox29 = { ...box, width: 820, height: 180 };
    const ctx = sampleLtContext29({ box, from });
    const [sx, sy] = ltGpuShift29(ltGpuSpace29(from), ltGpuSpace29(box));
    const previous = fieldsOf(particlesGlGpuFor29(from)).map((v): TemplateVolume29 => ({
      ...v,
      position: [v.position[0] + sx, v.position[1] + sy, v.position[2]],
    }));
    const fields = fieldsOf(particlesGlGpuFor29(box));
    for (let ms = 0; ms <= motion.takeoverMs; ms += 10) {
      const frame = motion.frame('takeover', ms, ctx);
      const beads = kernelBeads(motion.id, box, fields, 'takeover', ms, motion.takeoverMs, previous);
      for (const layer of ['p0', 'p1'] as const)
        (beads.get(`volume-${layer}`) ?? []).forEach((bead, j) =>
          expectBead(
            bead,
            dotOf(box, node(frame.nodes, `${layer}-${String(j)}`)),
            `takeover@${String(ms)} ${layer}-${String(j)}`,
            ms >= 400,
          ),
        );
    }
  });
});
