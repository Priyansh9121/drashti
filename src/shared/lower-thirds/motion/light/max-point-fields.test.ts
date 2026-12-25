/**
 * gold-sparks and particles-gl draw their whole authored Max design on the GPU (decision D5): the rail plus point
 * fields (tracks per phase, the `points` channel, lagged trails), built per measured band by gpuFor(box).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
  TemplateVolume29,
  VolumeKeyframe29,
  VolumePointState29,
} from '../../templates/lower-third-template-types';
import { ltMotionProblems29, sampleLtBox29, sampleLtContext29 } from '../kit/conformance';
import {
  ltLoopMs29,
  ltSample29,
  type LtBox29,
  type LtKey29,
  type LtMotion29,
  type LtMotionPhase29,
  type LtNodeFrame29,
} from '../kit/contract';
import {
  GOLD_SPARKS_GPU_29,
  GOLD_SPARKS_MOTION_29,
  GOLD_SPARKS_TRACKS_29,
  GOLD_SPARKS_TRAIL_COUNT_29,
  GOLD_SPARKS_TRAIL_LAG_MS_29,
  goldSparksGpuFor29,
} from './gold-sparks';
import {
  LT_GPU_PX_PER_UNIT_29,
  ltGpuChannel29,
  ltGpuFraction29,
  ltGpuPointAt29,
  ltGpuProblems29,
  ltGpuShift29,
  ltGpuSpace29,
  type LtGpuChannel29,
} from './gpu';
import { ltGpuKeys29 } from './gpu-points';
import {
  PARTICLES_GL_BACK_COUNT_29,
  PARTICLES_GL_FRONT_COUNT_29,
  PARTICLES_GL_GPU_29,
  PARTICLES_GL_MOTION_29,
  PARTICLES_GL_TRACKS_29,
  particlesGlGpuFor29,
} from './particles-gl';

const GS = GOLD_SPARKS_TRACKS_29;
const PG = PARTICLES_GL_TRACKS_29;
const ITEMS = [
  { motion: GOLD_SPARKS_MOTION_29, gpuFor: goldSparksGpuFor29, gpu: GOLD_SPARKS_GPU_29 },
  { motion: PARTICLES_GL_MOTION_29, gpuFor: particlesGlGpuFor29, gpu: PARTICLES_GL_GPU_29 },
] as const;

/** Three measured bands: the 1080p sample, a large output's (px 1.4) and a small preview's (px 0.5). */
const BANDS: readonly LtBox29[] = [
  sampleLtBox29(),
  { ...sampleLtBox29(), width: 1680, height: 300, px: 1.4 },
  { ...sampleLtBox29(), width: 560, height: 110, px: 0.5 },
];

/** TemplateGpu29.triangleBudget, the one every Max design draws under. */
const TRIANGLE_BUDGET = 18000;
/** The kernel's rail sides (max-ornament-three.ts VOLUME_RAIL_SIDES). */
const RAIL_SIDES = 12;
/** A round bead: an icosphere of detail 1 (max-ornament-three.ts VOLUME_BEAD_DETAIL), 80 triangles. */
const BEAD_TRIANGLES = 80;
/**
 * A rail that keys sweep or morph is a live mesh, rebuilt every frame in fixed buffers: sc-maxgpu's estimate of its
 * cost (the kernel graph's own count is max-point-fields-graph.test.ts).
 */
const liveRailTriangles = (rail: TemplateVolume29) =>
  (rail.segmentsMax + 2 * rail.path.length + 16) * 2 * RAIL_SIDES;

const volumeOf = (volumes: readonly TemplateVolume29[], id: string): TemplateVolume29 => {
  const volume = volumes.find((v) => v.id === id);
  if (!volume) throw new Error(`no ${id}`);
  return volume;
};
const node = (nodes: readonly LtNodeFrame29[] | undefined, id: string): LtNodeFrame29 => {
  const found = nodes?.find((n) => n.id === id);
  if (!found) throw new Error(`no node ${id}`);
  return found;
};

