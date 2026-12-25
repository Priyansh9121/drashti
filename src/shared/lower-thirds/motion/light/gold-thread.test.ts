import { describe, expect, it } from 'vitest';
import { ltEase29, ltMotion29 } from '../kit/contract';
import { ltMotionProblems29, sampleLtBox29, sampleLtContext29 } from '../kit/conformance';
import { goldThread29, goldThreadGeometry29, goldThreadGpu29, goldThreadState29 } from './gold-thread';
import { beamGl29 } from './beam-gl';
import type { VolumeKeyframe29 } from '../../templates/lower-third-template-types';

const bold = sampleLtContext29();
const box = sampleLtBox29();
const perimeter = 2 * (0.98 * box.width + 0.96 * box.height);
const gap = 0.2 * box.width;
const bridged = (g: { hairline: readonly (readonly (readonly [number, number])[])[] }) =>
  g.hairline.reduce((sum, [a, b]) => sum + (b?.[0] ?? 0) - (a?.[0] ?? 0), 0);
const geometry = (phase: Parameters<typeof goldThread29.frame>[0], ms: number, ctx = bold) =>
  goldThreadGeometry29(goldThreadState29(phase, ms, ctx), ctx.box, ctx.from);

describe('gold-thread (Extruded frame, Max) flat twin', () => {
  it('conforms and registers', () => {
    expect(ltMotionProblems29(goldThread29)).toEqual([]);
    expect(ltMotionProblems29(goldThread29, sampleLtContext29({ movement: 'calm' }))).toEqual([]);
    expect(ltMotionProblems29(goldThread29, sampleLtContext29({ reduced: true }))).toEqual([]);
    expect(ltMotion29('gold-thread')).toBe(goldThread29);
    expect(goldThread29.sha256.startsWith('18490e5e')).toBe(true);
  });

  it('in: rails grow at the joints, depth reaches 5 px, the gap opens and remains', () => {
    const s = (ms: number) => goldThreadState29('in', ms, bold);
    expect([s(0).railBuild, s(0).depthPx, s(0).gapProgress]).toEqual([0, 0, 0]);
    expect(s(230).railBuild).toBeCloseTo(ltEase29(0.5), 12);
    expect(s(160).depthPx).toBeCloseTo(5 * ltEase29(0.5), 12);
    expect(s(230).gapProgress).toBeCloseTo(ltEase29(0.5), 12);
    expect([s(460).railBuild, s(320).depthPx, s(460).gapProgress]).toEqual([1, 5, 1]);
    expect([s(700).railBuild, s(700).depthPx, s(700).gapProgress]).toEqual([1, 5, 1]);
    expect([s(240).name, s(500).name, s(300).role, s(560).role]).toEqual([0, 1, 0, 1]);
    expect(geometry('in', 0).railLength).toBe(0);
    // At 0 the hairline closes the gap; landed, it is open and the rails stop at the gap's ends.
    expect(bridged(geometry('in', 0))).toBeCloseTo(gap, 6);
    expect(geometry('in', 700).hairline).toHaveLength(0);
    expect(geometry('in', 700).railLength).toBeCloseTo(perimeter - gap, 6);
    // Half-way, each joint has grown half of its arms: half of the open contour.
    expect(geometry('in', 230).railLength).toBeCloseTo((perimeter - gap) * ltEase29(0.5), 6);
  });

  it('in: depth faces have no width at 0 px and real width at 5 px', () => {
    const flat = geometry('in', 460).depth[0] ?? [];
    expect(flat).toHaveLength(4);
    const area = (q: readonly (readonly [number, number])[]) =>
      Math.abs(
        q.reduce((sum, [x, y], i) => {
          const [nx, ny] = q[(i + 1) % q.length] ?? [0, 0];
          return sum + x * ny - nx * y;
        }, 0) / 2,
      );
    expect(
      area(
        goldThreadGeometry29({ ...goldThreadState29('in', 700, bold), depthPx: 0 }, box, undefined)
          .depth[0] ?? [],
      ),
    ).toBeCloseTo(0, 6);
    expect(area(geometry('in', 700).depth[0] ?? [])).toBeGreaterThan(1);
  });

  it('out: the gap expands along the rails, the depth flattens, the back plane fades', () => {
    const s = (ms: number) => goldThreadState29('out', ms, bold);
    expect([s(0).gapLength, s(80).depthPx, s(160).plane, s(0).name]).toEqual([0.05, 5, 1, 1]);
    expect(s(130).gapLength).toBeCloseTo(0.05 + 0.95 * ltEase29(0.5), 12);
    expect(s(200).depthPx).toBeCloseTo(5 - 5 * ltEase29(0.5), 12);
    expect(s(290).plane).toBeCloseTo(1 - ltEase29(0.5), 12);
    expect([s(260).gapLength, s(320).depthPx, s(420).plane, s(140).name, s(160).role]).toEqual([
      1, 0, 0, 0, 0,
    ]);
    expect(geometry('out', 0).railLength).toBeCloseTo(perimeter - gap, 6);
    expect(geometry('out', 260).railLength).toBe(0);
    expect(geometry('out', 420).front).toHaveLength(0);
  });

  it('takeover: the corners morph from the outgoing contour while the gap opens at its new joint', () => {
    const from = { ...box, width: 800, height: 150 };
    const ctx = sampleLtContext29({ from });
    const s = (ms: number) => goldThreadState29('takeover', ms, ctx);
    expect([s(0).morph, s(380).morph, s(600).morph]).toEqual([0, 1, 1]);
    expect(s(190).morph).toBeCloseTo(ltEase29(0.5), 12);
    expect([s(0).gapProgress, s(460).gapProgress]).toEqual([0, 1]);
    expect(s(230).gapProgress).toBeCloseTo(ltEase29(0.5), 12);
    expect([s(0).fromWords, s(600).fromWords, s(300).name, s(560).name]).toEqual([1, 0, 0, 1]);
    const start = geometry('takeover', 0, ctx);
    const end = geometry('takeover', 600, ctx);
    const right = (g: typeof start) => Math.max(...g.front.flat().map(([x]) => x));
    expect(right(start)).toBeCloseTo(0.99 * 800, 6);
    expect(right(end)).toBeCloseTo(0.99 * box.width, 6);
    expect(bridged(start)).toBeCloseTo(0.2 * 800, 6);
    expect(goldThread29.frame('takeover', 0, ctx).fromWords).toBe(1);
  });

  it('loop: a dim reflected segment circulates the open rail contour and returns', () => {
    const s = (ms: number) => goldThreadState29('still', ms, bold);
    expect([s(0).highlight, s(0).lightOpacity]).toEqual([0, 0.08]);
    expect([s(6000).highlight, s(6000).lightOpacity]).toEqual([1, 0.18]);
    expect(s(3000).highlight).toBeCloseTo(ltEase29(0.5), 12);
    expect(s(12000)).toEqual(s(0));
    const lit = (ms: number) => geometry('still', ms).highlight.flat();
    expect(lit(0)).not.toEqual(lit(3000));
    expect(geometry('still', 3000).front).toEqual(geometry('still', 0).front);
  });

  it('calm crossfades under maxOrnamentOpacity; reduced lands and cuts', () => {
    const calm = sampleLtContext29({ movement: 'calm' });
    expect(goldThreadState29('in', 250, calm).name).toBe(1);
    for (const ms of [0, 6000, 12000])
      for (const n of goldThread29.frame('still', ms, calm).nodes ?? [])
        expect(n.opacity ?? 0).toBeLessThanOrEqual(0.1);
    const reduced = sampleLtContext29({ reduced: true });
    expect(goldThread29.frame('in', 0, reduced)).toEqual(goldThread29.frame('in', 700, bold));
    expect(goldThread29.frame('takeover', 0, reduced).fromWords).toBe(0);
  });

  it('hides the reviewed thread vector and stays structurally distinct from beam-gl', () => {
    expect(goldThread29.frame('in', 0, bold).native?.lottie).toBe(0);
    const kinds = (m: typeof beamGl29) => m.scene(bold).map((n) => `${n.part}:${n.kind}`);
    expect(kinds(goldThread29)).not.toEqual(kinds(beamGl29));
    expect(goldThread29.gpu?.map((v) => v.geometry)).not.toEqual(beamGl29.gpu?.map((v) => v.geometry));
  });

  it('gpu (D5-B): eight rail arms on one contour, the gap hairline and the back plane, JSON key times verbatim', () => {
    const volumes = goldThread29.gpu ?? [];
    expect(volumes).toHaveLength(10);
    const ARMS = ['tl-top', 'tr-top', 'tr-right', 'br-right', 'br-bottom', 'bl-bottom', 'bl-left', 'tl-left'];
    expect(volumes.map((v) => [v.id, v.sourceNode, v.geometry, v.profile, v.material.colourRole])).toEqual([
      ...ARMS.map((id) => [`gold-thread-p0-${id}`, 'p0', 'swept-profile', 'flat-ribbon', 'accent']),
      ['gold-thread-p1', 'p1', 'swept-profile', 'rounded-rail', 'accent'],
      ['gold-thread-p2', 'p2', 'chamfered-solid', 'flat-ribbon', 'accent'],
    ]);
    const [p1, p2] = [volumes[8], volumes[9]];
    if (!p1 || !p2) return;
    const keyed = (keys: readonly VolumeKeyframe29[], channel: keyof VolumeKeyframe29) =>
      keys.flatMap((key) => (key[channel] === undefined ? [] : [[key.p, key[channel]]]));
    const pairs = (expected: readonly (readonly [number, number])[]) =>
      expected.map(([p, value]): unknown[] => [
        expect.closeTo(p, 12) as unknown,
        expect.closeTo(value, 12) as unknown,
      ]);
    // The rails' one contour, in contour px from the top-left corner: the gap is 0.71..0.91 of the band's width.
    const open = perimeter - gap;
    const lit = 0.08 * open;
    const lightAt = (highlight: number) =>
      (0.91 * box.width + lit / 2 + highlight * (open - lit)) / perimeter;
    for (const arm of volumes.slice(0, 8)) {
      // in: railBuildProgress draws each arm on from its joint (sweep), as the flat twin does; depthPx extrudes it.
      expect(keyed(arm.assembly, 'sweep')).toEqual(
        pairs([
          [0, 0],
          [460 / 700, 1],
          [1, 1],
        ]),
      );
      expect(keyed(arm.assembly, 'scaleZ')).toEqual(
        pairs([
          [0, 0],
          [320 / 700, 1],
          [1, 1],
        ]),
      );
      expect(keyed(arm.assembly, 'lightOpacity')).toEqual(
        pairs([
          [0, 0],
          [460 / 700, 0.08],
          [1, 0.08],
        ]),
      );
      // out: gapLength widens the gap from its centre (0.05 is the gap as it stands, 1 the whole contour), then
      // depthPx flattens the rails.
      expect(keyed(arm.exit, 'gapAt')).toEqual(pairs([[0, (0.81 * box.width) / perimeter]]));
      expect(keyed(arm.exit, 'gapLength')).toEqual(
        pairs([
          [0, gap / perimeter],
          [260 / 420, 1],
          [1, 1],
        ]),
      );
      expect(keyed(arm.exit, 'scaleZ')).toEqual(
        pairs([
          [80 / 420, 1],
          [320 / 420, 0],
          [1, 0],
        ]),
      );
      // takeover: cornerContourMorph.
      expect(keyed(arm.takeover.keyframes, 'morph')).toEqual(
        pairs([
          [0, 0],
          [380 / 600, 1],
          [1, 1],
        ]),
      );
      // loop: railHighlight runs the reflected segment round the open contour and back.
      expect(arm.liveLoop.periodMs).toBe(12000);
      expect(keyed(arm.liveLoop.keyframes, 'lightAt')).toEqual(
        pairs([
          [0, lightAt(0)],
          [0.5, lightAt(1)],
          [1, lightAt(0)],
        ]),
      );
      expect(keyed(arm.liveLoop.keyframes, 'lightOpacity')).toEqual(
        pairs([
          [0, 0.08],
          [0.5, 0.18],
          [1, 0.08],
        ]),
      );
    }
    // The hairline: gapProgress opens the gap (in) and reopens it at the new joint (takeover); out keeps it open.
    expect(keyed(p1.assembly, 'gapLength')).toEqual(
      pairs([
        [0, 0],
        [460 / 700, 1],
        [1, 1],
      ]),
    );
    expect(keyed(p1.exit, 'gapLength')).toEqual(pairs([[0, 1]]));
    expect(keyed(p1.takeover.keyframes, 'gapLength')).toEqual(
      pairs([
        [0, 0],
        [460 / 600, 1],
        [1, 1],
      ]),
    );
    expect(keyed(p1.takeover.keyframes, 'morph')).toEqual(
      pairs([
        [0, 0],
        [380 / 600, 1],
        [1, 1],
      ]),
    );
    // The back plane: depthPx extrudes it with the rails; p2Opacity fades it out, keyed at its own times.
    expect(keyed(p2.assembly, 'scaleZ')).toEqual(
      pairs([
        [0, 0],
        [320 / 700, 1],
        [1, 1],
      ]),
    );
    expect(keyed(p2.exit, 'opacity')).toEqual(
      pairs([
        [0, 0.06],
        [80 / 420, 0.06],
        [160 / 420, 0.06],
        [1, 0],
      ]),
    );
    expect(keyed(p2.exit, 'scaleZ')).toEqual(
      pairs([
        [80 / 420, 1],
        [160 / 420, 1 - ltEase29(80 / 240)],
        [1, 0],
      ]),
    );
    expect(keyed(p2.takeover.keyframes, 'morph')).toEqual(
      pairs([
        [0, 0],
        [380 / 600, 1],
        [1, 1],
      ]),
    );
    expect(goldThreadGpu29({ ...box, height: 416 }).length).toBe(10);
  });
});
