import { describe, expect, it } from 'vitest';
import type { TemplateVolume29, VolumeKeyframe29 } from '../../templates/lower-third-template-types';
import { ORNAMENT_VOLUME_PROFILES } from '../../volumes/max-ornament';
import { ltMotionProblems29, sampleLtBox29, sampleLtContext29 } from '../kit/conformance';
import type { LtBox29, LtKey29, LtMotionPhase29 } from '../kit/contract';
import {
  GOLD_THREAD_FACE_OPACITY_29,
  GOLD_THREAD_FOCAL_PX_1080,
  GOLD_THREAD_HIGHLIGHT_LENGTH_29,
  GOLD_THREAD_PARTS_29,
  GOLD_THREAD_PLANE_PX_1080,
  GOLD_THREAD_RAIL_PX_1080,
  GOLD_THREAD_TRACKS_29,
  goldThread29,
  goldThreadGeometry29,
  goldThreadGpu29,
  goldThreadState29,
} from './gold-thread';
import {
  ltGpuChannel29,
  ltGpuLength29,
  ltGpuPoint29,
  ltGpuProblems29,
  ltGpuSpace29,
  type LtGpuChannel29,
} from './gpu';
import {
  MAXC_TRIANGLE_BUDGET_29,
  maxcBands29,
  maxcDrawn29,
  maxcRibbonPoint29,
  maxcTriangles29,
  maxcTwinPrint29,
  maxcWithoutFromInk29,
} from './maxc-gpu-test-kit';

const T = GOLD_THREAD_TRACKS_29;
const bold = sampleLtContext29();
const ARMS = ['tl-top', 'tr-top', 'tr-right', 'br-right', 'br-bottom', 'bl-bottom', 'bl-left', 'tl-left'];
const volumesOf = (box: LtBox29) => {
  const volumes = goldThreadGpu29(box);
  const [p1, p2] = [volumes[8], volumes[9]];
  if (volumes.length !== 10 || !p1 || !p2) throw new Error('gold-thread has ten volumes');
  return { arms: volumes.slice(0, 8), p1, p2 };
};
/** The flat twin's rail contour on a band (band px): clockwise from the top-left joint, and its gap. */
const contourOf = (box: LtBox29) => {
  const { p0, p1 } = GOLD_THREAD_PARTS_29;
  const [w, h] = [p0.width * box.width, p0.height * box.height];
  const P = 2 * (w + h);
  const gapStart = (p1.x - p0.x) * box.width;
  const gapEnd = (p1.x + p1.width - p0.x) * box.width;
  const open = P - (gapEnd - gapStart);
  const lit = GOLD_THREAD_HIGHLIGHT_LENGTH_29 * open;
  return { w, h, P, gapStart, gapEnd, open, lit };
};
const listOf = (volume: TemplateVolume29, phase: LtMotionPhase29): readonly VolumeKeyframe29[] =>
  phase === 'in'
    ? volume.assembly
    : phase === 'out'
      ? volume.exit
      : phase === 'takeover'
        ? volume.takeover.keyframes
        : volume.liveLoop.keyframes;
const lengthOf = (phase: LtMotionPhase29) =>
  phase === 'in' ? T.in.ms : phase === 'out' ? T.out.ms : phase === 'takeover' ? T.takeover.ms : T.loop.ms;
const keyed = (keys: readonly VolumeKeyframe29[], channel: LtGpuChannel29) =>
  keys.flatMap((key) => (key[channel] === undefined ? [] : [[key.p, key[channel]]]));
const authored = (keys: readonly LtKey29[], ms: number, map = (v: number) => v) =>
  keys.map((key) => [key.atMs / ms, map(key.value)]);