type GpuPhase = 'assembly' | 'exit' | 'takeover' | 'liveLoop';
const keysOf = (volume: TemplateVolume29, phase: GpuPhase): readonly VolumeKeyframe29[] =>
  phase === 'assembly'
    ? volume.assembly
    : phase === 'exit'
      ? volume.exit
      : phase === 'takeover'
        ? volume.takeover.keyframes
        : volume.liveLoop.keyframes;

interface Bead {
  readonly x: number;
  readonly y: number;
  readonly r: number;
  readonly opacity: number;
}

/**
 * The beads a point field draws at one moment, read the way the contract documents (gpu.ts, the type docs): each
 * point at its phase track's `points` progress (rest when unkeyed), the volume's opacity over it, trail point i at its
 * head's place (i + 1) * lagMs earlier in the phase (held at its start), moved by its offset, at the head's present
 * size and opacity times its own. Takeover: morph blends the previous volume (same id) with this one, anchors and
 * point states; the previous point is read on its own takeover track at the same progress.
 */
function beadsAt(
  volume: TemplateVolume29,
  phase: GpuPhase,
  ms: number,
  lengthMs: number,
  previous?: { readonly volume: TemplateVolume29; readonly shift: readonly [number, number] },
): Bead[] {
  const field = volume.points;
  if (!field) return [];
  const keys = keysOf(volume, phase);
  const pAt = (at: number) => Math.min(1, Math.max(0, at / lengthMs));
  const stateOf = (v: TemplateVolume29, i: number, at: number): VolumePointState29 => {
    const point = v.points?.points[i];
    if (!point) throw new Error('no point');
    const u = ltGpuChannel29(keysOf(v, phase), 'points', pAt(at));
    const track = point[phase];
    return (u === undefined || !track ? point.rest : ltGpuPointAt29(track, u)) ?? point.rest;
  };
  // Where a point was at `at`: its state and the morph of that moment (a trail point lags both).
  const place = (i: number, at: number): VolumePointState29 => {
    const m = phase === 'takeover' && previous ? (ltGpuChannel29(keys, 'morph', pAt(at)) ?? 1) : 1;
    const own = stateOf(volume, i, at);
    const [ax, ay, az] = volume.position;
    if (!previous || m >= 1) return [ax + own[0], ay + own[1], az + own[2], own[3], own[4]];
    const was = stateOf(previous.volume, i, at);
    const [bx, by, bz] = previous.volume.position;
    const mix = (a: number, b: number) => a + (b - a) * m;
    return [
      mix(bx + previous.shift[0] + was[0], ax + own[0]),
      mix(by + previous.shift[1] + was[1], ay + own[1]),
      mix(bz + was[2], az + own[2]),
      mix(was[3], own[3]),
      mix(was[4], own[4]),
    ];
  };
  const opacity = ltGpuChannel29(keys, 'opacity', pAt(ms)) ?? 1;
  const out: Bead[] = [];
  field.points.forEach((_, i) => {
    const now = place(i, ms);
    if (field.drawPoints)
      out.push({ x: now[0], y: now[1], r: (volume.depth * now[3]) / 2, opacity: now[4] * opacity });
    field.trail?.points.forEach((trail, j) => {
      const then = place(i, Math.max(0, ms - (j + 1) * (field.trail?.lagMs ?? 0)));
      out.push({
        x: then[0] + trail.offset[0],
        y: then[1] + trail.offset[1],
        r: (volume.depth * now[3] * trail.size) / 2,
        opacity: now[4] * trail.opacity * opacity,
      });
    });
  });
  return out;
}

/** A twin dot in units (the band's own space). */
function dotOf(box: LtBox29, dot: LtNodeFrame29): Bead {
  const [x, y] = ltGpuFraction29(ltGpuSpace29(box), (dot.cx ?? 0) / box.width, (dot.cy ?? 0) / box.height);
  return { x, y, r: (dot.r ?? 0) / (LT_GPU_PX_PER_UNIT_29 * box.px), opacity: dot.opacity ?? 1 };
}

