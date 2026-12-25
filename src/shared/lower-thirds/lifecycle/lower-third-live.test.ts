import { describe, expect, it } from 'vitest';
import {
  animationById,
  type AnimationFrame,
  type LowerThirdAnimation,
} from '../designs/lower-third-animations';
import { LOWER_THIRD_29_IDS } from '../lower-third';
import { CHOREOGRAPHIES, CHOREOGRAPHY_IDS } from '../designs/lower-third-choreographies';
import * as Live from './lower-third-live';

type Options = Live.LowerThirdLiveOptions;
type Frame = Live.LowerThirdLiveFrame;
type Phase = 'in' | 'out' | 'still';
function lifecycle(a: LowerThirdAnimation, phase: Phase, t: number, options: Options): Frame {
  const method = Live.lowerThirdLiveFrame;
  expect(method, 'an output lifecycle separate from the unchanged source pose API').toBeTypeOf('function');
  return method(a, phase, t, 8, options);
}
function length(phase: 'in' | 'out', options: Options): number {
  const method = Live.lowerThirdLiveLength;
  expect(method, 'the effective output phase deadline').toBeTypeOf('function');
  return method(animationById('ribbon-gl'), phase, 8, options);
}
function words(frame: AnimationFrame) {
  return [
    frame.box,
    frame.logo,
    Array.from({ length: 8 }, (_, i) => frame.unit(i)),
    frame.reviewed && [frame.reviewed.words(0), frame.reviewed.words(1)],
  ];
}

