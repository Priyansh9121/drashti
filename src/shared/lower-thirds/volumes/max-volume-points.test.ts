import { describe, expect, it } from 'vitest';
import type {
  TemplateVolume29,
  VolumeKeyframe29,
  VolumePoints29,
} from '../templates/lower-third-template-types';
import { ltEase29 } from '../motion/kit/contract';
import { ltGpuProblems29 } from '../motion/light/gpu';
import { isOrnamentFrame, ornamentUnit } from './max-ornament';
import { maxVolumeFrame29, maxVolumeSpec29 } from './max-template-volume';
import { volumeBeads29, volumePointAt29 } from './max-volume-points';

const keys = (...list: Partial<VolumeKeyframe29>[]): VolumeKeyframe29[] =>
  list.map((key) => ({ p: 0, z: 0, opacity: 1, ...key }));

/** A field of two points: one that travels 0 -> 10 units in its assembly, one at rest. */
const field = (
  points: Partial<VolumePoints29> = {},
  more: Partial<TemplateVolume29> = {},
): TemplateVolume29 => ({
  id: 'sparks',
  sourceNode: 'p0',
  geometry: 'point-field',
  profile: 'rounded-rail',
  position: [-5, 0, 0],
  path: [
    [-1, -1, -1],
    [11, 1, 1],
  ],
  depth: 0.06,
  segmentsMax: 64,
  material: { roughness: 0.3, metalness: 0.6, colourRole: 'accent' },
  points: {
    drawPoints: true,
    points: [
      {
        rest: [10, 0, 0, 1, 1],
        assembly: [
          [0, 0, 0, 1, 1],
          [10, 0, 0, 1, 1],
        ],
      },
      { rest: [4, 0.5, 0, 0.5, 0.6] },
    ],
    ...points,
  },
  assembly: keys({ p: 0, points: 0 }, { p: 1, points: 1 }),
  exit: keys({ p: 0 }, { p: 1, opacity: 0 }),
  takeover: {
    kind: 'continuous-volume-anchor-remap',
    mechanism: 'point morph',
    from: 'previous-volume-anchors',
    keyframes: keys({ p: 0, morph: 0 }, { p: 1, morph: 1 }),
  },
  liveLoop: {
    periodMs: 1000,
    activeFraction: 1,
    activePartOnly: true,
    wordsAffected: false,
    keyframes: keys({ p: 0 }),
  },
  ...more,
});
const trail = {
  lagMs: 100,
  points: [0, 1].map((i) => ({ offset: [0, -0.1 * (i + 1), 0] as const, size: 0.5, opacity: 0.5 })),
};
const emitter = { seed: 7, count: 4, lifeMs: 400, spread: [0.2, 0.2, 0.1] as const, end: [0.25, 0] as const };