/** Within 1 authored px in place, 0.2 px in radius and 0.01 in opacity. */
function expectBead(gpu: Bead | undefined, twin: Bead, where: string, radius = true): void {
  expect(gpu, where).toBeDefined();
  if (!gpu) return;
  expect(Math.abs(gpu.x - twin.x), `${where} x`).toBeLessThan(0.01);
  expect(Math.abs(gpu.y - twin.y), `${where} y`).toBeLessThan(0.01);
  if (radius) expect(Math.abs(gpu.r - twin.r), `${where} r`).toBeLessThan(0.002);
  expect(Math.abs(gpu.opacity - twin.opacity), `${where} opacity`).toBeLessThan(0.01);
}

const GPU_PHASE: Record<LtMotionPhase29, GpuPhase> = {
  in: 'assembly',
  out: 'exit',
  takeover: 'takeover',
  still: 'liveLoop',
};
const lengthOf = (motion: LtMotion29, phase: LtMotionPhase29) =>
  phase === 'in'
    ? motion.inMs
    : phase === 'out'
      ? motion.outMs
      : phase === 'takeover'
        ? motion.takeoverMs
        : motion.loopMs;

afterEach(() => {
  vi.restoreAllMocks();
});

describe('gold-sparks and particles-gl: the whole Max design as volumes (D5)', () => {
  it('conforms on three band sizes: ltGpuProblems29 and the motion contract, gpu the sample band copy', () => {
    for (const { motion, gpuFor, gpu } of ITEMS) {
      expect(motion.gpu).toBe(gpu);
      expect(JSON.stringify(gpu)).toBe(JSON.stringify(gpuFor(sampleLtBox29())));
      for (const box of BANDS) {
        const volumes = gpuFor(box);
        // The registered motion builds the same volumes (it carries this gpuFor).
        expect(JSON.stringify(motion.gpuFor?.(box))).toBe(JSON.stringify(volumes));
        expect(ltGpuProblems29(volumes), `${motion.id} ${String(box.width)}`).toEqual([]);
        for (const more of [
          {},
          { movement: 'calm' as const },
          { reduced: true },
          { from: { ...BANDS[2], width: 700, height: 150 } as LtBox29 },
        ])
          expect(ltMotionProblems29(motion, sampleLtContext29({ box, ...more })), motion.id).toEqual([]);
        expect(volumes.map((v) => [v.id, v.geometry, v.liveLoop.activePartOnly])).toEqual([
          ['volume-p2', 'swept-profile', false],
          ['volume-p1', 'point-field', true],
          ['volume-p0', 'point-field', true],
        ]);
      }
    }
  });

  it('stays inside the triangle budget on every band, each field sized to exactly the beads it draws', () => {
    for (const { motion, gpuFor } of ITEMS)
      for (const box of BANDS) {
        let triangles = 0;
        for (const volume of gpuFor(box)) {
          const field = volume.points;
          if (field) {
            const beads =
              field.points.length *
              ((field.drawPoints ? 1 : 0) + (field.trail?.points.length ?? 0) + (field.emitter?.count ?? 0));
            expect(volume.segmentsMax, `${motion.id} ${volume.id}`).toBe(beads);
            triangles += volume.segmentsMax * BEAD_TRIANGLES;
          } else triangles += liveRailTriangles(volume);
        }
        expect(triangles, motion.id).toBeLessThanOrEqual(TRIANGLE_BUDGET);
      }
    // The beads themselves: gold-sparks' one emitter and six trail points; particles-gl's two seeded layers.
    const sparks = goldSparksGpuFor29(sampleLtBox29());
    expect(volumeOf(sparks, 'volume-p0').segmentsMax).toBe(1);
    expect(volumeOf(sparks, 'volume-p1').points?.trail?.points).toHaveLength(GOLD_SPARKS_TRAIL_COUNT_29);
    const current = particlesGlGpuFor29(sampleLtBox29());
    expect(volumeOf(current, 'volume-p0').points?.points).toHaveLength(PARTICLES_GL_FRONT_COUNT_29);
    expect(volumeOf(current, 'volume-p1').points?.points).toHaveLength(PARTICLES_GL_BACK_COUNT_29);
  });

  it('is deterministic: fixed seeds, no clock or randomness, the same volumes from a fresh module', async () => {
    const random = vi.spyOn(Math, 'random');
    const now = vi.spyOn(Date, 'now');
    for (const { gpuFor } of ITEMS)
      for (const box of BANDS) expect(JSON.stringify(gpuFor(box))).toBe(JSON.stringify(gpuFor(box)));
    expect(random).not.toHaveBeenCalled();
    expect(now).not.toHaveBeenCalled();
    vi.resetModules();
    const sparks = await import('./gold-sparks');
    const current = await import('./particles-gl');
    expect(JSON.stringify(sparks.GOLD_SPARKS_GPU_29)).toBe(JSON.stringify(GOLD_SPARKS_GPU_29));
    expect(JSON.stringify(current.PARTICLES_GL_GPU_29)).toBe(JSON.stringify(PARTICLES_GL_GPU_29));
    // Neither design sheds particles beyond its own: no emitter block (gold-sparks' six are its trail).
    for (const { gpu } of ITEMS) for (const volume of gpu) expect(volume.points?.emitter).toBeUndefined();
  });

  it("keys each phase's channels from the authored tracks, verbatim, and nothing else", () => {
    type Spec = Partial<Record<LtGpuChannel29, readonly LtKey29[] | number>>;
    const morph = GS.takeover.emitterPathBoundsMorph;
    const sparksField = (inProgress: readonly LtKey29[]): Record<GpuPhase, Spec> => ({
      assembly: { points: inProgress },
      // The fade rides on the states; the volume keeps 1 until the drain lands, then its last share to 0.
      exit: {
        points: GS.out.p0EdgeDrain,
        opacity: [
          { atMs: 0, value: 1 },
          { atMs: 320, value: 1 },
          { atMs: 420, value: 0 },
        ],
      },
      takeover: { points: GS.takeover.toP2DrawProgress, morph },
      liveLoop: { points: GS.loop.p0PathProgress, opacity: GS.loop.p1ParticleOpacity },
    });
    const currentField = (layer: 'p0' | 'p1'): Record<GpuPhase, Spec> => ({
      assembly: { points: layer === 'p0' ? PG.in.p0GatherProgress : PG.in.p1GatherProgress },
      exit: { points: layer === 'p0' ? PG.out.p0DepthDrain : PG.out.p1DepthDrain },
      takeover: { morph: PG.takeover.pointsContourMapMorph },
      liveLoop: { points: PG.loop.currentPhase, opacity: PG.loop.maxOpacity },
    });
    const SPARKS = {
      assembly: GS.in.durationMs,
      exit: GS.out.durationMs,
      takeover: GS.takeover.durationMs,
      liveLoop: GS.loop.durationMs,
    };
    const CURRENT = {
      assembly: PG.in.durationMs,
      exit: PG.out.durationMs,
      takeover: PG.takeover.durationMs,
      liveLoop: PG.loop.durationMs,
    };
    const table: readonly (readonly [TemplateVolume29, Record<GpuPhase, Spec>, Record<GpuPhase, number>])[] =
      [
        [
          volumeOf(GOLD_SPARKS_GPU_29, 'volume-p2'),
          {
            assembly: { sweep: GS.in.p2DrawProgress },
            exit: { opacity: GS.out.p2Opacity },
            takeover: { sweep: GS.takeover.toP2DrawProgress, morph },
            liveLoop: { sweep: 1 },
          },
          SPARKS,
        ],
        [volumeOf(GOLD_SPARKS_GPU_29, 'volume-p1'), sparksField(GS.in.p1TrailProgress), SPARKS],
        [volumeOf(GOLD_SPARKS_GPU_29, 'volume-p0'), sparksField(GS.in.p0PathProgress), SPARKS],
        [
          volumeOf(PARTICLES_GL_GPU_29, 'volume-p2'),
          {
            assembly: { opacity: PG.in.p2Opacity },
            exit: { opacity: PG.out.p2Opacity },
            takeover: { opacity: PG.takeover.toP2Opacity, morph: 1 },
            liveLoop: { opacity: 1 },
          },
          CURRENT,
        ],
        [volumeOf(PARTICLES_GL_GPU_29, 'volume-p1'), currentField('p1'), CURRENT],
        [volumeOf(PARTICLES_GL_GPU_29, 'volume-p0'), currentField('p0'), CURRENT],
      ];
    for (const [volume, phases, lengths] of table)
      for (const phase of ['assembly', 'exit', 'takeover', 'liveLoop'] as const) {
        const keys = keysOf(volume, phase);
        const spec = phases[phase];
        const length = lengths[phase];
        const where = `${volume.id} ${phase}`;
        // Only the channels the design keys there (z and opacity are on every key, as the type requires).
        const given = new Set(keys.flatMap((key) => Object.keys(key)));
        expect([...given].sort(), where).toEqual(
          [...new Set(['p', 'z', 'opacity', ...Object.keys(spec)])].sort(),
        );
        for (const key of keys) expect(key.z, where).toBe(0);
        if (!('opacity' in spec)) for (const key of keys) expect(key.opacity, where).toBe(1);
        for (const [channel, source] of Object.entries(spec) as [
          LtGpuChannel29,
          readonly LtKey29[] | number,
        ][]) {
          if (typeof source === 'number') {
            for (const key of keys) expect(key[channel], `${where} ${channel}`).toBe(source);
            continue;
          }
          // Exactly the authored value at each authored key, and the authored curve between them.
          for (const k of source) {
            const key = keys.find((x) => Math.abs(x.p - k.atMs / length) < 0.0006);
            expect(key?.[channel], `${where} ${channel}@${String(k.atMs)}`).toBe(k.value);
          }
          for (let ms = 0; ms <= length; ms += length / 60)
            expect(
              Math.abs((ltGpuChannel29(keys, channel, ms / length) ?? NaN) - ltSample29(source, ms)),
              `${where} ${channel}@${String(ms)}`,
            ).toBeLessThan(0.01);
        }
      }
  });

  it('refuses an opacity track that would bend another track of the same list', () => {
    expect(() => ltGpuKeys29(420, { points: GS.out.p0EdgeDrain, opacity: GS.out.p1ParticleOpacity })).toThrow(
      /opacity has no key at 320 ms/u,
    );
  });

  it('draws gold-sparks as the flat twin draws it: emitter, lagged depth trail and underline', () => {
    for (const box of BANDS) {
      const ctx = sampleLtContext29({ box });
      const volumes = goldSparksGpuFor29(box);
      const emitter = volumeOf(volumes, 'volume-p0');
      const trail = volumeOf(volumes, 'volume-p1');
      const rail = volumeOf(volumes, 'volume-p2');
      const motion = GOLD_SPARKS_MOTION_29;
      for (const phase of ['in', 'out', 'still'] as const) {
        const length = lengthOf(motion, phase);
        for (let ms = 0; ms <= length; ms += phase === 'still' ? 500 : 10) {
          const at = phase === 'still' ? ltLoopMs29(ms, length) : ms;
          const frame = motion.frame(phase, ms, ctx);
          const where = `${String(box.width)} ${phase}@${String(ms)}`;
          expectBead(
            beadsAt(emitter, GPU_PHASE[phase], at, length)[0],
            dotOf(box, node(frame.nodes, 'p0')),
            `${where} p0`,
          );
          // The loop's trail wraps on the period in the twin and holds at its start on the GPU: same place
          // within a hair there (the loop returns exactly to its first frame).
          const lagged = beadsAt(trail, GPU_PHASE[phase], at, length);
          for (let i = 0; i < GOLD_SPARKS_TRAIL_COUNT_29; i++)
            expectBead(
              lagged[i],
              dotOf(box, node(frame.nodes, `p1-${String(i)}`)),
              `${where} p1-${String(i)}`,
            );
          const line = node(frame.nodes, 'p2');
          const keys = keysOf(rail, GPU_PHASE[phase]);
          const p = at / length;
          expect(
            Math.abs((ltGpuChannel29(keys, 'sweep', p) ?? 1) - (1 - (line.dashOffset ?? 0))),
            where,
          ).toBeLessThan(0.01);
          expect(
            Math.abs((ltGpuChannel29(keys, 'opacity', p) ?? 1) - (line.opacity ?? 1)),
            where,
          ).toBeLessThan(0.01);
        }
      }
      // The rail lies on the twin's line, end to end.
      const line = node(motion.frame('in', motion.inMs, ctx).nodes, 'p2');
      const [x0, y0, x1] = (line.d ?? '').match(/-?[\d.]+/gu)?.map(Number) ?? [];
      const space = ltGpuSpace29(box);
      const start = ltGpuFraction29(space, (x0 ?? 0) / box.width, (y0 ?? 0) / box.height);
      const end = ltGpuFraction29(space, (x1 ?? 0) / box.width, (y0 ?? 0) / box.height);
      expect(rail.position[0] + (rail.path[0]?.[0] ?? 0)).toBeCloseTo(start[0], 3);
      expect(rail.position[0] + (rail.path[1]?.[0] ?? 0)).toBeCloseTo(end[0], 3);
      expect(rail.position[1]).toBeCloseTo(start[1], 3);
      expect(trail.points?.trail?.lagMs).toBe(GOLD_SPARKS_TRAIL_LAG_MS_29);
      expect(trail.points?.drawPoints).toBe(false);
    }
  });

  it('draws gold-sparks takeover as the flat twin: the emitter bridges the outgoing and incoming underlines', () => {
    const box = sampleLtBox29();
    const from: LtBox29 = { ...box, width: 820, height: 180 };
    const ctx = sampleLtContext29({ box, from });
    const shift = ltGpuShift29(ltGpuSpace29(from), ltGpuSpace29(box));
    const volumes = goldSparksGpuFor29(box);
    const previous = goldSparksGpuFor29(from);
    const motion = GOLD_SPARKS_MOTION_29;
    for (let ms = 0; ms <= motion.takeoverMs; ms += 10) {
      const frame = motion.frame('takeover', ms, ctx);
      const where = `takeover@${String(ms)}`;
      const lead = (id: string) =>
        beadsAt(volumeOf(volumes, id), 'takeover', ms, motion.takeoverMs, {
          volume: volumeOf(previous, id),
          shift,
        });
      const settled = ms >= 360;
      expectBead(lead('volume-p0')[0], dotOf(box, node(frame.nodes, 'p0')), `${where} p0`, settled);
      // Trail points follow their lagged head; their drop into p1 is this band's (the twin's morphs with it).
      const trail = lead('volume-p1');
      for (let i = 0; i < GOLD_SPARKS_TRAIL_COUNT_29; i++) {
        const twin = dotOf(box, node(frame.nodes, `p1-${String(i)}`));
        expect(Math.abs((trail[i]?.x ?? NaN) - twin.x), `${where} p1-${String(i)} x`).toBeLessThan(0.01);
        if (settled) expectBead(trail[i], twin, `${where} p1-${String(i)}`);
      }
    }
  });

  it('draws particles-gl as the flat twin draws it: two seeded layers gather, drift, drain and remap', () => {
    const motion = PARTICLES_GL_MOTION_29;
    for (const box of BANDS) {
      const ctx = sampleLtContext29({ box });
      const volumes = particlesGlGpuFor29(box);
      for (const phase of ['in', 'out', 'still'] as const) {
        const length = lengthOf(motion, phase);
        for (let ms = 0; ms <= length; ms += phase === 'still' ? 250 : 10) {
          const at = phase === 'still' ? ltLoopMs29(ms, length) : ms;
          const frame = motion.frame(phase, ms, ctx);
          for (const layer of ['p0', 'p1'] as const) {
            const beads = beadsAt(volumeOf(volumes, `volume-${layer}`), GPU_PHASE[phase], at, length);
            beads.forEach((bead, j) =>
              expectBead(
                bead,
                dotOf(box, node(frame.nodes, `${layer}-${String(j)}`)),
                `${String(box.width)} ${phase}@${String(ms)} ${layer}-${String(j)}`,
              ),
            );
          }
          const axis = node(frame.nodes, 'p2');
          const keys = keysOf(volumeOf(volumes, 'volume-p2'), GPU_PHASE[phase]);
          expect(
            Math.abs((ltGpuChannel29(keys, 'opacity', at / length) ?? 1) - (axis.opacity ?? 1)),
          ).toBeLessThan(0.01);
        }
      }
      // Back behind the axis, front before it.
      expect(volumeOf(volumes, 'volume-p1').position[2]).toBeLessThan(
        volumeOf(volumes, 'volume-p2').position[2],
      );
      expect(volumeOf(volumes, 'volume-p0').position[2]).toBeGreaterThan(
        volumeOf(volumes, 'volume-p2').position[2],
      );
    }
    const box = sampleLtBox29();
    const from: LtBox29 = { ...box, width: 820, height: 180 };
    const ctx = sampleLtContext29({ box, from });
    const shift = ltGpuShift29(ltGpuSpace29(from), ltGpuSpace29(box));
    const volumes = particlesGlGpuFor29(box);
    const previous = particlesGlGpuFor29(from);
    for (let ms = 0; ms <= motion.takeoverMs; ms += 10) {
      const frame = motion.frame('takeover', ms, ctx);
      for (const layer of ['p0', 'p1'] as const) {
        const id = `volume-${layer}`;
        const beads = beadsAt(volumeOf(volumes, id), 'takeover', ms, motion.takeoverMs, {
          volume: volumeOf(previous, id),
          shift,
        });
        beads.forEach((bead, j) =>
          expectBead(
            bead,
            dotOf(box, node(frame.nodes, `${layer}-${String(j)}`)),
            `takeover@${String(ms)} ${layer}-${String(j)}`,
            ms >= 400,
          ),
        );
      }
    }
  });

  // Pinned at the stack the D5-B work sits on (3f96feedb0), lead-approved (D4 takeover fromInk): ltv2's outgoing look
  // (35173195a, 3bffd1b38) gave the twin's takeover nodes a fromInk after the first base (5356992e5). These digests are
  // the stack's own source's, computed apart from this branch under the test's runtime (Electron's node), and this
  // branch's equal them: D5-B leaves the twin and the words exactly as the stack draws them. With fromInk stripped, the
  // twin was exactly the first base's. Since then sc-ltv2's D3 (lead-approved) starts a takeover where the outgoing band
  // is drawn (ctx.from x/y; this test's is 40, -12): both digests moved with it, and a takeover from an outgoing band
  // at this band's own place is exactly as it was.
  it('leaves the Pro twin and the words exactly as they were (scene and every frame, the stack at 3f96feedb0)', () => {
    /** Two FNV-1a passes and the length: a fingerprint of the twin's every value. */
    const digest = (text: string) => {
      let a = 0x811c9dc5;
      let b = 0x01000193 ^ 0x5bd1e995;
      for (let i = 0; i < text.length; i++) {
        const c = text.charCodeAt(i);
        a = Math.imul(a ^ c, 0x01000193) >>> 0;
        b = Math.imul(b ^ c, 0x01000193 + 2) >>> 0;
      }
      return `${a.toString(16).padStart(8, '0')}${b.toString(16).padStart(8, '0')}:${String(text.length)}`;
    };
    const twin = (motion: LtMotion29, stripFromInk = false) => {
      const box = sampleLtBox29();
      const from = { ...box, x: 40, y: -12, width: 900, height: 180, px: 0.9 };
      const out: unknown[] = [];
      for (const movement of ['bold', 'calm'] as const)
        for (const reduced of [false, true]) {
          const ctx = { box, movement, reduced, from };
          out.push(motion.scene(ctx));
          for (const [phase, length, step] of [
            ['in', motion.inMs, 10],
            ['out', motion.outMs, 10],
            ['takeover', motion.takeoverMs, 10],
            ['still', 24000, 250],
          ] as const)
            for (let ms = 0; ms <= length; ms += step) out.push(motion.frame(phase, ms, ctx));
        }
      return digest(
        JSON.stringify(out, (key, value: unknown) => (stripFromInk && key === 'fromInk' ? undefined : value)),
      );
    };
    expect(twin(GOLD_SPARKS_MOTION_29)).toBe('57e3777766e538b6:711534');
    expect(twin(PARTICLES_GL_MOTION_29)).toBe('7e2361f81f9fa01d:4156931');
    // fromInk stripped: the first base's (5356992e5) digests, but for D3's outgoing-band place.
    expect(twin(GOLD_SPARKS_MOTION_29, true)).toBe('d0b4e38ba1f69a7e:701846');
    expect(twin(PARTICLES_GL_MOTION_29, true)).toBe('9d2d0f7cbc65992d:4075059');
  });
});