describe('the final tier rule on the output lifecycle', () => {
  it('gives Standard only250/180 fades, settled words and no on-air loop', () => {
    const options: Options = { tier: 'standard', movement: 'bold' };
    expect(length('in', options)).toBe(250);
    expect(length('out', options)).toBe(180);
    const a = animationById('ribbon-gl');
    const start = lifecycle(a, 'in', 0, options);
    const middle = lifecycle(a, 'in', 125, options);
    const end = lifecycle(a, 'in', 250, options);
    expect(start.frame.box.opacity).toBe(0);
    expect(middle.frame.box.opacity).toBeGreaterThan(0);
    expect(middle.frame.box.opacity).toBeLessThan(1);
    expect(end.frame.box).toEqual({ opacity: 1, transform: '', clip: '', origin: '' });
    for (const sample of [start, middle, end]) {
      expect(sample.frame.unit(0).transform).toBe('');
      expect(sample.ornament).toBeNull();
    }
    expect(lifecycle(a, 'out', 180, options).frame.box.opacity).toBe(0);
    for (const at of [0, 1400, 12000]) {
      const held = lifecycle(a, 'still', at, options);
      expect(held.needsFrame).toBe(false);
      expect(held.ornament).toBeNull();
      expect(words(held.frame)).toEqual(words(end.frame));
    }
  });

  it('keeps every reviewed and native Pro word stationary while a continuous ornament advances', () => {
    for (const id of [...LOWER_THIRD_29_IDS, 'slide-left-steady', 'lt28-word-punch']) {
      const a = animationById(id);
      const options: Options = { tier: 'pro', movement: 'bold' };
      const first = lifecycle(a, 'still', 0, options);
      const next = lifecycle(a, 'still', 1377, options);
      expect(first.needsFrame, id).toBe(true);
      expect(next.ornament, id).not.toEqual(first.ornament);
      expect(words(next.frame), id).toEqual(words(first.frame));
      expect(next.frame.box.transform, id).toBe('');
      expect(next.frame.box.clip, id).toBe('');
    }
  });

  it('keeps Calm loops subtle with static words', () => {
    const a = animationById('ribbon-gl');
    const options: Options = { tier: 'max', movement: 'calm' };
    const initial = lifecycle(a, 'still', 0, options);
    for (const at of [345, 1000, 3700, 11000]) {
      const sample = lifecycle(a, 'still', at, options);
      expect(sample.needsFrame).toBe(true);
      expect(sample.ornament?.opacity).toBeLessThanOrEqual(0.12);
      expect(words(sample.frame)).toEqual(words(initial.frame));
      expect(sample.frame.reviewed?.parts.gl).toBeUndefined();
    }
  });

  it('cuts and creates no loop under explicit output reduction', () => {
    for (const tier of ['standard', 'pro', 'max'] as const) {
      const options: Options = { tier, movement: 'bold', reduced: true };
      expect(length('in', options)).toBe(0);
      expect(length('out', options)).toBe(0);
      const a = animationById('ribbon-gl');
      for (const phase of ['in', 'still', 'out'] as const) {
        const sample = lifecycle(a, phase, 0, options);
        expect(sample.needsFrame).toBe(false);
        expect(sample.ornament).toBeNull();
        expect(sample.frame.box.opacity).toBe(phase === 'out' ? 0 : 1);
        expect(sample.frame.reviewed?.parts.gl).toBeUndefined();
      }
    }
  });

  it('seeks any live frame without history, timers or incremental state', () => {
    const a = animationById('sidebar-glint');
    const options: Options = { tier: 'pro', movement: 'bold' };
    const sample = () => JSON.stringify(lifecycle(a, 'still', 1234, options));
    const before = sample();
    lifecycle(a, 'in', 400, options);
    lifecycle(a, 'out', 40, options);
    lifecycle(a, 'still', 854623, options);
    expect(sample()).toBe(before);
  });

  it('lands every reviewed and legacy GPU Max word by600ms within24px and without clipped matras', () => {
    const ids = [
      ...LOWER_THIRD_29_IDS.filter((id) => animationById(id).reviewed?.tier === 'max'),
      ...CHOREOGRAPHY_IDS.filter((id) => CHOREOGRAPHIES[id].light !== undefined),
    ];
    expect(ids).toHaveLength(12);
    for (const id of ids) {
      const a = animationById(id);
      for (const at of [0, 150, 300, 450, 600]) {
        const sample = lifecycle(a, 'in', at, { tier: 'max', movement: 'bold' });
        const poses = [
          sample.frame.unit(0),
          sample.frame.unit(1),
          sample.frame.unit(2),
          ...(sample.frame.reviewed ? [sample.frame.reviewed.words(0), sample.frame.reviewed.words(1)] : []),
        ];
        for (const pose of poses) {
          const travel = Array.from(
            pose.transform.matchAll(/var\(--lt29-pixel, 1px\) \* (-?[\d.]+)/gu),
            (m) => Number(m[1]),
          );
          if (pose.transform) expect(travel, `${id} explicit1080p travel at${at}ms`).toHaveLength(2);
          expect(Math.hypot(...travel), `${id} travel at${at}ms`).toBeLessThanOrEqual(24);
          expect(pose.clip, `${id} matra box at${at}ms`).toBe('');
          if (at === 600) {
            expect(pose.opacity, `${id} readable at600ms`).toBe(1);
            expect(pose.transform, `${id} landed at600ms`).toBe('');
          }
        }
      }
    }
  });
});