describe('point field beads: a pure seek of time (points, trail, emitter)', () => {
  it('seeks each point along its track by the phase’s points channel, else holds it at rest', () => {
    const v = field();
    expect(ltGpuProblems29([v])).toEqual([]);
    const at = (ms: number) => volumeBeads29(v, { phase: 'in', ms, lengthMs: 1000 });
    // Linear between the track's states; size is the point's size x the volume's depth.
    expect(at(0)).toEqual([
      [0, 0, 0, 0.06, 1],
      [4, 0.5, 0, 0.03, 0.6],
    ]);
    expect(at(1000)[0]?.[0]).toBe(10);
    const mid = at(500)[0]?.[0] ?? Number.NaN;
    // The points channel eases between its keys (ltEase29), and the track is straight between states.
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(10);
    // Out has no points keys: every point at rest.
    expect(volumeBeads29(v, { phase: 'out', ms: 300, lengthMs: 1000 })[0]?.[0]).toBe(10);
    expect(volumeBeads29(v, { phase: 'in', ms: 500, lengthMs: 1000 })).toEqual(at(500));
  });

  it('lags each trail point (k + 1) x lagMs behind its point, held at the phase start, sized by the point now', () => {
    const v = field({ trail });
    const beads = volumeBeads29(v, { phase: 'in', ms: 600, lengthMs: 1000 });
    // Per point: deepest trail point first, then the point itself.
    expect(beads).toHaveLength(6);
    const head = volumePointAt29(v, 0, 'in', 600, 1000);
    const lag1 = volumePointAt29(v, 0, 'in', 500, 1000);
    const lag2 = volumePointAt29(v, 0, 'in', 400, 1000);
    if (!head || !lag1 || !lag2) throw new Error('Expected states');
    expect(beads[2]).toEqual([head[0], head[1], head[2], head[3] * 0.06, head[4]]);
    expect(beads[1]?.[0]).toBeCloseTo(lag1[0], 12);
    expect(beads[1]?.[1]).toBeCloseTo(lag1[1] - 0.1, 12);
    expect(beads[0]?.[0]).toBeCloseTo(lag2[0], 12);
    expect(beads[0]?.[1]).toBeCloseTo(lag2[1] - 0.2, 12);
    expect(beads[1]?.[3]).toBeCloseTo(head[3] * 0.5 * 0.06, 12);
    expect(beads[1]?.[4]).toBeCloseTo(head[4] * 0.5, 12);
    // At the phase start every trail point is held on the start place.
    const early = volumeBeads29(v, { phase: 'in', ms: 0, lengthMs: 1000 });
    expect(early[0]?.[0]).toBe(0);
    expect(early[1]?.[0]).toBe(0);
  });

  it('emits fixed-seed particles: born since the phase began, at most count, drifting and fading to their end', () => {
    const v = field({ emitter, drawPoints: false });
    const at = (ms: number) => volumeBeads29(v, { phase: 'in', ms, lengthMs: 1000 });
    // One particle per source at the start (born now, at its source).
    expect(at(0)).toEqual([
      [0, 0, 0, 0.06, 1],
      [4, 0.5, 0, 0.03, 0.6],
    ]);
    // Born every 100 ms, living 400 ms: never more than 4 alive per source.
    for (const ms of [50, 250, 399, 400, 777, 1000]) expect(at(ms).length).toBeLessThanOrEqual(8);
    expect(at(350)).toHaveLength(8);
    // The same moment is the same beads (no clock, no randomness).
    expect(at(777)).toEqual(at(777));
    // Rest source (the second point): particles drift inside +/-spread x age share, fading toward end.
    for (const [x, y, z, size, opacity] of at(777).slice(4)) {
      expect(Math.abs(x - 4)).toBeLessThanOrEqual(0.2);
      expect(Math.abs(y - 0.5)).toBeLessThanOrEqual(0.2);
      expect(Math.abs(z)).toBeLessThanOrEqual(0.1);
      expect(size).toBeLessThanOrEqual(0.03);
      expect(size).toBeGreaterThanOrEqual(0.03 * 0.25);
      expect(opacity).toBeLessThanOrEqual(0.6);
    }
    // The seed decides the drift.
    const other = field({ emitter: { ...emitter, seed: 8 }, drawPoints: false });
    expect(volumeBeads29(other, { phase: 'in', ms: 777, lengthMs: 1000 })).not.toEqual(at(777));
  });

  it('wraps the emitter seamlessly on the loop period in hold (particles born before the wrap live on)', () => {
    const v = field({ emitter, drawPoints: false });
    const held = (ms: number) => volumeBeads29(v, { phase: 'hold', ms, lengthMs: 0 });
    expect(held(30)).toEqual(held(1030));
    expect(held(30)).toEqual(held(5030));
    // Just after a wrap, the particles born late in the last period are still there.
    expect(held(30).length).toBe(8);
  });

  it('blends from the paired previous point at rest by the takeover’s morph', () => {
    const v = field();
    const previous = field({ points: [{ rest: [-0.5, 1, 0, 2, 0.5] }], drawPoints: true });
    const at = (ms: number) =>
      volumeBeads29(v, { phase: 'takeover', ms, lengthMs: 1000, previous })[1] ?? [Number.NaN];
    // Point 1 pairs with previous point 1 mod 1 = 0; at morph 0 it is the previous rest, at 1 its own.
    expect(at(0)[0]).toBe(-0.5);
    expect(at(1000)[0]).toBe(4);
    expect(at(500)[0]).toBeGreaterThan(-0.5);
    expect(at(500)[0]).toBeLessThan(4);
  });

  it('blends from the previous point on its own takeover track at the same points progress', () => {
    const track = [
      [0, 0, 0, 1, 1],
      [10, 0, 0, 1, 1],
    ] as const;
    const travelling = {
      takeover: {
        kind: 'continuous-volume-anchor-remap' as const,
        mechanism: 'pathBoundsMorph',
        from: 'previous-volume-anchors' as const,
        keyframes: keys({ p: 0, morph: 0, points: 0 }, { p: 1, morph: 1, points: 1 }),
      },
    };
    const v = field({ points: [{ rest: [10, 0, 0, 1, 1], takeover: [...track] }] }, travelling);
    const previous = field({
      points: [
        {
          rest: [-0.5, 1, 0, 2, 0.5],
          takeover: [
            [2, 0, 0, 1, 1],
            [6, 0, 0, 1, 1],
          ],
        },
      ],
    });
    const at = (ms: number) =>
      volumePointAt29(v, 0, 'takeover', ms, 1000, previous) ?? [Number.NaN, 0, 0, 0, 0];
    // At progress e both points are e along their own tracks; the morph blends the two places.
    const e = ltEase29(0.5);
    const theirs = 2 + 4 * e,
      own = 10 * e;
    expect(at(500)[0]).toBeCloseTo(theirs + (own - theirs) * e, 12);
    expect(at(0)[0]).toBe(2);
    expect(at(1000)[0]).toBe(10);
    // Without a takeover track of its own, the previous point is read at rest.
    const resting = field({ points: [{ rest: [-0.5, 1, 0, 2, 0.5] }] });
    expect((volumePointAt29(v, 0, 'takeover', 0, 1000, resting) ?? [Number.NaN])[0]).toBe(-0.5);
  });

  it('puts every bead, a lagged one too, at mix(old anchor + old point, anchor + point) at its own moment', () => {
    const v = field({ points: [{ rest: [4, 0.5, 0, 1, 1] }], trail, drawPoints: true });
    // The previous field's anchor is 1.4 right and 2 up in this frame: its places lie outside this field's own box.
    const previous = field({ points: [{ rest: [2, 0.2, 0, 1, 1] }] }, { position: [-3.6, 2, 0] });
    const place = (ms: number) => {
      const m = ltEase29(ms / 1000);
      return [3.4 + (4 - 3.4) * m, 2.2 + (0.5 - 2.2) * m];
    };
    const [deep, near, head] = volumeBeads29(v, { phase: 'takeover', ms: 300, lengthMs: 1000, previous });
    // Trail point k is where the point was (k + 1) x 100 ms ago, anchor remap included, moved by its offset.
    expect(deep?.[0]).toBeCloseTo(place(100)[0] ?? Number.NaN, 12);
    expect(deep?.[1]).toBeCloseTo((place(100)[1] ?? Number.NaN) - 0.2, 12);
    expect(near?.[0]).toBeCloseTo(place(200)[0] ?? Number.NaN, 12);
    expect(near?.[1]).toBeCloseTo((place(200)[1] ?? Number.NaN) - 0.1, 12);
    expect(head?.[0]).toBeCloseTo(place(300)[0] ?? Number.NaN, 12);
    expect(head?.[1]).toBeCloseTo(place(300)[1] ?? Number.NaN, 12);
    // In the kernel frame the field's node stays on its own anchor; the beads carry the remap.
    const spec = maxVolumeSpec29('sparks', [v], {
      reference: { width: 1280, height: 720 },
      accent: '#c9a227',
      seed: 29,
    });
    if (!spec) throw new Error('Expected a spec');
    const node = maxVolumeFrame29(spec, [v], {
      phase: 'takeover',
      p: 0.3,
      ms: 300,
      lengthMs: 1000,
      previous: [previous],
    }).nodes[0];
    expect([node?.x, node?.y]).toEqual([0, 0]);
    const unit = ornamentUnit(spec.bounds) * 100;
    expect(node?.beads?.[2]?.[1]).toBeCloseTo((place(300)[1] ?? Number.NaN) * unit, 12);
  });

  it('keeps beads in the box and to segmentsMax; reduced is the landed field (none for out)', () => {
    const wide = field(
      {},
      {
        path: [
          [-1, -0.2, -1],
          [5, 0.2, 1],
        ],
      },
    );
    for (const [x, y] of volumeBeads29(wide, { phase: 'in', ms: 1000, lengthMs: 1000 })) {
      expect(x).toBeLessThanOrEqual(5);
      expect(Math.abs(y)).toBeLessThanOrEqual(0.2);
    }
    const few = field({ emitter }, { segmentsMax: 3 });
    expect(volumeBeads29(few, { phase: 'in', ms: 350, lengthMs: 1000 })).toHaveLength(3);
    const v = field({ trail, emitter });
    expect(volumeBeads29(v, { phase: 'out', ms: 0, lengthMs: 1000, reduced: true })).toEqual([]);
    const still = volumeBeads29(v, { phase: 'in', ms: 0, lengthMs: 1000, reduced: true });
    // Landed: no particles, each trail point on its landed point.
    expect(still).toHaveLength(6);
    expect(still[2]?.[0]).toBe(10);
    expect(still[0]?.[0]).toBe(10);
  });
});

