/**
 * gold-sparks and particles-gl in sc-maxgpu's kernel (8e607e42e, with its point takeover 32002f77e and 051726a8c):
 * the adapter accepts each whole item on every band, and its own frames (maxVolumeFrame29: beads from volumeBeads29,
 * a live rail's sweep and takeover path) sit on the flat twin's dots and line.
 */
import { describe, expect, it } from 'vitest';
import type { TemplateVolume29 } from '../../templates/lower-third-template-types';
import { ornamentUnit, type OrnamentPose } from '../../volumes/max-ornament';
import {
  MAX_VOLUME_PX_PER_UNIT_29,
  maxVolumeFrame29,
  maxVolumeSpec29,
  type MaxVolumeAt29,
  type MaxVolumePhase29,
} from '../../volumes/max-template-volume';
import { sampleLtBox29, sampleLtContext29 } from '../kit/conformance';
import {
  ltLoopMs29,
  type LtBox29,
  type LtMotion29,
  type LtMotionPhase29,
  type LtNodeFrame29,
} from '../kit/contract';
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

const specOf = (id: string, box: LtBox29, volumes: readonly TemplateVolume29[]) => {
  const space = ltGpuSpace29(box);
  return maxVolumeSpec29(id, volumes, {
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
/** The outgoing item's volumes in this band's space, as the host passes them (ltGpuShift29). */
const shifted = (volumes: readonly TemplateVolume29[], from: LtBox29, to: LtBox29) => {
  const [sx, sy] = ltGpuShift29(ltGpuSpace29(from), ltGpuSpace29(to));
  return volumes.map((v): TemplateVolume29 => ({
    ...v,
    position: [v.position[0] + sx, v.position[1] + sy, v.position[2]],
  }));
};

interface Bead {
  readonly x: number;
  readonly y: number;
  readonly r: number;
  readonly opacity: number;
}
type End = readonly [number, number];
interface KernelFrame {
  /** Each point field's beads, in the band's units, at its node's opacity. */
  readonly beads: ReadonlyMap<string, readonly Bead[]>;
  /** The rail's pose, and its path's ends in the band's units (its anchor's remap and a takeover's morph path). */
  readonly rail: OrnamentPose;
  readonly ends: readonly End[];
}

/** The kernel's frame for a whole item at one moment, from world units back to the band's authored units. */
function kernelFrame(
  id: string,
  box: LtBox29,
  volumes: readonly TemplateVolume29[],
  phase: LtMotionPhase29,
  ms: number,
  lengthMs: number,
  previous?: readonly TemplateVolume29[],
): KernelFrame {
  const spec = specOf(id, box, volumes);
  if (!spec) throw new Error(`the kernel refused ${id}`);
  const unit = ornamentUnit(spec.bounds) * MAX_VOLUME_PX_PER_UNIT_29;
  const kernel = KERNEL_PHASE[phase];
  const p = lengthMs > 0 ? Math.min(1, Math.max(0, ms / lengthMs)) : 1;
  const at: MaxVolumeAt29 =
    kernel === 'hold'
      ? { phase: kernel, p, loopMs: ms }
      : { phase: kernel, p, ms, lengthMs, ...(previous ? { previous } : {}) };
  const frame = maxVolumeFrame29(spec, volumes, at);
  const beads = new Map<string, Bead[]>();
  const rails: { pose: OrnamentPose; ends: End[] }[] = [];
  volumes.forEach((volume, i) => {
    const pose = frame.nodes[i];
    if (pose?.id !== volume.id) throw new Error(`no pose for ${volume.id}`);
    const [ax, ay] = [volume.position[0] + pose.x / unit, volume.position[1] + pose.y / unit];
    if (volume.geometry === 'point-field') {
      beads.set(
        volume.id,
        (pose.beads ?? []).map(([x, y, , size, opacity]) => ({
          x: ax + x / unit,
          y: ay + y / unit,
          r: size / unit / 2,
          opacity: opacity * pose.opacity,
        })),
      );
      return;
    }
    const path: readonly End[] =
      pose.path?.map(([x, y]): End => [x / unit, y / unit]) ?? volume.path.map(([x, y]): End => [x, y]);
    rails.push({ pose, ends: path.map(([x, y]): End => [ax + x, ay + y]) });
  });
  const [rail] = rails;
  if (!rail) throw new Error(`no rail in ${id}`);
  return { beads, rail: rail.pose, ends: rail.ends };
}

/** A twin dot in units (the band's own space). */
function dotOf(box: LtBox29, dot: LtNodeFrame29): Bead {
  const [x, y] = ltGpuFraction29(ltGpuSpace29(box), (dot.cx ?? 0) / box.width, (dot.cy ?? 0) / box.height);
  return { x, y, r: (dot.r ?? 0) / (LT_GPU_PX_PER_UNIT_29 * box.px), opacity: dot.opacity ?? 1 };
}
/** A twin line's two ends (a path's `d`, M x0 y0 L x1 y1, or a line's x1 y1 x2 y2), in units. */
function endsOf(box: LtBox29, line: LtNodeFrame29): End[] {
  const fromD = line.d?.match(/-?[\d.]+/gu)?.map(Number);
  const [x0, y0, x1, y1] = fromD
    ? [fromD[0], fromD[1], fromD[2], fromD[3] ?? fromD[1]]
    : [line.x1, line.y1, line.x2, line.y2];
  const space = ltGpuSpace29(box);
  return [
    ltGpuFraction29(space, (x0 ?? NaN) / box.width, (y0 ?? NaN) / box.height),
    ltGpuFraction29(space, (x1 ?? NaN) / box.width, (y1 ?? NaN) / box.height),
  ];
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
/** The rail's ends on the twin line's within 1 authored px, and its opacity within 0.01. */
function expectRail(kernel: KernelFrame, box: LtBox29, line: LtNodeFrame29, where: string): void {
  const twin = endsOf(box, line);
  expect(kernel.ends).toHaveLength(2);
  kernel.ends.forEach(([x, y], i) => {
    expect(Math.abs(x - (twin[i]?.[0] ?? NaN)), `${where} rail end ${String(i)} x`).toBeLessThan(0.01);
    expect(Math.abs(y - (twin[i]?.[1] ?? NaN)), `${where} rail end ${String(i)} y`).toBeLessThan(0.01);
  });
  expect(Math.abs(kernel.rail.opacity - (line.opacity ?? 1)), `${where} rail opacity`).toBeLessThan(0.01);
}
/** The rail's drawn part on the twin line's drawn part (1 - its dash offset). */
function expectSweep(kernel: KernelFrame, line: LtNodeFrame29, where: string): void {
  const drawn = 1 - (line.dashOffset ?? 0);
  expect(Math.abs((kernel.rail.sweep ?? NaN) - drawn), `${where} sweep`).toBeLessThan(0.01);
}

describe("gold-sparks and particles-gl in sc-maxgpu's kernel", () => {
  it('are accepted whole by the kernel adapter on every band: the live rail, then the two point fields', () => {
    for (const { motion, gpuFor } of ITEMS)
      for (const box of BANDS) {
        const volumes = gpuFor(box);
        const spec = specOf(motion.id, box, volumes);
        expect(spec, `${motion.id} ${String(box.width)}`).not.toBeNull();
        expect(
          spec?.nodes.map((n) => [
            n.id,
            n.kind,
            n.kind === 'points' ? n.count : n.kind === 'volume' && n.live === true,
          ]),
        ).toEqual([
          ['volume-p2', 'volume', true],
          ['volume-p1', 'points', volumes[1]?.segmentsMax],
          ['volume-p0', 'points', volumes[2]?.segmentsMax],
        ]);
      }
  });

  it("draws gold-sparks on the flat twin: the underline's sweep, the emitter and its lagged trail (in, out, still)", () => {
    const motion = GOLD_SPARKS_MOTION_29;
    for (const box of BANDS) {
      const ctx = sampleLtContext29({ box });
      const volumes = goldSparksGpuFor29(box);
      for (const phase of ['in', 'out', 'still'] as const) {
        const length = lengthOf(motion, phase);
        for (let ms = 0; ms <= length; ms += phase === 'still' ? 500 : 10) {
          const at = phase === 'still' ? ltLoopMs29(ms, length) : ms;
          const frame = motion.frame(phase, ms, ctx);
          const kernel = kernelFrame(motion.id, box, volumes, phase, at, length);
          const where = `${String(box.width)} ${phase}@${String(ms)}`;
          const line = node(frame.nodes, 'p2');
          expectRail(kernel, box, line, where);
          expectSweep(kernel, line, where);
          expectBead(kernel.beads.get('volume-p0')?.[0], dotOf(box, node(frame.nodes, 'p0')), `${where} p0`);
          // The kernel lists a trail deepest first: its bead m is trail point (count - 1 - m).
          const trail = kernel.beads.get('volume-p1') ?? [];
          expect(trail).toHaveLength(GOLD_SPARKS_TRAIL_COUNT_29);
          trail.forEach((bead, m) => {
            const i = GOLD_SPARKS_TRAIL_COUNT_29 - 1 - m;
            expectBead(bead, dotOf(box, node(frame.nodes, `p1-${String(i)}`)), `${where} p1-${String(i)}`);
          });
        }
      }
    }
  });

  it("draws gold-sparks' takeover on the twin's: the underline's bounds morph, the emitter rides the outgoing line", () => {
    const motion = GOLD_SPARKS_MOTION_29;
    const box = sampleLtBox29();
    const from: LtBox29 = { ...box, width: 820, height: 180 };
    const ctx = sampleLtContext29({ box, from });
    const volumes = goldSparksGpuFor29(box);
    const previous = shifted(goldSparksGpuFor29(from), from, box);
    // The morph lands (pathBoundsMorph 1) at this ms.
    const landed = (volumes[1]?.takeover.keyframes.find((k) => k.morph === 1)?.p ?? NaN) * motion.takeoverMs;
    for (let ms = 0; ms <= motion.takeoverMs; ms += 10) {
      const frame = motion.frame('takeover', ms, ctx);
      const kernel = kernelFrame(motion.id, box, volumes, 'takeover', ms, motion.takeoverMs, previous);
      const line = node(frame.nodes, 'p2');
      const where = `takeover@${String(ms)}`;
      expectRail(kernel, box, line, where);
      expectSweep(kernel, line, where);
      // The emitter blends from where the outgoing emitter is now (its radius is this band's once the morph lands).
      const emitter = kernel.beads.get('volume-p0')?.[0];
      expectBead(emitter, dotOf(box, node(frame.nodes, 'p0')), `${where} p0`, ms >= landed);
      // The trail: each point where the emitter was, its anchor blended at that moment (051726a8c), along the line
      // throughout. Its drop into p1 is this band's on the GPU and morphs with the bands in the twin, so the whole bead
      // is pinned once the morph lands.
      const trail = kernel.beads.get('volume-p1') ?? [];
      expect(trail).toHaveLength(GOLD_SPARKS_TRAIL_COUNT_29);
      trail.forEach((bead, m) => {
        const i = GOLD_SPARKS_TRAIL_COUNT_29 - 1 - m;
        const twin = dotOf(box, node(frame.nodes, `p1-${String(i)}`));
        const at = `${where} p1-${String(i)}`;
        expect(Math.abs(bead.x - twin.x), `${at} x`).toBeLessThan(0.01);
        if (ms >= landed) expectBead(bead, twin, at);
      });
    }
  });

  it('draws particles-gl on the flat twin: two seeded layers and the axis (in, out, still and the takeover)', () => {
    const motion = PARTICLES_GL_MOTION_29;
    const layers = (
      kernel: KernelFrame,
      nodes: readonly LtNodeFrame29[] | undefined,
      box: LtBox29,
      where: string,
      radius: boolean,
    ) => {
      for (const layer of ['p0', 'p1'] as const)
        (kernel.beads.get(`volume-${layer}`) ?? []).forEach((bead, j) =>
          expectBead(
            bead,
            dotOf(box, node(nodes, `${layer}-${String(j)}`)),
            `${where} ${layer}-${String(j)}`,
            radius,
          ),
        );
    };
    for (const box of BANDS) {
      const ctx = sampleLtContext29({ box });
      const volumes = particlesGlGpuFor29(box);
      for (const phase of ['in', 'out', 'still'] as const) {
        const length = lengthOf(motion, phase);
        for (let ms = 0; ms <= length; ms += phase === 'still' ? 250 : 10) {
          const at = phase === 'still' ? ltLoopMs29(ms, length) : ms;
          const frame = motion.frame(phase, ms, ctx);
          const kernel = kernelFrame(motion.id, box, volumes, phase, at, length);
          const where = `${String(box.width)} ${phase}@${String(ms)}`;
          layers(kernel, frame.nodes, box, where, true);
          expectRail(kernel, box, node(frame.nodes, 'p2'), where);
        }
      }
    }
    // The takeover: the layers remap from the outgoing item's points (their radius is this band's once landed); the
    // axis holds at this band's place (morph 1 throughout).
    const box = sampleLtBox29();
    const from: LtBox29 = { ...box, width: 820, height: 180 };
    const ctx = sampleLtContext29({ box, from });
    const volumes = particlesGlGpuFor29(box);
    const previous = shifted(particlesGlGpuFor29(from), from, box);
    for (let ms = 0; ms <= motion.takeoverMs; ms += 10) {
      const frame = motion.frame('takeover', ms, ctx);
      const kernel = kernelFrame(motion.id, box, volumes, 'takeover', ms, motion.takeoverMs, previous);
      const where = `takeover@${String(ms)}`;
      layers(kernel, frame.nodes, box, where, ms >= 400);
      expectRail(kernel, box, node(frame.nodes, 'p2'), where);
      expect([kernel.rail.x, kernel.rail.y], where).toEqual([0, 0]);
    }
  });
});