const expectKeys = (actual: unknown[][], expected: unknown[][]) => {
  expect(actual).toHaveLength(expected.length);
  actual.forEach((pair, i) => {
    expect(pair[0]).toBeCloseTo(expected[i]?.[0] as number, 12);
    expect(pair[1]).toBeCloseTo(expected[i]?.[1] as number, 12);
  });
};
type P2 = readonly [number, number];
/** How far a point is from a segment. */
const offSegment = ([x, y]: P2, [ax, ay]: P2, [bx, by]: P2) => {
  const [dx, dy] = [bx - ax, by - ay];
  const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(x - (ax + dx * t), y - (ay + dy * t));
};

describe('gold-thread (Extruded frame, Max) on the GPU: the full design', () => {
  it('builds its volumes per band inside the GPU contract and conforms on three bands; gpu is the sample band', () => {
    for (const box of maxcBands29()) {
      expect(ltGpuProblems29(goldThreadGpu29(box))).toEqual([]);
      for (const more of [{}, { movement: 'calm' as const }, { reduced: true }])
        expect(ltMotionProblems29(goldThread29, sampleLtContext29({ ...more, box }))).toEqual([]);
      expect(goldThread29.gpuFor?.(box)).toEqual(goldThreadGpu29(box));
    }
    expect(goldThread29.gpu).toEqual(goldThreadGpu29(sampleLtBox29()));
  });

  it("is ten volumes in the kernel's words: eight rail arms on one contour, the gap's hairline, the back plane", () => {
    const box = sampleLtBox29();
    const space = ltGpuSpace29(box);
    const { arms, p1, p2 } = volumesOf(box);
    expect(arms.map((v) => v.id)).toEqual(ARMS.map((id) => `gold-thread-p0-${id}`));
    expect(
      [...arms, p1, p2].map((v) => [v.sourceNode, v.geometry, v.profile, v.material.colourRole]),
    ).toEqual([
      ...ARMS.map(() => ['p0', 'swept-profile', 'flat-ribbon', 'accent']),
      ['p1', 'swept-profile', 'rounded-rail', 'accent'],
      ['p2', 'chamfered-solid', 'flat-ribbon', 'accent'],
    ]);
    for (const v of [...arms, p1, p2]) {
      expect(ORNAMENT_VOLUME_PROFILES).toContain(v.profile);
      // The flat twin's perspective: its focal length, toward the band's centre.
      expect(v.view).toEqual({
        kind: 'perspective',
        focal: ltGpuLength29(GOLD_THREAD_FOCAL_PX_1080),
        vanish: [0, 0],
      });
    }
    for (const arm of arms) {
      // A rectangular rail: GOLD_THREAD_RAIL_PX_1080 wide in the band, the landed 5 px deep.
      expect(arm.depth).toBeCloseTo(ltGpuLength29(GOLD_THREAD_RAIL_PX_1080), 12);
      expect(arm.thickness).toBe(ltGpuLength29(5));
      expect(arm.light).toEqual({ colourRole: 'text', edge: 'hard' });
      expect(arm.contour?.closed).toBe(true);
      expect(arm.liveLoop.activePartOnly).toBe(true);
    }
    expect(p1.depth).toBeCloseTo((0.008 * box.height) / space.bandPxPerUnit, 12);
    expect(p2.depth).toBe(ltGpuLength29(GOLD_THREAD_PLANE_PX_1080));
    expect([p1.light, p2.light, p1.contour, p2.contour]).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
    expect([p1.liveLoop.activePartOnly, p2.liveLoop.activePartOnly]).toEqual([false, false]);
  });

  it('the arms cover the open rail contour exactly once, each from its own joint', () => {
    for (const box of maxcBands29()) {
      const { P, gapStart, gapEnd } = contourOf(box);
      const { arms } = volumesOf(box);
      const spans = arms
        .map((arm) => {
          const [a = 0, b = 0] = arm.contour?.span ?? [];
          return [Math.min(a, b) * P, Math.max(a, b) * P];
        })
        .sort((x, y) => (x[0] ?? 0) - (y[0] ?? 0));
      // 0..gapStart, then gapEnd round to P, with no overlap and no hole.
      expect(spans[0]?.[0]).toBeCloseTo(0, 9);
      expect(spans[0]?.[1]).toBeCloseTo(gapStart, 9);
      expect(spans[1]?.[0]).toBeCloseTo(gapEnd, 9);
      for (let i = 2; i < spans.length; i++) expect(spans[i]?.[0]).toBeCloseTo(spans[i - 1]?.[1] ?? 0, 9);
      expect(spans[spans.length - 1]?.[1]).toBeCloseTo(P, 9);
      // Each arm's span starts at its joint's corner of the contour (0, w, w + h or 2w + h).
      const { w, h } = contourOf(box);
      const joints = [0, w, w, w + h, w + h, 2 * w + h, 2 * w + h, P];
      arms.forEach((arm, i) => expect((arm.contour?.span[0] ?? 0) * P).toBeCloseTo(joints[i] ?? 0, 9));
    }
  });

  it("landed, it projects onto the flat twin's frame, gap, depth faces and back plane on every band", () => {
    for (const box of maxcBands29()) {
      const space = ltGpuSpace29(box);
      const u = ([x, y]: P2) => ltGpuPoint29(space, x, y);
      const flat = goldThreadGeometry29(goldThreadState29('still', 0, bold), box, undefined);
      const { arms, p1, p2 } = volumesOf(box);
      const edges = (quads: readonly (readonly P2[])[], pairs: readonly (readonly [number, number])[]) =>
        quads.flatMap((q) => pairs.map(([i, j]) => [u(q[i] ?? [0, 0]), u(q[j] ?? [0, 0])] as const));
      // The flat twin's front faces' outlines, their inner edges, and their depth faces' back edges.
      const outline = edges(flat.front, [
        [0, 1],
        [1, 2],
        [2, 3],
        [3, 0],
      ]);
      const inner = edges(flat.front, [[2, 3]]);
      const back = edges(flat.depth, [[2, 3]]);
      const near = (point: P2, segments: readonly (readonly [P2, P2])[]) =>
        Math.min(...segments.map(([a, b]) => offSegment(point, a, b)));
      for (const arm of arms) {
        let deep = 0;
        for (const along of [0, 1])
          for (const across of [-1, 1]) {
            // Every corner of its front face lies on the flat twin's front faces' outline, and every one on their
            // inner (seen) edge lies, at the rail's depth, on the flat twin's projected depth face.
            const front = maxcDrawn29(arm, maxcRibbonPoint29(arm, along, across, 1));
            expect(near(front, outline), `${arm.id} ${String(along)} ${String(across)}`).toBeLessThan(1e-9);
            if (near(front, inner) > 1e-9) continue;
            deep++;
            const behind = maxcDrawn29(arm, maxcRibbonPoint29(arm, along, across, -1));
            expect(near(behind, back), `${arm.id} back ${String(along)}`).toBeLessThan(1e-9);
          }
        expect(deep, arm.id).toBeGreaterThan(0);
      }
      // The rails stop at the gap's ends.
      const top = (id: string) => arms.find((arm) => arm.id === `gold-thread-p0-${id}`);
      const end = (arm: TemplateVolume29 | undefined) =>
        arm ? maxcDrawn29(arm, maxcRibbonPoint29(arm, 1, 0, 1))[0] : Number.NaN;
      expect(end(top('tl-top'))).toBeCloseTo(u([0.72 * box.width, 0])[0], 9);
      expect(end(top('tr-top'))).toBeCloseTo(u([0.92 * box.width, 0])[0], 9);
      // The hairline bridges the gap at the line's height (the flat twin's at in 0 ms).
      const bridge = goldThreadGeometry29(goldThreadState29('in', 0, bold), box, undefined).hairline;
      const [a, b] = [bridge[0]?.[0], bridge[bridge.length - 1]?.[1]];
      for (const [along, twin] of [
        [0, a],
        [1, b],
      ] as const) {
        const point = maxcDrawn29(p1, maxcRibbonPoint29(p1, along, 0, 1));
        const [x, y] = u(twin ?? [0, 0]);
        expect(point[0]).toBeCloseTo(x, 9);
        expect(point[1]).toBeCloseTo(y, 9);
      }
      // The back plane's front, at the rails' depth, is the flat twin's projected plane.
      const front = -ltGpuLength29(5);
      p2.path.forEach((corner, i) => {
        const point = maxcDrawn29(p2, [corner[0], corner[1], front]);
        const [x, y] = u(flat.plane[i] ?? [0, 0]);
        expect(point[0]).toBeCloseTo(x, 9);
        expect(point[1]).toBeCloseTo(y, 9);
      });
    }
  });

  it('keys every channel at its JSON times, verbatim', () => {
    const box = sampleLtBox29();
    const { P, gapStart, gapEnd, open, lit } = contourOf(box);
    const restGap = (gapEnd - gapStart) / P;
    const { arms, p1, p2 } = volumesOf(box);
    for (const arm of arms) {
      expectKeys(keyed(arm.assembly, 'sweep'), authored(T.in.railBuildProgress, T.in.ms));
      expectKeys(
        keyed(arm.assembly, 'scaleZ'),
        authored(T.in.depthPx, T.in.ms, (d) => d / 5),
      );
      expectKeys(
        keyed(arm.assembly, 'lightOpacity'),
        authored(T.in.railBuildProgress, T.in.ms, (r) => r * 0.08),
      );
      expectKeys(
        keyed(arm.exit, 'scaleZ'),
        authored(T.out.depthPx, T.out.ms, (d) => d / 5),
      );
      // gapLength 0.05 is the gap as it stands, 1 the whole contour.
      expectKeys(
        keyed(arm.exit, 'gapLength'),
        authored(T.out.gapLength, T.out.ms, (g) => restGap + ((1 - restGap) * (g - 0.05)) / 0.95),
      );
      expectKeys(keyed(arm.exit, 'gapAt'), [[0, (gapStart + gapEnd) / 2 / P]]);
      expectKeys(
        keyed(arm.takeover.keyframes, 'morph'),
        authored(T.takeover.cornerContourMorph, T.takeover.ms),
      );
      expectKeys(
        keyed(arm.liveLoop.keyframes, 'lightAt'),
        authored(T.loop.railHighlight, T.loop.ms, (r) => (gapEnd + lit / 2 + r * (open - lit)) / P),
      );
      expectKeys(keyed(arm.liveLoop.keyframes, 'lightOpacity'), authored(T.loop.lightOpacity, T.loop.ms));
      expect(arm.liveLoop.periodMs).toBe(T.loop.ms);
    }
    expectKeys(keyed(p1.assembly, 'gapLength'), authored(T.in.gapProgress, T.in.ms));
    expectKeys(keyed(p1.takeover.keyframes, 'gapLength'), authored(T.takeover.gapProgress, T.takeover.ms));
    expectKeys(keyed(p1.takeover.keyframes, 'morph'), authored(T.takeover.cornerContourMorph, T.takeover.ms));
    expectKeys(
      keyed(p2.assembly, 'scaleZ'),
      authored(T.in.depthPx, T.in.ms, (d) => d / 5),
    );
    expectKeys(keyed(p2.takeover.keyframes, 'morph'), authored(T.takeover.cornerContourMorph, T.takeover.ms));
    // The plane's out keys are its own opacity track's times (and 80 ms, where the rails start to flatten).
    expect(p2.exit.map((key) => key.p * T.out.ms)).toEqual(
      [0, 80, 160, 420].map((ms) => expect.closeTo(ms, 9) as number),
    );
    expect(p2.exit.map((key) => key.opacity)).toEqual(
      [1, 1, 1, 0].map((v) => expect.closeTo(v * GOLD_THREAD_FACE_OPACITY_29.plane, 12) as number),
    );
  });

  it("every channel follows the flat twin's state through every phase", () => {
    for (const box of maxcBands29()) {
      const { P, gapStart, gapEnd, open, lit } = contourOf(box);
      const restGap = (gapEnd - gapStart) / P;
      const { arms, p1, p2 } = volumesOf(box);
      for (const phase of ['in', 'out', 'takeover', 'still'] as const) {
        const length = lengthOf(phase);
        for (let i = 0; i <= 120; i++) {
          const ms = (length * i) / 120;
          const s = goldThreadState29(phase, ms, bold);
          const read = (v: TemplateVolume29, channel: LtGpuChannel29) =>
            ltGpuChannel29(listOf(v, phase), channel, ms / length) ?? Number.NaN;
          const close = (v: TemplateVolume29, channel: LtGpuChannel29, value: number, digits = 9) =>
            expect(read(v, channel), `${v.id} ${phase}@${String(ms)} ${channel}`).toBeCloseTo(value, digits);
          for (const arm of arms) {
            close(arm, 'sweep', s.railBuild);
            close(arm, 'scaleZ', s.depthPx / 5);
            close(arm, 'opacity', 1);
            close(arm, 'lightOpacity', s.lightOpacity);
            close(arm, 'lightAt', (gapEnd + lit / 2 + s.highlight * (open - lit)) / P);
            close(arm, 'lightWidth', lit / P);
            // The arms leave the gap as it stands; out widens it from its centre (0.05 as it stands, 1 all of it).
            close(
              arm,
              'gapLength',
              phase === 'out' ? restGap + ((1 - restGap) * (s.gapLength - 0.05)) / 0.95 : 0,
            );
            if (phase === 'takeover') close(arm, 'morph', s.morph);
          }
          close(p1, 'gapAt', 0.5);
          close(p1, 'gapLength', s.gapProgress);
          close(p1, 'opacity', 1);
          close(p2, 'opacity', GOLD_THREAD_FACE_OPACITY_29.plane * s.plane);
          // The plane's depth is the rails' (in out, read at its own key times: within 1.8 px of theirs).
          if (phase === 'out') expect(Math.abs(read(p2, 'scaleZ') * 5 - s.depthPx)).toBeLessThan(1.8);
          else close(p2, 'scaleZ', s.depthPx / 5);
          if (phase === 'takeover') for (const v of [p1, p2]) close(v, 'morph', s.morph);
        }
      }
    }
  });

  it("a takeover's previous volumes pair with these by id and path, so the kernel morphs each", () => {
    const box = sampleLtBox29();
    const from = { ...box, width: 800, height: 150, x: 60, y: 20 };
    const here = goldThreadGpu29(box);
    const there = goldThreadGpu29(from);
    expect(there.map((v) => v.id)).toEqual(here.map((v) => v.id));
    expect(there.map((v) => v.path.length)).toEqual(here.map((v) => v.path.length));
    expect(ltGpuProblems29(there)).toEqual([]);
  });

  it('keeps within the Max triangle budget on every band', () => {
    for (const box of maxcBands29()) {
      const count = maxcTriangles29(goldThreadGpu29(box));
      expect(count).toBeGreaterThan(0);
      expect(count).toBeLessThanOrEqual(MAXC_TRIANGLE_BUDGET_29);
    }
  });

  it('leaves the Pro flat twin and the words exactly as they were', () => {
    // The digest of every scene and frame on three bands in Bold, Calm, Reduced and a takeover: with sc-ltv2's D4
    // takeover fromInk, and without it; both since sc-ltv2's D3 (a takeover starts where the outgoing band is drawn,
    // ctx.from x/y). Both lead-approved. A takeover from an outgoing band at this band's own place is exactly as
    // before D3.
    expect(maxcTwinPrint29(goldThread29)).toBe('72f406117cb58b77:1710532');
    expect(maxcTwinPrint29(maxcWithoutFromInk29(goldThread29))).toBe('723d6f6329f839d3:1681012');
    expect(goldThread29.frame('in', 560, bold).native).toEqual({
      name: { op: 1 },
      role: { op: 1 },
      lottie: 0,
    });
  });
});