describe('point field on the kernel: spec, frame and roles', () => {
  const options = { reference: { width: 1280, height: 720 }, accent: '#c9a227', seed: 29 };

  it('becomes a points node and its beads arrive in world units about the anchor', () => {
    const v = field({ trail, emitter });
    const spec = maxVolumeSpec29('sparks', [v], options);
    if (!spec) throw new Error('Expected a spec');
    const node = spec.nodes[0];
    if (node?.kind !== 'points') throw new Error('Expected a points node');
    expect(node.anchor).toEqual([140, 360]);
    expect(node.fill).toBe('#c9a227');
    const unit = ornamentUnit(spec.bounds) * 100;
    const at = { phase: 'in', p: 0.6, ms: 600, lengthMs: 1000 } as const;
    const frame = maxVolumeFrame29(spec, [v], at);
    expect(isOrnamentFrame(spec, frame)).toBe(true);
    const beads = volumeBeads29(v, { phase: 'in', ms: 600, lengthMs: 1000 });
    expect(frame.nodes[0]?.beads).toEqual(
      beads.map(([x, y, z, size, opacity]) => [x * unit, y * unit, z * unit, size * unit, opacity]),
    );
    // Without ms, the phase's ms is p x lengthMs.
    expect(maxVolumeFrame29(spec, [v], { phase: 'in', p: 0.6, lengthMs: 1000 })).toEqual(frame);
    expect(frame.nodes[0]?.beads?.length).toBeGreaterThan(0);
  });

  it('takes the text and ground roles only when their colours are given (else the Pro twin)', () => {
    const text = field({}, { material: { roughness: 0.3, metalness: 0.6, colourRole: 'text' } });
    expect(maxVolumeSpec29('t', [text], options)).toBeNull();
    const spec = maxVolumeSpec29('t', [text], { ...options, colours: { text: '#f8f4e8' } });
    expect(spec?.nodes[0]?.fill).toBe('#f8f4e8');
    const ground = field({}, { material: { roughness: 0.3, metalness: 0.6, colourRole: 'ground' } });
    expect(maxVolumeSpec29('g', [ground], { ...options, colours: { text: '#f8f4e8' } })).toBeNull();
    expect(maxVolumeSpec29('g', [ground], { ...options, colours: { ground: 'navy' } })).toBeNull();
  });

  it('refuses what the contract refuses, and a box outside the frame', () => {
    expect(maxVolumeSpec29('bad', [field({}, { segmentsMax: 1 })], options)).toBeNull();
    const outside = field({}, { position: [6, 0, 0] });
    expect(maxVolumeSpec29('outside', [outside], options)).toBeNull();
  });

  it('makes a mesh volume that keys a live channel one of the kernel’s live nodes', () => {
    const rail: TemplateVolume29 = {
      ...field(),
      id: 'rail',
      geometry: 'swept-profile',
      profile: 'flat-ribbon',
      path: [
        [0, 0, 0],
        [4, 0, 0],
      ],
      points: undefined,
      assembly: keys({ p: 0 }, { p: 1 }),
      takeover: { ...field().takeover, keyframes: keys({ p: 0 }) },
    };
    const still = maxVolumeSpec29('rail', [rail], options)?.nodes[0];
    expect(still?.kind === 'volume' && still.live).toBeFalsy();
    const swept = { ...rail, assembly: keys({ p: 0, sweep: 0 }, { p: 1, sweep: 1 }) };
    const live = maxVolumeSpec29('rail', [swept], options)?.nodes[0];
    expect(live?.kind === 'volume' && live.live).toBe(true);
    // Its frames carry the channel, read on its own keys (eased between them).
    const spec = maxVolumeSpec29('rail', [swept], options);
    if (!spec) throw new Error('Expected a spec');
    expect(maxVolumeFrame29(spec, [swept], { phase: 'in', p: 0.5 }).nodes[0]?.sweep).toBeCloseTo(
      ltEase29(0.5),
      12,
    );
    expect(maxVolumeFrame29(spec, [swept], { phase: 'out', p: 0.5 }).nodes[0]?.sweep).toBe(1);
  });
});
