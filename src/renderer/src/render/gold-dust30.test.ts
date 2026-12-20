import { transitionPhase2Frame } from './transitions-phase2';
import { bigMomentRepeatSeconds30 } from '../../../shared/big-moments30';
import { expect, it } from 'vitest';
import { GOLD_DUST_COUNT30, goldDustPoints30, goldDustPose30 } from './gold-dust30';
import { PHASE2_TRANSITIONS, phase2TransitionPace } from '../../../shared/phase2-transition-registry';
import { resolveTransitionKind, resolveTransitionDuration } from './catalogue-motion';
const image = (x: number) => {
  const data = new Uint8ClampedArray(8 * 8 * 4);
  for (let y = 2; y < 6; y++) for (let k = x; k < x + 2; k++) data[(y * 8 + k) * 4 + 3] = 255;
  return { data, width: 8, height: 8 };
};
it('appends Gold dust without replacing a stored slot, and keeps its approved 1600ms', () => {
  expect(PHASE2_TRANSITIONS.at(-1)).toMatchObject({
    kind: 'gold-dust',
    family: 'Big moments',
    tier: 'max',
    durationMs: 1600,
  });
  expect(phase2TransitionPace('gold-dust', 'steady')).toBe(1600);
  expect(resolveTransitionDuration('gold-dust', 'gold-dust', 1600)).toBe(1600);
  expect(resolveTransitionDuration('clock-wipe', 'clock-wipe', 9000)).toBe(1500);
});
it('keeps existing Max admission and comfort fallbacks', () => {
  for (const policy of [
    { movement: 'bold' as const, gpuAvailable: false },
    { movement: 'calm' as const, gpuAvailable: false },
    { movement: 'calm' as const, fullSlide: false },
    { movement: 'bold' as const, prefersReducedMotion: true },
    { movement: 'bold' as const, failedKinds: ['gold-dust'] as const },
  ])
    expect(resolveTransitionKind('gold-dust', policy)).toBe('dissolve');
  expect(resolveTransitionKind('gold-dust', { movement: 'bold', gpuAvailable: true })).toBe('gold-dust');
  expect(resolveTransitionKind('gold-dust', { movement: 'calm', gpuAvailable: true })).toBe('gold-dust');
  expect(resolveTransitionKind('gl-page', { movement: 'calm', gpuAvailable: true })).toBe('dissolve');
});
it('makes a fixed deterministic cloud from the real nontransparent shapes, not a generic rectangle', () => {
  const points = goldDustPoints30(image(1), image(5));
  expect(points.length).toBe(GOLD_DUST_COUNT30 * 6);
  expect(points).toEqual(goldDustPoints30(image(1), image(5)));
  for (let i = 0; i < GOLD_DUST_COUNT30; i++) {
    expect(points[i * 6]).toBeGreaterThanOrEqual(1 / 8);
    expect(points[i * 6]).toBeLessThan(3 / 8);
    expect(points[i * 6 + 2]).toBeGreaterThanOrEqual(5 / 8);
    expect(points[i * 6 + 2]).toBeLessThan(7 / 8);
  }
});
it('paints into caller-owned storage, settles exactly and can seek or interrupt without history', () => {
  const points = goldDustPoints30(image(1), image(5)),
    pose = new Float32Array(3);
  expect(goldDustPose30(points, 7, 0.5, pose)).toBe(pose);
  expect(pose[2]).toBeGreaterThan(0);
  const middle = [...pose];
  goldDustPose30(points, 7, 1, pose);
  expect(pose[2]).toBe(0);
  goldDustPose30(points, 7, 0, pose);
  expect(pose[2]).toBe(0);
  goldDustPose30(points, 7, 0.5, pose);
  expect([...pose]).toEqual(middle);
  expect([...pose].every(Number.isFinite)).toBe(true);
});

it('keeps Repeat half-interval safety without changing an existing default or a kept kind', () => {
  expect(bigMomentRepeatSeconds30('gold-dust', 3, 1600)).toBe(4);
  expect(bigMomentRepeatSeconds30('gold-dust', 15, 1600)).toBe(15);
  expect(bigMomentRepeatSeconds30('dissolve', 3, 1600)).toBe(3);
});

it('keeps every real word settled by600ms even at the new longer paces, with exact native end frames', () => {
  const size = { width: 1920, height: 1080 };
  for (const ms of [960, 1600, 2560, 3000]) {
    const word = transitionPhase2Frame('gold-dust', Math.min(1, 600 / ms), size, ms);
    expect(word?.words.in).toMatchObject({ opacity: 1, transform: '', clip: '' });
    expect(word?.words.out.opacity).toBe(0);
    expect(transitionPhase2Frame('gold-dust', 1, size, ms)?.pictures).toEqual({ in: 1, out: 0 });
  }
});

it('does not mistake a flat opaque slide boundary for the words or picture outline', () => {
  const data = new Uint8ClampedArray(16 * 16 * 4);
  for (let i = 0; i < data.length; i += 4) data[i + 3] = 255;
  for (let y = 5; y < 11; y++) for (let x = 6; x < 10; x++) data[(y * 16 + x) * 4] = 255;
  const shape = { data, width: 16, height: 16 };
  const points = goldDustPoints30(shape, shape);
  for (let i = 0; i < GOLD_DUST_COUNT30; i++) {
    expect(points[i * 6]).toBeGreaterThan(4 / 16);
    expect(points[i * 6]).toBeLessThan(11 / 16);
    expect(points[i * 6 + 1]).toBeGreaterThan(3 / 16);
    expect(points[i * 6 + 1]).toBeLessThan(12 / 16);
  }
});