function takeover(at: number, options: Options): Live.LowerThirdTakeoverFrame {
  const method = Live.lowerThirdTakeoverFrame;
  expect(method, 'a seeked plate-to-ornament-to-words handover').toBeTypeOf('function');
  return method(at, options);
}
describe('the existing Take action’s output handover', () => {
  it('maps two local ground rectangles with their independent native glide offsets', () => {
    const geometry = Live.lowerThirdTakeoverGeometry;
    expect(
      geometry,
      'morph geometry in native canvas coordinates, independent of global output scale or mirror',
    ).toBeTypeOf('function');
    const calculate = geometry;
    expect(
      calculate(
        { x: 80, y: 700, width: 900, height: 160 },
        { x: 820, y: 660, width: 1000, height: 200 },
        40,
        20,
      ),
    ).toEqual({ x: -740, y: 60, scaleX: 0.9, scaleY: 0.8 });
    expect(
      calculate(
        { x: 80, y: 700, width: 900, height: 160 },
        { x: 820, y: 660, width: 0, height: 200 },
        40,
        20,
      ),
    ).toBeNull();
  });
  it('never makes either reading ground less visible than its own stationary words', () => {
    for (const movement of ['bold', 'calm'] as const)
      for (const at of [0, 60, 120, 180, 240, 300, 400, 500, 560, 600]) {
        const frame = takeover(at, { tier: 'pro', movement });
        expect(frame.from.plate).toBeGreaterThanOrEqual(frame.from.words);
        expect(frame.to.plate).toBeGreaterThanOrEqual(frame.to.words);
      }
  });
  it('hands over plate, ornament and words in order, without an empty gap or an out-then-in', () => {
    const options: Options = { tier: 'pro', movement: 'bold' };
    const initial = takeover(0, options);
    expect(initial.from.words).toBe(1);
    expect(initial.to.words).toBe(0);
    const plate = takeover(180, options);
    expect(plate.to.plate).toBeGreaterThan(plate.to.ornament);
    expect(plate.to.ornament).toBeGreaterThanOrEqual(plate.to.words);
    const ornament = takeover(340, options);
    expect(ornament.to.plate).toBe(1);
    expect(ornament.to.ornament).toBeGreaterThan(ornament.to.words);
    for (const at of [0, 60, 180, 300, 480, 600]) {
      const sample = takeover(at, options);
      expect(sample.from.plate + sample.to.plate).toBeGreaterThanOrEqual(1);
      expect(sample.from.words + sample.to.words).toBeCloseTo(1);
    }
    expect(takeover(600, options)).toEqual({
      from: { plate: 0, ornament: 0, words: 0 },
      to: { plate: 1, ornament: 1, words: 1 },
      done: true,
    });
  });

  it('Calm: the new band comes in over the old, which stays fully drawn until the new one is in, then goes', () => {
    // A cross-fade of the two bands thinned the band half-way (1 - s(1 - s) where they overlap): over a bright
    // picture, lt29-orthogonal-weave's Calm takeover was 4 swings a second (flash-29-calm, sc-orn12, 16 Dec 2026).
    for (const tier of ['pro', 'max'] as const) {
      const options: Options = { tier, movement: 'calm' };
      expect(Live.lowerThirdTakeoverLength(options)).toBe(250);
      for (const at of [0, 25, 62.5, 125, 187.5, 240, 249]) {
        const frame = takeover(at, options);
        expect(frame.from.plate, `${tier} at ${String(at)}`).toBe(1);
        // Where the two bands overlap, the new one drawn over the old: the band as dense as ever.
        expect(frame.to.plate + (1 - frame.to.plate) * frame.from.plate).toBe(1);
        expect(frame.from.words + frame.to.words).toBeCloseTo(1);
      }
      expect(takeover(250, options)).toEqual({
        from: { plate: 0, ornament: 0, words: 0 },
        to: { plate: 1, ornament: 1, words: 1 },
        done: true,
      });
    }
  });

  it('uses one crossfade in Calm, and an immediate cut for Standard or Reduced', () => {
    const calm = takeover(125, { tier: 'pro', movement: 'calm' });
    expect(calm.to.plate).toBe(calm.to.words);
    expect(calm.to.ornament).toBe(calm.to.words);
    expect(calm.from.words + calm.to.words).toBeCloseTo(1);
    for (const options of [
      { tier: 'standard', movement: 'bold' },
      { tier: 'max', movement: 'bold', reduced: true },
    ] as const)
      expect(takeover(0, options)).toEqual({
        from: { plate: 0, ornament: 0, words: 0 },
        to: { plate: 1, ornament: 1, words: 1 },
        done: true,
      });
  });
});
